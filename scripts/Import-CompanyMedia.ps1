[CmdletBinding()]
param([switch]$Apply)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$cache = Join-Path $root '.local/company-media'
$data = Get-Content (Join-Path $cache 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$settings = Get-Content (Join-Path $root 'VYGO_BE/VYGO_BE/appsettings.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$connectionString = $env:ConnectionStrings__ConnectionString
if (-not $connectionString) { $connectionString = $settings.ConnectionStrings.ConnectionString }

function Assert-Photo([string]$value, [string]$hash) {
    $prefix = 'data:image/jpeg;base64,'
    if (-not $value.StartsWith($prefix) -or $value.Length -gt 500000) { throw 'Invalid company image.' }
    $bytes = [Convert]::FromBase64String($value.Substring($prefix.Length))
    if ($bytes.Length -lt 100 -or $bytes[0] -ne 255 -or $bytes[1] -ne 216) { throw 'Expected a decoded JPEG.' }
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $actual = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant() } finally { $sha.Dispose() }
    if ($actual -ne $hash) { throw 'Company image hash mismatch.' }
}

$connection = New-Object System.Data.SqlClient.SqlConnection($connectionString)
$transaction = $null
$backup = [Collections.Generic.List[object]]::new()
$logos = 0
$covers = 0
try {
    $connection.Open()
    $transaction = $connection.BeginTransaction([System.Data.IsolationLevel]::Serializable)
    foreach ($company in $data.companies) {
        Assert-Photo $company.avatarDataUrl $company.logoSha256
        Assert-Photo $company.coverDataUrl $company.coverSha256
        $command = $connection.CreateCommand()
        $command.Transaction = $transaction
        $command.CommandText = 'SELECT Id,AvatarDataUrl,StorefrontJson FROM SellerProfiles WITH (UPDLOCK) WHERE DisplayName=@name'
        [void]$command.Parameters.AddWithValue('@name', $company.name)
        $table = New-Object System.Data.DataTable
        try { $table.Load($command.ExecuteReader()) } finally { $command.Dispose() }
        if ($table.Rows.Count -ne 1) { throw "Expected one company: $($company.name)" }
        $profile = $table.Rows[0]
        $storefront = $profile.StorefrontJson | ConvertFrom-Json
        if ($storefront.TaxId -ne $company.taxId) { throw "Company tax identity mismatch: $($company.name)" }
        $avatar = $profile.AvatarDataUrl
        $json = $profile.StorefrontJson
        $changed = $false
        if ($avatar -is [DBNull] -or [string]::IsNullOrWhiteSpace($avatar)) {
            $avatar = $company.avatarDataUrl
            $logos++
            $changed = $true
        }
        if ([string]::IsNullOrWhiteSpace($storefront.CoverDataUrl)) {
            $storefront | Add-Member -NotePropertyName 'CoverDataUrl' -NotePropertyValue $company.coverDataUrl -Force
            $json = $storefront | ConvertTo-Json -Depth 40 -Compress
            $covers++
            $changed = $true
        }
        if ($changed) {
            $backup.Add([pscustomobject]@{ id=$profile.Id; name=$company.name; avatarDataUrl=$profile.AvatarDataUrl; storefrontJson=$profile.StorefrontJson })
            if ($Apply) {
                $command = $connection.CreateCommand()
                $command.Transaction = $transaction
                $command.CommandText = 'UPDATE SellerProfiles SET AvatarDataUrl=@avatar,StorefrontJson=@json,UpdatedAt=SYSDATETIMEOFFSET() WHERE Id=@id'
                [void]$command.Parameters.AddWithValue('@avatar', $avatar)
                [void]$command.Parameters.AddWithValue('@json', $json)
                [void]$command.Parameters.AddWithValue('@id', $profile.Id)
                try { if ($command.ExecuteNonQuery() -ne 1) { throw 'Expected one company update.' } } finally { $command.Dispose() }
            }
        }
    }
    $backupPath = $null
    if ($Apply) {
        if ($backup.Count -gt 0) {
            $backupPath = Join-Path $cache ("before-{0}.json" -f [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff'))
            $backup.ToArray() | ConvertTo-Json -Depth 50 | Set-Content $backupPath -Encoding UTF8
        }
        $transaction.Commit()
    } else { $transaction.Rollback() }
    [pscustomobject]@{ Applied=[bool]$Apply; CompaniesUpdated=$backup.Count; LogosAdded=$logos; CoversAdded=$covers; Backup=$backupPath }
} catch {
    if ($transaction -and $transaction.Connection) { $transaction.Rollback() }
    throw
} finally {
    if ($transaction) { $transaction.Dispose() }
    $connection.Dispose()
}
