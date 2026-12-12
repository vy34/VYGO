using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class OnboardingService
{
    private static HashSet<string>? CertificateLibraryIds(JsonElement draft)
    {
        if (Obj(draft, "certificates").ValueKind != JsonValueKind.Array)
            return null;
        var ids = Items(draft, "certificates").Select(c => Text(c, "id")).ToArray();
        var library = ids.ToHashSet(StringComparer.Ordinal);
        return ids.All(id => id.Length is > 0 and <= 100) && library.Count == ids.Length ? library : null;
    }

    private void WithdrawRemovedCertificates(VerificationCase pending, HashSet<string> library)
    {
        var original = Items(Json(pending.SnapshotJson), "certificates");
        var remaining = original.Where(c => library.Contains(Text(c, "id"))).ToArray();
        if (remaining.Length == original.Length)
            return;

        // Keep the original submission and its review trail together. Any remaining certificates get their own snapshot.
        pending.Status = "Withdrawn";
        if (remaining.Length == 0)
            return;

        var snapshot = JsonNode.Parse(pending.SnapshotJson)!.AsObject();
        snapshot["certificates"] = JsonSerializer.SerializeToNode(remaining);
        db.VerificationCases.Add(
            new VerificationCase
            {
                OwnerId = pending.OwnerId,
                SellerProfileId = pending.SellerProfileId,
                RequestedLevel = pending.RequestedLevel,
                SnapshotJson = snapshot.ToJsonString(),
                PolicyVersion = pending.PolicyVersion,
                ValidUntil = CertificateValidity(remaining, pending.CreatedAt),
                CreatedAt = Now,
            }
        );
    }

    private IQueryable<VerificationCase> PendingCertificateCases() =>
        db.VerificationCases.Where(c => c.RequestedLevel == 2 && c.Status == "Submitted");

    private async Task<bool> RepairCertificateWithdrawalsAsync(VerificationCase[] listed, CancellationToken ct)
    {
        var pending = listed.Where(c => c.RequestedLevel == 2 && c.Status == "Submitted").ToArray();
        if (pending.Length == 0)
            return false;

        var owners = pending.Select(c => c.OwnerId).Distinct().ToArray();
        var drafts = await db
            .OnboardingRecords.AsNoTracking()
            .Where(r => r.Role == "Seller" && r.Completed && owners.Contains(r.OwnerId))
            .ToDictionaryAsync(r => r.OwnerId, r => CertificateLibraryIds(Json(r.DraftJson)), ct);

        // Repair withdrawals that were previously saved only to the seller's draft.
        var repairIds = pending
            .Where(c =>
                drafts.GetValueOrDefault(c.OwnerId) is { } library
                && Items(Json(c.SnapshotJson), "certificates").Any(cert => !library.Contains(Text(cert, "id")))
            )
            .Select(c => c.Id)
            .ToArray();
        if (repairIds.Length == 0)
            return false;

        var tracked = await PendingCertificateCases().Where(c => repairIds.Contains(c.Id)).ToListAsync(ct);
        foreach (var current in tracked)
            WithdrawRemovedCertificates(current, drafts[current.OwnerId]!);
        try
        {
            await Persist(ct);
        }
        catch (OnboardingException ex) when (ex.Status == 409)
        {
            db.ChangeTracker.Clear();
        }
        return true;
    }
}
