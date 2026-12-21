[CmdletBinding()]
param(
  [string]$InstallRoot = "$env:ProgramFiles\ToolsCenter",
  [string]$ConfigFile = ""
)
$ErrorActionPreference = "Stop"
$config = $null
if ($ConfigFile) {
  if (-not (Test-Path -LiteralPath $ConfigFile -PathType Leaf)) { throw "ملف إعدادات معالج التثبيت غير موجود." }
  $config = Get-Content -LiteralPath $ConfigFile -Raw -Encoding UTF8 | ConvertFrom-Json
  Remove-Item -LiteralPath $ConfigFile -Force -ErrorAction SilentlyContinue
}

function New-Token([int]$Bytes = 32) {
  $b = New-Object byte[] $Bytes
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($b) } finally { $rng.Dispose() }
  [Convert]::ToBase64String($b).TrimEnd("=").Replace("+", "-").Replace("/", "_")
}
function Is-Admin {
  $p = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
if (-not (Is-Admin)) { throw "شغّل PowerShell بصفة مسؤول." }

Write-Host "معالج تثبيت مركز الأدوات - الخادم المركزي" -ForegroundColor Green
$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) { throw "ثبّت Node.js 22 أو أحدث على الخادم ثم أعد المحاولة." }
$nodeVersion = (& $node.Source --version).Trim()
if ($nodeVersion -notmatch "^v?(\d+)\." -or [int]$Matches[1] -lt 22) { throw "إصدار Node.js يجب أن يكون 22 أو أحدث." }
function Find-PsqlPath([string]$ConfiguredPath = "") {
  if (-not [string]::IsNullOrWhiteSpace($ConfiguredPath)) {
    $selected = [Environment]::ExpandEnvironmentVariables($ConfiguredPath.Trim().Trim('"'))
    if ((Test-Path -LiteralPath $selected -PathType Leaf) -and [IO.Path]::GetFileName($selected) -ieq "psql.exe") {
      return [IO.Path]::GetFullPath($selected)
    }
    throw "مسار psql.exe المحدد غير صالح. اختر ملف psql.exe من مجلد PostgreSQL."
  }

  $command = Get-Command psql.exe -ErrorAction SilentlyContinue
  if ($command -and $command.Source -and (Test-Path -LiteralPath $command.Source -PathType Leaf)) {
    return [IO.Path]::GetFullPath($command.Source)
  }

  $roots = @(
    (Join-Path $env:ProgramFiles "PostgreSQL"),
    (Join-Path ([Environment]::GetEnvironmentVariable("ProgramFiles(x86)")) "PostgreSQL"),
    (Join-Path $env:LOCALAPPDATA "Programs\PostgreSQL")
  )
  foreach ($registryRoot in @("HKLM:\SOFTWARE\PostgreSQL\Installations","HKLM:\SOFTWARE\WOW6432Node\PostgreSQL\Installations")) {
    if (Test-Path -LiteralPath $registryRoot) {
      foreach ($key in @(Get-ChildItem -LiteralPath $registryRoot -ErrorAction SilentlyContinue)) {
        $properties = Get-ItemProperty -LiteralPath $key.PSPath -ErrorAction SilentlyContinue
        foreach ($propertyName in @("Base Directory","BaseDirectory","Install Path","InstallPath")) {
          $property = $properties.PSObject.Properties[$propertyName]
          if ($property -and $property.Value) {
            $base = [Environment]::ExpandEnvironmentVariables([string]$property.Value)
            foreach ($candidate in @((Join-Path $base "bin\psql.exe"),(Join-Path $base "psql.exe"))) {
              if (Test-Path -LiteralPath $candidate -PathType Leaf) { return [IO.Path]::GetFullPath($candidate) }
            }
          }
        }
      }
    }
  }

  try {
    foreach ($service in @(Get-CimInstance Win32_Service -ErrorAction Stop | Where-Object { $_.Name -like "postgresql*" -or $_.DisplayName -like "*PostgreSQL*" })) {
      $servicePath = [string]$service.PathName
      $executable = $null
      if ($servicePath -match '^\s*"([^"]+\.exe)"') { $executable = $Matches[1] }
      elseif ($servicePath -match '^\s*(.+?\.exe)(?:\s|$)') { $executable = $Matches[1] }
      if ($executable -and (Test-Path -LiteralPath $executable -PathType Leaf)) {
        $candidate = Join-Path (Split-Path -Parent $executable) "psql.exe"
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { return [IO.Path]::GetFullPath($candidate) }
      }
    }
  } catch {}

  foreach ($root in $roots) {
    if (Test-Path -LiteralPath $root -PathType Container) {
      foreach ($versionDirectory in @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue)) {
        $candidate = Join-Path $versionDirectory.FullName "bin\psql.exe"
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { return [IO.Path]::GetFullPath($candidate) }
      }
    }
  }
  return $null
}

$configuredPsqlPath = if ($config) { [string]$config.psqlPath } else { "" }
$psqlPath = Find-PsqlPath $configuredPsqlPath
if (-not $psqlPath) {
  throw "لم يتم العثور على psql.exe. قد يكون PostgreSQL مثبتاً دون أدوات سطر الأوامر. أعد فتح المعالج وحدد ملف psql.exe يدوياً."
}
$psqlVersion = (& $psqlPath --version 2>$null | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $psqlVersion -notmatch "^psql \(PostgreSQL\)") {
  throw "ملف psql.exe المحدد لا يعمل أو ليس أداة PostgreSQL الصحيحة."
}

