[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$bankSandboxProject = Join-Path $PSScriptRoot '../VYGO_BE/VYGO_BE'
$bankSandboxSecretsPath = Join-Path $env:APPDATA 'Microsoft/UserSecrets/vygo-api-local-development/secrets.json'
$bankSandboxSecrets = if (Test-Path -LiteralPath $bankSandboxSecretsPath) {
    Get-Content -LiteralPath $bankSandboxSecretsPath -Raw | ConvertFrom-Json
} else { $null }

# In this sandbox launcher, saved secrets replace stale values left in this terminal.
# Never recover a secret from `sepay bankhub ipn get`: that command returns a display mask.
$bankSandboxValues = @{}
foreach ($bankSandboxName in @('ClientId', 'ClientSecret', 'IpnApiKey', 'EventSecretKey', 'CompletionRedirectUri')) {
    $bankSandboxValue = if ($null -ne $bankSandboxSecrets) { $bankSandboxSecrets.('BankHub:' + $bankSandboxName) }
    if ([string]::IsNullOrWhiteSpace($bankSandboxValue) -and $null -ne $bankSandboxSecrets.BankHub) {
        $bankSandboxValue = $bankSandboxSecrets.BankHub.$bankSandboxName
    }
    if ([string]::IsNullOrWhiteSpace($bankSandboxValue)) {
        $bankSandboxValue = [Environment]::GetEnvironmentVariable('BankHub__' + $bankSandboxName, 'Process')
    }
    if ([string]::IsNullOrWhiteSpace($bankSandboxValue)) {
        throw "Configure BankHub:$bankSandboxName in user-secrets, or run this script in the terminal that already has the backend's BankHub environment variables."
    }
    if ($bankSandboxName -ne 'CompletionRedirectUri' -and $bankSandboxValue -match '\*{2,}|\u2022{2,}|\u25cf{2,}|(?i)^\[REDACTED\]$') {
        throw "BankHub:$bankSandboxName is a display mask. Supply the original secret."
    }
    $bankSandboxValues[$bankSandboxName] = [string]$bankSandboxValue
}

foreach ($bankSandboxName in $bankSandboxValues.Keys) {
    [Environment]::SetEnvironmentVariable('BankHub__' + $bankSandboxName, $bankSandboxValues[$bankSandboxName], 'Process')
}
$env:BankHub__Enabled = 'true'
$env:BankHub__BaseUrl = 'https://bankhub-api-sandbox.sepay.vn/v1/'
Write-Output 'Starting VYGO with Bank Hub sandbox. Saved user-secrets take precedence over stale terminal BankHub values.'
& dotnet run --project $bankSandboxProject --launch-profile http
if ($LASTEXITCODE -ne 0) { throw "Backend exited with code $LASTEXITCODE." }
