using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class OnboardingService
{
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
