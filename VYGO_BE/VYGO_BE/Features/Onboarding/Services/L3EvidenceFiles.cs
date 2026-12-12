using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class L3Service
{
    private async Task<L3Evidence> Evidence(
        L3Application app,
        Guid? id,
        string kind,
        Guid owner,
        CancellationToken ct,
        string? field = null
    )
    {
        var file = await db.Set<L3Evidence>()
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.Id == id && x.ApplicationId == app.Id && x.Kind == kind && x.OwnerId == owner,
                ct
            );
        Require(file is not null, "L3_EVIDENCE_REQUIRED", field: field);
        Require(EvidenceUsable(file!.ScanState), "L3_EVIDENCE_NOT_CLEAN", 409, field);
        Require(Hash(await store.ReadAsync(file.Id, ct)) == file.Sha256, "L3_FILE_INTEGRITY_FAILED", 409, field);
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
