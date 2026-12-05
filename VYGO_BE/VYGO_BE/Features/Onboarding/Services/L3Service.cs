using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class L3Service(
    VygoDbContext db,
    IConfiguration config,
    TimeProvider clock,
    IOnboardingService onboarding,
    L3SecurityService security,
    IL3EvidenceStore store,
    IL3EvidenceScanner scanner,
    IHostEnvironment environment
)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly string[] Active =
    [
        "Draft",
        "Submitted",
        "UnderReview",
        "ReadyForApproval",
        "ChangesRequested",
    ];
    private DateTimeOffset Now => clock.GetUtcNow();
    private DateOnly Today => DateOnly.FromDateTime(Now.UtcDateTime);
    private bool Enabled => config.GetValue("L3:Enabled", true);
    private bool PolicyApproved => config.GetValue("L3:PolicyApproved", false);
    private bool ScanRequired => config.GetValue("L3:ScanRequired", true);
    private bool StorageReady =>
        store.ProductionReady
        || (
            store is LocalL3EvidenceStore
            && environment.IsDevelopment()
            && config.GetValue("L3:AllowLocalIssuance", false)
        );
    private bool Ready => Enabled && PolicyApproved && StorageReady && (!ScanRequired || scanner.Configured);

    private bool EvidenceUsable(string state) => state == "Clean" || (!ScanRequired && state == "Pending");

    private string DisplayScanState(string state) => !ScanRequired && state == "Pending" ? "Skipped" : state;

    private L3Policy Policy =>
        new(
            (config["L3:PolicyVersion"] ?? "vygo-l3") + ":scoped-v2",
            Math.Clamp(config.GetValue("L3:TradeAgeMonths", 24), 1, 120),
            Math.Clamp(config.GetValue("L3:ReferenceAgeDays", 90), 1, 365),
            Math.Clamp(config.GetValue("L3:GrantMonths", 12), 1, 12)
        );

    private static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Json);

    private static T Read<T>(string value) => JsonSerializer.Deserialize<T>(value, Json)!;

    private static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes));

    private static void Require(bool condition, string code, int status = 400)
    {
        if (!condition)
            throw new OnboardingException(code, status);
    }

    private void Event(L3Application app, Guid actor, string action, string details = "") =>
        db.Add(
            new L3Event
            {
                ApplicationId = app.Id,
                ActorId = actor,
                Action = action,
                Details = details,
                CreatedAt = Now,
            }
        );

    private async Task<SellerProfile> Profile(Guid actor, CancellationToken ct) =>
        await db.SellerProfiles.SingleOrDefaultAsync(x => x.OwnerUserId == actor, ct)
        ?? throw new OnboardingException("L3_SELLER_PROFILE_REQUIRED", 409);

    private IQueryable<VerificationCase> Valid(Guid owner) =>
        db.VerificationCases.Where(x =>
            x.OwnerId == owner && x.Status == "Approved" && (x.ValidUntil == null || x.ValidUntil > Now)
        );

    private async Task<(VerificationCase Basic, VerificationCase Certificate)> Bases(Guid owner, CancellationToken ct)
    {
        var cases = await Valid(owner)
            .Where(x => x.RequestedLevel == 1 || x.RequestedLevel == 2)
            .OrderByDescending(x => x.CreatedAt)
            .ToListAsync(ct);
        foreach (var cert in cases.Where(x => x.RequestedLevel == 2))
        {
            var basic = cases.FirstOrDefault(x =>
                x.RequestedLevel == 1 && SameIdentity(x.SnapshotJson, cert.SnapshotJson)
            );
            if (basic is not null)
                return (basic, cert);
        }
        throw new OnboardingException("L3_VALID_L1_L2_REQUIRED", 409);
    }

    private static bool SameIdentity(string left, string right)
    {
        var l = JsonNode.Parse(left);
        var r = JsonNode.Parse(right);
        return l?["license"]?["id"]?.ToString() == r?["license"]?["id"]?.ToString()
            && new[] { "companyName", "taxId", "address", "businessType" }.All(k =>
                l?["company"]?[k]?.ToString() == r?["company"]?[k]?.ToString()
            );
    }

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
        return new(Enabled, PolicyApproved, Ready, blockers.ToArray(), Policy);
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

    public async Task<L3OrderPage> OrdersAsync(Guid actor, int page, CancellationToken ct)
    {
        Require(await security.IsSellerAsync(actor, ct), "L3_PERMISSION_REQUIRED", 403);
        Require(page is >= 1 and <= 10000, "L3_FILTER_INVALID");
        var q = db.Set<SalesDocument>()
            .AsNoTracking()
            .Where(x => x.OrganizationId == actor && x.Kind == "Order" && x.CompletedAt != null);
        var count = await q.CountAsync(ct);
        var items = await q.OrderByDescending(x => x.CompletedAt)
            .ThenBy(x => x.Id)
            .Skip((page - 1) * 20)
            .Take(20)
            .Select(x => new L3OrderOption(x.Id, x.Number, x.BuyerName, x.Destination, x.CompletedAt!.Value))
            .ToArrayAsync(ct);
        return new(items, count, page, 20);
    }

    private async Task<L3OrderEvidence> OrderEvidence(L3Application app, L3Draft draft, CancellationToken ct)
    {
        var order = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Include(x => x.Lines)
            .Include(x => x.Holds)
            .SingleOrDefaultAsync(
                x =>
                    x.Id == draft.OrderId
                    && x.OrganizationId == app.OwnerId
                    && x.SellerProfileId == app.SellerProfileId
                    && x.Kind == "Order",
                ct
            );
        Require(
            order is not null
                && order.CompletedAt != null
                && order.BuyerId != app.OwnerId
                && order.State is not ("Cancelled" or "Declined"),
            "L3_ORDER_INVALID"
        );
        Require(
            order!.CompletedAt <= Now && order.CompletedAt >= Now.AddMonths(-Policy.TradeAgeMonths),
            "L3_ORDER_INVALID"
        );
        Require(
            !order!.Holds.Any(x => x.Active)
                && !await db.Set<SalesCase>().AnyAsync(x => x.OrderId == order.Id && x.State == "Open", ct),
            "L3_ORDER_ON_HOLD",
            409
        );
        Require(draft.TradeType == (order.Market == "Domestic" ? "Domestic" : "Export"), "L3_ORDER_INVALID");
        var deliveries = await db.Set<SalesDocument>()
            .CountAsync(
                x =>
                    x.Kind == "Delivery"
                    && x.SourceId == order.Id
                    && x.GoodsReceivedOn != null
                    && (x.State == "Confirmed" || x.State == "Closed"),
                ct
            );
        return new(
            order.Id,
            order.Number,
            order.BuyerName,
            order.Destination,
            order.Market,
            order.CompletedAt!.Value,
            order.Lines.OrderBy(x => x.Position).Select(x => x.Name).ToArray(),
            deliveries,
            false
        );
    }

    private async Task<L3Evidence> Evidence(L3Application app, Guid? id, string kind, Guid owner, CancellationToken ct)
    {
        var file = await db.Set<L3Evidence>()
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.Id == id && x.ApplicationId == app.Id && x.Kind == kind && x.OwnerId == owner,
                ct
            );
        Require(file is not null, "L3_EVIDENCE_REQUIRED");
        Require(EvidenceUsable(file!.ScanState), "L3_EVIDENCE_NOT_CLEAN", 409);
        Require(Hash(await store.ReadAsync(file.Id, ct)) == file.Sha256, "L3_FILE_INTEGRITY_FAILED", 409);
        return file;
    }

    public async Task<L3EvidenceResponse> UploadAsync(
        Guid actor,
        Guid session,
        Guid id,
        string kind,
        string name,
        byte[] bytes,
        CancellationToken ct
    )
    {
        var app =
            await db.Set<L3Application>().SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new OnboardingException("L3_NOT_FOUND", 404);
        if (kind == "ReferenceCheck")
        {
            await security.DemandAsync(actor, session, L3SecurityService.Reviewer, ct);
            Require(app.State == "UnderReview" && app.ReviewerId == actor, "L3_NOT_FOUND", 404);
        }
        else
            Require(
                await security.IsSellerAsync(actor, ct)
                    && app.OwnerId == actor
                    && app.State == "Draft"
                    && kind is "BillOfLading" or "CertificateOfOrigin" or "Agreement" or "DeliveryProof",
                "L3_NOT_FOUND",
                404
            );
        Require(bytes.Length is > 4 and <= 15 * 1024 * 1024, "L3_FILE_INVALID");
        var type =
            bytes.AsSpan().StartsWith("%PDF-"u8) ? "application/pdf"
            : bytes.AsSpan().StartsWith(new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a }) ? "image/png"
            : bytes.AsSpan().StartsWith(new byte[] { 0xff, 0xd8, 0xff }) ? "image/jpeg"
            : "";
        Require(type != "", "L3_FILE_INVALID");
        Require(await db.Set<L3Evidence>().CountAsync(x => x.ApplicationId == id, ct) < 30, "L3_FILE_LIMIT", 409);
        Require(await db.Set<L3Evidence>().CountAsync(x => x.OwnerId == actor, ct) < 300, "L3_FILE_LIMIT", 409);
        var cleanName = Path.GetFileName(name.Replace('\\', '/'));
        Require(cleanName.Length is > 0 and <= 255 && !cleanName.Any(char.IsControl), "L3_FILE_INVALID");
        var file = new L3Evidence
        {
            ApplicationId = id,
            OwnerId = actor,
            Kind = kind,
            Name = cleanName,
            ContentType = type,
            Size = bytes.Length,
            Sha256 = Hash(bytes),
            CreatedAt = Now,
            ScanState = ScanRequired ? await scanner.ScanAsync(bytes, ct) : "Pending",
        };
        await store.PutAsync(file.Id, bytes, ct);
        // Scan/storage I/O is outside the transaction. Recheck under the same lock
        // as submission, so a late upload cannot modify an already submitted case.
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlRawAsync(
            "DECLARE @r int; EXEC @r=sp_getapplock @Resource=N'VYGO:L3Workflow', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r<0 THROW 51001, 'Verification busy', 1;",
            ct
        );
        await db.Entry(app).ReloadAsync(ct);
        if (kind == "ReferenceCheck")
            await security.DemandAsync(actor, session, L3SecurityService.Reviewer, ct);
        else
            Require(await security.IsSellerAsync(actor, ct), "L3_PERMISSION_REQUIRED", 403);
        Require(
            kind == "ReferenceCheck"
                ? app.State == "UnderReview" && app.ReviewerId == actor
                : app.State == "Draft" && app.OwnerId == actor,
            "L3_STATE_INVALID",
            409
        );
        Require(await db.Set<L3Evidence>().CountAsync(x => x.ApplicationId == id, ct) < 30, "L3_FILE_LIMIT", 409);
        Require(await db.Set<L3Evidence>().CountAsync(x => x.OwnerId == actor, ct) < 300, "L3_FILE_LIMIT", 409);
        db.Add(file);
        Event(app, actor, "Upload");
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(file.Id, file.Kind, file.Name, file.ContentType, file.Size, DisplayScanState(file.ScanState));
    }

    public async Task<PrivateFile> FileAsync(Guid actor, Guid session, Guid id, CancellationToken ct)
    {
        var file =
            await db.Set<L3Evidence>().AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new OnboardingException("L3_NOT_FOUND", 404);
        var app = await db.Set<L3Application>().SingleAsync(x => x.Id == file.ApplicationId, ct);
        if (!await CanRead(app, actor, session, ct) || (actor == app.OwnerId && file.Kind == "ReferenceCheck"))
        {
            Event(app, actor, "DownloadDenied", file.Id + " " + System.Diagnostics.Activity.Current?.Id);
            await db.SaveChangesAsync(ct);
            throw new OnboardingException("L3_NOT_FOUND", 404);
        }
        Require(EvidenceUsable(file.ScanState), "L3_EVIDENCE_NOT_CLEAN", 409);
        var bytes = await store.ReadAsync(id, ct);
        Require(Hash(bytes) == file.Sha256, "L3_FILE_INTEGRITY_FAILED", 409);
        Event(app, actor, "Download", file.Id + " " + System.Diagnostics.Activity.Current?.Id);
        await db.SaveChangesAsync(ct);
        return new(bytes, file.Name, file.ContentType);
    }

    public async Task<L3EvidenceResponse> RescanAsync(Guid actor, Guid session, Guid id, CancellationToken ct)
    {
        Require(ScanRequired, "L3_SCAN_DISABLED", 409);
        var file =
            await db.Set<L3Evidence>().SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new OnboardingException("L3_NOT_FOUND", 404);
        var app = await db.Set<L3Application>().SingleAsync(x => x.Id == file.ApplicationId, ct);
        Require(
            file.OwnerId == actor && (app.State == "Draft" || app.State == "UnderReview" && app.ReviewerId == actor),
            "L3_NOT_FOUND",
            404
        );
        if (actor != app.OwnerId)
            await security.DemandAsync(actor, session, L3SecurityService.Reviewer, ct);
        else
            Require(await security.IsSellerAsync(actor, ct), "L3_PERMISSION_REQUIRED", 403);
        Require(file.ScanState == "Pending", "L3_SCAN_STATE_INVALID", 409);
        var bytes = await store.ReadAsync(id, ct);
        Require(Hash(bytes) == file.Sha256, "L3_FILE_INTEGRITY_FAILED", 409);
        var result = await scanner.ScanAsync(bytes, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlRawAsync(
            "DECLARE @r int; EXEC @r=sp_getapplock @Resource=N'VYGO:L3Workflow', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r<0 THROW 51001, 'Verification busy', 1;",
            ct
        );
        await db.Entry(file).ReloadAsync(ct);
        await db.Entry(app).ReloadAsync(ct);
        Require(
            file.ScanState == "Pending"
                && (
                    app.State == "Draft" && app.OwnerId == actor
                    || app.State == "UnderReview" && app.ReviewerId == actor
                ),
            "L3_SCAN_STATE_INVALID",
            409
        );
        if (actor != app.OwnerId)
            await security.DemandAsync(actor, session, L3SecurityService.Reviewer, ct);
        else
            Require(await security.IsSellerAsync(actor, ct), "L3_PERMISSION_REQUIRED", 403);
        file.ScanState = result;
        Event(app, actor, "Rescan");
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(file.Id, file.Kind, file.Name, file.ContentType, file.Size, file.ScanState);
    }

    private async Task Reproject(Guid owner, CancellationToken ct)
    {
        var profile = await Profile(owner, ct);
        var grant = await Valid(owner)
            .OrderByDescending(x => x.RequestedLevel)
            .ThenByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync(ct);
        profile.TrustLevel = grant?.RequestedLevel ?? 0;
        profile.VerifiedAt = grant?.CreatedAt;
        profile.VerificationValidUntil = grant?.ValidUntil;
        profile.VerificationScope =
            grant?.RequestedLevel == 3 ? JsonNode.Parse(grant.SnapshotJson)?["l3Scope"]?.ToString() : null;
        if (grant?.RequestedLevel == 2)
            profile.VerificationScope = string.Join(
                "; ",
                CertificateVerificationPolicy
                    .History(grant)
                    .GroupBy(x => x.CertificateId)
                    .Select(x => x.Last())
                    .Where(x => x.Outcome == "Verified")
                    .Select(x => x.Scope)
            );
        profile.UpdatedAt = Now;
    }
}
