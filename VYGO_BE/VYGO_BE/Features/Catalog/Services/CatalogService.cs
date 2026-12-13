using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Assistant.Services;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Suppliers.Services;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Catalog.Services;

public sealed partial class CatalogService(
    VygoDbContext db,
    IConfiguration configuration,
    TimeProvider clock,
    IOnboardingService onboarding,
    ICatalogImageProcessor images,
    IProductExperienceService experience,
    ProductDigestService digests,
    ProductDigestSignal productEmails,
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
        Require(
            page is >= 1 and <= 10000
                && (status is null or "" or "Draft" or "Published" or "Public" or "Hidden" or "Unpublished"),
            "FILTER_INVALID"
        );
        await onboarding.ExpireAsync(ct);
        var seller = await Seller(owner, ct);
        var query = db.Products.AsNoTracking().Where(p => p.SellerProfileId == seller.Id);
        var storefrontPublic = seller.Status == SellerProfileStatus.Published;
        query = status switch
        {
            "Draft" => query.Where(p => p.Status == ProductStatus.Draft),
            "Published" => query.Where(p => p.Status == ProductStatus.Published),
            "Public" => query.Where(p => storefrontPublic && p.Status == ProductStatus.Published),
            "Hidden" => query.Where(p =>
                (p.Status == ProductStatus.Published && !storefrontPublic)
                || (p.Status == ProductStatus.Draft && p.FirstPublishedAt != null)
            ),
            "Unpublished" => query.Where(p => p.Status == ProductStatus.Draft && p.FirstPublishedAt == null),
            _ => query,
        };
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
}
