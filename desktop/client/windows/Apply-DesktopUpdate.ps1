param(
  [Parameter(Mandatory=$true)][string]$InstallerPath,
  [Parameter(Mandatory=$true)][string]$ApplicationPath,
  [Parameter(Mandatory=$true)][int]$OldProcessId
)

$ErrorActionPreference = "Stop"
$logRoot = Join-Path $env:LOCALAPPDATA "ToolsCenter"
$logFile = Join-Path $logRoot "desktop-update.log"
New-Item -ItemType Directory -Path $logRoot -Force | Out-Null

try {
  $oldProcess = Get-Process -Id $OldProcessId -ErrorAction SilentlyContinue
  if ($oldProcess) { $oldProcess.WaitForExit() }

  if (-not (Test-Path -LiteralPath $InstallerPath -PathType Leaf)) {
    throw "The downloaded installer file is missing."
  }

  $installer = Start-Process -FilePath $InstallerPath -ArgumentList "/S" -Wait -PassThru
  if ($installer.ExitCode -ne 0) {
    throw "NSIS installer returned exit code $($installer.ExitCode)."
  }

  Add-Content -Path $logFile -Value "$(Get-Date -Format o) Installer completed successfully."
}
catch {
  Add-Content -Path $logFile -Value "$(Get-Date -Format o) Update failed: $($_.Exception.Message)"
}
finally {
  if (Test-Path -LiteralPath $ApplicationPath -PathType Leaf) {
    Start-Process -FilePath $ApplicationPath
  }
}
