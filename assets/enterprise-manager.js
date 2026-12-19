(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var base=String((window.TGC||{})['رابط خادم الذكاء الاصطناعي']||'').trim().replace(/\/+$/,'');
var labMode=new URLSearchParams(window.location.search).get('lab')==='1';
var token='',companies=[],selected='',currentCompany=null,employees=[],loading=false;
var unitTypes={branch:'فرع',department:'إدارة',section:'قسم',team:'فريق',other:'أخرى'};
var statusNames={active:'على رأس العمل',on_leave:'إجازة',ended:'منتهية'};
function say(message,kind){var box=$('em-status');box.textContent=message;box.className='em-status'+(kind?' '+kind:'')}
function node(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n}
function addOption(select,value,label){var o=document.createElement('option');o.value=value;o.textContent=label;select.appendChild(o)}
async function api(path,method,data){
 if(labMode)path=path.replace(/^\/api\/enterprise\/v1(?=\/|$)/,'/api/enterprise-lab/v1');
 var options={method:method||'GET',headers:{Authorization:'Bearer '+token}};
 if(data!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(data)}
 var response=await fetch(base+path,options);
 var payload=await response.json().catch(function(){return{}});
 if(!response.ok)throw new Error(payload.error&&payload.error.message||'تعذر تنفيذ الطلب ('+response.status+')');
 return payload;
}
function canEditEmployee(employee){
 if(!currentCompany||!currentCompany.canEdit)return false;
 var id=String(employee.org_unit_id||'');
 if(!id)return currentCompany.canEditUnassigned===true;
 return (currentCompany.editableOrgUnits||[]).some(function(u){return u.org_unit_id===id});
}
function companyLabel(company){return company.name+' · '+company.code}
function renderCompanies(){
 var select=$('em-company'),old=selected;select.textContent='';
 addOption(select,'','اختر الشركة');
 companies.forEach(function(c){addOption(select,c.company_id,companyLabel(c))});
 selected=companies.some(function(c){return c.company_id===old})?old:(companies[0]&&companies[0].company_id||'');
 select.value=selected;
 currentCompany=companies.find(function(c){return c.company_id===selected})||null;
 renderScope();
}
function renderScope(){
 var note=$('em-scope-note');
 if(!currentCompany){note.textContent='لا توجد شركة محددة.';return}
 var wide=currentCompany.companyWide===true?'عرض على مستوى الشركة':'عرض ضمن الوحدات الممنوحة';
 var edit=currentCompany.canEdit?'التعديل متاح ضمن نطاق تعديل مستقل':'العرض فقط؛ لا توجد صلاحية تعديل';
 note.textContent=wide+' · '+edit;
}
function employeeMeta(employee){
 var unit=employee.org_unit_name||'بدون قسم';
 return (employee.job_title||'بدون مسمى')+' · '+unit+' · '+(employee.valid_from||'');
}
function renderHistory(employee,button){
 button.disabled=true;
 api('/api/enterprise/v1/employment-history?companyId='+encodeURIComponent(selected)+'&employmentId='+encodeURIComponent(employee.employment_id))
 .then(function(result){
  var labels={created:'إنشاء علاقة العمل',org_unit_changed:'تغيير القسم',job_title_changed:'تغيير المسمى الوظيفي',manager_changed:'تغيير المسؤول المباشر',cost_center_changed:'تغيير مركز التكلفة',status_changed:'تغيير الحالة',dates_changed:'تغيير التواريخ',employee_number_changed:'تغيير الرقم الوظيفي'};
  var lines=(result.history||[]).map(function(item){return (labels[item.change_type]||item.change_type)+' · '+item.effective_date+' · '+item.created_by});
  alert(lines.length?lines.join('\n'):'لا يوجد سجل تغييرات مسجل.');
 }).catch(function(error){say(error.message,'bad')}).finally(function(){button.disabled=false});
}
function makeEditor(employee,container){
 var editor=node('form','em-editor');
 var grid=node('div','em-grid');
 function field(labelText,control){
  var wrap=node('label','em-field',labelText);wrap.appendChild(control);grid.appendChild(wrap);return control;
 }
 var number=document.createElement('input');number.required=true;number.maxLength=40;number.dir='ltr';number.value=employee.employee_number||'';
 field('الرقم الوظيفي',number);
  var title=document.createElement('select');
  var availableTitles=Array.isArray(currentCompany.jobTitles)?currentCompany.jobTitles:[];
  addOption(title,'','اختر المسمى الوظيفي');
  availableTitles.forEach(function(item){addOption(title,item.job_title_id,item.name+' · '+item.code)});
  var currentCatalogTitle=availableTitles.find(function(item){
   return (employee.job_title_id&&item.job_title_id===employee.job_title_id)||String(item.name||'').trim()===String(employee.job_title||'').trim();
  });
  if(currentCatalogTitle)title.value=currentCatalogTitle.job_title_id;
  else if(employee.job_title){addOption(title,'__keep_current__',employee.job_title+' · المسمى الحالي غير موجود في الدليل');title.value='__keep_current__';}
  field('المسمى الوظيفي',title);
 var status=document.createElement('select');
 [['active','على رأس العمل'],['on_leave','إجازة'],['ended','منتهية']].forEach(function(item){addOption(status,item[0],item[1])});
 status.value=employee.employment_status||'active';field('حالة العمل',status);
 var from=document.createElement('input');from.type='date';from.required=true;from.value=employee.valid_from||'';
 field('تاريخ بداية العمل',from);
 var to=document.createElement('input');to.type='date';to.value=employee.valid_to||'';
 field('تاريخ نهاية العمل',to);
 var unit=document.createElement('select');
 if(currentCompany.canEditUnassigned)addOption(unit,'','بدون تحديد قسم');
 (currentCompany.editableOrgUnits||[]).forEach(function(u){addOption(unit,u.org_unit_id,(unitTypes[u.unit_type]||u.unit_type)+' · '+u.name)});
 unit.value=employee.org_unit_id||'';
 field('القسم / الوحدة',unit);
 editor.appendChild(grid);
 var actions=node('div','em-actions');actions.style.marginTop='.8rem';
 var save=node('button','em-btn primary','حفظ التعديلات');save.type='submit';
 var cancel=node('button','em-btn','إلغاء');cancel.type='button';cancel.addEventListener('click',function(){container.removeChild(editor)});
 actions.appendChild(save);actions.appendChild(cancel);editor.appendChild(actions);
 editor.addEventListener('submit',async function(event){
  event.preventDefault();
   var selectedJobTitle=availableTitles.find(function(item){return item.job_title_id===title.value});
   var keepingCurrentTitle=title.value==='__keep_current__';
   if(!number.value.trim()||(!selectedJobTitle&&!keepingCurrentTitle)||!from.value){say('اختر مسمى وظيفياً من دليل الشركة وأكمل الرقم وتاريخ بداية العمل.','bad');return}
  if(to.value&&to.value<from.value){say('تاريخ النهاية يجب ألا يسبق تاريخ البداية.','bad');return}
  if(!currentCompany.canEditUnassigned&&!unit.value){say('يجب اختيار وحدة تنظيمية تقع ضمن نطاق تعديلك.','bad');return}
  save.disabled=true;
  try{
   await api('/api/enterprise/v1/employments/'+encodeURIComponent(employee.employment_id)+'?companyId='+encodeURIComponent(selected),'PUT',{
    var updatePayload={
     employeeNumber:number.value.trim(),
     employmentStatus:status.value,
     validFrom:from.value,
     validTo:to.value||null,
     orgUnitId:unit.value||null
    };
    if(selectedJobTitle){
     updatePayload.jobTitleId=selectedJobTitle.job_title_id;
     updatePayload.jobTitle=selectedJobTitle.name;
    }
    await api('/api/enterprise/v1/employments/'+encodeURIComponent(employee.employment_id)+'?companyId='+encodeURIComponent(selected),'PUT',updatePayload);
   say('تم حفظ تعديل الموظف وتسجيل التغيير في السجل.','good');
   await loadEmployees();
  }catch(error){say(error.message,'bad')}
  finally{save.disabled=false}
 });
 container.appendChild(editor);
}
function renderEmployees(){
 var box=$('em-employees');box.textContent='';
 var query=$('em-search').value.trim().toLocaleLowerCase();
 var rows=employees.filter(function(e){
  if(!query)return true;
  return String(e.employee_number||'').toLocaleLowerCase().includes(query)||String(e.display_name||'').toLocaleLowerCase().includes(query);
 });
 $('em-count').textContent='عدد السجلات المعروضة: '+rows.length+' من '+employees.length;
 if(!selected||!rows.length){box.appendChild(node('div','em-empty',selected?'لا توجد سجلات تطابق البحث.':'اختر شركة لعرض الموظفين.'));return}
 rows.forEach(function(employee){
  var card=node('article','em-person');
  var top=node('div','em-person-top');
  var info=node('div','');
  info.appendChild(node('div','em-name',(employee.employee_number||'—')+' · '+(employee.display_name||'موظف')));
  info.appendChild(node('small','em-meta',employeeMeta(employee)));
  top.appendChild(info);
  var state=node('span','em-pill'+(employee.employment_status==='ended'?' off':''),statusNames[employee.employment_status]||employee.employment_status||'غير محدد');
  top.appendChild(state);card.appendChild(top);
  var actions=node('div','em-actions');actions.style.marginTop='.65rem';
  var history=node('button','em-btn','سجل التغييرات');history.type='button';history.addEventListener('click',function(){renderHistory(employee,history)});actions.appendChild(history);
  if(canEditEmployee(employee)){
   var edit=node('button','em-btn primary','تعديل البيانات');edit.type='button';
   edit.addEventListener('click',function(){
    var existing=card.querySelector('.em-editor');
    if(existing){existing.remove();edit.textContent='تعديل البيانات';return}
    card.querySelectorAll('.em-editor').forEach(function(x){x.remove()});
    makeEditor(employee,card);edit.textContent='إغلاق التعديل';
   });
   actions.appendChild(edit);
  }
  card.appendChild(actions);box.appendChild(card);
 });
}
async function loadEmployees(){
 if(!selected){employees=[];renderEmployees();return}
 loading=true;
 try{
  var result=await api('/api/enterprise/v1/employments?companyId='+encodeURIComponent(selected));
  employees=Array.isArray(result.employments)?result.employments:[];
  renderEmployees();
 }finally{loading=false}
}
async function loadScopes(){
 var result=await api('/api/enterprise/v1/my-scopes');
 if(result.systemAdmin){$('em-app').hidden=false;say('أنت مدير النظام. استخدم لوحة إدارة المؤسسات لإدارة الشركات والمنح.');var link=node('a','em-btn primary','فتح إدارة المؤسسات');link.href='enterprise-admin.html';$('em-status').appendChild(document.createTextNode(' '));$('em-status').appendChild(link);return}
 companies=Array.isArray(result.companies)?result.companies:[];
 $('em-app').hidden=false;renderCompanies();
 if(!companies.length){say('لا توجد لديك حالياً صلاحية عرض دليل أي شركة. اطلب من مدير النظام منحك صلاحية على الشركة أو القسم.');renderEmployees();return}
 await loadEmployees();
 say('تم تحميل الشركات والموظفين ضمن نطاق الصلاحيات المسجل لحسابك.','good');
}
$('em-company').addEventListener('change',async function(){
 selected=this.value;currentCompany=companies.find(function(c){return c.company_id===selected})||null;renderScope();
 try{await loadEmployees();say('تم تحديث قائمة الموظفين حسب الشركة المحددة.','good')}catch(error){say(error.message,'bad')}
});
$('em-search').addEventListener('input',renderEmployees);
$('em-refresh').addEventListener('click',async function(){
 if(loading)return;this.disabled=true;
 try{await loadScopes()}catch(error){say(error.message,'bad')}finally{this.disabled=false}
});
document.addEventListener('DOMContentLoaded',async function(){
 if(!base){say('رابط خادم الأدوات غير مضبوط في إعدادات الموقع.','bad');return}
 if(!window.TG||!TG.loggedIn()){
  say('سجّل الدخول أولاً لعرض نطاق صلاحياتك.');
  var button=node('button','em-btn primary','تسجيل الدخول');button.type='button';button.addEventListener('click',function(){TG&&TG.goLogin()});
  $('em-status').appendChild(document.createTextNode(' '));$('em-status').appendChild(button);return;
 }
 try{
  token=await TG.getIdToken();
  if(!token)throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً.');
  await loadScopes();
 }catch(error){say(error.message,'bad')}
});
})();