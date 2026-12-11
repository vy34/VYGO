using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private async Task SetAllocations(SalesDocument d, SalesAllocationInput[] input, CancellationToken ct)
    {
        Need(Cash(d) || input.Length == 0, "ALLOCATION_INVALID", 400);
        if (!Cash(d))
            return;
        var old = await db.Set<SalesPaymentAllocation>().Where(x => x.PaymentId == d.Id).ToArrayAsync(ct);
        db.RemoveRange(old);
        if (
            input.Length == 0
            && d.Kind == "Payment"
            && await db.Set<SalesDocument>().AnyAsync(x => x.Id == d.SourceId && x.Kind == "Invoice", ct)
        )
            input = [new() { InvoiceId = d.SourceId!.Value, Amount = d.PaidAmount }];
        if (input.Length == 0 && d.Kind == "Refund" && d.SourceId is Guid cashId)
        {
            var sourceCash = await db.Set<SalesDocument>().SingleAsync(x => x.Id == cashId, ct);
            if (
                sourceCash.Kind == "Advance"
                || await db.Set<SalesDocument>().AnyAsync(x => x.Id == sourceCash.SourceId && x.Kind == "Order", ct)
            )
            {
                var originals = await db.Set<SalesPaymentAllocation>()
                    .Where(x => x.PaymentId == cashId)
                    .ToArrayAsync(ct);
                var remaining = d.PaidAmount;
                var reversals = new List<SalesAllocationInput>();
                foreach (var a in originals)
                {
                    var reversed = await (
                        from r in db.Set<SalesPaymentAllocation>()
                        join p in db.Set<SalesDocument>() on r.PaymentId equals p.Id
                        where
                            p.SourceId == cashId
                            && p.Id != d.Id
                            && p.Kind == "Refund"
                            && p.State != "Cancelled"
                            && r.InvoiceId == a.InvoiceId
                        select r.Amount
                    ).SumAsync(ct);
                    var take = Math.Min(remaining, Math.Max(0, a.Amount - reversed));
                    if (take > 0)
                        reversals.Add(new() { InvoiceId = a.InvoiceId, Amount = take });
                    remaining -= take;
                }
                input = reversals.ToArray();
            }
        }
        Need(
            input.Length <= 100 && input.Select(x => x.InvoiceId).Distinct().Count() == input.Length,
            "ALLOCATION_INVALID",
            400
        );
        foreach (var a in input)
            db.Add(
                new SalesPaymentAllocation
                {
                    PaymentId = d.Id,
                    InvoiceId = a.InvoiceId,
                    Amount = a.Amount,
                }
            );
        await ValidateAllocations(d, ct);
    }

    // Include unsaved allocation changes; Save and Confirm share the same validation under the workflow lock.
    private async Task<SalesPaymentAllocation[]> CurrentAllocations(Guid id, CancellationToken ct)
    {
        var rows = await db.Set<SalesPaymentAllocation>().Where(x => x.PaymentId == id).ToArrayAsync(ct);
        return rows.Concat(
                db.ChangeTracker.Entries<SalesPaymentAllocation>()
                    .Where(x => x.State == EntityState.Added && x.Entity.PaymentId == id)
                    .Select(x => x.Entity)
            )
            .Where(x => db.Entry(x).State != EntityState.Deleted)
            .DistinctBy(x => x.Id)
            .ToArray();
    }

    private async Task ValidateAllocations(SalesDocument d, CancellationToken ct)
    {
        var rows = await CurrentAllocations(d.Id, ct);
        var amount = rows.Sum(x => x.Amount);
        var direct = await db.Set<SalesDocument>().AnyAsync(x => x.Id == d.SourceId && x.Kind == "Order", ct);
        Need(
            amount <= d.PaidAmount && (d.Kind != "Payment" || direct || amount == d.PaidAmount),
            "ALLOCATION_EXCEEDS_PAYMENT"
        );
        Need(
            rows.All(x => x.Amount > 0 && Math.Round(x.Amount, d.Currency == "VND" ? 0 : 2) == x.Amount),
            "CURRENCY_PRECISION_INVALID",
            400
        );
        foreach (var a in rows)
        {
            var invoice = await db.Set<SalesDocument>().SingleOrDefaultAsync(x => x.Id == a.InvoiceId, ct);
            Need(
                invoice is not null
                    && invoice.Kind == "Invoice"
                    && Posted(invoice)
                    && invoice.OrganizationId == d.OrganizationId
                    && invoice.BuyerId == d.BuyerId
                    && invoice.Currency == d.Currency,
                "ALLOCATION_INVOICE_INVALID",
                400
            );
            if (d.Kind == "Advance" || d.Kind == "Payment" && direct)
                Need((await OrderFor(invoice!, ct))?.Id == d.SourceId, "ALLOCATION_ORDER_MISMATCH", 400);
            if (d.Kind == "Refund")
            {
                var origin = await db.Set<SalesPaymentAllocation>()
                    .Where(x => x.PaymentId == d.SourceId && x.InvoiceId == a.InvoiceId)
                    .SumAsync(x => x.Amount, ct);
                var reversed = await (
                    from x in db.Set<SalesPaymentAllocation>()
                    join p in db.Set<SalesDocument>() on x.PaymentId equals p.Id
                    where
                        p.SourceId == d.SourceId
                        && p.Id != d.Id
                        && p.Kind == "Refund"
                        && p.State != "Cancelled"
                        && x.InvoiceId == a.InvoiceId
                    select x.Amount
                ).SumAsync(ct);
                Need(a.Amount + reversed <= origin, "REFUND_ALLOCATION_EXCEEDED");
            }
            else
            {
                var reserved = await (
                    from x in db.Set<SalesPaymentAllocation>()
                    join p in db.Set<SalesDocument>() on x.PaymentId equals p.Id
                    where
                        x.InvoiceId == a.InvoiceId
                        && p.Id != d.Id
                        && p.State != "Cancelled"
                        && (p.Kind != "Refund" || p.State == "Confirmed" || p.State == "Closed")
                    select p.Kind == "Refund" ? -x.Amount : x.Amount
                ).SumAsync(ct);
                var credits = await db.Set<SalesDocument>()
                    .Where(x => x.Kind == "Credit" && x.SourceId == a.InvoiceId && x.State != "Cancelled")
                    .SumAsync(x => x.Total, ct);
                Need(reserved + a.Amount <= invoice!.Total - credits, "PAYMENT_EXCEEDS_BALANCE");
            }
        }
        if (d.Kind == "Payment" && !direct)
        {
            var byOrder = new Dictionary<Guid, (SalesDocument Order, decimal Amount)>();
            foreach (var a in rows)
            {
                var invoice = await Full.SingleAsync(x => x.Id == a.InvoiceId, ct);
                var order = await OrderFor(invoice, ct);
                if (order != null)
                    byOrder[order.Id] = (
                        order,
                        (byOrder.TryGetValue(order.Id, out var prior) ? prior.Amount : 0) + a.Amount
                    );
            }
            foreach (var part in byOrder.Values)
                Need(
                    part.Amount <= (await OrderMoney(part.Order, ct, d.Id, true)).Outstanding,
                    "PAYMENT_EXCEEDS_BALANCE"
                );
        }
        if (d.Kind == "Refund")
        {
            var source = await db.Set<SalesDocument>().SingleAsync(x => x.Id == d.SourceId, ct);
            var originalAllocated = await db.Set<SalesPaymentAllocation>()
                .Where(x => x.PaymentId == source.Id)
                .SumAsync(x => x.Amount, ct);
            var otherRefunds = await db.Set<SalesDocument>()
                .Where(x => x.Kind == "Refund" && x.SourceId == source.Id && x.Id != d.Id && x.State != "Cancelled")
                .ToArrayAsync(ct);
            var refundIds = otherRefunds.Select(x => x.Id).ToArray();
            var allocatedRefunds = await db.Set<SalesPaymentAllocation>()
                .Where(x => refundIds.Contains(x.PaymentId))
                .SumAsync(x => x.Amount, ct);
            Need(
                d.PaidAmount - amount + otherRefunds.Sum(x => x.PaidAmount) - allocatedRefunds
                    <= source.PaidAmount - originalAllocated,
                "REFUND_ALLOCATION_REQUIRED"
            );
        }
    }

    public async Task<SalesDocumentResponse> AllocateAsync(
        Guid actor,
        Guid id,
        AllocateSalesRequest r,
        CancellationToken ct
    )
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { id, allocate = r };
        var replay = await Replay(actor, r.RequestKey, payload, ct);
        if (replay != null)
            return await GetAsync(actor, replay.Value, ct);
        var d = await Owned(actor, id, ct);
        Need(r.ExpectedVersion == Convert.ToBase64String(d.RowVersion), "REQUEST_CHANGED");
        Need((await Actions(d, actor, ct)).Contains("Allocate"), "SALES_ACTION_FORBIDDEN", 403);
        Need(
            r.Allocations.Length is > 0 and <= 100
                && r.Allocations.Select(x => x.InvoiceId).Distinct().Count() == r.Allocations.Length,
            "ALLOCATION_INVALID",
            400
        );
        var before = await CurrentAllocations(d.Id, ct);
        foreach (var a in r.Allocations)
        {
            var existing = before.SingleOrDefault(x => x.InvoiceId == a.InvoiceId);
            Need(a.Amount > 0, "ALLOCATION_INVALID", 400);
            if (existing != null)
                existing.Amount += a.Amount;
            else
                db.Add(
                    new SalesPaymentAllocation
                    {
                        PaymentId = d.Id,
                        InvoiceId = a.InvoiceId,
                        Amount = a.Amount,
                    }
                );
        }
        // Refunded funds cannot be allocated a second time. Reversed allocations remain immutable.
        var refunds = await db.Set<SalesDocument>()
            .Where(x => x.SourceId == d.Id && x.Kind == "Refund" && x.State != "Cancelled")
            .SumAsync(x => x.PaidAmount, ct);
        var reversed = await (
            from a in db.Set<SalesPaymentAllocation>()
            join p in db.Set<SalesDocument>() on a.PaymentId equals p.Id
            where p.SourceId == d.Id && p.Kind == "Refund" && p.State != "Cancelled"
            select a.Amount
        ).SumAsync(ct);
        Need(
            (await CurrentAllocations(d.Id, ct)).Sum(x => x.Amount) + refunds - reversed <= d.PaidAmount,
            "ALLOCATION_EXCEEDS_PAYMENT"
        );
        await ValidateAllocations(d, ct);
        Event(
            d,
            actor,
            "Allocate",
            string.Join(", ", r.Allocations.Select(x => $"{x.InvoiceId}: {x.Amount} {d.Currency}"))
        );
        Remember(actor, r.RequestKey, payload, d.Id);
        await db.SaveChangesAsync(ct);
        await SyncCommissions(d, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(actor, id, ct);
    }
}
