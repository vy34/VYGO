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
}
