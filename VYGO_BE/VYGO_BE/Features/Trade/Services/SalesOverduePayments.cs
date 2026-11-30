using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private static bool GoodsSent(SalesDocument[] docs) =>
        docs.Any(d => Posted(d) && d.Kind is "Delivery" or "Issue" or "Receipt");

    private async Task<OrderPaymentPolicyResponse> PaymentPolicy(
        SalesDocument order,
        SalesDocument[] docs,
        OrderMoneyResponse money,
        PaymentScheduleResponse schedule,
        CancellationToken ct
    )
    {
        var disputed =
            order.Holds.Any(h => h.Active)
            || await db.Set<SalesCase>().AnyAsync(c => c.OrderId == order.Id && c.State != "Resolved", ct);
        return OrderPaymentPolicy.Evaluate(order, schedule, money, GoodsSent(docs), disputed);
    }

    private async Task<BuyerPaymentRestrictionResponse> BuyerPaymentRestriction(
        Guid buyer,
        Guid seller,
        CancellationToken ct,
        Guid? exclude = null
    )
    {
        var orders = await Full.Where(d =>
                d.Kind == "Order"
                && d.BuyerId == buyer
                && d.OrganizationId == seller
                && d.Id != exclude
                && d.CompletedAt == null
                && (d.State == "Accepted" || d.State == "Closed")
                && d.PaymentScheduleJson != ""
            )
            .ToArrayAsync(ct);
        var restriction = new BuyerPaymentRestrictionResponse(0, false, false, null, null);
        foreach (var order in orders)
        {
            var docs = await OrderDocuments(order, ct);
            var money = await OrderMoney(order, ct, documents: docs);
            var schedule = PaymentScheduleCalculator.Calculate(order, docs, Progress(order, docs), money, Now);
            var policy = await PaymentPolicy(order, docs, money, schedule, ct);
            if (policy.CreditBlocked && policy.OverdueDays > restriction.OverdueDays)
                restriction = new(policy.OverdueDays, true, policy.NewOrdersBlocked, order.Id, order.Number);
        }
        return restriction;
    }

    private async Task CheckBuyerPaymentRestriction(SalesDocument order, CancellationToken ct)
    {
        var restriction = await BuyerPaymentRestriction(order.BuyerId, order.OrganizationId, ct, order.Id);
        Need(!restriction.NewOrdersBlocked, "BUYER_NEW_ORDERS_BLOCKED");
        // A missing schedule cannot establish that the new commitment is prepaid.
        Need(
            !restriction.CreditBlocked
                || ScheduleTerms(order) is { } terms && terms.Lines.All(l => l.RequiredBeforeDelivery),
            "BUYER_CREDIT_BLOCKED"
        );
    }

    private async Task<bool> CancelOverdueUnshippedOrder(
        SalesDocument order,
        SalesDocument[] docs,
        OrderPaymentPolicyResponse policy,
        CancellationToken ct
    )
    {
        if (!policy.AutoCancelEligible)
            return false;
        // Refunds may already be on their way to the buyer. Preserve their evidence and workflow.
        foreach (
            var child in docs.Where(d =>
                d.Id != order.Id && d.Kind != "Refund" && d.State is "Draft" or "PendingApproval" or "Approved"
            )
        )
        {
            child.State = "Cancelled";
            foreach (var link in await CurrentSources(child.Id, ct))
                link.Active = false;
            Event(
                child,
                order.OrganizationId,
                "Cancel",
                "Đơn gốc quá hạn thanh toán trước giao / Parent order unpaid before shipment"
            );
        }
        foreach (var line in order.Lines)
            line.ClosedQuantity = line.Quantity;
        foreach (var link in await CurrentSources(order.Id, ct))
            link.Active = false;
        order.PaymentScheduleProposalJson = "";
        order.State = "Cancelled";
        Event(
            order,
            order.OrganizationId,
            "PaymentOverdueCancelled",
            "Tự hủy do quá hạn thanh toán khi chưa gửi hàng / Automatically cancelled: payment overdue before shipment"
        );
        Notice(order.OrganizationId, order.Id, $"Tự hủy do quá hạn / Cancelled for overdue payment · {order.Number}");
        Notice(order.BuyerId, order.Id, $"Tự hủy do quá hạn / Cancelled for overdue payment · {order.Number}");
        return true;
    }

    private async Task NotifyPaymentPolicy(
        SalesDocument order,
        OrderPaymentPolicyResponse policy,
        PaymentScheduleResponse schedule,
        DateTimeOffset now,
        CancellationToken ct
    )
    {
        var phase =
            policy.Escalated ? "Escalated"
            : policy.NewOrdersBlocked ? "OrdersBlocked"
            : policy.CreditBlocked ? "CreditBlocked"
            : null;
        if (phase == null)
            return;
        var dueOn = schedule.Installments.Where(i => i.OverdueDays > 0 && i.Outstanding > 0).Min(i => i.DueOn)!.Value;
        if (
            await db.Set<PaymentScheduleReminder>()
                .AnyAsync(
                    r =>
                        r.OrderId == order.Id
                        && r.Revision == order.PaymentScheduleRevision
                        && r.InstallmentKey == "policy"
                        && r.DueOn == dueOn
                        && r.Stage == phase,
                    ct
                )
        )
            return;
        db.Add(
            new PaymentScheduleReminder
            {
                OrderId = order.Id,
                Revision = order.PaymentScheduleRevision,
                InstallmentKey = "policy",
                DueOn = dueOn,
                Stage = phase,
                CreatedAt = now,
            }
        );
        var title = phase switch
        {
            "Escalated" => "Công nợ quá hạn từ 30 ngày, chuyển admin / Overdue debt escalated to admin",
            "OrdersBlocked" => "Tạm chặn đơn mới với nhà cung cấp / New orders with this supplier blocked",
            _ => "Tạm ngừng mua trả chậm với nhà cung cấp / Credit purchases with this supplier paused",
        };
        Notice(order.BuyerId, order.Id, title + " · " + order.Number);
        Notice(order.OrganizationId, order.Id, title + " · " + order.Number);
        if (policy.Escalated)
        {
            var admins = await (
                from grant in db.UserRoles
                join role in db.Roles on grant.RoleId equals role.Id
                where role.Name == "Admin"
                select grant.UserId
            )
                .Distinct()
                .ToArrayAsync(ct);
            // Admin notices link to the debt queue, not a counterparty-only document.
            foreach (var admin in admins)
                Notice(admin, null, title + " · " + order.Number);
        }
    }

    public async Task<IReadOnlyList<CustomerDebtResponse>> CustomerDebtsAsync(Guid actor, CancellationToken ct)
    {
        await RequireMarketplaceAdmin(actor, ct);
        var orders = await Full.Where(d =>
                d.Kind == "Order"
                && d.CompletedAt == null
                && d.PaymentScheduleJson != ""
                && (
                    d.State == "Accepted"
                    || d.State == "Closed"
                    || d.State == "Cancelled" && d.Events.Any(e => e.Action == "PaymentOverdueCancelled")
                )
            )
            .OrderBy(d => d.Id)
            .ToArrayAsync(ct);
        var result = new List<CustomerDebtResponse>();
        var now = Now;
        foreach (var order in orders)
        {
            var docs = await OrderDocuments(order, ct);
            var money = await OrderMoney(order, ct, documents: docs);
            var schedule = PaymentScheduleCalculator.Calculate(order, docs, Progress(order, docs), money, now);
            var policy = await PaymentPolicy(order, docs, money, schedule, ct);
            if (schedule.Overdue <= 0 && !policy.CancellationSettlementPending)
                continue;
            result.Add(
                new(
                    order.Id,
                    order.Number,
                    order.BuyerId,
                    order.BuyerName,
                    order.OrganizationId,
                    order.SellerName,
                    order.Currency,
                    policy.CancellationSettlementPending ? money.NetReceived : schedule.Overdue,
                    policy.OverdueDays,
                    policy.Escalated,
                    policy.CancellationSettlementPending
                )
            );
        }
        return result
            .OrderByDescending(r => r.Escalated)
            .ThenByDescending(r => r.OverdueDays)
            .ThenBy(r => r.OrderId)
            .ToArray();
    }
}