$sourceServer = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$sourceClient = (Resolve-Path (Join-Path $sourceServer "..\client")).Path
$envExampleSource = Join-Path $sourceServer ".env.example"
if (-not (Test-Path -LiteralPath $envExampleSource -PathType Leaf)) {
  throw "الحزمة غير مكتملة: ملف server\.env.example غير موجود. لم يتم تغيير قاعدة البيانات أو حساب الخدمة."
}
if (-not (Test-Path (Join-Path $sourceServer "node_modules\pg")) -or -not (Test-Path (Join-Path $sourceClient "public\index.html"))) {
  throw "الحزمة غير مكتملة. استخدم Tools-Center-Server ZIP الكامل الذي يحتوي server وclient وnode_modules."
}
$dataRoot = Join-Path $env:ProgramData "ToolsCenter"
$envFile = Join-Path $dataRoot "server.env"
$existingTask = Get-ScheduledTask -TaskName "ToolsCenterLANServer" -ErrorAction SilentlyContinue
if ($existingTask) {
  throw "يوجد إعداد سابق للخادم. أوقفت التثبيت لمنع الكتابة فوق إعداد أو بيانات موجودة."
}
if (Test-Path -LiteralPath $envFile -PathType Leaf) {
  $existingEnv = Get-Content -LiteralPath $envFile -Raw -ErrorAction Stop
  $isUntouchedTemplate = $existingEnv.Contains("DATABASE_URL=postgresql://tools_center:CHANGE_ME@") -and
    $existingEnv.Contains("TC_BOOTSTRAP_SECRET=REPLACE_WITH_ONE_TIME_RANDOM_SECRET")
  if (-not $isUntouchedTemplate) {
    throw "يوجد ملف إعدادات خادم سابق غير افتراضي. لن أستبدله أو ألمس بياناته."
  }
}
if ($config) {
  $mode = [string]$config.mode
} else {
  Write-Host "اختر نمط التشغيل:"
  Write-Host "1 - شبكة محلية (أجهزة الموظفين)"
  Write-Host "2 - تجربة محلية على هذا الكمبيوتر فقط"
  $mode = Read-Host "الاختيار [1]"
  if (-not $mode) { $mode = "1" }
}
if ($mode -notin @("1","2")) { throw "اختيار غير صالح." }
$isLan = $mode -eq "1"
$origin = "http://127.0.0.1:8787"
$hostName = ""
$serverIp = ""
if ($isLan) {
  $ips = @(Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -ne "127.0.0.1" -and $_.IPAddress -notlike "169.254.*" } |
    Select-Object -ExpandProperty IPAddress -Unique)
  if ($ips.Count -eq 0) { throw "لم يتم العثور على عنوان IPv4 للخادم." }
  Write-Host ("عناوين الخادم: " + ($ips -join ", "))
  if ($config) {
    $serverIp = [string]$config.serverIp
    $hostName = ([string]$config.hostName).Trim().ToLowerInvariant()
  } else {
    $serverIp = Read-Host ("عنوان IPv4 الذي ستستخدمه أجهزة الموظفين [" + $ips[0] + "]")
    if (-not $serverIp) { $serverIp = $ips[0] }
    $hostName = (Read-Host "اسم الخادم داخل الشبكة (مثال tools-center.local)").Trim().ToLowerInvariant()
  }
  if ($ips -notcontains $serverIp) { throw "العنوان المختار ليس عنواناً على هذا الخادم." }
  if ($hostName -notmatch "^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$") { throw "اسم الشبكة غير صالح." }
  $origin = "https://" + $hostName + ":8787"
}

if ($config) {
  $pgPort = [string]$config.pgPort
  $pgAdmin = [string]$config.pgAdmin
  $env:PGPASSWORD = [string]$config.pgPassword
} else {
  Write-Host "أدخل حساب مسؤول PostgreSQL. سيطلب psql كلمة المرور مباشرة ولا يحفظها هذا المعالج."
  $pgPort = Read-Host "منفذ PostgreSQL [5432]"
  if (-not $pgPort) { $pgPort = "5432" }
  $pgAdmin = Read-Host "اسم مسؤول PostgreSQL [postgres]"
  if (-not $pgAdmin) { $pgAdmin = "postgres" }
}
if ($pgPort -notmatch "^\d{1,5}$" -or [int]$pgPort -lt 1 -or [int]$pgPort -gt 65535) { throw "منفذ PostgreSQL غير صالح." }
if ($pgAdmin -notmatch "^[A-Za-z_][A-Za-z0-9_]{0,62}$") { throw "اسم مسؤول PostgreSQL غير صالح." }
$psqlArgs = @("-h","127.0.0.1","-p",$pgPort,"-U",$pgAdmin,"-d","postgres","-X","-A","-t")
if (-not $config) { $psqlArgs += "-W" }
$test = & $psqlPath @psqlArgs -c "SELECT 1;"
if ($LASTEXITCODE -ne 0 -or ($test | Out-String).Trim() -ne "1") { throw "تعذر الاتصال بقاعدة PostgreSQL. تحقق من كلمة المرور والمنفذ وتشغيل الخدمة." }
$dbExists = & $psqlPath @psqlArgs -c "SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_database WHERE datname='tools_center') THEN 'yes' ELSE 'no' END;"
if ($LASTEXITCODE -ne 0) { throw "تعذر فحص قاعدة البيانات." }
$roleExists = & $psqlPath @psqlArgs -c "SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname='tools_center_app') THEN 'yes' ELSE 'no' END;"
if ($LASTEXITCODE -ne 0) { throw "تعذر فحص مستخدم قاعدة البيانات." }

$hasDatabase = (($dbExists | Out-String).Trim() -eq "yes")
$hasServiceRole = (($roleExists | Out-String).Trim() -eq "yes")
if ($hasDatabase -ne $hasServiceRole) {
  throw "تم العثور على قاعدة tools_center أو حساب tools_center_app منفرداً. أوقفت التثبيت دون تعديلهما؛ يلزم فحص يدوي قبل الاستكمال."
}

