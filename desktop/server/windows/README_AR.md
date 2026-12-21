# إعداد الخادم على Windows

الخادم يُشغل عبر Windows Task Scheduler بحساب SYSTEM، مع إعادة تشغيل العملية عند خروجها. هذا Scheduled Task وليس Windows Service مسجلاً في Service Control Manager.

## طريقة التثبيت المعتمدة: خادم مركزي وفتح من المتصفح

التثبيت المعتاد يكون على **جهاز الخادم الرئيسي فقط**. لا تثبّت الخادم أو PostgreSQL على أجهزة الموظفين، ولا يحتاج الموظف إلى ملف EXE مستقل للوصول إلى مركز الأدوات.

1. شغّل `Tools-Center-Setup.exe` على جهاز الخادم الرئيسي بصفة مسؤول، واختر «الخادم الرئيسي».
2. أكمل إعداد Node.js وPostgreSQL والشبكة وحساب مالك النظام.
3. بعد ظهور رسالة نجاح التثبيت، افتح الرابط المحلي الذي يعرضه المعالج، مثل `https://<SERVER-IP>:8787/desktop/`.
4. على كل جهاز موظف، افتح رابط الخادم نفسه من Edge أو Chrome. يمكن للموظف اختيار «تثبيت هذا الموقع كتطبيق» من قائمة المتصفح لإنشاء اختصار مستقل في سطح المكتب وقائمة ابدأ؛ لا يُثبت خادماً ولا قاعدة بيانات على جهاز الموظف.

