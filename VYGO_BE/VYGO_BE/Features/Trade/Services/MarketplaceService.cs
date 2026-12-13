using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService : IMarketplaceService
{
    private async Task RequireMarketplaceAdmin(Guid actor, CancellationToken ct) =>
        Need(
            await (
                from grant in db.UserRoles
                join role in db.Roles on grant.RoleId equals role.Id
                where grant.UserId == actor && role.Name == "Admin"
                select grant.UserId
            ).AnyAsync(ct),
            "MARKETPLACE_ADMIN_REQUIRED",
            403
        );

    private static IQueryable<SalesDocument> CommittedMarketplaceOrders(IQueryable<SalesDocument> documents) =>
        documents.Where(x =>
            x.Kind == "Order"
            && (
                x.State == "Accepted"
                || x.State == "Closed"
                || x.BuyerPlacedOrder && x.Events.Any(e => e.Action == "PlaceOrder")
            )
        );

    private static MarketplaceOrderRow MarketplaceRow(SalesDocument d) =>
        new(
            d.Id,
            d.OrganizationId,
            d.BuyerId,
            d.Number,
            d.SellerName,
            d.BuyerName,
            d.Currency,
            d.Total,
            d.State,
            d.Holds.Any(x => x.Active),
            d.CreatedAt,
            d.CompletedAt
        );

    private async Task<MarketplaceOrderRow> MarketplaceProgressRow(SalesDocument d, CancellationToken ct)
    {
        var view = await GetAsync(d.OrganizationId, d.Id, ct);
        return MarketplaceRow(d) with
        {
            CompletedAt = view.CompletedAt,
            WorkflowStatus = view.WorkflowStatus,
            CommissionOutstanding = view.CommissionOutstanding,
            ShipmentCancellationNeedsSupport = view.Operations?.ShipmentCancellationSupport?.AwaitingResponse == true,
        };
    }

    public async Task<MarketplaceOrderPage> OrdersAsync(
        Guid admin,
        string? search,
        string? state,
        int page,
        CancellationToken ct,
        MarketplaceOrderColumnFilters? columns = null
    )
    {
        await RequireMarketplaceAdmin(admin, ct);
        Need(
            page is >= 1 and <= 10000
                && (search?.Length ?? 0) <= 200
                && state
                    is null
                        or "PendingConfirmation"
                        or "InProgress"
                        or "Accepted"
                        or "Closed"
                        or "Completed"
                        or "TransactionCompleted"
                        or "AwaitingCommissionPolicy"
                        or "AwaitingCommissionPayment"
                        or "AwaitingCommissionConfirmation"
                        or "OnHold"
                        or "ShipmentCancellationNeedsSupport"
                        or "AwaitingSeller"
                        or "Approved"
                        or "Declined"
                        or "Cancelled",
            "FILTER_INVALID",
            400
        );
        var query = CommittedMarketplaceOrders(db.Set<SalesDocument>().AsNoTracking());
        if (!string.IsNullOrWhiteSpace(search))
        {
            var value = search.Trim();
            query = query.Where(x =>
                x.Number.Contains(value) || x.SellerName.Contains(value) || x.BuyerName.Contains(value)
            );
        }
        var supportQueue = ShipmentCancellationSupportQueue();
        var awaitingSupport = ShipmentCancellationSupportQueue(awaitingVYGO: true);
        var activeOrders = query.Where(x => x.CompletedAt == null && (x.State == "Accepted" || x.State == "Closed"));
        var openCases = db.Set<SalesCase>().Where(c => c.State != "Resolved");
        if (
            state
            is "Completed"
                or "TransactionCompleted"
                or "AwaitingCommissionPolicy"
                or "AwaitingCommissionPayment"
                or "AwaitingCommissionConfirmation"
        )
            query = FilterCompletedOrders(query, state);
        else if (state == "PendingConfirmation")
            query = query.Where(x =>
                x.CompletedAt == null
                && (
                    x.State == "AwaitingSeller"
                    || x.State == "Approved"
                    || x.State == "Draft"
                    || x.State == "PendingApproval"
                    || x.State == "ChangesRequested"
                )
            );
        else if (state == "InProgress")
            query = activeOrders.Where(x => !x.Holds.Any(h => h.Active) && !openCases.Any(c => c.OrderId == x.Id));
        else if (state == "OnHold")
            query = activeOrders.Where(x => x.Holds.Any(h => h.Active) || openCases.Any(c => c.OrderId == x.Id));
        else if (state == "ShipmentCancellationNeedsSupport")
            query = query.Where(x => supportQueue.Contains(x.Id));
        else if (state != null)
            query = query.Where(x => x.State == state && x.CompletedAt == null);
        if (columns is not null)
        {
            Need(
                new[] { columns.Number, columns.Seller, columns.Buyer }.All(value =>
                    value is null || value.Length <= 200
                ),
                "FILTER_INVALID",
                400
            );
            if (!string.IsNullOrWhiteSpace(columns.Number))
            {
                var term = columns.Number.Trim();
                query = query.Where(x => x.Number.Contains(term));
            }
            if (!string.IsNullOrWhiteSpace(columns.Seller))
            {
                var term = columns.Seller.Trim();
                query = query.Where(x => x.SellerName.Contains(term));
            }
            if (!string.IsNullOrWhiteSpace(columns.Buyer))
            {
                var term = columns.Buyer.Trim();
                query = query.Where(x => x.BuyerName.Contains(term));
            }
        }
        var count = await query.CountAsync(ct);
        var pageQuery = query.OrderByDescending(x => x.CreatedAt).ThenBy(x => x.Id).Skip((page - 1) * 25).Take(25);
        var summaries = await (
            from order in pageQuery
            let active = order.State == "Accepted" || order.State == "Closed"
            let completedForSeller = order.CompletedAt != null && order.OrganizationId != order.BuyerId
            select new
            {
                Row = new MarketplaceOrderRow(
                    order.Id,
                    order.OrganizationId,
                    order.BuyerId,
                    order.Number,
                    order.SellerName,
                    order.BuyerName,
                    order.Currency,
                    order.Total,
                    order.State,
                    order.Holds.Any(h => h.Active),
                    order.CreatedAt,
                    order.CompletedAt
                ),
                Active = active,
                OpenCase = active && order.CompletedAt == null && openCases.Any(c => c.OrderId == order.Id),
                NeedsShipmentSupport = awaitingSupport.Contains(order.Id),
                CancelledForOverdue = order.State == "Cancelled"
                    && order.Events.Any(e => e.Action == "PaymentOverdueCancelled"),
                CommissionCharge = completedForSeller
                    ? db.Set<MarketplaceCommissionAccount>()
                        .Where(a => a.OrderId == order.Id)
                        .Select(a => (decimal?)a.Charge)
                        .SingleOrDefault()
                    : null,
                CommissionPaid = completedForSeller
                    ? db.Set<MarketplaceCommissionReceipt>().Where(r => r.OrderId == order.Id).Sum(r => r.Amount)
                    : 0,
                CommissionPending = completedForSeller
                    && db.Set<CommissionPayment>().Any(p => p.OrderId == order.Id && p.State == "Pending"),
            }
        ).ToArrayAsync(ct);

        // Only statuses that depend on fulfillment or payments need the underlying order documents.
        var detailIds = summaries
            .Where(x => x.CancelledForOverdue || x.Active && x.Row.CompletedAt == null && !x.Row.OnHold && !x.OpenCase)
            .Select(x => x.Row.Id)
            .ToArray();
        var orders =
            detailIds.Length == 0
                ? []
                : await db.Set<SalesDocument>()
                    .AsNoTracking()
                    .Where(x => detailIds.Contains(x.Id))
                    .Include(x => x.Lines)
                    .Include(x => x.Events)
                    .AsSplitQuery()
                    .ToArrayAsync(ct);
        var documentsByOrder = await RegisterOrderDocuments(orders, ct);
        var rows = new List<MarketplaceOrderRow>(summaries.Length);
        foreach (var summary in summaries)
        {
            var row = summary.Row;
            var outstanding = Math.Max(0, (summary.CommissionCharge ?? 0) - summary.CommissionPaid);
            var status = row.State;
            if (row.CompletedAt != null)
                status =
                    row.SellerId == row.BuyerId
                        ? "TransactionCompleted"
                        : CompletedOrderStatus(
                            outstanding,
                            summary.CommissionPending,
                            summary.CommissionCharge == null
                        );
            else if (summary.Active && (row.OnHold || summary.OpenCase))
                status = "OnHold";

            if (documentsByOrder.TryGetValue(row.Id, out var documents))
            {
                var order = documents[0];
                var money = await OrderMoney(order, ct, documents: documents);
                if (
                    summary.CancelledForOverdue
                    && money.NetReceived > 0
                    && (row.CompletedAt == null || row.SellerId != row.BuyerId)
                )
                    status = "CancelledAwaitingSettlement";
                else if (summary.Active)
                    status = ActiveOrderWorkflowStatus(order, money, documents);
            }
            rows.Add(
                row with
                {
                    WorkflowStatus = status,
                    CommissionOutstanding = outstanding,
                    ShipmentCancellationNeedsSupport = summary.NeedsShipmentSupport,
                }
            );
        }

        return new(rows, page, (int)Math.Ceiling(count / 25m), count);
    }

    public async Task<MarketplaceOrderDetail> OrderAsync(Guid admin, Guid id, CancellationToken ct)
    {
        await RequireMarketplaceAdmin(admin, ct);
        var order = await CommittedMarketplaceOrders(Full).SingleOrDefaultAsync(x => x.Id == id, ct);
        Need(order != null, "SALES_NOT_FOUND", 404);
        var documents = await OrderDocuments(order!, ct);
        var invoiceIds = documents.Where(x => x.Kind == "Invoice").Select(x => x.Id).ToArray();
        var cashIds = await db.Set<SalesPaymentAllocation>()
            .Where(x => invoiceIds.Contains(x.InvoiceId))
            .Select(x => x.PaymentId)
            .Distinct()
            .ToArrayAsync(ct);
        var relatedCash = await Full.Where(x =>
                cashIds.Contains(x.Id) || x.Kind == "Refund" && x.SourceId != null && cashIds.Contains(x.SourceId.Value)
            )
            .ToArrayAsync(ct);
        var balances = new List<MoneyBalance>();
        foreach (var invoice in documents.Where(x => x.Kind == "Invoice" && Posted(x)))
            balances.Add(await Balance(invoice, ct));
        var money = await OrderMoney(order!, ct);
        // Admin oversight exposes shared transaction evidence. It grants no counterparty actions or internal quotation access.
        return new(
            await MarketplaceProgressRow(order!, ct),
            Progress(order!, documents),
            documents
                .Concat(relatedCash)
                .DistinctBy(x => x.Id)
                .OrderBy(x => x.CreatedAt)
                .Select(x => new MarketplaceDocumentRow(
                    x.Id,
                    x.Number,
                    x.Kind,
                    x.State,
                    Cash(x) ? x.PaidAmount : x.Total,
                    x.ExternalReference
                ))
                .ToArray(),
            order!
                .Events.Where(x => !x.Internal)
                .OrderBy(x => x.CreatedAt)
                .Select(x => new SalesEventResponse(x.ActorId, x.Action, x.Message, x.CreatedAt) { Id = x.Id })
                .ToArray(),
            documents.Where(x => x.Kind == "Invoice" && Posted(x)).Sum(x => x.Total),
            balances.Sum(x => x.Credited),
            money.NetReceived,
            money.Outstanding,
            await db.Set<SalesCase>().AnyAsync(x => x.OrderId == id && x.State != "Resolved", ct)
        )
        {
            ShipmentCancellationSupport = ShipmentCancellationSupport(order!),
            Terms = new(
                order!.RequestedDeliveryOn ?? order.QuotedDeliveryOn ?? order.NeededOn,
                order.Destination,
                order.DeliveryMethod,
                order.Incoterm,
                order.IncotermPlace,
                order.PaymentTerms,
                order.Notes,
                order.Lines.Sum(x => x.Net),
                order.Lines.Sum(x => x.Tax),
                order.Fee,
                order.DocumentDiscount
            ),
            LinePrices = order
                .Lines.Select(x => new MarketplaceLinePrice(x.Id, x.UnitPrice, x.TaxRate, x.Total))
                .ToArray(),
        };
    }
}
