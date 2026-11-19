using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private async Task<SalesDocumentResponse> GoodsCompletedWithCommission(Guid seller, Guid buyer, SalesDocumentResponse order)
    {
        var delivery = await Act(seller, await Create(seller, Input(order.RfqId, order, "Delivery")), "Confirm");
        order = await Call(s => s.GetAsync(buyer, order.Id, default));
        order = await Act(buyer, order, "Finalize");
        var flow = await Flow(seller, order.Id);
        return flow.CommissionOutstanding > 0 || flow.CommissionPolicyMissing ? order : await Act(seller, order, "Finalize");
    }

    [Fact]
    public async Task CommissionCompletion_RequiresBothConsentsAndFullAdminReceipt_PartialOrRejectedProofDoesNotComplete()
    {
        var f = await CommissionDue(); var bank = await TestCommissionBank(f.Admin);
        var order = await GoodsCompletedWithCommission(f.Seller, f.Buyer, f.Order);
        Assert.Null(order.CompletedAt); Assert.Equal("AwaitingCommissionPayment", order.WorkflowStatus);
        Assert.False((await Flow(f.Seller, order.Id)).BothCompletionConfirmed);
        Assert.False((await Flow(f.Seller, order.Id)).CompletionConfirmedByMe);
        await Error("COMMISSION_PAYMENT_REQUIRED", () => Act(f.Seller, order, "Finalize"));
        var submission = await Market(s => s.SubmitCommissionPaymentAsync(f.Seller, order.Id, new(Guid.NewGuid(), 200, "PARTIAL", bank.Version, [CommissionProof()]), default));
        await Error("COMMISSION_PAYMENT_REQUIRED", () => Act(f.Seller, order, "Finalize"));
        Assert.Equal("AwaitingCommissionConfirmation", (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).WorkflowStatus);
        await Market(s => s.ReviewCommissionPaymentAsync(f.Admin, submission.Id, new() { RequestKey = Guid.NewGuid(), Reference = "PARTIAL-" + Guid.NewGuid() }, default));
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Null(order.CompletedAt); Assert.Equal("AwaitingCommissionPayment", order.WorkflowStatus);
        await Error("COMMISSION_PAYMENT_REQUIRED", () => Act(f.Seller, order, "Finalize"));
        var rejected = await Market(s => s.SubmitCommissionPaymentAsync(f.Seller, order.Id, new(Guid.NewGuid(), 300, "REJECT", bank.Version, [CommissionProof()]), default));
        await Market(s => s.ReviewCommissionPaymentAsync(f.Admin, rejected.Id, new() { RequestKey = Guid.NewGuid(), Action = "Reject", Note = "Chưa thực nhận" }, default));
        Assert.Null((await Call(s => s.GetAsync(f.Seller, order.Id, default))).CompletedAt);
        await Error("COMMISSION_PAYMENT_REQUIRED", () => Act(f.Seller, order, "Finalize"));
        var final = await Market(s => s.SubmitCommissionPaymentAsync(f.Seller, order.Id, new(Guid.NewGuid(), 300, "FINAL", bank.Version, [CommissionProof()]), default));
        var confirm = new CommissionPaymentReview { RequestKey = Guid.NewGuid(), Reference = "FINAL-" + Guid.NewGuid() };
        await Market(s => s.ReviewCommissionPaymentAsync(f.Admin, final.Id, confirm, default));
        await Market(s => s.ReviewCommissionPaymentAsync(f.Admin, final.Id, confirm, default));
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Null(order.CompletedAt);
        Assert.False((await Flow(f.Seller, order.Id)).CompletionConfirmedByMe);
        order = await Act(f.Seller, order, "Finalize");
        foreach (var actor in new[] { f.Buyer, f.Seller }) {
            var view = await Call(s => s.GetAsync(actor, order.Id, default));
            Assert.NotNull(view.CompletedAt); Assert.Equal("Completed", view.WorkflowStatus);
            Assert.Equal(0, (await Flow(actor, order.Id)).CommissionOutstanding);
        }
        using var scope = factory.Services.CreateScope();
        Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<VygoDbContext>().Set<SalesEvent>().CountAsync(x => x.DocumentId == order.Id && x.Action == "Completed"));
    }

    [Fact]
    public async Task CommissionCompletion_LegacyCompletedOrderWithUnpaidFeeShowsPendingUntilFeeReceived()
    {
        var f = await CommissionDue();
        await GoodsCompletedWithCommission(f.Seller, f.Buyer, f.Order);
        using (var scope = factory.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>(); var order = await db.Set<SalesDocument>().SingleAsync(x => x.Id == f.Order.Id);
            order.CompletedAt = DateTimeOffset.UtcNow; order.State = "Closed"; await db.SaveChangesAsync();
        }
        var view = await Call(s => s.GetAsync(f.Seller, f.Order.Id, default));
        Assert.Null(view.CompletedAt); Assert.Equal("AwaitingCommissionPayment", view.WorkflowStatus);
        var adminView = await Market(s => s.OrderAsync(f.Admin, f.Order.Id, default));
        Assert.Null(adminView.Order.CompletedAt); Assert.Equal("AwaitingCommissionPayment", adminView.Order.WorkflowStatus);
        Assert.DoesNotContain((await Market(s => s.OrdersAsync(f.Admin, f.Order.Number, "Completed", 1, default))).Items, item => item.Id == f.Order.Id);
        var flow = await Flow(f.Buyer, f.Order.Id); Assert.Null(flow.CompletedAt); Assert.True(flow.BothCompletionConfirmed);
        await Market(s => s.CollectCommissionAsync(f.Admin, f.Order.Id, new() { RequestKey = Guid.NewGuid(), Amount = 500, Reference = "LEGACY-" + Guid.NewGuid(), Issuer = "VYGO bank" }, default));
        Assert.NotNull((await Call(s => s.GetAsync(f.Buyer, f.Order.Id, default))).CompletedAt);
    }

    [Fact]
    public async Task CommissionCompletion_FeePaidBeforeConsentsStillRequiresBuyerAndSeller()
    {
        var f = await CommissionDue();
        await Market(s => s.CollectCommissionAsync(f.Admin, f.Order.Id, new() { RequestKey = Guid.NewGuid(), Amount = 500, Reference = "EARLY-" + Guid.NewGuid(), Issuer = "VYGO bank" }, default));
        Assert.Null((await Call(s => s.GetAsync(f.Seller, f.Order.Id, default))).CompletedAt);
        var order = await GoodsCompletedWithCommission(f.Seller, f.Buyer, f.Order);
        Assert.NotNull(order.CompletedAt);
    }
}
