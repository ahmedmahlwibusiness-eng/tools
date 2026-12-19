(function () {
  "use strict";
  var Model = window.AccountTreeModel;
  if (!Model) return;
  var $ = function (id) { return document.getElementById(id); };
  var STORAGE_KEY = "tg:account-tree:v1";
  var treeMode = "accounts";
  var accounts = [], selectedId = "", editingId = "", draftParentId = "";
  var collapsed = {}, activeTab = "card", toastTimer = 0, initialized = false, codeTouched = false;
  var pendingImageRecords = [];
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
      detailHeaders: ["رقم الحساب", "اسم الحساب", "الاسم الإنجليزي", "الحساب الرئيسي", "المستوى", "تصنيف الحساب", "نوع الحساب", "مجموعة الحسابات", "نوع الحساب التحليلي", "نوع التدفق النقدي", "طبيعة الحساب", "نوع التقرير", "تاريخ آخر مطابقة", "رقم الحساب العام", "استخدام مراكز التكلفة", "استخدام المشاريع", "نوع الحساب الاتفاقي", "نوع البيانات الإضافية", "المسؤول", "بيان إضافي", "الموقع / الفرع", "الحساب المقفل", "الربط مع نظام الإنتاج", "موقوف", "ملاحظات", "تاريخ الإدخال", "تاريخ آخر تعديل"],
      sheetName: "دليل الحسابات", detailSheetName: "تفاصيل الحسابات"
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
      detailHeaders: ["رمز المركز", "اسم المركز", "الاسم الإنجليزي", "المركز الأعلى", "المستوى", "نوع العقدة", "نوع مركز التكلفة", "المسؤول", "أساس التوزيع", "الموقع / الفرع", "ملاحظات", "تاريخ الإدخال", "تاريخ آخر تعديل"],
      sheetName: "مراكز التكلفة", detailSheetName: "تفاصيل المراكز"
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
      detailHeaders: ["رمز الوحدة", "اسم الوحدة", "الاسم الإنجليزي", "الوحدة الأعلى", "المستوى", "نوع العقدة", "نوع الوحدة", "شاغل الوظيفة / المسؤول", "الرقم الوظيفي", "الفرع / الموقع", "ملاحظات", "تاريخ الإدخال", "تاريخ آخر تعديل"],
      sheetName: "الهيكل الإداري", detailSheetName: "تفاصيل الهيكل"
    }
  };
  function currentMode() { return MODE_CONFIG[treeMode] || MODE_CONFIG.accounts; }
  function currentStorageKey() { return currentMode().storageKey; }
  function applyModeUI() {
    var cfg = currentMode();
    $("at-page-title").textContent = cfg.title;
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
    $("at-add-root").innerHTML = "<b>＋</b> " + cfg.rootLabel;
    $("at-add-child").innerHTML = "<b>↳</b> إضافة تحت المحدد";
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
  }
  function switchTreeMode(nextMode) {
    if (!MODE_CONFIG[nextMode] || nextMode === treeMode) return;
    persist();
    treeMode = nextMode;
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
      status("تم الحفظ على هذا الجهاز", "ok");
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
        nodeIcon.innerHTML = nodeType === "main"
          ? '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.3 5.1h5.1l1.5 1.6h8.8a1 1 0 0 1 1 1v7.5a1.2 1.2 0 0 1-1.2 1.2H2.5a1.2 1.2 0 0 1-1.2-1.2V6.3a1.2 1.2 0 0 1 1-1.2Z"/><path d="M1.8 8h16.4"/></svg>'
          : '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2.1h8.4l3.5 3.5v12.2H4a1.2 1.2 0 0 1-1.2-1.2V3.3A1.2 1.2 0 0 1 4 2.1Z"/><path d="M12.2 2.3v3.8H16M6.2 9h7.4M6.2 12h7.4M6.2 15h4.3"/></svg>';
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
    $("at-add-child").disabled = !selectedId;
    $("at-add-sibling").disabled = !selectedId;
    $("at-delete").disabled = !editingId;
  }
  function selectAccount(id) {
    var account = accounts.find(function (a) { return a.id === id; });
    if (!account) return;
    selectedId = id; editingId = id; draftParentId = account.parentId || "";
    setFormData(account); renderTree(); renderTable(); updateButtons();
    if (activeTab !== "card") setTab("card");
    status("تم فتح الحساب " + account.code, "ok");
  }
  function startNew(parentId) {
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
    $("at-code").value = suggestedCode(draftParentId);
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
    function setTab(tab) {
    activeTab = tab;
    var card = tab === "card";
    $("at-card-view").hidden = !card;
    $("at-table-view").hidden = card;
    $("at-tab-card").classList.toggle("active", card);
    $("at-tab-table").classList.toggle("active", !card);
    $("at-tab-card").setAttribute("aria-selected", String(card));
    $("at-tab-table").setAttribute("aria-selected", String(!card));
    if (!card) renderTable();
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
      createdBy: current ? current.createdBy : "المستخدم الحالي",
      updatedBy: "المستخدم الحالي"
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
  function detailRowsForMode() {
    var list = Model.sorted(accounts), index = Model.indexById(list);
    if (treeMode === "accounts") return Model.detailRows(accounts);
    return list.map(function (a) {
      return [
        a.code, a.name, a.nameEn, Model.parentCode(a, index), Model.levelOf(a, index), a.accountType,
        a.modeType, a.responsible, a.modeExtra, a.branch, a.notes,
        new Date(a.createdAt).toISOString(), new Date(a.updatedAt).toISOString()
      ];
    });
  }
  function exportWorkbook() {
    if (!accounts.length) { toast("لا توجد عناصر لتصديرها.", true); return; }
    var cfg = currentMode(), coreRows = Model.exportRows(accounts), detailRows = detailRowsForMode();
    var headers = cfg.headers, detailHeaders = cfg.detailHeaders;
    var filename = cfg.sheetName.replace(/\s+/g, "_") + "_" + new Date().toISOString().slice(0, 10) + ".xlsx";
    if (window.XLSX && XLSX.utils && XLSX.writeFile) {
      var workbook = XLSX.utils.book_new();
      var summary = XLSX.utils.aoa_to_sheet([headers].concat(coreRows));
      summary["!cols"] = headers.map(function (_, index) { return { wch: index === 1 ? 42 : 18 }; });
      summary["!views"] = [{ RTL: true, state: "frozen", ySplit: 1 }];
      summary["!autofilter"] = { ref: "A1:E" + (coreRows.length + 1) };
      XLSX.utils.book_append_sheet(workbook, summary, cfg.sheetName);
      var details = XLSX.utils.aoa_to_sheet([detailHeaders].concat(detailRows));
      details["!cols"] = detailHeaders.map(function (_, index) { return { wch: index === 1 ? 38 : 19 }; });
      details["!views"] = [{ RTL: true, state: "frozen", ySplit: 1 }];
      var lastColumn = XLSX.utils.encode_col(detailHeaders.length - 1);
      details["!autofilter"] = { ref: "A1:" + lastColumn + (detailRows.length + 1) };
      XLSX.utils.book_append_sheet(workbook, details, cfg.detailSheetName);
      XLSX.writeFile(workbook, filename, { compression: true });
      status("تم إعداد ملف Excel", "ok");
      toast("تم تصدير " + cfg.sheetName + " إلى Excel بورقتين.");
      return;
    }
    exportExcelXml(coreRows, detailRows, filename.replace(/\.xlsx$/, ".xls"), headers, detailHeaders, cfg.sheetName, cfg.detailSheetName);
  }
  function xmlSheet(name, headers, rows) {
    var all = [headers].concat(rows), xml = '<Worksheet ss:Name="' + xmlEscape(name) + '"><Table>';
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
  function exportExcelXml(coreRows, detailRows, filename, headers, detailHeaders, sheetName, detailSheetName) {
    var xml = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      '<Styles><Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#087F83" ss:Pattern="Solid"/></Style></Styles>' +
      xmlSheet(sheetName, headers, coreRows) + xmlSheet(detailSheetName, detailHeaders, detailRows) +
      "</Workbook>";
    download(new Blob(["\ufeff", xml], { type: "application/vnd.ms-excel;charset=utf-8" }), filename);
    status("تم إعداد ملف Excel المتوافق", "ok");
    toast("تم التصدير بصيغة Excel متوافقة (XLS).");
  }
    function backupJson() {
    var cfg = currentMode();
    var data = { schemaVersion: 2, treeMode: treeMode, exportedAt: new Date().toISOString(), accounts: accounts };
    download(new Blob(["\ufeff", JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }),
      "نسخة_" + cfg.sheetName.replace(/\s+/g, "_") + "_" + new Date().toISOString().slice(0, 10) + ".json");
    toast("تم تنزيل النسخة الاحتياطية لهذه الشجرة.");
  }
  function restoreJson(file) {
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
    return String(value == null ? "" : value).replace(/[\u064b-\u065f\u0670\u0640]/g, "").replace(/\s+/g, "").toLowerCase();
  }
  function importExcel(file) {
    if (!window.XLSX || !XLSX.read) { toast("مكتبة قراءة Excel غير متاحة حالياً. استورد نسخة JSON أو أعد المحاولة مع اتصال الإنترنت.", true); return; }
    var reader = new FileReader();
    reader.onload = function (event) {
      try {
        var workbook = XLSX.read(event.target.result, { type: "array", cellDates: false });
        var sheet = workbook.Sheets[workbook.SheetNames[0]];
        var rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
        if (!rows.length) throw new Error("ورقة Excel فارغة.");
        var headers = rows[0].map(normalizeHeader);
        function col(aliases) { return headers.findIndex(function (h) { return aliases.some(function (alias) { return h === normalizeHeader(alias); }); }); }
        var codeCol = col(["رمزمركزالتكلفة", "رمزالوحدة", "رقمالحساب", "رمزالحساب", "الكود", "الحساب", "accountcode", "costcentercode", "unitcode", "code"]);
        var nameCol = col(["اسممركزالتكلفة", "اسمالوحدة", "اسمالادارة", "اسمالوظيفة", "اسمالحساب", "الاسم", "accountname", "costcentername", "name"]);
        var parentCol = col(["مركزالتكلفةالاعلى", "الوحدةالاداريةالاعلى", "المركزالاعلى", "الحسابالرئيسي", "الحسابالاب", "parentaccount", "parent"]);
        var typeCol = col(["نوعالعقدة", "النوع", "نوعالحساب", "accounttype"]);
        var modeTypeCol = col(["نوعمركزالتكلفة", "نوعالوحدةالتنظيمية", "نوعالوحدة", "modeType"]);
        var responsibleCol = col(["المسؤول", "شاغلالوظيفة", "المسؤولعنالمركز", "responsible"]);
        var extraCol = col(["اساستوزيع", "الرقمالوظيفي", "بياناضافي", "modeExtra"]);
        var branchCol = col(["الموقع", "الفرع", "الموقعالفرع", "branch"]);
        var levelCol = col(["المستوى", "المرتبة", "level"]);
        if (codeCol < 0 || nameCol < 0) throw new Error("لم نعثر على عمودي الرمز والاسم في أول ورقة.");
        var raw = rows.slice(1).filter(function (row) { return String(row[codeCol] || "").trim() && String(row[nameCol] || "").trim(); });
        if (!raw.length) throw new Error("لا توجد صفوف حسابات قابلة للاستيراد.");
        var codeToId = {}, pending = raw.map(function (row) {
          var code = String(row[codeCol]).trim(), a = Model.normalizeAccount({
            code: code, name: String(row[nameCol]).trim(),
            accountType: typeCol >= 0 ? String(row[typeCol] || "").trim() : "",
            modeType: modeTypeCol >= 0 ? String(row[modeTypeCol] || "").trim() : "",
            responsible: responsibleCol >= 0 ? String(row[responsibleCol] || "").trim() : "",
            modeExtra: extraCol >= 0 ? String(row[extraCol] || "").trim() : "",
            branch: branchCol >= 0 ? String(row[branchCol] || "").trim() : ""
          });
          codeToId[code] = a.id;
          return { row: row, account: a, parentCode: parentCol >= 0 ? String(row[parentCol] || "").trim() : "" };
        });
        pending.forEach(function (item) {
          var parent = item.parentCode && item.parentCode !== "0" ? item.parentCode : "";
          if (parentCol < 0 && !parent && item.account.code.length > 1) {
            var candidate = item.account.code.slice(0, -1);
            while (candidate && !codeToId[candidate]) candidate = candidate.slice(0, -1);
            parent = candidate;
          }
          item.account.parentId = parent ? (codeToId[parent] || "") : "";
          if (typeCol < 0 || !String(item.row[typeCol] || "").trim()) item.account.accountType = item.account.parentId ? "فرعي" : "رئيسي";
        });
        var imported = pending.map(function (item) { return item.account; });
        var validation = Model.validate(imported);
        if (!validation.valid) throw new Error(validation.errors[0].message);
        if (accounts.length && !window.confirm("سيتم استبدال بيانات هذه الشجرة بـ " + imported.length + " عنصراً من ملف Excel. هل تريد المتابعة؟")) return;
        accounts = Model.sorted(imported); selectedId = ""; editingId = ""; collapsed = {};
        persist(); renderAll(); startNew("");
        toast("تم استيراد " + imported.length + " عنصراً من Excel.");
        if (validation.warnings.length) toast("تم الاستيراد؛ توجد ملاحظات على ترقيم بعض الحسابات.");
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
    $("at-export-excel").addEventListener("click", exportWorkbook);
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
  }
  function init() {
    if (initialized) return;
    initialized = true;
    loadSaved(); applyModeUI(); bind(); renderAll(); startNew("");
    if (accounts.length) status("تم تحميل " + accounts.length + " حساباً من الحفظ المحلي", "ok");
  }
  window.AccountTreeApp = { init: init, getAccounts: function () { return accounts.slice(); } };
})();
