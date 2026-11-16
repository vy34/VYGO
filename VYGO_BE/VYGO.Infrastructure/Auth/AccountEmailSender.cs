using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Caching.Memory;
using VYGO.Application.Auth;

namespace VYGO.Infrastructure.Auth;

public sealed class AccountEmailSender(HttpClient client, IConfiguration configuration, IHostEnvironment environment, IMemoryCache cache) : IAccountEmailSender
{
    private static readonly object SendGate = new();
    public async Task SendAsync(string email, string token, bool verification, CancellationToken ct)
    {
        var website = configuration["AccountEmail:WebsiteUrl"];
        var key = configuration["AccountEmail:ApiKey"];
        if (string.IsNullOrWhiteSpace(key)) key = configuration["ProductEmail:ApiKey"];
        var from = configuration["AccountEmail:From"];
        if (!Uri.TryCreate(website, UriKind.Absolute, out var origin) ||
            (origin.Scheme != "https" && !(environment.IsDevelopment() && origin.IsLoopback && origin.Scheme == "http")) ||
            !string.IsNullOrEmpty(origin.Query) || !string.IsNullOrEmpty(origin.Fragment) ||
            string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(from))
            throw new AuthException("EMAIL_DELIVERY_UNAVAILABLE", 503);
        var cooldown = ("account-email", email.ToUpperInvariant(), verification);
        lock (SendGate)
        {
            if (cache.TryGetValue(cooldown, out _)) return;
            cache.Set(cooldown, true, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(1), Size = 1 });
        }
        var path = verification ? "verify-email" : "reset-password";
        // Fragment keeps account tokens out of HTTP access logs and referrer URLs.
        var link = $"{website!.TrimEnd('/')}/{path}#email={Uri.EscapeDataString(email)}&token={Uri.EscapeDataString(token)}";
        var title = verification ? "Xác minh email VYGO / Verify your email" : "Đặt lại mật khẩu VYGO / Reset your password";
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        request.Content = JsonContent.Create(new { from, to = new[] { email }, subject = title,
            text = $"{title}\n\n{link}\n\nLiên kết có hiệu lực trong 1 giờ. Nếu bạn không yêu cầu, hãy bỏ qua email này.\nThis link expires in 1 hour. Ignore this email if you did not request it." });
        try
        {
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode) throw new AuthException("EMAIL_DELIVERY_UNAVAILABLE", 503);
        }
        catch (HttpRequestException) { throw new AuthException("EMAIL_DELIVERY_UNAVAILABLE", 503); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { throw new AuthException("EMAIL_DELIVERY_UNAVAILABLE", 503); }
    }
}
