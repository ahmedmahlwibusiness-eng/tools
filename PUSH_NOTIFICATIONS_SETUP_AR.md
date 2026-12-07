# إعداد إشعارات الخلفية (Web Push)

## اختبار إشعارات الخلفية على المعاينة أولاً

جهّزنا مفتاح VAPID العام في إعدادات **Preview فقط**، وبقي وضع المفتاح الخاص السري في معاينة هذا الفرع. لا تضع المفتاح الخاص في GitHub أو في ملف `wrangler.toml`.

من مجلد المشروع، نفّذ الأمر التالي لتعيين السر لهذه المعاينة وحدها (وسيُنشئ Cloudflare نشر معاينة جديداً):

```bash
npx wrangler preview secret put VAPID_PRIVATE_KEY --name fix-reminders-global-and-push --config worker/wrangler.toml
```

عندما يطلب Wrangler قيمة السر، الصق قيمة `VAPID_PRIVATE_KEY` من ملف المفتاح الخاص الذي تم تسليمه لك. هذا الأمر موجّه إلى **Preview الفرع فقط** ولا ينشر إلى Production. تدعم Cloudflare إعداد سر مستقل لكل Preview باستخدام هذا الأمر.

بعد أن تصبح المعاينة `Ready`، افتح:
`https://fix-reminders-global-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev/tools/`
ثم اختر «تفعيل إشعارات الخلفية» واسمح بالإشعارات من المتصفح.

لاختبار Production لاحقاً بعد اعتماد التغييرات ودمجها، أضف المفتاح العام نفسه إلى `[vars]` الإنتاجية، وأضف المفتاح الخاص كسِر Production بشكل منفصل. لا تنفّذ ذلك الآن أثناء اختبار المعاينة.


## النطاق المدعوم في هذا الإصدار

إشعارات الخلفية مفعّلة لمركز الأدوات على GitHub Pages:
`https://ahmedmahlwibusiness-eng.github.io/tools/`

يحتاج المتصفح إلى Service Worker على نفس النطاق الذي يفتح الصفحة. لا يمكن لملف Service Worker المستضاف على GitHub التحكم بصفحات بلوجر على نطاق `blogspot.com`. لذلك تظل لوحة التنبيهات داخل الصفحة متاحة في المدونة، بينما إشعارات الخلفية تعمل بعد تفعيلها من مركز الأدوات على GitHub Pages. لإضافة Web Push إلى بلوجر نفسه لاحقاً، يلزم استضافة ملف Service Worker على نفس نطاق المدونة أو استخدام نطاق مخصص تملكه.

## إعداد Production لاحقاً بعد اعتماد التغييرات

من جهازك داخل مجلد المشروع:

```bash
node scripts/generate-vapid.mjs
```

ينشئ الأمر مفتاحين. انسخ قيمة `VAPID_PUBLIC_KEY` إلى متغير `VAPID_PUBLIC_KEY` الموجود تحت `[vars]` في `worker/wrangler.toml` (وليس تحت `[previews.vars]`).

بعد دمج التغييرات وعندما تقرر نشر Production، خزّن المفتاح الخاص سراً في إعدادات Production في Cloudflare (لن يوضع في GitHub):

```bash
npx wrangler secret put VAPID_PRIVATE_KEY --config worker/wrangler.toml
```

ألصق قيمة `VAPID_PRIVATE_KEY` عندما يطلبها Wrangler. لا تضف المفتاح الخاص إلى أي ملف أو مستودع.

عدّل `VAPID_SUBJECT` تحت `[vars]` إلى عنوان تواصل حقيقي لك بصيغة `mailto:you@example.com`. نفّذ خطوة Production التالية فقط بعد اعتماد التغييرات؛ فهي تنشئ نشراً إنتاجياً فوراً:

```bash
npx wrangler deploy --config worker/wrangler.toml
```

## تجربة المستخدم

