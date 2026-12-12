using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Onboarding.Services;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

public sealed record RecommendationCategory(string Code, string NameVi, string NameEn);

public sealed record BuyerRecommendation(
    Guid BuyerId,
    string CompanyName,
    IReadOnlyList<RecommendationCategory> Categories
);

public sealed class PurchaseRecommendations(VygoDbContext db, TimeProvider clock)
{
    internal sealed record BuyerCriteriaMatch(
        string[] Categories,
        string[] RequestedCategoryCodes,
        DateTimeOffset UpdatedAt
    );

    private sealed record BuyerCriteria(string[] Categories, int MinimumTrust, bool RequireL3Scope, string Destination);

    private sealed class Purchase
    {
        public Guid OrderId { get; init; }
        public Guid BuyerId { get; init; }
        public DateTimeOffset CompletedAt { get; init; }
        public required string Category { get; init; }
    }

    private IQueryable<Purchase> CompletedPurchases() =>
        from order in db.Set<SalesDocument>().AsNoTracking()
        where order.Kind == "Order" && order.State == "Closed" && order.CompletedAt != null
        from line in order.Lines
        where line.CompletedAcceptedQuantity > 0
        let category = line.PurchasedCategoryCode
            ?? db.Products.Where(p => p.Id == line.ProductId).Select(p => p.CategoryCode).FirstOrDefault()
        where category != null
        select new Purchase
        {
            OrderId = order.Id,
            BuyerId = order.BuyerId,
            CompletedAt = order.CompletedAt!.Value,
            Category = category,
        };

    private IQueryable<ApplicationUser> AvailableBuyers() =>
        from buyer in db.Users.AsNoTracking()
        join userRole in db.UserRoles on buyer.Id equals userRole.UserId
        join role in db.Roles on userRole.RoleId equals role.Id
        where !buyer.BusinessSuspended && role.Name == UserRoles.Buyer
        select buyer;

    private IQueryable<Purchase> MatchingPurchases(Guid seller) =>
        from purchase in CompletedPurchases()
        where
            purchase.BuyerId != seller
            && AvailableBuyers().Any(b => b.Id == purchase.BuyerId)
            && db.Products.Any(p =>
                p.Seller.OwnerUserId == seller
                && p.Seller.Status == SellerProfileStatus.Published
                && p.Status == ProductStatus.Published
                && p.CategoryCode == purchase.Category
            )
        select purchase;

    public Task<string[]> PurchasedCategoriesAsync(Guid buyer, CancellationToken ct) =>
        CompletedPurchases().Where(p => p.BuyerId == buyer).Select(p => p.Category).Distinct().ToArrayAsync(ct);

    public async Task<bool> CanStartAsync(Guid seller, Guid buyer, CancellationToken ct)
    {
        if (await MatchingPurchases(seller).AnyAsync(p => p.BuyerId == buyer, ct))
            return true;

        var productCategories = await db
            .Products.AsNoTracking()
            .Where(p =>
                p.Seller.OwnerUserId == seller
                && p.Seller.Status == SellerProfileStatus.Published
                && p.Status == ProductStatus.Published
            )
            .Select(p => p.CategoryCode)
            .Distinct()
            .ToArrayAsync(ct);
        return (await MatchBuyerCriteriaAsync(seller, productCategories.ToHashSet(), ct, buyer)).ContainsKey(buyer);
    }

    internal async Task<Dictionary<Guid, BuyerCriteriaMatch>> MatchBuyerCriteriaAsync(
        Guid seller,
        IReadOnlySet<string> productCategories,
        CancellationToken ct,
        Guid? buyerId = null
    )
    {
        if (productCategories.Count == 0)
            return [];

        var supplier = await db
            .SellerProfiles.AsNoTracking()
            .Where(p => p.OwnerUserId == seller && p.Status == SellerProfileStatus.Published)
            .Select(p => new { p.Id, p.TrustLevel })
            .SingleOrDefaultAsync(ct);
        if (supplier is null)
            return [];

        var now = clock.GetUtcNow();
        var scopes = await db
            .VerificationCases.AsNoTracking()
            .Where(v =>
                v.SellerProfileId == supplier.Id
                && v.RequestedLevel == 3
                && v.Status == "Approved"
                && (v.ValidUntil == null || v.ValidUntil > now)
            )
            .Select(v => v.SnapshotJson)
            .ToArrayAsync(ct);
        var profiles = db
            .OnboardingRecords.AsNoTracking()
            .Where(r =>
                r.OwnerId != seller
                && r.Role == UserRoles.Buyer
                && r.Completed
                && AvailableBuyers().Any(b => b.Id == r.OwnerId)
            );
        if (buyerId is Guid id)
            profiles = profiles.Where(r => r.OwnerId == id);

        var matches = new Dictionary<Guid, BuyerCriteriaMatch>();
        await foreach (
            var record in profiles
                .Select(r => new
                {
                    r.OwnerId,
                    r.DraftJson,
                    r.UpdatedAt,
                })
                .AsAsyncEnumerable()
                .WithCancellation(ct)
        )
        {
            var criteria = ReadCriteria(record.DraftJson);
            if (criteria is null || criteria.MinimumTrust > supplier.TrustLevel)
                continue;

            var categories = criteria
                .Categories.Where(category =>
                    productCategories.Contains(category)
                    && (
                        !criteria.RequireL3Scope
                        || scopes.Any(scope => L3ScopePolicy.Matches(scope, [category], criteria.Destination))
                    )
                )
                .ToArray();
            if (categories.Length > 0)
                matches.Add(record.OwnerId, new(categories, criteria.Categories, record.UpdatedAt));
        }
        return matches;
    }

