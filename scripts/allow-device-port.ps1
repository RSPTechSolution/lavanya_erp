# Lets the eSSL machine reach the payroll app through Windows Firewall.
# Run once, in PowerShell opened with "Run as administrator":
#   powershell -ExecutionPolicy Bypass -File scripts\allow-device-port.ps1            (port 8081)
#   powershell -ExecutionPolicy Bypass -File scripts\allow-device-port.ps1 -Port 3000
param([int]$Port = 8081)

$name = "Lavanya payroll - eSSL machines (TCP $Port)"
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host "Please open PowerShell with 'Run as administrator' and run this again." -ForegroundColor Yellow
  exit 1
}
if (Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue) {
  Write-Host "Already allowed: port $Port." -ForegroundColor Green
  exit 0
}
New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Any | Out-Null
Write-Host "Done. Port $Port is open for the eSSL machine." -ForegroundColor Green
