# إعداد الخادم على Windows

الخادم يُشغل عبر Windows Task Scheduler بحساب SYSTEM، مع إعادة تشغيل العملية عند خروجها. هذا Scheduled Task وليس Windows Service مسجلاً في Service Control Manager.

## التثبيت الموحّد (الموصى به)

بدلاً من تنفيذ أوامر إنشاء قاعدة البيانات والشهادة وإعداد الشبكة يدوياً، شغّل معالج التثبيت المرفق بالحزمة:

1. ثبّت مسبقاً Node.js 22 أو أحدث وPostgreSQL على جهاز الخادم. المعالج يفحص وجودهما ولا ينزّل برامج النظام أو يغير إصداراتها.
2. فك ضغط `Tools-Center-Server-0.1.0.zip` إلى مجلد واحد، مع إبقاء مجلدي `server` و`client` في المستوى نفسه.
3. افتح PowerShell بصفة مسؤول، وانتقل إلى مجلد `server\windows` داخل الحزمة.
4. نفّذ:

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
.\Install-ToolsCenter.ps1
```

5. اختر شبكة محلية أو تجربة على هذا الجهاز فقط. في وضع الشبكة، حدد عنوان IPv4 واسم الخادم الداخلي. أدخل اسم مسؤول PostgreSQL؛ سيطلب `psql` كلمة المرور مباشرة.
6. ينشئ المعالج مستخدم قاعدة خدمة عشوائي كلمة المرور وقاعدة جديدة باسم `tools_center`، ويطبق جداول النظام، وينشئ شهادة TLS محلية، ويجهز التشغيل التلقائي ويفتح TCP 8787 لملفات تعريف Domain/Private فقط.
7. يطلب المعالج الاسم الظاهر واسم دخول المالك وكلمة المرور وتأكيدها، ثم ينشئ حساب `system_owner` الأول داخل قاعدة البيانات. يمسح رمز التهيئة من `server.env` ويعيد تشغيل الخادم، ثم يفتح شاشة تسجيل الدخول. عند تعطل خطوة إنشاء المالك، يحتفظ برمز التهيئة مؤقتاً في `C:\ProgramData\ToolsCenter\INITIAL-OWNER-SETUP.txt` لاستكمال الإعداد يدوياً.

**حماية البيانات:** إذا كانت قاعدة `tools_center` أو هوية `tools_center_app` موجودة مسبقاً، يتوقف المعالج ولا يحذفها ولا يعيد استخدامها. لا يلمس قاعدة مركز الأدوات القديمة أو Firebase/Cloudflare أو أي قاعدة ERP. لا يفتح منفذ PostgreSQL 5432 على الشبكة.

**ربط أجهزة الموظفين:** ينتج المعالج `C:\ProgramData\ToolsCenter\ToolsCenter-Client-Onboarding.zip`. وزّع هذه الحزمة على أجهزة الموظفين. بعد فكها، شغّل `Install-ToolsCenterClientTrust.ps1` بصفة مسؤول لتثبيت شهادة الثقة وإعداد عنوان الخادم المشترك، ثم ثبّت EXE وشغّله؛ يقرأ العميل عنوان الخادم تلقائياً. لا تنسخ ملف `server.pfx` أو `server.env` أو كلمات مرور الخادم إلى أجهزة الموظفين.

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
