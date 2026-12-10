using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Services;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class CatalogTests
{
    [Fact]
    public async Task MarketTrends_Anonymous_RanksOrderedProduct_AndShowsUpcomingCategoryDemand()
    {
        var seller = await Account();
        using var sellerClient = seller.Client;
        var profile = await Profile(sellerClient);
        var product = await Create(sellerClient, Body("Trend test coffee"));
        Assert.Equal(HttpStatusCode.OK, (await Publish(sellerClient, product)).StatusCode);
        var buyer = await Account("Buyer");
        buyer.Client.Dispose();

        var now = DateTimeOffset.UtcNow;
        var neededOn = DateOnly.FromDateTime(now.UtcDateTime).AddDays(10);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var rfq = new Rfq
            {
                BuyerId = buyer.Owner,
                SellerProfileId = profile.Profile.Id,
                RequestKey = Guid.NewGuid(),
                RequestFingerprint = new string('a', 64),
                Subject = "Trend test",
                ItemsJson = JsonSerializer.Serialize(
                    new[]
                    {
                        new RfqItemRequest
                        {
                            ProductId = product.Product.Id,
                            Name = "Trend test coffee",
                            Quantity = 1,
                            Unit = "tons",
                        },
                    }
                ),
                SubmittedAt = now.AddDays(-2),
                CreatedAt = now.AddDays(-2),
                UpdatedAt = now.AddDays(-2),
            };
            db.Rfqs.Add(rfq);
            // Enough confirmed orders to outrank activity other tests leave in the shared database.
            for (var i = 0; i < 40; i++)
            {
                var order = new SalesDocument
                {
                    OrganizationId = seller.Owner,
                    BuyerId = buyer.Owner,
                    SellerProfileId = profile.Profile.Id,
                    RfqId = rfq.Id,
                    Kind = "Order",
                    State = "Accepted",
                    Number = $"TREND-{Guid.NewGuid():N}"[..30],
                    RequestedDeliveryOn = i == 0 ? neededOn : null,
                    CreatedAt = now.AddDays(-3),
                    UpdatedAt = now.AddDays(-3),
                };
                order.RootId = order.Id;
                order.Lines.Add(
                    new SalesLine
                    {
                        DocumentId = order.Id,
                        ProductId = product.Product.Id,
                        Name = "Trend test coffee",
                        Quantity = 1,
                    }
                );
                db.Add(order);
            }
            await db.SaveChangesAsync();
            scope.ServiceProvider.GetRequiredService<IMemoryCache>().Remove(MarketTrendService.CacheKey);
        }

        using var anonymous = factory.NewClient();
        var response = await anonymous.GetAsync("/api/v1/market-trends");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var trends = (await response.Content.ReadFromJsonAsync<MarketTrendsResponse>())!;

        Assert.Equal(MarketTrendService.WindowDays, trends.WindowDays);
        Assert.InRange(trends.NewListings.Count, 1, MarketTrendService.NewListingCount);
        Assert.InRange(trends.Products.Count, 1, MarketTrendService.ProductCount);
        var trending = Assert.Single(trends.Products, x => x.Product.Id == product.Product.Id);
        Assert.Equal("activity", trending.Signal);
        Assert.True(trending.Orders >= 40);
        Assert.Equal(1, trending.Rfqs);
        Assert.Null(trending.GrowthPercent);
        Assert.Equal(MarketTrendService.MonthCount, trending.Monthly.Count);
        // Activity is 2–3 days old, so early in a month it falls in the previous calendar month.
        Assert.Equal(41, trending.Monthly.TakeLast(2).Sum());
        Assert.True(trends.Summary.ConfirmedOrders >= 40);

        // Every seeded category is listed, quiet ones included.
        Assert.True(trends.Categories.Count >= 18);
        var coffee = Assert.Single(trends.Categories, x => x.Category.Code == "coffee");
        Assert.True(coffee.UpcomingNeeds >= 1);
        Assert.Equal("rising", coffee.Outlook);
        Assert.True(coffee.Listings >= 1);
        Assert.True(coffee.Orders >= 40);
        Assert.Equal(MarketTrendService.UpcomingMonths, trends.Upcoming.Count);
        Assert.Contains(trends.Upcoming, m => m.Month == neededOn.ToString("yyyy-MM") && m.Needs >= 1);

        // Activity only days old has no monthly trend yet, so the list may be empty in a fresh database.
        Assert.InRange(trends.NextTrends.Count, 0, MarketTrendService.NextTrendCount);
        Assert.Equal(Enumerable.Range(1, trends.NextTrends.Count), trends.NextTrends.Select(x => x.Rank));
        Assert.All(
            trends.NextTrends,
            x =>
            {
                Assert.Equal(MarketTrendService.MonthCount, x.Monthly.Count);
                Assert.Equal(MarketTrendService.ForecastMonths, x.Forecast.Count);
                Assert.All(x.Forecast, f => Assert.InRange(f.Expected, f.Low, f.High));
            }
        );
        Assert.True(trends.NextTrends.SequenceEqual(trends.NextTrends.OrderByDescending(x => x.Score)));
    }

    private static CategoryTrend Category(
        string code,
        int current = 0,
        int previous = 0,
        int upcoming = 0,
        int open = 0,
        int listings = 0,
        string outlook = "steady"
    ) =>
        new(
            new(code, code, code),
            current,
            previous,
            previous == 0 ? (current > 0 ? null : 0m) : Math.Round((current - previous) * 100m / previous, 1),
            upcoming,
            upcoming > 0 ? DateOnly.FromDateTime(DateTime.UtcNow).AddDays(7) : null,
            outlook,
            0,
            open,
            listings
        );

    [Fact]
    public void Forecast_CompletesCurrentMonth_AndProjectsRisingDemand()
    {
        // Half of December gone with 6 so far; November had 10, so December should end near 6 + 5.
        var (estimate, ahead) = MarketTrendService.Forecast([2, 4, 6, 8, 10, 6], 0.5, [0, 0, 0]);

        Assert.Equal(11, estimate);
        Assert.Equal(MarketTrendService.ForecastMonths, ahead.Count);
        Assert.True(ahead[0].Expected > estimate);
        Assert.True(ahead[1].Expected >= ahead[0].Expected);
        Assert.All(ahead, x => Assert.InRange(x.Expected, x.Low, x.High));
        // The range widens with the horizon.
        Assert.True(ahead[1].High - ahead[1].Low > ahead[0].High - ahead[0].Low);
    }

    [Fact]
    public void Forecast_StaysFlatForFlatDemand_AndNeverFallsBelowScheduledNeeds()
    {
        var (flatEstimate, flat) = MarketTrendService.Forecast([10, 10, 10, 10, 10, 5], 0.5, [0, 0, 0]);
        Assert.Equal(10, flatEstimate);
        Assert.All(flat, x => Assert.Equal(10, x.Expected));

        var (_, scheduled) = MarketTrendService.Forecast([0, 0, 0, 0, 1, 0], 0.5, [0, 4, 2]);
        Assert.Equal(4, scheduled[0].Expected);
        Assert.Equal(4, scheduled[0].Low);
        Assert.True(scheduled[1].Expected >= 2);
    }

    [Fact]
    public void NextTrends_RanksForecastRise_AndSkipsFlatOrThinCategories()
    {
        var categories = new[]
        {
            // Busy but flat: nothing to forecast.
            Category("rice", current: 30, previous: 30, listings: 50),
            // Climbing steadily.
            Category("cashew", current: 14, previous: 9, listings: 20, outlook: "rising"),
            // Climbing faster, with buyers already scheduled and few sellers.
            Category("pepper", current: 12, previous: 5, upcoming: 3, open: 2, listings: 1, outlook: "rising"),
            // Tiny: one request then two is not a trend.
            Category("tea", current: 2, previous: 1),
        };
        var monthly = new Dictionary<string, IReadOnlyList<int>>
        {
            ["rice"] = [30, 30, 30, 30, 30, 15],
            ["cashew"] = [4, 6, 8, 10, 12, 7],
            ["pepper"] = [1, 2, 4, 7, 11, 9],
            ["tea"] = [0, 0, 0, 0, 1, 1],
        };
        var scheduled = new Dictionary<string, IReadOnlyList<int>> { ["pepper"] = [1, 2, 0] };
        var now = new DateTimeOffset(2026, 12, 16, 0, 0, 0, TimeSpan.Zero);

        var sellers = new Dictionary<string, int> { ["pepper"] = 1, ["cashew"] = 12 };

        var result = MarketTrendService.NextTrends(categories, monthly, scheduled, sellers, [], now);

        Assert.Equal(["pepper", "cashew"], result.Select(x => x.Category.Code));
        Assert.Equal([1, 2], result.Select(x => x.Rank));
        Assert.True(result[0].Score > result[1].Score);
        Assert.Equal(["2027-01", "2027-02"], result[0].Forecast.Select(x => x.Month));
        Assert.Equal(2, result[0].Forecast[0].Scheduled);
        Assert.All(result, x => Assert.True(x.Forecast[0].Expected > x.CurrentMonthEstimate));
        Assert.All(result, x => Assert.True(x.ForecastGrowthPercent > 0));
        Assert.Contains("scheduled-demand", result[0].Reasons);
        Assert.Contains("steady-climb", result[1].Reasons);
        Assert.Null(result[0].TopProduct);
        // Pepper more than doubled over 30 days; cashew grew 56%.
        Assert.Equal("rising", result[0].Stage);
        Assert.Equal("rising", result[1].Stage);
        Assert.True(result[0].QuarterGrowthPercent > 100);
        // 17 signals for one pepper seller; 14 for twelve cashew sellers.
        Assert.Equal("low", result[0].Competition);
        Assert.Equal("high", result[1].Competition);
        Assert.Equal(12, result[1].Sellers);
    }
}
