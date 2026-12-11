using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    public async Task<MemberQuotationPage> MemberQuotationCandidatesAsync(
        Guid buyer,
        string? search,
        int page,
        CancellationToken ct
    )
    {
        const int pageSize = 12;
        Need(page is >= 1 and <= 10000, "PAGE_INVALID", 400);
        var query = SalesListQuery(buyer, "Quotation", null, null, null, null, null, false, null, buyerOnly: true);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            Need(term.Length <= 200, "FILTER_INVALID", 400);
            query = query.Where(q =>
                q.Number.Contains(term)
                || q.SellerName.Contains(term)
                || db.Rfqs.Any(r => r.Id == q.RfqId && r.BuyerId == buyer && r.Subject.Contains(term))
            );
        }
        var count = await query.CountAsync(ct);
        var items = await SalesListOrder(query)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(q => new MemberQuotationCandidate(
                q.Id,
                q.Number,
                q.SellerName,
                q.State,
                q.Currency,
                q.Total,
                db.Rfqs.Where(r => r.Id == q.RfqId && r.BuyerId == buyer).Select(r => r.Subject).FirstOrDefault()
            ))
            .ToArrayAsync(ct);
        return new(items, (int)Math.Ceiling(count / (double)pageSize));
    }

    public async Task<IReadOnlyList<MemberQuotationComparison>> CompareMemberQuotationsAsync(
        Guid buyer,
        Guid[] ids,
        CancellationToken ct
    )
    {
        Need(ids.Length is >= 2 and <= 4 && ids.Distinct().Count() == ids.Length, "COMPARISON_SELECTION_INVALID", 400);
        var quotes = await SalesListQuery(
                buyer,
                "Quotation",
                null,
                null,
                null,
                null,
                null,
                false,
                null,
                buyerOnly: true
            )
            .Where(q => ids.Contains(q.Id))
            .Select(q => new
            {
                q.Id,
                PublicSupplierId = db
                    .SellerProfiles.Where(s => s.Id == q.SellerProfileId && s.Status == SellerProfileStatus.Published)
                    .Select(s => (Guid?)s.Id)
                    .FirstOrDefault(),
            })
            .ToDictionaryAsync(q => q.Id, ct);
        Need(quotes.Count == ids.Length, "COMPARISON_QUOTATION_UNAVAILABLE", 404);

        var result = new List<MemberQuotationComparison>(ids.Length);
        foreach (var id in ids)
        {
            var quote = await GetAsync(buyer, id, ct);
            Need(
                quote.State is "Published" or "Accepted" or "Declined" or "Closed" or "Superseded",
                "COMPARISON_QUOTATION_UNAVAILABLE",
                404
            );
            var terms = new MemberQuotationTerms(
                quote.Id,
                quote.Number,
                quote.SellerName,
                quote.State,
                quote.Currency,
                quote.Total,
                quote.ValidUntil,
                quote.DeliveryMode,
                quote.DeliveryLeadDays,
                quote.QuotedDeliveryOn,
                quote.Incoterm,
                quote.IncotermPlace,
                quote.Destination,
                quote.PaymentTerms,
                quote.PaymentScheduleTerms,
                quote
                    .Lines.Select(l => new MemberQuotationLine(
                        l.Id,
                        l.Name,
                        l.Unit,
                        l.Specifications,
                        l.Quantity,
                        l.UnitPrice
                    ))
                    .ToArray()
            );
            result.Add(new(terms, quotes[id].PublicSupplierId));
        }
        return result;
    }

    public async Task<IReadOnlyList<MemberFollowUp>> ExpiringQuotationFollowUpsAsync(Guid seller, CancellationToken ct)
    {
        var now = Now;
        var until = now.AddDays(7);
        var published = VisibleDocuments(seller)
            .Where(q => q.BuyerId != seller && q.Kind == "Quotation" && q.State == "Published");
        return await published
            .Where(q =>
                q.ValidUntil > now
                && q.ValidUntil <= until
                && !published.Any(newer => newer.RootId == q.RootId && newer.Revision > q.Revision)
            )
            .OrderBy(q => q.ValidUntil)
            .ThenBy(q => q.Id)
            .Take(10)
            .Select(q => new MemberFollowUp(q.Id, q.Number, q.BuyerName, "", q.ValidUntil))
            .ToArrayAsync(ct);
    }
}
