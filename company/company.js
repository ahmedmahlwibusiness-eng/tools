(function () {
'use strict';
var $ = function (selector) { return document.querySelector(selector); };
var base = String((window.TGC || {})['رابط خادم الذكاء الاصطناعي'] || '').replace(/\/+$/, '');
var token = '';
var companies = [];
var units = [];
var allowedUnits = [];
var employments = [];
var jobTitles = [];
var costCenters = [];
var grants = [];
var accountLinkRequests = [];
var setupGuideError = '';
var setupWizardIndex = null;
var setupWizardSkipped = {};
var setupWizardFinished = false;
var setupWizardSteps = [];
var selectedCompany = '';
var systemAdmin = false;
var labMode = true;
var moduleInfo = {
  accounting: {title:'الحسابات والمالية',description:'النظام المالي الرئيسي للشركة.',status:'يحتاج تأسيس دفتر الأستاذ والقيود اليومية والفترات المالية وربط المعاملات التشغيلية بحساباتها.',next:'يبدأ العمل بتثبيت دليل الحسابات على مستوى الشركة، ثم بناء القيود والترحيل وميزان المراجعة والقوائم المالية.'},
  hr: {title:'الموارد البشرية',description:'إدارة دورة حياة الموظف من التعيين إلى انتهاء الخدمة.',status:'توجد نواة لسجل الأشخاص وعلاقات العمل والهيكل الوظيفي والمسميات ومراكز التكلفة. الحضور والإجازات والرواتب والتقييمات تحتاج وحدات تشغيلية متكاملة.',next:'توسيع ملف الموظف، ثم الحضور والإجازات والرواتب والسلف والاستقطاعات والتدريب.'},
  inventory: {title:'المخازن والمخزون',description:'إدارة المواد وحركات المخزون على مستوى الشركة والفروع.',status:'لم تُبنَ بعد جداول الأصناف والمستودعات وحركات الاستلام والصرف والتحويل والجرد والتقييم في النواة المؤسسية.',next:'بناء دليل الأصناف والوحدات والمخازن ثم مستندات الحركة وبطاقات الصنف والتقييم.'},
  assets: {title:'الأصول الثابتة',description:'إدارة الممتلكات والأصول والعهد والإهلاك.',status:'لا توجد بعد دورة أصول تشغيلية متكاملة في قاعدة الشركة.',next:'تأسيس تصنيفات الأصول وسجل الأصل والإضافات والنقل والإهلاك والاستبعاد وربطها بالقيود.'},
  reports: {title:'التقارير والتحليل',description:'تقارير موحدة للإدارة المالية والتشغيلية.',status:'لن يتم توليد أرقام مالية قبل بناء وحدات المصدر والترحيل والمطابقة؛ حتى لا تظهر مؤشرات غير موثوقة.',next:'بناء تقارير الأستاذ والميزان والقوائم المالية ثم المخزون والأصول والموارد البشرية.'}
};
function say(message, bad) {
  var node = $('#company-auth-status');
  if (node) { node.textContent = message; node.classList.toggle('bad', !!bad); }
}
function api(path, method, body) {
  if (labMode) path = path.replace(/^\/api\/enterprise\/v1(?=\/|$)/, '/api/enterprise-lab/v1');
  var options = {method:method || 'GET',headers:{Authorization:'Bearer '+token}};
  if (body !== undefined) { options.headers['Content-Type']='application/json'; options.body=JSON.stringify(body); }
  return fetch(base+path,options).then(function (response) {
    return response.json().catch(function () { return {}; }).then(function (result) {
      if (!response.ok) throw new Error(result.error && result.error.message || 'تعذر تحميل بيانات الشركة ('+response.status+').');
      return result;
    });
  });
}
function renderCompanyOptions() {
  var select = $('#company-select'), current = selectedCompany;
  select.textContent = '';
  var empty = document.createElement('option'); empty.value=''; empty.textContent='اختر الشركة'; select.appendChild(empty);
  companies.forEach(function (company) {
    var option = document.createElement('option'); option.value=company.company_id;
    option.textContent=company.name+' · '+company.code; select.appendChild(option);
  });
  selectedCompany = companies.some(function (company) { return company.company_id===current; }) ? current : (companies[0] && companies[0].company_id || '');
  select.value=selectedCompany;
}
function renderBranches() {
  var select=$('#branch-select'),current=select.value;
  select.textContent='';
  var all=document.createElement('option');all.value='';all.textContent='كل الفروع';select.appendChild(all);
  units.filter(function (unit) { return unit.unit_type==='branch' && unit.status==='active'; }).forEach(function (unit) {
    var option=document.createElement('option');option.value=unit.org_unit_id;option.textContent=unit.name+' · '+unit.code;select.appendChild(option);
  });
  if(units.some(function(unit){return unit.org_unit_id===current;}))select.value=current;
  select.disabled=!units.some(function(unit){return unit.unit_type==='branch'&&unit.status==='active';});
}
function renderSummary() {
  var branchId=$('#branch-select').value;
  var visibleUnitIds=new Set();
  if(branchId){
    visibleUnitIds.add(branchId);
    var changed=true;
    while(changed){changed=false;units.forEach(function(unit){if(unit.parent_org_unit_id&&visibleUnitIds.has(unit.parent_org_unit_id)&&!visibleUnitIds.has(unit.org_unit_id)){visibleUnitIds.add(unit.org_unit_id);changed=true;}});}
  }
  var visibleEmployees=branchId?employments.filter(function(employee){return visibleUnitIds.has(employee.org_unit_id);}):employments;
  $('#metric-companies').textContent=String(companies.length);
  $('#metric-units').textContent=String(branchId?Array.from(visibleUnitIds).length:units.length);
  $('#metric-employees').textContent=String(visibleEmployees.length);
  var company=companies.find(function(item){return item.company_id===selectedCompany;});
  $('#setup-summary').textContent=company
    ? company.name+' ('+company.code+') · '+units.filter(function(x){return x.unit_type==='branch';}).length+' فروع · '+units.length+' وحدات تنظيمية · '+employments.length+' علاقات عمل.'
    : 'لا توجد شركة محددة. أنشئ الشركة أولاً من إعدادات الشركات.';
}
function loadCompany() {
  units=[];employments=[];jobTitles=[];costCenters=[];grants=[];accountLinkRequests=[];setupGuideError='';
  if(!selectedCompany){renderBranches();renderSummary();renderSetupGuide();return Promise.resolve();}
  var unitRequest=systemAdmin
    ? api('/api/enterprise/v1/org-units?companyId='+encodeURIComponent(selectedCompany))
    : Promise.resolve({orgUnits:(companies.find(function(company){return company.company_id===selectedCompany;})||{}).orgUnits||[]});
  return Promise.all([
    unitRequest,
    api('/api/enterprise/v1/employments?companyId='+encodeURIComponent(selectedCompany))
  ]).then(function(results){
    units=results[0].orgUnits||[];
    employments=results[1].employments||[];
    renderBranches();renderSummary();
    if(!systemAdmin){renderSetupGuide();return;}
    return Promise.all([
      api('/api/enterprise/v1/job-titles?companyId='+encodeURIComponent(selectedCompany)).catch(function(error){return {__error:error.message,items:[]};}),
      api('/api/enterprise/v1/cost-centers?companyId='+encodeURIComponent(selectedCompany)).catch(function(error){return {__error:error.message,items:[]};}),
      api('/api/enterprise/v1/grants?companyId='+encodeURIComponent(selectedCompany)).catch(function(error){return {__error:error.message,grants:[]};}),
      api('/api/enterprise/v1/account-link-requests?companyId='+encodeURIComponent(selectedCompany)).catch(function(error){return {__error:error.message,requests:[]};})
    ]).then(function(catalogs){
      jobTitles=Array.isArray(catalogs[0].items)?catalogs[0].items:[];
      costCenters=Array.isArray(catalogs[1].items)?catalogs[1].items:[];
      grants=Array.isArray(catalogs[2].grants)?catalogs[2].grants:[];
      accountLinkRequests=Array.isArray(catalogs[3].requests)?catalogs[3].requests:[];
      var failed=catalogs.filter(function(item){return item&&item.__error;}).map(function(item){return item.__error;});
      if(failed.length)setupGuideError=failed.join(' · ');
      renderSetupGuide();
    }).catch(function(error){
      setupGuideError=error.message||'تعذر قراءة بعض قوائم الإعداد.';
      renderSetupGuide();
    });
  });
}
function setupGrantHasAction(grant, action) {
  var today=new Date().toISOString().slice(0,10);
  if(!grant||grant.status!=='active'||grant.effect!=='allow'||grant.resource_type!=='tool'||grant.resource_id!=='enterprise_directory')return false;
  if(grant.valid_from&&grant.valid_from>today)return false;
  if(grant.valid_to&&grant.valid_to<today)return false;
  var actions=[];
  try{actions=JSON.parse(grant.actions_json||'[]')}catch(error){actions=[]}
  return Array.isArray(actions)&&actions.includes(action);
}
function setupGrantIncludesView(grant){return setupGrantHasAction(grant,'view')}
function setupGrantIncludesEdit(grant){return setupGrantHasAction(grant,'edit')}
function renderSetupGuide() {
  var panel=$('#setup-guide-panel');
  if(!panel)return;
  panel.hidden=!systemAdmin;
  if(!systemAdmin)return;
  var stepsBox=$('#setup-guide-steps');
  stepsBox.textContent='';
  var company=companies.find(function(item){return item.company_id===selectedCompany;})||null;
  var today=new Date().toISOString().slice(0,10);
  var activeUnits=units.filter(function(item){return item.status==='active'&&(!item.valid_from||item.valid_from<=today)&&(!item.valid_to||item.valid_to>=today);});
  var departments=activeUnits.filter(function(item){return item.unit_type==='department'||item.unit_type==='section';});
  var branches=activeUnits.filter(function(item){return item.unit_type==='branch';});
  var activeTitles=jobTitles.filter(function(item){return item.status==='active';});
  var activeCosts=costCenters.filter(function(item){return item.status==='active';});
  var activeEmployees=employments.filter(function(item){return ['active','on_leave'].includes(item.employment_status)&&(!item.valid_from||item.valid_from<=today)&&(!item.valid_to||item.valid_to>=today);});
  var hasViewGrant=grants.some(setupGrantIncludesView);
  var hasEditGrant=grants.some(setupGrantIncludesEdit);
  var checks=[
    !!company,
    departments.length>0,
    activeTitles.length>0,
    activeEmployees.length>0,
    hasViewGrant&&hasEditGrant
  ];
  var complete=checks.filter(Boolean).length;
  var total=checks.length;
  var percentage=Math.round((complete/total)*100);
  $('#setup-guide-progress-count').textContent=complete+' من '+total;
  $('#setup-guide-progress-bar').style.width=percentage+'%';
  $('#setup-guide-progress-label').textContent=company?'تهيئة '+company.name:'إعداد الشركة';
  var summary=$('#setup-guide-summary');
  summary.dataset.state=!company?'blocked':complete===total?'ready':'warning';
  if(!company) {
    summary.textContent='لم يتم اختيار شركة أو لم تُنشأ شركة بعد. ابدأ بإنشاء الشركة وتحديد عملتها الافتراضية، ثم تابع بقية الإعدادات.';
  } else if(complete===total) {
    summary.textContent='اكتملت مؤشرات الأساس الإداري للشركة. بقي اختبار ربط حساب موظف ومراجعة صلاحيات كل مدير. هذا لا يعني أن الحسابات أو المخزون أو الرواتب أصبحت جاهزة للتشغيل.';
  } else {
    summary.textContent='اكتمل '+complete+' من '+total+' من متطلبات الأساس الإداري. ابدأ بأول خطوة غير مكتملة، ثم حدّث اللوحة لمراجعة التقدم.';
  }
  if(setupGuideError){
    summary.dataset.state='warning';
    summary.textContent+=' تنبيه: تعذر التحقق من بعض القوائم؛ راجع اتصال الخادم قبل اعتبار أي خطوة مكتملة.';
  }
  var steps=[
    {number:'01',title:'بيانات الشركة',description:'ثبّت الاسم الرسمي ورمز الشركة والعملة الافتراضية قبل إنشاء بقية السجلات.',done:!!company,required:true,meta:company?'الشركة المحددة: '+company.name+' · '+company.code:'لا توجد شركة محددة.',action:'إعداد الشركة',href:'enterprise-admin.html?lab=1#ec-company-section'},
    {number:'02',title:'الفروع والهيكل التنظيمي',description:'أضف الفروع عند تعدد المواقع، ثم أنشئ الإدارات والأقسام واربط كل وحدة بوحدتها الأم.',done:departments.length>0,required:true,meta:activeUnits.length+' وحدة نشطة · '+branches.length+' فرع · '+departments.length+' إدارة/قسم',action:'بناء الهيكل',href:'enterprise-admin.html?lab=1#ec-unit-section'},
    {number:'03',title:'المسميات الوظيفية',description:'أنشئ المسميات المعتمدة لكل وظيفة قبل تسجيل علاقات العمل، واربط كل موظف بمسمى من الدليل.',done:activeTitles.length>0,required:true,meta:activeTitles.length+' مسمى وظيفي نشط',action:'إعداد المسميات',href:'enterprise-admin.html?lab=1#ec-catalog-section'},
    {number:'04',title:'مراكز التكلفة',description:'أنشئ مراكز التكلفة واربطها بالفروع والإدارات وفق دليل التكاليف المعتمد؛ هذه الخطوة مهمة للموازنة والتقارير.',done:activeCosts.length>0,required:false,meta:activeCosts.length+' مركز تكلفة نشط',action:'إعداد مراكز التكلفة',href:'enterprise-admin.html?lab=1#ec-catalog-section'},
    {number:'05',title:'الأشخاص والموظفون',description:'أنشئ سجل الشخص أولاً، ثم أنشئ علاقة العمل وحدد الرقم الوظيفي والقسم والمسمى ومركز التكلفة والمسؤول المباشر.',done:activeEmployees.length>0,required:true,meta:activeEmployees.length+' علاقة عمل نشطة من أصل '+employments.length,action:'إضافة سجل شخص',href:'enterprise-admin.html?lab=1#ec-person-section',secondaryAction:'إنشاء علاقة العمل',secondaryHref:'enterprise-admin.html?lab=1#ec-employment-section'},
    {number:'06',title:'صلاحيات المديرين',description:'امنح كل مدير صلاحية العرض أو التعديل على الشركة أو وحدته فقط. اختبر الصلاحية بحساب المدير نفسه قبل الاعتماد.',done:hasViewGrant&&hasEditGrant,required:true,meta:grants.filter(setupGrantIncludesView).length+' منحة عرض · '+grants.filter(setupGrantIncludesEdit).length+' منحة تعديل نشطة',action:'إعداد الصلاحيات',href:'enterprise-admin.html?lab=1#ec-grants-section'},
    {number:'07',title:'ربط حسابات الموظفين',description:'بعد إنشاء علاقة العمل، يرسل الموظف طلب ربط من حسابه باستخدام رمز الشركة والرقم الوظيفي. راجع الطلب وتحقق من الهوية قبل اعتماده.',done:false,required:false,meta:activeEmployees.length?'يبدأ بعد إنشاء الموظفين؛ لا تربط حساب المدير بسجل موظف تجريبي.':'أضف الموظفين أولاً ثم ابدأ ربط حساباتهم.',action:'مراجعة طلبات الربط',href:'enterprise-admin.html?lab=1#ec-links-section'}
  ];
  steps.forEach(function(step){
    var card=document.createElement('article');
    var state=step.done?'done':step.required?'blocked':'recommended';
    card.className='setup-step';card.dataset.state=state;
    var head=document.createElement('div');head.className='setup-step-head';
    var number=document.createElement('span');number.className='setup-step-number';number.textContent=step.done?'✓':step.number;head.appendChild(number);
    var status=document.createElement('span');status.className='setup-step-status';status.textContent=step.done?'مكتمل':step.required?'مطلوب':'موصى به';head.appendChild(status);
    card.appendChild(head);
    var title=document.createElement('h3');title.textContent=step.title;card.appendChild(title);
    var description=document.createElement('p');description.textContent=step.description;card.appendChild(description);
    var meta=document.createElement('div');meta.className='setup-step-meta';meta.textContent=step.meta;card.appendChild(meta);
    var actions=document.createElement('div');actions.className='setup-step-actions';
    var action=document.createElement('a');action.className='setup-step-action';action.href=step.href;action.textContent=step.action;actions.appendChild(action);
    if(step.secondaryAction&&step.secondaryHref){var secondary=document.createElement('a');secondary.className='setup-step-action secondary';secondary.href=step.secondaryHref;secondary.textContent=step.secondaryAction;actions.appendChild(secondary);}
    card.appendChild(actions);
    stepsBox.appendChild(card);
  });
  if(setupGuideError){
    var warning=document.createElement('div');warning.className='setup-guide-loading';warning.textContent='تعذر فحص بعض القوائم: '+setupGuideError+' · استخدم زر تحديث الحالة بعد مراجعة اتصال الخادم.';stepsBox.appendChild(warning);
  }
}
function showModule(id) {
  var info=moduleInfo[id];if(!info)return;
  $('#overview-view').hidden=true;$('#setup-view').hidden=true;$('#permissions-view').hidden=true;$('#module-view').hidden=false;
  $('#view-title').textContent=info.title;$('#view-description').textContent=info.description;
  $('#module-title').textContent=info.title;$('#module-description').textContent=info.description;
  $('#module-status').textContent=info.status+' '+info.next;
  document.querySelectorAll('[data-module]').forEach(function(button){button.classList.toggle('active',button.dataset.module===id);});
  document.querySelectorAll('[data-section]').forEach(function(link){link.classList.remove('active');});
}
function showSection(id) {
  $('#overview-view').hidden=id!=='overview';$('#setup-view').hidden=id!=='setup';$('#permissions-view').hidden=id!=='permissions';$('#module-view').hidden=true;
  var titles={overview:['لوحة الشركة','نظرة موحدة على الأنظمة والبيانات التابعة للشركة المحددة.'],setup:['الشركات والفروع','بيانات الشركة والوحدات التنظيمية المشتركة.'],permissions:['الصلاحيات وسير العمل','إدارة الوصول بحسب الشركة والفرع والوحدة والنظام والإجراء.']};
  var data=titles[id]||titles.overview;
  $('#view-title').textContent=data[0];$('#view-description').textContent=data[1];
  document.querySelectorAll('[data-section]').forEach(function(link){link.classList.toggle('active',link.dataset.section===id);});
  document.querySelectorAll('[data-module]').forEach(function(button){button.classList.remove('active');});
}
function login() {
  if(!window.TG||!TG.loggedIn()){say('سجّل الدخول بحساب مخوّل للوصول إلى نظام الشركة.');$('#company-login').hidden=false;return;}
  say('جارٍ التحقق من صلاحية الدخول ونطاق الشركة…');
  TG.getIdToken().then(function(value){
    if(!value)throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً.');
    token=value;
    // Ask the isolated Preview environment to identify its administrator directly.
    // This avoids relying on the production admin context for a Preview-only ERP portal.
    return api('/api/enterprise/v1/lab-access').then(function(){
      systemAdmin=true;
      return api('/api/enterprise/v1/companies');
    }).catch(function(){
      systemAdmin=false;
      return api('/api/enterprise/v1/my-scopes').then(function(scopes){
        companies=Array.isArray(scopes.companies)?scopes.companies:[];
        if(scopes.systemAdmin===true){
          systemAdmin=true;
          return api('/api/enterprise/v1/companies');
        }
        if(!companies.length) throw new Error('لا توجد شركة أو وحدة تنظيمية ممنوحة لحسابك. اطلب من مدير النظام منحك صلاحية الدخول إلى الشركة.');
        allowedUnits=companies.reduce(function(all,company){return all.concat(Array.isArray(company.orgUnits)?company.orgUnits:[]);},[]);
        return {companies:companies};
      });
    });
  }).then(function(result){
    companies=Array.isArray(result.companies)?result.companies:companies;
    ['#company-admin-setup-top','#company-admin-setup-module','#company-admin-setup-setup'].forEach(function(selector){var link=$(selector);if(link)link.hidden=!systemAdmin;});
    renderCompanyOptions();
    return loadCompany();
  }).then(function(){
    $('#company-auth').hidden=true;$('#company-workspace').hidden=false;
    $('#company-environment').textContent=systemAdmin?'بيئة معاينة · مدير النظام':'نطاق الشركة المصرح';
    $('#company-alert').textContent=systemAdmin?'هذه نسخة تأسيسية مستقلة. البيانات المؤسسية الحالية في قاعدة المعاينة، وليست قاعدة إنتاج.':'تُعرض لك الشركات والوحدات التي منحتك الإدارة صلاحية الوصول إليها فقط.';
  }).catch(function(error){say(error.message||'تعذر فتح نظام الشركة.',true);$('#company-login').hidden=false;});
}
$('#company-login').addEventListener('click',function(){if(window.TG)TG.goLogin();});
$('#company-select').addEventListener('change',function(){selectedCompany=this.value;loadCompany().catch(function(error){$('#company-alert').textContent=error.message;});});
$('#branch-select').addEventListener('change',renderSummary);
$('#setup-guide-refresh').addEventListener('click',function(){
  var button=this;button.disabled=true;button.textContent='جارٍ تحديث البيانات…';
  loadCompany().catch(function(error){$('#setup-guide-summary').textContent=error.message||'تعذر تحديث بيانات التهيئة.';$('#setup-guide-summary').dataset.state='blocked';})
    .finally(function(){button.disabled=false;button.textContent='تحديث حالة الإعداد';});
});
document.querySelectorAll('[data-module]').forEach(function(button){button.addEventListener('click',function(){showModule(button.dataset.module);});});
document.querySelectorAll('[data-section]').forEach(function(link){link.addEventListener('click',function(event){event.preventDefault();showSection(link.dataset.section);});});
document.addEventListener('DOMContentLoaded',function(){if(!base){say('إعداد رابط خادم الشركة غير متاح.',true);return;}login();});
})();