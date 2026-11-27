using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using VYGO.Api.Features.Banking.Contracts;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Banking.Services;

public sealed class SePayBankHubClient(HttpClient http, IConfiguration config) : IBankHubClient
{
    private string? token;

    private string Setting(string key) => config["BankHub:" + key] ?? "";

    private async Task<string> Token(CancellationToken ct)
    {
        if (token != null)
            return token;
        using var request = new HttpRequestMessage(HttpMethod.Post, "token");
        request.Headers.Authorization = new AuthenticationHeaderValue(
            "Basic",
            Convert.ToBase64String(Encoding.UTF8.GetBytes(Setting("ClientId") + ":" + Setting("ClientSecret")))
        );
        request.Content = new FormUrlEncodedContent([]);
        using var response = await http.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
            throw new TradeException("BANK_PROVIDER_UNAVAILABLE", 503);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        token = BankHubPayload.Text(json, "access_token");
        if (token.Length == 0)
            throw new TradeException("BANK_PROVIDER_UNAVAILABLE", 503);
        return token;
    }

    private async Task<JsonElement> Send(HttpMethod method, string path, object? body, CancellationToken ct)
    {
        for (var attempt = 0; attempt < 2; attempt++)
        {
            using var request = new HttpRequestMessage(method, path);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await Token(ct));
            if (body != null)
                request.Content = JsonContent.Create(body);
            using var response = await http.SendAsync(request, ct);
            if (response.StatusCode == HttpStatusCode.Unauthorized && attempt == 0)
            {
                token = null;
                continue;
            }
            // Never return provider bodies, which may contain tokens or bank credentials.
            if (!response.IsSuccessStatusCode)
                throw new TradeException("BANK_PROVIDER_UNAVAILABLE", 503);
            return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        }
        throw new TradeException("BANK_PROVIDER_UNAVAILABLE", 503);
    }

    private async Task<IReadOnlyList<JsonElement>> Pages(string path, CancellationToken ct)
    {
        var result = new List<JsonElement>();
        for (var page = 1; page <= 10000; page++)
        {
            var json = await Send(HttpMethod.Get, path + $"&per_page=50&page={page}", null, ct);
            if (!json.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Array)
                throw new TradeException("BANK_PROVIDER_UNAVAILABLE", 503);
            result.AddRange(data.EnumerateArray());
            if (!json.TryGetProperty("meta", out var meta) || !meta.TryGetProperty("has_more", out var more))
                throw new TradeException("BANK_PROVIDER_UNAVAILABLE", 503);
            if (more.ValueKind == JsonValueKind.False || more.ToString() == "0")
                return result;
        }
        throw new TradeException("BANK_PROVIDER_PAGE_LIMIT", 503);
    }

    public async Task<string> EnsureCompanyAsync(Guid seller, CancellationToken ct)
    {
        // Stable name lets a retry recover a company created before a local process crash.
        var name = "VYGO " + seller.ToString("N");
        var existing = (await Pages("company?q=" + Uri.EscapeDataString(name), ct))
            .Where(x => BankHubPayload.Text(x, "full_name") == name)
            .ToArray();
        if (existing.Length > 1)
            throw new TradeException("BANK_COMPANY_REVIEW_REQUIRED", 409);
        if (existing.Length == 1)
            return BankHubPayload.Text(existing[0], "xid");
        var created = await Send(HttpMethod.Post, "company/create", new { full_name = name, status = "Active" }, ct);
        return BankHubPayload.Text(created.GetProperty("data"), "xid");
    }

    public async Task<BankLinkResponseData> LinkAsync(
        string company,
        string purpose,
        string? account,
        CancellationToken ct,
        bool platform = false
    )
    {
        var redirect = platform
            ? new Uri(new Uri(Setting("CompletionRedirectUri")), "/admin/commissions?tab=bank").AbsoluteUri
            : Setting("CompletionRedirectUri");
        var json = await Send(
            HttpMethod.Post,
            "link-token/create",
            new
            {
                company_xid = company,
                purpose,
                bank_account_xid = account,
                completion_redirect_uri = redirect,
                is_mobile_app = 0,
                language = "vi",
            },
            ct
        );
        var url = BankHubPayload.Text(json, "hosted_link_url");
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != "https")
            throw new TradeException("BANK_PROVIDER_UNAVAILABLE", 503);
        return new(BankHubPayload.Text(json, "xid"), url, BankHubPayload.Date(BankHubPayload.Text(json, "expires_at")));
    }

    public async Task<IReadOnlyList<JsonElement>> AccountsAsync(string company, CancellationToken ct)
    {
        var details = await Send(HttpMethod.Get, "company/" + Uri.EscapeDataString(company), null, ct);
        var data = details.GetProperty("data");
        if (BankHubPayload.Text(data, "xid") != company)
            throw new TradeException("BANK_COMPANY_REVIEW_REQUIRED", 409);
        // Bank Hub sandbox can omit the company-level active flag even for an Active company.
        // Honor an explicit inactive flag; account-level active/connection checks still run during sync.
        var active = BankHubPayload.Text(data, "active");
        if (
            BankHubPayload.Text(data, "status") != "Active"
            || active.Length > 0 && !BankHubPayload.Flag(data, "active")
        )
            return [];
        return await Pages("bank-account?company_xid=" + Uri.EscapeDataString(company), ct);
    }

    public Task<IReadOnlyList<JsonElement>> TransactionsAsync(
        string company,
        DateTimeOffset from,
        DateTimeOffset through,
        CancellationToken ct
    ) =>
        Pages(
            $"transaction?company_xid={Uri.EscapeDataString(company)}&start_transaction_date={from.ToOffset(TimeSpan.FromHours(7)):yyyy-MM-dd}&end_transaction_date={through.ToOffset(TimeSpan.FromHours(7)):yyyy-MM-dd}",
            ct
        );
}
