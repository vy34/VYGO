using System.Text.Json;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private const string ProcessingTime = "ProcessingTime";
    private const string EstimatedDate = "EstimatedDate";
    private const string AtOrder = "AtOrder";
    private const string DeliveryDateAgreed = "DeliveryDateAgreed";
    private const string ShipmentRecorded = "ShipmentRecorded";

    private static string QuotationDeliveryMode(SalesDocument quote) =>
        quote.DeliveryMode ?? (quote.ShipByOn.HasValue ? EstimatedDate : AtOrder);

    private static DateOnly? QuotationDeliveryDate(SalesDocument quote) =>
        quote.DeliveryMode == null ? quote.ShipByOn : quote.QuotedDeliveryOn;

    private static void FillQuotationDelivery(SalesDocument quote, SaveSalesRequest request)
    {
        // A missing mode is supported for callers and drafts created before delivery policies.
        quote.DeliveryMode = request.DeliveryMode ?? quote.DeliveryMode;
        quote.LimitOrderQuantity = request.LimitOrderQuantity ?? quote.LimitOrderQuantity;
        if (quote.DeliveryMode == null)
            return;
        Need(quote.DeliveryMode is ProcessingTime or EstimatedDate or AtOrder, "DELIVERY_MODE_INVALID", 400);
        quote.QuotedDeliveryOn = quote.DeliveryMode == EstimatedDate ? request.QuotedDeliveryOn : null;
        quote.DeliveryLeadDays = quote.DeliveryMode == ProcessingTime ? request.DeliveryLeadDays : null;
        quote.ShipByOn = null;
    }

    private static void RequireQuotationDelivery(SalesDocument quote)
    {
        if (quote.DeliveryMode == null)
            RequireShipmentDeadline(quote, quote.ShipByOn);
        else if (quote.DeliveryMode == EstimatedDate)
            Need(quote.QuotedDeliveryOn.HasValue, "QUOTED_DELIVERY_REQUIRED", 400);
        else if (quote.DeliveryMode == ProcessingTime)
            Need(
                quote.DeliveryLeadDays >= 0 && ProcessingDeliveryDate(quote, Now).HasValue,
                "DELIVERY_LEAD_DAYS_INVALID",
                400
            );
    }

    private static bool HasQuotationDelivery(SalesDocument order) =>
        order.Kind == "Order" && order.DeliveryMode != null;

    private static bool BuyerDeliveryDraft(SalesDocument order) =>
        order.BuyerPlacedOrder && !order.SellerEditingProposal;

    private static DateOnly? ConfirmationDeliveryDate(SalesDocument order) =>
        HasQuotationDelivery(order) && order.State == "AwaitingSeller" ? order.RequestedDeliveryOn : order.ShipByOn;

    private static DateTimeOffset? OrderConfirmedAt(SalesDocument order) =>
        order.Events.Where(e => e.Action is "ConfirmOrder" or "Accept").Select(e => (DateTimeOffset?)e.CreatedAt).Min();

    private static DeliveryDateChange[] OrderDeliveryDateHistory(SalesDocument order) =>
        order
            .Events.Where(e => e.Action == DeliveryDateAgreed)
            .OrderByDescending(e => e.CreatedAt)
            .Select(e => JsonSerializer.Deserialize<DeliveryDateChange>(e.Message)!)
            .ToArray();

    private static ShipmentRecord? RecordedShipment(SalesDocument delivery) =>
        PaymentScheduleCalculator.Read<ShipmentRecord>(
            delivery.Events.FirstOrDefault(e => e.Action == ShipmentRecorded)?.Message ?? ""
        );

    private async Task RecordShipment(SalesDocument delivery, Guid actor, DateOnly? occurredOn, CancellationToken ct)
    {
        var order = await OrderFor(delivery, ct);
        if (order == null)
            return;
        await CheckDeliveryPayment(order, ct);
        var terms = ScheduleTerms(order);
        var today = PaymentScheduleCalculator.Date(Now, terms);
        var shippedOn = occurredOn ?? today;
        var confirmedOn = PaymentScheduleCalculator.Date(OrderConfirmedAt(order) ?? order.CreatedAt, terms);
        Need(shippedOn >= confirmedOn && shippedOn <= today, "SHIPMENT_DATE_INVALID", 400);

        var laterAgreement = OrderDeliveryDateHistory(order)
            .LastOrDefault(change => PaymentScheduleCalculator.Date(change.AgreedAt, terms) > shippedOn);
        var deadline = laterAgreement == null ? order.ShipByOn : laterAgreement.PreviousOn;
        var shipment = new ShipmentRecord(shippedOn, deadline);
        Event(delivery, actor, ShipmentRecorded, JsonSerializer.Serialize(shipment), true);
        if (shipment.IsLate && !order.Events.Any(e => e.Action == LateShipmentDiscountEarned))
            Event(order, actor, LateShipmentDiscountEarned, delivery.Id.ToString(), internalOnly: true);
    }

    private static DateOnly? ProcessingDeliveryDate(SalesDocument document, DateTimeOffset confirmationTime)
    {
        if (document.DeliveryLeadDays is not int days || days < 0)
            return null;
        var confirmedOn = PaymentScheduleCalculator.Date(confirmationTime, ScheduleTerms(document));
        return days <= DateOnly.MaxValue.DayNumber - confirmedOn.DayNumber ? confirmedOn.AddDays(days) : null;
    }

    private static DateOnly? ActualDeliveryDate(SalesDocument[] docs, IEnumerable<SalesOrderProgress> progress) =>
        progress.Any(l => l.Shipped > l.Received || l.Received + l.Closed < l.Ordered)
            ? null
            : docs.Where(d => Posted(d) && d.Kind is "Receipt" or "Delivery").Max(d => d.GoodsReceivedOn);

    private void AgreeDeliveryDate(SalesDocument order, Guid actor, DateOnly date, DateOnly? previous = null)
    {
        if (previous == date)
            return;
        var agreedAt = Now;
        Need(date >= PaymentScheduleCalculator.Date(agreedAt, ScheduleTerms(order)), "SHIPMENT_DEADLINE_PAST", 400);
        order.ShipByOn = date;
        Event(
            order,
            actor,
            DeliveryDateAgreed,
            JsonSerializer.Serialize(
                new DeliveryDateChange(
                    previous,
                    date,
                    agreedAt,
                    actor == order.BuyerId,
                    OrderConfirmedAt(order) == null ? ProcessingDeliveryDate(order, agreedAt) : null
                )
            )
        );
    }
}
