[CmdletBinding()]
param([string]$DefaultInstallRoot = "$env:ProgramFiles\ToolsCenter")
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
function Test-Administrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
if (-not (Test-Administrator)) {
  $argLine = '-NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $PSCommandPath + '" -DefaultInstallRoot "' + $DefaultInstallRoot + '"'
  try {
    $elevated = Start-Process -FilePath (Join-Path $PSHOME "powershell.exe") -ArgumentList $argLine -Verb RunAs -Wait -PassThru -WindowStyle Hidden
    exit $elevated.ExitCode
  } catch {
    [System.Windows.Forms.MessageBox]::Show("يلزم منح صلاحية المسؤول لإعداد الخادم المركزي.", "صلاحيات مطلوبة", [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Warning) | Out-Null
    exit 5
  }
}
function Find-Node {
  $command = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  foreach ($candidate in @((Join-Path $env:ProgramFiles "nodejs\node.exe"),(Join-Path $env:LOCALAPPDATA "Programs\nodejs\node.exe"))) {
    if (Test-Path -LiteralPath $candidate) { return $candidate }
  }
  return $null
}
function Find-Psql {
  $candidates = New-Object System.Collections.Generic.List[string]
  $addCandidate = {
    param([string]$value)
    if ([string]::IsNullOrWhiteSpace($value)) { return }
    $value = [Environment]::ExpandEnvironmentVariables($value.Trim().Trim('"'))
    if (Test-Path -LiteralPath $value -PathType Leaf) {
      if ([IO.Path]::GetFileName($value) -ieq "psql.exe") { $candidates.Add([IO.Path]::GetFullPath($value)) }
      return
    }
    if (Test-Path -LiteralPath $value -PathType Container) {
      foreach ($candidate in @((Join-Path $value "psql.exe"),(Join-Path $value "bin\psql.exe"))) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { $candidates.Add([IO.Path]::GetFullPath($candidate)) }
      }
    }
  }

  $command = Get-Command psql.exe -ErrorAction SilentlyContinue
  if ($command -and $command.Source) { & $addCandidate $command.Source }
  foreach ($variable in @("PGBIN","PGHOME","POSTGRES_HOME","POSTGRESQL_HOME")) {
    $value = [Environment]::GetEnvironmentVariable($variable)
    if ($value) { & $addCandidate $value }
  }

  foreach ($registryRoot in @("HKLM:\SOFTWARE\PostgreSQL\Installations","HKLM:\SOFTWARE\WOW6432Node\PostgreSQL\Installations")) {
    if (Test-Path -LiteralPath $registryRoot) {
      foreach ($key in @(Get-ChildItem -LiteralPath $registryRoot -ErrorAction SilentlyContinue)) {
        $properties = Get-ItemProperty -LiteralPath $key.PSPath -ErrorAction SilentlyContinue
        foreach ($propertyName in @("Base Directory","BaseDirectory","Install Path","InstallPath")) {
          $property = $properties.PSObject.Properties[$propertyName]
          if ($property -and $property.Value) { & $addCandidate ([string]$property.Value) }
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
        & $addCandidate (Split-Path -Parent $executable)
      }
    }
  } catch {}

  foreach ($root in @(
    (Join-Path $env:ProgramFiles "PostgreSQL"),
    (Join-Path ([Environment]::GetEnvironmentVariable("ProgramFiles(x86)")) "PostgreSQL"),
    (Join-Path $env:LOCALAPPDATA "Programs\PostgreSQL")
  )) {
    if (Test-Path -LiteralPath $root -PathType Container) {
      foreach ($versionDirectory in @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue)) {
        & $addCandidate $versionDirectory.FullName
      }
    }
  }

  foreach ($candidate in $candidates | Select-Object -Unique) {
    if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
  }
  return $null
}
function Add-Field($parent, [string]$caption, [System.Windows.Forms.Control]$control, [int]$top, [int]$inputWidth = 440) {
  $label = New-Object System.Windows.Forms.Label
  $label.Text = $caption
  $label.Location = New-Object System.Drawing.Point(560, ($top + 5))
  $label.Size = New-Object System.Drawing.Size(225, 28)
  $label.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
  $label.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)
  $parent.Controls.Add($label)
  $control.Location = New-Object System.Drawing.Point((540 - $inputWidth), $top)
  $control.Size = New-Object System.Drawing.Size($inputWidth, 30)
  $control.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)
  $parent.Controls.Add($control)
}
function New-TextBox([string]$value = "", [bool]$secret = $false) {
  $box = New-Object System.Windows.Forms.TextBox
  $box.Text = $value
  if ($secret) { $box.UseSystemPasswordChar = $true }
  return $box
}
function Set-Status([string]$message, [bool]$success = $false) {
  $status.Text = $message
  if ($success) { $status.ForeColor = [System.Drawing.Color]::DarkGreen }
  else { $status.ForeColor = [System.Drawing.Color]::DarkSlateBlue }
}
function Remove-SetupTempFile([string]$FilePath) {
  if ([string]::IsNullOrWhiteSpace($FilePath)) { return }
  if (Test-Path -LiteralPath $FilePath -PathType Leaf -ErrorAction SilentlyContinue) {
    Remove-Item -LiteralPath $FilePath -Force -ErrorAction SilentlyContinue
  }
}
function Get-SafeInstallRoot([string]$RequestedPath) {
  if ([string]::IsNullOrWhiteSpace($RequestedPath)) {
    throw "حدد مجلد تثبيت ملفات الخادم."
  }
  $fullPath = [IO.Path]::GetFullPath($RequestedPath.Trim().Trim('"'))
  if (Test-Path -LiteralPath $fullPath -PathType Leaf) {
    throw "المسار المحدد ملف وليس مجلداً. اختر مجلداً لتثبيت الخادم."
  }
  if (-not (Test-Path -LiteralPath $fullPath -PathType Container)) {
    return [pscustomobject]@{ Path = $fullPath; Redirected = $false }
  }

  $existingItems = @(Get-ChildItem -LiteralPath $fullPath -Force -ErrorAction Stop)
  if ($existingItems.Count -eq 0) {
    return [pscustomobject]@{ Path = $fullPath; Redirected = $false }
  }

  # Never install over user files or an extracted server bundle. Pick a clean sibling folder.
  $parentPath = Split-Path -Parent $fullPath
  $folderName = Split-Path -Leaf $fullPath
  if ([string]::IsNullOrWhiteSpace($folderName)) { $folderName = "ToolsCenter" }
  $baseName = $folderName + "-Installed"
  $candidate = Join-Path $parentPath $baseName
  $suffix = 2
  while (Test-Path -LiteralPath $candidate) {
    if (Test-Path -LiteralPath $candidate -PathType Container) {
      $candidateItems = @(Get-ChildItem -LiteralPath $candidate -Force -ErrorAction Stop)
      if ($candidateItems.Count -eq 0) { break }
    }
    $candidate = Join-Path $parentPath ($baseName + "-" + $suffix)
    $suffix++
    if ($suffix -gt 100) {
      throw "لم أجد مجلداً فارغاً آمناً بجوار المسار المحدد. اختر مكاناً آخر."
    }
  }
  return [pscustomobject]@{ Path = $candidate; Redirected = $true }
}
$nodePath = Find-Node
$psqlPath = Find-Psql
$nodeVersion = ""
$pgVersion = ""
$nodeOk = $false
$pgOk = $false
if ($nodePath) {
  try { $nodeVersion = (& $nodePath --version 2>$null | Out-String).Trim(); if ($nodeVersion -match "^v?(\d+)\." -and [int]$Matches[1] -ge 22) { $nodeOk = $true } } catch {}
}
if ($psqlPath) {
  try { $pgVersion = (& $psqlPath --version 2>$null | Out-String).Trim(); if ($LASTEXITCODE -eq 0) { $pgOk = $true } } catch {}
}
$ipList = @()
try {
  $ipList = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
    Where-Object { $_.IPAddress -ne "127.0.0.1" -and $_.IPAddress -notlike "169.254.*" } |
    Select-Object -ExpandProperty IPAddress -Unique)
} catch {}
$form = New-Object System.Windows.Forms.Form
$form.Text = "تثبيت الخادم المركزي - مركز الأدوات"
$form.StartPosition = "CenterScreen"
$form.Size = New-Object System.Drawing.Size(900, 850)
$form.MinimumSize = New-Object System.Drawing.Size(850, 760)
$form.RightToLeft = "Yes"
$form.RightToLeftLayout = $true
$form.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)
$form.BackColor = [System.Drawing.Color]::FromArgb(246, 248, 251)
$header = New-Object System.Windows.Forms.Panel
$header.Dock = "Top"
$header.Height = 88
$header.BackColor = [System.Drawing.Color]::FromArgb(27, 48, 74)
$form.Controls.Add($header)
$title = New-Object System.Windows.Forms.Label
$title.Text = "تثبيت مركز الأدوات"
$title.ForeColor = [System.Drawing.Color]::White
$title.Font = New-Object System.Drawing.Font("Segoe UI", 18, [System.Drawing.FontStyle]::Bold)
$title.Location = New-Object System.Drawing.Point(520, 12)
$title.Size = New-Object System.Drawing.Size(330, 35)
$title.TextAlign = "MiddleRight"
$header.Controls.Add($title)
$subtitle = New-Object System.Windows.Forms.Label
$subtitle.Text = "إعداد الخادم المركزي - فحص تلقائي للبرامج المطلوبة"
$subtitle.ForeColor = [System.Drawing.Color]::FromArgb(220, 230, 240)
$subtitle.Location = New-Object System.Drawing.Point(310, 49)
$subtitle.Size = New-Object System.Drawing.Size(540, 25)
$subtitle.TextAlign = "MiddleRight"
$header.Controls.Add($subtitle)
$panel = New-Object System.Windows.Forms.Panel
$panel.Location = New-Object System.Drawing.Point(15, 100)
$panel.Size = New-Object System.Drawing.Size(855, 625)
$panel.Anchor = "Top,Bottom,Left,Right"
$panel.AutoScroll = $true
$panel.BackColor = [System.Drawing.Color]::White
$form.Controls.Add($panel)
$guide = New-Object System.Windows.Forms.Label
$guide.Text = "دليل الإعداد:`r`n1) تأكد من Node.js 22 أو أحدث وPostgreSQL.  2) حدد psql.exe من مجلد PostgreSQL\bin.  3) اختر مكان ملفات الخادم.  4) حدد هل ستتصل أجهزة الموظفين عبر الشبكة أم ستجرب على هذا الكمبيوتر فقط، ثم أنشئ حساب مالك النظام."
$guide.Location = New-Object System.Drawing.Point(30, 72)
$guide.Size = New-Object System.Drawing.Size(790, 48)
$guide.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
$guide.ForeColor = [System.Drawing.Color]::FromArgb(55, 72, 92)
$guide.BackColor = [System.Drawing.Color]::FromArgb(241, 246, 251)
$guide.Font = New-Object System.Drawing.Font("Segoe UI", 9)
$panel.Controls.Add($guide)
$nodeLabel = New-Object System.Windows.Forms.Label
$nodeLabel.Text = if ($nodeOk) { "Node.js: $nodeVersion - تم العثور عليه" } else { "Node.js: غير موجود أو يحتاج إلى الإصدار 22 على الأقل" }
$nodeLabel.Location = New-Object System.Drawing.Point(470, 12)
$nodeLabel.Size = New-Object System.Drawing.Size(350, 25)
$nodeLabel.TextAlign = "MiddleRight"
$nodeLabel.ForeColor = if ($nodeOk) { [System.Drawing.Color]::DarkGreen } else { [System.Drawing.Color]::Firebrick }
$panel.Controls.Add($nodeLabel)
$pgLabel = New-Object System.Windows.Forms.Label
$pgLabel.Text = if ($pgOk) { "PostgreSQL: $pgVersion - تم العثور عليه" } else { "PostgreSQL: لم يتم العثور على psql.exe" }
$pgLabel.Location = New-Object System.Drawing.Point(470, 40)
$pgLabel.Size = New-Object System.Drawing.Size(350, 25)
$pgLabel.TextAlign = "MiddleRight"
$pgLabel.ForeColor = if ($pgOk) { [System.Drawing.Color]::DarkGreen } else { [System.Drawing.Color]::Firebrick }
$panel.Controls.Add($pgLabel)
$y = 135
$psqlPathBox = New-TextBox $psqlPath
Add-Field $panel "ملف PostgreSQL (psql.exe)" $psqlPathBox $y 350
$psqlBrowse = New-Object System.Windows.Forms.Button
$psqlBrowse.Text = "تحديد psql..."
$psqlBrowse.Location = New-Object System.Drawing.Point(80, $y)
$psqlBrowse.Size = New-Object System.Drawing.Size(105, 30)
$psqlBrowse.Add_Click({
  $dialog = New-Object System.Windows.Forms.OpenFileDialog
  $dialog.Title = "حدد ملف psql.exe داخل مجلد PostgreSQL"
  $dialog.Filter = "PostgreSQL command line (psql.exe)|psql.exe|Executable files (*.exe)|*.exe"
  $dialog.CheckFileExists = $true
  $dialog.Multiselect = $false
  if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    $psqlPathBox.Text = $dialog.FileName
  }
})
$panel.Controls.Add($psqlBrowse)
$psqlHint = New-Object System.Windows.Forms.Label
$psqlHint.Text = "اختر psql.exe من مجلد bin داخل تثبيت PostgreSQL، وليس postgres.exe. مثال: C:\Program Files\PostgreSQL\16\bin\psql.exe"
$psqlHint.Location = New-Object System.Drawing.Point(35, ($y + 32))
$psqlHint.Size = New-Object System.Drawing.Size(790, 25)
$psqlHint.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
$psqlHint.ForeColor = [System.Drawing.Color]::DimGray
$panel.Controls.Add($psqlHint)
$psqlPathBox.Add_TextChanged({ Update-PsqlStatus })
$y += 70

