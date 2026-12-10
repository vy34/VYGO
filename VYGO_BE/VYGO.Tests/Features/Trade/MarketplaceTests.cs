using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private async Task<Guid> Admin()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = Guid.NewGuid().ToString(),
            DisplayName = "Marketplace operator",
        };
        db.Add(user);
        var role = await db.Roles.SingleAsync(x => x.Name == "Admin");
        db.Add(new IdentityUserRole<Guid> { RoleId = role.Id, UserId = user.Id });
        await db.SaveChangesAsync();
        return user.Id;
    }

    private async Task<T> Market<T>(Func<IMarketplaceService, Task<T>> task)
    {
        using var scope = factory.Services.CreateScope();
        return await task(scope.ServiceProvider.GetRequiredService<IMarketplaceService>());
    }

    private async Task Policy(Guid admin, Guid seller, decimal rate)
    {
        var p = await Market(s =>
            s.ProposePolicyAsync(
                admin,
                new()
                {
                    SellerId = seller,
                    Rate = rate,
                    Terms = "Fee on actual seller receipts net of confirmed refunds; seller pays VYGO separately.",
                },
                default
            )
        );
        await Market(s => s.AcceptPolicyAsync(seller, p.Id, default));
    }

    [Fact]
    public async Task MarketplaceAdmin_CanMonitorCommittedOrders_ButCannotActAsBuyerOrSeller()
    {
        var f = await Seed();
        var admin = await Admin();
        var order = await Order(f);
        await Create(f.Seller, Input(f.Rfq, order, "Delivery"));
        var list = await Market(s => s.OrdersAsync(admin, order.Number, null, 1, default));
        var detail = await Market(s => s.OrderAsync(admin, order.Id, default));
        Assert.Equal(detail.Order, Assert.Single(list.Items, x => x.Id == order.Id));
        Assert.Equal("AwaitingShipmentConfirmation", detail.Order.WorkflowStatus);
        Assert.Equal(f.Seller, detail.Order.SellerId);
        Assert.Equal(10, detail.Lines[0].Ordered);
        Assert.DoesNotContain(detail.Events, x => x.Message.Contains("PRIVATE"));
        await Error("MARKETPLACE_ADMIN_REQUIRED", () => Market(s => s.OrdersAsync(f.Seller, null, null, 1, default)));
        await Error("SALES_NOT_FOUND", () => Act(admin, order, "Hold"));
        using var guest = factory.NewClient();
        Assert.Equal(
            System.Net.HttpStatusCode.Unauthorized,
            (await guest.GetAsync("/api/v1/admin/marketplace/orders")).StatusCode
        );
    }

    [Fact]
    public async Task MarketplaceAdmin_FiltersByLifecycleAcrossCurrentAndOlderOrderStates()
    {
        var f = await Seed();
        var admin = await Admin();
        var order = await Order(f);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var stored = await db.Set<SalesDocument>().SingleAsync(x => x.Id == order.Id);
        stored.SellerName = $"Lifecycle test {f.Seller}";
        await db.SaveChangesAsync();

        Task<MarketplaceOrderPage> List(string state) =>
            Market(s => s.OrdersAsync(admin, order.Number, state, 1, default, new(Seller: stored.SellerName)));

        Assert.Equal(order.Id, Assert.Single((await List("InProgress")).Items).Id);
        stored.State = "Closed";
        await db.SaveChangesAsync();
        Assert.Equal(order.Id, Assert.Single((await List("InProgress")).Items).Id);

        var openCase = new SalesCase { OrderId = order.Id, OpenedBy = f.Buyer };
        db.Add(openCase);
        await db.SaveChangesAsync();
        Assert.Equal(0, (await List("InProgress")).TotalCount);
        Assert.Equal("OnHold", Assert.Single((await List("OnHold")).Items).WorkflowStatus);

        openCase.State = "Resolved";
        stored.CompletedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();
        Assert.Equal(0, (await List("InProgress")).TotalCount);
        Assert.Equal(order.Id, Assert.Single((await List("TransactionCompleted")).Items).Id);

        stored.CompletedAt = null;
        stored.BuyerPlacedOrder = true;
        stored.State = "Draft";
        await db.SaveChangesAsync();
        Assert.Equal(0, (await List("PendingConfirmation")).TotalCount);

        db.Add(
            new SalesEvent
            {
                DocumentId = order.Id,
                ActorId = f.Buyer,
                Action = "PlaceOrder",
            }
        );
        foreach (var state in new[] { "Draft", "PendingApproval", "ChangesRequested", "Approved", "AwaitingSeller" })
        {
            stored.State = state;
            await db.SaveChangesAsync();
            Assert.Equal(state, Assert.Single((await List("PendingConfirmation")).Items).State);
        }
    }

    [Fact]
    public async Task Commission_CountsDepositsOnceAfterCompletion_AndReconcilesRefundsAfterRecompletion()
    {
        var f = await Seed();
        var admin = await Admin();
        await Policy(admin, f.Seller, 5);
        var order = await Order(f);
        var deposit = await Act(f.Seller, await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 4000)), "Confirm");
        var fee = await Market(s => s.CommissionAsync(admin, order.Id, default));
        Assert.Equal(4000, fee.ActualCollected);
        Assert.Equal(0, fee.Charge);
        Assert.Empty(fee.Entries);
        await Act(f.Seller, await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 6000)), "Confirm");
        order = await GoodsCompletedWithCommission(f.Seller, f.Buyer, order);
        fee = await Market(s => s.CommissionAsync(admin, order.Id, default));
        Assert.Equal(10000, fee.ActualCollected);
        Assert.Equal(500, fee.Outstanding);
        Assert.Single(fee.Entries);
        var request = new CommissionReceiptRequest
        {
            RequestKey = Guid.NewGuid(),
            Amount = 500,
            Issuer = "VYGO bank",
            Reference = Guid.NewGuid().ToString(),
        };
        fee = await Market(s => s.CollectCommissionAsync(admin, order.Id, request, default));
        Assert.Equal(500, fee.Paid);
        Assert.Equal(0, fee.Outstanding);
        Assert.Single((await Market(s => s.CollectCommissionAsync(admin, order.Id, request, default))).Receipts);
        var delivery = (await Flow(f.Buyer, order.Id)).Documents.Single(d => d.Kind == "Delivery");
        await Act(f.Seller, await Create(f.Buyer, Input(f.Rfq, delivery, "Return", 2)), "Confirm");
        var refund = await CashWithEvidence(f.Seller, CashInput(f.Rfq, deposit, "Refund", 2000));
        await Act(f.Buyer, refund, "Confirm");
        fee = await Market(s => s.CommissionAsync(f.Seller, order.Id, default));
        Assert.Equal(8000, fee.ActualCollected);
        Assert.Equal(0, fee.Charge);
        Assert.Equal(500, fee.SellerCredit);
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        order = await Act(f.Buyer, order, "Finalize");
        await Act(f.Seller, order, "Finalize");
        fee = await Market(s => s.CommissionAsync(f.Seller, order.Id, default));
        Assert.Equal(400, fee.Charge);
        Assert.Equal(100, fee.SellerCredit);
        await Error("MARKETPLACE_ADMIN_REQUIRED", () => Market(s => s.CommissionAsync(f.Buyer, order.Id, default)));
        await Error(
            "MARKETPLACE_ADMIN_REQUIRED",
            () => Market(s => s.CollectCommissionAsync(f.Seller, order.Id, request, default))
        );
    }

    [Fact]
    public async Task Commission_RateIsFrozenPerOrder_AndMissingPolicyDoesNotMeanFree()
    {
        var f = await Seed(false);
        var admin = await Admin();
        var quote = await Quote(f);
        var order = await Create(f.Seller, Input(f.Rfq, quote, "Order"));
        await Error("COMMISSION_POLICY_REQUIRED", () => Act(f.Seller, order, "Submit"));
        using (var scope = factory.Services.CreateScope())
            await scope
                .ServiceProvider.GetRequiredService<VygoDbContext>()
                .Set<VYGO.Api.Features.Trade.Models.SalesDocument>()
                .Where(x => x.Id == order.Id)
                .ExecuteUpdateAsync(x => x.SetProperty(d => d.State, "Accepted"));
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        await Act(f.Seller, await CashWithEvidence(f.Seller, CashInput(f.Rfq, order, "Advance", 1000)), "Confirm");
        var missing = await Market(s => s.CommissionAsync(admin, order.Id, default));
        Assert.Null(missing.Rate);
        Assert.Equal(1000, missing.ActualCollected);
        Assert.Equal(0, missing.Charge);
        var p = await Market(s =>
            s.ProposePolicyAsync(
                admin,
                new()
                {
                    SellerId = f.Seller,
                    Rate = 3,
                    Terms = "Separate marketplace commission on net actual receipts",
                },
                default
            )
        );
        await Error(
            "COMMISSION_POLICY_REQUIRED",
            () => Market(s => s.AdoptPolicyAsync(f.Seller, order.Id, Guid.NewGuid(), default))
        );
        await Error("COMMISSION_POLICY_NOT_FOUND", () => Market(s => s.AcceptPolicyAsync(f.Buyer, p.Id, default)));
        await Market(s => s.AcceptPolicyAsync(f.Seller, p.Id, default));
        var key = Guid.NewGuid();
        var fee = await Market(s => s.AdoptPolicyAsync(f.Seller, order.Id, key, default));
        Assert.Equal(3, fee.Rate);
        Assert.Equal(0, fee.Charge);
        Assert.Empty((await Market(s => s.AdoptPolicyAsync(f.Seller, order.Id, key, default))).Entries);
        await Policy(admin, f.Seller, 8);
        Assert.Equal(3, (await Market(s => s.CommissionAsync(admin, order.Id, default))).Rate);
        await Error(
            "COMMISSION_RATE_LOCKED",
            () => Market(s => s.AdoptPolicyAsync(f.Seller, order.Id, Guid.NewGuid(), default))
        );
    }

    [Fact]
    public async Task Commission_TwoCompletedOrdersHaveSeparateReceiptsAndFees()
    {
        var f = await Seed();
        var admin = await Admin();
        await Policy(admin, f.Seller, 10);
        var quote = await Quote(f);
        var contract = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, quote, "Contract")));
        contract = await Act(f.Buyer, contract, "Accept");
        var a = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, contract, "Order", 4)));
        a = await Act(f.Buyer, a, "Accept");
        var b = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, contract, "Order", 6)));
        b = await Act(f.Buyer, b, "Accept");
        await Act(f.Seller, await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, a, 4000)), "Confirm");
        await Act(f.Seller, await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, b, 6000)), "Confirm");
        await GoodsCompletedWithCommission(f.Seller, f.Buyer, a);
        Assert.Equal(400, (await Market(s => s.CommissionAsync(admin, a.Id, default))).Charge);
        Assert.Equal(0, (await Market(s => s.CommissionAsync(admin, b.Id, default))).Charge);
        await GoodsCompletedWithCommission(f.Seller, f.Buyer, b);
        Assert.Equal(600, (await Market(s => s.CommissionAsync(admin, b.Id, default))).Charge);

        using var scope = factory.Services.CreateScope();
        var sellerName = $"Marketplace register {f.Seller}";
        await scope
            .ServiceProvider.GetRequiredService<VygoDbContext>()
            .Set<SalesDocument>()
            .Where(x => x.Id == a.Id || x.Id == b.Id)
            .ExecuteUpdateAsync(update => update.SetProperty(x => x.SellerName, sellerName));

        var options = scope.ServiceProvider.GetRequiredService<DbContextOptions<VygoDbContext>>();
        var commands = 0;
        var measuredOptions = new DbContextOptionsBuilder<VygoDbContext>(options)
            .LogTo(_ => commands++, [RelationalEventId.CommandExecuted])
            .Options;
        await using var db = new VygoDbContext(measuredOptions);
        var list = await new SalesService(db).OrdersAsync(
            admin,
            null,
            "AwaitingCommissionPayment",
            1,
            default,
            new(null, sellerName, null)
        );
        Assert.Equal(2, list.TotalCount);
        Assert.All(list.Items, x => Assert.Equal("AwaitingCommissionPayment", x.WorkflowStatus));
        Assert.Equal(400, Assert.Single(list.Items, x => x.Id == a.Id).CommissionOutstanding);
        Assert.Equal(600, Assert.Single(list.Items, x => x.Id == b.Id).CommissionOutstanding);
        Assert.True(commands <= 3, $"Marketplace register ran {commands} SQL commands for completed orders.");
    }
}
