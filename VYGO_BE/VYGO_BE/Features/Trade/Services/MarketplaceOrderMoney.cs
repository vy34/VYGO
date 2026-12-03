using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private Task<bool> RequiresApproval(Guid org, CancellationToken ct) => Task.FromResult(false);

    private async Task RequireCommission(SalesDocument order, CancellationToken ct)
    {
        Need(
            !await db.Set<SellerOrderRestriction>().AnyAsync(r => r.SellerId == order.OrganizationId && r.Blocked, ct),
            "SELLER_NEW_ORDERS_BLOCKED"
        );
        await SnapshotCommission(order, ct);
        Need(
            db.ChangeTracker.Entries<MarketplaceCommissionAccount>()
                .Any(x => x.Entity.OrderId == order.Id && x.State == EntityState.Added)
                || await db.Set<MarketplaceCommissionAccount>().AnyAsync(x => x.OrderId == order.Id, ct),
            "COMMISSION_POLICY_REQUIRED"
        );
    }

    private async Task<bool> RfqDeadlinePassed(SalesDocument quote, CancellationToken ct)
    {
        var json = await db.Rfqs.Where(x => x.Id == quote.RfqId).Select(x => x.TermsJson).SingleAsync(ct);
        var terms = string.IsNullOrEmpty(json) ? null : System.Text.Json.JsonSerializer.Deserialize<RfqTerms>(json);
        return terms?.ResponseDeadline != null && terms.ResponseDeadline <= Now;
    }

    private async Task CheckRfqDeadline(SalesDocument quote, CancellationToken ct) =>
        Need(!await RfqDeadlinePassed(quote, ct), "RFQ_RESPONSE_DEADLINE_PASSED");

    private async Task<OrderMoneyResponse> OrderMoney(
        SalesDocument order,
        CancellationToken ct,
        Guid? excludeCash = null,
        bool reserveDrafts = false,
        SalesDocument[]? documents = null
    )
    {
        var docs = documents ?? await OrderDocuments(order, ct);
        var progress = Progress(order, docs);
        decimal Round(decimal n) => Math.Round(n, order.Currency == "VND" ? 0 : 2, MidpointRounding.AwayFromZero);
        decimal linesAmount = 0,
            quantityFractions = 0;
        foreach (var line in order.Lines)
        {
            var p = progress.Single(x => x.LineId == line.Id);
            var chargeable = Math.Max(0, line.Quantity - line.ClosedQuantity - p.RefundedQuantity);
            linesAmount += Round(line.Total * chargeable / line.Quantity);
            quantityFractions += chargeable / line.Quantity;
        }
        var baseAmount = order.Lines.Sum(x => x.Total);
        var fee = order.Total - baseAmount;
        var feeFraction =
            baseAmount == 0
                ? (order.Lines.Count == 0 ? 0 : quantityFractions / order.Lines.Count)
                : linesAmount / baseAmount;
        var chargeableTotal = linesAmount + Round(fee * feeFraction);
        var lateShipmentDiscount = LateShipmentDiscount(order, chargeableTotal);
        var expected = Math.Max(0, chargeableTotal - lateShipmentDiscount - AgreedPriceReduction(order));
        var direct = docs.Where(x =>
                x.Id != excludeCash
                && x.SourceId == order.Id
                && x.Kind is "Payment" or "Advance"
                && (Posted(x) || reserveDrafts && (x.State == "Draft" || x.State == "Approved"))
            )
            .ToArray();
        var directIds = direct.Select(x => x.Id).ToArray();
        var invoiceIds = docs.Where(x => x.Kind == "Invoice").Select(x => x.Id).ToArray();
        var legacy =
            invoiceIds.Length == 0
                ? 0
                : await (
                    from a in db.Set<SalesPaymentAllocation>()
                    join p in db.Set<SalesDocument>() on a.PaymentId equals p.Id
                    where
                        invoiceIds.Contains(a.InvoiceId)
                        && p.Id != excludeCash
                        && p.Kind == "Payment"
                        && p.SourceId != order.Id
                        && (
                            p.State == "Confirmed"
                            || p.State == "Closed"
                            || reserveDrafts && (p.State == "Draft" || p.State == "Approved")
                        )
                    select a.Amount
                ).SumAsync(ct);
        var directRefunds =
            directIds.Length == 0
                ? 0
                : await db.Set<SalesDocument>()
                    .Where(x =>
                        x.Kind == "Refund"
                        && x.SourceId != null
                        && directIds.Contains(x.SourceId.Value)
                        && (x.State == "Confirmed" || x.State == "Closed")
                    )
                    .SumAsync(x => x.PaidAmount, ct);
        var legacyRefunds =
            invoiceIds.Length == 0
                ? 0
                : await (
                    from a in db.Set<SalesPaymentAllocation>()
                    join p in db.Set<SalesDocument>() on a.PaymentId equals p.Id
                    join source in db.Set<SalesDocument>() on p.SourceId equals source.Id
                    where
                        invoiceIds.Contains(a.InvoiceId)
                        && p.Kind == "Refund"
                        && source.Kind == "Payment"
                        && source.SourceId != order.Id
                        && source.Id != excludeCash
                        && (p.State == "Confirmed" || p.State == "Closed")
                    select a.Amount
                ).SumAsync(ct);
        var pending = docs.Where(x =>
                x.Id != excludeCash
                && x.SourceId == order.Id
                && Cash(x)
                && x.Kind != "Refund"
                && (
                    x.Kind == "Payment"
                        ? x.State == "Approved" || x.State == "Draft" && SellerRecordedPayment(x)
                        : x.State is "Draft" or "Approved"
                )
            )
            .Sum(x => x.PaidAmount);
        var received = direct.Sum(x => x.PaidAmount) + legacy;
        var refunded = directRefunds + legacyRefunds;
        var applied =
            invoiceIds.Length == 0
                ? 0
                : await (
                    from a in db.Set<SalesPaymentAllocation>()
                    join p in db.Set<SalesDocument>() on a.PaymentId equals p.Id
                    where invoiceIds.Contains(a.InvoiceId) && (p.State == "Confirmed" || p.State == "Closed")
                    select p.Kind == "Refund" ? -a.Amount : a.Amount
                ).SumAsync(ct);
        return new(
            expected,
            pending,
            received,
            refunded,
            received - refunded,
            Math.Max(0, expected - received + refunded),
            Math.Max(0, received - refunded - expected),
            applied
        )
        {
            LateShipmentDiscount = lateShipmentDiscount,
        };
    }
}
