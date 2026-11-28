using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Suppliers.Contracts;

public sealed class SupplierQuery
{
    [StringLength(200)]
    public string? Q { get; init; }
    public string[] Category { get; init; } = [];
    public string[] Market { get; init; } = [];
    public int[] Level { get; init; } = [];
    public string[] Type { get; init; } = [];

    [StringLength(100)]
    public string? Province { get; init; }
    public string Sort { get; init; } = "trust-desc";

    [Range(1, 10000)]
    public int Page { get; init; } = 1;

    [Range(1, 24)]
    public int PageSize { get; init; } = 6;
}

public sealed class SaveSellerProfileRequest
{
    [Required(ErrorMessage = "NAME_REQUIRED")]
    [StringLength(200, MinimumLength = 2, ErrorMessage = "NAME_LENGTH")]
    public string DisplayName { get; init; } = string.Empty;

    [RegularExpression("^(Farmer|Cooperative|Company)$", ErrorMessage = "TYPE_INVALID")]
    public string SellerType { get; init; } = "Company";

    [Required(ErrorMessage = "PROVINCE_REQUIRED")]
    [StringLength(100, MinimumLength = 2, ErrorMessage = "PROVINCE_REQUIRED")]
    public string Province { get; init; } = string.Empty;

    [Required(ErrorMessage = "DESCRIPTION_LENGTH")]
    [StringLength(2000, MinimumLength = 20, ErrorMessage = "DESCRIPTION_LENGTH")]
    public string DescriptionVi { get; init; } = string.Empty;

    [StringLength(2000, ErrorMessage = "DESCRIPTION_LENGTH")]
    public string? DescriptionEn { get; init; }

    [Range(typeof(decimal), "0.001", "1000000000", ErrorMessage = "CAPACITY_INVALID")]
    public decimal? MonthlyCapacityTons { get; init; }

    [Required, MinLength(1, ErrorMessage = "CATEGORY_REQUIRED"), MaxLength(16, ErrorMessage = "CATEGORY_REQUIRED")]
    public string[] Categories { get; init; } = [];

    [Required, MaxLength(8, ErrorMessage = "MARKET_INVALID")]
    public string[] Markets { get; init; } = [];

    [StringLength(500000, ErrorMessage = "AVATAR_INVALID")]
    public string? AvatarDataUrl { get; init; }
    public bool IsPublished { get; init; }
    public StorefrontContent? Storefront { get; init; }

    [StringLength(24, ErrorMessage = "VERSION_REQUIRED")]
    public string? ExpectedVersion { get; init; }
}

public sealed record SupplierTag(string Code, string NameVi, string NameEn);

public sealed record SupplierResponse(
    Guid Id,
    string DisplayName,
    string SellerType,
    string Province,
    string DescriptionVi,
    string? DescriptionEn,
    decimal? MonthlyCapacityTons,
    int TrustLevel,
    DateTimeOffset? VerifiedAt,
    IReadOnlyList<SupplierTag> Categories,
    IReadOnlyList<SupplierTag> Markets,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    string? VerificationScope = null,
    DateTimeOffset? VerificationValidUntil = null,
    string? AvatarDataUrl = null,
    StorefrontContent? Storefront = null,
    IReadOnlyList<StorefrontCertificate>? Certificates = null
)
{
    public SupplierActivityResponse? Activity { get; init; }
    public SupplierTrustReport? TrustReport { get; init; }
    public int ActiveL3ScopeCount { get; init; }
}

public sealed record SupplierTrustReport(
    Guid SupplierId,
    string SupplierName,
    int Level,
    DateTimeOffset GeneratedAt,
    IReadOnlyList<PublicVerificationCheck> Checks,
    IReadOnlyList<string> SelfDeclaredFields
)
{
    public IReadOnlyList<PublicL3Scope> L3Scopes { get; init; } = [];
}

public sealed record PublicL3Scope(
    string Category,
    string Country,
    string Scope,
    DateTimeOffset ReviewedAt,
    DateTimeOffset? ValidUntil,
    string Status
);

public sealed record PublicVerificationCheck(
    string Kind,
    string Name,
    int Level,
    string SubjectName,
    string? Scope,
    DateTimeOffset? ReviewedAt,
    DateTimeOffset? ValidUntil,
    string Method,
    string? Issuer = null,
    string? CertificateNumber = null,
    string? FacilityAddress = null
);

public sealed record SupplierActivityResponse(
    int RecentInquiryCount,
    int CompletedCount,
    IReadOnlyList<DateTimeOffset> RecentCompletions,
    IReadOnlyList<SupplierCustomerResponse> Customers
);

public sealed record SupplierCustomerResponse(string Name, int CompletedCount, DateTimeOffset LastCompletedAt)
{
    public string? AvatarDataUrl { get; init; }
}

public sealed record SellerProfileResponse(SupplierResponse Profile, string Status, string Version);

public sealed record SupplierPage(
    IReadOnlyList<SupplierResponse> Items,
    int TotalCount,
    int Page,
    int PageSize,
    int TotalPages
);

public sealed record FilterOption(string Code, string NameVi, string NameEn, int Count);

public sealed record CategoryGroupOption(
    string Code,
    string NameVi,
    string NameEn,
    IReadOnlyList<string> CategoryCodes,
    int Count
);

public sealed record CountOption(string Value, int Count);

public sealed record SupplierFilterOptions(
    IReadOnlyList<FilterOption> Categories,
    IReadOnlyList<FilterOption> Markets,
    IReadOnlyList<CountOption> Provinces,
    IReadOnlyList<CountOption> SellerTypes,
    IReadOnlyList<CountOption> TrustLevels,
    IReadOnlyList<CategoryGroupOption> CategoryGroups
);

public sealed class SupplierException(string code, int statusCode) : Exception(code)
{
    public string Code { get; } = code;
    public int StatusCode { get; } = statusCode;
}

public interface ISupplierService
{
    Task<SupplierPage> SearchAsync(SupplierQuery query, CancellationToken cancellationToken);
    Task<SupplierFilterOptions> FiltersAsync(CancellationToken cancellationToken);
    Task<SupplierResponse?> GetAsync(Guid id, CancellationToken cancellationToken);
    Task<SupplierTrustReport?> TrustReportAsync(Guid id, CancellationToken cancellationToken);
    Task<VYGO.Api.Features.Catalog.Contracts.ProductAssetContent?> VideoAsync(
        Guid id,
        CancellationToken cancellationToken
    );
    Task<VYGO.Api.Features.Catalog.Contracts.ProductAssetContent?> ReportAsync(
        Guid id,
        Guid asset,
        CancellationToken cancellationToken
    );
    Task<SellerProfileResponse?> GetOwnAsync(Guid ownerId, CancellationToken cancellationToken);
    Task<SellerProfileResponse> SaveAsync(
        Guid ownerId,
        SaveSellerProfileRequest request,
        bool create,
        CancellationToken cancellationToken
    );
}
