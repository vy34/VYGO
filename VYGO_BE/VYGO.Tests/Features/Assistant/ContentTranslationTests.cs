using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using VYGO.Api.Features.Assistant.Contracts;
using VYGO.Api.Features.Assistant.Services;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private static StorefrontContent StorefrontText(
        string growingRegions = "Vùng trồng",
        string tagline = "Nông sản Việt"
    ) =>
        new()
        {
            Tagline = tagline,
            GrowingRegions = growingRegions,
            Phone = "0123456789",
            Website = "https://example.test",
            ContactName = "Nguyễn Văn A",
            TaxId = "0123456789",
            BusinessRole = "producer",
            Capacities =
            [
                new()
                {
                    ProductGroup = "Gạo",
                    MonthlyTons = 50,
                    Season = "Quanh năm",
                },
            ],
            Gallery =
            [
                new StorefrontPhoto
                {
                    DataUrl = "data:image/png;base64,test",
                    Caption = "Cánh đồng",
                    TakenOn = new(2025, 1, 1),
                },
            ],
        };

    private static SupplierResponse StorefrontProfile(string? english = null) =>
        new(
            Guid.NewGuid(),
            "Doanh nghiệp",
            "Company",
            "An Giang",
            "Giới thiệu doanh nghiệp",
            english,
            20,
            0,
            null,
            [],
            [],
            DateTimeOffset.UtcNow,
            DateTimeOffset.UtcNow,
            Storefront: StorefrontText()
        )
        {
            TrustReport = new SupplierTrustReport(Guid.NewGuid(), "Doanh nghiệp", 3, DateTimeOffset.UtcNow, [], [])
            {
                L3Scopes =
                [
                    new PublicL3Scope(
                        "Coffee",
                        "VN",
                        "Đã đối chiếu giao dịch cà phê",
                        DateTimeOffset.UtcNow,
                        null,
                        "Approved"
                    ),
                ],
            },
        };

    private SupplierTranslationService StorefrontTranslator(IServiceProvider provider, CountingGoogle google) =>
        new(
            provider.GetRequiredService<VygoDbContext>(),
            Service(provider, new CountingClaude(false), google),
            NullLogger<SupplierTranslationService>.Instance
        );

    [Fact]
    public async Task StorefrontTranslation_TranslatesPublicTextOnce_KeepsIdentity_AndRefreshesOnlyChangedFields()
    {
        using var scope = factory.Services.CreateScope();
        var google = new CountingGoogle();
        var service = StorefrontTranslator(scope.ServiceProvider, google);
        var original = StorefrontProfile();

        var translated = await service.TranslateAsync(original, default);
        Assert.Equal("GOOGLE-en: Giới thiệu doanh nghiệp", translated.DescriptionEn);
        Assert.Equal("GOOGLE-en: Đã đối chiếu giao dịch cà phê", translated.TrustReport!.L3Scopes[0].Scope);
        Assert.Equal("Coffee", translated.TrustReport.L3Scopes[0].Category);
        Assert.Equal("GOOGLE-en: Vùng trồng", translated.Storefront!.GrowingRegions);
        Assert.Equal("GOOGLE-en: Gạo", translated.Storefront.Capacities[0].ProductGroup);
        Assert.Equal("GOOGLE-en: Cánh đồng", translated.Storefront.Gallery[0].Caption);
        Assert.Equal(50, translated.Storefront.Capacities[0].MonthlyTons);
        Assert.Equal(original.Storefront!.Phone, translated.Storefront.Phone);
        Assert.Equal(original.Storefront.TaxId, translated.Storefront.TaxId);
        Assert.Equal(original.Storefront.ContactName, translated.Storefront.ContactName);
        Assert.Equal(original.DisplayName, translated.DisplayName);
        Assert.DoesNotContain(google.Texts, text => text.Contains("0123456789") || text.Contains("Nguyễn Văn A"));
        Assert.Equal("Vùng trồng", original.Storefront.GrowingRegions);
        var calls = google.Texts.Count;

        // Stored: a second view (or the background pass) makes no translator call.
        var again = await StorefrontTranslator(scope.ServiceProvider, google).TranslateAsync(original, default);
        Assert.Equal(translated.Storefront.GrowingRegions, again.Storefront!.GrowingRegions);
        Assert.Equal(calls, google.Texts.Count);

        // Only the edited field is translated again.
        var editedProfile = original with
        {
            Storefront = StorefrontText("Vùng trồng mới"),
        };
        var edited = await StorefrontTranslator(scope.ServiceProvider, google).TranslateAsync(editedProfile, default);
        Assert.Equal("GOOGLE-en: Vùng trồng mới", edited.Storefront!.GrowingRegions);
        Assert.Equal(calls + 1, google.Texts.Count);

        // Stored-only mode never calls the translator.
        var retitled = original with
        {
            Storefront = StorefrontText("Vùng trồng mới", "Khẩu hiệu mới"),
        };
        var stored = await StorefrontTranslator(scope.ServiceProvider, google)
            .TranslateAsync(retitled, translateMissing: false, default);
        Assert.Equal("Khẩu hiệu mới", stored.Storefront!.Tagline);
        Assert.Equal(calls + 1, google.Texts.Count);
    }

    [Fact]
    public async Task StorefrontTranslation_KeepsSellerEnglish_AndReportsMissingTranslator()
    {
        using var scope = factory.Services.CreateScope();
        var google = new CountingGoogle();
        var translated = await StorefrontTranslator(scope.ServiceProvider, google)
            .TranslateAsync(StorefrontProfile("  Seller English  "), default);
        Assert.Equal("Seller English", translated.DescriptionEn);
        Assert.DoesNotContain("Giới thiệu doanh nghiệp", google.Texts);

        var disabled = new CountingGoogle(enabled: false);
        var error = await Assert.ThrowsAsync<SupplierException>(() =>
            StorefrontTranslator(scope.ServiceProvider, disabled).TranslateAsync(StorefrontProfile(), default)
        );
        Assert.Equal("TRANSLATION_NOT_CONFIGURED", error.Code);
        Assert.Empty(disabled.Texts);
    }

    [Fact]
    public async Task ProductPretranslation_FillsMissingEnglishInPublicResponses_AndNeverOverridesTheSeller()
    {
        var parties = await Seed();
        Guid translatedId,
            sellerEnglishId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var profile = await db.SellerProfiles.SingleAsync(x => x.OwnerUserId == parties.Seller);
            Product Product(string name, string? nameEn) =>
                new()
                {
                    SellerProfileId = profile.Id,
                    NameVi = name,
                    NameEn = nameEn,
                    DescriptionVi = $"Mô tả {name}",
                    Packaging = "Bao 60 kg",
                    ContentJson = System.Text.Json.JsonSerializer.Serialize(
                        new ProductContent
                        {
                            Highlights = [new ProductText { Vi = "Hạt đều", En = "" }],
                            Specifications =
                            [
                                new ProductSpecification { NameVi = "Độ ẩm", ValueVi = "12,5%" },
                                new ProductSpecification
                                {
                                    NameVi = "Kích cỡ",
                                    NameEn = "Screen size",
                                    ValueVi = "Sàng 18",
                                    ValueEn = "Screen 18",
                                },
                            ],
                            Payment = new ProductText { Vi = "Chuyển khoản trước giao" },
                        }
                    ),
                    CategoryCode = "coffee",
                    Unit = "tons",
                    Status = ProductStatus.Published,
                    CreatedAt = DateTimeOffset.UtcNow,
                    UpdatedAt = DateTimeOffset.UtcNow,
                };
            var translated = Product("Cà phê rang xay", null);
            var sellerEnglish = Product("Hạt điều", "Cashew nuts");
            db.AddRange(translated, sellerEnglish);
            await db.SaveChangesAsync();
            (translatedId, sellerEnglishId) = (translated.Id, sellerEnglish.Id);
        }

        var google = new CountingGoogle();
        await using var app = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Assistant:TranslationProvider", "Google");
            // Only the counting translator: local user secrets may configure real translators.
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IMachineTranslator>();
                services.AddSingleton<IMachineTranslator>(google);
            });
        });
        var worker = app.Services.GetServices<IHostedService>().OfType<ContentTranslationWorker>().Single();
        // The shared test database may hold other published content; keep going until the pass completes.
        var outcome = ContentTranslationWorker.PassOutcome.MoreWork;
        for (var pass = 0; pass < 50 && outcome == ContentTranslationWorker.PassOutcome.MoreWork; pass++)
            outcome = await worker.RunOnceAsync(null, default);
        Assert.Equal(ContentTranslationWorker.PassOutcome.Complete, outcome);
        Assert.Contains("Cà phê rang xay", google.Texts);
        Assert.Contains("Mô tả Hạt điều", google.Texts);
        Assert.DoesNotContain("Hạt điều", google.Texts);
        Assert.DoesNotContain("Sàng 18", google.Texts);
        var calls = google.Texts.Count;

        // Already translated: a second pass makes no translator call.
        await worker.RunOnceAsync(null, default);
        Assert.Equal(calls, google.Texts.Count);

        using (var scope = app.Services.CreateScope())
        {
            var catalog = scope.ServiceProvider.GetRequiredService<ICatalogService>();
            var translated = (await catalog.GetAsync(translatedId, default))!;
            Assert.Equal("GOOGLE-en: Cà phê rang xay", translated.NameEn);
            Assert.Equal("GOOGLE-en: Mô tả Cà phê rang xay", translated.DescriptionEn);
            Assert.Equal("Cà phê rang xay", translated.NameVi);
            Assert.True(translated.MachineTranslated);
            Assert.Equal("GOOGLE-en: Bao 60 kg", translated.PackagingEn);
            Assert.Equal("Bao 60 kg", translated.Packaging);
            Assert.Equal("GOOGLE-en: Hạt đều", translated.Content.Highlights[0].En);
            Assert.Equal("Hạt đều", translated.Content.Highlights[0].Vi);
            Assert.Equal("GOOGLE-en: Độ ẩm", translated.Content.Specifications[0].NameEn);
            Assert.Equal("GOOGLE-en: 12,5%", translated.Content.Specifications[0].ValueEn);
            Assert.Equal("Screen size", translated.Content.Specifications[1].NameEn);
            Assert.Equal("GOOGLE-en: Chuyển khoản trước giao", translated.Content.Payment.En);
            var sellerEnglish = (await catalog.GetAsync(sellerEnglishId, default))!;
            Assert.Equal("Cashew nuts", sellerEnglish.NameEn);

            // An edited Vietnamese name no longer matches its stored translation until it is translated again.
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var product = await db.Products.SingleAsync(x => x.Id == translatedId);
            product.NameVi = "Cà phê hòa tan";
            await db.SaveChangesAsync();
            var edited = (await catalog.GetAsync(translatedId, default))!;
            Assert.NotEqual("GOOGLE-en: Cà phê rang xay", edited.NameEn);
        }
    }
}
