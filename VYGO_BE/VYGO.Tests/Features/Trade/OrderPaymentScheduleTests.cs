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
    private static SaveSalesRequest ScheduledCash(
        Guid rfq,
        SalesDocumentResponse order,
        decimal amount,
        DateOnly? date = null,
        PaymentApplicationInput[]? applications = null
    ) =>
        new()
        {
            RequestKey = Guid.NewGuid(),
            RfqId = rfq,
            SourceId = order.Id,
            Kind = "Payment",
            Currency = order.Currency,
            PaidAmount = amount,
            ExternalReference = "PAY-" + Guid.NewGuid(),
            Issuer = "Bank",
            PaymentDate = date,
            PaymentApplications = applications ?? [],
        };

    private static PaymentScheduleTerms DepositSchedule() =>
        new()
        {
            Lines =
            [
                new()
                {
                    Label = "Advance",
                    AmountType = "Percentage",
                    Value = 30,
                    Days = 0,
                    RequiredBeforeDelivery = true,
                },
                new()
                {
                    Label = "Balance",
                    Trigger = "EachReceipt",
                    Days = 30,
                },
            ],
        };

    private Task<SalesDocumentResponse> Schedule(
        Guid actor,
        SalesDocumentResponse order,
        string action,
        PaymentScheduleTerms? terms = null,
        Guid? key = null
    ) =>
        Call(s =>
            s.PaymentScheduleAsync(
                actor,
                order.Id,
                new()
                {
                    Action = action,
                    Terms = terms,
                    RequestKey = key ?? Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Reason = "Agreed payment schedule",
                },
                default
            )
        );

    private async Task<SalesDocumentResponse> ScheduledOrder((Guid Seller, Guid Buyer, Guid Rfq) f)
    {
        var order = await Order(f);
        order = await Schedule(f.Seller, order, "Propose", DepositSchedule());
        return await Schedule(f.Buyer, order, "Accept");
    }

    [Fact]
    public async Task PaymentSchedule_QuotationTermsArePublishedAndInherited_ServerIgnoresBuyerReplacement()
    {
        var f = await Seed();
        var terms = DepositSchedule();
        var quote = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, schedule: terms)), "SendQuote");
        Assert.Equal(terms.Lines[0].Id, quote.PaymentScheduleTerms!.Lines[0].Id);
        var malicious = new PaymentScheduleTerms { Lines = [new() { Label = "Changed", Days = 365 }] };
        var order = await Create(f.Buyer, Input(f.Rfq, quote, "Order", schedule: malicious));
        Assert.Equal(terms.Lines[0].Id, order.PaymentScheduleTerms!.Lines[0].Id);
        Assert.False(order.PaymentSchedule!.Active);
        Assert.All(order.PaymentSchedule.Installments, i => Assert.Null(i.DueOn));
        order = await Act(f.Buyer, order, "PlaceOrder");
        Assert.False(order.PaymentSchedule!.Active);
        order = await Act(f.Seller, order, "ConfirmOrder", shipByOn: order.RequestedDeliveryOn ?? order.ShipByOn);
        Assert.True(order.PaymentSchedule!.Active);
        Assert.Equal(1, order.PaymentSchedule.Revision);
        Assert.Equal(3000, order.PaymentSchedule.BeforeDeliveryOutstanding);
    }

    [Fact]
    public async Task PaymentSchedule_RejectsInvalidAllocationAndFutureDate_AndAttachesBuyerProofToExistingReceipt()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        await Error(
            "PAYMENT_APPLICATION_INVALID",
            () => Create(f.Seller, ScheduledCash(f.Rfq, order, 100, applications: [new("unknown", 100)]))
        );
        await Error(
            "PAYMENT_DATE_INVALID",
            () => Create(f.Seller, ScheduledCash(f.Rfq, order, 100, DateOnly.FromDateTime(DateTime.UtcNow).AddDays(2)))
        );
        var payment = await CashWithEvidence(
            f.Seller,
            ScheduledCash(
                f.Rfq,
                order,
                1000,
                DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-1),
                [new(order.PaymentSchedule!.Installments[0].Key, 1000)]
            )
        );
        payment = await Act(f.Seller, payment, "Confirm");
        var buyer = await Call(s => s.GetAsync(f.Buyer, payment.Id, default));
        Assert.DoesNotContain("Edit", buyer.AllowedActions);
        Assert.True(buyer.CanAddAttachments);
        await Call(s =>
            s.UploadAsync(
                f.Buyer,
                payment.Id,
                "matching-transfer.pdf",
                "application/pdf",
                true,
                "%PDF-1.4 matching payment proof"u8.ToArray(),
                default
            )
        );
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(1000, order.Money!.NetReceived);
        Assert.Equal(1000, order.PaymentSchedule!.Installments[0].Received);
        Assert.Equal(
            DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-1),
            Assert.Single(order.PaymentSchedule.Installments[0].Receipts).PaidOn
        );
    }

    [Fact]
    public async Task PaymentSchedule_RejectedAndWithdrawnChangesNeverAlterTheAgreedSchedule()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var revision = order.PaymentSchedule!.Revision;
        order = await Schedule(f.Buyer, order, "Propose", DepositSchedule());
        order = await Schedule(f.Seller, order, "Reject");
        Assert.Equal(revision, order.PaymentSchedule!.Revision);
        Assert.Null(order.PaymentSchedule.Proposal);
        order = await Schedule(f.Seller, order, "Propose", DepositSchedule());
        await Error("SALES_ACTION_FORBIDDEN", () => Schedule(f.Buyer, order, "Withdraw"));
        order = await Schedule(f.Seller, order, "Withdraw");
        Assert.Equal(revision, order.PaymentSchedule!.Revision);
        Assert.Null(order.PaymentSchedule.Proposal);
    }

    [Fact]
    public async Task PaymentSchedule_SellerCanReturnIncorrectProof_WithoutConfirmingAnyMoney()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var payment = await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 1000));
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, payment, "ReturnPayment"));
        payment = await Act(f.Seller, payment, "ReturnPayment", "Reference does not match the bank statement");
        Assert.Equal("Draft", payment.State);
        var buyer = await Call(s => s.GetAsync(f.Buyer, payment.Id, default));
        Assert.Contains("Edit", buyer.AllowedActions);
        Assert.Equal(0, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
        payment = await Act(f.Buyer, buyer, "SubmitPayment");
        payment = await Act(f.Seller, payment, "Confirm");
        Assert.Equal("Confirmed", payment.State);
        Assert.Equal(1000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
    }

    [Fact]
    public async Task PaymentSchedule_RequiresCounterpartyConsent_PreservesCurrentDatesUntilAccepted_AndReplaysSafely()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        Assert.Equal(1, order.PaymentSchedule!.Revision);
        Assert.Equal(3000, order.PaymentSchedule.BeforeDeliveryOutstanding);
        var terms = order.PaymentScheduleTerms! with
        {
            Lines = order.PaymentScheduleTerms!.Lines.Select(l => l with { Days = l.Days + 10 }).ToArray(),
        };
        var oldDue = order.PaymentSchedule.Installments[0].DueOn;
        order = await Schedule(f.Buyer, order, "Propose", terms);
        Assert.Equal(oldDue, order.PaymentSchedule!.Installments[0].DueOn);
        Assert.True(order.PaymentSchedule.CanWithdraw);
        await Error("CASE_COUNTERPARTY_REQUIRED", () => Schedule(f.Buyer, order, "Accept"));
        await Error("SALES_NOT_FOUND", () => Schedule(Guid.NewGuid(), order, "Accept"));
        var key = Guid.NewGuid();
        var accepted = await Schedule(f.Seller, order, "Accept", key: key);
        Assert.Equal(2, accepted.PaymentSchedule!.Revision);
        Assert.Equal(oldDue!.Value.AddDays(10), accepted.PaymentSchedule.Installments[0].DueOn);
        Assert.Null(accepted.PaymentSchedule.Proposal);
        Assert.Contains(accepted.Events, e => e.Action == "PaymentSchedulePreviousLine");
        Assert.Equal(accepted.Version, (await Schedule(f.Seller, order, "Accept", key: key)).Version);
        await Error("REQUEST_CHANGED", () => Schedule(f.Seller, order, "Propose", terms));
    }

    [Fact]
    public async Task PaymentSchedule_GatesActualShipment_AllowsPartialReceipts_AndBuyerAcknowledgesDelivery()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var delivery = await Create(f.Seller, Input(f.Rfq, order, "Delivery", 4));
        await Error("PAYMENT_REQUIRED_BEFORE_DELIVERY", () => Act(f.Seller, delivery, "Confirm"));
        var payment = await Create(f.Seller, ScheduledCash(f.Rfq, order, 1000));
        Assert.Contains("Confirm", payment.AllowedActions);
        Assert.Empty(payment.Files);
        await Error("PAYMENT_EVIDENCE_REQUIRED", () => Act(f.Seller, payment, "Confirm"));
        await Call(s =>
            s.UploadAsync(
                f.Seller,
                payment.Id,
                "receipt.pdf",
                "application/pdf",
                true,
                "%PDF-1.4 receipt proof"u8.ToArray(),
                default
            )
        );
        payment = await Call(s => s.GetAsync(f.Seller, payment.Id, default));
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, payment, "Confirm"));
        payment = await Act(f.Seller, payment, "Confirm");
        Assert.NotNull(payment.PaymentDate);
        await Error("PAYMENT_REQUIRED_BEFORE_DELIVERY", () => Act(f.Seller, delivery, "Confirm"));
        payment = await CashWithEvidence(f.Seller, ScheduledCash(f.Rfq, order, 2000));
        await Act(f.Seller, payment, "Confirm");
        delivery = await Act(f.Seller, delivery, "Confirm");
        var buyerDelivery = await Call(s => s.GetAsync(f.Buyer, delivery.Id, default));
        Assert.Contains("AcknowledgeDelivery", buyerDelivery.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, delivery, "AcknowledgeDelivery"));
        delivery = await Act(f.Buyer, buyerDelivery, "AcknowledgeDelivery");
        Assert.NotNull(delivery.GoodsReceivedOn);
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(3000, order.Money!.NetReceived);
        Assert.Equal(
            2800,
            order.PaymentSchedule!.Installments.Single(i => i.Key.Contains(delivery.Id.ToString("N"))).Amount
        );
        Assert.Equal(4, (await Flow(f.Buyer, order.Id)).Lines[0].Received);
    }

    [Fact]
    public async Task PaymentSchedule_DeliveryExceptionRequiresSellerAuthority_AndDoesNotForgiveDebt()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        await Error("SALES_ACTION_FORBIDDEN", () => Schedule(f.Buyer, order, "OverrideDelivery"));
        order = await Schedule(f.Seller, order, "OverrideDelivery");
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        Assert.Equal("Confirmed", delivery.State);
        Assert.Equal(10000, order.Money!.Outstanding);
        Assert.Contains(order.Events, e => e.Action == "DeliveryPaymentOverride");
    }

    [Fact]
    public async Task PaymentSchedule_InvalidBeforeDeliveryTrigger_AndExcessiveAmountsAreRejected()
    {
        var f = await Seed();
        var order = await Order(f);
        var terms = DepositSchedule();
        await Error(
            "PAYMENT_SCHEDULE_INVALID",
            () =>
                Schedule(
                    f.Seller,
                    order,
                    "Propose",
                    terms with
                    {
                        Lines = [terms.Lines[0] with { Trigger = "EachReceipt" }, terms.Lines[1]],
                    }
                )
        );
        await Error(
            "PAYMENT_SCHEDULE_INVALID",
            () =>
                Schedule(
                    f.Seller,
                    order,
                    "Propose",
                    terms with
                    {
                        Lines = [terms.Lines[0] with { Value = 101 }, terms.Lines[1]],
                    }
                )
        );
        await Error(
            "PAYMENT_SCHEDULE_INVALID",
            () => Schedule(f.Seller, order, "Propose", terms with { Lines = [terms.Lines[0]] })
        );
    }

    [Fact]
    public async Task PaymentSchedule_RemindersArePersistentAndDeduplicated_AndPendingEvidenceTargetsSeller()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var payment = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 3000));
        using var scope = factory.Services.CreateScope();
        var service = (SalesService)scope.ServiceProvider.GetRequiredService<ISalesService>();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var now = DateTimeOffset.UtcNow.AddDays(2);
        await service.SendPaymentRemindersAsync(now, default);
        var logs = await db.Set<PaymentScheduleReminder>().Where(r => r.OrderId == order.Id).ToArrayAsync();
        Assert.Single(logs);
        var notices = await db.Set<MarketplaceNotice>()
            .Where(n => n.DocumentId == order.Id && n.Title.Contains("Review payment"))
            .ToArrayAsync();
        Assert.Single(notices);
        Assert.Equal(f.Seller, notices[0].UserId);
        await service.SendPaymentRemindersAsync(now, default);
        Assert.Equal(1, await db.Set<PaymentScheduleReminder>().CountAsync(r => r.OrderId == order.Id));
        Assert.Equal(
            1,
            await db.Set<MarketplaceNotice>()
                .CountAsync(n => n.DocumentId == order.Id && n.Title.Contains("Review payment"))
        );
        Assert.DoesNotContain(
            await db.Set<MarketplaceNotice>()
                .Where(n => n.DocumentId == order.Id && n.UserId == f.Buyer)
                .ToArrayAsync(),
            n => n.Title.Contains("days overdue")
        );
    }
}
