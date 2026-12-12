using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private const string PurchaseItemCollation = "Latin1_General_100_BIN2";

    private IQueryable<SalesDocument> VisibleDocuments(Guid actor, bool buyerOnly = false)
    {
        var orgs = db.Set<SalesTeamMember>()
            .Where(x => x.UserId == actor && x.Active && x.Accepted)
            .Select(x => x.OrganizationId);
        return db.Set<SalesDocument>()
            .Where(d =>
                !buyerOnly
                    && (d.OrganizationId == actor || orgs.Contains(d.OrganizationId))
                    && (!d.BuyerPlacedOrder || d.Events.Any(e => e.Action == "PlaceOrder"))
                || d.BuyerId == actor
                    && (
                        d.Kind == "Quotation"
                            ? d.State == "Published"
                                || d.State == "Accepted"
                                || d.State == "Declined"
                                || d.PublicationJson != "" && (d.State == "Superseded" || d.State == "Closed")
                            : d.State != "Draft" && d.State != "PendingApproval" && d.State != "Cancelled"
                                || d.Kind == "Receipt"
                                || d.Kind == "Inspection"
                                || d.Kind == "Payment"
                                || d.Kind == "Advance"
                                || d.Kind == "Return"
                                || d.Kind == "Refund"
                                || d.BuyerPlacedOrder
                                || d.Events.Any(e => e.Action == "PaymentOverdueCancelled")
                    )
            );
    }

    public async Task<IReadOnlyList<SalesRevisionResponse>> HistoryAsync(Guid actor, Guid id, CancellationToken ct)
    {
        var d = await Owned(actor, id, ct);
        var internalUser = await Role(actor, d.OrganizationId, ct) is not null;
        return await VisibleDocuments(actor)
            .AsNoTracking()
            .Where(x => x.RootId == d.RootId && x.Kind == d.Kind)
            .OrderByDescending(x => x.Revision)
            .Select(x => new SalesRevisionResponse(
                x.Id,
                x.Number,
                x.Revision,
                x.State,
                x.Currency,
                x.Kind == "Payment" || x.Kind == "Advance" || x.Kind == "Refund" ? x.PaidAmount : x.Total,
                x.Destination,
                x.ValidUntil,
                x.CreatedAt,
                x.UpdatedAt,
                x.Events.Where(e => internalUser || !e.Internal)
                    .OrderBy(e => e.CreatedAt)
                    .ThenBy(e => e.Id)
                    .Select(e => new SalesEventResponse(e.ActorId, e.Action, e.Message, e.CreatedAt) { Id = e.Id })
                    .ToArray()
            ))
            .ToArrayAsync(ct);
    }

    private IQueryable<SalesDocument> SalesListQuery(
        Guid actor,
        string? kind,
        string? state,
        string? search,
        Guid? rfqId,
        DateTimeOffset? validUntilFrom,
        DateTimeOffset? validUntilBefore,
        bool effectiveOnly,
        SalesColumnFilters? columns,
        bool buyerOnly = false
    )
    {
        Need(kind is null || Kinds.Contains(kind), "FILTER_INVALID", 400);
        Need(state is null || States.Contains(state), "FILTER_INVALID", 400);
        Need(
            validUntilFrom is null || validUntilBefore is null || validUntilFrom < validUntilBefore,
            "FILTER_INVALID",
            400
        );
        var visible = VisibleDocuments(actor, buyerOnly);
        // Pick the latest visible revision before filtering/counting so old states cannot reappear as duplicate rows.
        // A seller's private revision must not hide the last quotation shared with the buyer.
        var q = visible.Where(d =>
            !visible.Any(newer => newer.RootId == d.RootId && newer.Kind == d.Kind && newer.Revision > d.Revision)
        );
        if (kind is not null)
            q = q.Where(x => x.Kind == kind);
        if (rfqId is not null)
            q = q.Where(x =>
                x.RfqId == rfqId
                || db.Set<SalesSourceLink>()
                    .Any(l =>
                        l.DocumentId == x.Id && db.Set<SalesDocument>().Any(s => s.Id == l.SourceId && s.RfqId == rfqId)
                    )
            );
        if (state is not null)
            q = q.Where(x => x.State == state);
        if (validUntilFrom is not null)
            q = q.Where(x => x.ValidUntil >= validUntilFrom);
        if (validUntilBefore is not null)
            q = q.Where(x => x.ValidUntil < validUntilBefore);
        if (effectiveOnly)
        {
            var now = Now;
            var today = DateOnly.FromDateTime(now.UtcDateTime);
            q = q.Where(x =>
                x.Kind == "Quotation" && (x.ValidUntil == null || x.ValidUntil > now)
                || x.Kind == "Contract"
                    && x.EffectiveFrom != null
                    && x.EffectiveFrom <= today
                    && (x.EffectiveUntil == null || x.EffectiveUntil >= today)
            );
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim();
            Need(s.Length <= 200, "FILTER_INVALID", 400);
            q = q.Where(x => x.Number.Contains(s) || x.BuyerName.Contains(s) || x.SellerName.Contains(s));
        }
        if (columns is not null)
        {
            Need(
                new[] { columns.Number, columns.Partner, columns.Destination }.All(value =>
                    value is null || value.Length <= 200
                ),
                "FILTER_INVALID",
                400
            );
            if (!string.IsNullOrWhiteSpace(columns.Number))
            {
                var term = columns.Number.Trim();
                q = q.Where(x => x.Number.Contains(term));
            }
            if (!string.IsNullOrWhiteSpace(columns.Partner))
            {
                var term = columns.Partner.Trim();
                q = q.Where(x => (x.BuyerId == actor ? x.SellerName : x.BuyerName).Contains(term));
            }
            if (!string.IsNullOrWhiteSpace(columns.Destination))
            {
                var term = columns.Destination.Trim();
                q = q.Where(x => x.Destination.Contains(term));
            }
            if (!string.IsNullOrWhiteSpace(columns.PurchaseItem))
            {
                var item = columns.PurchaseItem.Trim();
                var unit = columns.PurchaseUnit;
                var currency = columns.PurchaseCurrency;
                var months = columns.PurchaseMonths;
                Need(
                    kind == "Order"
                    && item.Length <= 200
                    && (unit is null || unit.Length <= 20)
                    && (currency is null || currency.Length <= 3)
                    && months is 0 or 3 or 6 or 12,
                    "FILTER_INVALID",
                    400
                );
                var now = Now;
                DateTimeOffset? start = months == 0 ? null : TradeReportingPeriod.StartOfMonths(now, months);
                q = q.Where(x =>
                    x.BuyerId == actor
                    && (x.CompletedAt != null || x.State == "Accepted" || x.State == "Closed")
                    && x.CreatedAt <= now
                    && (start == null || x.CreatedAt >= start)
                    && (currency == null || EF.Functions.Collate(x.Currency, PurchaseItemCollation) == currency)
                    && x.Lines.Any(line =>
                        EF.Functions.Collate(line.Name.Trim(), PurchaseItemCollation) == item
                        && (unit == null || EF.Functions.Collate(line.Unit, PurchaseItemCollation) == unit)
                    )
                );
            }
        }
        return q;
    }

    private const int SalesPageSize = 12;

    private static IOrderedQueryable<SalesDocument> SalesListOrder(IQueryable<SalesDocument> query) =>
        query.OrderByDescending(x => x.UpdatedAt).ThenBy(x => x.Id);

    public async Task<SalesPage> ListAsync(
        Guid actor,
        string? kind,
        string? state,
        string? search,
        int page,
        CancellationToken ct,
        Guid? rfqId = null,
        DateTimeOffset? validUntilFrom = null,
        DateTimeOffset? validUntilBefore = null,
        bool effectiveOnly = false,
        SalesColumnFilters? columns = null,
        string? work = null
    )
    {
        Need(
            work is null || new[] { "Mine", "Waiting", "DueSoon", "Overdue", "Issues", "Commission" }.Contains(work),
            "FILTER_INVALID",
            400
        );
        var q = SalesListQuery(
            actor,
            kind,
            state,
            search,
            rfqId,
            validUntilFrom,
            validUntilBefore,
            effectiveOnly,
            columns
        );
        if (work != null)
        {
            var settled = FilterCompletedOrders(db.Set<SalesDocument>(), "Completed").Select(d => d.Id);
            q = q.Where(d =>
                d.Kind == "Order"
                && (d.BuyerId == actor ? d.CompletedAt == null : !settled.Contains(d.Id))
                && d.State != "Cancelled"
                && d.State != "Declined"
                && d.State != "Superseded"
            );
            if (work == "Commission")
                q = q.Where(d => d.BuyerId != actor && d.CompletedAt != null);
            var candidates = await SalesListOrder(q).Select(d => d.Id).ToArrayAsync(ct);
            var matched = new List<SalesDocumentResponse>();
            var matchedCount = 0;
            page = Math.Max(1, page);
            foreach (var candidate in candidates)
            {
                var doc = await GetAsync(actor, candidate, ct);
                var tasks = doc.Guidance?.Tasks ?? [];
                var hasMyWork = tasks.Any(t => t.CanAct);
                var matches = work switch
                {
                    "Mine" => hasMyWork,
                    "Waiting" => !hasMyWork && tasks.Count > 0,
                    "Commission" => doc.BuyerId != actor
                        && doc.CompletedAt != null
                        && doc.WorkflowStatus?.StartsWith("AwaitingCommission") == true,
                    "DueSoon" => doc.PaymentSchedule?.Installments.Any(i =>
                        i.Outstanding > 0
                        && i.DueOn >= doc.PaymentSchedule.Today
                        && i.DueOn <= doc.PaymentSchedule.Today.AddDays(7)
                    ) == true,
                    "Overdue" => doc.PaymentSchedule?.Overdue > 0,
                    "Issues" => doc.Holds.Any(h => h.Active),
                    _ => false,
                };
                if (!matches)
                    continue;
                if (matchedCount >= (page - 1L) * SalesPageSize && matched.Count < SalesPageSize)
                    matched.Add(doc);
                matchedCount++;
            }
            return new(matched, page, (int)Math.Ceiling((double)matchedCount / SalesPageSize), matchedCount);
        }
        var count = await q.CountAsync(ct);
        page = Math.Max(1, page);
        var totalPages = (int)Math.Ceiling((double)count / SalesPageSize);
        if (page > totalPages)
            return new([], page, totalPages, count);
        var ids = await SalesListOrder(q)
            .Skip((page - 1) * SalesPageSize)
            .Take(SalesPageSize)
            .Select(x => x.Id)
            .ToArrayAsync(ct);
        var result = new List<SalesDocumentResponse>();
        foreach (var id in ids)
            result.Add(await GetAsync(actor, id, ct));
        return new(result, page, totalPages, count);
    }
}
