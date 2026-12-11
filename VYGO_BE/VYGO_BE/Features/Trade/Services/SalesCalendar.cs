using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Calendar;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    internal async Task AddCalendarEventsAsync(
        Guid actor,
        bool buyer,
        CalendarRange range,
        List<CalendarSystemEvent> events,
        CancellationToken ct
    )
    {
        var visible = VisibleDocuments(actor, buyer)
            .AsNoTracking()
            .Where(d => buyer ? d.BuyerId == actor : d.BuyerId != actor);
        var terms = await visible
            .Where(d =>
                d.Kind == "Quotation"
                    && (
                        d.State == "Published"
                        || d.State == "Accepted"
                        || d.State == "Declined"
                        || d.State == "Closed" && d.PublicationJson != ""
                    )
                    && (
                        d.ValidUntil >= range.StartsAt && d.ValidUntil < range.EndsAt
                        || d.QuotedDeliveryOn >= range.From && d.QuotedDeliveryOn < range.To
                        || d.DeliveryMode == null && d.ShipByOn >= range.From && d.ShipByOn < range.To
                    )
                || d.Kind == "Contract"
                    && (d.State == "Accepted" || d.State == "Closed" || d.State == "Published")
                    && (
                        d.EffectiveFrom >= range.From && d.EffectiveFrom < range.To
                        || d.EffectiveUntil >= range.From && d.EffectiveUntil < range.To
                    )
            )
            .Select(d => new
            {
                d.Id,
                d.Kind,
                d.Number,
                d.State,
                d.ValidUntil,
                d.EffectiveFrom,
                d.EffectiveUntil,
                QuotedOn = d.DeliveryMode == null ? d.ShipByOn : d.QuotedDeliveryOn,
            })
            .ToArrayAsync(ct);
        foreach (var d in terms)
        {
            if (d.Kind == "Quotation")
            {
                var state = d.ValidUntil <= Now && d.State == "Published" ? "Expired" : d.State;
                Add("QuotationExpiry", d.Id, d.Number, state, at: d.ValidUntil);
                Add("QuotationExpectedDelivery", d.Id, d.Number, state, d.QuotedOn);
            }
            else
            {
                Add("ContractStart", d.Id, d.Number, d.State, d.EffectiveFrom);
                Add("ContractEnd", d.Id, d.Number, d.State, d.EffectiveUntil);
            }
        }

        var orderSource = visible.Where(d => d.Kind == "Order");
        var orders = await orderSource
            .Where(d =>
                (d.State == "Accepted" || d.State == "Closed" || d.State == "AwaitingSeller")
                && !orderSource.Any(newer => newer.RootId == d.RootId && newer.Revision > d.Revision)
            )
            .Include(d => d.Lines)
            .Include(d => d.Events)
            .AsSplitQuery()
            .ToArrayAsync(ct);
        var trees = await RegisterOrderDocuments(orders.Where(d => d.State != "AwaitingSeller").ToArray(), ct);
        var now = Now;
        foreach (var order in orders)
        {
            if (order.State == "AwaitingSeller")
            {
                Add(
                    "OrderRequestedDelivery",
                    order.Id,
                    order.Number,
                    order.State,
                    order.RequestedDeliveryOn ?? order.NeededOn
                );
                continue;
            }
            var docs = trees[order.Id];
            var scheduleTerms = ScheduleTerms(order);
            var today = PaymentScheduleCalculator.Date(now, scheduleTerms);
            var progress = Progress(order, docs);
            var status = order.CompletedAt != null ? "Completed" : order.State;
            var handedOver = progress.All(line => line.Shipped + line.Closed >= line.Ordered);
            Add(
                "OrderHandover",
                order.Id,
                order.Number,
                status == "Completed" || handedOver || order.State == "Closed" ? "Completed"
                    : order.ShipByOn < today ? "Overdue"
                    : status,
                order.ShipByOn
            );
            var confirmedAt = OrderConfirmedAt(order);
            var expected =
                OrderDeliveryDateHistory(order).LastOrDefault()?.ExpectedOn ?? (
                    confirmedAt is { } confirmationTime ? ProcessingDeliveryDate(order, confirmationTime) : null
                );
            Add("OrderExpectedDelivery", order.Id, order.Number, status, expected);
            if (order.NeededOn != expected)
                Add("OrderNeeded", order.Id, order.Number, status, order.NeededOn);

            foreach (var delivery in docs.Where(d => d.Kind == "Delivery" && Posted(d)))
            {
                // Older deliveries used the confirmation timestamp before explicit shipment dates were recorded.
                var confirmed = delivery
                    .Events.Where(e => e.Action == "Confirm")
                    .Select(e => (DateTimeOffset?)e.CreatedAt)
                    .Min();
                var shipped =
                    RecordedShipment(delivery)?.ShippedOn
                    ?? (confirmed is { } at ? PaymentScheduleCalculator.Date(at, scheduleTerms) : (DateOnly?)null);
                Add("Shipment", delivery.Id, delivery.Number, delivery.State, shipped, subject: order.Number);
            }
            foreach (var receipt in docs.Where(d => Posted(d) && d.Kind is "Delivery" or "Receipt"))
                Add(
                    "GoodsReceipt",
                    receipt.Id,
                    receipt.Number,
                    receipt.State,
                    receipt.GoodsReceivedOn,
                    subject: order.Number
                );

            if (scheduleTerms == null)
                continue;
            var money = await OrderMoney(order, ct, documents: docs);
            var schedule = PaymentScheduleCalculator.Calculate(order, docs, progress, money, now);
            foreach (var installment in schedule.Installments)
                Add(
                    "PaymentDue",
                    order.Id,
                    order.Number,
                    installment.Outstanding <= 0 ? "Paid"
                        : installment.Pending >= installment.Outstanding ? "Pending"
                        : installment.OverdueDays > 0 ? "Overdue"
                        : order.State,
                    installment.DueOn,
                    subject: installment.Label,
                    key: installment.Key
                );
        }

        void Add(
            string kind,
            Guid id,
            string number,
            string status,
            DateOnly? on = null,
            DateTimeOffset? at = null,
            string subject = "",
            string? key = null
        )
        {
            if (range.Contains(on) || range.Contains(at))
                events.Add(
                    new(
                        $"{kind}:{id:N}{(key == null ? "" : $":{key}")}",
                        kind,
                        number,
                        subject,
                        status,
                        on,
                        at,
                        "Sales",
                        id
                    )
                );
        }
    }
}
