/* Local-first Forms Center. User drafts never leave this browser. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var PREFIX = "tg:forms-center:v1:";
  var worker = "";
  var storageKey = "";
  var state = { templates: [], drafts: [], templateId: "", draftId: "", values: {}, preview: false, category: "الكل", search: "" };
  var templates = [
    { id:"leave", category:"الموارد البشرية", title:"طلب إجازة", description:"طلب إجازة مع بيانات الموظف والفترة والبديل.", fields:[
      {key:"employeeName",label:"اسم الموظف",required:true,type:"text"},
      {key:"jobTitle",label:"المسمى الوظيفي",required:true,type:"text"},
      {key:"department",label:"الإدارة / القسم",required:true,type:"text"},
      {key:"employeeNumber",label:"الرقم الوظيفي",type:"text"},
      {key:"leaveType",label:"نوع الإجازة",required:true,type:"select",options:["سنوية","مرضية","اضطرارية","بدون راتب","أخرى"]},
      {key:"fromDate",label:"تاريخ بداية الإجازة",required:true,type:"date"},
      {key:"toDate",label:"تاريخ نهاية الإجازة",required:true,type:"date"},
      {key:"returnDate",label:"تاريخ مباشرة العمل",type:"date"},
      {key:"delegate",label:"الموظف البديل / من يستلم العمل",type:"text",wide:true},
      {key:"reason",label:"سبب الطلب",required:true,type:"textarea",wide:true}
    ]},
    { id:"memo", category:"الإدارة العامة", title:"مذكرة داخلية", description:"مذكرة رسمية مختصرة للمراسلات والإجراءات الداخلية.", fields:[
      {key:"sender",label:"الجهة المرسلة",required:true,type:"text"},
      {key:"recipient",label:"الجهة الموجه إليها",required:true,type:"text"},
      {key:"subject",label:"الموضوع",required:true,type:"text",wide:true},
      {key:"priority",label:"درجة الأهمية",type:"select",options:["عادي","عاجل","عاجل جداً"]},
      {key:"reference",label:"رقم / مرجع مرتبط",type:"text"},
      {key:"body",label:"نص المذكرة",required:true,type:"textarea",wide:true},
      {key:"requestedAction",label:"الإجراء المطلوب",type:"textarea",wide:true}
    ]},
    { id:"maintenance", category:"الصيانة والتشغيل", title:"طلب صيانة", description:"تسجيل عطل أو ملاحظة تشغيلية وبيان أثرها على العمل.", fields:[
      {key:"requester",label:"مقدم الطلب",required:true,type:"text"},
      {key:"department",label:"الإدارة / القسم",required:true,type:"text"},
      {key:"location",label:"موقع المعدة",required:true,type:"text"},
      {key:"equipment",label:"اسم المعدة / رقمها",required:true,type:"text"},
      {key:"priority",label:"درجة الأولوية",required:true,type:"select",options:["عادية","متوسطة","عالية","توقف إنتاج"]},
      {key:"reportedAt",label:"تاريخ البلاغ",required:true,type:"date"},
      {key:"fault",label:"وصف العطل",required:true,type:"textarea",wide:true},
      {key:"impact",label:"أثر العطل على التشغيل",type:"textarea",wide:true},
      {key:"actionTaken",label:"إجراء مؤقت تم اتخاذه",type:"textarea",wide:true}
    ]},
    { id:"purchase", category:"المشتريات", title:"طلب شراء", description:"طلب احتياج تشغيلي أو إداري مع مبرراته.", fields:[
      {key:"requester",label:"مقدم الطلب",required:true,type:"text"},
      {key:"department",label:"الإدارة الطالبة",required:true,type:"text"},
      {key:"item",label:"الصنف / الخدمة المطلوبة",required:true,type:"text",wide:true},
      {key:"quantity",label:"الكمية",required:true,type:"number"},
      {key:"unit",label:"وحدة القياس",required:true,type:"text"},
      {key:"neededDate",label:"التاريخ المطلوب للتوريد",type:"date"},
      {key:"estimatedCost",label:"التكلفة التقديرية",type:"number"},
      {key:"currency",label:"العملة",type:"select",options:["ريال يمني","دولار أمريكي","أخرى"]},
      {key:"justification",label:"مبررات الطلب",required:true,type:"textarea",wide:true}
    ]},
    { id:"handover", category:"الأصول والعهد", title:"محضر استلام وتسليم", description:"توثيق استلام أصل أو عهدة وحالتها وقت التسليم.", fields:[
      {key:"handoverDate",label:"تاريخ الاستلام والتسليم",required:true,type:"date"},
      {key:"department",label:"الإدارة / القسم",required:true,type:"text"},
      {key:"fromPerson",label:"المسلّم",required:true,type:"text"},
      {key:"toPerson",label:"المستلم",required:true,type:"text"},
      {key:"assetName",label:"الأصل / العهدة",required:true,type:"text",wide:true},
      {key:"assetCode",label:"رقم الأصل / العهدة",type:"text"},
      {key:"condition",label:"الحالة عند التسليم",required:true,type:"select",options:["جديد","سليم","يحتاج صيانة","تالف جزئياً","تالف"]},
      {key:"attachments",label:"الملحقات والمرفقات المسلّمة",type:"textarea",wide:true},
      {key:"notes",label:"ملاحظات",type:"textarea",wide:true}
    ]},
    { id:"incident", category:"السلامة والجودة", title:"بلاغ واقعة أو ملاحظة", description:"توثيق واقعة أو ملاحظة جودة أو سلامة دون استنتاجات مسبقة.", fields:[
      {key:"reporter",label:"مقدم البلاغ",required:true,type:"text"},
      {key:"department",label:"الإدارة / القسم",required:true,type:"text"},
      {key:"eventDate",label:"تاريخ الواقعة",required:true,type:"date"},
      {key:"eventTime",label:"وقت الواقعة",type:"time"},
      {key:"location",label:"الموقع",required:true,type:"text"},
      {key:"eventType",label:"نوع الواقعة",required:true,type:"select",options:["سلامة مهنية","جودة","تشغيل","سلوك / إجراء","أخرى"]},
      {key:"description",label:"وصف ما حدث كما تمت ملاحظته",required:true,type:"textarea",wide:true},
      {key:"immediateAction",label:"الإجراء الفوري المتخذ",type:"textarea",wide:true},
      {key:"witnesses",label:"الشهود / الأطراف ذات العلاقة",type:"textarea",wide:true}
    ]},
    { id:"expense", category:"الشؤون المالية", title:"طلب صرف / تسوية عهدة", description:"نموذج أولي لتوثيق طلب صرف أو تسوية مصروفات.", fields:[
      {key:"requester",label:"مقدم الطلب",required:true,type:"text"},
      {key:"department",label:"الإدارة / القسم",required:true,type:"text"},
      {key:"requestType",label:"نوع المعاملة",required:true,type:"select",options:["طلب صرف","تسوية عهدة","تعويض مصروفات"]},
      {key:"amount",label:"المبلغ",required:true,type:"number"},
      {key:"currency",label:"العملة",required:true,type:"select",options:["ريال يمني","دولار أمريكي","أخرى"]},
      {key:"beneficiary",label:"المستفيد",type:"text"},
      {key:"expenseDate",label:"تاريخ المصروف",type:"date"},
      {key:"purpose",label:"الغرض / البيان",required:true,type:"textarea",wide:true},
      {key:"attachments",label:"المستندات المؤيدة",type:"textarea",wide:true}
    ]}
  ];
  function node(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function setStatus(message, error) {
    var status = $("forms-status");
    if (status) { status.textContent = message || ""; status.classList.toggle("is-error", !!error); }
  }
  function currentTemplate() {
    return templates.find(function (item) { return item.id === state.templateId; }) || null;
  }
  function decodeSubject(value) {
    try {
      var payload = String(value || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      payload += "=".repeat((4 - payload.length % 4) % 4);
      return String(JSON.parse(atob(payload)).sub || "");
    } catch (_) { return ""; }
  }
  async function localStorageKey(identity) {
    var subject = String(identity || "");
    if (!subject || !window.crypto || !crypto.subtle) throw new Error("تعذّر تحديد الحساب لحماية مسوداته المحلية.");
    var digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(subject));
    var hex = Array.prototype.map.call(new Uint8Array(digest), function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    return PREFIX + hex;
  }
  function readDrafts() {
    try {
      var saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      state.drafts = Array.isArray(saved) ? saved.filter(function (item) {
        return item && typeof item === "object" && typeof item.id === "string" &&
          templates.some(function (template) { return template.id === item.templateId; });
      }).slice(0, 100) : [];
    } catch (_) { state.drafts = []; }
  }
  function writeDrafts() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state.drafts.slice(0, 100)));
      return true;
    } catch (_) {
      setStatus("تعذّر الحفظ المحلي. قد تكون مساحة المتصفح ممتلئة.", true);
      return false;
    }
  }
  function today() {
    var d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  }
  function draftNumber() {
    var d = new Date();
    return "DRAFT-" + today().replace(/-/g, "") + "-" + String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0") + "-" + Math.random().toString(36).slice(2, 6).toUpperCase();
  }
  function newDocument(templateId) {
    var template = templates.find(function (item) { return item.id === templateId; });
    if (!template) return;
    if (state.templateId && state.draftId && !window.confirm("سيتم الانتقال إلى نموذج جديد. احفظ المسودة الحالية أولاً إن كنت تريد الاحتفاظ بتعديلاتها. هل تتابع؟")) return;
    state.templateId = template.id;
    state.draftId = "draft_" + (window.crypto && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    state.values = {};
    state.preview = false;
    $("forms-document-number").value = draftNumber();
    $("forms-document-date").value = today();
    $("forms-editor").hidden = false;
    $("forms-preview-panel").classList.add("is-hidden");
    $("forms-edit").hidden = true;
    $("forms-empty").hidden = true;
    renderCatalog();
    renderEditor();
    syncButtons();
    setStatus("مستند جديد. احفظ المسودة للاحتفاظ بها على هذا الجهاز.");
  }
  function renderCategories() {
    var box = $("forms-category-list");
    box.textContent = "";
    var categories = ["الكل"].concat(Array.from(new Set(templates.map(function (item) { return item.category; }))));
    categories.forEach(function (category) {
      var button = node("button", "forms-category" + (state.category === category ? " is-active" : ""), category);
      button.type = "button";
      button.addEventListener("click", function () { state.category = category; renderCatalog(); });
      box.appendChild(button);
    });
  }
  function renderCatalog() {
    renderCategories();
    var box = $("forms-template-list");
    box.textContent = "";
    var query = state.search.trim().toLocaleLowerCase("ar");
    var shown = templates.filter(function (item) {
      var fitsCategory = state.category === "الكل" || item.category === state.category;
      var text = (item.title + " " + item.description + " " + item.category).toLocaleLowerCase("ar");
      return fitsCategory && (!query || text.indexOf(query) >= 0);
    });
    $("forms-template-count").textContent = String(shown.length);
    if (!shown.length) { box.appendChild(node("div", "forms-no-results", "لا توجد نماذج مطابقة للبحث.")); return; }
    shown.forEach(function (item) {
      var button = node("button", "forms-template" + (state.templateId === item.id ? " is-active" : ""));
      button.type = "button";
      button.appendChild(node("strong", "", item.title));
      button.appendChild(node("small", "", item.category + " · " + item.description));
      button.addEventListener("click", function () { newDocument(item.id); });
      box.appendChild(button);
    });
  }
  function renderEditor() {
    var template = currentTemplate();
    if (!template) return;
    $("forms-current-label").textContent = template.title;
    $("forms-editor-category").textContent = template.category;
    $("forms-editor-title").textContent = template.title;
    $("forms-editor-description").textContent = template.description;
    $("forms-fields").textContent = "";
    template.fields.forEach(function (field) {
      var label = node("label", "forms-field" + (field.wide ? " is-wide" : ""));
      var caption = node("span", "", field.label + (field.required ? " *" : ""));
      var input;
      if (field.type === "textarea") {
        input = node("textarea");
        input.rows = 4;
      } else if (field.type === "select") {
        input = node("select");
        input.appendChild(node("option", "", "اختر…"));
        input.value = "";
        field.options.forEach(function (option) {
          var item = node("option", "", option);
          item.value = option;
          input.appendChild(item);
        });
      } else {
        input = node("input");
        input.type = field.type || "text";
        if (field.type === "number") input.min = "0";
      }
      input.name = field.key;
      input.dataset.field = field.key;
      input.required = field.required === true;
      input.value = state.values[field.key] || "";
      input.addEventListener("input", function () {
        state.values[field.key] = input.value;
        if (!state.preview) setStatus("توجد تغييرات غير محفوظة في هذه المسودة.");
      });
      input.addEventListener("change", function () { state.values[field.key] = input.value; });
      label.appendChild(caption);
      label.appendChild(input);
      $("forms-fields").appendChild(label);
    });
    $("forms-document-date").onchange = function () {
      state.values.__documentDate = $("forms-document-date").value;
      setStatus("تغير تاريخ إعداد المسودة. احفظ التعديلات للاحتفاظ بها.");
    };
    $("forms-document-number").value = state.values.__documentNumber || $("forms-document-number").value || draftNumber();
    $("forms-document-date").value = state.values.__documentDate || $("forms-document-date").value || today();
    syncButtons();
    renderCatalog();
  }
  function collectValues() {
    var values = Object.assign({}, state.values);
    $("forms-fields").querySelectorAll("[data-field]").forEach(function (input) { values[input.dataset.field] = input.value; });
    values.__documentNumber = $("forms-document-number").value;
    values.__documentDate = $("forms-document-date").value;
    state.values = values;
    return values;
  }
  function validate() {
    var template = currentTemplate();
    if (!template) return "اختر نموذجاً أولاً.";
    var values = collectValues();
    var missing = template.fields.find(function (field) { return field.required && !String(values[field.key] || "").trim(); });
    if (missing) return "يرجى إكمال الحقل: " + missing.label;
    var from = values.fromDate ? Date.parse(values.fromDate) : 0;
    var to = values.toDate ? Date.parse(values.toDate) : 0;
    if (from && to && to < from) return "تاريخ نهاية الإجازة لا يمكن أن يسبق تاريخ بدايتها.";
    if (values.quantity && Number(values.quantity) <= 0) return "الكمية يجب أن تكون أكبر من صفر.";
    if (values.amount && Number(values.amount) < 0) return "المبلغ لا يمكن أن يكون سالباً.";
    return "";
  }
  function syncButtons() {
    var active = !!currentTemplate();
    ["forms-save", "forms-preview", "forms-copy", "forms-print"].forEach(function (id) { $(id).disabled = !active; });
  }
  function renderDrafts() {
    var box = $("forms-draft-list");
    box.textContent = "";
    $("forms-draft-count").textContent = String(state.drafts.length);
    if (!state.drafts.length) { box.appendChild(node("div", "forms-no-results", "لا توجد مسودات محفوظة على هذا الجهاز.")); return; }
    state.drafts.slice().sort(function (a, b) { return String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")); }).forEach(function (draft) {
      var template = templates.find(function (item) { return item.id === draft.templateId; });
      var row = node("div", "forms-draft" + (state.draftId === draft.id ? " is-active" : ""));
      var open = node("button", "", "");
      open.type = "button";
      open.style.cssText = "flex:1;min-width:0;border:0;background:transparent;color:inherit;text-align:right;font:inherit;cursor:pointer";
      open.appendChild(node("strong", "", template ? template.title : "مسودة"));
      open.appendChild(node("small", "", new Date(draft.updatedAt).toLocaleString("ar")));
      open.addEventListener("click", function () { loadDraft(draft.id); });
      var remove = node("button", "forms-draft-delete", "حذف");
      remove.type = "button";
      remove.setAttribute("aria-label", "حذف المسودة " + (template ? template.title : ""));
      remove.addEventListener("click", function () {
        if (!window.confirm("هل تريد حذف هذه المسودة من هذا الجهاز؟")) return;
        state.drafts = state.drafts.filter(function (item) { return item.id !== draft.id; });
        if (state.draftId === draft.id) { state.draftId = ""; state.templateId = ""; state.values = {}; resetWorkspace(); }
        writeDrafts(); renderDrafts(); setStatus("تم حذف المسودة المحلية.");
      });
      row.appendChild(open); row.appendChild(remove); box.appendChild(row);
    });
  }
  function saveDraft() {
    var problem = validate();
    if (problem) { setStatus(problem, true); return; }
    var template = currentTemplate(), values = collectValues(), stamp = new Date().toISOString();
    var existing = state.drafts.find(function (item) { return item.id === state.draftId; });
    var draft = {
      id: state.draftId || ("draft_" + Date.now().toString(36)),
      templateId: template.id, title: template.title, values: values,
      documentNumber: values.__documentNumber, createdAt: existing ? existing.createdAt : stamp, updatedAt: stamp
    };
    state.draftId = draft.id;
    state.drafts = [draft].concat(state.drafts.filter(function (item) { return item.id !== draft.id; })).slice(0, 100);
    if (writeDrafts()) { renderDrafts(); renderCatalog(); setStatus("تم حفظ المسودة محلياً على هذا الجهاز."); }
  }
  function loadDraft(id) {
    var draft = state.drafts.find(function (item) { return item.id === id; });
    if (!draft) return;
    state.templateId = draft.templateId;
    state.draftId = draft.id;
    state.values = Object.assign({}, draft.values || {});
    state.preview = false;
    $("forms-editor").hidden = false;
    $("forms-preview-panel").classList.add("is-hidden");
    $("forms-edit").hidden = true;
    $("forms-empty").hidden = true;
    renderEditor();
    renderDrafts();
    setStatus("تم فتح مسودة محفوظة محلياً. احفظ أي تعديل جديد قبل إغلاق الصفحة.");
  }
  function resetWorkspace() {
    state.preview = false;
    $("forms-editor").hidden = true;
    $("forms-preview-panel").classList.add("is-hidden");
    $("forms-edit").hidden = true;
    $("forms-empty").hidden = false;
    $("forms-current-label").textContent = "اختر نموذجاً للبدء";
    syncButtons();
    renderCatalog();
  }
  function buildPreview() {
    var template = currentTemplate();
    if (!template) return null;
    var problem = validate();
    if (problem) { setStatus(problem, true); return null; }
    var values = collectValues(), preview = $("forms-preview-panel");
    preview.textContent = "";
    var head = node("header", "forms-preview-head");
    var brand = node("div", "forms-preview-brand");
    brand.appendChild(node("strong", "", String((window.TG && window.TG.C && window.TG.C["اسم الموقع"]) || "مركز الأدوات")));
    brand.appendChild(node("small", "", "نموذج عمل داخلي · مسودة"));
    head.appendChild(brand);
    head.appendChild(node("span", "forms-preview-mark", "▤"));
    preview.appendChild(head);
    var title = node("div", "forms-preview-title");
    title.appendChild(node("h2", "", template.title));
    title.appendChild(node("p", "", template.description));
    preview.appendChild(title);
    var meta = node("div", "forms-preview-meta");
    meta.appendChild(node("span", "", "رقم المسودة: " + (values.__documentNumber || "—")));
    meta.appendChild(node("span", "", "تاريخ الإعداد: " + (values.__documentDate || "—")));
    meta.appendChild(node("span", "", "الحالة: مسودة"));
    preview.appendChild(meta);
    var grid = node("div", "forms-preview-grid");
    template.fields.forEach(function (field) {
      var value = String(values[field.key] || "").trim() || "................................................................";
      var item = node("div", "forms-preview-item" + (field.wide || field.type === "textarea" ? " is-wide" : ""));
      item.appendChild(node("strong", "", field.label));
      item.appendChild(node("span", "", value));
      grid.appendChild(item);
    });
    preview.appendChild(grid);
    var signatures = node("div", "forms-preview-signatures");
    ["معدّ النموذج","المسؤول المباشر","الاعتماد المختص"].forEach(function (label) { signatures.appendChild(node("div", "forms-signature", label)); });
    preview.appendChild(signatures);
    preview.appendChild(node("div", "forms-preview-foot", "نسخة مسودة تم إعدادها من مركز النماذج والمستندات. لا تعد اعتماداً رسمياً أو مستنداً مرقماً من المنشأة."));
    return preview;
  }
  function showPreview() {
    if (!buildPreview()) return;
    state.preview = true;
    $("forms-editor").hidden = true;
    $("forms-empty").hidden = true;
    $("forms-preview-panel").classList.remove("is-hidden");
    $("forms-edit").hidden = false;
    $("forms-current-label").textContent = "معاينة: " + currentTemplate().title;
    setStatus("راجع المستند. يمكنك الرجوع للتعديل أو طباعته بصيغة PDF.");
  }
  function copyDocument() {
    var preview = buildPreview();
    if (!preview) return;
    var text = preview.innerText || preview.textContent || "";
    if (!navigator.clipboard || !navigator.clipboard.writeText) { setStatus("النسخ غير متاح في هذا المتصفح؛ استخدم الطباعة أو حدد النص يدوياً.", true); return; }
    navigator.clipboard.writeText(text).then(function () { setStatus("تم نسخ نص المستند."); }).catch(function () { setStatus("لم يسمح المتصفح بالنسخ. جرّب عبر اتصال آمن.", true); });
  }
  function printDocument() {
    if (!buildPreview()) return;
    state.preview = true;
    $("forms-editor").hidden = true;
    $("forms-empty").hidden = true;
    $("forms-preview-panel").classList.remove("is-hidden");
    $("forms-edit").hidden = false;
    window.print();
  }
  async function authorize() {
    var gate = $("forms-gate");
    var api = window.TG && window.TG.C || window.TGC || {};
    worker = String(api["رابط خادم الأدوات"] || api["رابط خادم الذكاء الاصطناعي"] || "").trim().replace(/\/+$/, "");
    if (!worker || !window.TG || typeof window.TG.getIdToken !== "function") {
      gate.textContent = "تعذّر تهيئة خدمة الدخول. ارجع إلى مركز الأدوات وحدّث الصفحة.";
      return;
    }
    var token = await window.TG.getIdToken().catch(function () { return null; });
    if (!token) {
      gate.textContent = "";
      gate.appendChild(node("h1", "", "تسجيل الدخول مطلوب"));
      gate.appendChild(node("p", "", "سجّل الدخول إلى مركز الأدوات ثم افتح مركز النماذج والمستندات."));
      var link = node("a", "", "العودة إلى تسجيل الدخول");
      link.href = "login.html";
      gate.appendChild(link);
      return;
    }
    try {
      var response = await fetch(worker + "/api/permissions", { headers: { "Authorization": "Bearer " + token, "Accept": "application/json" }, cache: "no-store" });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error("تعذّر التحقق من صلاحيات الحساب (" + response.status + ").");
      if (!data.tools || data.tools.forms_center !== true) {
        gate.textContent = "";
        gate.appendChild(node("h1", "", "الأداة غير متاحة لحسابك"));
        gate.appendChild(node("p", "", "لا توجد صلاحية لاستخدام مركز النماذج والمستندات. تواصل مع مدير النظام."));
        var back = node("a", "", "العودة إلى مركز الأدوات");
        back.href = "./";
        gate.appendChild(back);
        return;
      }
      var identity = typeof window.TG.getAccountIdentity === "function"
        ? window.TG.getAccountIdentity()
        : decodeSubject(token);
      storageKey = await localStorageKey(identity);
      readDrafts();
      $("forms-app").hidden = false;
      gate.hidden = true;
      renderCatalog();
      renderDrafts();
      resetWorkspace();
    } catch (error) {
      gate.textContent = "";
      gate.appendChild(node("h1", "", "تعذّر فتح مركز النماذج"));
      gate.appendChild(node("p", "", error.message || "تحقق من الاتصال ثم أعد المحاولة."));
      var retry = node("a", "", "إعادة المحاولة");
      retry.href = "forms-center.html";
      gate.appendChild(retry);
    }
  }
  function bind() {
    $("forms-search").addEventListener("input", function () { state.search = $("forms-search").value; renderCatalog(); });
    $("forms-new").addEventListener("click", function () {
      var template = currentTemplate();
      if (template) newDocument(template.id);
      else setStatus("اختر نموذجاً من المكتبة أولاً.", true);
    });
    $("forms-save").addEventListener("click", saveDraft);
    $("forms-preview").addEventListener("click", showPreview);
    $("forms-edit").addEventListener("click", function () {
      if (!currentTemplate()) return;
      $("forms-preview-panel").classList.add("is-hidden");
      $("forms-editor").hidden = false;
      $("forms-empty").hidden = true;
      $("forms-edit").hidden = true;
      state.preview = false;
      $("forms-current-label").textContent = currentTemplate().title;
      setStatus("عدّل البيانات ثم احفظ المسودة أو اعرض المعاينة من جديد.");
    });
    $("forms-print").addEventListener("click", printDocument);
    $("forms-copy").addEventListener("click", copyDocument);
    $("forms-clear-drafts").addEventListener("click", function () {
      if (!state.drafts.length) { setStatus("لا توجد مسودات لحذفها."); return; }
      if (!window.confirm("سيتم حذف جميع المسودات المحفوظة محلياً لهذا الحساب من هذا المتصفح. هل تتابع؟")) return;
      state.drafts = [];
      writeDrafts();
      state.draftId = ""; state.templateId = ""; state.values = {};
      resetWorkspace(); renderDrafts(); setStatus("تم حذف جميع المسودات المحلية.");
    });
  }
  function start() { bind(); authorize(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();