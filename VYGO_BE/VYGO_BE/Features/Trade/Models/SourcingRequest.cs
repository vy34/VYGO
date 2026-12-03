using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Trade.Models;

public sealed class SourcingRequest
{
    public Guid Id { get; set; }
    public Guid BuyerId { get; set; }
    public string ProductName { get; set; } = "";
    public string CategoryCode { get; set; } = "";
    public decimal Quantity { get; set; }
    public string Unit { get; set; } = "";
    public string Market { get; set; } = "";
    public string Destination { get; set; } = "";
    public DateOnly? NeededOn { get; set; }
    public string Details { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
}

public sealed class SourcingProposal
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RequestId { get; set; }
    public Guid SellerProfileId { get; set; }
    public SellerProfile Seller { get; set; } = null!;
    public string Note { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}
