using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using VYGO.Api.Features.Auth.Contracts;

namespace VYGO.Api.Features.Auth.Services;

public sealed class AccountEmailSender(
    HttpClient client,
    IConfiguration configuration,
    IHostEnvironment environment,
    IMemoryCache cache
) : IAccountEmailSender
{
    private static readonly object SendGate = new();

    public async Task SendAsync(string email, string token, bool verification, CancellationToken ct)
    {
        var key = configuration["AccountEmail:ApiKey"];
        if (string.IsNullOrWhiteSpace(key))
            key = configuration["ProductEmail:ApiKey"];
        var from = configuration["AccountEmail:From"];
        if (string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(from))
            throw new AuthException("EMAIL_DELIVERY_UNAVAILABLE", 503);
        string? link = null;
        if (verification)
        {
            if (
                !Uri.TryCreate(configuration["AccountEmail:WebsiteUrl"], UriKind.Absolute, out var website)
                || (
                    website.Scheme != "https"
                    && !(environment.IsDevelopment() && website.IsLoopback && website.Scheme == "http")
                )
                || !string.IsNullOrEmpty(website.Query)
                || !string.IsNullOrEmpty(website.Fragment)
            )
                throw new AuthException("EMAIL_DELIVERY_UNAVAILABLE", 503);

            // Reset-code cooldown is enforced transactionally in the database by AuthService.
            var cooldown = ("account-email", email.ToUpperInvariant(), verification);
            lock (SendGate)
            {
                if (cache.TryGetValue(cooldown, out _))
                    return;
                cache.Set(
                    cooldown,
                    true,
                    new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(1), Size = 1 }
                );
            }
            // Fragment keeps account tokens out of HTTP access logs and referrer URLs.
            link =
                $"{website.AbsoluteUri.TrimEnd('/')}/verify-email#email={Uri.EscapeDataString(email)}&token={Uri.EscapeDataString(token)}";
        }
        var title = verification
            ? "Xác minh email VYGO / Verify your email"
            : "Đặt lại mật khẩu VYGO / Reset your password";
        var body = verification
            ? $"{link}\n\nLiên kết có hiệu lực trong 1 giờ.\nThis link expires in 1 hour."
            : $"Mã đặt lại mật khẩu của bạn: {token}\nMã có hiệu lực trong 1 phút và chỉ dùng được một lần. Không chia sẻ mã này.\nYour password reset code: {token}\nThis code expires in 1 minute and can only be used once. Do not share this code.";
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        request.Content = JsonContent.Create(
            new
            {
                from,
                to = new[] { email },
                subject = title,
                text = $"{title}\n\n{body}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.\nIgnore this email if you did not request it.",
            }
        );
        try
        {
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
                throw new AuthException("EMAIL_DELIVERY_UNAVAILABLE", 503);
        }
        catch (HttpRequestException)
        {
            throw new AuthException("EMAIL_DELIVERY_UNAVAILABLE", 503);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new AuthException("EMAIL_DELIVERY_UNAVAILABLE", 503);
        }
    }
}
