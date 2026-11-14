using System.ComponentModel.DataAnnotations;
namespace VYGO.Application.Trade;

public sealed record MarketplaceOrderRow(Guid Id, Guid SellerId, Guid BuyerId, string Number, string SellerName, string BuyerName,
    string Currency, decimal OrderAmount, string State, bool OnHold, DateTimeOffset CreatedAt, DateTimeOffset? CompletedAt);
public sealed record MarketplaceOrderPage(IReadOnlyList<MarketplaceOrderRow> Items, int Page, int TotalPages, int TotalCount);
public sealed record MarketplaceDocumentRow(Guid Id, string Number, string Kind, string State, decimal Amount, string ExternalReference);
public sealed record MarketplaceOrderDetail(MarketplaceOrderRow Order, IReadOnlyList<SalesOrderProgress> Lines,
    IReadOnlyList<MarketplaceDocumentRow> Documents, IReadOnlyList<SalesEventResponse> Events,
    decimal Invoiced, decimal Credited, decimal ConfirmedPaid, decimal Outstanding, bool HasOpenCase);
public interface IMarketplaceService
{
    Task<MarketplaceOrderPage> OrdersAsync(Guid admin, string? search, string? state, int page, CancellationToken ct);
    Task<MarketplaceOrderDetail> OrderAsync(Guid admin, Guid id, CancellationToken ct);
    Task<IReadOnlyList<CommissionPolicyResponse>> PoliciesAsync(Guid actor, Guid seller, CancellationToken ct);
    Task<CommissionPolicyResponse> ProposePolicyAsync(Guid admin, CommissionPolicyRequest request, CancellationToken ct);
    Task<CommissionPolicyResponse> AcceptPolicyAsync(Guid seller, Guid policy, CancellationToken ct);
    Task<CommissionResponse> CommissionAsync(Guid actor, Guid order, CancellationToken ct);
    Task<CommissionResponse> AdoptPolicyAsync(Guid seller, Guid order, Guid requestKey, CancellationToken ct);
    Task<CommissionResponse> CollectCommissionAsync(Guid admin, Guid order, CommissionReceiptRequest request, CancellationToken ct);
}
public sealed class CommissionPolicyRequest
{
    public Guid SellerId { get; init; }
    [Required, Range(0, 100)] public decimal? Rate { get; init; }
    [Required, StringLength(3000, MinimumLength = 3)] public string Terms { get; init; } = "";
}
public sealed class CommissionReceiptRequest
{
    public Guid RequestKey { get; init; }
    [Range(typeof(decimal), "0.01", "1000000000000000")] public decimal Amount { get; init; }
    [Required, StringLength(200)] public string Reference { get; init; } = "";
    [Required, StringLength(200)] public string Issuer { get; init; } = "";
}
public sealed record CommissionPolicyResponse(Guid Id, Guid SellerId, decimal Rate, string Terms, DateTimeOffset CreatedAt, DateTimeOffset? AcceptedAt);
public sealed record CommissionEntryResponse(decimal BaseChange, decimal ChargeChange, string Reason, DateTimeOffset CreatedAt);
public sealed record CommissionReceiptResponse(decimal Amount, string Reference, string Issuer, DateTimeOffset CreatedAt);
public sealed record CommissionResponse(Guid OrderId, string Currency, decimal? Rate, decimal ActualCollected, decimal Charge, decimal Paid, decimal Outstanding, decimal SellerCredit,
    IReadOnlyList<CommissionEntryResponse> Entries, IReadOnlyList<CommissionReceiptResponse> Receipts);
