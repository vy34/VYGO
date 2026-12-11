using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Suppliers.Services;

public sealed partial class SupplierService
{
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
}
