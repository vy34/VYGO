using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private async Task<SalesDocumentResponse> GoodsCompletedWithCommission(
        Guid seller,
        Guid buyer,
        SalesDocumentResponse order
    )
    {
        var delivery = await Act(seller, await Create(seller, Input(order.RfqId, order, "Delivery")), "Confirm");
        await Act(buyer, delivery, "AcknowledgeDelivery");
        order = await Call(s => s.GetAsync(buyer, order.Id, default));
        order = await Act(buyer, order, "Finalize");
        return await Act(seller, order, "Finalize");
    }

    private async Task AssertOrderSettlement(
        Guid seller,
        Guid buyer,
        Guid admin,
        SalesDocumentResponse order,
        string status,
        decimal outstanding
    )
    {
        foreach (var actor in new[] { buyer, seller })
        {
            var view = await Call(s => s.GetAsync(actor, order.Id, default));
            Assert.Equal(order.CompletedAt, view.CompletedAt);
            Assert.Equal(actor == buyer ? "TransactionCompleted" : status, view.WorkflowStatus);
            Assert.Equal(actor == buyer ? 0 : outstanding, view.CommissionOutstanding);
            Assert.Equal(
                actor == buyer ? "TransactionCompleted"
                    : status == "Completed" ? "Completed"
                    : "Commission",
                view.Guidance!.Stage
            );
            Assert.DoesNotContain("Finalize", view.AllowedActions);
            Assert.DoesNotContain(view.Guidance.Tasks, t => t.Code == "COMPLETION_CONFIRMATION");
            if (actor == buyer)
            {
                Assert.Empty(view.Guidance.Tasks);
                Assert.Empty(view.Guidance.CompletionBlockers);
                var flow = await Flow(buyer, order.Id);
                Assert.Equal(0, flow.CommissionOutstanding);
                Assert.False(flow.CommissionPaymentPending);
                Assert.False(flow.CommissionPolicyMissing);
                foreach (var work in new[] { "Mine", "Waiting", "Commission" })
                    Assert.Empty(
                        (await Call(s => s.ListAsync(buyer, "Order", null, order.Number, 1, default, work: work))).Items
                    );
                var list = await Call(s => s.ListAsync(buyer, "Order", null, order.Number, 1, default));
                Assert.Equal("TransactionCompleted", Assert.Single(list.Items, d => d.Id == order.Id).WorkflowStatus);
            }
        }
        var oversight = await Market(s => s.OrderAsync(admin, order.Id, default));
        Assert.Equal(status, oversight.Order.WorkflowStatus);
        Assert.Equal(outstanding, oversight.Order.CommissionOutstanding);
        var sellerQueue = await Call(s =>
            s.ListAsync(seller, "Order", null, order.Number, 1, default, work: "Commission")
        );
        Assert.Equal(status != "Completed", sellerQueue.Items.Any(d => d.Id == order.Id));
        foreach (
            var filter in new[]
            {
                "Completed",
                "AwaitingCommissionPayment",
                "AwaitingCommissionConfirmation",
                "AwaitingCommissionPolicy",
                "TransactionCompleted",
            }
        )
        {
            var page = await Market(s => s.OrdersAsync(admin, order.Number, filter, 1, default));
            Assert.Equal(filter == status || filter == "TransactionCompleted", page.Items.Any(x => x.Id == order.Id));
        }
    }

    [Fact]
    public async Task CommissionCompletion_TradeCompletionPrecedesSettlement_PartialPendingAndRejectedFeesDoNotSettle()
    {
        var f = await CommissionDue(false);
        var bank = await TestCommissionBank(f.Admin);
        var order = await GoodsCompletedWithCommission(f.Seller, f.Buyer, f.Order);
        Assert.NotNull(order.CompletedAt);
        await AssertOrderSettlement(f.Seller, f.Buyer, f.Admin, order, "AwaitingCommissionPayment", 500);
        var mine = await Call(s => s.ListAsync(f.Seller, "Order", null, order.Number, 1, default, work: "Mine"));
        Assert.Contains(mine.Items, x => x.Id == order.Id);
        Assert.True((await Flow(f.Seller, order.Id)).BothCompletionConfirmed);
        Assert.Equal(500, (await Flow(f.Seller, order.Id)).CommissionOutstanding);
        var completedAt = order.CompletedAt;
        var submission = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                order.Id,
                new(Guid.NewGuid(), 200, "PARTIAL", bank.Version, [CommissionProof()]),
                default
            )
        );
        await AssertOrderSettlement(f.Seller, f.Buyer, f.Admin, order, "AwaitingCommissionConfirmation", 500);
        var waiting = await Call(s => s.ListAsync(f.Seller, "Order", null, order.Number, 1, default, work: "Waiting"));
        Assert.Contains(waiting.Items, x => x.Id == order.Id);
        await Market(s =>
            s.ReviewCommissionPaymentAsync(
                f.Admin,
                submission.Id,
                new() { RequestKey = Guid.NewGuid(), Reference = "PARTIAL-" + Guid.NewGuid() },
                default
            )
        );
        Assert.Equal(300, (await Flow(f.Seller, order.Id)).CommissionOutstanding);
        await AssertOrderSettlement(f.Seller, f.Buyer, f.Admin, order, "AwaitingCommissionPayment", 300);
        var rejected = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                order.Id,
                new(Guid.NewGuid(), 300, "REJECT", bank.Version, [CommissionProof()]),
                default
            )
        );
        await Market(s =>
            s.ReviewCommissionPaymentAsync(
                f.Admin,
                rejected.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Action = "Reject",
                    Note = "Chưa thực nhận",
                },
                default
            )
        );
        Assert.Equal(completedAt, (await Call(s => s.GetAsync(f.Seller, order.Id, default))).CompletedAt);
        Assert.Equal(300, (await Flow(f.Seller, order.Id)).CommissionOutstanding);
        await AssertOrderSettlement(f.Seller, f.Buyer, f.Admin, order, "AwaitingCommissionPayment", 300);
        var final = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                order.Id,
                new(Guid.NewGuid(), 300, "FINAL", bank.Version, [CommissionProof()]),
                default
            )
        );
        await AssertOrderSettlement(f.Seller, f.Buyer, f.Admin, order, "AwaitingCommissionConfirmation", 300);
        var confirm = new CommissionPaymentReview
        {
            RequestKey = Guid.NewGuid(),
            Reference = "FINAL-" + Guid.NewGuid(),
        };
        await Market(s => s.ReviewCommissionPaymentAsync(f.Admin, final.Id, confirm, default));
        await Market(s => s.ReviewCommissionPaymentAsync(f.Admin, final.Id, confirm, default));
        await AssertOrderSettlement(f.Seller, f.Buyer, f.Admin, order, "Completed", 0);
        Assert.Empty(
            (await Call(s => s.ListAsync(f.Seller, "Order", null, order.Number, 1, default, work: "Mine"))).Items
        );
        foreach (var actor in new[] { f.Buyer, f.Seller })
        {
            var view = await Call(s => s.GetAsync(actor, order.Id, default));
            Assert.Equal(completedAt, view.CompletedAt);
            Assert.Equal(actor == f.Buyer ? "TransactionCompleted" : "Completed", view.WorkflowStatus);
            Assert.Equal(0, (await Flow(actor, order.Id)).CommissionOutstanding);
        }
        using var scope = factory.Services.CreateScope();
        Assert.Equal(
            1,
            await scope
                .ServiceProvider.GetRequiredService<VygoDbContext>()
                .Set<SalesEvent>()
                .CountAsync(x => x.DocumentId == order.Id && x.Action == "Completed")
        );
    }

    [Fact]
    public async Task CommissionCompletion_LegacyTradeCompletionRemainsIntactWhileUnpaidFeeBlocksSettlement()
    {
        var f = await CommissionDue(false);
        await GoodsCompletedWithCommission(f.Seller, f.Buyer, f.Order);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var order = await db.Set<SalesDocument>().SingleAsync(x => x.Id == f.Order.Id);
            order.CompletedAt = DateTimeOffset.UtcNow;
            order.State = "Closed";
            await db.SaveChangesAsync();
        }
        var view = await Call(s => s.GetAsync(f.Seller, f.Order.Id, default));
        Assert.NotNull(view.CompletedAt);
        Assert.Equal("AwaitingCommissionPayment", view.WorkflowStatus);
        var adminView = await Market(s => s.OrderAsync(f.Admin, f.Order.Id, default));
        Assert.NotNull(adminView.Order.CompletedAt);
        Assert.Equal("AwaitingCommissionPayment", adminView.Order.WorkflowStatus);
        await AssertOrderSettlement(f.Seller, f.Buyer, f.Admin, view, "AwaitingCommissionPayment", 500);
        var flow = await Flow(f.Buyer, f.Order.Id);
        Assert.NotNull(flow.CompletedAt);
        Assert.True(flow.BothCompletionConfirmed);
        Assert.Equal(0, flow.CommissionOutstanding);
        await Market(s =>
            s.CollectCommissionAsync(
                f.Admin,
                f.Order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Amount = 500,
                    Reference = "LEGACY-" + Guid.NewGuid(),
                    Issuer = "VYGO bank",
                },
                default
            )
        );
        await AssertOrderSettlement(f.Seller, f.Buyer, f.Admin, view, "Completed", 0);
    }

    [Fact]
    public async Task CommissionCompletion_MissingPolicyDoesNotMeanSettled_ExplicitZeroRateSettlesWithoutTransfer()
    {
        var f = await CommissionDue(false);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.Remove(await db.Set<MarketplaceCommissionAccount>().SingleAsync(a => a.OrderId == f.Order.Id));
            await db.SaveChangesAsync();
        }
        var order = await GoodsCompletedWithCommission(f.Seller, f.Buyer, f.Order);
        await AssertOrderSettlement(f.Seller, f.Buyer, f.Admin, order, "AwaitingCommissionPolicy", 0);
        await Policy(f.Admin, f.Seller, 0);
        await Market(s => s.AdoptPolicyAsync(f.Seller, f.Order.Id, Guid.NewGuid(), default));
        await AssertOrderSettlement(f.Seller, f.Buyer, f.Admin, order, "Completed", 0);
        Assert.Empty(await Market(s => s.CommissionPaymentsAsync(f.Seller, f.Order.Id, null, false, default)));
    }

    [Fact]
    public async Task CommissionCompletion_FeeCannotBePaidBeforeBuyerAndSellerComplete()
    {
        var f = await CommissionDue(false);
        await Error(
            "COMMISSION_ORDER_NOT_COMPLETED",
            () =>
                Market(s =>
                    s.CollectCommissionAsync(
                        f.Admin,
                        f.Order.Id,
                        new()
                        {
                            RequestKey = Guid.NewGuid(),
                            Amount = 500,
                            Reference = "EARLY-" + Guid.NewGuid(),
                            Issuer = "VYGO bank",
                        },
                        default
                    )
                )
        );
        Assert.Null((await Call(s => s.GetAsync(f.Seller, f.Order.Id, default))).CompletedAt);
        var order = await GoodsCompletedWithCommission(f.Seller, f.Buyer, f.Order);
        Assert.NotNull(order.CompletedAt);
    }
}
