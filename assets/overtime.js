(function () {
'use strict';
var $ = function (selector) { return document.querySelector(selector); };
var root = $('#ot-view');
var Model = window.OTModel;
if (!root || !Model) return;
var state = Model.defaults();
var view = 'dashboard';
var selectedAssignment = '';
var selectedDate = '';
var selectedDepartment = '';
var isExported = false;
function id() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'ot-' + Date.now() + '-' + Math.random().toString(36).slice(2); }
function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]); }); }
function fmt(value) { return Number(value || 0).toLocaleString('ar-YE', {minimumFractionDigits:0, maximumFractionDigits:2}); }
function notice(message, kind) {
  var node = document.createElement('div'); node.className = kind === 'error' ? 'ot-alert' : 'ot-success';
  node.setAttribute('role','status'); node.textContent = message; root.prepend(node);
  window.setTimeout(function () { if (node.parentNode) node.remove(); }, 6500);
}
function log(action, detail) { state.audit.unshift({id:id(),at:new Date().toISOString(),action:action,detail:String(detail || '')}); state.audit=state.audit.slice(0,5000); isExported=false; }
function panel(title, body, extra) { return '<section class="ot-panel '+(extra || '')+'"><h2>'+title+'</h2>'+body+'</section>'; }
function field(label, name, type, value, extra) { return '<div class="ot-field"><label for="'+name+'">'+label+'</label><input id="'+name+'" name="'+name+'" type="'+(type || 'text')+'" value="'+esc(value == null ? '' : value)+'" '+(extra || '')+'></div>'; }
function button(label, action, cls) { return '<button type="button" class="ot-btn '+(cls || 'primary')+'" data-action="'+esc(action)+'">'+label+'</button>'; }
function assignment() { return state.assignments.find(function (x) { return x.id === selectedAssignment; }) || state.assignments[0] || null; }
function employee(employeeId) { return state.employees.find(function (x) { return x.id === employeeId; }) || null; }
function assignedEmployees(department) { return state.employees.filter(function (x) { return x.department === department && x.active !== false; }); }
function sumHours(entries) { return entries.reduce(function (sum, entry) { return sum + Number(entry.hours || 0); }, 0); }
function amount(entry) { return Model.calculateAmount(entry, employee(entry.employeeId) || entry, state.policy); }
function statusLabel(status) { return ({pending_hours:'بانتظار اعتماد الساعات',pending_payroll:'بانتظار اعتماد المستحقات',approved:'معتمد',returned:'معاد للتعديل'})[status] || 'غير محدد'; }
function dateIsInAssignment(day, item) { return !!(item && day >= item.from && day <= item.to); }
function dashboard() {
  var pendingHours=state.entries.filter(function(x){return x.status==='pending_hours';}).length;
  var pendingPay=state.entries.filter(function(x){return x.status==='pending_payroll';}).length;
  var approved=state.entries.filter(function(x){return x.status==='approved';});
  var total=approved.reduce(function(sum,x){return sum+amount(x);},0);
  return '<div class="ot-memory-warning"><strong>نمط العمل المحلي:</strong> لا تُرسل البيانات إلى قاعدة بيانات ولا تحفظ تلقائياً على الخادم. صدّر نسخة Excel قبل إغلاق الصفحة أو تبديل الجهاز.</div>'+
    '<div class="ot-grid"><div class="ot-stat">التكليفات<strong>'+state.assignments.length+'</strong></div><div class="ot-stat">الموظفون<strong>'+state.employees.length+'</strong></div><div class="ot-stat">سجلات الساعات<strong>'+state.entries.length+'</strong></div><div class="ot-stat">المستحقات المعتمدة<strong>'+fmt(total)+' '+esc(state.identity.currency)+'</strong></div></div>'+
    '<div class="ot-grid ot-grid-compact"><div class="ot-stat">اعتماد الساعات<strong>'+pendingHours+'</strong></div><div class="ot-stat">اعتماد المستحقات<strong>'+pendingPay+'</strong></div><div class="ot-stat">سجلات معتمدة<strong>'+approved.length+'</strong></div><div class="ot-stat">أجر الساعة الأساسي<strong>'+fmt(state.policy.hourlyRate)+'</strong></div></div>'+
    panel('مسار العمل','<div class="ot-workflow"><div><b>١</b><strong>إعداد الشركة والسياسة</strong><small>هوية المنشأة والفترة ومعاملات الحساب</small></div><div><b>٢</b><strong>إنشاء التكليف</strong><small>الفترة والإدارات المكلفة</small></div><div><b>٣</b><strong>تسجيل ساعات الموظفين</strong><small>اليوم والوردية والساعات الليلية</small></div><div><b>٤</b><strong>المراجعة والاعتماد</strong><small>اعتماد الساعات ثم المستحقات</small></div><div><b>٥</b><strong>التصدير والطباعة</strong><small>كشوف Excel ونسخة الاستعادة</small></div></div>')+
    panel('أحدث التكليفات',state.assignments.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>رقم التكليف</th><th>التكليف</th><th>الفترة</th><th>الإدارات</th><th></th></tr></thead><tbody>'+state.assignments.slice(-6).reverse().map(function(x){return '<tr><td>'+esc(x.number)+'</td><td>'+esc(x.title)+'</td><td>'+esc(x.from)+' — '+esc(x.to)+'</td><td>'+x.departments.length+'</td><td>'+button('فتح','open:'+x.id,'secondary')+'</td></tr>';}).join('')+'</tbody></table></div>':'<div class="ot-empty">لا توجد تكليفات. ابدأ بإنشاء تكليف رئيسي.</div>');
}
function assignments() {
  var checks=state.departments.map(function(d){return '<label><input type="checkbox" name="departments" value="'+esc(d)+'"> '+esc(d)+'</label>';}).join('');
  return panel('إنشاء تكليف رئيسي','<form id="ot-assignment" class="ot-form">'+
    field('رقم التكليف','a-number','text','','required')+field('عنوان التكليف','a-title','text','','required')+field('مركز التكلفة العام (اختياري)','a-cost')+
    field('من تاريخ','a-from','date','','required')+field('إلى تاريخ','a-to','date','','required')+field('وصف / سبب التكليف','a-reason')+
    '<div class="ot-field ot-wide"><label>الإدارات المكلفة</label><div class="ot-checks">'+checks+'</div></div><div class="ot-actions ot-wide"><button class="ot-btn primary" type="submit">إنشاء التكليف</button></div></form>')+
    panel('التكليفات المسجلة',state.assignments.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>التسلسل</th><th>رقم التكليف</th><th>العنوان</th><th>الفترة</th><th>الإدارات</th><th>إجراء</th></tr></thead><tbody>'+
    state.assignments.map(function(x,i){return '<tr><td>'+(i+1)+'</td><td>'+esc(x.number)+'</td><td>'+esc(x.title)+'</td><td>'+esc(x.from)+' — '+esc(x.to)+'</td><td>'+x.departments.map(esc).join('، ')+'</td><td>'+button('فتح','open:'+x.id,'secondary')+'</td></tr>';}).join('')+
    '</tbody></table></div>':'<div class="ot-empty">لا توجد تكليفات مسجلة بعد.</div>');
}
function employees() {
  var departments=state.departments.map(function(d){return '<option value="'+esc(d)+'">'+esc(d)+'</option>';}).join('');
  var rows=state.employees.map(function(e,i){return '<tr><td>'+(i+1)+'</td><td>'+esc(e.number||'بدون رقم')+'</td><td>'+esc(e.name)+'</td><td>'+esc(e.job||'—')+'</td><td>'+esc(e.department)+'</td><td>'+esc(e.costCenter||'—')+'</td><td>'+(e.dailyWage>0?fmt(e.dailyWage)+' يومي':'أجر الساعة العام')+'</td><td>'+button('حذف','delete-employee:'+e.id,'danger')+'</td></tr>';}).join('');
  return panel('إضافة موظف أو عامل يومية','<form id="ot-employee" class="ot-form">'+
    '<div class="ot-field"><label for="e-type">نوع العامل</label><select id="e-type"><option value="regular">موظف برقم وظيفي</option><option value="daily">عامل بدون رقم وظيفي (أجر يومي)</option></select></div>'+
    field('الرقم الوظيفي','e-number','text','','placeholder="يُترك فارغاً لعامل اليومية"')+field('اسم الموظف','e-name','text','','required')+
    field('المسمى الوظيفي','e-job')+'<div class="ot-field"><label for="e-dept">الإدارة</label><select id="e-dept">'+departments+'</select></div>'+
    field('مركز التكلفة','e-cost')+field('الأجر اليومي (لعامل اليومية)','e-daily-wage','number','','min="0" step="0.01"')+
    field('أجر الساعة الخاص (اختياري)','e-hourly-rate','number','','min="0" step="0.01"')+
    '<div class="ot-actions ot-wide"><button class="ot-btn primary" type="submit">إضافة الموظف</button></div></form>')+
    panel('دليل الموظفين',rows?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>التسلسل</th><th>الرقم الوظيفي</th><th>اسم الموظف</th><th>المسمى الوظيفي</th><th>الإدارة</th><th>مركز التكلفة</th><th>أساس الأجر</th><th>إجراء</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="ot-empty">أضف الموظفين أولاً حتى يظهروا في التسجيل اليومي.</div>');
}
function daily() {
  var a=assignment();
  if(!a)return panel('التسجيل اليومي','<div class="ot-empty">أنشئ تكليفاً رئيسياً أولاً.</div>');
  if(!selectedDate||!dateIsInAssignment(selectedDate,a))selectedDate=a.from;
  if(!selectedDepartment||a.departments.indexOf(selectedDepartment)<0)selectedDepartment=a.departments[0]||'';
  var staff=assignedEmployees(selectedDepartment);
  var entries=state.entries.filter(function(e){return e.assignmentId===a.id&&e.date===selectedDate&&e.department===selectedDepartment;});
  var deptTabs=a.departments.map(function(d){return '<button type="button" class="ot-dept-tab '+(d===selectedDepartment?'active':'')+'" data-dept="'+esc(d)+'">'+esc(d)+'</button>';}).join('');
  var rows=staff.map(function(e){return '<tr><td>'+esc(e.number||'بدون رقم')+'</td><td>'+esc(e.name)+'</td><td>'+esc(e.job||'—')+'</td><td><input type="time" id="start-'+e.id+'" value="21:30"></td><td><input type="time" id="end-'+e.id+'" value="02:00"></td><td><input type="number" min="0" max="1440" step="5" id="break-'+e.id+'" value="0"></td><td><select id="kind-'+e.id+'"><option value="auto">تلقائي حسب التاريخ</option><option value="exceptional">يوم استثنائي</option></select></td><td><input type="number" min="0" step="0.05" id="exception-'+e.id+'" value="'+fmt(state.policy.exceptionalMultiplier)+'"></td><td><input type="number" min="0" step="0.01" id="transport-'+e.id+'" value="'+fmt(state.policy.transportAllowance)+'"></td><td>'+button('تسجيل','record:'+e.id,'secondary')+'</td></tr>';}).join('');
  return panel('اختيار التكليف واليوم','<div class="ot-form"><div class="ot-field"><label for="daily-assignment">التكليف الرئيسي</label><select id="daily-assignment">'+state.assignments.map(function(x){return '<option value="'+x.id+'" '+(x.id===a.id?'selected':'')+'>'+esc(x.number+' — '+x.title)+'</option>';}).join('')+'</select></div>'+
    field('تاريخ العمل','daily-date','date',selectedDate,'min="'+a.from+'" max="'+a.to+'"')+
    '<div class="ot-field"><label>الفترة المعتمدة للسياسة</label><span class="ot-policy-period">'+esc(state.policy.validFrom||'بلا بداية')+' — '+esc(state.policy.validTo||'بلا نهاية')+'</span></div></div>'+
    '<div class="ot-dept-tabs" role="tablist" aria-label="الإدارات المكلفة">'+deptTabs+'</div>'+
    '<p class="ot-muted">تُحدد الجمعة والعطلات الرسمية تلقائياً من التاريخ. الوردية التي تعبر منتصف الليل تُقسّم على اليومين، وتُحسب ساعات الليل وفق فترة السياسة.</p>')+
    panel('الموظفون في '+esc(selectedDepartment),staff.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الرقم</th><th>الموظف</th><th>الوظيفة</th><th>من الساعة</th><th>إلى الساعة</th><th>استراحة بالدقائق</th><th>نوع اليوم</th><th>معامل الاستثناء</th><th>المواصلات</th><th>تسجيل</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="ot-empty">لا يوجد موظفون نشطون في هذه الإدارة. أضف الموظفين من صفحة دليل الموظفين.</div>')+
    panel('سجلات هذا اليوم',entries.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الرقم</th><th>الموظف</th><th>الساعات</th><th>ساعات الليل</th><th>تقسيم الأيام</th><th>المواصلات</th><th>الإجمالي</th><th>الحالة</th></tr></thead><tbody>'+entries.map(function(e){return '<tr><td>'+esc(e.employeeNumber||'—')+'</td><td>'+esc(e.employeeName)+'</td><td>'+fmt(e.hours)+'</td><td>'+fmt(e.nightHours)+'</td><td>'+e.segments.map(function(s){return esc(s.date)+' ('+fmt(s.hours)+' س / '+esc(s.dayType)+')';}).join('<br>')+'</td><td>'+fmt(e.transportAllowance)+'</td><td>'+fmt(amount(e))+'</td><td>'+esc(statusLabel(e.status))+'</td></tr>';}).join('')+'</tbody></table></div>':'<div class="ot-empty">لم تسجل ساعات لهذا اليوم والإدارة.</div>');
}
function review() {
  var pending=state.entries.filter(function(x){return x.status==='pending_hours'||x.status==='pending_payroll';});
  var returned=state.entries.filter(function(x){return x.status==='returned';});
  return panel('مراحل المراجعة والاعتماد','<p class="ot-muted">مسار محلي موثق: اعتماد الساعات أولاً، ثم اعتماد المستحقات. اكتب اسم الشخص الذي ينفذ كل مرحلة. هذه الإجراءات تسجل الاسم المدخل ولا تمثل توقيعاً إلكترونياً موثقاً أو صلاحية خادم.</p>'+
    (pending.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الموظف</th><th>التاريخ</th><th>الإدارة</th><th>الساعات</th><th>المبلغ</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>'+pending.map(function(e){var action=e.status==='pending_hours'?button('اعتماد الساعات','approve-hours:'+e.id):button('اعتماد المستحقات','approve-pay:'+e.id);return '<tr><td>'+esc(e.employeeName)+'</td><td>'+esc(e.date)+'</td><td>'+esc(e.department)+'</td><td>'+fmt(e.hours)+'</td><td>'+fmt(amount(e))+'</td><td>'+esc(statusLabel(e.status))+'</td><td>'+action+' '+button('إرجاع مع سبب','return:'+e.id,'secondary')+'</td></tr>';}).join('')+'</tbody></table></div>':'<div class="ot-empty">لا توجد سجلات تنتظر الاعتماد.</div>'))+
    panel('السجلات المعادة',returned.length?'<ul class="ot-audit-list">'+returned.map(function(e){return '<li>'+esc(e.employeeName)+' — '+esc(e.date)+' — '+esc(e.returnReason||'لم يحدد السبب')+'</li>';}).join('')+'</ul>':'<div class="ot-empty">لا توجد سجلات معادة.</div>');
}
function payroll() {
  var approved=state.entries.filter(function(e){return e.status==='approved';});
  var total=sumHours(approved), transport=approved.reduce(function(s,e){return s+Number(e.transportAllowance||0);},0);
  var final=approved.reduce(function(s,e){return s+amount(e);},0);
  var brand='<div class="ot-payroll-brand">'+(state.identity.logoDataUrl?'<img src="'+esc(state.identity.logoDataUrl)+'" alt="شعار الشركة">':'')+'<div><strong>'+esc(state.identity.companyName||'اسم الشركة')+'</strong><span>'+esc(state.identity.branchName||'')+'</span><small>كشف الأجر الإضافي · '+esc(state.identity.currency)+'</small></div></div>';
  return panel('ملخص كشف المستحقات',brand+'<div class="ot-grid"><div class="ot-stat">السجلات المعتمدة<strong>'+approved.length+'</strong></div><div class="ot-stat">إجمالي الساعات<strong>'+fmt(total)+'</strong></div><div class="ot-stat">بدل المواصلات<strong>'+fmt(transport)+'</strong></div><div class="ot-stat">المبلغ النهائي<strong>'+fmt(final)+' '+esc(state.identity.currency)+'</strong></div></div><div class="ot-actions">'+button('طباعة كشف المستحقات','print-payroll','secondary')+' '+button('تصدير كشف المستحقات Excel','export-payroll')+'</div>')+
    panel('الكشف النهائي','<div class="ot-table-wrap"><table class="ot-table ot-payroll-table"><thead><tr><th>التسلسل</th><th>الرقم الوظيفي</th><th>اسم الموظف</th><th>المسمى الوظيفي</th><th>مركز التكلفة</th><th>الإدارة</th><th>الساعات</th><th>بدل المواصلات</th><th>الإجمالي النهائي</th></tr></thead><tbody>'+approved.map(function(e,i){return '<tr><td>'+(i+1)+'</td><td>'+esc(e.employeeNumber||'عامل يومية')+'</td><td>'+esc(e.employeeName)+'</td><td>'+esc(e.jobTitle||'')+'</td><td>'+esc(e.costCenter||'')+'</td><td>'+esc(e.department)+'</td><td>'+fmt(e.hours)+'</td><td>'+fmt(e.transportAllowance)+'</td><td>'+fmt(amount(e))+'</td></tr>';}).join('')+'</tbody></table></div>');
}
function reports() {
  var groups={};
  state.entries.filter(function(e){return e.status==='approved';}).forEach(function(e){var k=e.department||'غير محدد';if(!groups[k])groups[k]={count:0,hours:0,total:0,transport:0};groups[k].count++;groups[k].hours+=e.hours;groups[k].total+=amount(e);groups[k].transport+=e.transportAllowance||0;});
  var keys=Object.keys(groups);
  return panel('ملخص المستحقات حسب الإدارة',keys.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الإدارة</th><th>عدد السجلات</th><th>الساعات</th><th>المواصلات</th><th>الإجمالي</th></tr></thead><tbody>'+keys.map(function(k){return '<tr><td>'+esc(k)+'</td><td>'+groups[k].count+'</td><td>'+fmt(groups[k].hours)+'</td><td>'+fmt(groups[k].transport)+'</td><td>'+fmt(groups[k].total)+'</td></tr>';}).join('')+'</tbody></table></div>':'<div class="ot-empty">ستظهر التقارير بعد اعتماد المستحقات.</div>')+
    panel('سجل التدقيق المحلي',state.audit.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>التاريخ</th><th>العملية</th><th>التفاصيل</th></tr></thead><tbody>'+state.audit.map(function(x){return '<tr><td>'+esc(x.at)+'</td><td>'+esc(x.action)+'</td><td>'+esc(x.detail)+'</td></tr>';}).join('')+'</tbody></table></div>':'<div class="ot-empty">لا توجد عمليات مسجلة.</div>');
}
function settings() {
  var p=state.policy;
  return panel('هوية المنشأة','<form id="ot-identity" class="ot-form">'+field('اسم الشركة','i-company','text',state.identity.companyName,'maxlength="120" required')+
    field('الفرع','i-branch','text',state.identity.branchName,'maxlength="120"')+
    '<div class="ot-field"><label for="i-currency">العملة</label><select id="i-currency"><option value="YER" '+(state.identity.currency==='YER'?'selected':'')+'>ريال يمني YER</option><option value="USD" '+(state.identity.currency==='USD'?'selected':'')+'>دولار USD</option><option value="SAR" '+(state.identity.currency==='SAR'?'selected':'')+'>ريال سعودي SAR</option></select></div>'+
    '<div class="ot-field"><label for="i-logo">شعار الشركة للطباعة</label><input id="i-logo" type="file" accept="image/png,image/jpeg,image/webp"><img class="ot-logo-preview" id="ot-logo-preview" src="'+esc(state.identity.logoDataUrl)+'" '+(state.identity.logoDataUrl?'':'hidden')+' alt="شعار الشركة"></div>'+
    '<div class="ot-actions ot-wide"><button class="ot-btn primary" type="submit">حفظ الهوية</button></div></form>')+
    panel('سياسة احتساب الأجر الإضافي','<form id="ot-policy" class="ot-form">'+field('سريان السياسة من','p-from','date',p.validFrom)+field('سريان السياسة إلى','p-to','date',p.validTo)+
    field('أجر الساعة الأساسي','p-rate','number',p.hourlyRate,'min="0" step="0.01"')+field('ساعات يوم العمل الطبيعي','p-hours-day','number',p.hoursPerDay,'min="1" max="24" step="0.5"')+
    field('معامل الأيام العادية','p-normal','number',p.normalMultiplier,'min="0" step="0.05"')+field('معامل يوم الجمعة','p-friday','number',p.fridayMultiplier,'min="0" step="0.05"')+
    field('معامل العطلات الرسمية','p-holiday','number',p.holidayMultiplier,'min="0" step="0.05"')+field('معامل الساعات الليلية','p-night','number',p.nightMultiplier,'min="0" step="0.05"')+
    field('معامل اليوم الاستثنائي','p-exception','number',p.exceptionalMultiplier,'min="0" step="0.05"')+field('بدل المواصلات الافتراضي لكل سجل','p-transport','number',p.transportAllowance,'min="0" step="0.01"')+
    field('بداية فترة الليل','p-night-start','time',p.nightStart)+field('نهاية فترة الليل','p-night-end','time',p.nightEnd)+
    '<div class="ot-field ot-wide"><label for="p-holidays">العطلات الرسمية (تاريخ بكل سطر YYYY-MM-DD)</label><textarea id="p-holidays" rows="4">'+esc((p.holidays||[]).join('\n'))+'</textarea></div><div class="ot-actions ot-wide"><button class="ot-btn primary" type="submit">حفظ سياسة الاحتساب</button></div></form>'+
    '<p class="ot-muted">عامل الليل يُضرب في معامل اليوم أيضاً. تُخصم الاستراحة من نهاية الوردية لأن وقتها الدقيق غير مسجل. هذه معاملات مرجعية قابلة للتعديل وليست اعتماداً قانونياً تلقائياً.</p>')+
    panel('إدارة الإدارات','<div class="ot-checks">'+state.departments.map(function(d){return '<span class="ot-tag">'+esc(d)+' '+button('×','delete-department:'+encodeURIComponent(d),'danger')+'</span>';}).join('')+'</div>'+
    '<form id="ot-department" class="ot-form" style="margin-top:12px">'+field('إضافة إدارة','d-name')+'<div class="ot-actions"><button class="ot-btn secondary" type="submit">إضافة الإدارة</button></div></form>');
}
function render() {
  var names=[['dashboard','الرئيسية'],['assignments','التكليفات'],['employees','الموظفون'],['daily','التسجيل اليومي'],['review','المراجعة والاعتماد'],['payroll','كشف المستحقات'],['reports','التقارير'],['settings','السياسة والإعدادات']];
  root.innerHTML=({dashboard:dashboard,assignments:assignments,employees:employees,daily:daily,review:review,payroll:payroll,reports:reports,settings:settings}[view]||dashboard)();
  document.querySelectorAll('#ot-nav [data-view]').forEach(function(b){b.classList.toggle('active',b.dataset.view===view);});
}
function saveEmployee() {
  var type=$('#e-type').value, numberValue=$('#e-number').value.trim(), name=$('#e-name').value.trim(), dept=$('#e-dept').value, dailyWage=Number($('#e-daily-wage').value||0);
  if(!name)return notice('أدخل اسم الموظف.','error');
  if(type==='regular'&&!numberValue)return notice('الرقم الوظيفي مطلوب للموظف الرسمي.','error');
  if(type==='daily'&&dailyWage<=0)return notice('أدخل الأجر اليومي لعامل اليومية.','error');
  if(numberValue&&state.employees.some(function(x){return x.number===numberValue;}))return notice('الرقم الوظيفي مسجل مسبقاً.','error');
  var item={id:id(),number:type==='daily'?'':numberValue,type:type,name:name,job:$('#e-job').value.trim(),department:dept,costCenter:$('#e-cost').value.trim(),dailyWage:dailyWage,hourlyRate:Number($('#e-hourly-rate').value||0),active:true};
  state.employees.push(item);log('إضافة موظف',(item.number||'عامل يومية')+' — '+item.name);render();notice('تمت إضافة الموظف إلى دليل العمل المحلي.');
}
function recordHours(employeeId) {
  var person=employee(employeeId),a=assignment();if(!person||!a)return notice('تعذر تحديد الموظف أو التكليف.','error');
  var start=$('#start-'+employeeId).value,end=$('#end-'+employeeId).value,pause=Number($('#break-'+employeeId).value||0);
  var kind=$('#kind-'+employeeId).value,exceptional=kind==='exceptional'?$('#exception-'+employeeId).value:null,transport=Number($('#transport-'+employeeId).value||0);
  if(state.entries.some(function(e){return e.employeeId===employeeId&&e.date===selectedDate&&e.assignmentId===a.id;}))return notice('هذا الموظف مسجل بالفعل في اليوم والتكليف. راجع السجل قبل إضافة سجل جديد.','error');
  try {
    var segments=Model.splitShift(selectedDate,start,end,pause,state.policy,exceptional);
    if(segments.some(function(s){return !Model.inPolicyPeriod(s.date,state.policy);}))throw new Error('الوردية تتضمن يوماً خارج فترة سريان سياسة الأجر.');
    var entry={id:id(),assignmentId:a.id,assignmentNumber:a.number,employeeId:person.id,employeeNumber:person.number,employeeName:person.name,jobTitle:person.job,department:person.department,costCenter:person.costCenter,date:selectedDate,start:start,end:end,breakMinutes:pause,segments:segments,hours:Model.totalHours(segments),nightHours:Model.totalNightHours(segments),transportAllowance:Math.max(0,transport),status:'pending_hours',createdAt:new Date().toISOString(),createdBy:currentActor(),approvals:[],returnReason:''};
    Model.validateNewEntry(entry,state);state.entries.push(entry);log('تسجيل ساعات',person.name+' — '+selectedDate+' — '+fmt(entry.hours)+' ساعة');render();notice('تم تسجيل الساعات وإرسال السجل إلى اعتماد الساعات.');
  } catch(error){notice(error.message||'تعذر تسجيل الساعات.','error');}
}
function currentActor() {
  var candidates=['.user-name','.profile-name','.head-user strong','.user-display-name'];
  for(var i=0;i<candidates.length;i++){var node=document.querySelector(candidates[i]);if(node&&node.textContent.trim())return node.textContent.trim();}
  return 'مستخدم المركز';
}
function approve(entryId,stage) {
  var entry=state.entries.find(function(x){return x.id===entryId;});if(!entry)return;
  var label=stage==='hours'?'اعتماد الساعات':'اعتماد المستحقات';
  var actor=window.prompt('اكتب اسم الشخص الذي ينفذ '+label+':',currentActor());
  if(!actor||!actor.trim())return notice('لم يُسجل الاعتماد لأن اسم المعتمد مطلوب.','error');
  if(stage==='hours'&&entry.status==='pending_hours')entry.status='pending_payroll';
  else if(stage==='pay'&&entry.status==='pending_payroll')entry.status='approved';else return;
  entry.approvals=Array.isArray(entry.approvals)?entry.approvals:[];
  entry.approvals.push({stage:stage,actor:actor.trim(),at:new Date().toISOString()});
  log(label,entry.employeeName+' — '+entry.date+' — '+actor.trim());render();
  notice(stage==='hours'?'اعتمدت الساعات، وأصبح السجل بانتظار اعتماد المستحقات.':'اعتمدت المستحقات وأُدرج السجل في الكشف النهائي.');
}
function returnEntry(entryId) {
  var entry=state.entries.find(function(x){return x.id===entryId;});
  if(!entry||(entry.status!=='pending_hours'&&entry.status!=='pending_payroll'))return;
  var reason=window.prompt('اكتب سبب إعادة السجل للتعديل (إلزامي):');
  if(!reason||!reason.trim())return notice('سبب الإعادة إلزامي ولم يتم تغيير حالة السجل.','error');
  entry.status='returned';entry.returnReason=reason.trim().slice(0,1000);entry.returnedAt=new Date().toISOString();
  log('إعادة سجل للتعديل',entry.employeeName+' — '+entry.returnReason);render();notice('تمت إعادة السجل مع حفظ السبب.');
}
function clearWorkData() {
  if(!window.confirm('سيتم حذف التكليفات والموظفين وسجلات الساعات وسجل التدقيق من ذاكرة الصفحة فقط. ستبقى هوية الشركة والسياسة والإدارات. هل تتابع؟'))return;
  state.assignments=[];state.employees=[];state.entries=[];state.audit=[];selectedAssignment='';selectedDate='';selectedDepartment='';
  log('تصفير بيانات العمل','تم تصفير بيانات العمل مع الاحتفاظ بإعدادات الشركة والسياسة والإدارات.');view='dashboard';render();
  notice('تم تصفير بيانات العمل. الإعدادات محفوظة في الجلسة الحالية.');
}
function workbookSheets(XLSX) {
  var wb=XLSX.utils.book_new();
  function add(name,rows){XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),name);}
  add('ملخص',[['مركز الأجر الإضافي','نسخة عمل محلية'],['الشركة',state.identity.companyName],['الفرع',state.identity.branchName],['العملة',state.identity.currency],['أجر الساعة',state.policy.hourlyRate],['فترة السياسة من',state.policy.validFrom],['فترة السياسة إلى',state.policy.validTo],['عدد التكليفات',state.assignments.length],['عدد الموظفين',state.employees.length],['عدد السجلات',state.entries.length],['ملاحظة','ورقة الاستعادة تحفظ جميع البيانات والإعدادات؛ لا تحذفها من المصنف.']]);
  add('التكليفات',[['التسلسل','رقم التكليف','عنوان التكليف','من تاريخ','إلى تاريخ','مركز التكلفة','الإدارات','السبب']].concat(state.assignments.map(function(a,i){return [i+1,a.number,a.title,a.from,a.to,a.costCenter||'',(a.departments||[]).join('، '),a.reason||''];})));
  add('الموظفون',[['التسلسل','الرقم الوظيفي','اسم الموظف','المسمى الوظيفي','الإدارة','مركز التكلفة','الأجر اليومي','أجر الساعة الخاص','نوع العامل']].concat(state.employees.map(function(e,i){return [i+1,e.number||'',e.name,e.job||'',e.department,e.costCenter||'',e.dailyWage||0,e.hourlyRate||0,e.type||'regular'];})));
  add('سجلات الساعات',[['التسلسل','التكليف','الرقم الوظيفي','اسم الموظف','المسمى الوظيفي','مركز التكلفة','الإدارة','تاريخ البداية','من الساعة','إلى الساعة','الاستراحة بالدقائق','إجمالي الساعات','الساعات الليلية','بدل المواصلات','المبلغ النهائي','الحالة','تفاصيل الأيام','سبب الإعادة']].concat(state.entries.map(function(e,i){return [i+1,e.assignmentNumber||'',e.employeeNumber||'',e.employeeName,e.jobTitle||'',e.costCenter||'',e.department,e.date,e.start,e.end,e.breakMinutes,e.hours,e.nightHours,e.transportAllowance,amount(e),statusLabel(e.status),(e.segments||[]).map(function(s){return s.date+': '+s.hours+' / '+s.dayType+' / ليل '+s.nightHours;}).join(' | '),e.returnReason||''];})));
  add('سجل التدقيق',[['التاريخ','العملية','التفاصيل']].concat(state.audit.map(function(x){return [x.at,x.action,x.detail];})));
  var json=JSON.stringify(state),chunks=[];for(var i=0;i<json.length;i+=24000)chunks.push(json.slice(i,i+24000));
  add('نسخة احتياطية',[['نوع البيانات','المحتوى'],['JSON',chunks.shift()||'']].concat(chunks.map(function(chunk){return ['JSON',chunk];})));
  if(wb.Workbook&&Array.isArray(wb.Workbook.Sheets)){var ix=wb.Workbook.Sheets.findIndex(function(x){return x.name==='نسخة احتياطية';});if(ix>=0)wb.Workbook.Sheets[ix].Hidden=1;}
  return wb;
}
function dateFileName(prefix){return prefix+'-'+new Date().toISOString().slice(0,10)+'.xlsx';}
function loadXLSX(){if(window.XLSX)return Promise.resolve(window.XLSX);if(window.TG&&TG.LIBS&&typeof TG.LIBS.xlsx==='string')TG.LIBS.xlsx=[TG.LIBS.xlsx,'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'];return window.TG&&TG.lib?TG.lib('xlsx').then(function(){return window.XLSX;}):Promise.reject(new Error('مكتبة Excel غير متاحة.'));}
function exportWorkbook(onlyPayroll) {
  loadXLSX().then(function(XLSX){
    var wb;
    if(onlyPayroll){
      var approved=state.entries.filter(function(e){return e.status==='approved';});
      var rows=[['التسلسل','الرقم الوظيفي','اسم الموظف','المسمى الوظيفي','مركز التكلفة','الإدارة','التاريخ','الساعات','بدل المواصلات','الإجمالي النهائي']];
      approved.forEach(function(e,i){rows.push([i+1,e.employeeNumber||'عامل يومية',e.employeeName,e.jobTitle||'',e.costCenter||'',e.department,e.date,e.hours,e.transportAllowance,amount(e)]);});
      wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'كشف المستحقات');XLSX.writeFile(wb,dateFileName('كشف-الأجر-الإضافي'));
    } else {wb=workbookSheets(XLSX);XLSX.writeFile(wb,dateFileName('نسخة-الأجر-الإضافي'));isExported=true;}
    notice(onlyPayroll?'تم تنزيل كشف المستحقات Excel.':'تم تنزيل نسخة Excel كاملة تشمل ورقة الاستعادة.');
  }).catch(function(error){notice(error.message||'تعذر تحميل مكتبة Excel. تحقق من الاتصال ثم أعد المحاولة.','error');});
}
function exportJSON() {
  TG.dl(new Blob([JSON.stringify(state,null,2)],{type:'application/json;charset=utf-8'}),'نسخة-الأجر-الإضافي-'+new Date().toISOString().slice(0,10)+'.json');
  isExported=true;notice('تم تنزيل نسخة JSON الاحتياطية.');
}
function parseBackupWorkbook(XLSX,workbook) {
  var sheetName=workbook.SheetNames.find(function(name){return name==='نسخة احتياطية';});
  if(!sheetName)throw new Error('هذا الملف لا يحتوي على ورقة «نسخة احتياطية». استخدم ملف النسخة الذي ينزله النظام.');
  var rows=XLSX.utils.sheet_to_json(workbook.Sheets[sheetName],{header:1,raw:false,defval:''});
  var json=rows.slice(1).map(function(row){return String(row[1]||'');}).join('');
  if(!json)throw new Error('ورقة الاستعادة فارغة أو تالفة.');
  return JSON.parse(json);
}
function applyImported(data) {
  try {
    var normalized=Model.normalizeState(data);
    if(!window.confirm('سيتم استبدال بيانات العمل الحالية بالبيانات الموجودة في الملف، بما فيها الإعدادات. هل تريد المتابعة؟'))return;
    state=normalized;selectedAssignment='';selectedDate='';selectedDepartment='';view='dashboard';
    log('استعادة نسخة','تم استعادة البيانات من ملف خارجي.');render();notice('تمت استعادة البيانات والإعدادات بنجاح من الملف.');
  } catch(error){notice(error.message||'تعذر استعادة النسخة.','error');}
}
function importFile(file) {
  if(!file)return;
  var ext=String(file.name||'').split('.').pop().toLowerCase();
  if(ext==='json'){file.text().then(function(text){applyImported(JSON.parse(text));}).catch(function(e){notice(e.message||'ملف JSON غير صالح.','error');});return;}
  if(ext!=='xlsx'&&ext!=='xls')return notice('اختر ملف Excel بصيغة XLSX أو XLS أو نسخة JSON.','error');
  loadXLSX().then(function(XLSX){return file.arrayBuffer().then(function(data){var workbook=XLSX.read(data,{type:'array'});applyImported(parseBackupWorkbook(XLSX,workbook));});})
    .catch(function(error){notice(error.message||'تعذر قراءة ملف Excel.','error');});
}
function addDepartment() {
  var name=$('#d-name').value.trim();if(!name)return notice('اكتب اسم الإدارة.','error');
  if(state.departments.some(function(d){return d.toLowerCase()===name.toLowerCase();}))return notice('الإدارة موجودة مسبقاً.','error');
  state.departments.push(name);log('إضافة إدارة',name);render();
}
function submitAssignment(form) {
  var numberValue=$('#a-number').value.trim(),title=$('#a-title').value.trim(),from=$('#a-from').value,to=$('#a-to').value;
  var depts=Array.from(form.querySelectorAll('[name="departments"]:checked')).map(function(x){return x.value;});
  if(!numberValue||!title||!Model.validDate(from)||!Model.validDate(to)||to<from||!depts.length)return notice('أكمل رقم وعنوان التكليف والفترة واختر إدارة واحدة على الأقل.','error');
  if(state.assignments.some(function(x){return x.number===numberValue;}))return notice('رقم التكليف مستخدم مسبقاً.','error');
  var item={id:id(),number:numberValue,title:title,from:from,to:to,costCenter:$('#a-cost').value.trim(),reason:$('#a-reason').value.trim(),departments:depts,status:'مفتوح',createdAt:new Date().toISOString()};
  state.assignments.push(item);selectedAssignment=item.id;selectedDate=item.from;selectedDepartment=depts[0];log('إنشاء تكليف',item.number+' — '+item.title);view='daily';render();notice('تم إنشاء التكليف. انتقل الآن إلى التسجيل اليومي.');
}
function submitIdentity() {
  state.identity.companyName=$('#i-company').value.trim();state.identity.branchName=$('#i-branch').value.trim();state.identity.currency=$('#i-currency').value;
  log('تعديل هوية المنشأة',state.identity.companyName+' — '+state.identity.branchName);render();notice('تم حفظ هوية المنشأة في الجلسة الحالية.');
}
function submitPolicy() {
  var from=$('#p-from').value,to=$('#p-to').value;
  if((from&&!Model.validDate(from))||(to&&!Model.validDate(to))||(from&&to&&to<from))return notice('تحقق من فترة سريان السياسة.','error');
  var start=$('#p-night-start').value,end=$('#p-night-end').value;
  if(!Model.validTime(start)||!Model.validTime(end)||start===end)return notice('حدد فترة ليلية صحيحة.','error');
  state.policy={validFrom:from,validTo:to,hourlyRate:Math.max(0,Number($('#p-rate').value||0)),hoursPerDay:Math.max(1,Math.min(24,Number($('#p-hours-day').value||8))),
    normalMultiplier:Math.max(0,Number($('#p-normal').value||0)),fridayMultiplier:Math.max(0,Number($('#p-friday').value||0)),holidayMultiplier:Math.max(0,Number($('#p-holiday').value||0)),
    nightMultiplier:Math.max(0,Number($('#p-night').value||0)),exceptionalMultiplier:Math.max(0,Number($('#p-exception').value||0)),transportAllowance:Math.max(0,Number($('#p-transport').value||0)),
    nightStart:start,nightEnd:end,holidays:$('#p-holidays').value.split(/\r?\n/).map(function(x){return x.trim();}).filter(function(x){return Model.validDate(x);})};
  log('تعديل سياسة الاحتساب','تم تحديث فترة السياسة ومعاملات الأيام والليل والعطلات.');render();notice('تم حفظ سياسة الاحتساب.');
}
function deleteEntry(entryId) {
  var entry=state.entries.find(function(x){return x.id===entryId;});
  if(!entry||entry.status==='approved'||entry.status==='pending_payroll')return notice('لا يمكن حذف سجل اجتاز مرحلة اعتماد الساعات أو تم اعتماده نهائياً.','error');
  if(!window.confirm('حذف سجل '+entry.employeeName+' بتاريخ '+entry.date+'؟'))return;
  state.entries=state.entries.filter(function(x){return x.id!==entryId;});log('حذف سجل ساعات',entry.employeeName+' — '+entry.date);render();
}
function events() {
  document.addEventListener('click',function(event){
    var deptTab=event.target.closest('[data-dept]');
    if(deptTab){selectedDepartment=deptTab.dataset.dept;render();return;}
    var b=event.target.closest('[data-action]');if(!b)return;var a=b.dataset.action||'';
    if(a.indexOf('open:')===0){selectedAssignment=a.slice(5);selectedDate='';view='daily';render();}
    else if(a.indexOf('record:')===0)recordHours(a.slice(7));
    else if(a.indexOf('approve-hours:')===0)approve(a.slice(14),'hours');
    else if(a.indexOf('approve-pay:')===0)approve(a.slice(12),'pay');
    else if(a.indexOf('return:')===0)returnEntry(a.slice(7));
    else if(a.indexOf('delete-employee:')===0){
      var employeeId=a.slice(16);if(state.entries.some(function(e){return e.employeeId===employeeId;}))return notice('لا تحذف موظفاً لديه سجلات ساعات؛ احتفظ به لأغراض المراجعة.','error');
      if(window.confirm('حذف الموظف من الدليل المحلي؟')){state.employees=state.employees.filter(function(e){return e.id!==employeeId;});log('حذف موظف',employeeId);render();}
    } else if(a.indexOf('delete-department:')===0){
      var dept=decodeURIComponent(a.slice(18));if(state.employees.some(function(e){return e.department===dept;}))return notice('لا يمكن حذف إدارة مرتبطة بموظفين.','error');
      state.departments=state.departments.filter(function(x){return x!==dept;});log('حذف إدارة',dept);render();
    } else if(a==='export-payroll')exportWorkbook(true);
    else if(a==='export-json')exportJSON();
    else if(a==='clear-work')clearWorkData();
    else if(a==='print-payroll'){view='payroll';render();window.print();}
  });
  document.addEventListener('change',function(event){
    var t=event.target;
    if(t.id==='daily-assignment'){selectedAssignment=t.value;selectedDate='';selectedDepartment='';render();}
    else if(t.id==='daily-date'){selectedDate=t.value;render();}
    else if(t.id==='i-logo'&&t.files&&t.files[0]){
      var file=t.files[0];if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>2*1024*1024)return notice('الشعار يجب أن يكون PNG أو JPG أو WEBP وبحجم أقل من 2 ميجابايت.','error');
      var reader=new FileReader();reader.onload=function(){state.identity.logoDataUrl=String(reader.result||'');isExported=false;var img=$('#ot-logo-preview');if(img){img.src=state.identity.logoDataUrl;img.hidden=false;}notice('تم تحميل الشعار في الذاكرة المحلية. صدّر نسخة Excel للاحتفاظ به.');};reader.readAsDataURL(file);
    }
  });
  document.addEventListener('submit',function(event){
    var form=event.target;
    if(form.id==='ot-assignment'){event.preventDefault();submitAssignment(form);}
    else if(form.id==='ot-employee'){event.preventDefault();saveEmployee();}
    else if(form.id==='ot-department'){event.preventDefault();addDepartment();}
    else if(form.id==='ot-identity'){event.preventDefault();submitIdentity();}
    else if(form.id==='ot-policy'){event.preventDefault();submitPolicy();}
  });
  $('#ot-export').addEventListener('click',function(){exportWorkbook(false);});
  $('#ot-import').addEventListener('click',function(){$('#ot-import-file').click();});
  $('#ot-import-file').addEventListener('change',function(event){importFile(event.target.files&&event.target.files[0]);event.target.value='';});
  $('#ot-json-export').addEventListener('click',exportJSON);
  $('#ot-clear').addEventListener('click',clearWorkData);
  $('#ot-print').addEventListener('click',function(){window.print();});
  window.addEventListener('beforeunload',function(event){
    if((state.assignments.length||state.employees.length||state.entries.length||state.audit.length)&&!isExported){event.preventDefault();event.returnValue='لديك بيانات عمل في الذاكرة لم تصدّرها بعد.';}
  });
}
$('#ot-nav').addEventListener('click',function(event){var item=event.target.closest('[data-view]');if(!item)return;view=item.dataset.view;render();});
events();
render();
})();