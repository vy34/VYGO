using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task BuyerPerformance_SummarisesSpendingSourcingAndPurchases_ForConfirmedOrders()
    {
        var f = await Seed();
        var order = await Order(f);

        var result = await Call(s => s.BuyerPerformanceAsync(f.Buyer, 12, default));
        Assert.Equal(12, result.Months);
        var money = Assert.Single(result.Money);
        Assert.Equal(order.Currency, money.Currency);
        Assert.Equal(1, money.Orders);
        Assert.Equal(order.Total, money.Ordered);
        Assert.Equal(0, money.Paid);
        Assert.Equal(money.Ordered, money.Outstanding);

        Assert.Equal(1, result.Sourcing.Requests);
        Assert.Equal(1, result.Sourcing.Quoted);
        Assert.Equal(1, result.Sourcing.Ordered);
        Assert.NotNull(result.Sourcing.MedianResponseHours);

        var purchase = Assert.Single(result.TopPurchases);
        Assert.Equal(1, purchase.Orders);
        Assert.Equal(order.Lines.Sum(x => x.Quantity), purchase.Quantity);
        var supplier = Assert.Single(result.TopSuppliers);
        Assert.Equal(1, supplier.Orders);
        Assert.Equal(1, result.Suppliers);
        Assert.Equal(0, result.RepeatSuppliers);

        // The seller's own purchases ledger does not include what it sells.
        var seller = await Call(s => s.BuyerPerformanceAsync(f.Seller, 12, default));
        Assert.Empty(seller.Money);
        Assert.Equal(0, seller.Sourcing.Requests);
        Assert.Empty(seller.TopPurchases);
        await Error("FILTER_INVALID", () => Call(s => s.BuyerPerformanceAsync(f.Buyer, 4, default)));
    }

    [Fact]
    public async Task BuyerPerformance_LeavesOrdersAwaitingConfirmationOutOfMoney()
    {
        var f = await Seed();
        var quote = await Published(f);
        var order = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        await Act(f.Buyer, order, "PlaceOrder");

        var result = await Call(s => s.BuyerPerformanceAsync(f.Buyer, 12, default));
        Assert.Empty(result.Money);
        Assert.Equal(1, result.Sourcing.Quoted);
        Assert.Equal(1, result.Sourcing.Ordered);
        Assert.Equal(0, result.Suppliers);

        var filter = new SalesColumnFilters(PurchaseItem: Assert.Single(order.Lines).Name);
        var register = await Call(s => s.RegisterAsync(f.Buyer, "Order", null, null, 1, default, null, null, filter, null));
        Assert.Empty(register.Items);
    }

    [Theory]
    [InlineData(8, 1)]
    [InlineData(18, 0)]
    public async Task BuyerPerformance_FiltersOrdersAndRequestsByPeriod(int ageInMonths, int expectedForYear)
    {
        var f = await Seed();
        var order = await Order(f);
        var line = Assert.Single(order.Lines);
        var createdAt = DateTimeOffset.UtcNow.AddMonths(-ageInMonths);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var savedOrder = await db.Set<SalesDocument>().FindAsync(order.Id);
            var rfq = await db.Rfqs.FindAsync(f.Rfq);
            savedOrder!.CreatedAt = createdAt;
            rfq!.CreatedAt = createdAt;
            rfq.SubmittedAt = createdAt;
            await db.SaveChangesAsync();
        }

        foreach (var (months, expected) in new[] { (6, 0), (12, expectedForYear), (0, 1) })
        {
            var result = await Call(s => s.BuyerPerformanceAsync(f.Buyer, months, default));
            Assert.Equal(months, result.Months);
            Assert.Equal(expected, result.Money.Sum(row => row.Orders));
            Assert.Equal(expected, result.TopPurchases.Count);
            Assert.Equal(expected, result.Suppliers);
            Assert.Equal(expected, result.Sourcing.Requests);
            Assert.Equal(expected, result.Sourcing.Quoted);
            Assert.Equal(expected, result.Sourcing.Ordered);

            var filter = new SalesColumnFilters(
                PurchaseItem: line.Name,
                PurchaseUnit: line.Unit,
                PurchaseCurrency: order.Currency,
                PurchaseMonths: months
            );
            var drillDown = await Call(s =>
                s.RegisterAsync(f.Buyer, "Order", null, null, 1, default, null, null, filter, null)
            );
            Assert.Equal(expected, drillDown.TotalCount);
            if (expected > 0)
                Assert.Equal(order.Id, Assert.Single(drillDown.Items).Id);
        }

        var wrongUnit = new SalesColumnFilters(PurchaseItem: line.Name, PurchaseUnit: line.Unit + "-other");
        var unrelated = await Call(s =>
            s.ListAsync(f.Buyer, "Order", null, null, 1, default, columns: wrongUnit)
        );
        Assert.Empty(unrelated.Items);
    }
}
