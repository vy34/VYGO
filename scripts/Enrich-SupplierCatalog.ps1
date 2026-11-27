[CmdletBinding()]
param([switch]$Apply, [string]$DataPath)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $DataPath) { $DataPath = Join-Path $root 'VYGO_BE/VYGO_BE/Data/supplier-enrichment.json' }
$data = Get-Content -LiteralPath $DataPath -Raw -Encoding UTF8 | ConvertFrom-Json
$settings = Get-Content (Join-Path $root 'VYGO_BE/VYGO_BE/appsettings.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$connectionString = $env:ConnectionStrings__ConnectionString
if (-not $connectionString) { $connectionString = $settings.ConnectionStrings.ConnectionString }

function Read-Rows([string]$sql) {
    $command = $connection.CreateCommand()
    $command.Transaction = $transaction
    $command.CommandText = $sql
    $table = New-Object System.Data.DataTable
    try { $table.Load($command.ExecuteReader()) } finally { $command.Dispose() }
    return ,$table
}

function Update-Row([string]$sql, [hashtable]$values) {
    $command = $connection.CreateCommand()
    $command.Transaction = $transaction
    $command.CommandText = $sql
    foreach ($key in $values.Keys) {
        $value = $values[$key]
        if ($null -eq $value -or $value -is [DBNull]) { $value = [DBNull]::Value }
        [void]$command.Parameters.AddWithValue("@$key", $value)
    }
    try {
        if ($command.ExecuteNonQuery() -ne 1) { throw 'Expected exactly one updated row.' }
    } finally { $command.Dispose() }
}

# JSON properties are matched without regard to casing, including older imported data.
# Existing text, media, certificates, declarations and unknown properties survive.
function Merge-Missing($target, $source) {
    foreach ($property in $source.PSObject.Properties) {
        $current = $target.PSObject.Properties[$property.Name]
        if ($null -eq $current) {
            $target | Add-Member -NotePropertyName $property.Name -NotePropertyValue $property.Value
        } elseif ($property.Value -is [pscustomobject] -and $current.Value -is [pscustomobject]) {
            Merge-Missing $current.Value $property.Value
        } elseif ($null -eq $current.Value -or ($current.Value -is [string] -and [string]::IsNullOrWhiteSpace($current.Value))) {
            $current.Value = $property.Value
        } elseif ($property.Name -eq 'specifications') {
            $names = @($current.Value | ForEach-Object { $_.NameVi.Trim() })
            $additions = @($property.Value | Where-Object { $_.NameVi.Trim() -notin $names })
            $current.Value = @($current.Value) + @($additions | Select-Object -First ([Math]::Max(0, 20 - @($current.Value).Count)))
        } elseif ($current.Value -is [array] -and $current.Value.Count -eq 0) {
            $current.Value = $property.Value
        }
    }
}

# CatalogService reads ProductContent with case-sensitive System.Text.Json defaults.
function Convert-ProductKeys($value) {
    if ($value -is [pscustomobject]) {
        $result = [ordered]@{}
        foreach ($property in $value.PSObject.Properties) {
            $name = $property.Name.Substring(0, 1).ToUpperInvariant() + $property.Name.Substring(1)
            $result[$name] = Convert-ProductKeys $property.Value
        }
        return [pscustomobject]$result
    }
    if ($value -is [array]) {
        return ,@($value | ForEach-Object { Convert-ProductKeys $_ })
    }
    return $value
}

$connection = New-Object System.Data.SqlClient.SqlConnection($connectionString)
$transaction = $null
try {
    $connection.Open()
    # Hold locks until commit so seller edits cannot be silently overwritten.
    $transaction = $connection.BeginTransaction([System.Data.IsolationLevel]::Serializable)
    $sellers = Read-Rows 'SELECT Id, DisplayName, DescriptionVi, DescriptionEn, StorefrontJson FROM SellerProfiles WITH (UPDLOCK)'
    $products = Read-Rows 'SELECT Id, SellerProfileId, NameVi, DescriptionVi, DescriptionEn, Packaging, ContentJson FROM Products WITH (UPDLOCK)'
    $backups = [Collections.Generic.List[object]]::new()
    $sellerCount = 0
    $productCount = 0
    foreach ($entry in $data.sellers) {
        $matches = @($sellers.Rows | Where-Object { $_.DisplayName -eq $entry.name })
        if ($matches.Count -ne 1) { throw "Expected one seller: $($entry.name)" }
        $seller = $matches[0]
        $storefront = $seller.StorefrontJson | ConvertFrom-Json
        if ($storefront.TaxId -ne $entry.taxId) { throw "Tax identity mismatch: $($entry.name)" }
        $beforeStore = $storefront | ConvertTo-Json -Depth 40 -Compress
        Merge-Missing $storefront $entry.storefront
        $afterStore = $storefront | ConvertTo-Json -Depth 40 -Compress
        $vi = $seller.DescriptionVi
        if ($entry.descriptionVi -and ([string]::IsNullOrWhiteSpace($vi) -or $vi -ceq $entry.previousDescriptionVi)) { $vi = $entry.descriptionVi }
        $english = $seller.DescriptionEn
        if ($english -is [DBNull] -or [string]::IsNullOrWhiteSpace($english)) { $english = $entry.descriptionEn }
        if ($beforeStore -cne $afterStore -or $vi -cne $seller.DescriptionVi -or $english -cne $seller.DescriptionEn) {
            $backups.Add([pscustomobject]@{ table = 'SellerProfiles'; id = $seller.Id; descriptionVi = $seller.DescriptionVi; descriptionEn = $seller.DescriptionEn; json = $seller.StorefrontJson })
            Update-Row 'UPDATE SellerProfiles SET StorefrontJson=@json,DescriptionVi=@vi,DescriptionEn=@english,UpdatedAt=SYSDATETIMEOFFSET() WHERE Id=@id' @{ id=$seller.Id; json=$afterStore; vi=$vi; english=$english }
            $sellerCount++
        }
        foreach ($item in $entry.products) {
            $matches = @($products.Rows | Where-Object { $_.SellerProfileId -eq $seller.Id -and $_.NameVi -eq $item.name })
            if ($matches.Count -ne 1) { throw "Expected one product for seller: $($item.name)" }
            $product = $matches[0]
            $content = $product.ContentJson | ConvertFrom-Json
            $beforeContent = $content | ConvertTo-Json -Depth 40 -Compress
            $content = Convert-ProductKeys $content
            Merge-Missing $content (Convert-ProductKeys $data.productDefaults)
            Merge-Missing $content (Convert-ProductKeys $item.content)
            $afterContent = $content | ConvertTo-Json -Depth 40 -Compress
            $vi = $product.DescriptionVi
            if ([string]::IsNullOrWhiteSpace($vi) -or ($item.previousDescriptionVi -and $vi -eq $item.previousDescriptionVi)) { $vi = $item.descriptionVi }
            $en = $product.DescriptionEn
            if ($en -is [DBNull] -or [string]::IsNullOrWhiteSpace($en)) { $en = $item.descriptionEn }
            $packaging = $product.Packaging
            if ($item.packaging -and ([string]::IsNullOrWhiteSpace($packaging) -or $packaging -ceq $item.previousPackaging)) { $packaging = $item.packaging }
            if ($beforeContent -cne $afterContent -or $vi -cne $product.DescriptionVi -or $en -cne $product.DescriptionEn -or $packaging -cne $product.Packaging) {
                $backups.Add([pscustomobject]@{ table='Products'; id=$product.Id; descriptionVi=$product.DescriptionVi; descriptionEn=$product.DescriptionEn; packaging=$product.Packaging; json=$product.ContentJson })
                Update-Row 'UPDATE Products SET ContentJson=@json,DescriptionVi=@vi,DescriptionEn=@en,Packaging=@packaging,UpdatedAt=SYSDATETIMEOFFSET() WHERE Id=@id' @{ id=$product.Id; json=$afterContent; vi=$vi; en=$en; packaging=$packaging }
                $productCount++
            }
        }
    }
    if ($Apply) {
        if ($backups.Count -gt 0) {
            $backupDirectory = Join-Path $root '.local/supplier-enrichment'
            [void][IO.Directory]::CreateDirectory($backupDirectory)
            $backupPath = Join-Path $backupDirectory ("before-{0}.json" -f [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff'))
            $backups | ConvertTo-Json -Depth 50 | Set-Content $backupPath -Encoding UTF8
        }
        $transaction.Commit()
    } else { $transaction.Rollback() }
    [pscustomobject]@{ Applied=[bool]$Apply; SellersUpdated=$sellerCount; ProductsUpdated=$productCount; Backup=$backupPath }
} catch {
    if ($transaction -and $transaction.Connection) { $transaction.Rollback() }
    throw
} finally {
    if ($transaction) { $transaction.Dispose() }
    $connection.Dispose()
}
