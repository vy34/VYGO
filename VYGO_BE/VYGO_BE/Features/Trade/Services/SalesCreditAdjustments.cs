using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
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