$recoverEmptyDatabase = $false
if ($hasDatabase -and $hasServiceRole) {
  $ownerCheck = & $psqlPath @psqlArgs -c "SELECT CASE WHEN r.rolname='tools_center_app' AND r.rolcanlogin AND NOT r.rolsuper THEN 'yes' ELSE 'no' END FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba WHERE d.datname='tools_center';"
  if ($LASTEXITCODE -ne 0 -or ($ownerCheck | Out-String).Trim() -ne "yes") {
    throw "قاعدة tools_center موجودة، لكن ملكيتها أو خصائص حساب الخدمة لا تطابق التثبيت الأولي. لم أغير شيئاً."
  }

  $databaseCheckArgs = @("-h","127.0.0.1","-p",$pgPort,"-U",$pgAdmin,"-d","tools_center","-X","-A","-t")
  if (-not $config) { $databaseCheckArgs += "-W" }
  $tableCountResult = & $psqlPath @databaseCheckArgs -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND c.relkind IN ('r','p','v','m','S','f');"
  if ($LASTEXITCODE -ne 0) { throw "تعذر فحص محتويات قاعدة tools_center؛ لم أغير القاعدة أو حساب الخدمة." }
  $tableCountText = ($tableCountResult | Out-String).Trim()
  $tableCount = 0
  if (-not [int]::TryParse($tableCountText, [ref]$tableCount)) {
    throw "تعذر قراءة نتيجة فحص قاعدة البيانات؛ لم أغير القاعدة أو حساب الخدمة."
  }
  if ($tableCount -gt 0) {
    throw "قاعدة tools_center تحتوي على $tableCount كائنات بيانات. أوقفت التثبيت لحماية محتوياتها. لن يتم حذفها أو تغيير كلمة مرور حساب الخدمة."
  }

  Add-Type -AssemblyName System.Windows.Forms
  $recoveryMessage = "تم العثور على محاولة تثبيت سابقة غير مكتملة. قاعدة tools_center موجودة لكنها فارغة تماماً، وحساب الخدمة يملكها." +
    [Environment]::NewLine + [Environment]::NewLine +
    "هل تريد استكمال التثبيت باستخدام القاعدة الحالية وإعادة تعيين كلمة مرور حساب الخدمة؟" +
    [Environment]::NewLine + [Environment]::NewLine +
    "لن يتم حذف قاعدة البيانات."
  $recoveryChoice = [System.Windows.Forms.MessageBox]::Show(
    $recoveryMessage,
    "استكمال تثبيت غير مكتمل",
    [System.Windows.Forms.MessageBoxButtons]::YesNo,
    [System.Windows.Forms.MessageBoxIcon]::Warning,
    [System.Windows.Forms.MessageBoxDefaultButton]::Button2
  )
  if ($recoveryChoice -ne [System.Windows.Forms.DialogResult]::Yes) {
    throw "أُلغي الاستكمال بناءً على اختيارك. لم يتم حذف قاعدة البيانات أو تغيير حساب الخدمة."
  }
  $recoverEmptyDatabase = $true
}

$dbPassword = New-Token 36
$bootstrapSecret = New-Token 36

# Copy and validate all server files and the environment template before changing database credentials.
& (Join-Path $PSScriptRoot "Install-ToolsCenterServer.ps1") -InstallRoot $InstallRoot

