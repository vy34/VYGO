using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Suppliers.Services;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed class OnboardingService(VygoDbContext db, IConfiguration configuration, TimeProvider clock)
    : IOnboardingService
{
    private DateTimeOffset Now => clock.GetUtcNow();
    private string StorageRoot =>
        Path.GetFullPath(
            configuration["Documents:StoragePath"] ?? Path.Combine(Directory.GetCurrentDirectory(), "private-documents")
        );

    private static string Text(JsonElement e, string key) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String
            ? v.GetString()!.Trim()
            : "";

    private static JsonElement Obj(JsonElement e, string key) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(key, out var v) ? v : default;

    private static JsonElement[] Items(JsonElement e, string key) =>
        Obj(e, key).ValueKind == JsonValueKind.Array ? Obj(e, key).EnumerateArray().ToArray() : [];

    private static bool Flag(JsonElement e, string key) => Obj(e, key).ValueKind == JsonValueKind.True;

    private static void Require(bool condition, string code = "PROFILE_INVALID")
    {
        if (!condition)
            throw new OnboardingException(code);
    }

    private static JsonElement Json(string value) => JsonSerializer.Deserialize<JsonElement>(value);

    private static bool Email(string value) =>
        value.Length <= 254 && Regex.IsMatch(value, @"^[^\s@]+@[^\s@]+\.[^\s@]+$");

    private static bool Website(string value) =>
        value == ""
        || (
            Uri.TryCreate(value, UriKind.Absolute, out var uri)
            && uri.Scheme is "http" or "https"
            && uri.Host.Contains('.')
        );

    private static bool Positive(string value, out decimal number) =>
        decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out number)
        && number > 0
        && number <= 1_000_000_000;

    private static OnboardingResponse Map(OnboardingRecord r) =>
        new(r.Role, Json(r.DraftJson), r.Completed, r.UpdatedAt, Convert.ToBase64String(r.RowVersion));

    internal static VerificationResponse Map(VerificationCase c, bool internalNotes = false)
    {
        var history = CertificateVerificationPolicy.History(c);
        return new(
            c.Id,
            c.SellerProfileId,
            Text(Obj(Json(c.SnapshotJson), "company"), "companyName"),
            c.RequestedLevel,
            c.Status,
            Json(c.SnapshotJson),
            c.CreatedAt,
            c.ValidUntil,
            Convert.ToBase64String(c.RowVersion),
            c.Decisions.OrderBy(x => x.CreatedAt)
                .Select(d => new DecisionResponse(
                    d.ActorType,
                    d.Action,
                    d.Reason,
                    internalNotes ? d.SourceNotes : "",
                    d.PreviousLevel,
                    d.ResultingLevel,
                    d.CreatedAt
                ))
                .ToArray(),
            internalNotes ? history : [],
            history
                .GroupBy(r => r.CertificateId)
                .Select(g => g.Last())
                .Select(r => new CertificateVerificationStatus(
                    r.CertificateId,
                    r.Outcome,
                    r.CheckedAt,
                    CertificateVerificationPolicy.EffectiveUntil(r)
                ))
                .ToArray()
        );
    }

    public async Task<IReadOnlyList<OnboardingResponse>> GetAsync(Guid owner, CancellationToken ct) =>
        (await db.OnboardingRecords.AsNoTracking().Where(x => x.OwnerId == owner).ToListAsync(ct))
            .Select(Map)
            .ToArray();

    private async Task<OnboardingRecord> DraftAsync(
        Guid owner,
        string role,
        SaveOnboardingRequest request,
        CancellationToken ct
    )
    {
        Require(role is "Buyer" or "Seller");
        Require(
            request.Draft.ValueKind == JsonValueKind.Object && request.Draft.GetRawText().Length <= 200_000,
            "DRAFT_INVALID"
        );
        var record = await db.OnboardingRecords.SingleOrDefaultAsync(x => x.OwnerId == owner && x.Role == role, ct);
        if (record is null)
        {
            Require(string.IsNullOrEmpty(request.ExpectedVersion), "PROFILE_CHANGED");
            record = new OnboardingRecord { OwnerId = owner, Role = role };
            db.OnboardingRecords.Add(record);
        }
        else
        {
            if (request.ExpectedVersion != Convert.ToBase64String(record.RowVersion))
                throw new OnboardingException("PROFILE_CHANGED", 409);
        }
        return record;
    }

    private async Task Persist(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new OnboardingException("PROFILE_CHANGED", 409);
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
        {
            throw new OnboardingException("PROFILE_CHANGED", 409);
        }
    }

    public async Task<OnboardingResponse> SaveAsync(
        Guid owner,
        string role,
        SaveOnboardingRequest request,
        CancellationToken ct
    )
    {
        var record = await DraftAsync(owner, role, request, ct);
        // A draft edit never changes trust or the last submitted evidence snapshot.
        record.DraftJson = request.Draft.GetRawText();
        record.UpdatedAt = Now;
        await Persist(ct);
        return Map(record);
    }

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
            foreach (var p in products)
            {
                Require(
                    Text(p, "name").Length is >= 2 and <= 200
                        && Positive(Text(p, "moq"), out var moq)
                        && Positive(Text(p, "capacity"), out var capacity)
                        && capacity >= moq,
                    "PRODUCT_INVALID"
                );
                Require(
                    new[] { "coffee", "rice", "cashew", "pepper", "fruit", "other" }.Contains(Text(p, "category")),
                    "PRODUCT_INVALID"
                );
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
                var categories = await db.SupplierCategories.Select(x => x.Code).ToListAsync(ct);
                foreach (
                    var category in products.Select(p => Text(p, "category")).Distinct().Where(categories.Contains)
                )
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

    private async Task CheckFile(Guid owner, JsonElement attachment, bool image, CancellationToken ct)
    {
        var id = Text(attachment, "id");
        Require(
            id.StartsWith(owner + "/", StringComparison.Ordinal) && Guid.TryParse(id.Split('/').Last(), out _),
            "FILE_MISSING"
        );
        var guid = Guid.Parse(id.Split('/').Last());
        var file = await db.PrivateAttachments.SingleOrDefaultAsync(x => x.Id == guid && x.OwnerId == owner, ct);
        Require(
            file is not null
                && File.Exists(Path.Combine(StorageRoot, guid.ToString("N")))
                && (
                    image
                        ? file.ContentType.StartsWith("image/") && file.Size <= 5 * 1024 * 1024
                        : file.ContentType is "application/pdf" or "image/png" or "image/jpeg"
                ),
            "FILE_MISSING"
        );
    }

    public async Task<AttachmentResponse> UploadAsync(
        Guid owner,
        string name,
        string contentType,
        byte[] bytes,
        CancellationToken ct
    )
    {
        Require(bytes.Length is > 0 and <= 15 * 1024 * 1024, "FILE_INVALID");
        var pdf =
            contentType == "application/pdf"
            && bytes.AsSpan().StartsWith("%PDF-"u8)
            && System.Text.Encoding.Latin1.GetString(bytes.AsSpan(Math.Max(0, bytes.Length - 1024))).Contains("%%EOF");
        var png =
            contentType == "image/png"
            && bytes.Length >= 33
            && bytes.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
            && bytes.AsSpan(12, 4).SequenceEqual("IHDR"u8);
        var jpg =
            contentType == "image/jpeg"
            && bytes.Length >= 4
            && bytes[0] == 255
            && bytes[1] == 216
            && bytes[^2] == 255
            && bytes[^1] == 217;
        var webp =
            contentType == "image/webp"
            && bytes.Length >= 16
            && bytes.AsSpan(0, 4).SequenceEqual("RIFF"u8)
            && bytes.AsSpan(8, 4).SequenceEqual("WEBP"u8);
        Require(pdf || png || jpg || webp, "FILE_INVALID");
        Require(!contentType.StartsWith("image/") || bytes.Length <= 5 * 1024 * 1024 || !webp, "FILE_INVALID");
        // Bound unsubmitted uploads per account to avoid unbounded private storage usage.
        Require(await db.PrivateAttachments.Where(x => x.OwnerId == owner).CountAsync(ct) < 300, "FILE_QUOTA_EXCEEDED");
        var file = new PrivateAttachment
        {
            OwnerId = owner,
            Name = Path.GetFileName(name)[..Math.Min(255, Path.GetFileName(name).Length)],
            ContentType = contentType,
            Size = bytes.Length,
            Sha256 = Convert.ToHexString(SHA256.HashData(bytes)),
            CreatedAt = Now,
        };
        Directory.CreateDirectory(StorageRoot);
        var path = Path.Combine(StorageRoot, file.Id.ToString("N"));
        await File.WriteAllBytesAsync(path, bytes, ct);
        try
        {
            db.PrivateAttachments.Add(file);
            await Persist(ct);
        }
        catch
        {
            File.Delete(path);
            throw;
        }
        return new AttachmentResponse($"{owner}/{file.Id}", file.Name, file.Size, file.ContentType);
    }

    public async Task<PrivateFile> FileAsync(Guid owner, bool admin, Guid id, CancellationToken ct)
    {
        var file = await db
            .PrivateAttachments.AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == id && (x.OwnerId == owner || admin), ct);
        if (file is null)
            throw new OnboardingException("FILE_NOT_FOUND", 404);
        var path = Path.Combine(StorageRoot, id.ToString("N"));
        if (!File.Exists(path))
            throw new OnboardingException("FILE_NOT_FOUND", 404);
        return new PrivateFile(await File.ReadAllBytesAsync(path, ct), file.Name, file.ContentType);
    }

    private VerificationDecision Decision(
        VerificationCase c,
        Guid? admin,
        string action,
        string reason,
        string source,
        int previous,
        int result
    )
    {
        var decision = new VerificationDecision
        {
            Case = c,
            CaseId = c.Id,
            AdminId = admin,
            ActorType = admin.HasValue ? "Admin" : "System",
            Action = action,
            Reason = reason,
            SourceNotes = source,
            PreviousLevel = previous,
            ResultingLevel = result,
            CreatedAt = Now,
        };
        // Explicitly insert decisions with application-generated IDs on tracked cases.
        db.VerificationDecisions.Add(decision);
        return decision;
    }

    public async Task<IReadOnlyList<VerificationResponse>> CasesAsync(Guid? owner, CancellationToken ct)
    {
        await ExpireAsync(ct);
        return (
            await db
                .VerificationCases.AsNoTracking()
                .Include(x => x.Decisions)
                .Where(x => x.RequestedLevel <= 2 && (owner == null || x.OwnerId == owner))
                .OrderByDescending(x => x.CreatedAt)
                .Take(200)
                .ToListAsync(ct)
        )
            .Select(c => Map(c, owner is null))
            .ToArray();
    }

    public async Task<VerificationResponse> ReviewAsync(
        Guid admin,
        Guid id,
        ReviewRequest request,
        CancellationToken ct
    )
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var c =
            await db.VerificationCases.Include(x => x.Decisions).SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new OnboardingException("CASE_NOT_FOUND", 404);
        if (c.RequestedLevel == 3)
            throw new OnboardingException("L3_DEDICATED_WORKFLOW_REQUIRED", 409);
        Require(c.OwnerId != admin, "SELF_REVIEW_FORBIDDEN");
        if (request.ExpectedVersion != Convert.ToBase64String(c.RowVersion))
            throw new OnboardingException("CASE_CHANGED", 409);
        Require(
            request.Reason.Trim().Length >= 10
                && request.Action is "Approve" or "Reject" or "RequestChanges" or "Revoke"
        );
        var profile = await db.SellerProfiles.SingleAsync(x => x.Id == c.SellerProfileId, ct);
        var previous = profile.TrustLevel;
        if (request.Action == "Revoke")
        {
            Require(c.Status == "Approved", "CASE_STATE_INVALID");
            c.Status = "Revoked";
        }
        else
        {
            Require(c.RequestedLevel is 1 or 2 && c.Status == "Submitted", "CASE_STATE_INVALID");
            if (request.Action == "Approve")
            {
                Require(
                    profile.Status != SellerProfileStatus.Suspended
                        && request.DocumentsChecked
                        && request.IdentityChecked
                        && request.ScopeChecked
                        && request.SourceNotes.Trim().Length >= 10,
                    "REVIEW_CHECKLIST_REQUIRED"
                );
                var snapshot = Json(c.SnapshotJson);
                await CheckFile(c.OwnerId, Obj(snapshot, "license"), false, ct);
                var licenseId = Guid.Parse(Text(Obj(snapshot, "license"), "id").Split('/').Last());
                await CheckFileIntegrity(await db.PrivateAttachments.SingleAsync(f => f.Id == licenseId, ct), ct);
                if (c.RequestedLevel == 2)
                {
                    var basicApprovals = await db
                        .VerificationCases.Where(x =>
                            x.OwnerId == c.OwnerId && x.RequestedLevel == 1 && x.Status == "Approved"
                        )
                        .ToListAsync(ct);
                    Require(
                        basicApprovals.Any(x => SameBasicEvidence(Json(x.SnapshotJson), snapshot)),
                        "BASIC_VERIFICATION_REQUIRED"
                    );
                    var certificates = Items(snapshot, "certificates");
                    Require(certificates.Length > 0, "CERTIFICATE_REQUIRED");
                    var reviews = CertificateVerificationPolicy
                        .History(c)
                        .GroupBy(r => r.CertificateId)
                        .ToDictionary(g => g.Key, g => g.Last());
                    var validUntil = new List<DateTimeOffset>();
                    foreach (var cert in certificates)
                    {
                        await CheckFile(c.OwnerId, Obj(cert, "file"), false, ct);
                        var fileId = Text(Obj(cert, "file"), "id");
                        var fileGuid = Guid.Parse(fileId.Split('/').Last());
                        var file = await db.PrivateAttachments.SingleAsync(f => f.Id == fileGuid, ct);
                        reviews.TryGetValue(Text(cert, "id"), out var review);
                        Require(
                            !CertificateVerificationPolicy.Source(Text(cert, "name")).RegistrationOnly
                                && CertificateVerificationPolicy.CanApprove(review, fileId, file.Sha256, Now),
                            "CERTIFICATE_VERIFICATION_REQUIRED"
                        );
                        await CheckFileIntegrity(file, ct);
                        var evidenceGuid = Guid.Parse(review!.EvidenceFile.Id.Split('/').Last());
                        var evidence = await db.PrivateAttachments.SingleOrDefaultAsync(
                            f => f.Id == evidenceGuid && f.OwnerId == review.ReviewerId,
                            ct
                        );
                        Require(
                            evidence is not null && evidence.Sha256 == review.EvidenceSha256,
                            "CERTIFICATE_SOURCE_EVIDENCE_REQUIRED"
                        );
                        await CheckFileIntegrity(evidence!, ct);
                        validUntil.Add(CertificateVerificationPolicy.EffectiveUntil(review));
                    }
                    // Effective L2 validity comes from the source records, not seller-entered dates.
                    c.ValidUntil = validUntil.Min();
                }
            }
            c.Status =
                request.Action == "Approve" ? "Approved"
                : request.Action == "Reject" ? "Rejected"
                : "ChangesRequested";
        }
        if (request.Action == "Revoke")
        {
            var dependentL3 = await (
                from app in db.Set<L3Application>()
                join grant in db.VerificationCases on app.GrantCaseId equals grant.Id
                where (app.BasicCaseId == c.Id || app.CertificateCaseId == c.Id) && grant.Status == "Approved"
                select new { App = app, Grant = grant }
            ).ToListAsync(ct);
            foreach (var item in dependentL3)
            {
                item.Grant.Status = "Revoked";
                item.App.State = "Revoked";
                item.App.UpdatedAt = Now;
                Decision(
                    item.Grant,
                    admin,
                    "Revoke",
                    request.Reason.Trim(),
                    "Underlying L1/L2 approval revoked.",
                    previous,
                    0
                );
            }
        }
        var others = await db
            .VerificationCases.Where(x =>
                x.OwnerId == c.OwnerId
                && x.Id != c.Id
                && x.Status == "Approved"
                && (x.ValidUntil == null || x.ValidUntil > Now)
            )
            .ToListAsync(ct);
        others.RemoveAll(x => x.Status != "Approved");
        if (c.Status == "Approved")
            others.Add(c);
        // Revoking basic identity invalidates dependent approvals, with an audit entry for each.
        if (request.Action == "Revoke" && c.RequestedLevel == 1)
        {
            var dependent = await db
                .VerificationCases.Include(x => x.Decisions)
                .Where(x =>
                    x.OwnerId == c.OwnerId
                    && x.Id != c.Id
                    && (x.Status == "Approved" || x.Status == "Submitted" || x.Status == "ChangesRequested")
                )
                .ToListAsync(ct);
            foreach (var d in dependent)
            {
                d.Status = "Revoked";
                Decision(d, admin, "Revoke", request.Reason.Trim(), "Basic verification revoked.", previous, 0);
            }
            others.Clear();
        }
        profile.TrustLevel = others.Select(x => x.RequestedLevel).DefaultIfEmpty(0).Max();
        profile.UpdatedAt = Now;
        var effectiveGrant = others
            .OrderByDescending(x => x.RequestedLevel)
            .ThenByDescending(x => x.CreatedAt)
            .FirstOrDefault();
        profile.VerifiedAt =
            profile.TrustLevel == 0 ? null
            : request.Action == "Approve" ? Now
            : previous != profile.TrustLevel ? effectiveGrant?.CreatedAt
            : profile.VerifiedAt;
        SetScope(profile, effectiveGrant);
        Decision(
            c,
            admin,
            request.Action,
            request.Reason.Trim(),
            request.SourceNotes.Trim(),
            previous,
            profile.TrustLevel
        );
        foreach (var entry in db.ChangeTracker.Entries<VerificationDecision>().Where(x => x.State == EntityState.Added))
            entry.Entity.ResultingLevel = profile.TrustLevel;
        await Persist(ct);
        await tx.CommitAsync(ct);
        return Map(c, true);
    }

    private async Task CheckFileIntegrity(PrivateAttachment file, CancellationToken ct)
    {
        var path = Path.Combine(StorageRoot, file.Id.ToString("N"));
        Require(File.Exists(path), "FILE_MISSING");
        await using var stream = File.OpenRead(path);
        Require(Convert.ToHexString(await SHA256.HashDataAsync(stream, ct)) == file.Sha256, "FILE_INTEGRITY_FAILED");
    }

    private static bool SameBasicEvidence(JsonElement left, JsonElement right) =>
        Text(Obj(left, "license"), "id") == Text(Obj(right, "license"), "id")
        && new[] { "companyName", "taxId", "address", "businessType" }.All(field =>
            Text(Obj(left, "company"), field) == Text(Obj(right, "company"), field)
        );

    public async Task ExpireAsync(CancellationToken ct)
    {
        // L3 depends on these exact approvals. Never let an expired/revoked base
        // survive in public discovery just because the background worker is delayed.
        var invalidL3 = await (
            from a in db.Set<L3Application>()
            join grant in db.VerificationCases on a.GrantCaseId equals grant.Id
            join profile in db.SellerProfiles on a.SellerProfileId equals profile.Id
            where
                grant.Status == "Approved"
                && (
                    grant.ValidUntil <= Now
                    || profile.Status == SellerProfileStatus.Suspended
                    || !db.VerificationCases.Any(b =>
                        b.Id == a.BasicCaseId && b.Status == "Approved" && (b.ValidUntil == null || b.ValidUntil > Now)
                    )
                    || !db.VerificationCases.Any(b =>
                        b.Id == a.CertificateCaseId
                        && b.Status == "Approved"
                        && (b.ValidUntil == null || b.ValidUntil > Now)
                    )
                )
            select grant
        ).ToListAsync(ct);
        // Preserve the originally issued validity; the new decision records why
        // the grant ended early, rather than rewriting its original expiry date.
        // Filter on application + grant too: identity revocation can already have
        // revoked the grant through the L1/L2 workflow.
        var ended = await (
            from a in db.Set<L3Application>()
            join g in db.VerificationCases on a.GrantCaseId equals g.Id
            where a.State == "Approved" && (g.Status != "Approved" || g.ValidUntil <= Now)
            select new { App = a, g.Status }
        ).ToListAsync(ct);
        foreach (var item in ended)
        {
            item.App.State = item.Status == "Revoked" ? "Revoked" : "Expired";
            item.App.UpdatedAt = Now;
        }
        var expired = await db
            .VerificationCases.Include(x => x.Decisions)
            .Where(x => x.Status == "Approved" && x.ValidUntil <= Now)
            .ToListAsync(ct);
        expired = expired.Concat(invalidL3).DistinctBy(x => x.Id).ToList();
        if (expired.Count == 0)
        {
            if (ended.Count > 0)
                await Persist(ct);
            return;
        }
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        foreach (var group in expired.GroupBy(x => x.OwnerId))
        {
            var profile = await db.SellerProfiles.SingleAsync(x => x.OwnerUserId == group.Key, ct);
            var invalidIds = expired.Select(x => x.Id).ToArray();
            var next = await db
                .VerificationCases.Where(x =>
                    x.OwnerId == group.Key
                    && !invalidIds.Contains(x.Id)
                    && x.Status == "Approved"
                    && (x.ValidUntil == null || x.ValidUntil > Now)
                )
                .ToListAsync(ct);
            var level = next.Select(x => x.RequestedLevel).DefaultIfEmpty(0).Max();
            foreach (var c in group)
            {
                c.Status = "Expired";
                Decision(
                    c,
                    null,
                    "Expire",
                    c.RequestedLevel == 3
                        ? "L3 validity or underlying approval ended, or storefront suspended."
                        : "Supporting certification expired.",
                    "",
                    profile.TrustLevel,
                    level
                );
            }
            var grantIds = group.Select(x => x.Id).ToArray();
            var applications = await db.Set<L3Application>()
                .Where(x => x.GrantCaseId != null && grantIds.Contains(x.GrantCaseId.Value) && x.State == "Approved")
                .ToListAsync(ct);
            foreach (var app in applications)
            {
                app.State = "Expired";
                app.UpdatedAt = Now;
                db.Add(
                    new L3Event
                    {
                        ApplicationId = app.Id,
                        ActorId = Guid.Empty,
                        Action = "Expire",
                        CreatedAt = Now,
                    }
                );
            }
            profile.TrustLevel = level;
            profile.UpdatedAt = Now;
            var effectiveGrant = next.OrderByDescending(x => x.RequestedLevel)
                .ThenByDescending(x => x.CreatedAt)
                .FirstOrDefault();
            profile.VerifiedAt = effectiveGrant?.CreatedAt;
            SetScope(profile, effectiveGrant);
        }
        try
        {
            await Persist(ct);
            await tx.CommitAsync(ct);
        }
        catch (OnboardingException ex) when (ex.Status == 409)
        {
            await tx.RollbackAsync(ct);
            db.ChangeTracker.Clear();
        }
    }

    private static void SetScope(SellerProfile profile, VerificationCase? grant)
    {
        if (grant?.RequestedLevel == 3)
        {
            profile.VerificationScope = Text(Json(grant.SnapshotJson), "l3Scope");
            profile.VerificationValidUntil = grant.ValidUntil;
            return;
        }
        // Public claims come from the reviewed source, never the seller's requested scope.
        var reviews =
            grant is not null && grant.RequestedLevel >= 2
                ? CertificateVerificationPolicy
                    .History(grant)
                    .GroupBy(r => r.CertificateId)
                    .Select(g => g.Last())
                    .Where(r => r.Outcome == "Verified")
                    .ToDictionary(r => r.CertificateId)
                : [];
        var scopes = grant is null
            ? []
            : Items(Json(grant.SnapshotJson), "certificates")
                .Where(c => reviews.ContainsKey(Text(c, "id")))
                .Select(c => Text(c, "name") + ": " + reviews[Text(c, "id")].Scope)
                .ToArray();
        profile.VerificationScope = scopes.Length > 0 ? string.Join("; ", scopes) : null;
        profile.VerificationValidUntil = grant?.ValidUntil;
    }
}
