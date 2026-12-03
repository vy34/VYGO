using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    public async Task<SalesRegisterPage> RegisterAsync(
        Guid actor,
        string kind,
        string? state,
        string? search,
        int page,
        CancellationToken ct,
        DateTimeOffset? validUntilFrom,
        DateTimeOffset? validUntilBefore,
        SalesColumnFilters columns,
        string? work
    )
    {
        Need(kind is "Order" or "Contract" or "Quotation", "FILTER_INVALID", 400);
        if (work is not null)
        {
            // Work filters depend on the full order guidance, even for orders outside the requested page.
            var filtered = await ListAsync(
                actor,
                kind,
                state,
                search,
                page,
                ct,
                validUntilFrom: validUntilFrom,
                validUntilBefore: validUntilBefore,
                columns: columns,
                work: work
            );
            return new(
                filtered.Items.Select(RegisterRow).ToArray(),
                filtered.Page,
                filtered.TotalPages,
                filtered.TotalCount
            );
        }

        var query = SalesListQuery(actor, kind, state, search, null, validUntilFrom, validUntilBefore, false, columns)
            .AsNoTracking();
        var count = await query.CountAsync(ct);
        page = Math.Max(1, page);
        var totalPages = (int)Math.Ceiling((double)count / SalesPageSize);
        if (page > totalPages)
            return new([], page, totalPages, count);

        var pageQuery = SalesListOrder(query)
            .Skip((page - 1) * SalesPageSize)
            .Take(SalesPageSize)
            .Include(d => d.Events)
            .Include(d => d.Holds.Where(h => h.Active))
            .AsSplitQuery();
        if (kind == "Order")
            pageQuery = pageQuery.Include(d => d.Lines);
        var documents = await pageQuery.ToArrayAsync(ct);

        var buyers = documents.Select(d => d.BuyerId).Distinct().ToArray();
        var profiles = await db
            .OnboardingRecords.AsNoTracking()
            .Where(x => x.Role == "Buyer" && buyers.Contains(x.OwnerId))
            .ToDictionaryAsync(x => x.OwnerId, x => x.DraftJson, ct);
        var organizations = documents.Select(d => d.OrganizationId).Where(id => id != actor).Distinct().ToArray();
        var team =
            organizations.Length == 0
                ? []
                : await db.Set<SalesTeamMember>()
                    .Where(x => x.UserId == actor && x.Active && x.Accepted && organizations.Contains(x.OrganizationId))
                    .Select(x => x.OrganizationId)
                    .ToArrayAsync(ct);
        var orders = documents.Where(NeedsRegisterOrderDetails).ToArray();
        var orderDocuments = await RegisterOrderDocuments(orders, ct);
        var rows = new List<SalesRegisterRow>(documents.Length);
        foreach (var document in documents)
        {
            var (buyer, seller) = await PartySnapshots(document, ct);
            var isBuyer = document.BuyerId == actor;
            var internalUser = document.OrganizationId == actor || team.Contains(document.OrganizationId);
            var canEdit = CanEditDraft(document, isBuyer, internalUser) || internalUser && ChangesRequested(document);
            var (workflow, commission, schedule, deliveryTiming) =
                document.Kind == "Order"
                    ? await RegisterOrderStatus(document, isBuyer, orderDocuments.GetValueOrDefault(document.Id), ct)
                    : (null, 0m, null, null);
            rows.Add(
                new(
                    document.Id,
                    document.Kind,
                    document.Number,
                    document.State,
                    BuyerBusinessNameFromProfile(profiles.GetValueOrDefault(document.BuyerId), buyer),
                    seller,
                    document.Destination,
                    document.Currency,
                    document.Total,
                    document.CreatedAt,
                    document.ValidUntil,
                    document.EffectiveFrom,
                    document.EffectiveUntil,
                    isBuyer,
                    canEdit,
                    document.Holds.Any(h => h.Active),
                    document.CompletedAt,
                    workflow,
                    commission,
                    schedule
                )
                {
                    DeliveryTiming = deliveryTiming,
                }
            );
        }
        return new(rows, page, totalPages, count);
    }

    private static SalesRegisterRow RegisterRow(SalesDocumentResponse doc) =>
        new(
            doc.Id,
            doc.Kind,
            doc.Number,
            doc.State,
            doc.BuyerName,
            doc.SellerName,
            doc.Destination,
            doc.Currency,
            doc.Total,
            doc.CreatedAt,
            doc.ValidUntil,
            doc.EffectiveFrom,
            doc.EffectiveUntil,
            doc.IsBuyer,
            doc.AllowedActions.Contains("Edit"),
            doc.Holds.Any(h => h.Active),
            doc.CompletedAt,
            doc.WorkflowStatus,
            doc.CommissionOutstanding,
            RegisterPayment(doc.PaymentSchedule)
        )
        {
            DeliveryTiming = doc.Operations?.DeliveryTiming,
        };

    private static SalesRegisterPayment? RegisterPayment(PaymentScheduleResponse? schedule) =>
        schedule?.Active == true ? new(schedule.Terms != null, schedule.Overdue, schedule.NextDueOn) : null;

    private static bool NeedsRegisterOrderDetails(SalesDocument d) =>
        d.Kind == "Order"
        && (
            CancelledForOverduePayment(d)
            || d.State is "Accepted" or "Closed" && (d.CompletedAt == null || d.PaymentScheduleJson.Length > 0)
        );

    private async Task<(
        string? Workflow,
        decimal Commission,
        SalesRegisterPayment? Payment,
        OrderDeliveryTimingResponse? DeliveryTiming
    )> RegisterOrderStatus(SalesDocument order, bool isBuyer, SalesDocument[]? documents, CancellationToken ct)
    {
        var money = documents is null ? null : await OrderMoney(order, ct, documents: documents);
        var active = order.State is "Accepted" or "Closed";
        var progress = active && documents != null ? Progress(order, documents) : null;
        var schedule =
            progress != null ? PaymentScheduleCalculator.Calculate(order, documents!, progress, money!, Now) : null;
        var payment = active ? RegisterPayment(schedule) ?? new SalesRegisterPayment(false, 0, null) : null;
        var deliveryTiming =
            schedule != null
                ? DeliveryTiming(order, progress!, schedule, PendingShipmentCancellation(order))
                : PendingDeliveryTiming(order);
        if (isBuyer && order.CompletedAt != null)
            return ("TransactionCompleted", 0, payment, deliveryTiming);

        var commission = order.CompletedAt != null ? await CompletionCommission(order, ct) : default;
        var workflow =
            CancelledForOverduePayment(order) && money?.NetReceived > 0 ? "CancelledAwaitingSettlement"
            : order.CompletedAt != null
                ? CompletedOrderStatus(commission.Outstanding, commission.Pending, commission.MissingPolicy)
            : active ? await OrderWorkflowStatus(order, money!, documents!, ct)
            : order.State;
        return (workflow, commission.Outstanding, payment, deliveryTiming);
    }

    private async Task<Dictionary<Guid, SalesDocument[]>> RegisterOrderDocuments(
        SalesDocument[] orders,
        CancellationToken ct
    )
    {
        // Load each level for the whole page. Keep the full order workflow's depth and cancellation rules.
        var seen = orders.Select(o => o.Id).ToHashSet();
        var sources = seen.ToArray();
        var linked = new List<SalesDocument>();
        for (var depth = 0; depth < 12 && sources.Length > 0; depth++)
        {
            var level = await db.Set<SalesDocument>()
                .AsNoTracking()
                .Where(d => d.SourceId != null && sources.Contains(d.SourceId.Value) && d.State != "Cancelled")
                .Include(d => d.Lines)
                .Include(d => d.Events)
                .AsSplitQuery()
                .ToArrayAsync(ct);
            linked.AddRange(level);
            sources = level.Where(d => seen.Add(d.Id)).Select(d => d.Id).ToArray();
        }

        var bySource = linked.ToLookup(d => d.SourceId!.Value);
        var result = new Dictionary<Guid, SalesDocument[]>(orders.Length);
        foreach (var order in orders)
        {
            var tree = new List<SalesDocument> { order };
            var ids = new HashSet<Guid> { order.Id };
            var start = 0;
            for (var depth = 0; depth < 12 && start < tree.Count; depth++)
            {
                var end = tree.Count;
                for (var i = start; i < end; i++)
                    tree.AddRange(bySource[tree[i].Id].Where(d => ids.Add(d.Id)));
                start = end;
            }
            result.Add(order.Id, tree.ToArray());
        }
        return result;
    }
}