try {
  if ($recoverEmptyDatabase) {
    $alterArgs = @("-h","127.0.0.1","-p",$pgPort,"-U",$pgAdmin,"-d","postgres","-X","-v","ON_ERROR_STOP=1")
    if (-not $config) { $alterArgs += "-W" }
    $alterArgs += @("-c","ALTER ROLE tools_center_app WITH PASSWORD '$dbPassword';")
    & $psqlPath @alterArgs
    if ($LASTEXITCODE -ne 0) { throw "تعذر إعادة ضبط كلمة مرور حساب الخدمة؛ قاعدة البيانات لم تُحذف." }
  } else {
    $sqlPath = Join-Path $env:TEMP ("tools-center-init-" + [Guid]::NewGuid().ToString("N") + ".sql")
    $sqlLines = @(
      "CREATE ROLE tools_center_app LOGIN PASSWORD '$dbPassword';",
      "CREATE DATABASE tools_center OWNER tools_center_app ENCODING 'UTF8';"
    )
    Set-Content -LiteralPath $sqlPath -Value $sqlLines -Encoding ASCII
    try {
      $createArgs = @("-h","127.0.0.1","-p",$pgPort,"-U",$pgAdmin,"-d","postgres","-X","-v","ON_ERROR_STOP=1","-f",$sqlPath)
      if (-not $config) { $createArgs = @("-h","127.0.0.1","-p",$pgPort,"-U",$pgAdmin,"-d","postgres","-X","-W","-v","ON_ERROR_STOP=1","-f",$sqlPath) }
      & $psqlPath @createArgs
      if ($LASTEXITCODE -ne 0) { throw "تعذر إنشاء قاعدة مركز الأدوات." }
    } finally {
      Remove-Item -LiteralPath $sqlPath -Force -ErrorAction SilentlyContinue
    }
  }
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
$certPath = ""
$pfxPassword = ""
$rootCer = ""
if ($isLan) {
  $certDir = Join-Path $dataRoot "certs"
  New-Item -ItemType Directory -Path $certDir -Force | Out-Null
  $ca = New-SelfSignedCertificate -Type Custom -Subject ("CN=Tools Center Root CA " + $env:COMPUTERNAME) -CertStoreLocation "Cert:\LocalMachine\My" -KeyAlgorithm RSA -KeyLength 3072 -KeyUsage CertSign,CRLSign,DigitalSignature -TextExtension @("2.5.29.19={critical}{text}ca=1&pathlength=0") -NotAfter (Get-Date).AddYears(10)
  $serverCert = New-SelfSignedCertificate -Type Custom -Subject ("CN=" + $hostName) -DnsName $hostName -Signer $ca -CertStoreLocation "Cert:\LocalMachine\My" -KeyAlgorithm RSA -KeyLength 2048 -KeyExportPolicy Exportable -KeyUsage DigitalSignature,KeyEncipherment -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.1") -NotAfter (Get-Date).AddYears(3)
  $pfxPassword = New-Token 32
  $securePfx = ConvertTo-SecureString $pfxPassword -AsPlainText -Force
  $certPath = Join-Path $certDir "server.pfx"
  Export-PfxCertificate -Cert $serverCert -FilePath $certPath -Password $securePfx -ChainOption BuildChain | Out-Null
  $rootCer = Join-Path $certDir "ToolsCenter-RootCA.cer"
  Export-Certificate -Cert $ca -FilePath $rootCer -Type CERT | Out-Null
  Import-Certificate -FilePath $rootCer -CertStoreLocation "Cert:\LocalMachine\Root" | Out-Null
  $hosts = Join-Path $env:SystemRoot "System32\drivers\etc\hosts"
  $hostMappingExists = $false
  foreach ($line in @(Get-Content -LiteralPath $hosts -ErrorAction Stop)) {
    $clean = ($line -split "#", 2)[0].Trim()
    if (-not $clean) { continue }
    $parts = @($clean -split "\s+" | Where-Object { $_ })
    if ($parts.Count -ge 2 -and @($parts[1..($parts.Count - 1)] | ForEach-Object { $_.ToLowerInvariant() }) -contains $hostName) {
      if ($parts[0] -ne $serverIp) { throw "يوجد سجل hosts سابق للاسم $hostName بعنوان مختلف ($($parts[0])). لم أغيره." }
      $hostMappingExists = $true
    }
  }
  if (-not $hostMappingExists) {
    Add-Content -LiteralPath $hosts -Value ([Environment]::NewLine + "# Tools Center managed entry" + [Environment]::NewLine + $serverIp + " " + $hostName) -Encoding ASCII
  }
}

$pgBin = Split-Path -Parent $psqlPath
$databaseUrl = "postgresql://tools_center_app:$dbPassword@127.0.0.1:$pgPort/tools_center"
$envValues = @(
  "DATABASE_URL=$databaseUrl",
  "TC_HOST=$(if ($isLan) { '0.0.0.0' } else { '127.0.0.1' })",
  "TC_PORT=8787",
  "TC_PUBLIC_ORIGIN=$origin",
  "TC_DATA_DIR=$dataRoot",
  "TC_STAGING_DIR=$dataRoot\staging",
  "TC_BACKUP_DIR=$dataRoot\backups",
  "TC_FILES_DIR=$dataRoot\files",
  "TC_NODE_PATH=$($node.Source)",
  "TC_TLS_PFX=$certPath",
  "TC_TLS_PFX_PASSWORD=$pfxPassword",
  "TC_TLS_CERT=",
  "TC_TLS_KEY=",
  "TC_UPDATE_PUBLIC_KEY_PEM=",
  "TC_GITHUB_TOKEN=",
  "TC_BOOTSTRAP_SECRET=$bootstrapSecret",
  "TC_ALLOW_SCHEMA_MIGRATION=false",
  "PG_DUMP_PATH=$pgBin\pg_dump.exe",
  "PG_RESTORE_PATH=$pgBin\pg_restore.exe"
)
Set-Content -LiteralPath $envFile -Value $envValues -Encoding ASCII
$recoveryFile = Join-Path $dataRoot "INITIAL-OWNER-SETUP.txt"
@"
رابط لوحة الإدارة: $origin/desktop/
رمز التهيئة الأولية لمرة واحدة: $bootstrapSecret

يستخدم المعالج هذا الرمز لإنشاء المالك. احذف هذا الملف بعد اكتمال التثبيت.
"@ | Set-Content -LiteralPath $recoveryFile -Encoding UTF8
$null = & icacls.exe $dataRoot /inheritance:r /grant:r "SYSTEM:(OI)(CI)F" "BUILTIN\Administrators:(OI)(CI)F" /T /C 2>&1
if ($LASTEXITCODE -ne 0) { throw "تعذر حماية ملفات إعداد الخادم." }

$env:DATABASE_URL = $databaseUrl
$env:TC_ALLOW_SCHEMA_MIGRATION = "true"
$env:TC_CONFIRM_DATABASE = "TOOLS_CENTER_NEW_DATABASE_ONLY"
Push-Location (Join-Path $InstallRoot "server")
try {
  & $node.Source "src/migrate.mjs"
  if ($LASTEXITCODE -ne 0) { throw "فشل إنشاء جداول قاعدة البيانات." }
} finally {
  Pop-Location
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
  Remove-Item Env:TC_ALLOW_SCHEMA_MIGRATION -ErrorAction SilentlyContinue
  Remove-Item Env:TC_CONFIRM_DATABASE -ErrorAction SilentlyContinue
}

& (Join-Path $InstallRoot "server\windows\Install-ToolsCenterServerTask.ps1") -InstallRoot $InstallRoot
if ($isLan) {
  $rule = Get-NetFirewallRule -DisplayName "Tools Center LAN 8787" -ErrorAction SilentlyContinue
  if ($rule) { $rule | Remove-NetFirewallRule }
  New-NetFirewallRule -DisplayName "Tools Center LAN 8787" -Direction Inbound -Protocol TCP -LocalPort 8787 -Action Allow -Profile Domain,Private | Out-Null
}

$ready = $false
for ($i = 0; $i -lt 24; $i++) {
  try { $health = Invoke-RestMethod -Uri ($origin + "/api/v1/system/health") -TimeoutSec 5; if ($health.status -eq "ok") { $ready = $true; break } } catch {}
  Start-Sleep -Seconds 5
}
if (-not $ready) { throw "الخادم لم يبدأ. راجع C:\ProgramData\ToolsCenter\logs\server.log." }

Write-Host "إنشاء حساب مالك النظام الأول"
$setupStatus = Invoke-RestMethod -Method Get -Uri ($origin + "/api/v1/setup/status") -TimeoutSec 10
if (-not $setupStatus.needsOwner) { throw "يوجد حساب بالفعل في قاعدة البيانات. لن يتم إنشاء مالك ثانٍ." }

if ($config) {
  $displayName = ([string]$config.displayName).Trim()
  $ownerUsername = ([string]$config.ownerUsername).Trim().ToLowerInvariant()
  $ownerPassword = [string]$config.ownerPassword
  $confirmPassword = [string]$config.ownerPasswordConfirm
} else {
  $displayName = (Read-Host "الاسم الظاهر لمالك النظام").Trim()
  $ownerUsername = (Read-Host "اسم دخول المالك (3 إلى 32 حرفاً إنجليزياً/رقماً)").Trim().ToLowerInvariant()
  $ownerPasswordSecure = Read-Host "كلمة مرور المالك (12 حرفاً على الأقل)" -AsSecureString
  $ownerPasswordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($ownerPasswordSecure)
  try { $ownerPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ownerPasswordPointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ownerPasswordPointer) }
  $confirmPasswordSecure = Read-Host "أعد كتابة كلمة المرور للتأكيد" -AsSecureString
  $confirmPasswordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($confirmPasswordSecure)
  try { $confirmPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($confirmPasswordPointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($confirmPasswordPointer) }
}
if (-not $displayName -or $displayName.Length -gt 80) { throw "الاسم الظاهر مطلوب ولا يتجاوز 80 حرفاً." }
if ($ownerUsername -notmatch "^[a-z0-9._-]{3,32}$") { throw "اسم المستخدم غير صالح." }
if ($ownerPassword.Length -lt 12 -or $ownerPassword.Length -gt 200) { throw "كلمة مرور المالك يجب أن تكون بين 12 و200 حرف." }
if ($ownerPassword -cne $confirmPassword) { throw "كلمتا المرور غير متطابقتين." }

$headers = @{ Origin = $origin; "x-tc-request" = "1" }
$ownerBody = @{
  bootstrapSecret = $bootstrapSecret
  displayName = $displayName
  username = $ownerUsername
  password = $ownerPassword
} | ConvertTo-Json -Depth 4 -Compress
$ownerResult = Invoke-RestMethod -Method Post -Uri ($origin + "/api/v1/setup/owner") -Headers $headers -ContentType "application/json" -Body $ownerBody -TimeoutSec 30
if (-not $ownerResult.created -or $ownerResult.user.role -ne "system_owner") {
  throw "لم يؤكد الخادم إنشاء مالك النظام."
}
$ownerPassword = $null
$confirmPassword = $null
$ownerBody = $null
$config = $null

$envContent = Get-Content -LiteralPath $envFile -Raw
if ($envContent -notmatch "(?m)^TC_BOOTSTRAP_SECRET=") {
  throw "تم إنشاء المالك، لكن لم أجد سطر رمز التهيئة في إعدادات الخادم لإزالته."
}
$envContent = [regex]::Replace($envContent, "(?m)^TC_BOOTSTRAP_SECRET=.*$", "TC_BOOTSTRAP_SECRET=")
Set-Content -LiteralPath $envFile -Value $envContent -Encoding ASCII

Stop-ScheduledTask -TaskName "ToolsCenterLANServer" -ErrorAction SilentlyContinue
$stopDeadline = (Get-Date).AddSeconds(30)
do {
  Start-Sleep -Seconds 1
  $taskState = (Get-ScheduledTask -TaskName "ToolsCenterLANServer").State
} while ($taskState -eq "Running" -and (Get-Date) -lt $stopDeadline)
if ($taskState -eq "Running") { throw "تعذر إيقاف الخادم لتطبيق إزالة رمز التهيئة. حساب المالك أُنشئ بالفعل." }
Start-ScheduledTask -TaskName "ToolsCenterLANServer"
$readyAfterRestart = $false
for ($attempt = 1; $attempt -le 24; $attempt++) {
  try {
    $health = Invoke-RestMethod -Uri ($origin + "/api/v1/system/health") -TimeoutSec 5
    if ($health.status -eq "ok") { $readyAfterRestart = $true; break }
  } catch {}
  Start-Sleep -Seconds 5
}
if (-not $readyAfterRestart) { throw "تم إنشاء المالك وإزالة رمز التهيئة، لكن الخادم لم يعد للعمل. راجع سجل الخادم." }
Remove-Item -LiteralPath $recoveryFile -Force -ErrorAction SilentlyContinue

if ($isLan) {
  $onboard = Join-Path $dataRoot "Client-Onboarding"
  New-Item -ItemType Directory -Path $onboard -Force | Out-Null
  Copy-Item -LiteralPath $rootCer -Destination (Join-Path $onboard "ToolsCenter-RootCA.cer") -Force
  Copy-Item -LiteralPath (Join-Path $InstallRoot "server\windows\Install-ToolsCenterClientTrust.ps1") -Destination $onboard -Force
  @{serverUrl=$origin;serverHostName=$hostName;serverIpAddress=$serverIp} |
    ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $onboard "server-connection.json") -Encoding UTF8
  Compress-Archive -Path (Join-Path $onboard "*") -DestinationPath (Join-Path $dataRoot "ToolsCenter-Client-Onboarding.zip") -Force
  Write-Host "حزمة الموظفين: $dataRoot\ToolsCenter-Client-Onboarding.zip"
}

