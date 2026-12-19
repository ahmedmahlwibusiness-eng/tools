(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var base=String((window.TGC||{})['رابط خادم الذكاء الاصطناعي']||'').trim().replace(/\/+$/,'');
var token='',companies=[],units=[],people=[],employments=[],jobTitles=[],costCenters=[],grants=[],selected='';
var typeLabels={branch:'فرع',department:'إدارة',section:'قسم',team:'فريق / شعبة',other:'أخرى'};
function status(message,bad){$('ec-auth').textContent=message;$('ec-auth').className='ec-status'+(bad?' bad':'')}
function request(path,method,data){
 return fetch(base+path,{method:method||'GET',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined})
 .then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||'تعذّر تنفيذ الطلب ('+r.status+')');return j})});
}
function esc(v){return String(v==null?'':v)}
function companyOptions(){
 var select=$('ec-company-select'),old=selected;select.textContent='';
 var first=document.createElement('option');first.value='';first.textContent='اختر الشركة';select.appendChild(first);
 companies.forEach(function(c){var o=document.createElement('option');o.value=c.company_id;o.textContent=c.name+' · '+c.code;select.appendChild(o)});
 selected=companies.some(function(c){return c.company_id===old})?old:(companies[0]&&companies[0].company_id||'');
 select.value=selected;
}
async function loadCompanies(){
 var result=await request('/api/enterprise/v1/companies');
 companies=Array.isArray(result.companies)?result.companies:[];
 companyOptions();
 await loadPeople();
 if(selected){await loadUnits();await loadEmployments();await loadCatalogs();await loadGrants();await loadAccountLinkRequests()}else{renderUnits();renderEmployments()}
}
function renderParentOptions(){
 var select=$('ec-unit-parent'),old=select.value;select.textContent='';
 var root=document.createElement('option');root.value='';root.textContent='وحدة رئيسية';select.appendChild(root);
 units.filter(function(u){return u.status==='active'}).forEach(function(u){var o=document.createElement('option');o.value=u.org_unit_id;o.textContent=(typeLabels[u.unit_type]||u.unit_type)+' · '+u.name;select.appendChild(o)});
 if(units.some(function(u){return u.org_unit_id===old}))select.value=old;
}
function renderGrantUnitOptions(){
 var select=$('ec-grant-unit');if(!select)return;
 var old=select.value;select.textContent='';
 var all=document.createElement('option');all.value='';all.textContent='كل الشركة';select.appendChild(all);
 units.filter(function(u){return u.status==='active'}).forEach(function(u){
  var option=document.createElement('option');option.value=u.org_unit_id;
  option.textContent=(typeLabels[u.unit_type]||u.unit_type)+' · '+u.name+' · '+u.code;
  select.appendChild(option);
 });
 if(units.some(function(u){return u.org_unit_id===old&&u.status==='active'}))select.value=old;
}
function renderUnits(){
 $('ec-count').textContent=selected?'عدد الوحدات: '+units.length:'اختر شركة لعرض هيكلها.';
 renderParentOptions();
 renderGrantUnitOptions();
 var box=$('ec-tree');box.textContent='';
 if(!selected||!units.length){var empty=document.createElement('div');empty.className='ec-empty';empty.textContent=selected?'لم تتم إضافة وحدات تنظيمية لهذه الشركة بعد.':'لا توجد بيانات معروضة.';box.appendChild(empty);return}
 var byParent={};units.forEach(function(u){var key=u.parent_org_unit_id||'';(byParent[key]||(byParent[key]=[])).push(u)});
 Object.keys(byParent).forEach(function(k){byParent[k].sort(function(a,b){return String(a.name).localeCompare(String(b.name),'ar')})});
 function addBranch(parent,depth,visited){
  (byParent[parent]||[]).forEach(function(u){
   if(visited.has(u.org_unit_id))return;
   var next=new Set(visited);next.add(u.org_unit_id);
   var row=document.createElement('article');row.className='ec-node';row.style.marginRight=Math.min(depth,8)*22+'px';
   var main=document.createElement('div');main.className='ec-node-main';
   var ico=document.createElement('span');ico.className='ec-node-icon';ico.textContent=({branch:'⌂',department:'▦',section:'▤',team:'♧',other:'◇'})[u.unit_type]||'◇';main.appendChild(ico);
   var text=document.createElement('div');var title=document.createElement('strong');title.textContent=u.name;text.appendChild(title);
   var meta=document.createElement('small');meta.textContent=(typeLabels[u.unit_type]||u.unit_type)+' · '+u.code; text.appendChild(meta);main.appendChild(text);row.appendChild(main);
   var actions=document.createElement('div');actions.className='ec-actions';
   var pill=document.createElement('span');pill.className='ec-pill'+(u.status==='active'?'':' off');pill.textContent=u.status==='active'?'نشطة':'موقوفة';actions.appendChild(pill);
   var toggle=document.createElement('button');toggle.type='button';toggle.className='ec-btn';toggle.textContent=u.status==='active'?'إيقاف':'تفعيل';
   toggle.addEventListener('click',async function(){toggle.disabled=true;try{await request('/api/enterprise/v1/org-units/'+encodeURIComponent(u.org_unit_id)+'?companyId='+encodeURIComponent(selected),'PUT',{status:u.status==='active'?'inactive':'active'});await loadUnits()}catch(e){status(e.message,true)}finally{toggle.disabled=false}});
   actions.appendChild(toggle);row.appendChild(actions);box.appendChild(row);
   addBranch(u.org_unit_id,depth+1,next);
  });
 }
 addBranch('',0,new Set());
}
async function loadUnits(){
 if(!selected){units=[];renderUnits();renderEmployments();return}
 var result=await request('/api/enterprise/v1/org-units?companyId='+encodeURIComponent(selected));
 units=Array.isArray(result.orgUnits)?result.orgUnits:[];
 renderUnits();renderEmployments();
}

