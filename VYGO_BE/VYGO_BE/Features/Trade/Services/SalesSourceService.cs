using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private static bool PrivateBuyerDraft(SalesDocument d) =>
        d.BuyerPlacedOrder
        && d.State == "Draft"
        && !d.SellerEditingProposal
        && !d.Events.Any(e => e.Action == "PlaceOrder");

    private IQueryable<SalesDocument> ReservedDocuments =>
        db.Set<SalesDocument>()
            .Where(d =>
                d.State != "Cancelled"
                && d.State != "Declined"
                && (!d.BuyerPlacedOrder || d.State == "AwaitingSeller" || d.Events.Any(e => e.Action == "PlaceOrder"))
            );

    private IQueryable<SalesDocument> Dependents(Guid id) =>
        ReservedDocuments.Where(d =>
            d.SourceId == id || db.Set<SalesSourceLink>().Any(l => l.DocumentId == d.Id && l.SourceId == id && l.Active)
        );

    private async Task<SalesSourceResponse[]> SourceResponses(Guid id, CancellationToken ct) =>
        await (
            from link in db.Set<SalesSourceLink>()
            join source in db.Set<SalesDocument>() on link.SourceId equals source.Id
            where link.DocumentId == id
            orderby source.Number
            select new SalesSourceResponse(source.Id, source.Number, source.Revision, source.RfqId, source.Kind)
        ).ToArrayAsync(ct);

    private async Task<SalesSourceLink[]> CurrentSources(Guid id, CancellationToken ct)
    {
        var rows = await db.Set<SalesSourceLink>().Where(x => x.DocumentId == id).ToArrayAsync(ct);
        return rows.Concat(
                db.ChangeTracker.Entries<SalesSourceLink>()
                    .Where(x => x.State == EntityState.Added && x.Entity.DocumentId == id)
                    .Select(x => x.Entity)
            )
            .Where(x => db.Entry(x).State != EntityState.Deleted)
            .DistinctBy(x => x.Id)
            .ToArray();
    }

    private static bool Compatible(SalesDocument a, SalesDocument b) =>
        a.OrganizationId == b.OrganizationId
        && a.BuyerId == b.BuyerId
        && a.Currency == b.Currency
        && a.Market == b.Market
        && a.PaymentTerms == b.PaymentTerms
        && a.PaymentScheduleJson == b.PaymentScheduleJson
        && a.Destination == b.Destination
        && a.DeliveryMethod == b.DeliveryMethod
        && a.Incoterm == b.Incoterm
        && a.IncotermPlace == b.IncotermPlace
        && a.Packaging == b.Packaging
        && a.NeededOn == b.NeededOn
        && QuotationDeliveryMode(a) == QuotationDeliveryMode(b)
        && QuotationDeliveryDate(a) == QuotationDeliveryDate(b)
        && a.DeliveryLeadDays == b.DeliveryLeadDays
        && a.FeeTaxRate == b.FeeTaxRate;

    public async Task<IReadOnlyList<SalesDocumentResponse>> CompatibleQuotesAsync(
        Guid actor,
        Guid sourceId,
        CancellationToken ct
    )
    {
        var source = await Owned(actor, sourceId, ct);
        Need(
            source.Kind == "Quotation" && (await Actions(source, actor, ct)).Contains("Create:Order"),
            "SOURCE_UNAVAILABLE"
        );
        var candidates = await Full.Where(x =>
                x.Kind == "Quotation"
                && x.Id != source.Id
                && x.OrganizationId == source.OrganizationId
                && x.BuyerId == source.BuyerId
                && x.State == "Accepted"
                && x.Currency == source.Currency
                && x.ValidUntil > Now
                && !x.Holds.Any(h => h.Active)
            )
            .OrderByDescending(x => x.CreatedAt)
            .ToArrayAsync(ct);
        var result = new List<SalesDocumentResponse>();
        foreach (var d in candidates.Where(x => Compatible(source, x)))
            result.Add(await GetAsync(actor, d.Id, ct));
        return result;
    }

    private async Task SetSources(SalesDocument d, Guid actor, Guid[] additional, CancellationToken ct)
    {
        Need(
            additional.Length <= 20
                && additional.Distinct().Count() == additional.Length
                && !additional.Contains(d.SourceId ?? Guid.Empty),
            "SOURCE_MISMATCH",
            400
        );
        if (d.SourceId is not Guid primaryId)
        {
            Need(additional.Length == 0, "SOURCE_MISMATCH", 400);
            return;
        }
        var primary = await Owned(actor, primaryId, ct);
        if (d.Kind == "Order" && primary.Kind == "Quotation")
        {
            if (d.DeliveryMode == null)
            {
                d.DeliveryMode = QuotationDeliveryMode(primary);
                d.DeliveryLeadDays = primary.DeliveryLeadDays;
                d.QuotedDeliveryOn = QuotationDeliveryDate(primary);
            }
            if (BuyerDeliveryDraft(d))
            {
                // Older clients could order against the quoted date without sending a separate date.
                if (
                    primary.DeliveryMode == null
                    && d.RequestedDeliveryOn == null
                    && d.QuotedDeliveryOn >= ShipmentToday(primary)
                )
                    d.RequestedDeliveryOn = d.QuotedDeliveryOn;
                if (d.State == "AwaitingSeller" && primary.DeliveryMode != null)
                    Need(d.RequestedDeliveryOn.HasValue, "REQUESTED_DELIVERY_REQUIRED", 400);
                d.ShipByOn = null;
            }
            else if (primary.DeliveryMode == null)
                d.ShipByOn ??= primary.ShipByOn;
        }
        else if (d.Kind is "Order" or "Contract")
            d.ShipByOn ??= primary.ShipByOn;
        if (!Commercial(d))
        {
            if (d.DeliveryMethod.Length == 0)
                d.DeliveryMethod = primary.DeliveryMethod;
            d.ExchangeRate = primary.ExchangeRate;
            d.ExchangeRateDate = primary.ExchangeRateDate;
            d.ExchangeRateSource = primary.ExchangeRateSource;
        }
        Need(
            primary.OrganizationId == d.OrganizationId
                && primary.BuyerId == d.BuyerId
                && primary.RfqId == d.RfqId
                && primary.Currency == d.Currency,
            "SOURCE_MISMATCH",
            400
        );
        Need(
            additional.Length == 0 || d.Kind == "Order" && primary.Kind == "Quotation",
            "MULTIPLE_SOURCES_NOT_SUPPORTED",
            400
        );
        var sources = new List<SalesDocument> { primary };
        foreach (var id in additional)
        {
            var source = await Owned(actor, id, ct);
            Need(source.Kind == "Quotation" && Compatible(primary, source), "SOURCE_TERMS_MISMATCH", 400);
            sources.Add(source);
        }
        var allSourceLines = sources.SelectMany(x => x.Lines).Select(x => x.Id).ToHashSet();
        if (!Cash(d))
            Need(
                d.Lines.All(x => x.SourceLineId is Guid line && allSourceLines.Contains(line)),
                "SOURCE_LINE_MISMATCH",
                400
            );
        static HashSet<Guid> idsFor(SalesDocument source) => source.Lines.Select(x => x.Id).ToHashSet();
        foreach (var source in sources)
        {
            if (d.Kind == "Delivery")
                Need(PendingShipmentCancellation(source) == null, "SHIPMENT_CANCELLATION_PENDING");
            Need((await Actions(source, actor, ct)).Contains("Create:" + d.Kind), "SOURCE_UNAVAILABLE");
            if (source.Kind == "Quotation")
                Need(
                    await db.Rfqs.AnyAsync(x => x.Id == source.RfqId && x.Revision == source.RfqRevision, ct),
                    "RFQ_REVISION_CHANGED"
                );
            if (d.BuyerPlacedOrder && !d.SellerEditingProposal)
            {
                d.DeliveryMethod = source.DeliveryMethod;
                d.PaymentTerms = source.PaymentTerms;
                d.PaymentScheduleJson = source.PaymentScheduleJson;
                if (source.Kind != "Quotation")
                    d.ShipByOn = source.ShipByOn;
                d.Incoterm = source.Incoterm;
                d.IncotermPlace = source.IncotermPlace;
                d.Packaging = source.Packaging;
                Need(
                    d.Lines.Where(x => x.SourceLineId != null)
                        .All(l =>
                            !idsFor(source).Contains(l.SourceLineId!.Value)
                            || source.Lines.Any(o =>
                                o.Id == l.SourceLineId
                                && o.Specifications == l.Specifications
                                && o.UnitPrice == l.UnitPrice
                                && o.TaxRate == l.TaxRate
                                && o.TaxTreatment == l.TaxTreatment
                                && (l.TaxCode.Length == 0 || o.TaxCode.Length == 0 || o.TaxCode == l.TaxCode)
                                && o.DiscountRate == l.DiscountRate
                            )
                        ),
                    "SOURCE_PRICE_MISMATCH",
                    400
                );
                foreach (var line in d.Lines.Where(l => l.SourceLineId != null))
                {
                    var original = source.Lines.SingleOrDefault(l => l.Id == line.SourceLineId);
                    if (original?.TaxCode.Length > 0)
                        line.TaxCode = original.TaxCode;
                }
                if (sources.Count == 1)
                    await ApplySourceAmounts(d, source, ct, true);
            }
            else if (sources.Count == 1)
                await ApplySourceAmounts(d, source, ct);
            var ids = source.Lines.Select(x => x.Id).ToHashSet();
            await SourceCheck(
                d,
                source,
                ct,
                d.Lines.Where(x => x.SourceLineId is Guid id && ids.Contains(id)).ToArray()
            );
        }
        var old = await CurrentSources(d.Id, ct);
        var sourceIds = sources.Select(x => x.Id).ToHashSet();
        foreach (var link in old.Where(x => !sourceIds.Contains(x.SourceId)))
            db.Remove(link);
        foreach (var source in sources)
        {
            var link = old.SingleOrDefault(x => x.SourceId == source.Id);
            if (link == null)
            {
                link = new() { DocumentId = d.Id, SourceId = source.Id };
                db.Add(link);
            }
            link.Active = !PrivateBuyerDraft(d);
            link.DirectQuotationRootId =
                link.Active && d.Kind == "Order" && source.Kind == "Quotation" ? source.RootId : null;
        }
        await CheckAncestors(d, ct);
    }
}
