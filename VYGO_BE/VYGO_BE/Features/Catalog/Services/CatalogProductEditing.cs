using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Catalog.Services;

public sealed partial class CatalogService
{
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
        var firstPublication = r.Published && p.FirstPublishedAt is null;
        if (firstPublication)
            await digests.EnqueueFirstPublicationAsync(p, ct);
        p.Status = r.Published ? ProductStatus.Published : ProductStatus.Draft;
        p.UpdatedAt = Now;
        await Persist(ct);
        if (firstPublication)
            productEmails.Notify();
        if (r.Published)
            translations.Notify();
        return Own(p);
    }
}
