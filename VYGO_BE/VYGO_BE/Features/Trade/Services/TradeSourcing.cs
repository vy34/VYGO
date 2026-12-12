using System.Data;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class TradeService
{
    private const int SourcingPageSize = 12;

    private static readonly Expression<Func<SourcingRequest, SourcingRequestSummary>> SourcingSummary = r =>
        new(
            r.Id,
            r.ProductName,
            r.CategoryCode,
            r.Quantity,
            r.Unit,
            r.Destination,
            r.NeededOn,
            r.Details,
            r.CreatedAt,
            r.ClosedAt
        );

    private static readonly Func<SourcingRequest, SourcingRequestSummary> MapSourcingRequest =
        SourcingSummary.Compile();

    private IQueryable<SourcingRequest> BuyerSourcingRequests(Guid buyer) =>
        db.Set<SourcingRequest>().Where(r => r.BuyerId == buyer);

    private IQueryable<SourcingRequest> OpenOpportunities(Guid seller, Guid profile)
    {
        var categories = db.Set<SellerCategory>()
            .Where(c => c.SellerId == profile)
            .Select(c => c.CategoryCode)
            .Union(
                db.Products.Where(p => p.SellerProfileId == profile && p.Status == ProductStatus.Published)
                    .Select(p => p.CategoryCode)
            );
        return db.Set<SourcingRequest>()
            .Where(r => r.ClosedAt == null && r.BuyerId != seller && categories.Contains(r.CategoryCode));
    }

    private void SourcingNotice(Guid user, Guid request, string title, DateTimeOffset now) =>
        db.Add(
            new MarketplaceNotice
            {
                UserId = user,
                SourcingRequestId = request,
                Title = title,
                CreatedAt = now,
            }
        );

    public async Task<BuyerSourcingRequestPage> BuyerSourcingRequestsAsync(
        Guid buyer,
        int page,
        int months,
        CancellationToken ct
    )
    {
        Require(page is >= 1 and <= 10000, "PAGE_INVALID");
        Require(months is 0 or 6 or 12, "FILTER_INVALID");
        var query = BuyerSourcingRequests(buyer).AsNoTracking();
        var openId = await query.Where(r => r.ClosedAt == null).Select(r => (Guid?)r.Id).SingleOrDefaultAsync(ct);
        if (months != 0)
        {
            var start = TradeReportingPeriod.StartOfMonths(Now, months);
            query = query.Where(r => r.CreatedAt >= start);
        }
        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(r => r.ClosedAt == null)
            .ThenByDescending(r => r.CreatedAt)
            .ThenBy(r => r.Id)
            .Skip((page - 1) * SourcingPageSize)
            .Take(SourcingPageSize)
            .Select(r => new
            {
                Request = r,
                ProposalCount = db.Set<SourcingProposal>().Count(p => p.RequestId == r.Id),
            })
            .ToArrayAsync(ct);
        var items = rows.Select(r => MapSourcingRequest(r.Request) with { ProposalCount = r.ProposalCount }).ToArray();
        return new(openId, items, (int)Math.Ceiling(total / (double)SourcingPageSize));
    }

    public async Task<BuyerSourcingRequestDetail> BuyerSourcingDetailAsync(Guid buyer, Guid id, CancellationToken ct)
    {
        var request =
            await BuyerSourcingRequests(buyer).Where(r => r.Id == id).Select(SourcingSummary).SingleOrDefaultAsync(ct)
            ?? throw new TradeException("SOURCING_NOT_FOUND", 404);
        var proposals = await (
            from proposal in db.Set<SourcingProposal>()
            where proposal.RequestId == id
            join rfq in db.Rfqs.Where(r => r.BuyerId == buyer)
                on new { Key = proposal.Id, proposal.SellerProfileId } equals new
                {
                    Key = rfq.RequestKey,
                    rfq.SellerProfileId,
                }
                into matches
            from rfq in matches.DefaultIfEmpty()
            orderby proposal.CreatedAt, proposal.Id
            select new BuyerSourcingProposal(
                proposal.Id,
                proposal.SellerProfileId,
                proposal.Seller.DisplayName,
                proposal.Seller.Status == SellerProfileStatus.Published,
                proposal.Note,
                proposal.CreatedAt,
                rfq == null ? null : rfq.Id,
                rfq == null ? null : rfq.Status
            )
        ).ToArrayAsync(ct);
        return new(request, proposals);
    }

    public async Task<SourcingRequestSummary> OpenSourcingAsync(
        Guid buyer,
        OpenSourcingRequest request,
        CancellationToken ct
    )
    {
        Require(request.RequestKey != Guid.Empty, "REQUEST_KEY_REQUIRED");
        Require(
            request.ProductName.Trim().Length >= 3
                && request.Details.Trim().Length >= 10
                && !string.IsNullOrWhiteSpace(request.Destination)
                && decimal.Round(request.Quantity, 3) == request.Quantity,
            "SOURCING_INVALID"
        );

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await LockAccount(buyer, ct);
        var previous = await BuyerSourcingRequests(buyer)
            .AsNoTracking()
            .SingleOrDefaultAsync(r => r.Id == request.RequestKey, ct);
        if (previous != null)
        {
            Require(
                previous.ProductName == request.ProductName.Trim()
                    && previous.CategoryCode == request.CategoryCode
                    && previous.Quantity == request.Quantity
                    && previous.Unit == request.Unit
                    && previous.Market == request.Market
                    && previous.Destination == request.Destination.Trim()
                    && previous.NeededOn == request.NeededOn
                    && previous.Details == request.Details.Trim(),
                "REQUEST_KEY_REUSED",
                409
            );
            return MapSourcingRequest(previous);
        }
        Require(
            !await BuyerSourcingRequests(buyer).AnyAsync(r => r.ClosedAt == null, ct),
            "SOURCING_ALREADY_OPEN",
            409
        );
        Require(
            await db.OnboardingRecords.AnyAsync(r => r.OwnerId == buyer && r.Role == "Buyer" && r.Completed, ct),
            "BUYER_ONBOARDING_REQUIRED",
            409
        );
        Require(
            await db.SupplierCategories.AnyAsync(c => c.Code == request.CategoryCode, ct),
            "SOURCING_CATEGORY_INVALID"
        );

        var now = Now;
        var row = new SourcingRequest
        {
            Id = request.RequestKey,
            BuyerId = buyer,
            ProductName = request.ProductName.Trim(),
            CategoryCode = request.CategoryCode,
            Quantity = request.Quantity,
            Unit = request.Unit,
            Market = request.Market,
            Destination = request.Destination.Trim(),
            NeededOn = request.NeededOn,
            Details = request.Details.Trim(),
            CreatedAt = now,
        };
        db.Add(row);
        var recipients = await db
            .SellerProfiles.AsNoTracking()
            .Where(s =>
                s.Status == SellerProfileStatus.Published
                && s.OwnerUserId != buyer
                && db.MemberAccounts.Any(a => a.OwnerId == s.OwnerUserId && a.MemberUntil > now)
                && (
                    s.Categories.Any(c => c.CategoryCode == row.CategoryCode)
                    || db.Products.Any(p =>
                        p.SellerProfileId == s.Id
                        && p.Status == ProductStatus.Published
                        && p.CategoryCode == row.CategoryCode
                    )
                )
            )
            .Select(s => s.OwnerUserId)
            .Distinct()
            .ToArrayAsync(ct);
        foreach (var recipient in recipients)
            SourcingNotice(recipient, row.Id, "SourcingOpportunity", now);

        await Save(ct);
        await tx.CommitAsync(ct);
        return MapSourcingRequest(row);
    }

    public async Task<SourcingRequestSummary> CloseSourcingAsync(Guid buyer, Guid id, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await LockAccount(buyer, ct);
        var row =
            await BuyerSourcingRequests(buyer).SingleOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new TradeException("SOURCING_NOT_FOUND", 404);
        row.ClosedAt ??= Now;
        await Save(ct);
        await tx.CommitAsync(ct);
        return MapSourcingRequest(row);
    }

    private Task<Guid?> PublishedSourcingProfile(Guid seller, CancellationToken ct) =>
        db
            .SellerProfiles.Where(s => s.OwnerUserId == seller && s.Status == SellerProfileStatus.Published)
            .Select(s => (Guid?)s.Id)
            .SingleOrDefaultAsync(ct);

    public async Task<SellerSourcingOpportunityPage> SellerSourcingOpportunitiesAsync(
        Guid seller,
        int page,
        Guid? id,
        CancellationToken ct
    )
    {
        Require(page is >= 1 and <= 10000, "PAGE_INVALID");
        var profile = await PublishedSourcingProfile(seller, ct);
        if (profile is null)
            return new(false, [], 0);

        var query = OpenOpportunities(seller, profile.Value).AsNoTracking();
        if (id is Guid target)
            query = query.Where(r => r.Id == target);
        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(r => r.CreatedAt)
            .ThenBy(r => r.Id)
            .Skip((page - 1) * SourcingPageSize)
            .Take(SourcingPageSize)
            .Select(SourcingSummary)
            .ToArrayAsync(ct);
        if (rows.Length == 0)
            return new(true, [], (int)Math.Ceiling(total / (double)SourcingPageSize));

        var ids = rows.Select(r => r.Id).ToArray();
        var categories = rows.Select(r => r.CategoryCode).Distinct().ToArray();
        var proposals = await db.Set<SourcingProposal>()
            .Where(p => p.SellerProfileId == profile && ids.Contains(p.RequestId))
            .Select(p => p.RequestId)
            .ToArrayAsync(ct);
        var products = await db
            .Products.Where(p =>
                p.SellerProfileId == profile
                && p.Status == ProductStatus.Published
                && categories.Contains(p.CategoryCode)
                && p.MonthlyCapacity != null
            )
            .Select(p => new
            {
                p.CategoryCode,
                p.Unit,
                p.MinQuantity,
                p.MonthlyCapacity,
            })
            .ToArrayAsync(ct);
        var items = rows.Select(r => new SellerSourcingOpportunity(
                r,
                products.Any(p =>
                    p.CategoryCode == r.CategoryCode
                    && QuantityInUnit(r.Quantity, r.Unit, p.Unit) is decimal n
                    && n >= p.MinQuantity
                    && n <= p.MonthlyCapacity
                ),
                proposals.Contains(r.Id)
            ))
            .ToArray();
        return new(true, items, (int)Math.Ceiling(total / (double)SourcingPageSize));
    }

    private static decimal? QuantityInUnit(decimal quantity, string unit, string targetUnit) =>
        unit == targetUnit ? quantity
        : unit == "tons" && targetUnit == "kg" ? quantity * 1000
        : unit == "kg" && targetUnit == "tons" ? quantity / 1000
        : null;

    public async Task<Guid> SendSourcingProposalAsync(
        Guid seller,
        Guid id,
        SourcingProposalRequest request,
        CancellationToken ct
    )
    {
        var profile =
            await PublishedSourcingProfile(seller, ct) ?? throw new TradeException("SOURCING_PROFILE_REQUIRED", 409);
        var buyer =
            await OpenOpportunities(seller, profile)
                .Where(r => r.Id == id)
                .Select(r => (Guid?)r.BuyerId)
                .SingleOrDefaultAsync(ct) ?? throw new TradeException("SOURCING_NOT_FOUND", 404);

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await LockAccount(buyer, ct);
        var existing = await db.Set<SourcingProposal>()
            .Where(p => p.RequestId == id && p.SellerProfileId == profile)
            .Select(p => (Guid?)p.Id)
            .SingleOrDefaultAsync(ct);
        if (existing is Guid previous)
            return previous;
        Require(
            await PublishedSourcingProfile(seller, ct) == profile
                && await OpenOpportunities(seller, profile).AnyAsync(r => r.Id == id, ct),
            "SOURCING_NOT_FOUND",
            404
        );

        var now = Now;
        var proposal = new SourcingProposal
        {
            RequestId = id,
            SellerProfileId = profile,
            Note = request.Note?.Trim() ?? "",
            CreatedAt = now,
        };
        db.Add(proposal);
        SourcingNotice(buyer, id, "SourcingProposal", now);
        await Save(ct);
        await tx.CommitAsync(ct);
        return proposal.Id;
    }

    public async Task<SourcingInvitation> CreateSourcingRfqDraftAsync(
        Guid buyer,
        Guid id,
        Guid proposalId,
        CancellationToken ct
    )
    {
        var selection =
            await (
                from request in BuyerSourcingRequests(buyer).AsNoTracking()
                where request.Id == id
                join proposal in db.Set<SourcingProposal>().AsNoTracking() on request.Id equals proposal.RequestId
                where proposal.Id == proposalId
                select new { Request = request, proposal.SellerProfileId }
            ).SingleOrDefaultAsync(ct) ?? throw new TradeException("SOURCING_NOT_FOUND", 404);
        var saved = await db
            .Rfqs.Where(r =>
                r.BuyerId == buyer && r.RequestKey == proposalId && r.SellerProfileId == selection.SellerProfileId
            )
            .Select(r => (Guid?)r.Id)
            .SingleOrDefaultAsync(ct);
        if (saved is Guid existing)
            return new(existing);

        var item = selection.Request;
        var draft = await SaveDraftAsync(
            buyer,
            null,
            new SaveRfqDraftRequest
            {
                RequestKey = proposalId,
                SellerId = selection.SellerProfileId,
                Subject = item.ProductName,
                Message = item.Details,
                Items =
                [
                    new()
                    {
                        Name = item.ProductName,
                        Unit = item.Unit,
                        Quantity = item.Quantity,
                    },
                ],
                Terms = new()
                {
                    Market = item.Market,
                    Currency = item.Market == "Domestic" ? "VND" : "",
                    Destination = item.Destination,
                    NeededOn = item.NeededOn,
                },
            },
            ct
        );
        return new(draft.Id);
    }
}
