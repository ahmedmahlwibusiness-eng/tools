[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$ArchivePath,
  [Parameter(Mandatory=$true)][string]$DestinationPath
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $ArchivePath -PathType Leaf)) {
  throw "ملف ZIP المحدد غير موجود."
}

$archiveInfo = Get-Item -LiteralPath $ArchivePath
if ($archiveInfo.Length -le 0 -or $archiveInfo.Length -gt 150MB) {
  throw "حجم ملف ZIP خارج الحدود المسموح بها."
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($ArchivePath)
try {
  $expandedBytes = [int64]0
  foreach ($entry in $archive.Entries) {
    $entryName = $entry.FullName.Replace("\", "/")
    if ([IO.Path]::IsPathRooted($entryName) -or $entryName -match '^[A-Za-z]:' -or $entryName -match '(^|/)\.\.(/|$)') {
      throw "يحتوي ملف ZIP على مسار غير آمن."
    }
    $expandedBytes += [int64]$entry.Length
    if ($expandedBytes -gt 500MB) {
      throw "حجم الملفات بعد فك الضغط يتجاوز الحد الآمن."
    }
  }
} finally {
  $archive.Dispose()
}

if (Test-Path -LiteralPath $DestinationPath) {
  $existing = @(Get-ChildItem -LiteralPath $DestinationPath -Force -ErrorAction SilentlyContinue)
  if ($existing.Count -gt 0) { throw "مجلد فك الضغط غير فارغ." }
} else {
  New-Item -ItemType Directory -Path $DestinationPath -Force | Out-Null
}

Expand-Archive -LiteralPath $ArchivePath -DestinationPath $DestinationPath -Force
