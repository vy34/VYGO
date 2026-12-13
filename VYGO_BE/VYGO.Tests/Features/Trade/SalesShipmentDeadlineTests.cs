using System.Text.Json;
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
        Assert.Equal("AwaitingShipmentCancellation", order.WorkflowStatus);
        Assert.Single(order.Events, e => e.Action == "ShipmentCancellationRequested");
        Assert.DoesNotContain(order.Events, e => e.Action == "Close");
        Assert.False(order.Operations!.CanShip);
        var sellerView = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.DoesNotContain("Create:Delivery", sellerView.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, draft, "Confirm"));
        await Error(
            "SHIPMENT_CANCELLATION_PENDING",
            () => Create(f.Seller, Input(f.Rfq, order, "Delivery", quantity: 2))
        );
        await Error("DOCUMENT_HAS_PENDING_CHILDREN", () => Act(f.Seller, sellerView, "Close"));
        await Act(f.Seller, draft, "Cancel");
        order = await Act(f.Seller, await Call(s => s.GetAsync(f.Seller, order.Id, default)), "Close");
        Assert.Equal("Closed", order.State);
        Assert.Contains(order.Events, e => e.Action == "ShipmentCancellationConfirmed");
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
    public async Task ShipmentDeadline_ActualLateShipmentRemainsVisibleAfterBuyerReceives()
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var deadline = today.AddDays(-3);
        var shippedOn = today.AddDays(-2);
        var order = await Order(f);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var confirmation = await db.Set<SalesEvent>()
                .FindAsync(Assert.Single(order.Events, e => e.Action == "Accept").Id);
            confirmation!.CreatedAt = confirmation.CreatedAt.AddDays(-5);
            var agreement = await db.Set<SalesEvent>()
                .FindAsync(Assert.Single(order.Events, e => e.Action == "DeliveryDateAgreed").Id);
            agreement!.CreatedAt = confirmation.CreatedAt;
            agreement.Message = JsonSerializer.Serialize(
                Assert.Single(order.DeliveryDateHistory) with
                {
                    AgreedAt = confirmation.CreatedAt,
                    OfficialOn = deadline,
                }
            );
            await db.SaveChangesAsync();
        }
        order = await SetShipmentDeadline(f.Seller, order, deadline);
        var delivery = await Create(f.Seller, Input(f.Rfq, order, "Delivery"));
        await Error("SHIPMENT_DATE_INVALID", () => Act(f.Seller, delivery, "Confirm", occurredOn: today.AddDays(1)));
        delivery = await Act(f.Seller, delivery, "Confirm", occurredOn: shippedOn);
        var buyerDelivery = await Call(s => s.GetAsync(f.Buyer, delivery.Id, default));
        Assert.Equal(new ShipmentRecord(shippedOn, deadline), buyerDelivery.Shipment);
        Assert.True(buyerDelivery.Shipment!.IsLate);
        await Error(
            "RECEIPT_BEFORE_SHIPMENT",
            () => Act(f.Buyer, buyerDelivery, "AcknowledgeDelivery", occurredOn: shippedOn.AddDays(-1))
        );
        await Act(f.Buyer, buyerDelivery, "AcknowledgeDelivery", occurredOn: shippedOn.AddDays(1));
        var flow = await Flow(f.Buyer, order.Id);
        Assert.True(Assert.Single(flow.Documents, d => d.Kind == "Delivery").Shipment!.IsLate);
        Assert.Equal(10m, Assert.Single(flow.Lines).Received);
        Assert.Equal(deadline, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).ShipByOn);
    }

    [Fact]
    public async Task ShipmentCancellation_PreviousCloseRequestCanStillBeConfirmed()
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var order = await SetShipmentDeadline(f.Buyer, await Order(f), today);
        order = await Act(f.Buyer, order, "Close");
        Assert.Contains(order.Events, e => e.Action == "CloseRequested");
        Assert.Null(order.Operations!.ShipmentCancellation);

        order = await SetShipmentDeadline(f.Seller, order, today.AddDays(-1));
        Assert.Equal("AwaitingShipmentCancellation", order.WorkflowStatus);
        Assert.DoesNotContain("Create:Delivery", order.AllowedActions);
        order = await Act(f.Seller, order, "Close");
        Assert.Equal("Closed", order.State);
        Assert.Contains(order.Events, e => e.Action == "ShipmentCancellationConfirmed");
    }

    [Theory]
    [InlineData("ConfirmBeforeReply")]
    [InlineData("ConfirmAfterReply")]
    [InlineData("RejectAfterReply")]
    public async Task ShipmentCancellation_After48HoursBuyerCanEscalate(string sellerDecision)
    {
        var f = await Seed();
        var admin = await Admin();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var order = await SetShipmentDeadline(f.Buyer, await Order(f), today.AddDays(-4));
        order = await Act(f.Buyer, order, "Close", "Seller missed the agreed shipment date");
        var request = order.Operations!.ShipmentCancellation!;
        Assert.Equal(request.RequestedAt.AddHours(48), request.RespondBy);
        Assert.False(request.ResponseOverdue);
        foreach (var participant in new[] { f.Buyer, f.Seller })
        {
            var register = await Call(s =>
                s.RegisterAsync(participant, "Order", null, order.Number, 1, default, null, null, new(), null)
            );
            var timing = Assert.Single(register.Items).DeliveryTiming!;
            Assert.Equal(request.RespondBy, timing.ShipmentCancellationRespondBy);
            Assert.False(timing.ShipmentCancellationResponseOverdue);
        }
        Assert.DoesNotContain("EscalateShipmentCancellation", order.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, order, "EscalateShipmentCancellation"));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var requested = await db.Set<SalesEvent>()
                .FindAsync(Assert.Single(order.Events, e => e.Action == "ShipmentCancellationRequested").Id);
            var agreement = await db.Set<SalesEvent>()
                .FindAsync(Assert.Single(order.Events, e => e.Action == "DeliveryDateAgreed").Id);
            requested!.CreatedAt = requested.CreatedAt.AddHours(-49);
            agreement!.CreatedAt = requested.CreatedAt.AddDays(-1);
            await db.SaveChangesAsync();
        }

        var ready = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.True(ready.Operations!.ShipmentCancellation!.ResponseOverdue);
        var overdueRegister = await Call(s =>
            s.RegisterAsync(f.Buyer, "Order", null, order.Number, 1, default, null, null, new(), null)
        );
        var overdueTiming = Assert.Single(overdueRegister.Items).DeliveryTiming!;
        Assert.Equal(ready.Operations.ShipmentCancellation.RespondBy, overdueTiming.ShipmentCancellationRespondBy);
        Assert.True(overdueTiming.ShipmentCancellationResponseOverdue);
        Assert.Contains("EscalateShipmentCancellation", ready.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, ready, "EscalateShipmentCancellation"));
        var key = Guid.NewGuid();
        order = await Act(f.Buyer, ready, "EscalateShipmentCancellation", "", key: key);
        Assert.Equal(order.Version, (await Act(f.Buyer, ready, "EscalateShipmentCancellation", "", key: key)).Version);
        var support = order.Operations!.ShipmentCancellationSupport!;
        Assert.True(support.AwaitingResponse);
        Assert.Equal(request.Reason, support.Reason);
        Assert.Equal(ready.Operations.ShipmentCancellation.RespondBy, support.SellerRespondBy);
        Assert.DoesNotContain("EscalateShipmentCancellation", order.AllowedActions);
        var queue = await Market(s =>
            s.OrdersAsync(admin, order.Number, "ShipmentCancellationNeedsSupport", 1, default)
        );
        Assert.True(Assert.Single(queue.Items).ShipmentCancellationNeedsSupport);
        Assert.Equal(support, (await Market(s => s.OrderAsync(admin, order.Id, default))).ShipmentCancellationSupport);
        Assert.Single(
            await Ops(s => s.NoticesAsync(admin, null, default)),
            n => n.DocumentId == order.Id && n.Title.Contains("ShipmentCancellationEscalated")
        );

        var reply = new ShipmentCancellationSupportReply
        {
            SupportId = support.Id,
            RequestKey = Guid.NewGuid(),
            Message = "Please confirm the outstanding goods with the buyer.",
        };
        if (sellerDecision == "ConfirmBeforeReply")
        {
            order = await Act(f.Seller, await Call(s => s.GetAsync(f.Seller, order.Id, default)), "Close");
            Assert.Equal("Closed", order.State);
            Assert.False(order.Operations!.ShipmentCancellationSupport!.AwaitingResponse);
            Assert.Equal("ClosedFrom", order.Operations.ShipmentCancellationSupport.Outcome);
            Assert.Null(order.Operations.DeliveryTiming?.ShipmentCancellationRespondBy);
            Assert.Empty(
                (
                    await Market(s =>
                        s.OrdersAsync(admin, order.Number, "ShipmentCancellationNeedsSupport", 1, default)
                    )
                ).Items
            );
            await Error(
                "SHIPMENT_CANCELLATION_SUPPORT_CHANGED",
                () => Market(s => s.RespondToShipmentCancellationAsync(admin, order.Id, reply, default))
            );
            return;
        }
        await Error(
            "MARKETPLACE_ADMIN_REQUIRED",
            () => Market(s => s.RespondToShipmentCancellationAsync(f.Buyer, order.Id, reply, default))
        );
        var result = await Market(s => s.RespondToShipmentCancellationAsync(admin, order.Id, reply, default));
        Assert.Equal(result, await Market(s => s.RespondToShipmentCancellationAsync(admin, order.Id, reply, default)));
        Assert.False(result.AwaitingResponse);
        Assert.Equal(reply.Message, result.Response);
        Assert.Null(result.Outcome);
        queue = await Market(s => s.OrdersAsync(admin, order.Number, "ShipmentCancellationNeedsSupport", 1, default));
        Assert.False(Assert.Single(queue.Items).ShipmentCancellationNeedsSupport);
        Assert.Single(
            await Ops(s => s.NoticesAsync(f.Seller, null, default)),
            n => n.DocumentId == order.Id && n.Title.Contains("ShipmentCancellationResponseReminder")
        );
        Assert.Single(
            await Ops(s => s.NoticesAsync(f.Buyer, null, default)),
            n => n.DocumentId == order.Id && n.Title.Contains("ShipmentCancellationSupportResponded")
        );
        foreach (var participant in new[] { f.Buyer, f.Seller })
        {
            var view = await Call(s => s.GetAsync(participant, order.Id, default));
            Assert.Equal(reply.Message, view.Operations!.ShipmentCancellationSupport!.Response);
            Assert.NotNull(view.Operations.ShipmentCancellation);
        }
        var sellerRejects = sellerDecision == "RejectAfterReply";
        order = await Act(
            f.Seller,
            await Call(s => s.GetAsync(f.Seller, order.Id, default)),
            sellerRejects ? "RejectShipmentCancellation" : "Close"
        );
        Assert.Equal(sellerRejects ? "Accepted" : "Closed", order.State);
        var resolved = (await Market(s => s.OrderAsync(admin, order.Id, default))).ShipmentCancellationSupport!;
        Assert.Equal(sellerRejects ? "RejectShipmentCancellation" : "ClosedFrom", resolved.Outcome);
        Assert.Equal(reply.Message, resolved.Response);
        queue = await Market(s => s.OrdersAsync(admin, order.Number, "ShipmentCancellationNeedsSupport", 1, default));
        Assert.Empty(queue.Items);
    }

    [Fact]
    public async Task ShipmentCancellation_PrepaidOrderCanBeWithdrawnRejectedOrClosedForRefund()
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var quote = await Quote(f);
        var terms = new PaymentScheduleTerms
        {
            Lines =
            [
                new()
                {
                    Label = "Prepaid",
                    Trigger = "FixedDate",
                    DueOn = today.AddDays(-5),
                    RequiredBeforeDelivery = true,
                },
            ],
        };
        var order = await Create(f.Seller, Input(f.Rfq, quote, "Order", schedule: terms, shipByOn: today));
        order = await Act(f.Buyer, await Approved(f.Seller, order), "Accept");
        var payment = await CashWithEvidence(f.Seller, ScheduledCash(f.Rfq, order, order.Total, today.AddDays(-3)));
        payment = await Act(f.Seller, payment, "Confirm");
        order = await SetShipmentDeadline(f.Buyer, order, today.AddDays(-2));
        Assert.Equal("ShipmentOverdue", order.WorkflowStatus);
        Assert.Equal("Paid", order.Operations!.Payment);

        var key = Guid.NewGuid();
        var requested = await Act(f.Buyer, order, "Close", key: key);
        Assert.Equal(requested.Version, (await Act(f.Buyer, order, "Close", key: key)).Version);
        Assert.Single(requested.Events, e => e.Action == "ShipmentCancellationRequested");
        Assert.Contains("WithdrawShipmentCancellation", requested.AllowedActions);
        Assert.DoesNotContain("Close", requested.AllowedActions);
        Assert.Equal(0m, requested.Money!.Overpaid);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, requested, "RejectShipmentCancellation"));
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, requested, "WithdrawShipmentCancellation"));

        order = await Act(f.Buyer, requested, "WithdrawShipmentCancellation");
        Assert.Null(order.Operations!.ShipmentCancellation);
        order = await Act(f.Buyer, order, "Close");
        order = await Act(f.Seller, order, "RejectShipmentCancellation");
        Assert.Null(order.Operations!.ShipmentCancellation);
        Assert.Contains("Create:Delivery", order.AllowedActions);

        order = await Act(f.Buyer, order, "Close");
        order = await Act(f.Seller, order, "Close");
        Assert.Equal("Closed", order.State);
        Assert.Equal("Overpayment", order.WorkflowStatus);
        Assert.Equal(order.Total, order.Money!.Overpaid);
        Assert.Contains(order.Guidance!.Tasks, t => t.Action == "Create:Refund" && t.CanAct);
        var refund = await CashWithEvidence(f.Seller, CashInput(f.Rfq, payment, "Refund", order.Total));
        await Act(f.Buyer, refund, "Confirm");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(0m, order.Money!.Overpaid);
        Assert.Equal(0m, order.Money.NetReceived);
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
