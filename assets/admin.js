(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var labels={
 ai_assistant:'المساعد الذكي',
 ai_writer:'كاتب المقالات',
 ai_translate:'المترجم الذكي',
 ai_summarize:'التلخيص الذكي',
 ai_self:'مدرب تطوير الذات',
 ai_ideas:'مولّد الأفكار',
 ai_proofread:'المدقق اللغوي',
 pdf:'تحويل PDF إلى Excel',
 ocr:'استخراج النص من الصور',
 rec:'مطابقة الملفات'
};
var aiIds=['ai_assistant','ai_writer','ai_translate','ai_summarize','ai_self','ai_ideas','ai_proofread'];
var access={schemaVersion:2,defaults:{ai_assistant:false,ai_writer:false,ai_translate:false,ai_summarize:false,ai_self:false,ai_ideas:false,ai_proofread:false,pdf:true,ocr:true,rec:true},users:{},userNames:{}};
var registeredUsers=[],nextUserPage=null,adminToken='',usersLoading=false;
var base=String((window.TGC||{})['رابط خادم الذكاء الاصطناعي']||'').trim();while(base.charAt(base.length-1)==='/')base=base.slice(0,-1);
function say(message,bad){$('admin-status').textContent=message;$('admin-status').className='auth-card'+(bad?' danger':'')}
function request(path,method,data,token){
 return fetch(base+path,{method:method||'GET',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined})
 .then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||'فشل الطلب ('+r.status+')');return j})});
}
function makeEmpty(message){var div=document.createElement('div');div.className='directory-empty';div.textContent=message;return div}
function makeCheck(labelText,checked,onChange,extraClass){
 var label=document.createElement('label');label.className=extraClass||'admin-check';
 var input=document.createElement('input');input.type='checkbox';input.checked=!!checked;input.addEventListener('change',function(){onChange(input.checked)});
 label.appendChild(input);label.appendChild(document.createTextNode(labelText));return label;
}
function renderDefaults(){
 var box=$('defaults');box.textContent='';
 Object.keys(labels).forEach(function(id){
  var control=makeCheck(labels[id],access.defaults[id]!==false,function(value){access.defaults[id]=value;renderDirectory()},'admin-check');
  control.querySelector('input').dataset.tool=id;
  box.appendChild(control);
 });
}
function effective(email,id){
 var own=(access.users||{})[email]||{};
 return own[id]===undefined?access.defaults[id]!==false:own[id]===true;
}
function setPermission(email,id,value){
 if(!access.users[email])access.users[email]={};
 if(value===(access.defaults[id]!==false))delete access.users[email][id];
 else access.users[email][id]=value;
 if(!Object.keys(access.users[email]).length)delete access.users[email];
}
function renderDirectory(){
 var box=$('directory-list');if(!box)return;
 var search=String($('directory-search').value||'').trim().toLowerCase();
 var filtered=registeredUsers.filter(function(user){
  var name=String((access.userNames||{})[user.email]||'').toLowerCase();
  return !search||user.email.indexOf(search)>=0||name.indexOf(search)>=0;
 });
 $('directory-count').textContent=registeredUsers.length
  ?'تم تحميل '+registeredUsers.length+' حساب'+(nextUserPage?' — توجد نتائج أخرى':' — اكتمل التحميل')
  :'لم يتم تحميل الحسابات بعد';
 box.textContent='';
 if(!filtered.length){
  box.appendChild(makeEmpty(registeredUsers.length?'لا توجد نتائج مطابقة للبحث.':'ستظهر الحسابات المسجلة هنا بعد تسجيل دخولها إلى مركز الأدوات.'));
 }
 filtered.forEach(function(user){
  var email=String(user.email||'').trim().toLowerCase();if(!email)return;
  var row=document.createElement('section');row.className='directory-row';
  var identity=document.createElement('div');identity.className='directory-email';
  var address=document.createElement('strong');address.dir='ltr';address.textContent=email;identity.appendChild(address);
  var meta=document.createElement('div');meta.className='directory-meta';
  var state=document.createElement('span');state.className='status-pill'+(user.emailVerified?'':' pending');state.textContent=user.emailVerified?'بريد مؤكد':'بانتظار التأكيد';meta.appendChild(state);
  if(user.isAdmin===true){var adminTag=document.createElement('span');adminTag.className='status-pill';adminTag.textContent='مدير النظام';meta.appendChild(adminTag)}
  if(user.createdAt){var created=document.createElement('span');created.textContent='تاريخ التسجيل: '+formatDate(user.createdAt);meta.appendChild(created)}
  identity.appendChild(meta);
  var nameWrap=document.createElement('div');nameWrap.className='directory-name';
  var nameLabel=document.createElement('label');nameLabel.textContent='اسم تعريفي';nameWrap.appendChild(nameLabel);
  var nameInput=document.createElement('input');nameInput.type='text';nameInput.maxLength=80;nameInput.value=(access.userNames||{})[email]||'';nameInput.placeholder='اسم العضو (اختياري)';nameInput.setAttribute('aria-label','اسم تعريفي لـ '+email);
  nameInput.addEventListener('input',function(){var value=nameInput.value.trim();if(value)access.userNames[email]=value;else delete access.userNames[email]});
  nameWrap.appendChild(nameInput);
  var matrix=document.createElement('div');matrix.className='directory-permissions';matrix.setAttribute('aria-label','صلاحيات '+email);
  Object.keys(labels).forEach(function(id){
   var control=makeCheck(labels[id],user.isAdmin===true||effective(email,id),function(value){setPermission(email,id,value)},'directory-permission');
   if(user.isAdmin===true){control.classList.add('admin-locked');control.querySelector('input').disabled=true}
   matrix.appendChild(control);
  });
  row.appendChild(identity);row.appendChild(nameWrap);row.appendChild(matrix);box.appendChild(row);
 });
 $('load-more-users').hidden=!nextUserPage;
}
function formatDate(value){
 var d=new Date(value);if(Number.isNaN(d.getTime()))return String(value);
 return new Intl.DateTimeFormat('ar',{year:'numeric',month:'short',day:'numeric'}).format(d);
}
async function loadRegisteredUsers(reset){
 if(usersLoading)return;
 usersLoading=true;
 var status=$('directory-status'),button=$('refresh-users'),more=$('load-more-users');
 status.textContent=reset?'جارٍ جلب الحسابات المسجلة…':'جارٍ تحميل بقية الحسابات…';
 button.disabled=true;more.disabled=true;
 if(reset){registeredUsers=[];nextUserPage=null}
 try{
  var path='/api/admin/users'+(nextUserPage?'?pageToken='+encodeURIComponent(nextUserPage):'');
  var result=await request(path,'GET',null,adminToken);
  var known=new Set(registeredUsers.map(function(x){return x.email}));
  (result.users||[]).forEach(function(user){if(user.email&&!known.has(user.email)){known.add(user.email);registeredUsers.push(user)}});
  nextUserPage=result.nextPageToken||null;
  status.textContent=nextUserPage?'تم تحميل الدفعة الحالية. يمكنك تحميل المزيد.':'تم تحميل قائمة الحسابات المتاحة بالكامل.';
  renderDirectory();
 }catch(e){
  status.textContent='تعذّر تحميل الحسابات: '+e.message;
  $('directory-list').textContent='';$('directory-list').appendChild(makeEmpty(status.textContent));
  $('directory-count').textContent='تعذّر جلب القائمة';
 }finally{usersLoading=false;button.disabled=false;more.disabled=false}
}
async function saveAll(){
 var defaults={};
 document.querySelectorAll('#defaults input[data-tool]').forEach(function(input){defaults[input.dataset.tool]=input.checked});
 access.defaults=defaults;
 $('save-all').disabled=true;$('save-msg').textContent='جارٍ حفظ صلاحيات الأدوات والأسماء…';
 try{
  var payload={schemaVersion:2,defaults:access.defaults,users:access.users||{},userNames:access.userNames||{}};
  var result=await request('/api/admin/permissions','PUT',payload,adminToken);
  access=result.access||payload;
  if(!access.userNames)access.userNames={};
  $('save-msg').textContent='تم حفظ صلاحيات الأعضاء والأسماء بنجاح ✓';
  renderDefaults();renderDirectory();
 }catch(e){$('save-msg').textContent='تعذّر الحفظ: '+e.message}
 finally{$('save-all').disabled=false}
}
document.addEventListener('DOMContentLoaded',async function(){
 if(!base){say('رابط خادم الذكاء الاصطناعي غير مضبوط في config.js.',true);return}
 if(!window.TG||!TG.loggedIn()){
  say('يجب تسجيل الدخول بحساب المدير.');
  var button=document.createElement('button');button.className='btn primary';button.textContent='تسجيل الدخول';button.onclick=function(){TG.goLogin()};$('admin-status').appendChild(button);return;
 }
 adminToken=await TG.getIdToken();
 if(!adminToken){say('انتهت جلسة الدخول. سجّل الدخول مجدداً.',true);return}
 try{
  access=await request('/api/admin/permissions','GET',null,adminToken);
  if(!access.defaults)access.defaults={};if(!access.users)access.users={};if(!access.userNames)access.userNames={};
  Object.keys(labels).forEach(function(id){if(typeof access.defaults[id]!=='boolean')access.defaults[id]=aiIds.indexOf(id)>=0?false:true});
  say('تم التحقق من صلاحية المدير.');$('admin-panel').hidden=false;renderDefaults();renderDirectory();
 }catch(e){say(e.message,true);return}
 $('save-all').addEventListener('click',saveAll);
 $('directory-search').addEventListener('input',renderDirectory);
 $('refresh-users').addEventListener('click',function(){loadRegisteredUsers(true)});
 $('load-more-users').addEventListener('click',function(){loadRegisteredUsers(false)});
 loadRegisteredUsers(true);
});
})();