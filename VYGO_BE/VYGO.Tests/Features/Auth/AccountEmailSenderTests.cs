using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Auth.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class AccountEmailSenderTests
{
    private sealed class Environment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Production";
        public string ApplicationName { get; set; } = "Test";
        public string ContentRootPath { get; set; } = ".";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private sealed class Handler(HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public int Calls { get; private set; }
        public string? Payload { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls++;
            Assert.Equal("https://api.resend.com/emails", request.RequestUri!.AbsoluteUri);
            Assert.Equal("Bearer", request.Headers.Authorization!.Scheme);
            Assert.Equal("fake-key", request.Headers.Authorization.Parameter);
            Payload = await request.Content!.ReadAsStringAsync(ct);
            return new HttpResponseMessage(status);
        }
    }

    private static IConfiguration Config(string? website = "https://vygo.example", string? key = "fake-key") =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["AccountEmail:WebsiteUrl"] = website,
                    ["AccountEmail:From"] = "VYGO <account@vygo.example>",
                    ["AccountEmail:ApiKey"] = "",
                    ["ProductEmail:ApiKey"] = key,
                }
            )
            .Build();

    [Fact]
    public async Task VerificationEmail_EncodesFragmentToken_UsesSharedKey_AndLimitsRepeatSending()
    {
        using var handler = new Handler();
        using var client = new HttpClient(handler);
        using var cache = new MemoryCache(new MemoryCacheOptions { SizeLimit = 10 });
        var sender = new AccountEmailSender(client, Config(), new Environment(), cache);
        await sender.SendAsync("a+b@example.test", "secret+/=", true, default);
        await sender.SendAsync("a+b@example.test", "secret+/=", true, default);
        Assert.Equal(1, handler.Calls);
        using var payload = JsonDocument.Parse(handler.Payload!);
        var text = payload.RootElement.GetProperty("text").GetString()!;
        Assert.Contains("https://vygo.example/verify-email#email=a%2Bb%40example.test&token=secret%2B%2F%3D", text);
        Assert.Equal("a+b@example.test", payload.RootElement.GetProperty("to")[0].GetString());
    }

    [Fact]
    public async Task PasswordEmail_ContainsCodeAndOneMinuteExpiry_WithoutResetLink()
    {
        using var handler = new Handler();
        using var client = new HttpClient(handler);
        using var cache = new MemoryCache(new MemoryCacheOptions());
        var sender = new AccountEmailSender(client, Config(website: null), new Environment(), cache);
        await sender.SendAsync("a@example.test", "012345", false, default);
        using var payload = JsonDocument.Parse(handler.Payload!);
        var text = payload.RootElement.GetProperty("text").GetString()!;
        Assert.Contains("012345", text);
        Assert.Contains("1 minute", text);
        Assert.DoesNotContain("1 hour", text);
        Assert.DoesNotContain("https://", text);
    }

    [Theory]
    [InlineData(null, "fake-key")]
    [InlineData("http://vygo.example", "fake-key")]
    [InlineData("https://vygo.example?redirect=evil", "fake-key")]
    [InlineData("https://vygo.example", null)]
    public async Task InvalidConfiguration_DoesNotCallProvider(string? website, string? key)
    {
        using var handler = new Handler();
        using var client = new HttpClient(handler);
        using var cache = new MemoryCache(new MemoryCacheOptions());
        var sender = new AccountEmailSender(client, Config(website, key), new Environment(), cache);
        var error = await Assert.ThrowsAsync<AuthException>(() =>
            sender.SendAsync("a@example.test", "secret", true, default)
        );
        Assert.Equal("EMAIL_DELIVERY_UNAVAILABLE", error.Code);
        Assert.Equal(0, handler.Calls);
    }

    [Theory]
    [InlineData(HttpStatusCode.BadRequest)]
    [InlineData(HttpStatusCode.TooManyRequests)]
    [InlineData(HttpStatusCode.InternalServerError)]
    public async Task ProviderFailures_ReturnSafeError(HttpStatusCode status)
    {
        using var handler = new Handler(status);
        using var client = new HttpClient(handler);
        using var cache = new MemoryCache(new MemoryCacheOptions());
        var sender = new AccountEmailSender(client, Config(), new Environment(), cache);
        Assert.Equal(
            "EMAIL_DELIVERY_UNAVAILABLE",
            (
                await Assert.ThrowsAsync<AuthException>(() =>
                    sender.SendAsync("a@example.test", "secret", false, default)
                )
            ).Code
        );
    }
}
