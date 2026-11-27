using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Models;

namespace VYGO.Api.Features.Catalog.Persistence;

internal static class CatalogConfiguration
{
    internal static void ConfigureCatalog(this ModelBuilder builder)
    {
        builder.Entity<Product>(e =>
        {
            e.ToTable(
                "Products",
                table =>
                {
                    table.HasCheckConstraint(
                        "CK_Products_Quantity",
                        "[MinQuantity] > 0 AND ([MonthlyCapacity] IS NULL OR [MonthlyCapacity] >= [MinQuantity])"
                    );
                    table.HasCheckConstraint("CK_Products_Price", "[ReferencePrice] IS NULL OR [ReferencePrice] >= 0");
                    table.HasCheckConstraint("CK_Products_Status", "[Status] IN (0, 1)");
                }
            );
            e.Property(x => x.NameVi).HasMaxLength(200);
            e.Property(x => x.NameEn).HasMaxLength(200);
            e.Property(x => x.DescriptionVi).HasMaxLength(3000);
            e.Property(x => x.DescriptionEn).HasMaxLength(3000);
            e.Property(x => x.CategoryCode).HasMaxLength(30);
            e.Property(x => x.Unit).HasMaxLength(20);
            e.Property(x => x.Currency).HasMaxLength(3);
            e.Property(x => x.Packaging).HasMaxLength(500);
            e.Property(x => x.SearchText).HasMaxLength(4000);
            e.Property(x => x.OnboardingProductId).HasMaxLength(100);
            e.Property(x => x.ReferencePrice).HasPrecision(18, 2);
            e.Property(x => x.MinQuantity).HasPrecision(18, 3);
            e.Property(x => x.MonthlyCapacity).HasPrecision(18, 3);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasIndex(x => new { x.SellerProfileId, x.OnboardingProductId })
                .IsUnique()
                .HasFilter("[OnboardingProductId] IS NOT NULL");
            e.HasIndex(x => new
            {
                x.Status,
                x.CategoryCode,
                x.CreatedAt,
            });
            e.HasIndex(x => new
            {
                x.SellerProfileId,
                x.Status,
                x.CreatedAt,
            });
            e.HasOne(x => x.Seller).WithMany().HasForeignKey(x => x.SellerProfileId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryCode).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Image).WithMany().HasForeignKey(x => x.ImageId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<ProductImage>(e =>
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict)
        );
        builder.Entity<ProductAsset>(e =>
        {
            e.Property(x => x.Kind).HasMaxLength(10);
            e.Property(x => x.ContentType).HasMaxLength(50);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OwnerId, x.CreatedAt });
        });
        builder.Entity<ProductReview>(e =>
        {
            e.ToTable(
                "ProductReviews",
                t =>
                    t.HasCheckConstraint(
                        "CK_ProductReviews_Scores",
                        "[Quality] BETWEEN 1 AND 5 AND [Delivery] BETWEEN 1 AND 5 AND [Communication] BETWEEN 1 AND 5"
                    )
            );
            e.Property(x => x.BuyerName).HasMaxLength(200);
            e.Property(x => x.Comment).HasMaxLength(2000);
            e.Property(x => x.SellerReply).HasMaxLength(1000);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasIndex(x => new { x.ProductId, x.RfqId }).IsUnique();
            e.HasIndex(x => new { x.ProductId, x.CreatedAt });
            e.HasOne<Product>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<VYGO.Api.Features.Trade.Models.Rfq>()
                .WithMany()
                .HasForeignKey(x => x.RfqId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.BuyerId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<ProductMarket>(e =>
        {
            e.HasKey(x => new { x.ProductId, x.MarketCode });
            e.Property(x => x.MarketCode).HasMaxLength(10);
            e.HasOne(x => x.Product)
                .WithMany(x => x.Markets)
                .HasForeignKey(x => x.ProductId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Market).WithMany().HasForeignKey(x => x.MarketCode).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
