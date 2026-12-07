/* Public reminders + private per-user notes for Blogger and the tools portal.
   Signed-in users sync private notes across both sites and devices.
   Guests keep their own notes in this browser only. */
(function () {
  "use strict";
  if (window.__TGReminderStarted) return;
  window.__TGReminderStarted = true;

  var script = document.currentScript;
  var cfg = window.TGC || (window.TG && window.TG.C) || {};
  var worker = String((script && script.getAttribute("data-worker")) || cfg["رابط خادم الذكاء الاصطناعي"] || "").trim().replace(/\/+$/, "");
  var GUEST_DONE_KEY = "tg:reminders:done:guest:v1";
  var GUEST_NOTES_KEY = "tg:reminders:notes:guest:v1";
  var SEEN_KEY = "tg:reminders:seen:v1";
  var doneStoreKey = GUEST_DONE_KEY;
  var notesStoreKey = GUEST_NOTES_KEY;
  var done = readSet(doneStoreKey);
  var activeUid = "";
  var seen = readSet(SEEN_KEY);
  var host = null, launcher = null, pollId = null, syncing = false, remoteSynced = false;
  var active = [], notes = [], tab = "public", panelOpen = false;
  var noteStatus = "", editingId = "";

  function readSet(key) {
    try {
      var value = JSON.parse(localStorage.getItem(key) || "[]");
      return new Set(Array.isArray(value) ? value.map(String) : []);
    } catch (e) { return new Set(); }
  }
  function writeSet(key, set) {
    try { localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-1000))); } catch (e) {}
  }
  function readNotes(key) {
    try {
      var value = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value) ? value.filter(function (n) { return n && typeof n === "object"; }) : [];
    } catch (e) { return []; }
  }
  function writeNotes() {
    try { localStorage.setItem(notesStoreKey, JSON.stringify(notes.slice(0, 100))); } catch (e) {}
  }
  function reminderKey(item) { return String(item.id || "") + ":" + String(item.revision || 1); }
  function make(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function addStyles() {
    if (document.getElementById("tg-reminder-style")) return;
    var style = make("style");
    style.id = "tg-reminder-style";
    style.textContent = [
      ".tg-reminder-launcher{position:fixed;z-index:99990;inset-inline-end:16px;bottom:16px;border:1px solid var(--line,rgba(130,140,160,.4));border-radius:999px;padding:11px 16px;background:color-mix(in srgb,var(--card,#fff) 91%,transparent);color:var(--text,#202534);box-shadow:0 10px 34px rgba(0,0,0,.18);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);font:inherit;font-size:.86rem;font-weight:800;cursor:pointer}",
      ".tg-reminder-launcher span{display:inline-grid;place-items:center;min-width:20px;height:20px;margin-inline-start:6px;padding:0 5px;border-radius:99px;background:var(--c1,#0f766e);color:#fff;font-size:.72rem}",
      ".tg-reminder-dock{position:fixed;z-index:99991;inset-inline-end:16px;bottom:68px;width:min(390px,calc(100vw - 32px));max-height:min(66vh,620px);display:flex;flex-direction:column;gap:11px;padding:14px;border:1px solid var(--line,rgba(130,140,160,.35));border-radius:18px;background:color-mix(in srgb,var(--card,#fff) 94%,transparent);color:var(--text,#202534);box-shadow:0 18px 50px rgba(0,0,0,.22);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);font:inherit}",
      ".tg-reminder-dock[hidden],.tg-reminder-launcher[hidden]{display:none!important}",
      ".tg-reminder-head{display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:800}",
      ".tg-reminder-headline{display:flex;align-items:center;gap:8px;min-width:0}",
      ".tg-reminder-bell{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;background:color-mix(in srgb,var(--c1,#0f766e) 14%,transparent);font-size:17px;flex:none}",
      ".tg-reminder-close{border:0;background:transparent;color:inherit;font:inherit;font-size:1.3rem;cursor:pointer;padding:0 6px}",
      ".tg-reminder-tabs{display:flex;gap:7px;border-bottom:1px solid var(--line,rgba(130,140,160,.3));padding-bottom:8px}",
      ".tg-reminder-tab{border:1px solid var(--line,rgba(130,140,160,.35));border-radius:10px;padding:7px 11px;background:transparent;color:inherit;font:inherit;font-size:.8rem;cursor:pointer}",
      ".tg-reminder-tab[aria-selected=true]{background:var(--c1,#0f766e);border-color:var(--c1,#0f766e);color:white;font-weight:800}",
      ".tg-reminder-list{display:grid;gap:8px;overflow:auto;overscroll-behavior:contain;padding-inline-end:2px;min-height:48px}",
      ".tg-reminder-item{border:1px solid var(--line,rgba(130,140,160,.3));border-radius:13px;padding:11px;background:color-mix(in srgb,var(--bg,#fff) 72%,transparent);display:grid;gap:7px}",
      ".tg-reminder-item.important{border-inline-start:4px solid #d97706}",
      ".tg-reminder-title{font-weight:800;font-size:.92rem;line-height:1.6}",
      ".tg-reminder-text{font-size:.84rem;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--text,#202534)}",
      ".tg-reminder-meta{font-size:.72rem;color:var(--muted,#73798a)}",
      ".tg-reminder-actions{display:flex;gap:7px;align-items:center;justify-content:space-between;flex-wrap:wrap}",
      ".tg-reminder-done,.tg-reminder-save{border:0;border-radius:10px;padding:7px 14px;background:linear-gradient(135deg,var(--c1,#0f766e),var(--c2,#0d9488));color:#fff;font:inherit;font-size:.82rem;font-weight:800;cursor:pointer}",
      ".tg-reminder-enable,.tg-reminder-small{border:1px solid var(--line,rgba(130,140,160,.35));border-radius:10px;padding:6px 10px;background:transparent;color:inherit;font:inherit;font-size:.75rem;cursor:pointer}",
      ".tg-reminder-status{font-size:.72rem;color:var(--muted,#73798a);line-height:1.6}",
      ".tg-reminder-empty{padding:14px;text-align:center;color:var(--muted,#73798a);font-size:.83rem;line-height:1.8;border:1px dashed var(--line,rgba(130,140,160,.35));border-radius:12px}",
      ".tg-notes-form{display:grid;gap:8px}",
      ".tg-notes-input,.tg-notes-textarea{width:100%;box-sizing:border-box;border:1px solid var(--line,rgba(130,140,160,.4));border-radius:10px;background:var(--bg,#fff);color:var(--text,#202534);padding:9px 11px;font:inherit;font-size:.84rem;outline-offset:2px}",
      ".tg-notes-textarea{min-height:88px;resize:vertical;line-height:1.7}",
      ".tg-notes-item-actions{display:flex;gap:6px;flex-wrap:wrap}",
      ".tg-reminder-private{font-size:.72rem;color:var(--muted,#73798a);line-height:1.7}",
      "@media(max-width:700px){.tg-reminder-launcher{inset-inline-end:9px;bottom:calc(5rem + env(safe-area-inset-bottom));padding:10px 13px}.tg-reminder-dock{inset-inline:8px;bottom:calc(8.2rem + env(safe-area-inset-bottom));width:auto;max-height:58vh;padding:11px;border-radius:15px}}",
      "@media(prefers-reduced-motion:no-preference){.tg-reminder-dock{animation:tgReminderIn .2s ease-out}@keyframes tgReminderIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}}"
    ].join("\n");
    document.head.appendChild(style);
  }
  function ensureHost() {
    if (host && host.isConnected) return host;
    addStyles();
    host = make("aside", "tg-reminder-dock");
    host.setAttribute("role", "region");
    host.setAttribute("aria-label", "التذكيرات والملاحظات الخاصة");
    document.body.appendChild(host);
    return host;
  }
  function ensureLauncher() {
    if (launcher && launcher.isConnected) return launcher;
    addStyles();
    launcher = make("button", "tg-reminder-launcher", "🔔 التذكيرات");
    launcher.type = "button";
    launcher.setAttribute("aria-expanded", "false");
    launcher.addEventListener("click", function () {
      panelOpen = !panelOpen;
      render();
    });
    document.body.appendChild(launcher);
    return launcher;
  }
  function getToken() {
    try {
      if (window.TGAuth && typeof window.TGAuth.token === "function") return Promise.resolve(window.TGAuth.token()).catch(function () { return null; });
      if (window.TG && typeof window.TG.getIdToken === "function") return Promise.resolve(window.TG.getIdToken()).catch(function () { return null; });
    } catch (e) {}
    return Promise.resolve(null);
  }
  function authHeaders(token) { return { "Authorization": "Bearer " + token, "Content-Type": "application/json" }; }
  function tokenUid(token) {
    try {
      var part = String(token || "").split(".")[1];
      if (!part) return "";
      var normalized = part.replace(/-/g, "+").replace(/_/g, "/");
      normalized += "=".repeat((4 - normalized.length % 4) % 4);
      var claims = JSON.parse(atob(normalized));
      return String(claims.sub || "");
    } catch (e) { return ""; }
  }
  async function resolveIdentity() {
    var token = await getToken();
    var uid = tokenUid(token);
    var newDoneKey = uid ? "tg:reminders:done:user:" + uid : GUEST_DONE_KEY;
    var newNotesKey = uid ? "tg:reminders:notes:user:" + uid : GUEST_NOTES_KEY;
    if (newDoneKey !== doneStoreKey || newNotesKey !== notesStoreKey) {
      doneStoreKey = newDoneKey;
      notesStoreKey = newNotesKey;
      done = readSet(doneStoreKey);
      notes = readNotes(notesStoreKey);
      activeUid = uid;
      remoteSynced = false;
      noteStatus = "";
      render();
    }
    return { token: token, uid: uid };
  }
  async function syncDone(force) {
    if (syncing || !worker || (remoteSynced && !force)) return;
    syncing = true;
    try {
      var identity = await resolveIdentity();
      var token = identity.token;
      if (!token || !identity.uid) return;
      var response = await fetch(worker + "/api/reminders/done", { headers: authHeaders(token), cache: "no-store" });
      if (!response.ok) return;
      var result = await response.json();
      (Array.isArray(result.doneKeys) ? result.doneKeys : []).forEach(function (key) { done.add(String(key)); });
      writeSet(doneStoreKey, done);
      var save = await fetch(worker + "/api/reminders/done", {
        method: "PUT", headers: authHeaders(token),
        body: JSON.stringify({ doneKeys: Array.from(done).slice(-1000) })
      });
      if (save.ok) { remoteSynced = true; writeSet(doneStoreKey, done); }
    } catch (e) {
      // Retain local completion state and retry on a later refresh.
    } finally { syncing = false; }
  }
  function mergeNotes(local, remote) {
    var byId = {};
    (remote || []).concat(local || []).forEach(function (n) {
      if (!n || !n.id) return;
      var previous = byId[String(n.id)];
      if (!previous || String(n.updatedAt || n.createdAt || "") >= String(previous.updatedAt || previous.createdAt || "")) byId[String(n.id)] = n;
    });
    return Object.keys(byId).map(function (id) { return byId[id]; })
      .sort(function (a, b) { return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")); })
      .slice(0, 100);
  }
  async function syncNotes() {
    var identity = await resolveIdentity();
    if (!identity.uid || !identity.token || !worker) {
      notes = readNotes(notesStoreKey);
      render();
      return;
    }
    try {
      var response = await fetch(worker + "/api/reminders/notes", { headers: authHeaders(identity.token), cache: "no-store" });
      if (!response.ok) {
        var issue = await response.json().catch(function () { return {}; });
        throw new Error(issue.error && issue.error.message || "تعذّر تحميل ملاحظات الحساب.");
      }
      var result = await response.json();
      notes = mergeNotes(notes, Array.isArray(result.notes) ? result.notes : []);
      writeNotes();
      var saved = await fetch(worker + "/api/reminders/notes", {
        method: "PUT", headers: authHeaders(identity.token),
        body: JSON.stringify({ notes: notes })
      });
      if (!saved.ok) {
        var saveIssue = await saved.json().catch(function () { return {}; });
        throw new Error(saveIssue.error && saveIssue.error.message || "تعذّر مزامنة الملاحظات.");
      }
      var savedResult = await saved.json();
      notes = Array.isArray(savedResult.notes) ? savedResult.notes : notes;
      writeNotes();
      noteStatus = "تمت مزامنة ملاحظاتك مع حسابك.";
    } catch (e) {
      noteStatus = "تعذّرت المزامنة الآن؛ حُفظت الملاحظات على هذا الجهاز مؤقتاً.";
    }
    render();
  }
  async function saveNotes() {
    writeNotes();
    var identity = await resolveIdentity();
    if (!identity.uid || !identity.token || !worker) {
      noteStatus = "حُفظت على هذا المتصفح فقط. سجّل الدخول لمزامنتها بين أجهزتك.";
      render();
      return;
    }
    try {
      var response = await fetch(worker + "/api/reminders/notes", {
        method: "PUT", headers: authHeaders(identity.token),
        body: JSON.stringify({ notes: notes })
      });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(result.error && result.error.message || "تعذّر حفظ الملاحظات.");
      notes = Array.isArray(result.notes) ? result.notes : notes;
      writeNotes();
      noteStatus = "حُفظت ملاحظاتك في حسابك بنجاح.";
    } catch (e) {
      noteStatus = "تعذّر الاتصال بالخادم؛ احتفظنا بنسخة على هذا الجهاز وسنحاول المزامنة لاحقاً.";
    }
    render();
  }
  function notifyNew(items) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    var fresh = items.filter(function (item) { return !seen.has(reminderKey(item)); });
    if (document.visibilityState !== "hidden" || !fresh.length) return;
    fresh.slice(0, 2).forEach(function (item) {
      try {
        var notification = new Notification(item.title || "تذكير جديد", {
          body: String(item.message || "").slice(0, 180),
          tag: "tg-reminder-" + item.id, renotify: false, silent: false
        });
        notification.onclick = function () { window.focus(); notification.close(); };
      } catch (e) {}
    });
  }
  function requestNotifications(button, status) {
    if (!("Notification" in window)) {
      status.textContent = "إشعارات سطح المكتب غير مدعومة في هذا المتصفح.";
      return;
    }
    if (Notification.permission === "granted") {
      status.textContent = "إشعارات سطح المكتب مفعّلة.";
      button.hidden = true;
      return;
    }
    if (Notification.permission === "denied") {
      status.textContent = "الإشعارات محظورة من إعدادات المتصفح. اسمح بها من إعدادات الموقع.";
      button.hidden = true;
      return;
    }
    Notification.requestPermission().then(function (permission) {
      if (permission === "granted") {
        status.textContent = "تم تفعيل إشعارات سطح المكتب.";
        button.hidden = true;
        try { new Notification("تم تفعيل التذكيرات", { body: "ستصلك تنبيهات عند نشر تذكير جديد ما دامت الصفحة مفتوحة." }); } catch (e) {}
      } else status.textContent = "لم يتم منح إذن الإشعارات.";
    });
  }
  function addNotificationsControl(box) {
    if (!("Notification" in window) || Notification.permission !== "default") return;
    var button = make("button", "tg-reminder-enable", "تفعيل إشعارات الجهاز");
    button.type = "button";
    var status = make("span", "tg-reminder-status");
    button.addEventListener("click", function () { requestNotifications(button, status); });
    box.appendChild(button);
    box.appendChild(status);
  }
  function renderPublic(box) {
    var pending = active.filter(function (item) { return !done.has(reminderKey(item)); });
    if (!pending.length) box.appendChild(make("div", "tg-reminder-empty", "لا توجد تذكيرات عامة معلّقة حالياً."));
    var list = make("div", "tg-reminder-list");
    pending.forEach(function (item) {
      var card = make("article", "tg-reminder-item" + (item.priority === "important" ? " important" : ""));
      card.appendChild(make("div", "tg-reminder-title", item.title));
      card.appendChild(make("div", "tg-reminder-text", item.message));
      if (item.expiresAt) {
        var expiry = new Date(item.expiresAt);
        if (!Number.isNaN(expiry.getTime())) card.appendChild(make("div", "tg-reminder-meta", "آخر موعد: " + new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" }).format(expiry)));
      }
      var actions = make("div", "tg-reminder-actions");
      var doneButton = make("button", "tg-reminder-done", "تم");
      doneButton.type = "button";
      doneButton.addEventListener("click", function () {
        done.add(reminderKey(item)); writeSet(doneStoreKey, done); remoteSynced = false;
        render(); syncDone(true);
      });
      actions.appendChild(doneButton);
      card.appendChild(actions);
      list.appendChild(card);
    });
    box.appendChild(list);
    addNotificationsControl(box);
  }
  function renderNotes(box) {
    var form = make("form", "tg-notes-form");
    var title = make("input", "tg-notes-input");
    title.type = "text"; title.maxLength = 120; title.required = true;
    title.placeholder = "عنوان الملاحظة";
    var body = make("textarea", "tg-notes-textarea");
    body.maxLength = 3000; body.required = true; body.placeholder = "اكتب ملاحظتك هنا...";
    var actions = make("div", "tg-reminder-actions");
    var save = make("button", "tg-reminder-save", editingId ? "حفظ التعديل" : "إضافة ملاحظة");
    save.type = "submit";
    actions.appendChild(save);
    if (editingId) {
      var cancel = make("button", "tg-reminder-small", "إلغاء التعديل");
      cancel.type = "button";
      cancel.addEventListener("click", function () { editingId = ""; render(); });
      actions.appendChild(cancel);
    }
    form.appendChild(title); form.appendChild(body); form.appendChild(actions);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var t = title.value.trim(), txt = body.value.trim();
      if (!t || !txt) return;
      var now = new Date().toISOString();
      if (editingId) {
        notes = notes.map(function (n) {
          return n.id === editingId ? { id: n.id, title: t, text: txt, createdAt: n.createdAt || now, updatedAt: now } : n;
        });
        editingId = "";
      } else {
        if (notes.length >= 100) { noteStatus = "وصلت إلى الحد الأقصى وهو 100 ملاحظة."; render(); return; }
        var id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : ("n" + Date.now() + Math.random().toString(36).slice(2, 9));
        notes.unshift({ id: id, title: t, text: txt, createdAt: now, updatedAt: now });
      }
      noteStatus = "جارٍ حفظ الملاحظة...";
      saveNotes();
    });
    var hint = make("div", "tg-reminder-private", activeUid
      ? "هذه الملاحظات خاصة بحسابك، ولا تظهر لبقية المستخدمين. تتم مزامنتها عند توفر الاتصال."
      : "أنت تستخدم الموقع دون تسجيل الدخول؛ تحفظ ملاحظاتك في هذا المتصفح فقط. سجّل الدخول لحفظها في حسابك ومزامنتها بين الأجهزة.");
    box.appendChild(form);
    box.appendChild(hint);
    if (noteStatus) box.appendChild(make("div", "tg-reminder-status", noteStatus));
    if (!notes.length) {
      box.appendChild(make("div", "tg-reminder-empty", "لم تضف أي ملاحظات بعد. اكتب ملاحظتك في الأعلى."));
      return;
    }
    var list = make("div", "tg-reminder-list");
    notes.slice().sort(function (a, b) { return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")); }).forEach(function (note) {
      var card = make("article", "tg-reminder-item");
      card.appendChild(make("div", "tg-reminder-title", note.title));
      card.appendChild(make("div", "tg-reminder-text", note.text));
      var metaDate = note.updatedAt || note.createdAt;
      if (metaDate && Number.isFinite(Date.parse(metaDate))) {
        card.appendChild(make("div", "tg-reminder-meta", "آخر تحديث: " + new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" }).format(new Date(metaDate))));
      }
      var row = make("div", "tg-notes-item-actions");
      var edit = make("button", "tg-reminder-small", "تعديل");
      edit.type = "button";
      edit.addEventListener("click", function () {
        editingId = note.id;
        render();
        var inputs = host.querySelectorAll(".tg-notes-input,.tg-notes-textarea");
        if (inputs[0]) inputs[0].value = note.title;
        if (inputs[1]) inputs[1].value = note.text;
        if (inputs[0]) inputs[0].focus();
      });
      var remove = make("button", "tg-reminder-small", "حذف");
      remove.type = "button";
      remove.addEventListener("click", function () {
        if (!window.confirm("هل تريد حذف هذه الملاحظة؟")) return;
        notes = notes.filter(function (n) { return n.id !== note.id; });
        if (editingId === note.id) editingId = "";
        noteStatus = "جارٍ حفظ التغييرات...";
        saveNotes();
      });
      row.appendChild(edit); row.appendChild(remove); card.appendChild(row); list.appendChild(card);
    });
    box.appendChild(list);
  }
  function render() {
    var button = ensureLauncher();
    var pendingCount = active.filter(function (item) { return !done.has(reminderKey(item)); }).length;
    button.textContent = "🔔 التذكيرات";
    if (pendingCount) button.appendChild(make("span", "", String(pendingCount)));
    button.setAttribute("aria-expanded", String(panelOpen));
    var box = ensureHost();
    box.hidden = !panelOpen;
    if (!panelOpen) return;
    box.textContent = "";
    var head = make("div", "tg-reminder-head");
    var headline = make("div", "tg-reminder-headline");
    headline.appendChild(make("span", "tg-reminder-bell", "🔔"));
    headline.appendChild(make("span", "", "التذكيرات وملاحظاتي"));
    head.appendChild(headline);
    var close = make("button", "tg-reminder-close", "×");
    close.type = "button"; close.setAttribute("aria-label", "إغلاق");
    close.addEventListener("click", function () { panelOpen = false; render(); });
    head.appendChild(close); box.appendChild(head);
    var tabs = make("div", "tg-reminder-tabs");
    var publicTab = make("button", "tg-reminder-tab", "التذكيرات العامة" + (pendingCount ? " (" + pendingCount + ")" : ""));
    publicTab.type = "button"; publicTab.setAttribute("aria-selected", String(tab === "public"));
    publicTab.addEventListener("click", function () { tab = "public"; render(); });
    var notesTab = make("button", "tg-reminder-tab", "ملاحظاتي" + (notes.length ? " (" + notes.length + ")" : ""));
    notesTab.type = "button"; notesTab.setAttribute("aria-selected", String(tab === "notes"));
    notesTab.addEventListener("click", function () { tab = "notes"; render(); });
    tabs.appendChild(publicTab); tabs.appendChild(notesTab); box.appendChild(tabs);
    if (tab === "public") renderPublic(box); else renderNotes(box);
  }
  async function refresh() {
    if (!worker) { render(); return; }
    try {
      var response = await fetch(worker + "/api/reminders", { cache: "no-store", headers: { "Accept": "application/json" } });
      if (!response.ok) throw new Error("reminders request failed");
      var result = await response.json();
      var items = Array.isArray(result.reminders) ? result.reminders : [];
      notifyNew(items);
      items.forEach(function (item) { seen.add(reminderKey(item)); });
      writeSet(SEEN_KEY, seen);
      active = items;
      render();
      syncDone(false);
    } catch (error) {
      render();
    }
  }
  async function init() {
    if (!document.body) return;
    render();
    await resolveIdentity();
    await Promise.all([refresh(), syncNotes()]);
    if (pollId) clearInterval(pollId);
    pollId = setInterval(function () { refresh(); syncNotes(); }, 60000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") { refresh(); syncNotes(); }
    });
  }

  window.TGReminders = { init: init, refresh: refresh, open: function () { panelOpen = true; render(); } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();