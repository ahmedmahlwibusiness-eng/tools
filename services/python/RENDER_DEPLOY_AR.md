# دليل استضافة خدمة PDF على Render وربطها بـGitHub وCloudflare

هذا هو مسار الاستضافة المعتمد حالياً لخدمة Python. يبقى موقع الأدوات وCloudflare Worker في مكانهما الحالي؛ الذي ينتقل إلى Render هو محرك المعالجة فقط.

## ما الذي أعددناه في المستودع؟

يوجد ملف `render.yaml` في جذر مستودع GitHub ويعرّف خدمة واحدة:

- الاسم: `pdf-to-excel-python`
- الفرع: `pdf-to-excel-python` (فرع الاختبار، وليس `main`)
- مجلد الخدمة: `services/python`
- البناء: Docker من `./Dockerfile`
- الخطة: Free
- المنطقة: Frankfurt
- فحص الصحة: `/healthz`
- النشر التلقائي: بعد نجاح فحوصات CI
- الرمز الداخلي: يولّده Render تلقائياً كمتغير بيئة سري باسم `PYTHON_SERVICE_TOKEN`

Render يدعم بناء Docker مباشرة من مستودع GitHub، كما يدعم تحديد الفرع ومجلد الجذر وملف Docker وHealth Check في ملف Blueprint. راجع الوثائق الرسمية:
- https://render.com/docs/docker
- https://render.com/docs/blueprint-spec
- https://render.com/docs/deploys

## 1) إنشاء حساب وربط GitHub

1. افتح https://dashboard.render.com/register وأنشئ حساب Render.
2. من لوحة Render اختر **New → Blueprint**.
3. اربط حساب GitHub عندما يطلب منك ذلك.
4. امنح Render حق الوصول إلى المستودع التالي:
   `ahmedmahlwibusiness-eng/tools`
5. اختر المستودع والفرع `pdf-to-excel-python`، ثم ابدأ إنشاء Blueprint.
6. سيكتشف Render ملف `render.yaml` الموجود في جذر المستودع ويعرض الخدمة `pdf-to-excel-python`.
7. تحقق من أن الخطة الظاهرة هي **Free**، ثم وافق على إنشاء الخدمة.
8. لأن `PYTHON_SERVICE_TOKEN` معرّف بخيار `generateValue: true`، سينشئ Render قيمة سرية عشوائية. لا تضع هذه القيمة في Git أو المحادثة.

يمكن أيضاً إنشاء Web Service مباشرة من المستودع واستخدام الإعدادات نفسها في هذا الدليل، لكن مسار Blueprint أسهل لأنه يقرأ الإعدادات من Git.

## 2) تأكيد الإعدادات

في إعدادات الخدمة يجب أن تكون:

| الحقل | القيمة |
|---|---|
| Name | `pdf-to-excel-python` |
| Branch | `pdf-to-excel-python` |
| Runtime / Language | Docker |
| Root Directory | `services/python` |
| Dockerfile Path | `./Dockerfile` |
| Plan | Free |
| Region | Frankfurt |
| Health Check Path | `/healthz` |
| Auto Deploy | After CI Checks Pass |

إذا استخدمت الإنشاء اليدوي بدلاً من Blueprint، أضف متغيراً سرياً باسم `PYTHON_SERVICE_TOKEN` باستخدام مولّد كلمات المرور في Render أو قيمة عشوائية قوية محلية. لا تستخدم قيمة منشورة سابقاً.

## 3) حدود الخطة المجانية المهمة

توضح Render أن خدمة Web Service المجانية:
- تحصل على 750 ساعة تشغيل شهرياً ضمن مساحة العمل.
- تنام بعد 15 دقيقة دون طلبات، وتحتاج عادةً قرابة دقيقة للاستيقاظ عند أول طلب لاحق.
- تستخدم موارد محدودة: 512 MB ذاكرة و0.1 CPU.
- لا توفر قرصاً دائماً؛ ملفات نظام الملفات المحلية تختفي عند إعادة التشغيل أو السكون أو إعادة النشر.
- عند استنفاد ساعات الخدمة المجانية، تُعلّق خدمات Free حتى بداية الشهر التالي.
- عند استنفاد حصة نقل البيانات أو دقائق البناء، قد تُعلّق الخدمات أو تتوقف عمليات البناء إذا لم توجد وسيلة دفع.

