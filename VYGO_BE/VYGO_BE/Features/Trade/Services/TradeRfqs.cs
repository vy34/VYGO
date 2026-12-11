using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class TradeService
{
    private RfqResponse Map(Rfq r, Guid owner, bool hasCommercialDocuments = false) =>
        new(
            r.Id,
            r.SellerProfileId,
            r.BuyerName,
            r.SellerName,
            r.Subject,
            r.Message,
            JsonSerializer.Deserialize<RfqItemRequest[]>(r.ItemsJson) ?? [],
            r.Status,
            Convert.ToBase64String(r.RowVersion),
            r.CreatedAt,
            r.UpdatedAt,
            r.Events.OrderBy(x => x.CreatedAt)
                .ThenBy(x => x.Id)
                .Select(e => new RfqEventResponse(e.ActorRole, e.Action, e.Message, e.CreatedAt))
                .ToArray(),
            r.BuyerId == owner
        )
        {
            Kind = r.Kind,
            Terms = string.IsNullOrEmpty(r.TermsJson) ? null : JsonSerializer.Deserialize<RfqTerms>(r.TermsJson),
            HasCommercialDocuments = hasCommercialDocuments,
            Number = r.Number.Length > 0 ? r.Number : "RFQ-" + r.Id.ToString("N").ToUpperInvariant(),
            Revision = r.Revision,
            SubmittedAt = r.SubmittedAt,
            AllowedActions = RfqActions(r, owner),
        };

    private IQueryable<Rfq> Owned(Guid owner) => VisibleRfqs(db, owner);

    internal static IQueryable<Rfq> VisibleRfqs(VygoDbContext db, Guid owner)
    {
        var organizations = db.Set<SalesTeamMember>()
            .Where(x => x.UserId == owner && x.Active && x.Accepted)
            .Select(x => x.OrganizationId);
        return db.Rfqs.Where(x =>
            x.BuyerId == owner
            || (x.Seller.OwnerUserId == owner || organizations.Contains(x.Seller.OwnerUserId))
                && x.Status != "Draft"
                && (x.SubmittedAt != null || x.Number == "")
        );
    }

    public async Task<RfqResponse> CreateAsync(Guid buyer, CreateRfqRequest request, CancellationToken ct)
    {
        Require(request.RequestKey != Guid.Empty && request.SellerId != Guid.Empty, "RFQ_INVALID");
        Require(request.Kind != "Sample", "SAMPLE_WORKFLOW_RETIRED", 410);
        Require(request.Kind == "Quotation", "RFQ_INVALID");
        Require(
            request.Kind != "Sample" || request.Items.Length == 1 && request.Items[0].ProductId.HasValue,
            "RFQ_INVALID"
        );
        Require(
            request.Subject.Trim().Length is >= 3 and <= 200
                && request.Message.Trim().Length is >= 10 and <= 3000
                && request.Items.Length is >= 1 and <= 20,
            "RFQ_INVALID"
        );
        Require(
            request.Items.All(i =>
                i.Name.Trim().Length is >= 2 and <= 200
                && i.Quantity is >= .001m and <= 1_000_000_000
                && decimal.Round(i.Quantity, 3) == i.Quantity
                && i.Unit is "kg" or "tons" or "containers" or "pieces" or "boxes"
                && i.Specifications.Length <= 1000
            ),
            "RFQ_INVALID"
        );
        var items = request
            .Items.Select(i => new RfqItemRequest
            {
                ProductId = i.ProductId,
                Name = i.Name.Trim(),
                Quantity = i.Quantity,
                Unit = i.Unit,
                Specifications = i.Specifications.Trim(),
            })
            .ToArray();
        var fingerprintBody =
            request.Kind == "Sample"
                ? JsonSerializer.Serialize(
                    new
                    {
                        request.SellerId,
                        Subject = request.Subject.Trim(),
                        Message = request.Message.Trim(),
                        Items = items,
                        request.Kind,
                    }
                )
                : JsonSerializer.Serialize(
                    new
                    {
                        request.SellerId,
                        Subject = request.Subject.Trim(),
                        Message = request.Message.Trim(),
                        Items = items,
                    }
                );
        if (request.Terms is not null)
        {
            fingerprintBody += JsonSerializer.Serialize(request.Terms);
        }
        var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(fingerprintBody)));
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await LockRfqWorkflow(ct);
        await LockAccount(buyer, ct);
        var existing = await db
            .Rfqs.Include(x => x.Events)
            .SingleOrDefaultAsync(x => x.BuyerId == buyer && x.RequestKey == request.RequestKey, ct);
        if (existing is not null)
        {
            Require(existing.RequestFingerprint == fingerprint, "REQUEST_KEY_REUSED", 409);
            await tx.CommitAsync(ct);
            return Map(existing, buyer);
        }
        var seller = await db.SellerProfiles.SingleOrDefaultAsync(
            x => x.Id == request.SellerId && x.Status == SellerProfileStatus.Published,
            ct
        );
        Require(
            request.Terms?.ResponseDeadline is null || request.Terms.ResponseDeadline > Now,
            "RFQ_DEADLINE_INVALID"
        );
        Require(seller is not null, "SELLER_UNAVAILABLE", 404);
        Require(seller!.OwnerUserId != buyer, "SELF_RFQ_FORBIDDEN", 403);
        Require(
            await db.OnboardingRecords.AnyAsync(x => x.OwnerId == buyer && x.Role == "Buyer" && x.Completed, ct),
            "BUYER_ONBOARDING_REQUIRED",
            409
        );
        var account = await db.MemberAccounts.SingleOrDefaultAsync(x => x.OwnerId == buyer, ct);
        if (account is null)
        {
            account = new() { OwnerId = buyer };
            db.MemberAccounts.Add(account);
        }
        // A transaction-owned SQL lock serializes quota/activation/idempotency across API instances.
        var start = MonthStart(Now);
        var end = start.AddMonths(1);
        var used = await UsedRfq(buyer, start, end, ct);
        var limit = Active(account, Now) ? MemberLimit : FreeLimit;
        if (used >= limit)
        {
            Event(buyer, "RfqLimitReached");
            await Save(ct);
            await tx.CommitAsync(ct);
            throw new TradeException("RFQ_LIMIT_REACHED", 409);
        }
        foreach (var item in items.Where(i => i.ProductId is not null))
        {
            var product = await db.Products.SingleOrDefaultAsync(
                p => p.Id == item.ProductId && p.SellerProfileId == seller.Id && p.Status == ProductStatus.Published,
                ct
            );
            Require(product is not null, "PRODUCT_UNAVAILABLE", 404);
            if (request.Kind == "Sample")
                Require(
                    JsonSerializer
                        .Deserialize<VYGO.Api.Features.Catalog.Contracts.ProductContent>(product!.ContentJson)
                        ?.SamplesAvailable == true,
                    "SAMPLES_UNAVAILABLE",
                    409
                );
        }
        var rfq = new Rfq
        {
            BuyerId = buyer,
            SellerProfileId = seller.Id,
            Seller = seller,
            BuyerName = await BuyerCompanyName(buyer, ct),
            SellerName = seller.DisplayName,
            RequestKey = request.RequestKey,
            RequestFingerprint = fingerprint,
            Kind = request.Kind,
            Status = "Open",
            Subject = request.Subject.Trim(),
            Message = request.Message.Trim(),
            ItemsJson = JsonSerializer.Serialize(items),
            TermsJson = request.Terms is null ? "" : JsonSerializer.Serialize(request.Terms),
            CreatedAt = Now,
            UpdatedAt = Now,
            SubmittedAt = Now,
            Number = await NextRfqNumber(ct),
        };
        await ValidateRfqSubmission(rfq, ct);
        db.Rfqs.Add(rfq);
        Snapshot(rfq);
        db.RfqEvents.Add(
            new()
            {
                Rfq = rfq,
                ActorId = buyer,
                ActorRole = "Buyer",
                Action = "Submit",
                Message = rfq.Message,
                CreatedAt = Now,
            }
        );
        db.Add(
            new MarketplaceNotice
            {
                UserId = seller.OwnerUserId,
                RfqId = rfq.Id,
                Title = "RFQ Submit · " + rfq.Number,
                CreatedAt = Now,
            }
        );
        Event(buyer, "RfqSubmitted");
        await Save(ct);
        await tx.CommitAsync(ct);
        return Map(rfq, buyer);
    }

    public async Task<RfqPage> ListAsync(
        Guid owner,
        int page,
        CancellationToken ct,
        string? kind = null,
        string? status = null,
        string? search = null,
        RfqColumnFilters? columns = null
    )
    {
        Require(page is >= 1 and <= 10000, "PAGE_INVALID");
        Require(kind is null or "Quotation" or "Sample", "FILTER_INVALID");
        Require(
            status
                is null
                    or "Draft"
                    or "Open"
                    or "Submitted"
                    or "Responded"
                    or "Declined"
                    or "Cancelled"
                    or "Closed"
                    or "Completed",
            "FILTER_INVALID"
        );
        var query = Owned(owner).AsNoTracking();
        if (kind is not null)
            query = query.Where(x => x.Kind == kind);
        if (status is not null)
            query = query.Where(x => x.Status == status);
        if (!string.IsNullOrWhiteSpace(search))
        {
            Require(search.Length <= 200, "FILTER_INVALID");
            var term = search.Trim();
            query = query.Where(x =>
                x.Number.Contains(term)
                || x.Subject.Contains(term)
                || x.BuyerName.Contains(term)
                || x.SellerName.Contains(term)
            );
        }
        if (columns is not null)
        {
            Require(
                columns.CreatedFrom is null
                    || columns.CreatedBefore is null
                    || columns.CreatedFrom < columns.CreatedBefore,
                "FILTER_INVALID"
            );
            if (columns.CreatedFrom is DateTimeOffset from)
                query = query.Where(x => x.CreatedAt >= from);
            if (columns.CreatedBefore is DateTimeOffset before)
                query = query.Where(x => x.CreatedAt < before);
            Require(
                new[] { columns.Number, columns.Partner, columns.Subject, columns.Item, columns.Currency }.All(x =>
                    x is null || x.Length <= 200
                ),
                "FILTER_INVALID"
            );
            if (!string.IsNullOrWhiteSpace(columns.Currency))
            {
                var currency = columns.Currency.Trim().ToUpperInvariant();
                Require(currency is "VND" or "USD" or "EUR", "FILTER_INVALID");
                var matchingIds = db.Database.SqlQuery<Guid>(
                    $"""
                    SELECT r.[Id] AS [Value] FROM [Rfqs] r
                    WHERE JSON_VALUE(CASE WHEN ISJSON(r.[TermsJson]) = 1 THEN r.[TermsJson] ELSE NULL END, '$.Currency') = {currency}
                    """
                );
                query = query.Where(x => matchingIds.Contains(x.Id));
            }
            if (!string.IsNullOrWhiteSpace(columns.Item))
            {
                var term = columns.Item.Trim();
                var matchingIds = db.Database.SqlQuery<Guid>(
                    $"""
                    SELECT r.[Id] AS [Value] FROM [Rfqs] r
                    WHERE EXISTS (
                        SELECT 1 FROM OPENJSON(r.[ItemsJson])
                        WITH ([Name] nvarchar(200) '$.Name') i
                        WHERE CHARINDEX({term}, i.[Name]) > 0
                    )
                    """
                );
                query = query.Where(x => matchingIds.Contains(x.Id));
            }
            if (!string.IsNullOrWhiteSpace(columns.Number))
            {
                var term = columns.Number.Trim();
                query = query.Where(x => x.Number == term);
            }
            if (!string.IsNullOrWhiteSpace(columns.Partner))
            {
                var term = columns.Partner.Trim();
                query = query.Where(x => (x.BuyerId == owner ? x.SellerName : x.BuyerName).Contains(term));
            }
            if (!string.IsNullOrWhiteSpace(columns.Subject))
            {
                var term = columns.Subject.Trim();
                query = query.Where(x => x.Subject.Contains(term));
            }
        }
        var count = await query.CountAsync(ct);
        var rows = await query
            .Include(x => x.Events)
            .OrderByDescending(x => x.UpdatedAt)
            .ThenBy(x => x.Id)
            .Skip((page - 1) * 12)
            .Take(12)
            .ToListAsync(ct);
        var ids = rows.Select(x => x.Id).ToArray();
        var commercial = await db.Set<SalesDocument>()
            .Where(x => ids.Contains(x.RfqId) && x.State != "Cancelled")
            .Select(x => x.RfqId)
            .Distinct()
            .ToArrayAsync(ct);
        return new(
            await WithQuotationProgress(rows.Select(x => Map(x, owner, commercial.Contains(x.Id))).ToArray(), ct),
            page,
            (int)Math.Ceiling(count / 12d),
            count
        );
    }

    public async Task<RfqResponse> GetAsync(Guid owner, Guid id, CancellationToken ct)
    {
        var rfq =
            await Owned(owner).AsNoTracking().Include(x => x.Events).SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new TradeException("RFQ_NOT_FOUND", 404);
        var mapped = Map(
            rfq,
            owner,
            await db.Set<SalesDocument>().AnyAsync(x => x.RfqId == id && x.State != "Cancelled", ct)
        );
        return await EnrichRfq((await WithQuotationProgress([mapped], ct))[0], ct);
    }
}
