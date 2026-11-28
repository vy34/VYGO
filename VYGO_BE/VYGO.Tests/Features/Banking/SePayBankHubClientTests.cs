using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Banking.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class SePayBankHubClientTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("1")]
    public async Task ActiveCompany_LoadsAccounts_WhenCompanyActiveFlagIsMissingOrEnabled(string? active)
    {
        using var provider = new Provider("Active", active);
        using var http = new HttpClient(provider) { BaseAddress = new Uri("https://bankhub-api-sandbox.sepay.vn/v1/") };
        var client = new SePayBankHubClient(http, new ConfigurationBuilder().Build());

        var accounts = await client.AccountsAsync("company-test", default);

        var account = Assert.Single(accounts);
        Assert.Equal("company-test", BankHubPayload.Text(account, "company_xid"));
        Assert.True(BankHubPayload.Flag(account, "active"));
        Assert.True(BankHubPayload.Flag(account, "bank_api_connected"));
        Assert.Equal(1, provider.AccountQueries);
    }

    [Theory]
    [InlineData("Active", "0")]
    [InlineData("Active", "false")]
    [InlineData("Active", "unknown")]
    [InlineData("Pending", null)]
    [InlineData("Inactive", "1")]
    [InlineData("", "1")]
    public async Task InactiveOrUnverifiedCompany_DoesNotLoadAccounts(string status, string? active)
    {
        using var provider = new Provider(status, active);
        using var http = new HttpClient(provider) { BaseAddress = new Uri("https://bankhub-api-sandbox.sepay.vn/v1/") };
        var client = new SePayBankHubClient(http, new ConfigurationBuilder().Build());

        Assert.Empty(await client.AccountsAsync("company-test", default));
        Assert.Equal(0, provider.AccountQueries);
    }

    private sealed class Provider(string status, string? active) : HttpMessageHandler
    {
        public int AccountQueries { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            object body;
            switch (request.RequestUri!.AbsolutePath)
            {
                case "/v1/token":
                    body = new { access_token = "test-only-token" };
                    break;
                case "/v1/company/company-test":
                    var company = new Dictionary<string, string> { ["xid"] = "company-test", ["status"] = status };
                    if (active != null)
                        company["active"] = active;
                    body = new { data = company };
                    break;
                case "/v1/bank-account":
                    AccountQueries++;
                    body = new
                    {
                        data = new[]
                        {
                            new
                            {
                                xid = "account-test",
                                company_xid = "company-test",
                                active = 1,
                                bank_api_connected = 1,
                            },
                        },
                        meta = new { has_more = false },
                    };
                    break;
                default:
                    throw new InvalidOperationException("Unexpected Bank Hub request");
            }
            return Task.FromResult(
                new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json"),
                }
            );
        }
    }
}
