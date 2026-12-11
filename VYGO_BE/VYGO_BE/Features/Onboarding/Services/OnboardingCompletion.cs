using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Suppliers.Services;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class OnboardingService
{
    public async Task<CompletionResponse> CompleteAsync(
        Guid owner,
        string role,
        SaveOnboardingRequest request,
        CancellationToken ct
    )
    {
        Require(request.Confirmed, "CONFIRMATION_REQUIRED");
        await ExpireAsync(ct);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var record = await DraftAsync(owner, role, request, ct);
        var draft = request.Draft;
        if (request.SelectedCertificateIds is { } selectedIds)
        {
            var certificates = Items(draft, "certificates");
            Require(
                role == "Seller"
                    && selectedIds.Length <= 30
                    && (selectedIds.Length > 0 || Obj(draft, "license").ValueKind == JsonValueKind.Object)
                    && selectedIds.Distinct().Count() == selectedIds.Length
                    && certificates.Length <= 30
                    && certificates.Select(c => Text(c, "id")).Distinct().Count() == certificates.Length
                    && selectedIds.All(id => certificates.Any(c => Text(c, "id") == id)),
                "CERTIFICATE_SELECTION_INVALID"
            );
            var submission = System.Text.Json.Nodes.JsonNode.Parse(draft.GetRawText())!.AsObject();
            submission["certificates"] = JsonSerializer.SerializeToNode(
                certificates.Where(c => selectedIds.Contains(Text(c, "id"))).ToArray()
            );
            draft = JsonSerializer.SerializeToElement(submission);
        }
        VerificationCase? submitted = null;
        var trust = 0;
        if (role == "Buyer")
        {
            ValidateBuyer(draft);
            if (request.ProductEmailEnabled is { } enabled)
            {
                Require(request.ProductEmailLocale is "vi" or "en", "PRODUCT_EMAIL_LOCALE_INVALID");
                await VYGO.Api.Features.Catalog.Services.ProductDigestService.ApplyConsentAsync(
                    db,
                    Now,
                    owner,
                    new(enabled, request.ProductEmailLocale!),
                    ct
                );
            }
        }
        else
        {
            var company = Obj(draft, "company");
            var products = Items(draft, "products");
            var type = Text(company, "businessType");
            var farmer = type == "farmer";
            Require(
                Text(company, "companyName").Length is >= 2 and <= 200
                    && Text(company, "address").Length is >= 2 and <= 500
            );
            Require(Text(company, "province").Length is >= 2 and <= 100);
            Require(new[] { "limited", "joint-stock", "cooperative", "household", "farmer", "other" }.Contains(type));
            Require(farmer || Regex.IsMatch(Text(company, "taxId"), @"^(\d{10}|\d{13}|\d{10}-\d{3})$"), "TAX_INVALID");
            Require(int.TryParse(Text(company, "foundedYear"), out var year) && year >= 1800 && year <= Now.Year);
            Require(Email(Text(company, "contactEmail")) && Website(Text(company, "website")));
            Require(products.Length is >= 1 and <= 30, "PRODUCT_REQUIRED");
            var categories = await db.SupplierCategories.Select(x => x.Code).ToListAsync(ct);
            foreach (var p in products)
            {
                Require(
                    Text(p, "name").Length is >= 2 and <= 200
                        && Positive(Text(p, "moq"), out var moq)
                        && Positive(Text(p, "capacity"), out var capacity)
                        && capacity >= moq,
                    "PRODUCT_INVALID"
                );
                Require(categories.Contains(Text(p, "category")), "PRODUCT_INVALID");
                if (Obj(p, "image").ValueKind == JsonValueKind.Object)
                    await CheckFile(owner, Obj(p, "image"), true, ct);
            }
            var license = Obj(draft, "license");
            var hasLicense = license.ValueKind == JsonValueKind.Object;
            var certs = Items(draft, "certificates");
            // Infer the review path from submitted evidence, never a client-selected level.
            Require(!hasLicense || !farmer, "LEGAL_DOCUMENT_REQUIRED");
            Require(farmer || certs.Length == 0 || hasLicense, "LEGAL_DOCUMENT_REQUIRED");
            var level =
                !hasLicense || farmer ? 0
                : certs.Length > 0 ? 2
                : 1;
            Require(certs.Length <= 30, "CERTIFICATE_REQUIRED");
            Require(
                certs.All(c => Text(c, "id").Length is >= 1 and <= 100)
                    && certs.Select(c => Text(c, "id")).Distinct().Count() == certs.Length,
                "CERTIFICATE_REQUIRED"
            );
            var normalizedDraft = System.Text.Json.Nodes.JsonNode.Parse(draft.GetRawText())!.AsObject();
            normalizedDraft["requestedLevel"] = level.ToString(CultureInfo.InvariantCulture);
            draft = JsonSerializer.SerializeToElement(normalizedDraft);
            if (hasLicense)
                await CheckFile(owner, license, false, ct);
            foreach (var c in certs)
            {
                Require(
                    Text(c, "name").Length is >= 2 and <= 200
                        && Text(c, "issuer").Length is >= 2 and <= 200
                        && Text(c, "number").Length is >= 1 and <= 200
                        && Text(c, "scope").Length is >= 2 and <= 1000,
                    "CERTIFICATE_REQUIRED"
                );
                Require(
                    Flag(c, "noExpiry") && Text(c, "expiry") == ""
                        || !Flag(c, "noExpiry")
                            && DateOnly.TryParseExact(Text(c, "expiry"), "yyyy-MM-dd", out var expiry)
                            && expiry >= DateOnly.FromDateTime(Now.UtcDateTime),
                    "CERTIFICATE_EXPIRED"
                );
                await CheckFile(owner, Obj(c, "file"), false, ct);
            }
            Require((!hasLicense && certs.Length == 0) || Flag(draft, "declaration"), "CONFIRMATION_REQUIRED");
            var profile = await db.SellerProfiles.SingleOrDefaultAsync(x => x.OwnerUserId == owner, ct);
            if (profile?.Status == SellerProfileStatus.Suspended)
                throw new OnboardingException("PROFILE_SUSPENDED", 409);
            if (profile is null)
            {
                profile = new SellerProfile
                {
                    OwnerUserId = owner,
                    CreatedAt = Now,
                    UpdatedAt = Now,
                    DisplayName = Text(company, "companyName"),
                    Province = Text(company, "province"),
                    SellerType =
                        farmer || type == "household" ? SellerType.Farmer
                        : type == "cooperative" ? SellerType.Cooperative
                        : SellerType.Company,
                    DescriptionVi = string.Join("; ", products.Select(p => Text(p, "name"))),
                    Status = SellerProfileStatus.Draft,
                };
                profile.SearchText = SupplierService.Normalize(
                    profile.DisplayName + " " + profile.Province + " " + profile.DescriptionVi
                );
                foreach (var category in products.Select(p => Text(p, "category")).Distinct())
                    profile.Categories.Add(new SellerCategory { CategoryCode = category, Seller = profile });
                db.SellerProfiles.Add(profile);
            }
            // Compare against immutable submitted cases, not editable draft JSON.
            var cases = await db
                .VerificationCases.Include(x => x.Decisions)
                .Where(x => x.OwnerId == owner)
                .OrderByDescending(x => x.CreatedAt)
                .ToListAsync(ct);
            if (request.SelectedCertificateIds is not null)
            {
                var selectedEvidenceIds = certs.Select(c => Text(c, "id")).ToHashSet();
                Require(
                    !cases
                        .Where(c => c.RequestedLevel == 2 && c.Status is "Submitted" or "Approved")
                        .Any(c =>
                            Items(Json(c.SnapshotJson), "certificates")
                                .Any(item => selectedEvidenceIds.Contains(Text(item, "id")))
                        ),
                    "CERTIFICATE_ALREADY_SUBMITTED"
                );
            }
            if (level >= 1 && hasLicense)
            {
                var revokedIds = cases
                    .Where(x => x.RequestedLevel == 1 && x.Status == "Revoked")
                    .Select(x => Text(Obj(Json(x.SnapshotJson), "license"), "id").Split('/').Last())
                    .Where(x => Guid.TryParse(x, out _))
                    .Select(Guid.Parse)
                    .ToArray();
                var blockedHashes = await db
                    .PrivateAttachments.Where(x => revokedIds.Contains(x.Id))
                    .Select(x => x.Sha256)
                    .ToListAsync(ct);
                var newId = Guid.Parse(Text(license, "id").Split('/').Last());
                Require(
                    !await db.PrivateAttachments.AnyAsync(x => x.Id == newId && blockedHashes.Contains(x.Sha256), ct),
                    "DOCUMENT_REVOKED"
                );
            }
            var basic = cases.FirstOrDefault(x => x.RequestedLevel == 1 && x.Status == "Approved");
            if (basic is not null)
            {
                var old = Json(basic.SnapshotJson);
                var identityChanged =
                    Text(Obj(old, "company"), "taxId") != Text(company, "taxId")
                    || Text(Obj(old, "company"), "companyName") != Text(company, "companyName");
                if (identityChanged)
                {
                    Require(
                        !hasLicense || Text(Obj(old, "license"), "id") != Text(license, "id"),
                        "IDENTITY_DOCUMENT_REQUIRED"
                    );
                    foreach (var c in cases.Where(x => x.Status is "Approved" or "Submitted" or "ChangesRequested"))
                    {
                        c.Status = "Revoked";
                        Decision(
                            c,
                            null,
                            "Revoke",
                            "Identity changed; new evidence required.",
                            "",
                            profile.TrustLevel,
                            0
                        );
                    }
                    profile.TrustLevel = 0;
                    profile.VerifiedAt = null;
                    profile.VerificationScope = null;
                    profile.VerificationValidUntil = null;
                    basic = null;
                }
            }
            if (level >= 1 && hasLicense)
            {
                // L1 and L2 are separate reviews. Submitting documents never grants trust.
                basic = cases.FirstOrDefault(x =>
                    x.RequestedLevel == 1
                    && x.Status is "Submitted" or "Approved"
                    && SameBasicEvidence(Json(x.SnapshotJson), draft)
                );
                if (basic is null)
                {
                    foreach (
                        var pending in cases.Where(x =>
                            x.RequestedLevel == 1 && x.Status is "Submitted" or "ChangesRequested"
                        )
                    )
                        pending.Status = "Superseded";
                    var basicSnapshot = System.Text.Json.Nodes.JsonNode.Parse(draft.GetRawText())!.AsObject();
                    basicSnapshot["requestedLevel"] = "1";
                    basicSnapshot["certificates"] = new System.Text.Json.Nodes.JsonArray();
                    basic = new VerificationCase
                    {
                        OwnerId = owner,
                        SellerProfileId = profile.Id,
                        RequestedLevel = 1,
                        SnapshotJson = basicSnapshot.ToJsonString(),
                        CreatedAt = Now,
                    };
                    db.VerificationCases.Add(basic);
                }
            }
            if (level == 2)
            {
                submitted = cases.FirstOrDefault(x =>
                    x.RequestedLevel == 2
                    && x.SnapshotJson == draft.GetRawText()
                    && x.Status is "Submitted" or "Approved"
                );
                if (submitted is null)
                {
                    foreach (
                        var previous in cases.Where(x =>
                            x.RequestedLevel == 2 && x.Status is "Submitted" or "ChangesRequested"
                        )
                    )
                    {
                        if (
                            request.SelectedCertificateIds is null
                            || Items(Json(previous.SnapshotJson), "certificates")
                                .Any(old => certs.Any(c => Text(c, "id") == Text(old, "id")))
                        )
                            previous.Status = "Superseded";
                    }
                    submitted = new VerificationCase
                    {
                        OwnerId = owner,
                        SellerProfileId = profile.Id,
                        RequestedLevel = 2,
                        SnapshotJson = draft.GetRawText(),
                        CreatedAt = Now,
                        ValidUntil = certs
                            .Select(c =>
                                Flag(c, "noExpiry")
                                    ? Now.AddDays(CertificateVerificationPolicy.ReviewFreshnessDays)
                                    : DateTimeOffset.ParseExact(
                                        Text(c, "expiry") + "T23:59:59+00:00",
                                        "yyyy-MM-dd'T'HH:mm:sszzz",
                                        CultureInfo.InvariantCulture
                                    )
                            )
                            .Min(),
                    };
                    db.VerificationCases.Add(submitted);
                }
            }
            submitted ??= basic;
            profile.UpdatedAt = Now;
            trust = profile.TrustLevel;
        }
        // The review snapshot contains only selected evidence; keep the complete editable library.
        if (request.SelectedCertificateIds is not null)
        {
            var library = System.Text.Json.Nodes.JsonNode.Parse(draft.GetRawText())!.AsObject();
            library["certificates"] = JsonSerializer.SerializeToNode(Items(request.Draft, "certificates"));
            draft = JsonSerializer.SerializeToElement(library);
        }
        record.DraftJson = draft.GetRawText();
        record.Completed = true;
        record.UpdatedAt = Now;
        await Persist(ct);
        await transaction.CommitAsync(ct);
        return new CompletionResponse(Map(record), trust, submitted is null ? null : Map(submitted));
    }

    private static void ValidateBuyer(JsonElement draft)
    {
        var p = Obj(draft, "profile");
        Require(Text(p, "companyName").Length is >= 2 and <= 200 && Text(p, "contactName").Length is >= 2 and <= 200);
        Require(
            Regex.IsMatch(Text(p, "country"), "^[A-Z]{2}$")
                && Email(Text(p, "contactEmail"))
                && Website(Text(p, "website"))
        );
        Require(BuyerCategoryPolicy.Read(p).Length > 0);
        foreach (var field in new[] { "quantity", "frequency", "unit" })
            Require(Obj(p, field).ValueKind is JsonValueKind.Undefined or JsonValueKind.String);
        Require(Text(p, "quantity") == "" || Positive(Text(p, "quantity"), out _));
        Require(
            (Text(p, "quantity") == "" && Text(p, "unit") == "")
                || new[] { "tons", "kg", "containers" }.Contains(Text(p, "unit"))
        );
        Require(new[] { "", "once", "monthly", "quarterly", "yearly", "as-needed" }.Contains(Text(p, "frequency")));
        Require(new[] { "0", "1", "2", "3" }.Contains(Text(p, "verificationLevel")));
        Require(
            Obj(p, "requireVerifiedL3Scope").ValueKind
                is JsonValueKind.Undefined
                    or JsonValueKind.True
                    or JsonValueKind.False
        );
        foreach (
            var field in new[]
            {
                "taxId",
                "registrationNumber",
                "businessAddress",
                "recipientName",
                "recipientPhone",
                "deliveryAddress",
                "postalCode",
                "paymentTerms",
                "packaging",
                "sampleRequirements",
            }
        )
        {
            var value = Obj(p, field);
            Require(
                value.ValueKind is JsonValueKind.Undefined or JsonValueKind.String && Text(p, field).Length <= 200,
                "BUYER_PURCHASING_DETAILS_INVALID"
            );
        }
        Require(
            Obj(p, "currency").ValueKind is JsonValueKind.Undefined or JsonValueKind.String
                && new[] { "", "VND", "USD", "EUR", "GBP", "JPY" }.Contains(Text(p, "currency")),
            "BUYER_PURCHASING_DETAILS_INVALID"
        );
    }
}
