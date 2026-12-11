using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;

namespace VYGO.Api.Features.Catalog.Services;

public sealed partial class CatalogService
{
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
}
