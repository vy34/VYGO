using System.Globalization;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Suppliers.Services;

public sealed partial class SupplierService
{
    public static string Normalize(string value) =>
        new(
            value
                .Normalize(NormalizationForm.FormD)
                .Where(character => CharUnicodeInfo.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark)
                .Select(character => char.ToUpperInvariant(character) == 'Đ' ? 'D' : char.ToUpperInvariant(character))
                .ToArray()
        );

    private static SupplierResponse ToPublic(SellerProfile profile, bool includeContent = true) =>
        new(
            profile.Id,
            profile.DisplayName,
            profile.SellerType.ToString(),
            profile.Province,
            profile.DescriptionVi,
            profile.DescriptionEn,
            profile.MonthlyCapacityTons,
            profile.TrustLevel,
            profile.VerifiedAt,
            profile
                .Categories.OrderBy(x => x.Category.SortOrder)
                .Select(x => new SupplierTag(x.CategoryCode, x.Category.NameVi, x.Category.NameEn))
                .ToArray(),
            profile
                .Markets.OrderBy(x => x.Market.SortOrder)
                .Select(x => new SupplierTag(x.MarketCode, x.Market.NameVi, x.Market.NameEn))
                .ToArray(),
            profile.CreatedAt,
            profile.UpdatedAt,
            profile.VerificationScope,
            profile.VerificationValidUntil,
            profile.AvatarDataUrl,
            includeContent
                ? JsonSerializer.Deserialize<StorefrontContent>(profile.StorefrontJson, StorefrontJsonOptions)
                : null
        );

    private static SellerProfileResponse ToOwn(SellerProfile profile) =>
        new(ToPublic(profile), profile.Status.ToString(), Convert.ToBase64String(profile.RowVersion));

    private static readonly JsonSerializerOptions StorefrontJsonOptions = new(JsonSerializerDefaults.Web);

    private async Task<string> CleanStorefrontImage(string value, CancellationToken ct)
    {
        const string prefix = "data:image/jpeg;base64,";
        if (value.Length > 500000 || !value.StartsWith(prefix, StringComparison.Ordinal))
            throw new SupplierException("STOREFRONT_IMAGE_INVALID", 400);
        try
        {
            return prefix
                + Convert.ToBase64String(
                    await images.ProcessAsync(Convert.FromBase64String(value[prefix.Length..]), ct)
                );
        }
        catch (FormatException)
        {
            throw new SupplierException("STOREFRONT_IMAGE_INVALID", 400);
        }
        catch (VYGO.Api.Features.Catalog.Contracts.CatalogException error)
        {
            throw new SupplierException("STOREFRONT_IMAGE_INVALID", error.Status);
        }
    }

    private async Task<IReadOnlyList<StorefrontCertificate>> CertificatesAsync(
        SellerProfile profile,
        CancellationToken ct
    )
    {
        if (profile.TrustLevel < 2)
            return [];
        var current = await db
            .VerificationCases.AsNoTracking()
            .Where(x =>
                x.OwnerId == profile.OwnerUserId
                && x.RequestedLevel == 2
                && x.Status == "Approved"
                && (x.ValidUntil == null || x.ValidUntil > clock.GetUtcNow())
            )
            .OrderByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync(ct);
        if (current is null)
            return [];
        using var snapshot = JsonDocument.Parse(current.SnapshotJson);
        if (
            !snapshot.RootElement.TryGetProperty("certificates", out var certificates)
            || certificates.ValueKind != JsonValueKind.Array
        )
            return [];
        var reviews = VYGO
            .Api.Features.Onboarding.Services.CertificateVerificationPolicy.History(current)
            .GroupBy(x => x.CertificateId)
            .Select(group => group.Last())
            .Where(x =>
                x.Outcome == "Verified"
                && VYGO.Api.Features.Onboarding.Services.CertificateVerificationPolicy.EffectiveUntil(x)
                    > clock.GetUtcNow()
            )
            .ToDictionary(x => x.CertificateId);
        static string Text(JsonElement item, string key) =>
            item.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String
                ? value.GetString() ?? ""
                : "";
        return certificates
            .EnumerateArray()
            .Where(item => reviews.ContainsKey(Text(item, "id")))
            .Select(item =>
            {
                var review = reviews[Text(item, "id")];
                return new StorefrontCertificate(
                    Text(item, "name"),
                    review.Number,
                    review.Issuer,
                    review.Scope,
                    review.ValidUntil?.ToString("yyyy-MM-dd") ?? "",
                    review.SourceHasNoExpiry,
                    review.CheckedAt,
                    VYGO.Api.Features.Onboarding.Services.CertificateVerificationPolicy.EffectiveUntil(review)
                );
            })
            .ToArray();
    }
}
