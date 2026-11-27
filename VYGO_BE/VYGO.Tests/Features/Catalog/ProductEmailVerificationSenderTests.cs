using System.Net;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class ProductEmailVerificationSenderTests
{
    private sealed class Handler(HttpStatusCode status, string body) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body) });
    }

    [Theory]
    [InlineData(
        HttpStatusCode.Forbidden,
        "{\"message\":\"You can only send testing emails to your own email address (owner@example.test).\"}",
        "EMAIL_TEST_RECIPIENT_RESTRICTED"
    )]
    [InlineData(
        HttpStatusCode.Forbidden,
        "{\"message\":\"The example.test domain is not verified.\"}",
        "EMAIL_SENDER_NOT_VERIFIED"
    )]
    [InlineData(HttpStatusCode.Unauthorized, "{}", "EMAIL_PROVIDER_AUTH_FAILED")]
    [InlineData(HttpStatusCode.TooManyRequests, "{}", "EMAIL_PROVIDER_RATE_LIMITED")]
    [InlineData(HttpStatusCode.Forbidden, "invalid json", "EMAIL_DELIVERY_UNAVAILABLE")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "{}", "EMAIL_DELIVERY_UNAVAILABLE")]
    public async Task VerificationEmail_ClassifiesProviderErrorsWithoutExposingProviderResponse(
        HttpStatusCode status,
        string body,
        string expected
    )
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["AccountEmail:ApiKey"] = "test-key",
                    ["AccountEmail:From"] = "VYGO <onboarding@resend.dev>",
                }
            )
            .Build();
        var sender = new ProductEmailVerificationSender(new HttpClient(new Handler(status, body)), configuration);
        var error = await Assert.ThrowsAsync<ProductEmailRecipientException>(() =>
            sender.SendAsync(Guid.NewGuid(), "recipient@example.test", "123456", "vi", default)
        );
        Assert.Equal(expected, error.Code);
        Assert.DoesNotContain("owner@example.test", error.Message);
        Assert.Equal(status == HttpStatusCode.TooManyRequests ? 429 : 503, error.Status);
    }
}
