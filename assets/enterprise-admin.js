(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var base=String((window.TGC||{})['رابط خادم الذكاء الاصطناعي']||'').trim().replace(/\/+$/,'');
var token='',companies=[],units=[],selected='';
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
 if(selected)await loadUnits();else renderUnits();
}
function renderParentOptions(){
 var select=$('ec-unit-parent'),old=select.value;select.textContent='';
 var root=document.createElement('option');root.value='';root.textContent='وحدة رئيسية';select.appendChild(root);
 units.filter(function(u){return u.status==='active'}).forEach(function(u){var o=document.createElement('option');o.value=u.org_unit_id;o.textContent=(typeLabels[u.unit_type]||u.unit_type)+' · '+u.name;select.appendChild(o)});
 if(units.some(function(u){return u.org_unit_id===old}))select.value=old;
}
function renderUnits(){
 $('ec-count').textContent=selected?'عدد الوحدات: '+units.length:'اختر شركة لعرض هيكلها.';
 renderParentOptions();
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
 if(!selected){units=[];renderUnits();return}
 var result=await request('/api/enterprise/v1/org-units?companyId='+encodeURIComponent(selected));
 units=Array.isArray(result.orgUnits)?result.orgUnits:[];
 renderUnits();
}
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
$('ec-company-select').addEventListener('change',async function(){selected=this.value;try{await loadUnits();status('تم تحميل هيكل الشركة المحددة.')}catch(e){status(e.message,true)}});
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