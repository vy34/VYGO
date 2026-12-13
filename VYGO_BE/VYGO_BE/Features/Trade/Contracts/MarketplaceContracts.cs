using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed record MarketplaceOrderRow(
    Guid Id,
    Guid SellerId,
    Guid BuyerId,
    string Number,
    string SellerName,
    string BuyerName,
    string Currency,
    decimal OrderAmount,
    string State,
    bool OnHold,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt
)
{
    public string? WorkflowStatus { get; init; }
    public decimal CommissionOutstanding { get; init; }
    public bool ShipmentCancellationNeedsSupport { get; init; }
}

public sealed record MarketplaceOrderPage(
    IReadOnlyList<MarketplaceOrderRow> Items,
    int Page,
    int TotalPages,
    int TotalCount
);

public sealed record MarketplaceRevenueCurrency(
    string Currency,
    decimal Received,
    decimal Charged,
    decimal Outstanding,
    decimal SellerCredit,
    decimal PendingConfirmation
);

public sealed record MarketplaceRevenueReceipt(string Currency, decimal Amount, DateTimeOffset CreatedAt);

public sealed record MarketplaceRevenueResponse(
    IReadOnlyList<MarketplaceRevenueCurrency> Currencies,
    IReadOnlyList<MarketplaceRevenueReceipt> Receipts
);

public sealed record MarketplaceDocumentRow(
    Guid Id,
    string Number,
    string Kind,
    string State,
    decimal Amount,
    string ExternalReference
);

public sealed record MarketplaceOrderDetail(
    MarketplaceOrderRow Order,
    IReadOnlyList<SalesOrderProgress> Lines,
    IReadOnlyList<MarketplaceDocumentRow> Documents,
    IReadOnlyList<SalesEventResponse> Events,
    decimal Invoiced,
    decimal Credited,
    decimal ConfirmedPaid,
    decimal Outstanding,
    bool HasOpenCase
)
{
    public ShipmentCancellationSupportResponse? ShipmentCancellationSupport { get; init; }
    public MarketplaceOrderTerms? Terms { get; init; }
    public IReadOnlyList<MarketplaceLinePrice> LinePrices { get; init; } = [];
}

public sealed record MarketplaceOrderTerms(
    DateOnly? DeliveryOn,
    string Destination,
    string DeliveryMethod,
    string Incoterm,
    string IncotermPlace,
    string PaymentTerms,
    string Notes,
    decimal Net,
    decimal Tax,
    decimal Fee,
    decimal DocumentDiscount
);

public sealed record MarketplaceLinePrice(Guid LineId, decimal UnitPrice, decimal TaxRate, decimal Total);

public sealed class ShipmentCancellationSupportReply
{
    public Guid RequestKey { get; init; }
    public Guid SupportId { get; init; }

    [Required, StringLength(3000, MinimumLength = 3)]
    public string Message { get; init; } = "";
}

public interface IMarketplaceService
{
    Task<MarketplaceRevenueResponse> RevenueAsync(
        Guid admin,
        DateTimeOffset from,
        DateTimeOffset before,
        CancellationToken ct
    );
    Task<CommissionBankResponse?> CommissionBankAsync(Guid actor, string currency, CancellationToken ct);
    Task<CommissionBankResponse> SaveCommissionBankAsync(
        Guid admin,
        string currency,
        CommissionBankRequest request,
        CancellationToken ct
    );
    Task<IReadOnlyList<CommissionPaymentResponse>> CommissionPaymentsAsync(
        Guid actor,
        Guid? order,
        Guid? seller,
        bool admin,
        CancellationToken ct
    );
    Task<CommissionOrderPage> CommissionOrdersAsync(
        Guid actor,
        CommissionOrderFilter filters,
        bool admin,
        CancellationToken ct
    );
    Task<CommissionPaymentQueueResponse> PendingCommissionPaymentsAsync(Guid admin, CancellationToken ct);
    Task<CommissionPaymentResponse> SubmitCommissionPaymentAsync(
        Guid seller,
        Guid order,
        CommissionPaymentInput request,
        CancellationToken ct
    );
    Task<CommissionPaymentResponse> ReviewCommissionPaymentAsync(
        Guid admin,
        Guid payment,
        CommissionPaymentReview request,
        CancellationToken ct
    );
    Task<(string Name, string Type, byte[] Content)> CommissionProofAsync(
        Guid actor,
        Guid payment,
        Guid file,
        CancellationToken ct
    );
    Task<MarketplaceOrderPage> OrdersAsync(
        Guid admin,
        string? search,
        string? state,
        int page,
        CancellationToken ct,
        MarketplaceOrderColumnFilters? columns = null
    );
    Task<MarketplaceOrderDetail> OrderAsync(Guid admin, Guid id, CancellationToken ct);
    Task<ShipmentCancellationSupportResponse> RespondToShipmentCancellationAsync(
        Guid admin,
        Guid id,
        ShipmentCancellationSupportReply request,
        CancellationToken ct
    );
    Task<IReadOnlyList<CommissionPolicyResponse>> PoliciesAsync(Guid actor, Guid seller, CancellationToken ct);
    Task<CommissionPolicyResponse> ProposePolicyAsync(
        Guid admin,
        CommissionPolicyRequest request,
        CancellationToken ct
    );
    Task<CommissionPolicyResponse> AcceptPolicyAsync(Guid seller, Guid policy, CancellationToken ct);
    Task<CommissionResponse> CommissionAsync(Guid actor, Guid order, CancellationToken ct);
    Task<CommissionResponse> AdoptPolicyAsync(Guid seller, Guid order, Guid requestKey, CancellationToken ct);
    Task<CommissionResponse> CollectCommissionAsync(
        Guid admin,
        Guid order,
        CommissionReceiptRequest request,
        CancellationToken ct
    );
}

public sealed class CommissionPolicyRequest
{
    public Guid SellerId { get; init; }

    [Required, Range(0, 100)]
    public decimal? Rate { get; init; }

    [Required, StringLength(3000, MinimumLength = 3)]
    public string Terms { get; init; } = "";
}

public sealed class CommissionReceiptRequest
{
    public Guid RequestKey { get; init; }

    [Range(typeof(decimal), "0.01", "1000000000000000")]
    public decimal Amount { get; init; }

    [Required, StringLength(200)]
    public string Reference { get; init; } = "";

    [Required, StringLength(200)]
    public string Issuer { get; init; } = "";
}

public sealed record CommissionPolicyResponse(
    Guid Id,
    Guid SellerId,
    decimal Rate,
    string Terms,
    DateTimeOffset CreatedAt,
    DateTimeOffset? AcceptedAt
);

public sealed record CommissionEntryResponse(
    decimal BaseChange,
    decimal ChargeChange,
    string Reason,
    DateTimeOffset CreatedAt
);

public sealed record CommissionReceiptResponse(
    decimal Amount,
    string Reference,
    string Issuer,
    DateTimeOffset CreatedAt
);

public sealed record CommissionResponse(
    Guid OrderId,
    string Currency,
    decimal? Rate,
    decimal ActualCollected,
    decimal Charge,
    decimal Paid,
    decimal Outstanding,
    decimal SellerCredit,
    IReadOnlyList<CommissionEntryResponse> Entries,
    IReadOnlyList<CommissionReceiptResponse> Receipts
)
{
    public bool OrderCompleted { get; init; }
}
