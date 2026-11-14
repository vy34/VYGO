[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$Email
)

$ErrorActionPreference = 'Stop'
$apiProject = Join-Path $PSScriptRoot '..\VYGO_BE\VYGO_BE'
$previousEmail = [Environment]::GetEnvironmentVariable('BootstrapAdmin__Email', 'Process')
$previousPassword = [Environment]::GetEnvironmentVariable('BootstrapAdmin__Password', 'Process')
$securePassword = Read-Host 'Admin password (10+ characters, upper/lower case, number, symbol)' -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $env:BootstrapAdmin__Email = $Email
    $env:BootstrapAdmin__Password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    dotnet run --project $apiProject --launch-profile http -- --bootstrap-admin
    if ($LASTEXITCODE -ne 0) { throw 'Admin account was not created. Check the error above.' }
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    [Environment]::SetEnvironmentVariable('BootstrapAdmin__Email', $previousEmail, 'Process')
    [Environment]::SetEnvironmentVariable('BootstrapAdmin__Password', $previousPassword, 'Process')
    $securePassword.Dispose()
}
