using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private async Task SourceCheck(
        SalesDocument d,
        SalesDocument source,
        CancellationToken ct,
        IReadOnlyList<SalesLine>? selected = null
    )
    {
        var committedQuotationOrder = source.Kind == "Quotation" && d.Kind == "Order" && d.State == "Accepted";
        Need(
            committedQuotationOrder
                || source.State is "Accepted" or "Confirmed"
                || d.BuyerPlacedOrder && source.Kind == "Quotation" && source.State == "Published"
                || source.State == "Closed"
                    && d.Kind
                        is "Payment"
                            or "Refund"
                            or "Credit"
                            or "Return"
                            or "Receipt"
                            or "Inspection"
                            or "Invoice",
            "SOURCE_UNAVAILABLE"
        );
        Need(
            committedQuotationOrder
                || (d.Kind is not ("Order" or "Contract") || !Expired(source))
                    && (!source.Holds.Any(x => x.Active) || Cash(d) || d.Kind is "Return" or "Credit"),
            "SOURCE_UNAVAILABLE"
        );
        if (source.Kind == "Quotation" && d.Kind == "Order")
        {
            if (d.SourceId == source.Id)
                d.DirectQuotationRootId = PrivateBuyerDraft(d) ? null : source.RootId;
        }
        if (Cash(d))
        {
            await CheckCashSource(d, source, ct);
            return;
        }
        var selectedLines = selected ?? d.Lines;
        Need(
            selectedLines.Count > 0
                && selectedLines.All(x => x.SourceLineId is not null)
                && selectedLines.Select(x => x.SourceLineId).Distinct().Count() == selectedLines.Count,
            "SOURCE_LINE_REQUIRED",
            400
        );
        foreach (var line in selectedLines)
        {
            var origin = source.Lines.SingleOrDefault(x => x.Id == line.SourceLineId);
            Need(
                origin is not null
                    && origin.Unit == line.Unit
                    && origin.Name == line.Name
                    && origin.ProductId == line.ProductId,
                "SOURCE_LINE_MISMATCH",
                400
            );
            var used =
                source.Kind == "Quotation" && d.Kind == "Order" && !source.LimitOrderQuantity
                    ? 0
                    : await (
                        from l in db.Set<SalesLine>()
                        join doc in ReservedDocuments on l.DocumentId equals doc.Id
                        where l.SourceLineId == line.SourceLineId && doc.Kind == d.Kind && doc.Id != d.Id
                        select l.Quantity
                    ).SumAsync(ct);
            if (source.Kind == "Order" && d.Kind == "Delivery")
                used -= Progress(source, await OrderDocuments(source, ct))
                    .Single(p => p.LineId == origin!.Id)
                    .ReplacementReturned;
            Need(
                used + line.Quantity
                    <= origin!.Quantity
                        - (d.Kind == "Inspection" ? origin.AcceptedQuantity + origin.RejectedQuantity : 0),
                "SOURCE_QUANTITY_EXCEEDED"
            );
            if (d.Kind == "Inspection")
                Need(
                    line.AcceptedQuantity + line.RejectedQuantity == line.Quantity,
                    "INSPECTION_QUANTITY_REQUIRED",
                    400
                );
            if (d.Kind is "Delivery" or "Issue" or "Receipt" or "Inspection" or "Invoice" or "Return" or "Credit")
            {
                Need(
                    line.Specifications == origin.Specifications
                        && line.UnitPrice == origin.UnitPrice
                        && line.DiscountRate == origin.DiscountRate
                        && line.TaxRate == origin.TaxRate
                        && line.TaxTreatment == origin.TaxTreatment,
                    "SOURCE_PRICE_MISMATCH",
                    400
                );
                Need(
                    line.TaxCode.Length == 0 || origin.TaxCode.Length == 0 || line.TaxCode == origin.TaxCode,
                    "SOURCE_PRICE_MISMATCH",
                    400
                );
                if (origin.TaxCode.Length > 0)
                    line.TaxCode = origin.TaxCode;
            }
        }
        if (d.Kind == "Credit")
            await CheckCredit(d, source, ct);
        if (d.Kind == "Invoice")
        {
            var used = await db.Set<SalesDocument>()
                .Where(x => x.Id != d.Id && x.SourceId == source.Id && x.Kind == "Invoice" && x.State != "Cancelled")
                .SumAsync(x => x.Total, ct);
            Need(used + d.Total <= source.Total, "INVOICE_EXCEEDS_BALANCE");
            // Resolve the order across either the direct or delivery -> issue route.
            var ancestor = source;
            for (var depth = 0; depth < 4 && ancestor.Kind != "Order" && ancestor.SourceId is Guid parent; depth++)
                ancestor = await Full.SingleAsync(x => x.Id == parent, ct);
            if (ancestor.Kind == "Order")
            {
                var sourceIds = new List<Guid> { ancestor.Id };
                for (var depth = 0; depth < 3; depth++)
                {
                    var found = await db.Set<SalesDocument>()
                        .Where(x =>
                            x.SourceId != null
                            && sourceIds.Contains(x.SourceId.Value)
                            && (x.Kind == "Delivery" || x.Kind == "Issue")
                            && x.State != "Cancelled"
                        )
                        .Select(x => x.Id)
                        .ToArrayAsync(ct);
                    sourceIds.AddRange(found.Where(x => !sourceIds.Contains(x)));
                }
                var orderBilled = await db.Set<SalesDocument>()
                    .Where(x =>
                        x.Id != d.Id
                        && x.Kind == "Invoice"
                        && x.SourceId != null
                        && sourceIds.Contains(x.SourceId.Value)
                        && x.State != "Cancelled"
                    )
                    .SumAsync(x => x.Total, ct);
                Need(orderBilled + d.Total <= ancestor.Total, "INVOICE_EXCEEDS_BALANCE");
                var priorInvoices = await Full.Where(x =>
                        x.Id != d.Id
                        && x.Kind == "Invoice"
                        && x.SourceId != null
                        && sourceIds.Contains(x.SourceId.Value)
                        && x.State != "Cancelled"
                    )
                    .ToArrayAsync(ct);
                foreach (var orderLine in ancestor.Lines)
                {
                    decimal priorQuantity = 0,
                        proposed = 0;
                    foreach (var l in priorInvoices.SelectMany(x => x.Lines))
                        if (await OrderLineFor(l, ct) == orderLine.Id)
                            priorQuantity += l.Quantity;
                    foreach (var l in d.Lines)
                        if (await OrderLineFor(l, ct) == orderLine.Id)
                            proposed += l.Quantity;
                    Need(priorQuantity + proposed <= orderLine.Quantity, "INVOICE_QUANTITY_EXCEEDED");
                }
            }
        }
        // Avoid double execution through the direct route and the delivery/issue route.
        if (source.Kind == "Order" && d.Kind == "Issue")
            Need(
                !await db.Set<SalesDocument>()
                    .AnyAsync(x => x.SourceId == source.Id && x.State != "Cancelled" && x.Kind == "Delivery", ct),
                "SOURCE_ROUTE_CONFLICT"
            );
        if (source.Kind == "Order" && d.Kind == "Delivery")
            Need(
                !await db.Set<SalesDocument>()
                    .AnyAsync(
                        x =>
                            x.SourceId == source.Id
                            && x.Kind == "Issue"
                            && (x.State == "Confirmed" || x.State == "Closed"),
                        ct
                    ),
                "SOURCE_ROUTE_CONFLICT"
            );
        if (source.Kind == "Order" && d.Kind is "Delivery" or "Issue")
            Need(
                !await db.Set<SalesDocument>()
                    .AnyAsync(
                        x =>
                            x.Kind == "Receipt"
                            && x.State != "Cancelled"
                            && x.State != "Declined"
                            && db.Set<SalesDocument>()
                                .Any(i => i.Id == x.SourceId && i.Kind == "Invoice" && i.SourceId == source.Id),
                        ct
                    ),
                "SOURCE_ROUTE_CONFLICT"
            );
    }

    private static void Calculate(SalesDocument d)
    {
        decimal Round(decimal value) => Math.Round(value, d.Currency == "VND" ? 0 : 2, MidpointRounding.AwayFromZero);
        var bases = d
            .Lines.Select(x =>
                Round(x.Quantity * x.UnitPrice) - Round(Round(x.Quantity * x.UnitPrice) * x.DiscountRate / 100)
            )
            .ToArray();
        var sum = bases.Sum();
        Need(d.DocumentDiscount <= sum, "DISCOUNT_EXCEEDS_AMOUNT", 400);
        decimal remaining = d.DocumentDiscount;
        var last = Array.FindLastIndex(bases, x => x > 0);
        for (var i = 0; i < d.Lines.Count; i++)
        {
            var l = d.Lines[i];
            var allocated =
                i == last ? remaining
                : sum == 0 ? 0
                : Math.Min(remaining, Round(d.DocumentDiscount * bases[i] / sum));
            remaining -= allocated;
            l.Net = bases[i] - allocated;
            l.Discount = Round(l.Quantity * l.UnitPrice) - l.Net;
            l.Tax = l.TaxTreatment == "Rate" ? Round(l.Net * l.TaxRate / 100) : 0;
            l.Total = l.Net + l.Tax;
            Need(l.Net >= 0 && l.Total <= 1_000_000_000_000_000m, "AMOUNT_OUT_OF_RANGE", 400);
        }
        d.Total = d.Lines.Sum(x => x.Total) + d.Fee + Round(d.Fee * d.FeeTaxRate / 100);
        Need(d.Total <= 1_000_000_000_000_000m, "AMOUNT_OUT_OF_RANGE", 400);
    }

    private void Fill(SalesDocument d, SaveSalesRequest r)
    {
        Need(r.Lines.Length <= 100 && (Cash(d) || r.Lines.Length > 0), "LINES_REQUIRED", 400);
        Need(r.Market is "Domestic" or "International" && r.Currency is "VND" or "USD" or "EUR", "TERMS_INVALID", 400);
        Need(
            r.DocumentDiscount >= 0 && r.Fee >= 0 && r.FeeTaxRate is >= 0 and <= 100 && r.PaidAmount >= 0,
            "AMOUNT_OUT_OF_RANGE",
            400
        );
        Need(
            new[] { r.DocumentDiscount, r.Fee, r.PaidAmount }.All(x => Math.Round(x, r.Currency == "VND" ? 0 : 2) == x),
            "CURRENCY_PRECISION_INVALID",
            400
        );
        Need(r.ApprovalMode is "Sequential" or "All" or "Any", "APPROVAL_INVALID", 400);
        Need(
            d.Kind != "Contract"
                || r.EffectiveFrom is not null && r.EffectiveUntil is not null && r.EffectiveUntil >= r.EffectiveFrom,
            "CONTRACT_DATES_INVALID",
            400
        );
        d.EffectiveFrom = d.Kind == "Contract" ? r.EffectiveFrom : null;
        d.EffectiveUntil = d.Kind == "Contract" ? r.EffectiveUntil : null;
        d.Market = r.Market;
        d.Currency = r.Currency;
        d.ValidUntil = d.Kind == "Contract" ? null : r.ValidUntil;
        d.NeededOn = r.NeededOn;
        d.ShipByOn = Commercial(d) ? r.ShipByOn : null;
        if (d.Kind == "Quotation")
            FillQuotationDelivery(d, r);
        if (d.Kind == "Order" && BuyerDeliveryDraft(d))
            d.RequestedDeliveryOn = r.RequestedDeliveryOn ?? r.NeededOn;
        Need(
            r.ExchangeRate == null
                || r.ExchangeRate is > 0 and <= 1_000_000_000m
                    && Math.Round(r.ExchangeRate.Value, 6) == r.ExchangeRate.Value,
            "EXCHANGE_RATE_INVALID",
            400
        );
        d.ExchangeRate = r.Currency == "VND" ? 1 : r.ExchangeRate;
        d.ExchangeRateDate = r.ExchangeRateDate;
        d.ExchangeRateSource = r.ExchangeRateSource.Trim();
        d.DeliveryMethod = r.DeliveryMethod.Trim();
        d.Destination = r.Destination.Trim();
        d.Incoterm = r.Incoterm.Trim();
        d.IncotermPlace = r.IncotermPlace.Trim();
        d.PaymentScheduleJson =
            Commercial(d) && r.PaymentScheduleTerms != null ? JsonSerializer.Serialize(r.PaymentScheduleTerms) : "";
        d.PaymentApplicationsJson = Cash(d) ? JsonSerializer.Serialize(r.PaymentApplications) : "";
        d.PaymentDate = Cash(d) ? r.PaymentDate : null;
        d.PaymentTerms = r.PaymentTerms.Trim();
        d.Packaging = r.Packaging.Trim();
        d.Notes = r.Notes.Trim();
        d.InternalNotes = r.InternalNotes.Trim();
        d.ExternalReference = r.ExternalReference.Trim();
        d.Issuer = r.Issuer.Trim();
        d.RelatedReturnId = r.RelatedReturnId;
        var sourceAmounts =
            d.SourceId != null && (!Commercial(d) || d.BuyerPlacedOrder && !d.SellerEditingProposal) && !Cash(d);
        d.DocumentDiscount = sourceAmounts ? 0 : r.DocumentDiscount;
        d.Fee = sourceAmounts ? 0 : r.Fee;
        d.FeeTaxRate = r.FeeTaxRate;
        d.PaidAmount = r.PaidAmount;
        d.ApprovalMode = r.ApprovalMode;
        var old = d.Lines.ToArray();
        db.RemoveRange(old);
        d.Lines.Clear();
        foreach (var l in Cash(d) ? [] : r.Lines)
        {
            Need(
                !string.IsNullOrWhiteSpace(l.Name)
                    && l.Quantity is > 0 and <= 1_000_000_000m
                    && l.UnitPrice is >= 0 and <= 1_000_000_000m
                    && l.DiscountRate is >= 0 and <= 100
                    && l.TaxRate is >= 0 and <= 100
                    && l.TaxTreatment is "Unspecified" or "Rate" or "Exempt" or "NotDeclared"
                    && l.AcceptedQuantity >= 0
                    && l.RejectedQuantity >= 0
                    && l.AcceptedQuantity + l.RejectedQuantity <= l.Quantity,
                "LINE_INVALID",
                400
            );
            Need(l.TaxTreatment == "Rate" || l.TaxRate == 0, "TAX_TREATMENT_INVALID", 400);
            Need(
                SalesTaxCodes.Matches(l.TaxCode.Trim().ToUpperInvariant(), l.TaxTreatment, l.TaxRate),
                "TAX_CODE_MISMATCH",
                400
            );
            Need(
                new[]
                {
                    l.Quantity,
                    l.UnitPrice,
                    l.DiscountRate,
                    l.TaxRate,
                    l.AcceptedQuantity,
                    l.RejectedQuantity,
                }.All(x => Math.Round(x, 6) == x),
                "DECIMAL_PRECISION_INVALID",
                400
            );
            var item = new SalesLine
            {
                DocumentId = d.Id,
                Position = d.Lines.Count,
                SourceLineId = l.SourceLineId,
                ProductId = l.ProductId,
                Name = l.Name.Trim(),
                Unit = l.Unit,
                Quantity = l.Quantity,
                Specifications = l.Specifications.Trim(),
                Lot = l.Lot.Trim(),
                Warehouse = l.Warehouse.Trim(),
                UnitPrice = l.UnitPrice,
                DiscountRate = l.DiscountRate,
                TaxCode = l.TaxCode.Trim().ToUpperInvariant(),
                TaxTreatment = l.TaxTreatment,
                TaxRate = l.TaxRate,
                AcceptedQuantity = l.AcceptedQuantity,
                RejectedQuantity = l.RejectedQuantity,
            };
            d.Lines.Add(item);
            db.Add(item);
        }
        Calculate(d);
    }

    private void RemovePlannedApprovers(SalesDocument d)
    {
        var placeholders = d.Approvals.Where(x => x.Round == 0).ToArray();
        db.RemoveRange(placeholders);
        foreach (var placeholder in placeholders)
            d.Approvals.Remove(placeholder);
    }

    public async Task<SalesDocumentResponse> SaveAsync(Guid actor, Guid? id, SaveSalesRequest r, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { id, request = r };
        var replay = await Replay(actor, r.RequestKey, payload, ct);
        if (replay is not null)
            return await GetAsync(actor, replay.Value, ct);
        SalesDocument d;
        if (id is not null)
        {
            d = await Owned(actor, id.Value, ct);
            Need((await Actions(d, actor, ct)).Contains("Edit"), "DOCUMENT_LOCKED");
            Need(r.ExpectedVersion == Convert.ToBase64String(d.RowVersion), "REQUEST_CHANGED");
            Need(d.Kind == r.Kind && d.SourceId == r.SourceId && d.RfqId == r.RfqId, "SOURCE_IMMUTABLE", 400);
            Need(!await Dependents(d.Id).AnyAsync(x => x.State != "Cancelled", ct), "DOCUMENT_HAS_DEPENDENCIES");
            if (ChangesRequested(d))
                d.State = "ChangesRequested";
        }
        else
        {
            Need(Kinds.Contains(r.Kind), "DOCUMENT_KIND_INVALID", 400);
            var rfq = await db.Rfqs.Include(x => x.Seller).SingleOrDefaultAsync(x => x.Id == r.RfqId, ct);
            Need(rfq is not null && rfq.Kind != "Sample", "RFQ_NOT_FOUND", 404);
            var role = await Role(actor, rfq!.Seller.OwnerUserId, ct);
            Need(
                role is not null
                    || actor == rfq.BuyerId
                        && r.Kind is "Receipt" or "Inspection" or "Payment" or "Advance" or "Return" or "Order",
                "SALES_FORBIDDEN",
                403
            );
            Need(
                r.Kind != "Payment" || actor == rfq.BuyerId || role is "Owner" or "Approver",
                "PAYMENT_BUYER_REQUIRED",
                403
            );
            Need(rfq.Seller.Status != SellerProfileStatus.Suspended || SettlementKind(r.Kind), "SELLER_SUSPENDED", 403);
            if (r.Kind == "Quotation")
            {
                Need(r.SourceId is null && rfq.Status is "Open" or "Submitted" or "Responded", "SOURCE_UNAVAILABLE");
                await RequireNewQuotationChain(rfq.Id, ct);
            }
            else
                Need(r.SourceId is not null, "SOURCE_REQUIRED", 400);
            d = new()
            {
                OrganizationId = rfq.Seller.OwnerUserId,
                BuyerId = rfq.BuyerId,
                SellerProfileId = rfq.SellerProfileId,
                RfqId = rfq.Id,
                BuyerPlacedOrder = r.Kind == "Order" && actor == rfq.BuyerId,
                Kind = r.Kind,
                SourceId = r.SourceId,
                BuyerName = await BuyerBusinessName(rfq.BuyerId, rfq.BuyerName, ct),
                SellerName = rfq.SellerName,
                CreatedAt = Now,
                UpdatedAt = Now,
                RfqRevision = rfq.Revision,
            };
            d.RootId = d.Id;
            SalesNumberReservation? reservation = null;
            if (r.NumberReservationKey is Guid numberKey)
            {
                Need(r.Kind is "Quotation" or "Contract", "NUMBER_RESERVATION_INVALID", 400);
                reservation = await db.Set<SalesNumberReservation>()
                    .SingleOrDefaultAsync(x => x.ActorId == actor && x.Key == numberKey, ct);
                Need(
                    reservation != null
                        && reservation.OrganizationId == d.OrganizationId
                        && reservation.RfqId == d.RfqId
                        && reservation.Kind == r.Kind
                        && reservation.DocumentId == null,
                    "NUMBER_RESERVATION_INVALID",
                    409
                );
            }
            d.Number = reservation?.Number ?? await NextSalesNumber(d.OrganizationId, d.Kind, ct);
            db.Add(d);
            if (reservation != null)
                reservation.DocumentId = d.Id;
        }
        Fill(d, r);
        if (d.Kind == "Return")
        {
            Need(r.ReturnTreatment is "Refund" or "Replacement", "TERMS_INVALID", 400);
            Event(d, actor, "ReturnTreatment", r.ReturnTreatment);
        }
        if (actor == d.BuyerId)
        {
            d.InternalNotes = "";
            foreach (var l in d.Lines)
                l.Warehouse = "";
        }
        if (d.Kind == "Quotation")
            foreach (var product in d.Lines.Where(x => x.ProductId != null))
                Need(
                    await db.Products.AnyAsync(
                        x => x.Id == product.ProductId && x.SellerProfileId == d.SellerProfileId,
                        ct
                    ),
                    "PRODUCT_UNAVAILABLE",
                    400
                );
        Need(!d.BuyerPlacedOrder || r.AdditionalSourceIds.Length == 0, "SOURCE_MISMATCH", 400);
        await SetSources(d, actor, r.AdditionalSourceIds, ct);
        if (d.Kind == "Order")
        {
            if (!HasQuotationDelivery(d))
                d.RequestedDeliveryOn = null;
            else if (BuyerDeliveryDraft(d))
                Need(
                    d.RequestedDeliveryOn == null || d.RequestedDeliveryOn >= ShipmentToday(d),
                    "REQUESTED_DELIVERY_PAST",
                    400
                );
            await CheckBuyerPaymentRestriction(d, ct);
        }
        await SetAllocations(d, r.Allocations, ct);
        if (ScheduleTerms(d) is { } scheduleTerms)
            ValidateSchedule(scheduleTerms, d.Total, d.Currency);
        if (Cash(d))
            await ValidatePaymentApplications(d, ct);
        await InvalidateCompletionForAdjustment(d, actor, ct);
        RemovePlannedApprovers(d);
        Event(
            d,
            actor,
            id is null ? "Create" : "Save",
            d.Kind == "Quotation" ? r.ActionMessage.Trim() : "",
            !BuyerDraft(d) && d.Kind != "Refund" && !d.BuyerPlacedOrder
        );
        Remember(actor, r.RequestKey, payload, d.Id);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(actor, d.Id, ct);
    }

    private async Task CheckAncestors(SalesDocument d, CancellationToken ct)
    {
        // Recording an actual cash receipt must remain possible after an order is closed.
        if (Cash(d) || d.Kind is "Return" or "Credit" or "Receipt" or "Inspection" or "Invoice")
            return;
        if (d.Kind == "Order")
            foreach (var linked in await CurrentSources(d.Id, ct))
            {
                var source = await Full.SingleAsync(x => x.Id == linked.SourceId, ct);
                Need(
                    (
                        source.State == "Accepted"
                        || d.BuyerPlacedOrder && source.Kind == "Quotation" && source.State == "Published"
                    )
                        && EffectiveOrderSource(source)
                        && !source.Holds.Any(x => x.Active),
                    "SOURCE_UNAVAILABLE"
                );
            }
        var current = d;
        var visited = new HashSet<Guid>();
        while (current.SourceId is Guid parent)
        {
            Need(visited.Add(parent), "SOURCE_CYCLE");
            current = await Full.SingleAsync(x => x.Id == parent, ct);
            Need(
                current.State is not ("Cancelled" or "Superseded") && !current.Holds.Any(x => x.Active),
                "SOURCE_UNAVAILABLE"
            );
            // Closing a quotation/contract stops NEW commitments; existing accepted orders remain executable.
            if (current.Id == d.SourceId || current.Kind == "Order")
                Need(current.State != "Closed", "SOURCE_UNAVAILABLE");
            if (current.Id == d.SourceId && d.Kind is "Order" or "Contract")
                Need(!Expired(current), "SOURCE_UNAVAILABLE");
            if (current.Id == d.SourceId && d.Kind == "Order")
                Need(EffectiveOrderSource(current), "SOURCE_UNAVAILABLE");
        }
    }
}
