using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using VYGO.Api.Features.Onboarding.Contracts;

namespace VYGO.Api.Features.Onboarding.Services;

// Uses the same public search as the official information portal. No login or CAPTCHA bypass.
public sealed class NationalBusinessRegistryLookup : IBusinessRegistryLookup
{
    public async Task<BusinessRegistryResult> FindAsync(string taxId, CancellationToken ct, string? companyName = null)
    {
        if (!Regex.IsMatch(taxId, @"^\d{10}(?:-?\d{3})?$"))
            return new("NoTaxId");
        var source =
            "https://dichvuthongtin.dkkd.gov.vn/inf/default.aspx?search="
            + Uri.EscapeDataString(taxId)
            + "&customsearch=1";
        using var handler = new HttpClientHandler
        {
            CookieContainer = new CookieContainer(),
            MaxAutomaticRedirections = 5,
        };
        using var http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(12) };
        try
        {
            var html = await http.GetStringAsync(source, ct);
            var input = Regex.Match(html, "<input[^>]*id=\"ctl00_hdParameter\"[^>]*>", RegexOptions.IgnoreCase).Value;
            var token = WebUtility.HtmlDecode(Regex.Match(input, "value=\"([^\"]+)\"").Groups[1].Value);
            if (string.IsNullOrWhiteSpace(token))
                return new("LookupUnavailable");
            var searches = new List<string> { taxId };
            if (!string.IsNullOrWhiteSpace(companyName))
            {
                var keyword = Regex
                    .Replace(
                        companyName,
                        @"^CÔNG TY\s+(?:TNHH\s+|CP\s+|CỔ PHẦN\s+|TRÁCH NHIỆM HỮU HẠN\s+)?",
                        "",
                        RegexOptions.IgnoreCase
                    )
                    .Trim();
                if (keyword.Length is >= 2 and <= 200)
                    searches.Add(keyword);
            }
            foreach (var search in searches)
            {
                using var response = await http.PostAsJsonAsync(
                    "https://dichvuthongtin.dkkd.gov.vn/inf/Public/Srv.aspx/GetSearch",
                    new { searchField = search, h = token },
                    ct
                );
                if (!response.IsSuccessStatusCode)
                    return new("LookupUnavailable");
                using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
                if (!json.RootElement.TryGetProperty("d", out var rows) || rows.ValueKind != JsonValueKind.Array)
                    return new("LookupUnavailable");
                foreach (var row in rows.EnumerateArray())
                {
                    string Value(string key) =>
                        row.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String
                            ? value.GetString()!.Trim()
                            : "";
                    var code = Value("Enterprise_Gdt_Code");
                    if (code.Replace("-", "") != taxId.Replace("-", ""))
                        continue;
                    var name = Value("Name");
                    var address = Value("Ho_Address");
                    if (name == "" || address == "")
                        return new("LookupUnavailable");
                    return new("Found", new(code, name, address, source));
                }
            }
            return new("NotFound");
        }
        catch (HttpRequestException)
        {
            return new("LookupUnavailable");
        }
        catch (JsonException)
        {
            return new("LookupUnavailable");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return new("LookupUnavailable");
        }
    }
}
