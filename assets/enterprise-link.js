(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var base=String((window.TGC||{})['رابط خادم الذكاء الاصطناعي']||'').trim().replace(/\/+$/,'');
var labMode=new URLSearchParams(window.location.search).get('lab')==='1';
var token='';
function say(message,kind){$('el-status').textContent=message;$('el-status').className='el-status'+(kind?' '+kind:'')}
async function api(path,method,data){
 if(labMode)path=path.replace(/^\/api\/enterprise\/v1(?=\/|$)/,'/api/enterprise-lab/v1');
 var options={method:method||'GET',headers:{Authorization:'Bearer '+token}};
 if(data!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(data)}
 var response=await fetch(base+path,options);
 var result=await response.json().catch(function(){return{}});
 if(!response.ok)throw new Error(result.error&&result.error.message||'تعذر تنفيذ الطلب ('+response.status+')');
 return result;
}
function renderRequests(items){
 var box=$('el-result');box.hidden=false;box.textContent='';
 if(!items||!items.length){box.textContent='لا توجد طلبات ربط سابقة لهذا الحساب.';return}
 var title=document.createElement('strong');title.textContent='حالة طلباتك';box.appendChild(title);
 var labels={pending:'بانتظار مراجعة مدير النظام',approved:'تم اعتماد الربط',rejected:'تم رفض الطلب',cancelled:'تم إلغاء الطلب'};
 items.forEach(function(item){
  var row=document.createElement('p');
  row.textContent=(item.company_name||item.company_code||'الشركة')+' · '+(item.display_name||'سجل الموظف')+' · '+(labels[item.status]||item.status)+' · '+(item.requested_at||'');
  if(item.review_note)row.textContent+=' · ملاحظة الإدارة: '+item.review_note;
  box.appendChild(row);
 });
}
async function loadStatus(){
 try{var data=await api('/api/enterprise/v1/account-link-status');renderRequests(data.requests||[])}
 catch(error){$('el-result').hidden=true}
}
$('el-form').addEventListener('submit',async function(event){
 event.preventDefault();
 var companyCode=$('el-company-code').value.trim().toUpperCase();
 var employeeNumber=$('el-employee-number').value.trim();
 if(!/^[A-Z0-9_-]{2,32}$/.test(companyCode)||!employeeNumber){say('أدخل رمز الشركة والرقم الوظيفي بصورة صحيحة.','bad');return}
 var button=$('el-submit');button.disabled=true;say('جارٍ التحقق من بيانات العمل وإرسال الطلب…');
 try{
  var result=await api('/api/enterprise/v1/account-link-requests','POST',{companyCode:companyCode,employeeNumber:employeeNumber});
  say(result.message||'تم إرسال الطلب إلى مدير النظام للمراجعة. لم يتم تفعيل الربط بعد.','good');
  await loadStatus();
 }catch(error){say(error.message,'bad')}
 finally{button.disabled=false}
});
document.addEventListener('DOMContentLoaded',async function(){
 if(!base){say('رابط خادم الأدوات غير مضبوط في إعدادات الموقع.','bad');return}
 if(!window.TG||!TG.loggedIn()){
  say('سجّل الدخول بحسابك أولاً، ثم افتح صفحة طلب ربط الحساب.');
  var button=document.createElement('button');button.className='el-btn';button.type='button';button.textContent='تسجيل الدخول';button.addEventListener('click',function(){TG&&TG.goLogin()});
  $('el-status').appendChild(document.createTextNode(' '));$('el-status').appendChild(button);return;
 }
 try{
  token=await TG.getIdToken();
  if(!token)throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً.');
  $('el-app').hidden=false;say('أنت مسجل الدخول. أدخل رمز الشركة ورقمك الوظيفي.','good');
  await loadStatus();
 }catch(error){say(error.message,'bad')}
});
})();