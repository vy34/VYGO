using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using VYGO.Api.Features.Banking.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class BankHubConfigurationTests
{
    private static IConfigurationRoot Settings() =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["BankHub:Enabled"] = "true",
                    ["BankHub:ClientId"] = "test-client",
                    ["BankHub:ClientSecret"] = "test-client-secret",
                    ["BankHub:IpnApiKey"] = "test-ipn-secret",
                    ["BankHub:EventSecretKey"] = "test-event-secret",
                    ["BankHub:CompletionRedirectUri"] = "https://example.test/seller/banking",
                }
            )
            .Build();

    private sealed class TestEnvironment(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "VYGO.Tests";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    [Theory]
    [InlineData("Development", "http://localhost:5174/seller/banking", true)]
    [InlineData("Development", "http://127.0.0.1:5174/seller/banking", true)]
    [InlineData("Development", "http://[::1]:5174/seller/banking", true)]
    [InlineData("Development", "http://example.test/seller/banking", false)]
    [InlineData("Development", "http://192.168.1.10:5174/seller/banking", false)]
    [InlineData("Development", "http://localhost.example.test/seller/banking", false)]
    [InlineData("Development", "http://localhost@example.test/seller/banking", false)]
    [InlineData("Development", "ftp://localhost/seller/banking", false)]
    [InlineData("Development", "/seller/banking", false)]
    [InlineData("Development", "https://example.test/seller/banking", true)]
    [InlineData("Production", "http://localhost:5174/seller/banking", false)]
    [InlineData("Production", "http://127.0.0.1:5174/seller/banking", false)]
    [InlineData("Production", "http://[::1]:5174/seller/banking", false)]
    [InlineData("Production", "http://example.test/seller/banking", false)]
    [InlineData("Production", "https://example.test/seller/banking", true)]
    [InlineData("Staging", "http://localhost:5174/seller/banking", false)]
    public void RedirectAllowsHttpOnlyForLoopbackInDevelopment(string environment, string redirect, bool allowed)
    {
        var config = Settings();
        config["BankHub:CompletionRedirectUri"] = redirect;
        var error = Record.Exception(() => BankHubConfiguration.Validate(config, new TestEnvironment(environment)));
        if (allowed)
            Assert.Null(error);
        else
            Assert.Contains("BankHub:CompletionRedirectUri", Assert.IsType<InvalidOperationException>(error).Message);
    }

    [Fact]
    public void MissingEnvironmentDoesNotAllowHttpRedirect()
    {
        var config = Settings();
        config["BankHub:CompletionRedirectUri"] = "http://localhost:5174/seller/banking";
        Assert.Throws<InvalidOperationException>(() => BankHubConfiguration.Validate(config));
    }

    [Theory]
    [InlineData("********")]
    [InlineData("****1234")]
    [InlineData("\u2022\u2022\u2022\u20221234")]
    [InlineData("\u25cf\u25cf\u25cf\u25cf1234")]
    [InlineData("[REDACTED]")]
    public void MaskedIpnKeyCannotStartOrAuthenticateEvenWhenHeaderMatches(string mask)
    {
        var config = Settings();
        config["BankHub:IpnApiKey"] = mask;
        var error = Assert.Throws<InvalidOperationException>(() => BankHubConfiguration.Validate(config));
        Assert.Contains("BankHub:IpnApiKey", error.Message);
        Assert.DoesNotContain(mask, error.Message);
        Assert.False(new BankWebhookService(null!, config).Authenticate("Apikey " + mask, false));
    }

    [Theory]
    [InlineData("ClientSecret")]
    [InlineData("EventSecretKey")]
    public void MaskedProviderOrEventSecretFailsStartupWithoutPrintingSecret(string key)
    {
        var config = Settings();
        config["BankHub:" + key] = "****private-suffix";
        var error = Assert.Throws<InvalidOperationException>(() => BankHubConfiguration.Validate(config));
        Assert.Contains("BankHub:" + key, error.Message);
        Assert.DoesNotContain("private-suffix", error.Message);
    }

    [Fact]
    public void OriginalSecretAcceptsOnlyMatchingApiKeyAndCanReload()
    {
        var config = Settings();
        BankHubConfiguration.Validate(config);
        var service = new BankWebhookService(null!, config);
        Assert.True(service.Authenticate("Apikey test-ipn-secret", false));
        Assert.False(service.Authenticate("Apikey wrong", false));
        Assert.False(service.Authenticate("Bearer test-ipn-secret", false));
        config["BankHub:IpnApiKey"] = "replacement-test-secret";
        Assert.False(service.Authenticate("Apikey test-ipn-secret", false));
        Assert.True(service.Authenticate("Apikey replacement-test-secret", false));
    }

    [Fact]
    public void DisabledBankHubDoesNotRequireSecretsAndRejectsIpn()
    {
        var config = new ConfigurationBuilder().Build();
        BankHubConfiguration.Validate(config);
        Assert.False(new BankWebhookService(null!, config).Authenticate("Apikey anything", false));
    }
}
