[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  $argumentLine = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $PSCommandPath + '"'
  try {
    $elevated = Start-Process -FilePath (Join-Path $PSHOME "powershell.exe") -ArgumentList $argumentLine -Verb RunAs -Wait -PassThru -WindowStyle Hidden
    exit $elevated.ExitCode
  } catch {
    Write-Error "تم إلغاء طلب صلاحية المسؤول أو تعذر تشغيل إعداد الثقة: $($_.Exception.Message)"
    exit 5
  }
}

$profilePath = Join-Path $PSScriptRoot "server-connection.json"
$certificatePath = Join-Path $PSScriptRoot "ToolsCenter-RootCA.cer"
if (-not (Test-Path -LiteralPath $profilePath -PathType Leaf)) { throw "ملف server-connection.json غير موجود." }
if (-not (Test-Path -LiteralPath $certificatePath -PathType Leaf)) { throw "شهادة ToolsCenter-RootCA.cer غير موجودة." }

$profile = Get-Content -LiteralPath $profilePath -Raw | ConvertFrom-Json
$serverUrl = [string]$profile.serverUrl
$hostName = ([string]$profile.serverHostName).Trim().ToLowerInvariant()
$serverIp = [string]$profile.serverIpAddress
$uri = $null
if (-not [Uri]::TryCreate($serverUrl, [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -ne "https" -or $uri.Port -ne 8787) {
  throw "عنوان الخادم الموجود في ملف الإعداد غير صالح."
}
if ($uri.Host -ne $hostName) { throw "اسم الخادم لا يطابق عنوان الاتصال." }
if ($hostName -notmatch "^[a-z0-9.-]{1,253}$") { throw "اسم الخادم غير صالح." }
if ($serverIp -notmatch "^\d{1,3}(\.\d{1,3}){3}$") { throw "عنوان IPv4 للخادم غير صالح." }

$rootCertificate = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($certificatePath)
$alreadyTrusted = Get-ChildItem -Path "Cert:\LocalMachine\Root" |
  Where-Object { $_.Thumbprint -eq $rootCertificate.Thumbprint } |
  Select-Object -First 1
if (-not $alreadyTrusted) {
  Import-Certificate -FilePath $certificatePath -CertStoreLocation "Cert:\LocalMachine\Root" | Out-Null
}

$hostsPath = Join-Path $env:SystemRoot "System32\drivers\etc\hosts"
$hostEntryFound = $false
foreach ($line in @(Get-Content -LiteralPath $hostsPath -ErrorAction Stop)) {
  $clean = ($line -split "#", 2)[0].Trim()
  if (-not $clean) { continue }
  $parts = @($clean -split "\s+" | Where-Object { $_ })
  if ($parts.Count -ge 2 -and @($parts[1..($parts.Count - 1)] | ForEach-Object { $_.ToLowerInvariant() }) -contains $hostName) {
    if ($parts[0] -ne $serverIp) {
      throw "يوجد اسم الخادم في ملف hosts بعنوان مختلف ($($parts[0])). لم يتم استبدال أي سجل."
    }
    $hostEntryFound = $true
  }
}
if (-not $hostEntryFound) {
  Add-Content -LiteralPath $hostsPath -Value ([Environment]::NewLine + "# Tools Center managed entry" + [Environment]::NewLine + $serverIp + " " + $hostName) -Encoding ASCII
}

$dataRoot = Join-Path $env:ProgramData "ToolsCenter"
New-Item -ItemType Directory -Path $dataRoot -Force | Out-Null
$configPath = Join-Path $dataRoot "client-connection.json"
$newConfig = @{ serverUrl = $serverUrl } | ConvertTo-Json -Compress
if (Test-Path -LiteralPath $configPath) {
  $existing = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
  if ($existing.serverUrl -ne $serverUrl) {
    throw "يوجد عنوان خادم مشترك مختلف مسبقاً. لم أستبدله."
  }
} else {
  Set-Content -LiteralPath $configPath -Value $newConfig -Encoding UTF8
}
& icacls.exe $configPath /inheritance:r /grant:r "SYSTEM:R" "BUILTIN\Administrators:F" "BUILTIN\Users:R" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "تعذر ضبط صلاحيات ملف عنوان الخادم." }

Write-Host "تم تثبيت شهادة الثقة وإعداد عنوان الخادم بنجاح." -ForegroundColor Green
Write-Host "عنوان الخادم: $serverUrl"
Write-Host "تم إعداد هذا الجهاز للاتصال بالخادم. يمكن الآن تشغيل مركز الأدوات."
