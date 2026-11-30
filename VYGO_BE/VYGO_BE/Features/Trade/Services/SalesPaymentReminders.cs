using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    public async Task<int> SendPaymentRemindersAsync(DateTimeOffset now, CancellationToken ct)
    {
        var count = 0;
        var ids = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Where(d =>
                d.Kind == "Order"
                && (d.State == "Accepted" || d.State == "Closed")
                && d.CompletedAt == null
                && (d.PaymentScheduleJson != "" || d.ShipByOn != null || d.NeededOn != null)
            )
            .OrderBy(d => d.Id)
            .Select(d => d.Id)
            .ToArrayAsync(ct);
        foreach (var id in ids)
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await Lock(ct);
            var order = await Full.SingleAsync(d => d.Id == id, ct);
            await db.Entry(order).ReloadAsync(ct);
            if (order.CompletedAt != null || order.State is not ("Accepted" or "Closed"))
            {
                await tx.CommitAsync(ct);
                continue;
            }
            var docs = await OrderDocuments(order, ct);
            var money = await OrderMoney(order, ct, documents: docs);
            var progress = Progress(order, docs);
            var schedule = PaymentScheduleCalculator.Calculate(order, docs, progress, money, now);
            if (!order.Holds.Any(h => h.Active))
            {
                if (
                    ShipmentDeadlineStatus(order, progress, schedule) == "ShipmentOverdue"
                    && await NotifyFulfillmentDeadline(order, order.ShipByOn!.Value, "Shipment", now, ct)
                )
                    count++;
                if (
                    ReceiptDeadline(order) is DateOnly receiveBy
                    && IsReceiptOverdue(order, progress, schedule.Today)
                    && await NotifyFulfillmentDeadline(order, receiveBy, "Receipt", now, ct)
                )
                    count++;
            }
            if (schedule.Terms == null)
            {
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                continue;
            }
            var policy = await PaymentPolicy(order, docs, money, schedule, ct);
            if (await CancelOverdueUnshippedOrder(order, docs, policy, ct))
            {
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                count++;
                continue;
            }
            await NotifyPaymentPolicy(order, policy, schedule, now, ct);
            foreach (
                var delivery in docs.Where(d =>
                    d.Kind == "Delivery" && d.State is "Confirmed" or "Closed" && d.GoodsReceivedOn == null
                )
            )
            {
                if (!await HasUnreceivedQuantity(delivery, ct))
                    continue;
                var shippedAt = delivery
                    .Events.Where(e => e.Action == "Confirm")
                    .Select(e => e.CreatedAt)
                    .DefaultIfEmpty(delivery.CreatedAt)
                    .Min();
                var shippedOn = PaymentScheduleCalculator.Date(shippedAt, schedule.Terms);
                var age = schedule.Today.DayNumber - shippedOn.DayNumber;
                if (age < 1)
                    continue;
                var key = "receipt:" + delivery.Id.ToString("N");
                var stage = "Receive" + ((age - 1) / 7);
                if (
                    await db.Set<PaymentScheduleReminder>()
                        .AnyAsync(
                            r =>
                                r.OrderId == id
                                && r.Revision == order.PaymentScheduleRevision
                                && r.InstallmentKey == key
                                && r.DueOn == shippedOn
                                && r.Stage == stage,
                            ct
                        )
                )
                    continue;
                db.Add(
                    new PaymentScheduleReminder
                    {
                        OrderId = id,
                        Revision = order.PaymentScheduleRevision,
                        InstallmentKey = key,
                        DueOn = shippedOn,
                        Stage = stage,
                        CreatedAt = now,
                    }
                );
                Notice(
                    order.BuyerId,
                    delivery.Id,
                    $"Xác nhận đã nhận hàng hoặc báo vấn đề / Confirm receipt or report issue · {delivery.Number}"
                );
                Notice(
                    order.OrganizationId,
                    id,
                    $"Chờ xác nhận nhận hàng / Awaiting goods receipt · {delivery.Number}"
                );
                count++;
            }
            foreach (var row in schedule.Installments.Where(r => r.Outstanding > 0 && r.DueOn != null))
            {
                var delta = schedule.Today.DayNumber - row.DueOn!.Value.DayNumber;
                var phase = OrderPaymentPolicy.ReminderPhase(delta);
                var stage = phase + (row.Pending >= row.Outstanding ? ":Review" : ":Payment");
                if (
                    await db.Set<PaymentScheduleReminder>()
                        .AnyAsync(
                            r =>
                                r.OrderId == id
                                && r.Revision == order.PaymentScheduleRevision
                                && r.InstallmentKey == row.Key
                                && r.DueOn == row.DueOn
                                && r.Stage == stage,
                            ct
                        )
                )
                    continue;
                db.Add(
                    new PaymentScheduleReminder
                    {
                        OrderId = id,
                        Revision = order.PaymentScheduleRevision,
                        InstallmentKey = row.Key,
                        DueOn = row.DueOn.Value,
                        Stage = stage,
                        CreatedAt = now,
                    }
                );
                var status =
                    delta > 0 ? $"Quá hạn {delta} ngày / {delta} days overdue"
                    : delta == 0 ? "Đến hạn / Due today"
                    : $"Còn {-delta} ngày đến hạn / Due in {-delta} days";
                var due = $"{row.DueOn:dd/MM/yyyy}";
                var missing = Math.Max(0, row.Outstanding - row.Pending);
                if (missing > 0 && !policy.Disputed)
                    await QueuePaymentReminder(
                        order,
                        row,
                        phase,
                        order.BuyerId,
                        now,
                        $"{status} · {order.Number} · {row.Label} · {missing:N2} {order.Currency} · {due}",
                        ct
                    );
                await QueuePaymentReminder(
                    order,
                    row,
                    phase,
                    order.OrganizationId,
                    now,
                    row.Pending > 0
                        ? $"Cần đối soát tiền / Review payment · {order.Number} · {row.Label} · {row.Pending:N2} {order.Currency} · {due}"
                        : $"{status} · {order.Number} · {row.Label} · {row.Outstanding:N2} {order.Currency} · {due}",
                    ct
                );
                count++;
            }
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        return count;
    }

    private async Task<bool> NotifyFulfillmentDeadline(
        SalesDocument order,
        DateOnly deadline,
        string kind,
        DateTimeOffset now,
        CancellationToken ct
    )
    {
        var key = "deadline:" + kind;
        if (
            await db.Set<PaymentScheduleReminder>()
                .AnyAsync(r => r.OrderId == order.Id && r.InstallmentKey == key && r.DueOn == deadline, ct)
        )
            return false;
        db.Add(
            new PaymentScheduleReminder
            {
                OrderId = order.Id,
                InstallmentKey = key,
                DueOn = deadline,
                Stage = "Overdue",
                CreatedAt = now,
            }
        );
        var title = kind == "Shipment" ? "Quá hạn bàn giao / Shipment overdue" : "Quá hạn nhận hàng / Receipt overdue";
        Notice(order.BuyerId, order.Id, $"{title} · {order.Number}");
        Notice(order.OrganizationId, order.Id, $"{title} · {order.Number}");
        return true;
    }
}