    private static BuyerCriteria? ReadCriteria(string json)
    {
        try
        {
            using var draft = JsonDocument.Parse(json);
            if (
                draft.RootElement.ValueKind != JsonValueKind.Object
                || !draft.RootElement.TryGetProperty("profile", out var profile)
                || profile.ValueKind != JsonValueKind.Object
            )
                return null;

            var level = L3ScopePolicy.Text(profile, "verificationLevel").Trim();
            var minimumTrust = 0;
            if (
                level.Length > 0
                && (
                    !int.TryParse(level, NumberStyles.Integer, CultureInfo.InvariantCulture, out minimumTrust)
                    || minimumTrust is < 0 or > 3
                )
            )
                return null;

            var strict =
                profile.TryGetProperty("requireVerifiedL3Scope", out var value)
                && value.ValueKind == JsonValueKind.True;
            var destination = L3ScopePolicy.Text(profile, "destination").Trim();
            if (destination.Length == 0)
                destination = L3ScopePolicy.Text(profile, "country").Trim();
            return new(BuyerCategoryPolicy.Read(profile), minimumTrust, strict, destination.ToUpperInvariant());
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public async Task<IReadOnlyList<BuyerRecommendation>> BuyersAsync(Guid seller, CancellationToken ct)
    {
        var matches = MatchingPurchases(seller);
        var ranked = await matches
            .Select(p => new
            {
                p.OrderId,
                p.BuyerId,
                p.CompletedAt,
            })
            .Distinct()
            .GroupBy(p => p.BuyerId)
            .Select(group => new
            {
                BuyerId = group.Key,
                Latest = group.Max(p => p.CompletedAt),
                Count = group.Count(),
            })
            .OrderByDescending(x => x.Latest)
            .ThenByDescending(x => x.Count)
            .ThenBy(x => x.BuyerId)
            .Take(3)
            .ToArrayAsync(ct);
        if (ranked.Length == 0)
            return [];

        var ids = ranked.Select(x => x.BuyerId).ToArray();
        var details = await AvailableBuyers()
            .Where(b => ids.Contains(b.Id))
            .Select(b => new
            {
                b.Id,
                b.CompanyName,
                Profile = db
                    .OnboardingRecords.Where(r => r.OwnerId == b.Id && r.Role == UserRoles.Buyer && r.Completed)
                    .Select(r => r.DraftJson)
                    .FirstOrDefault(),
            })
            .ToDictionaryAsync(b => b.Id, ct);
        var categories = await (
            from match in matches
            where ids.Contains(match.BuyerId)
            join category in db.SupplierCategories on match.Category equals category.Code
            select new
            {
                match.BuyerId,
                category.Code,
                category.NameVi,
                category.NameEn,
                category.SortOrder,
            }
        )
            .Distinct()
            .ToArrayAsync(ct);
        var results = new List<BuyerRecommendation>();
        foreach (var id in ids)
        {
            if (!details.TryGetValue(id, out var detail))
                continue;
            var name = TradeService.CompanyNameFromBuyerProfile(detail.Profile) ?? detail.CompanyName?.Trim();
            var relevant = categories
                .Where(c => c.BuyerId == id)
                .OrderBy(c => c.SortOrder)
                .ThenBy(c => c.Code)
                .Select(c => new RecommendationCategory(c.Code, c.NameVi, c.NameEn))
                .ToArray();
            if (!string.IsNullOrEmpty(name) && relevant.Length > 0)
                results.Add(new(id, name, relevant));
        }
        return results;
    }
}
