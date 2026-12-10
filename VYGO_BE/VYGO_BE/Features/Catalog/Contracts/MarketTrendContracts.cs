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
    IReadOnlyList<UpcomingDemandMonth> Upcoming,
    IReadOnlyList<NextTrend> NextTrends
);

/// <summary>
/// A category whose demand is forecast to rise. The forecast comes from the category's own monthly demand on VYGO
/// (Holt's damped-trend smoothing), never from outside data; it is an estimate with a range, not a promise.
/// </summary>
/// <param name="Score">Ranking score: the forecast rise over the next months in percent, damped for small categories.</param>
/// <param name="Reasons">
/// Supporting signals, strongest first: scheduled-demand (buyers need it on a date in the coming months),
/// demand-gap (open requests and scheduled needs exceed listings), momentum (demand grew against the previous
/// window), steady-climb (demand rose over the completed months of the series).
/// </param>
/// <param name="Monthly">Category demand per calendar month (UTC), oldest first; the last entry is the current month so far.</param>
/// <param name="CurrentMonthEstimate">The current month's demand when it ends: what has come in, plus the rest of the month at last month's pace.</param>
/// <param name="ForecastGrowthPercent">Average forecast of the coming months against the current month estimate; null when the estimate is zero.</param>
/// <param name="Forecast">The coming months, nearest first.</param>
/// <param name="TopProduct">The most active trending product in the category, when one is in the ranking.</param>
/// <param name="Stage">breakout (demand appeared or tripled from a small base), rising (up 15% or more over 30 days) or steady (forecast to rise while the last 30 days held level).</param>
/// <param name="QuarterGrowthPercent">The last three months (the current one estimated) against the three before; null when the earlier three had none.</param>
/// <param name="Sellers">Published sellers with a published product in the category.</param>
/// <param name="Competition">low, medium or high: demand (30-day demand, open requests and scheduled needs) per seller.</param>
public sealed record NextTrend(
    int Rank,
    SupplierTag Category,
    int Score,
    IReadOnlyList<string> Reasons,
    IReadOnlyList<int> Monthly,
    int CurrentMonthEstimate,
    decimal? ForecastGrowthPercent,
    IReadOnlyList<ForecastMonth> Forecast,
    int CurrentDemand,
    int PreviousDemand,
    decimal? GrowthPercent,
    int UpcomingNeeds,
    DateOnly? NextNeededOn,
    int OpenRequests,
    int Listings,
    ProductResponse? TopProduct,
    string Stage,
    decimal? QuarterGrowthPercent,
    int Sellers,
    string Competition
);

/// <summary>Forecast demand (orders, quote requests and sourcing requests) for one calendar month.</summary>
/// <param name="Month">yyyy-MM (UTC).</param>
/// <param name="Low">Lower end of the likely range (about 80%); never below the needs already scheduled.</param>
/// <param name="Scheduled">Needs buyers have already scheduled for the month; the forecast never falls below them.</param>
public sealed record ForecastMonth(string Month, int Expected, int Low, int High, int Scheduled);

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
/// <param name="Monthly">Orders plus RFQ requests per calendar month (UTC), oldest first; the last entry is the current month.</param>
public sealed record TrendingProduct(
    int Rank,
    ProductResponse Product,
    string Signal,
    int Orders,
    int Rfqs,
    int PreviousActivity,
    int CurrentActivity,
    decimal? GrowthPercent,
    IReadOnlyList<int> Monthly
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
