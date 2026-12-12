using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Onboarding.Services;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Workspace.Services;

public sealed record CustomerMoney(string Currency, decimal Amount);

/// <summary>Saved purchasing needs and the subset of criteria categories that match the seller.</summary>
public sealed record CustomerDeclaredDemand(
    string Quantity,
    string Unit,
    string Frequency,
    IReadOnlyList<RecommendationCategory>? Categories = null,
    IReadOnlyList<string>? RequestedCategoryCodes = null
);

public sealed record CustomerDocument(
    Guid Id,
    string Number,
    string Title,
    string State,
    DateTimeOffset At,
    decimal? Total,
    string? Currency,
    DateTimeOffset? ValidUntil
);

public sealed record SellerCustomerLead(
    Guid BuyerId,
    string CompanyName,
    string? Country,
    /// <summary>Prospect, Requested, Quoted or Customer: the furthest point reached with this seller.</summary>
    string Stage,
    /// <summary>RespondRequest, FollowUpQuote, FulfillOrder, Reconnect, Connect, ContinueChat or Nurture.</summary>
    string NextAction,
    IReadOnlyList<RecommendationCategory> Categories,
    IReadOnlyList<string> MatchingProducts,
    int MarketOrders,
    DateTimeOffset? LastMarketPurchaseAt,
    int OpenRequests,
    int TotalRequests,
    CustomerDocument? LatestRequest,
    int PendingQuotes,
    int WonQuotes,
    int LostQuotes,
    CustomerDocument? LatestQuote,
    int ActiveOrders,
    int CompletedOrders,
    IReadOnlyList<CustomerMoney> CompletedValue,
    DateTimeOffset? LastOrderAt,
    CustomerDeclaredDemand? DeclaredDemand,
    Guid? ConversationId,
    bool CanConnect,
    DateTimeOffset? LastActivityAt
);

public sealed record SellerDemand(
    Guid Id,
    string ProductName,
    RecommendationCategory Category,
    decimal Quantity,
    string Unit,
    string Destination,
    DateOnly? NeededOn,
    DateTimeOffset CreatedAt,
    bool QuantityFits,
    bool ProposalSent
);

public sealed record SellerCustomerSummary(
    int Total,
    int Prospects,
    int Requested,
    int Quoted,
    int Customers,
    int RepeatCustomers,
    int NeedAction,
    int OpenDemands
);

public sealed record SellerCustomerInsights(
    bool HasPublishedProfile,
    bool DemandsLocked,
    SellerCustomerSummary Summary,
    IReadOnlyList<SellerCustomerLead> Leads,
    IReadOnlyList<SellerDemand> Demands
);