function renderPeople(){
 $('ec-people-count').textContent='عدد الأشخاص: '+people.length+' · الحد المعروض 500 سجل';
 var select=$('ec-emp-person'),old=select.value;select.textContent='';
 var first=document.createElement('option');first.value='';first.textContent='اختر الشخص';select.appendChild(first);
 people.forEach(function(p){var o=document.createElement('option');o.value=p.person_id;o.textContent=p.display_name+(p.preferred_name?' · '+p.preferred_name:'');select.appendChild(o)});
 if(people.some(function(p){return p.person_id===old}))select.value=old;
 var linkSelect=$('ec-link-person'),linkOld=linkSelect.value;linkSelect.textContent='';
 var linkFirst=document.createElement('option');linkFirst.value='';linkFirst.textContent='اختر الشخص';linkSelect.appendChild(linkFirst);
 people.filter(function(p){return p.status==='active'}).forEach(function(p){var o=document.createElement('option');o.value=p.person_id;o.textContent=p.display_name+(p.preferred_name?' · '+p.preferred_name:'');linkSelect.appendChild(o)});
 if(people.some(function(p){return p.person_id===linkOld&&p.status==='active'}))linkSelect.value=linkOld;
 var box=$('ec-people-list');box.textContent='';
 if(!people.length){var empty=document.createElement('div');empty.className='ec-empty';empty.textContent='لا توجد سجلات أشخاص بعد.';box.appendChild(empty);return}
 people.forEach(function(p){
  var row=document.createElement('article');row.className='ec-node';
  var main=document.createElement('div');main.className='ec-node-main';
  var icon=document.createElement('span');icon.className='ec-node-icon';icon.textContent='👤';main.appendChild(icon);
  var info=document.createElement('div');var title=document.createElement('strong');title.textContent=p.display_name;info.appendChild(title);
  var meta=document.createElement('small');meta.textContent=(p.preferred_name||'لا يوجد اسم مفضل')+' · '+p.person_id;info.appendChild(meta);main.appendChild(info);row.appendChild(main);
  var actions=document.createElement('div');actions.className='ec-actions';var state=document.createElement('span');state.className='ec-pill'+(p.status==='active'?'':' off');state.textContent=p.status==='active'?'نشط':'موقوف';actions.appendChild(state);
  var toggle=document.createElement('button');toggle.type='button';toggle.className='ec-btn';toggle.textContent=p.status==='active'?'إيقاف':'تفعيل';
  toggle.addEventListener('click',async function(){toggle.disabled=true;try{await request('/api/enterprise/v1/people/'+encodeURIComponent(p.person_id),'PUT',{status:p.status==='active'?'inactive':'active'});await loadPeople();status('تم تحديث حالة الشخص.')}catch(e){status(e.message,true)}finally{toggle.disabled=false}});
  actions.appendChild(toggle);row.appendChild(actions);box.appendChild(row);
 });
}
async function loadPeople(){
 var result=await request('/api/enterprise/v1/people');
 people=Array.isArray(result.people)?result.people:[];
 renderPeople();
}
function renderEmployments(){
 $('ec-employment-count').textContent=selected?'عدد علاقات العمل: '+employments.length:'اختر شركة لعرض الموظفين.';
 var unit=$('ec-emp-unit'),old=unit.value;unit.textContent='';
 var first=document.createElement('option');first.value='';first.textContent='بدون تحديد';unit.appendChild(first);
 units.filter(function(u){return u.status==='active'}).forEach(function(u){var o=document.createElement('option');o.value=u.org_unit_id;o.textContent=u.name+' · '+(typeLabels[u.unit_type]||u.unit_type);unit.appendChild(o)});
 if(units.some(function(u){return u.org_unit_id===old}))unit.value=old;
 var managerSelect=$('ec-emp-manager'),managerOld=managerSelect.value;managerSelect.textContent='';
 var managerFirst=document.createElement('option');managerFirst.value='';managerFirst.textContent='بدون تحديد';managerSelect.appendChild(managerFirst);
 employments.filter(function(e){return e.employment_status==='active'}).forEach(function(e){var o=document.createElement('option');o.value=e.employment_id;o.textContent=e.employee_number+' · '+e.display_name;managerSelect.appendChild(o)});
 if(employments.some(function(e){return e.employment_id===managerOld}))managerSelect.value=managerOld;
 var box=$('ec-employment-list');box.textContent='';
 if(!selected||!employments.length){var empty=document.createElement('div');empty.className='ec-empty';empty.textContent=selected?'لا توجد علاقات عمل لهذه الشركة بعد.':'اختر شركة لعرض الموظفين.';box.appendChild(empty);return}
 employments.forEach(function(e){
  var row=document.createElement('article');row.className='ec-node';
  var main=document.createElement('div');main.className='ec-node-main';var icon=document.createElement('span');icon.className='ec-node-icon';icon.textContent='▣';main.appendChild(icon);
  var info=document.createElement('div');var title=document.createElement('strong');title.textContent=e.employee_number+' · '+e.display_name;info.appendChild(title);
  var meta=document.createElement('small');meta.textContent=e.job_title+' · '+(e.org_unit_name||'بدون قسم')+' · '+e.valid_from;info.appendChild(meta);main.appendChild(info);row.appendChild(main);
  var state=document.createElement('span');state.className='ec-pill'+(e.employment_status==='active'?'': ' off');state.textContent=({active:'على رأس العمل',on_leave:'إجازة',ended:'منتهية'})[e.employment_status]||e.employment_status;row.appendChild(state);
  var historyButton=document.createElement('button');historyButton.type='button';historyButton.className='ec-btn';historyButton.textContent='سجل التغييرات';
  historyButton.addEventListener('click',async function(){historyButton.disabled=true;try{
   var result=await request('/api/enterprise/v1/employment-history?companyId='+encodeURIComponent(selected)+'&employmentId='+encodeURIComponent(e.employment_id));
   var lines=(result.history||[]).map(function(h){var labels={created:'إنشاء علاقة العمل',org_unit_changed:'تغيير القسم',job_title_changed:'تغيير المسمى الوظيفي',manager_changed:'تغيير المسؤول المباشر',cost_center_changed:'تغيير مركز التكلفة',status_changed:'تغيير الحالة',dates_changed:'تغيير التواريخ'};return (labels[h.change_type]||h.change_type)+' · '+h.effective_date+' · '+h.created_by});
   alert(lines.length?lines.join('\\n'):'لا يوجد سجل تغييرات مسجل بعد.');
  }catch(error){status(error.message,true)}finally{historyButton.disabled=false}});
  row.appendChild(historyButton);box.appendChild(row);
 });
}
async function loadEmployments(){
 if(!selected){employments=[];renderEmployments();return}
 var result=await request('/api/enterprise/v1/employments?companyId='+encodeURIComponent(selected));
 employments=Array.isArray(result.employments)?result.employments:[];
 renderEmployments();
}

