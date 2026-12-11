using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

public static partial class MarketplaceSeeder
{
    private static async Task SeedSellerAsync(
        VygoDbContext db,
        UserManager<ApplicationUser> users,
        SellerEntry entry,
        string password,
        string mediaRoot,
        string seedDirectory,
        List<string> newFiles,
        Result result
    )
    {
        var email = SellerEmail(entry.TaxId);
        var user = await users.FindByEmailAsync(email);
        if (user is not null)
        {
            // Re-running keeps existing profiles and edits; it only fills what is still empty.
            await EnsurePasswordAsync(users, user, password);
            result.Skipped.Add(email);
            var existing = await db.SellerProfiles.SingleOrDefaultAsync(p => p.OwnerUserId == user.Id);
            if (existing is not null)
                await RefreshSellerAsync(db, existing, entry, seedDirectory, result);
            return;
        }
        // Never adopt a business that already exists under another account.
        if (
            await db.SellerProfiles.AnyAsync(p => p.DisplayName == entry.Name || p.StorefrontJson.Contains(entry.TaxId))
        )
        {
            result.Conflicts.Add($"{entry.Name} ({entry.TaxId})");
            return;
        }
        user = NewUser(email, entry.Name);
        Ensure(await users.CreateAsync(user, password));
        Ensure(await users.AddToRoleAsync(user, UserRoles.Seller));

        var now = DateTimeOffset.UtcNow;
        var content = new StorefrontContent
        {
            TaxId = entry.TaxId,
            LegalForm = entry.LegalForm,
            Address = entry.Address,
            Website = entry.Website,
            Email = email,
            FoundedYear = int.TryParse(entry.FoundedYear, out var year) ? year : null,
            OnboardingLegalPrefilled = true,
            OnboardingContactPrefilled = true,
        };
        var profile = new SellerProfile
        {
            OwnerUserId = user.Id,
            DisplayName = entry.Name,
            SellerType = SellerType.Company,
            Province = entry.Province,
            DescriptionVi = entry.Description,
            StorefrontJson = JsonSerializer.Serialize(content),
            Status = SellerProfileStatus.Published,
            TrustLevel = 0,
            AvatarDataUrl = await LogoDataUrlAsync(seedDirectory, entry.LogoPath!),
            CreatedAt = now,
            UpdatedAt = now,
            SearchText = SupplierService.Normalize($"{entry.Name} {entry.Brand} {entry.Province} {entry.Description}"),
        };
        foreach (var category in entry.Products.Select(p => p.Category).Distinct())
            profile.Categories.Add(new SellerCategory { Seller = profile, CategoryCode = category });
        foreach (var market in entry.Markets)
            profile.Markets.Add(new SellerMarket { Seller = profile, MarketCode = market });
        db.SellerProfiles.Add(profile);

        Directory.CreateDirectory(mediaRoot);
        var products = new List<Product>();
        for (var index = 0; index < entry.Products.Length; index++)
        {
            var item = entry.Products[index];
            var photo = await File.ReadAllBytesAsync(Path.Combine(seedDirectory, item.ImagePath!));
            var image = new ProductImage
            {
                OwnerId = user.Id,
                Size = photo.Length,
                CreatedAt = now,
            };
            var destination = Path.Combine(mediaRoot, image.Id.ToString("N") + ".jpg");
            await File.WriteAllBytesAsync(destination, photo);
            newFiles.Add(destination);
            db.ProductImages.Add(image);

            var specifications = new List<ProductSpecification>
            {
                new()
                {
                    NameVi = "Thương hiệu",
                    NameEn = "Brand",
                    ValueVi = entry.Brand,
                    ValueEn = entry.Brand,
                },
                new()
                {
                    NameVi = "Quy cách",
                    NameEn = "Packaging",
                    ValueVi = item.Packaging,
                    ValueEn = item.Packaging,
                },
                new()
                {
                    NameVi = "Nguồn thông tin sản phẩm",
                    NameEn = "Product information source",
                    ValueVi = Truncate(item.SourceUrl, 300),
                    ValueEn = Truncate(item.SourceUrl, 300),
                },
            };
            specifications.Add(PriceBasis(item));
            var product = new Product
            {
                Seller = profile,
                OnboardingProductId = $"seed-{entry.TaxId}-{index + 1:00}",
                NameVi = item.Name,
                NameEn = item.NameEn,
                CategoryCode = item.Category,
                DescriptionVi = item.Description,
                Unit = item.Unit,
                Packaging = item.Packaging,
                ReferencePrice = item.ReferencePrice,
                Currency = "VND",
                MinQuantity = 1,
                ImageId = image.Id,
                Status = ProductStatus.Published,
                CreatedAt = now,
                UpdatedAt = now,
                FirstPublishedAt = now,
                SearchText = SupplierService.Normalize($"{item.Name} {item.NameEn} {entry.Brand} {item.Description}"),
                ContentJson = JsonSerializer.Serialize(new ProductContent { Specifications = [.. specifications] }),
            };
            foreach (var market in entry.Markets)
                product.Markets.Add(new ProductMarket { Product = product, MarketCode = market });
            products.Add(product);
        }
        db.Products.AddRange(products);
        db.OnboardingRecords.Add(
            new OnboardingRecord
            {
                OwnerId = user.Id,
                Role = UserRoles.Seller,
                Completed = true,
                UpdatedAt = now,
                DraftJson = JsonSerializer.Serialize(
                    new
                    {
                        company = new
                        {
                            companyName = entry.Name,
                            taxId = entry.TaxId,
                            businessType = entry.BusinessType,
                            foundedYear = entry.FoundedYear,
                            province = entry.Province,
                            address = entry.Address,
                            website = entry.Website,
                            contactEmail = email,
                        },
                        products = products.Select(
                            (p, index) =>
                                new
                                {
                                    id = p.OnboardingProductId,
                                    name = p.NameVi,
                                    category = p.CategoryCode,
                                    markets = entry.Markets,
                                    packaging = p.Packaging,
                                    moq = "1",
                                    capacity = "",
                                    description = p.DescriptionVi,
                                    image = (object?)null,
                                    primary = index == 0,
                                }
                        ),
                        license = (object?)null,
                        certificates = Array.Empty<object>(),
                        requestedLevel = "0",
                        puc = "",
                        phc = "",
                        declaration = false,
                        step = 3,
                        completed = true,
                    },
                    Json
                ),
            }
        );
        result.Sellers++;
        result.Products += products.Count;
        result.Created.Add(email);
        if (await GrantDemoTrustAsync(db, profile, entry.TrustLevel, MainCategory(products), now))
            result.LevelsGranted++;
    }

