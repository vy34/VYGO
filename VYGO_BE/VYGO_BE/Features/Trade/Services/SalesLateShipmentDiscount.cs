using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private const string LateShipmentDiscountEarned = "LateShipmentDiscountEarned";
    private const string LateShipmentDiscountApplied = "LateShipmentDiscountApplied";
    private const int LateShipmentDiscountPercent = 10;

    private async Task ApplyLateShipmentDiscount(SalesDocument order, Guid actor, CancellationToken ct)
    {
        // Confirmation and shipment recording share the sales transaction lock.
        if (await AvailableLateShipmentDiscountSource(order, ct) is Guid sourceId)
            Event(order, actor, LateShipmentDiscountApplied, sourceId.ToString(), internalOnly: true);
    }

    private Task<Guid?> AvailableLateShipmentDiscountSource(SalesDocument document, CancellationToken ct)
    {
        var orders = db.Set<SalesDocument>()
            .Where(d =>
                d.Kind == "Order" && d.BuyerId == document.BuyerId && d.OrganizationId == document.OrganizationId
            );
        var used = orders
            .Where(d => d.State != "Cancelled")
            .SelectMany(d => d.Events)
            .Where(e => e.Action == LateShipmentDiscountApplied);
        return (
            from source in orders
            from e in source.Events
            where
                source.Id != document.Id
                && e.Action == LateShipmentDiscountEarned
                && !used.Any(applied => applied.Message == source.Id.ToString())
            orderby e.CreatedAt, e.Id
            select (Guid?)source.Id
        ).FirstOrDefaultAsync(ct);
    }

    internal static decimal LateShipmentDiscount(SalesDocument order, decimal amount) =>
        order.Events.Any(e => e.Action == LateShipmentDiscountApplied)
            ? PaymentScheduleCalculator.Round(amount * LateShipmentDiscountPercent / 100, order.Currency)
            : 0;
}
