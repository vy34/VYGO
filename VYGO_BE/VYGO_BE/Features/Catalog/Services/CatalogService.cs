using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Assistant.Models;
using VYGO.Api.Features.Assistant.Services;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Suppliers.Services;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Catalog.Services;

public sealed class CatalogService(
    VygoDbContext db,
    IConfiguration configuration,
    TimeProvider clock,
    IOnboardingService onboarding,
    ICatalogImageProcessor images,
    IProductExperienceService experience,
    ProductDigestService digests,
    ContentTranslationSignal translations
) : ICatalogService
{
    private DateTimeOffset Now => clock.GetUtcNow();
    private string EvidenceRoot =>
        Path.GetFullPath(
            configuration["Documents:StoragePath"] ?? Path.Combine(Directory.GetCurrentDirectory(), "private-documents")
        );
    private string MediaRoot => Path.Combine(EvidenceRoot, "catalog-media");

    private string ImagePath(Guid id) => Path.Combine(MediaRoot, id.ToString("N") + ".jpg");

    private IQueryable<Product> Visible =>
        db
            .Products.AsNoTracking()
            .Where(p => p.Status == ProductStatus.Published && p.Seller.Status == SellerProfileStatus.Published);

    private static IQueryable<Product> Details(IQueryable<Product> query) =>
        query
            .Include(p => p.Seller)
            .Include(p => p.Category)
            .Include(p => p.Markets)
                .ThenInclude(m => m.Market)
            .AsSplitQuery();

    private static void Require(bool condition, string code = "PRODUCT_INVALID", int status = 400)
    {
        if (!condition)
            throw new CatalogException(code, status);
    }

    private async Task<SellerProfile> Seller(Guid owner, CancellationToken ct, bool writable = false)
    {
        var seller =
            await db.SellerProfiles.SingleOrDefaultAsync(p => p.OwnerUserId == owner, ct)
            ?? throw new CatalogException("SELLER_PROFILE_REQUIRED", 409);
        if (writable)
            Require(seller.Status != SellerProfileStatus.Suspended, "PROFILE_SUSPENDED", 409);
        return seller;
    }

    private static void Version(Product product, string? expected) =>
        Require(expected == Convert.ToBase64String(product.RowVersion), "PRODUCT_CHANGED", 409);

    private async Task Persist(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new CatalogException("PRODUCT_CHANGED", 409);
        }
        catch (DbUpdateException e)
            when (e.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
        {
            throw new CatalogException("PRODUCT_CHANGED", 409);
        }
    }

    public async Task<ProductPage> SearchAsync(ProductQuery query, CancellationToken ct)
    {
        await onboarding.ExpireAsync(ct);
        Require(query.Sort is "newest" or "name-asc" or "trust-desc", "FILTER_INVALID");
        if (query.Category.Length > 0)
        {
            var validCategories = await db.SupplierCategories.Select(c => c.Code).ToArrayAsync(ct);
            Require(query.Category.All(code => validCategories.Contains(code)), "FILTER_INVALID");
        }
        if (!string.IsNullOrEmpty(query.Market))
            Require(await db.SupplierMarkets.AnyAsync(m => m.Code == query.Market, ct), "FILTER_INVALID");
        var filtered = Visible;
        if (!string.IsNullOrWhiteSpace(query.Q))
        {
            var term = SupplierService.Normalize(query.Q.Trim());
            filtered = filtered.Where(p => p.SearchText.Contains(term));
        }
        if (query.Category.Length > 0)
            filtered = filtered.Where(p => query.Category.Contains(p.CategoryCode));
        if (!string.IsNullOrEmpty(query.Market))
            filtered = filtered.Where(p => p.Markets.Any(m => m.MarketCode == query.Market));
        if (!string.IsNullOrEmpty(query.Province))
            filtered = filtered.Where(p => p.Seller.Province == query.Province);
        if (query.MinimumLevel.HasValue)
            filtered = filtered.Where(p => p.Seller.TrustLevel >= query.MinimumLevel.Value);
        if (query.SellerId.HasValue)
            filtered = filtered.Where(p => p.SellerProfileId == query.SellerId);
        var count = await filtered.CountAsync(ct);
        var ordered = query.Sort switch
        {
            "name-asc" => filtered.OrderBy(p => p.NameVi).ThenBy(p => p.Id),
            "trust-desc" => filtered
                .OrderByDescending(p => p.Seller.TrustLevel)
                .ThenByDescending(p => p.CreatedAt)
                .ThenBy(p => p.Id),
            _ => filtered.OrderByDescending(p => p.CreatedAt).ThenBy(p => p.Id),
        };
        var products = await Details(ordered.Skip((query.Page - 1) * query.PageSize).Take(query.PageSize))
            .ToListAsync(ct);
        return new(
            await Translated(products, ct),
            count,
            query.Page,
            query.PageSize,
            (int)Math.Ceiling((double)count / query.PageSize)
        );
    }

    public async Task<ProductResponse?> GetAsync(Guid id, CancellationToken ct)
    {
        await onboarding.ExpireAsync(ct);
        var product = await Details(Visible).SingleOrDefaultAsync(p => p.Id == id, ct);
        return product is null ? null : (await Translated([product], ct))[0];
    }

    public async Task<IReadOnlyList<ProductResponse>> ListAsync(IReadOnlyList<Guid> ids, CancellationToken ct)
    {
        if (ids.Count == 0)
            return [];
        var products = await Details(Visible.Where(p => ids.Contains(p.Id))).ToListAsync(ct);
        var order = ids.Select((id, index) => (id, index)).ToDictionary(x => x.id, x => x.index);
        return await Translated(products.OrderBy(p => order[p.Id]).ToList(), ct);
    }

    public async Task<IReadOnlyList<ProductResponse>> NewestAsync(
        int count,
        IReadOnlyCollection<Guid> exclude,
        CancellationToken ct
    )
    {
        if (count <= 0)
            return [];
        var products = await Details(
                Visible
                    .Where(p => !exclude.Contains(p.Id))
                    .OrderByDescending(p => p.FirstPublishedAt ?? p.CreatedAt)
                    .ThenBy(p => p.Id)
                    .Take(count)
            )
            .ToListAsync(ct);
        return await Translated(products, ct);
    }

    public async Task<OwnProductPage> OwnAsync(
        Guid owner,
        int page,
        string? status,
        CancellationToken ct,
        OwnProductFilters? filters = null
    )
    {
        Require(page is >= 1 and <= 10000 && (status is null or "" or "Draft" or "Published"), "FILTER_INVALID");
        await onboarding.ExpireAsync(ct);
        var seller = await Seller(owner, ct);
        var query = db.Products.AsNoTracking().Where(p => p.SellerProfileId == seller.Id);
        if (!string.IsNullOrEmpty(status))
        {
            var parsed = Enum.Parse<ProductStatus>(status);
            query = query.Where(p => p.Status == parsed);
        }
        if (!string.IsNullOrWhiteSpace(filters?.Name))
        {
            var name = filters.Name.Trim();
            query = query.Where(p => p.NameVi.Contains(name) || (p.NameEn != null && p.NameEn.Contains(name)));
        }
        if (!string.IsNullOrEmpty(filters?.Category))
            query = query.Where(p => p.CategoryCode == filters.Category);
        if (filters?.MinQuantity is { } quantity)
            query = query.Where(p => p.MinQuantity == quantity);
        if (filters?.ReferencePrice is { } price)
            query = query.Where(p => p.ReferencePrice == price);
        if (filters?.MonthlyCapacity is { } capacity)
            query = query.Where(p => p.MonthlyCapacity == capacity);
        if (filters?.UpdatedDate is { } date)
        {
            var from = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
            var until = from.AddDays(1);
            query = query.Where(p => p.UpdatedAt >= from && p.UpdatedAt < until);
        }
        var count = await query.CountAsync(ct);
        var products = await Details(
                query.OrderByDescending(p => p.CreatedAt).ThenBy(p => p.Id).Skip((page - 1) * 12).Take(12)
            )
            .ToListAsync(ct);
        return new(
            products.Select(Own).ToArray(),
            count,
            page,
            (int)Math.Ceiling(count / 12d),
            seller.Status.ToString()
        );
    }

    private async Task Validate(Guid owner, SaveProductRequest r, CancellationToken ct)
    {
        if (r.Content is not null)
            await experience.ValidateContentAsync(owner, r.Content, ct);
        Require(r.NameVi.Trim().Length is >= 2 and <= 200 && (r.NameEn?.Trim().Length ?? 0) <= 200);
        Require(
            (r.DescriptionVi?.Length ?? 0) <= 3000
                && (r.DescriptionEn?.Length ?? 0) <= 3000
                && (r.Packaging?.Length ?? 0) <= 500
        );
        Require(await db.SupplierCategories.AnyAsync(c => c.Code == r.CategoryCode, ct), "CATEGORY_REQUIRED");
        Require(
            r.Unit is "" or "kg" or "tons" or "boxes" or "packs" or "cans" or "fruits" or "pieces" or "containers",
            "PRODUCT_UNIT_INVALID"
        );
        Require(r.Currency is "VND" or "USD" or "EUR", "PRODUCT_PRICE_INVALID");
        Require(
            r.ReferencePrice is null
                || r.ReferencePrice is >= 0 and <= 1_000_000_000_000
                    && decimal.Round(r.ReferencePrice.Value, 2) == r.ReferencePrice,
            "PRODUCT_PRICE_INVALID"
        );
        Require(
            r.MinQuantity is >= 0.001m and <= 1_000_000_000 && decimal.Round(r.MinQuantity, 3) == r.MinQuantity,
            "PRODUCT_QUANTITY_INVALID"
        );
        Require(
            r.MonthlyCapacity is null
                || r.MonthlyCapacity >= r.MinQuantity
                    && r.MonthlyCapacity <= 1_000_000_000
                    && decimal.Round(r.MonthlyCapacity.Value, 3) == r.MonthlyCapacity,
            "PRODUCT_QUANTITY_INVALID"
        );
        Require(
            r.Markets.Distinct().Count() == r.Markets.Length
                && await db.SupplierMarkets.CountAsync(m => r.Markets.Contains(m.Code), ct) == r.Markets.Length,
            "MARKET_INVALID"
        );
        if (r.ImageId.HasValue)
            Require(
                await db.ProductImages.AnyAsync(i => i.Id == r.ImageId && i.OwnerId == owner, ct)
                    && File.Exists(ImagePath(r.ImageId.Value)),
                "PRODUCT_IMAGE_INVALID"
            );
    }

    private static void Ready(Product p) =>
        Require(p.Unit != "" && p.DescriptionVi.Trim().Length >= 20, "PRODUCT_NOT_READY");

    public async Task<OwnProductResponse> SaveAsync(Guid owner, Guid? id, SaveProductRequest r, CancellationToken ct)
    {
        var seller = await Seller(owner, ct, true);
        await Validate(owner, r, ct);
        Product p;
        if (id.HasValue)
        {
            p =
                await Details(db.Products).SingleOrDefaultAsync(p => p.Id == id && p.SellerProfileId == seller.Id, ct)
                ?? throw new CatalogException("PRODUCT_NOT_FOUND", 404);
            Version(p, r.ExpectedVersion);
        }
        else
        {
            Require(
                await db.Products.CountAsync(p => p.SellerProfileId == seller.Id, ct) < 500,
                "PRODUCT_QUOTA_EXCEEDED"
            );
            p = new Product
            {
                Seller = seller,
                SellerProfileId = seller.Id,
                CreatedAt = Now,
            };
            db.Products.Add(p);
        }
        p.NameVi = r.NameVi.Trim();
        p.NameEn = Empty(r.NameEn);
        p.DescriptionVi = (r.DescriptionVi ?? "").Trim();
        p.DescriptionEn = Empty(r.DescriptionEn);
        p.CategoryCode = r.CategoryCode;
        p.Unit = r.Unit;
        p.ReferencePrice = r.ReferencePrice;
        p.Currency = r.Currency;
        p.MinQuantity = r.MinQuantity;
        p.MonthlyCapacity = r.MonthlyCapacity;
        p.Packaging = (r.Packaging ?? "").Trim();
        p.ImageId = r.ImageId;
        if (r.Content is not null)
            p.ContentJson = JsonSerializer.Serialize(r.Content);
        foreach (var link in p.Markets.Where(m => !r.Markets.Contains(m.MarketCode)).ToArray())
        {
            db.Remove(link);
            p.Markets.Remove(link);
        }
        foreach (var market in r.Markets.Where(m => p.Markets.All(link => link.MarketCode != m)))
            p.Markets.Add(new ProductMarket { Product = p, MarketCode = market });
        if (p.Status == ProductStatus.Published)
            Ready(p);
        p.UpdatedAt = Now;
        Index(p);
        await Persist(ct);
        translations.Notify();
        return Own(await Details(db.Products).SingleAsync(x => x.Id == p.Id, ct));
    }

    public async Task<OwnProductResponse> PublishAsync(
        Guid owner,
        Guid id,
        ProductPublicationRequest r,
        CancellationToken ct
    )
    {
        var seller = await Seller(owner, ct, true);
        var p =
            await Details(db.Products).SingleOrDefaultAsync(p => p.Id == id && p.SellerProfileId == seller.Id, ct)
            ?? throw new CatalogException("PRODUCT_NOT_FOUND", 404);
        Version(p, r.ExpectedVersion);
        if (r.Published)
        {
            Require(seller.Status == SellerProfileStatus.Published, "STOREFRONT_NOT_PUBLISHED", 409);
            Ready(p);
        }
        if (r.Published)
            await digests.EnqueueFirstPublicationAsync(p, ct);
        p.Status = r.Published ? ProductStatus.Published : ProductStatus.Draft;
        p.UpdatedAt = Now;
        await Persist(ct);
        if (r.Published)
            translations.Notify();
        return Own(p);
    }

    public async Task<ProductImportResponse> ImportAsync(Guid owner, CancellationToken ct)
    {
        var seller = await Seller(owner, ct, true);
        var record = await db
            .OnboardingRecords.AsNoTracking()
            .SingleOrDefaultAsync(r => r.OwnerId == owner && r.Role == "Seller" && r.Completed, ct);
        Require(record is not null, "ONBOARDING_PRODUCTS_REQUIRED", 409);
        using var draft = JsonDocument.Parse(record!.DraftJson);
        var root = draft.RootElement;
        Require(
            root.TryGetProperty("products", out var list) && list.ValueKind == JsonValueKind.Array,
            "ONBOARDING_PRODUCTS_REQUIRED",
            409
        );
        static string Text(JsonElement p, string key) =>
            p.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : "";
        static decimal? Number(JsonElement p, string key) =>
            decimal.TryParse(Text(p, key), NumberStyles.Number, CultureInfo.InvariantCulture, out var n)
            && n is >= 0.001m and <= 1_000_000_000
            && decimal.Round(n, 3) == n
                ? n
                : null;
        var existing = (
            await db
                .Products.Where(p => p.SellerProfileId == seller.Id && p.OnboardingProductId != null)
                .Select(p => p.OnboardingProductId!)
                .ToListAsync(ct)
        ).ToHashSet();
        var count = await db.Products.CountAsync(p => p.SellerProfileId == seller.Id, ct);
        var categories = (await db.SupplierCategories.Select(c => c.Code).ToListAsync(ct)).ToHashSet();
        var markets = (await db.SupplierMarkets.Select(m => m.Code).ToListAsync(ct)).ToHashSet();
        var created = 0;
        var skipped = 0;
        var imagesSkipped = 0;
        var imageIds = new List<Guid>();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            foreach (var source in list.EnumerateArray().Take(30))
            {
                if (source.ValueKind != JsonValueKind.Object)
                {
                    skipped++;
                    continue;
                }
                var sourceId = Text(source, "id");
                var name = Text(source, "name");
                var category = Text(source, "category");
                var moq = Number(source, "moq");
                if (
                    sourceId.Length is < 1 or > 100
                    || existing.Contains(sourceId)
                    || name.Length is < 2 or > 200
                    || !categories.Contains(category)
                    || moq is null
                )
                {
                    skipped++;
                    continue;
                }
                Require(count + created < 500, "PRODUCT_QUOTA_EXCEEDED");
                var capacity = Number(source, "capacity");
                var p = new Product
                {
                    Seller = seller,
                    SellerProfileId = seller.Id,
                    OnboardingProductId = sourceId,
                    NameVi = name,
                    CategoryCode = category,
                    DescriptionVi = Text(source, "description")[..Math.Min(3000, Text(source, "description").Length)],
                    Packaging = Text(source, "packaging")[..Math.Min(500, Text(source, "packaging").Length)],
                    MinQuantity = moq.Value,
                    MonthlyCapacity = capacity >= moq ? capacity : null,
                    CreatedAt = Now,
                    UpdatedAt = Now,
                };
                if (
                    source.TryGetProperty("markets", out var sourceMarkets)
                    && sourceMarkets.ValueKind == JsonValueKind.Array
                )
                    foreach (
                        var market in sourceMarkets
                            .EnumerateArray()
                            .Where(x => x.ValueKind == JsonValueKind.String)
                            .Select(x => x.GetString()!)
                            .Distinct()
                            .Where(markets.Contains)
                    )
                        p.Markets.Add(new ProductMarket { Product = p, MarketCode = market });
                if (source.TryGetProperty("image", out var image) && image.ValueKind == JsonValueKind.Object)
                {
                    try
                    {
                        var imageId = Text(image, "id");
                        Require(
                            imageId.StartsWith(owner + "/", StringComparison.Ordinal)
                                && Guid.TryParse(imageId.Split('/').Last(), out _),
                            "PRODUCT_IMAGE_INVALID"
                        );
                        var fileId = Guid.Parse(imageId.Split('/').Last());
                        var original = await db
                            .PrivateAttachments.AsNoTracking()
                            .SingleOrDefaultAsync(f => f.Id == fileId && f.OwnerId == owner, ct);
                        Require(
                            original is not null
                                && original.ContentType is "image/png" or "image/jpeg" or "image/webp"
                                && original.Size <= 5 * 1024 * 1024,
                            "PRODUCT_IMAGE_INVALID"
                        );
                        var path = Path.Combine(EvidenceRoot, fileId.ToString("N"));
                        Require(File.Exists(path), "PRODUCT_IMAGE_INVALID");
                        var bytes = await File.ReadAllBytesAsync(path, ct);
                        Require(
                            Convert.ToHexString(SHA256.HashData(bytes)) == original!.Sha256,
                            "PRODUCT_IMAGE_INVALID"
                        );
                        var normalized = await images.ProcessAsync(bytes, ct);
                        var media = await StoreImage(owner, normalized, ct);
                        imageIds.Add(media.Id);
                        p.Image = media;
                        p.ImageId = media.Id;
                    }
                    catch (CatalogException)
                    {
                        imagesSkipped++;
                    }
                }
                Index(p);
                db.Products.Add(p);
                existing.Add(sourceId);
                created++;
            }
            await Persist(ct);
            await tx.CommitAsync(ct);
            return new(created, skipped, imagesSkipped);
        }
        catch
        {
            await tx.RollbackAsync(CancellationToken.None);
            foreach (var id in imageIds)
                File.Delete(ImagePath(id));
            throw;
        }
    }

    private async Task<ProductImage> StoreImage(Guid owner, byte[] jpeg, CancellationToken ct)
    {
        Require(await db.ProductImages.CountAsync(i => i.OwnerId == owner, ct) < 500, "PRODUCT_IMAGE_QUOTA_EXCEEDED");
        var image = new ProductImage
        {
            OwnerId = owner,
            Size = jpeg.Length,
            CreatedAt = Now,
        };
        Directory.CreateDirectory(MediaRoot);
        try
        {
            await File.WriteAllBytesAsync(ImagePath(image.Id), jpeg, ct);
        }
        catch
        {
            File.Delete(ImagePath(image.Id));
            throw;
        }
        db.ProductImages.Add(image);
        return image;
    }

    public async Task<ProductImageResponse> UploadImageAsync(Guid owner, byte[] bytes, CancellationToken ct)
    {
        await Seller(owner, ct, true);
        var jpeg = await images.ProcessAsync(bytes, ct);
        var image = await StoreImage(owner, jpeg, ct);
        try
        {
            await Persist(ct);
        }
        catch
        {
            File.Delete(ImagePath(image.Id));
            throw;
        }
        return new(image.Id);
    }

    public async Task<CatalogImageContent?> ImageAsync(Guid id, bool product, Guid? owner, CancellationToken ct)
    {
        Guid? image;
        if (product)
            image = await Visible.Where(p => p.Id == id).Select(p => p.ImageId).SingleOrDefaultAsync(ct);
        else
            image = await db
                .ProductImages.Where(i => i.Id == id && i.OwnerId == owner)
                .Select(i => (Guid?)i.Id)
                .SingleOrDefaultAsync(ct);
        if (!image.HasValue || !File.Exists(ImagePath(image.Value)))
            return null;
        return new(await File.ReadAllBytesAsync(ImagePath(image.Value), ct));
    }

    private static string? Empty(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static void Index(Product p)
    {
        var normalized = SupplierService.Normalize($"{p.NameVi} {p.NameEn} {p.DescriptionVi} {p.DescriptionEn}");
        p.SearchText = normalized[..Math.Min(4000, normalized.Length)];
    }

    /// <summary>
    /// Public responses: fills the English name and description the seller left empty from stored machine
    /// translations (prepared in the background by ContentTranslationWorker). Never calls a translator.
    /// </summary>
    private async Task<ProductResponse[]> Translated(IReadOnlyList<Product> products, CancellationToken ct)
    {
        var translations = await StoredTranslations.ReadAsync(
            db,
            TranslationSources.Product,
            products.SelectMany(ProductTranslation.Sources).ToDictionary(x => x.Key, x => x.Value),
            "en",
            ct
        );
        return products.Select(p => ProductTranslation.Apply(Map(p), translations)).ToArray();
    }

    private static ProductResponse Map(Product p) =>
        new(
            p.Id,
            p.NameVi,
            p.NameEn,
            p.DescriptionVi,
            p.DescriptionEn,
            new(p.CategoryCode, p.Category.NameVi, p.Category.NameEn),
            p.Unit,
            p.ReferencePrice,
            p.Currency,
            p.MinQuantity,
            p.MonthlyCapacity,
            p.Packaging,
            p.Markets.OrderBy(m => m.Market.SortOrder)
                .Select(m => new SupplierTag(m.MarketCode, m.Market.NameVi, m.Market.NameEn))
                .ToArray(),
            p.ImageId.HasValue,
            new(
                p.Seller.Id,
                p.Seller.DisplayName,
                p.Seller.Province,
                p.Seller.TrustLevel,
                p.Seller.VerificationScope,
                p.Seller.VerificationValidUntil
            ),
            p.CreatedAt,
            p.UpdatedAt
        )
        {
            Content = JsonSerializer.Deserialize<ProductContent>(p.ContentJson) ?? new(),
        };

    private static OwnProductResponse Own(Product p) =>
        new(
            Map(p),
            p.Status.ToString(),
            Convert.ToBase64String(p.RowVersion),
            p.ImageId,
            p.OnboardingProductId is not null
        );
}
