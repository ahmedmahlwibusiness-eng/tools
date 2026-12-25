# تجهيز تخزين نواة مركز الأدوات — Preview فقط

## الحالة الحالية

- محول التخزين يستخدم Cloudflare D1 عبر binding باسم `PLATFORM_CORE_PREVIEW_DB`.
- تم ربط قاعدة D1 الموجودة باسم `preview-test` والمعرف المخصص لها في قسم `[[previews.d1_databases]]` فقط داخل `worker/wrangler.toml`.
- تمت إضافة متغير `PLATFORM_CORE_PREVIEW_MODE=1` داخل `[previews.vars]` فقط؛ لم يُضف إلى إعدادات Production.
- لم يتم تطبيق ملف التهيئة `0001_initial.sql` بعد. إلى أن تُنشأ الجداول وعلامة البيئة، ستعيد واجهة الإدارة 503.
- لا يوجد رجوع إلى `ACCESS_KV` أو Durable Objects الحالية، ولا يتم إنشاء قاعدة D1 أو تطبيق أي migration تلقائياً من Worker أو GitHub Actions.

## لماذا D1؟

تحتاج هوية الأشخاص وحسابات الدخول والعضويات والمجموعات ومساحات العمل وعلاقات الصلاحيات إلى معاملات وكتابة متسقة. لذلك تم اختيار D1 لنسخة الويب التجريبية، مع محول منفصل عن منطق المجال. لم يُعتمد هذا المورد لبيانات Production أو النسخة المحلية.

## قاعدة Preview المخصصة

قاعدة Preview المعتمدة موجودة بالفعل في حساب Cloudflare، واسمها الفعلي `preview-test`. لذلك لا تنشئ قاعدة أخرى، ولا تستخدم قاعدة `tools-center-db` أو أي قاعدة تخص الأدوات الحالية.

إعداد الربط في `worker/wrangler.toml` يجب أن يطابق الاسم والمعرف الفعليين:

```toml
[[previews.d1_databases]]
binding = "PLATFORM_CORE_PREVIEW_DB"
database_name = "preview-test"
database_id = "678d9d88-4d14-4b63-9f6e-6e7bb521333a"
migrations_dir = "migrations-platform-core-preview"
```

لا تضف هذا الربط إلى `[[d1_databases]]` في المستوى الأعلى؛ ذلك قد يجعل المورد متاحاً في إعداد Production.

## تطبيق التهيئة

### من الطرفية (داخل مجلد `worker`)

الأمر التالي يعمل في PowerShell أو Terminal، وليس داخل محرر SQL في لوحة Cloudflare:

```bash
npx wrangler d1 execute preview-test --remote --file=migrations-platform-core-preview/0001_initial.sql
```

### من محرر SQL في لوحة Cloudflare

محرر D1 Console يقبل SQL فقط. لا تلصق فيه الأمر الذي يبدأ بـ `npx wrangler`. يمكن تنفيذ ملف التهيئة على شكل ثلاث تعليمات SQL، واحدة في كل مرة:

**1. إنشاء جدول علامة البيئة:**

```sql
CREATE TABLE IF NOT EXISTS platform_core_preview_meta (
  meta_id TEXT PRIMARY KEY CHECK (meta_id = 'primary'),
  environment_marker TEXT NOT NULL,
  contract_version TEXT NOT NULL,
  created_at TEXT NOT NULL
);
```

**2. إدخال علامة Preview وإصدار العقد:**

```sql
INSERT INTO platform_core_preview_meta (
  meta_id, environment_marker, contract_version, created_at
)
VALUES (
  'primary',
  'tools-center-platform-core-preview-v1',
  '2.0.0',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
)
ON CONFLICT(meta_id) DO NOTHING;
```

**3. إنشاء جدول حالة النواة:**

```sql
CREATE TABLE IF NOT EXISTS platform_core_preview_state (
  state_id TEXT PRIMARY KEY CHECK (state_id = 'primary'),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  updated_at TEXT NOT NULL
);
```

نفّذ هذه التعليمات فقط داخل قاعدة `preview-test` التي يظهر معرفها في رابط الصفحة. لا تنفذها في قاعدة أخرى.

## التحقق بعد التنفيذ

نفّذ الاستعلام التالي في محرر SQL:

```sql
SELECT meta_id, environment_marker, contract_version
FROM platform_core_preview_meta;
```

يجب أن يظهر صف واحد بعلامة `tools-center-platform-core-preview-v1` والإصدار `2.0.0`. ثم تحقق من الجدولين:

```sql
SELECT name
FROM sqlite_master
WHERE type = 'table'
  AND name IN ('platform_core_preview_meta', 'platform_core_preview_state')
ORDER BY name;
```

بعد ظهور الجدولين والعلامة الصحيحة، يمكن تشغيل فحص حالة واجهة الإدارة على Worker Preview.

## تصميم التخزين الأولي

تخزن هذه النسخة لقطة JSON واحدة للنواة في صف واحد داخل `platform_core_preview_state` مع رقم مراجعة متزايد. كل تعديل يستخدم تحديثاً شرطياً على رقم المراجعة السابق؛ إذا سبق طلب آخر في الحفظ، يرفض الطلب المتعارض برسالة 409 بدلاً من الكتابة فوق تحديث أحدث.

هذا الأسلوب مقصود لتجربة نطاق صغيرة ومحدودة. ليس مخطط تخزين الإنتاج النهائي ولا مصمماً لتخزين جميع سجلات الأدوات أو ملفاتها. قبل التوسع أو التشغيل الفعلي يلزم تصميم جداول علائقية مفهرسة وخطة ترحيل واختبارات استعادة مستقلة.

## ضوابط العزل

- لا يُقبل المخزن إلا إذا وجد جدول العلامة والقيمة والإصدار المتوقعان.
- قاعدة غير مهيأة أو تحمل علامة مختلفة تُرفض.
- لا يستخدم هذا المحول `ACCESS_KV` أو مخزن العهد أو مذكرات التحويل أو التكليفات.
- واجهات الإدارة تقبل طلبات مالك النظام فقط.
- أول ربط لحساب الدخول بالشخص ينشأ بعملية bootstrap صريحة من حساب المدير الحالي؛ لا يوجد دمج لحسابات موجودة بالاسم أو البريد.
- المشاركة بين المجموعات تظل معطلة.
- لا توجد مزامنة مع PostgreSQL المحلي أو ERP أو المدونة أو مشروع LAN.

## الرجوع

لإيقاف الميزة في Preview:
1. أزل `PLATFORM_CORE_PREVIEW_MODE` من إعدادات Preview.
2. أزل binding التجريبي من إعداد Preview.
3. احتفظ بقاعدة Preview أو احذفها يدوياً بعد أخذ نسخة إن كانت تحتوي بيانات يراد الاحتفاظ بها.

لا تحذف القاعدة ولا تطبق هذه التعليمات على Production.
