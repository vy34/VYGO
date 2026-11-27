using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Banking.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class BankHubLinkTests
{
    [Theory]
    [InlineData(false, "http://localhost:5174/seller/banking")]
    [InlineData(true, "http://localhost:5174/admin/commissions?tab=bank")]
    public async Task BankHub_ReturnsToTheReceivingAccountScreenForTheCorrectRole(bool platform, string redirect)
    {
        var handler = new LinkHandler();
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["BankHub:CompletionRedirectUri"] = "http://localhost:5174/seller/banking",
                }
            )
            .Build();
        var provider = new SePayBankHubClient(
            new HttpClient(handler) { BaseAddress = new("https://bankhub.example.test/v1/") },
            config
        );
        await provider.LinkAsync("company", "LINK_BANK_ACCOUNT", null, default, platform);
        Assert.Equal(redirect, handler.Body.GetProperty("completion_redirect_uri").GetString());
        Assert.Equal("company", handler.Body.GetProperty("company_xid").GetString());
        Assert.Equal("LINK_BANK_ACCOUNT", handler.Body.GetProperty("purpose").GetString());
    }

    private sealed class LinkHandler : HttpMessageHandler
    {
        public JsonElement Body { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            if (request.RequestUri!.AbsolutePath.EndsWith("/token"))
                return Json("{\"access_token\":\"test-token\"}");
            Body = JsonSerializer.Deserialize<JsonElement>(await request.Content!.ReadAsStringAsync(ct));
            return Json(
                "{\"xid\":\"link\",\"hosted_link_url\":\"https://bankhub.example.test/hosted\",\"expires_at\":\"2026-11-24T10:00:00Z\"}"
            );
        }

        private static HttpResponseMessage Json(string value) =>
            new(HttpStatusCode.OK) { Content = new StringContent(value, Encoding.UTF8, "application/json") };
    }
}
