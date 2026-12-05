(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var labels={ai:'مركز الذكاء الاصطناعي',pdf:'تحويل PDF إلى Excel',ocr:'استخراج النص من الصور',rec:'مطابقة الملفات'};
var access={defaults:{ai:true,pdf:true,ocr:true,rec:true},users:{},aiMode:'selected',aiUsers:[]};
var base=String((window.TGC||{})['رابط خادم الذكاء الاصطناعي']||'').trim().replace(/\\/+$/,'');
function say(t,bad){$('admin-status').textContent=t;$('admin-status').className='auth-card'+(bad?' danger':'')}
function request(path,method,data,token){
 return fetch(base+path,{method:method||'GET',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined})
 .then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||'فشل الطلب ('+r.status+')');return j})});
}
function render(){
 var box=$('defaults');box.textContent='';
 Object.keys(labels).forEach(function(id){var label=document.createElement('label');label.className='admin-check';var input=document.createElement('input');input.type='checkbox';input.checked=access.defaults[id]!==false;input.dataset.tool=id;label.appendChild(input);label.appendChild(document.createTextNode(labels[id]));box.appendChild(label)});
 document.querySelector('input[name="ai-mode"][value="'+(access.aiMode==='all'?'all':'selected')+'"]').checked=true;
 $('ai-users').value=(access.aiUsers||[]).join('\n');
 renderUsers();
}
function renderUsers(){
 var box=$('users-list');box.textContent='';
 var emails=Object.keys(access.users||{});
 if(!emails.length){box.textContent='لا توجد استثناءات لمستخدمين حتى الآن.';return}
 emails.forEach(function(email){
  var row=document.createElement('div');row.className='user-row';
  var name=document.createElement('strong');name.className='email';name.dir='ltr';name.textContent=email;row.appendChild(name);
  Object.keys(labels).forEach(function(id){var v=access.users[email][id];var s=document.createElement('span');s.textContent=labels[id]+': '+(v===undefined?'افتراضي':v?'مسموح':'ممنوع');row.appendChild(s)});
  var del=document.createElement('button');del.type='button';del.className='btn';del.textContent='حذف';del.addEventListener('click',function(){delete access.users[email];renderUsers()});row.appendChild(del);
  box.appendChild(row);
 });
}
function clearUser(){ $('user-email').value='';['ai','pdf','ocr','rec'].forEach(function(id){$('u-'+id).value=''}) }
function addUser(){
 var email=$('user-email').value.trim().toLowerCase();
 if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)){alert('أدخل بريداً إلكترونياً صحيحاً.');return}
 var p={};['ai','pdf','ocr','rec'].forEach(function(id){var v=$('u-'+id).value;if(v!=='')p[id]=v==='true'});
 if(!Object.keys(p).length)delete access.users[email];else access.users[email]=p;
 renderUsers();clearUser();
}
function save(){
 var token=window.TG&&awaitToken;
}
async function saveAll(token){
 var defaults={};document.querySelectorAll('[data-tool]').forEach(function(x){defaults[x.dataset.tool]=x.checked});
 access.defaults=defaults;
 access.aiMode=document.querySelector('input[name="ai-mode"]:checked').value;
 access.aiUsers=$('ai-users').value.split(/[\\n,;]+/).map(function(x){return x.trim().toLowerCase()}).filter(Boolean);
 $('save-all').disabled=true;$('save-msg').textContent='جارٍ الحفظ…';
 try{var result=await request('/api/admin/permissions','PUT',access,token);access=result.access||access;$('save-msg').textContent='تم حفظ الصلاحيات بنجاح ✓';render()}
 catch(e){$('save-msg').textContent='تعذّر الحفظ: '+e.message}
 finally{$('save-all').disabled=false}
}
document.addEventListener('DOMContentLoaded',async function(){
 if(!base){say('رابط خادم الذكاء الاصطناعي غير مضبوط في config.js.',true);return}
 if(!window.TG||!TG.loggedIn()){say('يجب تسجيل الدخول بحساب المدير.');var b=document.createElement('button');b.className='btn primary';b.textContent='تسجيل الدخول';b.onclick=function(){TG.goLogin()};$('admin-status').appendChild(b);return}
 var token=await TG.getIdToken();
 if(!token){say('انتهت جلسة الدخول. سجّل الدخول مجدداً.',true);return}
 try{access=await request('/api/admin/permissions','GET',null,token);say('تم التحقق من صلاحية المدير.');$('admin-panel').hidden=false;render()}
 catch(e){say(e.message,true);return}
 $('add-user').addEventListener('click',addUser);$('clear-user').addEventListener('click',clearUser);
 $('save-all').addEventListener('click',function(){saveAll(token)});
});
})();