/// <summary>
/// Combines the seller's pipeline with buyers whose saved criteria or completed purchases match their products.
/// Other sellers' names, prices and quantities stay private.
/// </summary>
public sealed class SellerCustomerInsightsService(
    VygoDbContext db,
    TimeProvider clock,
    PurchaseRecommendations recommendations
)
{
    private const int LeadLimit = 200;
    private const int DemandLimit = 8;
    private static readonly TimeSpan ReconnectAfter = TimeSpan.FromDays(90);
    private static readonly string[] Inactive = ["Superseded", "Cancelled", "Draft"];
    private static readonly string[] OpenRfq = ["Open", "Submitted"];
    private static readonly string[] LiveRfq = ["Open", "Submitted", "Responded"];

    public async Task<SellerCustomerInsights> GetAsync(Guid seller, int demandMonths, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var profile = await db
            .SellerProfiles.AsNoTracking()
            .Where(s => s.OwnerUserId == seller)
            .Select(s => new { s.Id, s.Status })
            .SingleOrDefaultAsync(ct);
        var published = profile?.Status == SellerProfileStatus.Published;

        // Categories the seller can serve right now (published products) and declares on the storefront.
        var products = profile is null
            ? []
            : await db
                .Products.AsNoTracking()
                .Where(p => p.SellerProfileId == profile.Id && p.Status == ProductStatus.Published)
                .Select(p => new
                {
                    p.Id,
                    p.NameVi,
                    p.NameEn,
                    p.CategoryCode,
                    p.Unit,
                    p.MinQuantity,
                    p.MonthlyCapacity,
                })
                .ToArrayAsync(ct);
        var productCategories = products.Select(p => p.CategoryCode).ToHashSet();
        var declaredCategories = profile is null
            ? []
            : await db.Set<SellerCategory>()
                .AsNoTracking()
                .Where(c => c.SellerId == profile.Id)
                .Select(c => c.CategoryCode)
                .ToArrayAsync(ct);

        // ---- Pipeline with this seller --------------------------------------------------------------
        var rfqs = profile is null
            ? []
            : await db
                .Rfqs.AsNoTracking()
                .Where(r => r.SellerProfileId == profile.Id && r.Status != "Draft" && r.BuyerId != seller)
                .Select(r => new
                {
                    r.Id,
                    r.BuyerId,
                    r.BuyerName,
                    r.Number,
                    r.Subject,
                    r.Status,
                    At = r.SubmittedAt ?? r.CreatedAt,
                    r.UpdatedAt,
                })
                .ToArrayAsync(ct);
        var documents = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Where(d =>
                d.OrganizationId == seller
                && d.BuyerId != seller
                && (d.Kind == "Quotation" || d.Kind == "Order")
                && !Inactive.Contains(d.State)
            )
            .Select(d => new
            {
                d.Id,
                d.RootId,
                d.RfqId,
                d.BuyerId,
                d.BuyerName,
                d.Kind,
                d.Number,
                d.State,
                d.Total,
                d.Currency,
                d.ValidUntil,
                d.CompletedAt,
                d.CreatedAt,
                d.UpdatedAt,
            })
            .ToArrayAsync(ct);
        // Keep the latest revision of each document chain.
        documents = documents.GroupBy(d => (d.Kind, d.RootId)).Select(g => g.MaxBy(d => d.UpdatedAt)!).ToArray();
        var orderIds = documents.Where(d => d.Kind == "Order").Select(d => d.Id).ToArray();
        var orderCategories = await (
            from line in db.Set<SalesLine>().AsNoTracking()
            where orderIds.Contains(line.DocumentId)
            let category = line.PurchasedCategoryCode
                ?? db.Products.Where(p => p.Id == line.ProductId).Select(p => p.CategoryCode).FirstOrDefault()
            where category != null
            select new { line.DocumentId, Category = category! }
        )
            .Distinct()
            .ToArrayAsync(ct);

        // ---- Buyers active elsewhere in the seller's categories ------------------------------------
        var market =
            published && productCategories.Count > 0
                ? await (
                    from order in db.Set<SalesDocument>().AsNoTracking()
                    where
                        order.Kind == "Order"
                        && order.State == "Closed"
                        && order.CompletedAt != null
                        && order.BuyerId != seller
                        && order.OrganizationId != seller
                    join buyer in db.Users.AsNoTracking() on order.BuyerId equals buyer.Id
                    where
                        !buyer.BusinessSuspended
                        && db.UserRoles.Any(ur =>
                            ur.UserId == buyer.Id
                            && db.Roles.Any(role => role.Id == ur.RoleId && role.Name == UserRoles.Buyer)
                        )
                    from line in order.Lines
                    where line.CompletedAcceptedQuantity > 0
                    let category = line.PurchasedCategoryCode
                        ?? db.Products.Where(p => p.Id == line.ProductId).Select(p => p.CategoryCode).FirstOrDefault()
                    where category != null && productCategories.Contains(category)
                    select new
                    {
                        OrderId = order.Id,
                        order.BuyerId,
                        CompletedAt = order.CompletedAt!.Value,
                        Category = category!,
                    }
                )
                    .Distinct()
                    .ToArrayAsync(ct)
                : [];

        var criteria = published ? await recommendations.MatchBuyerCriteriaAsync(seller, productCategories, ct) : [];
        var buyerIds = rfqs.Select(r => r.BuyerId)
            .Concat(documents.Select(d => d.BuyerId))
            .Concat(market.Select(m => m.BuyerId))
            .Concat(criteria.Keys)
            .Distinct()
            .ToArray();

        var people = await db
            .Users.AsNoTracking()
            .Where(u => buyerIds.Contains(u.Id))
            .Select(u => new
            {
                u.Id,
                u.CompanyName,
                u.DisplayName,
                u.BusinessSuspended,
                Profile = db
                    .OnboardingRecords.Where(r => r.OwnerId == u.Id && r.Role == UserRoles.Buyer && r.Completed)
                    .Select(r => r.DraftJson)
                    .FirstOrDefault(),
            })
            .ToDictionaryAsync(u => u.Id, ct);
        var conversations = profile is null ? new Dictionary<Guid, Guid>() : (
                await db.Set<SupplierConversation>()
                    .AsNoTracking()
                    .Where(c => c.SellerProfileId == profile.Id && buyerIds.Contains(c.BuyerId))
                    .Select(c => new
                    {
                        c.BuyerId,
                        c.Id,
                        c.UpdatedAt,
                    })
                    .ToArrayAsync(ct)
            ).GroupBy(c => c.BuyerId).ToDictionary(g => g.Key, g => g.MaxBy(c => c.UpdatedAt)!.Id);

        var categoryCodes = market
            .Select(m => m.Category)
            .Concat(orderCategories.Select(c => c.Category))
            .Concat(productCategories)
            .Distinct()
            .ToArray();
        var categoryNames = await db
            .SupplierCategories.AsNoTracking()
            .Where(c => categoryCodes.Contains(c.Code))
            .ToDictionaryAsync(c => c.Code, ct);
        RecommendationCategory Category(string code) =>
            categoryNames.TryGetValue(code, out var c) ? new(c.Code, c.NameVi, c.NameEn) : new(code, code, code);
        int Sort(string code) => categoryNames.TryGetValue(code, out var c) ? c.SortOrder : int.MaxValue;

        var leads = new List<SellerCustomerLead>();
        foreach (var buyerId in buyerIds)
        {
            people.TryGetValue(buyerId, out var person);
            var buyerRfqs = rfqs.Where(r => r.BuyerId == buyerId).OrderByDescending(r => r.At).ToArray();
            var quotes = documents
                .Where(d => d.BuyerId == buyerId && d.Kind == "Quotation")
                .OrderByDescending(d => d.UpdatedAt)
                .ToArray();
            var orders = documents
                .Where(d => d.BuyerId == buyerId && d.Kind == "Order")
                .OrderByDescending(d => d.CreatedAt)
                .ToArray();
            var purchases = market.Where(m => m.BuyerId == buyerId).ToArray();
            criteria.TryGetValue(buyerId, out var criteriaMatch);
            var matchesBuyer = purchases.Length > 0 || criteriaMatch is not null;
            var inPipeline = buyerRfqs.Length > 0 || quotes.Length > 0 || orders.Length > 0;
            if (person is null || (!inPipeline && (person.BusinessSuspended || !matchesBuyer)))
                continue;

            var pendingQuotes = quotes
                .Where(q => q.State == "Published" && (q.ValidUntil == null || q.ValidUntil > now))
                .ToArray();
            var wonQuotes = quotes.Count(q => q.State == "Accepted");
            var lostQuotes = quotes.Count(q =>
                q.State is "Declined" || (q.State == "Published" && q.ValidUntil != null && q.ValidUntil <= now)
            );
            var answered = quotes.Where(q => q.State is "Published" or "Accepted").Select(q => q.RfqId).ToHashSet();
            var awaitingResponse = buyerRfqs.Count(r => OpenRfq.Contains(r.Status) && !answered.Contains(r.Id));
            var completed = orders.Where(o => o.State == "Closed" && o.CompletedAt != null).ToArray();
            var active = orders.Count(o => o.State is not ("Closed" or "Declined"));
            var lastOrderAt =
                orders.Length == 0 ? (DateTimeOffset?)null : orders.Max(o => o.CompletedAt ?? o.CreatedAt);
            var lastMarket = purchases.Length == 0 ? (DateTimeOffset?)null : purchases.Max(p => p.CompletedAt);
            var lastActivity = new[]
            {
                buyerRfqs.Length == 0 ? null : (DateTimeOffset?)buyerRfqs.Max(r => r.UpdatedAt),
                quotes.Length == 0 ? null : quotes.Max(q => q.UpdatedAt),
                orders.Length == 0 ? null : orders.Max(o => o.UpdatedAt),
                lastMarket,
                criteriaMatch?.UpdatedAt,
            }.Max();

            var stage =
                orders.Length > 0 ? "Customer"
                : pendingQuotes.Length > 0 || wonQuotes > 0 ? "Quoted"
                : buyerRfqs.Length > 0 || quotes.Length > 0 ? "Requested"
                : "Prospect";
            conversations.TryGetValue(buyerId, out var conversationId);
            var hasConversation = conversations.ContainsKey(buyerId);
            var canConnect = !inPipeline && published && !person.BusinessSuspended && matchesBuyer;
            var nextAction =
                awaitingResponse > 0 ? "RespondRequest"
                : pendingQuotes.Length > 0 ? "FollowUpQuote"
                : active > 0 ? "FulfillOrder"
                : completed.Length > 0 && lastOrderAt < now - ReconnectAfter ? "Reconnect"
                : !inPipeline && !hasConversation && canConnect ? "Connect"
                : hasConversation && !inPipeline ? "ContinueChat"
                : "Nurture";

            var codes = purchases
                .Select(p => p.Category)
                .Concat(orderCategories.Where(c => orders.Any(o => o.Id == c.DocumentId)).Select(c => c.Category))
                .Concat(criteriaMatch?.Categories ?? [])
                .Distinct()
                .OrderBy(Sort)
                .ThenBy(c => c)
                .ToArray();
            var matching = products
                .Where(p => codes.Contains(p.CategoryCode))
                .Select(p => p.NameVi)
                .Distinct()
                .Take(4)
                .ToArray();

            var latestRfq = buyerRfqs.FirstOrDefault();
            var latestQuote = quotes.FirstOrDefault();
            var json = Profile(person.Profile);
            var demand = criteriaMatch is null
                ? json.Demand
                : (json.Demand ?? new("", "", "")) with
                {
                    Categories = criteriaMatch.Categories.OrderBy(Sort).ThenBy(c => c).Select(Category).ToArray(),
                    RequestedCategoryCodes = criteriaMatch.RequestedCategoryCodes,
                };
            leads.Add(
                new(
                    buyerId,
                    json.CompanyName
                        ?? NonEmpty(person.CompanyName)
                        ?? NonEmpty(latestRfq?.BuyerName)
                        ?? NonEmpty(quotes.FirstOrDefault()?.BuyerName ?? orders.FirstOrDefault()?.BuyerName)
                        ?? person.DisplayName,
                    json.Country,
                    stage,
                    nextAction,
                    codes.Select(Category).ToArray(),
                    matching,
                    purchases.Select(p => p.OrderId).Distinct().Count(),
                    lastMarket,
                    buyerRfqs.Count(r => LiveRfq.Contains(r.Status)),
                    buyerRfqs.Length,
                    latestRfq is null
                        ? null
                        : new(
                            latestRfq.Id,
                            latestRfq.Number,
                            latestRfq.Subject,
                            latestRfq.Status,
                            latestRfq.At,
                            null,
                            null,
                            null
                        ),
                    pendingQuotes.Length,
                    wonQuotes,
                    lostQuotes,
                    latestQuote is null
                        ? null
                        : new(
                            latestQuote.Id,
                            latestQuote.Number,
                            "",
                            latestQuote.State == "Published" && latestQuote.ValidUntil <= now
                                ? "Expired"
                                : latestQuote.State,
                            latestQuote.UpdatedAt,
                            latestQuote.Total,
                            latestQuote.Currency,
                            latestQuote.ValidUntil
                        ),
                    active,
                    completed.Length,
                    completed
                        .GroupBy(o => o.Currency)
                        .Select(g => new CustomerMoney(g.Key, g.Sum(o => o.Total)))
                        .OrderByDescending(m => m.Amount)
                        .ToArray(),
                    lastOrderAt,
                    demand,
                    hasConversation ? conversationId : null,
                    canConnect,
                    lastActivity
                )
            );
        }

        var ordered = leads
            .OrderBy(l => ActionRank(l.NextAction))
            .ThenByDescending(l => l.LastActivityAt)
            .ThenBy(l => l.BuyerId)
            .ToArray();

        // ---- Open sourcing demand (anonymous, member feature) ---------------------------------------
        var demandCategories = productCategories.Concat(declaredCategories).Distinct().ToArray();
        var openDemands =
            published && demandCategories.Length > 0
                ? db.Set<SourcingRequest>()
                    .AsNoTracking()
                    .Where(r => r.ClosedAt == null && r.BuyerId != seller && demandCategories.Contains(r.CategoryCode))
                : null;
        if (openDemands is not null && demandMonths > 0)
        {
            var start = TradeReportingPeriod.StartOfMonths(now, demandMonths);
            openDemands = openDemands.Where(r => r.CreatedAt >= start);
        }
        var demandTotal = openDemands is null ? 0 : await openDemands.CountAsync(ct);
        var member = await db.MemberAccounts.AnyAsync(a => a.OwnerId == seller && a.MemberUntil > now, ct);
        var demands = Array.Empty<SellerDemand>();
        if (member && openDemands is not null && demandTotal > 0)
        {
            var rows = await openDemands
                .OrderByDescending(r => r.CreatedAt)
                .ThenBy(r => r.Id)
                .Take(DemandLimit)
                .Select(r => new
                {
                    r.Id,
                    r.ProductName,
                    r.CategoryCode,
                    r.Quantity,
                    r.Unit,
                    r.Destination,
                    r.NeededOn,
                    r.CreatedAt,
                })
                .ToArrayAsync(ct);
            var ids = rows.Select(r => r.Id).ToArray();
            var proposed = (
                await db.Set<SourcingProposal>()
                    .AsNoTracking()
                    .Where(p => p.SellerProfileId == profile!.Id && ids.Contains(p.RequestId))
                    .Select(p => p.RequestId)
                    .ToArrayAsync(ct)
            ).ToHashSet();
            var missing = rows.Select(r => r.CategoryCode)
                .Where(c => !categoryNames.ContainsKey(c))
                .Distinct()
                .ToArray();
            if (missing.Length > 0)
                foreach (
                    var c in await db
                        .SupplierCategories.AsNoTracking()
                        .Where(c => missing.Contains(c.Code))
                        .ToArrayAsync(ct)
                )
                    categoryNames[c.Code] = c;
            demands = rows.Select(r => new SellerDemand(
                    r.Id,
                    r.ProductName,
                    Category(r.CategoryCode),
                    r.Quantity,
                    r.Unit,
                    r.Destination,
                    r.NeededOn,
                    r.CreatedAt,
                    products.Any(p =>
                        p.CategoryCode == r.CategoryCode
                        && p.MonthlyCapacity != null
                        && QuantityInUnit(r.Quantity, r.Unit, p.Unit) is decimal n
                        && n >= p.MinQuantity
                        && n <= p.MonthlyCapacity
                    ),
                    proposed.Contains(r.Id)
                ))
                .ToArray();
        }

        var summary = new SellerCustomerSummary(
            ordered.Length,
            ordered.Count(l => l.Stage == "Prospect"),
            ordered.Count(l => l.Stage == "Requested"),
            ordered.Count(l => l.Stage == "Quoted"),
            ordered.Count(l => l.Stage == "Customer"),
            ordered.Count(l => l.CompletedOrders >= 2),
            ordered.Count(l => l.NextAction is "RespondRequest" or "FollowUpQuote" or "Reconnect" or "Connect"),
            demandTotal
        );
        return new(published, !member, summary, ordered.Take(LeadLimit).ToArray(), demands);
    }

    private static int ActionRank(string action) =>
        action switch
        {
            "RespondRequest" => 0,
            "FollowUpQuote" => 1,
            "Connect" => 2,
            "Reconnect" => 3,
            "FulfillOrder" => 4,
            "ContinueChat" => 5,
            _ => 6,
        };

    private static string? NonEmpty(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static decimal? QuantityInUnit(decimal quantity, string unit, string targetUnit) =>
        unit == targetUnit ? quantity
        : unit == "tons" && targetUnit == "kg" ? quantity * 1000
        : unit == "kg" && targetUnit == "tons" ? quantity / 1000
        : null;

    private static (string? CompanyName, string? Country, CustomerDeclaredDemand? Demand) Profile(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
            return default;
        try
        {
            using var draft = JsonDocument.Parse(json);
            if (
                draft.RootElement.ValueKind != JsonValueKind.Object
                || !draft.RootElement.TryGetProperty("profile", out var p)
                || p.ValueKind != JsonValueKind.Object
            )
                return default;
            string Text(string key) =>
                p.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : "";
            var quantity = Text("quantity");
            var frequency = Text("frequency");
            var categories = BuyerCategoryPolicy.Read(p);
            return (
                NonEmpty(Text("companyName")),
                NonEmpty(Text("country")),
                quantity == "" && frequency == "" && categories.Length == 0
                    ? null
                    : new(quantity, Text("unit"), frequency, RequestedCategoryCodes: categories)
            );
        }
        catch (JsonException)
        {
            return default;
        }
    }
}
