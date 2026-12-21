param(
  [string]$ServerRoot = (Split-Path -Parent $PSScriptRoot),
  [string]$EnvironmentFile = "$env:ProgramData\ToolsCenter\server.env"
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path -LiteralPath $EnvironmentFile -PathType Leaf)) {
  throw "Server configuration was not found: $EnvironmentFile"
}

Get-Content -LiteralPath $EnvironmentFile | ForEach-Object {
  $line = $_.Trim()
  if (-not $line -or $line.StartsWith("#")) { return }
  $index = $line.IndexOf("=")
  if ($index -lt 1) { return }
  $name = $line.Substring(0, $index).Trim()
  $value = $line.Substring($index + 1).Trim()
  if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
    $value = $value.Substring(1, $value.Length - 2)
  }
  if ($name -eq "TC_UPDATE_PUBLIC_KEY_PEM") { $value = $value.Replace("\n", [Environment]::NewLine) }
  [Environment]::SetEnvironmentVariable($name, $value, "Process")
}

$nodeCommand = if ($env:TC_NODE_PATH) { $env:TC_NODE_PATH } else { (Get-Command node -ErrorAction Stop).Source }
$logDirectory = Join-Path $env:ProgramData "ToolsCenter\logs"
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$logFile = Join-Path $logDirectory "server.log"
$pidFile = Join-Path $env:ProgramData "ToolsCenter\server.pid"
Set-Location -LiteralPath $ServerRoot

while ($true) {
  $runId = Get-Date -Format "yyyyMMdd-HHmmss-fff"
  $stdoutLog = Join-Path $logDirectory ("server-" + $runId + ".stdout.log")
  $stderrLog = Join-Path $logDirectory ("server-" + $runId + ".stderr.log")
  Add-Content -LiteralPath $logFile -Value "$(Get-Date -Format o) Starting Tools Center LAN server."
  $process = Start-Process -FilePath $nodeCommand -ArgumentList @("src/server.mjs") -WorkingDirectory $ServerRoot -PassThru -NoNewWindow -RedirectStandardOutput $stdoutLog -RedirectStandardError $stderrLog
  $identity = [string]$process.Id + "|" + [string]$process.StartTime.ToUniversalTime().Ticks
  Set-Content -LiteralPath $pidFile -Value $identity -Encoding ASCII
  $process.WaitForExit()
  $exitCode = $process.ExitCode
  $storedIdentity = Get-Content -LiteralPath $pidFile -ErrorAction SilentlyContinue
  if ($storedIdentity -eq $identity) {
    Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
  }
  Add-Content -LiteralPath $logFile -Value "$(Get-Date -Format o) Server process exited ($exitCode); restarting in 10 seconds."
  Start-Sleep -Seconds 10
}
