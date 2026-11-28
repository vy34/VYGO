using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    public async Task<MarketplaceRevenueResponse> RevenueAsync(
        Guid admin,
        DateTimeOffset from,
        DateTimeOffset before,
        CancellationToken ct
    )
    {
        await RequireMarketplaceAdmin(admin, ct);
        Need(from < before && before - from <= TimeSpan.FromDays(366), "FILTER_INVALID", 400);
        // The receipt ledger includes both manually recorded fees and confirmed seller transfers.
        // Transfer submissions must never be added again to the confirmed receipt amounts.
        var ledger =
            from receipt in db.Set<MarketplaceCommissionReceipt>().AsNoTracking()
            join order in db.Set<SalesDocument>() on receipt.OrderId equals order.Id
            select new
            {
                order.Currency,
                receipt.Amount,
                receipt.CreatedAt,
            };
        var received = await ledger
            .GroupBy(x => x.Currency)
            .Select(g => new { Currency = g.Key, Amount = g.Sum(x => x.Amount) })
            .ToArrayAsync(ct);
        var accounts = await (
            from account in db.Set<MarketplaceCommissionAccount>().AsNoTracking()
            join order in db.Set<SalesDocument>() on account.OrderId equals order.Id
            select new
            {
                order.Currency,
                Charge = order.CompletedAt == null ? 0 : account.Charge,
                Paid = db.Set<MarketplaceCommissionReceipt>()
                    .Where(r => r.OrderId == order.Id)
                    .Sum(r => (decimal?)r.Amount)
                ?? 0,
            }
        ).ToArrayAsync(ct);
        var pending = await (
            from payment in db.Set<CommissionPayment>().AsNoTracking()
            where payment.State == "Pending"
            group payment by payment.Currency into g
            select new { Currency = g.Key, Amount = g.Sum(x => x.Amount) }
        ).ToArrayAsync(ct);
        var currencies = received
            .Select(x => x.Currency)
            .Concat(accounts.Select(x => x.Currency))
            .Concat(pending.Select(x => x.Currency))
            .Distinct()
            .OrderBy(x => x)
            .Select(currency => new MarketplaceRevenueCurrency(
                currency,
                received.Where(x => x.Currency == currency).Sum(x => x.Amount),
                accounts.Where(x => x.Currency == currency).Sum(x => x.Charge),
                accounts.Where(x => x.Currency == currency).Sum(x => Math.Max(0, x.Charge - x.Paid)),
                accounts.Where(x => x.Currency == currency).Sum(x => Math.Max(0, x.Paid - x.Charge)),
                pending.Where(x => x.Currency == currency).Sum(x => x.Amount)
            ))
            .ToArray();
        var receipts = await ledger
            .Where(x => x.CreatedAt >= from && x.CreatedAt < before)
            .OrderBy(x => x.CreatedAt)
            .Select(x => new MarketplaceRevenueReceipt(x.Currency, x.Amount, x.CreatedAt))
            .ToArrayAsync(ct);
        return new(currencies, receipts);
    }
}