المصادر الرسمية:
- https://render.com/docs/free
- https://render.com/docs/compute-plans

هذه الخطة مناسبة كبداية للاختبار والاستخدام الخفيف، لكنها ليست ضماناً لتشغيل دائم أو معالجة كل ملفات OCR الكبيرة. إذا ظهر خطأ نفاد الذاكرة، سنقلل حجم الصفحات/دقة OCR والتزامن أو نحتاج خطة بموارد أعلى. لا نرفع الخطة دون موافقتك.

## 4) اختبار الخدمة بعد النشر

من صفحة الخدمة انسخ عنوان HTTPS الذي ينتهي بـ`.onrender.com`، ثم اختبر:

1. افتح `https://YOUR-RENDER-DOMAIN/healthz` ويجب أن يعيد حالة 200 و`status: ok`.
2. اطلب `/v1/capabilities` من دون رمز؛ يجب أن تكون النتيجة 401.
3. من خدمة Render أظهر قيمة `PYTHON_SERVICE_TOKEN` باستخدام خيار الإظهار/النسخ، ولا ترسلها في المحادثة.

## 5) ربط Cloudflare Worker

في لوحة Cloudflare افتح:

**Workers & Pages → blogger-tools-gemini → Settings → Variables and Secrets**

أضف في بيئة **Production**:

| الاسم | النوع | القيمة |
|---|---|---|
| `PYTHON_SERVICE_URL` | Variable | عنوان Render فقط، مثل `https://pdf-to-excel-python.onrender.com` دون مسار |
| `PYTHON_SERVICE_TOKEN` | Secret | نفس الرمز الموجود في Render |

لا تضع الرمز في `wrangler.toml` أو ملفات الواجهة أو Git أو المحادثة.

بعد نشر كود Worker الذي يحتوي على مسارات Python، اختبر مسار الإدارة `/api/admin/python/capabilities`. يجب أن تظهر حالة `ready`. ثم نفّذ تحويل PDF فعلياً وتأكد من نزول ملف XLSX.

## 6) الخصوصية وحذف الملفات

محرك التحويل الحالي لا يرفع ملفات PDF أو Excel إلى مخزن دائم. يُقرأ PDF أثناء الطلب، ثم تُغلق أداة الرفع والملف بعد المعالجة، ويُنشأ Excel في الذاكرة ويُرسل إلى المتصفح. لا يوجد مسار أرشفة أو استرجاع للملفات من Render.

مع ذلك، لا ينبغي اعتبار نظام تشغيل خارجي خالياً من أي أثر تقني مطلقاً: قد تحتفظ المنصة بسجلات تشغيل وبيانات طلبات عامة. لا نضيف محتوى الملفات أو الخلايا إلى سجلات التطبيق.

## 7) النشر التلقائي من GitHub

ملف Blueprint يربط الخدمة بالفرع `pdf-to-excel-python` ويضبط النشر ليحدث بعد نجاح فحوصات CI. كل تحديث إلى هذا الفرع يمكن أن ينتج عنه بناء ونشر جديد بعد نجاح الفحوصات.

لا تغيّر الفرع المرتبط إلى `main` قبل مراجعة طلب الدمج وقبول نتائج الاختبار.

## حالة الإعداد

ملف Blueprint ودليل النشر جاهزان في فرع `pdf-to-excel-python`. لم يتم إنشاء حساب Render أو خدمة فعلية أو ربط GitHub أو إعداد متغيرات Cloudflare من هذه التغييرات وحدها. لا تعتبر الخدمة مرتبطة حتى ينجح فحص الصحة والقدرات واختبار تحويل PDF من خلال Worker.
