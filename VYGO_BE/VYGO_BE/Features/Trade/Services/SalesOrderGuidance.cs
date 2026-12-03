using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private static OrderGuidanceResponse OrderGuidance(
        SalesDocument order,
        SalesFlowResponse flow,
        OrderMoneyResponse money,
        PaymentScheduleResponse schedule,
        bool deliveryOverridden,
        Guid actor,
        IReadOnlyList<string> actions
    )
    {
        if (flow.CompletedAt != null)
        {
            if (actor == order.BuyerId)
                return new("TransactionCompleted", [], []);
            var status = CompletedOrderStatus(
                flow.CommissionOutstanding,
                flow.CommissionPaymentPending,
                flow.CommissionPolicyMissing
            );
            if (status == "Completed")
                return new("Completed", [], []);
            var code =
                status == "AwaitingCommissionPolicy" ? "COMMISSION_POLICY_REQUIRED"
                : status == "AwaitingCommissionConfirmation" ? "COMMISSION_CONFIRMATION"
                : "COMMISSION_PAYMENT";
            var task = new OrderTaskResponse(
                code,
                flow.CommissionPaymentPending && !flow.CommissionPolicyMissing ? "VYGO" : "Seller",
                "ViewCommission",
                order.Id,
                order.Number,
                actor == order.OrganizationId && (flow.CommissionPolicyMissing || !flow.CommissionPaymentPending),
                flow.CommissionPolicyMissing ? null : flow.CommissionOutstanding
            );
            return new("Commission", [task], [task]);
        }
        if (order.State is "Cancelled" or "Declined" or "Superseded")
            return new("Stopped", [], []);
        var buyer = actor == order.BuyerId;
        var tasks = new List<OrderTaskResponse>();
        var blockers = new List<OrderTaskResponse>();
        OrderTaskResponse Task(string code, string party, string? action = null, decimal? amount = null) =>
            new(code, party, action, order.Id, order.Number, action != null && actions.Contains(action), amount);
        void Add(OrderTaskResponse task)
        {
            tasks.Add(task);
            blockers.Add(task);
        }

        if (flow.CompletionBlockers.Contains("ORDER_NOT_ACCEPTED"))
        {
            var action = new[] { "ConfirmOrder", "Accept", "PlaceOrder", "Submit" }.FirstOrDefault(actions.Contains);
            var party =
                order.State == "AwaitingSeller"
                || order.State == "ChangesRequested"
                || (!order.BuyerPlacedOrder || order.SellerEditingProposal)
                    && order.State is "Draft" or "PendingApproval"
                    ? "Seller"
                    : "Buyer";
            Add(Task("ORDER_NOT_ACCEPTED", party, action));
            return new("Confirmation", tasks, blockers);
        }
        var held = flow.CompletionBlockers.Contains("OPEN_HOLD_OR_CASE");
        foreach (var dispute in flow.Cases.Where(x => x.State != "Resolved"))
        {
            var party = dispute.State == "Proposed" ? (dispute.ProposedByBuyer ? "Seller" : "Buyer") : "Both";
            Add(
                Task("OPEN_CASE", party, "ViewCase") with
                {
                    CanAct = actions.Contains("Finalize"),
                    Detail = dispute.State == "Proposed" ? dispute.Resolution : dispute.Reason,
                }
            );
        }
        if (held && !tasks.Any())
            Add(
                Task("OPEN_HOLD", "Seller", "Release") with
                {
                    Detail = buyer ? null : string.Join("; ", order.Holds.Where(h => h.Active).Select(h => h.Reason)),
                }
            );

        var cancellation = PendingShipmentCancellation(order);
        var paymentOverdue = schedule.Installments.Any(i => i.OverdueDays > 0 && i.Outstanding > 0);
        if (cancellation != null)
            Add(
                Task("SHIPMENT_CANCELLATION_PENDING", "Seller", buyer || held ? null : "Close") with
                {
                    Detail = cancellation.Message,
                }
            );
        var depositBlocked = schedule.BeforeDeliveryOutstanding > 0 && !deliveryOverridden;
        if (depositBlocked)
        {
            var pendingDeposit = schedule.Installments.Where(i => i.RequiredBeforeDelivery).Sum(i => i.Pending);
            Add(
                Task("DEPOSIT_REQUIRED", "Buyer", "Create:Payment", schedule.BeforeDeliveryOutstanding) with
                {
                    CanAct =
                        buyer
                        && !held
                        && pendingDeposit < schedule.BeforeDeliveryOutstanding
                        && actions.Contains("Create:Payment"),
                }
            );
        }

        foreach (
            var doc in flow
                .Documents.Where(d =>
                    d.Id != order.Id
                    && d.Kind is not ("Invoice" or "Issue" or "Credit" or "Receipt" or "Inspection")
                    && d.State is "Draft" or "PendingApproval" or "Approved"
                )
                .OrderBy(d => d.CreatedAt)
                .ThenBy(d => d.Id)
        )
        {
            var party = doc.Kind switch
            {
                "Payment" => doc.State == "Draft"
                && !doc.Events.Any(e => e.Action == "Create" && e.ActorId != doc.BuyerId)
                    ? "Buyer"
                    : "Seller",
                "Refund" => doc.State == "Draft" ? "Seller" : "Buyer",
                "Advance" or "Return" => doc.State == "Draft" ? "Buyer" : "Seller",
                _ => "Seller",
            };
            var code = doc.Kind switch
            {
                "Payment" => doc.State == "Draft"
                && !doc.Events.Any(e => e.Action == "Create" && e.ActorId != doc.BuyerId)
                    ? "PAYMENT_EVIDENCE"
                    : "PAYMENT_CONFIRMATION",
                "Refund" => "REFUND_PENDING",
                "Delivery" => cancellation == null ? "SHIPMENT_PENDING" : "SHIPMENT_DRAFT_CANCELLATION",
                _ => "PENDING_DOCUMENT",
            };
            if (doc.Kind == "Return")
            {
                var createdByBuyer = doc.Events.Any(e => e.Action == "Create" && e.ActorId == order.BuyerId);
                party =
                    doc.State == "Draft"
                        ? (createdByBuyer ? "Buyer" : "Seller")
                        : (createdByBuyer ? "Seller" : "Buyer");
                code = "RETURN_PENDING";
            }
            Add(
                new(
                    code,
                    party,
                    "ViewDocument",
                    doc.Id,
                    doc.Number,
                    doc.Kind == "Delivery" && cancellation != null
                        ? doc.AllowedActions.Contains("Cancel")
                        : (doc.Kind != "Delivery" || !held && !depositBlocked && !paymentOverdue)
                            && doc.AllowedActions.Any(a =>
                                a is "Edit" or "Confirm" or "SubmitPayment" or "SubmitDocument" or "Submit"
                            ),
                    doc.Kind is "Payment" or "Advance" or "Refund" ? doc.PaidAmount : null
                )
            );
        }
        foreach (var line in flow.Lines.Where(l => l.Ordered != l.Shipped + l.Closed))
        {
            var pending = tasks.Any(t => t.Code == "SHIPMENT_PENDING");
            Add(
                Task("UNFULFILLED_QUANTITY", "Seller", pending ? "ViewProgress" : "Create:Delivery") with
                {
                    CanAct =
                        !held && !depositBlocked && !paymentOverdue && !pending && actions.Contains("Create:Delivery"),
                    Item = line.Name,
                    Quantity = line.Ordered - line.Shipped - line.Closed,
                    Unit = line.Unit,
                }
            );
        }
        if (money.Overpaid > 0)
        {
            var source = tasks.Any(t => t.Code == "REFUND_PENDING")
                ? null
                : flow.Documents.FirstOrDefault(d => d.AllowedActions.Contains("Create:Refund"));
            Add(
                Task(
                    "OVERPAYMENT_REQUIRES_REFUND",
                    "Seller",
                    source == null ? "ViewProgress" : "Create:Refund",
                    money.Overpaid
                ) with
                {
                    CanAct = source != null,
                    DocumentId = source?.Id ?? order.Id,
                    DocumentNumber = source?.Number ?? order.Number,
                }
            );
        }
        if (money.Outstanding > 0 && !depositBlocked)
        {
            var pending = flow.Documents.Any(d =>
                d.Kind is "Payment" or "Advance" && d.State is "Draft" or "PendingApproval" or "Approved"
            );
            var due = schedule.Terms == null ? money.Outstanding : schedule.Due;
            Add(
                Task(
                    due > 0 ? "OUTSTANDING_BALANCE" : "PAYMENT_NOT_DUE",
                    "Buyer",
                    due > 0 && !pending ? "Create:Payment" : "ViewProgress",
                    due > 0 ? due : money.Outstanding
                ) with
                {
                    CanAct = buyer && !held && due > 0 && !pending && actions.Contains("Create:Payment"),
                }
            );
        }
        if (flow.CompletionBlockers.Contains("AWAITING_RECEIPT"))
        {
            foreach (
                var delivery in flow.Documents.Where(d =>
                    d.Kind == "Delivery"
                    && d.State is "Confirmed" or "Closed"
                    && d.Lines.Any(l => l.Received < l.Quantity)
                )
            )
                Add(
                    new(
                        "AWAITING_RECEIPT",
                        "Buyer",
                        "ViewDocument",
                        delivery.Id,
                        delivery.Number,
                        delivery.AllowedActions.Contains("AcknowledgeDelivery")
                    )
                );
        }
        if (flow.CompletionBlockers.Contains("AWAITING_INSPECTION"))
        {
            foreach (
                var receipt in flow.Documents.Where(d =>
                    d.Kind == "Receipt"
                    && d.State is "Confirmed" or "Closed"
                    && d.Lines.Any(l => l.AcceptedQuantity < l.Quantity)
                )
            )
                Add(
                    new(
                        "AWAITING_INSPECTION",
                        "Buyer",
                        "ViewDocument",
                        receipt.Id,
                        receipt.Number,
                        receipt.AllowedActions.Contains("Create:Inspection")
                    )
                );
        }
        if (flow.CompletionBlockers.Contains("PAYMENT_SCHEDULE_PROPOSAL_PENDING"))
            Add(
                Task("PAYMENT_SCHEDULE_PROPOSAL_PENDING", "Both", "ViewProgress") with
                {
                    CanAct = actions.Contains("Finalize"),
                }
            );
        if (PendingOrderChange(order) is { } change)
            Add(
                Task("ORDER_CHANGE_PENDING", change.ProposedByBuyer ? "Seller" : "Buyer", "ViewProgress") with
                {
                    CanAct = change.ProposedByBuyer != buyer && actions.Contains("Finalize"),
                }
            );

        if (flow.CompletionBlockers.Count == 0)
        {
            var otherConfirmed = HasCompletionConsent(order, flow, !buyer);
            var party =
                flow.BothCompletionConfirmed ? "None"
                : flow.CompletionConfirmedByMe ? (buyer ? "Seller" : "Buyer")
                : otherConfirmed ? (buyer ? "Buyer" : "Seller")
                : "Both";
            if (party != "None")
                tasks.Add(
                    Task("COMPLETION_CONFIRMATION", party, "Finalize") with
                    {
                        CanAct = actions.Contains("Finalize") && !flow.CompletionConfirmedByMe,
                    }
                );
        }
        // Put the current party's actionable work first, while keeping all parallel obligations visible.
        int Priority(OrderTaskResponse t) =>
            t.Code switch
            {
                "OPEN_CASE" or "OPEN_HOLD" => 0,
                "SHIPMENT_CANCELLATION_PENDING" or "SHIPMENT_DRAFT_CANCELLATION" => 1,
                "PAYMENT_CONFIRMATION" or "PAYMENT_EVIDENCE" or "REFUND_PENDING" => 1,
                "DEPOSIT_REQUIRED" => 2,
                "AWAITING_RECEIPT" or "AWAITING_INSPECTION" => 3,
                "SHIPMENT_PENDING" or "UNFULFILLED_QUANTITY" => 4,
                "PAYMENT_NOT_DUE" => 9,
                _ => 5,
            };
        tasks = tasks.OrderBy(t => t.CanAct ? 0 : 1).ThenBy(Priority).ToList();
        var stage =
            held ? "Resolution"
            : depositBlocked ? "Deposit"
            : tasks.FirstOrDefault()?.Code switch
            {
                "PAYMENT_EVIDENCE" or "PAYMENT_CONFIRMATION" or "OUTSTANDING_BALANCE" => "Payment",
                "REFUND_PENDING" or "OVERPAYMENT_REQUIRES_REFUND" => "Refund",
                "SHIPMENT_PENDING" or "UNFULFILLED_QUANTITY" => "Fulfillment",
                "SHIPMENT_CANCELLATION_PENDING" or "SHIPMENT_DRAFT_CANCELLATION" => "Resolution",
                "AWAITING_RECEIPT" or "AWAITING_INSPECTION" => "Receipt",
                _ => "Completion",
            };
        return new(stage, tasks, blockers);
    }
}
