using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Suppliers.Contracts;

namespace VYGO.Api.Features.Catalog.Services;

public sealed partial class MarketTrendService
{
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
}