    // Fills a missing logo, missing prices and an absent demo trust level on a seed seller.
    private static async Task RefreshSellerAsync(
        VygoDbContext db,
        SellerProfile profile,
        SellerEntry entry,
        string seedDirectory,
        Result result
    )
    {
        var now = DateTimeOffset.UtcNow;
        if (profile.AvatarDataUrl is null)
        {
            profile.AvatarDataUrl = await LogoDataUrlAsync(seedDirectory, entry.LogoPath!);
            profile.UpdatedAt = now;
            result.LogosAdded++;
        }
        var products = await db.Products.Where(p => p.SellerProfileId == profile.Id).ToListAsync();
        foreach (var item in entry.Products)
        {
            var product = products.SingleOrDefault(p => p.NameVi == item.Name);
            if (product is null || product.ReferencePrice is not null)
                continue;
            // Edit the stored JSON in place so every other content field is preserved.
            var content = JsonNode.Parse(product.ContentJson) as JsonObject ?? [];
            var basis = PriceBasis(item);
            var specifications = content["Specifications"] as JsonArray ?? [];
            foreach (var old in specifications.Where(x => x?["NameVi"]?.GetValue<string>() == basis.NameVi).ToArray())
                specifications.Remove(old);
            specifications.Add(JsonSerializer.SerializeToNode(basis));
            content["Specifications"] = specifications;
            product.ReferencePrice = item.ReferencePrice;
            product.Currency = "VND";
            product.ContentJson = content.ToJsonString();
            product.UpdatedAt = now;
            result.PricesAdded++;
        }
        if (await GrantDemoTrustAsync(db, profile, entry.TrustLevel, MainCategory(products), now))
            result.LevelsGranted++;
    }

    // Catalogue suppliers imported by --import-suppliers sit on placeholder accounts; only those get a logo/level.
    private static async Task RefreshCatalogSellerAsync(
        VygoDbContext db,
        UserManager<ApplicationUser> users,
        CatalogSellerEntry entry,
        string seedDirectory,
        Result result
    )
    {
        var user = await users.FindByEmailAsync(CatalogEmail(entry.TaxId));
        var profile = user is null ? null : await db.SellerProfiles.SingleOrDefaultAsync(p => p.OwnerUserId == user.Id);
        if (profile is null || profile.DisplayName != entry.Name || !profile.StorefrontJson.Contains(entry.TaxId))
        {
            result.Conflicts.Add($"{entry.Name} ({entry.TaxId}): catalogue profile not found");
            return;
        }
        var now = DateTimeOffset.UtcNow;
        if (profile.AvatarDataUrl is null)
        {
            profile.AvatarDataUrl = await LogoDataUrlAsync(seedDirectory, entry.LogoPath);
            profile.UpdatedAt = now;
            result.LogosAdded++;
        }
        var products = await db.Products.Where(p => p.SellerProfileId == profile.Id).ToListAsync();
        if (await GrantDemoTrustAsync(db, profile, entry.TrustLevel, MainCategory(products), now))
            result.LevelsGranted++;
    }

