using System.Data;
using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Onboarding.Services;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class TradeService
{
    public async Task<MatchingResponse> MatchAsync(
        Guid buyer,
        CancellationToken ct,
        bool? requireVerifiedL3Scope = null,
        bool overview = false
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
        var savedCategories = BuyerCategoryPolicy.Read(p);
        var categories = overview
            ? savedCategories.Union(await recommendations.PurchasedCategoriesAsync(buyer, ct)).ToArray()
            : savedCategories;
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
        var eligibleSellers = db
            .SellerProfiles.AsNoTracking()
            .Where(x =>
                x.Status == SellerProfileStatus.Published
                && x.OwnerUserId != buyer
                && x.TrustLevel >= level
            );
        IQueryable<SellerProfile> Candidates(string[] categoryCodes, bool includeDeclared) =>
            eligibleSellers.Where(x =>
                (includeDeclared && x.Categories.Any(c => categoryCodes.Contains(c.CategoryCode)))
                || db.Products.Any(product =>
                    product.SellerProfileId == x.Id
                    && product.Status == ProductStatus.Published
                    && categoryCodes.Contains(product.CategoryCode)
                )
            );
        var sellers = await Candidates(categories, includeDeclared: !overview)
            .Include(x => x.Categories)
            .Include(x => x.Markets)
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
        var activeGrants = db
            .VerificationCases.AsNoTracking()
            .Where(x =>
                x.RequestedLevel >= 2
                && x.Status == "Approved"
                && (x.ValidUntil == null || x.ValidUntil > Now)
            );
        var grants = await activeGrants.Where(x => ids.Contains(x.SellerProfileId)).ToListAsync(ct);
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
                        !overview && s.Categories.Any(c => c.CategoryCode == category)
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
                var capacity = ownProducts.Any(x =>
                    QuantityInUnit(quantity, unit, x.Unit) is decimal n && n >= x.MinQuantity && x.MonthlyCapacity >= n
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
                    AvatarDataUrl = overview ? null : s.AvatarDataUrl,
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
        if (!overview)
        {
            Event(buyer, membership.AdvancedMatching ? "AdvancedMatchingViewed" : "BasicMatchingViewed");
            await Save(ct);
        }
        var savedCriteriaTotal = matches.Length;
        if (overview)
        {
            var savedCandidates = Candidates(savedCategories, includeDeclared: true);
            if (strictScope)
            {
                var savedGrants = await activeGrants
                    .Where(g => g.RequestedLevel == 3 && savedCandidates.Any(s => s.Id == g.SellerProfileId))
                    .Select(g => new { g.SellerProfileId, g.SnapshotJson })
                    .ToArrayAsync(ct);
                savedCriteriaTotal = savedGrants
                    .Where(g => L3ScopePolicy.Matches(g.SnapshotJson, savedCategories, l3Destination))
                    .Select(g => g.SellerProfileId)
                    .Distinct()
                    .Count();
            }
            else
            {
                savedCriteriaTotal = await savedCandidates.CountAsync(ct);
            }
        }
        var limit = overview ? 3 : membership.MatchingLimit;
        return new(
            matches.Take(limit).ToArray(),
            matches.Length,
            limit,
            membership.AdvancedMatching,
            "2026-11-26-l3-scope-preference",
            categories[0],
            level
        )
        {
            Categories = categories,
            RequireVerifiedL3Scope = strictScope,
            SavedCriteriaTotalCount = savedCriteriaTotal,
        };
    }
}
