# BUILD_BLUEPRINT — المرحلة الرابعة: محول تخزين Preview وإدارة المجموعات

- الفرع: preview/platform-core-phase3
- النطاق: Preview فقط، ولا دمج أو نشر أو ترحيل إنتاج.
- مصدر المجال: \`platform/core.mjs\`.
- التخزين المرشح: D1 مخصص بعد إنشائه يدوياً.
- عقد التخزين: \`center-platform.v2\`.

## 1. الهدف
وصل نواة v2 بطبقة تخزين تجريبية مشروطة بقاعدة D1 مخصصة بعلامة Preview، ثم توفير API وشاشة عربية لإدارة الأشخاص والمجموعات ومساحات العمل والعضويات وإتاحة الأدوات والمنح.

## 2. نطاق التنفيذ
- D1 adapter يستخدم قفل مراجعة optimistic revision لمنع الكتابة فوق لقطة أحدث.
- مخطط قاعدة Preview مخصص بعلامة environment marker وإصدار عقد.
- تهيئة أول شخص/حساب/platform_owner من هوية مالك النظام الحالية بعد تحقق Worker، دون دمج حسابات قديمة.
- API تمر عبر المصادقة الحالية؛ يمنع الوصول غير الإداري خادمياً.
- واجهة عربية RTL متجاوبة تستخدم ثيم المركز ومتغيراته.
- اختبارات للمخزن وAPI والتوجيه وحالات الرفض.

## 3. قرارات التنفيذ
- لا D1 database_id افتراضي أو placeholder في Wrangler الفعلي.
- binding المتوقع اسمه \`PLATFORM_CORE_PREVIEW_DB\`، لكنه غير مضاف حتى يتم إنشاء القاعدة المخصصة يدوياً.
- \`PLATFORM_CORE_PREVIEW_MODE=1\` في Preview vars فقط، ولا يضاف إلى Production vars.
- API ترفض عند غياب binding أو اختلاف marker؛ لا fallback إلى ACCESS_KV أو DO أو PostgreSQL.
- Snapshot JSON واحد مؤقتاً مع revision؛ لا يستخدم للأدوات التشغيلية أو الكثافات الكبيرة.
- bootstrap ينشئ سجل الشخص والحساب والهوية والرابط والـ platform_owner بشكل ذري عبر كتابة واحدة مشروطة على revision 0.
- كل عمليات الإدارة الحالية مقيدة بمالك النظام. تفويض group_owner/group_admin إلى واجهة مستقلة مرحلة لاحقة.
- الربط لا يستخدم email أو displayName كمعرف موثوق؛ يعتمد Provider subject الذي عرّفته جلسة Worker.
- لا تنقل بيانات v1 أو Firebase أو الحسابات الداخلية ولا تدمجها.

## 4. الملفات
| الملف | المعالجة |
|---|---|
| worker/platform-core-preview-store.mjs | محول D1 مع marker وفحص revision |
| worker/migrations-platform-core-preview/0001_initial.sql | جدول marker وsnapshot خاصين بـ Preview |
| worker/platform-core-preview-api.mjs | API bootstrap/read/create/manage |
| worker/index.js | مصادقة Worker وتوجيه API |
| worker/wrangler.toml | تفعيل mode في Preview vars فقط دون إضافة binding مجهول |
| platform-admin.html | شاشة إدارة عربية |
| assets/platform-admin.js | تفاعل وAPI calls |
| assets/platform-admin.css | عرض متجاوب مع الثيم |
| admin.html / assets/admin.js | رابط إدارة محمي |
| tests/platform-core-preview-store.test.mjs | اختبار marker وrevision |
| tests/platform-core-preview-api.test.mjs | اختبار bootstrap والإدارة |
| tests/platform-core-preview-integration.test.mjs | اختبار التوجيه والواجهة والحدود |
| docs/architecture/PHASE-4-PREVIEW-STORAGE-SETUP-AR.md | خطوات تجهيز D1 بيد المالك |

## 5. تدفق الاستخدام
1. يسجل مالك النظام الدخول إلى لوحة إدارة المركز.
2. يفتح رابط المجموعات ومساحات العمل، ويصل عبر Bearer token من \`TG.getIdToken()\`.
3. Worker يتحقق من الجلسة وملكية النظام.
4. API تتحقق من Preview mode ووجود D1 marker.
5. إذا لم تُهيأ المنصة، ينفذ المالك bootstrap لمرة واحدة، فينشأ له Person/Account/ProviderIdentity/Link/PlatformRole.
6. يضيف الأشخاص ثم ينشئ المجموعات، ولكل مجموعة مساحة عامة افتراضية.
7. يضيف أعضاء المجموعة، ينشئ مساحات إضافية، يحدد أعضاءها.
8. يضبط إتاحة الأدوات على مستوى المجموعة/المساحة ويضيف منح الأفعال.
9. كل حفظ يستخدم revision لمنع lost updates.

## 6. الاختبارات والقبول
- لا يستجيب API إذا كان preview mode مغلقاً.
- غياب D1 binding ينتج 503 ولا يستدعي أي مخزن آخر.
- Marker أو contract version غير مطابق يرفض.
- أول bootstrap ناجح فقط، والنداء الثاني 409.
- حساب لا يملك ProviderIdentity/Link/PlatformRole لا يمكنه قراءة snapshot أو تعديله.
- المجموعة الجديدة تملك مساحة عامة افتراضية ولا تفتح الأدوات تلقائياً.
- العضوية ومساحة العمل وإتاحة الأدوات والمنح صحيحة بالنطاق.
- stale revision لا تكتب على أحدث Snapshot.
- اختبارات Worker وproject regression لا تتغير سلوكياتها الحالية.
- يتم تشغيل CI على PR؛ لا نشر إنتاج.

## 7. المخاطر وخطة الرجوع
- لم تُنشأ قاعدة D1 حقيقية بعد. التنفيذ يقف بوضوح عند شاشة إعداد Preview إلى أن يربط المالك قاعدة مستقلة.
- الرجوع: حذف Preview flag أو binding من إعداد Preview، مع الاحتفاظ بقاعدة التجربة أو حذفها يدوياً بعد نسخ بياناتها إن لزم.
- لا تطبيق migration تلقائي ولا Worker deploy ولا merge.
