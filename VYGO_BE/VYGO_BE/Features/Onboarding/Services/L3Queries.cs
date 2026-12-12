using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class L3Service
{
    public async Task<L3Eligibility> EligibilityAsync(Guid actor, CancellationToken ct)
    {
        Require(await security.IsSellerAsync(actor, ct), "L3_PERMISSION_REQUIRED", 403);
        await onboarding.ExpireAsync(ct);
        var blockers = new List<string>();
        if (!Enabled)
            blockers.Add("L3_DISABLED");
        var profile = await db.SellerProfiles.AsNoTracking().SingleOrDefaultAsync(x => x.OwnerUserId == actor, ct);
        if (profile is null)
            blockers.Add("L3_SELLER_PROFILE_REQUIRED");
        else if (profile.Status == SellerProfileStatus.Suspended)
            blockers.Add("L3_SELLER_SUSPENDED");
        try
        {
            await Bases(actor, ct);
        }
        catch (OnboardingException)
        {
            blockers.Add("L3_VALID_L1_L2_REQUIRED");
        }
        if (!PolicyApproved)
            blockers.Add("L3_POLICY_NOT_APPROVED");
        if (ScanRequired && !scanner.Configured)
            blockers.Add("L3_SCANNER_UNAVAILABLE");
        if (!StorageReady)
            blockers.Add("L3_PRODUCTION_STORAGE_REQUIRED");
        var activeApplication = await db.Set<L3Application>()
            .AsNoTracking()
            .Where(x => x.OwnerId == actor && Active.Contains(x.State))
            .Select(x => new L3ActiveApplication(x.Id, x.State))
            .SingleOrDefaultAsync(ct);
        return new(Enabled, PolicyApproved, Ready, blockers.ToArray(), Policy)
        {
            ActiveApplication = activeApplication,
        };
    }

    public async Task<L3Page> ListAsync(Guid actor, bool admin, int page, string? state, CancellationToken ct)
    {
        Require(page is >= 1 and <= 10000 && (state?.Length ?? 0) <= 30, "L3_FILTER_INVALID");
        if (admin)
            Require(
                await security.HasAsync(actor, L3SecurityService.Reviewer, ct)
                    || await security.HasAsync(actor, L3SecurityService.Approver, ct),
                "L3_PERMISSION_REQUIRED",
                403
            );
        else
            Require(await security.IsSellerAsync(actor, ct), "L3_PERMISSION_REQUIRED", 403);
        await onboarding.ExpireAsync(ct);
        var q = db.Set<L3Application>().AsNoTracking().Where(x => admin || x.OwnerId == actor);
        if (!admin)
            await SendRenewalRemindersAsync(ct, actor);
        if (!string.IsNullOrEmpty(state))
            q = q.Where(x => x.State == state);
        var count = await q.CountAsync(ct);
        var rows = await (
            from a in q
            join p in db.SellerProfiles on a.SellerProfileId equals p.Id
            orderby a.UpdatedAt descending, a.Id
            select new L3Row(
                a.Id,
                p.DisplayName,
                a.Revision,
                a.State,
                a.UpdatedAt,
                Convert.ToBase64String(a.RowVersion),
                a.ValidUntil
            )
        )
            .Skip((page - 1) * 20)
            .Take(20)
            .ToArrayAsync(ct);
        return new(rows, count, page, 20);
    }

    public async Task<int> PendingCountAsync(Guid actor, CancellationToken ct)
    {
        var reviewer = await security.HasAsync(actor, L3SecurityService.Reviewer, ct);
        var approver = await security.HasAsync(actor, L3SecurityService.Approver, ct);
        return await db.Set<L3Application>().CountAsync(
            app => app.OwnerId != actor
                && (reviewer && app.State == "Submitted" || approver && app.State == "ReadyForApproval"),
            ct
        );
    }

    private async Task<bool> CanRead(L3Application app, Guid actor, Guid session, CancellationToken ct)
    {
        if (actor == app.OwnerId)
            return await security.IsSellerAsync(actor, ct);
        var reviewer = app.ReviewerId == actor && await security.HasAsync(actor, L3SecurityService.Reviewer, ct);
        var approver =
            app.ReviewJson != "{}"
            && app.State is not ("Draft" or "Submitted" or "UnderReview")
            && await security.HasAsync(actor, L3SecurityService.Approver, ct);
        if (!reviewer && !approver)
            return false;
        await security.DemandAsync(
            actor,
            session,
            reviewer ? L3SecurityService.Reviewer : L3SecurityService.Approver,
            ct
        );
        return true;
    }

    public async Task<L3Detail> DetailAsync(Guid actor, Guid session, Guid id, CancellationToken ct)
    {
        await onboarding.ExpireAsync(ct);
        var app =
            await db.Set<L3Application>().SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new OnboardingException("L3_NOT_FOUND", 404);
        if (!await CanRead(app, actor, session, ct))
        {
            Event(app, actor, "ReadDenied");
            await db.SaveChangesAsync(ct);
            throw new OnboardingException("L3_NOT_FOUND", 404);
        }
        Event(app, actor, "Read");
        await db.SaveChangesAsync(ct);
        return await Map(app, actor, ct);
    }

    private async Task<L3Detail> Map(L3Application app, Guid actor, CancellationToken ct)
    {
        var owner = actor == app.OwnerId;
        var actions = new List<string>();
        if (owner)
        {
            if (app.State == "Draft")
                actions.AddRange(["Save", "Submit", "Withdraw"]);
            if (app.State is "Submitted" or "ChangesRequested")
                actions.Add("Withdraw");
            if (app.State is "ChangesRequested" or "Rejected" or "Approved" or "Revoked" or "Expired" or "Withdrawn")
                actions.Add("Revise");
        }
        else
        {
            if (app.State == "Submitted" && await security.HasAsync(actor, L3SecurityService.Reviewer, ct))
                actions.Add("Claim");
            if (
                app.State == "UnderReview"
                && app.ReviewerId == actor
                && await security.HasAsync(actor, L3SecurityService.Reviewer, ct)
            )
                actions.AddRange(["SaveReview", "Review", "RequestChanges", "Reject"]);
            if (app.State == "ReadyForApproval" && await security.HasAsync(actor, L3SecurityService.Approver, ct))
            {
                if (Ready)
                    actions.Add("Approve");
                actions.AddRange(["RequestChanges", "Reject"]);
            }
            if (app.State == "Approved" && await security.HasAsync(actor, L3SecurityService.Approver, ct))
                actions.Add("Revoke");
        }
        var evidence = await db.Set<L3Evidence>()
            .AsNoTracking()
            .Where(x => x.ApplicationId == app.Id && (!owner || x.Kind != "ReferenceCheck"))
            .OrderBy(x => x.CreatedAt)
            .Select(x => new L3EvidenceResponse(x.Id, x.Kind, x.Name, x.ContentType, x.Size, x.ScanState))
            .ToArrayAsync(ct);
        evidence = evidence.Select(x => x with { ScanState = DisplayScanState(x.ScanState) }).ToArray();
        var events = await db.Set<L3Event>()
            .AsNoTracking()
            .Where(x =>
                x.ApplicationId == app.Id
                && x.Action != "Read"
                && x.Action != "Download"
                && x.Action != "ReadDenied"
                && x.Action != "DownloadDenied"
            )
            .OrderBy(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .Select(x => new L3EventResponse(x.Action, x.Details, x.CreatedAt))
            .ToArrayAsync(ct);
        var company = await db
            .SellerProfiles.Where(x => x.Id == app.SellerProfileId)
            .Select(x => x.DisplayName)
            .SingleAsync(ct);
        var basic = app.BasicCaseId is null
            ? null
            : await db.VerificationCases.AsNoTracking().SingleOrDefaultAsync(x => x.Id == app.BasicCaseId, ct);
        var certificate = app.CertificateCaseId is null
            ? null
            : await db.VerificationCases.AsNoTracking().SingleOrDefaultAsync(x => x.Id == app.CertificateCaseId, ct);
        var policy = app.State == "Draft" ? Policy : Read<L3Policy>(app.PolicyJson);
        var max = Now.AddMonths(Math.Max(1, policy.GrantMonths));
        if (basic?.ValidUntil is { } b && b < max)
            max = b;
        if (certificate?.ValidUntil is { } c && c < max)
            max = c;
        var maximumDate = DateOnly.FromDateTime(max.UtcDateTime);
        if (max.TimeOfDay < new TimeSpan(23, 59, 59))
            maximumDate = maximumDate.AddDays(-1);
        var grant = app.GrantCaseId is null
            ? null
            : await db.VerificationCases.AsNoTracking().SingleOrDefaultAsync(x => x.Id == app.GrantCaseId, ct);
        var identity = basic is null ? null : JsonNode.Parse(basic.SnapshotJson)?["company"];
        var displayedDraft = Read<L3Draft>(app.SnapshotJson);
        if (app.State == "Draft")
            displayedDraft = await WithOrderTradeDate(app, displayedDraft, ct);
        return new(
            app.Id,
            company,
            app.Revision,
            app.State,
            Convert.ToBase64String(app.RowVersion),
            displayedDraft,
            app.State == "Draft" ? null : Read<L3Policy>(app.PolicyJson),
            owner || app.ReviewJson == "{}" ? null : Read<L3ReferenceReview>(app.ReviewJson),
            owner ? null : app.ReviewerId,
            owner ? null : app.ApproverId,
            app.ValidUntil,
            evidence,
            events,
            actions.ToArray()
        )
        {
            UpdatedAt = app.UpdatedAt,
            GrantedScope = grant is null ? null : JsonNode.Parse(grant.SnapshotJson)?["l3Scope"]?.ToString(),
            MaximumValidUntil = maximumDate,
            IssuanceReady = Ready,
            OrderEvidence = JsonNode.Parse(app.SnapshotJson)?["orderEvidence"]?.Deserialize<L3OrderEvidence>(Json),
            LegalIdentity = identity is null
                ? null
                : new(
                    identity["companyName"]?.ToString() ?? "",
                    identity["taxId"]?.ToString() ?? "",
                    identity["address"]?.ToString() ?? ""
                ),
        };
    }
}