async function loadCatalogs(){
 if(!selected)return;
 var jobs=await request('/api/enterprise/v1/job-titles?companyId='+encodeURIComponent(selected));
 var costs=await request('/api/enterprise/v1/cost-centers?companyId='+encodeURIComponent(selected));
 jobTitles=Array.isArray(jobs.items)?jobs.items:[];costCenters=Array.isArray(costs.items)?costs.items:[];
 renderCatalogs();
}
function renderCatalogs(){
 function list(id,items,kind){
  var box=$(id);box.textContent='';
  if(!items.length){var e=document.createElement('div');e.className='ec-empty';e.textContent='لا توجد سجلات.';box.appendChild(e);return}
  items.forEach(function(x){var row=document.createElement('article');row.className='ec-node';var info=document.createElement('div');var strong=document.createElement('strong');strong.textContent=x.name;info.appendChild(strong);var small=document.createElement('small');small.textContent=x.code+' · '+(x.status==='active'?'نشط':'موقوف');info.appendChild(small);row.appendChild(info);var b=document.createElement('button');b.className='ec-btn';b.type='button';b.textContent=x.status==='active'?'إيقاف':'تفعيل';b.addEventListener('click',async function(){b.disabled=true;try{await request('/api/enterprise/v1/'+kind+'/'+encodeURIComponent(x[kind==='job-titles'?'job_title_id':'cost_center_id'])+'?companyId='+encodeURIComponent(selected),'PUT',{status:x.status==='active'?'inactive':'active'});await loadCatalogs()}catch(e){status(e.message,true)}finally{b.disabled=false}});row.appendChild(b);box.appendChild(row)})
 }
 list('ec-job-list',jobTitles,'job-titles');list('ec-cc-list',costCenters,'cost-centers');
 var p=$('ec-cc-parent'),old=p.value;p.textContent='';var root=document.createElement('option');root.value='';root.textContent='مركز رئيسي';p.appendChild(root);
 costCenters.filter(function(c){return c.status==='active'}).forEach(function(c){var o=document.createElement('option');o.value=c.cost_center_id;o.textContent=c.name+' · '+c.code;p.appendChild(o)});
 if(costCenters.some(function(c){return c.cost_center_id===old}))p.value=old;
 var empCost=$('ec-emp-cost'),costOld=empCost.value;empCost.textContent='';var noCost=document.createElement('option');noCost.value='';noCost.textContent='بدون تحديد';empCost.appendChild(noCost);
 costCenters.filter(function(c){return c.status==='active'}).forEach(function(c){var o=document.createElement('option');o.value=c.cost_center_id;o.textContent=c.name+' · '+c.code;empCost.appendChild(o)});
 if(costCenters.some(function(c){return c.cost_center_id===costOld&&c.status==='active'}))empCost.value=costOld;
 var empTitle=$('ec-emp-title'),titleOld=empTitle.value;empTitle.textContent='';var noTitle=document.createElement('option');noTitle.value='';noTitle.textContent='اختر المسمى';empTitle.appendChild(noTitle);
 jobTitles.filter(function(j){return j.status==='active'}).forEach(function(j){var o=document.createElement('option');o.value=j.job_title_id;o.textContent=j.name+' · '+j.code;empTitle.appendChild(o)});
 if(jobTitles.some(function(j){return j.job_title_id===titleOld&&j.status==='active'}))empTitle.value=titleOld;
}
async function loadGrants(){
 if(!selected)return;var result=await request('/api/enterprise/v1/grants?companyId='+encodeURIComponent(selected));grants=Array.isArray(result.grants)?result.grants:[];renderGrants();
}
function renderGrants(){
 var box=$('ec-grant-list');box.textContent='';
 if(!grants.length){var e=document.createElement('div');e.className='ec-empty';e.textContent='لا توجد منح صلاحيات لهذه الشركة.';box.appendChild(e);return}
 grants.forEach(function(g){var row=document.createElement('article');row.className='ec-node';var info=document.createElement('div');var strong=document.createElement('strong');strong.textContent=g.resource_id+' · '+g.subject_id;info.appendChild(strong);var small=document.createElement('small');var scopeName='كل الشركة';if(g.org_unit_id){var scopeUnit=units.find(function(u){return u.org_unit_id===g.org_unit_id});scopeName=scopeUnit?scopeUnit.name:g.org_unit_id}small.textContent=g.subject_type+' · '+scopeName+' · '+g.effect+' · '+g.actions_json+' · '+g.status;info.appendChild(small);row.appendChild(info);if(g.status==='active'){var b=document.createElement('button');b.type='button';b.className='ec-btn';b.textContent='إلغاء المنح';b.addEventListener('click',async function(){b.disabled=true;try{await request('/api/enterprise/v1/grants/'+encodeURIComponent(g.grant_id)+'?companyId='+encodeURIComponent(selected),'PUT',{});await loadGrants();status('تم إلغاء المنح مع الاحتفاظ بسجلها.')}catch(e){status(e.message,true)}finally{b.disabled=false}});row.appendChild(b)}box.appendChild(row)})
}
$('ec-job-add').addEventListener('click',async function(){if(!selected){status('اختر الشركة أولاً.',true);return}this.disabled=true;try{await request('/api/enterprise/v1/job-titles?companyId='+encodeURIComponent(selected),'POST',{code:$('ec-job-code').value.trim(),name:$('ec-job-name').value.trim()});$('ec-job-code').value='';$('ec-job-name').value='';await loadCatalogs();status('تمت إضافة المسمى الوظيفي.')}catch(e){status(e.message,true)}finally{this.disabled=false}});
$('ec-cc-add').addEventListener('click',async function(){if(!selected){status('اختر الشركة أولاً.',true);return}this.disabled=true;try{await request('/api/enterprise/v1/cost-centers?companyId='+encodeURIComponent(selected),'POST',{code:$('ec-cc-code').value.trim(),name:$('ec-cc-name').value.trim(),parentCostCenterId:$('ec-cc-parent').value||null});$('ec-cc-code').value='';$('ec-cc-name').value='';await loadCatalogs();status('تمت إضافة مركز التكلفة.')}catch(e){status(e.message,true)}finally{this.disabled=false}});
$('ec-grant-add').addEventListener('click',async function(){if(!selected){status('اختر الشركة أولاً.',true);return}this.disabled=true;try{await request('/api/enterprise/v1/grants?companyId='+encodeURIComponent(selected),'POST',{subjectType:$('ec-grant-subject-type').value,subjectId:$('ec-grant-subject').value.trim(),resourceType:$('ec-grant-resource-type').value,resourceId:$('ec-grant-resource').value.trim(),actions:$('ec-grant-actions').value.split(',').map(function(x){return x.trim()}).filter(Boolean),orgUnitId:$('ec-grant-unit').value||null,effect:$('ec-grant-effect').value,validFrom:$('ec-grant-from').value,validTo:$('ec-grant-to').value,reason:$('ec-grant-reason').value.trim()});$('ec-grant-subject').value='';$('ec-grant-resource').value='';$('ec-grant-actions').value='';$('ec-grant-reason').value='';await loadGrants();status('تم تسجيل منح الصلاحية ضمن الشركة المحددة.')}catch(e){status(e.message,true)}finally{this.disabled=false}});

