namespace VYGO.Api.Features.Suppliers.Services;

public static partial class MarketplaceSeeder
{
    public sealed class Result
    {
        public int Sellers { get; set; }
        public int Products { get; set; }
        public int Buyers { get; set; }
        public int LogosAdded { get; set; }
        public int PricesAdded { get; set; }
        public int LevelsGranted { get; set; }
        public List<string> Created { get; } = [];
        public List<string> Skipped { get; } = [];
        public List<string> Conflicts { get; } = [];
    }

    public sealed record Seed(SellerEntry[] Sellers, BuyerEntry[] Buyers, CatalogSellerEntry[]? CatalogSellers = null);

    public sealed record CatalogSellerEntry(
        string TaxId,
        string Name,
        string LogoSource,
        string LogoPath,
        string LogoSha256,
        int TrustLevel
    );

    public sealed record SellerEntry(
        string TaxId,
        string Name,
        string Brand,
        string LegalForm,
        string BusinessType,
        string FoundedYear,
        string Province,
        string Address,
        string Website,
        string Description,
        string[] Markets,
        string[] Sources,
        ProductEntry[] Products,
        string? LogoSource = null,
        string? LogoPath = null,
        string? LogoSha256 = null,
        int TrustLevel = 0
    );

    public sealed record ProductEntry(
        string Name,
        string? NameEn,
        string Category,
        string Unit,
        string Packaging,
        string Description,
        decimal? ReferencePrice,
        string SourceUrl,
        string? ImagePath,
        string? ImageSha256,
        string? PriceBasis = null
    );

    public sealed record BuyerEntry(
        string TaxId,
        string Name,
        string Brand,
        string Address,
        string Country,
        string Website,
        string BusinessType,
        string CompanySize,
        string[] Categories,
        string Quantity,
        string Unit,
        string Frequency,
        string Needs
    );
}
