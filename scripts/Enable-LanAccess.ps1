#Requires -RunAsAdministrator
[CmdletBinding(SupportsShouldProcess)]
param(
    [ValidateSet('Private', 'Public')]
    [string]$NetworkProfile = 'Private'
)

$ErrorActionPreference = 'Stop'
$ruleName = "VYGO-Frontend-$NetworkProfile-LAN"

if (Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue) {
    Write-Output 'VYGO LAN firewall rule already exists. No changes made.'
    return
}

if ($PSCmdlet.ShouldProcess("TCP 5174, $NetworkProfile profile, LocalSubnet", 'Allow VYGO frontend access')) {
    New-NetFirewallRule -Name $ruleName -DisplayName "VYGO Frontend ($NetworkProfile LAN)" `
        -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5174 `
        -Profile $NetworkProfile -RemoteAddress LocalSubnet | Out-Null
    Write-Output "VYGO frontend is allowed on TCP 5174 for $NetworkProfile LAN connections."
}
