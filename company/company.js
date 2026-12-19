(function () {
'use strict';
var $ = function (selector) { return document.querySelector(selector); };
var base = String((window.TGC || {})['رابط خادم الذكاء الاصطناعي'] || '').replace(/\/+$/, '');
var token = '';
var companies = [];
var units = [];
var allowedUnits = [];
var employments = [];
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
  units=[];employments=[];
  if(!selectedCompany){renderBranches();renderSummary();return Promise.resolve();}
  var unitRequest=systemAdmin
    ? api('/api/enterprise/v1/org-units?companyId='+encodeURIComponent(selectedCompany))
    : Promise.resolve({orgUnits:(companies.find(function(company){return company.company_id===selectedCompany;})||{}).orgUnits||[]});
  return Promise.all([
    unitRequest,
    api('/api/enterprise/v1/employments?companyId='+encodeURIComponent(selectedCompany))
  ]).then(function(results){units=results[0].orgUnits||[];employments=results[1].employments||[];renderBranches();renderSummary();});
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
document.querySelectorAll('[data-module]').forEach(function(button){button.addEventListener('click',function(){showModule(button.dataset.module);});});
document.querySelectorAll('[data-section]').forEach(function(link){link.addEventListener('click',function(event){event.preventDefault();showSection(link.dataset.section);});});
document.addEventListener('DOMContentLoaded',function(){if(!base){say('إعداد رابط خادم الشركة غير متاح.',true);return;}login();});
})();