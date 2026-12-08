# دليل نشر خدمة تحويل PDF إلى Excel على Back4app Containers

هذه الخدمة مخصصة لمعالجة ملفات PDF وتحويلها إلى Excel باستخدام Python وFastAPI وTesseract OCR. واجهة الموقع وCloudflare Worker يبقيان في مكانهما؛ Back4app يستضيف محرك المعالجة فقط.

## مواصفات خدمة Back4app

- المستودع: `ahmedmahlwibusiness-eng/tools`
- الفرع: `pdf-to-excel-python` (فرع الاختبار، لا تختَر `main`)
- مجلد Root: `services/python`
- Dockerfile: داخل مجلد Root باسم `Dockerfile`
- التطبيق: FastAPI، والمنفذ الافتراضي 8080 مع دعم متغير `PORT`
- مسار فحص الصحة: `/healthz`
- متغير البيئة السري: `PYTHON_SERVICE_TOKEN`
- Auto Deployments: فعّلها على الفرع التجريبي بعد نجاح النشر الأول.

Back4app Containers يدعم ربط GitHub وبناء Dockerfile وتحديد Branch وRoot وإضافة Environment Variables. راجع:
- https://www.back4app.com/docs-containers/get-started
- https://www.back4app.com/docs-containers/prepare-your-deployment
- https://www.back4app.com/docs-containers/integrate-with-github

## 1) ربط GitHub

1. افتح https://app.back4app.com/ وسجّل الدخول.
2. انتقل إلى Containers.
3. اختر إنشاء تطبيق جديد أو Import GitHub Repo.
4. اربط GitHub. عند صفحة صلاحيات GitHub، اختر السماح لمستودع `ahmedmahlwibusiness-eng/tools` فقط إن أتاح لك الاختيار، ولا تمنح كل المستودعات إلا إذا كنت تقصد ذلك.
5. اختر المستودع `tools`.

## 2) إعداد التطبيق

أدخل هذه القيم في إعداد النشر:

| الحقل | القيمة |
|---|---|
| App Name | `pdf-to-excel-python` |
| Branch | `pdf-to-excel-python` |
| Root Directory | `services/python` |
| Dockerfile | `Dockerfile` داخل مجلد Root |
| Auto Deployment | فعّله بعد النشر الأول |

قد تختلف تسميات الحقول قليلاً في واجهة المنصة، لكن يجب أن يكون Dockerfile الموجود في `services/python` هو ملف البناء المستخدم.

## 3) إنشاء سر الخدمة

تحتاج الخدمة إلى متغير داخلي اسمه `PYTHON_SERVICE_TOKEN`. اختر قيمة عشوائية قوية، ولا تستخدم كلمة مرور حسابك ولا قيمة منشورة سابقاً.

على Windows PowerShell يمكنك توليد قيمة محلياً:

```powershell
$bytes = New-Object byte[] 48
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$token = [Convert]::ToHexString($bytes).ToLower()
$token
```

انسخ القيمة الظاهرة على جهازك مباشرة إلى إعداد Environment Variables في Back4app:
- Key: `PYTHON_SERVICE_TOKEN`
- Value: القيمة العشوائية التي ولّدتها
- لا تضع القيمة في Git أو ملف render.yaml أو المحادثة أو لقطة شاشة.

احتفظ بنسخة محلية آمنة مؤقتاً، لأن القيمة نفسها ستحتاجها لاحقاً في Cloudflare كـSecret.

## 4) إنشاء التطبيق والنشر الأول

1. راجع اسم المستودع والفرع ومجلد Root.
2. تأكد أن الخطة المحددة Free.
3. أنشئ التطبيق وابدأ النشر.
4. افتح Deployment Logs وتابع مرحلة Docker build ثم تشغيل التطبيق.
5. بعد أن تصبح حالة التطبيق Available، افتح عنوان الخدمة العام الذي تعرضه لوحة Back4app.

## 5) اختبارات أولية

افتح:

`https://YOUR-BACK4APP-DOMAIN/healthz`

المتوقع: HTTP 200 وجسم يحتوي على `"status":"ok"`.

اختبار الحماية:
- `GET /v1/capabilities` من دون رمز يجب أن يعيد HTTP 401.
- مع ترويسة `Authorization: Bearer <token>` يجب أن يعيد `status: ready` والعمليتين `pdf-to-excel.preview` و`pdf-to-excel.export`.

لا تضع الرمز في عنوان URL. ولا ترسله في المحادثة.

