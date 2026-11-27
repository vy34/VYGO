namespace VYGO.Api.Features.Suppliers.Models;

public enum SellerType
{
    Farmer,
    Cooperative,
    Company,
}

public enum SellerProfileStatus
{
    Draft,
    Published,
    Suspended,
}

public sealed class SellerProfile
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OwnerUserId { get; set; }
    public string? AvatarDataUrl { get; set; }
    public string StorefrontJson { get; set; } = "{}";
    public string DisplayName { get; set; } = string.Empty;
    public SellerType SellerType { get; set; }
    public string Province { get; set; } = string.Empty;
    public string DescriptionVi { get; set; } = string.Empty;
    public string? DescriptionEn { get; set; }
    public decimal? MonthlyCapacityTons { get; set; }
    public int TrustLevel { get; set; }
    public DateTimeOffset? VerifiedAt { get; set; }
    public string? VerificationScope { get; set; }
    public DateTimeOffset? VerificationValidUntil { get; set; }
    public SellerProfileStatus Status { get; set; }
    public string SearchText { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
    public List<SellerCategory> Categories { get; set; } = [];
    public List<SellerMarket> Markets { get; set; } = [];
}

public sealed class SupplierCategory
{
    public string Code { get; set; } = string.Empty;
    public string NameVi { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;
    public int SortOrder { get; set; }
}

public sealed class SupplierMarket
{
    public string Code { get; set; } = string.Empty;
    public string NameVi { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;
    public int SortOrder { get; set; }
}

public sealed class SellerCategory
{
    public Guid SellerId { get; set; }
    public SellerProfile Seller { get; set; } = null!;
    public string CategoryCode { get; set; } = string.Empty;
    public SupplierCategory Category { get; set; } = null!;
}

public sealed class SellerMarket
{
    public Guid SellerId { get; set; }
    public SellerProfile Seller { get; set; } = null!;
    public string MarketCode { get; set; } = string.Empty;
    public SupplierMarket Market { get; set; } = null!;
}
