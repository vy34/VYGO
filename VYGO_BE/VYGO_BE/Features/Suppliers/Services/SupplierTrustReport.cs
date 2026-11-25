using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Onboarding.Services;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Suppliers.Services;

public sealed partial class SupplierService
{
    public async Task<SupplierTrustReport?> TrustReportAsync(Guid id, CancellationToken ct)
    {
        await onboarding.ExpireAsync(ct);
        var profile = await PublicProfiles.SingleOrDefaultAsync(x => x.Id == id, ct);
        return profile is null ? null : await BuildTrustReport(profile, ct);
    }

    private async Task<SupplierTrustReport> BuildTrustReport(SellerProfile profile, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var checks = new List<PublicVerificationCheck>();
        var cases = await db.VerificationCases.AsNoTracking().Include(x => x.Decisions)
            .Where(x => x.OwnerId == profile.OwnerUserId && x.SellerProfileId == profile.Id && x.Status == "Approved"
                && x.RequestedLevel >= 1 && x.RequestedLevel <= profile.TrustLevel && (x.ValidUntil == null || x.ValidUntil > now))
            .OrderByDescending(x => x.CreatedAt).ToListAsync(ct);
        static string Text(JsonElement item, string key) => item.ValueKind == JsonValueKind.Object
            && item.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() ?? "" : "";

        foreach (var grant in cases.Where(x => x.RequestedLevel == 3).Concat(cases.Where(x => x.RequestedLevel != 3).GroupBy(x => x.RequestedLevel).Select(x => x.First())).OrderBy(x => x.RequestedLevel))
        {
            using var snapshot = JsonDocument.Parse(grant.SnapshotJson);
            var root = snapshot.RootElement;
            var subject = root.TryGetProperty("company", out var company) ? Text(company, "companyName") : "";
            var approval = grant.Decisions.Where(x => x.Action == "Approve").OrderByDescending(x => x.CreatedAt).FirstOrDefault();
            if (grant.RequestedLevel == 1)
            {
                // Historical automatic levels are not evidence of a manual Admin review.
                if (approval?.ActorType == "Admin")
                    checks.Add(new("LegalIdentity", "", 1, subject, null, approval.CreatedAt, grant.ValidUntil, "AdminReview"));
            }
            else if (grant.RequestedLevel == 3)
            {
                if (approval?.ActorType == "Admin" && await db.Set<L3Application>().AsNoTracking().AnyAsync(x => x.GrantCaseId == grant.Id
                    && x.State == "Approved" && x.ReviewerId != null && x.ApproverId != null && x.ReviewerId != x.ApproverId, ct))
                    checks.Add(new("TradeReference", "", 3, subject, Text(root, "l3Scope"), approval.CreatedAt,
                        grant.ValidUntil, "TwoPersonReview"));
            }
            else if (root.TryGetProperty("certificates", out var certificates) && certificates.ValueKind == JsonValueKind.Array)
            {
                var reviews = CertificateVerificationPolicy.History(grant).GroupBy(x => x.CertificateId)
                    .Select(x => x.Last()).Where(x => x.Outcome == "Verified" && x.RegistryStatus == "Active"
                        && x.SourceChecked && x.IdentityChecked && x.ScopeChecked && x.CheckedAt <= now
                        && CertificateVerificationPolicy.EffectiveUntil(x) > now).ToDictionary(x => x.CertificateId);
                foreach (var cert in certificates.EnumerateArray().GroupBy(x => Text(x, "id")).Select(x => x.First()))
                {
                    if (!reviews.TryGetValue(Text(cert, "id"), out var review)) continue;
                    var until = CertificateVerificationPolicy.EffectiveUntil(review);
                    if (grant.ValidUntil is DateTimeOffset grantUntil && grantUntil < until) until = grantUntil;
                    // Only publish reviewed conclusions. Never serialize evidence, source URLs, notes or contacts.
                    checks.Add(new("Certificate", Text(cert, "name"), 2, review.CompanyName, review.Scope,
                        review.CheckedAt, until, "SourceCrossCheck", review.Issuer, review.Number, review.Address));
                }
            }
        }
        return new(profile.Id, profile.DisplayName, profile.TrustLevel, now, checks,
            ["PublicProfile", "Products", "Capacity", "Facilities", "Markets", "Experience", "CommercialTerms", "LaboratoryReports"]);
    }
}
