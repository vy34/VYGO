using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed class CertificateVerificationService(
    VygoDbContext db,
    IConfiguration configuration,
    IDocumentOcr ocr,
    TimeProvider clock,
    IVerificationSourceService sources
) : ICertificateVerificationService
{
    private const string ExpiryLabel =
        @"valid until|expiry date|expiration date|date of expiry|hieu luc den|ngay het han";
    private const string IssueLabel = @"date of issue|issue date|issued on|ngay cap";
    private static readonly SemaphoreSlim Workers = new(2, 2);
    private string StorageRoot =>
        Path.GetFullPath(
            configuration["Documents:StoragePath"] ?? Path.Combine(Directory.GetCurrentDirectory(), "private-documents")
        );

    private static string Text(JsonElement value, string key) =>
        value.TryGetProperty(key, out var property) && property.ValueKind == JsonValueKind.String
            ? property.GetString()!.Trim()
            : "";

    private static void Require(bool valid, string code)
    {
        if (!valid)
            throw new OnboardingException(code);
    }

    public async Task<CertificateOcrReport> ReadAsync(Guid actor, bool admin, Guid attachmentId, CancellationToken ct)
    {
        var file =
            await db
                .PrivateAttachments.AsNoTracking()
                .SingleOrDefaultAsync(f => f.Id == attachmentId && (admin || f.OwnerId == actor), ct)
            ?? throw new OnboardingException("FILE_NOT_FOUND", 404);
        var path = Path.Combine(StorageRoot, file.Id.ToString("N"));
        if (!File.Exists(path))
            throw new OnboardingException("FILE_NOT_FOUND", 404);
        Require(file.ContentType is "application/pdf" or "image/png" or "image/jpeg", "FILE_INVALID");
        var reportPath = path + ".certificate-ocr.v1.json";
        await Workers.WaitAsync(ct);
        try
        {
            if (File.Exists(reportPath))
            {
                try
                {
                    var cached = JsonSerializer.Deserialize<CertificateOcrReport>(
                        await File.ReadAllTextAsync(reportPath, ct)
                    );
                    if (
                        cached is not null
                        && cached.FileSha256 == file.Sha256
                        && cached.Text.Length < 30000
                        && (
                            cached.Status != "OcrUnavailable"
                            || clock.GetUtcNow() - cached.CheckedAt < TimeSpan.FromMinutes(1)
                        )
                    )
                        return cached with { Fields = Extract(cached.Text) };
                }
                catch (JsonException)
                { /* Rebuild from the private original. */
                }
            }
            var read = await ocr.ReadAsync(path, ct);
            var report = new CertificateOcrReport(
                read.Status,
                file.Sha256,
                clock.GetUtcNow(),
                Extract(read.Text),
                read.Text[..Math.Min(30000, read.Text.Length)]
            );
            var temporary = reportPath + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                await File.WriteAllTextAsync(temporary, JsonSerializer.Serialize(report), ct);
                File.Move(temporary, reportPath, overwrite: true);
            }
            finally
            {
                if (File.Exists(temporary))
                    File.Delete(temporary);
            }
            return report;
        }
        finally
        {
            Workers.Release();
        }
    }

    public static IReadOnlyDictionary<string, string> Extract(string text)
    {
        var aliases = new Dictionary<string, string[]>
        {
            ["name"] =
            [
                "certificate name",
                "certification name",
                "certification standard",
                "ten chung nhan",
                "ten giay chung nhan",
                "tieu chuan chung nhan",
            ],
            ["number"] =
            [
                "certificate number",
                "certificate no",
                "certificate id",
                "registration number",
                "so chung nhan",
                "so giay chung nhan",
                "ma chung nhan",
                "ggn",
            ],
            ["issuer"] =
            [
                "certification body",
                "issued by",
                "issuer",
                "to chuc chung nhan",
                "to chuc cap",
                "don vi cap",
            ],
            ["companyName"] =
            [
                "company name",
                "company site",
                "organization",
                "organisation",
                "name of organization",
                "certified organization",
                "certified organisation",
                "certified company",
                "operator",
                "certified entity",
                "ten doanh nghiep",
                "ten cong ty",
                "ten co so",
                "ten to chuc",
                "doanh nghiep co so",
                "ten doanh nghiep co so",
                "ten co so duoc chung nhan",
            ],
            ["address"] = ["site address", "registered address", "address", "dia chi co so", "dia chi"],
            ["scope"] =
            [
                "scope of certification",
                "certification scope",
                "scope",
                "pham vi chung nhan",
                "pham vi san pham thi truong",
                "pham vi",
            ],
            ["expiry"] =
            [
                "valid until",
                "expiry date",
                "expiration date",
                "date of expiry",
                "hieu luc den",
                "ngay het han",
            ],
        };
        var fields = new Dictionary<string, string>();
        var lines = Regex.Split(text, @"\r\n|\r|\n");
        var knownLabels = aliases
            .Values.SelectMany(labels => labels)
            .Concat(IssueLabel.Split('|'))
            .ToHashSet(StringComparer.Ordinal);
        // Only labelled values are suggestions. Ambiguous values remain absent for manual review.
        foreach (var (key, labels) in aliases)
        {
            if (key == "expiry")
                continue;
            var values = new List<string>();
            for (var index = 0; index < lines.Length; index++)
            {
                var line = lines[index];
                var match = Regex.Match(line, @"^\s*(.+?)\s*[:：]\s*(.*?)\s*$");
                var label = BusinessDocumentVerifier.Normalize(match.Success ? match.Groups[1].Value : line);
                if (!labels.Contains(label))
                    continue;
                var value = match.Success ? match.Groups[2].Value.Trim() : "";
                if (value.Length == 0 && key != "address")
                {
                    // PDF/OCR layouts often put a labelled value on the next line.
                    for (var next = index + 1; next < Math.Min(lines.Length, index + 5); next++)
                    {
                        var candidate = lines[next].Trim();
                        if (lines[next].Contains('\f'))
                            break;
                        if (candidate.Length == 0)
                            continue;
                        if (
                            candidate.Contains(':')
                            || candidate.Contains('：')
                            || knownLabels.Contains(BusinessDocumentVerifier.Normalize(candidate))
                            || Regex.IsMatch(candidate, @"^\d+\s*[/.)-]")
                        )
                            break;
                        value = candidate;
                        break;
                    }
                }
                if (value.Length > 0)
                    values.Add(value[..Math.Min(1000, value.Length)]);
            }
            var distinct = values.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            if (distinct.Length == 1)
                fields[key] = distinct[0];
        }
        var expiry = ExtractExpiry(lines);
        if (expiry is not null)
            fields["expiry"] = expiry;
        else if (ExplicitlyHasNoExpiry(lines))
            fields["noExpiry"] = "true";
        return fields;
    }

    private static bool ExplicitlyHasNoExpiry(string[] lines)
    {
        var normalized = lines.Select(line => BusinessDocumentVerifier.Normalize(line)).ToArray();
        var noExpiryValue = $@"^(?:{ExpiryLabel}) (?:no expiry(?: date)?|none|khong co|khong ghi|vo thoi han)$";
        var expiryLines = normalized.Where(line => Regex.IsMatch(line, $@"^(?:{ExpiryLabel})\b")).ToArray();
        if (expiryLines.Length > 0)
            return expiryLines.All(line => Regex.IsMatch(line, noExpiryValue));
        return normalized.Any(line =>
            Regex.IsMatch(
                line,
                @"^(?:(?:this )?certificate has no expiry date|chung (?:chi|nhan) khong co ngay het han|(?:organic )?certification remains in effect until (?:it is )?surrendered suspended or revoked)$"
            )
        );
    }

    private static string? ExtractExpiry(string[] lines)
    {
        const string datePattern = @"(?<!\d)(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})(?!\d)";
        var candidates = new List<string>();
        for (var index = 0; index < lines.Length; index++)
        {
            var line = BusinessDocumentVerifier.Normalize(lines[index], preservePunctuation: true);
            var labels = Regex.Matches(line, $@"\b(?:{ExpiryLabel}|{IssueLabel})\b");
            if (!labels.Any(label => Regex.IsMatch(label.Value, $@"^(?:{ExpiryLabel})$")))
                continue;
            var dates = Regex.Matches(line, datePattern);
            if (dates.Count == 0)
            {
                // A two-column date block may put both values below their labels.
                // Only accept the next nonblank row when it contains dates alone.
                for (var next = index + 1; next < Math.Min(lines.Length, index + 5); next++)
                {
                    if (lines[next].Contains('\f'))
                        break;
                    var row = lines[next].Trim();
                    if (row.Length == 0)
                        continue;
                    if (Regex.IsMatch(Regex.Replace(row, datePattern, ""), @"^[\s|;,]*$"))
                        dates = Regex.Matches(row, datePattern);
                    break;
                }
            }
            if (dates.Count != labels.Count)
                continue;
            // Same-line values must follow their own labels, not an issue label.
            var inline = Regex.IsMatch(line, datePattern);
            for (var column = 0; column < labels.Count; column++)
            {
                if (!Regex.IsMatch(labels[column].Value, $@"^(?:{ExpiryLabel})$"))
                    continue;
                if (
                    inline
                    && (
                        dates[column].Index < labels[column].Index + labels[column].Length
                        || (column + 1 < labels.Count && dates[column].Index > labels[column + 1].Index)
                    )
                )
                    continue;
                candidates.Add(dates[column].Value);
            }
        }
        var values = new List<string>();
        foreach (var candidate in candidates)
        {
            if (
                !DateOnly.TryParseExact(
                    candidate,
                    ["yyyy-MM-dd", "yyyy-M-d", "d/M/yyyy", "d-M-yyyy", "d.M.yyyy"],
                    CultureInfo.InvariantCulture,
                    DateTimeStyles.None,
                    out var date
                )
            )
                return null;
            values.Add(date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        }
        var distinct = values.Distinct(StringComparer.Ordinal).ToArray();
        return distinct.Length == 1 ? distinct[0] : null;
    }

    public async Task<VerificationResponse> ReviewAsync(
        Guid admin,
        Guid caseId,
        CertificateReviewRequest request,
        CancellationToken ct
    )
    {
        var c =
            await db.VerificationCases.Include(v => v.Decisions).SingleOrDefaultAsync(v => v.Id == caseId, ct)
            ?? throw new OnboardingException("CASE_NOT_FOUND", 404);
        Require(c.OwnerId != admin, "SELF_REVIEW_FORBIDDEN");
        Require(c.RequestedLevel == 2 && c.Status == "Submitted", "CASE_STATE_INVALID");
        if (Convert.ToBase64String(c.RowVersion) != request.ExpectedVersion)
            throw new OnboardingException("CASE_CHANGED", 409);
        var snapshot = JsonSerializer.Deserialize<JsonElement>(c.SnapshotJson);
        var certificate = snapshot
            .GetProperty("certificates")
            .EnumerateArray()
            .SingleOrDefault(cert => Text(cert, "id") == request.CertificateId);
        Require(certificate.ValueKind == JsonValueKind.Object, "CERTIFICATE_NOT_FOUND");
        var name = Text(certificate, "name");
        var sourceUrl = request.SourceUrl?.Trim() ?? "";
        Require(sourceUrl.Length == 0 || await sources.AllowedAsync(name, sourceUrl, ct), "CERTIFICATE_SOURCE_INVALID");
        Require(
            request.Outcome is "Pending" or "Verified" or "Mismatch" or "NotFound" or "LookupUnavailable",
            "CERTIFICATE_REVIEW_INVALID"
        );
        Require(
            request.RegistryStatus is "Active" or "Suspended" or "Revoked" or "Expired" or "Unknown",
            "CERTIFICATE_REVIEW_INVALID"
        );
        var notes = request.Notes?.Trim() ?? "";
        Require(notes.Length == 0 || notes.Length >= 10, "CERTIFICATE_REVIEW_INVALID");
        var originalId = Text(certificate.GetProperty("file"), "id");
        var original = await OwnedFile(c.OwnerId, originalId, ct);
        PrivateAttachment? evidence = null;
        if (!string.IsNullOrWhiteSpace(request.EvidenceFileId))
        {
            evidence = await OwnedFile(admin, request.EvidenceFileId.Trim(), ct);
            Require(original.Sha256 != evidence.Sha256, "CERTIFICATE_SOURCE_EVIDENCE_REQUIRED");
        }
        if (request.Outcome == "Verified")
        {
            Require(!CertificateVerificationPolicy.Source(name).RegistrationOnly, "REGISTRATION_NOT_CERTIFICATION");
            Require(
                request.RegistryStatus == "Active"
                    && (
                        request.SourceHasNoExpiry && request.ValidUntil is null
                        || !request.SourceHasNoExpiry && request.ValidUntil >= clock.GetUtcNow()
                    ),
                "CERTIFICATE_NOT_ACTIVE"
            );
            Require(
                request.SourceChecked
                    && request.IdentityChecked
                    && request.ScopeChecked
                    && request.Number.Trim().Length > 0
                    && request.Issuer.Trim().Length >= 2
                    && request.CompanyName.Trim().Length >= 2
                    && request.Address.Trim().Length >= 2
                    && request.Scope.Trim().Length >= 2,
                "CERTIFICATE_CHECKLIST_REQUIRED"
            );
            Require(
                CertificateVerificationPolicy.ComparableNumber(request.Number).Length > 0
                    && CertificateVerificationPolicy.ComparableNumber(request.Number)
                        == CertificateVerificationPolicy.ComparableNumber(Text(certificate, "number")),
                "CERTIFICATE_NUMBER_MISMATCH"
            );
        }
        // Attempt OCR even if it is unavailable; manual review of the original remains possible.
        var read = await ReadAsync(admin, true, original.Id, ct);
        var history = CertificateVerificationPolicy.History(c);
        Require(history.Count < 300, "CERTIFICATE_REVIEW_LIMIT");
        history.Add(
            new(
                Guid.NewGuid(),
                request.CertificateId,
                originalId,
                original.Sha256,
                request.Outcome,
                "ManualOfficialSource",
                sourceUrl,
                request.RecordId?.Trim() ?? "",
                request.Number.Trim(),
                request.Issuer.Trim(),
                request.CompanyName.Trim(),
                request.Address.Trim(),
                request.Scope.Trim(),
                request.RegistryStatus,
                request.ValidUntil,
                request.SourceHasNoExpiry,
                evidence is null
                    ? null
                    : new($"{evidence.OwnerId}/{evidence.Id}", evidence.Name, evidence.Size, evidence.ContentType),
                evidence?.Sha256,
                notes,
                request.SourceChecked,
                request.IdentityChecked,
                request.ScopeChecked,
                admin,
                clock.GetUtcNow(),
                read with
                {
                    Text = "",
                }
            )
        );
        c.CertificateReviewsJson = JsonSerializer.Serialize(history);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new OnboardingException("CASE_CHANGED", 409);
        }
        return OnboardingService.Map(c, true);
    }

    private async Task<PrivateAttachment> OwnedFile(Guid owner, string id, CancellationToken ct)
    {
        Require(
            id.StartsWith(owner + "/", StringComparison.Ordinal) && Guid.TryParse(id.Split('/').Last(), out _),
            "FILE_MISSING"
        );
        var guid = Guid.Parse(id.Split('/').Last());
        var file =
            await db.PrivateAttachments.SingleOrDefaultAsync(f => f.Id == guid && f.OwnerId == owner, ct)
            ?? throw new OnboardingException("FILE_MISSING");
        var path = Path.Combine(StorageRoot, guid.ToString("N"));
        Require(
            File.Exists(path) && file.ContentType is "application/pdf" or "image/png" or "image/jpeg",
            "FILE_MISSING"
        );
        var hash = Convert.ToHexString(SHA256.HashData(await File.ReadAllBytesAsync(path, ct)));
        Require(hash == file.Sha256, "FILE_INTEGRITY_FAILED");
        return file;
    }
}