    // Demo trust levels: approved cases with a System decision that says they are seed data, so the
    // level survives the normal recompute paths. Never touches a profile that has any review history.
    private static async Task<bool> GrantDemoTrustAsync(
        VygoDbContext db,
        SellerProfile profile,
        int level,
        string category,
        DateTimeOffset now
    )
    {
        if (
            level is < 1 or > 3
            || profile.TrustLevel != 0
            || await db.VerificationCases.AnyAsync(c => c.SellerProfileId == profile.Id)
        )
            return false;
        var content = JsonSerializer.Deserialize<StorefrontContent>(profile.StorefrontJson) ?? new StorefrontContent();
        var offset = SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(profile.DisplayName))[0];
        var firstGrant = new DateTimeOffset(2025, 1, 6, 2, 0, 0, TimeSpan.Zero).AddDays(offset % 40);
        var scope = $"{category} · VN: Dữ liệu demo nội bộ (marketplace seed), không phải kết quả thẩm định thật.";
        VerificationCase? top = null;
        for (var current = 1; current <= level; current++)
        {
            var created = current switch
            {
                1 => firstGrant,
                2 => firstGrant.AddDays(35),
                _ => now.AddDays(-30 - offset % 90),
            };
            var snapshot = new Dictionary<string, object?>
            {
                ["company"] = new { companyName = profile.DisplayName, taxId = content.TaxId },
                ["requestedLevel"] = current.ToString(System.Globalization.CultureInfo.InvariantCulture),
                ["demoSeed"] = true,
            };
            if (current == 3)
            {
                snapshot["l3Scope"] = scope;
                snapshot["l3Category"] = category;
                snapshot["l3Country"] = "VN";
            }
            top = new VerificationCase
            {
                OwnerId = profile.OwnerUserId,
                SellerProfileId = profile.Id,
                RequestedLevel = current,
                Status = "Approved",
                SnapshotJson = JsonSerializer.Serialize(snapshot),
                PolicyVersion = current == 3 ? "vygo-l3:scoped-v2" : "2026-11-11-admin-l1",
                CreatedAt = created,
                ValidUntil = current switch
                {
                    1 => null,
                    2 => created.AddYears(2),
                    _ => created.AddYears(1),
                },
            };
            top.Decisions.Add(
                new VerificationDecision
                {
                    Case = top,
                    ActorType = "System",
                    Action = "Approve",
                    Reason =
                        $"Dữ liệu demo nội bộ (marketplace seed): cấp L{current} gán ngẫu nhiên để thử giao diện, không phải kết quả thẩm định.",
                    PreviousLevel = current - 1,
                    ResultingLevel = current,
                    CreatedAt = created,
                }
            );
            db.VerificationCases.Add(top);
        }
        profile.TrustLevel = level;
        profile.VerifiedAt = top!.CreatedAt;
        profile.VerificationValidUntil = top.ValidUntil;
        profile.VerificationScope = level == 3 ? scope : null;
        profile.UpdatedAt = now;
        return true;
    }

    private static string MainCategory(IEnumerable<Product> products) =>
        products.GroupBy(p => p.CategoryCode).OrderByDescending(g => g.Count()).Select(g => g.Key).FirstOrDefault()
        ?? "other";

    private static ProductSpecification PriceBasis(ProductEntry item) =>
        item.PriceBasis == "listed"
            ? new()
            {
                NameVi = "Cơ sở giá tham khảo",
                NameEn = "Reference price basis",
                ValueVi = "Giá bán lẻ niêm yết trên website doanh nghiệp; cần xác nhận báo giá B2B.",
                ValueEn = "Listed retail price on the company website; confirm a B2B quotation.",
            }
            : new()
            {
                NameVi = "Cơ sở giá tham khảo",
                NameEn = "Reference price basis",
                ValueVi =
                    "Giá ước tính theo sản phẩm tương đương trên thị trường; không phải báo giá chính thức của seller.",
                ValueEn = "Estimated from comparable market products; not an official seller quotation.",
            };

    private static async Task<string> LogoDataUrlAsync(string seedDirectory, string logoPath) =>
        "data:image/jpeg;base64,"
        + Convert.ToBase64String(await File.ReadAllBytesAsync(Path.Combine(seedDirectory, logoPath)));
}
