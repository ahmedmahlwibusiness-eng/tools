param(
  [string]$InstallRoot = "$env:ProgramFiles\ToolsCenter"
)

$ErrorActionPreference = "Stop"
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw "Run this installer from an elevated PowerShell window." }

$sourceServer = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$sourceDesktop = (Resolve-Path (Join-Path $sourceServer "..\client")).Path
$envExample = Join-Path $sourceServer ".env.example"
if (-not (Test-Path -LiteralPath $envExample -PathType Leaf)) {
  throw "Server bundle is incomplete: server\.env.example is missing. No database or service account was changed."
}
$serverTarget = Join-Path $InstallRoot "server"
$clientTarget = Join-Path $InstallRoot "client\public"
$dataRoot = Join-Path $env:ProgramData "ToolsCenter"

New-Item -ItemType Directory -Path $serverTarget -Force | Out-Null
New-Item -ItemType Directory -Path $clientTarget -Force | Out-Null
New-Item -ItemType Directory -Path $dataRoot -Force | Out-Null
foreach ($folder in @("staging","backups","files","certs","logs")) {
  New-Item -ItemType Directory -Path (Join-Path $dataRoot $folder) -Force | Out-Null
}

$serverSourceFolder = Join-Path $sourceServer "src"
$windowsSourceFolder = Join-Path $sourceServer "windows"
$serverDestFolder = Join-Path $serverTarget "src"
$windowsDestFolder = Join-Path $serverTarget "windows"
New-Item -ItemType Directory -Path $serverDestFolder -Force | Out-Null
New-Item -ItemType Directory -Path $windowsDestFolder -Force | Out-Null
Copy-Item -Path (Join-Path $serverSourceFolder "*") -Destination $serverDestFolder -Recurse -Force
Copy-Item -LiteralPath (Join-Path $sourceServer "schema.sql") -Destination $serverTarget -Force
$migrationsSource = Join-Path $sourceServer "migrations"
if (Test-Path -LiteralPath $migrationsSource -PathType Container) {
  $migrationsTarget = Join-Path $serverTarget "migrations"
  New-Item -ItemType Directory -Path $migrationsTarget -Force | Out-Null
  Copy-Item -Path (Join-Path $migrationsSource "*") -Destination $migrationsTarget -Recurse -Force
}
Copy-Item -LiteralPath (Join-Path $sourceServer "package.json") -Destination $serverTarget -Force
Copy-Item -Path (Join-Path $windowsSourceFolder "*") -Destination $windowsDestFolder -Recurse -Force
Copy-Item -Path (Join-Path $sourceDesktop "public\*") -Destination $clientTarget -Recurse -Force

$environmentFile = Join-Path $dataRoot "server.env"
if (-not (Test-Path -LiteralPath $environmentFile)) {
  Copy-Item -LiteralPath $envExample -Destination $environmentFile -Force
}
& icacls.exe $dataRoot /inheritance:r /grant:r "SYSTEM:(OI)(CI)F" "BUILTIN\Administrators:(OI)(CI)F" /T /C | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Could not restrict access to ProgramData\\ToolsCenter." }

$node = Get-Command node -ErrorAction Stop
$sourceNodeModules = Join-Path $sourceServer "node_modules"
$targetNodeModules = Join-Path $serverTarget "node_modules"
if (Test-Path -LiteralPath (Join-Path $sourceNodeModules "pg") -PathType Container) {
  if (Test-Path -LiteralPath $targetNodeModules) {
    Remove-Item -LiteralPath $targetNodeModules -Recurse -Force
  }
  Copy-Item -LiteralPath $sourceNodeModules -Destination $targetNodeModules -Recurse -Force
}
else {
  Push-Location $serverTarget
  try {
    & $node.Source --version | Out-Null
    & npm.cmd install --omit=dev --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "Installing server dependencies failed." }
  }
  finally {
    Pop-Location
  }
}

Write-Host "Server files installed to $serverTarget"
Write-Host "Edit $environmentFile, then run Install-ToolsCenterServerTask.ps1 as Administrator."
Write-Host "The setup script does not create a database or change any existing database."