Write-Host "اكتمل تثبيت مركز الأدوات وإنشاء المالك الأول." -ForegroundColor Green
Write-Host "اسم المالك: $ownerUsername"
Write-Host "لوحة تسجيل الدخول: $origin/desktop/"
Write-Host "رمز التهيئة أُزيل من server.env بعد إنشاء المالك."
Start-Process ($origin + "/desktop/")
)
  if (-not $isUntouchedTemplate) {
    throw "يوجد ملف إعدادات خادم سابق غير افتراضي. لن أستبدله أو ألمس بياناته."
  }
}

if ($config) {
  $mode = [string]$config.mode
} else {
  Write-Host "اختر نمط التشغيل:"
  Write-Host "1 - شبكة محلية (أجهزة الموظفين)"
  Write-Host "2 - تجربة محلية على هذا الكمبيوتر فقط"
  $mode = Read-Host "الاختيار [1]"
  if (-not $mode) { $mode = "1" }
}
if ($mode -notin @("1","2")) { throw "اختيار غير صالح." }
$isLan = $mode -eq "1"
$origin = "http://127.0.0.1:8787"
$hostName = ""
$serverIp = ""
if ($isLan) {
  $ips = @(Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -ne "127.0.0.1" -and $_.IPAddress -notlike "169.254.*" } |
    Select-Object -ExpandProperty IPAddress -Unique)
  if ($ips.Count -eq 0) { throw "لم يتم العثور على عنوان IPv4 للخادم." }
  Write-Host ("عناوين الخادم: " + ($ips -join ", "))
  if ($config) {
    $serverIp = [string]$config.serverIp
    $hostName = ([string]$config.hostName).Trim().ToLowerInvariant()
  } else {
    $serverIp = Read-Host ("عنوان IPv4 الذي ستستخدمه أجهزة الموظفين [" + $ips[0] + "]")
    if (-not $serverIp) { $serverIp = $ips[0] }
    $hostName = (Read-Host "اسم الخادم داخل الشبكة (مثال tools-center.local)").Trim().ToLowerInvariant()
  }
  if ($ips -notcontains $serverIp) { throw "العنوان المختار ليس عنواناً على هذا الخادم." }
  if ($hostName -notmatch "^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$") { throw "اسم الشبكة غير صالح." }
  $origin = "https://" + $hostName + ":8787"
}

