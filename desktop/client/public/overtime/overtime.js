(function () {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const content = $("#ot-content");
  const nav = $("#ot-nav");
  const messageNode = $("#ot-message");
  const roleLabels = {
    department_head: "رئيس القسم",
    admin_affairs: "الشؤون الإدارية",
    auditor: "مراجع الحسابات",
    system_admin: "مدير النظام"
  };
  const statusLabels = {
    draft: "مسودة", pending_admin: "بانتظار الشؤون الإدارية",
    pending_audit: "بانتظار مراجع الحسابات", returned_for_edit: "معادة للتعديل",
    approved_for_print: "معتمدة وجاهزة للصرف", rejected: "مرفوضة", paid: "تم الصرف"
  };
  let actor = null;
  let activeView = "dashboard";
  let selectedBatch = null;
  let batchRows = [];
  let departments = [];
  let employees = [];
  let reportData = null;

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    })[char]);
  }
  function cookie(name) {
    const item = document.cookie.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
    return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
  }
  async function api(path, method = "GET", body = null) {
    const headers = { "accept":"application/json" };
    const options = { method, headers, credentials:"same-origin" };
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
  function showMessage(text, type = "info") {
    messageNode.textContent = text;
    messageNode.className = "ot-message " + type;
    messageNode.hidden = !text;
  }
  function pill(status) {
    const cls = status === "approved_for_print" || status === "paid" ? "good" :
      status === "rejected" ? "bad" : ["pending_admin","pending_audit","returned_for_edit"].includes(status) ? "warn" : "";
    return '<span class="ot-pill '+cls+'">'+escapeHtml(statusLabels[status] || status)+'</span>';
  }
  function button(label, action, id, style = "") {
    return '<button class="ot-button '+style+'" data-action="'+action+'" data-id="'+escapeHtml(id || "")+'">'+escapeHtml(label)+'</button>';
  }
  function field(label, name, type = "text", value = "", extra = "") {
    return '<label class="ot-field">'+escapeHtml(label)+'<input name="'+name+'" type="'+type+'" value="'+escapeHtml(value)+'" '+extra+'></label>';
  }
  function selectField(label, name, options, extra = "") {
    return '<label class="ot-field">'+escapeHtml(label)+'<select name="'+name+'" '+extra+'>'+options+'</select></label>';
  }
  function textareaField(label, name, extra = "") {
    return '<label class="ot-field wide">'+escapeHtml(label)+'<textarea name="'+name+'" '+extra+'></textarea></label>';
  }
  function formData(form) {
    return Object.fromEntries(new FormData(form).entries());
  }
  function option(value,label,selected = false) {
    return '<option value="'+escapeHtml(value)+'" '+(selected?'selected':'')+'>'+escapeHtml(label)+'</option>';
  }

  const navItems = [
    ["dashboard","لوحة المؤشرات",["department_head","admin_affairs","auditor","system_admin"]],
    ["batches","الدفعات والتسجيل",["department_head"]],
    ["review","المراجعة والاعتماد",["admin_affairs","auditor"]],
    ["reports","التقارير النهائية",["department_head","admin_affairs","auditor","system_admin"]],
    ["employees","الموظفون والأقسام",["system_admin"]],
    ["settings","سياسة الأجر",["system_admin"]],
    ["holidays","العطل الرسمية",["system_admin"]],
    ["users","صلاحيات المستخدمين",["system_admin"]],
    ["audit","سجل التدقيق",["auditor","system_admin"]]
  ];

  function renderNav() {
    nav.innerHTML = navItems.filter(item => item[2].includes(actor.role)).map(item =>
      '<button class="'+(activeView===item[0]?'active':'')+'" data-view="'+item[0]+'">'+item[1]+'</button>'
    ).join("");
  }
  async function loadBase() {
    const [dep, emp] = await Promise.all([
      api("/api/v1/overtime/departments"),
      api("/api/v1/overtime/employees")
    ]);
    departments = dep.departments || [];
    employees = emp.employees || [];
  }
  async function loadBatches() {
    const result = await api("/api/v1/overtime/batches");
    batchRows = result.batches || [];
  }
  function metric(label,value,note) {
    return '<article class="ot-metric"><span>'+label+'</span><strong>'+escapeHtml(value)+'</strong><small>'+note+'</small></article>';
  }
  async function renderDashboard() {
    const result = await api("/api/v1/overtime/dashboard");
    const s = result.summary || {};
    content.innerHTML =
      '<section class="ot-card"><div class="ot-card-head"><h2>ملخص العمل الإضافي</h2><span class="ot-pill good">قاعدة بيانات محلية</span></div>'+
      '<div class="ot-grid">'+metric("إجمالي الدفعات",s.batches||0,"دفعات مسجلة")+
      metric("قيد المراجعة",s.pending||0,"بانتظار الاعتماد")+
      metric("معتمدة",s.approved||0,"جاهزة أو مصروفة")+
      metric("تم صرفها",s.paid||0,"دفعات مكتملة")+'</div>'+
      '<p class="muted">إجمالي المبالغ المسجلة: <b>'+escapeHtml(result.amount||"0.00")+'</b></p></section>'+
      '<section class="ot-card"><h2>مسار الاعتماد</h2><p class="muted">رئيس القسم ← الشؤون الإدارية ← مراجع الحسابات ← اعتماد للطباعة والصرف ← إثبات الصرف.</p></section>';
  }
  function renderBatches() {
    const create = actor.role === "department_head" ?
      '<section class="ot-card"><h2>إنشاء دفعة عمل إضافي</h2><form id="batch-form" class="ot-form">'+
      selectField("نوع الفترة","periodType",option("daily","يومي")+option("weekly","أسبوعي")+option("monthly","شهري")+option("custom","فترة مخصصة"))+
      field("من تاريخ","fromDate","date","", "required")+field("إلى تاريخ","toDate","date","", "required")+
      textareaField("الغرض العام للدفعة","purpose")+
      '<div class="ot-actions"><button class="ot-button primary" type="submit">إنشاء الدفعة</button></div></form></section>' : "";
    const table = batchRows.length ? '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>رقم الدفعة</th><th>القسم</th><th>الفترة</th><th>الحركات</th><th>الإجمالي</th><th>الحالة</th><th></th></tr></thead><tbody>'+
      batchRows.map(row=>'<tr><td>#'+escapeHtml(row.batch_no)+'</td><td>'+escapeHtml(row.department_name)+'</td><td>'+escapeHtml(row.from_date).slice(0,10)+' – '+escapeHtml(row.to_date).slice(0,10)+'</td><td>'+escapeHtml(row.shift_count)+'</td><td>'+escapeHtml(row.total_amount||"0.00")+'</td><td>'+pill(row.status)+'</td><td>'+button("فتح","open-batch",row.batch_id,"small")+'</td></tr>').join("")+
      '</tbody></table></div>' : '<div class="ot-empty">لا توجد دفعات مسجلة.</div>';
    content.innerHTML = create + '<section class="ot-card"><div class="ot-card-head"><h2>الدفعات</h2><button class="ot-button" data-action="refresh-batches">تحديث</button></div>'+table+'</section>';
  }
  async function renderBatchDetail(id) {
    const result = await api("/api/v1/overtime/batches/"+encodeURIComponent(id));
    selectedBatch = result.batch;
    const batch = result.batch;
    const shifts = result.shifts || [];
    const employeesOptions = employees.map(e=>option(e.employee_id,e.employee_no+" · "+e.full_name)).join("");
    const add = actor.role === "department_head" && ["draft","returned_for_edit"].includes(batch.status) ?
      '<section class="ot-card"><h2>تسجيل وردية جديدة</h2><form id="shift-form" class="ot-form">'+
      selectField("الموظف","employeeId",employeesOptions,"required")+
      field("بداية العمل","startLocal","datetime-local","", "required")+
      field("نهاية العمل","endLocal","datetime-local","", "required")+
      textareaField("الغرض المحدد من الإضافي","purpose","required")+
      textareaField("ملاحظات","notes")+
      '<input type="hidden" name="batchId" value="'+escapeHtml(batch.batch_id)+'">'+
      '<div class="ot-actions"><button class="ot-button primary" type="submit">حفظ الوردية وحسابها</button></div></form>'+
      '<p class="ot-note">تُقسم الورديات العابرة لمنتصف الليل آلياً، ويُطبق معامل اليوم على كل جزء. لا يمكن تسجيل وردية متداخلة لموظف سبق حجز وقته.</p></section>' : "";
    const shiftRows = shifts.map(s=>'<tr><td>'+escapeHtml(s.employee_no)+' · '+escapeHtml(s.full_name)+'</td><td>'+escapeHtml(s.started_at)+'</td><td>'+escapeHtml(s.ended_at)+'</td><td>'+escapeHtml(s.purpose)+'</td><td>'+escapeHtml(s.raw_hours)+'</td><td>'+escapeHtml(s.equivalent_hours)+'</td><td>'+escapeHtml(s.amount)+'</td></tr>').join("");
    const submit = actor.role === "department_head" && ["draft","returned_for_edit"].includes(batch.status) ?
      button("ترحيل للشؤون الإدارية","submit-batch",batch.batch_id,"primary") : "";
    content.innerHTML = '<section class="ot-card"><div class="ot-card-head"><div><h2>الدفعة رقم #'+escapeHtml(batch.batch_no)+'</h2><p class="muted">'+escapeHtml(batch.department_name)+' · '+escapeHtml(String(batch.from_date).slice(0,10))+' إلى '+escapeHtml(String(batch.to_date).slice(0,10))+'</p></div>'+pill(batch.status)+'</div>'+
      '<div class="ot-actions">'+button("رجوع للدفعات","back-batches","")+' '+button("عرض التقرير","open-report",batch.batch_id) +' '+submit+'</div></section>'+add+
      '<section class="ot-card"><h2>تفاصيل الورديات المسجلة</h2>'+(shiftRows?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الموظف</th><th>البداية</th><th>النهاية</th><th>الغرض</th><th>فعلي</th><th>معادل</th><th>المبلغ</th></tr></thead><tbody>'+shiftRows+'</tbody></table></div>':'<div class="ot-empty">لم تسجل ورديات في هذه الدفعة.</div>')+'</section>';
  }
  
  async function renderReports() {
    await loadBatches();
    const rows = batchRows.map(b=>'<tr><td>#'+escapeHtml(b.batch_no)+'</td><td>'+escapeHtml(b.department_name)+'</td><td>'+escapeHtml(String(b.from_date).slice(0,10))+' – '+escapeHtml(String(b.to_date).slice(0,10))+'</td><td>'+escapeHtml(b.shift_count)+'</td><td>'+escapeHtml(b.total_amount||"0.00")+'</td><td>'+pill(b.status)+'</td><td>'+button("عرض التقرير","open-report",b.batch_id,"small")+'</td></tr>').join("");
    content.innerHTML = '<section class="ot-card"><div class="ot-card-head"><h2>التقارير النهائية</h2><button class="ot-button" data-action="refresh-reports">تحديث</button></div>'+
      (rows?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الدفعة</th><th>القسم</th><th>الفترة</th><th>الحركات</th><th>المبلغ</th><th>الحالة</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="ot-empty">لا توجد تقارير مسجلة.</div>')+'</section>';
  }

async function renderReview() {
    await loadBatches();
    const wanted = actor.role === "admin_affairs" ? "pending_admin" : "pending_audit";
    const rows = batchRows.filter(b => b.status === wanted || (actor.role === "auditor" && b.status === "approved_for_print"));
    const body = rows.map(b=>'<tr><td>#'+escapeHtml(b.batch_no)+'</td><td>'+escapeHtml(b.department_name)+'</td><td>'+escapeHtml(String(b.from_date).slice(0,10))+' – '+escapeHtml(String(b.to_date).slice(0,10))+'</td><td>'+escapeHtml(b.shift_count)+'</td><td>'+escapeHtml(b.total_amount)+'</td><td>'+pill(b.status)+'</td><td>'+(b.status === "approved_for_print" ? button("تسجيل الصرف","pay-batch",b.batch_id,"small primary") : button("التفاصيل","review-detail",b.batch_id,"small"))+'</td></tr>').join("");
    content.innerHTML = '<section class="ot-card"><div class="ot-card-head"><h2>الدفعات المطلوبة للمراجعة</h2><button class="ot-button" data-action="refresh-review">تحديث</button></div>'+
      (body?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الدفعة</th><th>القسم</th><th>الفترة</th><th>الحركات</th><th>المبلغ</th><th>الحالة</th><th></th></tr></thead><tbody>'+body+'</tbody></table></div>':'<div class="ot-empty">لا توجد دفعات في مرحلة المراجعة الحالية.</div>')+'</section>';
  }
  async function renderReviewDetail(id) {
    const result = await api("/api/v1/overtime/batches/"+encodeURIComponent(id));
    selectedBatch = result.batch;
    const shiftRows = (result.shifts||[]).map(s=>'<tr><td>'+escapeHtml(s.employee_no)+' · '+escapeHtml(s.full_name)+'</td><td>'+escapeHtml(s.started_at)+' — '+escapeHtml(s.ended_at)+'</td><td>'+escapeHtml(s.purpose)+'</td><td>'+escapeHtml(s.raw_hours)+'</td><td>'+escapeHtml(s.equivalent_hours)+'</td><td>'+escapeHtml(s.amount)+'</td><td>'+escapeHtml(s.override_reason||"—")+'</td></tr>').join("");
    const canOverride = actor.role === "admin_affairs" && selectedBatch.status === "pending_admin";
    content.innerHTML = '<section class="ot-card"><div class="ot-card-head"><div><h2>مراجعة الدفعة #'+escapeHtml(selectedBatch.batch_no)+'</h2><p class="muted">'+escapeHtml(selectedBatch.department_name)+'</p></div>'+pill(selectedBatch.status)+'</div>'+
      '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الموظف</th><th>الوردية</th><th>الغرض</th><th>فعلي</th><th>معادل</th><th>المبلغ</th><th>تجاوز المعامل</th></tr></thead><tbody>'+shiftRows+'</tbody></table></div>'+
      (canOverride?'<div class="ot-actions">'+button("تجاوز معامل حركة","override-shift",result.shifts?.[0]?.shift_id||"")+'</div>':"")+
      '<div class="ot-actions">'+button("عرض التقرير","open-report",id)+
      button("اعتماد","approve-batch",id,"primary")+
      button("إرجاع للتعديل","return-batch",id)+
      button("رفض نهائي","reject-batch",id,"danger")+
      button("رجوع","review","")+'</div></section>';
  }
  async function renderEmployees() {
    await loadBase();
    const deptOptions = departments.map(d=>option(d.department_id,d.name)).join("");
    content.innerHTML = '<section class="ot-card"><h2>إضافة قسم</h2><form id="department-form" class="ot-form">'+
      field("رمز القسم","code","text","","required")+field("اسم القسم","name","text","","required")+
      '<div class="ot-actions"><button class="ot-button primary" type="submit">إضافة القسم</button></div></form></section>'+
      '<section class="ot-card"><h2>إضافة موظف</h2><form id="employee-form" class="ot-form">'+
      field("الرقم الوظيفي","employeeNo","text","","required")+field("اسم الموظف","fullName","text","","required")+
      field("المسمى الوظيفي","jobTitle")+selectField("القسم","departmentId",deptOptions,"required")+
      field("مركز التكلفة","costCenter")+field("أجر الساعة","hourlyRate","number","0","min=0 step=0.0001 required")+
      field("العملة","currencyCode","text","YER","maxlength=3")+
      '<div class="ot-actions"><button class="ot-button primary" type="submit">حفظ الموظف</button></div></form></section>'+
      '<section class="ot-card"><h2>دليل الموظفين</h2><div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الرقم</th><th>الاسم</th><th>المسمى</th><th>القسم</th><th>مركز التكلفة</th><th>أجر الساعة</th></tr></thead><tbody>'+
      employees.map(e=>'<tr><td>'+escapeHtml(e.employee_no)+'</td><td>'+escapeHtml(e.full_name)+'</td><td>'+escapeHtml(e.job_title)+'</td><td>'+escapeHtml(e.department_name)+'</td><td>'+escapeHtml(e.cost_center)+'</td><td>'+escapeHtml(e.hourly_rate)+' '+escapeHtml(e.currency_code)+'</td></tr>').join("")+
      '</tbody></table></div></section>';
  }
  async function renderSettings() {
    const result = await api("/api/v1/overtime/settings");
    const profile = result.profile || {};
    const latest = result.settings?.[0] || {};
    content.innerHTML = '<section class="ot-card"><h2>هوية الشركة والتوقيت</h2><p class="ot-note">المنطقة الزمنية تضبط تقسيم الورديات عند منتصف الليل. تغيير هوية الشركة لا يغير لقطات الحركات السابقة.</p>'+
      '<form id="profile-form" class="ot-form">'+
      field("اسم الشركة","companyName","text",profile.company_name||"الشركة","required")+
      field("العملة الافتراضية","currencyCode","text",profile.currency_code||"YER","maxlength=3 required")+
      field("المنطقة الزمنية","timeZone","text",profile.time_zone||"Asia/Aden","required")+
      '<div class="ot-actions"><button class="ot-button primary" type="submit">حفظ هوية الشركة</button></div></form>'+
      '<div class="ot-grid">'+metric("الشركة",profile.company_name||"—","الاسم المحلي")+
      metric("العملة",profile.currency_code||"YER","عملة افتراضية")+
      metric("المنطقة الزمنية",profile.time_zone||"Asia/Aden","توقيت الخادم")+
      metric("إصدار السياسة",latest.version_no||"—","آخر إصدار")+'</div></section>'+
      '<section class="ot-card"><h2>إصدار سياسة معاملات جديد</h2><form id="settings-form" class="ot-form">'+
      '<div class="ot-grid">'+metric("الشركة",profile.company_name||"—","الاسم المحلي")+
      metric("العملة",profile.currency_code||"YER","عملة افتراضية")+
      metric("المنطقة الزمنية",profile.time_zone||"Asia/Aden","توقيت الخادم")+
      metric("إصدار السياسة",latest.version_no||"—","آخر إصدار")+'</div></section>'+
      '<section class="ot-card"><h2>إصدار سياسة معاملات جديد</h2><form id="settings-form" class="ot-form">'+
      field("تاريخ السريان","effectiveFrom","date","","required")+
      field("معامل الأيام العادية","regularMultiplier","number",latest.regular_multiplier||"1.50","min=1 max=5 step=0.01 required")+
      field("معامل الجمعة","fridayMultiplier","number",latest.friday_multiplier||"2.00","min=1 max=5 step=0.01 required")+
      field("معامل الأعياد","holidayMultiplier","number",latest.holiday_multiplier||"2.00","min=1 max=5 step=0.01 required")+
      textareaField("سبب إصدار السياسة","reason","required")+
      '<div class="ot-actions"><button class="ot-button primary" type="submit">حفظ إصدار جديد</button></div></form></section>'+
      '<section class="ot-card"><h2>تاريخ سياسات الأجر</h2><div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الإصدار</th><th>السريان</th><th>عادي</th><th>جمعة</th><th>عيد</th><th>السبب</th></tr></thead><tbody>'+
      (result.settings||[]).map(s=>'<tr><td>'+escapeHtml(s.version_no)+'</td><td>'+escapeHtml(String(s.effective_from).slice(0,10))+'</td><td>'+escapeHtml(s.regular_multiplier)+'</td><td>'+escapeHtml(s.friday_multiplier)+'</td><td>'+escapeHtml(s.holiday_multiplier)+'</td><td>'+escapeHtml(s.reason)+'</td></tr>').join("")+
      '</tbody></table></div></section>';
  }
  async function renderHolidays() {
    const [result, dep] = await Promise.all([api("/api/v1/overtime/holidays"),api("/api/v1/overtime/departments")]);
    departments = dep.departments || [];
    const options = option("","جميع الأقسام") + departments.map(d=>option(d.department_id,d.name)).join("");
    content.innerHTML = '<section class="ot-card"><h2>إضافة عطلة رسمية</h2><form id="holiday-form" class="ot-form">'+
      field("اسم العطلة","name","text","","required")+field("من تاريخ","startDate","date","","required")+
      field("إلى تاريخ","endDate","date","","required")+selectField("نطاق العطلة","departmentId",options)+
      textareaField("ملاحظات","notes")+
      '<div class="ot-actions"><button class="ot-button primary" type="submit">حفظ العطلة</button></div></form></section>'+
      '<section class="ot-card"><h2>العطل المسجلة</h2><div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>العطلة</th><th>من</th><th>إلى</th><th>النطاق</th><th>الحالة</th></tr></thead><tbody>'+
      (result.holidays||[]).map(h=>'<tr><td>'+escapeHtml(h.name)+'</td><td>'+escapeHtml(String(h.start_date).slice(0,10))+'</td><td>'+escapeHtml(String(h.end_date).slice(0,10))+'</td><td>'+escapeHtml((departments.find(d=>d.department_id===h.department_id)||{}).name||"كل الأقسام")+'</td><td>'+ (h.is_active?"فعالة":"موقوفة")+'</td></tr>').join("")+
      '</tbody></table></div></section>';
  }
  async function renderUsers() {
    const [result, dep] = await Promise.all([api("/api/v1/overtime/users"),api("/api/v1/overtime/departments")]);
    departments = dep.departments || [];
    const users = result.users || [];
    const userOptions = users.map(u=>option(u.user_id,u.display_name+" ("+u.username+")")).join("");
    const deptOptions = option("","اختر القسم") + departments.map(d=>option(d.department_id,d.name)).join("");
    content.innerHTML = '<section class="ot-card"><h2>تعيين صلاحية الأجر الإضافي</h2><p class="ot-note">تستخدم الوحدة حسابات مركز الأدوات المحلية، لكن لها أدوار مستقلة. لكل مستخدم دور واحد في هذه الوحدة.</p>'+
      '<form id="role-form" class="ot-form">'+selectField("حساب مركز الأدوات","userId",userOptions,"required")+
      selectField("الدور","role",option("department_head","رئيس القسم")+option("admin_affairs","الشؤون الإدارية")+option("auditor","مراجع الحسابات")+option("system_admin","مدير النظام"),"required")+
      selectField("القسم (لرئيس القسم فقط)","departmentId",deptOptions)+
      '<div class="ot-actions"><button class="ot-button primary" type="submit">حفظ الصلاحية</button></div></form></section>'+
      '<section class="ot-card"><h2>مصفوفة الصلاحيات</h2><div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>المستخدم</th><th>اسم الدخول</th><th>الدور</th><th>القسم</th><th>الحالة</th></tr></thead><tbody>'+
      users.map(u=>'<tr><td>'+escapeHtml(u.display_name)+'</td><td>'+escapeHtml(u.username)+'</td><td>'+escapeHtml(roleLabels[u.role]||"غير معيّن")+'</td><td>'+escapeHtml((departments.find(d=>d.department_id===u.department_id)||{}).name||"—")+'</td><td>'+ (u.is_active?"فعال":"غير معيّن")+'</td></tr>').join("")+
      '</tbody></table></div></section>';
  }
  async function renderAudit() {
    const result = await api("/api/v1/overtime/audit");
    const rows = (result.logs||[]).map(l=>'<tr><td>'+escapeHtml(l.created_at)+'</td><td>'+escapeHtml(l.actor_name||"")+'</td><td>'+escapeHtml(roleLabels[l.actor_role]||l.actor_role)+'</td><td>'+escapeHtml(l.action)+'</td><td>'+escapeHtml(l.reason||"—")+'</td><td><details><summary>عرض</summary><pre>'+escapeHtml(JSON.stringify({old:l.old_value,new:l.new_value},null,2))+'</pre></details></td></tr>').join("");
    content.innerHTML = '<section class="ot-card"><h2>سجل تدقيق غير قابل للتعديل</h2>'+(rows?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>التاريخ</th><th>المستخدم</th><th>الدور</th><th>الإجراء</th><th>السبب</th><th>التغييرات</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="ot-empty">لا توجد عمليات مسجلة.</div>')+'</section>';
  }
  async function renderReport(id) {
    const data = await api("/api/v1/overtime/batches/"+encodeURIComponent(id)+"/report");
    reportData = data;
    const days = data.days || [];
    const rows = (data.employees||[]).map(p=>'<tr><td>'+escapeHtml(p.fullName)+'</td><td>'+escapeHtml(p.employeeNo)+'</td>'+
      days.map(d=>'<td>'+(p.cells[d]?escapeHtml(p.cells[d].rawHours)+" س":"—")+'</td>').join("")+
      '<td>'+escapeHtml(p.rawHours)+'</td><td>'+escapeHtml(p.equivalentHours)+'</td><td>'+escapeHtml(p.amount)+'</td><td>'+escapeHtml(p.purposes.join("؛ "))+'</td></tr>').join("");
    const headings = days.map(d=>'<th>'+escapeHtml(d)+'</th>').join("");
    content.innerHTML = '<section class="ot-card"><div class="ot-actions">'+button("رجوع","back-batches","")+button("طباعة A4","print-report","","primary")+button("تنزيل Excel","export-report","")+'</div>'+
      '<div class="ot-report-head"><h2>'+escapeHtml(data.batch.companyName)+'</h2><h3>كشف العمل الإضافي — الدفعة رقم '+escapeHtml(data.batch.batchNo)+'</h3><p>'+escapeHtml(data.batch.departmentName)+' · '+escapeHtml(data.batch.fromDate)+' إلى '+escapeHtml(data.batch.toDate)+'</p></div>'+
      '<p class="ot-note">يعرض التقرير الساعات الفعلية والمعادلة والمبلغ المستحق والغرض من العمل الإضافي لكل موظف. التقرير للطباعة الأفقية A4.</p>'+
      '<div class="ot-table-wrap"><table class="ot-table ot-matrix"><thead><tr><th>الموظف</th><th>الرقم</th>'+headings+'<th>فعلي</th><th>معادل</th><th>المستحق</th><th>الغرض</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
      '<div class="ot-signatures"><div>رئيس القسم<br><br>الاسم والتوقيع</div><div>الشؤون الإدارية<br><br>الاسم والتوقيع</div><div>مراجع الحسابات<br><br>الاسم والتوقيع</div></div></section>';
  }
  async function showView(view) {
    activeView = view;
    renderNav();
    showMessage("");
    try {
      if (view === "dashboard") await renderDashboard();
      else if (view === "batches") { await loadBase(); await loadBatches(); renderBatches(); }
      else if (view === "review") await renderReview();
      else if (view === "reports") await renderReports();
      else if (view === "employees") await renderEmployees();
      else if (view === "settings") await renderSettings();
      else if (view === "holidays") await renderHolidays();
      else if (view === "users") await renderUsers();
      else if (view === "audit") await renderAudit();
    } catch (error) {
      content.innerHTML = '<div class="ot-alert">'+escapeHtml(error.message)+'</div>';
    }
  }
  async function submitForm(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    const data = formData(form);
    try {
      if (form.id === "batch-form") {
        const result = await api("/api/v1/overtime/batches","POST",data);
        await loadBatches(); await showView("batches");
        showMessage("تم إنشاء الدفعة رقم "+result.batch.batch_no+".","success");
      } else if (form.id === "shift-form") {
        const id = data.batchId;
        const result = await api("/api/v1/overtime/batches/"+encodeURIComponent(id)+"/shifts","POST",data);
        await loadBase(); await renderBatchDetail(id);
        showMessage("تم حفظ الوردية: "+result.shift.totals.rawHours+" ساعة فعلية، "+result.shift.totals.equivalentHours+" ساعة معادلة، بمبلغ "+result.shift.totals.amount+".","success");
      } else if (form.id === "department-form") {
        await api("/api/v1/overtime/departments","POST",data);
        await renderEmployees(); showMessage("تمت إضافة القسم.","success");
      } else if (form.id === "employee-form") {
        await api("/api/v1/overtime/employees","POST",data);
        await renderEmployees(); showMessage("تم حفظ الموظف.","success");
      } else if (form.id === "profile-form") {
        await api("/api/v1/overtime/profile","POST",data);
        await renderSettings(); showMessage("تم حفظ هوية الشركة والمنطقة الزمنية.","success");
      } else if (form.id === "settings-form") {
        await api("/api/v1/overtime/settings","POST",data);
        await renderSettings(); showMessage("تم حفظ إصدار جديد لسياسة الأجر.","success");
      } else if (form.id === "holiday-form") {
        await api("/api/v1/overtime/holidays","POST",data);
        await renderHolidays(); showMessage("تمت إضافة العطلة.","success");
      } else if (form.id === "role-form") {
        await api("/api/v1/overtime/users","POST",data);
        await renderUsers(); showMessage("تم تحديث صلاحية المستخدم.","success");
      }
    } catch (error) {
      let text = error.message;
      if (error.conflict) text += " · الدفعة المتعارضة #" + (error.conflict.batch_no || "?");
      showMessage(text,"error");
    }
  }
  async function handleAction(action,id) {
    if (action === "refresh-batches" || action === "refresh-review" || action === "refresh-reports") { await showView(action === "refresh-review" ? "review" : action === "refresh-reports" ? "reports" : "batches"); return; }
    if (action === "open-batch") { await renderBatchDetail(id); return; }
    if (action === "review-detail") { await renderReviewDetail(id); return; }
    if (action === "back-batches") { await showView(["reports","batches","review"].includes(activeView) ? activeView : (actor.role === "department_head" ? "batches" : "review")); return; }
    if (action === "review") { await showView("review"); return; }
    if (action === "submit-batch") {
      if (!confirm("ترحيل الدفعة للشؤون الإدارية وقفلها عن رئيس القسم؟")) return;
      await api("/api/v1/overtime/batches/"+encodeURIComponent(id)+"/submit","POST",{});
      await showView("batches"); showMessage("تم ترحيل الدفعة وقفلها عن التعديل.","success"); return;
    }
    if (action === "approve-batch" || action === "return-batch" || action === "reject-batch") {
      const selectedAction = action === "approve-batch" ? "approve" : action === "return-batch" ? "return" : "reject";
      let reason = "";
      if (selectedAction !== "approve") {
        reason = prompt(selectedAction === "return" ? "سبب الإرجاع (إلزامي):" : "سبب الرفض النهائي (إلزامي):") || "";
        if (!reason.trim()) return;
      }
      await api("/api/v1/overtime/batches/"+encodeURIComponent(id)+"/review","POST",{action:selectedAction,reason});
      await showView("review"); showMessage("تم تسجيل الإجراء.","success"); return;
    }
    if (action === "override-shift") {
      const shiftId = id;
      const factor = prompt("معامل التجاوز (من 1 إلى 5):","2.00");
      if (factor === null) return;
      const reason = prompt("سبب تجاوز المعامل (إلزامي):") || "";
      if (!reason.trim()) return;
      await api("/api/v1/overtime/shifts/"+encodeURIComponent(shiftId)+"/override","POST",{multiplier:factor,reason});
      await renderReviewDetail(selectedBatch.batch_id); showMessage("تم توثيق تجاوز المعامل.","success"); return;
    }
    if (action === "open-report") { await renderReport(id); return; }
    if (action === "print-report") { window.print(); return; }
    if (action === "export-report") {
      if (!reportData) return;
      const response = await fetch("/api/v1/overtime/batches/"+encodeURIComponent(reportData.batch.batchId)+"/report.xlsx", {
        method:"GET", credentials:"same-origin",
        headers:{"accept":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
      });
      if (!response.ok) {
        const detail = await response.json().catch(()=>({}));
        throw new Error(detail.message || "تعذر إنشاء ملف Excel.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href=url; a.download="overtime-report-"+reportData.batch.batchNo+".xlsx";
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url); return;
    }
    if (action === "pay-batch") {
      const reference = prompt("رقم سند الصرف:");
      if (!reference) return;
      await api("/api/v1/overtime/batches/"+encodeURIComponent(id)+"/payment","POST",{reference});
      await showView("review"); showMessage("تم تسجيل الصرف.","success");
    }
  }

  nav.addEventListener("click", event => {
    const item = event.target.closest("[data-view]");
    if (item) showView(item.dataset.view);
  });
  content.addEventListener("submit", submitForm);
  content.addEventListener("click", async event => {
    const item = event.target.closest("[data-action]");
    if (!item) return;
    item.disabled = true;
    try { await handleAction(item.dataset.action,item.dataset.id||""); }
    catch (error) { showMessage(error.message,"error"); }
    finally { item.disabled = false; }
  });

  async function start() {
    try {
      const result = await api("/api/v1/overtime/me");
      actor = { ...result.user, role: result.role, departmentId: result.departmentId };
      $("#ot-user-label").textContent = result.user.displayName || result.user.username || "";
      $("#ot-role-line").textContent = "الدور الحالي: " + (roleLabels[actor.role] || actor.role);
      renderNav();
      await showView("dashboard");
    } catch (error) {
      content.innerHTML = '<div class="ot-alert">'+escapeHtml(error.message)+
        '<br><a href="/desktop/index.html">العودة إلى مركز الأدوات وتسجيل الدخول</a></div>';
    }
  }
  start();
})();