$pathBox = New-TextBox $DefaultInstallRoot
Add-Field $panel "مجلد ملفات الخادم" $pathBox $y 350
$browse = New-Object System.Windows.Forms.Button
$browse.Text = "استعراض..."
$browse.Location = New-Object System.Drawing.Point(80, $y)
$browse.Size = New-Object System.Drawing.Size(105, 30)
$browse.Add_Click({
  $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
  $dialog.Description = "اختر المجلد الذي تريد تثبيت ملفات مركز الأدوات فيه"
  $dialog.SelectedPath = $pathBox.Text
  $dialog.ShowNewFolderButton = $true
  if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { $pathBox.Text = $dialog.SelectedPath }
})
$panel.Controls.Add($browse)
$pathHint = New-Object System.Windows.Forms.Label
$pathHint.Text = "ستبقى ملفاتك الحالية كما هي؛ إذا كان المجلد غير فارغ سيقترح المثبت مجلداً جديداً بجواره."
$pathHint.Location = New-Object System.Drawing.Point(35, ($y + 32))
$pathHint.Size = New-Object System.Drawing.Size(790, 25)
$pathHint.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
$pathHint.ForeColor = [System.Drawing.Color]::DimGray
$panel.Controls.Add($pathHint)
$y += 70
$modeBox = New-Object System.Windows.Forms.ComboBox
$modeBox.DropDownStyle = "DropDownList"
[void]$modeBox.Items.Add("الشبكة المحلية - أجهزة الموظفين ستتصل بهذا الخادم")
[void]$modeBox.Items.Add("تجربة محلية - هذا الكمبيوتر فقط")
$modeBox.SelectedIndex = 0
Add-Field $panel "طريقة التشغيل" $modeBox $y 440
$modeHint = New-Object System.Windows.Forms.Label
$modeHint.Text = "يتصل الموظفون بعنوان IPv4 مباشرة؛ لا يحتاج التثبيت إلى تعديل hosts أو إعداد DNS. الاسم البديل اختياري فقط."
$modeHint.Location = New-Object System.Drawing.Point(35, ($y + 32))
$modeHint.Size = New-Object System.Drawing.Size(790, 25)
$modeHint.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
$modeHint.ForeColor = [System.Drawing.Color]::DimGray
$panel.Controls.Add($modeHint)
$y += 70
$ipBox = New-Object System.Windows.Forms.ComboBox
$ipBox.DropDownStyle = "DropDownList"
foreach ($ip in $ipList) { [void]$ipBox.Items.Add($ip) }
if ($ipBox.Items.Count -gt 0) { $ipBox.SelectedIndex = 0 }
Add-Field $panel "عنوان الشبكة للخادم" $ipBox $y 440
$y += 45
$hostBox = New-TextBox "tools-center.local"
Add-Field $panel "اسم DNS بديل (اختياري)" $hostBox $y 440
$y += 45
$pgPortBox = New-TextBox "5432"
Add-Field $panel "منفذ PostgreSQL" $pgPortBox $y 440
$y += 45
$pgAdminBox = New-TextBox "postgres"
Add-Field $panel "اسم مسؤول PostgreSQL" $pgAdminBox $y 440
$y += 45
$pgPasswordBox = New-TextBox "" $true
Add-Field $panel "كلمة مرور PostgreSQL" $pgPasswordBox $y 440
$y += 50
$ownerNameBox = New-TextBox ""
Add-Field $panel "الاسم الظاهر لمالك النظام" $ownerNameBox $y 440
$y += 45
$ownerUsernameBox = New-TextBox "owner"
Add-Field $panel "اسم دخول المالك" $ownerUsernameBox $y 440
$y += 45
$ownerPasswordBox = New-TextBox "" $true
Add-Field $panel "كلمة مرور المالك (12 حرفاً فأكثر)" $ownerPasswordBox $y 440
$y += 45
$ownerConfirmBox = New-TextBox "" $true
Add-Field $panel "تأكيد كلمة مرور المالك" $ownerConfirmBox $y 440
$y += 55
$note = New-Object System.Windows.Forms.Label
$note.Text = "لن يحذف المثبّت أي قاعدة بيانات موجودة. إذا وجد قاعدة tools_center أو حساب الخدمة مسبقاً فسيتوقف لحماية البيانات."
$note.Location = New-Object System.Drawing.Point(40, $y)
$note.Size = New-Object System.Drawing.Size(790, 45)
$note.TextAlign = "MiddleRight"
$note.ForeColor = [System.Drawing.Color]::FromArgb(100, 75, 20)
$panel.Controls.Add($note)
$status = New-Object System.Windows.Forms.Label
$status.Location = New-Object System.Drawing.Point(300, 735)
$status.Size = New-Object System.Drawing.Size(550, 28)
$status.TextAlign = "MiddleRight"
$status.Text = "تحقق من المتطلبات ثم أدخل إعدادات الشبكة وحساب المالك."
$form.Controls.Add($status)
$progress = New-Object System.Windows.Forms.ProgressBar
$progress.Location = New-Object System.Drawing.Point(20, 735)
$progress.Size = New-Object System.Drawing.Size(250, 25)
$progress.Style = "Blocks"
$form.Controls.Add($progress)
$installButton = New-Object System.Windows.Forms.Button
$installButton.Text = "بدء تثبيت مركز الأدوات"
$installButton.Location = New-Object System.Drawing.Point(610, 775)
$installButton.Size = New-Object System.Drawing.Size(240, 35)
$installButton.BackColor = [System.Drawing.Color]::FromArgb(27, 92, 145)
$installButton.ForeColor = [System.Drawing.Color]::White
$installButton.FlatStyle = "Flat"
$form.Controls.Add($installButton)
$closeButton = New-Object System.Windows.Forms.Button
$closeButton.Text = "إغلاق"
$closeButton.Location = New-Object System.Drawing.Point(490, 775)
$closeButton.Size = New-Object System.Drawing.Size(100, 35)
$form.Controls.Add($closeButton)
$closeButton.Add_Click({ $form.Close() })
$modeBox.Add_SelectedIndexChanged({
  $lan = $modeBox.SelectedIndex -eq 0
  $ipBox.Enabled = $lan
  $hostBox.Enabled = $lan
})
function Update-PsqlStatus {
  $candidate = $psqlPathBox.Text.Trim().Trim('"')
  $valid = $false
  $detectedVersion = ""
  if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf) -and [IO.Path]::GetFileName($candidate) -ieq "psql.exe") {
    try {
      $detectedVersion = (& $candidate --version 2>$null | Out-String).Trim()
      $valid = ($LASTEXITCODE -eq 0 -and $detectedVersion -match "^psql \(PostgreSQL\)")
    } catch { $valid = $false }
  }
  $script:pgOk = $valid
  if ($valid) {
    $pgLabel.Text = "PostgreSQL: $detectedVersion - تم العثور عليه"
    $pgLabel.ForeColor = [System.Drawing.Color]::DarkGreen
  } else {
    $pgLabel.Text = "PostgreSQL: حدد ملف psql.exe الصحيح"
    $pgLabel.ForeColor = [System.Drawing.Color]::Firebrick
  }
  $installButton.Enabled = ($nodeOk -and $valid)
}
Update-PsqlStatus
$script:setupProcess = $null
$script:setupTimer = New-Object System.Windows.Forms.Timer
$script:setupTimer.Interval = 800
$script:outLog = $null
$script:errLog = $null
$script:configPath = $null
$installButton.Add_Click({
  try {
    $installRoot = $pathBox.Text.Trim()
    if (-not $installRoot) { throw "حدد مكان تثبيت ملفات الخادم." }
    $driveRoot = [IO.Path]::GetPathRoot([IO.Path]::GetFullPath($installRoot))
    if (-not (Test-Path -LiteralPath $driveRoot)) { throw "القرص المحدد غير متاح." }
    $selectedPsql = $psqlPathBox.Text.Trim().Trim('"')
    if ([string]::IsNullOrWhiteSpace($selectedPsql)) {
      throw "حدد ملف psql.exe الصحيح من مجلد PostgreSQL قبل بدء التثبيت. ستجده عادة داخل مجلد bin."
    }
    if (-not (Test-Path -LiteralPath $selectedPsql -PathType Leaf -ErrorAction SilentlyContinue) -or [IO.Path]::GetFileName($selectedPsql) -ine "psql.exe") {
      throw "المسار المحدد ليس ملف psql.exe صالحاً. اختر الملف psql.exe من مجلد PostgreSQL\\bin."
    }
    if ($modeBox.SelectedIndex -eq 0 -and $ipBox.SelectedItem -eq $null) { throw "لم يتم العثور على عنوان IPv4. تحقق من اتصال الشبكة." }
    if ($modeBox.SelectedIndex -eq 0 -and $hostBox.Text.Trim() -and $hostBox.Text.Trim() -notmatch "^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$") { throw "اسم DNS البديل غير صالح." }
    if ($pgPortBox.Text.Trim() -notmatch "^\d{1,5}$" -or [int]$pgPortBox.Text.Trim() -lt 1 -or [int]$pgPortBox.Text.Trim() -gt 65535) { throw "منفذ PostgreSQL غير صالح." }
    if ($pgAdminBox.Text.Trim() -notmatch "^[A-Za-z_][A-Za-z0-9_]{0,62}$") { throw "اسم مسؤول PostgreSQL غير صالح." }
    if (-not $pgPasswordBox.Text) { throw "أدخل كلمة مرور مسؤول PostgreSQL." }
    if (-not $ownerNameBox.Text.Trim() -or $ownerNameBox.Text.Trim().Length -gt 80) { throw "أدخل الاسم الظاهر لمالك النظام بحد أقصى 80 حرفاً." }
    if ($ownerUsernameBox.Text.Trim() -notmatch "^[a-zA-Z0-9._-]{3,32}$") { throw "اسم دخول المالك يجب أن يتكون من 3 إلى 32 حرفاً إنجليزياً أو رقماً." }
    if ($ownerPasswordBox.Text.Length -lt 12 -or $ownerPasswordBox.Text.Length -gt 200) { throw "كلمة مرور المالك يجب أن تكون بين 12 و200 حرف." }
    if ($ownerPasswordBox.Text -cne $ownerConfirmBox.Text) { throw "كلمتا مرور المالك غير متطابقتين." }
    $safeRoot = Get-SafeInstallRoot -RequestedPath $installRoot
    if ($safeRoot.Redirected) {
      $message = "المجلد المحدد يحتوي ملفات موجودة:" + [Environment]::NewLine +
        $installRoot + [Environment]::NewLine + [Environment]::NewLine +
        "لحماية هذه الملفات لن يستبدلها المثبت. يمكن متابعة التثبيت في مجلد جديد بجوار المجلد الحالي:" +
        [Environment]::NewLine + $safeRoot.Path + [Environment]::NewLine + [Environment]::NewLine +
        "هل تريد استخدام المجلد الجديد؟"
      $choice = [System.Windows.Forms.MessageBox]::Show(
        $message,
        "اختيار مجلد تثبيت آمن",
        [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Information,
        [System.Windows.Forms.MessageBoxDefaultButton]::Button1
      )
      if ($choice -ne [System.Windows.Forms.DialogResult]::Yes) {
        throw "أُلغي التثبيت. لم يتم تعديل أي ملف في المجلد المحدد."
      }
      $installRoot = $safeRoot.Path
      $pathBox.Text = $installRoot
      Set-Status ("سيتم تثبيت الخادم في المجلد الجديد: " + $installRoot)
    }
    if (-not (Test-Path -LiteralPath $installRoot -PathType Container)) {
      New-Item -ItemType Directory -Path $installRoot -Force -ErrorAction Stop | Out-Null
    }
    $config = [ordered]@{
      mode = if ($modeBox.SelectedIndex -eq 0) { "1" } else { "2" }
      serverIp = if ($ipBox.SelectedItem) { [string]$ipBox.SelectedItem } else { "" }
      hostName = $hostBox.Text.Trim().ToLowerInvariant()
      pgPort = $pgPortBox.Text.Trim()
      pgAdmin = $pgAdminBox.Text.Trim()
      psqlPath = $psqlPathBox.Text.Trim().Trim('"')
      pgPassword = $pgPasswordBox.Text
      displayName = $ownerNameBox.Text.Trim()
      ownerUsername = $ownerUsernameBox.Text.Trim().ToLowerInvariant()
      ownerPassword = $ownerPasswordBox.Text
      ownerPasswordConfirm = $ownerConfirmBox.Text
    }
    $script:configPath = Join-Path $env:TEMP ("ToolsCenter-Setup-" + [guid]::NewGuid().ToString("N") + ".json")
    $script:outLog = Join-Path $env:TEMP ("ToolsCenter-Setup-" + [guid]::NewGuid().ToString("N") + ".log")
    $script:errLog = Join-Path $env:TEMP ("ToolsCenter-Setup-" + [guid]::NewGuid().ToString("N") + ".err")
    $config | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $script:configPath -Encoding UTF8
    $identityName = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $grantUser = $identityName + ":(F)"
    & icacls.exe $script:configPath /inheritance:r /grant:r $grantUser "BUILTIN\Administrators:(F)" "NT AUTHORITY\SYSTEM:(F)" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "تعذر حماية ملف إعدادات التثبيت المؤقت." }
    $installerScript = Join-Path $PSScriptRoot "Install-ToolsCenter.ps1"
    $argumentLine = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $installerScript + '" -InstallRoot "' + $installRoot + '" -ConfigFile "' + $script:configPath + '"'
    $script:setupProcess = Start-Process -FilePath "powershell.exe" -ArgumentList $argumentLine -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput $script:outLog -RedirectStandardError $script:errLog
    $installButton.Enabled = $false
    $closeButton.Enabled = $false
    $progress.Style = "Marquee"
    $progress.MarqueeAnimationSpeed = 25
    Set-Status "جارٍ إعداد قاعدة البيانات والشهادات وتشغيل الخادم... لا تغلق هذه النافذة."
    $script:setupTimer.Start()
  } catch {
    $failureMessage = $_.Exception.Message
    Remove-SetupTempFile -FilePath $script:configPath
    $closeButton.Enabled = $true
    Set-Status $failureMessage
    [System.Windows.Forms.MessageBox]::Show($failureMessage, "تعذر بدء التثبيت", [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Error) | Out-Null
  }
})
$script:setupTimer.Add_Tick({
  if ($script:setupProcess -and $script:setupProcess.HasExited) {
    $script:setupTimer.Stop()
    $progress.Style = "Blocks"
    $progress.Value = 100
    Remove-SetupTempFile -FilePath $script:configPath
    if ($script:setupProcess.ExitCode -eq 0) {
      Set-Status "اكتمل تثبيت الخادم المركزي بنجاح." $true
      [System.Windows.Forms.MessageBox]::Show("تم تثبيت مركز الأدوات وإعداد الخادم المركزي. ستفتح شاشة تسجيل الدخول تلقائياً.", "اكتمل التثبيت", [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information) | Out-Null
    } else {
      $out = if (Test-Path -LiteralPath $script:outLog) { Get-Content -LiteralPath $script:outLog -Raw -ErrorAction SilentlyContinue } else { "" }
      $err = if (Test-Path -LiteralPath $script:errLog) { Get-Content -LiteralPath $script:errLog -Raw -ErrorAction SilentlyContinue } else { "" }
      $detail = (($err + [Environment]::NewLine + $out).Trim())
      if ($detail.Length -gt 2800) { $detail = $detail.Substring($detail.Length - 2800) }
      Set-Status "لم يكتمل التثبيت. راجع رسالة الخطأ."
      [System.Windows.Forms.MessageBox]::Show("لم يكتمل التثبيت." + [Environment]::NewLine + [Environment]::NewLine + $detail, "خطأ أثناء التثبيت", [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Error) | Out-Null
      $installButton.Enabled = $true
      $closeButton.Enabled = $true
    }
    $script:setupProcess = $null
  }
})
$form.Add_FormClosing({
  param($sender, $eventArgs)
  if ($script:setupProcess -and -not $script:setupProcess.HasExited) {
    $eventArgs.Cancel = $true
    [System.Windows.Forms.MessageBox]::Show("التثبيت ما زال جارياً. انتظر حتى ينتهي قبل إغلاق النافذة.", "التثبيت جارٍ", [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information) | Out-Null
  }
})
[void]$form.ShowDialog()
