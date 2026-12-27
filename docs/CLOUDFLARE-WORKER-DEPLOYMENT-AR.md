# إكمال نشر Cloudflare Worker

تم تجهيز سير عمل النشر في:
`.github/workflows/deploy-cloudflare-worker.yml`

يعمل النشر تلقائياً عند تغيير ملفات `worker/` على فرع `main`، ويمكن تشغيله يدوياً من GitHub Actions بعد إضافة بيانات الاتصال.

## الإعداد لمرة واحدة

1. افتح لوحة Cloudflare، ثم أنشئ API Token بصلاحية **Edit Cloudflare Workers** للحساب الذي يستضيف `blogger-tools-gemini`.
2. انسخ **Account ID** من صفحة Overview للحساب.
3. افتح مستودع GitHub `ahmedmahlwibusiness-eng/tools`.
4. انتقل إلى **Settings → Secrets and variables → Actions**.
5. أضف السرّين التاليين، كل واحد على حدة:

| Secret name | القيمة |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | رمز API الذي أنشأته في Cloudflare |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID لحساب Cloudflare |

لا تضع القيم داخل ملفات المشروع أو داخل `wrangler.toml`، ولا ترسلها في محادثة أو Issue.

## تشغيل النشر

1. افتح تبويب **Actions** في المستودع.
2. اختر **Deploy Cloudflare Worker**.
3. اضغط **Run workflow** على فرع `main`.
4. تأكد من ظهور نتيجة **success** في مهمة **Deploy production Worker**.

سير العمل ينشر `worker/index.js` ويستخدم إعدادات `worker/wrangler.toml` الحالية وربط KV الحالي `ACCESS_KV`. لا تنشئ KV Namespace جديداً لهذا التعديل.

## بعد النشر

- افتح `https://ahmedmahlwibusiness-eng.github.io/tools/` وسجّل الدخول.
- افتح زر **مهامي** وأنشئ مهمة، ثم أعد تحميل الصفحة للتأكد من بقائها.
- جرّب تسجيل الدخول من جهاز آخر بالحساب نفسه للتأكد من مزامنة المهام.
- فعّل إشعارات الخلفية من مدير المهام واسمح للمتصفح بالإشعارات، ثم اختبر تذكيراً مستحقاً.

ملاحظة: قبل نجاح نشر Worker، تعمل واجهة المهام على الحفظ المحلي في المتصفح فقط؛ لا تعتبر مزامنة الحساب أو إشعارات الخلفية جاهزة حتى ينجح نشر Worker.
