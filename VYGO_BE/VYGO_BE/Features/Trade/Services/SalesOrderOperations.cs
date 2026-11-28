using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private static OrderOperationsResponse OrderOperations(
        SalesDocument order,
        SalesDocument[] docs,
        OrderMoneyResponse money,
        PaymentScheduleResponse schedule
    )
    {
        var lines = Progress(order, docs);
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
                && !order.Holds.Any(h => h.Active)
                && (schedule.BeforeDeliveryOutstanding == 0 || DeliveryPaymentOverridden(order))
                && !schedule.Installments.Any(i => i.OverdueDays > 0 && i.Outstanding > 0)
                && lines.Any(l => l.Shipped + l.Closed < l.Ordered),
            schedule.BeforeDeliveryOutstanding,
            schedule.Due,
            schedule.Overdue,
            money.DeclaredPending,
            schedule.NextDueOn
        );
    }
}
