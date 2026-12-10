[CmdletBinding()]
param([switch]$Apply)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$apiRoot = Join-Path $root 'VYGO_BE/VYGO_BE'
$cacheRoot = [IO.Path]::GetFullPath((Join-Path $root '.local/catalog-price-media'))
$manifest = Get-Content (Join-Path $cacheRoot 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$settings = Get-Content (Join-Path $apiRoot 'appsettings.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$connectionString = $env:ConnectionStrings__ConnectionString
if (-not $connectionString) { $connectionString = $settings.ConnectionStrings.ConnectionString }
$storagePath = $env:Documents__StoragePath
if (-not $storagePath) { $storagePath = $settings.Documents.StoragePath }
if (-not $storagePath) { $storagePath = Join-Path $apiRoot 'private-documents' }
if (-not [IO.Path]::IsPathRooted($storagePath)) { $storagePath = Join-Path $apiRoot $storagePath }
$mediaRoot = [IO.Path]::GetFullPath((Join-Path $storagePath 'catalog-media'))
if (-not $mediaRoot.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Expected catalogue media storage inside the workspace.'
}
if ($manifest.products.Count -ne 57) { throw 'Expected a complete 57-product manifest.' }

function Query([string]$sql, [hashtable]$parameters = @{}) {
    $command = $connection.CreateCommand()
    $command.Transaction = $transaction
    $command.CommandText = $sql
    foreach ($key in $parameters.Keys) { [void]$command.Parameters.AddWithValue("@$key", $parameters[$key]) }
    try {
        $table = New-Object System.Data.DataTable
        $table.Load($command.ExecuteReader())
        return ,$table
    } finally { $command.Dispose() }
}

function Execute([string]$sql, [hashtable]$parameters) {
    $command = $connection.CreateCommand()
    $command.Transaction = $transaction
    $command.CommandText = $sql
    foreach ($key in $parameters.Keys) { [void]$command.Parameters.AddWithValue("@$key", $parameters[$key]) }
    try {
        if ($command.ExecuteNonQuery() -ne 1) { throw 'Expected exactly one row to change.' }
    } finally { $command.Dispose() }
}

$connection = New-Object System.Data.SqlClient.SqlConnection($connectionString)
$transaction = $null
$newFiles = [Collections.Generic.List[string]]::new()
$backups = [Collections.Generic.List[object]]::new()
$updates = 0
$images = 0
$committed = $false
try {
    $connection.Open()
    $transaction = $connection.BeginTransaction([System.Data.IsolationLevel]::Serializable)
    foreach ($item in $manifest.products) {
        if ($item.referencePrice -le 0 -or $item.currency -ne 'VND' -or $item.priceBasis -notin @('listed','estimated')) {
            throw 'Invalid reference price or provenance.'
        }
        # replaceText = [from, to] corrects a name/packaging detail; the corrected name also matches on re-runs.
        $replace = @($item.replaceText)
        $fixedName = if ($replace.Count -eq 2) { $item.name.Replace($replace[0], $replace[1]) } else { $item.name }
        $rows = Query @'
SELECT p.Id,p.NameVi,p.NameEn,p.DescriptionVi,p.DescriptionEn,p.Packaging,p.SearchText,p.Unit,p.ReferencePrice,p.Currency,p.ImageId,p.ContentJson,s.OwnerUserId,s.StorefrontJson
FROM Products p WITH (UPDLOCK) JOIN SellerProfiles s ON s.Id=p.SellerProfileId
WHERE s.DisplayName=@seller AND (p.NameVi=@name OR p.NameVi=@fixed)
'@ @{ seller=$item.sellerName; name=$item.name; fixed=$fixedName }
        if ($rows.Rows.Count -ne 1) { throw "Product identity mismatch: $($item.name)" }
        $product = $rows.Rows[0]
        $storefront = $product.StorefrontJson | ConvertFrom-Json
        if ($storefront.TaxId -ne $item.taxId -or $product.Unit -notin @($item.expectedUnit,$item.unit)) {
            throw "Seller identity or sales unit mismatch: $($item.name)"
        }
        $sourcePath = $null
        if ($item.imagePath) {
            $sourcePath = [IO.Path]::GetFullPath((Join-Path $root $item.imagePath))
            if (-not $sourcePath.StartsWith($cacheRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
                throw 'Unexpected source media path.'
            }
            if ((Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash -ne $item.imageSha256) {
                throw "Media hash mismatch: $($item.name)"
            }
        }
        $content = $product.ContentJson | ConvertFrom-Json
        $beforeContent = $content | ConvertTo-Json -Depth 40 -Compress
        $specifications = @($content.Specifications)
        foreach ($specification in @($item.priceSpecifications)) {
            $existing = @($specifications | Where-Object NameVi -eq $specification.NameVi)
            if ($existing.Count -gt 1) { throw 'Ambiguous price specification.' }
            if ($existing.Count -eq 1) {
                foreach ($property in $specification.PSObject.Properties) {
                    $existing[0] | Add-Member -NotePropertyName $property.Name -NotePropertyValue $property.Value -Force
                }
            } else { $specifications += $specification }
        }
        if ($specifications.Count -gt 20) { throw 'Product specification limit exceeded.' }
        $content.Specifications = $specifications
        $json = $content | ConvertTo-Json -Depth 40 -Compress
        $imageId = $product.ImageId
        $needsImage = $imageId -is [DBNull]
        if ($needsImage -and -not $sourcePath) { throw "Missing product photo: $($item.name)" }
        if (-not $needsImage -and -not [IO.File]::Exists((Join-Path $mediaRoot ($imageId.ToString('N')+'.jpg')))) {
            throw "Existing photo file is missing: $($item.name)"
        }
        $text = [ordered]@{ NameVi=$product.NameVi; NameEn=$product.NameEn; DescriptionVi=$product.DescriptionVi; DescriptionEn=$product.DescriptionEn; Packaging=$product.Packaging; SearchText=$product.SearchText }
        foreach ($key in @($text.Keys)) { if ($text[$key] -is [DBNull]) { $text[$key] = $null } }
        if ($item.packaging) { $text.Packaging = $item.packaging }
        if ($replace.Count -eq 2) {
            foreach ($key in @($text.Keys)) {
                if ($text[$key]) { $text[$key] = $text[$key].Replace($replace[0], $replace[1]).Replace($replace[0].ToUpperInvariant(), $replace[1].ToUpperInvariant()) }
            }
        }
        $textChanged = ($text.NameVi -cne $product.NameVi) -or ($text.NameEn -cne $product.NameEn) -or ($text.DescriptionVi -cne $product.DescriptionVi) -or ($text.DescriptionEn -cne $product.DescriptionEn) -or ($text.Packaging -cne $product.Packaging) -or ($text.SearchText -cne $product.SearchText)
        if ($needsImage -or $textChanged -or $product.ReferencePrice -ne $item.referencePrice -or $product.Unit -ne $item.unit -or $product.Currency -ne $item.currency -or $json -cne $beforeContent) {
            $backups.Add([pscustomobject]@{ id=$product.Id; name=$product.NameVi; nameEn=$product.NameEn; descriptionVi=$product.DescriptionVi; descriptionEn=$product.DescriptionEn; packaging=$product.Packaging; searchText=$product.SearchText; unit=$product.Unit; referencePrice=$product.ReferencePrice; currency=$product.Currency; imageId=$product.ImageId; contentJson=$product.ContentJson })
            if ($needsImage) {
                $imageId = [Guid]::NewGuid()
                if ($Apply) {
                    [void][IO.Directory]::CreateDirectory($mediaRoot)
                    $destination = Join-Path $mediaRoot ($imageId.ToString('N')+'.jpg')
                    [IO.File]::Copy($sourcePath, $destination, $false)
                    $newFiles.Add($destination)
                    Execute 'INSERT INTO ProductImages (Id,OwnerId,Size,CreatedAt) VALUES (@id,@owner,@size,SYSDATETIMEOFFSET())' @{ id=$imageId; owner=$product.OwnerUserId; size=[long](Get-Item -LiteralPath $sourcePath).Length }
                }
                $images++
            }
            if ($Apply) {
                $values = @{ id=$product.Id; price=[decimal]$item.referencePrice; currency=$item.currency; unit=$item.unit; image=$imageId; json=$json }
                foreach ($key in $text.Keys) { $values[$key] = if ($null -eq $text[$key]) { [DBNull]::Value } else { $text[$key] } }
                Execute 'UPDATE Products SET ReferencePrice=@price,Currency=@currency,Unit=@unit,ImageId=@image,ContentJson=@json,NameVi=@NameVi,NameEn=@NameEn,DescriptionVi=@DescriptionVi,DescriptionEn=@DescriptionEn,Packaging=@Packaging,SearchText=@SearchText,UpdatedAt=SYSDATETIMEOFFSET() WHERE Id=@id' $values
            }
            $updates++
        }
    }
    $backupPath = $null
    if ($Apply) {
        if ($updates -gt 0) {
            $backupPath = Join-Path $cacheRoot ("before-{0}.json" -f [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff'))
            [pscustomobject]@{ products=$backups.ToArray(); addedFiles=$newFiles.ToArray(); mediaRoot=$mediaRoot } | ConvertTo-Json -Depth 50 | Set-Content $backupPath -Encoding UTF8
        }
        $transaction.Commit()
        $committed = $true
    } else { $transaction.Rollback() }
    [pscustomobject]@{ Applied=[bool]$Apply; ProductsUpdated=$updates; ImagesAdded=$images; Backup=$backupPath }
} catch {
    if ($transaction -and $transaction.Connection) { $transaction.Rollback() }
    throw
} finally {
    if (-not $committed) {
        # Only unique new files created by this invocation can be removed.
        foreach ($path in $newFiles) { [IO.File]::Delete($path) }
    }
    if ($transaction) { $transaction.Dispose() }
    $connection.Dispose()
}
