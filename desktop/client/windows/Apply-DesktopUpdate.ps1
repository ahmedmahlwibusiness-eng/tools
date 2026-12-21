param(
  [Parameter(Mandatory=$true)][string]$InstallerPath,
  [Parameter(Mandatory=$true)][string]$ExpectedSha256,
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
  if ($ExpectedSha256 -notmatch '^[a-fA-F0-9]{64} -FilePath $InstallerPath -ArgumentList "/S" -Wait -PassThru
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
) {
    throw "ExpectedSha256 must be a 64-character SHA-256."
  }
  $actualHash = (Get-FileHash -LiteralPath $InstallerPath -Algorithm SHA256).Hash
  if ($actualHash -ne $ExpectedSha256) {
    throw "Downloaded installer SHA-256 verification failed immediately before installation."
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
