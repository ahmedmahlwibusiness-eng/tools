# إعداد ونشر Worker والمصادقة الموحدة

هذا الدليل يخص المشروع الحالي `ahmedmahlwibusiness-eng/tools` وFirebase Project `tatwir-aldhaat-cef26`. لا تستخدم تعليمات `AI_ALLOWED_EMAILS` القديمة؛ صلاحيات الذكاء الاصطناعي والأدوات تُقرأ من `ACCESS_KV` عبر لوحة `admin.html`.

> **تنبيه:** التعديلات البرمجية لا تُفعّل المصادقة الموحدة وحدها. يلزم ضبط مزودي Firebase وإضافة أسرار Cloudflare أولاً. لا ترفع أي مفتاح خاص أو Client Secret إلى GitHub.

## 1. Firebase Authentication

من Firebase Console افتح المشروع `tatwir-aldhaat-cef26` ثم Authentication:

1. فعّل **Email/Password**.
2. فعّل **Google**.
3. لا تفعّل مزوّد Microsoft أو Apple؛ الواجهة والبرمجيات في هذه النسخة لا تستخدمهما.
4. من Authorized domains أضف نطاق المدونة `ahmed-mahlwi-tatwir-aldhaat.blogspot.com` ونطاق Worker الذي يعرض موقع الأدوات `blogger-tools-gemini.ahmedmahlwibusiness.workers.dev`. اترك نطاق GitHub Pages القديم مضافاً مؤقتاً للتوافق مع الروابط القديمة.
5. تأكد أن `authDomain` في Firebase Web App Configuration يطابق `tatwir-aldhaat-cef26.firebaseapp.com` أو القيمة الفعلية الظاهرة في إعدادات مشروعك.

**ملاحظة لحساب Outlook:** يمكنك استخدام عنوان Outlook نفسه في خانة البريد الإلكتروني عند إنشاء حساب Firebase بالبريد وكلمة المرور، واستلام رسائل التحقق وإعادة تعيين كلمة المرور عليه. هذا لا يستخدم تسجيل الدخول عبر Microsoft ولا يحتاج إلى تطبيق Microsoft Entra.

### ربط الحسابات القديمة

لا يدمج Firebase حسابين تلقائياً لمجرد تطابق البريد. عند ظهور رسالة أن البريد مرتبط بطريقة دخول أخرى، سجّل الدخول بالطريقة الأصلية ثم اربط Google أو البريد وكلمة المرور بالحساب الحالي من لوحة «حسابي». لا تفك ربط مزوّد قديم أو تحذف حساباً تلقائياً؛ يجب التأكد أولاً من وجود طريقة بديلة للدخول ومن UID المقصود. إذا كان مزوّد Microsoft قد فُعّل سابقاً، فتعطيله من Firebase يوقف تسجيل الدخول الجديد به، لكنه لا يحذف حسابات المستخدمين ولا يفك ربط الهويات القديمة تلقائياً.

## 2. متغيرات Cloudflare Worker

ملف `worker/wrangler.toml` يحدد القيم غير السرية التالية:

- `FIREBASE_PROJECT_ID = tatwir-aldhaat-cef26`
- `BLOGGER_ORIGIN = https://ahmed-mahlwi-tatwir-aldhaat.blogspot.com`
- `TOOLS_ORIGIN = https://blogger-tools-gemini.ahmedmahlwibusiness.workers.dev` (واجهة الأدوات عبر Worker).
- `LEGACY_TOOLS_ORIGIN = https://ahmedmahlwibusiness-eng.github.io` (للتوافق مع الروابط القديمة).
- `ALLOWED_ORIGINS` يحتوي نطاق المدونة، ونطاق Worker، ونطاق GitHub Pages القديم للتوافق.
- `ACCESS_KV` يحتفظ بالـ namespace الموجود، ولا تنشئ namespace جديداً.
- `AUTH_TRANSFER_TICKETS` Durable Object جديد مع SQLite ومهاجرة `v1`.

راجع هذه القيم قبل النشر وتأكد من مطابقة اسماء النطاقات حرفياً، من دون مسار أو شرطة أخيرة.

## 3. أسرار Cloudflare المطلوبة

من مجلد `worker` سجّل الدخول إلى Wrangler:

```bash
npx wrangler login
```

أضف الأسرار التالية واحداً واحداً عندما تكون القيم جاهزة لديك:

```bash
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put ADMIN_EMAILS
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_EMAIL
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY
```

- `GEMINI_API_KEY`: مفتاح Gemini المستخدم حالياً.
- `ADMIN_EMAILS`: بريد المدير الرئيسي أو عدة عناوين مفصولة بفواصل، بأحرف صغيرة. لا تضع هذا المتغير في JavaScript عام.
- `FIREBASE_SERVICE_ACCOUNT_EMAIL`: البريد الرسمي لحساب الخدمة التابع لمشروع Firebase نفسه.
- `FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY`: المفتاح الخاص بصيغة PEM التي تصدرها Google. عند إدخاله، احتفظ بالأسطر كما هي؛ الكود يتعامل أيضاً مع صيغة `\n`.

