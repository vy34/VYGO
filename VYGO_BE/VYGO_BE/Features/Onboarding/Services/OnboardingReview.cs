using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class OnboardingService
{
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
        var query = db
            .VerificationCases.AsNoTracking()
            .Include(x => x.Decisions)
            .Where(x => x.RequestedLevel <= 2 && (owner == null || x.OwnerId == owner))
            .OrderByDescending(x => x.CreatedAt)
            .Take(200);
        var cases = await query.ToArrayAsync(ct);
        if (await RepairCertificateWithdrawalsAsync(cases, ct))
            cases = await query.ToArrayAsync(ct);
        return cases.Select(c => Map(c, owner is null)).ToArray();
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
                        if (review!.EvidenceFile is { } evidenceFile)
                        {
                            var evidenceGuid = Guid.Parse(evidenceFile.Id.Split('/').Last());
                            var evidence = await db.PrivateAttachments.SingleOrDefaultAsync(
                                f => f.Id == evidenceGuid && f.OwnerId == review.ReviewerId,
                                ct
                            );
                            Require(
                                evidence is not null && evidence.Sha256 == review.EvidenceSha256,
                                "CERTIFICATE_SOURCE_EVIDENCE_REQUIRED"
                            );
                            await CheckFileIntegrity(evidence!, ct);
                        }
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
}
