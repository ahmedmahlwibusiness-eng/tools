param(
  [Parameter(Mandatory=$true)][string]$BundlePath,
  [Parameter(Mandatory=$true)][string]$ExpectedSha256,
  [string]$InstallRoot = "$env:ProgramFiles\ToolsCenter",
  [string]$HealthUrl = "https://tools-center.local"
)

$ErrorActionPreference = "Stop"
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw "Run this update from an elevated PowerShell window on the central server." }
if ($ExpectedSha256.Length -ne 64) { throw "ExpectedSha256 must contain exactly 64 hexadecimal characters." }
if ($ExpectedSha256 -notmatch '^[a-fA-F0-9]{64}$') { throw "ExpectedSha256 must be a valid SHA-256 value." }
if (-not (Test-Path -LiteralPath $BundlePath -PathType Leaf)) { throw "Bundle file not found." }

$actualHash = (Get-FileHash -LiteralPath $BundlePath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualHash -ne $ExpectedSha256.ToLowerInvariant()) { throw "Server bundle SHA-256 verification failed." }

$serverRoot = Join-Path $InstallRoot "server"
$publicRoot = Join-Path $InstallRoot "client\public"
$taskName = "ToolsCenterLANServer"
$task = Get-ScheduledTask -TaskName $taskName -ErrorAction Stop
$wasRunning = ($task.State -eq "Running")

if ($wasRunning) {
  Stop-ScheduledTask -TaskName $taskName
  $waitUntil = (Get-Date).AddSeconds(30)
  do {
    Start-Sleep -Milliseconds 500
    $state = (Get-ScheduledTask -TaskName $taskName).State
  } while ($state -eq "Running" -and (Get-Date) -lt $waitUntil)
  if ($state -eq "Running") { throw "The server task did not stop within 30 seconds." }
}

$pidFile = Join-Path $env:ProgramData "ToolsCenter\server.pid"
if (Test-Path -LiteralPath $pidFile -PathType Leaf) {
  $identityParts = (Get-Content -LiteralPath $pidFile -Raw).Trim().Split("|")
  if ($identityParts.Count -ne 2) { throw "Server PID file is malformed; refusing to replace live server files." }

  $serverPid = 0
  $expectedStartTicks = [long]0
  $validPid = [int]::TryParse($identityParts[0], [ref]$serverPid)
  $validTicks = [long]::TryParse($identityParts[1], [ref]$expectedStartTicks)
  if (-not $validPid -or -not $validTicks -or $serverPid -le 0) {
    throw "Server PID file contains invalid process identity data."
  }

  $serverProcess = Get-Process -Id $serverPid -ErrorAction SilentlyContinue
  if ($serverProcess) {
    if ($serverProcess.ProcessName -ne "node") {
      throw "PID file does not refer to a Node process; refusing to terminate it."
    }
    $actualStartTicks = $serverProcess.StartTime.ToUniversalTime().Ticks
    if ($actualStartTicks -ne $expectedStartTicks) {
      throw "The PID now belongs to a different process; refusing to terminate it."
    }
    Stop-Process -Id $serverPid -Force
    Wait-Process -Id $serverPid -Timeout 15 -ErrorAction SilentlyContinue
  }
  Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
}
elseif ($wasRunning) {
  throw "The server task was running but no server.pid identity file exists; refusing to replace files."
}

