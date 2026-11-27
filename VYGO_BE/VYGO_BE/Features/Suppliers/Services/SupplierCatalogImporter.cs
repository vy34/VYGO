using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Catalog.Services;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

// Explicit local import; never runs during normal startup or grants verification.
public static class SupplierCatalogImporter
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task<(int Suppliers, int Products)> ImportAsync(IServiceProvider services, string path)
    {
        var entries =
            JsonSerializer.Deserialize<Entry[]>(await File.ReadAllTextAsync(path), Json)
            ?? throw new InvalidOperationException("Supplier catalogue is empty.");
        if (
            entries.Length == 0
            || entries.Select(e => e.TaxId).Distinct().Count() != entries.Length
            || entries.Any(e =>
                !Regex.IsMatch(e.TaxId, @"^\d{10}$")
                || e.Name.Length is < 2 or > 200
                || e.Products.Length == 0
                || e.Products.Select(p => p.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count()
                    != e.Products.Length
                || e.Products.Any(p => p.Name.Length is < 2 or > 200 || p.Packaging.Length > 500)
                || Regex.IsMatch(
                    e.Name + " " + string.Join(' ', e.Products.Select(p => p.Name)),
                    @"\b(test|demo|mẫu)\b",
                    RegexOptions.IgnoreCase
                )
                || e.Sources.Length == 0
                || e.Sources.Any(s => !Uri.TryCreate(s, UriKind.Absolute, out var uri) || uri.Scheme != "https")
            )
        )
            throw new InvalidOperationException(
                "Invalid supplier catalogue; expected sourced identities and unique products for each supplier."
            );

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var imageProcessor = scope.ServiceProvider.GetRequiredService<ICatalogImageProcessor>();
        var categories = await db.SupplierCategories.Select(c => c.Code).ToListAsync();
        var markets = await db.SupplierMarkets.Select(m => m.Code).ToListAsync();
        if (
            entries.Any(e =>
                e.MonthlyCapacityTons is <= 0
                || e.Markets.Length == 0
                || e.Markets.Distinct().Count() != e.Markets.Length
                || e.Markets.Any(m => !markets.Contains(m))
            )
        )
            throw new InvalidOperationException("Invalid declared capacity or target markets.");
        if (entries.SelectMany(e => e.Products).Any(p => !categories.Contains(p.Category)))
            throw new InvalidOperationException("Unknown product category.");
        await using var transaction = await db.Database.BeginTransactionAsync();
        var supplierCount = 0;
        var productCount = 0;
        foreach (var entry in entries)
        {
            // Reserved, non-deliverable account. No real company's mailbox is claimed,
            // no password/email confirmation is created, and no notifications are sent.
            var email = $"supplier-{entry.TaxId}@catalog.vygo.invalid";
            var user = await users.FindByEmailAsync(email);
            if (user is null)
            {
                // Never adopt an existing business or its account by display name/tax ID.
                if (
                    await db.SellerProfiles.AnyAsync(p =>
                        p.DisplayName == entry.Name || p.StorefrontJson.Contains(entry.TaxId)
                    )
                )
                    throw new InvalidOperationException(
                        $"An existing profile matches {entry.Name}; reconcile it before importing."
                    );
                user = new ApplicationUser
                {
                    Id = Guid.NewGuid(),
                    UserName = email,
                    Email = email,
                    DisplayName = entry.Name,
                    CompanyName = entry.Name,
                    SecurityStamp = Guid.NewGuid().ToString(),
                };
                Ensure(await users.CreateAsync(user));
                Ensure(await users.AddToRoleAsync(user, UserRoles.Seller));
            }
            var profile = await db.SellerProfiles.SingleOrDefaultAsync(p => p.OwnerUserId == user.Id);
            if (profile is not null)
            {
                // Re-running leaves existing profiles, product edits, and verification untouched.
                if (await db.Products.CountAsync(p => p.SellerProfileId == profile.Id) != entry.Products.Length)
                    throw new InvalidOperationException(
                        $"{entry.Name} already exists with a changed catalogue; inspect it manually."
                    );
                var avatar = profile.AvatarDataUrl is null ? await LoadAvatarAsync(entry, path, imageProcessor) : null;
                await EnrichAsync(db, profile, entry, avatar);
                continue;
            }
            var now = DateTimeOffset.UtcNow;
            var content = new StorefrontContent
            {
                TaxId = entry.TaxId,
                LegalForm = "Công ty cổ phần",
                Address = entry.Address,
                Website = entry.Website,
                Email = entry.ContactEmail,
                OnboardingLegalPrefilled = true,
                OnboardingContactPrefilled = true,
            };
            profile = new SellerProfile
            {
                OwnerUserId = user.Id,
                DisplayName = entry.Name,
                SellerType = SellerType.Company,
                Province = entry.Province,
                DescriptionVi = entry.Description,
                StorefrontJson = JsonSerializer.Serialize(content),
                Status = SellerProfileStatus.Published,
                TrustLevel = 0,
                CreatedAt = now,
                UpdatedAt = now,
                AvatarDataUrl = await LoadAvatarAsync(entry, path, imageProcessor),
                SearchText = SupplierService.Normalize($"{entry.Name} {entry.Province} {entry.Description}"),
            };
            foreach (var category in entry.Products.Select(p => p.Category).Distinct())
                profile.Categories.Add(new SellerCategory { Seller = profile, CategoryCode = category });
            db.SellerProfiles.Add(profile);
            var products = entry
                .Products.Select(
                    (item, index) =>
                        new Product
                        {
                            Seller = profile,
                            OnboardingProductId = $"catalog-{entry.TaxId}-{index + 1:00}",
                            NameVi = item.Name,
                            NameEn = item.NameEn,
                            CategoryCode = item.Category,
                            DescriptionVi =
                                $"{item.Name} thuộc danh mục sản phẩm {entry.Brand}. Quy cách và điều kiện cung ứng cần được xác nhận khi yêu cầu báo giá.",
                            Unit = item.Unit,
                            Packaging = item.Packaging,
                            MinQuantity = 1,
                            // Prices/capacity/certificates remain unset without current commercial evidence.
                            Status = ProductStatus.Published,
                            CreatedAt = now,
                            UpdatedAt = now,
                            FirstPublishedAt = now,
                            SearchText = SupplierService.Normalize(
                                $"{item.Name} {item.NameEn} {entry.Brand} {entry.Description}"
                            ),
                            ContentJson = JsonSerializer.Serialize(
                                new ProductContent
                                {
                                    Specifications =
                                    [
                                        new ProductSpecification
                                        {
                                            NameVi = "Thương hiệu",
                                            ValueVi = entry.Brand,
                                            NameEn = "Brand",
                                            ValueEn = entry.Brand,
                                        },
                                    ],
                                }
                            ),
                        }
                )
                .ToArray();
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
                                businessType = "joint-stock",
                                foundedYear = "",
                                province = entry.Province,
                                address = entry.Address,
                                website = entry.Website,
                                contactEmail = entry.ContactEmail,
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
            await EnrichAsync(db, profile, entry, null);
            supplierCount++;
            productCount += products.Length;
        }
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return (supplierCount, productCount);
    }

    private static async Task<string?> LoadAvatarAsync(
        Entry entry,
        string catalogPath,
        ICatalogImageProcessor imageProcessor
    )
    {
        if (string.IsNullOrWhiteSpace(entry.AvatarPath))
            return null;
        var imagePath = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(catalogPath)!, entry.AvatarPath));
        var data = await File.ReadAllBytesAsync(imagePath);
        return "data:image/jpeg;base64,"
            + Convert.ToBase64String(await imageProcessor.ProcessAsync(data, CancellationToken.None));
    }

    private static async Task EnrichAsync(VygoDbContext db, SellerProfile profile, Entry entry, string? avatarDataUrl)
    {
        // Fill previously empty declarations only; preserve manual edits and trust evidence.
        profile.AvatarDataUrl ??= avatarDataUrl;
        profile.MonthlyCapacityTons ??= entry.MonthlyCapacityTons;
        var content = JsonSerializer.Deserialize<StorefrontContent>(profile.StorefrontJson, Json) ?? new();
        var fillMarkets =
            string.IsNullOrWhiteSpace(content.ExportMarkets) && !string.IsNullOrWhiteSpace(entry.ExportMarkets);
        var fillFacilities =
            string.IsNullOrWhiteSpace(content.Facilities) && !string.IsNullOrWhiteSpace(entry.Facilities);
        var capacityToFill = content.Capacities.Length == 0 ? entry.MonthlyCapacityTons : null;
        if (fillMarkets || fillFacilities || capacityToFill.HasValue)
        {
            var node = JsonNode.Parse(profile.StorefrontJson)!.AsObject();
            if (fillMarkets)
                SetStorefrontField(
                    node,
                    nameof(StorefrontContent.ExportMarkets),
                    JsonValue.Create(entry.ExportMarkets)
                );
            if (fillFacilities)
                SetStorefrontField(node, nameof(StorefrontContent.Facilities), JsonValue.Create(entry.Facilities));
            if (capacityToFill is { } capacity)
                SetStorefrontField(
                    node,
                    nameof(StorefrontContent.Capacities),
                    JsonSerializer.SerializeToNode(
                        new[]
                        {
                            new StorefrontCapacity
                            {
                                ProductGroup = "Tổng năng lực chế biến nông sản",
                                MonthlyTons = capacity,
                                Season = entry.CapacityNote ?? "",
                            },
                        }
                    )
                );
            profile.StorefrontJson = node.ToJsonString();
        }
        await db.Entry(profile).Collection(p => p.Markets).LoadAsync();
        if (profile.Markets.Count == 0)
            foreach (var market in entry.Markets)
                profile.Markets.Add(new SellerMarket { Seller = profile, MarketCode = market });
        var products = await db
            .Products.Include(p => p.Markets)
            .Where(p => p.SellerProfileId == profile.Id)
            .ToListAsync();
        // New products have not been persisted yet.
        products = products
            .Concat(db.Products.Local.Where(p => p.SellerProfileId == profile.Id && !products.Contains(p)))
            .ToList();
        foreach (var product in products.Where(p => p.Markets.Count == 0))
        foreach (var market in entry.Markets)
            product.Markets.Add(new ProductMarket { Product = product, MarketCode = market });
        var onboarding = await db.OnboardingRecords.SingleOrDefaultAsync(o =>
            o.OwnerId == profile.OwnerUserId && o.Role == UserRoles.Seller
        );
        if (
            onboarding is not null
            && JsonNode.Parse(onboarding.DraftJson) is JsonObject draft
            && draft["products"] is JsonArray items
        )
        {
            var itemsWithoutMarkets = items
                .OfType<JsonObject>()
                .Where(item => item["markets"] is JsonArray { Count: 0 })
                .ToArray();
            foreach (var item in itemsWithoutMarkets)
                item["markets"] = JsonSerializer.SerializeToNode(entry.Markets);
            if (itemsWithoutMarkets.Length > 0)
                onboarding.DraftJson = draft.ToJsonString();
        }
    }

    private static void SetStorefrontField(JsonObject node, string name, JsonNode? value)
    {
        var key = node.Select(field => field.Key)
            .FirstOrDefault(key => key.Equals(name, StringComparison.OrdinalIgnoreCase));
        node[key ?? name] = value;
    }

    private static void Ensure(IdentityResult result)
    {
        if (!result.Succeeded)
            throw new InvalidOperationException(string.Join(", ", result.Errors.Select(e => e.Code)));
    }

    public sealed record Entry(
        string Name,
        string Brand,
        string TaxId,
        string Province,
        string Address,
        string Website,
        string ContactEmail,
        string Description,
        string[] Sources,
        Item[] Products,
        decimal? MonthlyCapacityTons,
        string[] Markets,
        string? ExportMarkets,
        string? CapacityNote,
        string? Facilities,
        string? AvatarPath = null
    );

    public sealed record Item(string Name, string NameEn, string Category, string Unit, string Packaging);
}
