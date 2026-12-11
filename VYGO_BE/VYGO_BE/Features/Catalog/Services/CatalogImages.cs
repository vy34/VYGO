using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;

namespace VYGO.Api.Features.Catalog.Services;

public sealed partial class CatalogService
{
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
}