## 6) ربط Cloudflare Worker

بعد أن يصبح التطبيق متاحاً وتجتاز اختبارات الصحة والحماية، افتح Cloudflare:

**Workers & Pages → blogger-tools-gemini → Settings → Variables and Secrets**

أضف في Production:

| الاسم | النوع | القيمة |
|---|---|---|
| `PYTHON_SERVICE_URL` | Variable | عنوان HTTPS العام من Back4app فقط، دون مسار |
| `PYTHON_SERVICE_TOKEN` | Secret | نفس القيمة التي أضفتها في Back4app |

لا تنشر كود Worker إلى الإنتاج حتى نراجع طلب الدمج رقم 17 وننجح في اختبار القدرات والتحويل الفعلي.

## 7) حدود الخطة المجانية واختبار OCR

تعرض صفحة أسعار Back4app للخطة المجانية:
- 0.25 CPU.
- 256 MB RAM.
- 100 GB نقل بيانات.
- Docker مخصص والنشر من GitHub.
- لا تتطلب بطاقة بنكية بحسب صفحة الأسعار.

المصدر: https://www.back4app.com/pricing/container-as-a-service

هذه الموارد صغيرة بالنسبة إلى OCR؛ لذلك:
1. ابدأ بملف PDF رقمي صغير.
2. اختبر صفحة ممسوحة ضوئياً واحدة أو اثنتين.
3. راقب استهلاك RAM وCPU والسجلات.
4. لا تختبر ملفات طويلة أو ترفع عدد الطلبات المتزامنة قبل التأكد من استقرار الخدمة.

إذا توقفت الخدمة بسبب نفاد الذاكرة، لا نرفع الخطة أو ندفع تلقائياً؛ نراجع حجم الصفحة ودقة OCR وتزامن الطلبات أولاً.

## 8) الخصوصية وحفظ الملفات

محرك Python لا ينشئ أرشيفاً لملفات PDF أو Excel. يقرأ ملف PDF أثناء الطلب، ويغلق ملف الرفع وأدوات القراءة بعد انتهاء المعالجة، ثم ينشئ Excel في الذاكرة ويرسله للمتصفح. لا نضيف حفظاً دائماً للملفات في Back4app.

قد تحتفظ المنصة بسجلات تشغيل عامة أو سجلات نشر؛ لذلك لا نطبع محتوى PDF أو الخلايا أو الرموز السرية في سجلات التطبيق.

## حالة التنفيذ

تم إنجاز إعداد ونشر نسخة الاختبار الأولية في Back4app على الخطة المجانية:

- التطبيق أُنشئ من مستودع GitHub والفرع `pdf-to-excel-python` ومجلد الجذر `services/python`.
- تم اختيار Dockerfile، والمنفذ `8080`، وفحص الصحة `/healthz`.
- متغير `PYTHON_SERVICE_TOKEN` موجود في إعدادات Back4app، ويجب ألا يظهر في Git أو السجلات أو المحادثة.
- فحص `/healthz` أعاد `status=ok` واسم الخدمة `document-processing`.
- فحص `/v1/capabilities` من دون اعتماد أعاد `401 unauthorized`، ما يؤكد أن واجهة القدرات محمية.
- عنوان Back4app المجاني مؤقت بحسب إشعار لوحة التطبيق؛ يجب أخذ العنوان الحالي من لوحة Back4app قبل أي اختبار، وتحديث `PYTHON_SERVICE_URL` في Cloudflare Preview عند تغيّره.
- في Cloudflare، تُحفظ `PYTHON_SERVICE_URL` كـVariable و`PYTHON_SERVICE_TOKEN` كـSecret في إعدادات Previews Base حتى ترثهما المعاينات الجديدة.
- أُضيف إعداد `PYTHON_SERVICE_URL` إلى متغيرات `[previews.vars]` في `worker/wrangler.toml`. أما السر فلا يُحفظ في Git أو Wrangler.
- عنوان معاينة Cloudflare الخاص بهذا الفرع يجب أن يكون معاينة فرع `pdf-to-excel-python`، وليس معاينة فرع `integration/ai-permissions-and-push`.

لم يكتمل بعد اختبار `/api/admin/python/capabilities` عبر Cloudflare مع اعتماد صحيح، ولا اختبار تحويل PDF إلى XLSX end-to-end. لذلك تبقى هذه نسخة اختبار فقط، ولا تُدمج في `main` ولا تُفعّل على الإنتاج قبل اجتياز الاختبارين واختبار OCR المحدود.
