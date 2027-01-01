(function () {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const contentRoot = $("#ot-content");
  const nav = $("#ot-nav");
  const messageNode = $("#ot-message");

  const roleLabels = {
    department_head: "رئيس القسم",
    admin_affairs: "الشؤون الإدارية",
    auditor: "مراجع الحسابات",
    system_admin: "مدير النظام"
  };
  const statusLabels = {
    draft: "مسودة",
    pending_admin: "بانتظار الشؤون الإدارية",
    pending_audit: "بانتظار التدقيق",
    returned_for_edit: "معادة للتعديل",
    approved_for_print: "معتمدة وبانتظار الصرف",
    rejected: "مرفوضة",
    paid: "تم الصرف"
  };
  const mainItems = [
    ["dashboard", "الرئيسية", ["department_head", "admin_affairs", "auditor", "system_admin"]],
    ["register", "تسجيل الإضافي", ["department_head"]],
    ["review", "المراجعة والاعتماد", ["admin_affairs", "auditor"]],
    ["reports", "التقارير والمسيرات", ["department_head", "admin_affairs", "auditor", "system_admin"]],
    ["settings", "الإعدادات", ["system_admin"]]
  ];

  let actor = null;
  let activeView = "dashboard";
  let activeAdminTab = "employees";
  let departments = [];
  let employees = [];
  let batches = [];
  let selectedBatch = null;
  let reportData = null;
  let activeReportTab = "batches";
  let payrollQuery = "";
  let rowSequence = 0;

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }
  function cookie(name) {
    const item = document.cookie.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
    return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
  }
  async function api(path, method = "GET", body = null) {
    const headers = { accept: "application/json" };
    const options = { method, headers, credentials: "same-origin" };
    if (method !== "GET") {
      headers["content-type"] = "application/json";
      headers["x-tc-request"] = "1";
      headers["x-csrf-token"] = cookie("tc_csrf");
      options.body = JSON.stringify(body || {});
    }
    const response = await fetch(path, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.message || data.error?.message || "تعذر تنفيذ العملية.");
      error.status = response.status;
      error.conflict = data.error?.conflict;
      throw error;
    }
    return data;
  }
  function openDialog(opts) {
    return new Promise((resolve) => {
      const dialog = $("#ot-dialog");
      if (!dialog || typeof dialog.showModal !== "function") { resolve(null); return; }
      const fieldsHtml = (opts.fields || []).map((f) => {
        if (f.type === "textarea") {
          return '<label class="ot-field">' + esc(f.label) + '<textarea name="' + esc(f.name) + '" ' + (f.required ? "required" : "") + '>' + esc(f.value || "") + "</textarea></label>";
        }
        if (f.type === "select") {
          return '<label class="ot-field">' + esc(f.label) + '<select name="' + esc(f.name) + '" ' + (f.required ? "required" : "") + ">" + f.options + "</select></label>";
        }
        return '<label class="ot-field">' + esc(f.label) + '<input name="' + esc(f.name) + '" type="' + esc(f.type || "text") + '" value="' + esc(f.value || "") + '" ' + (f.extra || "") + " " + (f.required ? "required" : "") + "></label>";
      }).join("");
      dialog.innerHTML =
        '<form method="dialog" id="ot-dialog-form">' +
        '<div class="ot-dialog-head"><h3>' + esc(opts.title || "تأكيد") + '</h3><button type="button" class="ot-dialog-close" data-dialog-cancel aria-label="إغلاق">×</button></div>' +
        '<div class="ot-dialog-body">' +
        (opts.summary ? '<div class="ot-dialog-summary">' + opts.summary + "</div>" : "") +
        fieldsHtml + "</div>" +
        '<div class="ot-dialog-foot"><button type="button" class="ot-button" data-dialog-cancel>إلغاء</button>' +
        '<button type="submit" class="ot-button ' + esc(opts.confirmStyle || "primary") + '">' + esc(opts.confirmLabel || "تأكيد") + "</button></div></form>";
      const finish = (val) => {
        dialog.removeEventListener("cancel", onCancel);
        if (dialog.open) dialog.close();
        resolve(val);
      };
      const onCancel = (ev) => { ev.preventDefault(); finish(null); };
      dialog.addEventListener("cancel", onCancel);
      $$("[data-dialog-cancel]", dialog).forEach((btn) => btn.addEventListener("click", () => finish(null)));
      $("#ot-dialog-form", dialog).addEventListener("submit", (ev) => {
        ev.preventDefault();
        const out = {};
        new FormData(ev.target).forEach((v, k) => { out[k] = String(v).trim(); });
        finish(out);
      });
      dialog.showModal();
    });
  }

  function message(text, type = "info") {
    messageNode.textContent = text || "";
    messageNode.className = "ot-message " + type;
    messageNode.hidden = !text;
  }
  function pill(status) {
    const cls = status === "approved_for_print" || status === "paid" ? "good" :
      status === "rejected" ? "bad" :
      ["pending_admin", "pending_audit", "returned_for_edit"].includes(status) ? "warn" : "";
    return '<span class="ot-pill ' + cls + '">' + esc(statusLabels[status] || status || "—") + "</span>";
  }
  function button(label, action, id = "", style = "") {
    return '<button type="button" class="ot-button ' + style + '" data-action="' + esc(action) +
      '" data-id="' + esc(id) + '">' + esc(label) + "</button>";
  }
  function field(label, name, type = "text", value = "", extra = "") {
    return '<label class="ot-field">' + esc(label) + '<input name="' + esc(name) + '" type="' + esc(type) +
      '" value="' + esc(value) + '" ' + extra + "></label>";
  }
  function selectField(label, name, options, extra = "") {
    return '<label class="ot-field">' + esc(label) + '<select name="' + esc(name) + '" ' + extra + ">" + options + "</select></label>";
  }
  function textareaField(label, name, extra = "") {
    return '<label class="ot-field wide">' + esc(label) + '<textarea name="' + esc(name) + '" ' + extra + "></textarea></label>";
  }
  function option(value, label, selected = false) {
    return '<option value="' + esc(value) + '" ' + (selected ? "selected" : "") + ">" + esc(label) + "</option>";
  }
  function card(title, body, tools = "") {
    return '<section class="ot-card"><div class="ot-card-head"><h2>' + title + "</h2>" + tools + "</div>" + body + "</section>";
  }
  function empty(text) {
    return '<div class="ot-empty">' + esc(text) + "</div>";
  }
  function day(value) {
    return String(value || "").slice(0, 10);
  }
  function number(value) {
    return Number(value || 0).toLocaleString("ar-YE", { maximumFractionDigits: 2 });
  }
  function canReview() {
    return actor && ["admin_affairs", "auditor"].includes(actor.role);
  }

  async function loadBase() {
    const [dep, emp, batch] = await Promise.all([
      api("/api/v1/overtime/departments"),
      api("/api/v1/overtime/employees"),
      api("/api/v1/overtime/batches")
    ]);
    departments = dep.departments || [];
    employees = emp.employees || [];
    batches = batch.batches || [];
  }
  async function loadBatches() {
    const result = await api("/api/v1/overtime/batches");
    batches = result.batches || [];
    return batches;
  }
  function renderNav() {
    nav.innerHTML = mainItems.filter(item => item[2].includes(actor.role)).map(item =>
      '<button type="button" class="' + (activeView === item[0] ? "active" : "") +
      '" data-view="' + item[0] + '">' + item[1] + "</button>"
    ).join("");
  }
  function metric(label, value, note) {
    return '<article class="ot-metric"><span>' + esc(label) + '</span><strong>' +
      esc(value) + '</strong><small>' + esc(note) + "</small></article>";
  }
  async function renderDashboard() {
    const result = await api("/api/v1/overtime/dashboard");
    const s = result.summary || {};
    const pendingLabel = actor.role === "department_head" ? "دفعات أُرسلت للمراجعة" : "عمليات بانتظار الإجراء";
    contentRoot.innerHTML =
      '<section class="ot-card"><div class="ot-card-head"><div><h2>ملخص الإضافي</h2><p class="muted">كل ما تحتاج متابعته في شاشة واحدة.</p></div><span class="ot-pill good">تشغيل محلي</span></div>' +
      '<div class="ot-grid">' +
      metric("إجمالي التسجيلات", s.batches || 0, "فترات مسجلة") +
      metric(pendingLabel, s.pending || 0, "تنتظر المراجعة") +
      metric("معتمدة", s.approved || 0, "جاهزة للصرف أو مصروفة") +
      metric("تم صرفها", s.paid || 0, "مسيرات مكتملة") +
      '</div><p class="ot-summary-total">إجمالي المبالغ المسجلة: <b>' + number(result.amount) + "</b></p></section>" +
      '<section class="ot-card ot-home-actions"><h2>ابدأ من هنا</h2><div class="ot-home-actions-grid">' +
      (actor.role === "department_head" ? '<button type="button" class="ot-home-action" data-view="register"><b>تسجيل إضافي جديد</b><span>أدخل عدة موظفين وورديات ثم أرسلها للمراجعة مرة واحدة.</span></button>' : "") +
      (canReview() ? '<button type="button" class="ot-home-action" data-view="review"><b>المراجعة والاعتماد</b><span>اعرض كل المعاملات التي تحتاج إلى إجراء منك.</span></button>' : "") +
      '<button type="button" class="ot-home-action" data-view="reports"><b>التقارير والمسيرات</b><span>استعرض التفاصيل أو اطبع الكشف أو صدّر Excel.</span></button>' +
      '</div></section>';
  }

  function employeeOptions(selected = "") {
    return '<option value="">اختر الموظف</option>' + employees.map(e =>
      option(e.employee_id, (e.employee_no ? e.employee_no + " · " : "") + e.full_name, e.employee_id === selected)
    ).join("");
  }
  function registrationRow() {
    rowSequence += 1;
    const id = rowSequence;
    return '<div class="ot-quick-row" data-row="' + id + '">' +
      '<label class="ot-field"><span>الموظف</span><select name="employeeId" required>' + employeeOptions() + "</select></label>" +
      '<label class="ot-field"><span>بداية العمل</span><input name="startLocal" type="datetime-local" required></label>' +
      '<label class="ot-field"><span>نهاية العمل</span><input name="endLocal" type="datetime-local" required></label>' +
      '<label class="ot-field ot-row-purpose"><span>غرض مختلف (اختياري)</span><input name="purpose" maxlength="1000" placeholder="يستخدم البيان العام عند تركه فارغاً"></label>' +
      '<button type="button" class="ot-row-remove" data-action="remove-row" data-id="' + id + '" aria-label="حذف السطر">×</button>' +
      "</div>";
  }
  function addRegistrationRow(defaultDate = "") {
    const list = $("#ot-quick-rows");
    if (!list) return;
    list.insertAdjacentHTML("beforeend", registrationRow());
    const row = list.lastElementChild;
    if (defaultDate) {
      const start = $("input[name=startLocal]", row);
      const end = $("input[name=endLocal]", row);
      start.value = defaultDate + "T16:00";
      end.value = defaultDate + "T18:00";
    }
  }
  async function renderRegister() {
    await loadBase();
    if (!employees.length) {
      contentRoot.innerHTML = card("تسجيل الإضافي", empty("لا يوجد موظفون نشطون في قسمك. راجع مدير النظام لإضافة الموظفين."));
      return;
    }
    rowSequence = 0;
    contentRoot.innerHTML =
      '<section class="ot-card"><div class="ot-card-head"><div><h2>تسجيل الإضافي في عملية واحدة</h2><p class="muted">أدخل الفترة ثم أضف جميع الموظفين والورديات. يحسب النظام المستحقات ويرسل العملية للمراجعة عند الحفظ.</p></div><span class="ot-pill good">تسجيل جماعي</span></div>' +
      '<form id="ot-quick-form">' +
      '<div class="ot-form ot-period-form">' +
      field("من تاريخ", "fromDate", "date", "", "required") +
      field("إلى تاريخ", "toDate", "date", "", "required") +
      field("بيان العمل الإضافي", "batchPurpose", "text", "", 'maxlength="1000" required') +
      "</div>" +
      '<div class="ot-quick-section-head"><div><h3>الموظفون والورديات</h3><p class="muted">كل سطر يمثل وردية لموظف. يمكنك المعاينة والتحقق قبل الحفظ.</p></div>' +
      '<div class="ot-quick-tools">' +
      button("نسخ من آخر دفعة", "copy-last-batch", "", "secondary") +
      button("إضافة سطر", "add-row", "", "secondary") +
      "</div></div>" +
      '<div class="ot-bulk-bar" aria-label="تطبيق جماعي على جميع السطور">' +
      '<label><span>بداية</span><input type="time" id="ot-bulk-start" value="16:00"></label>' +
      '<label><span>نهاية</span><input type="time" id="ot-bulk-end" value="18:00"></label>' +
      '<label class="ot-bulk-purpose"><span>غرض موحد</span><input type="text" id="ot-bulk-purpose" placeholder="مثال: جرد شهري / صيانة طارئة" maxlength="300"></label>' +
      button("تطبيق جماعي", "bulk-apply", "", "secondary") +
      "</div>" +
      '<div id="ot-quick-rows"></div>' +
      '<div id="ot-preview-panel" class="ot-preview-panel" hidden></div>' +
      '<div class="ot-quick-footer"><span class="ot-note">عند الحفظ ينشئ النظام رقم العملية تلقائياً، ويحسب الساعات والمعاملات، ثم يرسلها للمراجعة.</span>' +
      '<div class="ot-quick-footer-actions">' +
      button("معاينة الحساب والتحقق", "preview-entry", "", "secondary") +
      '<button class="ot-button primary" type="submit">حفظ وإرسال للمراجعة</button></div></div>' +
      "</form></section>";
    addRegistrationRow();
  }

  function batchRowsTable(list, actions = true) {
    if (!list.length) return empty("لا توجد عمليات مطابقة.");
    return '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>رقم العملية</th><th>القسم</th><th>الفترة</th><th>عدد الورديات</th><th>المبلغ</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>' +
      list.map(b => '<tr><td>#' + esc(b.batch_no) + "</td><td>" + esc(b.department_name) + "</td><td>" +
        day(b.from_date) + " – " + day(b.to_date) + "</td><td>" + number(b.shift_count) +
        "</td><td>" + number(b.total_amount) + "</td><td>" + pill(b.status) + "</td><td>" +
        (actions ? button("التفاصيل", "open-batch", b.batch_id, "small") : "") +
        "</td></tr>").join("") + "</tbody></table></div>";
  }
  async function renderReview() {
    await loadBatches();
    const wanted = actor.role === "admin_affairs" ? ["pending_admin"] : ["pending_audit", "approved_for_print"];
    const rows = batches.filter(b => wanted.includes(b.status));
    contentRoot.innerHTML =
      '<section class="ot-card"><div class="ot-card-head"><div><h2>المعاملات المطلوب إجراء بشأنها</h2><p class="muted">افتح العملية لمراجعة تفاصيلها واتخاذ الإجراء المناسب.</p></div>' +
      '<button type="button" class="ot-button" data-action="refresh">تحديث</button></div>' +
      batchRowsTable(rows) + "</section>";
  }
  async function renderBatchDetail(id, returnTo = "review") {
    const result = await api("/api/v1/overtime/batches/" + encodeURIComponent(id));
    selectedBatch = result.batch;
    const b = result.batch;
    const shifts = result.shifts || [];
    const isAdminReview = actor.role === "admin_affairs" && b.status === "pending_admin";
    const isAuditReview = actor.role === "auditor" && b.status === "pending_audit";
    const canPay = actor.role === "auditor" && b.status === "approved_for_print";
    const rows = shifts.map(s =>
      "<tr><td>" + esc(s.employee_no) + " · " + esc(s.full_name) + "</td><td>" +
      esc(s.started_at) + " – " + esc(s.ended_at) + "</td><td>" + esc(s.purpose) +
      "</td><td>" + number(s.raw_hours) + "</td><td>" + number(s.equivalent_hours) +
      "</td><td>" + number(s.amount) + "</td><td>" + esc(s.override_reason || "—") + "</td>" +
      (isAdminReview ? '<td>' + button("استثناء", "override-shift", s.shift_id, "small") + "</td>" : "") +
      "</tr>"
    ).join("");
    const cols = isAdminReview ? 8 : 7;
    const canEditReturned = actor.role === "department_head" && (b.status === "draft" || b.status === "returned_for_edit");
    const returnBanner = b.status === "returned_for_edit"
      ? '<div class="ot-return-banner"><b>عملية معادة للتعديل:</b> راجع سبب الإرجاع في السجل ثم أضف أو صحّح الورديات واضغط «إعادة الإرسال للمراجعة».</div>'
      : "";
    let actions = "";
    if (canEditReturned) {
      actions = button("إضافة وردية للعملية", "add-batch-shift", b.batch_id) +
        button("إعادة الإرسال للمراجعة", "submit-batch", b.batch_id, "primary");
    } else if (isAdminReview || isAuditReview) {
      actions = button("اعتماد", "approve-batch", b.batch_id, "primary") +
        button("إرجاع للتعديل", "return-batch", b.batch_id) +
        button("رفض", "reject-batch", b.batch_id, "danger");
    } else if (canPay) {
      actions = button("تسجيل الصرف", "pay-batch", b.batch_id, "primary");
    }
    contentRoot.innerHTML =
      '<section class="ot-card"><div class="ot-card-head"><div><h2>العملية رقم #' + esc(b.batch_no) +
      "</h2><p class=\"muted\">" + esc(b.department_name) + " · " + day(b.from_date) + " إلى " +
      day(b.to_date) + "</p></div>" + pill(b.status) + "</div>" +
      returnBanner + '<div class="ot-detail-summary"><span>عدد الورديات: <b>' + shifts.length + "</b></span><span>إجمالي العملية: <b>" +
      number(b.total_amount || shifts.reduce((n, s) => n + Number(s.amount || 0), 0)) + "</b></span></div>" +
      '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الموظف</th><th>الوردية</th><th>الغرض</th><th>فعلي</th><th>معادل</th><th>المستحق</th><th>الاستثناء</th>' +
      (isAdminReview ? "<th>إجراء</th>" : "") + "</tr></thead><tbody>" +
      (rows || '<tr><td colspan="' + cols + '">' + empty("لا توجد ورديات.") + "</td></tr>") +
      "</tbody></table></div><div class=\"ot-actions\">" +
      button("عرض التقرير", "open-report", b.batch_id) + actions +
      button("رجوع", "back-to", returnTo) +
      "</div></section>";
  }

  async function renderReports() {
    await loadBase();
    contentRoot.innerHTML =
      '<section class="ot-card"><div class="ot-card-head"><div><h2>التقارير والمسيرات</h2><p class="muted">تقارير تفصيلية للعمليات وكشف تراكمي لمستحقات الموظفين.</p></div></div>' +
      '<div class="ot-report-tabs">' +
      '<button type="button" data-report-tab="batches" class="' + (activeReportTab === "batches" ? "active" : "") + '">تقارير العمليات</button>' +
      '<button type="button" data-report-tab="payroll" class="' + (activeReportTab === "payroll" ? "active" : "") + '">كشف مستحقات الموظفين</button>' +
      '</div><div id="ot-report-tab-content"></div></section>';
    await showReportTab(activeReportTab);
  }
  async function showReportTab(tab) {
    activeReportTab = tab;
    $$(".ot-report-tabs [data-report-tab]").forEach(b => b.classList.toggle("active", b.dataset.reportTab === tab));
    const root = $("#ot-report-tab-content");
    if (!root) return;
    if (tab === "batches") {
      const departmentOptions = option("", "كل الأقسام") + departments.map(d => option(d.department_id, d.name)).join("");
      root.innerHTML =
        '<form id="ot-report-filter" class="ot-form ot-report-filter">' +
        field("من تاريخ", "fromDate", "date") + field("إلى تاريخ", "toDate", "date") +
        selectField("القسم", "departmentId", departmentOptions) +
        selectField("الحالة", "status", option("", "كل الحالات") + Object.keys(statusLabels).map(k => option(k, statusLabels[k])).join("")) +
        '<div class="ot-actions"><button class="ot-button primary" type="submit">تطبيق التصفية</button><button class="ot-button" type="reset">مسح التصفية</button></div>' +
        "</form><div id=\"ot-report-batches\">" + batchRowsTable(batches) + "</div>";
    } else {
      const year = new Date().getFullYear();
      root.innerHTML =
        '<form id="ot-payroll-filter" class="ot-form ot-report-filter">' +
        field("من تاريخ", "fromDate", "date", year + "-01-01") +
        field("إلى تاريخ", "toDate", "date", year + "-12-31") +
        selectField("القسم", "departmentId", option("", "كل الأقسام") + departments.map(d => option(d.department_id, d.name)).join("")) +
        selectField("الموظف (اختياري)", "employeeId", option("", "كل الموظفين") + employees.map(e => option(e.employee_id, e.employee_no + " · " + e.full_name)).join("")) +
        '<div class="ot-actions"><button class="ot-button primary" type="submit">عرض الكشف</button><button class="ot-button" type="button" data-action="export-payroll">تنزيل Excel</button></div>' +
        '</form><div id="ot-payroll-results">' + empty("اختر الفترة ثم اضغط عرض الكشف.") + "</div>";
      await runPayrollQuery();
    }
  }
  function payrollQueryString() {
    const form = $("#ot-payroll-filter");
    const values = Object.fromEntries(new FormData(form).entries());
    const params = new URLSearchParams();
    ["fromDate", "toDate", "departmentId", "employeeId"].forEach(key => {
      if (values[key]) params.set(key, values[key]);
    });
    return params.toString();
  }
  async function runPayrollQuery() {
    const query = payrollQueryString();
    payrollQuery = query;
    const result = await api("/api/v1/overtime/payroll" + (query ? "?" + query : ""));
    const rows = result.rows || [];
    const container = $("#ot-payroll-results");
    if (!container) return;
    if (!rows.length) {
      container.innerHTML = empty("لا توجد مستحقات معتمدة أو مصروفة ضمن الفترة المحددة.");
      return;
    }
    const currencyTotals = new Map();
    rows.forEach(row => {
      const currency = row.currency_code || "";
      const current = currencyTotals.get(currency) || { total: 0, paid: 0, due: 0 };
      current.total += Number(row.total_amount || 0);
      current.paid += Number(row.paid_amount || 0);
      current.due += Number(row.due_amount || 0);
      currencyTotals.set(currency, current);
    });
    const summary = Array.from(currencyTotals.entries()).map(([currency, values]) =>
      '<span class="ot-payroll-total"><b>' + esc(currency) + '</b><span>الإجمالي ' + number(values.total) +
      '</span><span>المصروف ' + number(values.paid) + '</span><span>المتبقي ' + number(values.due) + "</span></span>"
    ).join("");
    container.innerHTML =
      '<div class="ot-payroll-summary">' + summary + "</div>" +
      '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>القسم</th><th>الموظف</th><th>الرقم</th><th>عدد المسيرات</th><th>فعلي</th><th>معادل</th><th>إجمالي المستحق</th><th>المصروف</th><th>المتبقي</th><th>العملة</th><th>المراجع</th></tr></thead><tbody>' +
      rows.map(row => "<tr><td>" + esc(row.department_name) + "</td><td>" + esc(row.full_name) +
        "</td><td>" + esc(row.employee_no) + "</td><td>" + number(row.batch_count) +
        "</td><td>" + number(row.raw_hours) + "</td><td>" + number(row.equivalent_hours) +
        "</td><td>" + number(row.total_amount) + "</td><td>" + number(row.paid_amount) +
        "</td><td>" + number(row.due_amount) + "</td><td>" + esc(row.currency_code) +
        "</td><td>" + esc(row.batch_numbers || "—") + "</td></tr>").join("") +
      "</tbody></table></div>";
  }
  async function downloadPayrollExcel() {
    const query = payrollQueryString();
    const response = await fetch("/api/v1/overtime/payroll.xlsx" + (query ? "?" + query : ""), {
      method: "GET", credentials: "same-origin"
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || "تعذر تنزيل كشف مستحقات الموظفين.");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "كشف-مستحقات-الموظفين.xlsx";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }
  function filteredBatches(data) {
    const form = $("#ot-report-filter");
    if (!form) return data;
    const f = Object.fromEntries(new FormData(form).entries());
    return data.filter(b => {
      const start = day(b.from_date), end = day(b.to_date);
      if (f.fromDate && start < f.fromDate) return false;
      if (f.toDate && end > f.toDate) return false;
      if (f.departmentId && b.department_id !== f.departmentId) return false;
      if (f.status && b.status !== f.status) return false;
      return true;
    });
  }
  async function showReport(id) {
    const data = await api("/api/v1/overtime/batches/" + encodeURIComponent(id) + "/report");
    reportData = data;
    const b = data.batch;
    const days = data.days || [];
    const people = data.employees || [];
    const rows = people.map(p => "<tr><td>" + esc(p.fullName) + "</td><td>" + esc(p.employeeNo) + "</td>" +
      days.map(d => {
        const cell = p.cells[d];
        return "<td>" + (cell ? '<span title="معادل ' + esc(cell.equivalentHours) + ' ساعة · ' +
          esc(cell.amount) + '">' + number(cell.rawHours) + "</span>" : "—") + "</td>";
      }).join("") +
      "<td>" + number(p.rawHours) + "</td><td>" + number(p.equivalentHours) + "</td><td>" +
      number(p.amount) + "</td><td>" + esc((p.purposes || []).join("؛ ")) + "</td></tr>"
    ).join("");
    contentRoot.innerHTML =
      '<section class="ot-card"><div class="ot-card-head"><div><h2>كشف الإضافي رقم #' + esc(b.batchNo) +
      "</h2><p class=\"muted\">" + esc(b.departmentName) + " · " + day(b.fromDate) + " إلى " + day(b.toDate) +
      "</p></div>" + pill(b.status) + "</div>" +
      '<div class="ot-report-tools">' + button("طباعة الكشف", "print-report") +
      button("تنزيل Excel", "export-report", id, "primary") +
      button("رجوع للتقارير", "back-to", "reports") + "</div>" +
      '<div class="ot-table-wrap"><table class="ot-table ot-matrix"><thead><tr><th>الموظف</th><th>الرقم</th>' +
      days.map(d => "<th>" + esc(d) + "</th>").join("") +
      "<th>فعلي</th><th>معادل</th><th>المستحق</th><th>الأغراض</th></tr></thead><tbody>" +
      (rows || '<tr><td colspan="' + (days.length + 6) + '">' + empty("لا توجد تفاصيل.") + "</td></tr>") +
      "</tbody></table></div>" +
      '<div class="ot-signatures"><div>رئيس القسم<br><br>التوقيع</div><div>الشؤون الإدارية<br><br>التوقيع</div><div>مراجع الحسابات<br><br>التوقيع</div></div></section>';
  }
  async function downloadExcel(id) {
    const response = await fetch("/api/v1/overtime/batches/" + encodeURIComponent(id) + "/report.xlsx", {
      method: "GET", credentials: "same-origin"
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || "تعذر تنزيل ملف Excel.");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "مسير-الإضافي-" + id.slice(0, 8) + ".xlsx";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function renderSettings() {
    const tabs = [
      ["employees", "الموظفون والأقسام"],
      ["policy", "سياسة الأجر"],
      ["holidays", "العطل الرسمية"],
      ["users", "الصلاحيات"],
      ["audit", "سجل التدقيق"]
    ];
    contentRoot.innerHTML = '<section class="ot-card"><div class="ot-card-head"><div><h2>إعدادات النظام</h2><p class="muted">جميع الإعدادات الإدارية في مساحة واحدة.</p></div></div>' +
      '<div class="ot-admin-tabs">' + tabs.map(([id, label]) =>
        '<button type="button" data-admin-tab="' + id + '" class="' + (activeAdminTab === id ? "active" : "") + '">' + label + "</button>"
      ).join("") + '</div><div id="ot-admin-content"></div></section>';
    await showAdminTab(activeAdminTab);
  }
  async function showAdminTab(tab) {
    activeAdminTab = tab;
    $$(".ot-admin-tabs [data-admin-tab]").forEach(b => b.classList.toggle("active", b.dataset.adminTab === tab));
    const root = $("#ot-admin-content");
    if (!root) return;
    if (tab === "employees") {
      await loadBase();
      root.innerHTML =
        '<div class="ot-two ot-admin-forms">' +
        '<form id="ot-department-form" class="ot-subcard"><h3>إضافة قسم</h3>' +
        field("رمز القسم", "code", "text", "", "required") +
        field("اسم القسم", "name", "text", "", "required") +
        '<button type="submit" class="ot-button primary">حفظ القسم</button></form>' +
        '<form id="ot-employee-form" class="ot-subcard"><h3>إضافة موظف</h3>' +
        field("الرقم الوظيفي", "employeeNo", "text", "", "required") +
        field("اسم الموظف", "fullName", "text", "", "required") +
        field("المسمى الوظيفي", "jobTitle") +
        selectField("القسم", "departmentId", departments.map(d => option(d.department_id, d.name)).join(""), "required") +
        field("مركز التكلفة", "costCenter") +
        field("أجر الساعة", "hourlyRate", "number", "0", "min=0 step=0.0001 required") +
        field("العملة", "currencyCode", "text", "YER", "maxlength=3") +
        '<button type="submit" class="ot-button primary">حفظ الموظف</button></form></div>' +
        card("دليل الموظفين", employees.length ?
          '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الرقم</th><th>الاسم</th><th>المسمى</th><th>القسم</th><th>مركز التكلفة</th><th>أجر الساعة</th></tr></thead><tbody>' +
          employees.map(e => "<tr><td>" + esc(e.employee_no) + "</td><td>" + esc(e.full_name) + "</td><td>" +
            esc(e.job_title) + "</td><td>" + esc(e.department_name) + "</td><td>" + esc(e.cost_center) +
            "</td><td>" + number(e.hourly_rate) + " " + esc(e.currency_code) + "</td></tr>").join("") +
          "</tbody></table></div>" : empty("لا يوجد موظفون.")) +
        card("الأقسام", departments.length ? '<div class="ot-dept-chips">' +
          departments.map(d => '<span class="ot-pill">' + esc(d.code) + " · " + esc(d.name) + "</span>").join("") +
          "</div>" : empty("لا توجد أقسام."));
    } else if (tab === "policy") {
      const result = await api("/api/v1/overtime/settings");
      const profile = result.profile || {};
      const latest = (result.settings || [])[0] || {};
      root.innerHTML =
        '<form id="ot-profile-form" class="ot-subcard"><h3>بيانات الشركة</h3><div class="ot-form">' +
        field("اسم الشركة", "companyName", "text", profile.company_name || "الشركة", "required") +
        field("العملة", "currencyCode", "text", profile.currency_code || "YER", "maxlength=3 required") +
        field("المنطقة الزمنية", "timeZone", "text", profile.time_zone || "Asia/Aden", "required") +
        '</div><button type="submit" class="ot-button primary">حفظ بيانات الشركة</button></form>' +
        '<form id="ot-policy-form" class="ot-subcard"><h3>إصدار سياسة معاملات جديدة</h3><p class="ot-note">السياسة الجديدة تبدأ من تاريخ سريانها، ولا تغيّر الحسابات السابقة.</p><div class="ot-form">' +
        field("تاريخ السريان", "effectiveFrom", "date", "", "required") +
        field("اليوم العادي", "regularMultiplier", "number", latest.regular_multiplier || "1.5", "min=1 max=5 step=0.01 required") +
        field("الجمعة", "fridayMultiplier", "number", latest.friday_multiplier || "2", "min=1 max=5 step=0.01 required") +
        field("العطلة الرسمية", "holidayMultiplier", "number", latest.holiday_multiplier || "2", "min=1 max=5 step=0.01 required") +
        '</div><label class="ot-field wide">سبب إصدار السياسة<textarea name="reason" required maxlength="500"></textarea></label>' +
        '<button type="submit" class="ot-button primary">إصدار السياسة</button></form>' +
        card("سجل السياسات", (result.settings || []).length ?
          '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الإصدار</th><th>السريان</th><th>عادي</th><th>جمعة</th><th>عطلة</th><th>السبب</th></tr></thead><tbody>' +
          result.settings.map(s => "<tr><td>" + esc(s.version_no) + "</td><td>" + day(s.effective_from) +
            "</td><td>" + esc(s.regular_multiplier) + "</td><td>" + esc(s.friday_multiplier) +
            "</td><td>" + esc(s.holiday_multiplier) + "</td><td>" + esc(s.reason) + "</td></tr>").join("") +
          "</tbody></table></div>" : empty("لا توجد سياسات."));
    } else if (tab === "holidays") {
      const result = await api("/api/v1/overtime/holidays");
      root.innerHTML =
        '<form id="ot-holiday-form" class="ot-subcard"><h3>إضافة عطلة رسمية</h3><div class="ot-form">' +
        field("اسم العطلة", "name", "text", "", "required") +
        field("من تاريخ", "startDate", "date", "", "required") +
        field("إلى تاريخ", "endDate", "date", "", "required") +
        selectField("النطاق", "departmentId", option("", "كل الأقسام") + departments.map(d => option(d.department_id, d.name)).join("")) +
        '</div><label class="ot-field wide">ملاحظات<textarea name="notes"></textarea></label>' +
        '<button type="submit" class="ot-button primary">حفظ العطلة</button></form>' +
        card("العطل المسجلة", (result.holidays || []).length ?
          '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>العطلة</th><th>من</th><th>إلى</th><th>النطاق</th></tr></thead><tbody>' +
          result.holidays.map(h => "<tr><td>" + esc(h.name) + "</td><td>" + day(h.start_date) + "</td><td>" +
            day(h.end_date) + "</td><td>" + esc((departments.find(d => d.department_id === h.department_id) || {}).name || "كل الأقسام") +
            "</td></tr>").join("") + "</tbody></table></div>" : empty("لا توجد عطل مسجلة."));
    } else if (tab === "users") {
      const result = await api("/api/v1/overtime/users");
      root.innerHTML =
        '<form id="ot-user-form" class="ot-subcard"><h3>تعيين صلاحية لمستخدم مركز الأدوات</h3><div class="ot-form">' +
        selectField("المستخدم", "userId", (result.users || []).map(u => option(u.user_id, u.display_name + " · " + u.username)).join(""), "required") +
        selectField("الدور", "role", option("department_head", "رئيس القسم") + option("admin_affairs", "الشؤون الإدارية") + option("auditor", "مراجع الحسابات") + option("system_admin", "مدير النظام"), "required") +
        selectField("القسم (لرئيس القسم)", "departmentId", option("", "لا يوجد") + departments.map(d => option(d.department_id, d.name)).join("")) +
        '</div><button type="submit" class="ot-button primary">حفظ الصلاحية</button></form>' +
        card("المستخدمون والصلاحيات", (result.users || []).length ?
          '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>المستخدم</th><th>اسم الدخول</th><th>الدور</th><th>الحالة</th></tr></thead><tbody>' +
          result.users.map(u => "<tr><td>" + esc(u.display_name) + "</td><td>" + esc(u.username) + "</td><td>" +
            esc(roleLabels[u.role] || "غير معين") + "</td><td>" + (u.is_active ? "فعال" : "موقوف") + "</td></tr>").join("") +
          "</tbody></table></div>" : empty("لا توجد حسابات."));
    } else if (tab === "audit") {
      const result = await api("/api/v1/overtime/audit");
      root.innerHTML = card("سجل العمليات", (result.logs || []).length ?
        '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>التاريخ</th><th>المستخدم</th><th>الدور</th><th>الإجراء</th><th>السبب</th></tr></thead><tbody>' +
        result.logs.map(l => "<tr><td>" + esc(l.created_at) + "</td><td>" + esc(l.actor_name || "") +
          "</td><td>" + esc(roleLabels[l.actor_role] || l.actor_role) + "</td><td>" + esc(l.action) +
          "</td><td>" + esc(l.reason || "—") + "</td></tr>").join("") +
        "</tbody></table></div>" : empty("لا توجد عمليات مسجلة."));
    }
  }

  async function showView(view) {
    activeView = view;
    renderNav();
    message("");
    try {
      if (view === "dashboard") await renderDashboard();
      else if (view === "register") await renderRegister();
      else if (view === "review") await renderReview();
      else if (view === "reports") await renderReports();
      else if (view === "settings") await renderSettings();
    } catch (error) {
      contentRoot.innerHTML = '<div class="ot-alert">' + esc(error.message) + "</div>";
    }
  }

  async function submitForm(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    if (form.dataset.busy === "1") return;
    form.dataset.busy = "1";
    const submit = form.querySelector('[type="submit"]');
    const original = submit ? submit.textContent : "";
    if (submit) { submit.disabled = true; submit.textContent = "جارٍ التنفيذ…"; }
    try {
      const data = Object.fromEntries(new FormData(form).entries());
      if (form.id === "ot-quick-form") {
        const rows = $$(".ot-quick-row", form).map(row => ({
          employeeId: $("select[name=employeeId]", row).value,
          startLocal: $("input[name=startLocal]", row).value,
          endLocal: $("input[name=endLocal]", row).value,
          purpose: $("input[name=purpose]", row).value.trim()
        }));
        if (rows.some(r => !r.employeeId || !r.startLocal || !r.endLocal)) {
          throw new Error("أكمل بيانات الموظف وبداية ونهاية العمل في جميع السطور أو احذف السطر غير المستخدم.");
        }
        const periodType = data.fromDate === data.toDate ? "daily" : "custom";
        const result = await api("/api/v1/overtime/quick-entry", "POST", {
          periodType, fromDate: data.fromDate, toDate: data.toDate,
          purpose: data.batchPurpose, rows
        });
        await loadBatches();
        await showView("dashboard");
        message("تم تسجيل " + result.totals.rows + " وردية وإرسال العملية رقم #" +
          result.batch.batch_no + " للمراجعة بنجاح. إجمالي المستحق: " + number(result.totals.amount) + ".", "success");
      } else if (form.id === "ot-department-form") {
        await api("/api/v1/overtime/departments", "POST", data);
        await showAdminTab("employees");
        message("تمت إضافة القسم.", "success");
      } else if (form.id === "ot-employee-form") {
        await api("/api/v1/overtime/employees", "POST", data);
        await showAdminTab("employees");
        message("تم حفظ الموظف.", "success");
      } else if (form.id === "ot-profile-form") {
        await api("/api/v1/overtime/profile", "POST", data);
        await showAdminTab("policy");
        message("تم حفظ بيانات الشركة.", "success");
      } else if (form.id === "ot-policy-form") {
        await api("/api/v1/overtime/settings", "POST", data);
        await showAdminTab("policy");
        message("تم إصدار سياسة جديدة.", "success");
      } else if (form.id === "ot-holiday-form") {
        await api("/api/v1/overtime/holidays", "POST", data);
        await showAdminTab("holidays");
        message("تم حفظ العطلة.", "success");
      } else if (form.id === "ot-user-form") {
        await api("/api/v1/overtime/users", "POST", data);
        await showAdminTab("users");
        message("تم تحديث الصلاحية.", "success");
      } else if (form.id === "ot-report-filter") {
        const rows = filteredBatches(batches);
        $("#ot-report-batches").innerHTML = batchRowsTable(rows);
      } else if (form.id === "ot-payroll-filter") {
        await runPayrollQuery();
      }
    } catch (error) {
      message(error.message, "error");
    } finally {
      form.dataset.busy = "0";
      if (submit) { submit.disabled = false; submit.textContent = original; }
    }
  }

  async function handleAction(action, id) {
    if (action === "bulk-apply") {
      const startT = ($("#ot-bulk-start") && $("#ot-bulk-start").value) || "16:00";
      const endT = ($("#ot-bulk-end") && $("#ot-bulk-end").value) || "18:00";
      const bulkPurpose = ($("#ot-bulk-purpose") && $("#ot-bulk-purpose").value.trim()) || "";
      const baseDate = ($("#ot-quick-form input[name=fromDate]") && $("#ot-quick-form input[name=fromDate]").value) || new Date().toISOString().slice(0, 10);
      const rows = $$(".ot-quick-row");
      if (!rows.length) { message("أضف سطراً واحداً على الأقل أولاً.", "error"); return; }
      rows.forEach(r => {
        const s = $("input[name=startLocal]", r);
        const e = $("input[name=endLocal]", r);
        const p = $("input[name=purpose]", r);
        const d = (s && s.value ? s.value.slice(0, 10) : baseDate) || baseDate;
        if (s) s.value = d + "T" + startT;
        if (e) e.value = d + "T" + endT;
        if (p && bulkPurpose) p.value = bulkPurpose;
      });
      message("تم تطبيق الأوقات والغرض على " + rows.length + " سطر.", "success");
      return;
    }
    if (action === "copy-last-batch") {
      await loadBatches();
      if (!batches.length) { message("لا توجد دفعات سابقة لنسخها.", "error"); return; }
      const last = batches[0];
      const detail = await api("/api/v1/overtime/batches/" + encodeURIComponent(last.batch_id));
      const shifts = detail.shifts || [];
      if (!shifts.length) { message("الدفعة الأخيرة لا تحتوي على ورديات.", "error"); return; }
      const list = $("#ot-quick-rows");
      if (list) list.innerHTML = "";
      const targetDate = ($("#ot-quick-form input[name=fromDate]") && $("#ot-quick-form input[name=fromDate]").value) || new Date().toISOString().slice(0, 10);
      shifts.forEach(s => {
        addRegistrationRow();
        const row = $$(".ot-quick-row").pop();
        if (!row) return;
        const empSel = $("select[name=employeeId]", row);
        const st = $("input[name=startLocal]", row);
        const en = $("input[name=endLocal]", row);
        const pu = $("input[name=purpose]", row);
        if (empSel && s.employee_id) empSel.value = s.employee_id;
        const stTime = String(s.started_at || "").slice(11, 16) || "16:00";
        const enTime = String(s.ended_at || "").slice(11, 16) || "18:00";
        if (st) st.value = targetDate + "T" + stTime;
        if (en) en.value = targetDate + "T" + enTime;
        if (pu && s.purpose) pu.value = s.purpose;
      });
      message("تم نسخ " + shifts.length + " سطر من العملية رقم #" + last.batch_no + " مع الإبقاء على التاريخ قابلاً للتعديل.", "success");
      return;
    }
    if (action === "preview-entry") {
      const form = $("#ot-quick-form");
      if (!form) return;
      const rows = $$(".ot-quick-row", form).map(r => ({
        employeeId: $("select[name=employeeId]", r).value,
        startLocal: $("input[name=startLocal]", r).value,
        endLocal: $("input[name=endLocal]", r).value,
        purpose: $("input[name=purpose]", r).value.trim()
      }));
      const fromDate = ($("input[name=fromDate]", form) || {}).value || "";
      const toDate = ($("input[name=toDate]", form) || {}).value || "";
      const res = await api("/api/v1/overtime/preview", "POST", { fromDate, toDate, rows });
      const panel = $("#ot-preview-panel");
      $$(".ot-quick-row", form).forEach((r, idx) => {
        const info = (res.rows || [])[idx];
        r.classList.toggle("is-conflict", Boolean(info && !info.ok));
      });
      if (panel) {
        const dtMap = { regular: "عادي", friday: "جمعة", holiday: "عطلة رسمية" };
        panel.hidden = false;
        panel.innerHTML =
          '<div class="ot-preview-head"><strong>معاينة الحساب والتحقق (دون حفظ)</strong>' +
          '<span>الساعات: <b>' + esc(res.totals.rawHours) + '</b> · المكافئة: <b>' + esc(res.totals.equivalentHours) +
          '</b> · الإجمالي التقديري: <b>' + esc(res.totals.amount) + ' ' + esc(res.totals.currencyCode) + '</b></span></div>' +
          '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>#</th><th>الموظف</th><th>نوع اليوم</th><th>المعامل</th><th>الساعات</th><th>المبلغ التقديري</th><th>الحالة</th></tr></thead><tbody>' +
          (res.rows || []).map(r => {
            const dtLabel = String(r.dayType || "").split(" / ").map(k => dtMap[k] || k).filter(Boolean).join(" / ") || "—";
            const status = r.ok ? '<span class="ot-pill good">سليم</span>' : '<span class="ot-pill bad">' + esc((r.warnings || []).join(" — ")) + '</span>';
            return '<tr class="' + (r.ok ? "" : "is-conflict") + '"><td>' + (r.index + 1) + '</td><td>' + esc(r.employeeName || "—") + '</td><td>' + esc(dtLabel) + '</td><td>' + esc(r.multiplier || "—") + '</td><td>' + esc(r.rawHours) + '</td><td>' + esc(r.estimatedAmount) + '</td><td>' + status + '</td></tr>';
          }).join("") + '</tbody></table></div>';
      }
      message(res.hasErrors ? "توجد ملاحظات أو تعارضات في بعض السطور (مظلّلة باللون الأحمر) دون حذف إدخالك." : "جميع السطور سليمة وجاهزة للحفظ والإرسال للمراجعة.", res.hasErrors ? "error" : "success");
      return;
    }
    if (action === "add-row") {
      const d = $('input[name="fromDate"]')?.value || "";
      addRegistrationRow(d);
      return;
    }
    if (action === "remove-row") {
      const row = $('.ot-quick-row[data-row="' + id + '"]');
      if (row && $$(".ot-quick-row").length > 1) row.remove();
      else message("يجب الإبقاء على سطر واحد على الأقل.", "info");
      return;
    }
    if (action === "refresh" || action === "refresh-reports") {
      await showView(action === "refresh" ? "review" : "reports");
      return;
    }
    if (action === "open-batch") {
      await renderBatchDetail(id, activeView);
      return;
    }
    if (action === "back-to") {
      await showView(id || "reports");
      return;
    }
    if (action === "approve-batch") {
      await api("/api/v1/overtime/batches/" + encodeURIComponent(id) + "/review", "POST", { action: "approve" });
      await showView("review");
      message("تم الاعتماد ونقل العملية إلى المرحلة التالية.", "success");
      return;
    }
    if (action === "add-batch-shift") {
      await loadBase();
      const ans = await openDialog({
        title: "إضافة وردية للعملية",
        confirmLabel: "إضافة الوردية",
        fields: [
          { name: "employeeId", label: "الموظف", type: "select", options: employeeOptions(), required: true },
          { name: "startLocal", label: "بداية العمل", type: "datetime-local", required: true },
          { name: "endLocal", label: "نهاية العمل", type: "datetime-local", required: true },
          { name: "purpose", label: "غرض العمل الإضافي", type: "textarea", required: true }
        ]
      });
      if (!ans) return;
      await api("/api/v1/overtime/batches/" + encodeURIComponent(id) + "/shifts", "POST", ans);
      await renderBatchDetail(id, "reports");
      message("تمت إضافة الوردية بنجاح.", "success");
      return;
    }
    if (action === "submit-batch") {
      const ok = await openDialog({
        title: "إعادة الإرسال للمراجعة",
        summary: "سيتم حجز الورديات وإرسال العملية مجدداً إلى الشؤون الإدارية.",
        confirmLabel: "تأكيد الإرسال"
      });
      if (!ok) return;
      await api("/api/v1/overtime/batches/" + encodeURIComponent(id) + "/submit", "POST", {});
      await renderBatchDetail(id, "reports");
      message("تم إرسال العملية للمراجعة بنجاح.", "success");
      return;
    }
    if (action === "return-batch" || action === "reject-batch") {
      const isRet = action === "return-batch";
      const ans = await openDialog({
        title: isRet ? "إرجاع العملية للتعديل" : "رفض العملية",
        confirmLabel: isRet ? "إرجاع للتعديل" : "تأكيد الرفض",
        confirmStyle: isRet ? "primary" : "danger",
        fields: [{ name: "reason", label: isRet ? "سبب الإرجاع للتعديل (إلزامي)" : "سبب الرفض (إلزامي)", type: "textarea", required: true }]
      });
      if (!ans || !ans.reason) return;
      await api("/api/v1/overtime/batches/" + encodeURIComponent(id) + "/review", "POST", {
        action: isRet ? "return" : "reject", reason: ans.reason
      });
      await showView("review");
      message(isRet ? "تم إرجاع العملية للتعديل." : "تم رفض العملية.", "success");
      return;
    }
    if (action === "pay-batch") {
      const ans = await openDialog({
        title: "إثبات الصرف",
        summary: "أدخل رقم سند الصرف لتوثيق اكتمال العملية.",
        confirmLabel: "تسجيل الصرف",
        fields: [{ name: "reference", label: "رقم سند الصرف (إلزامي)", type: "text", required: true }]
      });
      if (!ans || !ans.reference) return;
      await api("/api/v1/overtime/batches/" + encodeURIComponent(id) + "/payment", "POST", { reference: ans.reference });
      await showView("review");
      message("تم إثبات الصرف بنجاح.", "success");
      return;
    }
    if (action === "override-shift") {
      const ans = await openDialog({
        title: "تجاوز معامل الوردية",
        summary: "يُوثّق التجاوز في سجل التدقيق مع السبب.",
        confirmLabel: "اعتماد الاستثناء",
        fields: [
          { name: "multiplier", label: "معامل الاستثناء من 1 إلى 5", type: "number", value: "2", extra: 'min="1" max="5" step="0.05"', required: true },
          { name: "reason", label: "سبب الاستثناء (إلزامي)", type: "textarea", required: true }
        ]
      });
      if (!ans || !ans.reason) return;
      await api("/api/v1/overtime/shifts/" + encodeURIComponent(id) + "/override", "POST", {
        multiplier: ans.multiplier, reason: ans.reason
      });
      await renderBatchDetail(selectedBatch.batch_id, "review");
      message("تم إعادة الاحتساب وتوثيق الاستثناء.", "success");
      return;
    }
    if (action === "export-payroll") {
      await downloadPayrollExcel();
      return;
    }
    if (action === "open-report") {
      await showReport(id);
      return;
    }
    if (action === "print-report") {
      window.print();
      return;
    }
    if (action === "export-report") {
      await downloadExcel(id || (reportData && reportData.batch && reportData.batch.batchId));
      return;
    }
  }

  async function start() {
    try {
      const result = await api("/api/v1/overtime/me");
      actor = { ...result.user, role: result.role, departmentId: result.departmentId };
      $("#ot-user-label").textContent = result.user.displayName || result.user.username || "";
      $("#ot-role-line").textContent = "الدور الحالي: " + (roleLabels[actor.role] || actor.role);
      await loadBase();
      renderNav();
      await showView("dashboard");
      nav.addEventListener("click", async event => {
        const item = event.target.closest("[data-view]");
        if (item) await showView(item.dataset.view);
      });
      contentRoot.addEventListener("click", async event => {
        const viewItem = event.target.closest("[data-view]");
        if (viewItem) {
          await showView(viewItem.dataset.view);
          return;
        }
        const reportTab = event.target.closest("[data-report-tab]");
        if (reportTab) {
          try { await showReportTab(reportTab.dataset.reportTab); }
          catch (error) { message(error.message, "error"); }
          return;
        }
        const item = event.target.closest("[data-action], [data-admin-tab]");
        if (!item) return;
        if (item.dataset.adminTab) {
          try { await showAdminTab(item.dataset.adminTab); }
          catch (error) { message(error.message, "error"); }
          return;
        }
        item.disabled = true;
        try { await handleAction(item.dataset.action, item.dataset.id || ""); }
        catch (error) { message(error.message, "error"); }
        finally { item.disabled = false; }
      });
      contentRoot.addEventListener("submit", submitForm);
      contentRoot.addEventListener("change", event => {
        if (event.target.name === "fromDate" && event.target.closest("#ot-quick-form")) {
          const to = $('input[name="toDate"]');
          if (to && !to.value) to.value = event.target.value;
        }
      });
    } catch (error) {
      contentRoot.innerHTML = '<div class="ot-alert">' + esc(error.message) + "</div>";
    }
  }

  start();
})();