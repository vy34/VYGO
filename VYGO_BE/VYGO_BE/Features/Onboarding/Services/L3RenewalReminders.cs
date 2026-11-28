using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class L3Service
{
    public async Task<int> SendRenewalRemindersAsync(CancellationToken ct, Guid? owner = null)
    {
        var now = Now;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Share the workflow lock so renewal/revocation cannot race a reminder.
        await db.Database.ExecuteSqlRawAsync(
            "DECLARE @r int; EXEC @r=sp_getapplock @Resource=N'VYGO:L3Workflow', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r<0 THROW 51001, 'Verification busy', 1;",
            ct
        );
        var due = await (
            from a in db.Set<L3Application>()
            join g in db.VerificationCases on a.GrantCaseId equals g.Id
            where
                a.State == "Approved"
                && g.Status == "Approved"
                && a.ValidUntil > now
                && a.ValidUntil <= now.AddDays(60)
                && (owner == null || a.OwnerId == owner)
            select a
        ).ToListAsync(ct);
        var count = 0;
        foreach (var app in due)
        {
            var stage = app.ValidUntil <= now.AddDays(30) ? "RenewalReminder30" : "RenewalReminder60";
            if (await db.Set<L3Event>().AnyAsync(e => e.ApplicationId == app.Id && e.Action == stage, ct))
                continue;
            using var snapshot = JsonDocument.Parse(app.SnapshotJson);
            var category = L3ScopePolicy.Text(snapshot.RootElement, "category");
            var country = L3ScopePolicy.Text(snapshot.RootElement, "country");
            db.Add(
                new MarketplaceNotice
                {
                    UserId = app.OwnerId,
                    CreatedAt = now,
                    Title =
                        $"L3 · Gia hạn phạm vi / Renew scope · {category} · {country} · {app.ValidUntil:dd/MM/yyyy}",
                }
            );
            Event(app, Guid.Empty, stage);
            count++;
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return count;
    }
}
