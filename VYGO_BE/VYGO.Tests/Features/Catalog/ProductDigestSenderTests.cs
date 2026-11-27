using System.Net;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class ProductDigestSenderTests
{
    private sealed class Handler(HttpStatusCode status) : HttpMessageHandler
    {
        public readonly List<(string? Key, string? Body)> Requests = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Assert.Equal("https://api.resend.com/emails", request.RequestUri!.ToString());
            Assert.Equal("Bearer", request.Headers.Authorization!.Scheme);
            Requests.Add(
                (request.Headers.GetValues("Idempotency-Key").Single(), await request.Content!.ReadAsStringAsync(ct))
            );
            return new HttpResponseMessage(status) { Content = new StringContent("{\"id\":\"provider-test-id\"}") };
        }
    }

    [Fact]
    public async Task SameDigestUsesSameProviderIdempotencyKeyAndPayload()
    {
        using var handler = new Handler(HttpStatusCode.OK);
        using var client = new HttpClient(handler);
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["ProductEmail:ApiKey"] = "test-key" })
            .Build();
        var sender = new ResendProductDigestSender(client, config);
        var id = Guid.NewGuid();
        Assert.Equal("provider-test-id", await sender.SendAsync(id, "{\"subject\":\"Products\"}", default));
        await sender.SendAsync(id, "{\"subject\":\"Products\"}", default);
        Assert.Equal(handler.Requests[0], handler.Requests[1]);
        Assert.Equal("vygo-product-digest/" + id.ToString("N"), handler.Requests[0].Key);
    }

    [Theory]
    [InlineData(429, true)]
    [InlineData(503, true)]
    [InlineData(400, false)]
    [InlineData(403, false)]
    public async Task ProviderErrorsOnlyRetryTransientFailures(int status, bool retryable)
    {
        using var handler = new Handler((HttpStatusCode)status);
        using var client = new HttpClient(handler);
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["ProductEmail:ApiKey"] = "test-key" })
            .Build();
        var sender = new ResendProductDigestSender(client, config);
        var exception = await Assert.ThrowsAsync<ProductEmailSendException>(() =>
            sender.SendAsync(Guid.NewGuid(), "{}", default)
        );
        Assert.Equal(retryable, exception.Retryable);
        Assert.Equal("PROVIDER_HTTP_" + status, exception.Code);
    }
}
