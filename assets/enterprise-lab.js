(function(){
'use strict';
var statusBox=document.getElementById('lab-status');
var app=document.getElementById('lab-app');
var base=String((window.TGC||{})['رابط خادم الذكاء الاصطناعي']||'').trim().replace(/\/+$/,'');
function say(message,bad){
 statusBox.textContent=message;
 statusBox.className='lab-status'+(bad?' bad':'');
}
document.addEventListener('DOMContentLoaded',async function(){
 if(!base||!window.TG){say('تعذر تحميل إعدادات الدخول أو خادم الاختبار.',true);return}
 if(!TG.loggedIn()){
  say('هذه الصفحة خاصة بمدير النظام. سجّل الدخول بحساب مدير النظام من مركز الأدوات ثم افتح المختبر مجددًا.',true);
  return;
 }
 try{
  var token=await TG.getIdToken();
  if(!token)throw new Error('انتهت جلسة الدخول. سجّل الدخول مرة أخرى.');
  var response=await fetch(base+'/api/enterprise/v1/lab-access',{
   method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store'
  });
  var result=await response.json().catch(function(){return{}});
  if(!response.ok||result.allowed!==true||result.environment!=='preview'||result.role!=='system_admin'){
   throw new Error(response.status===403?'ليس لديك صلاحية دخول مختبر النظام.':'مختبر النظام متاح من رابط المعاينة فقط، وتأكد من تسجيل الدخول بحساب مدير النظام.');
  }
  app.hidden=false;
  say('تم التحقق من صلاحيتك. أنت داخل بيئة الاختبار المنفصلة.','good');
 }catch(error){say(error.message||'تعذر التحقق من صلاحية الدخول.',true)}
});
})();
