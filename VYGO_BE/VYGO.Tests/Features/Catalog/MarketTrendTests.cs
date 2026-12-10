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
        Assert.Equal(MarketTrendService.WeekCount, trending.Weekly.Count);
        Assert.Equal(41, trending.Weekly[^1]);
        Assert.True(trends.Summary.ConfirmedOrders >= 40);

        var coffee = Assert.Single(trends.Categories, x => x.Category.Code == "coffee");
        Assert.True(coffee.UpcomingNeeds >= 1);
        Assert.Equal("rising", coffee.Outlook);
        Assert.True(coffee.Listings >= 1);
        Assert.True(coffee.Orders >= 40);
        Assert.Equal(MarketTrendService.UpcomingMonths, trends.Upcoming.Count);
        Assert.Contains(trends.Upcoming, m => m.Month == neededOn.ToString("yyyy-MM") && m.Needs >= 1);
    }
}
