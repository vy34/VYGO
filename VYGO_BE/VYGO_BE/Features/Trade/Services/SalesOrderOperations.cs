using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private const int ShipmentReminderDays = 3;

    private static DateOnly ShipmentToday(SalesDocument document) =>
        PaymentScheduleCalculator.Date(Now, ScheduleTerms(document));

    private static bool NeedsShipmentDeadline(SalesDocument order) =>
        ConfirmationDeliveryDate(order) is not DateOnly deadline || deadline < ShipmentToday(order);

    private static void RequireShipmentDeadline(SalesDocument document, DateOnly? deadline)
    {
        Need(deadline.HasValue, "SHIPMENT_DEADLINE_REQUIRED", 400);
        Need(deadline >= ShipmentToday(document), "SHIPMENT_DEADLINE_PAST", 400);
    }

    private static OrderOperationsResponse OrderOperations(
        SalesDocument order,
        SalesDocument[] docs,
        OrderMoneyResponse money,
        PaymentScheduleResponse schedule
    )
    {
        var lines = Progress(order, docs);
        var cancellation = PendingShipmentCancellation(order);
        var deliveryTiming = DeliveryTiming(order, lines, schedule, cancellation);
        var fulfillment =
            lines.Any(l => l.Shipped > l.Received) ? "AwaitingReceipt"
            : lines.All(l => l.Received + l.Closed >= l.Ordered) ? "Received"
            : lines.Any(l => l.Shipped > 0) ? "PartiallyShipped"
            : "AwaitingShipment";
        if (lines.Any(l => l.Received - l.RefundedQuantity > l.Accepted))
            fulfillment = "AwaitingInspection";
        var payment =
            money.Overpaid > 0 ? "Overpayment"
            : money.Outstanding == 0 ? "Paid"
            : money.DeclaredPending > 0 ? "AwaitingPaymentConfirmation"
            : schedule.Overdue > 0 ? "PaymentOverdue"
            : schedule.BeforeDeliveryOutstanding > 0 ? "AwaitingDeposit"
            : schedule.Due > 0 ? "AwaitingPayment"
            : schedule.Terms == null ? "PaymentScheduleMissing"
            : "PaymentNotDue";
        return new(
            fulfillment,
            payment,
            order.State == "Accepted"
                && order.CompletedAt == null
                && cancellation == null
                && !order.Holds.Any(h => h.Active)
                && (schedule.BeforeDeliveryOutstanding == 0 || DeliveryPaymentOverridden(order))
                && !schedule.Installments.Any(i => i.OverdueDays > 0 && i.Outstanding > 0)
                && lines.Any(l => l.Shipped + l.Closed < l.Ordered),
            schedule.BeforeDeliveryOutstanding,
            schedule.Due,
            schedule.Overdue,
            money.DeclaredPending,
            schedule.NextDueOn
        )
        {
            DeliveryTiming = deliveryTiming,
            ShipmentCancellation =
                cancellation != null && deliveryTiming?.ShipmentCancellationRespondBy is { } respondBy
                    ? new(
                        cancellation.Message,
                        cancellation.CreatedAt,
                        respondBy,
                        deliveryTiming.ShipmentCancellationResponseOverdue
                    )
                    : null,
            ShipmentCancellationSupport = ShipmentCancellationSupport(order),
        };
    }

    private static OrderDeliveryTimingResponse? DeliveryTiming(
        SalesDocument order,
        SalesOrderProgress[] lines,
        PaymentScheduleResponse schedule,
        SalesEvent? cancellation
    )
    {
        if (order.State is not ("Accepted" or "Closed"))
            return PendingDeliveryTiming(order);
        if (order.CompletedAt != null)
            return null;
        var respondBy = cancellation == null ? (DateTimeOffset?)null : ShipmentCancellationRespondBy(cancellation);
        return new(
            order.State == "Accepted" && lines.Any(l => l.Shipped + l.Closed < l.Ordered) ? order.ShipByOn : null,
            lines.Any(l => l.Shipped > l.Received) ? ReceiptDeadline(order) : null,
            schedule.Today,
            ShipmentDeadlineStatus(order, lines, schedule),
            IsReceiptOverdue(order, lines, schedule.Today)
        )
        {
            DeliveryDateRole = HasQuotationDelivery(order) ? "Official" : null,
            ShipmentCancellationRespondBy = respondBy,
            ShipmentCancellationResponseOverdue = Now >= respondBy,
        };
    }

    private static OrderDeliveryTimingResponse? PendingDeliveryTiming(SalesDocument order) =>
        order.State is "AwaitingSeller" or "Approved" or "ChangesRequested"
            ? new(
                ConfirmationDeliveryDate(order),
                null,
                ShipmentToday(order),
                NeedsShipmentDeadline(order) ? "ShipmentDeadlineMissing" : null,
                false
            )
            {
                DeliveryDateRole = HasQuotationDelivery(order)
                    ? order.State == "AwaitingSeller"
                        ? "Requested"
                        : "Proposed"
                    : null,
            }
            : null;

    private static string? ShipmentDeadlineStatus(
        SalesDocument order,
        SalesOrderProgress[] lines,
        PaymentScheduleResponse schedule
    )
    {
        if (order.State != "Accepted" || order.CompletedAt != null || !lines.Any(l => l.Shipped + l.Closed < l.Ordered))
            return null;
        if (order.ShipByOn is not DateOnly deadline)
            return "ShipmentDeadlineMissing";
        if (schedule.Today <= deadline || schedule.Overdue > 0 || order.Holds.Any(h => h.Active))
            return null;
        if (!DeliveryPaymentOverridden(order))
        {
            if (schedule.BeforeDeliveryOutstanding > 0)
                return null;
            if (schedule.Installments.Any(i => i.RequiredBeforeDelivery && i.Receipts.Any(r => r.PaidOn > deadline)))
                return "ShipmentRescheduleRequired";
        }
        return "ShipmentOverdue";
    }

    private static string? ShipmentAttentionStatus(
        SalesDocument order,
        SalesOrderProgress[] lines,
        PaymentScheduleResponse schedule
    )
    {
        if (order.ShipByOn is not { } due || due > schedule.Today.AddDays(ShipmentReminderDays))
            return null;
        if (due < schedule.Today)
            return ShipmentDeadlineStatus(order, lines, schedule) == "ShipmentOverdue" ? "Overdue" : null;
        if (
            order.State != "Accepted"
            || order.CompletedAt != null
            || order.Holds.Any(h => h.Active)
            || !lines.Any(l => l.Shipped + l.Closed < l.Ordered)
            || schedule.Overdue > 0
            || schedule.BeforeDeliveryOutstanding > 0 && !DeliveryPaymentOverridden(order)
        )
            return null;
        return due == schedule.Today ? "Today" : "Upcoming";
    }

    private static DateOnly? ReceiptDeadline(SalesDocument order) =>
        order.NeededOn ?? (HasQuotationDelivery(order) ? order.ShipByOn : null);

    private static bool IsReceiptOverdue(SalesDocument order, SalesOrderProgress[] lines, DateOnly today) =>
        order.State is "Accepted" or "Closed"
        && order.CompletedAt == null
        && ReceiptDeadline(order) < today
        && lines.Any(l => l.Shipped > l.Received);
}
