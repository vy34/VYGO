using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Catalog.Services;

/// <summary>
/// Builds the public market pulse from marketplace activity: confirmed orders and submitted RFQs rank the
/// trending products, while RFQs, orders and sourcing requests per category show where demand is heading.
/// The result is shared by all visitors and cached for a few minutes.
/// </summary>
public sealed class MarketTrendService(
    VygoDbContext db,
    ICatalogService catalog,
    IMemoryCache cache,
    TimeProvider clock
) : IMarketTrendService
{
    public const int WindowDays = 30;
    public const int ProductCount = 10;
    public const int NewListingCount = 3;
    public const int CategoryCount = 6;
    public const int WeekCount = 8;
    public const int UpcomingMonths = 3;
    private const int OrderWeight = 3;
    public const string CacheKey = "catalog:market-trends";
    private static readonly TimeSpan CacheFor = TimeSpan.FromMinutes(10);

    public async Task<MarketTrendsResponse> GetAsync(CancellationToken ct)
    {
        if (cache.TryGetValue(CacheKey, out MarketTrendsResponse? cached) && cached is not null)
            return cached;
        var result = await BuildAsync(ct);
        cache.Set(CacheKey, result, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = CacheFor, Size = 1 });
        return result;
    }

    private sealed record Signal(DateTimeOffset At, Guid? ProductId, string? CategoryCode, bool Order);

    private async Task<MarketTrendsResponse> BuildAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var today = DateOnly.FromDateTime(now.UtcDateTime);
        var current = now.AddDays(-WindowDays);
        var previous = now.AddDays(-2 * WindowDays);
        var since = new[] { previous, now.AddDays(-7 * WeekCount) }.Min();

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
            .Select(r => new { r.Id, SubmittedAt = r.SubmittedAt!.Value, r.ItemsJson })
            .ToListAsync(ct);

        var sourcing = await db
            .Set<SourcingRequest>()
            .AsNoTracking()
            .Where(r => r.CreatedAt >= previous || (r.ClosedAt == null && r.NeededOn != null && r.NeededOn >= today))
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

        var openRequests = await db
            .Set<SourcingRequest>()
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

        var products = await TrendingProducts(signals, now, current, previous, ct);
        var categoryTrends = CategoryTrends(
            signals,
            sourcing.Select(s => (s.CreatedAt, s.CategoryCode)).ToList(),
            sourcing
                .Where(s => s.ClosedAt == null && s.NeededOn is { } on && on >= today && on < horizonEnd)
                .Select(s => (s.NeededOn!.Value, s.CategoryCode))
                .Concat(
                    upcomingOrders
                        .Select(o => (o.Id, o.Due, Category: CategoryOf(o.ProductId, o.PurchasedCategoryCode)))
                        .Where(o => o.Category is not null)
                        .Distinct()
                        .Select(o => (o.Due, o.Category!))
                )
                .ToList(),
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
            orderLines.Where(x => x.CreatedAt >= previous && x.CreatedAt < current).Select(x => x.Id).Distinct().Count(),
            rfqs.Count(r => r.SubmittedAt >= current),
            rfqs.Count(r => r.SubmittedAt >= previous && r.SubmittedAt < current),
            await db.Set<SourcingRequest>().CountAsync(r => r.ClosedAt == null, ct)
        );

        var newListings = await catalog.NewestAsync(NewListingCount, [], ct);
        return new(now, WindowDays, summary, products, newListings, categoryTrends, upcoming);
    }

    private async Task<IReadOnlyList<TrendingProduct>> TrendingProducts(
        IReadOnlyList<Signal> signals,
        DateTimeOffset now,
        DateTimeOffset current,
        DateTimeOffset previous,
        CancellationToken ct
    )
    {
        var ranked = signals
            .Where(s => s.ProductId.HasValue)
            .GroupBy(s => s.ProductId!.Value)
            .Select(g =>
            {
                var recent = g.Where(s => s.At >= current).ToList();
                var orders = recent.Count(s => s.Order);
                var rfqs = recent.Count - orders;
                var before = g.Count(s => s.At >= previous && s.At < current);
                var weekly = new int[WeekCount];
                foreach (var signal in g)
                {
                    var week = (int)((now - signal.At).TotalDays / 7);
                    if (week is >= 0 and < WeekCount)
                        weekly[WeekCount - 1 - week]++;
                }
                return new
                {
                    Id = g.Key,
                    Orders = orders,
                    Rfqs = rfqs,
                    Current = recent.Count,
                    Previous = before,
                    Score = orders * OrderWeight + rfqs,
                    Weekly = weekly,
                };
            })
            .Where(x => x.Score > 0)
            .OrderByDescending(x => x.Score)
            .ThenByDescending(x => x.Current - x.Previous)
            .ThenBy(x => x.Id)
            // Extra candidates cover products that were hidden since their activity.
            .Take(ProductCount * 3)
            .ToList();

        var visible = await catalog.ListAsync(ranked.Select(x => x.Id).ToList(), ct);
        var byId = ranked.ToDictionary(x => x.Id);
        var result = visible
            .Take(ProductCount)
            .Select(
                (product, index) =>
                {
                    var stats = byId[product.Id];
                    return new TrendingProduct(
                        index + 1,
                        product,
                        "activity",
                        stats.Orders,
                        stats.Rfqs,
                        stats.Previous,
                        stats.Current,
                        Growth(stats.Current, stats.Previous),
                        stats.Weekly
                    );
                }
            )
            .ToList();

        if (result.Count < ProductCount)
        {
            var fresh = await catalog.NewestAsync(
                ProductCount - result.Count,
                result.Select(x => x.Product.Id).ToList(),
                ct
            );
            result.AddRange(
                fresh.Select(
                    (product, index) =>
                        new TrendingProduct(
                            result.Count + index + 1,
                            product,
                            "new",
                            0,
                            0,
                            0,
                            0,
                            null,
                            new int[WeekCount]
                        )
                )
            );
        }
        return result;
    }

    private static IReadOnlyList<CategoryTrend> CategoryTrends(
        IReadOnlyList<Signal> signals,
        IReadOnlyList<(DateTimeOffset At, string Category)> sourcing,
        IReadOnlyList<(DateOnly On, string Category)> needs,
        IReadOnlyDictionary<string, SupplierTag> categories,
        IReadOnlyDictionary<string, int> openRequests,
        IReadOnlyDictionary<string, int> listings,
        DateTimeOffset current,
        DateTimeOffset previous,
        DateOnly today,
        DateOnly horizonEnd,
        out IReadOnlyList<UpcomingDemandMonth> upcoming
    )
    {
        var demand = signals
            .Where(s => s.CategoryCode is not null)
            .Select(s => (s.At, Category: s.CategoryCode!))
            .Concat(sourcing)
            .Where(x => categories.ContainsKey(x.Category))
            .ToList();
        var knownNeeds = needs.Where(x => categories.ContainsKey(x.Category)).ToList();

        var trends = categories
            .Keys.Select(code =>
            {
                var now = demand.Count(x => x.Category == code && x.At >= current);
                var before = demand.Count(x => x.Category == code && x.At >= previous && x.At < current);
                var due = knownNeeds.Where(x => x.Category == code).Select(x => x.On).Order().ToList();
                var growth = Growth(now, before);
                var orders = signals.Count(s => s.Order && s.CategoryCode == code && s.At >= current);
                return new CategoryTrend(
                    categories[code],
                    now,
                    before,
                    growth,
                    due.Count,
                    due.Count > 0 ? due[0] : null,
                    Outlook(now, before, growth, due.Count),
                    orders,
                    openRequests.GetValueOrDefault(code),
                    listings.GetValueOrDefault(code)
                );
            })
            .Where(x => x.CurrentDemand + x.PreviousDemand + x.UpcomingNeeds + x.OpenRequests > 0)
            // Future needs weigh more: they say what buyers will purchase next.
            .OrderByDescending(x => (x.UpcomingNeeds + x.OpenRequests) * 2 + x.CurrentDemand)
            .ThenByDescending(x => x.CurrentDemand - x.PreviousDemand)
            .ThenBy(x => x.Category.Code)
            .Take(CategoryCount)
            .ToList();

        var firstMonth = new DateOnly(today.Year, today.Month, 1);
        upcoming = Enumerable
            .Range(0, UpcomingMonths)
            .Select(offset =>
            {
                var start = firstMonth.AddMonths(offset);
                var end = start.AddMonths(1) < horizonEnd ? start.AddMonths(1) : horizonEnd;
                var inMonth = knownNeeds.Where(x => x.On >= start && x.On < end).ToList();
                var top = inMonth
                    .GroupBy(x => x.Category)
                    .OrderByDescending(g => g.Count())
                    .ThenBy(g => g.Key)
                    .Select(g => categories[g.Key])
                    .FirstOrDefault();
                return new UpcomingDemandMonth(start.ToString("yyyy-MM"), inMonth.Count, top);
            })
            .ToList();
        return trends;
    }

    internal static decimal? Growth(int current, int previous) =>
        previous == 0 ? (current > 0 ? null : 0m) : Math.Round((current - previous) * 100m / previous, 1);

    internal static string Outlook(int current, int previous, decimal? growth, int upcoming) =>
        growth is null && current > 0 ? "rising"
        : growth >= 15 || upcoming > 0 && current >= previous && current > 0 ? "rising"
        : growth <= -15 ? "cooling"
        : "steady";

    private static RfqItemRequest[] ReadItems(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<RfqItemRequest[]>(json) ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }
}