if ($config) {
  $pgPort = [string]$config.pgPort
  $pgAdmin = [string]$config.pgAdmin
  $env:PGPASSWORD = [string]$config.pgPassword
} else {
  Write-Host "أدخل حساب مسؤول PostgreSQL. سيطلب psql كلمة المرور مباشرة ولا يحفظها هذا المعالج."
  $pgPort = Read-Host "منفذ PostgreSQL [5432]"
  if (-not $pgPort) { $pgPort = "5432" }
  $pgAdmin = Read-Host "اسم مسؤول PostgreSQL [postgres]"
  if (-not $pgAdmin) { $pgAdmin = "postgres" }
}
if ($pgPort -notmatch "^\d{1,5}$" -or [int]$pgPort -lt 1 -or [int]$pgPort -gt 65535) { throw "منفذ PostgreSQL غير صالح." }
if ($pgAdmin -notmatch "^[A-Za-z_][A-Za-z0-9_]{0,62}$") { throw "اسم مسؤول PostgreSQL غير صالح." }
$psqlArgs = @("-h","127.0.0.1","-p",$pgPort,"-U",$pgAdmin,"-d","postgres","-X","-A","-t")
if (-not $config) { $psqlArgs += "-W" }
$test = & $psqlPath @psqlArgs -c "SELECT 1;"
if ($LASTEXITCODE -ne 0 -or ($test | Out-String).Trim() -ne "1") { throw "تعذر الاتصال بقاعدة PostgreSQL. تحقق من كلمة المرور والمنفذ وتشغيل الخدمة." }
$dbExists = & $psqlPath @psqlArgs -c "SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_database WHERE datname='tools_center') THEN 'yes' ELSE 'no' END;"
if ($LASTEXITCODE -ne 0) { throw "تعذر فحص قاعدة البيانات." }
$roleExists = & $psqlPath @psqlArgs -c "SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname='tools_center_app') THEN 'yes' ELSE 'no' END;"
if ($LASTEXITCODE -ne 0) { throw "تعذر فحص مستخدم قاعدة البيانات." }
if (($dbExists | Out-String).Trim() -eq "yes" -or ($roleExists | Out-String).Trim() -eq "yes") {
  throw "قاعدة tools_center أو المستخدم tools_center_app موجود مسبقاً. لن يغير المعالج أي قاعدة أو مستخدم موجود."
}
$dbPassword = New-Token 36
$bootstrapSecret = New-Token 36
$sqlPath = Join-Path $env:TEMP ("tools-center-init-" + [Guid]::NewGuid().ToString("N") + ".sql")
@"
CREATE ROLE tools_center_app LOGIN PASSWORD '$dbPassword';
CREATE DATABASE tools_center OWNER tools_center_app ENCODING 'UTF8';
"@ | Set-Content -LiteralPath $sqlPath -Encoding ASCII
try {
  $createArgs = @("-h","127.0.0.1","-p",$pgPort,"-U",$pgAdmin,"-d","postgres","-X","-v","ON_ERROR_STOP=1","-f",$sqlPath)
  if (-not $config) { $createArgs = @("-h","127.0.0.1","-p",$pgPort,"-U",$pgAdmin,"-d","postgres","-X","-W","-v","ON_ERROR_STOP=1","-f",$sqlPath) }
  & $psqlPath @createArgs
  if ($LASTEXITCODE -ne 0) { throw "تعذر إنشاء قاعدة مركز الأدوات." }
} finally {
  Remove-Item -LiteralPath $sqlPath -Force -ErrorAction SilentlyContinue
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}

