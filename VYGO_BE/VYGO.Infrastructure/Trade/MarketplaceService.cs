using Microsoft.EntityFrameworkCore;
using VYGO.Application.Trade;
using VYGO.Domain.Trade;

namespace VYGO.Infrastructure.Trade;

public sealed partial class SalesService : IMarketplaceService
{
    private async Task RequireMarketplaceAdmin(Guid actor, CancellationToken ct) => Need(await
        (from grant in db.UserRoles join role in db.Roles on grant.RoleId equals role.Id
         where grant.UserId == actor && role.Name == "Admin" select grant.UserId).AnyAsync(ct), "MARKETPLACE_ADMIN_REQUIRED", 403);
    private IQueryable<SalesDocument> MarketplaceOrders => Full.Where(x => x.Kind == "Order" &&
        (x.State == "Accepted" || x.State == "Closed" || x.BuyerPlacedOrder && x.Events.Any(e => e.Action == "PlaceOrder")));
    private static MarketplaceOrderRow MarketplaceRow(SalesDocument d) => new(d.Id, d.OrganizationId, d.BuyerId, d.Number, d.SellerName, d.BuyerName,
        d.Currency, d.Total, d.State, d.Holds.Any(x => x.Active), d.CreatedAt, d.CompletedAt);

    public async Task<MarketplaceOrderPage> OrdersAsync(Guid admin, string? search, string? state, int page, CancellationToken ct)
    {
        await RequireMarketplaceAdmin(admin, ct);
        Need(page is >= 1 and <= 10000 && (search?.Length ?? 0) <= 200 && state is null or "Accepted" or "Closed" or "Completed" or "OnHold" or "AwaitingSeller" or "Approved" or "Declined" or "Cancelled", "FILTER_INVALID", 400);
        var query = MarketplaceOrders;
        if (!string.IsNullOrWhiteSpace(search)) { var value = search.Trim(); query = query.Where(x => x.Number.Contains(value) || x.SellerName.Contains(value) || x.BuyerName.Contains(value)); }
        if (state == "Completed") query = query.Where(x => x.CompletedAt != null);
        else if (state == "OnHold") query = query.Where(x => x.Holds.Any(h => h.Active));
        else if (state != null) query = query.Where(x => x.State == state && x.CompletedAt == null);
        var count = await query.CountAsync(ct);
        var docs = await query.OrderByDescending(x => x.CreatedAt).ThenBy(x => x.Id).Skip((page - 1) * 25).Take(25).ToArrayAsync(ct);
        return new(docs.Select(MarketplaceRow).ToArray(), page, (int)Math.Ceiling(count / 25m), count);
    }
    public async Task<MarketplaceOrderDetail> OrderAsync(Guid admin, Guid id, CancellationToken ct)
    {
        await RequireMarketplaceAdmin(admin, ct);
        var order = await MarketplaceOrders.SingleOrDefaultAsync(x => x.Id == id, ct); Need(order != null, "SALES_NOT_FOUND", 404);
        var documents = await OrderDocuments(order!, ct);
        var invoiceIds = documents.Where(x => x.Kind == "Invoice").Select(x => x.Id).ToArray();
        var cashIds = await db.Set<SalesPaymentAllocation>().Where(x => invoiceIds.Contains(x.InvoiceId)).Select(x => x.PaymentId).Distinct().ToArrayAsync(ct);
        var relatedCash = await Full.Where(x => cashIds.Contains(x.Id) || x.Kind == "Refund" && x.SourceId != null && cashIds.Contains(x.SourceId.Value)).ToArrayAsync(ct);
        var balances = new List<MoneyBalance>();
        foreach (var invoice in documents.Where(x => x.Kind == "Invoice" && Posted(x))) balances.Add(await Balance(invoice, ct));
        var money = await OrderMoney(order!, ct);
        // Admin oversight exposes shared transaction evidence. It grants no counterparty actions or internal quotation access.
        return new(MarketplaceRow(order!), Progress(order!, documents), documents.Concat(relatedCash).DistinctBy(x => x.Id).OrderBy(x => x.CreatedAt)
            .Select(x => new MarketplaceDocumentRow(x.Id, x.Number, x.Kind, x.State, Cash(x) ? x.PaidAmount : x.Total, x.ExternalReference)).ToArray(),
            order!.Events.Where(x => !x.Internal).OrderBy(x => x.CreatedAt).Select(x => new SalesEventResponse(x.ActorId, x.Action, x.Message, x.CreatedAt)).ToArray(),
            documents.Where(x => x.Kind == "Invoice" && Posted(x)).Sum(x => x.Total), balances.Sum(x => x.Credited), money.NetReceived, money.Outstanding,
            await db.Set<SalesCase>().AnyAsync(x => x.OrderId == id && x.State != "Resolved", ct));
    }
}
