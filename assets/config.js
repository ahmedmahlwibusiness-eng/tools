/* ============================================================
   config.js — إعدادات الموقع (الصلاحيات في Cloudflare Worker وACCESS_KV)
   ============================================================ */
const previewWorkerHost = "integration-ai-permissions-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev";
const pdfPythonPreviewWorkerHost = "pdf-to-excel-pyodide-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev";
const isBuildPreviewHost = /^[a-z0-9][a-z0-9-]*-blogger-tools-gemini\\.ahmedmahlwibusiness\\.workers\\.dev$/i.test(location.hostname);
const workerApiOrigin = location.hostname === previewWorkerHost || location.hostname === pdfPythonPreviewWorkerHost || isBuildPreviewHost
  ? location.origin
  : "https://blogger-tools-gemini.ahmedmahlwibusiness.workers.dev";

window.TGC = {
  'اسم الموقع'       : 'مركز أدوات - تطوير الذات',
  // رابط مدونتك على بلوجر (يظهر زر «المدونة» في الأعلى والأسفل). اتركه فارغاً لإخفائه
'رابط المدونة' : 'https://ahmed-mahlwi-tatwir-aldhaat.blogspot.com/',
  // Preview uses its own Worker origin; the published GitHub Pages site keeps production.
  'رابط خادم الذكاء الاصطناعي': workerApiOrigin,
  // نفس مفتاح Firebase المستخدم في المدونة (لتبقى الحسابات نفسها)
  'مفتاح Firebase'   : 'AIzaSyCo3NGLGuqSS3tDxo18CZ2J5mqFjQcBXeQ',
  'معرف مشروع Firebase': 'tatwir-aldhaat-cef26',
  'نطاق Firebase': 'tatwir-aldhaat-cef26.firebaseapp.com',
  // يُكتب كاسم منشئ داخل ملفات Excel الناتجة
  'توقيع ملفات Excel': 'موقع تطوير الذات - احمد محلوي'
};
