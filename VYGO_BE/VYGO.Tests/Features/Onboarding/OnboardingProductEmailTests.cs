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

    [Fact]
    public async Task ProductEmails_OnboardingAddsMatchingCategoriesOnlyWhenProfileIsCompleted()
    {
        var buyer = await Account("Buyer");
        using var client = buyer.Client;
        var draft = BuyerEmailDraft();
        var saved = await client.PutAsJsonAsync("/api/v1/onboarding/Buyer", new { draft });
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Empty((await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!.Categories);
        var record = (await saved.Content.ReadFromJsonAsync<OnboardingResponse>())!;
        var completed = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new
            {
                draft,
                expectedVersion = record.Version,
                confirmed = true,
            }
        );
        Assert.Equal(HttpStatusCode.OK, completed.StatusCode);
        var settings = (await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!;
        Assert.False(settings.Enabled);
        Assert.Equal("coffee", Assert.Single(settings.Categories));
        Assert.True((await completed.Content.ReadFromJsonAsync<CompletionResponse>())!.Onboarding.Completed);
    }

    [Fact]
    public async Task ProductEmails_InvalidOnboardingDoesNotAddMatchingCategories()
    {
        var buyer = await Account("Buyer");
        using var client = buyer.Client;
        var failed = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new { draft = BuyerEmailDraft(false), confirmed = true }
        );
        Assert.Equal(HttpStatusCode.BadRequest, failed.StatusCode);
        Assert.Empty((await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!.Categories);
    }

    [Fact]
    public async Task ProductEmails_LegacyOnboardingFieldsDoNotSubscribeBuyer()
    {
        var buyer = await Account("Buyer");
        using var client = buyer.Client;
        var first = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new { draft = BuyerEmailDraft(), confirmed = true }
        );
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var record = (await first.Content.ReadFromJsonAsync<CompletionResponse>())!.Onboarding;
        // An older client can still send the retired fields during profile edits.
        var edited = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new
            {
                draft = BuyerEmailDraft(),
                confirmed = true,
                expectedVersion = record.Version,
                productEmailEnabled = true,
                productEmailLocale = "vi",
            }
        );
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        Assert.False((await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!.Enabled);
    }
}
