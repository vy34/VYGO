using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private static bool Posted(SalesDocument d) => d.State is "Confirmed" or "Closed";

    private sealed record MoneyBalance(
        decimal Paid = 0,
        decimal Credited = 0,
        decimal Refunded = 0,
        decimal Outstanding = 0,
        decimal Unallocated = 0
    );

    private async Task CheckExternalReference(SalesDocument d, CancellationToken ct)
    {
        if (d.Kind is "Receipt" or "Inspection" or "Delivery" or "Return")
            return;
        if (
            d.Kind == "Payment"
            && (string.IsNullOrWhiteSpace(d.ExternalReference) || string.IsNullOrWhiteSpace(d.Issuer))
        )
            return;
        if (d.Kind is "Payment" or "Advance")
        {
            var referenceId = d.ExternalReference;
            Need(
                !await (
                    from t in db.Set<VYGO.Api.Features.Banking.Models.BankTransaction>()
                    join r in db.Set<VYGO.Api.Features.Banking.Models.BankPaymentRequest>()
                        on t.PaymentRequestId equals r.Id
                    where
                        r.Purpose == "Order"
                        && r.SellerId == d.OrganizationId
                        && t.TransactionId == referenceId
                        && t.AllocatedAmount > 0
                    select t.Id
                ).AnyAsync(ct),
                "BANK_TRANSACTION_ALREADY_ALLOCATED"
            );
        }
        var cashIn = d.Kind is "Payment" or "Advance";
        var issuer = d.Issuer.ToUpperInvariant();
        var reference = d.ExternalReference.ToUpperInvariant();
        Need(
            !await db.Set<SalesDocument>()
                .AnyAsync(
                    x =>
                        x.Id != d.Id
                        && x.OrganizationId == d.OrganizationId
                        && (cashIn ? x.Kind == "Payment" || x.Kind == "Advance" : x.Kind == d.Kind)
                        && (x.State == "Confirmed" || x.State == "Closed")
                        && x.Issuer.ToUpper() == issuer
                        && x.ExternalReference.ToUpper() == reference,
                    ct
                ),
            "EXTERNAL_REFERENCE_ALREADY_RECORDED"
        );
    }

    public async Task<IReadOnlyList<SalesSourceLineOption>> SourceLinesAsync(
        Guid actor,
        Guid sourceId,
        string target,
        CancellationToken ct
    )
    {
        var source = await Owned(actor, sourceId, ct);
        Need(
            Kinds.Contains(target) && (await Actions(source, actor, ct)).Contains("Create:" + target),
            "SOURCE_UNAVAILABLE"
        );
        if (source.Kind == "Quotation" && target == "Order" && !source.LimitOrderQuantity)
            return source
                .Lines.OrderBy(x => x.Position)
                .Select(l => new SalesSourceLineOption(l.Id, l.Quantity))
                .ToArray();
        var sourceLineIds = source.Lines.Select(l => l.Id).ToArray();
        var used = await (
            from l in db.Set<SalesLine>()
            join d in ReservedDocuments on l.DocumentId equals d.Id
            where
                d.Kind == target
                && (
                    source.Kind == "Quotation"
                        ? l.SourceLineId.HasValue && sourceLineIds.Contains(l.SourceLineId.Value)
                        : d.SourceId == sourceId
                )
            select new { l.SourceLineId, l.Quantity }
        ).ToArrayAsync(ct);
        var replacements =
            source.Kind == "Order" && target == "Delivery"
                ? Progress(source, await OrderDocuments(source, ct))
                    .ToDictionary(p => p.LineId, p => p.ReplacementReturned)
                : [];
        return source
            .Lines.OrderBy(x => x.Position)
            .Select(l => new SalesSourceLineOption(
                l.Id,
                Math.Max(
                    0,
                    l.Quantity
                        + replacements.GetValueOrDefault(l.Id)
                        - (target == "Inspection" ? l.AcceptedQuantity + l.RejectedQuantity : 0)
                        - used.Where(x => x.SourceLineId == l.Id).Sum(x => x.Quantity)
                )
            ))
            .ToArray();
    }

    private async Task ApplySourceAmounts(
        SalesDocument d,
        SalesDocument source,
        CancellationToken ct,
        bool force = false
    )
    {
        if (Commercial(d) && !force || Cash(d))
            return;
        d.Market = source.Market;
        decimal Round(decimal n) => Math.Round(n, d.Currency == "VND" ? 0 : 2, MidpointRounding.AwayFromZero);
        var prior =
            source.Kind == "Quotation" && d.Kind == "Order"
                ? []
                : await Full.Where(x =>
                        x.SourceId == source.Id
                        && x.Kind == d.Kind
                        && x.Id != d.Id
                        && x.State != "Cancelled"
                        && x.State != "Declined"
                        && (
                            !x.BuyerPlacedOrder
                            || x.State == "AwaitingSeller"
                            || x.Events.Any(e => e.Action == "PlaceOrder")
                        )
                    )
                    .ToArrayAsync(ct);
        var replacements =
            source.Kind == "Order" && d.Kind == "Delivery"
                ? (await OrderDocuments(source, ct))
                    .Where(r => r.Kind == "Return" && Posted(r) && ReturnTreatment(r) == "Replacement")
                    .ToArray()
                : [];
        var replacementLines = new List<(Guid? Root, SalesLine Line)>();
        foreach (var line in replacements.SelectMany(r => r.Lines))
            replacementLines.Add((await OrderLineFor(line, ct), line));
        decimal Returned(Guid line, Func<SalesLine, decimal> value) =>
            replacementLines.Where(r => r.Root == line).Sum(r => value(r.Line));
        foreach (var line in d.Lines)
        {
            var original = source.Lines.SingleOrDefault(x => x.Id == line.SourceLineId);
            Need(original != null, "SOURCE_LINE_MISMATCH", 400);
            var used = prior.SelectMany(x => x.Lines).Where(x => x.SourceLineId == original!.Id).ToArray();
            var final =
                used.Sum(x => x.Quantity) + line.Quantity
                == original!.Quantity + Returned(original.Id, l => l.Quantity);
            line.Net = final
                ? original.Net - used.Sum(x => x.Net) + Returned(original.Id, l => l.Net)
                : Round(original.Net * line.Quantity / original.Quantity);
            line.Tax = final
                ? original.Tax - used.Sum(x => x.Tax) + Returned(original.Id, l => l.Tax)
                : Round(original.Tax * line.Quantity / original.Quantity);
            line.Discount = Round(line.Quantity * line.UnitPrice) - line.Net;
            line.Total = line.Net + line.Tax;
        }
        var finalDocument = source.Lines.All(l =>
            prior.SelectMany(x => x.Lines).Where(x => x.SourceLineId == l.Id).Sum(x => x.Quantity)
                + d.Lines.Where(x => x.SourceLineId == l.Id).Sum(x => x.Quantity)
            == l.Quantity + Returned(l.Id, r => r.Quantity)
        );
        var baseTotal = source.Lines.Sum(x => x.Total);
        var ratio =
            baseTotal == 0
                ? source.Lines.Average(origin =>
                    d.Lines.Where(l => l.SourceLineId == origin.Id).Sum(l => l.Quantity) / origin.Quantity
                )
                : d.Lines.Sum(x => x.Total) / baseTotal;
        d.Fee = finalDocument
            ? source.Fee - prior.Sum(x => x.Fee) + replacements.Sum(x => x.Fee)
            : Round(source.Fee * ratio);
        d.FeeTaxRate = source.FeeTaxRate;
        var sourceFeeTax = source.Total - baseTotal - source.Fee;
        var feeTax = finalDocument
            ? sourceFeeTax
                - prior.Sum(x => x.Total - x.Lines.Sum(l => l.Total) - x.Fee)
                + replacements.Sum(x => x.Total - x.Lines.Sum(l => l.Total) - x.Fee)
            : Round(sourceFeeTax * ratio);
        d.DocumentDiscount = Math.Max(
            0,
            d.Lines.Sum(l =>
                Round(l.Quantity * l.UnitPrice) - Round(Round(l.Quantity * l.UnitPrice) * l.DiscountRate / 100) - l.Net
            )
        );
        d.Total = d.Lines.Sum(x => x.Total) + d.Fee + feeTax;
        Need(d.Lines.All(x => x.Net >= 0 && x.Tax >= 0) && d.Fee >= 0 && feeTax >= 0, "SOURCE_QUANTITY_EXCEEDED");
    }

    private async Task<SalesAllocationResponse[]> AllocationResponses(Guid id, CancellationToken ct) =>
        await (
            from a in db.Set<SalesPaymentAllocation>()
            join i in db.Set<SalesDocument>() on a.InvoiceId equals i.Id
            where a.PaymentId == id
            orderby i.Number
            select new SalesAllocationResponse(i.Id, i.Number, a.Amount)
        ).ToArrayAsync(ct);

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

    private async Task<SalesDocument?> OrderFor(SalesDocument d, CancellationToken ct)
    {
        var seen = new HashSet<Guid>();
        while (d.Kind != "Order" && d.SourceId is Guid parent)
        {
            Need(seen.Add(parent), "SOURCE_CYCLE");
            d = await Full.SingleAsync(x => x.Id == parent, ct);
        }
        return d.Kind == "Order" ? d : null;
    }

    private async Task<Guid?> OrderLineFor(SalesLine line, CancellationToken ct)
    {
        for (var n = 0; n < 12; n++)
        {
            if (await db.Set<SalesDocument>().AnyAsync(x => x.Id == line.DocumentId && x.Kind == "Order", ct))
                return line.Id;
            if (line.SourceLineId is not Guid parent)
                return null;
            line = await db.Set<SalesLine>().SingleAsync(x => x.Id == parent, ct);
        }
        throw new TradeException("SOURCE_CYCLE", 409);
    }

    private async Task CheckCredit(SalesDocument d, SalesDocument invoice, CancellationToken ct)
    {
        Need(invoice.Kind == "Invoice" && d.Notes.Length >= 3, "CREDIT_RETURN_REQUIRED", 400);
        var order = await OrderFor(invoice, ct);
        if (d.RelatedReturnId == null)
        {
            Need(
                order != null && order.State == "Closed" && order.CompletedAt == null,
                "CREDIT_CLOSED_QUANTITY_REQUIRED"
            );
            var docs = await OrderDocuments(order!, ct);
            foreach (var line in d.Lines)
            {
                var origin = invoice.Lines.Single(x => x.Id == line.SourceLineId);
                var root = await OrderLineFor(origin, ct);
                decimal used = 0;
                foreach (
                    var prior in docs.Where(x => x.Kind == "Credit" && x.RelatedReturnId == null && x.Id != d.Id)
                        .SelectMany(x => x.Lines)
                )
                    if (await OrderLineFor(prior, ct) == root)
                        used += prior.Quantity;
                Need(
                    line.Quantity + used <= order!.Lines.Single(x => x.Id == root).ClosedQuantity,
                    "CREDIT_EXCEEDS_CLOSED_QUANTITY"
                );
            }
            var priorTotal = await db.Set<SalesDocument>()
                .Where(x => x.Kind == "Credit" && x.SourceId == invoice.Id && x.Id != d.Id && x.State != "Cancelled")
                .SumAsync(x => x.Total, ct);
            Need(d.Total + priorTotal <= invoice.Total, "CREDIT_EXCEEDS_INVOICE");
            return;
        }
        var returned = await Full.SingleOrDefaultAsync(x => x.Id == d.RelatedReturnId, ct);
        Need(
            returned != null
                && returned.Kind == "Return"
                && Posted(returned)
                && order != null
                && (await OrderFor(returned, ct))?.Id == order.Id,
            "CREDIT_RETURN_MISMATCH",
            400
        );
        var otherCredits = await Full.Where(x =>
                x.Kind == "Credit" && x.RelatedReturnId == d.RelatedReturnId && x.Id != d.Id && x.State != "Cancelled"
            )
            .ToArrayAsync(ct);
        foreach (var line in d.Lines)
        {
            var origin = invoice.Lines.Single(x => x.Id == line.SourceLineId);
            var orderLine = await OrderLineFor(origin, ct);
            decimal quantity = 0,
                used = 0;
            foreach (var l in returned!.Lines)
                if (await OrderLineFor(l, ct) == orderLine)
                    quantity += l.Quantity;
            foreach (var l in otherCredits.SelectMany(x => x.Lines))
                if (await OrderLineFor(l, ct) == orderLine)
                    used += l.Quantity;
            Need(line.Quantity + used <= quantity, "CREDIT_EXCEEDS_RETURN");
        }
        var credited = await db.Set<SalesDocument>()
            .Where(x => x.Kind == "Credit" && x.SourceId == invoice.Id && x.Id != d.Id && x.State != "Cancelled")
            .SumAsync(x => x.Total, ct);
        Need(d.Total + credited <= invoice.Total, "CREDIT_EXCEEDS_INVOICE");
    }

    private async Task InvalidateCompletionForAdjustment(SalesDocument d, Guid actor, CancellationToken ct)
    {
        if (d.Kind is not ("Return" or "Credit" or "Refund"))
            return;
        var orders = new List<SalesDocument>();
        var order = await OrderFor(d, ct);
        if (order != null)
            orders.Add(order);
        if (d.Kind == "Refund")
            foreach (var a in await CurrentAllocations(d.Id, ct))
            {
                var invoice = await Full.SingleAsync(x => x.Id == a.InvoiceId, ct);
                var allocatedOrder = await OrderFor(invoice, ct);
                if (allocatedOrder != null && orders.All(x => x.Id != allocatedOrder.Id))
                    orders.Add(allocatedOrder);
            }
        foreach (var affected in orders.Where(x => x.CompletedAt != null))
        {
            affected.CompletedAt = null;
            Event(affected, actor, "CompletionReopened", "Có chứng từ điều chỉnh mới / New adjustment document");
        }
    }
}
