param(
    [Parameter(Mandatory = $true)]
    [string]$Recipient,
    [Guid]$RequestId = [Guid]::NewGuid()
)

$ErrorActionPreference = 'Stop'

try {
    $address = [System.Net.Mail.MailAddress]::new($Recipient)
    if ($address.Address -ne $Recipient.Trim() -or $Recipient -match '[\r\n]') { throw 'Invalid recipient' }
} catch {
    throw 'Enter one valid email address, using the address registered with your Resend account.'
}

# Read only the needed secret; never print or pass the API key as a command-line argument.
$secretFile = Join-Path $env:APPDATA 'Microsoft\UserSecrets\vygo-api-local-development\secrets.json'
$localSettings = if (Test-Path -LiteralPath $secretFile) { Get-Content -LiteralPath $secretFile -Raw | ConvertFrom-Json } else { $null }
$emailApiKey = $env:ProductEmail__ApiKey
if ([string]::IsNullOrWhiteSpace($emailApiKey) -and $null -ne $localSettings) { $emailApiKey = $localSettings.'ProductEmail:ApiKey' }
if ([string]::IsNullOrWhiteSpace($emailApiKey)) { throw 'Configure ProductEmail:ApiKey in backend user-secrets before running this command.' }

$siteUrl = 'http://localhost:5174'
$apiUrl = 'http://localhost:5278'
if ($null -ne $localSettings) {
    if ($localSettings.'ProductEmail:WebsiteUrl') { $siteUrl = $localSettings.'ProductEmail:WebsiteUrl'.TrimEnd('/') }
    if ($localSettings.'ProductEmail:PublicApiUrl') { $apiUrl = $localSettings.'ProductEmail:PublicApiUrl'.TrimEnd('/') }
}

$html = @"
<!doctype html><html lang="vi"><meta charset="utf-8"><body>
<h1>VYGO - Email thử từ máy local</h1>
<p>Bạn nhận được email này vì đã yêu cầu kiểm tra kết nối gửi email của VYGO.</p>
<p>Đây là email kiểm tra, không phải thông báo có sản phẩm mới.</p>
<p><a href="$([System.Net.WebUtility]::HtmlEncode($siteUrl))/products">Mở danh sách nông sản trên máy local</a></p>
<p>Liên kết localhost chỉ mở được trên máy đang chạy VYGO.</p>
<p>Email thử này không đăng ký nhận bản tin và không thay đổi lựa chọn nhận email của Buyer.</p>
</body></html>
"@
$payload = @{
    from = 'VYGO <onboarding@resend.dev>'
    to = @($address.Address)
    subject = 'VYGO - Kiem tra gui email tu localhost'
    html = $html
    text = "Email thu VYGO tu localhost. Khong phai thong bao san pham moi. Mo website tren may local: $siteUrl/products . Backend: $apiUrl . Email nay khong dang ky nhan ban tin."
} | ConvertTo-Json -Depth 4 -Compress
$headers = @{ Authorization = "Bearer $emailApiKey"; 'Idempotency-Key' = "vygo-local-email-test/$($RequestId.ToString('N'))" }

try {
    $result = Invoke-RestMethod -Uri 'https://api.resend.com/emails' -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($payload)) -TimeoutSec 20
    if (-not $result.id) { throw 'Provider did not return an email ID.' }
    Write-Output "Resend accepted the test email. Email ID: $($result.id)"
    Write-Output 'Check the registered inbox and Spam folder. Provider acceptance does not confirm inbox delivery.'
} catch {
    $status = if ($null -ne $_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
    if ($status -eq 403) {
        throw 'Resend rejected this test (HTTP 403). Use the email registered with Resend; check that the API key permits sending. No domain verification is needed for the supported test sender.'
    }
    throw "The test email was not confirmed (HTTP $status). Retry with the same -RequestId $RequestId to avoid duplicate sends."
} finally {
    $emailApiKey = $null
    $headers = $null
    $localSettings = $null
}
