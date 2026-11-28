using System.Net;
using System.Net.Http.Json;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Onboarding.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class CatalogTests
{
    private static object BuyerEmailDraft(bool valid = true) =>
        new
        {
            profile = new
            {
                companyName = "Email Buyer",
                country = "VN",
                contactName = "Email Buyer",
                contactEmail = "buyer@example.test",
                categories = new[] { "coffee" },
                quantity = valid ? "5" : "0",
                unit = "tons",
                frequency = "monthly",
                verificationLevel = "0",
                productEmailOptIn = true,
            },
            step = 3,
        };

    [Theory]
    [InlineData(true, "vi")]
    [InlineData(false, "en")]
    public async Task ProductEmails_OnboardingAppliesConsentOnlyWhenProfileIsCompleted(bool enabled, string locale)
    {
        var buyer = await Account("Buyer");
        using var client = buyer.Client;
        var draft = BuyerEmailDraft();
        var saved = await client.PutAsJsonAsync(
            "/api/v1/onboarding/Buyer",
            new
            {
                draft,
                productEmailEnabled = true,
                productEmailLocale = locale,
            }
        );
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.False((await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!.Enabled);
        var record = (await saved.Content.ReadFromJsonAsync<OnboardingResponse>())!;
        var completed = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new
            {
                draft,
                expectedVersion = record.Version,
                confirmed = true,
                productEmailEnabled = enabled,
                productEmailLocale = locale,
            }
        );
        Assert.Equal(HttpStatusCode.OK, completed.StatusCode);
        var settings = (await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!;
        Assert.Equal(enabled, settings.Enabled);
        Assert.Equal(locale, settings.Locale);
        Assert.True((await completed.Content.ReadFromJsonAsync<CompletionResponse>())!.Onboarding.Completed);
    }

    [Fact]
    public async Task ProductEmails_InvalidOnboardingDoesNotEnableSubscription()
    {
        var buyer = await Account("Buyer");
        using var client = buyer.Client;
        var failed = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new
            {
                draft = BuyerEmailDraft(false),
                confirmed = true,
                productEmailEnabled = true,
                productEmailLocale = "vi",
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, failed.StatusCode);
        Assert.False((await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!.Enabled);
    }

    [Fact]
    public async Task ProductEmails_LegacyOnboardingWithoutExplicitConsentDoesNotOverrideUnsubscribe()
    {
        var buyer = await Account("Buyer");
        using var client = buyer.Client;
        var first = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new
            {
                draft = BuyerEmailDraft(),
                confirmed = true,
                productEmailEnabled = true,
                productEmailLocale = "vi",
            }
        );
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var record = (await first.Content.ReadFromJsonAsync<CompletionResponse>())!.Onboarding;
        await client.PutAsJsonAsync("/api/v1/product-emails", new SaveProductEmailSettings(false, "vi"));
        // An unrelated edit can carry an old true draft flag, but must not re-enable email without a new explicit choice.
        var edited = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new
            {
                draft = BuyerEmailDraft(),
                confirmed = true,
                expectedVersion = record.Version,
            }
        );
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        Assert.False((await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!.Enabled);
    }
}
