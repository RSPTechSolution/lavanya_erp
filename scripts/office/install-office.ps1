# One-time setup of the payroll app on the office PC. Safe to run again after an update.
# Open PowerShell with "Run as administrator", go to the app folder, then:
#   powershell -ExecutionPolicy Bypass -File scripts\office\install-office.ps1
# It installs packages, prepares the database, builds the app, opens the port for the eSSL
# machines, and creates two Windows tasks: the app at every boot, and a backup every day at 2 pm.
param(
  [int]$Port = 8081,
  [string]$BackupTime = "14:00",
  # For trying the steps without admin rights: no firewall rule, no Windows tasks, app not started.
  [switch]$SkipWindowsSetup
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root
$appTask = "Lavanya Payroll - app"
$backupTask = "Lavanya Payroll - daily backup"

function Write-Step([string]$Text) { Write-Host ""; Write-Host "== $Text" -ForegroundColor Cyan }
function Invoke-Native([string]$What, [scriptblock]$Block) {
  & $Block
  if ($LASTEXITCODE -ne 0) { throw "$What failed (exit $LASTEXITCODE). Read the lines above, fix it, and run this script again." }
}

# ---- checks ----
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin -and -not $SkipWindowsSetup) {
  Write-Host "Please open PowerShell with 'Run as administrator' and run this again." -ForegroundColor Yellow
  exit 1
}
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host "Node.js is not installed. Install the LTS version from https://nodejs.org, then run this again." -ForegroundColor Yellow
  exit 1
}
$node = $nodeCmd.Source
$major = [int]((& $node -v).TrimStart("v").Split(".")[0])
if ($major -lt 20) {
  Write-Host "Node.js $(& $node -v) is too old. Install version 20 or newer from https://nodejs.org." -ForegroundColor Yellow
  exit 1
}
Write-Host "App folder: $root"
Write-Host "Node.js:    $(& $node -v) at $node"

# ---- stop a running copy so its files can be replaced ----
if (-not $SkipWindowsSetup) {
  if (Get-ScheduledTask -TaskName $appTask -ErrorAction SilentlyContinue) {
    Write-Step "Stopping the running app"
    Stop-ScheduledTask -TaskName $appTask -ErrorAction SilentlyContinue
  }
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}

# ---- settings file ----
$envFile = Join-Path $root ".env"
if (-not (Test-Path $envFile)) {
  Write-Step "Creating .env with a new random secret"
  $chars = [char[]]"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
  $secret = -join (1..48 | ForEach-Object { $chars | Get-Random })
  Set-Content -Path $envFile -Encoding ascii -Value "DATABASE_URL=`"file:./dev.db`"`r`nSESSION_SECRET=`"$secret`""
}

# ---- packages, database, build ----
Write-Step "Installing packages (needs internet, a few minutes)"
Invoke-Native "npm ci" { npm ci --no-audit --no-fund }
Invoke-Native "prisma generate" { npx prisma generate }

$freshDb = -not (Test-Path (Join-Path $root "prisma\dev.db"))
if (-not $freshDb) {
  Write-Step "Backing up the database before updating it"
  Invoke-Native "Backup" { & $node scripts\office\backup.mjs before-install }
}
Write-Step "Preparing the database"
Invoke-Native "prisma migrate deploy" { npx prisma migrate deploy }
if ($freshDb) {
  Write-Step "New database: adding the first admin and HR logins"
  Invoke-Native "Seed" { npm run db:seed }
}

Write-Step "Building the app (a few minutes)"
Invoke-Native "Build" { npm run build }

if ($SkipWindowsSetup) {
  Write-Host ""
  Write-Host "Done, without Windows setup. Start it by hand with: npm start -- -p $Port" -ForegroundColor Green
  exit 0
}

# ---- firewall, so the eSSL machines and other PCs can reach it ----
Write-Step "Opening port $Port in Windows Firewall"
$rule = "Lavanya payroll - eSSL machines (TCP $Port)"
if (-not (Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName $rule -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Any | Out-Null
}

# ---- Windows tasks ----
Write-Step "Creating the Windows tasks"
$ps = Join-Path $env:WINDIR "System32\WindowsPowerShell\v1.0\powershell.exe"
$system = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest

$appAction = New-ScheduledTaskAction -Execute $ps -WorkingDirectory $root `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$root\scripts\office\start-server.ps1`" -Port $Port -Node `"$node`""
$appSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $appTask -Action $appAction -Trigger (New-ScheduledTaskTrigger -AtStartup) `
  -Principal $system -Settings $appSettings -Description "Runs the Lavanya payroll app on port $Port." -Force | Out-Null

$logDir = Join-Path $root "logs"
New-Item -ItemType Directory -Force $logDir | Out-Null
$backupAction = New-ScheduledTaskAction -Execute "cmd.exe" -WorkingDirectory $root `
  -Argument "/c `"`"$node`" scripts\office\backup.mjs >> `"$logDir\backup.log`" 2>&1`""
$backupSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
Register-ScheduledTask -TaskName $backupTask -Action $backupAction -Trigger (New-ScheduledTaskTrigger -Daily -At $BackupTime) `
  -Principal $system -Settings $backupSettings -Description "Copies the payroll database into the backups folder every day." -Force | Out-Null

# ---- start and check ----
Write-Step "Starting the app"
Start-ScheduledTask -TaskName $appTask
$ok = $false
for ($i = 0; $i -lt 60 -and -not $ok; $i++) {
  Start-Sleep 3
  try { $ok = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 "http://localhost:$Port/login").StatusCode -eq 200 } catch {}
}
if (-not $ok) {
  Write-Host "The app did not answer within 3 minutes. Read logs\server.log in the app folder." -ForegroundColor Yellow
  exit 1
}

$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|Loopback|VirtualBox|VMware' } |
  Select-Object -ExpandProperty IPAddress
Write-Host ""
Write-Host "The payroll app is running and will start by itself every time this PC starts." -ForegroundColor Green
Write-Host "  On this PC:        http://localhost:$Port"
foreach ($ip in $ips) { Write-Host "  From other PCs:    http://${ip}:$Port" }
Write-Host "  Daily backup:      $BackupTime, into $root\backups (60 days kept)"
Write-Host "  eSSL machine:      server address = this PC's IP above, port $Port"
