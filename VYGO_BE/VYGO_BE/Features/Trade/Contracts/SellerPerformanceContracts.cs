namespace VYGO.Api.Features.Trade.Contracts;

/// <summary>Money on the seller's confirmed orders in one currency.</summary>
public sealed record SellerPerformanceMoney(
    string Currency,
    int Orders,
    /// <summary>What the confirmed orders are worth.</summary>
    decimal Ordered,
    /// <summary>Cash received net of refunds.</summary>
    decimal Collected,
    /// <summary>Still to be collected on those orders.</summary>
    decimal Outstanding,
    /// <summary>Installments past their due date, across all open orders.</summary>
    decimal Overdue,
    /// <summary>Installments due today or within the next 30 days.</summary>
    decimal DueSoon
);

/// <summary>Quote requests received in the period and how far they got.</summary>
public sealed record SellerPerformanceConversion(
    int Requests,
    int Quoted,
    int Won,
    /// <summary>Median hours from a request arriving to the first quotation sent; null without quotes.</summary>
    double? MedianResponseHours
);

public sealed record SellerTopProduct(string Name, string Unit, string Currency, decimal Quantity, decimal Value, int Orders);

public sealed record SellerProductQuantity(string Unit, decimal Quantity);

public sealed record SellerProductOrderValue(string Currency, decimal Value);

public sealed record SellerProductPerformance(
    Guid ProductId,
    string NameVi,
    string? NameEn,
    string Status,
    bool IsPublic,
    int Orders,
    int QuoteRequests,
    IReadOnlyList<SellerProductQuantity> Quantities,
    IReadOnlyList<SellerProductOrderValue> OrderValues
);

public sealed record SellerDestination(string Destination, int Orders);

public sealed record SellerPerformanceResponse(
    int Months,
    IReadOnlyList<SellerPerformanceMoney> Money,
    SellerPerformanceConversion Conversion,
    IReadOnlyList<SellerTopProduct> TopProducts,
    IReadOnlyList<SellerDestination> Destinations,
    int Buyers,
    int RepeatBuyers
)
{
    public IReadOnlyList<SellerProductPerformance> Products { get; init; } = [];
    public int UnassignedProductOrders { get; init; }
}
