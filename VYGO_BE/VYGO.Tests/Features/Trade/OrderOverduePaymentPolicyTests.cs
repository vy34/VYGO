using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private static DateOnly PaymentToday => PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);

    private static PaymentScheduleTerms FixedPaymentDue(int days) =>
        new()
        {
            Lines =
            [
                new()
                {
                    Label = "Balance due",
                    Trigger = "FixedDate",
                    DueOn = PaymentToday.AddDays(days),
                },
            ],
        };

    private async Task<SalesDocumentResponse> AgreePaymentDue(
        (Guid Seller, Guid Buyer, Guid Rfq) f,
        SalesDocumentResponse order,
        PaymentScheduleTerms terms
    )
    {
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        order = await Schedule(f.Seller, order, "Propose", terms);
        return await Schedule(f.Buyer, order, "Accept");
    }

    private async Task RunPaymentPolicy(DateTimeOffset? now = null)
    {
        using var scope = factory.Services.CreateScope();
        await scope
            .ServiceProvider.GetRequiredService<SalesService>()
            .SendPaymentRemindersAsync(now ?? DateTimeOffset.UtcNow, default);
    }

    private async Task<SalesDocumentResponse> ShippedDebt(
        (Guid Seller, Guid Buyer, Guid Rfq) f,
        int days,
        decimal quantity = 4
    )
    {
        var order = await Order(f);
        await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery", quantity)), "Confirm");
        return await AgreePaymentDue(f, order, FixedPaymentDue(-days));
    }

    [Fact]
    public async Task OverduePolicy_UnshippedOrderCancelsDrafts_PreservesDepositAndSupportsRefund()
    {
        var f = await Seed();
        var order = await Order(f);
        var payment = await Act(
            f.Seller,
            await CashWithEvidence(f.Seller, ScheduledCash(f.Rfq, order, 3000)),
            "Confirm"
        );
        var refund = await CashWithEvidence(f.Seller, CashInput(f.Rfq, payment, "Refund", 3000));
        var draft = await Create(f.Seller, Input(f.Rfq, order, "Delivery", 4));
        order = await AgreePaymentDue(f, order, FixedPaymentDue(-1));
        await RunPaymentPolicy();
        await RunPaymentPolicy();
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal("Cancelled", order.State);
        Assert.Equal("CancelledAwaitingSettlement", order.WorkflowStatus);
        Assert.True(order.PaymentPolicy!.CancellationSettlementPending);
        Assert.Equal(0, order.Money!.Expected);
        Assert.Equal(0, order.Money.Outstanding);
        Assert.Equal(3000, order.Money.NetReceived);
        Assert.Single(order.Events, e => e.Action == "PaymentOverdueCancelled");
        Assert.Equal("Cancelled", (await Call(s => s.GetAsync(f.Seller, draft.Id, default))).State);
        Assert.Contains(
            (await Call(s => s.ListAsync(f.Buyer, "Order", null, order.Number, 1, default))).Items,
            d => d.Id == order.Id
        );
        Assert.Equal("Draft", (await Call(s => s.GetAsync(f.Buyer, refund.Id, default))).State);
        await Act(f.Buyer, refund, "Confirm");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.False(order.PaymentPolicy!.CancellationSettlementPending);
        Assert.Equal(0, order.Money!.NetReceived);
    }

    [Fact]
    public async Task OverduePolicy_ReportedMoneyPausesCancellation_AndOnlySellerReceivesReviewReminder()
    {
        var f = await Seed();
        var order = await AgreePaymentDue(f, await Order(f), FixedPaymentDue(-1));
        var payment = await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 10000));
        await RunPaymentPolicy();
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal("Accepted", order.State);
        Assert.False(order.PaymentPolicy!.AutoCancelEligible);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Contains(
            await db.Set<MarketplaceNotice>().Where(n => n.DocumentId == order.Id).ToArrayAsync(),
            n => n.UserId == f.Seller && n.Title.Contains("Review payment")
        );
        Assert.DoesNotContain(
            await db.Set<MarketplaceNotice>().Where(n => n.DocumentId == order.Id).ToArrayAsync(),
            n => n.UserId == f.Buyer && n.Title.Contains("days overdue")
        );
        await Act(f.Seller, payment, "ReturnPayment", "The transfer was not received");
        await RunPaymentPolicy();
        Assert.Equal("Cancelled", (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).State);
    }

    [Fact]
    public async Task OverduePolicy_SellerReceiptAwaitingConfirmationAlsoPausesCancellation()
    {
        var f = await Seed();
        var order = await AgreePaymentDue(f, await Order(f), FixedPaymentDue(-1));
        await CashWithEvidence(f.Seller, ScheduledCash(f.Rfq, order, 3000));
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(3000, order.Money!.DeclaredPending);
        Assert.Equal(0, order.Money.NetReceived);
        Assert.Equal(3000, Assert.Single(order.PaymentSchedule!.Installments).Pending);
        await RunPaymentPolicy();
        Assert.Equal("Accepted", (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).State);
    }

    [Fact]
    public async Task OverduePolicy_DayOnePausesCreditAndFurtherShipment_ButAllowsPrepaidNewOrder()
    {
        var f = await Seed();
        var debt = await ShippedDebt(f, 1);
        Assert.True(debt.PaymentPolicy!.ShipmentBlocked);
        Assert.True(debt.BuyerPaymentRestriction!.CreditBlocked);
        Assert.False(debt.BuyerPaymentRestriction.NewOrdersBlocked);
        await RunPaymentPolicy();
        Assert.Equal("Accepted", (await Call(s => s.GetAsync(f.Buyer, debt.Id, default))).State);
        var shipment = await Create(f.Seller, Input(f.Rfq, debt, "Delivery", 1));
        await Error("ORDER_PAYMENT_OVERDUE", () => Act(f.Seller, shipment, "Confirm"));
        var quote = await Call(s => s.GetAsync(f.Seller, debt.SourceId!.Value, default));
        await Error("BUYER_CREDIT_BLOCKED", () => Create(f.Seller, Input(f.Rfq, quote, "Order")));
        var prepaid = new PaymentScheduleTerms
        {
            Lines =
            [
                new()
                {
                    Label = "Prepay",
                    Days = 3,
                    RequiredBeforeDelivery = true,
                },
            ],
        };
        var next = await Create(f.Seller, Input(f.Rfq, quote, "Order", schedule: prepaid));
        Assert.Equal("Draft", next.State);
        var payment = await Act(
            f.Seller,
            await CashWithEvidence(f.Seller, ScheduledCash(f.Rfq, debt, 10000)),
            "Confirm"
        );
        Assert.Equal("Confirmed", payment.State);
        debt = await Call(s => s.GetAsync(f.Buyer, debt.Id, default));
        Assert.False(debt.BuyerPaymentRestriction!.CreditBlocked);
        shipment = await Call(s => s.GetAsync(f.Seller, shipment.Id, default));
        Assert.Equal("Confirmed", (await Act(f.Seller, shipment, "Confirm")).State);
    }

    [Fact]
    public async Task OverduePolicy_DayEightBlocksBothPartiesNewCommitments_AndLiftsAfterPayment()
    {
        var f = await Seed();
        var order = await Order(f);
        var quote = await Call(s => s.GetAsync(f.Seller, order.SourceId!.Value, default));
        var draft = await Create(f.Seller, Input(f.Rfq, quote, "Order"));
        await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery", 4)), "Confirm");
        order = await AgreePaymentDue(f, order, FixedPaymentDue(-8));
        Assert.True(order.BuyerPaymentRestriction!.NewOrdersBlocked);
        await Error("BUYER_NEW_ORDERS_BLOCKED", () => Create(f.Seller, Input(f.Rfq, quote, "Order")));
        await Error("BUYER_NEW_ORDERS_BLOCKED", () => Create(f.Buyer, Input(f.Rfq, quote, "Order")));
        await Error("BUYER_NEW_ORDERS_BLOCKED", () => Act(f.Seller, draft, "Submit"));
        var stranger = await Seed();
        Assert.Equal("Draft", (await Create(stranger.Seller, Input(stranger.Rfq))).State);
        await Act(f.Seller, await CashWithEvidence(f.Seller, ScheduledCash(f.Rfq, order, 10000)), "Confirm");
        Assert.Equal("Approved", (await Act(f.Seller, draft, "Submit")).State);
    }

    [Fact]
    public async Task OverduePolicy_RestrictionsAreScopedToBuyerAndSupplier_AndProofCannotRestoreCredit()
    {
        var f = await Seed();
        var order = await ShippedDebt(f, 8);
        var pending = await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 10000));
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.True(order.BuyerPaymentRestriction!.NewOrdersBlocked);
        Assert.Equal(0, order.PaymentPolicy!.OverdueUnreported);
        var other = await Seed();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var rfq = await db.Rfqs.SingleAsync(r => r.Id == other.Rfq);
            rfq.BuyerId = f.Buyer;
            await db.SaveChangesAsync();
        }
        var otherPair = (Seller: other.Seller, Buyer: f.Buyer, Rfq: other.Rfq);
        Assert.Equal("Accepted", (await Order(otherPair)).State);
        await Act(f.Seller, pending, "Confirm");
        Assert.False(
            (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).BuyerPaymentRestriction!.NewOrdersBlocked
        );
    }

    [Fact]
    public async Task OverduePolicy_BankPaymentCanSettleCurrentScheduleWhileExtensionIsPending()
    {
        var f = await Seed();
        var order = await AgreePaymentDue(f, await Order(f), FixedPaymentDue(7));
        var bank = await BankAccount(f.Seller);
        var key = order.PaymentSchedule!.Installments[0].Key;
        order = await Schedule(f.Buyer, order, "Propose", FixedPaymentDue(14));
        var request = await BankCall(s => s.CreateBankPaymentAsync(f.Buyer, order.Id, key, default));
        Assert.Equal(10000, request.ExpectedAmount);
        Assert.NotNull(
            Assert
                .Single((await BankCall(s => s.BankPaymentsAsync(f.Buyer, order.Id, true, default))).Requests)
                .QrImageUrl
        );
        await IngestBank(BankPayload(bank, request.PaymentCode, 10000));
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(10000, order.Money!.NetReceived);
        Assert.NotNull(order.PaymentSchedule!.Proposal);
        Assert.False(order.BuyerPaymentRestriction!.CreditBlocked);
    }

    [Fact]
    public async Task OverduePolicy_ConsentedExtensionLiftsRestrictions_ProposalAloneDoesNot()
    {
        var f = await Seed();
        var order = await ShippedDebt(f, 8);
        order = await Schedule(f.Buyer, order, "Propose", FixedPaymentDue(7));
        Assert.True(order.BuyerPaymentRestriction!.NewOrdersBlocked);
        order = await Schedule(f.Seller, order, "Accept");
        Assert.False(order.BuyerPaymentRestriction!.NewOrdersBlocked);
        Assert.False(order.PaymentPolicy!.ShipmentBlocked);
        await RunPaymentPolicy();
        Assert.Equal("Accepted", (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).State);
    }

    [Fact]
    public async Task OverduePolicy_OpenDisputePausesAutomaticEnforcement()
    {
        var f = await Seed();
        var order = await AgreePaymentDue(f, await Order(f), FixedPaymentDue(-1));
        order = await Act(f.Seller, order, "Hold", "Reconciling disputed amount");
        await RunPaymentPolicy();
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal("Accepted", order.State);
        Assert.True(order.PaymentPolicy!.Disputed);
        Assert.False(order.PaymentPolicy.AutoCancelEligible);
        Assert.False(order.BuyerPaymentRestriction!.CreditBlocked);
    }

    [Fact]
    public async Task OverduePolicy_AdminTracksOutstandingFromDayOneBeforeShipmentAndAfterHold()
    {
        var f = await Seed();
        var admin = await Admin();
        var unshipped = await AgreePaymentDue(f, await Order(f), FixedPaymentDue(0));
        Assert.DoesNotContain(await Ops(s => s.CustomerDebtsAsync(admin, default)), r => r.OrderId == unshipped.Id);

        await Act(f.Seller, await CashWithEvidence(f.Seller, ScheduledCash(f.Rfq, unshipped, 3000)), "Confirm");
        unshipped = await AgreePaymentDue(f, unshipped, FixedPaymentDue(-1));
        var other = await Seed();
        var shipped = await ShippedDebt(other, 1);
        shipped = await Act(other.Seller, shipped, "Hold", "Reconciling disputed amount");

        var rows = await Ops(s => s.CustomerDebtsAsync(admin, default));
        var unshippedDebt = Assert.Single(rows, r => r.OrderId == unshipped.Id);
        Assert.Equal(1, unshippedDebt.OverdueDays);
        Assert.Equal(7000, unshippedDebt.OverdueAmount);
        Assert.False(unshippedDebt.Escalated);
        var heldDebt = Assert.Single(rows, r => r.OrderId == shipped.Id);
        Assert.Equal(1, heldDebt.OverdueDays);
        Assert.Equal(10000, heldDebt.OverdueAmount);
        Assert.False(heldDebt.Escalated);

        await RunPaymentPolicy();
        var refund = Assert.Single(
            await Ops(s => s.CustomerDebtsAsync(admin, default)),
            r => r.OrderId == unshipped.Id
        );
        Assert.True(refund.CancellationSettlementPending);
        Assert.Equal(3000, refund.OverdueAmount);
    }

    [Fact]
    public async Task OverduePolicy_DayThirtyEscalatesOnceAndExposesDebtOnlyToAdmin()
    {
        var f = await Seed();
        var order = await ShippedDebt(f, 30);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        db.UserRoles.Add(new() { UserId = f.Seller, RoleId = Guid.Parse("00000000-0000-0000-0000-000000000003") });
        await db.SaveChangesAsync();
        await RunPaymentPolicy();
        await RunPaymentPolicy();
        var rows = await Call(s => ((IMarketplaceOperations)s).CustomerDebtsAsync(f.Seller, default));
        Assert.True(Assert.Single(rows, r => r.OrderId == order.Id).Escalated);
        Assert.Equal(
            1,
            await db.Set<PaymentScheduleReminder>().CountAsync(r => r.OrderId == order.Id && r.Stage == "Escalated")
        );
        await Error(
            "MARKETPLACE_ADMIN_REQUIRED",
            () => Call(s => ((IMarketplaceOperations)s).CustomerDebtsAsync(f.Buyer, default))
        );
    }

    [Fact]
    public async Task OverduePolicy_NetThirtyRemindsBeforeDue_WithoutClassifyingEarlyDaysAsOverdue()
    {
        var f = await Seed();
        var order = await AgreePaymentDue(
            f,
            await Order(f),
            new()
            {
                Lines =
                [
                    new()
                    {
                        Label = "Net30",
                        Trigger = "FullReceipt",
                        Days = 30,
                    },
                ],
            }
        );
        await RunPaymentPolicy();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Empty(await db.Set<PaymentScheduleReminder>().Where(r => r.OrderId == order.Id).ToArrayAsync());
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        var start = DateTimeOffset.UtcNow;
        foreach (var day in new[] { 0, 1, 23, 24, 27, 28, 30, 31, 33, 37, 38 })
            await RunPaymentPolicy(start.AddDays(day));
        var stages = await db.Set<PaymentScheduleReminder>()
            .Where(r =>
                r.OrderId == order.Id && r.InstallmentKey != "policy" && !r.InstallmentKey.StartsWith("receipt:")
            )
            .Select(r => r.Stage)
            .ToArrayAsync();
        Assert.Equal(8, stages.Length);
        foreach (
            var stage in new[]
            {
                "Scheduled:Payment",
                "Upcoming7:Payment",
                "Upcoming:Payment",
                "Due:Payment",
                "Overdue0:Payment",
                "Overdue3:Payment",
                "Overdue7:Payment",
                "Overdue1:Payment",
            }
        )
            Assert.Contains(stage, stages);
        var current = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(0, current.PaymentPolicy!.OverdueDays);
        Assert.False(current.BuyerPaymentRestriction!.CreditBlocked);
        await Act(f.Seller, await CashWithEvidence(f.Seller, ScheduledCash(f.Rfq, current, 10000)), "Confirm");
        var count = await db.Set<PaymentScheduleReminder>().CountAsync(r => r.OrderId == order.Id);
        await RunPaymentPolicy(start.AddDays(60));
        Assert.Equal(count, await db.Set<PaymentScheduleReminder>().CountAsync(r => r.OrderId == order.Id));
    }

    private sealed class PaymentEmailProbe(Guid orderId) : IPaymentReminderSender
    {
        public List<string> Messages { get; } = [];
        public bool Fail { get; set; }

        public Task SendAsync(PaymentReminderEmail reminder, CancellationToken ct)
        {
            if (Fail)
                throw new HttpRequestException("Simulated email failure");
            if (reminder.OrderId == orderId)
                Messages.Add(reminder.Message);
            return Task.CompletedTask;
        }
    }

    [Fact]
    public async Task OverduePolicy_EmailRetriesWithoutDuplicate_AndDropsPaidOrRescheduledReminders()
    {
        var f = await Seed();
        var order = await AgreePaymentDue(f, await Order(f), FixedPaymentDue(7));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var buyer = await db.Users.SingleAsync(u => u.Id == f.Buyer);
        buyer.Email = "buyer-" + buyer.Id.ToString("N") + "@example.test";
        buyer.EmailConfirmed = true;
        await db.SaveChangesAsync();
        var now = DateTimeOffset.UtcNow;
        await RunPaymentPolicy(now);
        await RunPaymentPolicy(now);
        Assert.Single(await db.Set<PaymentReminderEmail>().Where(e => e.OrderId == order.Id).ToArrayAsync());
        var probe = new PaymentEmailProbe(order.Id) { Fail = true };
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?> { ["AccountEmail:WebsiteUrl"] = "https://vygo.example" }
            )
            .Build();
        var service = scope.ServiceProvider.GetRequiredService<SalesService>();
        await service.DeliverPaymentReminderEmailsAsync(now, probe, config, NullLogger.Instance, default);
        probe.Fail = false;
        await service.DeliverPaymentReminderEmailsAsync(now.AddMinutes(1), probe, config, NullLogger.Instance, default);
        Assert.Empty(probe.Messages);
        await service.DeliverPaymentReminderEmailsAsync(
            now.AddMinutes(15),
            probe,
            config,
            NullLogger.Instance,
            default
        );
        Assert.Single(probe.Messages);
        Assert.Contains("https://vygo.example/buyer/sales/", probe.Messages[0]);
        await service.DeliverPaymentReminderEmailsAsync(
            now.AddMinutes(16),
            probe,
            config,
            NullLogger.Instance,
            default
        );
        Assert.Single(probe.Messages);
        await RunPaymentPolicy(now.AddDays(4));
        order = await AgreePaymentDue(f, order, FixedPaymentDue(14));
        await service.DeliverPaymentReminderEmailsAsync(now.AddDays(4), probe, config, NullLogger.Instance, default);
        Assert.Single(probe.Messages);
        await RunPaymentPolicy(now.AddDays(11));
        await Act(f.Seller, await CashWithEvidence(f.Seller, ScheduledCash(f.Rfq, order, 10000)), "Confirm");
        await service.DeliverPaymentReminderEmailsAsync(now.AddDays(11), probe, config, NullLogger.Instance, default);
        Assert.Single(probe.Messages);
        Assert.Contains(
            await db.Set<PaymentReminderEmail>().Where(e => e.OrderId == order.Id).ToArrayAsync(),
            e => e.CancelledAt != null
        );
    }

    [Fact]
    public async Task OverduePolicy_EmailRetryReloadsReceiptConfirmedByAnotherRequest()
    {
        var f = await Seed();
        var order = await AgreePaymentDue(f, await Order(f), FixedPaymentDue(7));
        var payment = await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 10000));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var seller = await db.Users.SingleAsync(u => u.Id == f.Seller);
        seller.Email = "seller-" + seller.Id.ToString("N") + "@example.test";
        seller.EmailConfirmed = true;
        await db.SaveChangesAsync();
        var now = DateTimeOffset.UtcNow;
        await RunPaymentPolicy(now);
        var probe = new PaymentEmailProbe(order.Id) { Fail = true };
        var service = scope.ServiceProvider.GetRequiredService<SalesService>();
        var config = new ConfigurationBuilder().Build();
        await service.DeliverPaymentReminderEmailsAsync(now, probe, config, NullLogger.Instance, default);
        await Act(f.Seller, payment, "Confirm");
        probe.Fail = false;
        await service.DeliverPaymentReminderEmailsAsync(
            now.AddMinutes(15),
            probe,
            config,
            NullLogger.Instance,
            default
        );
        Assert.Empty(probe.Messages);
        var email = Assert.Single(
            await db.Set<PaymentReminderEmail>().Where(e => e.OrderId == order.Id).ToArrayAsync()
        );
        Assert.NotNull(email.CancelledAt);
        Assert.Null(email.SentAt);
    }
}
