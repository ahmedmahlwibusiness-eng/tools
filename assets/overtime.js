(function(){
'use strict';
var $=function(s,c){return(c||document).querySelector(s);};
var $$=function(s,c){return Array.prototype.slice.call((c||document).querySelectorAll(s));};
var loginForm=$('#ot-login-form'),loginBox=$('#ot-login'),appBox=$('#ot-app'),viewRoot=$('#ot-view'),nav=$('#ot-nav');
if(!loginForm||!viewRoot||!window.TG)return;
var serviceToken='',user=null,company=null,departments=[],employees=[],batches=[],requests=[],settings=[],holidays=[],logs=[];
var activeView='dashboard',selectedBatch='',reportData=null,loading=false;
var roleLabels={department_head:'رئيس القسم',admin_affairs:'الشؤون الإدارية',auditor:'مراجع الحسابات',system_admin:'مدير النظام'};
var statusLabels={draft:'مسودة',pending_admin:'بانتظار الشؤون الإدارية',pending_audit:'بانتظار مراجع الحسابات',returned_for_edit:'معادة للتعديل',approved_for_print:'معتمدة وجاهزة للطباعة',rejected:'مرفوضة',paid:'تم الصرف'};
function esc(v){return String(v===null||v===undefined?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function num(v){return Number(v||0).toLocaleString('ar-YE',{minimumFractionDigits:0,maximumFractionDigits:2});}
function day(v){return String(v||'').slice(0,10);}
function roleIs(){return user&&user.role;}
function canAdmin(){return roleIs()==='system_admin';}
function canHead(){return roleIs()==='department_head';}
function canAdminReview(){return roleIs()==='admin_affairs';}
function canAudit(){return roleIs()==='auditor';}
function message(text,kind){var n=$('#ot-message');if(!n)return;n.textContent=text||'';n.className='ot-message'+(kind?' '+kind:'');}
function loginMessage(text,kind){var n=$('#ot-login-message');if(!n)return;n.textContent=text||'';n.className='ot-message'+(kind?' '+kind:'');}
function tokenHeaders(center,authToken){
 var h={'Content-Type':'application/json'};
 if(center)h.Authorization='Bearer '+center;
 if(authToken)h['X-Overtime-Session']=authToken;
 return h;
}
async function api(path,method,data){
 var center=await TG.getIdToken();
 if(!center)throw new Error('انتهت جلسة مركز الأدوات. سجّل الدخول إلى المركز مجدداً.');
 var options={method:method||'GET',headers:tokenHeaders(center,serviceToken)};
 if(data!==undefined)options.body=JSON.stringify(data);
 var response;
 try{response=await fetch('/api/overtime'+path,options);}
 catch(e){throw new Error('تعذر الاتصال بخادم الأجر الإضافي. تحقق من إعداد الخدمة واتصال الشبكة.');}
 var payload=await response.json().catch(function(){return{};});
 if(!response.ok){
  var error=new Error(payload&&payload.error&&payload.error.message||'تعذر إكمال الطلب ('+response.status+').');
  error.status=response.status;error.conflict=payload&&payload.error&&payload.error.conflict;
  throw error;
 }
 return payload;
}
function formData(form){var out={};new FormData(form).forEach(function(v,k){out[k]=String(v).trim();});return out;}
function opt(value,label,selected){return '<option value="'+esc(value)+'" '+(selected?'selected':'')+'>'+esc(label)+'</option>';}
function statusTag(status){var cls=status==='approved_for_print'||status==='paid'?'success':status==='rejected'?'danger':status==='returned_for_edit'?'warning':'';
 return '<span class="ot-tag '+cls+'">'+esc(statusLabels[status]||status||'—')+'</span>';}
function empty(text){return '<div class="ot-empty">'+esc(text||'لا توجد بيانات لعرضها.')+'</div>';}
function panel(title,body,actions){return '<section class="ot-panel"><div class="ot-panel-head"><h2>'+title+'</h2>'+(actions||'')+'</div>'+body+'</section>';}
function field(label,name,type,extra,cls){return '<label class="ot-field '+(cls||'')+'"><span>'+label+'</span><input name="'+name+'" type="'+(type||'text')+'" '+(extra||'')+'></label>';}
function selectField(label,name,options,extra){return '<label class="ot-field"><span>'+label+'</span><select name="'+name+'" '+(extra||'')+'>'+options+'</select></label>';}
function textarea(label,name,extra){return '<label class="ot-field ot-wide"><span>'+label+'</span><textarea name="'+name+'" '+(extra||'')+'></textarea></label>';}
function button(text,action,id,kind){return '<button type="button" class="ot-btn '+(kind||'secondary')+'" data-action="'+action+'" '+(id?'data-id="'+esc(id)+'"':'')+'>'+text+'</button>';}
function allowViews(){
 var items=[['dashboard','الرئيسية'],['batches','الدفعات']];
 if(canHead())items.push(['daily','التسجيل اليومي'],['requests','طلبات التكليف']);
 if(canAdminReview())items.push(['requests','طلبات التكليف'],['review','المراجعة الإدارية']);
 if(canAudit())items.push(['review','التدقيق النهائي'],['audit','سجل التدقيق']);
 if(canAdmin())items.push(['employees','الموظفون والأقسام'],['users','المستخدمون والصلاحيات'],['settings','سياسات الحساب'],['holidays','العطل الرسمية'],['audit','سجل التدقيق']);
 items.push(['reports','التقارير والطباعة']);
 return items;
}
function renderNav(){
 nav.innerHTML=allowViews().map(function(item){return '<button type="button" data-view="'+item[0]+'" class="'+(activeView===item[0]?'active':'')+'">'+item[1]+'</button>';}).join('');
}
async function loadBase(){
 var results=await Promise.all([api('/v1/company'),api('/v1/departments'),api('/v1/batches'),api('/v1/dashboard')]);
 company=results[0].company;departments=results[1].departments||[];batches=results[2].batches||[];
 return results[3].totals||{};
}
function companyStrip(){
 $('#ot-company-strip').innerHTML='<div><strong>'+esc(company&&company.name||'الشركة')+'</strong><br><small>العملة: '+esc(company&&company.default_currency||'YER')+' · المنطقة الزمنية: '+esc(company&&company.time_zone||'')+'</small></div><div>'+esc(user&&user.full_name)+' · '+esc(roleLabels[roleIs()]||roleIs())+'</div>';
}
function batchOptions(selected){
 return '<option value="">اختر الدفعة</option>'+batches.map(function(b){return opt(b.batch_id,'#'+b.batch_no+' · '+(b.department_name||'')+' · '+day(b.from_date)+' — '+day(b.to_date),b.batch_id===selected);}).join('');
}
function employeeOptions(selected){
 return '<option value="">اختر الموظف</option>'+employees.filter(function(e){return e.is_active!==false;}).map(function(e){return opt(e.employee_id,e.employee_no+' · '+e.full_name,e.employee_id===selected);}).join('');
}
async function loadEmployees(){
 var path='/v1/employees';
 if(canHead()&&user.department_id)path+='?departmentId='+encodeURIComponent(user.department_id);
 var r=await api(path);employees=r.employees||[];return employees;
}
async function loadRequests(){var r=await api('/v1/requests');requests=r.requests||[];}
async function loadSettings(){var r=await api('/v1/settings');settings=r.settings||[];}
async function loadHolidays(){var r=await api('/v1/holidays');holidays=r.holidays||[];}
async function loadLogs(){var r=await api('/v1/audit-logs');logs=r.logs||[];}
async function refreshBatches(){var r=await api('/v1/batches');batches=r.batches||[];}
async function openApp(){
 loginBox.hidden=true;appBox.hidden=false;$('#ot-logout').hidden=false;
 var totals=await loadBase();
 companyStrip();renderNav();activeView='dashboard';renderNav();renderDashboard(totals);
}
function renderDashboard(totals){
 var t=totals||{};
 var approved=Number(t.approved||0),pending=Number(t.pending||0);
 viewRoot.innerHTML='<div class="ot-grid">'+
 '<div class="ot-stat"><span>إجمالي الدفعات</span><strong>'+num(t.batches)+'</strong><small>جميع الفترات</small></div>'+
 '<div class="ot-stat"><span>قيد المراجعة</span><strong>'+num(pending)+'</strong><small>الشؤون الإدارية والتدقيق</small></div>'+
 '<div class="ot-stat"><span>معتمدة</span><strong>'+num(approved)+'</strong><small>جاهزة للطباعة أو صُرفت</small></div>'+
 '<div class="ot-stat accent"><span>إجمالي قيمة الدفعات</span><strong>'+num(t.amount)+' '+esc(company.default_currency)+'</strong><small>وفق السجلات المسجلة</small></div></div>'+
 panel('مراحل المعالجة','<div class="ot-workflow"><div><b>١</b><strong>المسودة</strong><small>تسجيل بيانات الموظفين والورديات</small></div><div><b>٢</b><strong>الشؤون الإدارية</strong><small>فحص التكليف والساعات</small></div><div><b>٣</b><strong>مراجع الحسابات</strong><small>تدقيق المعامل والمبالغ</small></div><div><b>٤</b><strong>الاعتماد النهائي</strong><small>قفل السجلات وإعداد التقرير</small></div><div><b>٥</b><strong>الصرف</strong><small>توثيق رقم سند الصرف</small></div></div>')+
 panel('آخر الدفعات',batchTable(batches.slice(0,8)))+
 '<div class="ot-note">تسجيل الوردية يتم على الخادم ويُحسب وفق المنطقة الزمنية للشركة. تُقسّم الورديات العابرة لمنتصف الليل وتُطبق معاملات اليوم الصحيح على كل جزء.</div>';
}
function batchTable(list){
 if(!list||!list.length)return empty('لا توجد دفعات مسجلة بعد.');
 return '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الدفعة</th><th>القسم</th><th>الفترة</th><th>عدد الورديات</th><th>المبلغ</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>'+
 list.map(function(b){var actions=button('فتح','open-batch',b.batch_id,'small');if(canHead()&&['draft','returned_for_edit'].includes(b.status))actions+=' '+button('ترحيل','submit-batch',b.batch_id,'small primary');return '<tr><td>#'+esc(b.batch_no)+'</td><td>'+esc(b.department_name)+'</td><td>'+day(b.from_date)+' — '+day(b.to_date)+'</td><td>'+num(b.shift_count)+'</td><td>'+num(b.total_amount)+' '+esc(company.default_currency)+'</td><td>'+statusTag(b.status)+'</td><td>'+actions+'</td></tr>';}).join('')+
 '</tbody></table></div>';
}
function renderBatches(){
 var create='';
 if(canHead())create=panel('إنشاء دفعة عمل إضافي','<form id="ot-batch-form" class="ot-form">'+
 selectField('نوع الفترة','periodType',opt('daily','يومي')+opt('weekly','أسبوعي')+opt('monthly','شهري')+opt('custom','من تاريخ إلى تاريخ'))+
 field('من تاريخ','fromDate','date','required')+field('إلى تاريخ','toDate','date','required')+
 textarea('الغرض العام للدفعة (اختياري)','purpose')+
 '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">إنشاء الدفعة</button></div></form>');
 viewRoot.innerHTML=create+panel('الدفعات',batchTable(batches));
}
async function renderDaily(){
 await loadEmployees();
 var current=batches.find(function(b){return b.batch_id===selectedBatch;})||batches.find(function(b){return b.status==='draft'||b.status==='returned_for_edit';});
 if(current)selectedBatch=current.batch_id;
 var shiftRows='';
 if(current){
  try{
   var r=await api('/v1/batches/'+encodeURIComponent(current.batch_id)+'/shifts');
   shiftRows=r.shifts||[];
  }catch(e){message(e.message,'error');}
 }
 var shiftTable=shiftRows.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الموظف</th><th>الفترة</th><th>الغرض</th><th>الساعات</th><th>المعامل</th><th>القيمة</th></tr></thead><tbody>'+
 shiftRows.map(function(s){var parts=(s.segments||[]),hours=parts.reduce(function(n,x){return n+Number(x.raw_hours||0);},0),equiv=parts.reduce(function(n,x){return n+Number(x.equivalent_hours||0);},0),money=parts.reduce(function(n,x){return n+Number(x.overtime_amount||0);},0);return '<tr><td>'+esc(s.employee_no)+' · '+esc(s.full_name)+'</td><td>'+esc(s.started_at)+' — '+esc(s.ended_at)+'</td><td>'+esc(s.purpose)+'</td><td>'+num(hours)+'</td><td>'+parts.map(function(x){return esc(x.day_type)+' × '+esc(x.multiplier_snapshot);}).join('<br>')+'</td><td>'+num(money)+'</td></tr>';}).join('')+
 '</tbody></table></div>':empty('لا توجد ورديات في هذه الدفعة.');
 var locked=current&&['pending_admin','pending_audit','approved_for_print','paid','rejected'].includes(current.status);
 viewRoot.innerHTML=panel('تسجيل الوردية اليومية',current?
 '<div class="ot-note">الدفعة المحددة: #'+esc(current.batch_no)+' · '+esc(current.department_name)+' · '+day(current.from_date)+' — '+day(current.to_date)+' · '+statusTag(current.status)+'</div>'+
 (locked?'<div class="ot-alert">الدفعة مقفلة للتعديل في مرحلتها الحالية.</div>':
 '<form id="ot-shift-form" class="ot-form">'+
 selectField('الدفعة','batchId',batchOptions(current.batch_id),'required')+
 selectField('الموظف','employeeId',employeeOptions(),'required')+
 field('بداية الوردية — توقيت الشركة ('+esc(company.time_zone)+')','startLocal','datetime-local','required')+
 field('نهاية الوردية — توقيت الشركة ('+esc(company.time_zone)+')','endLocal','datetime-local','required')+
 textarea('غرض العمل الإضافي (إلزامي)','purpose','required')+
 textarea('ملاحظات','notes')+
 '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">حفظ الوردية وحساب الساعات</button>'+button('إضافة اليوم التالي','next-day')+button('عرض الدفعة','open-batch',current.batch_id)+'</div></form>')+
 '<hr class="ot-divider"><h3>الورديات المسجلة</h3>'+shiftTable
 :empty('أنشئ دفعة أولاً من قسم الدفعات قبل تسجيل الورديات.'));
}
function renderReview(){
 var list=batches.filter(function(b){
  return canAdminReview()?b.status==='pending_admin':canAudit()?b.status==='pending_audit':false;
 });
 if(!list.length){viewRoot.innerHTML=panel('قائمة المراجعة',empty('لا توجد دفعات في انتظار مراجعتك.'));return;}
 viewRoot.innerHTML=panel(canAdminReview()?'المراجعة الإدارية':'التدقيق النهائي',
 '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الدفعة</th><th>القسم</th><th>الفترة</th><th>عدد الورديات</th><th>المبلغ</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>'+
 list.map(function(b){var actions=button('تفاصيل','review-detail',b.batch_id,'small')+' '+button('اعتماد','approve-batch',b.batch_id,'small')+' '+button('إرجاع','return-batch',b.batch_id,'small');if(canAudit())actions+=' '+button('رفض نهائي','reject-batch',b.batch_id,'small danger');return '<tr><td>#'+esc(b.batch_no)+'</td><td>'+esc(b.department_name)+'</td><td>'+day(b.from_date)+' — '+day(b.to_date)+'</td><td>'+num(b.shift_count)+'</td><td>'+num(b.total_amount)+'</td><td>'+statusTag(b.status)+'</td><td>'+actions+'</td></tr>';}).join('')+
 '</tbody></table></div>');
}
async function renderReviewDetail(id){
 selectedBatch=id;
 var b=batches.find(function(x){return x.batch_id===id;});
 var r=await api('/v1/batches/'+encodeURIComponent(id)+'/shifts');
 var rows=r.shifts||[];
 var body=rows.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الموظف</th><th>تاريخ ووقت الوردية</th><th>الغرض</th><th>تفاصيل الحساب</th></tr></thead><tbody>'+
 rows.map(function(s){var detail=(s.segments||[]).map(function(g){return day(g.work_date)+' · '+esc(g.raw_hours)+' ساعة · '+esc(g.day_type)+' × '+esc(g.multiplier_snapshot)+' · '+esc(g.overtime_amount);}).join('<br>');var override=s.multiplier_override?'<div class="ot-alert">معامل استثنائي: '+esc(s.multiplier_override)+' — '+esc(s.override_reason)+'</div>':'';return '<tr><td>'+esc(s.employee_no)+' · '+esc(s.full_name)+'</td><td>'+esc(s.started_at)+'<br>'+esc(s.ended_at)+'</td><td>'+esc(s.purpose)+'</td><td>'+detail+override+(canAdminReview()&&b&&b.status==='pending_admin'?button('تجاوز المعامل','override-shift',s.shift_id,'small'):'')+'</td></tr>';}).join('')+
 '</tbody></table></div>':empty('لا توجد ورديات.');
 viewRoot.innerHTML='<div class="ot-actions">'+button('العودة إلى قائمة المراجعة','back-review')+button('عرض التقرير','open-report',id)+'</div>'+
 panel('تفاصيل الدفعة #'+esc(b&&b.batch_no||''),'<div class="ot-note">'+esc(b&&b.department_name||'')+' · '+(b?statusTag(b.status):'')+'</div>'+body);
}
function renderEmployees(){
 var add=canAdmin()?panel('إضافة موظف','<form id="ot-employee-form" class="ot-form">'+
 field('الرقم الوظيفي','employeeNo','text','required')+field('اسم الموظف','fullName','text','required')+
 selectField('القسم','departmentId',departments.map(function(d){return opt(d.department_id,d.name);}).join(''))+
 field('المسمى الوظيفي','jobTitle')+field('أجر الساعة','hourlyRate','number','required min="0" step="0.0001"')+
 field('رمز العملة','currency','text','maxlength="3" value="YER"')+field('مركز التكلفة','costCenterCode')+
 '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">حفظ الموظف</button></div></form>'):'';
 viewRoot.innerHTML=add+panel('دليل الموظفين',employees.length?
 '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الرقم الوظيفي</th><th>الموظف</th><th>المسمى</th><th>القسم</th><th>أجر الساعة</th><th>الحالة</th></tr></thead><tbody>'+
 employees.map(function(e){return '<tr><td>'+esc(e.employee_no)+'</td><td>'+esc(e.full_name)+'</td><td>'+esc(e.job_title)+'</td><td>'+esc(e.department_name||'')+'</td><td>'+esc(e.hourly_rate)+' '+esc(e.currency_code)+'</td><td>'+(e.is_active?'نشط':'موقوف')+'</td></tr>';}).join('')+
 '</tbody></table></div>':empty('لا يوجد موظفون. يمكن لمدير النظام إضافة الموظفين.'))+
 (canAdmin()?panel('إدارة الأقسام','<form id="ot-department-form" class="ot-form">'+field('رمز القسم','code','text','required')+field('اسم القسم','name','text','required')+'<div class="ot-actions"><button class="ot-btn primary" type="submit">إضافة قسم</button></div></form>'+
 '<div class="ot-check-list">'+departments.map(function(d){return '<span class="ot-tag">'+esc(d.code)+' · '+esc(d.name)+'</span>';}).join('')+'</div>'):'');
}
async function renderUsers(){
 var r=await api('/v1/users'),users=r.users||[];window.__otUsers=users;
 viewRoot.innerHTML=panel('إنشاء حسابات النظام','<form id="ot-user-form" class="ot-form">'+
 field('اسم المستخدم','username','text','required autocomplete="off"')+
 field('اسم الموظف/العرض','fullName','text','required')+
 field('كلمة المرور','password','password','required minlength="12" autocomplete="new-password"')+
 selectField('الدور','role',opt('department_head','رئيس القسم')+opt('admin_affairs','الشؤون الإدارية')+opt('auditor','مراجع الحسابات')+opt('system_admin','مدير النظام'))+
 selectField('القسم (لرئيس القسم فقط)','departmentId',opt('','— اختر القسم —')+departments.map(function(d){return opt(d.department_id,d.name);}).join(''))+
 '<div class="ot-wide ot-note">كلمة المرور لا تقل عن 12 حرفاً. حسابات هذه الأداة منفصلة عن عضويات مركز الأدوات، وبوابة المركز تبقى شرطاً للوصول إليها.</div>'+
 '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">إنشاء الحساب</button></div></form>')+
 panel('حسابات المستخدمين',users.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>اسم المستخدم</th><th>الاسم</th><th>الدور</th><th>القسم</th><th>الحالة</th><th></th></tr></thead><tbody>'+
 users.map(function(u){return '<tr><td>'+esc(u.username)+'</td><td>'+esc(u.full_name)+'</td><td>'+esc(roleLabels[u.role])+'</td><td>'+esc((departments.find(function(d){return d.department_id===u.department_id;})||{}).name||'—')+'</td><td>'+(u.is_active?'نشط':'موقوف')+'</td><td>'+button(u.is_active?'إيقاف':'تفعيل','toggle-user',u.user_id,'small')+'</td></tr>';}).join('')+
 '</tbody></table></div>':empty('لا توجد حسابات بعد.'));
}
async function renderSettings(){
 await loadSettings();
 viewRoot.innerHTML=panel('إصدار سياسة حساب جديد','<div class="ot-note">لا يتم تعديل السياسة التاريخية. أضف إصداراً بتاريخ سريان لاحق؛ وتحتفظ جميع الحركات القديمة بلقطة المعامل والأجر والإصدار الذي احتسبت به.</div>'+
 '<form id="ot-policy-form" class="ot-form">'+
 field('تاريخ بداية السريان','effectiveFrom','date','required')+
 field('معامل الأيام العادية','regularMultiplier','number','required min="1" max="5" step="0.01" value="1.5"')+
 field('معامل الجمعة','fridayMultiplier','number','required min="1" max="5" step="0.01" value="2"')+
 field('معامل العطلة الرسمية','holidayMultiplier','number','required min="1" max="5" step="0.01" value="2"')+
 field('أقصى ساعات الوردية','maxShiftHours','number','min="1" max="24" step="0.5" value="12"')+
 field('الراحة الدنيا بين الورديات (ساعة)','minRestHours','number','min="0" max="48" step="0.5" value="0"')+
 field('الحد اليومي للساعات (اختياري)','maxDailyHours','number','min="0.1" step="0.5"')+
 field('الحد الأسبوعي للساعات (اختياري)','maxWeeklyHours','number','min="0.1" step="0.5"')+
 field('الحد الشهري للساعات (اختياري)','maxMonthlyHours','number','min="0.1" step="0.5"')+
 '<label class="ot-field"><span>التكليف المسبق</span><select name="requirePreapproval"><option value="false">غير إلزامي</option><option value="true">إلزامي قبل تسجيل الوردية</option></select></label>'+
 textarea('سبب إصدار السياسة','reason','required')+
 '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">حفظ إصدار السياسة</button></div></form>')+
 panel('سجل إصدارات السياسات',settings.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الإصدار</th><th>تاريخ السريان</th><th>عادي</th><th>جمعة</th><th>عيد</th><th>سبب التعديل</th></tr></thead><tbody>'+
 settings.map(function(s){return '<tr><td>'+esc(s.version_no)+'</td><td>'+day(s.effective_from)+'</td><td>'+esc(s.regular_multiplier)+'</td><td>'+esc(s.friday_multiplier)+'</td><td>'+esc(s.holiday_multiplier)+'</td><td>'+esc(s.reason)+'</td></tr>';}).join('')+
 '</tbody></table></div>':empty('لم تُسجل إصدارات السياسة.'));
}
async function renderHolidays(){
 await loadHolidays();
 viewRoot.innerHTML=panel('إضافة عطلة رسمية','<form id="ot-holiday-form" class="ot-form">'+
 field('اسم العطلة','name','text','required')+
 field('من تاريخ','startDate','date','required')+field('إلى تاريخ','endDate','date','required')+
 selectField('النطاق','departmentId',opt('','جميع الأقسام')+departments.map(function(d){return opt(d.department_id,d.name);}).join(''))+
 textarea('ملاحظات','notes')+'<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">إضافة العطلة</button></div></form>')+
 panel('العطل المسجلة',holidays.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>العطلة</th><th>من</th><th>إلى</th><th>النطاق</th><th>الحالة</th></tr></thead><tbody>'+
 holidays.map(function(h){return '<tr><td>'+esc(h.name)+'</td><td>'+day(h.start_date)+'</td><td>'+day(h.end_date)+'</td><td>'+esc((departments.find(function(d){return d.department_id===h.department_id;})||{}).name||'كل الأقسام')+'</td><td>'+(h.is_active?'فعالة':'موقوفة')+'</td></tr>';}).join('')+'</tbody></table></div>':empty('لا توجد عطل مسجلة.'));
}
async function renderRequests(){
 await loadEmployees();await loadRequests();
 var create=canHead()?panel('طلب تكليف مسبق','<form id="ot-request-form" class="ot-form">'+
 selectField('الموظف','employeeId',employeeOptions(),'required')+
 field('بداية التكليف','startLocal','datetime-local','required')+
 field('نهاية التكليف','endLocal','datetime-local','required')+
 textarea('غرض التكليف','purpose','required')+
 textarea('مبرر الحاجة إلى العمل الإضافي','justification','required')+
 '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">إرسال طلب التكليف</button></div></form>'):'';
 var rows=requests.filter(function(r){return canAdminReview()?r.status==='pending':true;});
 viewRoot.innerHTML=create+panel('طلبات التكليف',rows.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الموظف</th><th>القسم</th><th>الفترة</th><th>الغرض والمبرر</th><th>الساعات</th><th>الحالة</th><th></th></tr></thead><tbody>'+
 rows.map(function(r){var actions=canAdminReview()&&r.status==='pending'?button('اعتماد الطلب','review-request-approve',r.request_id,'small')+' '+button('رفض','review-request-reject',r.request_id,'small danger'):'';return '<tr><td>'+esc(r.employee_no)+' · '+esc(r.full_name)+'</td><td>'+esc(r.department_name)+'</td><td>'+esc(r.requested_start)+'<br>'+esc(r.requested_end)+'</td><td>'+esc(r.purpose)+'<br>'+esc(r.justification)+'</td><td>'+esc(r.estimated_hours)+'</td><td>'+esc(r.status)+'</td><td>'+actions+'</td></tr>';}).join('')+
 '</tbody></table></div>':empty('لا توجد طلبات تكليف.'));
}
function renderAudit(){
 viewRoot.innerHTML=panel('سجل التدقيق غير القابل للتعديل',logs.length?'<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>التاريخ</th><th>المستخدم</th><th>الدور</th><th>الإجراء</th><th>السبب</th><th>القيم</th></tr></thead><tbody>'+
 logs.map(function(l){return '<tr><td>'+esc(l.created_at)+'</td><td>'+esc(l.actor_name||'')+'</td><td>'+esc(roleLabels[l.actor_role]||l.actor_role)+'</td><td>'+esc(l.action)+'</td><td>'+esc(l.reason||'—')+'</td><td><details><summary>عرض</summary><pre>'+esc(JSON.stringify({old:l.old_value,new:l.new_value},null,2))+'</pre></details></td></tr>';}).join('')+
 '</tbody></table></div>':empty('لا توجد عمليات تدقيق بعد.'));
}
function renderReportPicker(){
 var selected=selectedBatch||'';
 viewRoot.innerHTML=panel('التقرير النهائي','<div class="ot-form">'+selectField('اختر الدفعة','reportBatch',batchOptions(selected))+
 '<div class="ot-actions"><button class="ot-btn primary" type="button" data-action="load-report">عرض التقرير</button></div></div><div id="ot-report-result"></div>');
}
function renderReport(data){
 reportData=data;var b=data.batch,days=data.days||[],people=data.employees||[];
 var html='<div class="ot-print-header"><h2>'+esc(b.companyName)+'</h2><h3>كشف العمل الإضافي — الدفعة رقم '+esc(b.batchNo)+'</h3><div>'+esc(b.departmentName)+' · '+esc(b.fromDate)+' إلى '+esc(b.toDate)+'</div></div>'+
 '<div class="ot-actions">'+button('طباعة A4','print-report')+' '+button('تنزيل Excel','export-report')+'</div>'+
 '<div class="ot-note">الساعات الفعلية والساعات المعادلة والمبلغ المستحق. تفاصيل الغرض متاحة في العمود الأخير. يطبع التقرير باتجاه أفقي A4 مع خانات التوقيع.</div>'+
 '<div class="ot-table-wrap"><table class="ot-table ot-matrix" id="ot-matrix"><thead><tr><th>الموظف</th><th>الرقم الوظيفي</th>'+
 days.map(function(d){return '<th>'+esc(d)+'</th>';}).join('')+'<th>فعلي</th><th>معادل</th><th>المستحق</th><th>الغرض</th></tr></thead><tbody>'+
 people.map(function(p){return '<tr><td>'+esc(p.fullName)+'</td><td>'+esc(p.employeeNo)+'</td>'+
 days.map(function(d){var c=p.cells[d];return '<td>'+(c?'<span title="'+esc(c.equivalentHours)+' ساعة معادلة · '+esc(c.amount)+'">'+esc(c.rawHours)+' س</span>':'—')+'</td>';}).join('')+
 '<td>'+esc(p.rawHours)+'</td><td>'+esc(p.equivalentHours)+'</td><td>'+esc(p.amount)+' '+esc(p.currencyCode)+'</td><td>'+esc((p.purposes||[]).join('؛ '))+'</td></tr>';}).join('')+
 '</tbody></table></div><div class="ot-signatures"><div>رئيس القسم<br><br><br>الاسم والتوقيع</div><div>الشؤون الإدارية<br><br><br>الاسم والتوقيع</div><div>مراجع الحسابات<br><br><br>الاسم والتوقيع</div></div>';
 $('#ot-report-result').innerHTML=html;
}
function renderBatches(){
 var create=canHead()?panel('إنشاء دفعة جديدة','<form id="ot-batch-form" class="ot-form">'+
 selectField('نوع الفترة','periodType',opt('daily','يومي')+opt('weekly','أسبوعي')+opt('monthly','شهري')+opt('custom','من تاريخ إلى تاريخ'))+
 field('من تاريخ','fromDate','date','required')+field('إلى تاريخ','toDate','date','required')+
 textarea('الغرض العام (اختياري)','purpose')+
 '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">إنشاء الدفعة</button></div></form>'):'';
 viewRoot.innerHTML=create+panel('الدفعات المسجلة',batchTable(batches));
}
async function showView(view){
 activeView=view;renderNav();message('');
 try{
  if(view==='dashboard'){var r=await api('/v1/dashboard');renderDashboard(r.totals);}
  else if(view==='batches'){await refreshBatches();renderBatches();}
  else if(view==='daily')await renderDaily();
  else if(view==='review'){await refreshBatches();renderReview();}
  else if(view==='employees'){await loadEmployees();renderEmployees();}
  else if(view==='users')await renderUsers();
  else if(view==='settings')await renderSettings();
  else if(view==='holidays')await renderHolidays();
  else if(view==='requests')await renderRequests();
  else if(view==='audit'){await loadLogs();renderAudit();}
  else if(view==='reports'){await refreshBatches();renderReportPicker();}
 }catch(e){viewRoot.innerHTML='<div class="ot-alert">'+esc(e.message)+'</div>';}
}
async function enter(id){
 selectedBatch=id;
 activeView=canHead()?'daily':'review';
 if(roleIs()==='system_admin'||roleIs()==='admin_affairs'||roleIs()==='auditor')activeView='reports';
 await showView(activeView);
}
async function handleAction(action,id){
 if(action==='next-day'){var form=$('#ot-shift-form');if(!form)return;['startLocal','endLocal'].forEach(function(name){var input=form.elements[name];if(!input||!input.value)return;var parts=input.value.split('T');var dateValue=new Date(parts[0]+'T00:00:00Z');dateValue.setUTCDate(dateValue.getUTCDate()+1);input.value=dateValue.toISOString().slice(0,10)+'T'+(parts[1]||'00:00');});message('تم الانتقال إلى اليوم التالي مع الاحتفاظ بوقت الوردية.','success');return;}
 if(action==='open-batch'){await enter(id);return;}
 if(action==='review-detail'){await renderReviewDetail(id);return;}
 if(action==='back-review'){await showView('review');return;}
 if(action==='open-report'){selectedBatch=id;await showView('reports');await loadReport(id);return;}
 if(action==='submit-batch'){
  if(!confirm('ترحيل الدفعة للشؤون الإدارية وقفلها عن رئيس القسم؟'))return;
  await api('/v1/batches/'+encodeURIComponent(id)+'/submit','POST',{});
  await refreshBatches();await showView('batches');message('تم ترحيل الدفعة إلى الشؤون الإدارية.','success');return;
 }
 if(action==='approve-batch'){
  if(!confirm('تأكيد اعتماد الدفعة ونقلها إلى المرحلة التالية؟'))return;
  await api('/v1/batches/'+encodeURIComponent(id)+'/review','POST',{action:'approve'});
  await refreshBatches();await showView('review');message('تم الاعتماد بنجاح.','success');return;
 }
 if(action==='return-batch'||action==='reject-batch'){
  var reason=prompt(action==='return-batch'?'اكتب سبب الإرجاع (إلزامي):':'اكتب سبب الرفض النهائي (إلزامي):');
  if(!reason||!reason.trim()){message('سبب الإجراء إلزامي.','error');return;}
  await api('/v1/batches/'+encodeURIComponent(id)+'/review','POST',{action:action==='return-batch'?'return':'reject',reason:reason.trim()});
  await refreshBatches();await showView('review');message('تم تسجيل الإجراء.','success');return;
 }
 if(action==='override-shift'){
  var factor=prompt('أدخل معامل التجاوز (من 1 إلى 5):','2');
  if(factor===null)return;
  var reason2=prompt('سبب تجاوز المعامل (إلزامي):');
  if(!reason2||!reason2.trim()){message('سبب التجاوز إلزامي.','error');return;}
  await api('/v1/shifts/'+encodeURIComponent(id)+'/override','POST',{multiplier:factor,reason:reason2.trim()});
  await renderReviewDetail(selectedBatch);message('تم تحديث الحساب الاستثنائي وتوثيق السبب.','success');return;
 }
 if(action==='toggle-user'){
  var active=!(window.__otUsers||[]).find(function(u){return u.user_id===id;})?.is_active;
  await api('/v1/users/'+encodeURIComponent(id),'PUT',{isActive:active});
  await renderUsers();message('تم تحديث حالة المستخدم.','success');return;
 }
 if(action==='review-request-approve'||action==='review-request-reject'){
  var why='';if(action==='review-request-reject'){why=prompt('سبب رفض التكليف:')||'';if(!why.trim())throw new Error('سبب الرفض إلزامي.');}
  await api('/v1/requests/'+encodeURIComponent(id)+'/review','POST',{action:action==='review-request-approve'?'approve':'reject',reason:why});
  await renderRequests();message('تم تحديث حالة طلب التكليف.','success');return;
 }
 if(action==='load-report'){
  var pick=$('select[name=reportBatch]');if(!pick||!pick.value){message('اختر دفعة أولاً.','error');return;}
  selectedBatch=pick.value;await loadReport(selectedBatch);return;
 }
 if(action==='print-report'){window.print();return;}
 if(action==='export-report'){await exportReport();return;}
}
async function loadReport(id){
 var r=await api('/v1/batches/'+encodeURIComponent(id)+'/report');renderReport(r);
}
async function exportReport(){
 if(!reportData)return;
 var centerToken=await TG.getIdToken();
 if(!centerToken)throw new Error('انتهت جلسة مركز الأدوات. سجّل الدخول مجدداً.');
 var response=await fetch('/api/overtime/v1/batches/'+encodeURIComponent(reportData.batch.batchId)+'/report.xlsx',{
  method:'GET',
  headers:{'Authorization':'Bearer '+centerToken,'X-Overtime-Session':serviceToken}
 });
 if(!response.ok){
  var payload=await response.json().catch(function(){return{};});
  throw new Error(payload&&payload.error&&payload.error.message||'تعذر إنشاء ملف Excel.');
 }
 var blob=await response.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='overtime-batch-'+reportData.batch.batchNo+'.xlsx';
 document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}
function conflictMessage(e){
 var text=e.message||'حدث خطأ.';
 if(e.conflict){text+=' · الدفعة المتعارضة #'+(e.conflict.batchNo||'?');if(e.conflict.employee)text+=' · '+e.conflict.employee;if(e.conflict.start)text+=' · '+e.conflict.start;}
 return text;
}
async function submitHandler(event){
 var form=event.target;if(!(form instanceof HTMLFormElement))return;
 event.preventDefault();if(form.dataset.busy==='1')return;form.dataset.busy='1';
 var submit=form.querySelector('[type=submit]');if(submit){submit.disabled=true;submit.dataset.label=submit.textContent;submit.textContent='جارٍ الحفظ…';}
 try{
  var d=formData(form);
  if(form.id==='ot-login-form'){
   loginMessage('جارٍ التحقق من الحساب…');
   var result=await api('/v1/auth/login','POST',{username:d.username,password:d.password});
   serviceToken=result.token;user=result.user;
   await openApp();loginForm.reset();loginMessage('');
  }else if(form.id==='ot-batch-form'){
   var r=await api('/v1/batches','POST',{periodType:d.periodType,fromDate:d.fromDate,toDate:d.toDate,purpose:d.purpose});
   selectedBatch=r.batch.batch_id;await refreshBatches();await showView('batches');message('تم إنشاء الدفعة رقم '+r.batch.batch_no+'.','success');
  }else if(form.id==='ot-shift-form'){
   var payload={employeeId:d.employeeId,startLocal:d.startLocal,endLocal:d.endLocal,purpose:d.purpose,notes:d.notes};
   var r2=await api('/v1/batches/'+encodeURIComponent(d.batchId)+'/shifts','POST',payload);
   selectedBatch=d.batchId;await renderDaily();var nextForm=$('#ot-shift-form');if(nextForm){nextForm.elements.batchId.value=d.batchId;nextForm.elements.employeeId.value=d.employeeId;nextForm.elements.startLocal.value=d.startLocal;nextForm.elements.endLocal.value=d.endLocal;nextForm.elements.purpose.value=d.purpose;nextForm.elements.notes.value=d.notes||'';}message('تم حفظ الوردية وحساب '+num(r2.shift.totals.rawHours)+' ساعة فعلية، '+num(r2.shift.totals.equivalentHours)+' ساعة معادلة، بقيمة '+num(r2.shift.totals.amount)+'. استخدم «إضافة اليوم التالي» لمتابعة اليوم التالي بنفس الموظف والغرض.','success');
  }else if(form.id==='ot-department-form'){
   await api('/v1/departments','POST',d);await loadBase();await renderEmployees();message('تمت إضافة القسم.','success');
  }else if(form.id==='ot-employee-form'){
   await api('/v1/employees','POST',d);await loadEmployees();await renderEmployees();message('تم حفظ الموظف.','success');
  }else if(form.id==='ot-user-form'){
   await api('/v1/users','POST',d);await renderUsers();message('تم إنشاء حساب المستخدم.','success');
  }else if(form.id==='ot-policy-form'){
   d.requirePreapproval=d.requirePreapproval==='true';
   ['maxDailyHours','maxWeeklyHours','maxMonthlyHours'].forEach(function(k){if(!d[k])delete d[k];});
   await api('/v1/settings','POST',d);await renderSettings();message('تم حفظ إصدار السياسة.','success');
  }else if(form.id==='ot-holiday-form'){
   await api('/v1/holidays','POST',d);await renderHolidays();message('تم تسجيل العطلة الرسمية.','success');
  }else if(form.id==='ot-request-form'){
   await api('/v1/requests','POST',d);await renderRequests();message('تم إرسال طلب التكليف.','success');
  }
 }catch(e){
  var m=conflictMessage(e);
  if(form.id==='ot-login-form')loginMessage(m,'error');else message(m,'error');
 }finally{
  form.dataset.busy='0';if(submit){submit.disabled=false;submit.textContent=submit.dataset.label||submit.textContent;}
 }
}
async function start(){
 $('#ot-logout').hidden=true;appBox.hidden=true;loginBox.hidden=false;loginMessage('');
 try{
  loginForm.addEventListener('submit',submitHandler);
  appBox.addEventListener('submit',submitHandler);
  nav.addEventListener('click',function(e){var b=e.target.closest('[data-view]');if(b)showView(b.dataset.view);});
  appBox.addEventListener('click',async function(e){
   var b=e.target.closest('[data-action]');if(!b)return;
   try{b.disabled=true;await handleAction(b.dataset.action,b.dataset.id||'');}
   catch(error){message(conflictMessage(error),'error');}
   finally{b.disabled=false;}
  });
  $('#ot-logout').addEventListener('click',function(){serviceToken='';user=null;company=null;appBox.hidden=true;loginBox.hidden=false;loginForm.reset();loginMessage('تم تسجيل الخروج من حساب الأجر الإضافي.');});
  
 }catch(e){loginMessage(e.message,'error');}
}
window.OvertimeApp={start:start};
})();