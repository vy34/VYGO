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
    TimeProvider clock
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
        BusinessIdentity? identity = null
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
        // Invalidate reports produced before PDF glyph and bilingual extraction fixes.
        var reportPath = path + ".business-check.v3.json";
        SetProgress(owner, attachmentId, "Queued");
        await Workers.WaitAsync(ct);
        try
        {
            if (File.Exists(reportPath))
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
                        return WithIdentity(cached, identity);
                    }
                }
                catch (JsonException)
                { /* Rebuild a corrupt report from the immutable original. */
                }
            }
            var result = await Analyze(path, stage => SetProgress(owner, attachmentId, stage), ct);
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
            return WithIdentity(result, identity);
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

    private async Task<BusinessDocumentCheck> Analyze(string path, Action<string> progress, CancellationToken ct)
    {
        BusinessDocumentCheck Result(
            string status,
            string? taxId = null,
            int? percent = null,
            string? source = null,
            IReadOnlyList<BusinessFieldComparison>? fields = null
        ) => new(status, taxId, percent, clock.GetUtcNow(), source, fields ?? []);
        progress("Ocr");
        var read = await ocr.ReadAsync(path, ct);
        if (read.Status != "Read")
            return Result(read.Status);
        // Prefer the certificate itself over bilingual disclosure/cover letters.
        // Preserve every certificate page so conflicting tax IDs remain ambiguous.
        var pages = read.Text.Split('\f');
        var certificates = pages
            .Where(page =>
                page.Split('\n')
                    .Any(line =>
                        Normalize(line).StartsWith("giay chung nhan dang ky doanh nghiep", StringComparison.Ordinal)
                    )
            )
            .ToArray();
        var text = certificates.Length > 0 ? string.Join("\n\f\n", certificates) : read.Text;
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
            labeledIds.Length > 0
                ? labeledIds
                : Regex
                    .Matches(text, @"(?<!\d)\d{10}(?:-?\d{3})?(?!\d)")
                    .Select(match => match.Value.Replace("-", ""))
                    .Distinct()
                    .ToArray();
        if (ids.Length == 0)
            return Result("NoTaxId");
        if (ids.Length != 1)
            return Result("AmbiguousTaxId");
        var taxId = ids[0];
        var name = Extract(
            text,
            ["ten cong ty viet bang tieng viet", "ten doanh nghiep", "ten to chuc", "ten cong ty", "company name"]
        );
        var address = Extract(
            text,
            ["dia chi tru so chinh", "tru so chinh", "dia chi", "registered address", "address"],
            address: true
        );
        progress("Lookup");
        var lookup = await registry.FindAsync(taxId, ct, name);
        var documentIdentity = new BusinessIdentity(taxId, name ?? "", address ?? "");
        if (lookup.Status != "Found" || lookup.Entry is null)
            return Result(lookup.Status, taxId) with { DocumentIdentity = documentIdentity };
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
        };
    }

    private static BusinessDocumentCheck WithIdentity(BusinessDocumentCheck report, BusinessIdentity? declared)
    {
        if (declared is null)
            return report with { Identity = null };
        var document = report.DocumentIdentity;
        BusinessIdentityField Field(string key, string? value, string? original)
        {
            string Comparable(string text) =>
                key == "taxId" ? text.Trim().Replace("-", "")
                : key == "address" ? Regex.Replace(Normalize(text), @"^so\s+(?=\d)", "")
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
            @"^(?:ten cong ty|ten doanh nghiep|ten to chuc|dia chi|dien thoai|so fax|fax|thu dien tu|email|website|von dieu le|menh gia|tong so co phan|nguoi dai dien|ma so doanh nghiep|ma so thue)\b"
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
