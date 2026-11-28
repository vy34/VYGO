using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task CommissionTiming_ConfirmedDepositAndFullPaymentDoNotAccrueUntilBilateralCompletion()
    {
        var f = await Seed();
        var admin = await Admin();
        await Policy(admin, f.Seller, 5);
        var order = await Order(f);
        var deposit = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 3000));
        await Act(f.Seller, deposit, "Confirm");
        var fee = await Market(s => s.CommissionAsync(f.Seller, order.Id, default));
        Assert.False(fee.OrderCompleted);
        Assert.Equal(3000, fee.ActualCollected);
        Assert.Equal(0, fee.Charge);
        Assert.Equal(0, fee.Outstanding);
        Assert.Empty(fee.Entries);
        var bank = await TestCommissionBank(admin);
        await Error(
            "COMMISSION_ORDER_NOT_COMPLETED",
            () =>
                Market(s =>
                    s.SubmitCommissionPaymentAsync(
                        f.Seller,
                        order.Id,
                        new(Guid.NewGuid(), 150, "EARLY", bank.Version, [CommissionProof()]),
                        default
                    )
                )
        );
        await Act(f.Seller, await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 7000)), "Confirm");
        fee = await Market(s => s.CommissionAsync(admin, order.Id, default));
        Assert.Equal(10000, fee.ActualCollected);
        Assert.Equal(0, fee.Charge);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        order = await Act(f.Buyer, order, "Finalize");
        Assert.Equal(0, (await Market(s => s.CommissionAsync(admin, order.Id, default))).Charge);
        order = await Act(f.Seller, order, "Finalize");
        Assert.NotNull(order.CompletedAt);
        Assert.Equal(500, (await Flow(f.Seller, order.Id)).CommissionOutstanding);
        fee = await Market(s => s.CommissionAsync(f.Seller, order.Id, default));
        Assert.True(fee.OrderCompleted);
        Assert.Equal(500, fee.Charge);
        Assert.Equal(500, fee.Outstanding);
        Assert.Single(fee.Entries);
        Assert.Equal(10000, fee.Entries[0].BaseChange);
        Assert.Single((await Market(s => s.CommissionAsync(admin, order.Id, default))).Entries);
    }

    [Fact]
    public async Task CommissionTiming_PreviouslyAccruedDepositIsReversedWithoutDeletingHistory()
    {
        var f = await CommissionDue(false);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var account = await db.Set<MarketplaceCommissionAccount>().SingleAsync(x => x.OrderId == f.Order.Id);
            account.CollectedBase = 10000;
            account.Charge = 500;
            db.Add(
                new MarketplaceCommissionEntry
                {
                    OrderId = f.Order.Id,
                    BaseChange = 10000,
                    ChargeChange = 500,
                    Reason = "Legacy upfront commission",
                    CreatedAt = DateTimeOffset.UtcNow.AddDays(-1),
                }
            );
            await db.SaveChangesAsync();
        }
        var fee = await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default));
        Assert.False(fee.OrderCompleted);
        Assert.Equal(0, fee.Charge);
        Assert.Equal(0, fee.Outstanding);
        Assert.Equal(2, fee.Entries.Count);
        Assert.Contains(fee.Entries, entry => entry.ChargeChange == -500);
        Assert.Equal(2, (await Market(s => s.CommissionAsync(f.Admin, f.Order.Id, default))).Entries.Count);
    }
}