$updateRoot = Join-Path $env:ProgramData ("ToolsCenter\server-update-" + [guid]::NewGuid().ToString("N"))
$extractRoot = Join-Path $updateRoot "extract"
$newServer = Join-Path $updateRoot "server.new"
$newPublic = Join-Path $updateRoot "public.new"
$rollbackRoot = Join-Path $env:ProgramData ("ToolsCenter\server-rollback-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
$serverRollback = Join-Path $rollbackRoot "server"
$publicRollback = Join-Path $rollbackRoot "public"
$serverReplaced = $false
$publicReplaced = $false
$taskStarted = $false

try {
  New-Item -ItemType Directory -Path $extractRoot -Force | Out-Null
  New-Item -ItemType Directory -Path $rollbackRoot -Force | Out-Null
  Expand-Archive -LiteralPath $BundlePath -DestinationPath $extractRoot -Force

  $bundleServer = Join-Path $extractRoot "server"
  $bundlePublic = Join-Path $extractRoot "client\public"
  if (-not (Test-Path -LiteralPath (Join-Path $bundleServer "src\server.mjs") -PathType Leaf)) {
    throw "Bundle must contain server\src\server.mjs."
  }
  if (-not (Test-Path -LiteralPath (Join-Path $bundleServer "node_modules\pg") -PathType Container)) {
    throw "Bundle must include production node_modules. Build it with Build-DesktopServerBundle.ps1."
  }
  if (-not (Test-Path -LiteralPath (Join-Path $bundlePublic "index.html") -PathType Leaf)) {
    throw "Bundle must contain client\public\index.html."
  }

  Copy-Item -LiteralPath $bundleServer -Destination $newServer -Recurse
  Copy-Item -LiteralPath $bundlePublic -Destination $newPublic -Recurse
  $nodeCommand = (Get-Command node -ErrorAction Stop).Source
  Push-Location $newServer
  try {
    & $nodeCommand --check "src\server.mjs"
    if ($LASTEXITCODE -ne 0) { throw "New server source validation failed." }
    & $nodeCommand --check "src\update-coordinator.mjs"
    if ($LASTEXITCODE -ne 0) { throw "New update coordinator validation failed." }
  }
  finally {
    Pop-Location
  }

  Copy-Item -LiteralPath $serverRoot -Destination $serverRollback -Recurse
  Copy-Item -LiteralPath $publicRoot -Destination $publicRollback -Recurse

  Move-Item -LiteralPath $serverRoot -Destination (Join-Path $updateRoot "server.old")
  Move-Item -LiteralPath $newServer -Destination $serverRoot
  $serverReplaced = $true

  Move-Item -LiteralPath $publicRoot -Destination (Join-Path $updateRoot "public.old")
  Move-Item -LiteralPath $newPublic -Destination $publicRoot
  $publicReplaced = $true

  Start-ScheduledTask -TaskName $taskName
  $taskStarted = $true
  $healthy = $false
  for ($attempt = 0; $attempt -lt 12; $attempt += 1) {
    Start-Sleep -Seconds 3
    try {
      $health = Invoke-RestMethod -Uri ($HealthUrl.TrimEnd("/") + "/api/v1/system/health") -TimeoutSec 5
      if ($health.status -eq "ok" -and $health.service -eq "tools-center-lan-server") {
        $healthy = $true
        break
      }
    }
    catch { }
  }
  if (-not $healthy) { throw "New server failed the HTTPS health check. Rolling back." }

  Write-Host "Server update succeeded. Rollback files retained at $rollbackRoot"
}
catch {
  try {
    if ($taskStarted) { Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue }
    if ($serverReplaced -and (Test-Path -LiteralPath $serverRoot)) {
      Remove-Item -LiteralPath $serverRoot -Recurse -Force
    }
    if ($publicReplaced -and (Test-Path -LiteralPath $publicRoot)) {
      Remove-Item -LiteralPath $publicRoot -Recurse -Force
    }
    if (Test-Path -LiteralPath $serverRollback) {
      Move-Item -LiteralPath $serverRollback -Destination $serverRoot -Force
    }
    if (Test-Path -LiteralPath $publicRollback) {
      Move-Item -LiteralPath $publicRollback -Destination $publicRoot -Force
    }
    Start-ScheduledTask -TaskName $taskName
  }
  catch {
    Write-Error ("Automatic rollback failed: " + $_.Exception.Message)
  }
  throw
}
finally {
  if (Test-Path -LiteralPath $updateRoot) {
    Remove-Item -LiteralPath $updateRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}