async function loadAccountLinkRequests(){
 var box=$('ec-link-list');box.textContent='';
 if(!selected){var empty=document.createElement('div');empty.className='ec-empty';empty.textContent='اختر شركة لعرض طلبات الربط.';box.appendChild(empty);return}
 try{
  var result=await request('/api/enterprise/v1/account-link-requests?companyId='+encodeURIComponent(selected));
  var rows=Array.isArray(result.requests)?result.requests:[];
  if(!rows.length){var none=document.createElement('div');none.className='ec-empty';none.textContent='لا توجد طلبات ربط لهذه الشركة.';box.appendChild(none);return}
  rows.forEach(function(item){
   var row=document.createElement('article');row.className='ec-node';
   var info=document.createElement('div');var title=document.createElement('strong');title.textContent=item.display_name+' · '+({firebase:'حساب Firebase',internal:'حساب داخلي'}[item.provider]||item.provider);info.appendChild(title);
   var meta=document.createElement('small');meta.textContent='الحالة: '+({pending:'بانتظار المراجعة',approved:'معتمد',rejected:'مرفوض',cancelled:'ملغى'}[item.status]||item.status)+' · تاريخ الطلب: '+item.requested_at+' · '+item.requested_by;info.appendChild(meta);row.appendChild(info);
   if(item.status==='pending'){
    var actions=document.createElement('div');actions.className='ec-actions';
    var approve=document.createElement('button');approve.type='button';approve.className='ec-btn primary';approve.textContent='اعتماد الربط';
    approve.addEventListener('click',async function(){if(!confirm('هل تؤكد ربط حساب مقدم الطلب بسجل '+item.display_name+'؟'))return;approve.disabled=true;try{await request('/api/enterprise/v1/account-link-requests/'+encodeURIComponent(item.request_id),'PUT',{decision:'approve'});await loadAccountLinkRequests();status('تم اعتماد طلب الربط.')}catch(e){status(e.message,true)}finally{approve.disabled=false}});
    var reject=document.createElement('button');reject.type='button';reject.className='ec-btn';reject.textContent='رفض الطلب';
    reject.addEventListener('click',async function(){var note=prompt('سبب الرفض (اختياري):','');if(note===null)return;reject.disabled=true;try{await request('/api/enterprise/v1/account-link-requests/'+encodeURIComponent(item.request_id),'PUT',{decision:'reject',note:note});await loadAccountLinkRequests();status('تم رفض طلب الربط.')}catch(e){status(e.message,true)}finally{reject.disabled=false}});
    actions.appendChild(approve);actions.appendChild(reject);row.appendChild(actions);
   }
   box.appendChild(row);
  });
 }catch(error){var fail=document.createElement('div');fail.className='ec-status bad';fail.textContent=error.message;box.appendChild(fail)}
}
$('ec-link-request').addEventListener('click',async function(){
 if(!selected){status('اختر الشركة أولاً.',true);return}
 var personId=$('ec-link-person').value;if(!personId){status('اختر سجل الشخص أولاً.',true);return}
 this.disabled=true;
 try{var result=await request('/api/enterprise/v1/account-link-requests','POST',{companyId:selected,personId:personId});status(result.status==='pending'?'تم إرسال طلب الربط، وهو بانتظار مراجعة الإدارة.':'تم استلام طلب الربط.');await loadAccountLinkRequests()}
 catch(error){status(error.message,true)}finally{this.disabled=false}
});
$('ec-link-refresh').addEventListener('click',async function(){this.disabled=true;try{await loadAccountLinkRequests();status('تم تحديث طلبات الربط.')}finally{this.disabled=false}});
$('ec-person-form').addEventListener('submit',async function(e){
 e.preventDefault();var button=this.querySelector('button[type=submit]');button.disabled=true;
 try{await request('/api/enterprise/v1/people','POST',{displayName:$('ec-person-name').value.trim(),preferredName:$('ec-person-preferred').value.trim()});$('ec-person-name').value='';$('ec-person-preferred').value='';await loadPeople();status('تم إنشاء سجل الشخص في قاعدة النواة التجريبية.')}catch(error){status(error.message,true)}finally{button.disabled=false}
});
$('ec-emp-save').addEventListener('click',async function(){
 if(!selected){status('اختر الشركة أولاً.',true);return}
 this.disabled=true;
 try{
  var selectedTitle=jobTitles.find(function(j){return j.job_title_id===$('ec-emp-title').value});
  if(!selectedTitle)throw new Error('اختر مسمى وظيفياً نشطاً من قائمة الشركة.');
  await request('/api/enterprise/v1/employments?companyId='+encodeURIComponent(selected),'POST',{
   personId:$('ec-emp-person').value,employeeNumber:$('ec-emp-number').value.trim(),jobTitleId:selectedTitle.job_title_id,jobTitle:selectedTitle.name,
   orgUnitId:$('ec-emp-unit').value||null,managerEmploymentId:$('ec-emp-manager').value||null,validFrom:$('ec-emp-from').value,costCenterId:$('ec-emp-cost').value||null
  });
  $('ec-emp-number').value='';$('ec-emp-title').value='';$('ec-emp-cost').value='';$('ec-emp-manager').value='';
  await loadEmployments();status('تم إنشاء علاقة العمل وربط الموظف بالشركة المحددة.');
 }catch(error){status(error.message,true)}finally{this.disabled=false}
});

