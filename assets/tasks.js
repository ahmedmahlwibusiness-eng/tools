/* Personal task manager for Tools Center. */
(function () {
  "use strict";
  if (window.__TGTaskManagerStarted) return;
  window.__TGTaskManagerStarted = true;
  var script = document.currentScript;
  var cfg = window.TG && window.TG.C || {};
  var worker = String(script && script.getAttribute("data-worker") || cfg["رابط خادم الأدوات"] || cfg["رابط خادم الذكاء الاصطناعي"] || "").trim().replace(/\/+$/, "");
  var prefix = "tg:todo:v1:";
  var intervals = [5, 10, 15, 30, 60, 180, 360, 720, 1440];
  var state = {
    uid: "", token: null, key: prefix + "guest", tasks: [], lists: [],
    view: "myday", listId: "", search: "", open: false, detailId: "",
    saving: false, saveAgain: false, saveTimer: null, pollTimer: null, identityTimer: null,
    pushAvailable: false, pushEnabled: false, pushBusy: false, notified: {},
    system: [], systemDone: new Set(), launcher: null, overlay: null, dialog: null,
    nav: null, main: null, detail: null, status: ""
  };
  function el(tag, cls, value) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined && value !== null) n.textContent = String(value);
    return n;
  }
  function btn(label, cls, fn, title) {
    var b = el("button", cls || "todo-btn", label);
    b.type = "button";
    if (title) { b.title = title; b.setAttribute("aria-label", title); }
    if (fn) b.addEventListener("click", fn);
    return b;
  }
  function id(prefix) {
    try { return (prefix || "t") + "_" + crypto.randomUUID().replace(/-/g, ""); }
    catch (_) { return (prefix || "t") + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 9); }
  }
  function now() { return new Date().toISOString(); }
  function localKey(value) {
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  }
  function toInput(value) {
    if (!value) return "";
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  function fromInput(value) {
    if (!value) return "";
    var d = new Date(value);
    return Number.isNaN(d.getTime()) ? "" : d.toISOString();
  }
  function labelDate(value) {
    if (!value) return "";
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    var today = localKey(new Date()), tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    var day = localKey(d) === today ? "اليوم" : localKey(d) === localKey(tomorrow) ? "غداً" : new Intl.DateTimeFormat("ar", { dateStyle: "medium" }).format(d);
    return day + "، " + new Intl.DateTimeFormat("ar", { timeStyle: "short" }).format(d);
  }
  function token() {
    try {
      if (window.TGAuth && typeof window.TGAuth.token === "function") return Promise.resolve(window.TGAuth.token()).catch(function () { return null; });
      if (window.TG && typeof window.TG.getIdToken === "function") return Promise.resolve(window.TG.getIdToken()).catch(function () { return null; });
    } catch (_) {}
    return Promise.resolve(null);
  }
  function uidFromToken(value) {
    try {
      var p = String(value || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      p += "=".repeat((4 - p.length % 4) % 4);
      return String(JSON.parse(atob(p)).sub || "");
    } catch (_) { return ""; }
  }
  function headers() { return { "Authorization": "Bearer " + state.token, "Content-Type": "application/json", "Accept": "application/json" }; }
  function normalizeTask(raw) {
    raw = raw && typeof raw === "object" ? raw : {};
    return {
      id: String(raw.id || id()), title: String(raw.title || "").trim().slice(0, 160),
      notes: String(raw.notes || "").slice(0, 5000), listId: String(raw.listId || "inbox"),
      myDay: raw.myDay === true, important: raw.important === true, completed: raw.completed === true,
      completedAt: String(raw.completedAt || ""), deleted: raw.deleted === true,
      dueAt: String(raw.dueAt || ""), reminderAt: String(raw.reminderAt || ""),
      reminderSentAt: String(raw.reminderSentAt || ""),
      repeatRule: ["daily", "weekly", "monthly", "yearly"].indexOf(raw.repeatRule) >= 0 ? raw.repeatRule : "none",
      repeatEveryMinutes: intervals.indexOf(Number(raw.repeatEveryMinutes)) >= 0 ? Number(raw.repeatEveryMinutes) : 0,
      repeatPaused: raw.repeatPaused === true, nextNotificationAt: String(raw.nextNotificationAt || ""),
      steps: Array.isArray(raw.steps) ? raw.steps.slice(0, 50).map(function (s) {
        return { id: String(s && s.id || id("s")), text: String(s && s.text || "").slice(0, 200), done: !!(s && s.done) };
      }).filter(function (s) { return s.text; }) : [],
      tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 10).map(function (x) { return String(x || "").trim().slice(0, 30); }).filter(Boolean) : [],
      createdAt: String(raw.createdAt || now()), updatedAt: String(raw.updatedAt || now())
    };
  }
  function normalizeList(raw) {
    return {
      id: String(raw && raw.id || id("l")), name: String(raw && raw.name || "قائمة جديدة").trim().slice(0, 60),
      color: /^#[0-9a-f]{6}$/i.test(String(raw && raw.color || "")) ? raw.color : "#0f8b83",
      deleted: !!(raw && raw.deleted), createdAt: String(raw && raw.createdAt || now()), updatedAt: String(raw && raw.updatedAt || now())
    };
  }
  function merge(local, remote, norm) {
    var map = new Map();
    (remote || []).concat(local || []).forEach(function (raw) {
      if (!raw || !raw.id) return;
      var value = norm(raw), old = map.get(value.id);
      if (!old || String(value.updatedAt || value.createdAt) >= String(old.updatedAt || old.createdAt)) map.set(value.id, value);
    });
    return Array.from(map.values()).sort(function (a, b) { return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)); });
  }
  function readLocal() {
    try {
      var data = JSON.parse(localStorage.getItem(state.key) || "{}");
      state.tasks = (Array.isArray(data.tasks) ? data.tasks : []).map(normalizeTask);
      state.lists = (Array.isArray(data.lists) ? data.lists : []).map(normalizeList);
    } catch (_) { state.tasks = []; state.lists = []; }
  }
  function writeLocal() {
    try { localStorage.setItem(state.key, JSON.stringify({ tasks: state.tasks, lists: state.lists, savedAt: now() })); }
    catch (_) { setStatus("مساحة الحفظ المحلية ممتلئة؛ احذف بعض المهام القديمة."); }
  }
  function setStatus(text) {
    state.status = text || "";
    var node = state.dialog && state.dialog.querySelector(".todo-status");
    if (node) node.textContent = state.status;
    updateBadge();
  }
  function updateBadge() {
    if (!state.launcher) return;
    var n = state.tasks.filter(function (t) { return !t.deleted && !t.completed; }).length;
    var badge = state.launcher.querySelector(".todo-badge");
    if (n && !badge) { badge = el("span", "todo-badge", n); state.launcher.appendChild(badge); }
    else if (badge && n) badge.textContent = n;
    else if (badge) badge.remove();
    state.launcher.setAttribute("aria-label", "مهامي، " + n + " مهمة غير مكتملة");
  }
  async function syncIdentity(force) {
    var nextToken = await token(), nextUid = uidFromToken(nextToken);
    if (!force && nextUid === state.uid && state.key === prefix + (nextUid || "guest")) { state.token = nextToken; return; }
    if (state.key) writeLocal();
    state.uid = nextUid; state.token = nextToken; state.key = prefix + (nextUid || "guest");
    readLocal(); render();
    if (state.uid && state.token) await loadServer();
    if (!state.uid) setStatus("الحفظ محلي على هذا الجهاز فقط. سجّل الدخول للمزامنة بين أجهزتك.");
  }
  async function loadServer() {
    if (!worker || !state.uid || !state.token) return;
    try {
      var response = await fetch(worker + "/api/tasks", { headers: headers(), cache: "no-store" });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(data.error && data.error.message || "تعذّر تحميل مهام الحساب.");
      var oldTasks = state.tasks, oldLists = state.lists;
      state.tasks = merge(oldTasks, data.tasks || [], normalizeTask);
      state.lists = merge(oldLists, data.lists || [], normalizeList);
      writeLocal();
      var localOnly = state.tasks.some(function (t) { return !(data.tasks || []).some(function (x) { return x.id === t.id; }); }) ||
        state.lists.some(function (x) { return !(data.lists || []).some(function (y) { return y.id === x.id; }); });
      if (localOnly) saveServer();
      else setStatus("مهامك متزامنة مع حسابك.");
      render();
    } catch (_) { setStatus("تعذّر الاتصال بالخادم؛ ستبقى مهامك محفوظة محلياً."); }
  }
  function saveSoon() {
    writeLocal(); updateBadge();
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveServer, 450);
  }
  async function saveServer() {
    if (!worker || !state.uid || !state.token) return;
    if (state.saving) { state.saveAgain = true; return; }
    state.saving = true;
    try {
      var response = await fetch(worker + "/api/tasks", {
        method: "PUT", headers: headers(),
        body: JSON.stringify({ tasks: state.tasks, lists: state.lists }), cache: "no-store"
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(data.error && data.error.message || "تعذّرت مزامنة المهام.");
      state.tasks = merge(state.tasks, data.tasks || [], normalizeTask);
      state.lists = merge(state.lists, data.lists || [], normalizeList);
      writeLocal(); setStatus("تم حفظ مهامك ومزامنتها مع الحساب.");
    } catch (_) { setStatus("تعذّرت المزامنة الآن؛ احتفظنا بنسخة محلية وسنحاول مجدداً."); }
    finally { state.saving = false; if (state.saveAgain) { state.saveAgain = false; saveServer(); } }
  }
  function activeTasks() { return state.tasks.filter(function (t) { return !t.deleted; }); }
  function counts() {
    var pending = activeTasks().filter(function (t) { return !t.completed; });
    return {
      myday: pending.filter(function (t) { return t.myDay; }).length,
      important: pending.filter(function (t) { return t.important; }).length,
      planned: pending.filter(function (t) { return !!t.dueAt; }).length,
      all: pending.length, completed: activeTasks().filter(function (t) { return t.completed; }).length,
      system: state.system.filter(function (x) { return !state.systemDone.has(String(x.id) + ":" + String(x.revision || 1)); }).length
    };
  }
  function viewTitle() {
    if (state.view === "list") {
      var list = state.lists.find(function (x) { return x.id === state.listId && !x.deleted; });
      return list ? list.name : "قائمتي";
    }
    return ({ myday: "يومي", important: "مهمة", planned: "مخطط لها", all: "جميع المهام", completed: "مكتملة", system: "تنبيهات النظام" })[state.view] || "يومي";
  }
  function visibleTasks() {
    var q = state.search.trim().toLocaleLowerCase();
    return activeTasks().filter(function (t) {
      var ok = state.view === "completed" ? t.completed : !t.completed;
      if (state.view === "myday") ok = !t.completed && t.myDay;
      else if (state.view === "important") ok = !t.completed && t.important;
      else if (state.view === "planned") ok = !t.completed && !!t.dueAt;
      else if (state.view === "list") ok = !t.completed && t.listId === state.listId;
      if (!ok) return false;
      return !q || (t.title + " " + t.notes + " " + t.tags.join(" ")).toLocaleLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) {
      if (a.important !== b.important) return a.important ? -1 : 1;
      if (a.dueAt && b.dueAt && a.dueAt !== b.dueAt) return a.dueAt.localeCompare(b.dueAt);
      if (a.dueAt && !b.dueAt) return -1;
      if (!a.dueAt && b.dueAt) return 1;
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
  }
  function newTask(title) {
    var name = String(title || "").trim(); if (!name) return;
    var t = normalizeTask({ id: id(), title: name, listId: state.view === "list" ? state.listId : "inbox", myDay: state.view === "myday" });
    state.tasks.unshift(t); state.detailId = t.id; saveSoon(); render();
  }
  function addList() {
    var name = window.prompt("اسم القائمة الجديدة:");
    if (!name || !name.trim()) return;
    var list = normalizeList({ id: id("l"), name: name.trim(), createdAt: now(), updatedAt: now() });
    state.lists.unshift(list); state.view = "list"; state.listId = list.id; saveSoon(); render();
  }
  function removeList(list) {
    if (!window.confirm("حذف القائمة «" + list.name + "»؟ ستُنقل مهامها إلى المهام الرئيسية.")) return;
    state.lists = state.lists.map(function (x) { return x.id === list.id ? Object.assign({}, x, { deleted: true, updatedAt: now() }) : x; });
    state.tasks = state.tasks.map(function (t) { return t.listId === list.id ? Object.assign({}, t, { listId: "inbox", updatedAt: now() }) : t; });
    state.view = "all"; state.listId = ""; saveSoon(); render();
  }
  function nextRepeat(task) {
    var d = new Date(task.dueAt || task.reminderAt || now());
    if (task.repeatRule === "daily") d.setDate(d.getDate() + 1);
    else if (task.repeatRule === "weekly") d.setDate(d.getDate() + 7);
    else if (task.repeatRule === "monthly") {
      var day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + 1);
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    } else if (task.repeatRule === "yearly") {
      var month = d.getMonth(), dayOfYear = d.getDate(); d.setDate(1); d.setFullYear(d.getFullYear() + 1); d.setMonth(month);
      d.setDate(Math.min(dayOfYear, new Date(d.getFullYear(), month + 1, 0).getDate()));
    }
    return d.toISOString();
  }
  function completeTask(task, done) {
    var stamp = now();
    state.tasks = state.tasks.map(function (t) {
      if (t.id !== task.id) return t;
      var change = { completed: done, completedAt: done ? stamp : "", updatedAt: stamp };
      if (t.repeatEveryMinutes) {
        change.repeatPaused = done;
        if (!done) { change.reminderAt = new Date(Date.now() + t.repeatEveryMinutes * 60000).toISOString(); change.nextNotificationAt = change.reminderAt; change.reminderSentAt = ""; }
      }
      return Object.assign({}, t, change);
    });
    if (done && task.repeatRule !== "none" && !task.repeatEveryMinutes) {
      state.tasks.unshift(normalizeTask(Object.assign({}, task, {
        id: id(), completed: false, completedAt: "", createdAt: stamp, updatedAt: stamp,
        dueAt: task.dueAt ? nextRepeat(task) : "",
        reminderAt: task.reminderAt ? nextRepeat(Object.assign({}, task, { dueAt: task.reminderAt, reminderAt: task.reminderAt })) : "",
        reminderSentAt: ""
      })));
    }
    saveSoon(); render();
  }
  function taskRow(task) {
    var row = el("article", "todo-task" + (task.completed ? " done" : ""));
    var check = el("input", "todo-check"); check.type = "checkbox"; check.checked = task.completed; check.setAttribute("aria-label", "إنجاز المهمة");
    check.addEventListener("change", function () { completeTask(task, check.checked); });
    row.appendChild(check);
    var open = btn("", "todo-task-main", function () { state.detailId = task.id; render(); });
    open.appendChild(el("strong", "", task.title));
    var meta = [];
    if (task.dueAt) meta.push("الاستحقاق: " + labelDate(task.dueAt));
    if (task.reminderAt) meta.push("تذكير: " + labelDate(task.reminderAt));
    if (task.steps.length) meta.push(task.steps.filter(function (x) { return x.done; }).length + "/" + task.steps.length + " خطوات");
    if (task.tags.length) meta.push(task.tags.join("، "));
    if (meta.length) open.appendChild(el("span", "todo-meta", meta.join(" • ")));
    row.appendChild(open);
    row.appendChild(btn(task.important ? "★" : "☆", "todo-star" + (task.important ? " active" : ""), function () {
      state.tasks = state.tasks.map(function (x) { return x.id === task.id ? Object.assign({}, x, { important: !x.important, updatedAt: now() }) : x; });
      saveSoon(); render();
    }, "تغيير أهمية المهمة"));
    row.appendChild(btn(task.myDay ? "☀" : "+ يومي", "todo-day", function () {
      state.tasks = state.tasks.map(function (x) { return x.id === task.id ? Object.assign({}, x, { myDay: !x.myDay, updatedAt: now() }) : x; });
      saveSoon(); render();
    }, "إضافة أو إزالة من يومي"));
    return row;
  }
  function input(name, type, value, placeholder) {
    var i = el(type === "textarea" ? "textarea" : "input", "todo-field");
    i.name = name; if (type !== "textarea") i.type = type;
    i.value = value || ""; if (placeholder) i.placeholder = placeholder;
    return i;
  }
  function detailPanel() {
    var task = state.detailId === "new" ? normalizeTask({}) : state.tasks.find(function (x) { return x.id === state.detailId && !x.deleted; });
    if (!task) { state.detailId = ""; return null; }
    var panel = el("aside", "todo-detail");
    var top = el("div", "todo-detail-top");
    top.appendChild(el("strong", "", state.detailId === "new" ? "مهمة جديدة" : "تفاصيل المهمة"));
    top.appendChild(btn("×", "todo-icon", function () { state.detailId = ""; render(); }, "إغلاق"));
    panel.appendChild(top);
    var form = el("form", "todo-detail-form");
    var title = input("title", "text", task.title, "عنوان المهمة"); title.required = true; title.maxLength = 160; form.appendChild(title);
    var notes = input("notes", "textarea", task.notes, "التفاصيل والملاحظات"); notes.rows = 3; notes.maxLength = 5000; form.appendChild(notes);
    var listLabel = el("label", "todo-label", "القائمة");
    var list = el("select", "todo-field"); list.name = "list";
    [["inbox", "المهام الرئيسية"]].concat(state.lists.filter(function (x) { return !x.deleted; }).map(function (x) { return [x.id, x.name]; })).forEach(function (x) {
      var opt = el("option", "", x[1]); opt.value = x[0]; list.appendChild(opt);
    });
    list.value = task.listId; listLabel.appendChild(list); form.appendChild(listLabel);
    var dueLabel = el("label", "todo-label", "تاريخ الاستحقاق");
    var due = input("due", "datetime-local", toInput(task.dueAt)); dueLabel.appendChild(due); form.appendChild(dueLabel);
    var reminderLabel = el("label", "todo-label", "موعد التذكير");
    var reminder = input("reminder", "datetime-local", toInput(task.reminderAt)); reminderLabel.appendChild(reminder); form.appendChild(reminderLabel);
    var repeatLabel = el("label", "todo-label", "تكرار المهمة");
    var repeat = el("select", "todo-field"); repeat.name = "repeat";
    [["none", "بدون تكرار"], ["daily", "يومياً"], ["weekly", "أسبوعياً"], ["monthly", "شهرياً"], ["yearly", "سنوياً"]].forEach(function (x) {
      var opt = el("option", "", x[1]); opt.value = x[0]; repeat.appendChild(opt);
    });
    var group = el("optgroup"); group.label = "تكرار التنبيه";
    intervals.forEach(function (n) { var o = el("option", ""); o.value = "minutes:" + n; o.textContent = n < 60 ? "كل " + n + " دقيقة" : "كل " + (n / 60) + " ساعة"; group.appendChild(o); });
    repeat.appendChild(group); repeat.value = task.repeatEveryMinutes ? "minutes:" + task.repeatEveryMinutes : task.repeatRule;
    repeatLabel.appendChild(repeat); form.appendChild(repeatLabel);
    var tagsLabel = el("label", "todo-label", "وسوم مفصولة بفواصل");
    var tags = input("tags", "text", task.tags.join(", "), "عاجل، مالية، مشروع"); tagsLabel.appendChild(tags); form.appendChild(tagsLabel);
    var stepsLabel = el("label", "todo-label", "الخطوات الفرعية (كل خطوة في سطر)");
    var steps = input("steps", "textarea", task.steps.map(function (x) { return (x.done ? "[x] " : "[ ] ") + x.text; }).join("\n"), "خطوة أولى\nخطوة ثانية"); steps.rows = 4; stepsLabel.appendChild(steps); form.appendChild(stepsLabel);
    var flags = el("div", "todo-flags");
    var myDay = el("input"); myDay.type = "checkbox"; myDay.checked = task.myDay;
    var myDayLabel = el("label", "todo-flag"); myDayLabel.appendChild(myDay); myDayLabel.appendChild(el("span", "", "إضافة إلى يومي")); flags.appendChild(myDayLabel);
    var important = el("input"); important.type = "checkbox"; important.checked = task.important;
    var importantLabel = el("label", "todo-flag"); importantLabel.appendChild(important); importantLabel.appendChild(el("span", "", "مهمة مهمة")); flags.appendChild(importantLabel);
    form.appendChild(flags);
    var actions = el("div", "todo-actions");
    var save = btn("حفظ المهمة", "todo-primary", function () {}); save.type = "submit"; actions.appendChild(save);
    if (state.detailId !== "new") {
      actions.appendChild(btn(task.completed ? "إعادة فتح" : "إنجاز", "todo-btn", function () { completeTask(task, !task.completed); state.detailId = ""; render(); }));
      actions.appendChild(btn("حذف", "todo-danger", function () {
        if (!window.confirm("نقل المهمة إلى المحذوفات؟")) return;
        state.tasks = state.tasks.map(function (x) { return x.id === task.id ? Object.assign({}, x, { deleted: true, updatedAt: now() }) : x; });
        state.detailId = ""; saveSoon(); render();
      }));
    }
    form.appendChild(actions);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var name = title.value.trim(); if (!name) { title.focus(); return; }
      var selected = repeat.value, match = selected.match(/^minutes:(5|10|15|30|60|180|360|720|1440)$/);
      var repeatMinutes = match ? Number(match[1]) : 0, reminderAt = fromInput(reminder.value);
      if (repeatMinutes && !reminderAt) reminderAt = new Date(Date.now() + repeatMinutes * 60000).toISOString();
      var stamp = now(), old = state.detailId === "new";
      var subtasks = steps.value.split(/\r?\n/).map(function (line) {
        var done = /^\s*\[x\]\s*/i.test(line);
        var text = line.replace(/^\s*\[[ x]\]\s*/i, "").trim();
        return text ? { id: id("s"), text: text.slice(0, 200), done: done } : null;
      }).filter(Boolean).slice(0, 50);
      var updated = normalizeTask(Object.assign({}, task, {
        title: name, notes: notes.value.trim(), listId: list.value || "inbox",
        dueAt: fromInput(due.value), reminderAt: reminderAt,
        reminderSentAt: reminderAt !== task.reminderAt || repeatMinutes !== task.repeatEveryMinutes ? "" : task.reminderSentAt,
        nextNotificationAt: repeatMinutes ? reminderAt : "",
        repeatRule: repeatMinutes ? "none" : selected, repeatEveryMinutes: repeatMinutes,
        repeatPaused: repeatMinutes ? task.repeatPaused : false,
        tags: tags.value.split(/[،,]/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 10),
        steps: subtasks, myDay: myDay.checked, important: important.checked, updatedAt: stamp
      }));
      if (old) state.tasks.unshift(updated);
      else state.tasks = state.tasks.map(function (x) { return x.id === updated.id ? updated : x; });
      state.detailId = ""; setStatus("تم حفظ المهمة."); saveSoon(); render();
    });
    panel.appendChild(form);
    return panel;
  }
  function addStyles() {
    if (document.getElementById("tg-todo-style")) return;
    var style = el("style"); style.id = "tg-todo-style";
    style.textContent = [
      ".todo-launcher{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line,rgba(120,130,150,.35));border-radius:11px;padding:8px 12px;background:var(--glass-panel-bg,color-mix(in srgb,var(--card,#fff) 90%,transparent));color:var(--text,#202534);font:inherit;font-size:.8rem;font-weight:850;cursor:pointer}",
      ".todo-launcher:not(.in-header){position:fixed;z-index:99990;inset-inline-end:16px;bottom:16px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.15)}",
      ".todo-badge{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 4px;border-radius:99px;background:var(--c1,#0f766e);color:#fff;font-size:.68rem}",
      ".todo-overlay[hidden]{display:none!important}.todo-overlay{position:fixed;z-index:99995;inset:0;display:grid;place-items:center;padding:18px;background:rgba(10,18,28,.5);backdrop-filter:blur(4px);direction:rtl;color:var(--text,#202534);font-family:var(--font,inherit)}",
      ".todo-dialog{position:relative;width:min(1180px,calc(100vw - 36px));height:min(790px,calc(100dvh - 36px));min-height:420px;display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--line,rgba(120,130,150,.35));border-radius:20px;background:var(--card,#fff);box-shadow:0 24px 80px rgba(0,0,0,.25)}",
      ".todo-header{height:58px;flex:0 0 58px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 18px;border-bottom:1px solid var(--line,rgba(120,130,150,.2))}.todo-brand{display:flex;align-items:center;gap:10px;font-weight:900}.todo-brand i{width:34px;height:34px;display:grid;place-items:center;border-radius:11px;background:color-mix(in srgb,var(--c1,#0f766e) 14%,transparent);color:var(--c1,#0f766e);font-style:normal;font-size:20px}.todo-head-actions{display:flex;align-items:center;gap:8px}.todo-status{max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.7rem;color:var(--muted,#7a8494)}.todo-close{border:0;background:transparent;color:inherit;font-size:24px;cursor:pointer}",
      ".todo-workspace{display:grid;grid-template-columns:220px minmax(0,1fr);flex:1;min-height:0;position:relative}.todo-nav{display:flex;flex-direction:column;gap:16px;min-height:0;padding:16px 12px;border-inline-start:1px solid var(--line,rgba(120,130,150,.2));background:color-mix(in srgb,var(--card,#fff) 95%,var(--c1,#0f766e) 5%);overflow:auto}.todo-nav-group{display:grid;gap:4px}.todo-section{padding:0 9px 5px;font-size:.71rem;font-weight:900;color:var(--muted,#7a8494)}.todo-nav-item{display:flex;align-items:center;gap:9px;width:100%;border:0;border-radius:9px;padding:9px;background:transparent;color:inherit;text-align:right;font:inherit;font-size:.8rem;cursor:pointer}.todo-nav-item:hover,.todo-nav-item.active{background:color-mix(in srgb,var(--c1,#0f766e) 12%,transparent);color:var(--c1,#0f766e)}.todo-nav-item.active{font-weight:900}.todo-nav-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.todo-nav-count{font-size:.68rem;color:var(--muted,#7a8494)}.todo-list-heading{display:flex;align-items:center;justify-content:space-between}.todo-account{margin-top:auto;padding:10px;border-top:1px solid var(--line,rgba(120,130,150,.2));font-size:.68rem;color:var(--muted,#7a8494)}",
      ".todo-main{min-width:0;min-height:0;overflow:auto;padding:24px clamp(14px,4vw,42px);display:flex;flex-direction:column;gap:15px}.todo-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px}.todo-heading{display:flex;align-items:baseline;gap:10px}.todo-heading h2{margin:0;font-size:1.28rem;font-weight:950}.todo-muted{font-size:.7rem;color:var(--muted,#7a8494)}.todo-controls{display:flex;align-items:center;gap:8px}.todo-field{box-sizing:border-box;width:100%;min-width:0;border:1px solid var(--line,rgba(120,130,150,.35));border-radius:9px;padding:9px 10px;background:var(--glass-panel-field-bg,var(--card,#fff));color:var(--text,#202534);font:inherit;font-size:.8rem}.todo-controls .todo-field{width:min(235px,30vw)}.todo-btn,.todo-icon{border:1px solid var(--line,rgba(120,130,150,.35));border-radius:9px;padding:7px 10px;background:transparent;color:inherit;font:inherit;font-size:.75rem;cursor:pointer}.todo-primary{border:0;border-radius:9px;padding:9px 14px;background:linear-gradient(135deg,var(--c1,#0f766e),var(--c2,#0d9488));color:#fff;font:inherit;font-size:.79rem;font-weight:900;cursor:pointer}.todo-danger{border:1px solid #d66;color:#c44;border-radius:9px;padding:8px 12px;background:transparent;font:inherit;font-size:.76rem;cursor:pointer}",
      ".todo-quick{display:flex;align-items:center;gap:9px;padding:8px 11px;border:1px solid color-mix(in srgb,var(--c1,#0f766e) 28%,var(--line));border-radius:12px;background:color-mix(in srgb,var(--card,#fff) 95%,var(--c1,#0f766e) 5%)}.todo-quick .todo-field{border:0;background:transparent;flex:1}.todo-task-list{display:grid;gap:7px}.todo-task{display:flex;align-items:center;gap:9px;min-height:52px;padding:8px 10px;border:1px solid var(--line,rgba(120,130,150,.2));border-radius:11px;background:var(--glass-panel-card-bg,var(--card,#fff))}.todo-task.done strong{text-decoration:line-through;color:var(--muted,#7a8494)}.todo-check{accent-color:var(--c1,#0f766e)}.todo-task-main{display:grid;gap:4px;flex:1;min-width:0;border:0;background:transparent;color:inherit;text-align:right;font:inherit;cursor:pointer}.todo-task-main strong{font-size:.84rem;overflow-wrap:anywhere}.todo-meta{font-size:.67rem;color:var(--muted,#7a8494)}.todo-star,.todo-day{border:0;background:transparent;color:var(--muted,#7a8494);cursor:pointer;font:inherit;font-size:.76rem;white-space:nowrap}.todo-star.active{color:#d28a1e}.todo-empty{padding:38px 15px;text-align:center;border:1px dashed var(--line,rgba(120,130,150,.35));border-radius:14px;color:var(--muted,#7a8494);font-size:.8rem;line-height:1.8}",
      ".todo-detail{position:absolute;inset-block:0;inset-inline-end:0;width:min(390px,48%);background:var(--card,#fff);border-inline-start:1px solid var(--line,rgba(120,130,150,.25));box-shadow:-8px 0 26px rgba(0,0,0,.08);z-index:3;display:flex;flex-direction:column;min-height:0}.todo-detail-top{height:52px;flex:0 0 52px;display:flex;align-items:center;justify-content:space-between;padding:0 14px;border-bottom:1px solid var(--line,rgba(120,130,150,.2))}.todo-detail-form{display:flex;flex-direction:column;gap:10px;padding:14px;overflow:auto;min-height:0}.todo-label{display:grid;gap:5px;font-size:.7rem;font-weight:850;color:var(--muted,#7a8494)}.todo-detail-form textarea{resize:vertical;line-height:1.6}.todo-flags{display:flex;gap:16px;flex-wrap:wrap}.todo-flag{display:inline-flex;align-items:center;gap:6px;font-size:.74rem}.todo-flag input{accent-color:var(--c1,#0f766e)}.todo-actions{display:flex;gap:7px;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--line,rgba(120,130,150,.2))}.todo-hint{font-size:.7rem;color:var(--muted,#7a8494);line-height:1.7}.todo-dialog.has-detail .todo-main{padding-inline-end:calc(min(390px,48%) + 18px)}",
      ".todo-system{display:grid;gap:8px}.todo-system-card{border:1px solid var(--line);border-radius:11px;padding:12px;display:grid;gap:7px}.todo-system-card.important{border-inline-start:4px solid #d28a1e}",
      "@media(max-width:760px){.todo-overlay{padding:0}.todo-dialog{width:100%;height:100dvh;min-height:0;border:0;border-radius:0}.todo-header{height:52px;flex-basis:52px;padding:0 11px}.todo-workspace{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}.todo-nav{display:flex;flex-direction:row;overflow-x:auto;overflow-y:hidden;gap:5px;padding:7px;border-inline-start:0;border-bottom:1px solid var(--line)}.todo-nav-group{display:flex;align-items:center;gap:4px;flex:0 0 auto}.todo-section,.todo-account,.todo-list-heading{display:none}.todo-nav-item{width:auto;padding:8px;font-size:.7rem}.todo-nav-count{display:none}.todo-main{padding:15px 11px}.todo-toolbar{align-items:flex-start;flex-direction:column}.todo-controls,.todo-controls .todo-field{width:100%}.todo-detail{inset:0;width:100%}.todo-dialog.has-detail .todo-main{padding-inline-end:11px}.todo-status{display:none}}",
      "@media(max-width:380px){.todo-brand{font-size:.82rem}.todo-nav-item{padding:7px;font-size:.65rem}.todo-day{font-size:.64rem}}"
    ].join("\n");
    document.head.appendChild(style);
  }
  function ensureUi() {
    addStyles();
    if (!state.launcher || !state.launcher.isConnected) {
      state.launcher = btn("☷ مهامي", "todo-launcher", function () { state.open = !state.open; render(); });
      var mount = document.querySelector("#chrome .head-reminders");
      if (mount) { state.launcher.classList.add("in-header"); mount.appendChild(state.launcher); }
      else document.body.appendChild(state.launcher);
    }
    var target = document.querySelector("#chrome .head-reminders");
    if (target && state.launcher.parentNode !== target) { state.launcher.classList.add("in-header"); target.appendChild(state.launcher); }
    if (!state.overlay || !state.overlay.isConnected) {
      state.overlay = el("div", "todo-overlay"); state.overlay.hidden = true;
      state.overlay.addEventListener("mousedown", function (e) { if (e.target === state.overlay) closeApp(); });
      state.dialog = el("section", "todo-dialog"); state.dialog.setAttribute("role", "dialog"); state.dialog.setAttribute("aria-modal", "true"); state.dialog.setAttribute("aria-label", "إدارة المهام");
      var header = el("header", "todo-header"), brand = el("div", "todo-brand");
      brand.appendChild(el("i", "", "☷")); brand.appendChild(el("span", "", "مهامي وتنظيم أعمالي")); header.appendChild(brand);
      var headActions = el("div", "todo-head-actions");
      headActions.appendChild(el("span", "todo-status", state.status));
      headActions.appendChild(btn("×", "todo-close", closeApp, "إغلاق مدير المهام")); header.appendChild(headActions);
      state.dialog.appendChild(header);
      var work = el("div", "todo-workspace");
      state.nav = el("nav", "todo-nav"); state.main = el("main", "todo-main");
      state.nav.setAttribute("aria-label", "قوائم المهام");
      work.appendChild(state.nav); work.appendChild(state.main); state.dialog.appendChild(work);
      state.detail = el("div", "todo-detail-host"); state.dialog.appendChild(state.detail);
      state.overlay.appendChild(state.dialog); document.body.appendChild(state.overlay);
      document.addEventListener("keydown", function (e) { if (e.key === "Escape" && state.open) { if (state.detailId) state.detailId = ""; else state.open = false; render(); } });
    }
  }
  function navItem(idValue, label, count, symbol) {
    var item = btn("", "todo-nav-item" + (state.view === idValue ? " active" : ""), function () { state.view = idValue; state.listId = ""; state.search = ""; render(); });
    item.appendChild(el("span", "", symbol)); item.appendChild(el("span", "todo-nav-label", label));
    item.appendChild(el("span", "todo-nav-count", count)); return item;
  }
  function renderNav() {
    state.nav.textContent = "";
    var c = counts(), smart = el("div", "todo-nav-group");
    smart.appendChild(el("div", "todo-section", "القوائم الذكية"));
    smart.appendChild(navItem("myday", "يومي", c.myday, "☀"));
    smart.appendChild(navItem("important", "مهمة", c.important, "★"));
    smart.appendChild(navItem("planned", "مخطط لها", c.planned, "▦"));
    smart.appendChild(navItem("all", "جميع المهام", c.all, "☷"));
    smart.appendChild(navItem("completed", "مكتملة", c.completed, "✓"));
    smart.appendChild(navItem("system", "تنبيهات النظام", c.system, "♧"));
    state.nav.appendChild(smart);
    var group = el("div", "todo-nav-group"), title = el("div", "todo-list-heading");
    title.appendChild(el("div", "todo-section", "قوائمي")); title.appendChild(btn("＋", "todo-icon", addList, "إنشاء قائمة جديدة")); group.appendChild(title);
    state.lists.filter(function (x) { return !x.deleted; }).forEach(function (list) {
      var item = btn("", "todo-nav-item" + (state.view === "list" && state.listId === list.id ? " active" : ""), function () { state.view = "list"; state.listId = list.id; render(); });
      var dot = el("span", ""); dot.style.cssText = "width:9px;height:9px;border-radius:50%;background:" + list.color;
      item.appendChild(dot); item.appendChild(el("span", "todo-nav-label", list.name));
      item.appendChild(el("span", "todo-nav-count", activeTasks().filter(function (t) { return t.listId === list.id && !t.completed; }).length));
      group.appendChild(item);
    });
    state.nav.appendChild(group);
    state.nav.appendChild(el("div", "todo-account", state.uid ? "✓ تتم مزامنة مهام هذا الحساب" : "حفظ محلي على هذا الجهاز"));
  }
  function renderMain() {
    state.main.textContent = "";
    var toolbar = el("div", "todo-toolbar"), heading = el("div", "todo-heading");
    heading.appendChild(el("h2", "", state.view === "system" ? "تنبيهات النظام" : viewTitle()));
    heading.appendChild(el("span", "todo-muted", visibleTasks().length + " مهمة"));
    toolbar.appendChild(heading);
    var controls = el("div", "todo-controls"), search = input("search", "search", state.search, "بحث في المهام");
    search.addEventListener("input", function () { state.search = search.value; renderTaskList(); });
    controls.appendChild(search);
    if (state.view === "list") {
      var selected = state.lists.find(function (x) { return x.id === state.listId && !x.deleted; });
      if (selected) controls.appendChild(btn("حذف القائمة", "todo-btn", function () { removeList(selected); }));
    }
    toolbar.appendChild(controls); state.main.appendChild(toolbar);
    if (state.view !== "system") {
      var quick = el("form", "todo-quick");
      var quickInput = input("quick", "text", "", "أضف مهمة جديدة");
      quickInput.maxLength = 160; quickInput.required = true;
      var submit = el("button", "todo-primary", "إضافة"); submit.type = "submit";
      quick.appendChild(el("span", "", "＋")); quick.appendChild(quickInput); quick.appendChild(submit);
      quick.addEventListener("submit", function (e) { e.preventDefault(); newTask(quickInput.value); });
      state.main.appendChild(quick);
    }
    state.main.appendChild(el("div", "todo-task-list"));
    if (state.view !== "completed" && state.view !== "system") state.main.appendChild(el("p", "todo-hint", "افتح أي مهمة لتحديد موعدها وتذكيرها وإضافة خطوات فرعية وملاحظات."));
    renderTaskList();
  }
  function renderTaskList() {
    var host = state.main.querySelector(".todo-task-list");
    if (!host) return;
    host.textContent = "";
    if (state.view === "system") {
      var notices = state.system.filter(function (x) { return !state.systemDone.has(String(x.id) + ":" + String(x.revision || 1)); });
      if (!notices.length) { host.appendChild(el("div", "todo-empty", "لا توجد تنبيهات جديدة من إدارة النظام.")); return; }
      notices.forEach(function (notice) {
        var card = el("article", "todo-system-card" + (notice.priority === "important" ? " important" : ""));
        card.appendChild(el("strong", "", notice.title || "تنبيه من الإدارة"));
        card.appendChild(el("p", "", notice.message || ""));
        if (notice.expiresAt) card.appendChild(el("span", "todo-meta", "ينتهي: " + labelDate(notice.expiresAt)));
        card.appendChild(btn("تمت القراءة", "todo-primary", function () { markSystemDone(notice); }));
        host.appendChild(card);
      });
      return;
    }
    var items = visibleTasks();
    if (!items.length) { host.appendChild(el("div", "todo-empty", state.view === "completed" ? "لا توجد مهام مكتملة بعد." : "لا توجد مهام هنا. أضف مهمة للبدء.")); return; }
    items.forEach(function (task) { host.appendChild(taskRow(task)); });
  }
  function render() {
    if (!document.body) return;
    ensureUi(); updateBadge();
    state.overlay.hidden = !state.open;
    if (!state.open) return;
    state.dialog.classList.remove("has-detail");
    renderNav(); renderMain();
    state.detail.textContent = "";
    if (state.detailId) {
      var detail = detailPanel();
      if (detail) { state.detail.appendChild(detail); state.dialog.classList.add("has-detail"); }
    }
  }
  function openApp(taskId) { state.open = true; state.detailId = taskId || ""; render(); }
  function closeApp() { state.open = false; state.detailId = ""; render(); }
  function pushOrigin() {
    if (location.origin === "https://ahmedmahlwibusiness-eng.github.io" || location.origin === "https://blogger-tools-gemini.ahmedmahlwibusiness.workers.dev" ||
        location.origin === "https://integration-ai-permissions-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev") return location.origin;
    return "";
  }
  function isPushSite() { return !!pushOrigin() && location.pathname.indexOf("/tools/") === 0; }
  function bytesFromBase64Url(value) {
    var s = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    s += "=".repeat((4 - s.length % 4) % 4);
    var binary = atob(s), out = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  async function refreshPushState() {
    state.pushAvailable = isPushSite() && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!state.pushAvailable) { state.pushEnabled = false; return; }
    try {
      var reg = await navigator.serviceWorker.getRegistration("/tools/");
      var sub = reg && await reg.pushManager.getSubscription();
      state.pushEnabled = !!sub;
    } catch (_) { state.pushEnabled = false; }
  }
  async function togglePush() {
    if (state.pushBusy) return;
    if (!state.uid || !state.token) { setStatus("سجّل الدخول أولاً لربط الإشعارات بحسابك."); return; }
    state.pushBusy = true; render();
    try {
      var reg = await navigator.serviceWorker.getRegistration("/tools/");
      var sub = reg && await reg.pushManager.getSubscription();
      if (state.pushEnabled && sub) {
        await fetch(worker + "/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }), cache: "no-store" });
        await fetch(worker + "/api/push/private-subscribe", { method: "DELETE", headers: headers(), body: JSON.stringify({ endpoint: sub.endpoint }), cache: "no-store" });
        await sub.unsubscribe(); state.pushEnabled = false; setStatus("تم إيقاف إشعارات الخلفية.");
      } else {
        var keyResponse = await fetch(worker + "/api/push/public-key", { cache: "no-store" });
        var keyData = await keyResponse.json().catch(function () { return {}; });
        if (!keyResponse.ok || !keyData.enabled || !keyData.publicKey) throw new Error("إشعارات الخلفية غير مهيأة في الخادم.");
        var permission = Notification.permission;
        if (permission !== "granted") permission = await Notification.requestPermission();
        if (permission !== "granted") throw new Error("لم تمنح المتصفح إذن الإشعارات.");
        reg = await navigator.serviceWorker.register(pushOrigin() + "/tools/sw.js", { scope: "/tools/" });
        await navigator.serviceWorker.ready;
        sub = await reg.pushManager.getSubscription();
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesFromBase64Url(keyData.publicKey) });
        var publicResponse = await fetch(worker + "/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()), cache: "no-store" });
        if (!publicResponse.ok) throw new Error("تعذّر تسجيل هذا الجهاز للإشعارات.");
        var privateResponse = await fetch(worker + "/api/push/private-subscribe", { method: "POST", headers: headers(), body: JSON.stringify(sub.toJSON()), cache: "no-store" });
        var privateData = await privateResponse.json().catch(function () { return {}; });
        if (!privateResponse.ok) throw new Error(privateData.error && privateData.error.message || "تعذّر ربط الإشعارات بحسابك.");
        state.pushEnabled = true; setStatus("إشعارات الخلفية مفعّلة لهذا الحساب.");
      }
    } catch (error) { setStatus(error.message || "تعذّر تحديث إشعارات الخلفية."); }
    finally { state.pushBusy = false; render(); }
  }
  async function refreshSystem() {
    if (!worker) return;
    try {
      var response = await fetch(worker + "/api/reminders", { cache: "no-store" });
      if (!response.ok) return;
      var data = await response.json(); state.system = Array.isArray(data.reminders) ? data.reminders : [];
      if (state.uid && state.token) {
        var doneResponse = await fetch(worker + "/api/reminders/done", { headers: headers(), cache: "no-store" });
        if (doneResponse.ok) {
          var doneData = await doneResponse.json();
          (Array.isArray(doneData.doneKeys) ? doneData.doneKeys : []).forEach(function (x) { state.systemDone.add(String(x)); });
          localStorage.setItem("tg:todo:system-done:" + state.uid, JSON.stringify(Array.from(state.systemDone).slice(-1000)));
        }
      }
      render();
    } catch (_) {}
  }
  async function markSystemDone(item) {
    var key = String(item.id) + ":" + String(item.revision || 1);
    state.systemDone.add(key);
    try { localStorage.setItem("tg:todo:system-done:" + (state.uid || "guest"), JSON.stringify(Array.from(state.systemDone).slice(-1000))); } catch (_) {}
    render();
    if (state.uid && state.token && worker) {
      await fetch(worker + "/api/reminders/done", { method: "PUT", headers: headers(), body: JSON.stringify({ doneKeys: Array.from(state.systemDone).slice(-1000) }), cache: "no-store" }).catch(function () {});
    }
  }
  function checkDue() {
    if (state.pushEnabled || !("Notification" in window) || Notification.permission !== "granted") return;
    var changed = false, time = Date.now();
    state.tasks = state.tasks.map(function (task) {
      if (task.deleted || task.completed || task.repeatPaused || !task.reminderAt) return task;
      var due = Date.parse(task.reminderAt);
      if (!Number.isFinite(due) || due > time || task.reminderSentAt === task.reminderAt) return task;
      var key = task.id + ":" + due;
      if (!state.notified[key]) {
        try {
          var notice = new Notification("تذكير: " + task.title, { body: task.notes || "حان موعد تنفيذ المهمة.", tag: "tg-todo-" + key, requireInteraction: true });
          notice.onclick = function () { window.focus(); openApp(task.id); notice.close(); };
        } catch (_) {}
        state.notified[key] = true;
      }
      changed = true;
      var sentAt = task.reminderAt, nextAt = task.repeatEveryMinutes ? new Date(time + task.repeatEveryMinutes * 60000).toISOString() : "";
      return Object.assign({}, task, {
        reminderSentAt: sentAt, reminderAt: nextAt || task.reminderAt,
        nextNotificationAt: nextAt, updatedAt: now()
      });
    });
    if (changed) saveSoon();
  }
  async function migrateOldReminders() {
    var marker = "tg:todo:legacy-imported:v1:" + (state.uid || "guest");
    try { if (localStorage.getItem(marker) === "1") return; } catch (_) {}
    var key = state.uid ? "tg:reminders:private:user:" + state.uid : "tg:reminders:private:guest:v1";
    var legacy = [];
    try { var raw = JSON.parse(localStorage.getItem(key) || "[]"); legacy = Array.isArray(raw) ? raw : []; } catch (_) {}
    var remote = null;
    if (state.uid && state.token && worker) {
      try {
        var r = await fetch(worker + "/api/reminders/notes", { headers: headers(), cache: "no-store" });
        var data = await r.json().catch(function () { return {}; });
        if (!r.ok) return;
        remote = Array.isArray(data.notes) ? data.notes : [];
        var map = new Map();
        remote.concat(legacy).forEach(function (n) {
          if (!n || !n.id) return;
          var old = map.get(String(n.id));
          if (!old || String(n.updatedAt || n.createdAt || "") >= String(old.updatedAt || old.createdAt || "")) map.set(String(n.id), n);
        });
        legacy = Array.from(map.values());
      } catch (_) { return; }
    }
    var present = new Set(state.tasks.map(function (t) { return t.id; })), stamp = now(), added = [];
    legacy.forEach(function (note) {
      var rawId = String(note.id || id("old")).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 68), taskId = "legacy_" + rawId;
      if (present.has(taskId)) return;
      added.push(normalizeTask({
        id: taskId, title: note.title || "تذكير سابق", notes: note.text || "", listId: "inbox",
        completed: note.done === true, completedAt: note.done === true ? note.updatedAt || stamp : "",
        deleted: note.deleted === true, dueAt: note.expiresAt || "", reminderAt: note.nextNotificationAt || "",
        repeatEveryMinutes: note.repeatEveryMinutes || 0, repeatPaused: note.repeatPaused === true,
        tags: ["تذكير سابق"], createdAt: note.createdAt || stamp, updatedAt: note.updatedAt || stamp
      }));
      present.add(taskId);
    });
    if (added.length) {
      state.tasks = merge(state.tasks, added, normalizeTask); writeLocal();
      if (remote && state.uid && state.token) {
        var paused = remote.map(function (x) {
          return Number(x.repeatEveryMinutes) > 0 && x.done !== true && x.deleted !== true
            ? Object.assign({}, x, { repeatPaused: true, updatedAt: now() }) : x;
        });
        var pr = await fetch(worker + "/api/reminders/notes", { method: "PUT", headers: headers(), body: JSON.stringify({ notes: paused }), cache: "no-store" });
        if (!pr.ok) return;
      }
      await saveServer();
    }
    try { localStorage.setItem(marker, "1"); } catch (_) {}
    if (added.length) setStatus("تم نقل " + added.length + " تذكير سابق إلى قائمة مهامي.");
  }
  function init() {
    if (!document.body) return;
    ensureUi();
    try { state.systemDone = new Set(JSON.parse(localStorage.getItem("tg:todo:system-done:" + (state.uid || "guest")) || "[]")); } catch (_) {}
    token().then(async function (tk) {
      state.token = tk; state.uid = uidFromToken(tk); state.key = prefix + (state.uid || "guest");
      try { state.systemDone = new Set(JSON.parse(localStorage.getItem("tg:todo:system-done:" + (state.uid || "guest")) || "[]")); } catch (_) { state.systemDone = new Set(); }
      readLocal(); render();
      if (state.uid && state.token) await loadServer();
      await migrateOldReminders();
      await Promise.all([refreshSystem(), refreshPushState()]);
      var taskId = new URLSearchParams(location.search).get("task");
      if (taskId) openApp(taskId);
      render();
    });
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(function () { syncIdentity(false); checkDue(); refreshSystem(); }, 30000);
    state.identityTimer = setInterval(function () { syncIdentity(false); }, 7000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") { syncIdentity(false); loadServer(); checkDue(); refreshSystem(); }
    });
  }
  window.TGReminders = {
    init: init,
    refresh: function () { return loadServer(); },
    open: function () { openApp(); },
    addTask: newTask
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();