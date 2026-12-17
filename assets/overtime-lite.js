(function () {
"use strict";
var $ = function (id) { return document.getElementById(id); };
var state = { permissions: {}, summaries: [], workspace: null, busy: false };
var PERMISSION_NAMES = {
  overtime_view_all: "عرض البيانات",
  overtime_record: "تسجيل الساعات والتكليفات",
  overtime_manage_workspaces: "إدارة الموظفين والشركات",
  overtime_approve_hours: "مراجعة واعتماد الساعات",
  overtime_approve_payroll: "اعتماد كشف المستحقات",
  overtime_manage_policy: "إدارة سياسة الاحتساب",
  overtime_export: "التصدير والطباعة"
};
function uid(prefix) {
  return (prefix || "ot_") + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Date.now().toString(36) + Math.random().toString(36).slice(2));
}
function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
  });
}
function say(message, bad) {
  var el = $("lite-status");
  if (el) { el.textContent = message; el.classList.toggle("is-error", !!bad); }
}
function setHTML(id, value) {
  var el = $(id);
  if (!el) {
    console.error("[Overtime Lite] Missing render target: #" + id);
    say("تعذّر عرض جزء من الشاشة (#" + id + "). حدّث الصفحة، وإذا استمر الخلل أرسل هذه الرسالة للدعم.", true);
    return false;
  }
  el.innerHTML = value;
  return true;
}
function baseUrl() {
  return String((window.TG.C || {})["رابط خادم الذكاء الاصطناعي"] || "").trim().replace(/\/$/, "");
}
function api(path, method, payload) {
  return TG.getIdToken().then(function (token) {
    if (!token) throw new Error("انتهت جلسة الدخول. سجّل الدخول مجدداً.");
    var options = { method: method || "GET", headers: { Authorization: "Bearer " + token }, cache: "no-store" };
    if (payload !== undefined) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(payload);
    }
    return fetch(baseUrl() + path, options).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok) {
          var message = data && data.error && (data.error.message || data.error);
          if (response.status === 409) message = (message || "تعارض في البيانات.") + " تم تحديث البيانات من مستخدم آخر؛ أعد تحميلها قبل المتابعة.";
          throw new Error(message || "تعذّر تنفيذ الطلب.");
        }
        return data;
      });
    });
  });
}
function setBusy(value, label) {
  state.busy = !!value;
  document.querySelectorAll("#lite-app button").forEach(function (button) {
    if (button.dataset.allowBusy !== "true") button.disabled = state.busy;
  });
  var busy = $("lite-busy");
  if (busy) busy.hidden = !state.busy;
  if (label) say(label);
}
function defaultWorkspace(name) {
  var auth = TG.store.get("auth", {}) || {};
  var actor = auth.displayName || auth.name || auth.username || auth.email || "مستخدم";
  return {
    id: uid("company_"), ownerKey: "member:" + String(auth.uid || auth.username || auth.email || "").toLowerCase(),
    createdBy: actor, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), revision: 1,
    company: { name: name || "شركة جديدة", branch: "", address: "", contact: "", currency: "YER" },
    brand: { primary: "#24496a", secondary: "#a57e42", heading: "#19364f", logoData: "", showLogo: true, watermark: false },
    policy: { factors: { ordinary: 1.5, night: 2, rest: 2, holiday: 2 }, monthDivisor: 30, dailyHours: 8, ramadanHours: 6, dailyLimit: 12, ramadan: false },
    employees: [], entries: [], assignments: [], assignmentGroups: [], deletedEntries: [], systemEvents: []
  };
}
function active() { return state.workspace; }
function can(permission) { return state.permissions[permission] === true; }
function renderAccess() {
  var host = $("lite-permissions");
  if (!host) return say("تعذّر العثور على مساحة عرض الصلاحيات.", true);
  host.innerHTML = Object.keys(PERMISSION_NAMES).map(function (id) {
    return '<span class="lite-permission ' + (can(id) ? "yes" : "no") + '">' + esc(PERMISSION_NAMES[id]) + "</span>";
  }).join("");
}
function renderWorkspacePicker() {
  var select = $("lite-workspace");
  if (!select) return say("تعذّر العثور على قائمة الشركات.", true);
  select.innerHTML = state.summaries.map(function (item) {
    var label = (item.company && item.company.name || "شركة") + (item.company && item.company.branch ? " — " + item.company.branch : "");
    return '<option value="' + esc(item.id) + '">' + esc(label) + "</option>";
  }).join("");
  if (state.workspace) select.value = state.workspace.id;
  select.disabled = state.summaries.length < 2 || state.busy;
}
function stats() {
  var w = active(), employees = w ? w.employees || [] : [], entries = w ? w.entries || [] : [];
  var hours = entries.reduce(function (sum, row) { return sum + Number(row.hours || 0); }, 0);
  var amount = entries.reduce(function (sum, row) { return sum + Number(row.amount || 0); }, 0);
  $("lite-stat-employees").textContent = employees.length;
  $("lite-stat-assignments").textContent = w ? (w.assignmentGroups || []).length : 0;
  $("lite-stat-hours").textContent = hours.toFixed(2);
  $("lite-stat-amount").textContent = amount.toLocaleString("en-US", { maximumFractionDigits: 2 });
}
function renderEmployees() {
  var w = active(), rows = w ? w.employees || [] : [];
  $("lite-employee-count").textContent = rows.length + " موظف";
  setHTML("lite-employees", rows.length ? rows.map(function (emp) {
    return '<tr><td>' + esc(emp.code) + '</td><td>' + esc(emp.name) + '</td><td>' + esc(emp.job) + '</td><td>' + esc(emp.department) + '</td><td>' + esc(emp.costCenter) + '</td><td>' + Number(emp.salary || 0).toLocaleString("en-US") + '</td><td>' + (emp.isActive ? "نشط" : "موقوف") + "</td></tr>";
  }).join("") : '<tr><td colspan="7" class="lite-empty">لا توجد بيانات موظفين بعد.</td></tr>');
  $("lite-employee-submit").disabled = !can("overtime_manage_workspaces") || state.busy;
}
function renderAssignments() {
  var w = active(), groups = w ? w.assignmentGroups || [] : [], tabs = w ? w.assignments || [] : [];
  setHTML("lite-assignments", groups.length ? groups.slice().reverse().map(function (group) {
    var linked = (group.tabIds || []).map(function (id) { return tabs.find(function (tab) { return tab.id === id; }); }).filter(Boolean);
    var statuses = linked.map(function (tab) {
      var label = tab.workflowStatus === "approved" ? "معتمد" : tab.workflowStatus === "pending_review" ? "قيد المراجعة" : tab.workflowStatus === "needs_changes" ? "يحتاج تعديلاً" : "مسودة";
      return '<span class="lite-chip">' + esc(tab.department) + " · " + label + "</span>";
    }).join("");
    return '<article class="lite-assignment"><div><strong>' + esc(group.number || "دون رقم") + " — " + esc(group.title) + '</strong><small>' + esc(group.fromDate) + " إلى " + esc(group.toDate) + '</small><div class="lite-chips">' + statuses + '</div></div><div class="lite-assignment-actions">' + linked.map(function (tab) {
      var action = tab.workflowStatus === "draft" || tab.workflowStatus === "needs_changes"
        ? '<button class="lite-btn lite-btn-small" data-submit-assignment="' + esc(tab.id) + '">إرسال للمراجعة</button>'
        : '<button class="lite-btn lite-btn-small" data-review-assignment="' + esc(tab.id) + '">مراجعة الموظفين</button>';
      return action;
    }).join("") + "</div></article>";
  }).join("") : '<div class="lite-empty lite-box">لم تُنشأ تكليفات بعد.</div>');
  $("lite-assignment-submit").disabled = !can("overtime_record") || state.busy;
}
function renderEntries() {
  var w = active(), rows = w ? (w.entries || []).slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }) : [];
  setHTML("lite-entries", rows.length ? rows.slice(0, 150).map(function (row) {
    var status = row.status === "approved" ? "معتمد" : row.status === "pending_hours" ? "قيد المراجعة" : row.status === "rejected_hours" ? "معاد للتعديل" : row.status || "مسودة";
    return '<tr><td>' + esc(row.date) + '</td><td>' + esc(row.employeeCode) + '</td><td>' + esc(row.employeeName) + '</td><td>' + esc(row.department) + '</td><td>' + esc(row.start) + " – " + esc(row.end) + '</td><td>' + Number(row.hours || 0).toFixed(2) + '</td><td>' + Number(row.amount || 0).toLocaleString("en-US", { maximumFractionDigits: 2 }) + '</td><td>' + esc(status) + '</td><td>' + (row.status === "draft" || row.status === "rejected_hours" ? '<button class="lite-link" data-submit-entry="' + esc(row.id) + '">إرسال</button>' : "") + "</td></tr>";
  }).join("") : '<tr><td colspan="8" class="lite-empty">لا توجد سجلات ساعات.</td></tr>');
}
function renderFormOptions() {
  var w = active();
  setHTML("lite-employee-select", (w ? w.employees || [] : []).filter(function (e) { return e.isActive !== false; }).map(function (e) {
    return '<option value="' + esc(e.id) + '">' + esc(e.name) + " — " + esc(e.code) + "</option>";
  }).join(""));
  setHTML("lite-assignment-select", (w ? w.assignments || [] : []).filter(function (a) { return a.workflowStatus === "draft" || a.workflowStatus === "needs_changes"; }).map(function (a) {
    return '<option value="' + esc(a.id) + '">' + esc(a.department) + " (" + esc(a.fromDate) + " – " + esc(a.toDate) + ")</option>";
  }).join(""));
  $("lite-entry-submit").disabled = !can("overtime_record") || !w || !(w.employees || []).length || !(w.assignments || []).length || state.busy;
}
function renderAll() {
  var app = $("lite-app");
  if (!app) return say("لم يتم تحميل هيكل شاشة الأجر الإضافي بشكل صحيح. أعد تحميل الصفحة.", true);
  renderWorkspacePicker(); stats(); renderEmployees(); renderAssignments(); renderEntries(); renderFormOptions();
  app.hidden = false;
}
function loadWorkspace(id) {
  setBusy(true, "جارٍ تحميل بيانات الشركة المحددة…");
  return api("/api/overtime/workspaces/" + encodeURIComponent(id), "GET").then(function (result) {
    state.workspace = result.workspace;
    renderAll();
    say("تم تحميل مساحة العمل. تُحمّل بيانات شركة واحدة فقط.");
  }).finally(function () { setBusy(false); });
}
function loadSummaries() {
  return api("/api/overtime/workspaces/summary", "GET").then(function (result) {
    state.summaries = result.workspaces || [];
    renderWorkspacePicker();
    if (state.summaries.length) return loadWorkspace(state.summaries[0].id);
    if (can("overtime_manage_workspaces")) {
      var fresh = defaultWorkspace("الشركة الرئيسية");
      return api("/api/overtime/workspaces", "POST", { workspace: fresh }).then(function (created) {
        state.summaries = [{ id: created.workspace.id, company: created.workspace.company }];
        state.workspace = created.workspace; renderAll(); say("تم إنشاء مساحة العمل الأولى.");
      });
    }
    throw new Error("لا توجد مساحة عمل بعد. اطلب من مدير النظام إنشاء الشركة ومنحك الصلاحية.");
  });
}
function saveWorkspace(next, success) {
  if (state.busy) return Promise.reject(new Error("هناك عملية أخرى قيد التنفيذ."));
  setBusy(true, "جارٍ حفظ التغييرات والتحقق من صلاحياتك…");
  return api("/api/overtime/workspaces/" + encodeURIComponent(next.id), "PUT", { workspace: next }).then(function (result) {
    if (!result.workspace) throw new Error("لم يرجع الخادم نسخة البيانات المحفوظة.");
    state.workspace = result.workspace;
    renderAll(); say(success || "تم الحفظ بنجاح.");
    return result.workspace;
  }).catch(function (error) {
    if (/تعديل مساحة العمل من مستخدم آخر|تغيرت بيانات الشركة/.test(error.message)) {
      return loadWorkspace(next.id).then(function () { throw new Error("وجدنا تعديلاً أحدث من مستخدم آخر. حدّثت البيانات؛ راجعها ثم أعد إدخال عمليتك."); });
    }
    throw error;
  }).finally(function () { setBusy(false); });
}
function addEmployee(event) {
  event.preventDefault();
  var w = active(), code = $("lite-emp-code").value.trim(), name = $("lite-emp-name").value.trim();
  if (!code || !name) return say("الرقم الوظيفي واسم الموظف مطلوبان.", true);
  if ((w.employees || []).some(function (e) { return e.code.toLowerCase() === code.toLowerCase(); })) return say("الرقم الوظيفي مسجل مسبقاً.", true);
  var next = JSON.parse(JSON.stringify(w));
  next.employees = Array.isArray(next.employees) ? next.employees : [];
  next.employees.push({
    id: uid("emp_"), kind: "official", code: code, name: name,
    job: $("lite-emp-job").value.trim(), department: $("lite-emp-department").value.trim(),
    costCenter: $("lite-emp-cost").value.trim(), salary: Number($("lite-emp-salary").value || 0),
    salaryMissing: Number($("lite-emp-salary").value || 0) <= 0, dailyWage: 0, dailyHours: next.policy.dailyHours,
    currency: next.company.currency || "YER", isActive: true, history: []
  });
  saveWorkspace(next, "تمت إضافة الموظف إلى قاعدة البيانات المشتركة.").then(function () { $("lite-employee-form").reset(); }).catch(function (e) { say(e.message, true); });
}
function addAssignment(event) {
  event.preventDefault();
  var w = active(), title = $("lite-ass-title").value.trim(), from = $("lite-ass-from").value, to = $("lite-ass-to").value;
  var departments = $("lite-ass-departments").value.split(/[،,]/).map(function (x) { return x.trim(); }).filter(Boolean);
  if (!title || !from || !to || from > to || !departments.length) return say("أكمل عنوان التكليف والفترة والإدارات بصورة صحيحة.", true);
  var next = JSON.parse(JSON.stringify(w));
  next.assignments = Array.isArray(next.assignments) ? next.assignments : [];
  next.assignmentGroups = Array.isArray(next.assignmentGroups) ? next.assignmentGroups : [];
  var groupId = uid("grp_"), tabIds = [], number = $("lite-ass-number").value.trim();
  departments.forEach(function (department) {
    var id = uid("asg_"); tabIds.push(id);
    next.assignments.push({ id: id, number: number, department: department, fromDate: from, toDate: to, title: title, description: "", status: "open", createdAt: new Date().toISOString(), createdBy: "مستخدم", workflowStatus: "draft", employeeReviews: [], reviewHistory: [], masterAssignmentId: groupId, masterNumber: number });
  });
  next.assignmentGroups.push({ id: groupId, number: number, title: title, description: "", fromDate: from, toDate: to, departments: departments, tabIds: tabIds, createdAt: new Date().toISOString(), createdBy: "مستخدم", reviewHistory: [], mergedFrom: [] });
  saveWorkspace(next, "تم إنشاء التكليف الرئيسي وتبويبات الإدارات.").then(function () { $("lite-assignment-form").reset(); renderAll(); }).catch(function (e) { say(e.message, true); });
}
function addEntry(event) {
  event.preventDefault();
  var w = active(), employeeId = $("lite-employee-select").value, assignmentId = $("lite-assignment-select").value;
  var emp = (w.employees || []).find(function (e) { return e.id === employeeId; });
  var assignment = (w.assignments || []).find(function (a) { return a.id === assignmentId; });
  var date = $("lite-entry-date").value, start = $("lite-entry-start").value, end = $("lite-entry-end").value;
  if (!emp || !assignment || !date || !start || !end) return say("اختر الموظف والتكليف والتاريخ ووقت البداية والنهاية.", true);
  if (date < assignment.fromDate || date > assignment.toDate) return say("تاريخ العمل خارج فترة التكليف المحددة.", true);
  var entry = {
    id: uid("entry_"), employeeId: emp.id, employeeCode: emp.code, employeeName: emp.name, employeeJob: emp.job,
    employeeKind: emp.kind, employeeDailyWage: emp.dailyWage, department: emp.department, date: date, start: start, end: end,
    breakMinutes: Number($("lite-entry-break").value || 0), regularHours: Number(w.policy.dailyHours || 8),
    type: "ordinary", assignmentId: assignment.id, assignmentNumber: assignment.number, assignmentDepartment: assignment.department,
    originalCostCenter: emp.costCenter || emp.department, assignedCostCenter: emp.costCenter || emp.department,
    note: $("lite-entry-note").value.trim(), specialDay: false
  };
  setBusy(true, "جارٍ حفظ سجل اليوم فقط دون إرسال بقية مساحة العمل…");
  api("/api/overtime/workspaces/" + encodeURIComponent(w.id) + "/assignments/" + encodeURIComponent(assignment.id) + "/entries/batch", "POST", {
    expectedRevision: Number(w.revision || 1), date: date, entries: [entry]
  }).then(function () {
    return loadWorkspace(w.id).then(function () {
      $("lite-entry-form").reset();
      $("lite-entry-date").value = new Date().toISOString().slice(0, 10);
      renderAll();
      say("تم حفظ سجل اليوم واحتساب المدة والمبلغ على الخادم.");
    });
  }).catch(function (e) { say(e.message, true); }).finally(function () { setBusy(false); });
}
function action(path, payload, message) {
  var w = active();
  setBusy(true, "جارٍ تنفيذ الإجراء…");
  return api("/api/overtime/workspaces/" + encodeURIComponent(w.id) + "/" + path, "POST", payload || {}).then(function () {
    return loadWorkspace(w.id).then(function () { say(message); });
  }).catch(function (e) { say(e.message, true); }).finally(function () { setBusy(false); });
}
function reviewAssignment(id) {
  var w = active(), assignment = (w.assignments || []).find(function (a) { return a.id === id; });
  if (!assignment) return;
  var reviews = assignment.employeeReviews || [];
  if (!reviews.length) return say("لا توجد أسماء موظفين مرسلة للمراجعة في هذا التبويب.", true);
  var review = reviews.find(function (item) { return item.status !== "approved"; });
  if (!review) return say("تم اعتماد جميع الموظفين في هذا التبويب.");
  var emp = (w.employees || []).find(function (item) { return item.id === review.employeeId; });
  if (!emp) return;
  var decision = window.prompt("مراجعة الموظف: " + emp.name + "\nاكتب (اعتماد) أو (إعادة) لإرجاعه للتعديل.", "اعتماد");
  if (decision === null) return;
  if (decision.trim() === "اعتماد") return action("assignments/" + encodeURIComponent(id) + "/employees/" + encodeURIComponent(emp.id) + "/review", { decision: "approve" }, "تم اعتماد الموظف.");
  if (decision.trim() === "إعادة") {
    var reason = window.prompt("اكتب ملاحظة توضح التعديل المطلوب:");
    if (!reason || !reason.trim()) return say("ملاحظة الإرجاع إلزامية.", true);
    return action("assignments/" + encodeURIComponent(id) + "/employees/" + encodeURIComponent(emp.id) + "/review", { decision: "return", reason: reason.trim() }, "أعيد الموظف للتعديل.");
  }
  say("لم يتم تنفيذ إجراء. اكتب اعتماد أو إعادة.", true);
}
function bind() {
  $("lite-refresh").addEventListener("click", function () { if (active()) loadWorkspace(active().id).catch(function (e) { say(e.message, true); }); else loadSummaries().catch(function (e) { say(e.message, true); }); });
  $("lite-workspace").addEventListener("change", function (e) { loadWorkspace(e.target.value).catch(function (err) { say(err.message, true); }); });
  $("lite-employee-form").addEventListener("submit", addEmployee);
  $("lite-assignment-form").addEventListener("submit", addAssignment);
  $("lite-entry-form").addEventListener("submit", addEntry);
  document.addEventListener("click", function (event) {
    var submit = event.target.closest("[data-submit-assignment]");
    if (submit) return action("assignments/" + encodeURIComponent(submit.dataset.submitAssignment) + "/submit", {}, "أُرسل تبويب الإدارة للمراجعة.");
    var review = event.target.closest("[data-review-assignment]");
    if (review) return reviewAssignment(review.dataset.reviewAssignment);
    var entry = event.target.closest("[data-submit-entry]");
    if (entry) return action("entries/" + encodeURIComponent(entry.dataset.submitEntry) + "/submit", {}, "أُرسل سجل الساعات للمراجعة.");
  });
}
function start() {
  if (!TG || !TG.getIdToken) return say("تعذّر تهيئة نظام الدخول.", true);
  Promise.all([
    TG.allowedIds(),
    TG.getIdToken().then(function (token) {
      return fetch(baseUrl() + "/api/permissions", { headers: { Authorization: "Bearer " + token }, cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("تعذّر تحميل الصلاحيات."); return r.json(); });
    })
  ]).then(function (results) {
    var allowed = results[0] || [], permissions = results[1] && results[1].overtimePermissions || {};
    state.permissions = permissions; renderAccess();
    if (allowed.indexOf("overtime") < 0) throw new Error("لا تملك صلاحية فتح أداة الأجر الإضافي.");
    if (!can("overtime_view_all")) throw new Error("تحتاج إلى صلاحية عرض بيانات الأجر الإضافي.");
    return loadSummaries();
  }).catch(function (error) { $("lite-access-error").hidden = false; $("lite-access-error").textContent = error.message; say(error.message, true); });
}
bind();
$("lite-entry-date").value = new Date().toISOString().slice(0, 10);
start();
})();