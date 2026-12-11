using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task WorkAttention_ShowsSellerShipmentUntilAllGoodsAreDispatched()
    {
        var f = await Seed();
        var order = await Order(f);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var orders = db.Set<SalesDocument>().Where(x => x.Id == order.Id);
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        await orders.ExecuteUpdateAsync(s => s.SetProperty(x => x.ShipByOn, today));

        var work = await Call(s => s.WorkAttentionAsync(f.Seller, "seller", default));
        var shipment = Assert.Single(work.Shipments);
        Assert.Equal(order.Id, shipment.OrderId);
        Assert.Equal(order.BuyerName, shipment.PartnerName);
        Assert.Equal(today, shipment.DueOn);
        Assert.Equal("Today", shipment.Status);
        Assert.Empty((await Call(s => s.WorkAttentionAsync(f.Buyer, "buyer", default))).Shipments);
        Assert.Empty((await Call(s => s.WorkAttentionAsync(f.Buyer, "seller", default))).Shipments);

        await orders.ExecuteUpdateAsync(s => s.SetProperty(x => x.ShipByOn, today.AddDays(-1)));
        work = await Call(s => s.WorkAttentionAsync(f.Seller, "seller", default));
        shipment = Assert.Single(work.Shipments);
        Assert.Equal("Overdue", shipment.Status);
        Assert.Equal(1, shipment.OverdueDays);

        await Act(
            f.Seller,
            await Create(f.Seller, Input(f.Rfq, order, "Delivery", order.Lines[0].Quantity)),
            "Confirm"
        );
        Assert.Empty((await Call(s => s.WorkAttentionAsync(f.Seller, "seller", default))).Shipments);
    }

    [Fact]
    public async Task PaymentAttention_GroupsInstallments_SeparatesPending_AndRestrictsVisibility()
    {
        var f = await Seed();
        var order = await Order(f);
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var terms = new PaymentScheduleTerms
        {
            Lines =
            [
                new()
                {
                    Label = "Overdue",
                    AmountType = "Fixed",
                    Value = 2000,
                    Trigger = "FixedDate",
                    DueOn = today.AddDays(-2),
                },
                new()
                {
                    Label = "Today",
                    AmountType = "Fixed",
                    Value = 3000,
                    Trigger = "FixedDate",
                    DueOn = today,
                },
                new()
                {
                    Label = "Upcoming",
                    AmountType = "Fixed",
                    Value = 1000,
                    Trigger = "FixedDate",
                    DueOn = today.AddDays(7),
                },
                new()
                {
                    Label = "Later",
                    Trigger = "FixedDate",
                    DueOn = today.AddDays(8),
                },
            ],
        };
        order = await Schedule(f.Seller, order, "Propose", terms);
        order = await Schedule(f.Buyer, order, "Accept");
        var rows = await Call(s => s.PaymentAttentionAsync(f.Buyer, "buyer", default));
        Assert.Equal(3, rows.Count);
        Assert.Equal(2000m, Assert.Single(rows, r => r.Status == "Overdue").Amount);
        Assert.Equal(3000m, Assert.Single(rows, r => r.Status == "Today").Amount);
        Assert.Equal(1000m, Assert.Single(rows, r => r.Status == "Upcoming").Amount);
        Assert.All(rows, row => Assert.Equal(order.Id, row.OrderId));
        Assert.Empty(await Call(s => s.PaymentAttentionAsync(Guid.NewGuid(), "seller", default)));
        Assert.Empty(await Call(s => s.PaymentAttentionAsync(f.Buyer, "seller", default)));
        Assert.Empty(await Call(s => s.PaymentAttentionAsync(f.Seller, "buyer", default)));
        await Error("FILTER_INVALID", () => Call(s => s.PaymentAttentionAsync(f.Buyer, "invalid", default)));

        var payment = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 5000));
        rows = await Call(s => s.PaymentAttentionAsync(f.Seller, "seller", default));
        Assert.DoesNotContain(rows, r => r.Status is "Overdue" or "Today");
        Assert.Equal(5000m, rows.Where(r => r.Status == "Pending").Sum(r => r.Amount));
        Assert.Equal(1000m, Assert.Single(rows, r => r.Status == "Upcoming").Amount);
        Assert.All(rows, r => Assert.Equal(order.BuyerName, r.PartnerName));
        payment = await Act(f.Seller, payment, "Confirm");
        rows = await Call(s => s.PaymentAttentionAsync(f.Buyer, "buyer", default));
        Assert.Single(rows);
        Assert.Equal("Upcoming", rows[0].Status);
    }
}
