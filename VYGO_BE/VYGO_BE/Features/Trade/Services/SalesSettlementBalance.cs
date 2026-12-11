using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    public async Task<IReadOnlyList<SalesSettlementOption>> SettlementOptionsAsync(
        Guid actor,
        Guid sourceId,
        string target,
        CancellationToken ct
    )
    {
        var source = await Owned(actor, sourceId, ct);
        Need(target is "Payment" or "Advance" or "Credit" or "Refund" or "Allocate", "FILTER_INVALID", 400);
        var q = Full.Where(x =>
            x.OrganizationId == source.OrganizationId
            && x.BuyerId == source.BuyerId
            && x.Currency == source.Currency
            && (x.State == "Confirmed" || x.State == "Closed")
        );
        var result = new List<SalesSettlementOption>();
        var order = await OrderFor(source, ct);
        if (target == "Credit")
        {
            foreach (var d in await q.Where(x => x.Kind == "Return").OrderBy(x => x.Number).ToArrayAsync(ct))
                if (order != null && (await OrderFor(d, ct))?.Id == order.Id)
                    result.Add(new(d.Id, d.Number, d.Kind, d.Total, d.Total));
        }
        else
        {
            var refund = target == "Refund";
            var cash = target == "Allocate" ? source : null;
            foreach (var d in await q.Where(x => x.Kind == "Invoice").OrderBy(x => x.Number).ToArrayAsync(ct))
            {
                if ((target == "Advance" || cash?.Kind == "Advance") && (await OrderFor(d, ct))?.Id != order?.Id)
                    continue;
                decimal available;
                if (refund)
                {
                    var amount = await db.Set<SalesPaymentAllocation>()
                        .Where(x => x.PaymentId == source.Id && x.InvoiceId == d.Id)
                        .SumAsync(x => x.Amount, ct);
                    var used = await (
                        from a in db.Set<SalesPaymentAllocation>()
                        join p in db.Set<SalesDocument>() on a.PaymentId equals p.Id
                        where
                            p.SourceId == source.Id
                            && p.Kind == "Refund"
                            && p.State != "Cancelled"
                            && a.InvoiceId == d.Id
                        select a.Amount
                    ).SumAsync(ct);
                    available = amount - used;
                    if (available <= 0)
                        continue;
                }
                else
                    available = (await Balance(d, ct)).Outstanding;
                result.Add(new(d.Id, d.Number, d.Kind, d.Total, Math.Max(0, available)));
            }
        }
        return result;
    }

    private async Task<MoneyBalance> Balance(SalesDocument d, CancellationToken ct)
    {
        if (d.Kind == "Invoice")
        {
            var paid = await (
                from a in db.Set<SalesPaymentAllocation>()
                join p in db.Set<SalesDocument>() on a.PaymentId equals p.Id
                where a.InvoiceId == d.Id && (p.State == "Confirmed" || p.State == "Closed")
                select p.Kind == "Refund" ? -a.Amount : a.Amount
            ).SumAsync(ct);
            var credited = await db.Set<SalesDocument>()
                .Where(x => x.SourceId == d.Id && x.Kind == "Credit" && (x.State == "Confirmed" || x.State == "Closed"))
                .SumAsync(x => x.Total, ct);
            return new(paid, credited, Outstanding: Math.Max(0, d.Total - credited - paid));
        }
        if (d.Kind is "Payment" or "Advance")
        {
            var refunds = await db.Set<SalesDocument>()
                .Where(x => x.SourceId == d.Id && x.Kind == "Refund" && (x.State == "Confirmed" || x.State == "Closed"))
                .SumAsync(x => x.PaidAmount, ct);
            var allocated = await db.Set<SalesPaymentAllocation>()
                .Where(x => x.PaymentId == d.Id)
                .SumAsync(x => x.Amount, ct);
            var reversed = await (
                from a in db.Set<SalesPaymentAllocation>()
                join p in db.Set<SalesDocument>() on a.PaymentId equals p.Id
                where p.SourceId == d.Id && p.Kind == "Refund" && (p.State == "Confirmed" || p.State == "Closed")
                select a.Amount
            ).SumAsync(ct);
            return new(Refunded: refunds, Unallocated: Math.Max(0, d.PaidAmount - refunds - allocated + reversed));
        }
        return new();
    }

    private async Task CheckCashSource(SalesDocument d, SalesDocument source, CancellationToken ct)
    {
        Need(d.PaidAmount > 0 && d.DocumentDiscount == 0 && d.Fee == 0, "PAYMENT_AMOUNT_REQUIRED", 400);
        if (d.Kind is "Payment" or "Advance" && source.Kind == "Order")
        {
            Need(source.State is "Accepted" or "Closed" && source.CompletedAt == null, "SOURCE_UNAVAILABLE");
            var balance = await OrderMoney(source, ct, d.Id, true);
            Need(d.PaidAmount <= balance.Outstanding, "PAYMENT_EXCEEDS_BALANCE");
        }
        else if (d.Kind == "Advance")
            Need(false, "SOURCE_MISMATCH", 400);
        else if (d.Kind == "Payment")
        {
            Need(source.Kind == "Invoice", "SOURCE_MISMATCH", 400);
        }
        if (d.Kind == "Refund")
        {
            Need(source.Kind is "Payment" or "Advance" && Posted(source), "SOURCE_UNAVAILABLE");
            var reserved = await db.Set<SalesDocument>()
                .Where(x => x.SourceId == source.Id && x.Id != d.Id && x.Kind == "Refund" && x.State != "Cancelled")
                .SumAsync(x => x.PaidAmount, ct);
            Need(reserved + d.PaidAmount <= source.PaidAmount, "REFUND_EXCEEDS_PAYMENT");
            Need(d.Notes.Length >= 3, "REASON_REQUIRED", 400);
        }
    }
}
