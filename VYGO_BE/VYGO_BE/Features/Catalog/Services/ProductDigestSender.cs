using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using VYGO.Api.Features.Catalog.Contracts;

namespace VYGO.Api.Features.Catalog.Services;

public sealed class ResendProductDigestSender(HttpClient client, IConfiguration configuration) : IProductDigestSender
{
    public async Task<string> SendAsync(Guid digestId, string payload, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", configuration["ProductEmail:ApiKey"]);
        request.Headers.Add("Idempotency-Key", $"vygo-product-digest/{digestId:N}");
        request.Content = new StringContent(payload, Encoding.UTF8, "application/json");
        using var response = await client.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
        {
            var status = (int)response.StatusCode;
            // Do not store response bodies: provider errors may contain addresses or API details.
            throw new ProductEmailSendException(
                $"PROVIDER_HTTP_{status}",
                status is 408 or 429 || status >= 500 || status == 409
            );
        }
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        return json.RootElement.GetProperty("id").GetString()!;
    }
}
