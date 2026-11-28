using System.Text.Json;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class PaymentScheduleCalculatorTests
{
    private static readonly DateTimeOffset ConfirmedAt = new(2026, 11, 19, 12, 0, 0, TimeSpan.Zero);

    private static SalesDocument Order(params PaymentScheduleLine[] lines) =>
        new()
        {
            Kind = "Order",
            State = "Accepted",
            Total = 15960000,
            Currency = "VND",
            PaymentScheduleRevision = 1,
            PaymentScheduleJson = JsonSerializer.Serialize(
                new PaymentScheduleTerms { TimeZoneId = "Asia/Ho_Chi_Minh", Lines = lines }
            ),
            Events = [new() { Action = "ConfirmOrder", CreatedAt = ConfirmedAt }],
        };

    private static PaymentScheduleLine Balance(string trigger = "OrderConfirmed", int days = 30) =>
        new()
        {
            Label = "Balance",
            Trigger = trigger,
            Days = days,
        };

    private static OrderMoneyResponse Money(decimal net = 0, decimal pending = 0, decimal expected = 15960000) =>
        new(expected, pending, net, 0, net, Math.Max(0, expected - net), Math.Max(0, net - expected), 0);

    private static PaymentScheduleResponse Calculate(
        SalesDocument order,
        DateTimeOffset? now = null,
        OrderMoneyResponse? money = null,
        SalesDocument[]? docs = null,
        SalesOrderProgress[]? progress = null
    ) =>
        PaymentScheduleCalculator.Calculate(
            order,
            docs ?? [order],
            progress ?? [],
            money ?? Money(),
            now ?? ConfirmedAt
        );

    [Fact]
    public void ThirtyDays_StartsFromAcceptance_AndExpiresAtEndOfAgreedTimezoneDay()
    {
        var order = Order(Balance());
        var due = Calculate(order, new(2026, 12, 19, 16, 59, 59, TimeSpan.Zero));
        Assert.Equal(new DateOnly(2026, 12, 19), Assert.Single(due.Installments).DueOn);
        Assert.Equal(15960000, due.Due);
        Assert.Equal(0, due.Overdue);
        var late = Calculate(order, new(2026, 12, 19, 17, 0, 0, TimeSpan.Zero));
        Assert.Equal(15960000, late.Overdue);
        Assert.Equal(1, Assert.Single(late.Installments).OverdueDays);
    }

    [Fact]
    public void MissingLegacySchedule_DoesNotInventDueDates()
    {
        var order = Order();
        order.PaymentScheduleJson = "";
        order.PaymentTerms = "30 days";
        var result = Calculate(order, ConfirmedAt.AddDays(100));
        Assert.Null(result.Terms);
        Assert.Empty(result.Installments);
        Assert.Equal(0, result.Overdue);
    }

    [Fact]
    public void OnlyUnpaidDueInstallmentIsOverdue_PendingProofDoesNotReduceDebt()
    {
        var advance = new PaymentScheduleLine
        {
            Label = "Deposit",
            AmountType = "Percentage",
            Value = 30,
            Days = 0,
            RequiredBeforeDelivery = true,
        };
        var order = Order(advance, Balance("FullReceipt"));
        var pending = new SalesDocument
        {
            SourceId = order.Id,
            Kind = "Payment",
            State = "Approved",
            PaidAmount = 1000000,
        };
        var result = Calculate(order, ConfirmedAt.AddDays(2), Money(2000000, 1000000), [order, pending]);
        Assert.Equal(2788000, result.Overdue);
        Assert.Equal(2788000, result.BeforeDeliveryOutstanding);
        var first = result.Installments[0];
        Assert.Equal(2000000, first.Received);
        Assert.Equal(1000000, first.Pending);
        Assert.Null(result.Installments[1].DueOn);
        Assert.Equal(11172000, result.Installments[1].Outstanding);
    }

    [Fact]
    public void FullReceiptRemainsUntriggeredUntilAllQuantitiesAreAcknowledged()
    {
        var order = Order(Balance("FullReceipt"));
        var delivery = new SalesDocument
        {
            Kind = "Delivery",
            State = "Confirmed",
            Total = 15960000,
            GoodsReceivedOn = new(2026, 11, 22),
        };
        SalesOrderProgress[] partial = [new(Guid.NewGuid(), "Goods", "kg", 10, 10, 5, 0, 0, 0, 0)];
        var result = Calculate(order, docs: [order, delivery], progress: partial);
        Assert.Null(Assert.Single(result.Installments).DueOn);
        result = Calculate(order, docs: [order, delivery], progress: [partial[0] with { Received = 10 }]);
        Assert.Equal(new DateOnly(2026, 12, 22), Assert.Single(result.Installments).DueOn);
    }

    [Fact]
    public void EachReceiptSplitsObligation_AndKeepsUndeliveredRemainderWithoutDueDate()
    {
        var order = Order(Balance("EachReceipt"));
        var delivery = new SalesDocument
        {
            Kind = "Delivery",
            State = "Confirmed",
            Number = "DEL-1",
            Total = 6384000,
            GoodsReceivedOn = new(2026, 11, 20),
        };
        var result = Calculate(order, docs: [order, delivery]);
        Assert.Equal(2, result.Installments.Count);
        Assert.Equal(6384000, result.Installments[0].Amount);
        Assert.Equal(new DateOnly(2026, 12, 20), result.Installments[0].DueOn);
        Assert.Equal(9576000, result.Installments[1].Amount);
        Assert.Null(result.Installments[1].DueOn);
        Assert.Equal(order.Total, result.Installments.Sum(r => r.Amount));
    }

    [Fact]
    public void MultipleReceiptsAndRounding_AlwaysSumToTheAdjustedOrderObligation()
    {
        var order = Order(
            new()
            {
                Label = "Deposit",
                AmountType = "Percentage",
                Value = 30,
            },
            Balance("EachReceipt")
        );
        order.Total = 101;
        var first = new SalesDocument
        {
            Kind = "Delivery",
            State = "Confirmed",
            Total = 50,
            GoodsReceivedOn = new(2026, 11, 20),
        };
        var second = new SalesDocument
        {
            Kind = "Delivery",
            State = "Confirmed",
            Total = 51,
            GoodsReceivedOn = new(2026, 11, 21),
        };
        var result = Calculate(
            order,
            money: Money(expected: 101),
            docs: [order, first, second],
            progress: [new(Guid.NewGuid(), "Goods", "kg", 2, 2, 2, 0, 0, 0, 0)]
        );
        Assert.Equal(101, result.Installments.Sum(r => r.Amount));
        Assert.DoesNotContain(result.Installments, r => r.Key.EndsWith(":remaining"));
    }

    [Fact]
    public void ConfirmedPaymentsAreTraceable_ExplicitAndAutomaticAllocationsDoNotDoubleCount()
    {
        var advance = new PaymentScheduleLine
        {
            Label = "Deposit",
            AmountType = "Percentage",
            Value = 30,
        };
        var order = Order(advance, Balance());
        var payment = new SalesDocument
        {
            Kind = "Payment",
            State = "Confirmed",
            SourceId = order.Id,
            PaidAmount = 6000000,
            Number = "PAY-1",
            PaymentDate = new(2026, 11, 20),
            PaymentApplicationsJson = JsonSerializer.Serialize(
                new[] { new PaymentApplicationInput(advance.Id.ToString("N"), 4788000) }
            ),
        };
        var result = Calculate(order, money: Money(6000000), docs: [order, payment]);
        Assert.Equal(6000000, result.Installments.Sum(r => r.Received));
        Assert.Equal(4788000, result.Installments[0].Received);
        Assert.Equal(1212000, result.Installments[1].Received);
        Assert.All(result.Installments.SelectMany(r => r.Receipts), r => Assert.Equal(payment.Id, r.DocumentId));
    }

    [Fact]
    public void ReturnReductionAndRefund_DoNotAutomaticallyCreateNewDebt()
    {
        var order = Order(
            new()
            {
                Label = "Deposit",
                AmountType = "Percentage",
                Value = 30,
            },
            Balance()
        );
        var payment = new SalesDocument
        {
            Kind = "Advance",
            State = "Confirmed",
            SourceId = order.Id,
            PaidAmount = 4788000,
        };
        var refund = new SalesDocument
        {
            Kind = "Refund",
            State = "Confirmed",
            SourceId = payment.Id,
            PaidAmount = 788000,
        };
        var result = Calculate(order, money: Money(4000000, expected: 4000000), docs: [order, payment, refund]);
        Assert.Equal(4000000, result.Installments.Sum(r => r.Amount));
        Assert.Equal(4000000, result.Installments.Sum(r => r.Received));
        Assert.Equal(0, result.Installments.Sum(r => r.Outstanding));
    }

    [Fact]
    public void UnacceptedScheduleDoesNotCreateOverdueDebtEvenWithFixedPastDate()
    {
        var order = Order(Balance("FixedDate", 0) with { DueOn = new(2020, 1, 1) });
        order.State = "AwaitingSeller";
        var result = Calculate(order);
        Assert.False(result.Active);
        Assert.Equal(0, result.Overdue);
        Assert.Null(Assert.Single(result.Installments).DueOn);
    }
}
