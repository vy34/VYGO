using System.Text.Json;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Catalog.Services;

public sealed partial class MarketTrendService
{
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
                        x.Estimate == 0 ? null : Math.Round((decimal)((x.Average - x.Estimate) * 100 / x.Estimate), 1),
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
