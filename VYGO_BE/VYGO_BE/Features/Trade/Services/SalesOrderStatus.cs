using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private static bool CancelledForOverduePayment(SalesDocument order) =>
        order.State == "Cancelled" && order.Events.Any(e => e.Action == "PaymentOverdueCancelled");

    private async Task<string> OrderWorkflowStatus(
        SalesDocument order,
        OrderMoneyResponse money,
        SalesDocument[] docs,
        CancellationToken ct
    )
    {
        if (CancelledForOverduePayment(order) && money.NetReceived > 0)
            return "CancelledAwaitingSettlement";
        if (order.CompletedAt != null)
        {
            var commission = await CompletionCommission(order, ct);
            return CompletedOrderStatus(commission.Outstanding, commission.Pending, commission.MissingPolicy);
        }
        if (order.State is not ("Accepted" or "Closed"))
            return order.State;
        if (
            order.Holds.Any(x => x.Active)
            || await db.Set<SalesCase>().AnyAsync(x => x.OrderId == order.Id && x.State != "Resolved", ct)
        )
            return "OnHold";
        return ActiveOrderWorkflowStatus(order, money, docs);
    }

    private string ActiveOrderWorkflowStatus(SalesDocument order, OrderMoneyResponse money, SalesDocument[] docs)
    {
        if (PendingShipmentCancellation(order) != null)
            return "AwaitingShipmentCancellation";
        var progress = Progress(order, docs);
        var schedule = PaymentScheduleCalculator.Calculate(order, docs, progress, money, Now);
        var pending = docs.Where(x =>
                x.Id != order.Id
                && x.Kind is not ("Issue" or "Invoice" or "Credit" or "Receipt" or "Inspection")
                && x.State is "Draft" or "PendingApproval" or "Approved"
            )
            .ToArray();
        if (
            pending.Any(x =>
                x.Kind == "Payment" && (x.State == "Approved" || SellerRecordedPayment(x)) || x.Kind == "Advance"
            )
        )
            return "AwaitingPaymentConfirmation";
        if (pending.Any(x => x.Kind == "Payment"))
            return "AwaitingPaymentEvidence";
        if (pending.Any(x => x.Kind == "Refund"))
            return "AwaitingRefundConfirmation";
        if (schedule.BeforeDeliveryOutstanding > 0 && !DeliveryPaymentOverridden(order))
            return schedule.Installments.Any(i => i.RequiredBeforeDelivery && i.OverdueDays > 0)
                ? "DepositOverdue"
                : "AwaitingDeposit";
        var deadlineStatus = ShipmentDeadlineStatus(order, progress, schedule);
        if (deadlineStatus is "ShipmentOverdue" or "ShipmentRescheduleRequired")
            return deadlineStatus;
        if (IsReceiptOverdue(order, progress, schedule.Today))
            return "ReceiptOverdue";
        if (pending.Any(x => x.Kind == "Delivery"))
            return "AwaitingShipmentConfirmation";
        if (pending.Length > 0)
            return "PendingDocuments";
        if (progress.Any(x => x.Shipped > x.Received))
            return "AwaitingReceipt";
        if (progress.Any(x => x.Received - x.RefundedQuantity > x.Accepted))
            return "AwaitingInspection";
        if (progress.Any(x => x.Shipped + x.Closed != x.Ordered))
            return progress.Any(x => x.Shipped > 0) ? "PartiallyShipped" : "AwaitingShipment";
        if (money.Overpaid > 0)
            return "Overpayment";
        if (money.Outstanding > 0)
            return schedule.Overdue > 0 ? "PaymentOverdue"
                : schedule.Terms != null && schedule.Due == 0 ? "PaymentNotDue"
                : "AwaitingPayment";
        if (order.PaymentScheduleProposalJson.Length > 0)
            return "AwaitingScheduleAgreement";
        if (PendingOrderChange(order) != null)
            return "AwaitingOrderAgreement";
        return "AwaitingCompletion";
    }

    // CompletedAt records bilateral trade completion. Settlement additionally requires
    // an explicit commission policy, sufficient confirmed receipts, and no pending proof.
    private static string CompletedOrderStatus(decimal outstanding, bool pending, bool missingPolicy) =>
        missingPolicy ? "AwaitingCommissionPolicy"
        : pending ? "AwaitingCommissionConfirmation"
        : outstanding > 0 ? "AwaitingCommissionPayment"
        : "Completed";

    private IQueryable<SalesDocument> FilterCompletedOrders(IQueryable<SalesDocument> orders, string status)
    {
        orders = orders.Where(o => o.Kind == "Order" && o.CompletedAt != null);
        if (status == "TransactionCompleted")
            return orders;
        var policies = db.Set<MarketplaceCommissionAccount>();
        var pending = db.Set<CommissionPayment>().Where(p => p.State == "Pending");
        if (status == "AwaitingCommissionPolicy")
            return orders.Where(o => !policies.Any(a => a.OrderId == o.Id));
        orders = orders.Where(o => policies.Any(a => a.OrderId == o.Id));
        if (status == "AwaitingCommissionConfirmation")
            return orders.Where(o => pending.Any(p => p.OrderId == o.Id));
        orders = orders.Where(o => !pending.Any(p => p.OrderId == o.Id));
        var unpaid = policies.Where(a =>
            a.Charge
            > (
                db.Set<MarketplaceCommissionReceipt>().Where(r => r.OrderId == a.OrderId).Sum(r => (decimal?)r.Amount)
                ?? 0
            )
        );
        return status == "AwaitingCommissionPayment"
            ? orders.Where(o => unpaid.Any(a => a.OrderId == o.Id))
            : orders.Where(o => !unpaid.Any(a => a.OrderId == o.Id));
    }
}