**شهادة HTTPS:** إذا كان الخادم يستخدم شهادة محلية ذاتية التوقيع، انسخ ملف `ToolsCenter-Client-Onboarding.zip` من `C:\ProgramData\ToolsCenter\` إلى جهاز الموظف. استخرج الملف، ثم شغّل `Install-ToolsCenterClientTrust.ps1` بصفة مسؤول مرة واحدة لتوثيق شهادة الخادم. بعد ذلك افتح رابط الخادم في المتصفح. لا يحتوي ملف الربط على كلمة مرور قاعدة البيانات أو المفتاح الخاص للخادم.

**ملاحظة:** يبقى تطبيق Windows المكتبي اختيارياً لأجهزة الإدارة أو الاستخدام المخصص، وليس شرطاً لتشغيل مركز الأدوات على أجهزة الموظفين. لا تستخدم خيار «جهاز موظف» في المثبت عند اتباع طريقة المتصفح.

### ما الذي لا ينفذه المعالج تلقائياً؟

- لا يثبت Node.js أو PostgreSQL نيابة عنك؛ يجب تثبيتهما مسبقاً.
- لا يضيف أدوات الموقع القديمة ولا ينقل LocalStorage/IndexedDB/Firebase أو بيانات ERP.
- لا ينشئ سجلاً في DNS الخاص بالشركة؛ الاتصال الافتراضي يتم بعنوان IPv4 الذي تختاره في معالج الخادم. خانة اسم DNS البديل اختيارية، ولا تُستخدم إلا إذا كان لديكم سجل DNS مضبوط مسبقاً.
- لا يفعّل تحديثات EXE الموقّعة تلقائياً. إعداد مفاتيح توقيع الإصدارات ونشرها يظل خطوة إدارة مستقلة.

## التثبيت اليدوي المتقدم

يمكن استخدام الإجراءات اليدوية أدناه للصيانة أو التشخيص، لكنها ليست المسار المعتاد للتثبيت الجديد.

إذا كان مجلد ملفات الخادم الذي اخترته يحتوي ملفات سابقة، فلن يستبدلها المعالج. سيقترح مجلداً جديداً بجواره باسم `<اسم-المجلد>-Installed` (ويضيف رقماً إذا كان الاسم مستخدماً)، ويمكنك الموافقة أو إلغاء العملية. تبقى ملفات المجلد الأصلي كما هي.

## المتطلبات

- Windows 10/11 أو Windows Server.
- Node.js 22 أو أحدث مثبت Machine-wide.
- PostgreSQL مستقل جديد.
- شهادة TLS موثوقة تحتوي عنوان IPv4 للخادم ضمن SAN؛ لا يلزم اسم DNS داخلي.

## تثبيت أول مرة (يدوي)

## المتطلبات

- Windows 10/11 أو Windows Server.
- Node.js 22 أو أحدث مثبت Machine-wide.
- PostgreSQL مستقل جديد.
- شهادة TLS موثوقة تحتوي عنوان IPv4 للخادم ضمن SAN؛ لا يلزم اسم DNS داخلي.

## تثبيت أول مرة

من مجلد المستودع شغّل PowerShell كمسؤول:

\`\`\`powershell
Set-ExecutionPolicy -Scope Process Bypass
# عند تشغيل السكربت من مستودع Git:
.\desktop\server\windows\Install-ToolsCenterServer.ps1
# أو عند فك حزمة Tools-Center-Server ZIP إلى مجلد العمل:
.\server\windows\Install-ToolsCenterServer.ps1
\`\`\`

عدّل \`C:\ProgramData\ToolsCenter\server.env\`:
- \`DATABASE_URL\` لقاعدة \`tools_center\` المخصصة.
- \`TC_HOST=0.0.0.0\` و\`TC_PUBLIC_ORIGIN=https://tools-center.local:8787\`.
- \`TC_TLS_CERT\` و\`TC_TLS_KEY\`.
- \`TC_UPDATE_PUBLIC_KEY_PEM\` بالمفتاح العام فقط.
- \`TC_GITHUB_TOKEN\` بصلاحية Contents: Read للمستودع الخاص، إن كانت Releases خاصة.
- \`TC_BOOTSTRAP_SECRET\` برمز قوي لمرة واحدة.
- مسارات \`TC_DATA_DIR\` و\`TC_STAGING_DIR\` و\`TC_BACKUP_DIR\` و\`TC_FILES_DIR\`.

أنشئ قاعدة PostgreSQL فارغة باسم \`tools_center\` ومستخدم خدمة محدود الصلاحيات. لا تستخدم قاعدة مركز الأدوات القديمة ولا قاعدة ERP. بعد مراجعة عنوان القاعدة، نفّذ داخل \`C:\Program Files\ToolsCenter\server\`:

\`\`\`powershell
$env:DATABASE_URL="postgresql://tools_center:...@127.0.0.1:5432/tools_center"
$env:TC_ALLOW_SCHEMA_MIGRATION="true"
$env:TC_CONFIRM_DATABASE="TOOLS_CENTER_NEW_DATABASE_ONLY"
npm run migrate
\`\`\`

ثم نفّذ ترحيل وحدة الأجر الإضافي بشكل صريح بعد أخذ نسخة احتياطية سليمة. يضيف الترحيل مخطط `overtime` إلى قاعدة مركز الأدوات المحلية `tools_center` فقط، ولا يغيّر قاعدة أو تطبيقاً آخر:

```powershell
$env:DATABASE_URL="postgresql://tools_center:...@127.0.0.1:5432/tools_center"
$env:TC_ALLOW_OVERTIME_MIGRATION="true"
$env:TC_CONFIRM_OVERTIME_DATABASE="TOOLS_CENTER_LOCAL_OVERTIME_ONLY"
npm run migrate:overtime
```

لا يُشغّل هذا الترحيل تلقائياً عند بدء الخادم. راجع اتصال قاعدة البيانات واحتفظ بنسخة احتياطية قبل تنفيذه.

ثم شغّل مهمة بدء التشغيل:

\`\`\`powershell
C:\Program Files\ToolsCenter\server\windows\Install-ToolsCenterServerTask.ps1
\`\`\`

سجل الخادم في \`C:\ProgramData\ToolsCenter\logs\server.log\`.

## تحديث الخادم المركزي

1. جهّز حزمة خادم جديدة على جهاز بناء Windows:
   \`.\scripts\Build-DesktopServerBundle.ps1 -Version 1.1.0\`
2. وقّع ملف ZIP ببيان إصدار Ed25519 بعد إنشاء manifest يطابق حجمه وبصمته.
3. من لوحة المدير، فعّل وضع الصيانة وأنشئ نسخة احتياطية موثقة، ثم جهّز الإصدار وأعلنه واعتمده.
4. نزّل مكوّن \`server_bundle\` إلى جهاز الخادم، ثم سجّل بدء تثبيته من لوحة المدير.
5. شغّل أداة التحديث كمسؤول على جهاز الخادم:

\`\`\`powershell
.\Update-ToolsCenterServer.ps1 -BundlePath "C:\Downloads\Tools-Center-Server-1.1.0.zip" -ExpectedSha256 "<SHA256_FROM_SIGNED_MANIFEST>" -HealthUrl "https://tools-center.local:8787"
\`\`\`

تتحقق الأداة من بصمة ZIP، وتفحص ملفات Node، وتحتفظ بنسخة احتياطية من ملفات الخادم وواجهة الإدارة، ثم توقف مهمة الخادم وتُنهي عملية Node المحددة بواسطة PID ووقت بدء العملية قبل استبدال الملفات. إذا لم ينجح فحص HTTPS تعيد الملفات السابقة وتشغّل الخادم القديم. لا تشغّل أي ترحيل قاعدة بيانات تلقائياً؛ أي تعديل schema يحتاج ترحيلاً مستقلاً وخطة رجوع.

6. بعد رجوع صفحة الإدارة وفحص صحة الخادم، سجّل تأكيد نجاح تحديث الخادم في لوحة المدير، ثم تابع تحديث أجهزة Windows.

ملفات البيانات والنسخ الاحتياطية والشهادات و\`server.env\` تبقى داخل \`C:\ProgramData\ToolsCenter\` ولا تستبدلها حزمة الخادم.

## إزالة التشغيل التلقائي

\`\`\`powershell
C:\Program Files\ToolsCenter\server\windows\Uninstall-ToolsCenterServerTask.ps1
\`\`\`

هذه العملية تزيل مهمة بدء التشغيل فقط ولا تحذف قاعدة البيانات أو ملفات المستخدمين أو النسخ الاحتياطية.

### استكمال محاولة تثبيت غير مكتملة

إذا توقفت محاولة أولى بعد إنشاء قاعدة `tools_center` وحساب `tools_center_app` وقبل اكتمال إعداد الخادم، يفحص المعالج ملكية القاعدة ومحتوياتها. لا يحذف قاعدة موجودة. إذا كانت القاعدة فارغة تماماً ويملكها حساب الخدمة المتوقع، يعرض تأكيداً صريحاً لاستكمال الإعداد وإعادة تعيين كلمة مرور حساب الخدمة فقط. إذا وجد أي جداول أو كائنات بيانات، يتوقف ويحافظ على القاعدة دون تغيير.
