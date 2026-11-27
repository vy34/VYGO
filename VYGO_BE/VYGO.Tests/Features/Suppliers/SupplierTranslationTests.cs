using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class SupplierTranslationTests
{
    private static SupplierResponse Profile(string? english = null) =>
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
            Storefront: new StorefrontContent
            {
                Tagline = "Nông sản Việt",
                FoundedYear = 1993,
                GrowingAreaHectares = 3000,
                GrowingRegions = "Vùng trồng",
                Facilities = "Nhà máy",
                LeadTime = "2 ngày",
                Payment = "Theo hợp đồng",
                Phone = "0123456789",
                Website = "https://example.test",
                ContactName = "Nguyễn Văn A",
                TaxId = "0123456789",
                BusinessRole = "producer",
                LegalForm = "Công ty cổ phần",
                ExportMarkets = "Úc",
                MinimumOrder = "5 tấn",
                Capacities =
                [
                    new()
                    {
                        ProductGroup = "Gạo",
                        MonthlyTons = 50,
                        Season = "Quanh năm",
                    },
                ],
                Experiences =
                [
                    new()
                    {
                        Title = "Cung ứng gạo",
                        Description = "Giao hàng thành công",
                        EvidenceUrl = "https://example.test/evidence",
                        DeliveredOn = new(2025, 1, 1),
                    },
                ],
                QualityReports =
                [
                    new()
                    {
                        Name = "LAB-01",
                        Laboratory = "Lab name",
                        Scope = "Lô gạo A",
                        ReportUrl = "https://example.test/report",
                    },
                ],
                Gallery =
                [
                    new StorefrontPhoto
                    {
                        DataUrl = "data:image/png;base64,test",
                        Caption = "Cánh đồng",
                        Location = "An Giang",
                        TakenOn = new(2025, 1, 1),
                    },
                ],
            }
        );

    private sealed class GoogleHandler : HttpMessageHandler
    {
        public int Calls { get; private set; }
        public bool Fail { get; set; }
        public bool Malformed { get; set; }
        public string[] Source { get; private set; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken
        )
        {
            Calls++;
            Assert.Equal(HttpMethod.Post, request.Method);
            Assert.Equal("https://translation.googleapis.com/language/translate/v2", request.RequestUri!.AbsoluteUri);
            Assert.Equal("test-key", Assert.Single(request.Headers.GetValues("X-Goog-Api-Key")));
            using var json = await JsonDocument.ParseAsync(
                await request.Content!.ReadAsStreamAsync(cancellationToken),
                cancellationToken: cancellationToken
            );
            Assert.Equal("en", json.RootElement.GetProperty("target").GetString());
            Assert.Equal("vi", json.RootElement.GetProperty("source").GetString());
            Assert.Equal("text", json.RootElement.GetProperty("format").GetString());
            Source = json.RootElement.GetProperty("q").EnumerateArray().Select(value => value.GetString()!).ToArray();
            if (Fail)
                return new HttpResponseMessage(HttpStatusCode.TooManyRequests);
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(
                    new
                    {
                        data = new
                        {
                            translations = (Malformed ? Source.Take(0) : Source).Select(text => new
                            {
                                translatedText = "English &amp; " + text,
                            }),
                        },
                    }
                ),
            };
        }
    }

    private static GoogleSupplierTranslationService Service(
        GoogleHandler handler,
        IMemoryCache cache,
        bool configured = true
    ) =>
        new(
            new HttpClient(handler),
            new ConfigurationBuilder()
                .AddInMemoryCollection(
                    new Dictionary<string, string?> { ["Translation:Google:ApiKey"] = configured ? "test-key" : null }
                )
                .Build(),
            cache
        );

    [Fact]
    public async Task TranslatesPublicTextWithoutChangingOriginalOrIdentityAndDecodesEntities()
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        using var handler = new GoogleHandler();
        var original = Profile();
        var translated = await Service(handler, cache).TranslateAsync(original, default);
        Assert.Equal("English & Giới thiệu doanh nghiệp", translated.DescriptionEn);
        Assert.Equal("English & Vùng trồng", translated.Storefront!.GrowingRegions);
        Assert.Equal("English & Theo hợp đồng", translated.Storefront.Payment);
        Assert.Equal("English & Cánh đồng", translated.Storefront.Gallery[0].Caption);
        Assert.Equal("English & Gạo", translated.Storefront.Capacities[0].ProductGroup);
        Assert.Equal("English & Cung ứng gạo", translated.Storefront.Experiences[0].Title);
        Assert.Equal("English & Lô gạo A", translated.Storefront.QualityReports[0].Scope);
        Assert.Equal("English & An Giang", translated.Storefront.Gallery[0].Location);
        Assert.Equal(original.Storefront!.TaxId, translated.Storefront.TaxId);
        Assert.Equal(original.Storefront.BusinessRole, translated.Storefront.BusinessRole);
        Assert.Equal(
            original.Storefront.QualityReports[0].Laboratory,
            translated.Storefront.QualityReports[0].Laboratory
        );
        Assert.Equal(original.Storefront.Experiences[0].EvidenceUrl, translated.Storefront.Experiences[0].EvidenceUrl);
        Assert.Equal(original.Storefront.Experiences[0].DeliveredOn, translated.Storefront.Experiences[0].DeliveredOn);
        Assert.Equal(50, translated.Storefront.Capacities[0].MonthlyTons);
        Assert.Equal("Gạo", original.Storefront.Capacities[0].ProductGroup);
        Assert.Equal(original.DisplayName, translated.DisplayName);
        Assert.Equal(original.Storefront!.Phone, translated.Storefront.Phone);
        Assert.Equal(original.Storefront.Website, translated.Storefront.Website);
        Assert.Equal(original.Storefront.ContactName, translated.Storefront.ContactName);
        Assert.Equal(3000m, translated.Storefront.GrowingAreaHectares);
        Assert.Equal("Vùng trồng", original.Storefront.GrowingRegions);
        Assert.Equal("Cánh đồng", original.Storefront.Gallery[0].Caption);
        Assert.Null(original.DescriptionEn);
    }

    [Fact]
    public async Task PreservesSellerEnglishAndReusesCacheButRefreshesChangedText()
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        using var handler = new GoogleHandler();
        var service = Service(handler, cache);
        var original = Profile("  Seller English  ");
        var translated = await service.TranslateAsync(original, default);
        Assert.Equal("Seller English", translated.DescriptionEn);
        Assert.DoesNotContain(original.DescriptionVi, handler.Source);
        await service.TranslateAsync(original, default);
        Assert.Equal(1, handler.Calls);
        await service.TranslateAsync(
            original with
            {
                Storefront = new StorefrontContent { GrowingRegions = "Nội dung mới" },
            },
            default
        );
        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task MissingConfigurationMakesNoExternalRequest()
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        using var handler = new GoogleHandler();
        var exception = await Assert.ThrowsAsync<SupplierException>(() =>
            Service(handler, cache, false).TranslateAsync(Profile(), default)
        );
        Assert.Equal("TRANSLATION_NOT_CONFIGURED", exception.Code);
        Assert.Equal(0, handler.Calls);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task FailedOrIncompleteResponsesAreNotCachedAndCanBeRetried(bool malformed)
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        using var handler = new GoogleHandler { Fail = !malformed, Malformed = malformed };
        var service = Service(handler, cache);
        var original = Profile();
        var exception = await Assert.ThrowsAsync<SupplierException>(() => service.TranslateAsync(original, default));
        Assert.Equal("TRANSLATION_UNAVAILABLE", exception.Code);
        handler.Fail = false;
        handler.Malformed = false;
        Assert.NotNull((await service.TranslateAsync(original, default)).DescriptionEn);
        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task ConcurrentRequestsShareOneTranslationAndCanceledRequestsDoNotCallGoogle()
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        using var handler = new GoogleHandler();
        var service = Service(handler, cache);
        var original = Profile();
        await Task.WhenAll(service.TranslateAsync(original, default), service.TranslateAsync(original, default));
        Assert.Equal(1, handler.Calls);
        using var cancellation = new CancellationTokenSource();
        cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            service.TranslateAsync(Profile(), cancellation.Token)
        );
        Assert.Equal(1, handler.Calls);
    }
}
