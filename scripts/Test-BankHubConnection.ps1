param(
    [Parameter(Mandatory = $true)]
    [guid]$CompanyId
)

$ErrorActionPreference = 'Stop'

# Reuse the API window's credentials when present, or prompt in a fresh window.
# Clipboard input avoids legacy Windows PowerShell secure-prompt paste problems.
# Never print credentials, tokens, or provider response bodies.
if ([string]::IsNullOrWhiteSpace($env:BankHub__ClientId)) {
    $env:BankHub__ClientId = (Read-Host 'Nhap Client ID tu SePay Sandbox').Trim()
}
if ([string]::IsNullOrWhiteSpace($env:BankHub__ClientSecret)) {
    Read-Host 'Mo SePay, bam sao chep Client Secret, quay lai day nhan Enter. Khong dan khoa vao day' | Out-Null
    $bankDiagClipboard = Get-Clipboard -Raw
    if ([string]::IsNullOrWhiteSpace($bankDiagClipboard) -or $bankDiagClipboard.Trim().Length -lt 16 -or
        $bankDiagClipboard.Trim() -match '^[*\u2022\u25CF]+$' -or $bankDiagClipboard.Trim() -match '\s') {
        Write-Output 'BANK_DIAGNOSTIC: Clipboard does not contain a complete Client Secret. Copy it using the SePay copy button, then retry.'
        Remove-Variable bankDiagClipboard -ErrorAction SilentlyContinue
        return
    }
    $env:BankHub__ClientSecret = $bankDiagClipboard.Trim()
    Remove-Variable bankDiagClipboard -ErrorAction SilentlyContinue
}
if ([string]::IsNullOrWhiteSpace($env:BankHub__ClientId)) {
    Write-Output 'BANK_DIAGNOSTIC: Client ID is required.'
    return
}

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$bankDiagBase = 'https://bankhub-api-sandbox.sepay.vn/v1/'
$bankDiagStage = 'Authentication'

try {
    $bankDiagBasic = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(
        "$($env:BankHub__ClientId):$($env:BankHub__ClientSecret)"))
    $bankDiagToken = Invoke-RestMethod -Method Post -Uri ($bankDiagBase + 'token') `
        -Headers @{ Authorization = "Basic $bankDiagBasic" } `
        -ContentType 'application/x-www-form-urlencoded' -TimeoutSec 20
    if ([string]::IsNullOrWhiteSpace($bankDiagToken.access_token)) {
        Write-Output 'BANK_DIAGNOSTIC: Authentication response has no access token.'
        return
    }

    $bankDiagHeaders = @{ Authorization = "Bearer $($bankDiagToken.access_token)" }
    $bankDiagStage = 'Company'
    $bankDiagCompany = Invoke-RestMethod -Method Get -Uri ($bankDiagBase + 'company/' + $CompanyId) `
        -Headers $bankDiagHeaders -TimeoutSec 20

    $bankDiagStage = 'BankAccounts'
    $bankDiagAccounts = @()
    $bankDiagPage = 1
    do {
        $bankDiagResult = Invoke-RestMethod -Method Get `
            -Uri ($bankDiagBase + 'bank-account?company_xid=' + $CompanyId + '&per_page=50&page=' + $bankDiagPage) `
            -Headers $bankDiagHeaders -TimeoutSec 20
        if ($null -ne $bankDiagResult.data) { $bankDiagAccounts += @($bankDiagResult.data) }
        $bankDiagMore = [string]$bankDiagResult.meta.has_more
        $bankDiagPage++
    } while ($bankDiagMore -in @('True', 'true', '1') -and $bankDiagPage -le 100)

    Write-Output 'BANK_DIAGNOSTIC: Sandbox authentication OK'
    [pscustomobject]@{
        CompanyStatus = $bankDiagCompany.data.status
        CompanyActive = $bankDiagCompany.data.active
        CompanyMatches = ([string]$bankDiagCompany.data.xid -eq [string]$CompanyId)
        LinkedAccountCount = $bankDiagAccounts.Count
        MorePages = ($bankDiagMore -in @('True', 'true', '1'))
    } | Format-List | Out-String | Write-Output

    # Report state and ownership only. Exclude bank numbers, names, tokens and raw provider bodies.
    foreach ($bankDiagAccount in $bankDiagAccounts) {
        [pscustomobject]@{
            AccountCompanyMatches = ([string]$bankDiagAccount.company_xid -eq [string]$CompanyId)
            AccountActive = $bankDiagAccount.active
            BankApiConnected = $bankDiagAccount.bank_api_connected
        } | Format-List | Out-String | Write-Output
    }
} catch {
    if ($null -ne $_.Exception.Response) {
        Write-Output ("BANK_DIAGNOSTIC: Stage={0}; HTTP={1}" -f $bankDiagStage, [int]$_.Exception.Response.StatusCode)
    } else {
        Write-Output ("BANK_DIAGNOSTIC: Stage={0}; Request failed ({1})" -f $bankDiagStage, $_.Exception.GetType().Name)
    }
} finally {
    Remove-Variable bankDiagToken, bankDiagBasic, bankDiagHeaders -ErrorAction SilentlyContinue
}
