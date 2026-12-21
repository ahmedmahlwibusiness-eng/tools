param(
  [string]$InstallRoot = "$env:ProgramFiles\ToolsCenter"
)

$ErrorActionPreference = "Stop"
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw "Run this script from an elevated PowerShell window." }

$serverRoot = Join-Path $InstallRoot "server"
$runner = Join-Path $serverRoot "windows\Start-ToolsCenterServer.ps1"
if (-not (Test-Path -LiteralPath $runner -PathType Leaf)) { throw "Server runner not found. Run Install-ToolsCenterServer.ps1 first." }
$environmentFile = Join-Path $env:ProgramData "ToolsCenter\server.env"
if (-not (Test-Path -LiteralPath $environmentFile -PathType Leaf)) { throw "Edit the server.env configuration before installing the startup task." }

$argumentLine = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $runner + '" -ServerRoot "' + $serverRoot + '" -EnvironmentFile "' + $environmentFile + '"'
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $argumentLine -WorkingDirectory $serverRoot
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName "ToolsCenterLANServer" -Description "Starts the local Tools Center server at Windows startup." -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName "ToolsCenterLANServer"
Write-Host "Tools Center server startup task installed. Check logs at $env:ProgramData\ToolsCenter\logs\server.log"
