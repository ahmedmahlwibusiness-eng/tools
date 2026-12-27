[CmdletBinding()]
param(
  [string]$PngBase64Path = "desktop/client/build/tools-center-icon.png.b64",
  [string]$OutputPath = "desktop/client/build/tools-center.ico"
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

if (-not (Test-Path -LiteralPath $PngBase64Path -PathType Leaf)) {
  throw "The supplied Tools Center icon source is missing: $PngBase64Path"
}

$base64 = (Get-Content -LiteralPath $PngBase64Path -Raw).Trim()
if ([string]::IsNullOrWhiteSpace($base64)) {
  throw "The supplied Tools Center icon source is empty."
}

$pngBytes = [Convert]::FromBase64String($base64)
$tempPng = Join-Path $env:TEMP ("tools-center-icon-" + [Guid]::NewGuid().ToString("N") + ".png")
[IO.File]::WriteAllBytes($tempPng, $pngBytes)

$frames = New-Object 'System.Collections.Generic.List[object]'
$sourceImage = [System.Drawing.Image]::FromFile($tempPng)
try {
  foreach ($size in @(16, 24, 32, 48, 64, 128, 256)) {
    $bitmap = [System.Drawing.Bitmap]::new(
      $size,
      $size,
      [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
    )
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $memory = [IO.MemoryStream]::new()
    try {
      $graphics.Clear([System.Drawing.Color]::Transparent)
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
      $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::None
      $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half

      $scale = [Math]::Min(
        ($size / [double]$sourceImage.Width),
        ($size / [double]$sourceImage.Height)
      )
      $drawWidth = [Math]::Max(1, [int][Math]::Round($sourceImage.Width * $scale))
      $drawHeight = [Math]::Max(1, [int][Math]::Round($sourceImage.Height * $scale))
      $left = [int][Math]::Floor(($size - $drawWidth) / 2)
      $top = [int][Math]::Floor(($size - $drawHeight) / 2)

      $graphics.DrawImage($sourceImage, $left, $top, $drawWidth, $drawHeight)
      $bitmap.Save($memory, [System.Drawing.Imaging.ImageFormat]::Png)
      $frames.Add([pscustomobject]@{
        Size = $size
        Data = $memory.ToArray()
      }) | Out-Null
    } finally {
      $memory.Dispose()
      $graphics.Dispose()
      $bitmap.Dispose()
    }
  }
} finally {
  $sourceImage.Dispose()
  Remove-Item -LiteralPath $tempPng -Force -ErrorAction SilentlyContinue
}

$directory = Split-Path -Parent $OutputPath
if ($directory -and -not (Test-Path -LiteralPath $directory -PathType Container)) {
  New-Item -ItemType Directory -Path $directory -Force | Out-Null
}

$stream = [IO.File]::Open($OutputPath, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None)
$writer = [IO.BinaryWriter]::new($stream)
try {
  $writer.Write([UInt16]0) # reserved
  $writer.Write([UInt16]1) # ICO resource type
  $writer.Write([UInt16]$frames.Count)

  $dataOffset = 6 + (16 * $frames.Count)
  foreach ($frame in $frames) {
    $dimension = if ($frame.Size -eq 256) { [byte]0 } else { [byte]$frame.Size }
    $writer.Write($dimension)
    $writer.Write($dimension)
    $writer.Write([byte]0) # palette size
    $writer.Write([byte]0) # reserved
    $writer.Write([UInt16]1) # color planes
    $writer.Write([UInt16]32) # bits per pixel
    $writer.Write([UInt32]$frame.Data.Length)
    $writer.Write([UInt32]$dataOffset)
    $dataOffset += $frame.Data.Length
  }

  foreach ($frame in $frames) {
    $writer.Write([byte[]]$frame.Data)
  }
  $writer.Flush()
} finally {
  $writer.Dispose()
  $stream.Dispose()
}

# Validate the ICO directory and require an actual 256x256 PNG frame.
$iconBytes = [IO.File]::ReadAllBytes($OutputPath)
if ($iconBytes.Length -lt 22 -or
    [BitConverter]::ToUInt16($iconBytes, 0) -ne 0 -or
    [BitConverter]::ToUInt16($iconBytes, 2) -ne 1) {
  throw "The generated Tools Center icon is not a valid ICO file."
}

$count = [BitConverter]::ToUInt16($iconBytes, 4)
$has256 = $false
for ($index = 0; $index -lt $count; $index++) {
  $entryOffset = 6 + (16 * $index)
  $width = [int]$iconBytes[$entryOffset]
  $height = [int]$iconBytes[$entryOffset + 1]
  if ($width -eq 0) { $width = 256 }
  if ($height -eq 0) { $height = 256 }
  $length = [BitConverter]::ToUInt32($iconBytes, $entryOffset + 8)
  $offset = [BitConverter]::ToUInt32($iconBytes, $entryOffset + 12)
  if ($offset + $length -gt $iconBytes.Length) {
    throw "The generated Tools Center icon contains an invalid image offset."
  }
  if ($width -eq 256 -and $height -eq 256 -and $length -ge 8) {
    $pngSignature = @(137, 80, 78, 71, 13, 10, 26, 10)
    $matchesPng = $true
    for ($byteIndex = 0; $byteIndex -lt 8; $byteIndex++) {
      if ($iconBytes[$offset + $byteIndex] -ne $pngSignature[$byteIndex]) {
        $matchesPng = $false
        break
      }
    }
    if ($matchesPng) { $has256 = $true }
  }
}
if (-not $has256) {
  throw "The generated Tools Center icon does not contain the required 256x256 image."
}

Write-Host ("Tools Center icon created and verified: " + $OutputPath + " (" + $count + " sizes, 256x256 included).")
