using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Catalog.Contracts;

public sealed class ProductText
{
    [StringLength(500)]
    public string Vi { get; init; } = "";

    [StringLength(500)]
    public string En { get; init; } = "";
}

public sealed class ProductSpecification
{
    [Required, StringLength(100)]
    public string NameVi { get; init; } = "";

    [StringLength(100)]
    public string NameEn { get; init; } = "";

    [Required, StringLength(300)]
    public string ValueVi { get; init; } = "";

    [StringLength(300)]
    public string ValueEn { get; init; } = "";
}

public sealed class ProductMedia
{
    public Guid AssetId { get; init; }

    [Required, RegularExpression("^(image|video)$")]
    public string Kind { get; init; } = "image";

    [StringLength(200)]
    public string CaptionVi { get; init; } = "";

    [StringLength(200)]
    public string CaptionEn { get; init; } = "";

    [StringLength(100)]
    public string LotCode { get; init; } = "";
}

public sealed class ProductCertificate
{
    public Guid AssetId { get; init; }

    [Required, StringLength(200)]
    public string Name { get; init; } = "";

    [Required, StringLength(200)]
    public string Issuer { get; init; } = "";

    [StringLength(100)]
    public string Number { get; init; } = "";
    public DateOnly? IssuedOn { get; init; }
    public DateOnly? ExpiresOn { get; init; }

    [Required, StringLength(500)]
    public string Scope { get; init; } = "";

    [StringLength(500)]
    public string ScopeEn { get; init; } = "";
}

public sealed class ProductContent
{
    [Required, MaxLength(4)]
    public ProductText[] Highlights { get; init; } = [];

    [Required, MaxLength(20)]
    public ProductSpecification[] Specifications { get; init; } = [];

    [Required, MaxLength(8)]
    public ProductMedia[] Media { get; init; } = [];

    [Required, MaxLength(8)]
    public ProductCertificate[] Certificates { get; init; } = [];
    public ProductText LeadTime { get; init; } = new();
    public ProductText Delivery { get; init; } = new();
    public ProductText ShippingFee { get; init; } = new();
    public ProductText Payment { get; init; } = new();
    public ProductText Claims { get; init; } = new();
    public bool? SamplesAvailable { get; init; }
    public ProductText SamplePolicy { get; init; } = new();
}

public sealed class SaveProductReview
{
    public Guid RfqId { get; init; }

    [Range(1, 5)]
    public int Quality { get; init; }

    [Range(1, 5)]
    public int Delivery { get; init; }

    [Range(1, 5)]
    public int Communication { get; init; }

    [Required, StringLength(2000, MinimumLength = 10)]
    public string Comment { get; init; } = "";

    [Required, MaxLength(4)]
    public Guid[] Photos { get; init; } = [];
}

public sealed class ProductReviewReply
{
    [Required, StringLength(1000, MinimumLength = 3)]
    public string Message { get; init; } = "";
}

public sealed record ProductReviewResponse(
    Guid Id,
    string BuyerName,
    int Quality,
    int Delivery,
    int Communication,
    string Comment,
    Guid[] Photos,
    DateTimeOffset CreatedAt,
    string? SellerReply,
    DateTimeOffset? RepliedAt
);

public sealed record ProductReviewPage(
    ProductReviewResponse[] Items,
    int TotalCount,
    int Page,
    int TotalPages,
    double? Average,
    double? Quality,
    double? Delivery,
    double? Communication
);

public sealed record ReviewEligibility(Guid RfqId, string Subject);

public sealed record ProductAssetResponse(Guid Id, string Kind);

public sealed record ProductAssetContent(byte[] Bytes, string ContentType);

public interface IProductExperienceService
{
    Task ValidateContentAsync(Guid owner, ProductContent content, CancellationToken ct);
    Task<ProductAssetResponse> UploadAsync(
        Guid owner,
        byte[] bytes,
        string kind,
        Guid? reviewProduct,
        CancellationToken ct
    );
    Task<ProductAssetContent?> AssetAsync(Guid product, Guid asset, Guid? owner, CancellationToken ct);
    Task<ProductReviewPage> ReviewsAsync(Guid product, int page, CancellationToken ct);
    Task<ReviewEligibility[]> EligibilityAsync(Guid buyer, Guid product, CancellationToken ct);
    Task<ProductReviewResponse> ReviewAsync(Guid buyer, Guid product, SaveProductReview request, CancellationToken ct);
    Task<ProductReviewResponse> ReplyAsync(
        Guid seller,
        Guid product,
        Guid review,
        ProductReviewReply request,
        CancellationToken ct
    );
    Task<bool> CanReplyAsync(Guid seller, Guid product, CancellationToken ct);
}
