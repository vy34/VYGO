namespace VYGO.Api.Features.Trade.Models;

public sealed class MarketplaceCommissionPolicy
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SellerId { get; set; }
    public decimal Rate { get; set; }
    public string Terms { get; set; } = "";
    public Guid CreatedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? AcceptedAt { get; set; }
}

public sealed class MarketplaceCommissionAccount
{
    public Guid OrderId { get; set; }
    public Guid PolicyId { get; set; }
    public decimal Rate { get; set; }
    public decimal CollectedBase { get; set; }
    public decimal Charge { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class MarketplaceCommissionEntry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrderId { get; set; }
    public decimal BaseChange { get; set; }
    public decimal ChargeChange { get; set; }
    public string Reason { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class MarketplaceCommissionReceipt
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrderId { get; set; }
    public Guid ActorId { get; set; }
    public decimal Amount { get; set; }
    public string Reference { get; set; } = "";
    public string Issuer { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}
