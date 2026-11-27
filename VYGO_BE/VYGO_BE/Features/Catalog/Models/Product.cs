using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Catalog.Models;

public enum ProductStatus
{
    Draft,
    Published,
}

public sealed class Product
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SellerProfileId { get; set; }
    public SellerProfile Seller { get; set; } = null!;
    public string? OnboardingProductId { get; set; }
    public string NameVi { get; set; } = "";
    public string? NameEn { get; set; }
    public string DescriptionVi { get; set; } = "";
    public string? DescriptionEn { get; set; }
    public string CategoryCode { get; set; } = "";
    public SupplierCategory Category { get; set; } = null!;
    public string Unit { get; set; } = "";
    public decimal? ReferencePrice { get; set; }
    public string Currency { get; set; } = "VND";
    public decimal MinQuantity { get; set; } = 1;
    public decimal? MonthlyCapacity { get; set; }
    public string Packaging { get; set; } = "";
    public string ContentJson { get; set; } = "{}";
    public ProductStatus Status { get; set; }
    public Guid? ImageId { get; set; }
    public ProductImage? Image { get; set; }
    public string SearchText { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? FirstPublishedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
    public List<ProductMarket> Markets { get; set; } = [];
}

// Staged, decoded catalog media. Never points at a private evidence attachment.
public sealed class ProductImage
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OwnerId { get; set; }
    public long Size { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class ProductMarket
{
    public Guid ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public string MarketCode { get; set; } = "";
    public SupplierMarket Market { get; set; } = null!;
}

public sealed class ProductAsset
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OwnerId { get; set; }
    public string Kind { get; set; } = "";
    public string ContentType { get; set; } = "";
    public long Size { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class ProductReview
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ProductId { get; set; }
    public Guid RfqId { get; set; }
    public Guid BuyerId { get; set; }
    public string BuyerName { get; set; } = "";
    public int Quality { get; set; }
    public int Delivery { get; set; }
    public int Communication { get; set; }
    public string Comment { get; set; } = "";
    public string PhotosJson { get; set; } = "[]";
    public DateTimeOffset CreatedAt { get; set; }
    public string? SellerReply { get; set; }
    public DateTimeOffset? RepliedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
