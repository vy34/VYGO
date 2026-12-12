using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task SellerOrderActivity_ShowsBuyerOrderBetweenPlacementAndConfirmation()
    {
        var f = await Seed();
        var quote = await Published(f);
        var order = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        Assert.Null((await Call(s => s.SellerOrderActivityAsync(f.Seller, 12, default))).LatestPendingOrder);

        order = await Act(f.Buyer, order, "PlaceOrder");
        var placed = await Call(s => s.SellerOrderActivityAsync(f.Seller, 12, default));
        Assert.Equal(1, Assert.Single(placed.Statuses, row => row.Status == "AwaitingConfirmation").Count);
        Assert.NotNull(placed.LatestPendingOrder);
        Assert.Equal(order.Id, placed.LatestPendingOrder.Id);
        Assert.Equal(order.Number, placed.LatestPendingOrder.Number);
        Assert.Null((await Call(s => s.BuyerOrderActivityAsync(f.Buyer, 12, default))).LatestPendingOrder);
        Assert.Null((await Call(s => s.SellerOrderActivityAsync(Guid.NewGuid(), 12, default))).LatestPendingOrder);

        await Act(f.Seller, order, "ConfirmOrder", shipByOn: order.RequestedDeliveryOn ?? order.ShipByOn);
        var confirmed = await Call(s => s.SellerOrderActivityAsync(f.Seller, 12, default));
        Assert.Null(confirmed.LatestPendingOrder);
        Assert.Equal(1, Assert.Single(confirmed.Statuses, row => row.Status == "InProgress").Count);
    }

    [Fact]
    public async Task BuyerOrderActivity_CountsOwnOrders_FillsEmptyMonths_AndFiltersPeriod()
    {
        var f = await Seed();
        var order = await Order(f);
        var result = await Call(s => s.BuyerOrderActivityAsync(f.Buyer, 6, default));
        Assert.Equal(6, result.Months.Count);
        Assert.Equal(1, result.Total);
        Assert.Equal(1, result.Months[^1].Count);
        Assert.Equal(1, Assert.Single(result.Statuses, row => row.Status == "InProgress").Count);
        Assert.Equal(result.Total, result.Statuses.Sum(row => row.Count));
        var seller = await Call(s => s.SellerOrderActivityAsync(f.Seller, 6, default));
        Assert.Equal(1, seller.Total);
        Assert.Equal(result.Months, seller.Months);
        Assert.Equal(0, (await Call(s => s.SellerOrderActivityAsync(f.Buyer, 6, default))).Total);
        Assert.Equal(0, (await Call(s => s.SellerOrderActivityAsync(Guid.NewGuid(), 6, default))).Total);
        await Error("FILTER_INVALID", () => Call(s => s.SellerOrderActivityAsync(f.Seller, 4, default)));
        Assert.Equal(0, (await Call(s => s.BuyerOrderActivityAsync(f.Seller, 6, default))).Total);
        Assert.Equal(0, (await Call(s => s.BuyerOrderActivityAsync(Guid.NewGuid(), 6, default))).Total);
        await Error("FILTER_INVALID", () => Call(s => s.BuyerOrderActivityAsync(f.Buyer, 4, default)));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var entity = await db.Set<SalesDocument>().FindAsync(order.Id);
            entity!.CreatedAt = DateTimeOffset.UtcNow.AddMonths(-5);
            entity.CompletedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
        }
        Assert.Equal(0, (await Call(s => s.BuyerOrderActivityAsync(f.Buyer, 3, default))).Total);
        Assert.Equal(0, (await Call(s => s.SellerOrderActivityAsync(f.Seller, 3, default))).Total);
        result = await Call(s => s.BuyerOrderActivityAsync(f.Buyer, 12, default));
        Assert.Equal(12, result.Months.Count);
        Assert.Equal(1, result.Total);
        Assert.Equal(1, Assert.Single(result.Statuses, row => row.Status == "Completed").Count);
        seller = await Call(s => s.SellerOrderActivityAsync(f.Seller, 12, default));
        Assert.Equal(1, seller.Total);
        Assert.Equal(1, Assert.Single(seller.Statuses, row => row.Status == "Completed").Count);
    }
}
