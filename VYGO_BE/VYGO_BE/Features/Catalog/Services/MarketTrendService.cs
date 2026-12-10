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
        cache.Set(CacheKey, result, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = CacheFor, Size = 1 });
        return result;
    }

    /// <summary>Start (UTC) of the oldest month in the activity series.</summary>
    public static DateTimeOffset FirstMonth(DateTimeOffset now) =>
        new DateTimeOffset(now.UtcDateTime.Year, now.UtcDateTime.Month, 1, 0, 0, 0, TimeSpan.Zero).AddMonths(-(MonthCount - 1));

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
            .Select(r => new { r.Id, SubmittedAt = r.SubmittedAt!.Value, r.ItemsJson })
            .ToListAsync(ct);

        var sourcing = await db
            .Set<SourcingRequest>()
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
            orderLines.Where(x => x.CreatedAt >= previous && x.CreatedAt < current).Select(x => x.Id).Distinct().Count(),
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
                var first = FirstMonth(now);
                var monthly = new int[MonthCount];
                foreach (var signal in g)
                {
                    var month = MonthIndex(first, signal.At);
                    if (month is >= 0 and < MonthCount)
                        monthly[month]++;
                }
                return new
                {
                    Id = g.Key,
                    Orders = orders,
                    Rfqs = rfqs,
                    Current = recent.Count,
                    Previous = before,
                    Score = orders * OrderWeight + rfqs,
                    Monthly = monthly,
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
                        stats.Monthly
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
                            new int[MonthCount]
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
            // Every category is listed, quiet ones included, so buyers and sellers see the whole market.
            // Future needs weigh more: they say what buyers will purchase next.
            .OrderByDescending(x => (x.UpcomingNeeds + x.OpenRequests) * 2 + x.CurrentDemand)
            .ThenByDescending(x => x.CurrentDemand - x.PreviousDemand)
            .ThenByDescending(x => x.Listings)
            .ThenBy(x => x.Category.Code)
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

    private static int MonthIndex(DateTimeOffset first, DateTimeOffset at)
    {
        var utc = at.UtcDateTime;
        return (utc.Year - first.Year) * 12 + utc.Month - first.Month;
    }

    /// <summary>
    /// Suggests the categories whose demand is forecast to rise most over the coming months. Each category's monthly
    /// demand is forecast on its own; the rise is measured against the current month's estimate and damped for small
    /// categories, so a jump from one request to three is not ranked above real volume.
    /// </summary>
    public static IReadOnlyList<NextTrend> NextTrends(
        IReadOnlyList<CategoryTrend> categories,
        IReadOnlyDictionary<string, IReadOnlyList<int>> monthlyDemand,
        IReadOnlyDictionary<string, IReadOnlyList<int>> scheduled,
        IReadOnlyDictionary<string, int> sellers,
        IReadOnlyList<TrendingProduct> products,
        DateTimeOffset now
    )
    {
        var empty = new int[MonthCount];
        var noNeeds = new int[UpcomingMonths];
        var utc = now.UtcDateTime;
        var days = DateTime.DaysInMonth(utc.Year, utc.Month);
        // Share of the current month that has passed, counted to the hour.
        var elapsed = Math.Clamp((utc.Day - 1 + utc.TimeOfDay.TotalDays) / days, 0, 1);
        var thisMonth = new DateOnly(utc.Year, utc.Month, 1);

        return categories
            .Select(item =>
            {
                var monthly = monthlyDemand.GetValueOrDefault(item.Category.Code) ?? empty;
                var needs = scheduled.GetValueOrDefault(item.Category.Code) ?? noNeeds;
                var (estimate, ahead) = Forecast(monthly, elapsed, needs);
                var forecast = ahead
                    .Select(
                        (x, index) =>
                            new ForecastMonth(
                                thisMonth.AddMonths(index + 1).ToString("yyyy-MM"),
                                x.Expected,
                                x.Low,
                                x.High,
                                needs.Count > index + 1 ? needs[index + 1] : 0
                            )
                    )
                    .ToList();
                var average = forecast.Average(x => (double)x.Expected);
                var rise = (average - estimate) / (estimate + RankDamping) * 100;

                var completed = monthly.Take(monthly.Count - 1).ToList();
                var slope = Slope(completed);
                var gap = Math.Max(0, item.OpenRequests + item.UpcomingNeeds - item.Listings);
                var reasons = new List<string>();
                if (item.UpcomingNeeds > 0)
                    reasons.Add("scheduled-demand");
                if (gap > 0)
                    reasons.Add("demand-gap");
                if (
                    item.CurrentDemand > item.PreviousDemand
                    && (item.GrowthPercent is null || item.GrowthPercent >= 15)
                )
                    reasons.Add("momentum");
                if (slope >= 0.5 && completed.Count(x => x > 0) >= 3)
                    reasons.Add("steady-climb");

                var evidence = item.CurrentDemand + item.UpcomingNeeds + item.OpenRequests;
                var sellerCount = sellers.GetValueOrDefault(item.Category.Code);
                // Three months up to now (this month estimated) against the three before them.
                var recentQuarter = completed.TakeLast(2).Sum() + estimate;
                var priorQuarter = completed.SkipLast(2).TakeLast(3).Sum();
                return new
                {
                    Stage = Stage(item.CurrentDemand, item.PreviousDemand, item.GrowthPercent),
                    Quarter = Growth(recentQuarter, priorQuarter),
                    Sellers = sellerCount,
                    Competition = Competition(evidence, sellerCount),
                    Item = item,
                    Monthly = monthly,
                    Estimate = estimate,
                    Forecast = forecast,
                    Average = average,
                    Reasons = reasons,
                    Score = (int)Math.Round(rise, MidpointRounding.AwayFromZero),
                    Eligible = evidence >= NextTrendMinEvidence && rise >= NextTrendMinRise,
                };
            })
            .Where(x => x.Eligible)
            .OrderByDescending(x => x.Score)
            .ThenByDescending(x => x.Average)
            .ThenBy(x => x.Item.Category.Code)
            .Take(NextTrendCount)
            .Select(
                (x, index) =>
                    new NextTrend(
                        index + 1,
                        x.Item.Category,
                        x.Score,
                        x.Reasons,
                        x.Monthly,
                        x.Estimate,
                        x.Estimate == 0
                            ? null
                            : Math.Round((decimal)((x.Average - x.Estimate) * 100 / x.Estimate), 1),
                        x.Forecast,
                        x.Item.CurrentDemand,
                        x.Item.PreviousDemand,
                        x.Item.GrowthPercent,
                        x.Item.UpcomingNeeds,
                        x.Item.NextNeededOn,
                        x.Item.OpenRequests,
                        x.Item.Listings,
                        products
                            .FirstOrDefault(p =>
                                p.Signal == "activity" && p.Product.Category.Code == x.Item.Category.Code
                            )
                            ?.Product,
                        x.Stage,
                        x.Quarter,
                        x.Sellers,
                        x.Competition
                    )
            )
            .ToList();
    }

    /// <summary>
    /// breakout when demand appears or at least triples from a small base (like a search "breakout"), rising when it
    /// grew 15% or more, otherwise steady: the forecast rises while the last 30 days held level.
    /// </summary>
    internal static string Stage(int current, int previous, decimal? growth) =>
        (growth is null && current >= 5) || growth >= 200 ? "breakout"
        : growth >= 15 ? "rising"
        : "steady";

    /// <summary>Demand per seller: 5 or more is little competition, under 2 is crowded. No seller at all is open ground.</summary>
    internal static string Competition(int demand, int sellers)
    {
        if (sellers == 0)
            return "low";
        var perSeller = (double)demand / sellers;
        return perSeller >= 5 ? "low"
            : perSeller >= 2 ? "medium"
            : "high";
    }

    /// <summary>
    /// Forecasts monthly demand. The current month is first completed: what has come in, plus the rest of the month at
    /// the last full month's pace. Holt's damped-trend smoothing then runs over the series and projects
    /// <see cref="ForecastMonths"/> months ahead. The range widens with the horizon from the model's own one-step
    /// errors (at least Poisson noise); no month falls below the needs already scheduled for it.
    /// </summary>
    /// <param name="monthly">Demand per month, oldest first; the last entry is the current month so far.</param>
    /// <param name="elapsed">Share of the current month that has passed, 0 to 1.</param>
    /// <param name="scheduled">Needs scheduled for the current month and the months after it.</param>
    public static (int Estimate, IReadOnlyList<(int Expected, int Low, int High)> Ahead) Forecast(
        IReadOnlyList<int> monthly,
        double elapsed,
        IReadOnlyList<int> scheduled
    )
    {
        int Needs(int offset) => offset < scheduled.Count ? scheduled[offset] : 0;
        var lastFull = monthly.Count > 1 ? monthly[^2] : 0;
        var estimate = Math.Max(
            Needs(0),
            (int)Math.Round(monthly[^1] + (1 - elapsed) * lastFull, MidpointRounding.AwayFromZero)
        );
        var series = monthly.Take(monthly.Count - 1).Select(x => (double)x).Append(estimate).ToList();

        // Start where the category's activity starts: leading empty months say nothing about its trend.
        var start = series.FindIndex(x => x > 0);
        if (start < 0)
            start = series.Count - 1;
        var level = series[start];
        var trend = start + 1 < series.Count ? series[start + 1] - series[start] : 0.0;
        var errors = new List<double>();
        for (var t = start + 1; t < series.Count; t++)
        {
            var predicted = level + Damping * trend;
            errors.Add(series[t] - predicted);
            var previous = level;
            level = Alpha * series[t] + (1 - Alpha) * predicted;
            trend = Beta * (level - previous) + (1 - Beta) * Damping * trend;
        }
        var rmse = errors.Count > 0 ? Math.Sqrt(errors.Average(e => e * e)) : 0;

        var ahead = new List<(int, int, int)>();
        var damping = 0.0;
        for (var h = 1; h <= ForecastMonths; h++)
        {
            damping += Math.Pow(Damping, h);
            var floor = Needs(h);
            var expected = Math.Max(floor, Math.Max(0, level + damping * trend));
            var spread = RangeZ * Math.Max(rmse, Math.Sqrt(Math.Max(1, expected))) * Math.Sqrt(h);
            ahead.Add(
                (
                    (int)Math.Round(expected, MidpointRounding.AwayFromZero),
                    Math.Max(floor, (int)Math.Floor(expected - spread)),
                    (int)Math.Ceiling(expected + spread)
                )
            );
        }
        return (estimate, ahead);
    }

    /// <summary>Least-squares slope of a series over its index: average change per month.</summary>
    internal static double Slope(IReadOnlyList<int> values)
    {
        if (values.Count < 2)
            return 0;
        var meanX = (values.Count - 1) / 2.0;
        var meanY = values.Average();
        double num = 0,
            den = 0;
        for (var i = 0; i < values.Count; i++)
        {
            num += (i - meanX) * (values[i] - meanY);
            den += (i - meanX) * (i - meanX);
        }
        return num / den;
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
