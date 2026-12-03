using System.Text.Json;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private static OrderChangeProposal? PendingOrderChange(SalesDocument order)
    {
        var proposals = order
            .Events.Where(e => e.Action == "OrderChangeProposed")
            .Select(e => PaymentScheduleCalculator.Read<OrderChangeProposal>(e.Message)!)
            .OrderByDescending(p => p.Revision);
        var latest = proposals.FirstOrDefault();
        if (
            latest == null
            || order.Events.Any(e =>
                e.Action is "OrderChangeAccepted" or "OrderChangeRejected" or "OrderChangeWithdrawn"
                && e.Message == latest.Id.ToString()
            )
        )
            return null;
        var lines = order
            .Events.Where(e => e.Action == "OrderChangeLine")
            .Select(e => PaymentScheduleCalculator.Read<ChangeLineEvidence>(e.Message)!)
            .Where(e => e.ProposalId == latest.Id)
            .Select(e => e.Line)
            .ToArray();
        return latest with { Lines = lines };
    }

    private sealed record ChangeLineEvidence(Guid ProposalId, OrderChangeLine Line);

    private static OrderChangeHistory[] OrderChangeHistoryEntries(SalesDocument order)
    {
        var lines = order
            .Events.Where(e => e.Action == "OrderChangeLine")
            .Select(e => PaymentScheduleCalculator.Read<ChangeLineEvidence>(e.Message)!)
            .ToLookup(e => e.ProposalId, e => e.Line);
        return order
            .Events.Where(e => e.Action == "OrderChangeProposed")
            .Select(e =>
            {
                var proposal = PaymentScheduleCalculator.Read<OrderChangeProposal>(e.Message)!;
                var resolved = order.Events.FirstOrDefault(result =>
                    result.Action is "OrderChangeAccepted" or "OrderChangeRejected" or "OrderChangeWithdrawn"
                    && result.Message == proposal.Id.ToString()
                );
                var status = resolved?.Action switch
                {
                    "OrderChangeAccepted" => "Accepted",
                    "OrderChangeRejected" => "Rejected",
                    "OrderChangeWithdrawn" => "Withdrawn",
                    _ => "Pending",
                };
                return new OrderChangeHistory(
                    proposal with
                    {
                        Lines = lines[proposal.Id].ToArray(),
                    },
                    status,
                    e.CreatedAt,
                    resolved?.CreatedAt,
                    resolved == null ? null : resolved.ActorId == order.BuyerId
                );
            })
            .OrderByDescending(entry => entry.Proposal.Revision)
            .ToArray();
    }

    private async Task<OrderChangeResponse> OrderChanges(SalesDocument order, Guid actor, CancellationToken ct)
    {
        var proposal = PendingOrderChange(order);
        var authority = actor == order.BuyerId || await Role(actor, order.OrganizationId, ct) is "Owner" or "Approver";
        var active =
            authority
            && order.State == "Accepted"
            && order.CompletedAt == null
            && !order.Holds.Any(h => h.Active)
            && PendingShipmentCancellation(order) == null;
        var docs = await OrderDocuments(order, ct);
        return new(
            proposal,
            active && proposal == null,
            active && proposal != null && proposal.ProposedByBuyer != (actor == order.BuyerId),
            active && proposal != null && proposal.ProposedByBuyer == (actor == order.BuyerId),
            !docs.Any(d => d.Id != order.Id)
        )
        {
            History = OrderChangeHistoryEntries(order),
        };
    }

    public async Task<SalesDocumentResponse> OrderChangeAsync(
        Guid actor,
        Guid id,
        OrderChangeCommand r,
        CancellationToken ct
    )
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { id, change = r };
        var replay = await Replay(actor, r.RequestKey, payload, ct);
        if (replay != null)
            return await GetAsync(actor, replay.Value, ct);
        var order = await Owned(actor, id, ct);
        Need(
            order.Kind == "Order"
                && order.State == "Accepted"
                && order.CompletedAt == null
                && !order.Holds.Any(h => h.Active),
            "DOCUMENT_LOCKED"
        );
        Need(r.ExpectedVersion == Convert.ToBase64String(order.RowVersion), "REQUEST_CHANGED");
        Need(PendingShipmentCancellation(order) == null, "SHIPMENT_CANCELLATION_PENDING");
        Need(
            actor == order.BuyerId || await Role(actor, order.OrganizationId, ct) is "Owner" or "Approver",
            "SALES_ACTION_FORBIDDEN",
            403
        );
        var proposal = PendingOrderChange(order);
        var buyer = actor == order.BuyerId;
        switch (r.Action)
        {
            case "Propose":
                Need(proposal == null, "ORDER_CHANGE_PENDING");
                Need(
                    r.Reason.Trim().Length is >= 3 and <= 500 && r.Destination.Trim().Length is > 0 and <= 500,
                    "REASON_REQUIRED",
                    400
                );
                if (r.ShipByOn != null && r.ShipByOn != order.ShipByOn)
                    RequireShipmentDeadline(order, r.ShipByOn);
                if (r.ShipByOn == null && order.ShipByOn == null)
                    Need(
                        !Progress(order, await OrderDocuments(order, ct)).Any(l => l.Shipped + l.Closed < l.Ordered),
                        "SHIPMENT_DEADLINE_REQUIRED",
                        400
                    );
                Need(
                    r.Lines.Length == order.Lines.Count
                        && r.Lines.Select(l => l.LineId).Distinct().Count() == r.Lines.Length
                        && r.Lines.All(l =>
                            order.Lines.Any(o => o.Id == l.LineId)
                            && l.Quantity is > 0 and <= 1000000000m
                            && l.UnitPrice is > 0 and <= 1000000000m
                            && Math.Round(l.Quantity, 6) == l.Quantity
                            && Math.Round(l.UnitPrice, 6) == l.UnitPrice
                        ),
                    "LINE_INVALID",
                    400
                );
                if (
                    r.Lines.Any(l =>
                        order.Lines.Any(o =>
                            o.Id == l.LineId && (o.Quantity != l.Quantity || o.UnitPrice != l.UnitPrice)
                        )
                    )
                )
                    Need(!(await OrderDocuments(order, ct)).Any(d => d.Id != order.Id), "ORDER_AMOUNTS_LOCKED");
                var revision = order.Events.Count(e => e.Action == "OrderChangeProposed") + 1;
                proposal = new(r.RequestKey, revision, buyer, r.Destination.Trim(), r.NeededOn, r.Reason.Trim(), [])
                {
                    ShipByOn = r.ShipByOn ?? order.ShipByOn,
                };
                Event(order, actor, "OrderChangeProposed", JsonSerializer.Serialize(proposal));
                foreach (var line in r.Lines)
                    Event(
                        order,
                        actor,
                        "OrderChangeLine",
                        JsonSerializer.Serialize(new ChangeLineEvidence(proposal.Id, line))
                    );
                // Line snapshots are returned through the structured proposal, including to the buyer.
                break;
            case "Accept":
                Need(proposal != null && proposal.ProposedByBuyer != buyer, "CASE_COUNTERPARTY_REQUIRED", 403);
                if (proposal!.ShipByOn != null && proposal.ShipByOn != order.ShipByOn)
                    RequireShipmentDeadline(order, proposal.ShipByOn);
                var changedAmounts = proposal.Lines.Any(l =>
                    order.Lines.Any(o => o.Id == l.LineId && (o.Quantity != l.Quantity || o.UnitPrice != l.UnitPrice))
                );
                if (changedAmounts)
                {
                    Need(!(await OrderDocuments(order, ct)).Any(d => d.Id != order.Id), "ORDER_AMOUNTS_LOCKED");
                    foreach (var line in proposal.Lines)
                    {
                        var current = order.Lines.Single(l => l.Id == line.LineId);
                        Event(
                            order,
                            actor,
                            "OrderChangePreviousLine",
                            JsonSerializer.Serialize(
                                new OrderChangeLine(current.Id, current.Quantity, current.UnitPrice)
                            )
                        );
                        current.Quantity = line.Quantity;
                        current.UnitPrice = line.UnitPrice;
                    }
                    Calculate(order);
                    foreach (var source in await CurrentSources(order.Id, ct))
                    {
                        var parent = await Owned(actor, source.SourceId, ct);
                        var ids = parent.Lines.Select(l => l.Id).ToHashSet();
                        await SourceCheck(
                            order,
                            parent,
                            ct,
                            order.Lines.Where(l => l.SourceLineId is Guid line && ids.Contains(line)).ToArray()
                        );
                    }
                    if (ScheduleTerms(order) is { } terms)
                        ValidateSchedule(terms, order.Total, order.Currency);
                }
                Event(
                    order,
                    actor,
                    "OrderChangePrevious",
                    JsonSerializer.Serialize(
                        new
                        {
                            order.Destination,
                            order.NeededOn,
                            order.ShipByOn,
                        }
                    )
                );
                order.Destination = proposal.Destination;
                order.NeededOn = proposal.NeededOn;
                if (proposal.ShipByOn is DateOnly agreedDate)
                    AgreeDeliveryDate(order, actor, agreedDate, order.ShipByOn);
                Event(order, actor, "OrderChangeAccepted", proposal.Id.ToString());
                Event(order, actor, "CompletionReopened", "Hai bên thống nhất điều chỉnh đơn / Agreed order amendment");
                break;
            case "Reject":
            case "Withdraw":
                Need(
                    proposal != null
                        && (
                            r.Action == "Reject" ? proposal.ProposedByBuyer != buyer : proposal.ProposedByBuyer == buyer
                        ),
                    "CASE_COUNTERPARTY_REQUIRED",
                    403
                );
                Event(
                    order,
                    actor,
                    r.Action == "Reject" ? "OrderChangeRejected" : "OrderChangeWithdrawn",
                    proposal!.Id.ToString()
                );
                break;
            default:
                throw new TradeException("SALES_ACTION_FORBIDDEN", 403);
        }
        Remember(actor, r.RequestKey, payload, order.Id);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(actor, order.Id, ct);
    }
}