& (Join-Path $PSScriptRoot "Install-ToolsCenterServer.ps1") -InstallRoot $InstallRoot
$certPath = ""
$pfxPassword = ""
$rootCer = ""
if ($isLan) {
  $certDir = Join-Path $dataRoot "certs"
  New-Item -ItemType Directory -Path $certDir -Force | Out-Null
  $ca = New-SelfSignedCertificate -Type Custom -Subject ("CN=Tools Center Root CA " + $env:COMPUTERNAME) -CertStoreLocation "Cert:\LocalMachine\My" -KeyAlgorithm RSA -KeyLength 3072 -KeyUsage CertSign,CRLSign,DigitalSignature -TextExtension @("2.5.29.19={critical}{text}ca=1&pathlength=0") -NotAfter (Get-Date).AddYears(10)
  $serverCert = New-SelfSignedCertificate -Type Custom -Subject ("CN=" + $hostName) -DnsName $hostName -Signer $ca -CertStoreLocation "Cert:\LocalMachine\My" -KeyAlgorithm RSA -KeyLength 2048 -KeyExportPolicy Exportable -KeyUsage DigitalSignature,KeyEncipherment -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.1") -NotAfter (Get-Date).AddYears(3)
  $pfxPassword = New-Token 32
  $securePfx = ConvertTo-SecureString $pfxPassword -AsPlainText -Force
  $certPath = Join-Path $certDir "server.pfx"
  Export-PfxCertificate -Cert $serverCert -FilePath $certPath -Password $securePfx -ChainOption BuildChain | Out-Null
  $rootCer = Join-Path $certDir "ToolsCenter-RootCA.cer"
  Export-Certificate -Cert $ca -FilePath $rootCer -Type CERT | Out-Null
  Import-Certificate -FilePath $rootCer -CertStoreLocation "Cert:\LocalMachine\Root" | Out-Null
  $hosts = Join-Path $env:SystemRoot "System32\drivers\etc\hosts"
  $hostMappingExists = $false
  foreach ($line in @(Get-Content -LiteralPath $hosts -ErrorAction Stop)) {
    $clean = ($line -split "#", 2)[0].Trim()
    if (-not $clean) { continue }
    $parts = @($clean -split "\s+" | Where-Object { $_ })
    if ($parts.Count -ge 2 -and @($parts[1..($parts.Count - 1)] | ForEach-Object { $_.ToLowerInvariant() }) -contains $hostName) {
      if ($parts[0] -ne $serverIp) { throw "يوجد سجل hosts سابق للاسم $hostName بعنوان مختلف ($($parts[0])). لم أغيره." }
      $hostMappingExists = $true
    }
  }
  if (-not $hostMappingExists) {
    Add-Content -LiteralPath $hosts -Value ([Environment]::NewLine + "# Tools Center managed entry" + [Environment]::NewLine + $serverIp + " " + $hostName) -Encoding ASCII
  }
}

$pgBin = Split-Path -Parent $psqlPath
$databaseUrl = "postgresql://tools_center_app:$dbPassword@127.0.0.1:$pgPort/tools_center"
$envValues = @(
  "DATABASE_URL=$databaseUrl",
  "TC_HOST=$(if ($isLan) { '0.0.0.0' } else { '127.0.0.1' })",
  "TC_PORT=8787",
  "TC_PUBLIC_ORIGIN=$origin",
  "TC_DATA_DIR=$dataRoot",
  "TC_STAGING_DIR=$dataRoot\staging",
  "TC_BACKUP_DIR=$dataRoot\backups",
  "TC_FILES_DIR=$dataRoot\files",
  "TC_NODE_PATH=$($node.Source)",
  "TC_TLS_PFX=$certPath",
  "TC_TLS_PFX_PASSWORD=$pfxPassword",
  "TC_TLS_CERT=",
  "TC_TLS_KEY=",
  "TC_UPDATE_PUBLIC_KEY_PEM=",
  "TC_GITHUB_TOKEN=",
  "TC_BOOTSTRAP_SECRET=$bootstrapSecret",
  "TC_ALLOW_SCHEMA_MIGRATION=false",
  "PG_DUMP_PATH=$pgBin\pg_dump.exe",
  "PG_RESTORE_PATH=$pgBin\pg_restore.exe"
)
Set-Content -LiteralPath $envFile -Value $envValues -Encoding ASCII
$recoveryFile = Join-Path $dataRoot "INITIAL-OWNER-SETUP.txt"
@"
رابط لوحة الإدارة: $origin/desktop/
رمز التهيئة الأولية لمرة واحدة: $bootstrapSecret

يستخدم المعالج هذا الرمز لإنشاء المالك. احذف هذا الملف بعد اكتمال التثبيت.
"@ | Set-Content -LiteralPath $recoveryFile -Encoding UTF8
$null = & icacls.exe $dataRoot /inheritance:r /grant:r "SYSTEM:(OI)(CI)F" "BUILTIN\Administrators:(OI)(CI)F" /T /C 2>&1
if ($LASTEXITCODE -ne 0) { throw "تعذر حماية ملفات إعداد الخادم." }

$env:DATABASE_URL = $databaseUrl
$env:TC_ALLOW_SCHEMA_MIGRATION = "true"
$env:TC_CONFIRM_DATABASE = "TOOLS_CENTER_NEW_DATABASE_ONLY"
Push-Location (Join-Path $InstallRoot "server")
try {
  & $node.Source "src/migrate.mjs"
  if ($LASTEXITCODE -ne 0) { throw "فشل إنشاء جداول قاعدة البيانات." }
} finally {
  Pop-Location
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
  Remove-Item Env:TC_ALLOW_SCHEMA_MIGRATION -ErrorAction SilentlyContinue
  Remove-Item Env:TC_CONFIRM_DATABASE -ErrorAction SilentlyContinue
}

& (Join-Path $InstallRoot "server\windows\Install-ToolsCenterServerTask.ps1") -InstallRoot $InstallRoot
if ($isLan) {
  $rule = Get-NetFirewallRule -DisplayName "Tools Center LAN 8787" -ErrorAction SilentlyContinue
  if ($rule) { $rule | Remove-NetFirewallRule }
  New-NetFirewallRule -DisplayName "Tools Center LAN 8787" -Direction Inbound -Protocol TCP -LocalPort 8787 -Action Allow -Profile Domain,Private | Out-Null
}

$ready = $false
for ($i = 0; $i -lt 24; $i++) {
  try { $health = Invoke-RestMethod -Uri ($origin + "/api/v1/system/health") -TimeoutSec 5; if ($health.status -eq "ok") { $ready = $true; break } } catch {}
  Start-Sleep -Seconds 5
}
if (-not $ready) { throw "الخادم لم يبدأ. راجع C:\ProgramData\ToolsCenter\logs\server.log." }

