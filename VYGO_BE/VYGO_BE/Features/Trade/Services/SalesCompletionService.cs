using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private async Task<SalesDocument[]> OrderDocuments(SalesDocument order, CancellationToken ct)
    {
        var result = new List<SalesDocument> { order };
        var ids = new HashSet<Guid> { order.Id };
        for (var depth = 0; depth < 12; depth++)
        {
            var found = await Full.Where(x =>
                    x.SourceId != null
                    && ids.Contains(x.SourceId.Value)
                    && !ids.Contains(x.Id)
                    && x.State != "Cancelled"
                )
                .ToArrayAsync(ct);
            if (found.Length == 0)
                break;
            result.AddRange(found);
            foreach (var d in found)
                ids.Add(d.Id);
        }
        return result.ToArray();
    }

    private static SalesOrderProgress[] Progress(SalesDocument order, SalesDocument[] docs)
    {
        var allLines = docs.SelectMany(x => x.Lines).ToDictionary(x => x.Id);
        Guid? Root(SalesLine line)
        {
            for (var n = 0; n < 12; n++)
            {
                if (line.DocumentId == order.Id)
                    return line.Id;
                if (line.SourceLineId is not Guid id || !allLines.TryGetValue(id, out var parent))
                    return null;
                line = parent;
            }
            return null;
        }
        var posted = docs.Where(Posted).ToArray();
        return order
            .Lines.OrderBy(x => x.Position)
            .Select(line =>
            {
                decimal Qty(string kind) =>
                    posted
                        .Where(x => x.Kind == kind)
                        .SelectMany(x => x.Lines)
                        .Where(x => Root(x) == line.Id)
                        .Sum(x => x.Quantity);
                var replacementReturned = posted
                    .Where(x => x.Kind == "Return" && ReturnTreatment(x) == "Replacement")
                    .SelectMany(x => x.Lines)
                    .Where(x => Root(x) == line.Id)
                    .Sum(x => x.Quantity);
                var acknowledged = posted
                    .Where(d =>
                        d.Kind == "Delivery"
                        && d.GoodsReceivedOn != null
                        && !posted.Any(r => r.Kind == "Receipt" && r.SourceId == d.Id)
                    )
                    .SelectMany(d => d.Lines)
                    .Where(x => Root(x) == line.Id)
                    .Sum(x => x.Quantity);
                var shipping = posted
                    .Where(x =>
                        x.Kind == "Delivery"
                        || x.Kind == "Issue" && x.SourceId == order.Id
                        || x.Kind == "Receipt"
                            && docs.Any(i => i.Id == x.SourceId && i.Kind == "Invoice" && i.SourceId == order.Id)
                    )
                    .SelectMany(x => x.Lines)
                    .Where(x => Root(x) == line.Id)
                    .Sum(x => x.Quantity);
                var directReturns = posted
                    .Where(x =>
                        x.Kind == "Return"
                        && docs.Any(d => d.Id == x.SourceId && d.Kind == "Delivery" && d.GoodsReceivedOn != null)
                    )
                    .SelectMany(x => x.Lines)
                    .Where(x => Root(x) == line.Id)
                    .Sum(x => x.Quantity);
                decimal accepted = Math.Max(0, acknowledged - directReturns);
                foreach (
                    var receipt in posted
                        .Where(x => x.Kind == "Receipt")
                        .SelectMany(x => x.Lines)
                        .Where(x => Root(x) == line.Id)
                )
                {
                    var returned = posted
                        .Where(x => x.Kind == "Return")
                        .SelectMany(x => x.Lines)
                        .Where(x => x.SourceLineId == receipt.Id)
                        .Sum(x => x.Quantity);
                    var inspected = posted
                        .Where(x => x.Kind == "Inspection")
                        .SelectMany(x => x.Lines)
                        .Where(x => x.SourceLineId == receipt.Id)
                        .Sum(x => x.AcceptedQuantity);
                    accepted += Math.Min(
                        receipt.AcceptedQuantity
                            + inspected
                            + (RejectedGoodsAccepted(order, receipt.Id) ? receipt.RejectedQuantity : 0),
                        Math.Max(0, receipt.Quantity - returned)
                    );
                }
                var unshippedCredits = posted
                    .Where(x => x.Kind == "Credit" && x.RelatedReturnId == null)
                    .SelectMany(x => x.Lines)
                    .Where(x => Root(x) == line.Id)
                    .Sum(x => x.Quantity);
                return new SalesOrderProgress(
                    line.Id,
                    line.Name,
                    line.Unit,
                    line.Quantity,
                    shipping - replacementReturned,
                    Qty("Receipt") + acknowledged - replacementReturned,
                    accepted,
                    Qty("Return"),
                    line.ClosedQuantity,
                    Qty("Invoice") - unshippedCredits
                )
                {
                    ReplacementReturned = replacementReturned,
                };
            })
            .ToArray();
    }

    private async Task ShortClose(SalesDocument order, CancellationToken ct)
    {
        var docs = await OrderDocuments(order, ct);
        Need(
            !docs.Any(x =>
                x.Id != order.Id
                && x.Kind is not ("Invoice" or "Issue" or "Credit" or "Receipt" or "Inspection")
                && x.State is "Draft" or "PendingApproval" or "Approved"
            ),
            "DOCUMENT_HAS_PENDING_CHILDREN"
        );
        foreach (var p in Progress(order, docs))
            order.Lines.Single(x => x.Id == p.LineId).ClosedQuantity = Math.Max(0, p.Ordered - p.Shipped);
    }

    private static bool ShipmentCancellationResolved(SalesEvent e) =>
        e.Action is "RejectShipmentCancellation" or "WithdrawShipmentCancellation";

    private static SalesEvent? PendingShipmentCancellation(SalesDocument order)
    {
        if (order.Kind != "Order" || order.State != "Accepted" || order.CompletedAt != null || order.ShipByOn == null)
            return null;

        var resetAt = order
            .Events.Where(e =>
                e.Action is "ClosedFrom" or "Reopen" or DeliveryDateAgreed || ShipmentCancellationResolved(e)
            )
            .Select(e => e.CreatedAt)
            .DefaultIfEmpty(DateTimeOffset.MinValue)
            .Max();
        // Orders already in progress may have an overdue request recorded under CloseRequested.
        return order
            .Events.Where(e =>
                e.CreatedAt > resetAt
                && e.ActorId == order.BuyerId
                && (
                    e.Action == "ShipmentCancellationRequested"
                    || e.Action == "CloseRequested"
                        && order.ShipByOn < PaymentScheduleCalculator.Date(e.CreatedAt, ScheduleTerms(order))
                )
            )
            .MaxBy(e => e.CreatedAt);
    }

    private async Task<bool> ClosureConsent(
        SalesDocument d,
        Guid actor,
        CancellationToken ct,
        bool overdueShipment = false
    )
    {
        var all =
            d.Kind == "Order"
                ? await OrderDocuments(d, ct)
                : await Full.Where(x => x.SourceId == d.Id && x.State != "Cancelled").ToArrayAsync(ct);
        var fingerprint = Fingerprint(
            all.Where(x => x.Id != d.Id)
                .OrderBy(x => x.Id)
                .Select(x => new { x.Id, Version = Convert.ToBase64String(x.RowVersion) })
        );
        // An unconfirmed delivery may be discarded while the other party reviews the cancellation request.
        var shipmentFingerprint = overdueShipment
            ? Fingerprint(
                new
                {
                    d.ShipByOn,
                    Documents = all.Where(x => x.Id != d.Id && (x.Kind != "Delivery" || Posted(x)))
                        .OrderBy(x => x.Id)
                        .Select(x => new { x.Id, Version = Convert.ToBase64String(x.RowVersion) }),
                }
            )
            : null;
        var reopened = d
            .Events.Where(x => x.Action == "Reopen" || ShipmentCancellationResolved(x))
            .Select(x => x.CreatedAt)
            .DefaultIfEmpty(DateTimeOffset.MinValue)
            .Max();
        var agreed = d.Events.Any(x =>
            x.Action == "CloseConsent"
            && (x.Message == fingerprint || x.Message == shipmentFingerprint)
            && x.CreatedAt > reopened
            && (x.ActorId == d.BuyerId) != (actor == d.BuyerId)
        );
        Event(d, actor, "CloseConsent", shipmentFingerprint ?? fingerprint, true);
        return agreed;
    }

    public async Task<SalesFlowResponse> FlowAsync(Guid actor, Guid id, CancellationToken ct)
    {
        var requested = await Owned(actor, id, ct);
        var order = await OrderFor(requested, ct);
        Need(order != null, "ORDER_SOURCE_REQUIRED", 400);
        var docs = await OrderDocuments(order!, ct);
        var lines = Progress(order!, docs);
        var invoices = docs.Where(x => x.Kind == "Invoice" && Posted(x)).ToArray();
        var balances = new List<MoneyBalance>();
        foreach (var i in invoices)
            balances.Add(await Balance(i, ct));
        var cash = docs.Where(x => x.Kind == "Advance").ToList();
        var invoiceIds = invoices.Select(x => x.Id).ToArray();
        var extraCash = await (
            from p in Full
            join a in db.Set<SalesPaymentAllocation>() on p.Id equals a.PaymentId
            where
                invoiceIds.Contains(a.InvoiceId)
                && (p.Kind == "Payment" || p.Kind == "Advance")
                && p.State != "Cancelled"
            select p
        ).ToArrayAsync(ct);
        cash.AddRange(extraCash.Where(x => cash.All(c => c.Id != x.Id)).DistinctBy(x => x.Id));
        var cashIds = cash.Select(x => x.Id).ToArray();
        var refunds = await Full.Where(x =>
                x.Kind == "Refund" && x.SourceId != null && cashIds.Contains(x.SourceId.Value) && x.State != "Cancelled"
            )
            .ToArrayAsync(ct);
        docs = docs.Concat(cash).Concat(refunds).DistinctBy(x => x.Id).ToArray();
        decimal unallocated = 0;
        foreach (var p in cash.Where(Posted))
            unallocated += (await Balance(p, ct)).Unallocated;
        var cases = await db.Set<SalesCase>()
            .Where(x => x.OrderId == order!.Id)
            .OrderByDescending(x => x.CreatedAt)
            .ToArrayAsync(ct);
        var blockers = new List<string>();
        if (order!.State is not ("Accepted" or "Closed"))
            blockers.Add("ORDER_NOT_ACCEPTED");
        if (order.Holds.Any(x => x.Active) || cases.Any(x => x.State != "Resolved"))
            blockers.Add("OPEN_HOLD_OR_CASE");
        if (
            docs.Any(x =>
                x.Id != order.Id
                && x.Kind is not ("Invoice" or "Issue" or "Credit" or "Receipt" or "Inspection")
                && x.State is "Draft" or "PendingApproval" or "Approved"
            )
        )
            blockers.Add("PENDING_DOCUMENTS");
        if (lines.Any(x => x.Shipped + x.Closed != x.Ordered))
            blockers.Add("UNFULFILLED_QUANTITY");
        var orderMoney = await OrderMoney(order, ct);
        if (lines.Any(l => l.Received + l.Closed < l.Ordered && l.Shipped > l.Received))
            blockers.Add("AWAITING_RECEIPT");
        if (lines.Any(l => l.Received - l.RefundedQuantity > l.Accepted))
            blockers.Add("AWAITING_INSPECTION");
        if (order.PaymentScheduleProposalJson.Length > 0)
            blockers.Add("PAYMENT_SCHEDULE_PROPOSAL_PENDING");
        if (PendingOrderChange(order) != null)
            blockers.Add("ORDER_CHANGE_PENDING");
        if (orderMoney.Outstanding > 0)
            blockers.Add("OUTSTANDING_BALANCE");
        if (orderMoney.Overpaid > 0)
            blockers.Add("OVERPAYMENT_REQUIRES_REFUND");

        var visible = new List<SalesDocumentResponse>();
        foreach (var d in docs.Concat(cash).DistinctBy(x => x.Id).OrderBy(x => x.CreatedAt))
            if (Visible(d, actor, await Role(actor, d.OrganizationId, ct)))
                visible.Add(await GetDocumentAsync(actor, d.Id, ct, false));
        var response = new SalesFlowResponse(
            order.Id,
            order.CompletedAt,
            visible,
            lines,
            blockers,
            cases
                .Select(c => new SalesCaseResponse(
                    c.Id,
                    c.State,
                    c.Reason,
                    c.Resolution,
                    c.ProposedByBuyer,
                    c.CreatedAt,
                    c.State == "Resolved" ? []
                        : c.State == "Proposed" && c.ProposedByBuyer != (actor == order.BuyerId) ? ["Accept", "Reject"]
                        : ["Propose"]
                )
                {
                    PriceReduction = CaseProposal(order, c.Id).PriceReduction,
                    AcceptRejectedGoods = CaseProposal(order, c.Id).AcceptRejectedGoods,
                })
                .ToArray(),
            invoices.Sum(x => x.Total),
            balances.Sum(x => x.Credited),
            orderMoney.NetReceived,
            orderMoney.Outstanding,
            Math.Max(0, orderMoney.NetReceived - orderMoney.InvoiceApplied)
        )
        {
            CanManageCases =
                order.State is "Accepted" or "Closed"
                && (actor == order.BuyerId || await Role(actor, order.OrganizationId, ct) is "Owner" or "Approver"),
        };
        var commission =
            actor == order.BuyerId
                ? (Outstanding: 0m, Pending: false, MissingPolicy: false)
                : await CompletionCommission(order, ct);
        var bothConfirmed =
            order.CompletedAt != null
            || blockers.Count == 0
                && HasCompletionConsent(order, response, true)
                && HasCompletionConsent(order, response, false);
        response = response with
        {
            CompletedAt = order.CompletedAt,
            CompletionConfirmedByMe =
                order.CompletedAt == null
                && blockers.Count == 0
                && (order.CompletedAt != null || HasCompletionConsent(order, response, actor == order.BuyerId)),
            BothCompletionConfirmed = bothConfirmed,
            CommissionOutstanding = commission.Outstanding,
            CommissionPaymentPending = commission.Pending,
            CommissionPolicyMissing = commission.MissingPolicy,
        };
        var schedule = PaymentScheduleCalculator.Calculate(order, docs, lines, orderMoney, Now);
        return response with
        {
            Guidance = OrderGuidance(
                order,
                response,
                orderMoney,
                schedule,
                DeliveryPaymentOverridden(order),
                actor,
                await Actions(order, actor, ct)
            ),
        };
    }

    private async Task<(decimal Outstanding, bool Pending, bool MissingPolicy)> CompletionCommission(
        SalesDocument order,
        CancellationToken ct
    )
    {
        var account = await db.Set<MarketplaceCommissionAccount>().SingleOrDefaultAsync(x => x.OrderId == order.Id, ct);
        var paid = await db.Set<MarketplaceCommissionReceipt>()
            .Where(x => x.OrderId == order.Id)
            .SumAsync(x => x.Amount, ct);
        var pending = await db.Set<CommissionPayment>()
            .AnyAsync(x => x.OrderId == order.Id && x.State == "Pending", ct);
        return (order.CompletedAt == null ? 0 : Math.Max(0, (account?.Charge ?? 0) - paid), pending, account == null);
    }

    private static string CompletionEvidence(SalesFlowResponse flow) =>
        Fingerprint(
            new
            {
                flow.Lines,
                flow.Invoiced,
                flow.Credited,
                flow.Paid,
                flow.Outstanding,
                flow.Unallocated,
                Documents = flow
                    .Documents.Where(x => x.Id != flow.OrderId && x.State is "Confirmed" or "Closed")
                    .Select(x => new { x.Id, x.Version })
                    .OrderBy(x => x.Id),
                Cases = flow
                    .Cases.Select(x => new
                    {
                        x.Id,
                        x.State,
                        x.Resolution,
                    })
                    .OrderBy(x => x.Id),
            }
        );

    private static bool HasCompletionConsent(SalesDocument order, SalesFlowResponse flow, bool buyer)
    {
        var evidence = CompletionEvidence(flow);
        var resetAt = order
            .Events.Where(x => x.Action is "CompletionReopened" or "Reopen" or "CaseOpened")
            .Select(x => x.CreatedAt)
            .DefaultIfEmpty(DateTimeOffset.MinValue)
            .Max();
        return order.Events.Any(x =>
            x.Action == "FinalizeConsent"
            && x.CreatedAt > resetAt
            && x.Message == evidence
            && (x.ActorId == order.BuyerId) == buyer
        );
    }

    private async Task FinalizeOrder(SalesDocument order, Guid actor, string reason, CancellationToken ct)
    {
        var flow = await FlowAsync(actor, order.Id, ct);
        Need(flow.CompletionBlockers.Count == 0, "ORDER_NOT_READY:" + string.Join(",", flow.CompletionBlockers));
        // A prior consent is valid only for the exact current evidence set, including cash and case history.
        // Exclude the order version itself: recording the first consent necessarily updates it.
        var evidence = CompletionEvidence(flow);
        var prior = HasCompletionConsent(order, flow, actor != order.BuyerId);
        if (flow.CompletionConfirmedByMe)
            return;
        Event(order, actor, "FinalizeConsent", evidence, true);
        if (!prior)
        {
            Event(order, actor, "FinalizeRequested", reason);
            return;
        }
        CompleteOrder(order, flow, actor, reason);
    }

    private void CompleteOrder(SalesDocument order, SalesFlowResponse flow, Guid actor, string reason)
    {
        if (order.State != "Closed")
            Event(order, actor, "ClosedFrom", order.State, true);
        order.State = "Closed";
        order.CompletedAt = Now;
        var productIds = order
            .Lines.Where(x => x.ProductId.HasValue)
            .Select(x => x.ProductId!.Value)
            .Distinct()
            .ToArray();
        var purchasedCategories = db
            .Products.Where(x => productIds.Contains(x.Id))
            .ToDictionary(x => x.Id, x => x.CategoryCode);
        // Bilateral completion confirms the net shipment without requiring a receipt document.
        foreach (var line in order.Lines)
        {
            if (line.ProductId is { } productId && purchasedCategories.TryGetValue(productId, out var category))
                line.PurchasedCategoryCode = category;
            var progress = flow.Lines.Single(x => x.LineId == line.Id);
            line.CompletedAcceptedQuantity = Math.Max(0, progress.Shipped - progress.RefundedQuantity);
        }
        Event(order, actor, "Completed", reason);
    }

    private async Task CompleteAfterCommission(SalesDocument order, Guid actor, CancellationToken ct)
    {
        if (order.CompletedAt != null)
            return;
        var flow = await FlowAsync(order.OrganizationId, order.Id, ct);
        if (
            flow.CompletionBlockers.Count == 0
            && flow.BothCompletionConfirmed
            && flow.CommissionOutstanding == 0
            && !flow.CommissionPolicyMissing
        )
            CompleteOrder(order, flow, actor, "VYGO đã đối soát đủ hoa hồng / Commission fully reconciled");
    }

    public async Task<SalesDocumentResponse> CaseAsync(Guid actor, Guid id, SalesCaseRequest r, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { id, dispute = r };
        var replay = await Replay(actor, r.RequestKey, payload, ct);
        if (replay != null)
            return await GetAsync(actor, replay.Value, ct);
        var order = await Owned(actor, id, ct);
        var role = await Role(actor, order.OrganizationId, ct);
        var buyer = actor == order.BuyerId;
        Need(
            order.Kind == "Order" && order.State is "Accepted" or "Closed" && (buyer || role is "Owner" or "Approver"),
            "SALES_ACTION_FORBIDDEN",
            403
        );
        Need(r.ExpectedVersion == Convert.ToBase64String(order.RowVersion), "REQUEST_CHANGED");
        Need(r.Message.Trim().Length >= 3, "REASON_REQUIRED", 400);
        if (r.Action == "Open")
        {
            var item = new SalesCase
            {
                OrderId = order.Id,
                OpenedBy = actor,
                Reason = r.Message.Trim(),
                CreatedAt = Now,
            };
            db.Add(item);
            var hold = new SalesHold
            {
                DocumentId = order.Id,
                CaseId = item.Id,
                CreatedBy = actor,
                Reason = item.Reason,
            };
            order.Holds.Add(hold);
            db.Add(hold);
            order.CompletedAt = null;
            Event(order, actor, "CaseOpened", item.Reason);
        }
        else
        {
            var item = await db.Set<SalesCase>().SingleOrDefaultAsync(x => x.Id == r.CaseId && x.OrderId == id, ct);
            Need(item != null && item.State != "Resolved", "CASE_NOT_FOUND", 404);
            if (r.Action == "Propose")
            {
                Need(
                    r.PriceReduction >= 0
                        && r.PriceReduction <= order.Total
                        && PaymentScheduleCalculator.Round(r.PriceReduction, order.Currency) == r.PriceReduction,
                    "AMOUNT_OUT_OF_RANGE",
                    400
                );
                item!.Resolution = r.Message.Trim();
                item.ProposedByBuyer = buyer;
                item.State = "Proposed";
                Event(
                    order,
                    actor,
                    "CaseSettlementProposed",
                    JsonSerializer.Serialize(new CaseSettlement(item.Id, r.PriceReduction, r.AcceptRejectedGoods))
                );
            }
            else
            {
                Need(
                    r.Action is "Accept" or "Reject" && item!.State == "Proposed" && item.ProposedByBuyer != buyer,
                    "CASE_COUNTERPARTY_REQUIRED",
                    403
                );
                if (r.Action == "Accept")
                {
                    var settlement = CaseProposal(order, item!.Id);
                    Need(
                        settlement.PriceReduction <= (await OrderMoney(order, ct)).Expected,
                        "AMOUNT_OUT_OF_RANGE",
                        400
                    );
                    Event(order, actor, "CaseSettlementAccepted", JsonSerializer.Serialize(settlement));
                    if (settlement.AcceptRejectedGoods)
                    {
                        var docs = await OrderDocuments(order, ct);
                        foreach (
                            var line in docs.Where(d => d.Kind == "Receipt" && Posted(d))
                                .SelectMany(d => d.Lines)
                                .Where(l => l.RejectedQuantity > 0 && !RejectedGoodsAccepted(order, l.Id))
                        )
                            Event(order, actor, "CaseQualityAccepted", line.Id.ToString());
                    }
                    item.State = "Resolved";
                    item.ResolvedAt = Now;
                    foreach (var h in order.Holds.Where(x => x.CaseId == item.Id))
                        h.Active = false;
                }
                else
                    item!.State = "Open";
            }
            Event(order, actor, "Case" + r.Action, r.Message.Trim());
        }
        Remember(actor, r.RequestKey, payload, order.Id);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(actor, id, ct);
    }
}
