/* Shared public reminder surface for Blogger and the tools portal.
   Completion is personal: Firebase users sync across both sites; guests use browser storage.
   Desktop notifications require a user gesture and permission. */
(function () {
  "use strict";
  if (window.__TGReminderStarted) return;
  window.__TGReminderStarted = true;

  var script = document.currentScript;
  var cfg = window.TGC || {};
  var worker = String((script && script.getAttribute("data-worker")) || cfg["رابط خادم الذكاء الاصطناعي"] || "").trim().replace(/\/+$/, "");
  var GUEST_DONE_KEY = "tg:reminders:done:guest:v1";
  var SEEN_KEY = "tg:reminders:seen:v1";
  var doneStoreKey = GUEST_DONE_KEY;
  var done = readSet(doneStoreKey);
  var activeUid = "";
  var seen = readSet(SEEN_KEY);
  var host = null, pollId = null, syncing = false, remoteSynced = false, lastError = "";
  var active = [];

  function readSet(key) {
    try {
      var value = JSON.parse(localStorage.getItem(key) || "[]");
      return new Set(Array.isArray(value) ? value.map(String) : []);
    } catch (e) { return new Set(); }
  }
  function writeSet(key, set) {
    try { localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-1000))); } catch (e) {}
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
      ".tg-reminder-dock{position:fixed;z-index:99990;inset-inline-end:16px;bottom:16px;width:min(370px,calc(100vw - 32px));max-height:min(48vh,520px);display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--line,rgba(130,140,160,.35));border-radius:18px;background:color-mix(in srgb,var(--card,#fff) 88%,transparent);color:var(--text,#202534);box-shadow:0 18px 50px rgba(0,0,0,.2);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);font:inherit;}",
      ".tg-reminder-dock[hidden]{display:none!important}",
      ".tg-reminder-head{display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:800;}",
      ".tg-reminder-headline{display:flex;align-items:center;gap:8px;min-width:0;}",
      ".tg-reminder-bell{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;background:color-mix(in srgb,var(--c1,#0f766e) 14%,transparent);font-size:17px;flex:none;}",
      ".tg-reminder-count{font-size:.75rem;border-radius:99px;padding:3px 9px;background:color-mix(in srgb,var(--c2,#0d9488) 15%,transparent);color:var(--link,var(--c1,#0f766e));white-space:nowrap;}",
      ".tg-reminder-list{display:grid;gap:8px;overflow:auto;overscroll-behavior:contain;padding-inline-end:2px;}",
      ".tg-reminder-item{border:1px solid var(--line,rgba(130,140,160,.3));border-radius:13px;padding:11px;background:color-mix(in srgb,var(--bg,#fff) 72%,transparent);display:grid;gap:7px;}",
      ".tg-reminder-item.important{border-inline-start:4px solid #d97706;}",
      ".tg-reminder-title{font-weight:800;font-size:.92rem;line-height:1.6;}",
      ".tg-reminder-text{font-size:.84rem;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--text,#202534);}",
      ".tg-reminder-meta{font-size:.72rem;color:var(--muted,#73798a);}",
      ".tg-reminder-actions{display:flex;gap:7px;align-items:center;justify-content:space-between;flex-wrap:wrap;}",
      ".tg-reminder-done{border:0;border-radius:10px;padding:7px 14px;background:linear-gradient(135deg,var(--c1,#0f766e),var(--c2,#0d9488));color:#fff;font:inherit;font-size:.82rem;font-weight:800;cursor:pointer;}",
      ".tg-reminder-enable{border:1px solid var(--line,rgba(130,140,160,.35));border-radius:10px;padding:6px 10px;background:transparent;color:inherit;font:inherit;font-size:.75rem;cursor:pointer;}",
      ".tg-reminder-status{font-size:.72rem;color:var(--muted,#73798a);}",
      "@media(max-width:700px){.tg-reminder-dock{inset-inline:8px;bottom:calc(5rem + env(safe-area-inset-bottom));width:auto;max-height:42vh;padding:11px;border-radius:15px;}}",
      "@media(prefers-reduced-motion:no-preference){.tg-reminder-dock{animation:tgReminderIn .22s ease-out}@keyframes tgReminderIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}}"
    ].join("\n");
    document.head.appendChild(style);
  }
  function ensureHost() {
    if (host && host.isConnected) return host;
    addStyles();
    host = make("aside", "tg-reminder-dock");
    host.setAttribute("role", "region");
    host.setAttribute("aria-label", "التذكيرات المعلقة");
    document.body.appendChild(host);
    return host;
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
    var key = uid ? "tg:reminders:done:user:" + uid : GUEST_DONE_KEY;
    if (key !== doneStoreKey) {
      doneStoreKey = key;
      done = readSet(doneStoreKey);
      activeUid = uid;
      remoteSynced = false;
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
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify({ doneKeys: Array.from(done).slice(-1000) })
      });
      if (save.ok) { remoteSynced = true; writeSet(doneStoreKey, done); }
    } catch (e) {
      // Keep the local completion state; a later refresh will retry the sync.
    } finally { syncing = false; }
  }

  function notifyNew(items) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    var fresh = items.filter(function (item) { return !seen.has(reminderKey(item)); });
    if (document.visibilityState !== "hidden" || !fresh.length) return;
    fresh.slice(0, 2).forEach(function (item) {
      try {
        var notification = new Notification(item.title || "تذكير جديد", {
          body: String(item.message || "").slice(0, 180),
          tag: "tg-reminder-" + item.id,
          renotify: false,
          silent: false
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
      } else {
        status.textContent = "لم يتم منح إذن الإشعارات.";
      }
    });
  }

  function render() {
    var pending = active.filter(function (item) { return !done.has(reminderKey(item)); });
    if (!pending.length) {
      if (host) host.remove();
      host = null;
      return;
    }
    var box = ensureHost();
    box.textContent = "";
    var head = make("div", "tg-reminder-head");
    var headline = make("div", "tg-reminder-headline");
    headline.appendChild(make("span", "tg-reminder-bell", "🔔"));
    headline.appendChild(make("span", "", "تذكيرات معلّقة"));
    head.appendChild(headline);
    head.appendChild(make("span", "tg-reminder-count", pending.length + " بانتظار الإنجاز"));
    box.appendChild(head);

    var list = make("div", "tg-reminder-list");
    pending.forEach(function (item) {
      var card = make("article", "tg-reminder-item" + (item.priority === "important" ? " important" : ""));
      card.appendChild(make("div", "tg-reminder-title", item.title));
      card.appendChild(make("div", "tg-reminder-text", item.message));
      if (item.expiresAt) {
        var expiry = new Date(item.expiresAt);
        if (!Number.isNaN(expiry.getTime())) {
          card.appendChild(make("div", "tg-reminder-meta", "آخر موعد: " + new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" }).format(expiry)));
        }
      }
      var actions = make("div", "tg-reminder-actions");
      var doneButton = make("button", "tg-reminder-done", "تم");
      doneButton.type = "button";
      doneButton.addEventListener("click", function () {
        done.add(reminderKey(item));
        writeSet(doneStoreKey, done);
        remoteSynced = false;
        render();
        syncDone(true);
      });
      actions.appendChild(doneButton);
      if ("Notification" in window && Notification.permission !== "granted" && Notification.permission !== "denied") {
        var enable = make("button", "tg-reminder-enable", "تفعيل الإشعارات");
        enable.type = "button";
        enable.addEventListener("click", function () {
          var status = card.querySelector(".tg-reminder-status");
          requestNotifications(enable, status);
        });
        actions.appendChild(enable);
      } else if ("Notification" in window && Notification.permission === "denied") {
        actions.appendChild(make("span", "tg-reminder-meta", "إشعارات المتصفح محظورة"));
      }
      card.appendChild(actions);
      var status = make("div", "tg-reminder-status");
      status.setAttribute("aria-live", "polite");
      card.appendChild(status);
      list.appendChild(card);
    });
    box.appendChild(list);
  }

  async function refresh() {
    if (!worker) return;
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
      lastError = "";
      syncDone(false);
    } catch (error) {
      lastError = error && error.message || "تعذّر تحميل التذكيرات";
      // The rest of the site remains available if the reminders service is offline.
    }
  }

  function init() {
    if (!document.body || !worker) return;
    refresh();
    syncDone(false);
    if (pollId) clearInterval(pollId);
    pollId = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") refresh();
    });
  }

  window.TGReminders = { init: init, refresh: refresh };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