1. افتح مركز الأدوات الذكية على GitHub Pages.
2. افتح لوحة التذكيرات واضغط «تفعيل إشعارات الخلفية».
3. اسمح بالإشعارات من نافذة المتصفح.
4. ارجع إلى لوحة الإدارة وانشر تذكيراً عاماً جديداً.
5. اختبر وصول الإشعار بعد إغلاق تبويب مركز الأدوات أو تصغير المتصفح. قد تمنع إعدادات النظام أو المتصفح الإشعارات حتى بعد الاشتراك.

يستقبل الضيوف والمستخدمون المسجلون التنبيهات العامة؛ الاشتراك لا يتطلب تسجيل الدخول. وتظل الملاحظات الخاصة محفوظة ومعزولة حسب حساب Firebase كما في النظام الحالي.

## ملاحظات تشغيلية وأمنية

- مفاتيح VAPID يجب أن تبقى ثابتة بعد تفعيل الاشتراكات. لا تولّد زوجاً جديداً بعد بدء الاستخدام إلا مع خطة لإعادة الاشتراك.
- يمكن أن تنتهي اشتراكات Push؛ يحذف Worker الاشتراك تلقائياً عندما يعيد مزود الإشعارات حالة `404` أو `410`.
- تُرسل رسائل Push للتذكيرات العامة الجديدة أو التي أُعيد نشرها بإصدار جديد. تعديل عنصر آخر لا يعيد إرسال التنبيهات القديمة.
- يجب أن يظل ملف `sw.js` في جذر مستودع GitHub Pages حتى يكون عنوانه `/tools/sw.js` ونطاقه `/tools/`.
- تشغيل إشعارات بلوجر في الخلفية يحتاج ملفاً مستقلاً على نطاق بلوجر نفسه؛ لا تستخدم Service Worker تابعاً لنطاق GitHub.


## إعداد معاينة Cloudflare (Preview) بأمان

يحتوي `worker/wrangler.toml` الآن على كتلة `[previews]` للمتغيرات وحدود الطلبات وربط Durable Object. ينشئ Cloudflare مساحة Durable Object معزولة تلقائياً لكل معاينة.

**لم نربط `ACCESS_KV` الإنتاجية بالمعاينة عمداً.** مشاركة نفس KV تعني أن معاينة فرع التطوير قد تقرأ أو تعدّل بيانات التذكيرات والصلاحيات والأعضاء الحية. لذلك قد تظهر رسالة أن ربط KV غير موجود في Preview، وتظل وظائف KV في المعاينة غير متاحة إلى أن تنشئ مساحة KV مستقلة.

لتمكين اختبار Worker Preview الكامل:
1. افتح Cloudflare Dashboard ثم Workers & Pages وأنشئ KV namespace جديدة باسم مثل `blogger-tools-gemini-preview`.
2. انسخ معرّفها (ID).
3. أضف إلى `worker/wrangler.toml` داخل المستودع تحت كتلة Preview:

```toml
[[previews.kv_namespaces]]
binding = "ACCESS_KV"
id = "PUT_THE_NEW_PREVIEW_KV_ID_HERE"
```

4. لا تستخدم معرّف `ACCESS_KV` الإنتاجية في هذا الموضع.

كما أن أسرار الإنتاج لا تُنسخ تلقائياً إلى Worker Previews. عند الحاجة لاختبار مسارات المصادقة والإدارة في المعاينة، اضبط الأسرار المطلوبة في إعداد Previews Base أو للمعاينة المحددة من Cloudflare، ولا تضعها في GitHub. يمكن مراجعة إعدادات Previews Base من تبويب Settings في Worker.


## اختبار فرع Cloudflare Preview من داخل مركز الأدوات

عنوان فرع المعاينة لهذا المشروع هو:

`https://fix-reminders-global-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev`

عند فتح هذا العنوان، يختار `assets/config.js` عنوان Worker المعاينة تلقائياً بدلاً من Worker الإنتاج. وبهذا تبقى طلبات التذكيرات والاشتراكات التجريبية داخل `ACCESS_KV` المخصصة للمعاينة.

أُضيف هذا المصدر كعنوان CORS صريح في `[previews.vars]`، وتم ضبط `TOOLS_ORIGIN` للمعاينة على العنوان نفسه. يظل عنوان Worker الإنتاج كما هو خارج هذا الفرع.
