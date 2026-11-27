using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Services;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class TradeService(
    VygoDbContext db,
    IOnboardingService onboarding,
    IConfiguration config,
    TimeProvider clock
) : ITradeService
{
    private DateTimeOffset Now => clock.GetUtcNow();

    private static void Require(bool value, string code, int status = 400)
    {
        if (!value)
            throw new TradeException(code, status);
    }

    private int FreeLimit => Math.Clamp(config.GetValue("Trade:FreeMonthlyRfqLimit", 3), 1, 100);
    private int MemberLimit =>
        Math.Max(FreeLimit, Math.Clamp(config.GetValue("Trade:MemberMonthlyRfqLimit", 30), 1, 1000));

    private static bool Active(MemberAccount? account, DateTimeOffset now) => account?.MemberUntil > now;

    private static DateTimeOffset MonthStart(DateTimeOffset now) => new(now.Year, now.Month, 1, 0, 0, 0, TimeSpan.Zero);

    private void Event(Guid owner, string action) =>
        db.MembershipEvents.Add(
            new()
            {
                OwnerId = owner,
                Action = action,
                CreatedAt = Now,
            }
        );

    private Task LockAccount(Guid owner, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            DECLARE @lockResult int;
            EXEC @lockResult = sys.sp_getapplock @Resource = {"vygo:trade:" + owner},
                @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 10000;
            IF @lockResult < 0 THROW 51001, 'Trade account is busy. Retry the same request.', 1;
            """,
            ct
        );

    private async Task Save(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new TradeException("REQUEST_CHANGED", 409);
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 or 1205 })
        {
            throw new TradeException("REQUEST_CHANGED", 409);
        }
    }

    public async Task<MembershipResponse> MembershipAsync(Guid owner, CancellationToken ct)
    {
        var now = Now;
        var account = await db.MemberAccounts.AsNoTracking().SingleOrDefaultAsync(x => x.OwnerId == owner, ct);
        var active = Active(account, now);
        var start = MonthStart(now);
        var end = start.AddMonths(1);
        var used = await UsedRfq(owner, start, end, ct);
        return new(
            active ? "MemberDemo" : "Free",
            active,
            active ? account!.MemberUntil : null,
            used,
            active ? MemberLimit : FreeLimit,
            active ? 20 : 5,
            active,
            start.ToString("yyyy-MM", CultureInfo.InvariantCulture)
        );
    }

    public async Task<MembershipResponse> ActivateAsync(Guid owner, ActivateMemberRequest request, CancellationToken ct)
    {
        Require(request.ConfirmDemo, "DEMO_CONFIRMATION_REQUIRED");
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await LockAccount(owner, ct);
        var account = await db.MemberAccounts.SingleOrDefaultAsync(x => x.OwnerId == owner, ct);
        if (account is null)
        {
            account = new() { OwnerId = owner };
            db.MemberAccounts.Add(account);
        }
        if (!Active(account, Now))
        {
            account.MemberUntil = Now.AddDays(30);
            Event(owner, "DemoActivated");
        }
        await Save(ct);
        await tx.CommitAsync(ct);
        return await MembershipAsync(owner, ct);
    }

    private async Task<string> BuyerCompanyName(Guid owner, CancellationToken ct)
    {
        var json = await db
            .OnboardingRecords.AsNoTracking()
            .Where(x => x.OwnerId == owner && x.Role == "Buyer")
            .Select(x => x.DraftJson)
            .SingleOrDefaultAsync(ct);
        var companyName = CompanyNameFromBuyerProfile(json);
        if (companyName is not null)
            return companyName;
        var user = await db.Users.AsNoTracking().SingleAsync(x => x.Id == owner, ct);
        return string.IsNullOrWhiteSpace(user.CompanyName) ? user.DisplayName : user.CompanyName.Trim();
    }

    private static string? CompanyNameFromBuyerProfile(string? json)
    {
        if (json is null)
            return null;
        using var draft = JsonDocument.Parse(json);
        return
            draft.RootElement.ValueKind == JsonValueKind.Object
            && draft.RootElement.TryGetProperty("profile", out var profile)
            && profile.ValueKind == JsonValueKind.Object
            && profile.TryGetProperty("companyName", out var company)
            && company.ValueKind == JsonValueKind.String
            && !string.IsNullOrWhiteSpace(company.GetString())
            ? company.GetString()!.Trim()
            : null;
    }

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

    private IQueryable<Rfq> Owned(Guid owner)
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

    public async Task<RfqResponse> ActAsync(Guid owner, Guid id, RfqActionRequest request, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockRfqWorkflow(ct);
        var rfq =
            await Owned(owner).Include(x => x.Seller).Include(x => x.Events).SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new TradeException("RFQ_NOT_FOUND", 404);
        await LockAccount(rfq.BuyerId, ct);
        if (
            request.RequestKey != Guid.Empty
            && await ReplayRfq(owner, request.RequestKey, new { id, request }, ct) is Guid previous
        )
            return await GetAsync(owner, previous, ct);
        Require(request.ExpectedVersion == Convert.ToBase64String(rfq.RowVersion), "REQUEST_CHANGED", 409);
        var buyer = rfq.BuyerId == owner;
        if (request.Action == "ConfirmFulfillment")
            throw new TradeException("USE_ORDER_FULFILLMENT", 410);
        if (request.Action == "Submit")
        {
            Require(rfq.Kind != "Sample", "SAMPLE_WORKFLOW_RETIRED", 410);
            Require(buyer && rfq.Status == "Draft", "RFQ_ACTION_FORBIDDEN", 403);
            rfq.BuyerName = await BuyerCompanyName(owner, ct);
            await ValidateRfqSubmission(rfq, ct);
            await RequireRfqQuota(owner, ct);
            db.Add(
                new MarketplaceNotice
                {
                    UserId = rfq.Seller.OwnerUserId,
                    RfqId = rfq.Id,
                    Title = "RFQ Submit · " + rfq.Number,
                    CreatedAt = Now,
                }
            );
            rfq.Status = "Open";
            rfq.SubmittedAt = Now;
            rfq.UpdatedAt = Now;
            Snapshot(rfq);
            db.RfqEvents.Add(
                new()
                {
                    RfqId = id,
                    ActorId = owner,
                    ActorRole = "Buyer",
                    Action = "Submit",
                    Message = request.Message.Trim(),
                    CreatedAt = Now,
                }
            );
            Event(owner, "RfqSubmitted");
            RememberRfq(owner, request.RequestKey, new { id, request }, id);
            await Save(ct);
            await tx.CommitAsync(ct);
            return await GetAsync(owner, id, ct);
        }
        Require(
            request.Action == "Message"
                || (buyer ? request.Action is "Cancel" or "Close" : request.Action is "Respond" or "Decline"),
            "RFQ_ACTION_FORBIDDEN",
            403
        );
        Require(rfq.Status is "Draft" or "Open" or "Submitted" or "Responded", "RFQ_CLOSED", 409);
        Require(rfq.Status != "Draft" || buyer && request.Action == "Cancel", "RFQ_STATE_INVALID", 409);
        Require(buyer || rfq.Seller.Status != SellerProfileStatus.Suspended, "SELLER_SUSPENDED", 409);
        Require(request.Action != "Close" || rfq.Status is "Open" or "Responded", "RFQ_STATE_INVALID", 409);
        Require(request.Message.Trim().Length is >= 3 and <= 3000 && rfq.Events.Count < 100, "RFQ_MESSAGE_INVALID");
        if (rfq.Status != "Draft")
            db.Add(
                new MarketplaceNotice
                {
                    UserId = buyer ? rfq.Seller.OwnerUserId : rfq.BuyerId,
                    RfqId = rfq.Id,
                    Title = "RFQ " + request.Action + " · " + rfq.Number,
                    CreatedAt = Now,
                }
            );
        rfq.Status = request.Action switch
        {
            "Message" => rfq.Status,
            "Respond" => rfq.Status == "Open" ? "Open" : "Responded",
            "Decline" => "Declined",
            "Cancel" => "Cancelled",
            _ => "Closed",
        };
        rfq.UpdatedAt = Now;
        db.RfqEvents.Add(
            new()
            {
                Rfq = rfq,
                ActorId = owner,
                ActorRole = buyer ? "Buyer" : "Seller",
                Action = request.Action,
                Message = request.Message.Trim(),
                CreatedAt = Now,
            }
        );
        RememberRfq(owner, request.RequestKey, new { id, request }, id);
        await Save(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(owner, id, ct);
    }

    public async Task<MatchingResponse> MatchAsync(
        Guid buyer,
        CancellationToken ct,
        bool? requireVerifiedL3Scope = null
    )
    {
        await onboarding.ExpireAsync(ct);
        var record = await db
            .OnboardingRecords.AsNoTracking()
            .SingleOrDefaultAsync(x => x.OwnerId == buyer && x.Role == "Buyer" && x.Completed, ct);
        Require(record is not null, "BUYER_ONBOARDING_REQUIRED", 409);
        using var json = JsonDocument.Parse(record!.DraftJson);
        Require(
            json.RootElement.TryGetProperty("profile", out var p) && p.ValueKind == JsonValueKind.Object,
            "BUYER_ONBOARDING_REQUIRED",
            409
        );
        static string Text(JsonElement e, string key) =>
            e.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : "";
        var categories = BuyerCategoryPolicy.Read(p);
        Require(
            categories.Length > 0 && int.TryParse(Text(p, "verificationLevel"), out _),
            "BUYER_ONBOARDING_REQUIRED",
            409
        );
        var level = int.Parse(Text(p, "verificationLevel"), CultureInfo.InvariantCulture);
        Require(level is >= 0 and <= 3, "BUYER_ONBOARDING_REQUIRED", 409);
        var strictScope =
            requireVerifiedL3Scope
            ?? (p.TryGetProperty("requireVerifiedL3Scope", out var strict) && strict.ValueKind == JsonValueKind.True);
        var membership = await MembershipAsync(buyer, ct);
        var sellers = await db
            .SellerProfiles.AsNoTracking()
            .Include(x => x.Categories)
            .Include(x => x.Markets)
            .Where(x =>
                x.Status == SellerProfileStatus.Published
                && x.OwnerUserId != buyer
                && x.TrustLevel >= level
                && (
                    x.Categories.Any(c => categories.Contains(c.CategoryCode))
                    || db.Products.Any(product =>
                        product.SellerProfileId == x.Id
                        && product.Status == ProductStatus.Published
                        && categories.Contains(product.CategoryCode)
                    )
                )
            )
            .ToListAsync(ct);
        var ids = sellers.Select(x => x.Id).ToArray();
        var ownerIds = sellers.Select(x => x.OwnerUserId).ToArray();
        var priorityOwners = (
            await db
                .MemberAccounts.AsNoTracking()
                .Where(x => ownerIds.Contains(x.OwnerId) && x.MemberUntil > Now)
                .Select(x => x.OwnerId)
                .ToListAsync(ct)
        ).ToHashSet();
        var products = await db
            .Products.AsNoTracking()
            .Where(x =>
                ids.Contains(x.SellerProfileId)
                && x.Status == ProductStatus.Published
                && categories.Contains(x.CategoryCode)
            )
            .ToListAsync(ct);
        var grants = await db
            .VerificationCases.AsNoTracking()
            .Where(x =>
                ids.Contains(x.SellerProfileId)
                && x.RequestedLevel >= 2
                && x.Status == "Approved"
                && (x.ValidUntil == null || x.ValidUntil > Now)
            )
            .ToListAsync(ct);
        var country = Text(p, "country");
        var eu = new[]
        {
            "AT",
            "BE",
            "BG",
            "HR",
            "CY",
            "CZ",
            "DK",
            "EE",
            "FI",
            "FR",
            "DE",
            "GR",
            "HU",
            "IE",
            "IT",
            "LV",
            "LT",
            "LU",
            "MT",
            "NL",
            "PL",
            "PT",
            "RO",
            "SK",
            "SI",
            "ES",
            "SE",
        };
        var destination = Text(p, "destination").ToUpperInvariant();
        var l3Destination = destination.Length > 0 ? destination : country.ToUpperInvariant();
        var destinationMapped = l3Destination == "EU" || L3ScopePolicy.IsCountry(l3Destination);
        var market =
            !destinationMapped ? ""
            : l3Destination == "EU" || eu.Contains(l3Destination) ? "EU"
            : l3Destination;
        var quantity = decimal.TryParse(
            Text(p, "quantity"),
            NumberStyles.Float,
            CultureInfo.InvariantCulture,
            out var q
        )
            ? q
            : 0;
        var unit = Text(p, "unit");
        var requested =
            p.TryGetProperty("certificates", out var certs) && certs.ValueKind == JsonValueKind.Array
                ? certs
                    .EnumerateArray()
                    .Where(v => v.ValueKind == JsonValueKind.String)
                    .Select(v => v.GetString()!)
                    .ToArray()
                : [];
        var scopedL3 = grants
            .Where(g => g.RequestedLevel == 3 && L3ScopePolicy.Matches(g.SnapshotJson, categories, l3Destination))
            .ToArray();
        if (strictScope)
            sellers = sellers.Where(s => scopedL3.Any(g => g.SellerProfileId == s.Id)).ToList();
        var matches = sellers
            .Select(s =>
            {
                var reasons = categories
                    .Where(category =>
                        s.Categories.Any(c => c.CategoryCode == category)
                        || products.Any(product => product.SellerProfileId == s.Id && product.CategoryCode == category)
                    )
                    .Select(category => new MatchReason("Category", category))
                    .ToList();
                reasons.Add(new("Trust", "L" + s.TrustLevel, s.TrustLevel >= 2));
                var warnings = new List<string> { "CategorySelfDeclared" };
                var score = 100;
                if (priorityOwners.Contains(s.OwnerUserId))
                    reasons.Add(new("MemberPriority", "MemberDemo"));
                if (market != "" && s.Markets.Any(m => m.MarketCode == market))
                {
                    score += 10;
                    if (membership.AdvancedMatching)
                        reasons.Add(new("Market", market));
                }
                var ownProducts = products.Where(x => x.SellerProfileId == s.Id).ToArray();
                decimal? Needed(string productUnit) =>
                    productUnit == unit ? quantity
                    : productUnit == "kg" && unit == "tons" ? quantity * 1000
                    : productUnit == "tons" && unit == "kg" ? quantity / 1000
                    : null;
                var capacity = ownProducts.Any(x =>
                    Needed(x.Unit) is decimal n && n >= x.MinQuantity && x.MonthlyCapacity >= n
                );
                if (capacity)
                {
                    score += 20;
                    if (membership.AdvancedMatching)
                        reasons.Add(new("Quantity", quantity + " " + unit));
                }
                else
                    warnings.Add("QuantityNotConfirmed");
                var relevantL3 = scopedL3
                    .Where(g => g.SellerProfileId == s.Id)
                    .OrderByDescending(g => g.CreatedAt)
                    .FirstOrDefault();
                var categoryL3 = grants
                    .Where(g =>
                        g.SellerProfileId == s.Id
                        && g.RequestedLevel == 3
                        && L3ScopePolicy.MatchesCategory(g.SnapshotJson, categories)
                    )
                    .OrderByDescending(g => g.CreatedAt)
                    .FirstOrDefault();
                var l3Match =
                    relevantL3 is not null ? "Full"
                    : categoryL3 is not null ? "Category"
                    : "None";
                if (relevantL3 is not null)
                {
                    score += 30;
                    reasons.Add(new("L3ScopeMatch", L3ScopePolicy.Scope(relevantL3.SnapshotJson), true));
                }
                else if (categoryL3 is not null)
                {
                    score += 15;
                    reasons.Add(new("L3CategoryMatch", L3ScopePolicy.Scope(categoryL3.SnapshotJson), true));
                }
                var displayedScope =
                    s.TrustLevel == 3
                        ? relevantL3 is null
                            ? null
                            : L3ScopePolicy.Scope(relevantL3.SnapshotJson)
                        : s.VerificationScope;
                if (s.TrustLevel == 3 && relevantL3 is null)
                    warnings.Add("L3ScopeNotConfirmed");
                if (membership.AdvancedMatching && displayedScope is not null)
                    reasons.Add(new("ReviewedScope", displayedScope, true));
                // Certification requirements are not inferred from a category or a global trust badge.
                if (requested.Length > 0)
                    warnings.Add("RequestedCertificatesNeedScopeReview");
                if (membership.AdvancedMatching)
                {
                    foreach (var grant in grants.Where(g => g.SellerProfileId == s.Id && g.RequestedLevel == 2))
                    {
                        using var snapshot = JsonDocument.Parse(grant.SnapshotJson);
                        if (
                            !snapshot.RootElement.TryGetProperty("certificates", out var grantCerts)
                            || grantCerts.ValueKind != JsonValueKind.Array
                        )
                            continue;
                        var reviews = CertificateVerificationPolicy
                            .History(grant)
                            .GroupBy(r => r.CertificateId)
                            .Select(g => g.Last())
                            .Where(r => r.Outcome == "Verified")
                            .ToDictionary(r => r.CertificateId);
                        foreach (var cert in grantCerts.EnumerateArray())
                        {
                            var name = Text(cert, "name");
                            if (
                                requested.Any(r =>
                                    BusinessDocumentVerifier.Normalize(r) == BusinessDocumentVerifier.Normalize(name)
                                ) && reviews.TryGetValue(Text(cert, "id"), out var review)
                            )
                            {
                                score += 5;
                                reasons.Add(new("CertificateReviewed", name + ": " + review.Scope, true));
                            }
                        }
                    }
                }
                if (market == "")
                    warnings.Add("DestinationNotMapped");
                warnings.Add("NotExportEligibility");
                return new MatchResponse(
                    s.Id,
                    s.DisplayName,
                    s.Province,
                    s.TrustLevel,
                    membership.AdvancedMatching ? score : 100,
                    displayedScope,
                    relevantL3?.ValidUntil ?? (s.TrustLevel == 3 ? null : s.VerificationValidUntil),
                    reasons,
                    warnings
                )
                {
                    AvatarDataUrl = s.AvatarDataUrl,
                    L3Match = l3Match,
                    ActiveL3ScopeCount = grants.Count(g => g.SellerProfileId == s.Id && g.RequestedLevel == 3),
                };
            })
            .OrderByDescending(x => x.L3Match == "Full")
            .ThenByDescending(x => x.L3Match == "Category")
            .ThenByDescending(x => x.TrustLevel)
            .ThenByDescending(x => x.Reasons.Any(r => r.Code == "MemberPriority"))
            .ThenByDescending(x => x.Score)
            .ThenBy(x => x.SellerId)
            .ToArray();
        Event(buyer, membership.AdvancedMatching ? "AdvancedMatchingViewed" : "BasicMatchingViewed");
        await Save(ct);
        return new(
            matches.Take(membership.MatchingLimit).ToArray(),
            matches.Length,
            membership.MatchingLimit,
            membership.AdvancedMatching,
            "2026-11-26-l3-scope-preference",
            categories[0],
            level
        )
        {
            Categories = categories,
            RequireVerifiedL3Scope = strictScope,
        };
    }
}
