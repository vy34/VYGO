using System.ComponentModel.DataAnnotations;
using System.Diagnostics.CodeAnalysis;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Catalog.Services;

public sealed class ProductExperienceService(
    VygoDbContext db,
    IConfiguration configuration,
    TimeProvider clock,
    ICatalogImageProcessor images
) : IProductExperienceService
{
    private IQueryable<Product> Visible =>
        db
            .Products.AsNoTracking()
            .Where(p => p.Status == ProductStatus.Published && p.Seller.Status == SellerProfileStatus.Published);
    private string Root =>
        Path.Combine(
            Path.GetFullPath(
                configuration["Documents:StoragePath"]
                    ?? Path.Combine(Directory.GetCurrentDirectory(), "private-documents")
            ),
            "product-assets"
        );

    private string AssetPath(Guid id) => Path.Combine(Root, id.ToString("N"));

    private static void Require([DoesNotReturnIf(false)] bool condition, string code, int status = 400)
    {
        if (!condition)
            throw new CatalogException(code, status);
    }

    private static T Read<T>(string json) => JsonSerializer.Deserialize<T>(json)!;

    private async Task<Product> PublicProduct(Guid id, CancellationToken ct) =>
        await Visible.SingleOrDefaultAsync(p => p.Id == id, ct) ?? throw new CatalogException("PRODUCT_NOT_FOUND", 404);

    public async Task ValidateContentAsync(Guid owner, ProductContent c, CancellationToken ct)
    {
        static bool Valid(object? value) =>
            value is not null && Validator.TryValidateObject(value, new ValidationContext(value), null, true);
        Require(
            Valid(c)
                && c.Highlights is not null
                && c.Specifications is not null
                && c.Media is not null
                && c.Certificates is not null,
            "PRODUCT_CONTENT_INVALID"
        );
        Require(
            c.Highlights.All(x => Valid(x) && !string.IsNullOrWhiteSpace(x.Vi))
                && c.Specifications.All(Valid)
                && c.Media.All(Valid)
                && c.Certificates.All(x =>
                    Valid(x) && (x.IssuedOn is null || x.ExpiresOn is null || x.IssuedOn <= x.ExpiresOn)
                )
                && new[] { c.LeadTime, c.Delivery, c.ShippingFee, c.Payment, c.Claims, c.SamplePolicy }.All(Valid),
            "PRODUCT_CONTENT_INVALID"
        );
        var references = c
            .Media.Select(m => (m.AssetId, m.Kind))
            .Concat(c.Certificates.Select(x => (x.AssetId, Kind: "document")))
            .ToArray();
        Require(references.Select(x => x.AssetId).Distinct().Count() == references.Length, "PRODUCT_CONTENT_INVALID");
        var ids = references.Select(x => x.AssetId).ToArray();
        var assets = await db
            .ProductAssets.AsNoTracking()
            .Where(a => a.OwnerId == owner && ids.Contains(a.Id))
            .ToListAsync(ct);
        Require(
            references.All(r =>
                assets.Any(a => a.Id == r.AssetId && a.Kind == r.Kind) && File.Exists(AssetPath(r.AssetId))
            ),
            "PRODUCT_ASSET_INVALID"
        );
    }

    public async Task<ProductAssetResponse> UploadAsync(
        Guid owner,
        byte[] bytes,
        string kind,
        Guid? reviewProduct,
        CancellationToken ct
    )
    {
        if (reviewProduct is { } product)
        {
            Require(
                kind == "image" && (await EligibilityAsync(owner, product, ct)).Length > 0,
                "REVIEW_NOT_ELIGIBLE",
                403
            );
        }
        else
            Require(
                await db.SellerProfiles.AnyAsync(
                    s => s.OwnerUserId == owner && s.Status != SellerProfileStatus.Suspended,
                    ct
                ),
                "SELLER_PROFILE_REQUIRED",
                409
            );
        Require(
            bytes.Length > 0
                && bytes.Length
                    <= (
                        kind == "video" ? 25
                        : kind == "document" ? 10
                        : 5
                    )
                        * 1024
                        * 1024,
            "PRODUCT_ASSET_INVALID"
        );
        Require(await db.ProductAssets.CountAsync(a => a.OwnerId == owner, ct) < 1000, "PRODUCT_ASSET_QUOTA_EXCEEDED");
        string type;
        if (kind == "image")
        {
            bytes = await images.ProcessAsync(bytes, ct);
            type = "image/jpeg";
        }
        else if (kind == "document")
        {
            Require(bytes.AsSpan().StartsWith("%PDF-"u8), "PRODUCT_ASSET_INVALID");
            type = "application/pdf";
        }
        else if (kind == "video")
        {
            Require(bytes.Length > 12 && bytes.AsSpan(4, 4).SequenceEqual("ftyp"u8), "PRODUCT_ASSET_INVALID");
            type = "video/mp4";
        }
        else
            throw new CatalogException("PRODUCT_ASSET_INVALID");
        var asset = new ProductAsset
        {
            OwnerId = owner,
            Kind = kind,
            ContentType = type,
            Size = bytes.Length,
            CreatedAt = clock.GetUtcNow(),
        };
        Directory.CreateDirectory(Root);
        try
        {
            await File.WriteAllBytesAsync(AssetPath(asset.Id), bytes, ct);
            db.ProductAssets.Add(asset);
            await db.SaveChangesAsync(ct);
        }
        catch
        {
            File.Delete(AssetPath(asset.Id));
            throw;
        }
        return new(asset.Id, kind);
    }

    public async Task<ProductAssetContent?> AssetAsync(Guid product, Guid asset, Guid? owner, CancellationToken ct)
    {
        var file = await db.ProductAssets.AsNoTracking().SingleOrDefaultAsync(x => x.Id == asset, ct);
        if (file is null || !File.Exists(AssetPath(asset)))
            return null;
        var allowed = owner.HasValue && file.OwnerId == owner;
        if (!allowed)
        {
            var p = await Visible.SingleOrDefaultAsync(x => x.Id == product, ct);
            if (p is null)
                return null;
            var c = Read<ProductContent>(p.ContentJson);
            allowed = c.Media.Any(x => x.AssetId == asset) || c.Certificates.Any(x => x.AssetId == asset);
            if (!allowed && file.Kind == "image")
            {
                var photos = await db
                    .ProductReviews.Where(r => r.ProductId == product)
                    .Select(r => r.PhotosJson)
                    .ToListAsync(ct);
                allowed = photos.Any(json => Read<Guid[]>(json).Contains(asset));
            }
        }
        return allowed ? new(await File.ReadAllBytesAsync(AssetPath(asset), ct), file.ContentType) : null;
    }

    private static ProductReviewResponse Map(ProductReview r) =>
        new(
            r.Id,
            r.BuyerName,
            r.Quality,
            r.Delivery,
            r.Communication,
            r.Comment,
            Read<Guid[]>(r.PhotosJson),
            r.CreatedAt,
            r.SellerReply,
            r.RepliedAt
        );

    public async Task<ProductReviewPage> ReviewsAsync(Guid product, int page, CancellationToken ct)
    {
        await PublicProduct(product, ct);
        Require(page is >= 1 and <= 10000, "FILTER_INVALID");
        var query = db.ProductReviews.AsNoTracking().Where(r => r.ProductId == product);
        var stats = await query
            .GroupBy(r => r.ProductId)
            .Select(g => new
            {
                Count = g.Count(),
                Q = g.Average(x => (double)x.Quality),
                D = g.Average(x => (double)x.Delivery),
                C = g.Average(x => (double)x.Communication),
            })
            .SingleOrDefaultAsync(ct);
        var items = await query
            .OrderByDescending(r => r.CreatedAt)
            .ThenBy(r => r.Id)
            .Skip((page - 1) * 6)
            .Take(6)
            .ToListAsync(ct);
        return new(
            items.Select(Map).ToArray(),
            stats?.Count ?? 0,
            page,
            (int)Math.Ceiling((stats?.Count ?? 0) / 6d),
            stats is null ? null : (stats.Q + stats.D + stats.C) / 3,
            stats?.Q,
            stats?.D,
            stats?.C
        );
    }

    public async Task<ReviewEligibility[]> EligibilityAsync(Guid buyer, Guid product, CancellationToken ct)
    {
        var p = await PublicProduct(product, ct);
        var completedOrders = db.Set<VYGO.Api.Features.Trade.Models.SalesDocument>()
            .Where(order =>
                order.Kind == "Order"
                && order.BuyerId == buyer
                && order.CompletedAt != null
                && !order.Holds.Any(h => h.Active)
                && order.Lines.Any(l => l.ProductId == product && l.CompletedAcceptedQuantity > 0)
            )
            .Select(order => order.RfqId);
        var mergedSources =
            from order in db.Set<VYGO.Api.Features.Trade.Models.SalesDocument>()
            from line in order.Lines
            join origin in db.Set<VYGO.Api.Features.Trade.Models.SalesLine>() on line.SourceLineId equals origin.Id
            join source in db.Set<VYGO.Api.Features.Trade.Models.SalesDocument>() on origin.DocumentId equals source.Id
            where
                order.Kind == "Order"
                && order.BuyerId == buyer
                && order.CompletedAt != null
                && !order.Holds.Any(h => h.Active)
                && line.ProductId == product
                && line.CompletedAcceptedQuantity > 0
            select source.RfqId;
        var candidates = await db
            .Rfqs.AsNoTracking()
            .Where(r =>
                r.BuyerId == buyer
                && r.SellerProfileId == p.SellerProfileId
                && (r.Status == "Completed" || completedOrders.Contains(r.Id) || mergedSources.Contains(r.Id))
                && r.Kind != "Sample"
                && !db.ProductReviews.Any(v => v.RfqId == r.Id && v.ProductId == product)
            )
            .ToListAsync(ct);
        return candidates
            .Where(r => Read<RfqItemRequest[]>(r.ItemsJson).Any(i => i.ProductId == product))
            .Select(r => new ReviewEligibility(r.Id, r.Subject))
            .ToArray();
    }

    public async Task<ProductReviewResponse> ReviewAsync(
        Guid buyer,
        Guid product,
        SaveProductReview r,
        CancellationToken ct
    )
    {
        Require((await EligibilityAsync(buyer, product, ct)).Any(x => x.RfqId == r.RfqId), "REVIEW_NOT_ELIGIBLE", 403);
        Require(
            r.Quality is >= 1 and <= 5
                && r.Delivery is >= 1 and <= 5
                && r.Communication is >= 1 and <= 5
                && r.Comment.Trim().Length is >= 10 and <= 2000
                && r.Photos is not null
                && r.Photos.Length <= 4
                && r.Photos.Distinct().Count() == r.Photos.Length,
            "REVIEW_INVALID"
        );
        Require(
            await db.ProductAssets.CountAsync(
                a => r.Photos.Contains(a.Id) && a.OwnerId == buyer && a.Kind == "image",
                ct
            ) == r.Photos.Length,
            "PRODUCT_ASSET_INVALID"
        );
        var rfq = await db.Rfqs.AsNoTracking().SingleAsync(x => x.Id == r.RfqId, ct);
        var review = new ProductReview
        {
            ProductId = product,
            RfqId = r.RfqId,
            BuyerId = buyer,
            BuyerName = rfq.BuyerName,
            Quality = r.Quality,
            Delivery = r.Delivery,
            Communication = r.Communication,
            Comment = r.Comment.Trim(),
            PhotosJson = JsonSerializer.Serialize(r.Photos),
            CreatedAt = clock.GetUtcNow(),
        };
        db.ProductReviews.Add(review);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException e)
            when (e.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
        {
            throw new CatalogException("REVIEW_ALREADY_EXISTS", 409);
        }
        return Map(review);
    }

    public async Task<ProductReviewResponse> ReplyAsync(
        Guid seller,
        Guid product,
        Guid review,
        ProductReviewReply r,
        CancellationToken ct
    )
    {
        Require(
            await db.Products.AnyAsync(
                p =>
                    p.Id == product
                    && p.Seller.OwnerUserId == seller
                    && p.Seller.Status != SellerProfileStatus.Suspended,
                ct
            ),
            "PRODUCT_NOT_FOUND",
            404
        );
        var value =
            await db.ProductReviews.SingleOrDefaultAsync(x => x.Id == review && x.ProductId == product, ct)
            ?? throw new CatalogException("REVIEW_NOT_FOUND", 404);
        Require(value.SellerReply is null, "REVIEW_ALREADY_REPLIED", 409);
        Require(r.Message.Trim().Length is >= 3 and <= 1000, "REVIEW_INVALID");
        value.SellerReply = r.Message.Trim();
        value.RepliedAt = clock.GetUtcNow();
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new CatalogException("REVIEW_ALREADY_REPLIED", 409);
        }
        return Map(value);
    }

    public Task<bool> CanReplyAsync(Guid seller, Guid product, CancellationToken ct) =>
        db.Products.AnyAsync(
            p => p.Id == product && p.Seller.OwnerUserId == seller && p.Seller.Status != SellerProfileStatus.Suspended,
            ct
        );
}
