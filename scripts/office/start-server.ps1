# Runs the payroll app and starts it again if it ever stops.
# Started at every boot by the "Lavanya Payroll - app" task that install-office.ps1 creates.
# Each start: backup of the database, database updates, then the app. Output goes to logs\server.log.
param(
  [int]$Port = 8081,
  [string]$Node = ""
)

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root
if (-not $Node) { $Node = (Get-Command node -ErrorAction SilentlyContinue).Source }
if (-not $Node) { $Node = Join-Path $env:ProgramFiles "nodejs\node.exe" }

$logDir = Join-Path $root "logs"
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir "server.log"

function Write-Log([string]$Message) {
  Add-Content -Path $log -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $Message"
}
function Invoke-Logged([string]$Arguments) {
  cmd /c "`"$Node`" $Arguments >> `"$log`" 2>&1"
  return $LASTEXITCODE
}

while ($true) {
  if ((Test-Path $log) -and (Get-Item $log).Length -gt 10MB) {
    Move-Item $log (Join-Path $logDir "server.old.log") -Force
  }
  Write-Log "Backing up the database before starting"
  Invoke-Logged "scripts\office\backup.mjs startup" | Out-Null
  Write-Log "Applying database updates"
  $code = Invoke-Logged "node_modules\prisma\build\index.js migrate deploy"
  if ($code -ne 0) { Write-Log "Database update failed (exit $code). Trying again in 60 seconds."; Start-Sleep 60; continue }
  # WAL mode: reads and writes stop blocking each other, so the eSSL machine's polls do not time out.
  # A failure is logged and the app starts anyway, in the old mode.
  Invoke-Logged "scripts\office\db-wal.mjs" | Out-Null
  Write-Log "Starting the app on port $Port"
  $code = Invoke-Logged "node_modules\next\dist\bin\next start -p $Port"
  Write-Log "The app stopped (exit $code). Starting it again in 15 seconds."
  Start-Sleep 15
}
