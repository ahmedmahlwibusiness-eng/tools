[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$ArchivePath,
  [Parameter(Mandatory=$true)][string]$DestinationPath
)

$ErrorActionPreference = "Stop"
$logPath = Join-Path $env:TEMP "ToolsCenter-Zip-Extraction.log"
$archive = $null
$extractedFiles = 0
$expandedBytes = [int64]0

try {
  $archiveFullPath = [IO.Path]::GetFullPath($ArchivePath)
  if (-not (Test-Path -LiteralPath $archiveFullPath -PathType Leaf)) {
    throw "ملف ZIP غير موجود: $archiveFullPath"
  }

  $archiveInfo = Get-Item -LiteralPath $archiveFullPath
  if ($archiveInfo.Length -le 0 -or $archiveInfo.Length -gt 150MB) {
    throw "حجم ملف ZIP خارج الحدود المسموح بها."
  }

  $destinationFullPath = [IO.Path]::GetFullPath($DestinationPath).TrimEnd('\','/')
  if ([string]::IsNullOrWhiteSpace($destinationFullPath)) {
    throw "مجلد فك الضغط غير صالح."
  }

  if (Test-Path -LiteralPath $destinationFullPath) {
    $existing = @(Get-ChildItem -LiteralPath $destinationFullPath -Force -ErrorAction Stop)
    if ($existing.Count -gt 0) {
      throw "مجلد فك الضغط غير فارغ: $destinationFullPath"
    }
  } else {
    New-Item -ItemType Directory -Path $destinationFullPath -Force | Out-Null
  }

  $rootPrefix = $destinationFullPath + [IO.Path]::DirectorySeparatorChar
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $archive = [System.IO.Compression.ZipFile]::OpenRead($archiveFullPath)

  foreach ($entry in $archive.Entries) {
    $portableName = $entry.FullName.Replace('\','/')
    if ([string]::IsNullOrWhiteSpace($portableName)) { continue }
    if ($portableName.StartsWith('/') -or $portableName -match '^[A-Za-z]:' -or $portableName -match '(^|/)\.\.(/|$)' -or $portableName -match '[\x00-\x1F]') {
      throw "يحتوي ملف ZIP على مسار غير آمن: $portableName"
    }

    $relativeName = $portableName.Replace('/', [IO.Path]::DirectorySeparatorChar)
    $targetPath = [IO.Path]::GetFullPath([IO.Path]::Combine($destinationFullPath, $relativeName))
    if (-not $targetPath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
      throw "خرج أحد ملفات ZIP عن مجلد الفك المسموح."
    }

    $expandedBytes += [int64]$entry.Length
    if ($expandedBytes -gt 500MB) {
      throw "حجم الملفات بعد فك الضغط يتجاوز الحد الآمن."
    }

    $isDirectory = $portableName.EndsWith('/')
    if ($isDirectory) {
      New-Item -ItemType Directory -Path $targetPath -Force | Out-Null
      continue
    }

    $parentPath = [IO.Path]::GetDirectoryName($targetPath)
    if (-not (Test-Path -LiteralPath $parentPath -PathType Container)) {
      New-Item -ItemType Directory -Path $parentPath -Force | Out-Null
    }

    $inputStream = $null
    $outputStream = $null
    try {
      $inputStream = $entry.Open()
      $outputStream = New-Object System.IO.FileStream(
        $targetPath,
        [IO.FileMode]::CreateNew,
        [IO.FileAccess]::Write,
        [IO.FileShare]::None
      )
      $inputStream.CopyTo($outputStream)
      $extractedFiles++
    } finally {
      if ($outputStream) { $outputStream.Dispose() }
      if ($inputStream) { $inputStream.Dispose() }
    }
  }

  $archive.Dispose()
  $archive = $null
  "نجح فك ZIP. الملفات: $extractedFiles. الحجم بعد الفك: $expandedBytes بايت. الوجهة: $destinationFullPath" |
    Set-Content -LiteralPath $logPath -Encoding UTF8
  exit 0
}
catch {
  if ($archive) { $archive.Dispose() }
  $message = "فشل فك ملف ZIP. المصدر: $ArchivePath. الوجهة: $DestinationPath. السبب: $($_.Exception.Message)"
  try {
    $message | Set-Content -LiteralPath $logPath -Encoding UTF8
  } catch {}
  [Console]::Error.WriteLine($message)
  exit 1
}
