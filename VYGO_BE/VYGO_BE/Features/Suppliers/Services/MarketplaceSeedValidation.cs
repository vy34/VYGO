using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Services;

namespace VYGO.Api.Features.Suppliers.Services;

public static partial class MarketplaceSeeder
{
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
}
