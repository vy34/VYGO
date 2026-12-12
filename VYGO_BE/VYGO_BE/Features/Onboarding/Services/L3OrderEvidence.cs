using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class L3Service
{
    public async Task<L3OrderPage> OrdersAsync(Guid actor, int page, CancellationToken ct)
    {
        Require(await security.IsSellerAsync(actor, ct), "L3_PERMISSION_REQUIRED", 403);
        Require(page is >= 1 and <= 10000, "L3_FILTER_INVALID");
        var q = db.Set<SalesDocument>()
            .AsNoTracking()
            .Where(x => x.OrganizationId == actor && x.Kind == "Order" && x.CompletedAt != null);
        var count = await q.CountAsync(ct);
        var items = await q.OrderByDescending(x => x.CompletedAt)
            .ThenBy(x => x.Id)
            .Skip((page - 1) * 20)
            .Take(20)
            .Select(x => new L3OrderOption(x.Id, x.Number, x.BuyerName, x.Destination, x.CompletedAt!.Value))
            .ToArrayAsync(ct);
        return new(items, count, page, 20);
    }

    private async Task<L3OrderEvidence> OrderEvidence(L3Application app, L3Draft draft, CancellationToken ct)
    {
        var order = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Include(x => x.Lines)
            .Include(x => x.Holds)
            .SingleOrDefaultAsync(
                x =>
                    x.Id == draft.OrderId
                    && x.OrganizationId == app.OwnerId
                    && x.SellerProfileId == app.SellerProfileId
                    && x.Kind == "Order",
                ct
            );
        Require(
            order is not null
                && order.CompletedAt != null
                && order.BuyerId != app.OwnerId
                && order.State is not ("Cancelled" or "Declined"),
            "L3_ORDER_INVALID",
            field: nameof(L3Draft.OrderId)
        );
        Require(
            order!.CompletedAt <= Now && order.CompletedAt >= Now.AddMonths(-Policy.TradeAgeMonths),
            "L3_ORDER_INVALID",
            field: nameof(L3Draft.OrderId)
        );
        Require(
            !order!.Holds.Any(x => x.Active)
                && !await db.Set<SalesCase>().AnyAsync(x => x.OrderId == order.Id && x.State == "Open", ct),
            "L3_ORDER_ON_HOLD",
            409,
            nameof(L3Draft.OrderId)
        );
        Require(
            draft.TradeType == (order.Market == "Domestic" ? "Domestic" : "Export"),
            "L3_ORDER_INVALID",
            field: nameof(L3Draft.OrderId)
        );
        var deliveries = await db.Set<SalesDocument>()
            .CountAsync(
                x =>
                    x.Kind == "Delivery"
                    && x.SourceId == order.Id
                    && x.GoodsReceivedOn != null
                    && (x.State == "Confirmed" || x.State == "Closed"),
                ct
            );
        return new(
            order.Id,
            order.Number,
            order.BuyerName,
            order.Destination,
            order.Market,
            order.CompletedAt!.Value,
            order.Lines.OrderBy(x => x.Position).Select(x => x.Name).ToArray(),
            deliveries,
            false
        );
    }
}
