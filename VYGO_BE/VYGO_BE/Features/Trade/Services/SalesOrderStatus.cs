using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private async Task<string> OrderWorkflowStatus(SalesDocument order, OrderMoneyResponse money, SalesDocument[] docs, CancellationToken ct)
    {
        if (order.CompletedAt != null) {
            var commission = await CompletionCommission(order, ct);
            return commission.MissingPolicy ? "AwaitingCommissionPolicy" : commission.Outstanding > 0 ? (commission.Pending ? "AwaitingCommissionConfirmation" : "AwaitingCommissionPayment") : "Completed";
        }
        if (order.State is not ("Accepted" or "Closed")) return order.State;
        if (order.Holds.Any(x => x.Active) || await db.Set<SalesCase>().AnyAsync(x => x.OrderId == order.Id && x.State != "Resolved", ct)) return "OnHold";
        var progress = Progress(order, docs);
        var pending = docs.Where(x => x.Id != order.Id && x.Kind is not ("Issue" or "Invoice" or "Credit" or "Receipt" or "Inspection") && x.State is "Draft" or "PendingApproval" or "Approved").ToArray();
        if (pending.Any(x => x.Kind == "Payment" && x.State == "Approved" || x.Kind == "Advance")) return "AwaitingPaymentConfirmation";
        if (pending.Any(x => x.Kind == "Payment")) return "AwaitingPaymentEvidence";
        if (pending.Any(x => x.Kind == "Refund")) return "AwaitingRefundConfirmation";
        if (pending.Any(x => x.Kind == "Delivery")) return "AwaitingShipmentConfirmation";
        if (pending.Length > 0) return "PendingDocuments";
        if (progress.Any(x => x.Shipped + x.Closed != x.Ordered)) return progress.Any(x => x.Shipped > 0) ? "PartiallyShipped" : "AwaitingShipment";
        if (money.Overpaid > 0) return "Overpayment";
        if (money.Outstanding > 0) return "AwaitingPayment";
        var completionCommission = await CompletionCommission(order, ct);
        if (completionCommission.MissingPolicy) return "AwaitingCommissionPolicy";
        if (completionCommission.Outstanding > 0) return completionCommission.Pending ? "AwaitingCommissionConfirmation" : "AwaitingCommissionPayment";
        return "AwaitingCompletion";
    }
}
