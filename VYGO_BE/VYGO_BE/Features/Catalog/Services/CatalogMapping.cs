using System.Text.Json;
using VYGO.Api.Features.Assistant.Models;
using VYGO.Api.Features.Assistant.Services;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Suppliers.Services;

namespace VYGO.Api.Features.Catalog.Services;

public sealed partial class CatalogService
{
    private static string? Empty(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static void Index(Product p)
    {
        var normalized = SupplierService.Normalize($"{p.NameVi} {p.NameEn} {p.DescriptionVi} {p.DescriptionEn}");
        p.SearchText = normalized[..Math.Min(4000, normalized.Length)];
    }

    /// <summary>
    /// Public responses: fills the English name and description the seller left empty from stored machine
    /// translations (prepared in the background by ContentTranslationWorker). Never calls a translator.
    /// </summary>
    private async Task<ProductResponse[]> Translated(IReadOnlyList<Product> products, CancellationToken ct)
    {
        var translations = await StoredTranslations.ReadAsync(
            db,
            TranslationSources.Product,
            products.SelectMany(ProductTranslation.Sources).ToDictionary(x => x.Key, x => x.Value),
            "en",
            ct
        );
        return products.Select(p => ProductTranslation.Apply(Map(p), translations)).ToArray();
    }

    private static ProductResponse Map(Product p) =>
        new(
            p.Id,
            p.NameVi,
            p.NameEn,
            p.DescriptionVi,
            p.DescriptionEn,
            new(p.CategoryCode, p.Category.NameVi, p.Category.NameEn),
            p.Unit,
            p.ReferencePrice,
            p.Currency,
            p.MinQuantity,
            p.MonthlyCapacity,
            p.Packaging,
            p.Markets.OrderBy(m => m.Market.SortOrder)
                .Select(m => new SupplierTag(m.MarketCode, m.Market.NameVi, m.Market.NameEn))
                .ToArray(),
            p.ImageId.HasValue,
            new(
                p.Seller.Id,
                p.Seller.DisplayName,
                p.Seller.Province,
                p.Seller.TrustLevel,
                p.Seller.VerificationScope,
                p.Seller.VerificationValidUntil
            ),
            p.CreatedAt,
            p.UpdatedAt
        )
        {
            Content = JsonSerializer.Deserialize<ProductContent>(p.ContentJson) ?? new(),
        };

    private static OwnProductResponse Own(Product p) =>
        new(
            Map(p),
            p.Status.ToString(),
            Convert.ToBase64String(p.RowVersion),
            p.ImageId,
            p.OnboardingProductId is not null,
            p.Status == ProductStatus.Published && p.Seller.Status == SellerProfileStatus.Published
                ? "Public"
                : p.Status == ProductStatus.Published || p.FirstPublishedAt.HasValue ? "Hidden" : "Unpublished"
        );
}
