using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task OrderWorkflowStatus_FollowsShipmentPaymentAndCompletion_InBothListAndDetail()
    {
        var f = await Seed();
        var order = await Order(f);
        async Task Check(string expected)
        {
            foreach (var actor in new[] { f.Seller, f.Buyer })
            {
                var detail = await Call(s => s.GetAsync(actor, order.Id, default));
                Assert.Equal(expected, detail.WorkflowStatus);
                var list = await Call(s => s.ListAsync(actor, "Order", "Accepted", order.Number, 1, default));
                Assert.Equal(expected, Assert.Single(list.Items).WorkflowStatus);
            }
        }
        await Check("AwaitingShipment");
        var delivery = await Create(f.Seller, Input(f.Rfq, order, "Delivery"));
        await Check("AwaitingShipmentConfirmation");
        delivery = await Act(f.Seller, delivery, "Confirm");
        await Check("AwaitingReceipt");
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        await Check("AwaitingPayment");
        var payment = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 10000));
        await Check("AwaitingPaymentConfirmation");
        await Act(f.Seller, payment, "Confirm");
        await Check("AwaitingCompletion");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        order = await Act(f.Buyer, order, "Finalize");
        Assert.True((await Flow(f.Buyer, order.Id)).CompletionConfirmedByMe);
        Assert.False((await Flow(f.Seller, order.Id)).CompletionConfirmedByMe);
        order = await Act(f.Seller, order, "Finalize");
        Assert.Equal("Completed", order.WorkflowStatus);
        Assert.False((await Flow(f.Buyer, order.Id)).CompletionConfirmedByMe);
    }

    [Fact]
    public async Task OrderWorkflowStatus_TracksPartialShipmentsBeforeWaitingForRemainder_AndShowsHolds()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery", 4)), "Confirm");
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal("AwaitingReceipt", order.WorkflowStatus);
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal("PartiallyShipped", order.WorkflowStatus);
        order = await Act(f.Seller, order, "Hold", "Delivery delayed");
        Assert.Equal("OnHold", order.WorkflowStatus);
    }
}
