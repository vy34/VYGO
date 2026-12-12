namespace VYGO.Api.Features.Trade.Contracts;

/// <summary>Money on the buyer's confirmed orders in one currency.</summary>
public sealed record BuyerPerformanceMoney(
    string Currency,
    int Orders,
    /// <summary>What the confirmed orders are worth.</summary>
    decimal Ordered,
    /// <summary>Cash paid to suppliers net of refunds.</summary>
    decimal Paid,
    /// <summary>Still to be paid on those orders.</summary>
    decimal Outstanding,
    /// <summary>Installments past their due date, across all open orders.</summary>
    decimal Overdue,
    /// <summary>Installments due today or within the next 30 days.</summary>
    decimal DueSoon
);

/// <summary>Quote requests the buyer sent in the period and how far they got.</summary>
public sealed record BuyerPerformanceSourcing(
    int Requests,
    int Quoted,
    int Ordered,
    /// <summary>Median hours from a request being sent to the first quotation received; null without quotes.</summary>
    double? MedianResponseHours
);

public sealed record BuyerTopPurchase(string Name, string Unit, string Currency, decimal Quantity, decimal Value, int Orders);

public sealed record BuyerTopSupplier(Guid SellerProfileId, string Name, int Orders);

public sealed record BuyerPerformanceResponse(
    int Months,
    IReadOnlyList<BuyerPerformanceMoney> Money,
    BuyerPerformanceSourcing Sourcing,
    IReadOnlyList<BuyerTopPurchase> TopPurchases,
    IReadOnlyList<BuyerTopSupplier> TopSuppliers,
    int Suppliers,
    int RepeatSuppliers
);
