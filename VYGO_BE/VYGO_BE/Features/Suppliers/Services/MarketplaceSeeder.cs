using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Onboarding.Services;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

// Explicit, Development-only seed of sign-in-capable seller and buyer accounts for
// local demos and load tests. Never runs during normal startup.
// Accounts use the reserved `.invalid` domain: no real company mailbox is claimed and
// no email can be delivered. All accounts share one password from configuration.
public static class MarketplaceSeeder
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly string[] Units = ["kg", "tons", "boxes", "packs", "cans", "fruits", "pieces", "containers"];

    public static string SellerEmail(string taxId) => $"seller-{taxId}@seed.vygo.invalid";

    public static string BuyerEmail(string taxId) => $"buyer-{taxId}@seed.vygo.invalid";

    public static string CatalogEmail(string taxId) => $"supplier-{taxId}@catalog.vygo.invalid";

    public static async Task<Seed> LoadAsync(string path)
    {
        var seed =
            JsonSerializer.Deserialize<Seed>(await File.ReadAllTextAsync(path), Json)
            ?? throw new InvalidOperationException("Marketplace seed is empty.");
        Validate(seed, Path.GetDirectoryName(path)!);
        return seed;
    }

    public static async Task<Result> SeedAsync(
        IServiceProvider services,
        string path,
        string password,
        string mediaRoot
    )
    {
        var seed = await LoadAsync(path);

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var categories = await db.SupplierCategories.Select(c => c.Code).ToListAsync();
        var markets = await db.SupplierMarkets.Select(m => m.Code).ToListAsync();
        if (seed.Sellers.SelectMany(s => s.Products).Any(p => !categories.Contains(p.Category)))
            throw new InvalidOperationException("Unknown product category in marketplace seed.");
        if (seed.Sellers.SelectMany(s => s.Markets).Any(m => !markets.Contains(m)))
            throw new InvalidOperationException("Unknown market in marketplace seed.");

        var result = new Result();
        var newFiles = new List<string>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        try
        {
            foreach (var seller in seed.Sellers)
                await SeedSellerAsync(
                    db,
                    users,
                    seller,
                    password,
                    mediaRoot,
                    Path.GetDirectoryName(path)!,
                    newFiles,
                    result
                );
            foreach (var buyer in seed.Buyers)
                await SeedBuyerAsync(db, users, buyer, password, result);
            foreach (var catalog in seed.CatalogSellers ?? [])
                await RefreshCatalogSellerAsync(db, users, catalog, Path.GetDirectoryName(path)!, result);
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }
        catch
        {
            foreach (var file in newFiles)
                File.Delete(file);
            throw;
        }
        return result;
    }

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

    private static async Task SeedBuyerAsync(
        VygoDbContext db,
        UserManager<ApplicationUser> users,
        BuyerEntry entry,
        string password,
        Result result
    )
    {
        var email = BuyerEmail(entry.TaxId);
        var user = await users.FindByEmailAsync(email);
        if (user is not null)
        {
            await EnsurePasswordAsync(users, user, password);
            result.Skipped.Add(email);
            return;
        }
        user = NewUser(email, entry.Name);
        Ensure(await users.CreateAsync(user, password));
        Ensure(await users.AddToRoleAsync(user, UserRoles.Buyer));
        // Same shape the buyer onboarding page saves (BuyerProfile in the frontend).
        var profile = new
        {
            companyName = entry.Name,
            country = entry.Country,
            region = "asia",
            companySize = entry.CompanySize,
            businessType = entry.BusinessType,
            website = entry.Website,
            contactName = "Phòng Thu mua",
            contactEmail = email,
            phone = "",
            taxId = entry.TaxId,
            registrationNumber = entry.TaxId,
            businessAddress = Truncate(entry.Address, 200),
            recipientName = "",
            recipientPhone = "",
            deliveryAddress = Truncate(entry.Address, 200),
            postalCode = "",
            currency = "VND",
            paymentTerms = "",
            packaging = "",
            sampleRequirements = "",
            category = entry.Categories[0],
            categories = entry.Categories,
            specifications = entry.Needs,
            quantity = entry.Quantity,
            unit = entry.Unit,
            frequency = entry.Frequency,
            destination = "",
            incoterm = "negotiated",
            budget = "",
            productEmailOptIn = false,
            verificationLevel = "0",
            requireVerifiedL3Scope = false,
            certificates = Array.Empty<string>(),
            factoryAudit = false,
            traceability = false,
            otherCriteria = "",
        };
        db.OnboardingRecords.Add(
            new OnboardingRecord
            {
                OwnerId = user.Id,
                Role = UserRoles.Buyer,
                Completed = true,
                UpdatedAt = DateTimeOffset.UtcNow,
                DraftJson = JsonSerializer.Serialize(
                    new
                    {
                        profile,
                        step = 3,
                        completed = true,
                    },
                    Json
                ),
            }
        );
        result.Buyers++;
        result.Created.Add(email);
    }

    private static ApplicationUser NewUser(string email, string name) =>
        new()
        {
            Id = Guid.NewGuid(),
            UserName = email,
            Email = email,
            // Reserved .invalid domain: nothing can be delivered, so confirmation is moot.
            EmailConfirmed = true,
            DisplayName = name,
            CompanyName = name,
            SecurityStamp = Guid.NewGuid().ToString(),
        };

    private static async Task EnsurePasswordAsync(
        UserManager<ApplicationUser> users,
        ApplicationUser user,
        string password
    )
    {
        if (!await users.HasPasswordAsync(user))
            Ensure(await users.AddPasswordAsync(user, password));
    }

    private static void Validate(Seed seed, string seedDirectory)
    {
        static bool Https(string value) => Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == "https";
        bool Matches(string? relative, string? sha256)
        {
            var file = Path.Combine(seedDirectory, relative ?? "");
            return !string.IsNullOrEmpty(relative)
                && File.Exists(file)
                && string.Equals(
                    Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(file))),
                    sha256,
                    StringComparison.OrdinalIgnoreCase
                );
        }
        // Logos become AvatarDataUrl, which the API caps at 500,000 characters.
        bool Logo(string? relative, string? sha256) =>
            Matches(relative, sha256) && new FileInfo(Path.Combine(seedDirectory, relative!)).Length < 360_000;
        foreach (var catalog in seed.CatalogSellers ?? [])
            if (
                !Regex.IsMatch(catalog.TaxId, @"^\d{10}$")
                || catalog.TrustLevel is < 0 or > 3
                || !Logo(catalog.LogoPath, catalog.LogoSha256)
            )
                throw new InvalidOperationException($"Invalid catalogue seller entry {catalog.TaxId}.");
        var taxIds = seed.Sellers.Select(s => s.TaxId).Concat(seed.Buyers.Select(b => b.TaxId)).ToArray();
        if (taxIds.Distinct().Count() != taxIds.Length || taxIds.Any(t => !Regex.IsMatch(t, @"^\d{10}$")))
            throw new InvalidOperationException("Marketplace seed needs unique 10-digit tax IDs.");
        foreach (var seller in seed.Sellers)
        {
            if (
                seller.Name.Length is < 2 or > 200
                || seller.Address.Length is < 2 or > 500
                || seller.Products.Length < 5
                || seller.Markets.Length == 0
                || seller.Sources.Length == 0
                || !seller.Sources.All(Https)
                || seller.Products.Select(p => p.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count()
                    != seller.Products.Length
                || seller.TrustLevel is < 0 or > 3
                || !Logo(seller.LogoPath, seller.LogoSha256)
            )
                throw new InvalidOperationException(
                    $"Invalid seller entry {seller.TaxId}: needs ≥5 unique products, a logo and a level 0–3."
                );
            foreach (var product in seller.Products)
            {
                if (
                    product.Name.Length is < 2 or > 200
                    || (product.NameEn?.Length ?? 0) > 200
                    || product.Description.Length > 3000
                    || product.Packaging.Length > 500
                    || !Units.Contains(product.Unit)
                    || product.ReferencePrice is null or <= 0
                    || product.PriceBasis is not ("listed" or "estimated")
                    || !Https(product.SourceUrl)
                    || !Matches(product.ImagePath, product.ImageSha256)
                )
                    throw new InvalidOperationException(
                        $"Invalid product '{product.Name}': check unit, price, source and photo (run scripts/fetch-marketplace-seed-media.py)."
                    );
            }
        }
        foreach (var buyer in seed.Buyers)
            if (
                buyer.Name.Length is < 2 or > 200
                || !Regex.IsMatch(buyer.Country, "^[A-Z]{2}$")
                || !Https(buyer.Website)
                || buyer.Categories.Length == 0
                || buyer.Categories.Distinct().Count() != buyer.Categories.Length
                || buyer.Categories.Any(c => !BuyerCategoryPolicy.Allowed.Contains(c))
                || buyer.Unit is not ("tons" or "kg" or "containers")
                || buyer.Frequency is not ("once" or "monthly" or "quarterly" or "yearly" or "as-needed")
            )
                throw new InvalidOperationException($"Invalid buyer entry {buyer.TaxId}.");
    }

    private static string Truncate(string value, int length) => value.Length <= length ? value : value[..length];

    private static void Ensure(IdentityResult result)
    {
        if (!result.Succeeded)
            throw new InvalidOperationException(string.Join(", ", result.Errors.Select(e => e.Code)));
    }

    public sealed class Result
    {
        public int Sellers { get; set; }
        public int Products { get; set; }
        public int Buyers { get; set; }
        public int LogosAdded { get; set; }
        public int PricesAdded { get; set; }
        public int LevelsGranted { get; set; }
        public List<string> Created { get; } = [];
        public List<string> Skipped { get; } = [];
        public List<string> Conflicts { get; } = [];
    }

    public sealed record Seed(SellerEntry[] Sellers, BuyerEntry[] Buyers, CatalogSellerEntry[]? CatalogSellers = null);

    public sealed record CatalogSellerEntry(
        string TaxId,
        string Name,
        string LogoSource,
        string LogoPath,
        string LogoSha256,
        int TrustLevel
    );

    public sealed record SellerEntry(
        string TaxId,
        string Name,
        string Brand,
        string LegalForm,
        string BusinessType,
        string FoundedYear,
        string Province,
        string Address,
        string Website,
        string Description,
        string[] Markets,
        string[] Sources,
        ProductEntry[] Products,
        string? LogoSource = null,
        string? LogoPath = null,
        string? LogoSha256 = null,
        int TrustLevel = 0
    );

    public sealed record ProductEntry(
        string Name,
        string? NameEn,
        string Category,
        string Unit,
        string Packaging,
        string Description,
        decimal? ReferencePrice,
        string SourceUrl,
        string? ImagePath,
        string? ImageSha256,
        string? PriceBasis = null
    );

    public sealed record BuyerEntry(
        string TaxId,
        string Name,
        string Brand,
        string Address,
        string Country,
        string Website,
        string BusinessType,
        string CompanySize,
        string[] Categories,
        string Quantity,
        string Unit,
        string Frequency,
        string Needs
    );
}
