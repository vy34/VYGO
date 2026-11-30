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
    public async Task ShipmentDeadline_SellerConfirmsAnIndependentDateOnARepeatOrder()
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var quotedDate = today.AddDays(1);
        var requestedArrival = today.AddDays(15);
        var newDeadline = requestedArrival.AddDays(-1);
        var quote = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, shipByOn: quotedDate)), "SendQuote");
        var first = await Act(f.Buyer, await Create(f.Buyer, Input(f.Rfq, quote, "Order", 2)), "PlaceOrder");
        first = await Act(f.Seller, first, "ConfirmOrder", shipByOn: quotedDate);
        var second = await Act(
            f.Buyer,
            await Create(f.Buyer, Input(f.Rfq, quote, "Order", 2, neededOn: requestedArrival)),
            "PlaceOrder"
        );
        var sellerView = await Call(s => s.GetAsync(f.Seller, second.Id, default));
        Assert.Equal(quotedDate, sellerView.QuotedDeliveryOn);
        Assert.Null(sellerView.OfficialDeliveryOn);
        Assert.Equal(requestedArrival, sellerView.RequestedDeliveryOn);
        Assert.Equal(requestedArrival, sellerView.NeededOn);
        Assert.Equal("ConfirmOrder", Assert.Single(sellerView.Guidance!.Tasks).Action);
        Assert.DoesNotContain("ProposeShipmentDeadline", sellerView.AllowedActions);
        await Error("SHIPMENT_DEADLINE_REQUIRED", () => Act(f.Seller, sellerView, "ConfirmOrder"));
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, second, "ConfirmOrder", shipByOn: newDeadline));
        await Error(
            "SALES_ACTION_FORBIDDEN",
            () => Act(f.Seller, sellerView, "ProposeShipmentDeadline", shipByOn: newDeadline)
        );
        var accepted = await Act(f.Seller, sellerView, "ConfirmOrder", shipByOn: newDeadline);
        Assert.Equal("Accepted", accepted.State);
        Assert.Equal(newDeadline, accepted.OfficialDeliveryOn);
        Assert.Null(accepted.ProposedDeliveryOn);
        Assert.Equal(requestedArrival, accepted.RequestedDeliveryOn);
        Assert.Equal(requestedArrival, accepted.NeededOn);
        Assert.Equal(quotedDate, (await Call(s => s.GetAsync(f.Buyer, first.Id, default))).ShipByOn);
        Assert.Equal(quotedDate, (await Call(s => s.GetAsync(f.Buyer, quote.Id, default))).ShipByOn);
    }

    [Theory]
    [InlineData("SendQuote")]
    [InlineData("Publish")]
    public async Task ShipmentDeadline_QuotationRequiresADateBeforeSending(string action)
    {
        var f = await Seed();
        var quote = await Create(f.Seller, Input(f.Rfq, omitShipmentDeadline: true));
        if (action == "Publish")
            quote = await Approved(f.Seller, quote);
        await Error("SHIPMENT_DEADLINE_REQUIRED", () => Act(f.Seller, quote, action));
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        quote = await SetShipmentDeadline(f.Seller, quote, today.AddDays(-1));
        await Error("SHIPMENT_DEADLINE_PAST", () => Act(f.Seller, quote, action));
        var shipBy = today.AddDays(7);
        quote = await SetShipmentDeadline(f.Seller, quote, shipBy);
        quote = await Act(f.Seller, quote, action);
        Assert.Equal("Published", quote.State);
        Assert.Equal(shipBy, (await Call(s => s.GetAsync(f.Buyer, quote.Id, default))).ShipByOn);
    }

    [Fact]
    public async Task ShipmentDeadline_ConfirmationRequiresAValidDateWhenQuoteOmitsIt()
    {
        var f = await Seed();
        var quote = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq)), "SendQuote");
        quote = await SetShipmentDeadline(f.Seller, quote, null);
        var order = await Act(f.Buyer, await Create(f.Buyer, Input(f.Rfq, quote, "Order")), "PlaceOrder");
        Assert.Null(order.NeededOn);
        await Error("SHIPMENT_DEADLINE_REQUIRED", () => Act(f.Seller, order, "ConfirmOrder"));
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        await Error("SHIPMENT_DEADLINE_PAST", () => Act(f.Seller, order, "ConfirmOrder", shipByOn: today.AddDays(-1)));
        foreach (var actor in new[] { f.Buyer, f.Seller })
        {
            var pending = await Call(s =>
                s.RegisterAsync(actor, "Order", null, order.Number, 1, default, null, null, new(), null)
            );
            Assert.Equal(
                "ShipmentDeadlineMissing",
                Assert.Single(pending.Items).DeliveryTiming!.ShipmentDeadlineStatus
            );
        }

        var shipBy = today.AddDays(10);
        var key = Guid.NewGuid();
        var confirmed = await Act(f.Seller, order, "ConfirmOrder", key: key, shipByOn: shipBy);
        Assert.Equal("Accepted", confirmed.State);
        Assert.Equal(shipBy, confirmed.OfficialDeliveryOn);
        Assert.Single(confirmed.Events, e => e.Action == "ConfirmOrder");
        var replay = await Act(f.Seller, order, "ConfirmOrder", key: key, shipByOn: shipBy);
        Assert.Equal(confirmed.Version, replay.Version);
        Assert.Single(
            await Ops(s => s.NoticesAsync(f.Buyer, null, default)),
            notice => notice.DocumentId == order.Id && notice.Title.Contains("ConfirmOrder")
        );
        var register = await Call(s =>
            s.RegisterAsync(f.Buyer, "Order", null, order.Number, 1, default, null, null, new(), null)
        );
        var timing = Assert.Single(register.Items).DeliveryTiming!;
        Assert.Equal(shipBy, timing.ShipByOn);
        Assert.Equal(10, timing.ShipByOn!.Value.DayNumber - timing.Today.DayNumber);
    }

    [Fact]
    public async Task ShipmentDeadline_SellerSubmissionAndBuyerAcceptanceRequireAValidDate()
    {
        var f = await Seed();
        var quote = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq)), "SendQuote");
        quote = await SetShipmentDeadline(f.Seller, quote, null);
        quote = await Act(f.Buyer, quote, "Accept");
        var draft = await Create(f.Seller, Input(f.Rfq, quote, "Order"));
        await Error("SHIPMENT_DEADLINE_REQUIRED", () => Act(f.Seller, draft, "Submit"));

        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        draft = await SetShipmentDeadline(f.Seller, draft, today);
        var order = await Approved(f.Seller, draft);
        order = await SetShipmentDeadline(f.Seller, order, today.AddDays(-1));
        await Error("SHIPMENT_DEADLINE_PAST", () => Act(f.Buyer, order, "Accept"));
        order = await SetShipmentDeadline(f.Seller, order, null);
        await Error("SHIPMENT_DEADLINE_REQUIRED", () => Act(f.Buyer, order, "Accept"));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ShipmentDeadline_AdvanceControlsEligibilityWithoutChangingAgreedDate(bool paidAfterShipBy)
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var dueOn = today.AddDays(paidAfterShipBy ? -3 : 7);
        var shipBy = dueOn.AddDays(2);
        var quotedShipBy = paidAfterShipBy ? today : shipBy;
        var terms = new PaymentScheduleTerms
        {
            Lines =
            [
                new()
                {
                    Label = "Advance",
                    Trigger = "FixedDate",
                    DueOn = dueOn,
                    RequiredBeforeDelivery = true,
                },
            ],
        };
        var quote = await Act(
            f.Seller,
            await Create(f.Seller, Input(f.Rfq, schedule: terms, shipByOn: quotedShipBy)),
            "SendQuote"
        );
        var order = await Create(f.Buyer, Input(f.Rfq, quote, "Order", shipByOn: today));
        Assert.Equal(quotedShipBy, order.RequestedDeliveryOn);
        Assert.Null(order.OfficialDeliveryOn);
        order = await Act(f.Buyer, order, "PlaceOrder");
        order = await Act(f.Seller, order, "ConfirmOrder", shipByOn: order.RequestedDeliveryOn ?? order.ShipByOn);
        if (paidAfterShipBy)
            order = await SetShipmentDeadline(f.Seller, order, shipBy);
        Assert.False(order.Operations!.CanShip);
        Assert.Equal(dueOn, Assert.Single(order.PaymentSchedule!.Installments).DueOn);

        var payment = await CashWithEvidence(f.Seller, ScheduledCash(f.Rfq, order, order.Total, today));
        await Act(f.Seller, payment, "Confirm");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(shipBy, order.ShipByOn);
        Assert.Equal(dueOn, Assert.Single(order.PaymentSchedule!.Installments).DueOn);
        Assert.True(order.Operations!.CanShip);
        Assert.Equal(paidAfterShipBy ? "ShipmentRescheduleRequired" : null, order.Operations.ShipmentDeadlineStatus);
        Assert.Equal(paidAfterShipBy ? "ShipmentRescheduleRequired" : "AwaitingShipment", order.WorkflowStatus);
        foreach (var actor in new[] { f.Buyer, f.Seller })
        {
            var register = await Call(s =>
                s.RegisterAsync(actor, "Order", null, order.Number, 1, default, null, null, new(), null)
            );
            var row = Assert.Single(register.Items);
            Assert.Equal(order.Operations.DeliveryTiming, row.DeliveryTiming);
            Assert.Equal(shipBy, row.DeliveryTiming!.ShipByOn);
        }
    }

    [Fact]
    public async Task ShipmentDeadline_OverdueRemainderCanBeClosedWhilePostedDeliveryIsPreserved()
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var quote = await Quote(f);
        var terms = new PaymentScheduleTerms { Lines = [new() { Label = "On receipt", Trigger = "EachReceipt" }] };
        var order = await Create(
            f.Seller,
            Input(f.Rfq, quote, "Order", schedule: terms, shipByOn: today, neededOn: today.AddDays(-1))
        );
        order = await Act(f.Buyer, await Approved(f.Seller, order), "Accept");
        order = await SetShipmentDeadline(f.Seller, order, today.AddDays(-2));
        await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery", quantity: 4)), "Confirm");
        var draft = await Create(f.Seller, Input(f.Rfq, order, "Delivery", quantity: 2));
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal("ShipmentOverdue", order.WorkflowStatus);
        Assert.Equal("ShipmentOverdue", order.Operations!.ShipmentDeadlineStatus);
        Assert.True(order.Operations.ReceiptOverdue);

        order = await Act(f.Buyer, order, "Close");
        Assert.Equal("Accepted", order.State);
        Assert.Contains(order.Events, e => e.Action == "CloseRequested");
        await Act(f.Seller, draft, "Cancel");
        order = await Act(f.Seller, await Call(s => s.GetAsync(f.Seller, order.Id, default)), "Close");
        Assert.Equal("Closed", order.State);
        Assert.Equal(6m, Assert.Single(order.Lines).ClosedQuantity);
        Assert.Equal(4000m, order.Money!.Expected);
        Assert.Equal("ReceiptOverdue", order.WorkflowStatus);
        var register = await Call(s =>
            s.RegisterAsync(f.Buyer, "Order", null, order.Number, 1, default, null, null, new(), null)
        );
        var timing = Assert.Single(register.Items).DeliveryTiming!;
        Assert.Null(timing.ShipByOn);
        Assert.Equal(today.AddDays(-1), timing.ReceiveByOn);
        Assert.True(timing.ReceiptOverdue);
    }

    [Fact]
    public async Task ShipmentDeadline_ExistingOrderGetsADateOnlyAfterBothPartiesAgree()
    {
        var f = await Seed();
        var order = await Order(f);
        order = await SetShipmentDeadline(f.Seller, order, null);
        Assert.Equal("ShipmentDeadlineMissing", order.Operations!.ShipmentDeadlineStatus);
        var register = await Call(s =>
            s.RegisterAsync(f.Seller, "Order", null, order.Number, 1, default, null, null, new(), null)
        );
        Assert.Equal("ShipmentDeadlineMissing", Assert.Single(register.Items).DeliveryTiming!.ShipmentDeadlineStatus);
        var shipBy = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null).AddDays(4);
        order = await Call(s =>
            s.OrderChangeAsync(
                f.Seller,
                order.Id,
                new()
                {
                    Action = "Propose",
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Destination = order.Destination,
                    NeededOn = order.NeededOn,
                    ShipByOn = shipBy,
                    Reason = "Agree a shipment deadline",
                    Lines = order.Lines.Select(l => new OrderChangeLine(l.Id, l.Quantity, l.UnitPrice)).ToArray(),
                },
                default
            )
        );
        Assert.Null(order.ShipByOn);
        Assert.Equal(shipBy, order.OrderChanges!.Proposal!.ShipByOn);
        order = await Call(s =>
            s.OrderChangeAsync(
                f.Buyer,
                order.Id,
                new()
                {
                    Action = "Accept",
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                },
                default
            )
        );
        Assert.Equal(shipBy, order.ShipByOn);
        Assert.Null(order.Operations!.ShipmentDeadlineStatus);
    }

    private async Task<SalesDocumentResponse> SetShipmentDeadline(
        Guid actor,
        SalesDocumentResponse document,
        DateOnly? shipByOn
    )
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var entity = await db.Set<SalesDocument>().FindAsync(document.Id);
        entity!.ShipByOn = shipByOn;
        await db.SaveChangesAsync();
        return await Call(s => s.GetAsync(actor, document.Id, default));
    }
}
