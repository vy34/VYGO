using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Suppliers.Persistence;

internal static class SupplierModelConfiguration
{
    internal static void ConfigureSuppliers(this ModelBuilder builder)
    {
        builder.Entity<SellerProfile>(profile =>
        {
            profile.ToTable(
                "SellerProfiles",
                table =>
                {
                    table.HasCheckConstraint(
                        "CK_SellerProfiles_Trust",
                        "[TrustLevel] BETWEEN 0 AND 3 AND ([TrustLevel] = 0 OR [VerifiedAt] IS NOT NULL)"
                    );
                    table.HasCheckConstraint(
                        "CK_SellerProfiles_Capacity",
                        "[MonthlyCapacityTons] IS NULL OR [MonthlyCapacityTons] > 0"
                    );
                }
            );
            profile.HasKey(x => x.Id);
            profile.HasIndex(x => x.OwnerUserId).IsUnique();
            profile.HasIndex(x => new
            {
                x.Status,
                x.TrustLevel,
                x.DisplayName,
            });
            profile.Property(x => x.DisplayName).HasMaxLength(200);
            profile.Property(x => x.Province).HasMaxLength(100);
            profile.Property(x => x.DescriptionVi).HasMaxLength(2000);
            profile.Property(x => x.DescriptionEn).HasMaxLength(2000);
            profile.Property(x => x.StorefrontJson).HasDefaultValue("{}");
            profile.Property(x => x.SearchText).HasMaxLength(5000);
            profile.Property(x => x.MonthlyCapacityTons).HasPrecision(18, 3);
            profile.Property(x => x.RowVersion).IsRowVersion();
            profile
                .HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(x => x.OwnerUserId)
                .OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<SupplierCategory>(category =>
        {
            category.HasKey(x => x.Code);
            category.Property(x => x.Code).HasMaxLength(30);
            category.Property(x => x.NameVi).HasMaxLength(100);
            category.Property(x => x.NameEn).HasMaxLength(100);
            category.HasData(
                new SupplierCategory
                {
                    Code = "coffee",
                    NameVi = "Cà phê",
                    NameEn = "Coffee",
                    SortOrder = 1,
                },
                new SupplierCategory
                {
                    Code = "cashew",
                    NameVi = "Hạt điều",
                    NameEn = "Cashew",
                    SortOrder = 2,
                },
                new SupplierCategory
                {
                    Code = "pepper",
                    NameVi = "Hạt tiêu",
                    NameEn = "Pepper",
                    SortOrder = 3,
                },
                new SupplierCategory
                {
                    Code = "rice",
                    NameVi = "Gạo",
                    NameEn = "Rice",
                    SortOrder = 4,
                },
                new SupplierCategory
                {
                    Code = "fruit",
                    NameVi = "Trái cây",
                    NameEn = "Fruit",
                    SortOrder = 5,
                },
                new SupplierCategory
                {
                    Code = "vegetables",
                    NameVi = "Rau củ",
                    NameEn = "Vegetables",
                    SortOrder = 6,
                },
                new SupplierCategory
                {
                    Code = "seafood",
                    NameVi = "Thủy sản",
                    NameEn = "Seafood",
                    SortOrder = 7,
                },
                new SupplierCategory
                {
                    Code = "processed",
                    NameVi = "Thực phẩm chế biến khác",
                    NameEn = "Other processed foods",
                    SortOrder = 8,
                },
                new SupplierCategory
                {
                    Code = "other",
                    NameVi = "Nông sản khác",
                    NameEn = "Other agricultural products",
                    SortOrder = 99,
                },
                new SupplierCategory
                {
                    Code = "tea",
                    NameVi = "Trà & trà thảo mộc",
                    NameEn = "Tea & herbal infusions",
                    SortOrder = 10,
                },
                new SupplierCategory
                {
                    Code = "beverages",
                    NameVi = "Đồ uống pha sẵn",
                    NameEn = "Ready-to-drink beverages",
                    SortOrder = 11,
                },
                new SupplierCategory
                {
                    Code = "dairy",
                    NameVi = "Sữa & sản phẩm từ sữa",
                    NameEn = "Dairy products",
                    SortOrder = 12,
                },
                new SupplierCategory
                {
                    Code = "snacks",
                    NameVi = "Bánh kẹo & đồ ăn nhẹ",
                    NameEn = "Bakery, confectionery & snacks",
                    SortOrder = 13,
                },
                new SupplierCategory
                {
                    Code = "instant-food",
                    NameVi = "Thực phẩm ăn liền",
                    NameEn = "Instant foods",
                    SortOrder = 14,
                },
                new SupplierCategory
                {
                    Code = "condiments",
                    NameVi = "Gia vị & nước xốt",
                    NameEn = "Seasonings & sauces",
                    SortOrder = 15,
                },
                new SupplierCategory
                {
                    Code = "ingredients",
                    NameVi = "Nguyên liệu thực phẩm",
                    NameEn = "Food ingredients",
                    SortOrder = 16,
                },
                new SupplierCategory
                {
                    Code = "seeds",
                    NameVi = "Giống cây trồng",
                    NameEn = "Crop seeds",
                    SortOrder = 17,
                },
                new SupplierCategory
                {
                    Code = "grains",
                    NameVi = "Ngũ cốc khác",
                    NameEn = "Other grains",
                    SortOrder = 18,
                }
            );
        });
        builder.Entity<SupplierMarket>(market =>
        {
            market.HasKey(x => x.Code);
            market.Property(x => x.Code).HasMaxLength(10);
            market.Property(x => x.NameVi).HasMaxLength(100);
            market.Property(x => x.NameEn).HasMaxLength(100);
            market.HasData(
                new SupplierMarket
                {
                    Code = "VN",
                    NameVi = "Việt Nam",
                    NameEn = "Vietnam",
                    SortOrder = 1,
                },
                new SupplierMarket
                {
                    Code = "EU",
                    NameVi = "Liên minh châu Âu (EU)",
                    NameEn = "European Union (EU)",
                    SortOrder = 2,
                },
                new SupplierMarket
                {
                    Code = "US",
                    NameVi = "Hoa Kỳ",
                    NameEn = "United States",
                    SortOrder = 3,
                },
                new SupplierMarket
                {
                    Code = "JP",
                    NameVi = "Nhật Bản",
                    NameEn = "Japan",
                    SortOrder = 4,
                },
                new SupplierMarket
                {
                    Code = "KR",
                    NameVi = "Hàn Quốc",
                    NameEn = "South Korea",
                    SortOrder = 5,
                },
                new SupplierMarket
                {
                    Code = "CN",
                    NameVi = "Trung Quốc",
                    NameEn = "China",
                    SortOrder = 6,
                },
                new SupplierMarket
                {
                    Code = "AU",
                    NameVi = "Úc",
                    NameEn = "Australia",
                    SortOrder = 7,
                }
            );
        });
        builder.Entity<SellerCategory>(link =>
        {
            link.HasKey(x => new { x.SellerId, x.CategoryCode });
            link.HasOne(x => x.Seller)
                .WithMany(x => x.Categories)
                .HasForeignKey(x => x.SellerId)
                .OnDelete(DeleteBehavior.Restrict);
            link.HasOne(x => x.Category)
                .WithMany()
                .HasForeignKey(x => x.CategoryCode)
                .OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<SellerMarket>(link =>
        {
            link.HasKey(x => new { x.SellerId, x.MarketCode });
            link.HasOne(x => x.Seller)
                .WithMany(x => x.Markets)
                .HasForeignKey(x => x.SellerId)
                .OnDelete(DeleteBehavior.Restrict);
            link.HasOne(x => x.Market).WithMany().HasForeignKey(x => x.MarketCode).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
