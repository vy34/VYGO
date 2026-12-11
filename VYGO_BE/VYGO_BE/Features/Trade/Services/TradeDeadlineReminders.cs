using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

internal sealed record TradeDeadline(
    Guid ReferenceId,
    Guid UserId,
    string Kind,
    string Window,
    string Title,
    string Note
)
{
    public string Key => $"{Kind}:{ReferenceId:N}:{UserId:N}:{Window}";
}

public sealed class TradeDeadlineReminders(VygoDbContext db, SalesService sales)
{
    private sealed record RfqDeadlineSource(Guid Id, Guid Seller, int Revision, string Number, string TermsJson);

    private IQueryable<RfqDeadlineSource> WaitingForQuotation(Guid? id = null) =>
        db
            .Rfqs.AsNoTracking()
            .Where(r =>
                r.Kind == "Quotation"
                && (id == null || r.Id == id)
                && (r.Status == "Open" || r.Status == "Submitted" || r.Status == "Responded")
                && r.TermsJson != ""
                && !db.Set<SalesDocument>()
                    .Any(q =>
                        q.RfqId == r.Id
                        && q.RfqRevision == r.Revision
                        && q.Kind == "Quotation"
                        && (
                            q.PublicationJson != ""
                            || q.State == "Published"
                            || q.State == "Accepted"
                            || q.State == "Declined"
                        )
                    )
            )
            .Select(r => new RfqDeadlineSource(r.Id, r.Seller.OwnerUserId, r.Revision, r.Number, r.TermsJson));

    private static TradeDeadline? ResponseDeadline(RfqDeadlineSource row, DateTimeOffset now)
    {
        RfqTerms? terms;
        try
        {
            terms = PaymentScheduleCalculator.Read<RfqTerms>(row.TermsJson);
        }
        catch (JsonException)
        {
            return null;
        }
        if (terms?.ResponseDeadline is not { } due || due <= now || due > now.AddHours(24))
            return null;
        var local = due.ToOffset(TimeSpan.FromHours(7));
        return new(
            row.Id,
            row.Seller,
            "Rfq",
            FormattableString.Invariant($"{row.Revision}:{due.UtcTicks}"),
            $"Sắp đến hạn phản hồi RFQ · {row.Number}",
            $"Hạn gửi báo giá: {local:dd/MM/yyyy HH:mm} (UTC+7)."
        );
    }

    internal async Task<IReadOnlyList<TradeDeadline>> FindAsync(DateTimeOffset now, CancellationToken ct)
    {
        var deadlines = new List<TradeDeadline>();
        await foreach (var row in WaitingForQuotation().AsAsyncEnumerable().WithCancellation(ct))
            if (ResponseDeadline(row, now) is { } item)
                deadlines.Add(item);
        var today = DateOnly.FromDateTime(now.UtcDateTime);
        var earliest = today.AddDays(-1);
        var latest = today.AddDays(4);
        // The SQL range covers dates in all order time zones. Check the actual local date per order.
        var orders = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Where(x =>
                x.Kind == "Order"
                && (x.State == "Accepted" || x.State == "Closed")
                && x.CompletedAt == null
                && (x.ShipByOn >= earliest && x.ShipByOn <= latest || x.NeededOn >= earliest && x.NeededOn <= latest)
            )
            .Select(x => x.Id)
            .ToArrayAsync(ct);
        foreach (var id in orders)
            deadlines.AddRange(await sales.OrderDeadlineRemindersAsync(id, now, ct));
        return deadlines;
    }

    internal async Task<bool> IsCurrentAsync(ScheduledReminder reminder, DateTimeOffset now, CancellationToken ct)
    {
        if (reminder.ReferenceId is not { } id)
            return false;
        if (reminder.Kind == "Rfq")
        {
            var rfq = await WaitingForQuotation(id).SingleOrDefaultAsync(ct);
            return rfq != null && ResponseDeadline(rfq, now)?.Key == reminder.AutomaticKey;
        }
        return (await sales.OrderDeadlineRemindersAsync(id, now, ct)).Any(x => x.Key == reminder.AutomaticKey);
    }
}

public sealed partial class SalesService
{
    internal async Task<IReadOnlyList<TradeDeadline>> OrderDeadlineRemindersAsync(
        Guid id,
        DateTimeOffset now,
        CancellationToken ct
    )
    {
        var order = await Full.SingleOrDefaultAsync(x => x.Id == id && x.Kind == "Order", ct);
        if (
            order == null
            || order.State is not ("Accepted" or "Closed")
            || order.CompletedAt != null
            || order.Holds.Any(x => x.Active)
        )
            return [];
        var terms = ScheduleTerms(order);
        var today = PaymentScheduleCalculator.Date(now, terms);
        var shipmentDue = order.State == "Accepted" && WithinWindow(order.ShipByOn, today);
        var receiptDue = ReceiptDeadline(order);
        if (!shipmentDue && !WithinWindow(receiptDue, today))
            return [];
        var docs = await OrderDocuments(order, ct);
        var progress = Progress(order, docs);
        var deadlines = new List<TradeDeadline>();
        if (shipmentDue)
        {
            var money = await OrderMoney(order, ct, documents: docs);
            var schedule = PaymentScheduleCalculator.Calculate(order, docs, progress, money, now);
            if (ShipmentAttentionStatus(order, progress, schedule) is "Today" or "Upcoming")
                deadlines.Add(
                    Deadline("Shipment", order.OrganizationId, order.ShipByOn!.Value, "bàn giao", "bàn giao hàng")
                );
        }
        if (receiptDue is { } receiveBy && WithinWindow(receiveBy, today) && progress.Any(x => x.Shipped > x.Received))
            deadlines.Add(Deadline("Receipt", order.BuyerId, receiveBy, "nhận hàng", "xác nhận nhận hàng"));
        return deadlines;

        TradeDeadline Deadline(string kind, Guid user, DateOnly due, string label, string action) =>
            new(
                order.Id,
                user,
                kind,
                FormattableString.Invariant($"{due:yyyy-MM-dd}:{(due == today ? "Due" : "Upcoming")}"),
                $"{(due == today ? "Đến hạn" : "Sắp đến hạn")} {label} · {order.Number}",
                $"Hạn {action}: {due:dd/MM/yyyy} ({PaymentScheduleCalculator.Zone(terms).Id})."
            );

        static bool WithinWindow(DateOnly? due, DateOnly today) =>
            due >= today && due <= today.AddDays(ShipmentReminderDays);
    }
}
