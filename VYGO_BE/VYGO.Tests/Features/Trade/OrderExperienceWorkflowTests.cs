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
    private Task<SalesDocumentResponse> Receive(
        Guid buyer,
        SalesDocumentResponse delivery,
        params GoodsReceiptInput[] rows
    ) =>
        Call(s =>
            s.ActAsync(
                buyer,
                delivery.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = delivery.Version,
                    Action = "AcknowledgeDelivery",
                    OccurredOn = delivery.GoodsReceiptToday,
                    ReceiptLines = rows,
                },
                default
            )
        );

    [Fact]
    public async Task OrderExperience_DepositGatesGuidanceAndShipment_UntilSellerConfirmsFullAdvance()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var seller = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal("AwaitingDeposit", seller.WorkflowStatus);
        Assert.False(seller.Operations!.CanShip);
        Assert.Equal(3000, seller.Operations.BeforeDeliveryOutstanding);
        Assert.DoesNotContain(seller.Guidance!.Tasks, t => t.Action == "Create:Delivery" && t.CanAct);
        var buyer = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Contains(buyer.Guidance!.Tasks, t => t.Code == "DEPOSIT_REQUIRED" && t.CanAct);
        var delivery = await Create(f.Seller, Input(f.Rfq, order, "Delivery"));
        await Error("PAYMENT_REQUIRED_BEFORE_DELIVERY", () => Act(f.Seller, delivery, "Confirm"));
        var payment = await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 1000));
        seller = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal("PAYMENT_CONFIRMATION", seller.Guidance!.Tasks[0].Code);
        Assert.False(seller.Operations!.CanShip);
        await Act(f.Seller, payment, "Confirm");
        await Error("PAYMENT_REQUIRED_BEFORE_DELIVERY", () => Act(f.Seller, delivery, "Confirm"));
        await Act(f.Seller, await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 2000)), "Confirm");
        seller = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.True(seller.Operations!.CanShip);
        Assert.Equal(0, seller.PaymentSchedule!.BeforeDeliveryOutstanding);
        await Act(f.Seller, delivery, "Confirm");
        buyer = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal("AWAITING_RECEIPT", buyer.Guidance!.Tasks.First(t => t.CanAct).Code);
        Assert.Equal("PaymentNotDue", buyer.Operations!.Payment);
    }

    [Fact]
    public async Task OrderExperience_PartialReceiptStartsOnlyItsOwnDeadline_AndDoesNotDoubleReceive()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        await Act(f.Seller, await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 3000)), "Confirm");
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        var line = delivery.Lines[0];
        var request = new SalesActionRequest
        {
            RequestKey = Guid.NewGuid(),
            ExpectedVersion = delivery.Version,
            Action = "AcknowledgeDelivery",
            OccurredOn = delivery.GoodsReceiptToday,
            ReceiptLines = [new(line.Id, 4, 4, 0)],
        };
        delivery = await Call(s => s.ActAsync(f.Buyer, delivery.Id, request, default));
        Assert.Equal(4, delivery.Lines[0].Received);
        var replay = await Call(s => s.ActAsync(f.Buyer, delivery.Id, request, default));
        Assert.Equal(4, replay.Lines[0].Received);
        var view = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(4, view.Lines[0].Received);
        Assert.NotEqual(order.Version, view.Version);
        var installments = view.PaymentSchedule!.Installments.Where(i => i.Trigger == "EachReceipt").ToArray();
        Assert.Equal(2800, Assert.Single(installments, i => i.DueOn != null).Amount);
        Assert.Equal(4200, Assert.Single(installments, i => i.DueOn == null).Amount);
        await Error(
            "RECEIPT_QUANTITY_INVALID",
            () => Receive(f.Buyer, delivery, new GoodsReceiptInput(line.Id, 7, 7, 0))
        );
        delivery = await Receive(f.Buyer, delivery, new GoodsReceiptInput(line.Id, 6, 6, 0));
        Assert.DoesNotContain("AcknowledgeDelivery", delivery.AllowedActions);
        var flow = await Flow(f.Buyer, order.Id);
        Assert.Equal(10, flow.Lines[0].Received);
        Assert.Equal(10, flow.Lines[0].Accepted);
        Assert.DoesNotContain("AWAITING_RECEIPT", flow.CompletionBlockers);
        Assert.Equal(2, flow.Documents.Count(d => d.Kind == "Receipt"));
    }

    [Fact]
    public async Task OrderExperience_RejectedGoodsOpenDispute_AndBlockCompletionAndShipping()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery", 4)), "Confirm");
        await Receive(f.Buyer, delivery, new GoodsReceiptInput(delivery.Lines[0].Id, 4, 3, 1));
        var flow = await Flow(f.Buyer, order.Id);
        Assert.Single(flow.Cases);
        Assert.Contains("OPEN_HOLD_OR_CASE", flow.CompletionBlockers);
        Assert.Contains("AWAITING_INSPECTION", flow.CompletionBlockers);
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal("OnHold", order.WorkflowStatus);
        Assert.False(order.Operations!.CanShip);
        Assert.DoesNotContain("Create:Delivery", order.AllowedActions);
        var receipt = Assert.Single(flow.Documents, d => d.Kind == "Receipt");
        Assert.Contains("Create:Return", receipt.AllowedActions);
    }

    [Fact]
    public async Task OrderExperience_DeferredInspectionCannotBeCompletedJustByPaying()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Receive(f.Buyer, delivery, new GoodsReceiptInput(delivery.Lines[0].Id, 10, 0, 0));
        await Act(f.Seller, await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 10000)), "Confirm");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal("AwaitingInspection", order.WorkflowStatus);
        await Error("ORDER_NOT_READY:AWAITING_INSPECTION", () => Act(f.Buyer, order, "Finalize"));
        var receipt = Assert.Single((await Flow(f.Buyer, order.Id)).Documents, d => d.Kind == "Receipt");
        var inspection = await Act(
            f.Buyer,
            await Create(
                f.Buyer,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Kind = "Inspection",
                    SourceId = receipt.Id,
                    RfqId = f.Rfq,
                    Lines =
                    [
                        new()
                        {
                            SourceLineId = receipt.Lines[0].Id,
                            Name = "Coffee",
                            Unit = "tons",
                            Quantity = 10,
                            AcceptedQuantity = 10,
                            UnitPrice = 1000,
                            TaxTreatment = "NotDeclared",
                        },
                    ],
                }
            ),
            "Confirm"
        );
        Assert.Equal("Confirmed", inspection.State);
        Assert.Empty((await Flow(f.Buyer, order.Id)).CompletionBlockers);
    }

    [Fact]
    public async Task OrderExperience_OverrideRemainsVisible_AndScheduleChangeRevokesIt()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        order = await Schedule(f.Seller, order, "OverrideDelivery");
        Assert.True(order.PaymentSchedule!.DeliveryPaymentOverridden);
        Assert.True(order.Operations!.CanShip);
        Assert.False(order.PaymentSchedule.CanOverrideDelivery);
        Assert.Equal(3000, order.PaymentSchedule.BeforeDeliveryOutstanding);
        order = await Schedule(f.Seller, order, "Propose", DepositSchedule());
        order = await Schedule(f.Buyer, order, "Accept");
        Assert.False(order.PaymentSchedule!.DeliveryPaymentOverridden);
        Assert.False(order.Operations!.CanShip);
    }

    [Fact]
    public async Task OrderExperience_WorkFiltersRespectActorAndCountAcrossPages()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var buyer = await Call(s => s.ListAsync(f.Buyer, "Order", null, order.Number, 1, default, work: "Mine"));
        Assert.Equal(order.Id, Assert.Single(buyer.Items).Id);
        var seller = await Call(s => s.ListAsync(f.Seller, "Order", null, order.Number, 1, default, work: "Mine"));
        Assert.Empty(seller.Items);
        Assert.Equal(0, seller.TotalCount);
        seller = await Call(s => s.ListAsync(f.Seller, "Order", null, order.Number, 1, default, work: "Waiting"));
        Assert.Equal(1, seller.TotalCount);
        var unrelated = await Seed();
        Assert.Empty(
            (await Call(s => s.ListAsync(unrelated.Buyer, "Order", null, order.Number, 1, default, work: "Mine"))).Items
        );
    }

    [Fact]
    public async Task OrderExperience_AmendmentRequiresCounterpartyAndKeepsStableLinesAndHistory()
    {
        var f = await Seed();
        var order = await Order(f);
        var lineId = order.Lines[0].Id;
        var command = new OrderChangeCommand
        {
            RequestKey = Guid.NewGuid(),
            ExpectedVersion = order.Version,
            Destination = "New warehouse",
            NeededOn = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(10),
            Reason = "Agreed revised price and date",
            Lines = [new(lineId, 8, 1200)],
        };
        order = await Call(s => s.OrderChangeAsync(f.Seller, order.Id, command, default));
        Assert.Equal(10000, order.Total);
        Assert.NotEqual("New warehouse", order.Destination);
        Assert.Contains("ORDER_CHANGE_PENDING", (await Flow(f.Buyer, order.Id)).CompletionBlockers);
        var buyerView = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.True(buyerView.OrderChanges!.CanReview);
        Assert.Equal(1200, Assert.Single(buyerView.OrderChanges.Proposal!.Lines).UnitPrice);
        await Error(
            "CASE_COUNTERPARTY_REQUIRED",
            () =>
                Call(s =>
                    s.OrderChangeAsync(
                        f.Seller,
                        order.Id,
                        new()
                        {
                            RequestKey = Guid.NewGuid(),
                            ExpectedVersion = order.Version,
                            Action = "Accept",
                        },
                        default
                    )
                )
        );
        var accept = new OrderChangeCommand
        {
            RequestKey = Guid.NewGuid(),
            ExpectedVersion = order.Version,
            Action = "Accept",
        };
        order = await Call(s => s.OrderChangeAsync(f.Buyer, order.Id, accept, default));
        Assert.Equal(9600, order.Total);
        Assert.Equal("New warehouse", order.Destination);
        Assert.Equal(lineId, order.Lines[0].Id);
        Assert.Null(order.OrderChanges!.Proposal);
        var replay = await Call(s => s.OrderChangeAsync(f.Buyer, order.Id, accept, default));
        Assert.Equal(order.Version, replay.Version);
        Assert.Contains(order.Events, e => e.Action == "OrderChangePreviousLine");
    }

    [Fact]
    public async Task OrderExperience_ExecutionLocksPriceChanges_ButAllowsAgreedFutureDeliveryAddress()
    {
        var f = await Seed();
        var order = await Order(f);
        await Create(f.Seller, Input(f.Rfq, order, "Delivery", 4));
        var line = order.Lines[0];
        await Error(
            "ORDER_AMOUNTS_LOCKED",
            () =>
                Call(s =>
                    s.OrderChangeAsync(
                        f.Seller,
                        order.Id,
                        new()
                        {
                            RequestKey = Guid.NewGuid(),
                            ExpectedVersion = order.Version,
                            Destination = "Changed warehouse",
                            Reason = "Change price after execution",
                            Lines = [new(line.Id, line.Quantity, 1200)],
                        },
                        default
                    )
                )
        );
        order = await Call(s =>
            s.OrderChangeAsync(
                f.Buyer,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Destination = "Changed warehouse",
                    Reason = "Future delivery address",
                    Lines = [new(line.Id, line.Quantity, line.UnitPrice)],
                },
                default
            )
        );
        order = await Call(s =>
            s.OrderChangeAsync(
                f.Seller,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = "Accept",
                },
                default
            )
        );
        Assert.Equal("Changed warehouse", order.Destination);
        Assert.Equal(10000, order.Total);
    }

    [Fact]
    public async Task OrderExperience_ReplacementDoesNotReduceDebt_AndOnlyReturnedQuantityCanShipAgain()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        var returned = await Create(
            f.Buyer,
            new()
            {
                RequestKey = Guid.NewGuid(),
                RfqId = f.Rfq,
                SourceId = delivery.Id,
                Kind = "Return",
                ReturnTreatment = "Replacement",
                Lines =
                [
                    new()
                    {
                        SourceLineId = delivery.Lines[0].Id,
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 2,
                        UnitPrice = 1000,
                        TaxTreatment = "NotDeclared",
                    },
                ],
            }
        );
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, returned, "Confirm"));
        returned = await Act(f.Buyer, returned, "SubmitDocument", "");
        await Act(f.Seller, returned, "Confirm", "");
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal(10000, order.Money!.Expected);
        Assert.Equal(0, order.Money.Overpaid);
        var flow = await Flow(f.Buyer, order.Id);
        Assert.Equal(8, flow.Lines[0].Shipped);
        Assert.Equal(8, flow.Lines[0].Received);
        Assert.Equal(8, flow.Lines[0].Accepted);
        Assert.Equal(2, flow.Lines[0].ReplacementReturned);
        Assert.Equal(
            2,
            Assert.Single(await Call(s => s.SourceLinesAsync(f.Seller, order.Id, "Delivery", default))).Available
        );
        await Error("SOURCE_QUANTITY_EXCEEDED", () => Create(f.Seller, Input(f.Rfq, order, "Delivery", 3)));
        var replacement = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery", 2)), "Confirm");
        await Act(f.Buyer, replacement, "AcknowledgeDelivery");
        flow = await Flow(f.Buyer, order.Id);
        Assert.Equal(10, flow.Lines[0].Shipped);
        Assert.Equal(10, flow.Lines[0].Received);
        Assert.Equal(10, flow.Lines[0].Accepted);
        Assert.DoesNotContain("UNFULFILLED_QUANTITY", flow.CompletionBlockers);
        Assert.Equal(10000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.Expected);
    }

    [Fact]
    public async Task OrderExperience_SellerCannotConfirmItsOwnReturnRequest()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Seller, Input(f.Rfq, delivery, "Return", 2)));
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        var returned = await Create(f.Seller, Input(f.Rfq, delivery, "Return", 2));
        Assert.DoesNotContain("Confirm", returned.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, returned, "Confirm"));
        returned = await Act(f.Seller, returned, "SubmitDocument");
        returned = await Act(f.Buyer, returned, "Confirm");
        Assert.Equal("Confirmed", returned.State);
    }

    [Fact]
    public async Task OrderExperience_RemindersFollowUpcomingDueAndOverdue_AndStopWhenPaid()
    {
        var f = await Seed();
        var order = await Order(f);
        await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        var terms = DepositSchedule();
        terms = terms with
        {
            Lines = [terms.Lines[0] with { Days = 3, RequiredBeforeDelivery = false }, terms.Lines[1]],
        };
        order = await Schedule(f.Seller, order, "Propose", terms);
        order = await Schedule(f.Buyer, order, "Accept");
        var acceptedAt = order.Events.First(e => e.Action == "Accept").CreatedAt;
        async Task Remind(DateTimeOffset now)
        {
            using var scope = factory.Services.CreateScope();
            await ((SalesService)scope.ServiceProvider.GetRequiredService<ISalesService>()).SendPaymentRemindersAsync(
                now,
                default
            );
        }
        await Remind(acceptedAt);
        await Remind(acceptedAt.AddDays(1));
        await Remind(acceptedAt.AddDays(3));
        await Remind(acceptedAt.AddDays(4));
        await Remind(acceptedAt.AddDays(5));
        await Remind(acceptedAt.AddDays(11));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var key = terms.Lines[0].Id.ToString("N");
        var stages = await db.Set<PaymentScheduleReminder>()
            .Where(r => r.OrderId == order.Id && r.InstallmentKey == key)
            .Select(r => r.Stage)
            .ToArrayAsync();
        Assert.Equal(4, stages.Length);
        Assert.Contains("Upcoming:Payment", stages);
        Assert.Contains("Due:Payment", stages);
        Assert.Contains("Overdue0:Payment", stages);
        Assert.Contains("Overdue1:Payment", stages);
        var notices = await db.Set<MarketplaceNotice>()
            .Where(n => n.DocumentId == order.Id && n.UserId == f.Buyer && n.Title.Contains("Advance"))
            .ToArrayAsync();
        Assert.Equal(4, notices.Length);
        await Act(f.Seller, await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 3000)), "Confirm");
        await Remind(acceptedAt.AddDays(18));
        Assert.Equal(
            4,
            await db.Set<PaymentScheduleReminder>().CountAsync(r => r.OrderId == order.Id && r.InstallmentKey == key)
        );
    }

    [Fact]
    public async Task OrderExperience_WithdrawWithoutReasonPreservesTermsAndAllowsANewProposal()
    {
        var f = await Seed();
        var order = await Order(f);
        var destination = order.Destination;
        var lines = order.Lines.Select(l => new OrderChangeLine(l.Id, l.Quantity, l.UnitPrice)).ToArray();
        await Error(
            "REASON_REQUIRED",
            () =>
                Call(s =>
                    s.OrderChangeAsync(
                        f.Seller,
                        order.Id,
                        new()
                        {
                            RequestKey = Guid.NewGuid(),
                            ExpectedVersion = order.Version,
                            Destination = "New warehouse",
                            Lines = lines,
                        },
                        default
                    )
                )
        );
        order = await Call(s =>
            s.OrderChangeAsync(
                f.Seller,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Destination = "New warehouse",
                    Reason = "Changed delivery address",
                    Lines = lines,
                },
                default
            )
        );
        var withdraw = new OrderChangeCommand
        {
            RequestKey = Guid.NewGuid(),
            ExpectedVersion = order.Version,
            Action = "Withdraw",
        };
        order = await Call(s => s.OrderChangeAsync(f.Seller, order.Id, withdraw, default));
        Assert.Null(order.OrderChanges!.Proposal);
        Assert.True(order.OrderChanges.CanPropose);
        Assert.Equal(destination, order.Destination);
        Assert.Contains(order.Events, e => e.Action == "OrderChangeWithdrawn");
        var replay = await Call(s => s.OrderChangeAsync(f.Seller, order.Id, withdraw, default));
        Assert.Null(replay.OrderChanges!.Proposal);
        Assert.Single(replay.Events, e => e.Action == "OrderChangeWithdrawn");
    }

    [Fact]
    public async Task OrderExperience_PendingAgreementCannotBeStrandedByClosingOrder()
    {
        var f = await Seed();
        var order = await Order(f);
        order = await Call(s =>
            s.OrderChangeAsync(
                f.Seller,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Destination = "New warehouse",
                    Reason = "Changed delivery address",
                    Lines = order.Lines.Select(l => new OrderChangeLine(l.Id, l.Quantity, l.UnitPrice)).ToArray(),
                },
                default
            )
        );
        await Error("ORDER_CHANGE_PENDING", () => Act(f.Buyer, order, "Close"));
        order = await Call(s =>
            s.OrderChangeAsync(
                f.Buyer,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = "Reject",
                },
                default
            )
        );
        Assert.Null(order.OrderChanges!.Proposal);
        order = await Act(f.Buyer, order, "Close");
        Assert.Contains(order.Events, e => e.Action == "CloseRequested");
    }

    [Fact]
    public async Task OrderExperience_AgreedDiscountCanAcceptRejectedGoodsWithoutRewritingShipmentPrices()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Receive(f.Buyer, delivery, new GoodsReceiptInput(delivery.Lines[0].Id, 10, 8, 2));
        var dispute = Assert.Single((await Flow(f.Buyer, order.Id)).Cases);
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        order = await Call(s =>
            s.CaseAsync(
                f.Seller,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = "Propose",
                    CaseId = dispute.Id,
                    Message = "Buyer keeps the goods with a discount",
                    PriceReduction = 1000,
                    AcceptRejectedGoods = true,
                },
                default
            )
        );
        Assert.Equal(10000, order.Money!.Expected);
        await Error(
            "CASE_COUNTERPARTY_REQUIRED",
            () =>
                Call(s =>
                    s.CaseAsync(
                        f.Seller,
                        order.Id,
                        new()
                        {
                            RequestKey = Guid.NewGuid(),
                            ExpectedVersion = order.Version,
                            Action = "Accept",
                            CaseId = dispute.Id,
                            Message = "Accept resolution",
                        },
                        default
                    )
                )
        );
        order = await Call(s =>
            s.CaseAsync(
                f.Buyer,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = "Accept",
                    CaseId = dispute.Id,
                    Message = "Accept resolution",
                },
                default
            )
        );
        Assert.Equal(9000, order.Money!.Expected);
        Assert.Equal(1000, order.Lines[0].UnitPrice);
        var flow = await Flow(f.Buyer, order.Id);
        Assert.DoesNotContain("AWAITING_INSPECTION", flow.CompletionBlockers);
        Assert.DoesNotContain("OPEN_HOLD_OR_CASE", flow.CompletionBlockers);
        Assert.Equal(10, flow.Lines[0].Accepted);
        Assert.Equal(1000, Assert.Single(flow.Cases).PriceReduction);
        await Act(f.Seller, await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 9000)), "Confirm");
        Assert.Empty((await Flow(f.Buyer, order.Id)).CompletionBlockers);
    }

    [Fact]
    public async Task OrderExperience_DiscountAfterFullPaymentRequiresActualRefundConfirmation()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        var payment = await Act(
            f.Seller,
            await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 10000)),
            "Confirm"
        );
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        order = await Call(s =>
            s.CaseAsync(
                f.Buyer,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = "Open",
                    Message = "Late shipment compensation",
                },
                default
            )
        );
        var dispute = Assert.Single((await Flow(f.Buyer, order.Id)).Cases);
        order = await Call(s =>
            s.CaseAsync(
                f.Seller,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = "Propose",
                    CaseId = dispute.Id,
                    Message = "Agreed price reduction",
                    PriceReduction = 2000,
                },
                default
            )
        );
        order = await Call(s =>
            s.CaseAsync(
                f.Buyer,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = "Accept",
                    CaseId = dispute.Id,
                    Message = "Accept reduction",
                },
                default
            )
        );
        Assert.Equal(2000, order.Money!.Overpaid);
        Assert.Contains("OVERPAYMENT_REQUIRES_REFUND", (await Flow(f.Buyer, order.Id)).CompletionBlockers);
        var refund = await CashWithEvidence(f.Seller, CashInput(f.Rfq, payment, "Refund", 2000));
        Assert.Equal(10000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
        await Act(f.Buyer, refund, "Confirm");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(8000, order.Money!.Expected);
        Assert.Equal(8000, order.Money.NetReceived);
        Assert.Equal(0, order.Money.Overpaid);
        Assert.Empty((await Flow(f.Buyer, order.Id)).CompletionBlockers);
    }

    [Fact]
    public async Task OrderExperience_ExchangeDoesNotEraseAnEstablishedFullReceiptPaymentDeadline()
    {
        var f = await Seed();
        var order = await Order(f);
        var terms = new PaymentScheduleTerms
        {
            Lines =
            [
                new()
                {
                    Label = "Balance",
                    Trigger = "FullReceipt",
                    Days = 15,
                },
            ],
        };
        order = await Schedule(f.Seller, order, "Propose", terms);
        order = await Schedule(f.Buyer, order, "Accept");
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        var originalDue = Assert.Single(order.PaymentSchedule!.Installments).DueOn;
        Assert.NotNull(originalDue);
        Assert.Contains(order.Events, e => e.Action == "FullReceiptMilestone");
        var returned = await Create(
            f.Buyer,
            new()
            {
                RequestKey = Guid.NewGuid(),
                RfqId = f.Rfq,
                SourceId = delivery.Id,
                Kind = "Return",
                ReturnTreatment = "Replacement",
                Lines =
                [
                    new()
                    {
                        SourceLineId = delivery.Lines[0].Id,
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 2,
                        UnitPrice = 1000,
                        TaxTreatment = "NotDeclared",
                    },
                ],
            }
        );
        await Act(f.Seller, returned, "Confirm");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(originalDue, Assert.Single(order.PaymentSchedule!.Installments).DueOn);
        Assert.Equal(10000, order.Money!.Expected);
    }
}
