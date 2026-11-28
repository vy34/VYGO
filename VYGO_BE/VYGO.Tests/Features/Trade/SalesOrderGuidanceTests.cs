using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task Guidance_ExposesParallelWorkAndConcreteBlockers_InListAndDetail()
    {
        var f = await Seed();
        var order = await Order(f);
        var seller = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        var shipping = Assert.Single(seller.Guidance!.Tasks, t => t.Code == "UNFULFILLED_QUANTITY");
        Assert.Equal(10m, shipping.Quantity);
        Assert.Equal("tons", shipping.Unit);
        Assert.Equal("Seller", shipping.ResponsibleParty);
        Assert.True(shipping.CanAct);
        Assert.Contains(seller.Guidance.CompletionBlockers, t => t.Code == "OUTSTANDING_BALANCE" && t.Amount == 10000m);
        var buyer = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Contains(buyer.Guidance!.Tasks, t => t.Action == "Create:Payment" && t.CanAct);
        Assert.Contains(buyer.Guidance.Tasks, t => t.Code == "UNFULFILLED_QUANTITY" && !t.CanAct);
        var list = await Call(s => s.ListAsync(f.Buyer, "Order", "Accepted", order.Number, 1, default));
        Assert.Equal(buyer.Guidance.Stage, Assert.Single(list.Items).Guidance!.Stage);
        Assert.Equal(buyer.Guidance.Tasks.ToArray(), Assert.Single(list.Items).Guidance!.Tasks.ToArray());

        await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery", 4)), "Confirm");
        seller = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Contains(seller.Guidance!.CompletionBlockers, t => t.Code == "UNFULFILLED_QUANTITY" && t.Quantity == 6m);
    }

    [Fact]
    public async Task Guidance_ResumesPaymentAndDistinguishesManualConfirmation()
    {
        var f = await Seed();
        var order = await Order(f);
        var payment = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 10000));
        Assert.Equal("UserRecorded", payment.PaymentSource);
        var seller = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        var pending = Assert.Single(seller.Guidance!.Tasks, t => t.Code == "PAYMENT_CONFIRMATION");
        Assert.Equal(payment.Id, pending.DocumentId);
        Assert.Equal("Seller", pending.ResponsibleParty);
        Assert.True(pending.CanAct);
        Assert.Equal(10000m, pending.Amount);
        var buyer = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.DoesNotContain(buyer.Guidance!.Tasks, t => t.Action == "Create:Payment");
        payment = await Act(f.Seller, await Call(s => s.GetAsync(f.Seller, payment.Id, default)), "Confirm");
        Assert.Equal("UserRecorded", payment.PaymentSource);
        seller = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.DoesNotContain(seller.Guidance!.CompletionBlockers, t => t.Code == "OUTSTANDING_BALANCE");
        Assert.Contains(seller.Guidance.CompletionBlockers, t => t.Code == "UNFULFILLED_QUANTITY");
    }

    [Fact]
    public async Task Guidance_WaitsForCounterpartyCompletion_ThenStopsOfferingActions()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        var payment = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 10000));
        await Act(f.Seller, payment, "Confirm");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        order = await Act(f.Buyer, order, "Finalize");
        var waiting = Assert.Single(order.Guidance!.Tasks);
        Assert.Equal("Seller", waiting.ResponsibleParty);
        Assert.False(waiting.CanAct);
        var seller = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Contains(
            seller.Guidance!.Tasks,
            t => t.ResponsibleParty == "Seller" && t.CanAct && t.Action == "Finalize"
        );
        order = await Act(f.Seller, seller, "Finalize");
        Assert.Equal("Completed", order.Guidance!.Stage);
        Assert.Empty(order.Guidance.Tasks);
        Assert.Empty(order.Guidance.CompletionBlockers);
    }

    [Fact]
    public async Task Guidance_DisputeTargetsCounterparty_AndBlocksNewShipping()
    {
        var f = await Seed();
        var order = await Order(f);
        order = await Call(s =>
            s.CaseAsync(
                f.Buyer,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = "Open",
                    Message = "Damaged packaging",
                },
                default
            )
        );
        var flow = await Flow(f.Buyer, order.Id);
        order = await Call(s =>
            s.CaseAsync(
                f.Buyer,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = "Propose",
                    CaseId = Assert.Single(flow.Cases).Id,
                    Message = "Replace packaging",
                },
                default
            )
        );
        var seller = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal("Resolution", seller.Guidance!.Stage);
        Assert.Contains(seller.Guidance.Tasks, t => t.Code == "OPEN_CASE" && t.ResponsibleParty == "Seller");
        Assert.DoesNotContain(seller.Guidance.Tasks, t => t.Action == "Create:Delivery" && t.CanAct);
    }

    [Fact]
    public async Task Guidance_TracksCommissionAndPointsOverpaymentToOriginalPayment()
    {
        var f = await CommissionDue();
        var seller = await Call(s => s.GetAsync(f.Seller, f.Order.Id, default));
        var fee = Assert.Single(seller.Guidance!.CompletionBlockers, t => t.Code == "COMMISSION_PAYMENT");
        Assert.True(fee.CanAct);
        Assert.Equal("Seller", fee.ResponsibleParty);
        Assert.Equal(500m, fee.Amount);
        Assert.Equal(500, (await Flow(f.Seller, f.Order.Id)).CommissionOutstanding);
        var bank = await TestCommissionBank(f.Admin);
        await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                f.Order.Id,
                new(Guid.NewGuid(), 500, "GUIDANCE-" + Guid.NewGuid(), bank.Version, [CommissionProof()]),
                default
            )
        );
        seller = await Call(s => s.GetAsync(f.Seller, f.Order.Id, default));
        var confirmation = Assert.Single(seller.Guidance!.CompletionBlockers, t => t.Code == "COMMISSION_CONFIRMATION");
        Assert.False(confirmation.CanAct);
        Assert.Equal("VYGO", confirmation.ResponsibleParty);
        Assert.True((await Flow(f.Seller, f.Order.Id)).CommissionPaymentPending);

        var delivery = (await Flow(f.Buyer, f.Order.Id)).Documents.Single(d => d.Kind == "Delivery");
        await Act(f.Seller, await Create(f.Buyer, Input(f.Order.RfqId, delivery, "Return", 2)), "Confirm");
        seller = await Call(s => s.GetAsync(f.Seller, f.Order.Id, default));
        var refund = Assert.Single(seller.Guidance!.CompletionBlockers, t => t.Code == "OVERPAYMENT_REQUIRES_REFUND");
        var cash = Assert.Single((await Flow(f.Seller, f.Order.Id)).Documents, d => d.Kind == "Payment");
        Assert.Equal(2000m, refund.Amount);
        Assert.Equal(cash.Id, refund.DocumentId);
        Assert.Equal("Create:Refund", refund.Action);
        Assert.True(refund.CanAct);
        await CashWithEvidence(f.Seller, CashInput(f.Order.RfqId, cash, "Refund", 2000));
        var buyer = await Call(s => s.GetAsync(f.Buyer, f.Order.Id, default));
        Assert.Contains(buyer.Guidance!.Tasks, t => t.Code == "REFUND_PENDING");
    }
}
