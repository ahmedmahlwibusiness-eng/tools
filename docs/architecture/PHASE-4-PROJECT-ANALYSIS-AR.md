# PROJECT_ANALYSIS — المرحلة الرابعة: تخزين Preview وإدارة المجموعات

- المستودع: ahmedmahlwibusiness-eng/tools
- الفرع: preview/platform-core-phase3
- Commit المرجعي قبل المرحلة: 3cc11d1fe7d9bc2a02083f68a7b99ae71d0018aa
- التاريخ: 2026-12-25
- الحالة: READY_FOR_BLUEPRINT

## 1. طلب المستخدم
تنفيذ توصية المرحلة التالية: محول تخزين Preview لنواة v2، تهيئة هوية المنصة، وواجهة إدارة عربية للمجموعات ومساحات العمل والأعضاء وإتاحة الأدوات والمنح.

## 2. أدلة الحالة الحالية
- \`worker/wrangler.toml\` لا يحتوي D1 binding في Production أو Previews؛ يحتوي على موارد ACCESS_KV وDurable Objects مستخدمة من الأدوات الحالية.
- \`worker/index.js\` يوفّر \`authenticated(request, env)\`، و\`canManageMemberPermissions(identity, env)\` التي تميّز مالك النظام الحالي.
- المصادقة الداخلية تعيد \`identity.internal\` و\`username\` و\`role\`، ومصادقة Firebase تعيد claims مع subject.
- \`assets/core.js\` يوفّر \`TG.loggedIn()\` و\`TG.getIdToken()\` لتطبيقات المركز.
- \`admin.html\` و\`assets/admin.js\` هما لوحة الإدارة المشتركة الحالية.
- عقد v2 ومنطق المجال في \`platform/core.mjs\` مستقلان عن التخزين، والإذن الافتراضي رفض.

## 3. اختيار التخزين وحدوده
اختير D1 كخيار تخزين علائقي لنسخة الويب Preview فقط. لا يوجد binding أو قاعدة D1 مثبتة فعلياً في إعدادات المستودع الحالية، لذلك لا يمكن تهيئته دون إنشاء قاعدة مستقلة والحصول على database_id حقيقي من حساب Cloudflare. لا يُسمح باختلاق المعرف أو إعادة استخدام قاعدة الأدوات الحالية.

تم تصميم المحول لقبول binding باسم \`PLATFORM_CORE_PREVIEW_DB\` مع علامة ثابتة داخل قاعدة البيانات. عند غياب binding أو عدم تطابق العلامة، يعيد النظام 503 ولا يرجع إلى ACCESS_KV أو Durable Objects.

## 4. المصادقة
- تمر جميع مسارات Preview عبر Worker \`authenticated()\`.
- إنشاء مالك المنصة التجريبي الأول يتطلب اجتياز \`canManageMemberPermissions()\` للحساب الحالي.
- يربط bootstrap الحساب الحالي بشخص جديد فقط، باستخدام Provider Identity ومعرف حساب ثابت مشتق تشفيرياً من هوية المزود.
- لا يحدث دمج للحسابات القديمة ولا البحث عن تطابق بالاسم أو البريد.
- بعد bootstrap، يطابق المحرك الهوية الخارجية بالرابط النشط وسجل person وplatform_owner؛ الحسابات غير المرتبطة ترفض.
- واجهة المجموعات مخفية من لوحة الإدارة لغير المالك، كما يتحقق Worker من ذلك خادمياً.

## 5. الملفات التي بُني عليها التنفيذ
- \`platform/core.mjs\`: قواعد المجال v2 والتحقق من الروابط والمجموعات والعضويات والمنح.
- \`contracts/center-platform.v2.schema.json\`: عقد البيانات.
- \`worker/platform-core-preview-store.mjs\`: محول D1.
- \`worker/platform-core-preview-api.mjs\`: API إدارة Preview.
- \`worker/migrations-platform-core-preview/0001_initial.sql\`: مخطط قاعدة منفصل بعلامة Preview.
- \`worker/index.js\`: بوابة المصادقة والتوجيه.
- \`platform-admin.html\`, \`assets/platform-admin.js\`, \`assets/platform-admin.css\`: شاشة الإدارة العربية.
- \`admin.html\`, \`assets/admin.js\`: رابط لوحة الإدارة.
- \`tests/platform-core-preview-*.test.mjs\`: اختبارات التخزين وAPI والعزل.

## 6. مخاطر وحدود
- لا توجد قاعدة D1 مخصصة أو binding حقيقي حتى الآن. لذلك واجهة التشغيل ستوضح أن التخزين غير مهيأ بدلاً من استعمال مخزن قائم.
- تخزين Snapshot JSON واحد مع revision مناسب لإثبات التصميم في Preview فقط؛ لا يمثل النموذج العلائقي النهائي أو مخزن الأدوات التشغيلي.
- يجب لاحقاً تصميم جداول مفهرسة ومعاملات/علاقات دقيقة قبل التوسع أو الاعتماد التشغيلي.
- لا توجد حتى الآن صلاحيات تنفيذية لمجموعة مدير مجموعة داخل UI؛ لوحة إدارة النواة في هذه الدفعة مقصورة على مالك النظام. أدوار المجموعة ومساحاتها محفوظة في النواة ويمكن توسيع التفويض لاحقاً.
- لا تختبر الشاشة على Worker حي في هذه الدفعة ما لم يتم تجهيز D1 مخصص ونشر Preview منفصل؛ الاختبارات تستخدم D1 mock في الذاكرة.

## 7. القرار
READY_FOR_BLUEPRINT — المعلومات كافية لبناء طبقة تخزين مخصصة، API محمي وواجهة إدارة Preview، مع تأجيل إنشاء مورد D1 وتوصيله يدوياً.
