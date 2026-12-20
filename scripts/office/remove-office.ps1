# Stops the payroll app and removes its two Windows tasks and firewall rule.
# The app folder, the database and the backups are left untouched.
# Run in PowerShell opened with "Run as administrator":
#   powershell -ExecutionPolicy Bypass -File scripts\office\remove-office.ps1
param([int]$Port = 8081)

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host "Please open PowerShell with 'Run as administrator' and run this again." -ForegroundColor Yellow
  exit 1
}
foreach ($t in "Lavanya Payroll - app", "Lavanya Payroll - daily backup") {
  if (Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $t -Confirm:$false
    Write-Host "Removed task: $t"
  }
}
Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Get-NetFirewallRule -DisplayName "Lavanya payroll - eSSL machines (TCP $Port)" -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Write-Host "Done. The app is stopped; its folder and data are kept." -ForegroundColor Green
