using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace VYGO.Api.Features.Catalog.Services;

public interface IProductEmailVerificationSender
{
    Task SendAsync(Guid requestId, string email, string code, string locale, CancellationToken ct);
}

public sealed class ProductEmailVerificationSender(HttpClient client, IConfiguration configuration)
    : IProductEmailVerificationSender
{
    public async Task SendAsync(Guid requestId, string email, string code, string locale, CancellationToken ct)
    {
        var key = configuration["AccountEmail:ApiKey"];
        if (string.IsNullOrWhiteSpace(key))
            key = configuration["ProductEmail:ApiKey"];
        var from = configuration["AccountEmail:From"];
        if (string.IsNullOrWhiteSpace(from))
            from = configuration["ProductEmail:From"];
        if (string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(from))
            throw new ProductEmailRecipientException("EMAIL_PROVIDER_NOT_CONFIGURED", 503);
        var vi = locale == "vi";
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        request.Headers.Add("Idempotency-Key", $"vygo-newsletter-recipient/{requestId:N}");
        request.Content = JsonContent.Create(
            new
            {
                from,
                to = new[] { email },
                subject = vi ? "VYGO — Xác minh email nhận bản tin" : "VYGO — Verify your newsletter email",
                text = vi
                    ? $"Mã xác minh email nhận bản tin VYGO: {code}\nMã có hiệu lực trong 15 phút. Email đăng nhập của bạn không thay đổi.\nNếu bạn không yêu cầu, hãy bỏ qua email này."
                    : $"Your VYGO newsletter email verification code: {code}\nThis code expires in 15 minutes. Your sign-in email stays unchanged.\nIgnore this email if you did not request it.",
            }
        );
        try
        {
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
                throw new ProductEmailRecipientException(
                    await FailureCode(response, ct),
                    response.StatusCode == HttpStatusCode.TooManyRequests ? 429 : 503
                );
        }
        catch (HttpRequestException)
        {
            throw new ProductEmailRecipientException("EMAIL_DELIVERY_UNAVAILABLE", 503);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new ProductEmailRecipientException("EMAIL_DELIVERY_UNAVAILABLE", 503);
        }
    }

    private static async Task<string> FailureCode(HttpResponseMessage response, CancellationToken ct)
    {
        if (response.StatusCode == HttpStatusCode.Unauthorized)
            return "EMAIL_PROVIDER_AUTH_FAILED";
        if (response.StatusCode == HttpStatusCode.TooManyRequests)
            return "EMAIL_PROVIDER_RATE_LIMITED";
        if (response.StatusCode == HttpStatusCode.Forbidden)
        {
            // Classify known provider errors without exposing response bodies, addresses, or credentials.
            try
            {
                using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
                var message =
                    body.RootElement.TryGetProperty("message", out var value) && value.ValueKind == JsonValueKind.String
                        ? value.GetString() ?? ""
                        : "";
                if (message.Contains("only send testing emails", StringComparison.OrdinalIgnoreCase))
                    return "EMAIL_TEST_RECIPIENT_RESTRICTED";
                if (
                    message.Contains("domain", StringComparison.OrdinalIgnoreCase)
                    && message.Contains("not verified", StringComparison.OrdinalIgnoreCase)
                )
                    return "EMAIL_SENDER_NOT_VERIFIED";
            }
            catch (JsonException) { }
        }
        return "EMAIL_DELIVERY_UNAVAILABLE";
    }
}