Write-Host "إنشاء حساب مالك النظام الأول"
$setupStatus = Invoke-RestMethod -Method Get -Uri ($origin + "/api/v1/setup/status") -TimeoutSec 10
if (-not $setupStatus.needsOwner) { throw "يوجد حساب بالفعل في قاعدة البيانات. لن يتم إنشاء مالك ثانٍ." }

if ($config) {
  $displayName = ([string]$config.displayName).Trim()
  $ownerUsername = ([string]$config.ownerUsername).Trim().ToLowerInvariant()
  $ownerPassword = [string]$config.ownerPassword
  $confirmPassword = [string]$config.ownerPasswordConfirm
} else {
  $displayName = (Read-Host "الاسم الظاهر لمالك النظام").Trim()
  $ownerUsername = (Read-Host "اسم دخول المالك (3 إلى 32 حرفاً إنجليزياً/رقماً)").Trim().ToLowerInvariant()
  $ownerPasswordSecure = Read-Host "كلمة مرور المالك (12 حرفاً على الأقل)" -AsSecureString
  $ownerPasswordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($ownerPasswordSecure)
  try { $ownerPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ownerPasswordPointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ownerPasswordPointer) }
  $confirmPasswordSecure = Read-Host "أعد كتابة كلمة المرور للتأكيد" -AsSecureString
  $confirmPasswordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($confirmPasswordSecure)
  try { $confirmPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($confirmPasswordPointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($confirmPasswordPointer) }
}
if (-not $displayName -or $displayName.Length -gt 80) { throw "الاسم الظاهر مطلوب ولا يتجاوز 80 حرفاً." }
if ($ownerUsername -notmatch "^[a-z0-9._-]{3,32}$") { throw "اسم المستخدم غير صالح." }
if ($ownerPassword.Length -lt 12 -or $ownerPassword.Length -gt 200) { throw "كلمة مرور المالك يجب أن تكون بين 12 و200 حرف." }
if ($ownerPassword -cne $confirmPassword) { throw "كلمتا المرور غير متطابقتين." }

$headers = @{ Origin = $origin; "x-tc-request" = "1" }
$ownerBody = @{
  bootstrapSecret = $bootstrapSecret
  displayName = $displayName
  username = $ownerUsername
  password = $ownerPassword
} | ConvertTo-Json -Depth 4 -Compress
$ownerResult = Invoke-RestMethod -Method Post -Uri ($origin + "/api/v1/setup/owner") -Headers $headers -ContentType "application/json" -Body $ownerBody -TimeoutSec 30
if (-not $ownerResult.created -or $ownerResult.user.role -ne "system_owner") {
  throw "لم يؤكد الخادم إنشاء مالك النظام."
}
$ownerPassword = $null
$confirmPassword = $null
$ownerBody = $null
$config = $null

$envContent = Get-Content -LiteralPath $envFile -Raw
if ($envContent -notmatch "(?m)^TC_BOOTSTRAP_SECRET=") {
  throw "تم إنشاء المالك، لكن لم أجد سطر رمز التهيئة في إعدادات الخادم لإزالته."
}
$envContent = [regex]::Replace($envContent, "(?m)^TC_BOOTSTRAP_SECRET=.*$", "TC_BOOTSTRAP_SECRET=")
Set-Content -LiteralPath $envFile -Value $envContent -Encoding ASCII

Stop-ScheduledTask -TaskName "ToolsCenterLANServer" -ErrorAction SilentlyContinue
$stopDeadline = (Get-Date).AddSeconds(30)
do {
  Start-Sleep -Seconds 1
  $taskState = (Get-ScheduledTask -TaskName "ToolsCenterLANServer").State
} while ($taskState -eq "Running" -and (Get-Date) -lt $stopDeadline)
if ($taskState -eq "Running") { throw "تعذر إيقاف الخادم لتطبيق إزالة رمز التهيئة. حساب المالك أُنشئ بالفعل." }
Start-ScheduledTask -TaskName "ToolsCenterLANServer"
$readyAfterRestart = $false
for ($attempt = 1; $attempt -le 24; $attempt++) {
  try {
    $health = Invoke-RestMethod -Uri ($origin + "/api/v1/system/health") -TimeoutSec 5
    if ($health.status -eq "ok") { $readyAfterRestart = $true; break }
  } catch {}
  Start-Sleep -Seconds 5
}
if (-not $readyAfterRestart) { throw "تم إنشاء المالك وإزالة رمز التهيئة، لكن الخادم لم يعد للعمل. راجع سجل الخادم." }
Remove-Item -LiteralPath $recoveryFile -Force -ErrorAction SilentlyContinue

if ($isLan) {
  $onboard = Join-Path $dataRoot "Client-Onboarding"
  New-Item -ItemType Directory -Path $onboard -Force | Out-Null
  Copy-Item -LiteralPath $rootCer -Destination (Join-Path $onboard "ToolsCenter-RootCA.cer") -Force
  Copy-Item -LiteralPath (Join-Path $InstallRoot "server\windows\Install-ToolsCenterClientTrust.ps1") -Destination $onboard -Force
  @{serverUrl=$origin;serverHostName=$hostName;serverIpAddress=$serverIp} |
    ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $onboard "server-connection.json") -Encoding UTF8
  Compress-Archive -Path (Join-Path $onboard "*") -DestinationPath (Join-Path $dataRoot "ToolsCenter-Client-Onboarding.zip") -Force
  Write-Host "حزمة الموظفين: $dataRoot\ToolsCenter-Client-Onboarding.zip"
}

Write-Host "اكتمل تثبيت مركز الأدوات وإنشاء المالك الأول." -ForegroundColor Green
Write-Host "اسم المالك: $ownerUsername"
Write-Host "لوحة تسجيل الدخول: $origin/desktop/"
Write-Host "رمز التهيئة أُزيل من server.env بعد إنشاء المالك."
Start-Process ($origin + "/desktop/")
