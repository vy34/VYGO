using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Catalog.Services;

/// <summary>
/// Builds the public market pulse from marketplace activity: confirmed orders and submitted RFQs rank the
/// trending products, while RFQs, orders and sourcing requests per category show where demand is heading.
/// The result is shared by all visitors and cached for a few minutes.
/// </summary>
public sealed partial class MarketTrendService(
    VygoDbContext db,
    ICatalogService catalog,
    IMemoryCache cache,
    TimeProvider clock
) : IMarketTrendService
{
    public const int WindowDays = 30;
    public const int ProductCount = 10;
    public const int NewListingCount = 3;

    /// <summary>Calendar months (UTC) in each product's activity series, including the current month.</summary>
    public const int MonthCount = 6;
    public const int UpcomingMonths = 3;
    public const int NextTrendCount = 6;

    /// <summary>Least demand, scheduled needs and open requests together before a category can be suggested.</summary>
    public const int NextTrendMinEvidence = 3;

    /// <summary>Months forecast after the current one.</summary>
    public const int ForecastMonths = 2;

    /// <summary>Least damped forecast rise, in percent, for a category to be suggested.</summary>
    public const int NextTrendMinRise = 5;

    // Holt's smoothing: level, trend, and the damping that keeps a short series from extrapolating wildly.
    private const double Alpha = 0.6;
    private const double Beta = 0.5;
    private const double Damping = 0.9;

    /// <summary>Added to the base when ranking, so a category going from 1 to 3 does not outrank real volume.</summary>
    private const double RankDamping = 5;

    /// <summary>z for a two-sided 80% range.</summary>
    private const double RangeZ = 1.28;
    private const int OrderWeight = 3;
    public const string CacheKey = "catalog:market-trends";
    private static readonly TimeSpan CacheFor = TimeSpan.FromMinutes(10);

    public async Task<MarketTrendsResponse> GetAsync(CancellationToken ct)
    {
        if (cache.TryGetValue(CacheKey, out MarketTrendsResponse? cached) && cached is not null)
            return cached;
        var result = await BuildAsync(ct);
        cache.Set(
            CacheKey,
            result,
            new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = CacheFor, Size = 1 }
        );
        return result;
    }

    /// <summary>Start (UTC) of the oldest month in the activity series.</summary>
    public static DateTimeOffset FirstMonth(DateTimeOffset now) =>
        new DateTimeOffset(now.UtcDateTime.Year, now.UtcDateTime.Month, 1, 0, 0, 0, TimeSpan.Zero).AddMonths(
            -(MonthCount - 1)
        );

    private sealed record Signal(DateTimeOffset At, Guid? ProductId, string? CategoryCode, bool Order);

    private async Task<MarketTrendsResponse> BuildAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var today = DateOnly.FromDateTime(now.UtcDateTime);
        var current = now.AddDays(-WindowDays);
        var previous = now.AddDays(-2 * WindowDays);
        var since = new[] { previous, FirstMonth(now) }.Min();

        var orderLines = await (
            from line in db.Set<SalesLine>().AsNoTracking()
            join document in db.Set<SalesDocument>().AsNoTracking() on line.DocumentId equals document.Id
            where
                document.Kind == "Order"
                && (document.State == "Accepted" || document.State == "Closed")
                && document.CreatedAt >= since
            select new
            {
                document.Id,
                document.CreatedAt,
                line.ProductId,
                line.PurchasedCategoryCode,
            }
        ).ToListAsync(ct);

        var rfqs = await db
            .Rfqs.AsNoTracking()
            .Where(r => r.SubmittedAt != null && r.SubmittedAt >= since)
            .Select(r => new
            {
                r.Id,
                SubmittedAt = r.SubmittedAt!.Value,
                r.ItemsJson,
            })
            .ToListAsync(ct);

        var sourcing = await db.Set<SourcingRequest>()
            .AsNoTracking()
            .Where(r => r.CreatedAt >= since || (r.ClosedAt == null && r.NeededOn != null && r.NeededOn >= today))
            .Select(r => new
            {
                r.CreatedAt,
                r.CategoryCode,
                r.NeededOn,
                r.ClosedAt,
            })
            .ToListAsync(ct);

        var horizonEnd = new DateOnly(today.Year, today.Month, 1).AddMonths(UpcomingMonths);
        var upcomingOrders = await (
            from line in db.Set<SalesLine>().AsNoTracking()
            join document in db.Set<SalesDocument>().AsNoTracking() on line.DocumentId equals document.Id
            let due = document.RequestedDeliveryOn ?? document.NeededOn ?? document.ShipByOn
            where
                document.Kind == "Order"
                && document.State == "Accepted"
                && document.CompletedAt == null
                && due != null
                && due >= today
                && due < horizonEnd
            select new
            {
                document.Id,
                Due = due!.Value,
                line.ProductId,
                line.PurchasedCategoryCode,
            }
        ).ToListAsync(ct);

        // One RFQ asks for a product once, however many lines repeat it.
        var rfqItems = rfqs.SelectMany(r =>
                ReadItems(r.ItemsJson)
                    .Where(i => i.ProductId.HasValue)
                    .Select(i => i.ProductId!.Value)
                    .Distinct()
                    .Select(product => new { r.SubmittedAt, Product = product })
            )
            .ToList();

        var productIds = orderLines
            .Select(x => x.ProductId)
            .Concat(upcomingOrders.Select(x => x.ProductId))
            .OfType<Guid>()
            .Concat(rfqItems.Select(x => x.Product))
            .Distinct()
            .ToList();
        var productCategories = await db
            .Products.AsNoTracking()
            .Where(p => productIds.Contains(p.Id))
            .Select(p => new { p.Id, p.CategoryCode })
            .ToDictionaryAsync(p => p.Id, p => p.CategoryCode, ct);
        string? CategoryOf(Guid? product, string? purchased) =>
            !string.IsNullOrEmpty(purchased) ? purchased
            : product is { } id && productCategories.TryGetValue(id, out var code) ? code
            : null;

        // Several lines of the same order for one product count as one order of it.
        var signals = orderLines
            .GroupBy(x => (x.Id, x.ProductId, Category: CategoryOf(x.ProductId, x.PurchasedCategoryCode)))
            .Select(g => new Signal(g.First().CreatedAt, g.Key.ProductId, g.Key.Category, true))
            .Concat(rfqItems.Select(x => new Signal(x.SubmittedAt, x.Product, CategoryOf(x.Product, null), false)))
            .ToList();

        var categories = await db
            .SupplierCategories.AsNoTracking()
            .OrderBy(c => c.SortOrder)
            .ToDictionaryAsync(c => c.Code, c => new SupplierTag(c.Code, c.NameVi, c.NameEn), ct);

        var openRequests = await db.Set<SourcingRequest>()
            .AsNoTracking()
            .Where(r => r.ClosedAt == null)
            .GroupBy(r => r.CategoryCode)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        var listings = await db
            .Products.AsNoTracking()
            .Where(p => p.Status == ProductStatus.Published && p.Seller.Status == SellerProfileStatus.Published)
            .GroupBy(p => p.CategoryCode)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        var sellers = await db
            .Products.AsNoTracking()
            .Where(p => p.Status == ProductStatus.Published && p.Seller.Status == SellerProfileStatus.Published)
            .GroupBy(p => p.CategoryCode)
            .Select(g => new { g.Key, Count = g.Select(p => p.SellerProfileId).Distinct().Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        var products = await TrendingProducts(signals, now, current, previous, ct);
        var needs = sourcing
            .Where(s => s.ClosedAt == null && s.NeededOn is { } on && on >= today && on < horizonEnd)
            .Select(s => (On: s.NeededOn!.Value, Category: s.CategoryCode))
            .Concat(
                upcomingOrders
                    .Select(o => (o.Id, o.Due, Category: CategoryOf(o.ProductId, o.PurchasedCategoryCode)))
                    .Where(o => o.Category is not null)
                    .Distinct()
                    .Select(o => (On: o.Due, Category: o.Category!))
            )
            .ToList();
        var categoryTrends = CategoryTrends(
            signals,
            sourcing.Select(s => (s.CreatedAt, s.CategoryCode)).ToList(),
            needs,
            categories,
            openRequests,
            listings,
            current,
            previous,
            today,
            horizonEnd,
            out var upcoming
        );

        var summary = new MarketTrendSummary(
            await db.Products.CountAsync(
                p => p.Status == ProductStatus.Published && p.Seller.Status == SellerProfileStatus.Published,
                ct
            ),
            await db.SellerProfiles.CountAsync(p => p.Status == SellerProfileStatus.Published, ct),
            orderLines.Where(x => x.CreatedAt >= current).Select(x => x.Id).Distinct().Count(),
            orderLines
                .Where(x => x.CreatedAt >= previous && x.CreatedAt < current)
                .Select(x => x.Id)
                .Distinct()
                .Count(),
            rfqs.Count(r => r.SubmittedAt >= current),
            rfqs.Count(r => r.SubmittedAt >= previous && r.SubmittedAt < current),
            await db.Set<SourcingRequest>().CountAsync(r => r.ClosedAt == null, ct)
        );

        var first = FirstMonth(now);
        var monthlyDemand = signals
            .Where(s => s.CategoryCode is not null)
            .Select(s => (s.At, Category: s.CategoryCode!))
            .Concat(sourcing.Select(s => (At: s.CreatedAt, Category: s.CategoryCode)))
            .Select(x => (x.Category, Month: MonthIndex(first, x.At)))
            .Where(x => x.Month is >= 0 and < MonthCount)
            .GroupBy(x => x.Category)
            .ToDictionary(
                g => g.Key,
                g =>
                {
                    var series = new int[MonthCount];
                    foreach (var (_, month) in g)
                        series[month]++;
                    return (IReadOnlyList<int>)series;
                }
            );
        var thisMonth = new DateOnly(today.Year, today.Month, 1);
        var scheduled = needs
            .GroupBy(x => x.Category)
            .ToDictionary(
                g => g.Key,
                g =>
                {
                    var byMonth = new int[UpcomingMonths];
                    foreach (var (on, _) in g)
                    {
                        var offset = (on.Year - thisMonth.Year) * 12 + on.Month - thisMonth.Month;
                        if (offset is >= 0 and < UpcomingMonths)
                            byMonth[offset]++;
                    }
                    return (IReadOnlyList<int>)byMonth;
                }
            );
        var nextTrends = NextTrends(categoryTrends, monthlyDemand, scheduled, sellers, products, now);

        var newListings = await catalog.NewestAsync(NewListingCount, [], ct);
        return new(now, WindowDays, summary, products, newListings, categoryTrends, upcoming, nextTrends);
    }
}
