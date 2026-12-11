using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Suppliers.Services;

public sealed partial class SupplierService
{
    public async Task<SupplierPage> SearchAsync(SupplierQuery query, CancellationToken cancellationToken)
    {
        await onboarding.ExpireAsync(cancellationToken);
        if (
            query.Category.Length > 32
            || query.Market.Length > 8
            || query.Level.Length > 4
            || query.Type.Length > 3
            || query.Level.Any(x => x is < 0 or > 3)
            || query.Type.Any(x => !Enum.TryParse<SellerType>(x, out var value) || !Enum.IsDefined(value))
            || query.Sort is not ("trust-desc" or "name-asc" or "newest")
        )
            throw new SupplierException("FILTER_INVALID", 400);
        var filtered = PublicProfiles;
        if (!string.IsNullOrWhiteSpace(query.Q))
        {
            var normalized = Normalize(query.Q);
            filtered = filtered.Where(x => x.SearchText.Contains(normalized));
        }
        if (query.Category.Length > 0)
            filtered = filtered.Where(x => x.Categories.Any(tag => query.Category.Contains(tag.CategoryCode)));
        if (query.Market.Length > 0)
            filtered = filtered.Where(x => x.Markets.Any(tag => query.Market.Contains(tag.MarketCode)));
        if (query.Level.Length > 0)
            filtered = filtered.Where(x => query.Level.Contains(x.TrustLevel));
        if (query.Type.Length > 0)
        {
            var types = query.Type.Select(Enum.Parse<SellerType>).ToArray();
            filtered = filtered.Where(x => types.Contains(x.SellerType));
        }
        if (!string.IsNullOrWhiteSpace(query.Province))
            filtered = filtered.Where(x => x.Province == query.Province);
        var count = await filtered.CountAsync(cancellationToken);
        var ordered = query.Sort switch
        {
            "name-asc" => filtered.OrderBy(x => x.DisplayName).ThenBy(x => x.Id),
            "newest" => filtered.OrderByDescending(x => x.CreatedAt).ThenBy(x => x.Id),
            _ => filtered.OrderByDescending(x => x.TrustLevel).ThenBy(x => x.DisplayName).ThenBy(x => x.Id),
        };
        var profiles = await WithDetails(ordered.Skip((query.Page - 1) * query.PageSize).Take(query.PageSize))
            .ToListAsync(cancellationToken);
        var ids = profiles.Select(p => p.Id).ToArray();
        var scopeCounts = await db.Set<VYGO.Api.Features.Onboarding.Models.L3Application>()
            .AsNoTracking()
            .Where(a =>
                ids.Contains(a.SellerProfileId)
                && a.State == "Approved"
                && a.ValidUntil > clock.GetUtcNow()
                && a.ReviewerId != null
                && a.ApproverId != null
                && a.ReviewerId != a.OwnerId
                && a.ApproverId != a.OwnerId
            )
            .GroupBy(a => a.SellerProfileId)
            .Select(g => new { Id = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Id, g => g.Count, cancellationToken);
        return new SupplierPage(
            profiles
                .Select(profile =>
                    ToPublic(profile, false) with
                    {
                        ActiveL3ScopeCount = scopeCounts.GetValueOrDefault(profile.Id),
                    }
                )
                .ToArray(),
            count,
            query.Page,
            query.PageSize,
            (int)Math.Ceiling((double)count / query.PageSize)
        );
    }

    public async Task<SupplierFilterOptions> FiltersAsync(CancellationToken cancellationToken)
    {
        await onboarding.ExpireAsync(cancellationToken);
        var categories = await db
            .SupplierCategories.AsNoTracking()
            .OrderBy(x => x.SortOrder)
            .ToListAsync(cancellationToken);
        var markets = await db.SupplierMarkets.AsNoTracking().OrderBy(x => x.SortOrder).ToListAsync(cancellationToken);
        var categoryCounts = await PublicProfiles
            .SelectMany(x => x.Categories)
            .GroupBy(x => x.CategoryCode)
            .Select(group => new { Code = group.Key, Count = group.Count() })
            .ToDictionaryAsync(x => x.Code, x => x.Count, cancellationToken);
        var marketCounts = await PublicProfiles
            .SelectMany(x => x.Markets)
            .GroupBy(x => x.MarketCode)
            .Select(group => new { Code = group.Key, Count = group.Count() })
            .ToDictionaryAsync(x => x.Code, x => x.Count, cancellationToken);
        var provinces = await PublicProfiles
            .GroupBy(x => x.Province)
            .OrderBy(x => x.Key)
            .Select(group => new CountOption(group.Key, group.Count()))
            .ToListAsync(cancellationToken);
        var typeCounts = await PublicProfiles
            .GroupBy(x => x.SellerType)
            .Select(group => new { Type = group.Key, Count = group.Count() })
            .ToDictionaryAsync(x => x.Type, x => x.Count, cancellationToken);
        var levels = await PublicProfiles
            .GroupBy(x => x.TrustLevel)
            .Select(group => new { Level = group.Key, Count = group.Count() })
            .ToDictionaryAsync(x => x.Level, x => x.Count, cancellationToken);
        var categoryCodes = categories.Select(x => x.Code).ToArray();
        // Count profiles once even when a supplier belongs to several child categories.
        var groupCount = await PublicProfiles.CountAsync(
            x => x.Categories.Any(tag => categoryCodes.Contains(tag.CategoryCode)),
            cancellationToken
        );
        return new SupplierFilterOptions(
            categories
                .Select(x => new FilterOption(x.Code, x.NameVi, x.NameEn, categoryCounts.GetValueOrDefault(x.Code)))
                .ToArray(),
            markets
                .Select(x => new FilterOption(x.Code, x.NameVi, x.NameEn, marketCounts.GetValueOrDefault(x.Code)))
                .ToArray(),
            provinces,
            Enum.GetValues<SellerType>()
                .Select(x => new CountOption(x.ToString(), typeCounts.GetValueOrDefault(x)))
                .ToArray(),
            Enumerable.Range(0, 4).Select(x => new CountOption(x.ToString(), levels.GetValueOrDefault(x))).ToArray(),
            [
                new CategoryGroupOption(
                    "agriculture-food",
                    "Nông sản & Thực phẩm",
                    "Agriculture & Food",
                    categoryCodes,
                    groupCount
                ),
            ]
        );
    }

    public async Task<SupplierResponse?> GetAsync(Guid id, CancellationToken cancellationToken)
    {
        await onboarding.ExpireAsync(cancellationToken);
        var profile = await WithDetails(PublicProfiles).SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (profile is null)
            return null;
        var report = await BuildTrustReport(profile, cancellationToken);
        return ToPublic(profile) with
        {
            Certificates = await CertificatesAsync(profile, cancellationToken),
            TrustReport = report,
            ActiveL3ScopeCount = report.L3Scopes.Count(s => s.Status == "Approved"),
            Activity = await ActivityAsync(id, cancellationToken),
        };
    }

    private async Task<SupplierActivityResponse> ActivityAsync(Guid sellerId, CancellationToken ct)
    {
        var since = clock.GetUtcNow().AddDays(-90);
        var inquiries = db.Rfqs.AsNoTracking().Where(rfq => rfq.SellerProfileId == sellerId && rfq.Kind == "Quotation");
        var recentCount = await inquiries.CountAsync(rfq => rfq.CreatedAt >= since, ct);
        var orders = db.Set<VYGO.Api.Features.Trade.Models.SalesDocument>()
            .AsNoTracking()
            .Where(order => order.Kind == "Order" && order.SellerProfileId == sellerId);
        // Orders now own fulfillment. Keep legacy RFQ completions only when no order replaced them.
        var legacyCompleted = inquiries
            .Where(rfq =>
                rfq.Status == "Completed"
                && !orders.Any(order => order.RfqId == rfq.Id)
                && rfq.Events.Any(e => e.Action == "ConfirmFulfillment" && e.ActorRole == "Buyer")
                && rfq.Events.Any(e => e.Action == "ConfirmFulfillment" && e.ActorRole == "Seller")
            )
            .Select(rfq => new { rfq.BuyerId, CompletedAt = rfq.UpdatedAt });
        var completed = orders
            .Where(order =>
                order.State == "Closed"
                && order.CompletedAt != null
                && db.Set<VYGO.Api.Features.Trade.Models.MarketplaceCommissionAccount>()
                    .Any(account =>
                        account.OrderId == order.Id
                        && account.Charge
                            <= (
                                db.Set<VYGO.Api.Features.Trade.Models.MarketplaceCommissionReceipt>()
                                    .Where(receipt => receipt.OrderId == order.Id)
                                    .Sum(receipt => (decimal?)receipt.Amount)
                                ?? 0
                            )
                    )
            )
            .Select(order => new { order.BuyerId, CompletedAt = order.CompletedAt!.Value })
            .Concat(legacyCompleted);
        var completedCount = await completed.CountAsync(ct);
        var buyers = completed
            .GroupBy(trade => trade.BuyerId)
            .Select(group => new
            {
                BuyerId = group.Key,
                Count = group.Count(),
                LastCompletedAt = group.Max(trade => trade.CompletedAt),
            });
        var topBuyers = await buyers
            .Join(
                db.Users.AsNoTracking(),
                buyer => buyer.BuyerId,
                user => user.Id,
                (buyer, user) =>
                    new
                    {
                        user.Id,
                        Name = user.CompanyName != null && user.CompanyName.Trim() != ""
                            ? user.CompanyName
                            : user.DisplayName,
                        buyer.Count,
                        buyer.LastCompletedAt,
                    }
            )
            .OrderByDescending(buyer => buyer.Count)
            .ThenByDescending(buyer => buyer.LastCompletedAt)
            .ThenBy(buyer => buyer.Id)
            .Take(5)
            .ToListAsync(ct);
        var buyerIds = topBuyers.Select(buyer => buyer.Id).ToArray();
        var buyerProfiles = await db
            .OnboardingRecords.AsNoTracking()
            .Where(record => buyerIds.Contains(record.OwnerId) && record.Role == "Buyer")
            .Select(record => new { record.OwnerId, record.DraftJson })
            .ToDictionaryAsync(record => record.OwnerId, ct);
        var avatars = await PublicProfiles
            .Where(profile => buyerIds.Contains(profile.OwnerUserId))
            .Select(profile => new { profile.OwnerUserId, profile.AvatarDataUrl })
            .ToDictionaryAsync(profile => profile.OwnerUserId, ct);
        var customers = topBuyers
            .Select(buyer =>
            {
                var name = buyer.Name;
                if (buyerProfiles.TryGetValue(buyer.Id, out var record))
                {
                    using var draft = JsonDocument.Parse(record.DraftJson);
                    if (
                        draft.RootElement.ValueKind == JsonValueKind.Object
                        && draft.RootElement.TryGetProperty("profile", out var profile)
                        && profile.ValueKind == JsonValueKind.Object
                        && profile.TryGetProperty("companyName", out var company)
                        && company.ValueKind == JsonValueKind.String
                        && !string.IsNullOrWhiteSpace(company.GetString())
                    )
                        name = company.GetString()!.Trim();
                }
                return new SupplierCustomerResponse(name, buyer.Count, buyer.LastCompletedAt)
                {
                    AvatarDataUrl = avatars.GetValueOrDefault(buyer.Id)?.AvatarDataUrl,
                };
            })
            .ToArray();
        var recent = await completed
            .OrderByDescending(trade => trade.CompletedAt)
            .Select(trade => trade.CompletedAt)
            .Take(3)
            .ToListAsync(ct);
        return new(recentCount, completedCount, recent, customers);
    }

    public async Task<VYGO.Api.Features.Catalog.Contracts.ProductAssetContent?> VideoAsync(
        Guid id,
        CancellationToken cancellationToken
    )
    {
        var profile = await PublicProfiles.SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (profile is null)
            return null;
        var content = JsonSerializer.Deserialize<StorefrontContent>(profile.StorefrontJson, StorefrontJsonOptions);
        if (content?.VideoAssetId is not { } video)
            return null;
        if (
            !await db.ProductAssets.AnyAsync(
                x => x.Id == video && x.OwnerId == profile.OwnerUserId && x.Kind == "video",
                cancellationToken
            )
        )
            return null;
        return await assets.AssetAsync(Guid.Empty, video, profile.OwnerUserId, cancellationToken);
    }

    public async Task<VYGO.Api.Features.Catalog.Contracts.ProductAssetContent?> ReportAsync(
        Guid id,
        Guid asset,
        CancellationToken cancellationToken
    )
    {
        var profile = await PublicProfiles.SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (profile is null)
            return null;
        var content = JsonSerializer.Deserialize<StorefrontContent>(profile.StorefrontJson, StorefrontJsonOptions);
        if (content?.QualityReports.Any(report => report.AssetId == asset) != true)
            return null;
        if (
            !await db.ProductAssets.AnyAsync(
                x => x.Id == asset && x.OwnerId == profile.OwnerUserId && (x.Kind == "document" || x.Kind == "image"),
                cancellationToken
            )
        )
            return null;
        return await assets.AssetAsync(Guid.Empty, asset, profile.OwnerUserId, cancellationToken);
    }
}