مفتاح حساب الخدمة شديد الحساسية؛ من يملكه يستطيع توقيع Firebase Custom Tokens. احفظه في Worker Secret فقط، ولا ترسله داخل المحادثة أو تضفه إلى ملفات المشروع. لا تضع أي قيمة حقيقية في `wrangler.toml`.

إذا لم تكن بيانات حساب الخدمة جاهزة، لا تنشر جزء SSO؛ ستبقى نقطة استبدال التذكرة ترفض الطلب حتى تكتمل هذه الأسرار. لا يعتبر ذلك اكتمالاً للربط الموحد.

## 4. Durable Object والتكلفة

يستخدم `TransferTicketStore` Durable Object مع SQLite ليخزن بصمة SHA-256 للتذكرة فقط؛ لا يخزن التذكرة الخام. التذكرة صالحة لمدة 60 ثانية، ويتم استهلاكها داخل معاملة واحدة بحيث لا تقبل إعادة الاستخدام.

يجب نشر المهاجرة الجديدة على Worker قبل اختبار المسارين:

- `POST /api/auth/transfer/create`
- `POST /api/auth/transfer/redeem`

يقدّم Worker أيضاً واجهة الأدوات وملفاتها من المسار `/tools/` عبر جلب نسخة GitHub Pages من جهة الخادم؛ وبذلك لا يحتاج متصفح العضو إلى فتح نطاق `github.io` مباشرة. عند فتح المدونة، انتقل إلى `https://blogger-tools-gemini.ahmedmahlwibusiness.workers.dev/tools/`.

يجب ألا تنشر أو تحذف أي Durable Object أو KV namespace قائم. الإعداد المضاف ينشئ كائناً جديداً فقط، مع الإبقاء على `ACCESS_KV` الحالي.

خطة Workers Free تدعم SQLite Durable Objects. وفق حدود Cloudflare المنشورة حالياً، تتضمن الخطة المجانية حدوداً يومية تشمل 100,000 طلب Durable Object و13,000 GB-s و5 ملايين صف مقروء و100,000 صف مكتوب يومياً، مع 5 GB لبيانات SQLite. عند تجاوز حد مجاني تتوقف العمليات المعنية برسالة خطأ ولا تتم الترقية إلى مدفوع تلقائياً؛ كما تذكر Cloudflare أن مستخدمي Workers Free لا تتم محاسبتهم على تخزين SQLite. يجب التأكد من أن حسابك فعلاً على Free قبل النشر؛ لا تغيّر الخطة إلى مدفوعة دون موافقة منفصلة.

## 5. صلاحيات الأدوات

1. ادخل إلى `admin.html` بحساب المدير الموجود في `ADMIN_EMAILS`.
2. تحقّق من قائمة المستخدمين؛ الحسابات القديمة في Firebase لا تظهر تلقائياً حتى تسجل الدخول وتصل إلى مسار التتبع.
3. اضبط الأدوات الافتراضية AI/PDF/OCR/REC.
4. حدد وضع AI: الجميع أو المستخدمون المختارون.
5. اضبط استثناءات كل مستخدم واحفظ.
6. تحقق من ظهور الأدوات بحساب مستخدم عادي، ثم بحساب المدير.

إذا لم تستطع الواجهة تحميل صلاحيات الخادم، يجب أن تخفي الأدوات بدلاً من استخدام قائمة سماح افتراضية.

## 6. التحقق من النشر

بعد مراجعة الإعدادات والأسرار يدوياً، استخدم أوامر Wrangler من مجلد `worker`:

```bash
npx wrangler deploy
```

لا تنفّذ هذا الأمر قبل إضافة جميع الأسرار الصحيحة والتحقق من ربط `AUTH_TRANSFER_TICKETS` ومهاجرة SQLite. لا يؤدي نشر GitHub Pages إلى نشر Worker.

## 7. اختبارات ما بعد النشر

- اختبر تسجيل الدخول Email/Password ثم Google؛ لا يوجد مسار تسجيل دخول عبر Microsoft أو Apple في هذه النسخة.
- اختبر أن طرق الدخول المرتبطة تعود إلى UID واحد، وتحقق من الحسابات المتعارضة دون دمج تلقائي.
- سجّل الدخول إلى المدونة، اضغط «أدوات الأعضاء»، وتأكد من تسجيل الدخول تلقائياً في موقع الأدوات.
- افحص أدوات Network: لا يجب أن يظهر `#tg=`, أو Refresh Token، أو ID Token في عنوان URL.
- أعد إرسال التذكرة نفسها؛ يجب أن يرفضها Worker.
- جرّب تذكرة بعد مرور أكثر من 60 ثانية؛ يجب رفضها.
- اختبر مدير النظام والمستخدم العادي وتوثيق البريد وصلاحيات AI.
- سجّل الخروج من كل موقع، وتأكد أن Firebase SDK ينهي جلسته على ذلك الأصل.

## 8. الحدود المعروفة

AI يتحقق منه Worker قبل تنفيذ الطلب. PDF وOCR وREC تعالج الملفات محلياً داخل المتصفح؛ منع المستخدم التقني من تشغيل JavaScript عام يتطلب نقل العمليات المحمية إلى الخادم، وهو تغيير إضافي وله اعتبارات خصوصية وتكلفة. لا تُرفع المستندات إلى الخادم في هذا التعديل.
