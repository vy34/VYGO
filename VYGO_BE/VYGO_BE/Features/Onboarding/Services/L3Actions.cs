using System.Net.Mail;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class L3Service
{
    public async Task<L3Detail> ActAsync(
        Guid actor,
        Guid session,
        Guid? id,
        string action,
        L3Mutation request,
        CancellationToken ct
    )
    {
        Require(Enabled, "L3_DISABLED", 409);
        Require(action != "Create" || id is null, "L3_ACTION_INVALID");
        if (action is "Create" or "Save" or "Submit" or "Withdraw" or "Revise")
            Require(await security.IsSellerAsync(actor, ct), "L3_PERMISSION_REQUIRED", 403);
        Require(request.RequestKey != Guid.Empty, "L3_REQUEST_KEY_REQUIRED");
        await onboarding.ExpireAsync(ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlRawAsync(
            "DECLARE @r int; EXEC @r=sp_getapplock @Resource=N'VYGO:L3Workflow', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r<0 THROW 51001, 'Verification busy', 1;",
            ct
        );
        var fingerprint = Hash(
            Encoding.UTF8.GetBytes(
                Serialize(
                    new
                    {
                        id,
                        action,
                        request,
                    }
                )
            )
        );
        var previous = await db.Set<L3Command>()
            .AsNoTracking()
            .SingleOrDefaultAsync(x => x.ActorId == actor && x.RequestKey == request.RequestKey, ct);
        if (previous is not null)
        {
            Require(previous.Fingerprint == fingerprint, "L3_REQUEST_KEY_REUSED", 409);
            var existing = await db.Set<L3Application>().SingleAsync(x => x.Id == previous.ApplicationId, ct);
            // Recheck current permission, including MFA, even for idempotent retries.
            Require(await CanRead(existing, actor, session, ct), "L3_NOT_FOUND", 404);
            await tx.CommitAsync(ct);
            return await Map(existing, actor, ct);
        }
        L3Application app;
        var resumingDraft = false;
        if (action == "Create")
        {
            var profile = await Profile(actor, ct);
            Require(profile.Status != SellerProfileStatus.Suspended, "L3_SELLER_SUSPENDED", 409);
            var active = await db.Set<L3Application>()
                .SingleOrDefaultAsync(x => x.OwnerId == actor && Active.Contains(x.State), ct);
            if (active is not null)
            {
                Require(active.State == "Draft", "L3_ACTIVE_APPLICATION_EXISTS", 409);
                app = active;
                resumingDraft = true;
            }
            else
            {
                app = new()
                {
                    OwnerId = actor,
                    SellerProfileId = profile.Id,
                    CreatedAt = Now,
                    UpdatedAt = Now,
                    SnapshotJson = Serialize(new L3Draft()),
                };
                db.Add(app);
            }
        }
        else
        {
            app =
                await db.Set<L3Application>().SingleOrDefaultAsync(x => x.Id == id, ct)
                ?? throw new OnboardingException("L3_NOT_FOUND", 404);
            var ownerAction = action is "Save" or "Submit" or "Revise" or "Withdraw";
            if (ownerAction)
                Require(actor == app.OwnerId, "L3_NOT_FOUND", 404);
            else
            {
                Require(actor != app.OwnerId, "L3_SELF_REVIEW_FORBIDDEN", 403);
                var permission =
                    action is "Claim" or "Review" || app.State == "UnderReview"
                        ? L3SecurityService.Reviewer
                        : L3SecurityService.Approver;
                await security.DemandAsync(actor, session, permission, ct);
            }
            Require(request.ExpectedVersion == Convert.ToBase64String(app.RowVersion), "L3_CASE_CHANGED", 409);
            if (action == "Save")
            {
                Require(app.State == "Draft" && request.Draft is not null, "L3_STATE_INVALID", 409);
                app.SnapshotJson = Serialize(await WithOrderTradeDate(app, request.Draft!, ct));
            }
            else if (action == "Submit")
            {
                Require(app.State == "Draft", "L3_STATE_INVALID", 409);
                Require(PolicyApproved, "L3_POLICY_NOT_APPROVED", 409);
                var profile = await Profile(actor, ct);
                Require(profile.Status != SellerProfileStatus.Suspended, "L3_SELLER_SUSPENDED", 409);
                var bases = await Bases(actor, ct);
                var policy = Policy;
                var submittedDraft = Read<L3Draft>(app.SnapshotJson);
                if (submittedDraft.Source == "VYGO")
                {
                    var order = await OrderEvidence(app, submittedDraft, ct);
                    app.SnapshotJson = Serialize(
                        submittedDraft with
                        {
                            TradeDate = DateOnly.FromDateTime(order.CompletedAt.UtcDateTime),
                        }
                    );
                }
                await ValidateSubmission(app, Read<L3Draft>(app.SnapshotJson), policy, ct);
                if (app.PreviousId is not null)
                {
                    var previousSnapshot = await (
                        from a in db.Set<L3Application>()
                        join g in db.VerificationCases on a.GrantCaseId equals g.Id
                        where a.Id == app.PreviousId
                        select g.SnapshotJson
                    ).SingleOrDefaultAsync(ct);
                    if (previousSnapshot is not null && JsonNode.Parse(previousSnapshot)?["l3Category"] is not null)
                    {
                        var draft = Read<L3Draft>(app.SnapshotJson);
                        Require(
                            L3ScopePolicy.SameScope(previousSnapshot, draft.Category, draft.Country),
                            "L3_RENEWAL_SCOPE_CHANGED"
                        );
                    }
                }
                app.BasicCaseId = bases.Basic.Id;
                app.CertificateCaseId = bases.Certificate.Id;
                var submitted = Read<L3Draft>(app.SnapshotJson);
                if (submitted.Source == "VYGO")
                {
                    var snapshot = JsonNode.Parse(app.SnapshotJson)!.AsObject();
                    snapshot["orderEvidence"] = JsonSerializer.SerializeToNode(
                        await OrderEvidence(app, submitted, ct),
                        Json
                    );
                    app.SnapshotJson = snapshot.ToJsonString();
                }
                app.PolicyJson = Serialize(policy);
                app.SnapshotHash = Hash(Encoding.UTF8.GetBytes(app.SnapshotJson));
                app.State = "Submitted";
            }
            else if (action == "Withdraw")
            {
                Require(app.State is "Draft" or "Submitted" or "ChangesRequested", "L3_STATE_INVALID", 409);
                app.State = "Withdrawn";
            }
            else if (action == "Revise")
            {
                Require(
                    app.State
                        is "ChangesRequested"
                            or "Rejected"
                            or "Approved"
                            or "Revoked"
                            or "Expired"
                            or "Withdrawn",
                    "L3_STATE_INVALID",
                    409
                );
                Require(
                    !await db.Set<L3Application>()
                        .AnyAsync(x => x.OwnerId == actor && x.Id != app.Id && Active.Contains(x.State), ct),
                    "L3_ACTIVE_APPLICATION_EXISTS",
                    409
                );
                // Evidence must be uploaded again into the new immutable application version.
                var draft = Read<L3Draft>(app.SnapshotJson) with
                {
                    BillOfLadingId = null,
                    CertificateOfOriginId = null,
                    AgreementId = null,
                    DeliveryProofId = null,
                    Consent = false,
                };
                var old = app;
                if (old.State == "ChangesRequested")
                {
                    old.State = "Superseded";
                    old.UpdatedAt = Now;
                }
                app = new()
                {
                    OwnerId = old.OwnerId,
                    SellerProfileId = old.SellerProfileId,
                    PreviousId = old.Id,
                    Revision = old.Revision + 1,
                    SnapshotJson = Serialize(draft),
                    CreatedAt = Now,
                    UpdatedAt = Now,
                };
                // Release filtered unique index before inserting replacement; still in one transaction.
                await db.SaveChangesAsync(ct);
                db.Add(app);
            }
            else if (action == "Claim")
            {
                Require(app.State == "Submitted", "L3_STATE_INVALID", 409);
                app.ReviewerId = actor;
                app.State = "UnderReview";
            }
            else if (action == "SaveReview")
            {
                Require(
                    app.State == "UnderReview" && app.ReviewerId == actor && request.Review is not null,
                    "L3_STATE_INVALID",
                    409
                );
                app.ReviewJson = Serialize(request.Review!);
            }
            else if (action == "Review")
            {
                Require(
                    app.State == "UnderReview" && app.ReviewerId == actor && request.Review is not null,
                    "L3_STATE_INVALID",
                    409
                );
                var review = request.Review!;
                var policy = Read<L3Policy>(app.PolicyJson);
                Require(
                    new[] { review.IdentityResult, review.TradeResult, review.ScopeResult }.All(x =>
                        x is "" or "Matched"
                    ),
                    "L3_REFERENCE_CHECK_REQUIRED"
                );
                Require(
                    review.IdentityChecked
                        && review.TradeChecked
                        && review.ScopeChecked
                        && review.VerifiedScope.Trim().Length >= 10
                        && review.IndependentSource.Trim().Length >= 10
                        && review.ContactChannel.Trim().Length >= 5
                        && review.ConfirmedBy.Trim().Length >= 3
                        && review.Method.Trim().Length >= 3
                        && review.Findings.Trim().Length >= 20
                        && review.CheckedOn is not null
                        && review.CheckedOn <= Today
                        && review.CheckedOn >= Today.AddDays(-policy.ReferenceAgeDays),
                    "L3_REFERENCE_CHECK_REQUIRED"
                );
                var submittedDraft = Read<L3Draft>(app.SnapshotJson);
                Require(
                    L3ScopePolicy.Categories.Contains(review.VerifiedCategory)
                        && L3ScopePolicy.IsCountry(review.VerifiedCountry)
                        && review.VerifiedCategory == submittedDraft.Category
                        && review.VerifiedCountry == submittedDraft.Country,
                    "L3_SCOPE_REQUIRED"
                );
                await Evidence(app, review.EvidenceId, "ReferenceCheck", actor, ct);
                await CheckDependencies(app, ct);
                app.ReviewJson = Serialize(review);
                app.State = "ReadyForApproval";
            }
            else if (action is "RequestChanges" or "Reject")
            {
                Require(
                    app.State == "UnderReview" && app.ReviewerId == actor || app.State == "ReadyForApproval",
                    "L3_STATE_INVALID",
                    409
                );
                Require(request.Reason.Trim().Length >= 10, "L3_REASON_REQUIRED");
                if (app.State == "UnderReview" && request.Review is not null)
                    app.ReviewJson = Serialize(request.Review);
                app.State = action == "Reject" ? "Rejected" : "ChangesRequested";
            }
            else if (action == "Approve")
            {
                Require(
                    app.State == "ReadyForApproval" && app.ReviewerId is not null && app.ReviewJson != "{}",
                    "L3_REVIEW_REQUIRED",
                    409
                );
                Require(Ready, "L3_ISSUANCE_NOT_READY", 409);
                Require(request.Reason.Trim().Length >= 10 && request.ValidUntil is not null, "L3_REASON_REQUIRED");
                Require(Hash(Encoding.UTF8.GetBytes(app.SnapshotJson)) == app.SnapshotHash, "L3_SNAPSHOT_CHANGED", 409);
                var dependencies = await CheckDependencies(app, ct);
                var policy = Read<L3Policy>(app.PolicyJson);
                Require(Serialize(policy) == Serialize(Policy), "L3_POLICY_CHANGED", 409);
                await ValidateSubmission(app, Read<L3Draft>(app.SnapshotJson), policy, ct);
                var review = Read<L3ReferenceReview>(app.ReviewJson);
                var draft = Read<L3Draft>(app.SnapshotJson);
                Require(
                    L3ScopePolicy.Categories.Contains(review.VerifiedCategory)
                        && L3ScopePolicy.IsCountry(review.VerifiedCountry)
                        && review.VerifiedCategory == draft.Category
                        && review.VerifiedCountry == draft.Country,
                    "L3_SCOPE_REQUIRED"
                );
                if (draft.Source == "VYGO")
                    Require(
                        Serialize(await OrderEvidence(app, draft, ct))
                            == Serialize(
                                JsonNode.Parse(app.SnapshotJson)?["orderEvidence"]?.Deserialize<L3OrderEvidence>(Json)
                            ),
                        "L3_ORDER_CHANGED",
                        409
                    );
                Require(review.CheckedOn >= Today.AddDays(-policy.ReferenceAgeDays), "L3_REFERENCE_EXPIRED", 409);
                await Evidence(app, review.EvidenceId, "ReferenceCheck", app.ReviewerId!.Value, ct);
                var until = new DateTimeOffset(
                    request.ValidUntil!.Value.ToDateTime(new TimeOnly(23, 59, 59)),
                    TimeSpan.Zero
                );
                var max = dependencies.Certificate.ValidUntil ?? Now.AddMonths(policy.GrantMonths);
                if (dependencies.Basic.ValidUntil is { } basicUntil && basicUntil < max)
                    max = basicUntil;
                Require(
                    until > Now && until <= Now.AddMonths(policy.GrantMonths) && until <= max,
                    "L3_VALIDITY_INVALID"
                );
                var snapshot = JsonNode.Parse(dependencies.Certificate.SnapshotJson)!.AsObject();
                snapshot["l3Scope"] =
                    review.VerifiedCategory + " · " + review.VerifiedCountry + ": " + review.VerifiedScope.Trim();
                snapshot["l3Category"] = review.VerifiedCategory;
                snapshot["l3Country"] = review.VerifiedCountry;
                snapshot["l3ApplicationId"] = app.Id.ToString();
                var grant = new VerificationCase
                {
                    OwnerId = app.OwnerId,
                    SellerProfileId = app.SellerProfileId,
                    RequestedLevel = 3,
                    Status = "Approved",
                    SnapshotJson = snapshot.ToJsonString(),
                    PolicyVersion = policy.Version,
                    CreatedAt = Now,
                    ValidUntil = until,
                };
                // Renewal replaces the old grant, so revoking the new grant cannot
                // silently resurrect an older L3 badge or a different public scope.
                var older = await db
                    .VerificationCases.Where(x =>
                        x.OwnerId == app.OwnerId && x.RequestedLevel == 3 && x.Status == "Approved"
                    )
                    .ToListAsync(ct);
                var previousGrantId = app.PreviousId is null
                    ? null
                    : await db.Set<L3Application>()
                        .Where(a => a.Id == app.PreviousId)
                        .Select(a => a.GrantCaseId)
                        .FirstOrDefaultAsync(ct);
                foreach (
                    var old in older.Where(x =>
                        x.Id == previousGrantId
                        || L3ScopePolicy.SameScope(x.SnapshotJson, review.VerifiedCategory, review.VerifiedCountry)
                    )
                )
                {
                    old.Status = "Superseded";
                    db.Add(
                        new VerificationDecision
                        {
                            Case = old,
                            AdminId = actor,
                            ActorType = "Admin",
                            Action = "Supersede",
                            Reason = "Replaced by a renewed L3 grant.",
                            PreviousLevel = 3,
                            ResultingLevel = 3,
                            CreatedAt = Now,
                        }
                    );
                    var oldApp = await db.Set<L3Application>().SingleOrDefaultAsync(x => x.GrantCaseId == old.Id, ct);
                    if (oldApp is not null)
                    {
                        oldApp.State = "Superseded";
                        oldApp.UpdatedAt = Now;
                        Event(oldApp, actor, "Supersede");
                    }
                }
                db.Add(grant);
                var profile = await Profile(app.OwnerId, ct);
                db.Add(
                    new VerificationDecision
                    {
                        Case = grant,
                        AdminId = actor,
                        ActorType = "Admin",
                        Action = "Approve",
                        Reason = request.Reason.Trim(),
                        SourceNotes = "L3 review: " + app.Id,
                        PreviousLevel = profile.TrustLevel,
                        ResultingLevel = 3,
                        CreatedAt = Now,
                    }
                );
                profile.TrustLevel = 3;
                profile.VerifiedAt = Now;
                profile.VerificationScope = snapshot["l3Scope"]!.ToString();
                profile.VerificationValidUntil = until;
                profile.UpdatedAt = Now;
                app.GrantCaseId = grant.Id;
                app.ApproverId = actor;
                app.ValidUntil = until;
                app.State = "Approved";
            }
            else if (action == "Revoke")
            {
                Require(app.State == "Approved" && request.Reason.Trim().Length >= 10, "L3_STATE_INVALID", 409);
                var grant = await db.VerificationCases.SingleAsync(x => x.Id == app.GrantCaseId, ct);
                grant.Status = "Revoked";
                app.State = "Revoked";
                await db.SaveChangesAsync(ct);
                await Reproject(app.OwnerId, ct);
                var profile = await Profile(app.OwnerId, ct);
                db.Add(
                    new VerificationDecision
                    {
                        Case = grant,
                        AdminId = actor,
                        ActorType = "Admin",
                        Action = "Revoke",
                        Reason = request.Reason.Trim(),
                        PreviousLevel = 3,
                        ResultingLevel = profile.TrustLevel,
                        CreatedAt = Now,
                    }
                );
            }
            else
                throw new OnboardingException("L3_ACTION_INVALID");
        }
        if (resumingDraft)
            Event(app, actor, "Read");
        else
        {
            app.UpdatedAt = Now;
            Event(app, actor, action, request.Reason.Trim());
        }
        db.Add(
            new L3Command
            {
                ActorId = actor,
                RequestKey = request.RequestKey,
                ApplicationId = app.Id,
                Fingerprint = fingerprint,
            }
        );
        try
        {
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new OnboardingException("L3_CASE_CHANGED", 409);
        }
        return await Map(app, actor, ct);
    }

    private async Task<(VerificationCase Basic, VerificationCase Certificate)> CheckDependencies(
        L3Application app,
        CancellationToken ct
    )
    {
        var profile = await Profile(app.OwnerId, ct);
        Require(profile.Status != SellerProfileStatus.Suspended, "L3_SELLER_SUSPENDED", 409);
        var basic = await Valid(app.OwnerId)
            .SingleOrDefaultAsync(x => x.Id == app.BasicCaseId && x.RequestedLevel == 1, ct);
        var certificate = await Valid(app.OwnerId)
            .SingleOrDefaultAsync(x => x.Id == app.CertificateCaseId && x.RequestedLevel == 2, ct);
        Require(
            basic is not null && certificate is not null && SameIdentity(basic.SnapshotJson, certificate.SnapshotJson),
            "L3_VALID_L1_L2_REQUIRED",
            409
        );
        return (basic!, certificate!);
    }

    private async Task ValidateSubmission(L3Application app, L3Draft draft, L3Policy policy, CancellationToken ct)
    {
        Require(
            L3ScopePolicy.IsCountry(draft.Country)
                && L3ScopePolicy.Categories.Contains(draft.Category)
                && draft.Source is "External" or "VYGO"
                && draft.TradeType is "Domestic" or "Export"
                && (draft.TradeType == "Domestic" ? draft.Country == "VN" : draft.Country != "VN")
                && draft.PartnerCompany.Trim().Length >= 2
                && draft.ContactName.Trim().Length >= 2
                && draft.ContactRole.Trim().Length >= 2
                && MailAddress.TryCreate(draft.ContactEmail, out var mail)
                && mail.Address == draft.ContactEmail
                && draft.TradeReference.Trim().Length >= 2
                && draft.Scope.Trim().Length >= 10
                && draft.Consent
                && draft.TradeDate is not null
                && draft.TradeDate <= Today
                && draft.TradeDate >= Today.AddMonths(-policy.TradeAgeMonths),
            "L3_SUBMISSION_INCOMPLETE"
        );
        if (draft.Source == "VYGO")
        {
            var order = await OrderEvidence(app, draft, ct);
            Require(draft.TradeDate == DateOnly.FromDateTime(order.CompletedAt.UtcDateTime), "L3_ORDER_CHANGED", 409);
        }
        else
            Require(draft.OrderId is null, "L3_ORDER_INVALID");
        var first = await Evidence(
            app,
            draft.TradeType == "Export" ? draft.BillOfLadingId : draft.AgreementId,
            draft.TradeType == "Export" ? "BillOfLading" : "Agreement",
            app.OwnerId,
            ct
        );
        var second = await Evidence(
            app,
            draft.TradeType == "Export" ? draft.CertificateOfOriginId : draft.DeliveryProofId,
            draft.TradeType == "Export" ? "CertificateOfOrigin" : "DeliveryProof",
            app.OwnerId,
            ct
        );
        Require(first.Sha256 != second.Sha256, "L3_DISTINCT_DOCUMENTS_REQUIRED");
    }

    private async Task<L3Draft> WithOrderTradeDate(L3Application app, L3Draft draft, CancellationToken ct)
    {
        if (draft.Source != "VYGO")
            return draft;
        var completedAt = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Where(x =>
                x.Id == draft.OrderId
                && x.OrganizationId == app.OwnerId
                && x.SellerProfileId == app.SellerProfileId
                && x.Kind == "Order"
            )
            .Select(x => x.CompletedAt)
            .SingleOrDefaultAsync(ct);
        return draft with { TradeDate = completedAt is { } date ? DateOnly.FromDateTime(date.UtcDateTime) : null };
    }
}
