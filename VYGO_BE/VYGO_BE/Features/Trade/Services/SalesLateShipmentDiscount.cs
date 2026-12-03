using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private const string LateShipmentDiscountEarned = "LateShipmentDiscountEarned";
    private const string LateShipmentDiscountApplied = "LateShipmentDiscountApplied";

    private async Task ApplyLateShipmentDiscount(SalesDocument order, Guid actor, CancellationToken ct)
    {
        // Confirmation and shipment recording share the sales transaction lock.
        var orders = db.Set<SalesDocument>()
            .Where(d => d.Kind == "Order" && d.BuyerId == order.BuyerId && d.OrganizationId == order.OrganizationId);
        var used = orders
            .Where(d => d.State != "Cancelled")
            .SelectMany(d => d.Events)
            .Where(e => e.Action == LateShipmentDiscountApplied);
        var earned = await (
            from source in orders
            from e in source.Events
            where
                source.Id != order.Id
                && e.Action == LateShipmentDiscountEarned
                && !used.Any(applied => applied.Message == source.Id.ToString())
            orderby e.CreatedAt, e.Id
            select source.Id
        ).FirstOrDefaultAsync(ct);
        if (earned != Guid.Empty)
            Event(order, actor, LateShipmentDiscountApplied, earned.ToString(), internalOnly: true);
    }

    internal static decimal LateShipmentDiscount(SalesDocument order, decimal amount) =>
        order.Events.Any(e => e.Action == LateShipmentDiscountApplied)
            ? PaymentScheduleCalculator.Round(amount * 0.10m, order.Currency)
            : 0;
}
