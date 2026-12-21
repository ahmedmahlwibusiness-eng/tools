param(
  [Parameter(Mandatory=$true)][string]$Version,
  [string]$OutputDirectory = (Join-Path $PSScriptRoot "..\artifacts")
)

$ErrorActionPreference = "Stop"
if ($Version -notmatch '^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$') {
  throw "Version must use semantic version format."
}
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$serverSource = Join-Path $repoRoot "desktop\server"
$publicSource = Join-Path $repoRoot "desktop\client\public"
$tempRoot = Join-Path ([IO.Path]::GetTempPath()) ("ToolsCenterBundle-" + [guid]::NewGuid().ToString("N"))
$serverTarget = Join-Path $tempRoot "server"
$publicTarget = Join-Path $tempRoot "client\public"
New-Item -ItemType Directory -Path $serverTarget -Force | Out-Null
New-Item -ItemType Directory -Path $publicTarget -Force | Out-Null
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null

try {
  if (-not (Test-Path -LiteralPath (Join-Path $serverSource ".env.example") -PathType Leaf)) { throw "Server source is missing desktop/server/.env.example." }
  $serverSourceCode = Join-Path $serverSource "src"
  $serverTargetCode = Join-Path $serverTarget "src"
  $serverSourceWindows = Join-Path $serverSource "windows"
  $serverTargetWindows = Join-Path $serverTarget "windows"
  New-Item -ItemType Directory -Path $serverTargetCode -Force | Out-Null
  New-Item -ItemType Directory -Path $serverTargetWindows -Force | Out-Null

  Copy-Item -Path (Join-Path $serverSourceCode "*") -Destination $serverTargetCode -Recurse -Force
  Copy-Item -LiteralPath (Join-Path $serverSource "schema.sql") -Destination $serverTarget
  $serverMigrations = Join-Path $serverSource "migrations"
  $bundleMigrations = Join-Path $serverTarget "migrations"
  if (Test-Path -LiteralPath $serverMigrations -PathType Container) {
    New-Item -ItemType Directory -Path $bundleMigrations -Force | Out-Null
    Copy-Item -Path (Join-Path $serverMigrations "*") -Destination $bundleMigrations -Recurse -Force
  }
  Copy-Item -LiteralPath (Join-Path $serverSource "package.json") -Destination $serverTarget
  Copy-Item -LiteralPath (Join-Path $serverSource ".env.example") -Destination $serverTarget -Force
  Copy-Item -Path (Join-Path $serverSourceWindows "*") -Destination $serverTargetWindows -Recurse -Force
  Copy-Item -Path (Join-Path $publicSource "*") -Destination $publicTarget -Recurse -Force

  # Windows PowerShell 5.1 treats UTF-8 files without a BOM as the active ANSI code page.
  # Add a UTF-8 BOM to bundled PowerShell scripts so Arabic UI text remains valid on client machines.
  $utf8Bom = New-Object System.Text.UTF8Encoding($true)
  Get-ChildItem -Path $tempRoot -Filter "*.ps1" -Recurse -File | ForEach-Object {
    $scriptText = [IO.File]::ReadAllText($_.FullName)
    [IO.File]::WriteAllText($_.FullName, $scriptText, $utf8Bom)
  }

  Push-Location $serverTarget
  try {
    & npm.cmd install --omit=dev --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "Installing production dependencies for the server bundle failed." }
  }
  finally {
    Pop-Location
  }

  $versionFile = Join-Path $tempRoot "bundle-version.txt"
  Set-Content -LiteralPath $versionFile -Value $Version -Encoding ASCII
  $bundle = Join-Path $OutputDirectory ("Tools-Center-Server-" + $Version + ".zip")
  if (Test-Path -LiteralPath $bundle) { Remove-Item -LiteralPath $bundle -Force }
  Compress-Archive -Path (Join-Path $tempRoot "*") -DestinationPath $bundle -CompressionLevel Optimal
  $hash = (Get-FileHash -LiteralPath $bundle -Algorithm SHA256).Hash.ToLowerInvariant()
  $size = (Get-Item -LiteralPath $bundle).Length
  $metadata = [ordered]@{
    version = $Version
    fileName = [IO.Path]::GetFileName($bundle)
    sha256 = $hash
    sizeBytes = $size
  }
  $metadataPath = Join-Path $OutputDirectory ("Tools-Center-Server-" + $Version + ".metadata.json")
  Set-Content -LiteralPath $metadataPath -Value ($metadata | ConvertTo-Json -Depth 4) -Encoding UTF8
  Write-Output ("Bundle: " + $bundle)
  Write-Output ("Metadata: " + $metadataPath)
  Write-Output ("SHA256: " + $hash)
  Write-Output ("SizeBytes: " + $size)
}
finally {
  Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
}
