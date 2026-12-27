/* مركز تقارير الميزانية — صلاحيات ومشاركة وتصدير */
(function(){
'use strict';
const $=selector=>document.querySelector(selector);
const state={reports:[],current:null,detail:null,isManager:false,users:[],shareOptions:new Map()};
function workerBase(){return String(window.TGC&&TGC['رابط خادم الذكاء الاصطناعي']||'').replace(/\/$/,'')}
async function api(path,method='GET',body){
  const token=await TG.getIdToken();
  if(!token)throw new Error('انتهت جلسة الدخول. سجّل الدخول مرة أخرى.');
  const response=await fetch(workerBase()+path,{
    method,headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data&&data.error&&data.error.message||'تعذّر تنفيذ الطلب.');
  return data;
}
function esc(value){
  return String(value===null||value===undefined?'':value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function money(value,currency){
  const number=Number(value)||0;
  try{return new Intl.NumberFormat('ar-YE',{style:'currency',currency:currency||'YER',maximumFractionDigits:2}).format(number)}
  catch(_){return new Intl.NumberFormat('ar-YE',{maximumFractionDigits:2}).format(number)+' '+(currency||'')}
}
function number(value){return new Intl.NumberFormat('ar-YE',{maximumFractionDigits:2}).format(Number(value)||0)}
function percent(value){return value===null||value===undefined?'غير متاح':number(value)+'%'}
function date(value){if(!value)return '—';const parsed=new Date(value);return Number.isNaN(parsed.getTime())?'—':parsed.toLocaleString('ar-YE')}
function actor(value){
  if(!value)return 'غير مسجل';
  const name=String(value.displayName||value.username||value.email||'غير مسجل');
  const id=String(value.username||value.email||'');
  return id&&id!==name?name+' ('+id+')':name;
}
function notify(message,type){
  const box=$('#report-message');box.textContent=message;box.className='report-message '+(type||'');box.hidden=false;
  window.clearTimeout(state.messageTimer);state.messageTimer=window.setTimeout(()=>{box.hidden=true},6500);
}
function statusLabel(status){
  return ({approved:'معتمدة',pending:'قيد الاعتماد',returned:'معادة للتعديل',draft:'مسودة'})[status]||'غير محددة';
}
function renderList(){
  const box=$('#report-list');box.innerHTML='';
  $('#report-list-title').textContent=state.isManager?'كل تقارير الميزانيات':'التقارير التي شاركها المدير معك';
  $('#report-list-subtitle').textContent=state.isManager?'تابع حالة الميزانية وتقارير التنفيذ، وافتح لوحة التقرير أو أدر صلاحيات مشاركته.':'هذه التقارير للعرض وفق الصلاحيات التي حددها مدير النظام.';
  if(!state.reports.length){box.innerHTML='<div class="report-empty">لا توجد تقارير متاحة لهذا الحساب حالياً.</div>';return}
  state.reports.forEach(report=>{
    const item=document.createElement('article');item.className='report-card';
    const summary=report.summary||{},permissions=report.permissions||{};
    const status=report.approvalStatus||'approved';
    const meta=esc(report.companyName)+' · '+esc(report.fiscalYear)+' · '+esc(report.currency||'');
    item.innerHTML='<div class="report-card-head"><div><h3>'+esc(report.title)+'</h3><p>'+meta+'</p></div><span class="report-status '+esc(status)+'">'+esc(statusLabel(status))+'</span></div>'+
      '<div class="report-card-meta"><span>المصدر: '+esc(report.sourceMethod||'غير محدد')+'</span><span>الإصدار: '+esc(report.budgetVersion||1)+'</span>'+
      '<span>إعداد: '+esc(actor(report.createdBy))+'</span><span>'+(report.fiscalClosedAt?'السنة مقفلة ونهائية':'السنة غير مقفلة')+'</span></div>'+
      '<div class="report-card-kpis"><span>المخصص السنوي<b>'+esc(money(summary.annualAllocation,report.currency))+'</b></span>'+
      '<span>المصروف المعتمد<b>'+esc(money(summary.actual,report.currency))+'</b></span>'+
      '<span>الانحراف<b>'+esc(money(summary.variance,report.currency))+'</b></span></div>'+
      '<div class="report-card-actions"><button class="btn primary" type="button" data-open-report="'+esc(report.id)+'">فتح Dashboard</button>'+
      (permissions.canManageSharing?'<button class="btn" type="button" data-share-report="'+esc(report.id)+'">إدارة المشاركة</button>':'')+
      '</div>';
    box.appendChild(item);
  });
  box.querySelectorAll('[data-open-report]').forEach(button=>button.addEventListener('click',()=>openReport(button.dataset.openReport)));
  box.querySelectorAll('[data-share-report]').forEach(button=>button.addEventListener('click',()=>openReport(button.dataset.shareReport).then(()=>openShareDialog()).catch(()=>{})));
}
async function loadReports(){
  $('#report-list').innerHTML='<div class="report-empty">جارٍ تحديث قائمة التقارير…</div>';
  try{
    const data=await api('/api/budgets/reports');
    state.reports=Array.isArray(data.reports)?data.reports:[];
    state.isManager=data.isManager===true;
    renderList();
  }catch(error){$('#report-list').innerHTML='<div class="report-empty">'+esc(error.message)+'</div>';throw error}
}
function renderKpis(summary,currency,periods){
  const periodReports=(periods||[]).filter(item=>Number(item.periodIndex)>=0);
  const forecast=periodReports.length?(Number(summary.actual)||0)/periodReports.length*(Number(summary.periodCount)||0):null;
  const items=[
    ['إجمالي المخصص السنوي',money(summary.annualAllocation,currency),''],
    ['المخصص للفترات المعتمدة',money(summary.trackedAllocation,currency),''],
    ['المصروف الفعلي المعتمد',money(summary.actual,currency),''],
    ['الانحراف في الفترات المعتمدة',money(summary.variance,currency),Number(summary.variance)>0?'over':Number(summary.variance)<0?'saving':''],
    ['نسبة التنفيذ',percent(summary.executionRate),''],
    ['تغطية الفترات',number(summary.coveredPeriods||0)+' من '+number(summary.periodCount||0),''],
    ['تقدير سنوي خطي',forecast===null?'لا توجد فترات معتمدة':money(forecast,currency),''],
    ['تقارير بانتظار الاعتماد',number(summary.pendingReports||0),''],
    ['تقارير معادة للتعديل',number(summary.returnedReports||0),'']
  ];
  $('#report-kpis').innerHTML=items.map(item=>'<div class="report-kpi"><span>'+esc(item[0])+'</span><strong class="'+esc(item[2])+'">'+esc(item[1])+'</strong>'+(item[0]==='تقدير سنوي خطي'?'<small>تقدير أولي من متوسط الفترات المعتمدة، وليس التزاماً أو توقعاً مؤكداً.</small>':'')+'</div>').join('');
}
function renderAlerts(summary,previousYear,periods){
  const alerts=[];
  const covered=Number(summary.coveredPeriods)||0,total=Number(summary.periodCount)||0;
  if(total>covered)alerts.push({type:'warning',title:'فترات لم يكتمل اعتمادها',text:'المعتمد '+covered+' من '+total+' فترة؛ المتبقي '+(total-covered)+'.'});
  if(Number(summary.pendingReports)>0)alerts.push({type:'warning',title:'تقارير تنفيذ معلّقة',text:'هناك '+number(summary.pendingReports)+' تقرير بانتظار قرار مسؤول الاعتماد.'});
  if(Number(summary.returnedReports)>0)alerts.push({type:'warning',title:'تقارير تحتاج معالجة',text:'هناك '+number(summary.returnedReports)+' تقرير معاد للموظف للتعديل.'});
  if(Number(summary.variance)>0)alerts.push({type:'danger',title:'تجاوز المخصص للفترات المعتمدة',text:'المصروف تجاوز المخصص المعتمد بمقدار '+money(summary.variance, state.detail&&state.detail.budget.currency)+'.'});
  const periodReports=(periods||[]).filter(item=>Number(item.periodIndex)>=0);
  if(periodReports.length&&Number(summary.periodCount)>periodReports.length){
    const projection=(Number(summary.actual)||0)/periodReports.length*Number(summary.periodCount);
    if(projection>Number(summary.annualAllocation||0)){
      alerts.push({type:'danger',title:'مؤشر توقع تجاوز الموازنة',text:'التقدير الخطي يقارب '+money(projection,state.detail&&state.detail.budget.currency)+'، أعلى من المخصص السنوي. هذا مؤشر أولي يعتمد على متوسط الفترات المسجلة.'});
    }
  }
  if(previousYear&&!previousYear.isClosed)alerts.push({type:'warning',title:'بيانات السنة السابقة أولية',text:'السنة '+previousYear.fiscalYear+' لم تُقفل بعد؛ قد تتغير نتائجها قبل الإقفال النهائي.'});
  if(!alerts.length)alerts.push({type:'good',title:'لا توجد تنبيهات حالية',text:'لا تظهر تجاوزات أو تقارير معلّقة أو فترات ناقصة ضمن البيانات المعتمدة المتاحة.'});
  $('#report-alerts').innerHTML=alerts.map(item=>'<div class="report-alert '+item.type+'"><strong>'+esc(item.title)+'</strong>'+esc(item.text)+'</div>').join('');
}
function renderPeriods(periods,currency){
  const chart=$('#report-period-chart'),table=$('#report-period-table');
  const rows=Array.isArray(periods)?periods:[];
  if(!rows.length){
    chart.innerHTML='<div class="report-empty">لم يعتمد أي تقرير تنفيذ حتى الآن؛ ستظهر اتجاهات الفترات بعد اعتماد أول تقرير.</div>';
    table.innerHTML='';return;
  }
  const max=Math.max(1,...rows.flatMap(item=>[Number(item.allocation)||0,Number(item.actual)||0]));
  chart.innerHTML=rows.map(item=>{
    const planned=Math.max(2,(Number(item.allocation)||0)/max*120);
    const actual=Math.max(2,(Number(item.actual)||0)/max*120);
    return '<div class="report-period-column"><strong>'+esc(money(item.actual,currency))+'</strong><div class="report-period-bars" title="المخصص: '+esc(money(item.allocation,currency))+'، الفعلي: '+esc(money(item.actual,currency))+'"><i class="allocation" style="height:'+planned+'px"></i><i class="actual" style="height:'+actual+'px"></i></div><small>'+esc(item.periodLabel)+'</small></div>';
  }).join('');
  chart.innerHTML+='<div class="report-chart-legend"><span><i style="background:var(--c1);opacity:.45"></i>المخصص للفترة</span><span><i style="background:var(--c2)"></i>المصروف الفعلي</span></div>';
  const body=rows.map(item=>'<tr><td>'+esc(item.periodLabel)+'</td><td class="number">'+esc(money(item.allocation,currency))+'</td><td class="number">'+esc(money(item.actual,currency))+'</td><td class="number">'+esc(money(item.variance,currency))+'</td><td class="number">'+esc(percent(item.executionRate))+'</td><td>'+esc(actor(item.enteredBy))+'</td><td>'+esc(actor(item.approvedBy))+'</td></tr>').join('');
  table.innerHTML='<table class="report-table"><thead><tr><th>الفترة</th><th>المخصص المعتمد</th><th>المصروف الفعلي</th><th>الانحراف</th><th>نسبة التنفيذ</th><th>مدخل التنفيذ</th><th>المعتمد</th></tr></thead><tbody>'+body+'</tbody></table>';
}
function renderDepartments(items,currency){
  const box=$('#report-departments');
  if(!items||!items.length){box.innerHTML='<div class="report-empty">لا تتوفر بيانات تفصيلية للإدارات ضمن هذه الصلاحية.</div>';return}
  box.innerHTML='<table class="report-table"><thead><tr><th>الإدارة</th><th>عدد البنود</th><th>المخصص السنوي</th><th>المخصص للفترات المعتمدة</th><th>المصروف الفعلي</th><th>الانحراف</th></tr></thead><tbody>'+
    items.map(item=>'<tr><td>'+esc(item.department)+'</td><td class="number">'+esc(item.accounts)+'</td><td class="number">'+esc(money(item.allocation,currency))+'</td><td class="number">'+esc(money(item.trackedAllocation??item.allocation,currency))+'</td><td class="number">'+esc(money(item.actual,currency))+'</td><td class="number">'+esc(money(item.variance,currency))+'</td></tr>').join('')+
    '</tbody></table>';
}
function renderAccounts(details,currency){
  const box=$('#report-accounts');
  const accounts=details&&Array.isArray(details.accounts)?details.accounts:[];
  if(!accounts.length){box.innerHTML='<div class="report-empty">لا توجد تفاصيل حسابات في التقرير.</div>';return}
  const rows=accounts.map(item=>'<tr><td>'+esc(item.code)+'</td><td>'+esc(item.name)+'</td><td>'+esc(item.department)+'</td><td class="number">'+esc(money(item.allocationAmount,currency))+'</td><td class="number">'+esc(money(item.trackedAllocationAmount,currency))+'</td><td class="number">'+esc(item.actualAmount===null?'—':money(item.actualAmount,currency))+'</td><td class="number">'+esc(item.varianceAmount===null?'—':money(item.varianceAmount,currency))+'</td></tr>').join('');
  box.innerHTML='<table class="report-table"><thead><tr><th>رمز الحساب</th><th>بند المصروف</th><th>الإدارة</th><th>المخصص السنوي</th><th>المخصص للفترات المعتمدة</th><th>المصروف الفعلي</th><th>الانحراف مقابل الفترات</th></tr></thead><tbody>'+rows+'</tbody></table>';
}
function renderComparison(previous,current,currency){
  const box=$('#report-year-comparison-content');
  if(!previous){box.innerHTML='<div class="report-empty">لا توجد ميزانية معتمدة للسنة السابقة للشركة والعملة نفسيهما؛ لن تُعرض مقارنة غير مكتملة أو غير متجانسة.</div>';return}
  const difference=Number(current.annualAllocation)-Number(previous.allocation);
  const actualDifference=Number(current.actual)-Number(previous.actual);
  box.innerHTML=[
    ['السنة السابقة',String(previous.fiscalYear)],
    ['حالة بيانات السنة السابقة',previous.isClosed?'مقفلة — بيانات نهائية':'غير مقفلة — بيانات أولية قابلة للتغيير'],
    ['تاريخ إقفال السنة السابقة',previous.fiscalClosedAt?date(previous.fiscalClosedAt):'لم تُقفل بعد'],
    ['مخصص السنة السابقة',money(previous.allocation,currency)],
    ['المصروف المعتمد للسنة السابقة',money(previous.actual,currency)],
    ['مخصص السنة الحالية',money(current.annualAllocation,currency)],
    ['المصروف المعتمد للسنة الحالية',money(current.actual,currency)],
    ['فرق المخصص السنوي',money(difference,currency)],
    ['فرق المصروف المعتمد',money(actualDifference,currency)],
    ['تقارير السنة السابقة',String(previous.reportCount||0)+' تقرير']
  ].map(item=>'<div class="report-comparison-item"><span>'+esc(item[0])+'</span><b>'+esc(item[1])+'</b></div>').join('');
}
function renderTimeline(budget,details){
  const items=[];
  (budget.approvalHistory||[]).forEach(event=>items.push({title:(event.stage||'مرحلة اعتماد الميزانية')+' — '+(event.decision==='approve'?'اعتماد':'إعادة للتعديل'),actor:event.actor,at:event.at,note:event.note||''}));
  if(budget.updatedByActor||budget.changeReasonBy){
    items.push({title:'آخر تعديل للمخصصات',actor:budget.changeReasonBy||budget.updatedByActor,at:budget.changeReasonAt||budget.updatedAt,note:budget.changeReason||'لم يسجل سبب التعديل'});
  }
  ((details&&details.varianceReports)||[]).forEach(report=>{
    items.push({title:'إنشاء تقرير تنفيذ '+(report.periodLabel||''),actor:report.createdBy,at:report.createdAt,note:'رقم التقرير '+(report.reportNumber||'—')});
    if(report.updatedByActor)items.push({title:'آخر إدخال أو تحديث لبيانات التنفيذ',actor:report.updatedByActor,at:report.entryUpdatedAt||report.createdAt,note:''});
    if(report.submittedBy)items.push({title:'إرسال تقرير التنفيذ للاعتماد',actor:report.submittedBy,at:report.submittedAt,note:''});
    (report.reviewHistory||[]).forEach(event=>items.push({title:event.decision==='approve'?'اعتماد تقرير التنفيذ':'إعادة تقرير التنفيذ للتعديل',actor:event.actor,at:event.at,note:event.note||''}));
  });
  items.sort((a,b)=>String(a.at||'').localeCompare(String(b.at||'')));
  const box=$('#report-approvals');
  box.innerHTML=items.length?items.reverse().map(item=>'<div class="report-timeline-item"><strong>'+esc(item.title)+'</strong><span>'+esc(actor(item.actor))+'</span><small>'+esc(date(item.at))+(item.note?' · '+esc(item.note):'')+'</small></div>').join(''):'<div class="report-empty">لا توجد أحداث اعتماد مسجلة لهذا التقرير حتى الآن.</div>';
}
function renderAccessLog(log){
  const box=$('#report-access-log');
  if(!log||!log.length){box.innerHTML='<div class="report-empty">لا توجد أحداث وصول مسجلة لهذا التقرير حتى الآن.</div>';return}
  box.innerHTML=log.map(item=>'<div class="report-timeline-item"><strong>'+esc(({summary_viewed:'عرض الملخص',details_viewed:'عرض التفاصيل',download:'تنزيل Excel',share_granted:'منح مشاركة',share_revoked:'سحب مشاركة',share_permissions_updated:'تعديل صلاحيات مشاركة',fiscal_year_closed:'إقفال السنة المالية',fiscal_year_reopened:'إعادة فتح السنة المالية'}[item.action]||item.action))+'</strong><span>'+esc(actor(item.actor))+'</span><small>'+esc(date(item.at))+(item.detail?' · '+esc(item.detail):'')+'</small></div>').join('');
}
function renderDetail(data){
  const budget=data.budget||{},summary=data.summary||{},permissions=data.permissions||{},details=data.details;
  state.detail=data;state.current=budget;
  const theme=budget.theme||{},root=document.documentElement;
  if(/^#[0-9a-f]{6}$/i.test(theme.primary||''))root.style.setProperty('--c1',theme.primary);
  if(/^#[0-9a-f]{6}$/i.test(theme.secondary||''))root.style.setProperty('--c2',theme.secondary);
  if(/^#[0-9a-f]{6}$/i.test(theme.accent||''))root.style.setProperty('--c3',theme.accent);

  $('#report-list-view').hidden=true;$('#report-detail-view').hidden=false;
  $('#report-title').textContent=budget.title||'تقرير الميزانية';
  $('#report-subtitle').textContent=(budget.companyName||'')+' · السنة المالية '+(budget.fiscalYear||'—')+' · '+(budget.currency||'');
  $('#report-company').textContent=budget.companyName||'—';
  $('#report-company-mark').textContent=(budget.companyName||'م')[0]||'م';
  $('#report-period-meta').textContent='السنة '+(budget.fiscalYear||'—')+' · '+(budget.periodType||'')+' · '+(budget.currency||'');
  $('#report-status').textContent=statusLabel(budget.approvalStatus)+(budget.fiscalClosedAt?' · السنة مقفلة':'');
  $('#report-status').className='report-status '+esc(budget.approvalStatus||'');
  $('#report-close-year').hidden=!permissions.canManageSharing||!!budget.fiscalClosedAt||(budget.approvalStatus||'approved')!=='approved';
  $('#report-reopen-year').hidden=!permissions.canManageSharing||!budget.fiscalClosedAt;
  $('#report-audit-strip').innerHTML=[
    '<span><b>أعد الميزانية:</b> '+esc(actor(budget.createdBy))+'</span>',
    '<span><b>اعتماد الميزانية:</b> '+esc(actor(budget.approvedBy))+' · '+esc(date(budget.approvedAt))+'</span>',
    '<span><b>طريقة الإنشاء:</b> '+esc(budget.sourceMethod||'غير محددة')+'</span>',
    '<span><b>المصدر:</b> '+esc(budget.sourceName||'مركز الأدوات')+'</span>',
    '<span><b>الإصدار:</b> '+esc(budget.budgetVersion||1)+' · <b>المراجعة:</b> '+esc(budget.revision||1)+'</span>',
    (budget.changeReasonBy||budget.updatedByActor)?'<span><b>آخر من عدّل المخصصات:</b> '+esc(actor(budget.changeReasonBy||budget.updatedByActor))+' · '+esc(date(budget.changeReasonAt||budget.updatedAt))+'</span>':'',
    budget.changeReason?'<span><b>سبب التعديل:</b> '+esc(budget.changeReason)+'</span>':'',
    budget.fiscalClosedAt?'<span><b>إقفال السنة:</b> '+esc(actor(budget.fiscalClosedBy))+' · '+esc(date(budget.fiscalClosedAt))+'</span>':'<span><b>حالة السنة:</b> غير مقفلة؛ نتائج السنة السابقة تُعد أولية حتى إقفالها</span>'
  ].join('');
  renderKpis(summary,budget.currency,data.periods);
  renderAlerts(summary,data.previousYear,data.periods);
  renderPeriods(data.periods,budget.currency);
  renderComparison(data.previousYear,summary,budget.currency);
  $('#report-departments-panel').hidden=!permissions.canViewDetails;
  $('#report-accounts-panel').hidden=!permissions.canViewDetails;
  if(permissions.canViewDetails){renderDepartments(data.departments,budget.currency);renderAccounts(details,budget.currency)}
  else{
    $('#report-departments').innerHTML='<div class="report-empty">المتاح لك هو ملخص التقرير واتجاه الفترات. لم يمنحك المدير صلاحية تفاصيل الحسابات والإدارات.</div>';
    $('#report-accounts').innerHTML='';
  }
  renderTimeline(budget,details);
  $('#report-access-panel').hidden=!permissions.canManageSharing;
  if(permissions.canManageSharing)renderAccessLog(data.reportAccessLog);
  $('#report-share-open').hidden=!permissions.canManageSharing;
  $('#report-download').hidden=!permissions.canDownload;
}
async function openReport(id){
  try{
    const data=await api('/api/budgets/'+encodeURIComponent(id)+'/report');
    renderDetail(data);
  }catch(error){notify(error.message,'error');throw error}
}
function returnToList(){
  $('#report-detail-view').hidden=true;$('#report-list-view').hidden=false;state.current=null;state.detail=null;
  loadReports().catch(()=>{});
}
async function exportReport(){
  const data=state.detail;
  if(!data||!data.permissions||!data.permissions.canDownload)return;
  const button=$('#report-download');button.disabled=true;
  try{
    await TG.lib('xlsx');
    await api('/api/budgets/'+encodeURIComponent(data.budget.id)+'/report/download','POST',{});
    const budget=data.budget,summary=data.summary||{},periods=data.periods||[],details=data.details;
    const latest=periods.slice().sort((a,b)=>String(b.approvedAt||'').localeCompare(String(a.approvedAt||'')))[0];
    const dashboardRows=[
      ['لوحة مؤشرات تقرير الميزانية'],
      ['اسم الميزانية',budget.title,'الشركة',budget.companyName],
      ['السنة المالية',budget.fiscalYear,'العملة',budget.currency,'الدورية',budget.periodType],
      ['إجمالي المخصص السنوي',summary.annualAllocation],
      ['المخصص للفترات المعتمدة',summary.trackedAllocation],
      ['المصروف الفعلي المعتمد',summary.actual],
      ['الانحراف للفترات المعتمدة',summary.variance],
      ['نسبة التنفيذ',summary.executionRate===null?'غير متاحة':summary.executionRate/100],
      ['الفترات المغطاة',summary.coveredPeriods+' من '+summary.periodCount],
      ['تقارير التنفيذ المعتمدة',summary.reportCount],
      ['أعد الميزانية',actor(budget.createdBy),'تاريخ الإنشاء',budget.createdAt],
      ['آخر مدخل/محدّث للتنفيذ',latest?actor(latest.enteredBy):'لا يوجد','تاريخ آخر تحديث',latest?latest.entryUpdatedAt||latest.approvedAt:''],
      ['آخر معتمد للتنفيذ',latest?actor(latest.approvedBy):'—'],
      ['اعتمد الميزانية',actor(budget.approvedBy),'تاريخ الاعتماد',budget.approvedAt],
      ['طريقة الإنشاء',budget.sourceMethod||'غير محددة'],
      ['آخر من عدّل المخصصات',actor(budget.changeReasonBy||budget.updatedByActor)],
      ['تاريخ آخر تعديل',budget.changeReasonAt||budget.updatedAt||''],
      ['سبب تعديل المخصصات',budget.changeReason||'لا يوجد تعديل موثق على النسخة الحالية'],
      ['مصدر النظام',budget.sourceName||'مركز الأدوات'],
      ['الإصدار',budget.budgetVersion||1,'رقم المراجعة',budget.revision||1],
      ['حالة إقفال السنة المالية',budget.fiscalClosedAt?'مقفلة ونهائية':'غير مقفلة — بيانات أولية'],
      ['تاريخ إقفال السنة المالية',budget.fiscalClosedAt||'لم تُقفل بعد'],
      ['المسؤول عن الإقفال',actor(budget.fiscalClosedBy)],
      ['تاريخ إعادة الفتح السابقة',budget.fiscalReopenedAt||''],
      ['المسؤول عن إعادة الفتح',actor(budget.fiscalReopenedBy)],
      ['مبرر إعادة الفتح',budget.fiscalReopenNote||''],
      ['تاريخ إنشاء ملف التقرير',new Date().toISOString()]
    ];
    if(data.previousYear){
      dashboardRows.push(['السنة السابقة',data.previousYear.fiscalYear]);
      dashboardRows.push(['حالة بيانات السنة السابقة',data.previousYear.isClosed?'نهائية — مقفلة':'أولية — غير مقفلة']);
      dashboardRows.push(['مخصص السنة السابقة',data.previousYear.allocation]);
      dashboardRows.push(['المصروف الفعلي للسنة السابقة',data.previousYear.actual]);
    }
    const wb=XLSX.utils.book_new();
    const dashboard=XLSX.utils.aoa_to_sheet(dashboardRows);
    dashboard['!cols']=[{wch:42},{wch:28},{wch:26},{wch:28},{wch:18},{wch:20}];
    if(typeof dashboardRows[7][1]==='number'&&dashboard.B8)dashboard.B8.z='0.00%';
    XLSX.utils.book_append_sheet(wb,dashboard,'لوحة المؤشرات');
    const periodRows=[['الفترة','المخصص المعتمد','المصروف الفعلي','الانحراف','نسبة التنفيذ','مدخل التنفيذ','المعتمد','تاريخ الاعتماد']];
    periods.forEach(item=>periodRows.push([item.periodLabel,item.allocation,item.actual,item.variance,item.executionRate===null?'':item.executionRate/100,
      actor(item.enteredBy),actor(item.approvedBy),item.approvedAt||'']));
    const periodSheet=XLSX.utils.aoa_to_sheet(periodRows);
    periodSheet['!cols']=[{wch:24},{wch:22},{wch:22},{wch:22},{wch:18},{wch:30},{wch:30},{wch:24}];
    for(let row=1;row<periodRows.length;row++){const cell=periodSheet['E'+(row+1)];if(cell&&typeof cell.v==='number')cell.z='0.00%'}
    XLSX.utils.book_append_sheet(wb,periodSheet,'مقارنة الفترات');
    if(details&&Array.isArray(details.accounts)){
      const rows=[['رمز الحساب','الحساب الرئيسي','بند المصروف','الإدارة','الفئة','المخصص السنوي','المخصص للفترات المعتمدة','المصروف الفعلي المعتمد','الانحراف مقابل الفترات']];
      details.accounts.forEach(item=>rows.push([item.code,item.parentCode,item.name,item.department,item.expenseCategory,item.allocationAmount,item.trackedAllocationAmount,item.actualAmount??'',item.varianceAmount??'']));
      const sheet=XLSX.utils.aoa_to_sheet(rows);
      sheet['!cols']=[{wch:18},{wch:18},{wch:36},{wch:27},{wch:24},{wch:22},{wch:24},{wch:24},{wch:22}];
      if(rows.length>1)sheet['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:rows.length-1,c:8}})};
      XLSX.utils.book_append_sheet(wb,sheet,'تفاصيل الحسابات');
      const execution=[['رقم التقرير','الفترة','الحالة','رمز الحساب','بند المصروف','الإدارة','المخصص للفترة','الفعلي','الانحراف','السبب','أعد التقرير','آخر مدخل/محدّث البيانات','أرسله','اعتمده','تاريخ آخر تحديث','تاريخ الاعتماد']];
      (details.varianceReports||[]).forEach(report=>(report.items||[]).forEach(item=>execution.push([
        report.reportNumber||'',report.periodLabel||'إجمالي السنة',report.status,item.code,item.name,item.department,item.allocationAmount,item.actualAmount??'',
        item.varianceAmount??'',item.reason||'',actor(report.createdBy),actor(report.updatedByActor||report.createdBy),actor(report.submittedBy),
        actor(report.approvedBy),report.entryUpdatedAt||report.createdAt||'',report.approvedAt||''
      ])));
      const executionSheet=XLSX.utils.aoa_to_sheet(execution);
      executionSheet['!cols']=[{wch:14},{wch:24},{wch:16},{wch:18},{wch:32},{wch:26},{wch:20},{wch:20},{wch:20},{wch:48},{wch:28},{wch:30},{wch:28},{wch:28},{wch:24},{wch:24}];
      if(execution.length>1)executionSheet['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:execution.length-1,c:13}})};
      XLSX.utils.book_append_sheet(wb,executionSheet,'بيانات التنفيذ');
    }
    const approvalRows=[['نوع السجل','المرحلة أو التقرير','القرار','منفذ الإجراء','التاريخ','الملاحظة']];
    (budget.approvalHistory||[]).forEach(item=>approvalRows.push(['اعتماد الميزانية',item.stage||'',item.decision==='approve'?'اعتماد':'إعادة للتعديل',actor(item.actor),item.at||'',item.note||'']));
    ((details&&details.varianceReports)||[]).forEach(report=>(report.reviewHistory||[]).forEach(item=>approvalRows.push(['اعتماد التنفيذ',report.periodLabel||'',item.decision==='approve'?'اعتماد':'إعادة للتعديل',actor(item.actor),item.at||'',item.note||''])));
    const approvalSheet=XLSX.utils.aoa_to_sheet(approvalRows);
    approvalSheet['!cols']=[{wch:22},{wch:27},{wch:20},{wch:30},{wch:24},{wch:55}];
    XLSX.utils.book_append_sheet(wb,approvalSheet,'سجل الاعتمادات');
    if(data.permissions.canManageSharing&&Array.isArray(data.reportAccessLog)){
      const accessRows=[['الحدث','المستخدم','التاريخ','التفاصيل']];
      data.reportAccessLog.forEach(item=>accessRows.push([item.action,actor(item.actor),item.at||'',item.detail||'']));
      const accessSheet=XLSX.utils.aoa_to_sheet(accessRows);
      accessSheet['!cols']=[{wch:28},{wch:32},{wch:24},{wch:55}];
      XLSX.utils.book_append_sheet(wb,accessSheet,'سجل الوصول');
    }
    wb.Workbook=wb.Workbook||{};wb.Workbook.CalcPr={calcMode:'auto',fullCalcOnLoad:true,forceFullCalc:true};
    const safe=String(budget.companyName||'الشركة').replace(/[\\/:*?"<>|]/g,'-');
    XLSX.writeFile(wb,'تقرير-ميزانية-'+safe+'-'+budget.fiscalYear+'.xlsx');
    notify('تم إنشاء Excel متضمناً Dashboard وبيانات التنفيذ وسجل الاعتمادات.','good');
  }catch(error){notify(error.message||'تعذّر تصدير التقرير.','error')}
  finally{button.disabled=false}
}
async function closeFiscalYear(){
  if(!state.detail||!state.detail.permissions.canManageSharing)return;
  const budget=state.detail.budget;
  if(!window.confirm('سيتم إقفال السنة المالية '+budget.fiscalYear+' نهائياً. يجب أن تكون تقارير التنفيذ المعتمدة قد غطّت جميع الفترات، وألا توجد تقارير مفتوحة. بعد الإقفال لن يمكن تعديل الميزانية أو إضافة تنفيذ جديد حتى إعادة فتحها بسبب موثق. هل تؤكد؟'))return;
  const button=$('#report-close-year');button.disabled=true;
  try{
    const result=await api('/api/budgets/'+encodeURIComponent(budget.id)+'/report/close','POST',{});
    notify(result.message||'تم إقفال السنة المالية.','good');
    await openReport(budget.id);await loadReports();
  }catch(error){notify(error.message,'error')}
  finally{button.disabled=false}
}
async function reopenFiscalYear(){
  if(!state.detail||!state.detail.permissions.canManageSharing)return;
  const budget=state.detail.budget;
  const note=String(window.prompt('اكتب المبرر الذي يوضح سبب إعادة فتح السنة المالية (5 أحرف على الأقل):')||'').trim();
  if(note.length<5){notify('يجب تسجيل مبرر واضح قبل إعادة فتح السنة.','error');return}
  const button=$('#report-reopen-year');button.disabled=true;
  try{
    const result=await api('/api/budgets/'+encodeURIComponent(budget.id)+'/report/reopen','POST',{note});
    notify(result.message||'تمت إعادة فتح السنة المالية.','good');
    await openReport(budget.id);await loadReports();
  }catch(error){notify(error.message,'error')}
  finally{button.disabled=false}
}
async function openShareDialog(){
  if(!state.detail||!state.detail.permissions.canManageSharing)return;
  state.shareOptions=new Map();
  (state.detail.reportShares||[]).forEach(item=>state.shareOptions.set(item.userKey,{view:item.view===true,details:item.canViewDetails===true,download:item.canDownload===true}));
  $('#report-share-name').textContent=(state.detail.budget.title||'')+' — '+(state.detail.budget.companyName||'');
  $('#report-share-search').value='';$('#report-share-panel').hidden=false;document.body.style.overflow='hidden';
  try{
    const data=await api('/api/budgets/users');state.users=data.users||[];renderShareUsers();
  }catch(error){$('#report-share-users').innerHTML='<div class="report-empty">'+esc(error.message)+'</div>'}
}
function renderShareUsers(){
  const query=String($('#report-share-search').value||'').toLowerCase().trim();
  const users=state.users.filter(user=>(String(user.displayName||'')+' '+String(user.username||'')+' '+String(user.email||'')).toLowerCase().includes(query));
  $('#report-share-count').textContent=users.length+' عضو';
  const box=$('#report-share-users');box.innerHTML='';
  if(!users.length){box.innerHTML='<div class="report-empty">لا يوجد أعضاء مطابقون للبحث.</div>';return}
  users.forEach(user=>{
    const key=String(user.key||''),value=state.shareOptions.get(key)||{view:false,details:false,download:false};
    const row=document.createElement('div');row.className='report-share-user';
    row.innerHTML='<div><strong>'+esc(user.displayName||user.username||user.email)+'</strong><small>'+esc(user.username||user.email||'')+'</small></div>'+
      '<label><input type="checkbox" data-share-key="'+esc(key)+'" data-share-type="view" '+(value.view?'checked':'')+'> مشاهدة الملخص</label>'+
      '<label><input type="checkbox" data-share-key="'+esc(key)+'" data-share-type="details" '+(value.details?'checked':'')+' '+(!value.view?'disabled':'')+'> تفاصيل الحسابات</label>'+
      '<label><input type="checkbox" data-share-key="'+esc(key)+'" data-share-type="download" '+(value.download?'checked':'')+' '+(!value.view?'disabled':'')+'> تنزيل Excel</label>';
    box.appendChild(row);
  });
  box.querySelectorAll('[data-share-key]').forEach(input=>input.addEventListener('change',()=>{
    const key=input.dataset.shareKey,type=input.dataset.shareType;
    const value=state.shareOptions.get(key)||{view:false,details:false,download:false};
    value[type]=input.checked;
    if(type==='view'&&!input.checked){value.details=false;value.download=false}
    state.shareOptions.set(key,value);
    const row=input.closest('.report-share-user');
    row.querySelectorAll('[data-share-key]').forEach(control=>{
      if(control.dataset.shareType!=='view')control.disabled=!value.view;
      if(control.dataset.shareType==='details')control.checked=value.details;
      if(control.dataset.shareType==='download')control.checked=value.download;
    });
  }));
}
async function saveSharing(){
  if(!state.detail||!state.detail.permissions.canManageSharing)return;
  const button=$('#report-share-save');button.disabled=true;
  try{
    const shares=[...state.shareOptions.entries()].filter(([,value])=>value.view).map(([userKey,value])=>({
      userKey,view:true,canViewDetails:value.details===true,canDownload:value.download===true
    }));
    const response=await api('/api/budgets/'+encodeURIComponent(state.detail.budget.id)+'/report/sharing','POST',{shares});
    state.detail.reportShares=response.shares||[];
    closeShareDialog();
    notify(response.message||'تم حفظ صلاحيات مشاركة التقرير.','good');
    await openReport(state.detail.budget.id);
    await loadReports();
  }catch(error){notify(error.message,'error')}
  finally{button.disabled=false}
}
function closeShareDialog(){$('#report-share-panel').hidden=true;document.body.style.overflow=''}
async function init(){
  const token=await TG.getIdToken();if(!token){TG.goLogin();return}
  const access=await api('/api/budgets/access');
  if(!access.canUse){notify('لم يمنحك مدير النظام صلاحية استخدام أداة الميزانية.','error');$('#report-list').innerHTML='<div class="report-empty">لا تتوفر صلاحية استخدام هذه الصفحة.</div>';return}
  await loadReports();
}
$('#report-refresh').addEventListener('click',()=>loadReports().catch(error=>notify(error.message,'error')));
$('#report-back').addEventListener('click',returnToList);
$('#report-download').addEventListener('click',exportReport);
$('#report-share-open').addEventListener('click',openShareDialog);
$('#report-close-year').addEventListener('click',closeFiscalYear);
$('#report-reopen-year').addEventListener('click',reopenFiscalYear);
$('#report-share-save').addEventListener('click',saveSharing);
$('#report-share-search').addEventListener('input',renderShareUsers);
document.querySelectorAll('[data-close-report-share]').forEach(item=>item.addEventListener('click',closeShareDialog));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('#report-share-panel').hidden)closeShareDialog()});
window.addEventListener('load',()=>init().catch(error=>{
  notify(error.message,'error');
  if(/سجّل الدخول|انتهت جلسة/.test(error.message))TG.goLogin();
}),{once:true});
})();