using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private const string ShipmentCancellationEscalated = "ShipmentCancellationEscalated";
    private const string ShipmentCancellationSupportResponded = "ShipmentCancellationSupportResponded";
    private const string ShipmentCancellationResponseReminder = "ShipmentCancellationResponseReminder";
    private static readonly string[] ShipmentCancellationSupportEndActions =
    [
        "ClosedFrom",
        "RejectShipmentCancellation",
        "WithdrawShipmentCancellation",
        DeliveryDateAgreed,
        "PaymentOverdueCancelled",
        "Completed",
    ];

    private static DateTimeOffset ShipmentCancellationRespondBy(SalesEvent request) => request.CreatedAt.AddHours(48);

    private static ShipmentCancellationSupportResponse? ShipmentCancellationSupport(SalesDocument order)
    {
        var request = order.Events.Where(e => e.Action == ShipmentCancellationEscalated).MaxBy(e => e.CreatedAt);
        if (request == null)
            return null;

        var outcome = order
            .Events.Where(e =>
                e.CreatedAt >= request.CreatedAt && ShipmentCancellationSupportEndActions.Contains(e.Action)
            )
            .MinBy(e => e.CreatedAt);
        var reply = order.Events.Where(e =>
                e.Action == ShipmentCancellationSupportResponded
                && e.CreatedAt >= request.CreatedAt
                && (outcome == null || e.CreatedAt <= outcome.CreatedAt)
            )
            .MinBy(e => e.CreatedAt);
        var cancellation = outcome == null ? PendingShipmentCancellation(order) : null;
        return new(
            request.Id,
            request.Message,
            request.CreatedAt,
            outcome == null && reply == null,
            reply?.Message,
            reply?.CreatedAt
        )
        {
            Outcome = outcome?.Action,
            SellerRespondBy = cancellation == null ? null : ShipmentCancellationRespondBy(cancellation),
        };
    }

    private static bool CanEscalateShipmentCancellation(SalesDocument order, SalesEvent request)
    {
        if (Now < ShipmentCancellationRespondBy(request))
            return false;
        var support = ShipmentCancellationSupport(order);
        return support == null || (!support.AwaitingResponse && support.RequestedAt < request.CreatedAt);
    }

    private IQueryable<Guid> ShipmentCancellationSupportQueue(bool awaitingVYGO = false) =>
        db.Set<SalesEvent>()
            .Where(request =>
                request.Action == ShipmentCancellationEscalated
                && !db.Set<SalesEvent>()
                    .Any(e =>
                        e.DocumentId == request.DocumentId
                        && e.CreatedAt >= request.CreatedAt
                        && (ShipmentCancellationSupportEndActions.Contains(e.Action)
                            || awaitingVYGO && e.Action == ShipmentCancellationSupportResponded)
                    )
            )
            .Select(request => request.DocumentId);

    private async Task RecordShipmentCancellationEscalation(
        SalesDocument order,
        Guid buyer,
        string message,
        CancellationToken ct
    )
    {
        var request = PendingShipmentCancellation(order);
        Need(
            request != null && CanEscalateShipmentCancellation(order, request),
            "SHIPMENT_CANCELLATION_ESCALATION_UNAVAILABLE"
        );
        Need(
            Progress(order, await OrderDocuments(order, ct)).Any(line => line.Shipped + line.Closed < line.Ordered),
            "SHIPMENT_CANCELLATION_ESCALATION_UNAVAILABLE"
        );

        Event(
            order,
            buyer,
            ShipmentCancellationEscalated,
            string.IsNullOrWhiteSpace(message) ? request!.Message : message.Trim()
        );
        var admins = await (
            from grant in db.UserRoles
            join role in db.Roles on grant.RoleId equals role.Id
            where role.Name == "Admin"
            select grant.UserId
        )
            .Distinct()
            .ToArrayAsync(ct);
        foreach (var admin in admins)
            Notice(admin, order.Id, "Order " + ShipmentCancellationEscalated + " · " + order.Number);
    }

    public async Task<ShipmentCancellationSupportResponse> RespondToShipmentCancellationAsync(
        Guid admin,
        Guid id,
        ShipmentCancellationSupportReply request,
        CancellationToken ct
    )
    {
        await RequireMarketplaceAdmin(admin, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { id, shipmentCancellationSupportReply = request };
        var replay = await Replay(admin, request.RequestKey, payload, ct);
        var order = await CommittedMarketplaceOrders(Full).SingleOrDefaultAsync(x => x.Id == id, ct);
        Need(order != null, "SALES_NOT_FOUND", 404);
        var support = ShipmentCancellationSupport(order!);
        Need(support != null && support.Id == request.SupportId, "SHIPMENT_CANCELLATION_SUPPORT_CHANGED");
        if (replay != null)
            return support!;
        Need(support!.AwaitingResponse, "SHIPMENT_CANCELLATION_SUPPORT_CHANGED");
        Need(!string.IsNullOrWhiteSpace(request.Message) && request.Message.Trim().Length >= 3, "REASON_REQUIRED", 400);
        Event(order!, admin, ShipmentCancellationSupportResponded, request.Message.Trim());
        Remember(admin, request.RequestKey, payload, id);
        if (admin != order!.BuyerId && admin != order.OrganizationId && order.OrganizationId != order.BuyerId)
            Notice(order.OrganizationId, id, "Order " + ShipmentCancellationResponseReminder + " · " + order.Number);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        var saved = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Include(x => x.Events)
            .SingleAsync(x => x.Id == id, ct);
        return ShipmentCancellationSupport(saved)!;
    }
}
