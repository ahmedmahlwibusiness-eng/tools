/* ============================================================
   config.js — إعدادات الموقع (الصلاحيات في Cloudflare Worker وACCESS_KV)
   ============================================================ */
// Keep API calls inside the isolated Cloudflare Preview when this branch preview is opened.
var TG_PREVIEW_WORKER = 'https://fix-reminders-global-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev';
var TG_PRODUCTION_WORKER = 'https://blogger-tools-gemini.ahmedmahlwibusiness.workers.dev';
var TG_API_WORKER = window.location.hostname === 'fix-reminders-global-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev'
  ? TG_PREVIEW_WORKER
  : TG_PRODUCTION_WORKER;

window.TGC = {
  'اسم الموقع'       : 'مركز الأدوات الذكية',
  // رابط مدونتك على بلوجر (يظهر زر «المدونة» في الأعلى والأسفل). اتركه فارغاً لإخفائه
'رابط المدونة' : 'https://ahmed-mahlwi-tatwir-aldhaat.blogspot.com/',
  // عنوان خادم الذكاء الاصطناعي بعد نشره على Cloudflare Workers (لا تضع مفتاح Gemini هنا)
  'رابط خادم الذكاء الاصطناعي': TG_API_WORKER,
  // نفس مفتاح Firebase المستخدم في المدونة (لتبقى الحسابات نفسها)
  'مفتاح Firebase'   : 'AIzaSyCo3NGLGuqSS3tDxo18CZ2J5mqFjQcBXeQ',
  'معرف مشروع Firebase': 'tatwir-aldhaat-cef26',
  'نطاق Firebase': 'tatwir-aldhaat-cef26.firebaseapp.com',
  // يُكتب كاسم منشئ داخل ملفات Excel الناتجة
  'توقيع ملفات Excel': 'موقع تطوير الذات - احمد محلوي'
};
