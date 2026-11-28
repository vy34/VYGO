using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    public async Task<CommissionOrderPage> CommissionOrdersAsync(
        Guid actor,
        CommissionOrderFilter filters,
        bool admin,
        CancellationToken ct
    )
    {
        if (admin)
            await RequireMarketplaceAdmin(actor, ct);
        else
            Need(await db.SellerProfiles.AnyAsync(x => x.OwnerUserId == actor, ct), "SALES_FORBIDDEN", 403);
        var state = string.IsNullOrWhiteSpace(filters.State) ? null : filters.State;
        var currency = string.IsNullOrWhiteSpace(filters.Currency) ? null : filters.Currency;
        Need(
            filters.Page is >= 1 and <= 10000
                && (filters.Number?.Length ?? 0) <= 200
                && (filters.Buyer?.Length ?? 0) <= 200
                && (filters.Seller?.Length ?? 0) <= 200
                && state is null or "Unpaid" or "PartiallyPaid" or "Pending" or "AwaitingPolicy" or "Settled"
                && currency is null or "VND" or "USD" or "EUR",
            "FILTER_INVALID",
            400
        );

        var orders = db.Set<SalesDocument>()
            .AsNoTracking()
            .Where(o =>
                o.Kind == "Order"
                && o.CompletedAt != null
                && o.State != "Cancelled"
                && o.State != "Declined"
                && o.State != "Superseded"
            );
        if (!admin)
            orders = orders.Where(o => o.OrganizationId == actor);
        if (!string.IsNullOrWhiteSpace(filters.Number))
        {
            var number = filters.Number.Trim();
            orders = orders.Where(o => o.Number.Contains(number));
        }
        if (!string.IsNullOrWhiteSpace(filters.Buyer))
        {
            var buyer = filters.Buyer.Trim();
            orders = orders.Where(o => o.BuyerName.Contains(buyer));
        }
        if (!string.IsNullOrWhiteSpace(filters.Seller))
        {
            var seller = filters.Seller.Trim();
            orders = orders.Where(o => o.SellerName.Contains(seller));
        }
        if (currency != null)
            orders = orders.Where(o => o.Currency == currency);

        // One row per completed order. Only confirmed receipts count as paid;
        // proof submissions remain available through the existing per-order history.
        var ledger =
            from order in orders
            join account in db.Set<MarketplaceCommissionAccount>().AsNoTracking()
                on order.Id equals account.OrderId
                into accounts
            from account in accounts.DefaultIfEmpty()
            let charge = account == null ? (decimal?)null : account.Charge
            let paid = db.Set<MarketplaceCommissionReceipt>()
                .Where(r => r.OrderId == order.Id)
                .Sum(r => (decimal?)r.Amount)
            ?? 0m
            let pending = db.Set<CommissionPayment>().Any(p => p.OrderId == order.Id && p.State == "Pending")
            let outstanding = charge == null ? (decimal?)null
            : charge > paid ? charge - paid
            : 0m
            select new
            {
                OrderId = order.Id,
                OrderNumber = order.Number,
                SellerId = order.OrganizationId,
                order.SellerName,
                order.BuyerName,
                order.Currency,
                CompletedAt = order.CompletedAt!.Value,
                Charge = charge,
                Paid = paid,
                Outstanding = outstanding,
                State = charge == null ? "AwaitingPolicy"
                : pending ? "Pending"
                : outstanding > 0
                    ? paid > 0 ? "PartiallyPaid"
                        : "Unpaid"
                : "Settled",
            };
        if (state != null)
            ledger = ledger.Where(row => row.State == state);
        var count = await ledger.CountAsync(ct);
        const int pageSize = 20;
        var rows = await ledger
            .OrderBy(row =>
                row.State == "Unpaid" || row.State == "PartiallyPaid" ? 0
                : row.State == "Pending" ? 1
                : row.State == "AwaitingPolicy" ? 2
                : 3
            )
            .ThenByDescending(row => row.CompletedAt)
            .ThenBy(row => row.OrderId)
            .Skip((filters.Page - 1) * pageSize)
            .Take(pageSize)
            .Select(row => new CommissionOrderRow(
                row.OrderId,
                row.OrderNumber,
                row.BuyerName,
                row.Currency,
                row.CompletedAt,
                row.Charge,
                row.Paid,
                row.Outstanding,
                row.State
            )
            {
                SellerId = row.SellerId,
                SellerName = row.SellerName,
            })
            .ToArrayAsync(ct);
        return new(rows, filters.Page, (int)Math.Ceiling(count / (double)pageSize), count);
    }
}
