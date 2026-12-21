# إعداد الخادم على Windows

الخادم يُشغل عبر Windows Task Scheduler بحساب SYSTEM، مع إعادة تشغيل العملية عند خروجها. هذا Scheduled Task وليس Windows Service مسجلاً في Service Control Manager.

## التثبيت الرسومي (الموصى به)

بعد تثبيت Node.js وPostgreSQL على الخادم:

1. فك ضغط حزمة Tools-Center-Server مع إبقاء مجلدي server وclient في المستوى نفسه.
2. افتح مجلد server\windows وانقر نقراً مزدوجاً على Start-ToolsCenter-Setup.cmd. ستظهر نافذة رسومية عربية وتطلب صلاحية المسؤول عبر نافذة Windows.
3. يتحقق المثبّت تلقائياً من وجود Node.js 22 أو أحدث ومن ملف psql.exe الخاص بـ PostgreSQL، ويعرض الإصدار الذي عثر عليه.
4. اختر مجلد تثبيت ملفات الخادم على أي قرص متاح، ثم اختر وضع الشبكة المحلية أو التجربة المحلية. في وضع الشبكة، يكتشف عناوين IPv4 ويعرضها للاختيار.
5. أدخل منفذ PostgreSQL واسم مسؤول قاعدة البيانات وكلمة مروره، ثم اسم مالك النظام واسم الدخول وكلمة المرور.
6. اضغط «بدء تثبيت مركز الأدوات». تنفذ الأداة إعداد قاعدة البيانات والشهادة والمهام المجدولة والجدار الناري وإنشاء المالك الأول في الخلفية، وتعرض نتيجة الاكتمال أو الخطأ في النافذة.

تظل PowerShell أداة داخلية لأتمتة مهام Windows الإدارية فقط؛ لا يحتاج المستخدم إلى فتحها أو كتابة أوامر فيها. إذا كانت قاعدة tools_center أو هوية tools_center_app موجودة مسبقاً، يتوقف المعالج لحماية البيانات.

### ما الذي لا ينفذه المعالج تلقائياً؟

- لا يثبت Node.js أو PostgreSQL نيابة عنك؛ يجب تثبيتهما مسبقاً.
- لا يضيف أدوات الموقع القديمة ولا ينقل LocalStorage/IndexedDB/Firebase أو بيانات ERP.
- لا ينشئ سجل DNS في خادم DNS الخاص بالشركة؛ اسم الخادم يضاف إلى ملف hosts على الخادم، وتضيف حزمة الموظفين الاسم نفسه إلى أجهزة العملاء.
- لا يفعّل تحديثات EXE الموقّعة تلقائياً. إعداد مفاتيح توقيع الإصدارات ونشرها يظل خطوة إدارة مستقلة.

## التثبيت اليدوي المتقدم

يمكن استخدام الإجراءات اليدوية أدناه للصيانة أو التشخيص، لكنها ليست المسار المعتاد للتثبيت الجديد.

## المتطلبات

- Windows 10/11 أو Windows Server.
- Node.js 22 أو أحدث مثبت Machine-wide.
- PostgreSQL مستقل جديد.
- شهادة TLS موثوقة واسم DNS داخلي يطابق الشهادة.

## تثبيت أول مرة (يدوي)

## المتطلبات

- Windows 10/11 أو Windows Server.
- Node.js 22 أو أحدث مثبت Machine-wide.
- PostgreSQL مستقل جديد.
- شهادة TLS موثوقة واسم DNS داخلي يطابق الشهادة.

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
