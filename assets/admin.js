(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var labels={ai:'مركز الذكاء الاصطناعي',pdf:'تحويل PDF إلى Excel',ocr:'استخراج النص من الصور',rec:'مطابقة الملفات'};
var access={defaults:{ai:true,pdf:true,ocr:true,rec:true},users:{},userNames:{},aiMode:'selected',aiUsers:[]};
var registeredUsers=[],nextUserPage=null,adminToken='',usersLoading=false;
var reminders=[],editingReminderId='';
var base=String((window.TGC||{})['رابط خادم الذكاء الاصطناعي']||'').trim();while(base.charAt(base.length-1)==='/')base=base.slice(0,-1);
function say(t,bad){$('admin-status').textContent=t;$('admin-status').className='auth-card'+(bad?' danger':'')}
function request(path,method,data,token){
 return fetch(base+path,{method:method||'GET',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined})
 .then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||'فشل الطلب ('+r.status+')');return j})});
}
function render(){
 var box=$('defaults');box.textContent='';
 Object.keys(labels).forEach(function(id){var label=document.createElement('label');label.className='admin-check';var input=document.createElement('input');input.type='checkbox';input.checked=access.defaults[id]!==false;input.dataset.tool=id;label.appendChild(input);label.appendChild(document.createTextNode(labels[id]));box.appendChild(label)});
 var mode=document.querySelector('input[name="ai-mode"][value="'+(access.aiMode==='all'?'all':'selected')+'"]');if(mode)mode.checked=true;
 $('ai-users').value=(access.aiUsers||[]).join('\n');
 renderExceptions();
 renderDirectory();
}
function renderExceptions(){
 var box=$('users-list');box.textContent='';
 var emails=Object.keys(access.users||{});
 if(!emails.length){box.appendChild(makeEmpty('لا توجد استثناءات مخصصة حتى الآن.'));return}
 emails.sort().forEach(function(email){
  var row=document.createElement('div');row.className='user-row';
  var name=document.createElement('strong');name.className='email';name.dir='ltr';name.textContent=email+(access.userNames&&access.userNames[email]?' — '+access.userNames[email]:'');row.appendChild(name);
  Object.keys(labels).forEach(function(id){var v=access.users[email][id];var span=document.createElement('span');span.textContent=labels[id]+': '+(v===undefined?'افتراضي':v?'مسموح':'ممنوع');row.appendChild(span)});
  var del=document.createElement('button');del.type='button';del.className='btn';del.textContent='حذف';del.addEventListener('click',function(){delete access.users[email];renderExceptions()});row.appendChild(del);
  box.appendChild(row);
 });
}
function makeEmpty(message){var div=document.createElement('div');div.className='directory-empty';div.textContent=message;return div}
function renderDirectory(){
 var box=$('directory-list');if(!box)return;
 var search=String($('directory-search').value||'').trim().toLowerCase();
 var filtered=registeredUsers.filter(function(user){
  var name=String((access.userNames||{})[user.email]||'').toLowerCase();
  return !search||user.email.indexOf(search)>=0||name.indexOf(search)>=0;
 });
 $('directory-count').textContent=registeredUsers.length?('تم تحميل '+registeredUsers.length+' حساب'+(nextUserPage?' — توجد نتائج أخرى':' — اكتمل التحميل')):'لم يتم تحميل الحسابات بعد';
 box.textContent='';
 if(!filtered.length){box.appendChild(makeEmpty(registeredUsers.length?'لا توجد نتائج مطابقة للبحث.':'ستظهر الحسابات المسجلة هنا بعد ربط صلاحية القراءة في Firebase.'))}
 filtered.forEach(function(user){
  var row=document.createElement('div');row.className='directory-row';
  var identity=document.createElement('div');identity.className='directory-email';
  var email=document.createElement('strong');email.dir='ltr';email.textContent=user.email;identity.appendChild(email);
  var meta=document.createElement('div');meta.className='directory-meta';
  var status=document.createElement('span');status.className='status-pill'+(user.emailVerified?'':' pending');status.textContent=user.emailVerified?'بريد مؤكد':'بانتظار التأكيد';meta.appendChild(status);
  if(user.createdAt){var created=document.createElement('span');created.textContent='تاريخ التسجيل: '+formatDate(user.createdAt);meta.appendChild(created)}
  identity.appendChild(meta);
  var nameWrap=document.createElement('div');nameWrap.className='directory-name';
  var label=document.createElement('label');label.textContent='اسم تعريفي';nameWrap.appendChild(label);
  var input=document.createElement('input');input.type='text';input.maxLength=80;input.value=(access.userNames||{})[user.email]||'';input.placeholder='اسم الشخص (اختياري)';input.setAttribute('aria-label','اسم تعريفي لـ '+user.email);
  input.addEventListener('input',function(){var value=input.value.trim();if(value){access.userNames[user.email]=value}else{delete access.userNames[user.email]}});
  nameWrap.appendChild(input);
  row.appendChild(identity);row.appendChild(nameWrap);box.appendChild(row);
 });
 $('load-more-users').hidden=!nextUserPage;
}
function formatDate(value){
 var n=Number(value);if(!Number.isFinite(n))return String(value);
 var date=new Date(n);if(Number.isNaN(date.getTime()))return String(value);
 return new Intl.DateTimeFormat('ar',{year:'numeric',month:'short',day:'numeric'}).format(date);
}
async function loadRegisteredUsers(reset){
 if(usersLoading)return;
 usersLoading=true;
 var status=$('directory-status'),button=$('refresh-users'),more=$('load-more-users');
 status.textContent=reset?'جارٍ جلب الحسابات من Firebase…':'جارٍ تحميل بقية الحسابات…';
 button.disabled=true;more.disabled=true;
 if(reset){registeredUsers=[];nextUserPage=null}
 try{
  var path='/api/admin/users'+(nextUserPage?'?pageToken='+encodeURIComponent(nextUserPage):'');
  var result=await request(path,'GET',null,adminToken);
  var known=new Set(registeredUsers.map(function(x){return x.email}));
  (result.users||[]).forEach(function(user){if(user.email&&!known.has(user.email)){known.add(user.email);registeredUsers.push(user)}});
  nextUserPage=result.nextPageToken||null;
  status.textContent=nextUserPage?'تم تحميل الدفعة الحالية. يمكنك تحميل المزيد.':'تم تحميل قائمة الحسابات بالكامل.';
  renderDirectory();
 }catch(e){
  status.textContent='تعذّر تحميل الحسابات: '+e.message;
  if(/FIREBASE_SERVICE_ACCOUNT_JSON/.test(e.message)){
   status.textContent='يلزم ربط حساب خدمة للقراءة فقط في Firebase أولاً. راجع خطوات الإعداد أسفل لوحة الأعضاء أو تعليمات المسؤول.';
  }
  $('directory-list').textContent='';
  $('directory-list').appendChild(makeEmpty(status.textContent));
  $('directory-count').textContent='تعذّر جلب القائمة';
 }finally{usersLoading=false;button.disabled=false;more.disabled=false}
}
function clearUser(){ $('user-email').value='';['ai','pdf','ocr','rec'].forEach(function(id){$('u-'+id).value=''}) }
function addUser(){
 var email=$('user-email').value.trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){alert('أدخل بريداً إلكترونياً صحيحاً.');return}
 var p={};['ai','pdf','ocr','rec'].forEach(function(id){var v=$('u-'+id).value;if(v!=='')p[id]=v==='true'});
 if(!Object.keys(p).length)delete access.users[email];else access.users[email]=p;
 renderExceptions();clearUser();
}
async function saveAll(){
 var defaults={};document.querySelectorAll('[data-tool]').forEach(function(x){defaults[x.dataset.tool]=x.checked});
 access.defaults=defaults;
 var mode=document.querySelector('input[name="ai-mode"]:checked');access.aiMode=mode?mode.value:'selected';
 access.aiUsers=$('ai-users').value.split(/[\n,;]+/).map(function(x){return x.trim().toLowerCase()}).filter(Boolean);
 $('save-all').disabled=true;$('save-msg').textContent='جارٍ حفظ الصلاحيات والأسماء…';
 try{
  var result=await request('/api/admin/permissions','PUT',access,adminToken);
  access=result.access||access;
  $('save-msg').textContent='تم حفظ الإعدادات والأسماء بنجاح ✓';
  render();
 }catch(e){$('save-msg').textContent='تعذّر الحفظ: '+e.message}
 finally{$('save-all').disabled=false}
}
function localDateTime(value){
 var d=new Date(value);if(!value||Number.isNaN(d.getTime()))return '';
 d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);
}
function clearReminderForm(){
 $('rem-title').value='';$('rem-message').value='';$('rem-expires').value='';
 $('rem-important').checked=false;editingReminderId='';
 $('rem-save').textContent='نشر التذكير';$('rem-cancel').hidden=true;
}
function renderReminders(){
 var box=$('reminders-list');if(!box)return;box.textContent='';
 if(!reminders.length){box.appendChild(makeEmpty('لا توجد تذكيرات منشورة حالياً.'));return}
 reminders.slice().sort(function(a,b){return String(b.createdAt||'').localeCompare(String(a.createdAt||''))}).forEach(function(item){
  var row=document.createElement('article');row.className='reminder-admin-row';
  var head=document.createElement('div');head.className='reminder-head';
  var title=document.createElement('strong');title.textContent=item.title;head.appendChild(title);
  var status=document.createElement('span');status.className='status-pill'+(item.active?'':' pending');status.textContent=item.active?'منشور لجميع الزوار':'متوقف';head.appendChild(status);
  row.appendChild(head);
  var body=document.createElement('div');body.className='reminder-body';body.textContent=item.message;row.appendChild(body);
  var meta=document.createElement('small');meta.className='muted';
  meta.textContent=item.expiresAt?'ينتهي: '+new Intl.DateTimeFormat('ar',{dateStyle:'medium',timeStyle:'short'}).format(new Date(item.expiresAt)):'لا يوجد تاريخ انتهاء';
  row.appendChild(meta);
  var actions=document.createElement('div');actions.className='reminder-actions';
  var edit=document.createElement('button');edit.type='button';edit.className='btn';edit.textContent='تعديل';
  edit.addEventListener('click',function(){
   editingReminderId=item.id;$('rem-title').value=item.title;$('rem-message').value=item.message;
   $('rem-expires').value=localDateTime(item.expiresAt);$('rem-important').checked=item.priority==='important';
   $('rem-save').textContent='حفظ التعديل';$('rem-cancel').hidden=false;
   $('rem-title').focus();$('reminders-msg').textContent='عدّل البيانات ثم اضغط «حفظ التعديل».';
  });actions.appendChild(edit);
  var toggle=document.createElement('button');toggle.type='button';toggle.className='btn';toggle.textContent=item.active?'إيقاف مؤقت':'إعادة النشر';
  toggle.addEventListener('click',function(){item.active=!item.active;if(item.active)item.revision=(Number(item.revision)||1)+1;saveReminders()});actions.appendChild(toggle);
  var del=document.createElement('button');del.type='button';del.className='btn';del.textContent='حذف';
  del.addEventListener('click',function(){if(!confirm('هل تريد حذف هذا التذكير نهائياً؟'))return;reminders=reminders.filter(function(x){return x.id!==item.id});saveReminders()});actions.appendChild(del);
  row.appendChild(actions);box.appendChild(row);
 });
}
async function loadReminders(){
 $('reminders-msg').textContent='جارٍ تحميل التذكيرات...';
 try{var result=await request('/api/admin/reminders','GET',null,adminToken);reminders=Array.isArray(result.reminders)?result.reminders:[];renderReminders();$('reminders-msg').textContent='تم تحميل التذكيرات.'}
 catch(e){$('reminders-msg').textContent='تعذّر تحميل التذكيرات: '+e.message}
}
async function saveReminders(){
 $('rem-save').disabled=true;$('reminders-msg').textContent='جارٍ حفظ التذكيرات...';
 try{
  var result=await request('/api/admin/reminders','PUT',{reminders:reminders},adminToken);
  reminders=Array.isArray(result.reminders)?result.reminders:reminders;
  renderReminders();
  var push=result.push||{};
  var delivery=!push.configured?' إشعارات الخلفية تنتظر إعداد مفاتيح VAPID.':(push.deliveryError?' تعذّر إرسال إشعارات الخلفية، لكن تم حفظ التنبيه داخل الموقع.':(typeof push.subscribers!=='number'?' تم الحفظ دون وجود تنبيه جديد لإرساله.':(push.subscribers===0?' لا توجد أجهزة اشتركت في إشعارات الخلفية بعد.':' أُرسلت إشعارات الخلفية إلى '+(push.sent||0)+' جهاز من أصل '+push.subscribers+'.')));
  $('reminders-msg').textContent='تم حفظ التذكيرات ونشر التغييرات ✓'+delivery;
  return true;
 }catch(e){$('reminders-msg').textContent='تعذّر حفظ التذكيرات: '+e.message;return false}
 finally{$('rem-save').disabled=false}
}
async function upsertReminder(){
 var title=$('rem-title').value.trim(),message=$('rem-message').value.trim(),expiry=$('rem-expires').value;
 if(!title||!message){$('reminders-msg').textContent='أدخل عنوان التذكير ونصه أولاً.';return}
 var expiresAt='';if(expiry){var parsed=new Date(expiry);if(Number.isNaN(parsed.getTime())){$('reminders-msg').textContent='تاريخ الانتهاء غير صحيح.';return}expiresAt=parsed.toISOString()}
 if(editingReminderId){
  var current=reminders.find(function(x){return x.id===editingReminderId});
  if(!current){clearReminderForm();return}
  current.title=title;current.message=message;current.expiresAt=expiresAt;
  current.priority=$('rem-important').checked?'important':'normal';current.revision=(Number(current.revision)||1)+1;
 }else{
  var id='r'+Date.now().toString(36)+Math.random().toString(36).slice(2,9);
  reminders.unshift({id:id,title:title,message:message,active:true,priority:$('rem-important').checked?'important':'normal',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),expiresAt:expiresAt,revision:1});
 }
 var ok=await saveReminders();if(ok)clearReminderForm();
}
document.addEventListener('DOMContentLoaded',async function(){
 if(!base){say('رابط خادم الذكاء الاصطناعي غير مضبوط في config.js.',true);return}
 if(!window.TG||!TG.loggedIn()){say('يجب تسجيل الدخول بحساب المدير.');var b=document.createElement('button');b.className='btn primary';b.textContent='تسجيل الدخول';b.onclick=function(){TG.goLogin()};$('admin-status').appendChild(b);return}
 adminToken=await TG.getIdToken();
 if(!adminToken){say('انتهت جلسة الدخول. سجّل الدخول مجدداً.',true);return}
 try{access=await request('/api/admin/permissions','GET',null,adminToken);if(!access.userNames)access.userNames={};say('تم التحقق من صلاحية المدير.');$('admin-panel').hidden=false;render()}
 catch(e){say(e.message,true);return}
 $('add-user').addEventListener('click',addUser);$('clear-user').addEventListener('click',clearUser);
 $('save-all').addEventListener('click',saveAll);
 $('directory-search').addEventListener('input',renderDirectory);
 $('refresh-users').addEventListener('click',function(){loadRegisteredUsers(true)});
 $('load-more-users').addEventListener('click',function(){loadRegisteredUsers(false)});
 $('rem-save').addEventListener('click',upsertReminder);
 $('rem-cancel').addEventListener('click',function(){clearReminderForm();$('reminders-msg').textContent='تم إلغاء التعديل.'});
 loadRegisteredUsers(true);
 loadReminders();
});
})();