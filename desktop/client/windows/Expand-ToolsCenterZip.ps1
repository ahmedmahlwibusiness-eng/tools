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
    throw "Selected ZIP file was not found."
  }

  $archiveInfo = Get-Item -LiteralPath $archiveFullPath
  if ($archiveInfo.Length -le 0 -or $archiveInfo.Length -gt 150MB) {
    throw "ZIP archive size is outside the allowed limit."
  }

  $destinationFullPath = [IO.Path]::GetFullPath($DestinationPath).TrimEnd('\','/')
  if ([string]::IsNullOrWhiteSpace($destinationFullPath)) {
    throw "Destination folder is invalid."
  }

  if (Test-Path -LiteralPath $destinationFullPath) {
    $existing = @(Get-ChildItem -LiteralPath $destinationFullPath -Force -ErrorAction Stop)
    if ($existing.Count -gt 0) {
      throw "Destination folder is not empty."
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
      throw "ZIP archive contains an unsafe path."
    }

    $relativeName = $portableName.Replace('/', [IO.Path]::DirectorySeparatorChar)
    $targetPath = [IO.Path]::GetFullPath([IO.Path]::Combine($destinationFullPath, $relativeName))
    if (-not $targetPath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
      throw "A ZIP entry resolves outside the destination folder."
    }

    $expandedBytes += [int64]$entry.Length
    if ($expandedBytes -gt 500MB) {
      throw "Expanded archive exceeds the allowed size."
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
  "ZIP extraction succeeded. Files: $extractedFiles. Expanded bytes: $expandedBytes. Destination: $destinationFullPath" |
    Set-Content -LiteralPath $logPath -Encoding ASCII
  exit 0
}
catch {
  if ($archive) { $archive.Dispose() }
  $message = "ZIP extraction failed. Source: $ArchivePath. Destination: $DestinationPath. Reason: $($_.Exception.Message)"
  try {
    $message | Set-Content -LiteralPath $logPath -Encoding ASCII
  } catch {}
  [Console]::Error.WriteLine($message)
  exit 1
}
