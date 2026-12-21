using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.WebUtilities;
using VYGO.Api.Features.Banking.Contracts;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Trade.Contracts;
using static VYGO.Api.Features.Banking.Services.BankHubPayload;

namespace VYGO.Api.Features.Banking.Services;

public sealed class SePayWebhookClient(HttpClient http, SePayWebhookSettings settings)
{
    public bool Authenticate(Guid sellerId, string header)
    {
        var seller = settings.ForSeller(sellerId);
        if (seller == null || !header.StartsWith("Apikey ", StringComparison.OrdinalIgnoreCase))
            return false;
        return CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(seller.WebhookApiKey)),
            SHA256.HashData(Encoding.UTF8.GetBytes(header[7..]))
        );
    }

    internal async Task<SellerBankAccount> AccountAsync(Guid sellerId, CancellationToken ct)
    {
        var seller = GetSeller(sellerId);
        var data = await GetAsync($"bank-accounts/{seller.AccountId:D}", seller, ct);
        var accountNumber = Text(data, "account_number");
        var bankBin = Text(data, "bank_bin");
        var holder = Text(data, "account_holder_name");
        var bank = Text(data, "bank_short_name");
        if (
            !Guid.TryParse(Text(data, "id"), out var accountId)
            || accountId != seller.AccountId
            || !IsTrue(data, "active")
            || IsTrue(data, "va_only")
            || !Regex.IsMatch(accountNumber, @"^[A-Za-z0-9]{1,19}$")
            || !Regex.IsMatch(bankBin, @"^[0-9]{6}$")
            || holder.Length is 0 or > 200
            || bank.Length is 0 or > 100
        )
            throw new TradeException("BANK_ACCOUNT_UNAVAILABLE", 409);
        return new()
        {
            SellerId = sellerId,
            BankAccountXid = seller.AccountXid,
            AccountNumber = accountNumber,
            AccountHolder = holder,
            BankBin = bankBin,
            BankName = bank,
            Status = "Active",
        };
    }

    public async Task<BankCredit> VerifyAsync(Guid sellerId, JsonElement payload, CancellationToken ct)
    {
        var seller = GetSeller(sellerId);
        var reference = Text(payload, "referenceCode");
        var accountNumber = Text(payload, "accountNumber");
        var date = Date(Text(payload, "transactionDate"));
        var localDate = date.ToOffset(TimeSpan.FromHours(7));
        var content = Text(payload, "content");
        if (!TryAmount(payload, "transferAmount", out var amount) || amount <= 0)
            throw new TradeException("BANK_PAYLOAD_INVALID", 400);

        // The webhook ID is numeric. API v2 identifies the underlying live bank transfer by UUID.
        var query = new Dictionary<string, string?>
        {
            ["bank_account_id"] = seller.AccountId.ToString("D"),
            ["transaction_date_from"] = localDate.AddSeconds(-1).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
            ["transaction_date_to"] = localDate.AddSeconds(1).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
            ["reference_number"] = reference.Length > 0 ? reference : null,
            ["transfer_type"] = "in",
            ["per_page"] = "100",
        };
        var data = await GetAsync(QueryHelpers.AddQueryString("transactions", query), seller, ct);
        var matches = data.EnumerateArray().Where(transaction =>
            Guid.TryParse(Text(transaction, "bank_account_id"), out var accountId)
            && accountId == seller.AccountId
            && Text(transaction, "account_number") == accountNumber
            && Text(transaction, "transfer_type") is "" or "in"
            && TryAmount(transaction, "amount_in", out var recordedAmount)
            && recordedAmount == amount
            && TryAmount(transaction, "amount_out", out var sentAmount)
            && sentAmount == 0
            && Text(transaction, "reference_number") == reference
            && Date(Text(transaction, "transaction_date")) == date
            && (reference.Length > 0 || Text(transaction, "transaction_content") == content)
        ).Take(2).ToArray();
        if (matches.Length != 1 || !Guid.TryParse(Text(matches[0], "id"), out var id) || id == Guid.Empty)
            throw new TradeException("SEPAY_TRANSACTION_UNVERIFIED", 503);

        var verifiedContent = Text(matches[0], "transaction_content");
        return new(
            id.ToString("D"), seller.AccountXid, accountNumber, "credit", amount, verifiedContent,
            ReadPaymentCode("", verifiedContent), date
        );
    }

    internal static bool TryAmount(JsonElement json, string key, out decimal value) =>
        decimal.TryParse(Text(json, key), NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out value)
        && value >= 0 && value <= 9999999999999999999m && value == decimal.Truncate(value);

    private static bool IsTrue(JsonElement json, string key) =>
        json.TryGetProperty(key, out var value) && (value.ValueKind == JsonValueKind.True || Flag(json, key));

    private SePayWebhookSeller GetSeller(Guid seller) => settings.ForSeller(seller)
        ?? throw new TradeException("BANK_ACCOUNT_UNAVAILABLE", 409);

    private async Task<JsonElement> GetAsync(string path, SePayWebhookSeller seller, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", seller.ApiToken);
        using var response = await http.SendAsync(request, ct);
        response.EnsureSuccessStatusCode();
        using var json = JsonDocument.Parse(await response.Content.ReadAsStreamAsync(ct));
        var root = json.RootElement;
        if (Text(root, "status") != "success" || !root.TryGetProperty("data", out var data))
            throw new TradeException("BANK_PROVIDER_UNAVAILABLE", 503);
        if (data.ValueKind == JsonValueKind.Array && root.TryGetProperty("meta", out var meta)
            && meta.TryGetProperty("pagination", out var pagination) && IsTrue(pagination, "has_more"))
            throw new TradeException("SEPAY_TRANSACTION_UNVERIFIED", 503);
        return data.Clone();
    }
}

internal sealed record SePayWebhookDelivery(Guid SellerId, JsonElement Payload);
