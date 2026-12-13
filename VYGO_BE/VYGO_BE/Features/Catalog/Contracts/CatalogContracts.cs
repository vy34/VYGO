using System.ComponentModel.DataAnnotations;
using VYGO.Api.Features.Suppliers.Contracts;

namespace VYGO.Api.Features.Catalog.Contracts;

public sealed class ProductQuery
{
    [StringLength(200)]
    public string? Q { get; init; }

    [MaxLength(16)]
    public string[] Category { get; init; } = [];

    [StringLength(10)]
    public string? Market { get; init; }

    [StringLength(100)]
    public string? Province { get; init; }

    [Range(0, 3)]
    public int? MinimumLevel { get; init; }
    public Guid? SellerId { get; init; }
    public string Sort { get; init; } = "newest";

    [Range(1, 10000)]
    public int Page { get; init; } = 1;

    [Range(1, 24)]
    public int PageSize { get; init; } = 12;
}

public sealed class OwnProductFilters
{
    [StringLength(200)]
    public string? Name { get; init; }

    [StringLength(40)]
    public string? Category { get; init; }

    [Range(typeof(decimal), "0", "1000000000")]
    public decimal? MinQuantity { get; init; }

    [Range(typeof(decimal), "0", "1000000000000")]
    public decimal? ReferencePrice { get; init; }

    [Range(typeof(decimal), "0", "1000000000")]
    public decimal? MonthlyCapacity { get; init; }
    public DateOnly? UpdatedDate { get; init; }
}

public sealed class SaveProductRequest
{
    [Required, StringLength(200, MinimumLength = 2)]
    public string NameVi { get; init; } = "";

    [StringLength(200)]
    public string? NameEn { get; init; }

    [StringLength(3000)]
    public string DescriptionVi { get; init; } = "";

    [StringLength(3000)]
    public string? DescriptionEn { get; init; }

    [Required, StringLength(40)]
    public string CategoryCode { get; init; } = "";

    [StringLength(20)]
    public string Unit { get; init; } = "";

    [Range(typeof(decimal), "0", "1000000000000")]
    public decimal? ReferencePrice { get; init; }

    [Required, StringLength(3)]
    public string Currency { get; init; } = "VND";

    [Range(typeof(decimal), "0.001", "1000000000")]
    public decimal MinQuantity { get; init; } = 1;

    [Range(typeof(decimal), "0.001", "1000000000")]
    public decimal? MonthlyCapacity { get; init; }

    [StringLength(500)]
    public string Packaging { get; init; } = "";

    [Required, MaxLength(8)]
    public string[] Markets { get; init; } = [];
    public Guid? ImageId { get; init; }

    [StringLength(24)]
    public string? ExpectedVersion { get; init; }
    public ProductContent? Content { get; init; }
}

public sealed record ProductPublicationRequest(bool Published, string ExpectedVersion);

public sealed record ProductSeller(
    Guid Id,
    string DisplayName,
    string Province,
    int TrustLevel,
    string? VerificationScope,
    DateTimeOffset? VerificationValidUntil
);

public sealed record ProductResponse(
    Guid Id,
    string NameVi,
    string? NameEn,
    string DescriptionVi,
    string? DescriptionEn,
    SupplierTag Category,
    string Unit,
    decimal? ReferencePrice,
    string Currency,
    decimal MinQuantity,
    decimal? MonthlyCapacity,
    string Packaging,
    IReadOnlyList<SupplierTag> Markets,
    bool HasImage,
    ProductSeller Seller,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt
)
{
    public ProductContent Content { get; init; } = new();

    /// <summary>
    /// True when NameEn or DescriptionEn is a stored machine translation (the seller did not enter English), so the
    /// page can label it as automatically translated.
    /// </summary>
    public bool MachineTranslated { get; init; }

    /// <summary>Machine translation of <c>Packaging</c>, which has no seller-entered English field.</summary>
    public string? PackagingEn { get; init; }
}

public sealed record OwnProductResponse(
    ProductResponse Product,
    string Status,
    string Version,
    Guid? ImageId,
    bool Imported,
    string Visibility
);

public sealed record ProductPage(
    IReadOnlyList<ProductResponse> Items,
    int TotalCount,
    int Page,
    int PageSize,
    int TotalPages
);

public sealed record OwnProductPage(
    IReadOnlyList<OwnProductResponse> Items,
    int TotalCount,
    int Page,
    int TotalPages,
    string SellerStatus
);

public sealed record ProductImportResponse(int CreatedCount, int SkippedCount, int ImagesSkipped);

public sealed record ProductImageResponse(Guid Id);

public sealed record CatalogImageContent(byte[] Bytes);

public sealed class CatalogException(string code, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

public interface ICatalogService
{
    Task<ProductPage> SearchAsync(ProductQuery query, CancellationToken ct);
    Task<ProductResponse?> GetAsync(Guid id, CancellationToken ct);

    /// <summary>Visible products in the order of <paramref name="ids"/>; hidden or missing ones are skipped.</summary>
    Task<IReadOnlyList<ProductResponse>> ListAsync(IReadOnlyList<Guid> ids, CancellationToken ct);

    /// <summary>Newest visible products, skipping <paramref name="exclude"/>.</summary>
    Task<IReadOnlyList<ProductResponse>> NewestAsync(
        int count,
        IReadOnlyCollection<Guid> exclude,
        CancellationToken ct
    );
    Task<OwnProductPage> OwnAsync(
        Guid owner,
        int page,
        string? status,
        CancellationToken ct,
        OwnProductFilters? filters = null
    );
    Task<OwnProductResponse> SaveAsync(Guid owner, Guid? id, SaveProductRequest request, CancellationToken ct);
    Task<OwnProductResponse> PublishAsync(Guid owner, Guid id, ProductPublicationRequest request, CancellationToken ct);
    Task<ProductImportResponse> ImportAsync(Guid owner, CancellationToken ct);
    Task<ProductImageResponse> UploadImageAsync(Guid owner, byte[] bytes, CancellationToken ct);
    Task<CatalogImageContent?> ImageAsync(Guid id, bool product, Guid? owner, CancellationToken ct);
}

public interface ICatalogImageProcessor
{
    Task<byte[]> ProcessAsync(byte[] bytes, CancellationToken ct);
}