$('ec-company-form').addEventListener('submit',async function(e){
 e.preventDefault();var button=e.submitter||this.querySelector('button[type=submit]');button.disabled=true;
 try{
  await request('/api/enterprise/v1/companies','POST',{name:$('ec-company-name').value.trim(),code:$('ec-company-code').value.trim(),defaultCurrency:$('ec-company-currency').value});
  $('ec-company-name').value='';$('ec-company-code').value='';
  await loadCompanies();status('تم إنشاء الشركة وحفظها في قاعدة النواة التجريبية.');
 }catch(error){status(error.message,true)}finally{button.disabled=false}
});
$('ec-unit-form').addEventListener('submit',async function(e){
 e.preventDefault();if(!selected){status('اختر الشركة أولاً.',true);return}
 var button=$('ec-unit-save');button.disabled=true;
 try{
  await request('/api/enterprise/v1/org-units?companyId='+encodeURIComponent(selected),'POST',{name:$('ec-unit-name').value.trim(),code:$('ec-unit-code').value.trim(),unitType:$('ec-unit-type').value,parentOrgUnitId:$('ec-unit-parent').value||null});
  $('ec-unit-name').value='';$('ec-unit-code').value='';
  await loadUnits();status('تمت إضافة الوحدة التنظيمية بنجاح.');
 }catch(error){status(error.message,true)}finally{button.disabled=false}
});
$('ec-company-select').addEventListener('change',async function(){selected=this.value;try{await loadUnits();await loadEmployments();await loadCatalogs();await loadGrants();await loadAccountLinkRequests();status('تم تحميل بيانات الشركة وطلبات الربط.')}catch(e){status(e.message,true)}});
$('ec-refresh').addEventListener('click',async function(){this.disabled=true;try{await loadCompanies();status('تم تحديث بيانات الشركات والوحدات.')}catch(e){status(e.message,true)}finally{this.disabled=false}});
document.addEventListener('DOMContentLoaded',async function(){
 if(!base){status('رابط الخادم غير مضبوط في إعدادات الموقع.',true);return}
 if(!window.TG||!TG.loggedIn()){status('يجب تسجيل الدخول بحساب الإدارة.');var b=document.createElement('button');b.className='ec-btn primary';b.textContent='تسجيل الدخول';b.onclick=function(){TG.goLogin()};$('ec-auth').appendChild(b);return}
 try{
  token=await TG.getIdToken();if(!token)throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً.');
  var context=await request('/api/admin/context');
  if(!context.canManageMemberPermissions)throw new Error('ليس لديك صلاحية إدارة الشركات والهيكل التنظيمي.');
  $('ec-app').hidden=false;
  await loadCompanies();
  status('تم التحقق من الصلاحيات. أنت تعمل على قاعدة المعاينة، ولا توجد تغييرات على الإنتاج.');
 }catch(e){status(e.message,true)}
});
})();