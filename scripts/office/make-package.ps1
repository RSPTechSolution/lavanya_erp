# Run on the computer that has the app now. Makes one zip to carry to the office PC:
# the code, the settings (.env) and a safe copy of the current database.
#   powershell -ExecutionPolicy Bypass -File scripts\office\make-package.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\office\make-package.ps1 -Out E:\
# The zip holds employee data and the login secret: keep it on a USB drive you control, not email.
param([string]$Out = [Environment]::GetFolderPath("Desktop"))

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$name = "lavanya-payroll-$(Get-Date -Format 'yyyy-MM-dd')"
$stage = Join-Path ([IO.Path]::GetTempPath()) $name
$zip = Join-Path $Out "$name.zip"

if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force $stage | Out-Null

Write-Host "Copying the app..."
robocopy $root $stage /E /NFL /NDL /NJH /NJS /NP `
  /XD node_modules .next .git .superpowers .impeccable logs backups test-results `
  /XF *.db *.db-journal *.pdf *.log tsconfig.tsbuildinfo | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Copying failed (robocopy exit $LASTEXITCODE)." }

Write-Host "Copying the database safely..."
Push-Location $root
try {
  node scripts\office\backup.mjs --to (Join-Path $stage "prisma\dev.db")
  if ($LASTEXITCODE -ne 0) { throw "Database copy failed." }
} finally { Pop-Location }
if (-not (Test-Path (Join-Path $stage ".env"))) { Write-Host "Note: no .env here; the office PC will make a new one (everyone signs in again)." -ForegroundColor Yellow }

Write-Host "Zipping..."
if (Test-Path $zip) { Remove-Item -Force $zip }
Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zip
Remove-Item -Recurse -Force $stage
$mb = [math]::Round((Get-Item $zip).Length / 1MB, 1)
Write-Host ""
Write-Host "Ready: $zip ($mb MB)" -ForegroundColor Green
Write-Host "It holds employee data and the login secret. Carry it on a USB drive and delete it after setup."
