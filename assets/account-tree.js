(function () {
  "use strict";
  var Model = window.AccountTreeModel;
  if (!Model) return;
  var $ = function (id) { return document.getElementById(id); };
  var STORAGE_KEY = "tg:account-tree:v1";
  var treeMode = "accounts";
  var accounts = [], selectedId = "", editingId = "", draftParentId = "";
  var collapsed = {}, activeTab = "card", toastTimer = 0, initialized = false, codeTouched = false;
  var undoStack = [], redoStack = [], HISTORY_LIMIT = 20, isRestoringHistory = false;
  function captureHistory() {
    if (isRestoringHistory) return;
    var snap = JSON.stringify(accounts);
    if (undoStack.length && undoStack[undoStack.length - 1] === snap) return;
    undoStack.push(snap);
    if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }
  function updateHistoryButtons() {
    var u = $("at-undo"), r = $("at-redo");
    if (u) u.disabled = !collabCanEdit() || undoStack.length <= 1;
    if (r) r.disabled = !collabCanEdit() || redoStack.length === 0;
  }
  function applyHistorySnapshot(snap) {
    try {
      isRestoringHistory = true;
      var parsed = JSON.parse(snap);
      accounts = Model.sorted(Array.isArray(parsed) ? parsed.map(Model.normalizeAccount) : []);
      selectedId = ""; editingId = "";
      persist(); renderAll(); updateHistoryButtons();
    } finally { isRestoringHistory = false; }
  }
  function undoHistory() {
    if (!collabCanEdit() || undoStack.length <= 1) return;
    redoStack.push(undoStack.pop());
    applyHistorySnapshot(undoStack[undoStack.length - 1]);
    toast("تم التراجع عن آخر تعديل.");
  }
  function redoHistory() {
    if (!collabCanEdit() || !redoStack.length) return;
    var next = redoStack.pop();
    undoStack.push(next);
    applyHistorySnapshot(next);
    toast("تمت إعادة التعديل.");
  }
  function updateAuditSummary() {
    var el = $("at-audit-summary");
    if (!el || !Model.preExportAudit) return;
    var a = Model.preExportAudit(accounts, treeMode);
    if (!a.total) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = "";
    var chips = [
      ["الإجمالي: ", a.total, ""],
      ["رئيسي: ", a.mainCount, ""],
      ["فرعي: ", a.subCount, ""],
      ["بلا طبيعة: ", a.missingNature, ""],
      ["أخطاء: ", a.errors, a.errors ? "at-audit-bad" : "at-audit-ok"],
      ["تحذيرات: ", a.warnings, a.warnings ? "at-audit-warn" : "at-audit-ok"]
    ];
    chips.forEach(function (c) {
      var sp = document.createElement("span");
      if (c[2]) sp.className = c[2];
      sp.appendChild(document.createTextNode(c[0]));
      var b = document.createElement("b");
      b.textContent = String(c[1]);
      sp.appendChild(b);
      el.appendChild(sp);
    });
  }
  var pendingImageRecords = [];
  var orgChartLayout = null, orgChartView = null, orgChartFitWidth = 0, orgChartDrag = null;
  var MODE_CONFIG = {
    accounts: {
      storageKey: STORAGE_KEY, title: "صانع شجرة دليل الحسابات", kicker: "ACCOUNT DIRECTORY",
      subtitle: "أنشئ دليل الحسابات متعدد المستويات، ونظّم الحسابات الرئيسية والفرعية.",
      treeTitle: "شجرة الحسابات", treeSubtitle: "اختر حساباً لعرض بطاقته أو إضافة حسابات تحته.",
      treeKicker: "ACCOUNT TREE", plural: "حساب", codeLabel: "رقم الحساب", nameLabel: "اسم الحساب",
      parentLabel: "الحساب الأعلى / الأب", rootLabel: "حساب رئيسي", emptyTitle: "لا توجد حسابات بعد",
      emptyHint: "ابدأ بإنشاء الحساب الرئيسي الأول أو اقرأ بيانات دليل من صورة.",
      accountDetails: true, modeTypeLabel: "", responsibleLabel: "", extraLabel: "", branchLabel: "",
      notesLabel: "ملاحظات الحساب", tableTitle: "كشف دليل الحسابات", tableDescription: "كشف الحسابات مع المستوى والحساب الرئيسي لكل سجل.",
      headers: ["رقم الحساب", "اسم الحساب", "المستوى", "نوع الحساب", "الحساب الرئيسي"],
      detailHeaders: ["رقم الحساب", "اسم الحساب", "الاسم الإنجليزي", "الحساب الرئيسي", "المستوى", "نوع الحساب", "تصنيف الحساب", "مجموعة الحسابات", "نوع الحساب التحليلي", "نوع التدفق النقدي", "طبيعة الحساب", "نوع التقرير", "تاريخ آخر مطابقة", "رقم الحساب العام", "استخدام مراكز التكلفة", "استخدام المشاريع", "نوع الحساب الاتفاقي", "ملاحظات الحساب", "مدخل السجل", "معدل السجل", "تاريخ الإدخال", "تاريخ آخر تعديل"],
      sheetName: "دليل الحسابات", detailSheetName: "ملخص دليل الحسابات"
    },
    cost_centers: {
      storageKey: "tg:cost-center-tree:v1", title: "إنشاء شجرة مراكز التكلفة", kicker: "COST CENTER TREE",
      subtitle: "أنشئ مراكز التكلفة واربطها بالإدارات والأقسام ومراكز التشغيل.",
      treeTitle: "شجرة مراكز التكلفة", treeSubtitle: "اختر مركزاً لعرض بياناته أو إضافة مراكز تحته.",
      treeKicker: "COST CENTERS", plural: "مركز", codeLabel: "رمز مركز التكلفة", nameLabel: "اسم مركز التكلفة",
      parentLabel: "مركز التكلفة الأعلى", rootLabel: "مركز رئيسي", emptyTitle: "لا توجد مراكز تكلفة بعد",
      emptyHint: "ابدأ بإنشاء مركز تكلفة رئيسي، ثم أضف المراكز التابعة.",
      accountDetails: false, modeTypeLabel: "نوع مركز التكلفة", responsibleLabel: "المسؤول عن المركز",
      extraLabel: "أساس التوزيع", branchLabel: "الموقع / الفرع", notesLabel: "ملاحظات مركز التكلفة",
      modeTypeOptions: ["إنتاجي", "إداري", "خدمي", "تسويقي", "مشروع", "مشترك"],
      tableTitle: "كشف مراكز التكلفة", tableDescription: "رموز المراكز ومستوياتها ومراكز التكلفة الأعلى.",
      headers: ["رمز مركز التكلفة", "اسم مركز التكلفة", "المستوى", "نوع العقدة", "مركز التكلفة الأعلى"],
      detailHeaders: ["رمز مركز التكلفة", "اسم مركز التكلفة", "الاسم الإنجليزي", "مركز التكلفة الأعلى", "المستوى", "نوع العقدة", "نوع مركز التكلفة", "المسؤول عن المركز", "أساس التوزيع", "الموقع / الفرع", "ملاحظات مركز التكلفة", "مدخل السجل", "معدل السجل", "تاريخ الإدخال", "تاريخ آخر تعديل"],
      sheetName: "مراكز التكلفة", detailSheetName: "ملخص مراكز التكلفة"
    },
    org_structure: {
      storageKey: "tg:org-structure-tree:v1", title: "إنشاء شجرة الهيكل الإداري", kicker: "ORGANIZATION TREE",
      subtitle: "ابنِ الهيكل الإداري من الإدارات والأقسام والشعب وحتى الوظائف.",
      treeTitle: "شجرة الهيكل الإداري", treeSubtitle: "اختر إدارة أو قسماً أو وظيفة لعرض بياناتها.",
      treeKicker: "ORGANIZATION", plural: "وحدة", codeLabel: "رمز الوحدة", nameLabel: "اسم الإدارة / الوظيفة",
      parentLabel: "الوحدة الإدارية الأعلى", rootLabel: "وحدة رئيسية", emptyTitle: "لا يوجد هيكل إداري بعد",
      emptyHint: "ابدأ بالإدارة الرئيسية ثم أضف الإدارات والأقسام والشعب والوظائف.",
      accountDetails: false, modeTypeLabel: "نوع الوحدة التنظيمية", responsibleLabel: "شاغل الوظيفة / المسؤول",
      extraLabel: "الرقم الوظيفي", branchLabel: "الفرع / الموقع", notesLabel: "ملاحظات تنظيمية",
      modeTypeOptions: ["إدارة عامة", "إدارة", "قسم", "شعبة", "وحدة", "وظيفة"],
      tableTitle: "كشف الهيكل الإداري", tableDescription: "الوحدات الإدارية ومستوياتها والجهة التي تتبع لها.",
      headers: ["رمز الوحدة", "اسم الإدارة / الوظيفة", "المستوى", "نوع العقدة", "الوحدة الإدارية الأعلى"],
      detailHeaders: ["رمز الوحدة", "اسم الإدارة / الوظيفة", "الاسم الإنجليزي", "الوحدة الإدارية الأعلى", "المستوى", "نوع العقدة", "نوع الوحدة التنظيمية", "شاغل الوظيفة / المسؤول", "الرقم الوظيفي", "الفرع / الموقع", "ملاحظات تنظيمية", "مدخل السجل", "معدل السجل", "تاريخ الإدخال", "تاريخ آخر تعديل"],
      sheetName: "الهيكل الإداري", detailSheetName: "ملخص الهيكل الإداري"
    }
  };
  var shareFromUrl = String(new URLSearchParams(window.location.search).get("share") || "").slice(0, 180);
  var collab = {
    active:false, isOwner:false, revoked:false, token:"", ownerToken:"", role:"", mode:"",
    name:"", clientId:"", color:"#287c82", version:1, socket:null, saving:false, saveAgain:false,
    remoteUsers:{}, remoteCursors:{}, links:[], saveTimer:0, lastCursorAt:0,
    syncingRemote:false, pendingSnapshot:null, conflicted:false, joinResolve:null
  };
  function collabBase() {
    return String((window.TG && window.TG.C || {})["رابط خادم الذكاء الاصطناعي"] || "").trim().replace(/\/+$/, "");
  }
  async function collabRequest(method, path, payload, needsLogin) {
    var base = collabBase();
    if (!base) throw new Error("عنوان خادم المشاركة غير مضبوط.");
    var headers = {};
    if (payload !== undefined && payload !== null) headers["Content-Type"] = "application/json";
    if (needsLogin) {
      var TG = window.TG;
      var token = TG && TG.getIdToken ? await TG.getIdToken() : "";
      if (!token) throw new Error("انتهت جلسة الدخول. سجّل الدخول مجدداً لإدارة روابط المشاركة.");
      headers.Authorization = "Bearer " + token;
    }
    var response = await fetch(base + path, {
      method:method, headers:headers,
      body:payload === undefined || payload === null ? undefined : JSON.stringify(payload),
      cache:"no-store"
    });
    var result = {};
    try { result = await response.json(); } catch (ignore) {}
    if (!response.ok) {
      var error = new Error(result && result.error && result.error.message || "تعذّر تنفيذ طلب المشاركة (" + response.status + ").");
      error.status = response.status;
      throw error;
    }
    return result;
  }
  function collabAccountName() {
    var TG = window.TG, auth = TG && TG.store && TG.store.get ? TG.store.get("auth", {}) || {} : {};
    return String(auth.displayName || auth.name || auth.username || "").trim().slice(0,48);
  }
  function collabRandomGuestName() {
    return "ضيف-" + String(Math.floor(Math.random() * 9000) + 1000);
  }
  function collabGuestName() {
    var known = collabAccountName();
    if (known) return Promise.resolve(known);
    var cacheKey = "at-collab-guest:" + (shareFromUrl || "local");
    try {
      var cached = sessionStorage.getItem(cacheKey);
      if (cached) return Promise.resolve(cached.slice(0,48));
    } catch (ignore) {}
    return new Promise(function (resolve) {
      collab.joinResolve = resolve;
      $("at-guest-name").value = collabRandomGuestName();
      $("at-guest-error").hidden = true;
      $("at-guest-dialog").showModal();
      $("at-guest-name").focus();
      $("at-guest-name").select();
    });
  }
  function collabIsReadOnly() {
    return collab.revoked || (collab.active && (collab.role === "view" || collab.conflicted));
  }
  function collabCanEdit() {
    return (!collab.active && !collab.revoked) || (!collabIsReadOnly() && (collab.role === "edit" || collab.role === "owner"));
  }
  function collabLinkUrl(token) {
    var url = new URL(window.location.href);
    url.searchParams.delete("share");
    url.searchParams.set("share", token);
    url.hash = "";
    return url.toString();
  }
  function collabApplyUI() {
    var readOnly = collabIsReadOnly(), guest = !collab.isOwner && (collab.active || collab.revoked);
    $("account-tree-app").classList.toggle("at-readonly", readOnly);
    $("at-collab-count").hidden = !collab.active;
    $("at-share-open").hidden = guest;
    $("at-share-open").textContent = collab.active && collab.isOwner ? "إدارة المشاركة" : "مشاركة العمل";
    $("at-share-end").hidden = !(collab.active && collab.isOwner);
    $("at-share-create").textContent = collab.active && collab.isOwner ? "إنشاء رابط إضافي" : "إنشاء رابط مشاركة";
    $("at-collab-conflict").hidden = !collab.conflicted;
    $("at-form").querySelectorAll("input,select,textarea,button").forEach(function (control) {
      control.disabled = readOnly;
    });
    ["at-add-root","at-add-child","at-add-sibling","at-delete","at-new","at-save",
      "at-import-excel","at-clear","at-restore-json","at-read-image","at-image-apply"].forEach(function (id) {
      var control = $(id); if (control) control.disabled = readOnly;
    });
    document.querySelectorAll("[data-tree-mode]").forEach(function (button) {
      button.disabled = collab.active || collab.revoked;
    });
    $("at-expand-all").disabled = false;
    $("at-collapse-all").disabled = false;
    $("at-search").disabled = false;
    $("at-export-excel").disabled = false;
    $("at-table-export").disabled = false;
    $("at-backup-json").disabled = false;
    collabRenderPresence();
  }
  function collabRenderPresence() {
    var count = Object.keys(collab.remoteUsers || {}).length + (collab.active ? 1 : 0);
    $("at-collab-count").textContent = count + " مشارك متصل";
    var host = $("at-share-presence");
    if (!host) return;
    host.textContent = "";
    if (!collab.active) { host.hidden = true; return; }
    host.hidden = false;
    var self = document.createElement("span");
    self.className = "at-share-presence-person";
    var dot = document.createElement("i");
    dot.className = "at-share-presence-dot"; dot.style.background = collab.color;
    var label = document.createElement("strong");
    label.textContent = (collab.name || "أنت") + (collab.isOwner ? " (المالك)" : " (أنت)");
    self.append(dot,label); host.appendChild(self);
    Object.keys(collab.remoteUsers || {}).forEach(function (id) {
      var person = collab.remoteUsers[id], item = document.createElement("span");
      item.className = "at-share-presence-person";
      var mark = document.createElement("i");
      mark.className = "at-share-presence-dot";
      mark.style.background = /^#[0-9a-f]{6}$/i.test(person.color || "") ? person.color : "#287c82";
      var name = document.createElement("span");
      name.textContent = String(person.name || "مشارك").slice(0,48);
      item.append(mark,name); host.appendChild(item);
    });
  }
  function collabRenderCursors() {
    var host = $("at-collab-layer");
    if (!host) return;
    host.textContent = "";
    var rect = $("account-tree-app").getBoundingClientRect();
    Object.keys(collab.remoteCursors || {}).forEach(function (id) {
      var cursor = collab.remoteCursors[id];
      if (!cursor || !Number.isFinite(Number(cursor.x)) || !Number.isFinite(Number(cursor.y))) return;
      var wrap = document.createElement("div");
      wrap.className = "at-remote-cursor";
      wrap.style.left = (Math.max(0, Math.min(1, Number(cursor.x))) * rect.width) + "px";
      wrap.style.top = (Math.max(0, Math.min(1, Number(cursor.y))) * rect.height) + "px";
      var color = /^#[0-9a-f]{6}$/i.test(cursor.color || "") ? cursor.color : "#287c82";
      var pointer = document.createElementNS("http://www.w3.org/2000/svg","svg");
      pointer.setAttribute("viewBox","0 0 24 28");
      var path = document.createElementNS("http://www.w3.org/2000/svg","path");
      path.setAttribute("d","M3 2 21 16l-8 1.5-3.4 7.4z");
      path.setAttribute("fill",color); path.setAttribute("stroke","#fff"); path.setAttribute("stroke-width","1.5");
      pointer.appendChild(path);
      var name = document.createElement("span");
      name.className = "at-remote-cursor-label";
      name.style.background = color;
      name.textContent = String(cursor.name || "مشارك").slice(0,48);
      wrap.append(pointer,name); host.appendChild(wrap);
    });
  }
  function collabConnect(token) {
    if (collab.socket) { try { collab.socket.close(); } catch (ignore) {} collab.socket = null; }
    if (!collab.active || !token) return;
    var base = collabBase();
    if (!base) return;
    var url = new URL(base + "/api/account-trees/live");
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("token",token);
    try { collab.socket = new WebSocket(url.toString()); }
    catch (error) { status("تعذّر بدء الاتصال المباشر.", "bad"); return; }
    var socket = collab.socket;
    socket.onopen = function () {
      if (socket !== collab.socket) return;
      socket.send(JSON.stringify({type:"presence",clientId:collab.clientId,name:collab.name,color:collab.color}));
      status("متصل بمساحة العمل المباشرة.", "ok");
      collabApplyUI();
    };
    socket.onmessage = function (event) {
      var message;
      try { message = JSON.parse(event.data); } catch (ignore) { return; }
      if (message.type === "presence") {
        collab.remoteUsers = message.users || {};
        delete collab.remoteUsers[collab.clientId];
        collabRenderPresence();
      } else if (message.type === "cursor" && message.clientId !== collab.clientId) {
        collab.remoteCursors[message.clientId] = message;
        collabRenderCursors();
      } else if (message.type === "leave") {
        delete collab.remoteUsers[message.clientId];
        delete collab.remoteCursors[message.clientId];
        collabRenderPresence(); collabRenderCursors();
      } else if (message.type === "state-refresh" && message.clientId !== collab.clientId) {
        collabFetchLatest();
      }
    };
    socket.onclose = function (event) {
      if (socket !== collab.socket || !collab.active) return;
      if (event && event.code === 1008) {
        collab.active = false; collab.revoked = true; collab.role = "view";
        collab.remoteUsers = {}; collab.remoteCursors = {};
        collabRenderCursors(); collabApplyUI();
        status("تم إلغاء رابط المشاركة أو إنهاء الجلسة. أصبحت المساحة للقراءة فقط.", "bad");
        return;
      }
      status("انقطع الاتصال؛ جارٍ إعادة الاتصال…");
      window.setTimeout(function () {
        if (collab.active && collab.token === token) collabConnect(token);
      }, 2500);
    };
    socket.onerror = function () { status("تعذّر الاتصال المباشر مؤقتاً.", "bad"); };
  }
  function collabSendCursor(event) {
    if (!collab.active || !collab.socket || collab.socket.readyState !== 1) return;
    var now = Date.now();
    if (now - collab.lastCursorAt < 70) return;
    collab.lastCursorAt = now;
    var rect = $("account-tree-app").getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var x = (event.clientX - rect.left) / rect.width;
    var y = (event.clientY - rect.top) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    try {
      collab.socket.send(JSON.stringify({
        type:"cursor",clientId:collab.clientId,name:collab.name,color:collab.color,x:x,y:y
      }));
    } catch (ignore) {}
  }
  function collabFormFocused() {
    var active = document.activeElement;
    return !!(active && $("at-form").contains(active) &&
      /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
  }
  function collabApplySnapshot(snapshot, message) {
    if (!snapshot || !snapshot.state || snapshot.mode && snapshot.mode !== treeMode) return;
    collab.syncingRemote = true;
    try {
      accounts = Array.isArray(snapshot.state.accounts) ? snapshot.state.accounts.map(Model.normalizeAccount) : [];
      collab.version = Number(snapshot.version) || collab.version;
      collab.pendingSnapshot = null;
      collab.conflicted = false;
      collab.saveAgain = false;
      selectedId = accounts.some(function (a) { return a.id === selectedId; }) ? selectedId : "";
      editingId = selectedId;
      draftParentId = selectedId ? (accounts.find(function (a) { return a.id === selectedId; }) || {}).parentId || "" : "";
      try { localStorage.setItem(currentStorageKey(), JSON.stringify({schemaVersion:2,treeMode:treeMode,accounts:accounts})); } catch (ignore) {}
      renderAll();
      setFormData(selectedAccount());
      if (!selectedAccount()) {
        editingId = "";
        $("at-form-title").textContent = "بطاقة عنصر جديدة";
      }
      status(message || "وصل تحديث جديد من مساحة العمل.", "ok");
    } finally {
      collab.syncingRemote = false;
      collabApplyUI();
    }
  }
  async function collabFetchLatest() {
    if (!collab.active || !collab.token) return;
    try {
      var snapshot = await collabRequest("GET","/api/account-trees/share?token=" + encodeURIComponent(collab.token));
      if (collab.conflicted || collabFormFocused()) {
        collab.pendingSnapshot = snapshot;
        status("وصل تحديث من مشارك آخر. سيظهر بعد إنهاء تحرير الحقل الحالي.");
      } else collabApplySnapshot(snapshot,"تم استلام التحديث المباشر.");
    } catch (error) { status(error.message || "تعذّر تحميل التحديث.", "bad"); }
  }
  function collabFocusOut() {
    window.setTimeout(function () {
      if (collab.pendingSnapshot && !collab.conflicted && !collabFormFocused()) {
        collabApplySnapshot(collab.pendingSnapshot,"تم تطبيق التحديث الذي وصل أثناء التحرير.");
      }
    },80);
  }
  function collabQueueSave() {
    if (!collab.active || !collabCanEdit() || collab.syncingRemote || !collab.token) return;
    clearTimeout(collab.saveTimer);
    collab.saveTimer = window.setTimeout(collabSaveNow,450);
    status("جارٍ مزامنة التغييرات…");
  }
  async function collabSaveNow() {
    if (!collab.active || !collabCanEdit() || collab.syncingRemote || !collab.token) return;
    if (collab.saving) { collab.saveAgain = true; return; }
    collab.saving = true;
    var snapshot = {mode:treeMode,accounts:JSON.parse(JSON.stringify(accounts))};
    try {
      var result = await collabRequest("POST","/api/account-trees/share?token=" + encodeURIComponent(collab.token),{
        state:snapshot,expectedVersion:collab.version,clientId:collab.clientId,name:collab.name
      });
      collab.version = Number(result.version) || collab.version + 1;
      status("تمت مزامنة التغييرات مع المشاركين.", "ok");
      collab.conflicted = false;
      collabApplyUI();
    } catch (error) {
      if (error.status === 409) {
        collab.conflicted = true; collab.saveAgain = false;
        status("تعارضت تعديلاتك مع تحديث آخر. احتفظ بنسخة من تعديلك ثم حمّل آخر نسخة.", "bad");
        collabApplyUI();
      } else status(error.message || "تعذّرت مزامنة التعديلات.", "bad");
    } finally {
      collab.saving = false;
      if (collab.saveAgain && collab.active && !collab.conflicted) {
        collab.saveAgain = false;
        collabQueueSave();
      }
    }
  }
  async function collabReloadLatest() {
    try {
      var snapshot = await collabRequest("GET","/api/account-trees/share?token=" + encodeURIComponent(collab.token));
      collabApplySnapshot(snapshot,"تم تحميل آخر نسخة محفوظة.");
    } catch (error) { toast(error.message || "تعذّر تحميل آخر نسخة.",true); }
  }
  function collabStopSocket() {
    if (collab.socket) { try { collab.socket.close(); } catch (ignore) {} }
    collab.socket = null; collab.remoteUsers = {}; collab.remoteCursors = {};
    var layer = $("at-collab-layer"); if (layer) layer.textContent = "";
  }
  function collabShowLink(token, role) {
    var url = collabLinkUrl(token);
    $("at-share-url").value = url;
    $("at-share-url").dataset.token = token;
    $("at-share-result").hidden = false;
    $("at-share-result-hint").textContent = role === "edit"
      ? "الرابط يمنح صاحبه صلاحية العرض والتعديل، ويمكنك إلغاؤه في أي وقت."
      : "الرابط يمنح صاحبه صلاحية العرض فقط دون تعديل بيانات الشجرة.";
  }
  async function collabCreateShare() {
    if (collab.active && !collab.isOwner) { toast("إنشاء الروابط وإدارتها من صلاحية صاحب الشجرة فقط.",true); return; }
    var button = $("at-share-create"), role = $("at-share-role").value === "edit" ? "edit" : "view";
    button.disabled = true;
    try {
      if (collab.active && collab.isOwner) {
        var invite = await collabRequest("POST","/api/account-trees/manage?token=" + encodeURIComponent(collab.ownerToken),{role:role},true);
        collabShowLink(invite.linkToken,role);
      } else {
        if (!window.TG || !window.TG.loggedIn || !window.TG.loggedIn()) throw new Error("يجب تسجيل الدخول لإنشاء مساحة مشاركة.");
        var created = await collabRequest("POST","/api/account-trees/share",{role:role,state:{mode:treeMode,accounts:accounts}},true);
        collab.active = true; collab.revoked = false; collab.isOwner = true; collab.role = "owner"; collab.mode = treeMode;
        collab.ownerToken = created.ownerToken; collab.token = created.ownerToken;
        collab.version = Number(created.version) || 1; collab.name = collabAccountName() || "صاحب العمل";
        collab.clientId = collabMakeClientId();
        try {
          localStorage.setItem("tg:account-tree-collab:" + treeMode, JSON.stringify({ownerToken:collab.ownerToken,mode:treeMode}));
        } catch (ignore) {}
        collabShowLink(created.linkToken,role);
        collabConnect(collab.token);
        collabApplyUI();
      }
      await collabLoadLinks();
      toast("تم إنشاء رابط المشاركة. انسخه وأرسله إلى المشارك.");
    } catch (error) {
      toast(error.message || "تعذّر إنشاء رابط المشاركة.",true);
      status(error.message || "تعذّر إنشاء رابط المشاركة.","bad");
    } finally { button.disabled = false; }
  }
  function collabMakeClientId() {
    if (window.crypto && window.crypto.randomUUID) return "at_" + window.crypto.randomUUID();
    return "at_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2,10);
  }
  async function collabLoadLinks() {
    if (!collab.active || !collab.isOwner || !collab.ownerToken) return;
    var result = await collabRequest("GET","/api/account-trees/manage?token=" + encodeURIComponent(collab.ownerToken),null,true);
    collab.links = Array.isArray(result.links) ? result.links : [];
    var host = $("at-share-links");
    host.textContent = "";
    $("at-share-links-count").textContent = String(collab.links.length);
    if (!collab.links.length) {
      var empty = document.createElement("p"); empty.className="at-share-empty"; empty.textContent="لم تُنشأ روابط مشاركة بعد."; host.appendChild(empty);
    } else collab.links.forEach(function (link) {
      var row=document.createElement("div");row.className="at-share-link-item";
      var meta=document.createElement("div");meta.className="at-share-link-meta";
      var name=document.createElement("strong");name.textContent=link.role==="edit"?"عرض وتعديل":"عرض فقط";
      var date=document.createElement("small");date.textContent=link.createdAt?new Date(link.createdAt).toLocaleString("ar"):"رابط مشاركة";
      meta.append(name,date);
      var actions=document.createElement("div");actions.className="at-share-link-actions";
      var copy=document.createElement("button");copy.type="button";copy.className="at-btn secondary";copy.textContent="نسخ";
      copy.addEventListener("click",function(){collabCopy(collabLinkUrl(link.token));});
      var revokeButton=document.createElement("button");revokeButton.type="button";revokeButton.className="at-btn danger";revokeButton.textContent="إلغاء";
      revokeButton.addEventListener("click",function(){collabRevokeLink(link.token);});
      actions.append(copy,revokeButton);row.append(meta,actions);host.appendChild(row);
    });
    collabRenderPresence();
  }
  async function collabRevokeLink(token) {
    if (!collab.isOwner || !window.confirm("هل تريد إلغاء هذا الرابط؟ سيفقد صاحبه إمكانية الدخول فوراً.")) return;
    try {
      await collabRequest("DELETE","/api/account-trees/manage?token=" + encodeURIComponent(collab.ownerToken),{linkToken:token},true);
      await collabLoadLinks();
      toast("تم إلغاء رابط المشاركة.");
    } catch (error) { toast(error.message || "تعذّر إلغاء الرابط.",true); }
  }
  async function collabEndSession() {
    if (!collab.isOwner || !window.confirm("سيتم إغلاق مساحة المشاركة وإلغاء جميع الروابط وإخراج كل المشاركين. هل تريد المتابعة؟")) return;
    try {
      await collabRequest("DELETE","/api/account-trees/manage?token=" + encodeURIComponent(collab.ownerToken),{all:true},true);
      try { localStorage.removeItem("tg:account-tree-collab:" + treeMode); } catch (ignore) {}
      collab.active=false; collab.revoked=false; collab.isOwner=false; collab.token=""; collab.ownerToken=""; collab.role="";
      collab.version=1; collab.conflicted=false; collabStopSocket(); collabApplyUI();
      $("at-share-dialog").close();
      toast("تم إنهاء جلسة المشاركة وإلغاء روابطها. بقيت نسختك المحلية محفوظة.");
      status("تم إنهاء المشاركة. ما زالت الشجرة محفوظة محلياً.");
    } catch (error) { toast(error.message || "تعذّر إنهاء جلسة المشاركة.",true); }
  }
  function collabCopy(value) {
    if (!value) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(function(){toast("تم نسخ الرابط.");}).catch(function(){collabFallbackCopy(value);});
    } else collabFallbackCopy(value);
  }
  function collabFallbackCopy(value) {
    var input=document.createElement("textarea");input.value=value;input.style.position="fixed";input.style.opacity="0";
    document.body.appendChild(input);input.select();
    try { document.execCommand("copy"); toast("تم نسخ الرابط."); } catch (ignore) { toast("تعذّر النسخ تلقائياً. انسخ الرابط من الحقل."); }
    input.remove();
  }
  async function collabJoinShared(linkToken) {
    status("جارٍ فتح مساحة العمل المشتركة…");
    try {
      var snapshot = await collabRequest("GET","/api/account-trees/share?token=" + encodeURIComponent(linkToken));
      if (snapshot.ownerName) $("at-guest-description").textContent = "شاركك " + snapshot.ownerName + " هذه الشجرة. اكتب الاسم الذي سيظهر له ولبقية المشاركين.";
      var mode = snapshot.mode || snapshot.state && snapshot.state.mode;
      if (!MODE_CONFIG[mode]) throw new Error("نوع الشجرة في رابط المشاركة غير معروف.");
      treeMode = mode; applyModeUI();
      accounts = Array.isArray(snapshot.state.accounts) ? snapshot.state.accounts.map(Model.normalizeAccount) : [];
      selectedId="";editingId="";draftParentId="";collapsed={};
      collab.active=true;collab.revoked=false;collab.isOwner=false;collab.token=linkToken;collab.role=snapshot.role==="edit"?"edit":"view";
      collab.mode=mode;collab.version=Number(snapshot.version)||1;collab.name=await collabGuestName();
      collab.clientId=collabMakeClientId();
      var userHash=linkToken.slice(0,16);
      collab.color=["#287c82","#6955c9","#b56c30","#367f61","#a44c68"][parseInt(userHash.slice(0,2),16)%5]||"#287c82";
      try { sessionStorage.setItem("at-collab-guest:" + linkToken,collab.name); } catch(ignore) {}
      renderAll();setFormData(null);collabConnect(linkToken);collabApplyUI();
      $("at-share-open").hidden=true;
      status(collab.role==="edit"?"دخلت بصلاحية العرض والتعديل.":"دخلت بصلاحية العرض فقط.","ok");
    } catch (error) {
      collab.active=false;collabStopSocket();
      $("at-guest-dialog").close();
      status(error.message || "تعذّر الانضمام إلى مساحة العمل.","bad");
      toast(error.message || "رابط المشاركة غير صالح أو تم إلغاؤه.",true);
    }
  }
  async function collabResumeOwner() {
    var saved=null;
    try { saved=JSON.parse(localStorage.getItem("tg:account-tree-collab:" + treeMode)||"null"); } catch(ignore) {}
    if (!saved || !saved.ownerToken) return;
    try {
      var snapshot=await collabRequest("GET","/api/account-trees/share?token=" + encodeURIComponent(saved.ownerToken));
      collab.active=true;collab.revoked=false;collab.isOwner=true;collab.token=saved.ownerToken;collab.ownerToken=saved.ownerToken;
      collab.role="owner";collab.mode=treeMode;collab.version=Number(snapshot.version)||1;
      collab.name=collabAccountName()||"صاحب العمل";collab.clientId=collabMakeClientId();collab.color="#287c82";
      accounts=Array.isArray(snapshot.state.accounts)?snapshot.state.accounts.map(Model.normalizeAccount):[];
      selectedId="";editingId="";draftParentId="";
      renderAll();setFormData(null);collabConnect(collab.token);collabApplyUI();
      status("تمت استعادة جلسة المشاركة. يمكنك متابعة إدارتها.","ok");
    } catch (error) {
      try { localStorage.removeItem("tg:account-tree-collab:" + treeMode); } catch(ignore) {}
      status("لم تعد جلسة المشاركة السابقة متاحة. بقيت نسختك المحلية محفوظة.");
    }
  }

  function currentMode() { return MODE_CONFIG[treeMode] || MODE_CONFIG.accounts; }
  function currentStorageKey() { return currentMode().storageKey; }
  function applyModeUI() {
    var cfg = currentMode();
    $("at-page-title").textContent = cfg.title;
    $("at-download-template").textContent = "تنزيل نموذج Excel";
    $("at-download-template").title = "تنزيل نموذج Excel المنسق لـ " + cfg.sheetName;
    $("at-kicker").textContent = cfg.kicker;
    $("at-page-subtitle").textContent = cfg.subtitle;
    $("at-tree-kicker").textContent = cfg.treeKicker;
    $("at-tree-title").textContent = cfg.treeTitle;
    $("at-tree-subtitle").textContent = cfg.treeSubtitle;
    $("at-parent-field-label").textContent = cfg.parentLabel;
    $("at-code-field-label").textContent = cfg.codeLabel;
    $("at-name-field-label").textContent = cfg.nameLabel;
    $("at-name-en-field-label").textContent = "الاسم بالإنجليزية";
    $("at-notes-label").textContent = cfg.notesLabel;
    $("at-tree-foot").textContent = cfg.accountDetails
      ? "يمكنك وضع الحساب تحت أي مستوى، وتحديد نوعه الرئيسي أو الفرعي بصورة مستقلة."
      : "يمكنك ربط أي عنصر بأي مستوى أعلى، ويُحسب المستوى تلقائياً من موقعه في الشجرة.";
    $("at-tree-empty").querySelector("b").textContent = cfg.emptyTitle;
    $("at-tree-empty").querySelector("span").textContent = cfg.emptyHint;
    $("at-empty-add").textContent = "＋ إنشاء أول عنصر";
    $("at-search").placeholder = "ابحث " + cfg.codeLabel + " أو الاسم";
    var addRootButton = $("at-add-root");
    addRootButton.textContent = "";
    addRootButton.appendChild(element("b", "", "＋"));
    addRootButton.appendChild(document.createTextNode(" " + cfg.rootLabel));
    var addChildButton = $("at-add-child");
    addChildButton.textContent = "";
    addChildButton.appendChild(element("b", "", "↳"));
    addChildButton.appendChild(document.createTextNode(" إضافة تحت المحدد"));
    $("at-clear").textContent = "تصفير هذه الشجرة";
    $("at-form-kicker").textContent = cfg.kicker;
    $("at-form-title").textContent = "بطاقة جديدة";
    $("at-form-hint").textContent = "أدخل الرمز والاسم، ثم اختر العنصر الأعلى إن وجد.";
    $("at-save").textContent = "حفظ العنصر";
    $("at-parent-label").textContent = cfg.parentLabel + ": —";
    $("at-table-title").textContent = cfg.tableTitle;
    $("at-table-description").textContent = cfg.tableDescription;
    $("at-table-code-head").textContent = cfg.headers[0];
    $("at-table-name-head").textContent = cfg.headers[1];
    $("at-table-parent-head").textContent = cfg.headers[4];
    $("at-table-empty").textContent = "لا توجد عناصر لعرضها. أضف عنصراً من الشجرة.";
    $("at-mode-details").hidden = cfg.accountDetails;
    $("at-account-details").hidden = !cfg.accountDetails;
    $("at-account-section-title").hidden = !cfg.accountDetails;
    $("at-mode-type-label").textContent = cfg.modeTypeLabel;
    $("at-mode-responsible-label").textContent = cfg.responsibleLabel;
    $("at-mode-extra-label").textContent = cfg.extraLabel;
    $("at-mode-branch-label").textContent = cfg.branchLabel;
    $("at-mode-type").textContent = "";
    (cfg.modeTypeOptions || []).forEach(function (value) {
      var option = document.createElement("option");
      option.value = value; option.textContent = value; $("at-mode-type").appendChild(option);
    });
    document.querySelectorAll("[data-tree-mode]").forEach(function (button) {
      var active = button.getAttribute("data-tree-mode") === treeMode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    $("at-tree-count").textContent = accounts.length + " " + cfg.plural;
    $("at-table-count").textContent = accounts.length + " " + cfg.plural;
    $("at-tab-chart").hidden = treeMode !== "org_structure";
    if (treeMode !== "org_structure" && activeTab === "chart") setTab("card");
  }
  function switchTreeMode(nextMode) {
    if (collab.active || collab.revoked) { toast("لا يمكن تغيير نوع الشجرة أثناء المشاركة أو بعد إلغاء رابطها.", true); return; }
    if (!MODE_CONFIG[nextMode] || nextMode === treeMode) return;
    persist();
    try { localStorage.setItem("tg:account-tree-last-mode", nextMode); } catch (ignore) {}
    treeMode = nextMode;
    orgChartView = null; orgChartFitWidth = 0; orgChartLayout = null;
    accounts = []; selectedId = ""; editingId = ""; draftParentId = ""; collapsed = {};
    $("at-search").value = "";
    loadSaved();
    applyModeUI();
    renderAll();
    startNew("");
    status("تم فتح " + currentMode().treeTitle, "ok");
  }

  var FORM_FIELDS = {
    code: "at-code", name: "at-name", nameEn: "at-name-en", classification: "at-classification",
    accountType: "at-account-type", group: "at-group", analyticType: "at-analytic-type",
    modeType: "at-mode-type", responsible: "at-mode-responsible", modeExtra: "at-mode-extra", branch: "at-mode-branch",
    cashFlowType: "at-cash-flow", nature: "at-nature", reportType: "at-report-type",
    lastReconciliation: "at-last-reconciliation", generalAccount: "at-general-account",
    contractType: "at-contract-type", notes: "at-notes"
  };
  var CHECK_FIELDS = { useCostCenters: "at-use-centers", useProjects: "at-use-projects" };
  function stamp(value) {
    if (!value) return "—";
    try { return new Date(value).toLocaleString("ar", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }); }
    catch (error) { return "—"; }
  }
  function toast(message, bad) {
    var box = $("at-toast");
    if (!box) return;
    clearTimeout(toastTimer);
    box.textContent = message;
    box.classList.add("visible");
    box.style.background = bad ? "#913f43" : "#182c3e";
    toastTimer = setTimeout(function () { box.classList.remove("visible"); }, 3200);
  }
  function status(message, type) {
    var el = $("at-status");
    if (!el) return;
    el.textContent = message;
    el.className = "at-status" + (type ? " " + type : "");
  }
  function persist() {
    try {
      localStorage.setItem(currentStorageKey(), JSON.stringify({ schemaVersion: 2, treeMode: treeMode, accounts: accounts }));
      captureHistory();
      updateAuditSummary();
      status(collab.active ? "تم الحفظ محلياً؛ جارٍ إرسال التحديث للمشاركين…" : "تم الحفظ على هذا الجهاز", "ok");
      collabQueueSave();
      return true;
    } catch (error) {
      status("تعذر الحفظ المحلي؛ قد تكون مساحة المتصفح ممتلئة.", "bad");
      toast("تعذر حفظ الدليل في المتصفح. صدّر نسخة JSON قبل مغادرة الصفحة.", true);
      return false;
    }
  }
  function loadSaved() {
    try {
      var raw = localStorage.getItem(currentStorageKey());
      var parsed = raw ? JSON.parse(raw) : null;
      accounts = Array.isArray(parsed) ? parsed.map(Model.normalizeAccount) :
        (parsed && Array.isArray(parsed.accounts) ? parsed.accounts.map(Model.normalizeAccount) : []);
      var validation = Model.validate(accounts);
      if (!validation.valid) accounts = [];
    } catch (error) { accounts = []; }
  }
  function byId() { return Model.indexById(accounts); }
  function selectedAccount() { return accounts.find(function (item) { return item.id === selectedId; }) || null; }
  function formParentId() {
    return editingId ? (accounts.find(function (a) { return a.id === editingId; }) || {}).parentId || "" :
      ( $("at-parent").value || draftParentId || "" );
  }
  function allDescendants(id) { return Model.descendants(accounts, id).map(function (a) { return a.id; }); }
  function suggestedCode(parentId) {
    var parent = parentId ? byId().get(parentId) : null;
    var prefix = parent ? parent.code : "";
    var siblings = accounts.filter(function (a) { return (a.parentId || "") === (parentId || ""); });
    var used = new Set(siblings.map(function (a) { return a.code; }));
    var n = 1, candidate = "";
    do { candidate = prefix + String(n++); } while (used.has(candidate) && n < 10000);
    return candidate;
  }
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }
  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function childMap() {
    var map = new Map();
    accounts.forEach(function (account) {
      var parent = account.parentId || "";
      var list = map.get(parent) || [];
      list.push(account);
      map.set(parent, list);
    });
    map.forEach(function (list) { list.sort(Model.compareCode); });
    return map;
  }
  function getVisibleIds(query) {
    if (!query) return null;
    var matching = new Set();
    accounts.forEach(function (account) {
      if ((account.code + " " + account.name + " " + account.nameEn).toLocaleLowerCase().indexOf(query) < 0) return;
      var cursor = account, seen = new Set();
      while (cursor && !seen.has(cursor.id)) {
        matching.add(cursor.id); seen.add(cursor.id);
        cursor = cursor.parentId ? byId().get(cursor.parentId) : null;
      }
    });
    return matching;
  }
  function renderTree() {
    var root = $("at-tree"), empty = $("at-tree-empty"), query = String(($("at-search").value || "")).trim().toLocaleLowerCase();
    root.textContent = "";
    if (!accounts.length) {
      empty.classList.add("visible");
      $("at-tree-count").textContent = "0 حساب";
      return;
    }
    empty.classList.remove("visible");
    var children = childMap(), visible = getVisibleIds(query), listRoot = element("ul");
    function addLevel(parent, container) {
      (children.get(parent || "") || []).forEach(function (account) {
        if (visible && !visible.has(account.id)) return;
        var kids = children.get(account.id) || [], li = element("li"), row = element("div", "at-tree-row");
        var toggle = element("button", "at-tree-toggle", kids.length ? (collapsed[account.id] && !query ? "+" : "−") : "·");
        toggle.type = "button";
        toggle.disabled = !kids.length;
        toggle.classList.toggle("spacer", !kids.length);
        toggle.setAttribute("aria-label", kids.length ? ((collapsed[account.id] && !query) ? "فتح الفروع" : "طي الفروع") : "لا توجد فروع");
        toggle.setAttribute("aria-expanded", kids.length ? String(!(collapsed[account.id] && !query)) : "false");
        toggle.addEventListener("click", function (event) {
          event.stopPropagation(); collapsed[account.id] = !collapsed[account.id]; renderTree();
        });
        var button = element("button", "at-tree-node" + (account.id === selectedId ? " selected" : ""));
        button.type = "button"; button.setAttribute("role", "treeitem");
        button.setAttribute("aria-selected", account.id === selectedId ? "true" : "false");
        var nodeType = account.accountType === "رئيسي" ? "main" : "sub";
        var nodeIcon = element("span", "at-tree-icon is-" + nodeType);
        nodeIcon.setAttribute("aria-hidden", "true");
        var treeIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        treeIcon.setAttribute("viewBox", "0 0 20 20");
        treeIcon.setAttribute("aria-hidden", "true");
        function addTreeIconPath(pathData) {
          var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
          path.setAttribute("d", pathData);
          treeIcon.appendChild(path);
        }
        if (nodeType === "main") {
          addTreeIconPath("M2.3 5.1h5.1l1.5 1.6h8.8a1 1 0 0 1 1 1v7.5a1.2 1.2 0 0 1-1.2 1.2H2.5a1.2 1.2 0 0 1-1.2-1.2V6.3a1.2 1.2 0 0 1 1-1.2Z");
          addTreeIconPath("M1.8 8h16.4");
        } else {
          addTreeIconPath("M4 2.1h8.4l3.5 3.5v12.2H4a1.2 1.2 0 0 1-1.2-1.2V3.3A1.2 1.2 0 0 1 4 2.1Z");
          addTreeIconPath("M12.2 2.3v3.8H16M6.2 9h7.4M6.2 12h7.4M6.2 15h4.3");
        }
        nodeIcon.appendChild(treeIcon);
        var code = element("span", "at-node-code", account.code);
        var name = element("span", "at-node-name", account.name);
        var kind = element("span", "at-node-kind " + nodeType, account.accountType);
        button.appendChild(nodeIcon); button.appendChild(code); button.appendChild(name); button.appendChild(kind);
        button.addEventListener("click", function () { selectAccount(account.id); });
        row.appendChild(toggle); row.appendChild(button); li.appendChild(row);
        if (kids.length && !(collapsed[account.id] && !query)) {
          var nested = element("ul"); addLevel(account.id, nested); li.appendChild(nested);
        }
        container.appendChild(li);
      });
    }
    addLevel("", listRoot);
    // Orphaned records are never silently hidden; expose them at the root for review.
    accounts.filter(function (a) { return a.parentId && !byId().has(a.parentId); }).forEach(function (account) {
      var li = element("li"), row = element("div", "at-tree-row"), toggle = element("button", "at-tree-toggle spacer", "·");
      toggle.type = "button"; toggle.disabled = true;
      var button = element("button", "at-tree-node" + (account.id === selectedId ? " selected" : ""));
      button.type = "button"; button.appendChild(element("span", "at-node-code", account.code));
      button.appendChild(element("span", "at-node-name", account.name));
      button.addEventListener("click", function () { selectAccount(account.id); });
      row.appendChild(toggle); row.appendChild(button); li.appendChild(row); listRoot.appendChild(li);
    });
    root.appendChild(listRoot);
    $("at-tree-count").textContent = accounts.length + " حساب";
  }
  function renderParentOptions(selectedParent) {
    var select = $("at-parent"), prior = selectedParent || "";
    select.textContent = "";
    var rootOption = element("option", "", "— حساب رئيسي أعلى —");
    rootOption.value = ""; select.appendChild(rootOption);
    var excluded = editingId ? new Set([editingId].concat(allDescendants(editingId))) : new Set();
    Model.sorted(accounts).forEach(function (account) {
      if (excluded.has(account.id)) return;
      var option = element("option", "", account.code + " — " + account.name);
      option.value = account.id;
      select.appendChild(option);
    });
    select.value = prior;
  }
  function setField(name, value) {
    var el = $(FORM_FIELDS[name]);
    if (el) el.value = value == null ? "" : String(value);
  }
  function setFormData(account) {
    Object.keys(FORM_FIELDS).forEach(function (key) { setField(key, account ? account[key] : ""); });
    Object.keys(CHECK_FIELDS).forEach(function (key) { $(CHECK_FIELDS[key]).checked = !!(account && account[key]); });
    renderParentOptions(account ? account.parentId : draftParentId);
    $("at-level").value = String(account ? Model.levelOf(account, byId()) : draftParentId ? Model.levelOf(byId().get(draftParentId), byId()) + 1 : 1);
    $("at-level-badge").textContent = $("at-level").value;
    $("at-form-title").textContent = account ? "تعديل بطاقة العنصر" : "بطاقة عنصر جديدة";
    $("at-form-hint").textContent = account ? "راجع بيانات العنصر وحدّث الحقول المطلوبة قبل الحفظ." : "أدخل الرمز والاسم، ثم اربطه بالعنصر الأعلى إن وجد.";
    $("at-save").textContent = account ? "حفظ التعديلات" : "حفظ العنصر";
    $("at-delete").disabled = !account;
    $("at-record-date").textContent = account ? "آخر تعديل: " + stamp(account.updatedAt) : "لم يتم الحفظ بعد";
    $("at-created-by").textContent = account ? account.createdBy : "—";
    $("at-updated-by").textContent = account ? account.updatedBy : "—";
    $("at-created-at").textContent = account ? stamp(account.createdAt) : "—";
    $("at-updated-at").textContent = account ? stamp(account.updatedAt) : "—";
    updateParentLabel();
    updateCodeWarning();
  }
    function updateParentLabel() {
    var pid = $("at-parent").value, parent = pid ? byId().get(pid) : null;
    $("at-parent-label").textContent = currentMode().parentLabel + ": " + (parent ? parent.code + " — " + parent.name : "لا يوجد (في المستوى الأعلى)");
    var level = pid && byId().has(pid) ? Model.levelOf(byId().get(pid), byId()) + 1 : 1;
    $("at-level").value = String(editingId ? Model.levelOf(byId().get(editingId), byId()) : level);
    $("at-level-badge").textContent = $("at-level").value;
  }
  function updateCodeWarning() {
    // Account codes are independent of their parent path and remain user-defined.
    var box = $("at-code-warning"); box.textContent = ""; box.hidden = true;
  }
  function updateButtons() {
    var locked = !collabCanEdit();
    $("at-add-child").disabled = locked || !selectedId;
    $("at-add-sibling").disabled = locked || !selectedId;
    $("at-add-root").disabled = locked;
    $("at-delete").disabled = locked || !editingId;
    collabApplyUI();
  }
  function selectAccount(id) {
    var account = accounts.find(function (a) { return a.id === id; });
    if (!account) return;
    selectedId = id; editingId = id; draftParentId = account.parentId || "";
    setFormData(account); renderTree(); renderTable(); updateButtons();
    if (activeTab === "chart") renderOrgChart();
    else if (activeTab !== "card") setTab("card");
    status("تم فتح الحساب " + account.code, "ok");
  }
  function startNew(parentId) {
    if (!collabCanEdit()) { toast("صلاحية هذا الرابط لا تسمح بالتعديل.", true); return; }
    editingId = ""; draftParentId = parentId || ""; codeTouched = false; selectedId = parentId || "";
    $("at-form").reset();
    renderParentOptions(draftParentId);
    $("at-classification").value = "other";
    $("at-account-type").value = "رئيسي";
    $("at-analytic-type").value = "none";
    $("at-cash-flow").value = "none";
    $("at-nature").value = "none";
    $("at-report-type").value = "all";
    $("at-contract-type").value = "none";
    if ($("at-mode-type").options.length) $("at-mode-type").selectedIndex = 0;
    $("at-code").value = Model.suggestNextCode ? Model.suggestNextCode(accounts, draftParentId) : suggestedCode(draftParentId);
    $("at-level").value = String(draftParentId && byId().has(draftParentId) ? Model.levelOf(byId().get(draftParentId), byId()) + 1 : 1);
    $("at-level-badge").textContent = $("at-level").value;
    $("at-form-title").textContent = "بطاقة جديدة";
    $("at-form-hint").textContent = "أدخل الرمز والاسم، ثم اختر العنصر الأعلى إن وجد.";
    $("at-save").textContent = "حفظ العنصر";
    $("at-delete").disabled = true;
    $("at-record-date").textContent = "لم يتم الحفظ بعد";
    $("at-created-by").textContent = "—"; $("at-updated-by").textContent = "—";
    $("at-created-at").textContent = "—"; $("at-updated-at").textContent = "—";
    updateParentLabel(); updateCodeWarning(); renderTree(); renderParentOptions(draftParentId); updateButtons();
    $("at-code").focus();
  }
  
  function orgSvg(tag, attrs, text) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, String(attrs[key])); });
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function orgChartShort(value, max) {
    var text = String(value || "").trim();
    return text.length > max ? text.slice(0, Math.max(1, max - 1)) + "…" : text;
  }
  function orgChartNumber(value) {
    return Number.isFinite(Number(value)) ? Number(value) : 0;
  }
  function orgChartSetView() {
    var svg = $("at-org-chart-svg");
    if (!svg || !orgChartView) return;
    svg.setAttribute("viewBox", [
      orgChartView.x, orgChartView.y, orgChartView.width, orgChartView.height
    ].join(" "));
    var percent = orgChartFitWidth ? Math.round(orgChartFitWidth / orgChartView.width * 100) : 100;
    $("at-org-chart-zoom-label").textContent = Math.max(1, percent) + "%";
  }
  function orgChartFit() {
    if (!orgChartLayout) return;
    var svg = $("at-org-chart-svg"), rect = svg.getBoundingClientRect();
    var viewportWidth = rect.width || 1100, viewportHeight = rect.height || 620;
    var ratio = viewportWidth / viewportHeight;
    var width = orgChartLayout.width, height = orgChartLayout.height;
    if (width / height > ratio) height = width / ratio;
    else width = height * ratio;
    width *= 1.08; height *= 1.08;
    orgChartView = {
      x: (orgChartLayout.width - width) / 2,
      y: (orgChartLayout.height - height) / 2,
      width: width, height: height
    };
    orgChartFitWidth = width;
    orgChartSetView();
  }
  function orgChartZoom(factor, clientX, clientY) {
    if (!orgChartView) return;
    var rect = $("at-org-chart-svg").getBoundingClientRect();
    var rx = Number.isFinite(clientX) && rect.width ? (clientX - rect.left) / rect.width : 0.5;
    var ry = Number.isFinite(clientY) && rect.height ? (clientY - rect.top) / rect.height : 0.5;
    rx = Math.max(0, Math.min(1, rx)); ry = Math.max(0, Math.min(1, ry));
    var width = Math.max(orgChartFitWidth / 5, Math.min(orgChartFitWidth * 4, orgChartView.width * factor));
    var height = orgChartView.height * width / orgChartView.width;
    orgChartView.x += (orgChartView.width - width) * rx;
    orgChartView.y += (orgChartView.height - height) * ry;
    orgChartView.width = width; orgChartView.height = height;
    orgChartSetView();
  }
  function orgChartNodeAccent(level) {
    return level === 1 ? "#087f83" : level === 2 ? "#487fa4" : level === 3 ? "#7a70a9" : "#b07a45";
  }
  function renderOrgChart() {
    if (treeMode !== "org_structure") return;
    var svg = $("at-org-chart-svg"), empty = $("at-org-chart-empty");
    if (!svg || !empty) return;
    orgChartLayout = Model.organizationLayout(accounts);
    $("at-org-chart-count").textContent = accounts.length + " " + currentMode().plural;
    if (!accounts.length) {
      svg.textContent = "";
      svg.hidden = true;
      empty.hidden = false;
      $("at-org-chart-selection").hidden = true;
      $("at-org-chart-hint").textContent = "أضف الإدارة الرئيسية لتبدأ بناء الشكل التنظيمي.";
      orgChartView = null; orgChartFitWidth = 0;
      return;
    }
    svg.hidden = false;
    empty.hidden = true;
    svg.textContent = "";
    var defs = orgSvg("defs", {});
    var filter = orgSvg("filter", { id:"at-org-node-shadow", x:"-20%", y:"-25%", width:"140%", height:"160%" });
    filter.appendChild(orgSvg("feDropShadow", { dx:0, dy:4, stdDeviation:5, "flood-color":"#19394b", "flood-opacity":".12" }));
    defs.appendChild(filter); svg.appendChild(defs);

    var linksGroup = orgSvg("g", { "aria-hidden":"true" });
    orgChartLayout.edges.forEach(function (edge) {
      var mid = (edge.y1 + edge.y2) / 2;
      var d = "M " + edge.x1 + " " + edge.y1 +
        " C " + edge.x1 + " " + mid + ", " + edge.x2 + " " + mid + ", " + edge.x2 + " " + edge.y2;
      linksGroup.appendChild(orgSvg("path", { d:d, class:"at-org-link" }));
      linksGroup.appendChild(orgSvg("circle", { cx:edge.x2, cy:edge.y2, r:4.2, class:"at-org-link-dot" }));
    });
    svg.appendChild(linksGroup);

    var nodesGroup = orgSvg("g", { class:"at-org-nodes" });
    orgChartLayout.nodes.forEach(function (node) {
      var isRoot = !node.parentId || !accounts.some(function (account) { return account.id === node.parentId; });
      var group = orgSvg("g", {
        class:"at-org-card" + (isRoot ? " at-org-card-root" : "") + (node.id === selectedId ? " selected" : ""),
        "data-org-node-id":node.id, tabindex:"0", role:"button",
        "aria-label":node.code + " — " + node.name + " — " + (node.modeType || "وحدة إدارية")
      });
      group.appendChild(orgSvg("title", {}, node.code + " — " + node.name +
        (node.responsible ? " · المسؤول: " + node.responsible : "")));
      group.appendChild(orgSvg("rect", {
        x:node.x, y:node.y, width:node.width, height:node.height, rx:13,
        class:"at-org-card-bg", filter:"url(#at-org-node-shadow)"
      }));
      group.appendChild(orgSvg("rect", {
        x:node.x + 1, y:node.y + 1, width:node.width - 2, height:7, rx:4,
        class:"at-org-card-accent", fill:orgChartNodeAccent(node.level), style:"fill:" + orgChartNodeAccent(node.level)
      }));
      group.appendChild(orgSvg("text", {
        x:node.x + node.width - 16, y:node.y + 28, class:"at-org-card-code",
        "text-anchor":"end", direction:"rtl"
      }, "رمز " + node.code));
      group.appendChild(orgSvg("text", {
        x:node.x + 15, y:node.y + 28, class:"at-org-card-level",
        "text-anchor":"start", direction:"rtl"
      }, "المستوى " + node.level));
      group.appendChild(orgSvg("text", {
        x:node.centerX, y:node.y + 59, class:"at-org-card-name",
        "text-anchor":"middle", direction:"rtl", "unicode-bidi":"plaintext"
      }, orgChartShort(node.name, 24)));
      group.appendChild(orgSvg("line", {
        x1:node.x + 17, y1:node.y + 72, x2:node.x + node.width - 17, y2:node.y + 72,
        class:"at-org-card-separator"
      }));
      group.appendChild(orgSvg("text", {
        x:node.centerX, y:node.y + 91, class:"at-org-card-type",
        "text-anchor":"middle", direction:"rtl"
      }, orgChartShort(node.modeType || node.accountType || "وحدة إدارية", 24)));
      var meta = node.responsible ? "المسؤول: " + node.responsible :
        node.modeExtra ? "الرقم الوظيفي: " + node.modeExtra :
        node.branch ? "الموقع: " + node.branch : "";
      if (meta) {
        group.appendChild(orgSvg("text", {
          x:node.centerX, y:node.y + 108, class:"at-org-card-meta",
          "text-anchor":"middle", direction:"rtl"
        }, orgChartShort(meta, 31)));
      }
      nodesGroup.appendChild(group);
    });
    svg.appendChild(nodesGroup);
    if (!orgChartView) orgChartFit();
    else orgChartSetView();
    if (selectedId) {
      var selected = accounts.find(function (account) { return account.id === selectedId; });
      if (selected) {
        $("at-org-chart-selection").hidden = false;
        $("at-org-chart-selected-name").textContent = selected.code + " — " + selected.name;
        $("at-org-chart-selected-meta").textContent =
          (selected.modeType || "وحدة إدارية") +
          (selected.responsible ? " · " + selected.responsible : "") +
          (selected.branch ? " · " + selected.branch : "");
        $("at-org-chart-hint").textContent = "الوحدة المحددة: " + selected.name;
      } else {
        $("at-org-chart-selection").hidden = true;
        $("at-org-chart-hint").textContent = "اضغط على أي وحدة لعرض تفاصيلها أو فتح بطاقتها.";
      }
    } else {
      $("at-org-chart-selection").hidden = true;
      $("at-org-chart-hint").textContent = "اضغط على أي وحدة لعرض تفاصيلها أو فتح بطاقتها.";
    }
  }
  function selectOrgChartNode(id) {
    var account = accounts.find(function (item) { return item.id === id; });
    if (!account) return;
    selectedId = id; editingId = id; draftParentId = account.parentId || "";
    setFormData(account); renderTree(); updateButtons(); renderOrgChart();
    status("تم تحديد " + account.name, "ok");
  }
  function orgChartPointerDown(event) {
    if (event.button !== 0 || event.target.closest("[data-org-node-id]") || !orgChartView) return;
    var svg = $("at-org-chart-svg");
    orgChartDrag = { x:event.clientX, y:event.clientY, view:{
      x:orgChartView.x, y:orgChartView.y, width:orgChartView.width, height:orgChartView.height
    }};
    $("at-org-chart-canvas").classList.add("is-dragging");
    try { svg.setPointerCapture(event.pointerId); } catch (ignore) {}
  }
  function orgChartPointerMove(event) {
    if (!orgChartDrag || !orgChartView) return;
    var rect = $("at-org-chart-svg").getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var dx = (event.clientX - orgChartDrag.x) * orgChartDrag.view.width / rect.width;
    var dy = (event.clientY - orgChartDrag.y) * orgChartDrag.view.height / rect.height;
    orgChartView.x = orgChartDrag.view.x - dx;
    orgChartView.y = orgChartDrag.view.y - dy;
    orgChartSetView();
  }
  function orgChartPointerUp() {
    orgChartDrag = null;
    $("at-org-chart-canvas").classList.remove("is-dragging");
  }
  function orgChartWheel(event) {
    if (!orgChartView) return;
    event.preventDefault();
    orgChartZoom(event.deltaY < 0 ? 0.88 : 1.14, event.clientX, event.clientY);
  }
  function orgChartKeyActivate(event) {
    if ((event.key === "Enter" || event.key === " ") && event.target.closest("[data-org-node-id]")) {
      event.preventDefault();
      selectOrgChartNode(event.target.closest("[data-org-node-id]").getAttribute("data-org-node-id"));
    }
  }
  function orgChartFullscreen() {
    var panel = $("at-org-chart-view");
    if (document.fullscreenElement === panel) {
      if (document.exitFullscreen) document.exitFullscreen().catch(function () {});
      return;
    }
    if (!panel.requestFullscreen) { toast("ملء الشاشة غير مدعوم في هذا المتصفح.", true); return; }
    panel.requestFullscreen().then(function () {
      window.requestAnimationFrame(orgChartFit);
    }).catch(function () { toast("تعذّر فتح اللوحة بملء الشاشة.", true); });
  }

  function setTab(tab) {
    if (tab === "chart" && treeMode !== "org_structure") tab = "card";
    activeTab = tab;
    var card = tab === "card", table = tab === "table", chart = tab === "chart";
    $("at-card-view").hidden = !card;
    $("at-table-view").hidden = !table;
    $("at-org-chart-view").hidden = !chart;
    $("at-tab-card").classList.toggle("active", card);
    $("at-tab-table").classList.toggle("active", table);
    $("at-tab-chart").classList.toggle("active", chart);
    $("at-tab-card").setAttribute("aria-selected", String(card));
    $("at-tab-table").setAttribute("aria-selected", String(table));
    $("at-tab-chart").setAttribute("aria-selected", String(chart));
    if (table) renderTable();
    if (chart) renderOrgChart();
  }
  function renderTable() {
    var body = $("at-table-body");
    body.textContent = "";
    var rows = Model.exportRows(accounts);
    var sorted = Model.sorted(accounts);
    rows.forEach(function (values, index) {
      var account = sorted[index], tr = element("tr", account.id === selectedId ? "selected" : "");
      values.forEach(function (value) { tr.appendChild(element("td", "", value)); });
      tr.addEventListener("click", function () { selectAccount(account.id); });
      body.appendChild(tr);
    });
    $("at-table-empty").hidden = !!rows.length;
    $("at-table-count").textContent = rows.length + " " + currentMode().plural;
  }
    function renderAll() {
    renderTree(); renderTable(); updateButtons();
    $("at-tree-count").textContent = accounts.length + " " + currentMode().plural;
    if (activeTab === "chart") { orgChartView = null; renderOrgChart(); }
  }
    function readForm() {
    var data = {};
    Object.keys(FORM_FIELDS).forEach(function (key) { data[key] = $(FORM_FIELDS[key]).value.trim(); });
    Object.keys(CHECK_FIELDS).forEach(function (key) { data[key] = $(CHECK_FIELDS[key]).checked; });
    data.parentId = $("at-parent").value || "";
    return data;
  }
  function saveAccount(event) {
    event.preventDefault();
    if (!collabCanEdit()) { toast("هذا الرابط للعرض فقط؛ لا يمكنك حفظ تعديلات.", true); return; }
    var data = readForm(), current = editingId ? accounts.find(function (a) { return a.id === editingId; }) : null;
    if (!data.code || !data.name) { toast(currentMode().codeLabel + " و" + currentMode().nameLabel + " حقول إلزامية.", true); return; }
    if (accounts.some(function (a) { return a.code === data.code && a.id !== editingId; })) {
      toast("هذا الرمز مستخدم بالفعل. اختر رمزاً مختلفاً.", true); $("at-code").focus(); return;
    }
    if (editingId && data.parentId && (data.parentId === editingId || allDescendants(editingId).indexOf(data.parentId) >= 0)) {
      toast("لا يمكن نقل الحساب إلى نفسه أو إلى أحد فروعه.", true); return;
    }
    if (data.parentId && !byId().has(data.parentId)) { toast("العنصر الأعلى المحدد غير موجود.", true); return; }
    var now = Date.now();
    var record = Model.normalizeAccount(Object.assign({}, current || {}, data, {
      id: current ? current.id : undefined,
      createdAt: current ? current.createdAt : now,
      updatedAt: now,
      createdBy: current ? current.createdBy : (collab.active ? collab.name : "المستخدم الحالي"),
      updatedBy: collab.active ? collab.name : "المستخدم الحالي"
    }));
    var next = current ? accounts.map(function (a) { return a.id === current.id ? record : a; }) : accounts.concat([record]);
    var validation = Model.validate(next);
    if (!validation.valid) { toast(validation.errors[0].message, true); status("تعذر الحفظ بسبب خطأ في بنية الدليل", "bad"); return; }
    accounts = Model.sorted(next); selectedId = record.id; editingId = record.id; draftParentId = record.parentId;
    persist(); renderAll(); setFormData(record);
    if (validation.warnings.length) {
      $("at-code-warning").textContent = validation.warnings[0].message;
      $("at-code-warning").hidden = false;
      toast("تم الحفظ مع تنبيه في ترقيم الحساب. راجع التنبيه قبل التصدير.");
    } else { $("at-code-warning").hidden = true; toast("تم حفظ العنصر بنجاح."); }
  }
  function deleteAccount() {
    if (!collabCanEdit()) { toast("صلاحية هذا الرابط لا تسمح بالحذف.", true); return; }
    var account = accounts.find(function (a) { return a.id === editingId; });
    if (!account) return;
    var childCount = Model.descendants(accounts, account.id).length;
    var message = childCount ? "سيتم حذف الحساب " + account.code + " وجميع فروعه التابعة وعددها " + childCount + ". هل تريد المتابعة؟" :
      "هل تريد حذف الحساب " + account.code + " — " + account.name + "؟";
    if (!window.confirm(message)) return;
    var remove = new Set([account.id].concat(allDescendants(account.id)));
    accounts = accounts.filter(function (a) { return !remove.has(a.id); });
    selectedId = ""; editingId = ""; draftParentId = "";
    persist(); renderAll(); startNew("");
    toast("تم حذف الحساب والفرع المحدد.");
  }
  function templateAccounts() {
    var rows = [
      ["1", "نشاط تجاري", "0", "رئيسي"], ["2", "نشاط صناعي", "0", "رئيسي"],
      ["21", "مكتب المدير العام", "2", "رئيسي"], ["22", "الإدارة المالية", "2", "رئيسي"],
      ["23", "إدارة الموارد البشرية والشؤون الإدارية", "2", "رئيسي"], ["24", "إدارة المبيعات والتسويق", "2", "رئيسي"],
      ["25", "الإدارة الفنية", "2", "رئيسي"], ["26", "إدارة المشتريات الخارجية والمراسلات التجارية", "2", "رئيسي"],
      ["221", "قسم الحسابات", "22", "رئيسي"], ["2211", "الحسابات المالية", "221", "فرعي"],
      ["2212", "حسابات المخازن", "221", "فرعي"], ["2213", "مراجعة الحسابات", "221", "فرعي"],
      ["231", "الموارد البشرية", "23", "رئيسي"], ["2311", "الموارد البشرية", "231", "رئيسي"],
      ["23111", "الموارد البشرية", "2311", "فرعي"], ["232", "الشؤون الإدارية", "23", "رئيسي"],
      ["2321", "الشؤون الإدارية", "232", "رئيسي"], ["23211", "الشؤون الإدارية", "2321", "فرعي"]
    ];
    var codeIds = {}, list = [];
    rows.forEach(function (row) {
      var parentId = row[2] === "0" ? "" : (codeIds[row[2]] || "");
      var a = Model.normalizeAccount({ code: row[0], name: row[1], parentId: parentId,
        classification: row[0] === "1" || row[0] === "2" ? "other" : "expense",
        accountType: row[3] || (parentId ? "فرعي" : "رئيسي") });
      codeIds[row[0]] = a.id; list.push(a);
    });
    return list;
  }
  function loadSample() {
    if (accounts.length && !window.confirm("سيتم استبدال الدليل الحالي بالنموذج التجريبي المأخوذ من الصورة. هل تريد المتابعة؟")) return;
    accounts = templateAccounts(); collapsed = {}; selectedId = ""; editingId = "";
    persist(); renderAll(); startNew("");
    toast("تم تحميل نموذج الحسابات الظاهر في الصورة. يمكنك تعديله بالكامل.");
  }
  function download(blob, name) {
    var url = URL.createObjectURL(blob), anchor = element("a");
    anchor.href = url; anchor.download = name; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
  }
  var EXCEL_ENUM_LABELS = {
    classification: { asset:"الأصول", liability:"الالتزامات", equity:"حقوق الملكية", revenue:"الإيرادات", expense:"المصروفات", cost:"التكاليف", other:"أخرى" },
    analyticType: { none:"غير تحليلي", customer:"عملاء", supplier:"موردون", employee:"موظفون", bank:"بنوك", cash:"نقدية", inventory:"مخزون", asset:"أصل ثابت", other:"أخرى" },
    cashFlowType: { none:"غير محدد", operating:"تشغيلي", investing:"استثماري", financing:"تمويلي" },
    nature: { none:"غير محدد", debit:"مدين", credit:"دائن" },
    reportType: { all:"جميع التقارير", balance:"الميزانية العمومية", income:"قائمة الدخل", cashflow:"التدفقات النقدية", notes:"الإيضاحات" },
    contractType: { none:"غير محدد", contract:"حساب تعاقدي", retention:"ضمانات / محتجزات", advance:"دفعات مقدمة", other:"أخرى" }
  };
  function excelEnumLabel(group, value) {
    var map = EXCEL_ENUM_LABELS[group] || {};
    return Object.prototype.hasOwnProperty.call(map,String(value)) ? map[String(value)] : (value || "");
  }
  function excelEnumValue(group, value, fallback) {
    var map = EXCEL_ENUM_LABELS[group] || {}, text = String(value == null ? "" : value).trim();
    if (Object.prototype.hasOwnProperty.call(map,text)) return text;
    var key = Object.keys(map).find(function (candidate) { return map[candidate] === text; });
    return key || text || fallback;
  }

  function detailRowsForMode() {
    var list = Model.sorted(accounts), index = Model.indexById(list);
    function dateCell(value) {
      var date = new Date(Number(value) || Date.now());
      return isNaN(date.getTime()) ? "" : date.toISOString();
    }
    if (treeMode === "accounts") {
      return list.map(function (a) {
        return [
          a.code, a.name, a.nameEn, Model.parentCode(a, index), Model.levelOf(a, index), a.accountType,
          excelEnumLabel("classification",a.classification), a.group, excelEnumLabel("analyticType",a.analyticType),
          excelEnumLabel("cashFlowType",a.cashFlowType), excelEnumLabel("nature",a.nature), excelEnumLabel("reportType",a.reportType),
          a.lastReconciliation, a.generalAccount, a.useCostCenters ? "نعم" : "لا",
          a.useProjects ? "نعم" : "لا", excelEnumLabel("contractType",a.contractType), a.notes, a.createdBy, a.updatedBy,
          dateCell(a.createdAt), dateCell(a.updatedAt)
        ];
      });
    }
    if (treeMode === "cost_centers") {
      return list.map(function (a) {
        return [
          a.code, a.name, a.nameEn, Model.parentCode(a, index), Model.levelOf(a, index), a.accountType,
          a.modeType, a.responsible, a.modeExtra, a.branch, a.notes, a.createdBy, a.updatedBy,
          dateCell(a.createdAt), dateCell(a.updatedAt)
        ];
      });
    }
    return list.map(function (a) {
      return [
        a.code, a.name, a.nameEn, Model.parentCode(a, index), Model.levelOf(a, index), a.accountType,
        a.modeType, a.responsible, a.modeExtra, a.branch, a.notes, a.createdBy, a.updatedBy,
        dateCell(a.createdAt), dateCell(a.updatedAt)
      ];
    });
  }
  function excelSheetOptions(sheet, headers, rows) {
    var lastColumn = XLSX.utils.encode_col(Math.max(0, headers.length - 1));
    sheet["!cols"] = headers.map(function (header) {
      var label = String(header || "");
      return { wch: Math.max(14, Math.min(38, label.length * 1.35 + 8)) };
    });
    sheet["!views"] = [{ RTL: true, state: "frozen", ySplit: 1, showGridLines: true }];
    sheet["!autofilter"] = { ref: "A1:" + lastColumn + Math.max(1, rows.length + 1) };
    sheet["!sheetView"] = { rightToLeft: true };
    return sheet;
  }
  function excelFilename(prefix, cfg, extension) {
    return prefix + "_" + cfg.sheetName.replace(/\s+/g, "_") + "_" +
      new Date().toISOString().slice(0, 10) + extension;
  }
  function exportWorkbook() {
    if (!accounts.length) { toast("لا توجد عناصر لتصديرها.", true); return; }
    var cfg = currentMode(), summaryRows = Model.exportRows(accounts), primaryRows = detailRowsForMode();
    var primaryHeaders = cfg.detailHeaders, summaryHeaders = cfg.headers;
    var profile = $("at-export-profile") ? $("at-export-profile").value : "general";
    var filename = excelFilename(profile === "onyx" ? "OnyxPro" : "بيانات", cfg, ".xlsx");
    if (profile === "onyx" && Model.onyxProExport) {
      var onyx = Model.onyxProExport(accounts);
      primaryHeaders = onyx.headers;
      primaryRows = onyx.rows;
    }
    if (window.XLSX && XLSX.utils && XLSX.writeFile) {
      var workbook = XLSX.utils.book_new();
      // The first sheet contains every main field visible in the selected tree's record card.
      var primary = excelSheetOptions(
        XLSX.utils.aoa_to_sheet([primaryHeaders].concat(primaryRows)), primaryHeaders, primaryRows
      );
      XLSX.utils.book_append_sheet(workbook, primary, cfg.sheetName);
      var summary = excelSheetOptions(
        XLSX.utils.aoa_to_sheet([summaryHeaders].concat(summaryRows)), summaryHeaders, summaryRows
      );
      XLSX.utils.book_append_sheet(workbook, summary, cfg.detailSheetName);
      workbook.Workbook = workbook.Workbook || {};
      workbook.Workbook.Views = [{ RTL: true }];
      XLSX.writeFile(workbook, filename, { compression: true });
      status("تم إعداد ملف Excel باتجاه من اليمين إلى اليسار", "ok");
      toast("تم تصدير البيانات الرئيسية والملخص إلى Excel.");
      return;
    }
    exportExcelXml(primaryHeaders, primaryRows, summaryHeaders, summaryRows,
      filename.replace(/\.xlsx$/, ".xls"), cfg.sheetName, cfg.detailSheetName);
  }
  function xmlSheet(name, headers, rows) {
    var all = [headers].concat(rows), xml = '<Worksheet ss:Name="' + xmlEscape(name) + '"><Table>';
    headers.forEach(function (header) {
      var width = Math.max(85, Math.min(250, String(header || "").length * 10 + 35));
      xml += '<Column ss:Width="' + width + '"/>';
    });
    all.forEach(function (row, ri) {
      xml += "<Row>";
      row.forEach(function (cell) {
        var type = typeof cell === "number" ? "Number" : "String";
        xml += '<Cell' + (ri === 0 ? ' ss:StyleID="Header"' : "") + '><Data ss:Type="' + type + '">' + xmlEscape(cell) + "</Data></Cell>";
      });
      xml += "</Row>";
    });
    return xml + "</Table><WorksheetOptions xmlns=\"urn:schemas-microsoft-com:office:excel\"><DisplayRightToLeft/><FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane></WorksheetOptions></Worksheet>";
  }
  function exportExcelXml(primaryHeaders, primaryRows, summaryHeaders, summaryRows, filename, sheetName, summarySheetName) {
    var xml = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      '<Styles><Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#087F83" ss:Pattern="Solid"/></Style></Styles>' +
      xmlSheet(sheetName, primaryHeaders, primaryRows) + xmlSheet(summarySheetName, summaryHeaders, summaryRows) +
      "</Workbook>";
    download(new Blob(["\ufeff", xml], { type: "application/vnd.ms-excel;charset=utf-8" }), filename);
    status("تم إعداد ملف Excel المتوافق باتجاه من اليمين إلى اليسار", "ok");
    toast("تم التصدير بصيغة Excel متوافقة (XLS).");
  }
  function templateInstructions(cfg) {
    var rows = [
      ["تعليمات استخدام النموذج", "التوضيح"],
      ["الورقة المطلوبة", "أدخل البيانات في ورقة «" + cfg.sheetName + "» فقط، مع الإبقاء على أسماء الأعمدة كما هي."],
      ["الرمز", "حقل إلزامي وفريد لكل حساب أو مركز أو وحدة."],
      ["الاسم", "حقل إلزامي. لا تتركه فارغاً."],
      ["العنصر الأعلى", "اكتب رمز العنصر الأعلى. اكتب 0 أو اتركه فارغاً للعناصر العليا."],
      ["المستوى", "يُحسب تلقائياً من علاقة العنصر الأعلى ولا يلزم إدخاله يدوياً."],
      ["نوع العقدة", "اكتب رئيسي أو فرعي."],
      ["التواريخ", "استخدم تنسيق التاريخ YYYY-MM-DD أو اترك الحقل فارغاً."],
      ["القيم المنطقية", "في الحقول التي تستخدم نعم/لا، اكتب نعم أو لا."],
      ["الاستيراد", "احفظ الملف بصيغة XLSX ثم استخدم زر استيراد Excel في منشئ الشجرة."],
      ["مهم", "لا تغيّر أسماء الأعمدة ولا تحذف صف العناوين، ويمكنك ترك الحقول الاختيارية فارغة."]
    ];
    if (treeMode === "accounts") {
      rows.push(["تصنيف الحساب", "الأصول، الالتزامات، حقوق الملكية، الإيرادات، المصروفات، التكاليف، أخرى."]);
      rows.push(["نوع الحساب التحليلي", "غير تحليلي، عملاء، موردون، موظفون، بنوك، نقدية، مخزون، أصل ثابت، أخرى."]);
      rows.push(["نوع التدفق النقدي", "غير محدد، تشغيلي، استثماري، تمويلي."]);
      rows.push(["طبيعة الحساب", "مدين أو دائن أو غير محدد."]);
      rows.push(["نوع التقرير", "جميع التقارير، الميزانية العمومية، قائمة الدخل، التدفقات النقدية، الإيضاحات."]);
      rows.push(["نوع الحساب الاتفاقي", "غير محدد، حساب تعاقدي، ضمانات / محتجزات، دفعات مقدمة، أخرى."]);
    } else if (treeMode === "cost_centers") {
      rows.push(["نوع مركز التكلفة", "إنتاجي، إداري، خدمي، تسويقي، مشروع، مشترك."]);
    } else {
      rows.push(["نوع الوحدة التنظيمية", "إدارة عامة، إدارة، قسم، شعبة، وحدة، وظيفة."]);
    }
    return rows;
  }
  function downloadExcelTemplate() {
    var cfg = currentMode(), headers = cfg.detailHeaders, rows = [];
    var filename = excelFilename("نموذج", cfg, ".xlsx");
    if (window.XLSX && XLSX.utils && XLSX.writeFile) {
      var workbook = XLSX.utils.book_new();
      var template = excelSheetOptions(XLSX.utils.aoa_to_sheet([headers]), headers, rows);
      XLSX.utils.book_append_sheet(workbook, template, cfg.sheetName);
      var instructionsRows = templateInstructions(cfg).slice(1);
      var instructions = excelSheetOptions(
        XLSX.utils.aoa_to_sheet([["البيان", "التعليمات"]].concat(instructionsRows)),
        ["البيان", "التعليمات"], instructionsRows
      );
      XLSX.utils.book_append_sheet(workbook, instructions, "تعليمات");
      workbook.Workbook = workbook.Workbook || {};
      workbook.Workbook.Views = [{ RTL: true }];
      XLSX.writeFile(workbook, filename, { compression: true });
    } else {
      var xml = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>' +
        '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
        '<Styles><Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#087F83" ss:Pattern="Solid"/></Style></Styles>' +
        xmlSheet(cfg.sheetName, headers, []) +
        xmlSheet("تعليمات", ["البيان", "التعليمات"], templateInstructions(cfg).slice(1)) +
        "</Workbook>";
      download(new Blob(["\ufeff", xml], { type: "application/vnd.ms-excel;charset=utf-8" }), filename.replace(/\.xlsx$/, ".xls"));
    }
    toast("تم تنزيل نموذج Excel المتوافق مع «" + cfg.sheetName + "».");
    status("تم تنزيل نموذج " + cfg.sheetName, "ok");
  }
  function backupJson() {
    var cfg = currentMode();
    var data = { schemaVersion: 2, treeMode: treeMode, exportedAt: new Date().toISOString(), accounts: accounts };
    download(new Blob(["\ufeff", JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }),
      "نسخة_" + cfg.sheetName.replace(/\s+/g, "_") + "_" + new Date().toISOString().slice(0, 10) + ".json");
    toast("تم تنزيل النسخة الاحتياطية لهذه الشجرة.");
  }
  function restoreJson(file) {
    if (!collabCanEdit()) { toast("هذا الرابط لا يسمح باستعادة نسخة أو استبدال البيانات.", true); return; }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result || ""));
        if (parsed && parsed.treeMode && MODE_CONFIG[parsed.treeMode] && parsed.treeMode !== treeMode) {
          if (!window.confirm("النسخة تخص «" + MODE_CONFIG[parsed.treeMode].sheetName + "». هل تريد الانتقال إلى هذه الشجرة واستعادتها؟")) return;
          switchTreeMode(parsed.treeMode);
        }
        var incoming = Array.isArray(parsed) ? parsed : parsed.accounts;
        if (!Array.isArray(incoming)) throw new Error("لا توجد قائمة عناصر في الملف.");
        var normalized = incoming.map(Model.normalizeAccount), validation = Model.validate(normalized);
        if (!validation.valid) throw new Error(validation.errors[0].message);
        if (!window.confirm("سيتم استبدال بيانات هذه الشجرة بعدد " + normalized.length + " عنصراً. هل تريد المتابعة؟")) return;
        accounts = Model.sorted(normalized); selectedId = ""; editingId = ""; collapsed = {};
        persist(); renderAll(); startNew("");
        toast("تمت استعادة النسخة الاحتياطية بنجاح.");
      } catch (error) { toast("تعذر استعادة الملف: " + error.message, true); }
    };
    reader.onerror = function () { toast("تعذر قراءة ملف النسخة الاحتياطية.", true); };
    reader.readAsText(file, "utf-8");
  }
  function normalizeHeader(value) {
    return String(value == null ? "" : value)
      .replace(/[\u064b-\u065f\u0670\u0640]/g, "")
      .replace(/[\s_\-\/\\()]+/g, "").toLowerCase();
  }
  function importExcel(file) {
    if (!collabCanEdit()) { toast("هذا الرابط لا يسمح باستيراد أو تغيير البيانات.", true); return; }
    if (!window.XLSX || !XLSX.read) { toast("مكتبة قراءة Excel غير متاحة حالياً. استورد نسخة JSON أو أعد المحاولة مع اتصال الإنترنت.", true); return; }
    var reader = new FileReader();
    reader.onload = function (event) {
      try {
        var workbook = XLSX.read(event.target.result, { type: "array", cellDates: false });
        var preferredSheet = currentMode().sheetName;
        var sheetName = workbook.SheetNames.indexOf(preferredSheet) >= 0 ? preferredSheet : workbook.SheetNames[0];
        var sheet = workbook.Sheets[sheetName];
        var rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
        if (!rows.length) throw new Error("ورقة Excel فارغة.");
        var headers = rows[0].map(normalizeHeader);
        function col(aliases) {
          return headers.findIndex(function (header) {
            return aliases.some(function (alias) { return header === normalizeHeader(alias); });
          });
        }
        var codeCol = col(["رقم الحساب","رمز الحساب","الكود","الحساب","رمز مركز التكلفة","رمز المركز","رمز الوحدة","accountcode","costcentercode","unitcode","code"]);
        var nameCol = col(["اسم الحساب","اسم مركز التكلفة","اسم المركز","اسم الوحدة","اسم الإدارة / الوظيفة","الاسم","accountname","costcentername","unitname","name"]);
        var parentCol = col(["الحساب الرئيسي","الحساب الأعلى","مركز التكلفة الأعلى","المركز الأعلى","الوحدة الإدارية الأعلى","الوحدة الأعلى","parentaccount","parent"]);
        var typeCol = col(["نوع الحساب","نوع العقدة","النوع","accounttype"]);
        var modeTypeCol = col(["نوع مركز التكلفة","نوع الوحدة التنظيمية","نوع الوحدة","modeType"]);
        var responsibleCol = col(["المسؤول عن المركز","المسؤول","شاغل الوظيفة / المسؤول","شاغل الوظيفة","responsible"]);
        var extraCol = col(["أساس التوزيع","الرقم الوظيفي","بيان إضافي","modeExtra"]);
        var branchCol = col(["الموقع / الفرع","الفرع / الموقع","الموقع","الفرع","branch"]);
        var nameEnCol = col(["الاسم الإنجليزي","الاسم بالإنجليزية","English name","nameEn"]);
        var classificationCol = col(["تصنيف الحساب","classification"]);
        var groupCol = col(["مجموعة الحسابات","المجموعة","group"]);
        var analyticCol = col(["نوع الحساب التحليلي","analyticType"]);
        var cashFlowCol = col(["نوع التدفق النقدي","cashFlowType"]);
        var natureCol = col(["طبيعة الحساب","nature"]);
        var reportCol = col(["نوع التقرير","reportType"]);
        var reconciliationCol = col(["تاريخ آخر مطابقة","lastReconciliation"]);
        var generalAccountCol = col(["رقم الحساب العام","generalAccount"]);
        var costCentersCol = col(["استخدام مراكز التكلفة","useCostCenters"]);
        var projectsCol = col(["استخدام المشاريع","useProjects"]);
        var contractTypeCol = col(["نوع الحساب الاتفاقي","contractType"]);
        var notesCol = col(["ملاحظات الحساب","ملاحظات مركز التكلفة","ملاحظات تنظيمية","ملاحظات","notes"]);
        var createdByCol = col(["مدخل السجل","createdBy"]);
        var updatedByCol = col(["معدل السجل","معدل البيانات","updatedBy"]);
        var createdAtCol = col(["تاريخ الإدخال","createdAt"]);
        var updatedAtCol = col(["تاريخ آخر تعديل","updatedAt"]);
        if (codeCol < 0 || nameCol < 0) throw new Error("لم نعثر على عمودي الرمز والاسم في ورقة البيانات. استخدم نموذج Excel الخاص بهذه الشجرة.");
        function cell(row, index) { return index >= 0 ? row[index] : ""; }
        function textCell(row, index) { return String(cell(row,index) == null ? "" : cell(row,index)).trim(); }
        function boolCell(value) {
          var normalized = normalizeHeader(value);
          return ["نعم","yes","true","1","مستخدم","فعال"].indexOf(normalized) >= 0;
        }
        function dateCell(value, fallback) {
          if (value === "" || value === null || value === undefined) return fallback;
          if (typeof value === "number" && value > 20000 && value < 100000) {
            return Math.round(Date.UTC(1899,11,30) + value * 86400000);
          }
          var time = Date.parse(String(value));
          return Number.isFinite(time) ? time : fallback;
        }
        function dateTextCell(row, index) {
          var value = cell(row,index);
          if (value === "" || value === null || value === undefined) return "";
          if (typeof value === "number" && value > 20000 && value < 100000) {
            return new Date(Date.UTC(1899,11,30) + value * 86400000).toISOString().slice(0,10);
          }
          var parsed = Date.parse(String(value));
          return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0,10) : textCell(row,index);
        }
        var raw = rows.slice(1).filter(function (row) {
          return textCell(row,codeCol) && textCell(row,nameCol);
        });
        if (!raw.length) throw new Error("لا توجد صفوف بيانات قابلة للاستيراد في ورقة «" + sheetName + "».");
        var codeToId = Object.create(null);
        var pending = raw.map(function (row) {
          var code = textCell(row,codeCol);
          var createdAt = dateCell(cell(row,createdAtCol),Date.now());
          var updatedAt = dateCell(cell(row,updatedAtCol),createdAt);
          var account = Model.normalizeAccount({
            code: code, name: textCell(row,nameCol), nameEn: textCell(row,nameEnCol),
            accountType: textCell(row,typeCol), classification: excelEnumValue("classification",textCell(row,classificationCol),"other"),
            group: textCell(row,groupCol), analyticType: excelEnumValue("analyticType",textCell(row,analyticCol),"none"),
            cashFlowType: excelEnumValue("cashFlowType",textCell(row,cashFlowCol),"none"),
            nature: excelEnumValue("nature",textCell(row,natureCol),"none"),
            reportType: excelEnumValue("reportType",textCell(row,reportCol),"all"), lastReconciliation: dateTextCell(row,reconciliationCol),
            generalAccount: textCell(row,generalAccountCol),
            useCostCenters: boolCell(cell(row,costCentersCol)), useProjects: boolCell(cell(row,projectsCol)),
            contractType: excelEnumValue("contractType",textCell(row,contractTypeCol),"none"), modeType: textCell(row,modeTypeCol),
            responsible: textCell(row,responsibleCol), modeExtra: textCell(row,extraCol),
            branch: textCell(row,branchCol), notes: textCell(row,notesCol),
            createdBy: textCell(row,createdByCol) || "استيراد Excel",
            updatedBy: textCell(row,updatedByCol) || textCell(row,createdByCol) || "استيراد Excel",
            createdAt: createdAt, updatedAt: updatedAt
          });
          if (Object.prototype.hasOwnProperty.call(codeToId,code)) throw new Error("الرمز «" + code + "» مكرر في ملف Excel.");
          codeToId[code] = account.id;
          return { row:row, account:account, parentCode:textCell(row,parentCol) };
        });
        var missingParents = [];
        pending.forEach(function (item) {
          var parentCode = item.parentCode;
          if (!parentCode || parentCode === "0" || parentCode === "—" || parentCode === "-") item.account.parentId = "";
          else if (codeToId[parentCode]) item.account.parentId = codeToId[parentCode];
          else missingParents.push(parentCode);
          if (typeCol < 0 || !textCell(item.row,typeCol)) item.account.accountType = item.account.parentId ? "فرعي" : "رئيسي";
        });
        if (missingParents.length) throw new Error("لم أجد الرمز الأعلى «" + missingParents[0] + "» داخل ملف Excel. تأكد من إدراج جميع الوحدات الأعلى.");
        var imported = pending.map(function (item) { return item.account; });
        var validation = Model.validate(imported);
        if (!validation.valid) throw new Error(validation.errors[0].message);
        if (accounts.length && !window.confirm("سيتم استبدال بيانات هذه الشجرة بـ " + imported.length + " سجلاً من ملف Excel. هل تريد المتابعة؟")) return;
        accounts = Model.sorted(imported); selectedId = ""; editingId = ""; collapsed = {};
        persist(); renderAll(); startNew("");
        toast("تم استيراد " + imported.length + " سجلاً بجميع حقوله الرئيسية من Excel.");
        if (validation.warnings.length) toast("تم الاستيراد؛ توجد ملاحظات على بعض الرموز.");
      } catch (error) { toast("تعذر استيراد Excel: " + error.message, true); }
    };
    reader.onerror = function () { toast("تعذر قراءة ملف Excel.", true); };
    reader.readAsArrayBuffer(file);
  }
  function loadTesseractLibrary() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
      script.async = true;
      script.onload = function () {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error("لم يتم تحميل محرك قراءة الصور."));
      };
      script.onerror = function () { reject(new Error("تعذر تحميل محرك قراءة الصور. تحقق من اتصال الإنترنت ثم أعد المحاولة.")); };
      document.head.appendChild(script);
    });
  }
  function normalizeOcrDigits(value) {
    return String(value || "")
      .replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); })
      .replace(/[۰-۹]/g, function (d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); });
  }
  function extractImageRecords(ocrText) {
    var lines = String(ocrText || "").split(/\r?\n/), seen = new Set(), rows = [];
    lines.forEach(function (rawLine) {
      var line = normalizeOcrDigits(rawLine).replace(/\s+/g, " ").trim();
      if (!line || /^(رقم الحساب|اسم الحساب|الحساب الرئيسي|رقم|الاسم|account|description|total|page)\b/i.test(line)) return;
      var matches = line.match(/\d{1,16}/g) || [];
      if (!matches.length) return;
      matches.sort(function (a, b) { return b.length - a.length; });
      var code = matches[0];
      if (seen.has(code)) return;
      var name = line.replace(code, " ").replace(/[|:;،,._\-ـ]+/g, " ").replace(/\s+/g, " ").trim();
      name = name.replace(/^(?:رقم|كود|رمز)\s*/i, "").trim();
      if (name.length < 2 || /^\d+$/.test(name)) return;
      if (/^(المجموع|الاجمالي|الإجمالي|التاريخ|صفحة|الصفحة|رقم الحساب|اسم الحساب)/.test(name)) return;
      seen.add(code);
      rows.push({ code: code, name: name });
    });
    return rows;
  }
  function showImagePreview(records) {
    pendingImageRecords = records.slice();
    var body = $("at-image-preview-body");
    body.textContent = "";
    var rowsByCode = new Map();
    pendingImageRecords.forEach(function (record, index) {
      var tr = document.createElement("tr");
      var codeCell = element("td"), nameCell = element("td"), parentCell = element("td");
      var typeCell = element("td"), removeCell = element("td");
      var code = element("input"), name = element("input");
      var parent = element("select"), type = element("select"), remove = element("button");
      code.type = "text"; code.value = record.code;
      code.setAttribute("data-image-code", String(index)); code.setAttribute("aria-label", "رمز العنصر");
      name.type = "text"; name.value = record.name;
      name.setAttribute("data-image-name", String(index)); name.setAttribute("aria-label", "اسم العنصر");
      parent.setAttribute("data-image-parent", String(index)); parent.setAttribute("aria-label", "العنصر الأعلى");
      var rootOption = element("option", "", "دون عنصر أعلى"); rootOption.value = ""; parent.appendChild(rootOption);
      pendingImageRecords.forEach(function (candidateRecord, candidateIndex) {
        if (candidateIndex === index) return;
        var option = element("option", "", String(candidateRecord.code) + " — " + String(candidateRecord.name));
        option.value = String(candidateRecord.code);
        parent.appendChild(option);
      });
      type.setAttribute("data-image-type", String(index)); type.setAttribute("aria-label", "نوع العقدة");
      [["رئيسي","رئيسي"],["فرعي","فرعي"]].forEach(function (pair) {
        var option = element("option", "", pair[0]); option.value = pair[1]; type.appendChild(option);
      });
      // Suggest a parent from a numeric code prefix; the parent and type remain freely editable.
      var candidate = String(record.code || "").slice(0, -1), suggestedParent = "";
      while (candidate.length) {
        var parentRecord = pendingImageRecords.find(function (item, i) {
          return i !== index && String(item.code) === candidate;
        });
        if (parentRecord) { suggestedParent = candidate; break; }
        candidate = candidate.slice(0, -1);
      }
      parent.value = suggestedParent;
      type.value = suggestedParent ? "فرعي" : "رئيسي";
      rowsByCode.set(String(record.code), record);
      remove.type = "button"; remove.className = "at-image-remove"; remove.textContent = "×";
      remove.setAttribute("aria-label", "حذف السطر");
      remove.addEventListener("click", function () { tr.remove(); });
      codeCell.appendChild(code); nameCell.appendChild(name);
      parentCell.appendChild(parent); typeCell.appendChild(type); removeCell.appendChild(remove);
      [codeCell,nameCell,parentCell,typeCell,removeCell].forEach(function (cell) { tr.appendChild(cell); });
      body.appendChild(tr);
    });
    $("at-image-preview-hint").textContent = "استخرج محرك القراءة " + records.length + " عنصراً. راجع الرمز والاسم والعنصر الأعلى ونوع كل عقدة قبل الاستيراد.";
    var dialog = $("at-image-dialog");
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "open");
  }
  async function readImage(file) {
    if (!file || !/^image\//i.test(file.type || "")) { toast("اختر ملف صورة بصيغة PNG أو JPG أو صورة مدعومة.", true); return; }
    status("جارٍ تجهيز قارئ الصورة…");
    toast("ستتم قراءة الصورة داخل المتصفح. قد يحتاج تحميل محرك اللغة العربية عند أول استخدام.");
    var worker = null;
    try {
      var Tesseract = await loadTesseractLibrary();
      worker = await Tesseract.createWorker("ara+eng", 1, {
        langPath: "https://tessdata.projectnaptha.com/4.0.0",
        logger: function (message) {
          if (message && message.status === "recognizing text" && typeof message.progress === "number") {
            status("قراءة الصورة " + Math.round(message.progress * 100) + "%");
          } else if (message && message.status === "loading language traineddata") {
            status("تحميل بيانات اللغة العربية…");
          }
        }
      });
      var result = await worker.recognize(file);
      var records = extractImageRecords(result && result.data ? result.data.text : "");
      await worker.terminate(); worker = null;
      if (!records.length) {
        status("لم يتم استخراج عناصر", "bad");
        toast("لم أتعرف على رموز وأسماء كافية في الصورة. استخدم صورة أوضح أو استيراد Excel.", true);
        return;
      }
      status("تمت قراءة الصورة", "ok");
      showImagePreview(records);
    } catch (error) {
      if (worker) { try { await worker.terminate(); } catch (ignore) {} }
      status("تعذرت قراءة الصورة", "bad");
      toast("تعذرت قراءة الصورة: " + (error.message || "خطأ غير معروف"), true);
    }
  }
  function applyImageImport() {
    if (!collabCanEdit()) { toast("هذا الرابط لا يسمح باستيراد أو تغيير البيانات.", true); return; }
    var rows = Array.from($("at-image-preview-body").querySelectorAll("tr")).map(function (tr) {
      return {
        code: (tr.querySelector("[data-image-code]") || {}).value || "",
        name: (tr.querySelector("[data-image-name]") || {}).value || "",
        parentCode: (tr.querySelector("[data-image-parent]") || {}).value || "",
        accountType: (tr.querySelector("[data-image-type]") || {}).value || "رئيسي"
      };
    }).map(function (row) {
      return {
        code: row.code.trim(), name: row.name.trim(),
        parentCode: row.parentCode.trim(), accountType: row.accountType
      };
    }).filter(function (row) { return row.code && row.name; });
    if (!rows.length) { toast("لا توجد صفوف صالحة للاستيراد.", true); return; }
    var codeToId = {}, pending = rows.map(function (row) {
      var item = Model.normalizeAccount({
        code: row.code, name: row.name, accountType: row.accountType,
        modeType: (currentMode().modeTypeOptions || [])[0] || "",
        createdBy: "استيراد صورة", updatedBy: "استيراد صورة"
      });
      codeToId[item.code] = item.id;
      item._pendingParentCode = row.parentCode;
      return item;
    });
    var missingParent = "";
    pending.forEach(function (item) {
      var parentCode = item._pendingParentCode;
      delete item._pendingParentCode;
      if (parentCode) {
        if (!codeToId[parentCode]) missingParent = parentCode;
        else item.parentId = codeToId[parentCode];
      }
    });
    if (missingParent) { toast("العنصر الأعلى " + missingParent + " غير موجود بعد تعديل الرموز. راجع الاختيارات.", true); return; }
    var validation = Model.validate(pending);
    if (!validation.valid) { toast(validation.errors[0].message, true); return; }
    if (accounts.length && !window.confirm("سيتم استبدال محتوى هذه الشجرة بـ " + pending.length + " عنصراً مستخرجاً من الصورة. هل تريد المتابعة؟")) return;
    accounts = Model.sorted(pending);
    selectedId = ""; editingId = ""; collapsed = {};
    $("at-image-dialog").close(); pendingImageRecords = [];
    persist(); renderAll(); startNew("");
    toast("تم إدخال " + accounts.length + " عنصراً من الصورة. راجع العلاقات والأنواع قبل الاعتماد النهائي.");
  }
  function clearAll() {
    if (!collabCanEdit()) { toast("هذا الرابط لا يسمح بتصفير الشجرة.", true); return; }
    if (!accounts.length) { toast("هذه الشجرة فارغة بالفعل."); return; }
    if (!window.confirm("سيتم حذف جميع عناصر هذه الشجرة المحفوظة محلياً في هذا المتصفح. تأكد من تنزيل نسخة JSON أولاً. هل تريد المتابعة؟")) return;
    accounts = []; selectedId = ""; editingId = ""; draftParentId = ""; collapsed = {};
    try { localStorage.removeItem(currentStorageKey()); } catch (error) {}
    renderAll(); startNew(""); status("تم تصفير الشجرة", "ok"); toast("تم تصفير هذه الشجرة فقط؛ لم تُحذف الأشجار الأخرى أو الإعدادات.");
  }
  function bind() {
    $("at-form").addEventListener("submit", saveAccount);
    $("at-add-root").addEventListener("click", function () { startNew(""); });
    $("at-empty-add").addEventListener("click", function () { startNew(""); });
    $("at-add-child").addEventListener("click", function () { if (selectedId) startNew(selectedId); });
    $("at-add-sibling").addEventListener("click", function () {
      var account = selectedAccount(); if (account) startNew(account.parentId || "");
    });
    $("at-new").addEventListener("click", function () { startNew(draftParentId); });
    $("at-delete").addEventListener("click", deleteAccount);
    $("at-search").addEventListener("input", renderTree);
    $("at-parent").addEventListener("change", function () {
      draftParentId = $("at-parent").value || "";
      if (!editingId && !codeTouched) $("at-code").value = suggestedCode(draftParentId);
      updateParentLabel(); updateCodeWarning();
    });
    $("at-code").addEventListener("input", function () { codeTouched = true; updateCodeWarning(); });
    $("at-tab-card").addEventListener("click", function () { setTab("card"); });
    $("at-tab-table").addEventListener("click", function () { setTab("table"); });
    $("at-tab-chart").addEventListener("click", function () { setTab("chart"); });
    $("at-org-chart-fit").addEventListener("click", orgChartFit);
    $("at-org-chart-zoom-in").addEventListener("click", function () { orgChartZoom(0.82); });
    $("at-org-chart-zoom-out").addEventListener("click", function () { orgChartZoom(1.22); });
    $("at-org-chart-fullscreen").addEventListener("click", orgChartFullscreen);
    $("at-org-chart-add-root").addEventListener("click", function () { setTab("card"); startNew(""); });
    $("at-org-chart-open-card").addEventListener("click", function () { setTab("card"); });
    $("at-org-chart-svg").addEventListener("click", function (event) {
      var node = event.target.closest("[data-org-node-id]");
      if (node) selectOrgChartNode(node.getAttribute("data-org-node-id"));
    });
    $("at-org-chart-svg").addEventListener("keydown", orgChartKeyActivate);
    $("at-org-chart-svg").addEventListener("pointerdown", orgChartPointerDown);
    $("at-org-chart-svg").addEventListener("pointermove", orgChartPointerMove);
    $("at-org-chart-svg").addEventListener("pointerup", orgChartPointerUp);
    $("at-org-chart-svg").addEventListener("pointercancel", orgChartPointerUp);
    $("at-org-chart-svg").addEventListener("lostpointercapture", orgChartPointerUp);
    $("at-org-chart-svg").addEventListener("wheel", orgChartWheel, {passive:false});
    window.addEventListener("resize", function () { if (activeTab === "chart") orgChartFit(); });
    document.addEventListener("fullscreenchange", function () {
      if (activeTab === "chart" && document.fullscreenElement === $("at-org-chart-view")) orgChartFit();
    });
    $("at-export-excel").addEventListener("click", exportWorkbook);
    if ($("at-undo")) $("at-undo").addEventListener("click", undoHistory);
    if ($("at-redo")) $("at-redo").addEventListener("click", redoHistory);
    if ($("at-load-template")) $("at-load-template").addEventListener("click", function () {
      if (!collabCanEdit()) { toast("صلاحية هذا الرابط لا تسمح بتحميل قالب.", true); return; }
      var key = $("at-template-select") ? $("at-template-select").value : "";
      var tpl = key && Model.starterTemplates ? Model.starterTemplates[key] : null;
      if (!tpl) { toast("اختر قالباً جاهزاً أولاً.", true); return; }
      if (accounts.length && !window.confirm("سيتم استبدال العناصر الحالية بقالب «" + tpl.label + "». هل تريد المتابعة؟")) return;
      accounts = Model.sorted(tpl.accounts.map(Model.normalizeAccount));
      selectedId = ""; editingId = ""; collapsed = {};
      persist(); renderAll(); updateHistoryButtons(); updateAuditSummary();
      toast("تم تحميل «" + tpl.label + "» بنجاح.");
    });
    document.addEventListener("keydown", function (event) {
      var tag = (event.target && event.target.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
        event.preventDefault(); undoHistory();
      } else if ((event.ctrlKey || event.metaKey) && (event.key.toLowerCase() === "y" || (event.shiftKey && event.key.toLowerCase() === "z"))) {
        event.preventDefault(); redoHistory();
      }
    });
    captureHistory();
    updateAuditSummary();
    $("at-download-template").addEventListener("click", downloadExcelTemplate);
    $("at-table-export").addEventListener("click", exportWorkbook);
    $("at-backup-json").addEventListener("click", backupJson);
    $("at-restore-json").addEventListener("click", function () { $("at-json-file").click(); });
    $("at-json-file").addEventListener("change", function () { if (this.files && this.files[0]) restoreJson(this.files[0]); this.value = ""; });
    $("at-import-excel").addEventListener("click", function () { $("at-excel-file").click(); });
    $("at-excel-file").addEventListener("change", function () { if (this.files && this.files[0]) importExcel(this.files[0]); this.value = ""; });
    $("at-clear").addEventListener("click", clearAll);
    $("at-expand-all").addEventListener("click", function () { collapsed = {}; renderTree(); });
    $("at-collapse-all").addEventListener("click", function () {
      var hasChildren = childMap(); collapsed = {};
      hasChildren.forEach(function (children, id) { if (id) collapsed[id] = true; });
      renderTree();
    });
    $("at-read-image").addEventListener("click", function () { $("at-image-file").click(); });
    $("at-image-file").addEventListener("change", function () { if (this.files && this.files[0]) readImage(this.files[0]); this.value = ""; });
    $("at-image-apply").addEventListener("click", applyImageImport);
    $("at-image-cancel").addEventListener("click", function () { $("at-image-dialog").close(); pendingImageRecords = []; });
    $("at-image-dialog").addEventListener("cancel", function () { pendingImageRecords = []; });
    document.querySelectorAll("[data-tree-mode]").forEach(function (button) {
      button.addEventListener("click", function () { switchTreeMode(button.getAttribute("data-tree-mode")); });
    });
    $("at-share-open").addEventListener("click", function () {
      $("at-share-dialog").showModal();
      if (collab.active && collab.isOwner) collabLoadLinks().catch(function(error){toast(error.message || "تعذّر تحميل روابط المشاركة.",true);});
    });
    $("at-share-close").addEventListener("click", function () { $("at-share-dialog").close(); });
    $("at-share-create").addEventListener("click", collabCreateShare);
    $("at-share-copy").addEventListener("click", function () { collabCopy($("at-share-url").value); });
    $("at-share-end").addEventListener("click", collabEndSession);
    $("at-guest-enter").addEventListener("click", function () {
      var name = String($("at-guest-name").value || "").trim().slice(0,48);
      if (name.length < 2) { $("at-guest-error").textContent = "اكتب اسماً لا يقل عن حرفين."; $("at-guest-error").hidden = false; return; }
      if (collab.joinResolve) { var resolve = collab.joinResolve; collab.joinResolve = null; $("at-guest-dialog").close(); resolve(name); }
    });
    $("at-guest-dialog").addEventListener("cancel", function (event) { event.preventDefault(); });
    $("at-collab-reload").addEventListener("click", collabReloadLatest);
    $("at-collab-backup").addEventListener("click", backupJson);
    $("account-tree-app").addEventListener("pointermove", collabSendCursor, {passive:true});
    document.addEventListener("focusout", collabFocusOut);
  }
  function init() {
    if (initialized) return;
    initialized = true;
    try {
      var lastMode = localStorage.getItem("tg:account-tree-last-mode");
      if (MODE_CONFIG[lastMode]) treeMode = lastMode;
    } catch (ignore) {}
    loadSaved(); applyModeUI(); bind(); renderAll(); startNew("");
    if (accounts.length) status("تم تحميل " + accounts.length + " عنصراً من الحفظ المحلي", "ok");
    if (shareFromUrl) collabJoinShared(shareFromUrl);
    else collabResumeOwner();
    collabApplyUI();
  }
  window.AccountTreeApp = { init: init, getAccounts: function () { return accounts.slice(); }, getOrganizationLayout: function () { return Model.organizationLayout(accounts); } };
})();
