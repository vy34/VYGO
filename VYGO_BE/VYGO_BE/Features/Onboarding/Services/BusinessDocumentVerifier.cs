using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed class BusinessDocumentVerifier(
    VygoDbContext db,
    IConfiguration configuration,
    IDocumentOcr ocr,
    IBusinessRegistryLookup registry,
    TimeProvider clock,
    IBusinessDocumentAi? ai = null
) : IBusinessDocumentVerifier
{
    private static readonly SemaphoreSlim Workers = new(2, 2);
    private static readonly MemoryCache Progress = new(new MemoryCacheOptions { SizeLimit = 2000 });

    private static void SetProgress(Guid owner, Guid file, string stage) =>
        Progress.Set(
            (owner, file),
            new BusinessDocumentProgress(stage),
            new MemoryCacheEntryOptions { Size = 1, AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(10) }
        );

    public async Task<BusinessDocumentProgress> ProgressAsync(Guid owner, Guid attachmentId, CancellationToken ct)
    {
        if (!await db.PrivateAttachments.AsNoTracking().AnyAsync(x => x.Id == attachmentId && x.OwnerId == owner, ct))
            throw new OnboardingException("FILE_NOT_FOUND", 404);
        return
            Progress.TryGetValue<BusinessDocumentProgress>((owner, attachmentId), out var progress)
            && progress is not null
            ? progress
            : new("Queued");
    }

    public async Task<BusinessDocumentCheck> CheckAsync(
        Guid owner,
        Guid attachmentId,
        CancellationToken ct,
        BusinessIdentity? identity = null,
        bool rescan = false,
        bool extractOnly = false
    )
    {
        var file =
            await db
                .PrivateAttachments.AsNoTracking()
                .SingleOrDefaultAsync(x => x.Id == attachmentId && x.OwnerId == owner, ct)
            ?? throw new OnboardingException("FILE_NOT_FOUND", 404);
        var root = Path.GetFullPath(
            configuration["Documents:StoragePath"] ?? Path.Combine(Directory.GetCurrentDirectory(), "private-documents")
        );
        var path = Path.Combine(root, file.Id.ToString("N"));
        if (!File.Exists(path))
            throw new OnboardingException("FILE_NOT_FOUND", 404);
        var reportPath = path + (extractOnly
            ? ".business-ocr.v1.json"
            : ai?.Enabled == true ? ".business-check.v7.ai.json" : ".business-check.v5.json");
        SetProgress(owner, attachmentId, "Queued");
        await Workers.WaitAsync(ct);
        try
        {
            if (!rescan && File.Exists(reportPath))
            {
                try
                {
                    var cached = JsonSerializer.Deserialize<BusinessDocumentCheck>(
                        await File.ReadAllTextAsync(reportPath, ct)
                    );
                    var ttl = cached?.Status is "OcrUnavailable" or "LookupUnavailable"
                        ? TimeSpan.FromMinutes(1)
                        : TimeSpan.FromHours(24);
                    if (cached is not null && clock.GetUtcNow() - cached.CheckedAt < ttl)
                    {
                        SetProgress(owner, attachmentId, "Completed");
                        return extractOnly ? cached : WithIdentity(cached, identity);
                    }
                }
                catch (JsonException)
                { /* Rebuild a corrupt report from the immutable original. */
                }
            }
            var result = await Analyze(path, extractOnly, stage => SetProgress(owner, attachmentId, stage), ct);
            var temporary = reportPath + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                await File.WriteAllTextAsync(temporary, JsonSerializer.Serialize(result), ct);
                File.Move(temporary, reportPath, overwrite: true);
            }
            finally
            {
                if (File.Exists(temporary))
                    File.Delete(temporary);
            }
            SetProgress(owner, attachmentId, "Completed");
            return extractOnly ? result : WithIdentity(result, identity);
        }
        catch
        {
            SetProgress(owner, attachmentId, "Failed");
            throw;
        }
        finally
        {
            Workers.Release();
        }
    }

    private async Task<BusinessDocumentCheck> Analyze(string path, bool extractOnly, Action<string> progress, CancellationToken ct)
    {
        progress("Ocr");
        var read = await ocr.ReadAsync(path, ct);
        var extractedText = read.Text.Trim();
        BusinessDocumentCheck Result(
            string status,
            string? taxId = null,
            int? percent = null,
            string? source = null,
            IReadOnlyList<BusinessFieldComparison>? fields = null
        ) => new(
            status, taxId, percent, clock.GetUtcNow(), source, fields ?? [],
            ExtractedText: extractedText.Length > 0 ? extractedText : null
        );
        // Prefer the certificate itself over bilingual disclosure/cover letters.
        // Preserve every certificate page so conflicting tax IDs remain ambiguous.
        var pages = read.Text.Split('\f')
            .Select((text, index) => (Text: text, Page: index + 1, IsReference: !extractOnly && IsRegistrationReference(text)))
            .ToArray();
        var certificates = pages
            .Where(page =>
                !extractOnly && !page.IsReference
                && page.Text.Split('\n')
                    .Any(line =>
                        Normalize(line).StartsWith("giay chung nhan dang ky doanh nghiep", StringComparison.Ordinal)
                    )
            )
            .ToArray();
        // A reference sheet can quote a valid registry entry without being the registration itself.
        var referenceOnly = certificates.Length == 0 && pages.Any(page => page.IsReference);
        var text = certificates.Length > 0 ? string.Join("\n\f\n", certificates.Select(page => page.Text)) : read.Text;
        var folded = Normalize(text, preservePunctuation: true);
        var labeledIds = Regex
            .Matches(
                folded,
                @"(?:ma so doanh nghiep|ma so thue|mst|tax id|enterprise code)\s*:?\s*(\d{10}(?:-?\d{3})?)(?!\d)"
            )
            .Select(match => match.Groups[1].Value.Replace("-", ""))
            .Distinct()
            .ToArray();
        var ids =
            labeledIds.Length > 0 || referenceOnly
                ? labeledIds
                : Regex
                    .Matches(text, @"(?<!\d)\d{10}(?:-?\d{3})?(?!\d)")
                    .Select(match => match.Value.Replace("-", ""))
                    .Distinct()
                    .ToArray();
        if (!extractOnly && ids.Length > 1)
            return Result(referenceOnly ? BusinessDocumentCheck.NotRegistrationDocument : "AmbiguousTaxId");
        var taxId = ids.Length == 1 ? ids[0] : null;
        var name = Extract(
            text,
            ["ten cong ty viet bang tieng viet", "ten doanh nghiep", "ten to chuc", "ten cong ty", "company name"]
        );
        var address = Extract(
            text,
            ["dia chi tru so chinh", "dia chi tru so", "tru so chinh", "dia chi", "registered address", "head office address", "address"],
            address: true
        );
        var nameNeedsAi = IsHardToRead(name);
        var addressNeedsAi =
            IsHardToRead(address)
            || (
                address is not null
                && Regex.IsMatch(address, @"\b(?:phuong|huyen|tinh|thanh pho|viet nam)\b", RegexOptions.IgnoreCase)
            );
        BusinessAiEvidence? evidence = null;
        if (
            !extractOnly && !referenceOnly
            && ids.Length <= 1
            && ai?.Enabled == true
            && (taxId is null || nameNeedsAi || addressNeedsAi)
            && (certificates.Length == 1 || pages.Length == 1)
        )
        {
            // Page 0 is accepted by the renderer only for a single-page original.
            progress("Ai");
            var supplemental = await ai.ReadAsync(path, certificates.SingleOrDefault().Page, ct);
            if (supplemental is not null && (taxId is null || taxId == supplemental.Identity.TaxId))
            {
                taxId ??= supplemental.Identity.TaxId;
                if (nameNeedsAi && supplemental.Evidence.CompanyName is not null)
                    name = supplemental.Identity.CompanyName;
                if (
                    addressNeedsAi
                    && supplemental.Evidence.Address is not null
                    && (address is null || AddressNumbersAgree(address, supplemental.Identity.Address))
                )
                    address = supplemental.Identity.Address;
                evidence = supplemental.Evidence with
                {
                    CompanyName = QuoteFor(name, supplemental.Identity.CompanyName, supplemental.Evidence.CompanyName),
                    Address = QuoteFor(address, supplemental.Identity.Address, supplemental.Evidence.Address),
                };
            }
        }
        var documentIdentity = taxId is not null || name is not null || address is not null
            ? new BusinessIdentity(taxId ?? "", name ?? "", address ?? "")
            : null;
        if (extractOnly)
            return Result(read.Status, taxId) with { DocumentIdentity = documentIdentity, AiEvidence = evidence };
        if (referenceOnly)
            return Result(BusinessDocumentCheck.NotRegistrationDocument, taxId) with { DocumentIdentity = documentIdentity };
        if (taxId is null)
            return Result(read.Status == "Read" ? "NoTaxId" : read.Status) with { DocumentIdentity = documentIdentity };

        progress("Lookup");
        var lookup = await registry.FindAsync(taxId, ct, name);
        if (lookup.Status != "Found" || lookup.Entry is null)
            return Result(lookup.Status, taxId) with { DocumentIdentity = documentIdentity, AiEvidence = evidence };
        progress("Comparing");
        var entry = lookup.Entry;
        // Compare all three fields. A matching tax ID alone never produces a 100% badge.
        BusinessFieldComparison Compare(string key, string? extracted, string expected)
        {
            if (string.IsNullOrWhiteSpace(extracted))
                return new(key, null, expected, null);
            string Comparable(string value) =>
                key == "address" ? Regex.Replace(Normalize(value), @"^so\s+(?=\d)", "") : Normalize(value);
            return new(key, extracted, expected, Comparable(extracted) == Comparable(expected));
        }
        BusinessFieldComparison[] fields =
        [
            new("taxId", taxId, entry.TaxId, taxId == entry.TaxId.Replace("-", "")),
            Compare("companyName", name, entry.CompanyName),
            Compare("address", address, entry.Address),
        ];
        var matched = fields.Count(field => field.Matches == true);
        var status =
            matched == fields.Length ? "Matched"
            : fields.Any(field => field.Matches == false) ? "Mismatch"
            : "PartialMatch";
        return Result(status, taxId, matched * 100 / fields.Length, entry.SourceUrl, fields) with
        {
            DocumentIdentity = documentIdentity,
            AiEvidence = evidence,
        };
    }

    private static bool IsRegistrationReference(string page)
    {
        var lines = page.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var heading = Normalize(string.Join(" ", lines.Take(12)));
        return Regex.IsMatch(
            heading,
            @"\b(?:phieu doi chieu|phieu tong hop thong tin|phieu du lieu doanh nghiep|enterprise registration record summary|business registration summary)\b"
        );
    }

    private static bool IsHardToRead(string? value) =>
        string.IsNullOrWhiteSpace(value) || value.Contains('\uFFFD') || value.Contains("??", StringComparison.Ordinal);

    private static bool AddressNumbersAgree(string first, string second)
    {
        var numbers = Regex.Matches(first, @"[0-9]+");
        return numbers.Count == 0
            || numbers
                .Select(match => match.Value)
                .SequenceEqual(Regex.Matches(second, @"[0-9]+").Select(match => match.Value));
    }

    private static string? QuoteFor(string? value, string aiValue, string? quote) =>
        value is not null && quote is not null && Normalize(value) == Normalize(aiValue) ? quote : null;

    private static string NormalizeDeclaredAddress(string value)
    {
        var address = Regex.Replace(Normalize(value), @"^so\s+(?=\d)", "");
        // Resolution 1654/NQ-UBTVQH15, Article 1(80), merged My Xuyen into Long Xuyen ward.
        return Regex.Replace(
            address,
            @" (?:phuong|p) (?:my xuyen (?:tp|thanh pho) )?long xuyen (?:tinh )?an giang(?: viet nam)?\z",
            " phuong long xuyen tinh an giang"
        );
    }

    private static BusinessDocumentCheck WithIdentity(BusinessDocumentCheck report, BusinessIdentity? declared)
    {
        if (declared is null || report.Status == BusinessDocumentCheck.NotRegistrationDocument)
            return report with { Identity = null };
        var document = report.TaxId is null ? null : report.DocumentIdentity;
        BusinessIdentityField Field(string key, string? value, string? original)
        {
            string Comparable(string text) =>
                key == "taxId" ? text.Trim().Replace("-", "")
                : key == "address" ? NormalizeDeclaredAddress(text)
                : Normalize(text);
            return new(
                key,
                value,
                original,
                string.IsNullOrWhiteSpace(value) || string.IsNullOrWhiteSpace(original)
                    ? null
                    : Comparable(value) == Comparable(original)
            );
        }
        BusinessIdentityField[] fields =
        [
            Field("taxId", declared.TaxId, document?.TaxId),
            Field("companyName", declared.CompanyName, document?.CompanyName),
            Field("address", declared.Address, document?.Address),
        ];
        var status =
            fields.Any(f => f.Matches == false) ? "Mismatch"
            : fields.All(f => f.Matches == true) ? "Matched"
            : "Incomplete";
        // Only document/registry results are cached. Form edits always get a fresh comparison.
        return report with { Identity = new(status, fields) };
    }

    public static string Normalize(string value, bool preservePunctuation = false)
    {
        var builder = new StringBuilder();
        foreach (var c in value.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;
            builder.Append(
                char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c == 'Đ' || c == 'đ' ? 'd' : c)
                : preservePunctuation ? c
                : ' '
            );
        }
        return Regex.Replace(builder.ToString(), @"\s+", " ").Trim();
    }

    private static bool IsFieldBoundary(string line)
    {
        if (line.Contains(':') || Regex.IsMatch(line, @"^\d+[.)]\s"))
            return true;
        return Regex.IsMatch(
            Normalize(line),
            @"^(?:ten cong ty|ten doanh nghiep|ten to chuc|dia chi|dien thoai|so fax|fax|thu dien tu|email|website|von dieu le|menh gia|tong so co phan|nguoi dai dien|ma so doanh nghiep|ma so thue|giay chung nhan dang ky doanh nghiep)\b"
        );
    }

    private static string VietnameseAddress(string value)
    {
        // Remove only an explicit English translation; keep house numbers such as 23/5.
        foreach (Match slash in Regex.Matches(value, "/"))
        {
            if (
                slash.Index > 0
                && slash.Index + 1 < value.Length
                && char.IsDigit(value[slash.Index - 1])
                && char.IsDigit(value[slash.Index + 1])
            )
                continue;
            if (
                Regex.IsMatch(
                    value[(slash.Index + 1)..],
                    @"\b(?:street|ward|wdrd|district|province|city)\b",
                    RegexOptions.IgnoreCase
                )
            )
                return value[..slash.Index].Trim();
        }
        return value;
    }

    private static string? Extract(string text, string[] labels, bool address = false)
    {
        var lines = text.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries)
            .Select(line => line.Trim())
            .ToArray();
        // Specific Vietnamese labels take precedence over generic section headings.
        foreach (var candidate in labels)
            for (var i = 0; i < lines.Length; i++)
            {
                var separator = lines[i].IndexOf(':');
                var rawLabel = separator >= 0 ? lines[i][..separator] : lines[i];
                // Disclosure letters also use labels like “Địa chỉ/Address”.
                var label = Regex.Replace(Normalize(rawLabel.Split('/')[0]), @"^\d+\s+", "");
                if (label != candidate)
                    continue;
                var parts = new List<string>();
                var first = separator >= 0 ? lines[i][(separator + 1)..].Trim() : "";
                if (first != "")
                    parts.Add(first);
                for (var j = i + 1; j < Math.Min(lines.Length, i + 6); j++)
                {
                    if (lines[j].Contains('\f') || IsFieldBoundary(lines[j]))
                        break;
                    parts.Add(lines[j]);
                }
                if (parts.Count == 0)
                    continue;
                var value = string.Join(" ", parts);
                return address ? VietnameseAddress(value) : value;
            }
        return null;
    }
}
