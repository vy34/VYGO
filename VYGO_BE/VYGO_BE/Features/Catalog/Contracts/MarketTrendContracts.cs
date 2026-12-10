using VYGO.Api.Features.Suppliers.Contracts;

namespace VYGO.Api.Features.Catalog.Contracts;

/// <summary>
/// Public market pulse for the home page. Every figure comes from marketplace activity (confirmed orders,
/// submitted RFQs and open sourcing requests); nothing is estimated from outside data.
/// </summary>
public sealed record MarketTrendsResponse(
    DateTimeOffset GeneratedAt,
    int WindowDays,
    MarketTrendSummary Summary,
    IReadOnlyList<TrendingProduct> Products,
    IReadOnlyList<ProductResponse> NewListings,
    IReadOnlyList<CategoryTrend> Categories,
    IReadOnlyList<UpcomingDemandMonth> Upcoming
);

public sealed record MarketTrendSummary(
    int PublishedProducts,
    int PublishedSuppliers,
    int ConfirmedOrders,
    int PreviousConfirmedOrders,
    int Rfqs,
    int PreviousRfqs,
    int OpenSourcingRequests
);

/// <param name="Signal">"activity" when ranked by orders and RFQs; "new" when it fills the list as a fresh listing.</param>
/// <param name="Weekly">Orders plus RFQ requests per week, oldest first.</param>
public sealed record TrendingProduct(
    int Rank,
    ProductResponse Product,
    string Signal,
    int Orders,
    int Rfqs,
    int PreviousActivity,
    int CurrentActivity,
    decimal? GrowthPercent,
    IReadOnlyList<int> Weekly
);

/// <param name="Outlook">rising, steady or cooling.</param>
/// <param name="Orders">Confirmed orders in the window (each order counts once per product).</param>
/// <param name="OpenRequests">Buyers' sourcing requests still open: demand sellers can answer now.</param>
/// <param name="Listings">Published products: supply buyers can source from now.</param>
public sealed record CategoryTrend(
    SupplierTag Category,
    int CurrentDemand,
    int PreviousDemand,
    decimal? GrowthPercent,
    int UpcomingNeeds,
    DateOnly? NextNeededOn,
    string Outlook,
    int Orders,
    int OpenRequests,
    int Listings
);

public sealed record UpcomingDemandMonth(string Month, int Needs, SupplierTag? TopCategory);

public interface IMarketTrendService
{
    Task<MarketTrendsResponse> GetAsync(CancellationToken ct);
}
