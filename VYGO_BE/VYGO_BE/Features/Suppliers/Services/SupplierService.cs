using System.Globalization;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

public sealed partial class SupplierService(
    VygoDbContext db,
    TimeProvider clock,
    VYGO.Api.Features.Onboarding.Contracts.IOnboardingService onboarding,
    VYGO.Api.Features.Catalog.Contracts.ICatalogImageProcessor images,
    VYGO.Api.Features.Catalog.Contracts.IProductExperienceService assets,
    VYGO.Api.Features.Assistant.Services.ContentTranslationSignal translations
) : ISupplierService
{
    private IQueryable<SellerProfile> PublicProfiles =>
        db.SellerProfiles.AsNoTracking().Where(x => x.Status == SellerProfileStatus.Published);

    private static IQueryable<SellerProfile> WithDetails(IQueryable<SellerProfile> query) =>
        query
            .Include(x => x.Categories)
                .ThenInclude(x => x.Category)
            .Include(x => x.Markets)
                .ThenInclude(x => x.Market)
            .AsSplitQuery();

    public async Task<SupplierPage> SearchAsync(SupplierQuery query, CancellationToken cancellationToken)
    {
        await onboarding.ExpireAsync(cancellationToken);
        if (
            query.Category.Length > 16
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

    public async Task<SellerProfileResponse?> GetOwnAsync(Guid ownerId, CancellationToken cancellationToken)
    {
        await onboarding.ExpireAsync(cancellationToken);
        var profile = await WithDetails(db.SellerProfiles.AsNoTracking())
            .SingleOrDefaultAsync(x => x.OwnerUserId == ownerId, cancellationToken);
        if (profile is null)
            return null;
        var own = ToOwn(profile);
        var content = own.Profile.Storefront ?? new StorefrontContent();
        if (content.OnboardingContactPrefilled && content.OnboardingLegalPrefilled)
            return own;
        var draft = await db
            .OnboardingRecords.AsNoTracking()
            .Where(x => x.OwnerId == ownerId && x.Role == "Seller" && x.Completed)
            .Select(x => x.DraftJson)
            .SingleOrDefaultAsync(cancellationToken);
        if (draft is null)
            return own;
        using var document = JsonDocument.Parse(draft);
        if (
            !document.RootElement.TryGetProperty("company", out var company)
            || company.ValueKind != JsonValueKind.Object
        )
            return own;
        string Text(string key) =>
            company.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String
                ? value.GetString()!.Trim()
                : "";
        if (!content.OnboardingContactPrefilled)
        {
            if (
                content.FoundedYear is null
                && int.TryParse(Text("foundedYear"), out var year)
                && year is >= 1800 and <= 2100
            )
                content.FoundedYear = year;
            if (string.IsNullOrWhiteSpace(content.Address))
                content.Address = Text("address");
            if (string.IsNullOrWhiteSpace(content.Email))
                content.Email = Text("contactEmail") is { Length: > 0 } email ? email : null;
            if (string.IsNullOrWhiteSpace(content.Website))
                content.Website = Text("website");
        }
        if (!content.OnboardingLegalPrefilled)
        {
            if (string.IsNullOrWhiteSpace(content.TaxId))
                content.TaxId = Text("taxId");
            if (string.IsNullOrWhiteSpace(content.LegalForm))
                content.LegalForm = Text("businessType") switch
                {
                    "limited" => "Công ty TNHH",
                    "joint-stock" => "Công ty cổ phần",
                    "cooperative" => "Hợp tác xã",
                    "household" => "Hộ kinh doanh",
                    "farmer" => "Nông dân / Nông hộ",
                    "other" => "Loại hình khác",
                    _ => "",
                };
        }
        // Return suggestions only to the editor. Saving persists the opt-out for future prefills,
        // so intentionally cleared fields stay empty and public content changes only on save.
        content.OnboardingContactPrefilled = true;
        content.OnboardingLegalPrefilled = true;
        return own with { Profile = own.Profile with { Storefront = content } };
    }

    public async Task<SellerProfileResponse> SaveAsync(
        Guid ownerId,
        SaveSellerProfileRequest request,
        bool create,
        CancellationToken cancellationToken
    )
    {
        if (!Enum.TryParse<SellerType>(request.SellerType, out var sellerType) || !Enum.IsDefined(sellerType))
            throw new SupplierException("TYPE_INVALID", 400);
        if (
            request.DisplayName.Trim().Length < 2
            || request.Province.Trim().Length < 2
            || request.DescriptionVi.Trim().Length < 20
        )
            throw new SupplierException("PROFILE_INVALID", 400);
        var categories = await db
            .SupplierCategories.Where(x => request.Categories.Contains(x.Code))
            .ToListAsync(cancellationToken);
        var markets = await db
            .SupplierMarkets.Where(x => request.Markets.Contains(x.Code))
            .ToListAsync(cancellationToken);
        if (categories.Count == 0 || categories.Count != request.Categories.Distinct().Count())
            throw new SupplierException("CATEGORY_REQUIRED", 400);
        if (markets.Count != request.Markets.Distinct().Count())
            throw new SupplierException("MARKET_INVALID", 400);
        var profile = await db
            .SellerProfiles.Include(x => x.Categories)
            .Include(x => x.Markets)
            .SingleOrDefaultAsync(x => x.OwnerUserId == ownerId, cancellationToken);
        if (create && profile is not null)
            throw new SupplierException("PROFILE_EXISTS", 409);
        if (!create && profile is null)
            throw new SupplierException("SELLER_PROFILE_NOT_FOUND", 404);
        if (profile?.Status == SellerProfileStatus.Suspended)
            throw new SupplierException("PROFILE_SUSPENDED", 409);
        if (profile is null)
        {
            profile = new SellerProfile { OwnerUserId = ownerId, CreatedAt = clock.GetUtcNow() };
            db.SellerProfiles.Add(profile);
        }
        else
        {
            byte[] version;
            try
            {
                version = Convert.FromBase64String(request.ExpectedVersion ?? "");
            }
            catch (FormatException)
            {
                throw new SupplierException("VERSION_REQUIRED", 400);
            }
            if (version.Length != 8)
                throw new SupplierException("VERSION_REQUIRED", 400);
            db.Entry(profile).Property(x => x.RowVersion).OriginalValue = version;
        }
        if (request.Storefront is { } storefront)
        {
            if (string.IsNullOrWhiteSpace(storefront.YoutubeUrl))
                storefront.YoutubeUrl = null;
            else
            {
                storefront.YoutubeUrl =
                    YouTubeVideo.Normalize(storefront.YoutubeUrl)
                    ?? throw new SupplierException("STOREFRONT_YOUTUBE_INVALID", 400);
                if (storefront.VideoAssetId is not null)
                    throw new SupplierException("STOREFRONT_VIDEO_INVALID", 400);
            }
            if (
                storefront.VideoAssetId is { } video
                && !await db.ProductAssets.AnyAsync(
                    x => x.Id == video && x.OwnerId == ownerId && x.Kind == "video",
                    cancellationToken
                )
            )
                throw new SupplierException("STOREFRONT_VIDEO_INVALID", 400);
            if (
                !string.IsNullOrWhiteSpace(storefront.Website)
                && (
                    !Uri.TryCreate(storefront.Website, UriKind.Absolute, out var website)
                    || website.Scheme is not ("http" or "https")
                    || !string.IsNullOrEmpty(website.UserInfo)
                )
            )
                throw new SupplierException("STOREFRONT_INVALID", 400);
            if (storefront.Gallery is null || storefront.Gallery.Any(photo => photo is null))
                throw new SupplierException("STOREFRONT_INVALID", 400);
            static bool SafeLink(string value) =>
                Uri.TryCreate(value, UriKind.Absolute, out var uri)
                && uri.Scheme is "http" or "https"
                && string.IsNullOrEmpty(uri.UserInfo);
            if (
                storefront.Capacities is null
                || storefront.Experiences is null
                || storefront.QualityReports is null
                || storefront.Capacities.Any(item => item is null || string.IsNullOrWhiteSpace(item.ProductGroup))
                || storefront.Experiences.Any(item =>
                    item is null
                    || string.IsNullOrWhiteSpace(item.Title)
                    || string.IsNullOrWhiteSpace(item.Description)
                    || !string.IsNullOrWhiteSpace(item.EvidenceUrl) && !SafeLink(item.EvidenceUrl)
                )
                || storefront.QualityReports.Any(item =>
                    item is null
                    || string.IsNullOrWhiteSpace(item.Name)
                    || string.IsNullOrWhiteSpace(item.Laboratory)
                    || string.IsNullOrWhiteSpace(item.Scope)
                    || (item.AssetId is null && !SafeLink(item.ReportUrl))
                    || !string.IsNullOrWhiteSpace(item.ReportUrl) && !SafeLink(item.ReportUrl)
                )
            )
                throw new SupplierException("STOREFRONT_INVALID", 400);
            var reportAssets = storefront
                .QualityReports.Where(item => item.AssetId.HasValue)
                .Select(item => item.AssetId!.Value)
                .Distinct()
                .ToArray();
            if (
                await db.ProductAssets.CountAsync(
                    x =>
                        reportAssets.Contains(x.Id)
                        && x.OwnerId == ownerId
                        && (x.Kind == "document" || x.Kind == "image"),
                    cancellationToken
                ) != reportAssets.Length
            )
                throw new SupplierException("STOREFRONT_INVALID", 400);
            var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);
            if (
                storefront.Gallery.Any(photo => photo.TakenOn > today)
                || storefront.Experiences.Any(item => item.DeliveredOn > today)
                || storefront.QualityReports.Any(item => item.TestedOn > today)
            )
                throw new SupplierException("STOREFRONT_INVALID", 400);
            var previous =
                JsonSerializer.Deserialize<StorefrontContent>(profile.StorefrontJson, StorefrontJsonOptions) ?? new();
            var known = previous.Gallery.Select(x => x.DataUrl).Append(previous.CoverDataUrl).ToHashSet();
            var cleaned = new Dictionary<string, string>();
            foreach (
                var image in storefront
                    .Gallery.Select(x => x.DataUrl)
                    .Append(storefront.CoverDataUrl)
                    .Where(x => x is not null)
                    .Distinct()
            )
                cleaned[image!] = known.Contains(image)
                    ? image!
                    : await CleanStorefrontImage(image!, cancellationToken);
            if (storefront.CoverDataUrl is not null)
                storefront.CoverDataUrl = cleaned[storefront.CoverDataUrl];
            foreach (var photo in storefront.Gallery)
                photo.DataUrl = cleaned[photo.DataUrl];
            profile.StorefrontJson = JsonSerializer.Serialize(storefront, StorefrontJsonOptions);
        }
        if (request.AvatarDataUrl != profile.AvatarDataUrl)
        {
            if (request.AvatarDataUrl is null)
                profile.AvatarDataUrl = null;
            else
            {
                const string prefix = "data:image/jpeg;base64,";
                if (
                    request.AvatarDataUrl.Length > 500000
                    || !request.AvatarDataUrl.StartsWith(prefix, StringComparison.Ordinal)
                )
                    throw new SupplierException("AVATAR_INVALID", 400);
                byte[] source;
                try
                {
                    source = Convert.FromBase64String(request.AvatarDataUrl[prefix.Length..]);
                }
                catch (FormatException)
                {
                    throw new SupplierException("AVATAR_INVALID", 400);
                }
                try
                {
                    var clean = await images.ProcessAsync(source, cancellationToken);
                    profile.AvatarDataUrl = prefix + Convert.ToBase64String(clean);
                }
                catch (VYGO.Api.Features.Catalog.Contracts.CatalogException error)
                {
                    throw new SupplierException(
                        error.Status == 503 ? "AVATAR_UNAVAILABLE" : "AVATAR_INVALID",
                        error.Status
                    );
                }
            }
        }
        profile.DisplayName = request.DisplayName.Trim();
        profile.SellerType = sellerType;
        profile.Province = request.Province.Trim();
        profile.DescriptionVi = request.DescriptionVi.Trim();
        profile.DescriptionEn = string.IsNullOrWhiteSpace(request.DescriptionEn) ? null : request.DescriptionEn.Trim();
        profile.MonthlyCapacityTons = request.MonthlyCapacityTons;
        profile.Status = request.IsPublished ? SellerProfileStatus.Published : SellerProfileStatus.Draft;
        profile.UpdatedAt = clock.GetUtcNow();
        profile.SearchText = Normalize(
            string.Join(
                ' ',
                new[] { profile.DisplayName, profile.Province, profile.DescriptionVi, profile.DescriptionEn }.Concat(
                    categories.SelectMany(x => new[] { x.NameVi, x.NameEn })
                )
            )
        );
        foreach (
            var link in profile
                .Categories.Where(x => !categories.Any(category => category.Code == x.CategoryCode))
                .ToArray()
        )
        {
            db.Remove(link);
            profile.Categories.Remove(link);
        }
        foreach (var category in categories.Where(x => !profile.Categories.Any(link => link.CategoryCode == x.Code)))
            profile.Categories.Add(
                new SellerCategory
                {
                    Seller = profile,
                    Category = category,
                    CategoryCode = category.Code,
                }
            );
        foreach (var link in profile.Markets.Where(x => !markets.Any(market => market.Code == x.MarketCode)).ToArray())
        {
            db.Remove(link);
            profile.Markets.Remove(link);
        }
        foreach (var market in markets.Where(x => !profile.Markets.Any(link => link.MarketCode == x.Code)))
            profile.Markets.Add(
                new SellerMarket
                {
                    Seller = profile,
                    Market = market,
                    MarketCode = market.Code,
                }
            );
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new SupplierException("PROFILE_CHANGED", 409);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
        {
            throw new SupplierException("PROFILE_EXISTS", 409);
        }
        if (profile.Status == SellerProfileStatus.Published)
            translations.Notify();
        return ToOwn(profile);
    }

    public static string Normalize(string value) =>
        new(
            value
                .Normalize(NormalizationForm.FormD)
                .Where(character => CharUnicodeInfo.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark)
                .Select(character => char.ToUpperInvariant(character) == 'Đ' ? 'D' : char.ToUpperInvariant(character))
                .ToArray()
        );

    private static SupplierResponse ToPublic(SellerProfile profile, bool includeContent = true) =>
        new(
            profile.Id,
            profile.DisplayName,
            profile.SellerType.ToString(),
            profile.Province,
            profile.DescriptionVi,
            profile.DescriptionEn,
            profile.MonthlyCapacityTons,
            profile.TrustLevel,
            profile.VerifiedAt,
            profile
                .Categories.OrderBy(x => x.Category.SortOrder)
                .Select(x => new SupplierTag(x.CategoryCode, x.Category.NameVi, x.Category.NameEn))
                .ToArray(),
            profile
                .Markets.OrderBy(x => x.Market.SortOrder)
                .Select(x => new SupplierTag(x.MarketCode, x.Market.NameVi, x.Market.NameEn))
                .ToArray(),
            profile.CreatedAt,
            profile.UpdatedAt,
            profile.VerificationScope,
            profile.VerificationValidUntil,
            profile.AvatarDataUrl,
            includeContent
                ? JsonSerializer.Deserialize<StorefrontContent>(profile.StorefrontJson, StorefrontJsonOptions)
                : null
        );

    private static SellerProfileResponse ToOwn(SellerProfile profile) =>
        new(ToPublic(profile), profile.Status.ToString(), Convert.ToBase64String(profile.RowVersion));

    private static readonly JsonSerializerOptions StorefrontJsonOptions = new(JsonSerializerDefaults.Web);

    private async Task<string> CleanStorefrontImage(string value, CancellationToken ct)
    {
        const string prefix = "data:image/jpeg;base64,";
        if (value.Length > 500000 || !value.StartsWith(prefix, StringComparison.Ordinal))
            throw new SupplierException("STOREFRONT_IMAGE_INVALID", 400);
        try
        {
            return prefix
                + Convert.ToBase64String(
                    await images.ProcessAsync(Convert.FromBase64String(value[prefix.Length..]), ct)
                );
        }
        catch (FormatException)
        {
            throw new SupplierException("STOREFRONT_IMAGE_INVALID", 400);
        }
        catch (VYGO.Api.Features.Catalog.Contracts.CatalogException error)
        {
            throw new SupplierException("STOREFRONT_IMAGE_INVALID", error.Status);
        }
    }

    private async Task<IReadOnlyList<StorefrontCertificate>> CertificatesAsync(
        SellerProfile profile,
        CancellationToken ct
    )
    {
        if (profile.TrustLevel < 2)
            return [];
        var current = await db
            .VerificationCases.AsNoTracking()
            .Where(x =>
                x.OwnerId == profile.OwnerUserId
                && x.RequestedLevel == 2
                && x.Status == "Approved"
                && (x.ValidUntil == null || x.ValidUntil > clock.GetUtcNow())
            )
            .OrderByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync(ct);
        if (current is null)
            return [];
        using var snapshot = JsonDocument.Parse(current.SnapshotJson);
        if (
            !snapshot.RootElement.TryGetProperty("certificates", out var certificates)
            || certificates.ValueKind != JsonValueKind.Array
        )
            return [];
        var reviews = VYGO
            .Api.Features.Onboarding.Services.CertificateVerificationPolicy.History(current)
            .GroupBy(x => x.CertificateId)
            .Select(group => group.Last())
            .Where(x =>
                x.Outcome == "Verified"
                && VYGO.Api.Features.Onboarding.Services.CertificateVerificationPolicy.EffectiveUntil(x)
                    > clock.GetUtcNow()
            )
            .ToDictionary(x => x.CertificateId);
        static string Text(JsonElement item, string key) =>
            item.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String
                ? value.GetString() ?? ""
                : "";
        return certificates
            .EnumerateArray()
            .Where(item => reviews.ContainsKey(Text(item, "id")))
            .Select(item =>
            {
                var review = reviews[Text(item, "id")];
                return new StorefrontCertificate(
                    Text(item, "name"),
                    review.Number,
                    review.Issuer,
                    review.Scope,
                    review.ValidUntil?.ToString("yyyy-MM-dd") ?? "",
                    review.SourceHasNoExpiry,
                    review.CheckedAt,
                    VYGO.Api.Features.Onboarding.Services.CertificateVerificationPolicy.EffectiveUntil(review)
                );
            })
            .ToArray();
    }
}
