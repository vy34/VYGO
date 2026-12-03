using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

public sealed class ScheduledReminderService(
    VygoDbContext db,
    TradeDeadlineReminders deadlines,
    TimeProvider clock,
    IConfiguration configuration,
    ILogger<ScheduledReminderService> logger
)
{
    private DbSet<ScheduledReminder> Reminders => db.Set<ScheduledReminder>();

    private IQueryable<ScheduledReminder> Personal(Guid user) =>
        Reminders.Where(x => x.UserId == user && x.AutomaticKey == null);

    private static ScheduledReminderResponse Map(ScheduledReminder row) =>
        new(row.Id, row.Title, row.Note, row.RemindAt, row.Status);

    public async Task<IReadOnlyList<ScheduledReminderResponse>> ListAsync(Guid user, CancellationToken ct)
    {
        var rows = Personal(user).AsNoTracking();
        var pending = await rows.Where(x => x.Status == "Scheduled" || x.Status == "Retrying")
            .OrderBy(x => x.RemindAt).ToArrayAsync(ct);
        var history = await rows.Where(x => x.Status != "Scheduled" && x.Status != "Retrying")
            .OrderByDescending(x => x.RemindAt).Take(30).ToArrayAsync(ct);
        return pending.Concat(history).Select(Map).ToArray();
    }

    public async Task<ScheduledReminderResponse> SaveAsync(
        Guid user, Guid? id, SaveScheduledReminder request, CancellationToken ct
    )
    {
        var title = OneLine(request.Title);
        if (title.Length == 0 || request.RemindAt <= clock.GetUtcNow())
            throw new TradeException("REMINDER_INVALID", 400);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        ScheduledReminder row;
        if (id is { } existing)
        {
            await LockAsync(Resource(existing), "Transaction", ct);
            row = await OwnedAsync(user, existing, ct);
            if (row.Status != "Scheduled" || row.FirstAttemptAt != null)
                throw new TradeException("REMINDER_LOCKED", 409);
        }
        else
        {
            row = new() { UserId = user };
            Reminders.Add(row);
        }
        if (string.IsNullOrWhiteSpace(await RecipientEmailAsync(user, requireConfirmed: false, ct)))
            throw new TradeException("REMINDER_EMAIL_REQUIRED", 409);

        row.Title = title;
        row.Note = request.Note?.Trim() ?? "";
        row.RemindAt = request.RemindAt.ToUniversalTime();
        row.NextAttemptAt = row.RemindAt;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Map(row);
    }

    public async Task<ScheduledReminderResponse> CancelAsync(Guid user, Guid id, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockAsync(Resource(id), "Transaction", ct);
        var row = await OwnedAsync(user, id, ct);
        if (row.Status is not ("Scheduled" or "Retrying" or "Cancelled"))
            throw new TradeException("REMINDER_LOCKED", 409);
        row.Status = "Cancelled";
        row.PayloadJson = null;
        row.Recipient = null;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Map(row);
    }

    private async Task<ScheduledReminder> OwnedAsync(Guid user, Guid id, CancellationToken ct) =>
        await Personal(user).SingleOrDefaultAsync(x => x.Id == id, ct)
        ?? throw new TradeException("REMINDER_NOT_FOUND", 404);

    private Task<string?> RecipientEmailAsync(Guid user, bool requireConfirmed, CancellationToken ct) =>
        db.Users.Where(x => x.Id == user && !x.BusinessSuspended && (!requireConfirmed || x.EmailConfirmed))
            .Select(x => x.Email).SingleOrDefaultAsync(ct);

    public async Task QueueTradeDeadlinesAsync(DateTimeOffset now, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockAsync("VYGO:TradeDeadlineReminders", "Transaction", ct);
        var candidates = await deadlines.FindAsync(now, ct);
        foreach (var batch in candidates.Chunk(200))
        {
            var keys = batch.Select(x => x.Key).ToArray();
            var existing = await Reminders.Where(x => keys.Contains(x.AutomaticKey!))
                .ToDictionaryAsync(x => x.AutomaticKey!, ct);
            var users = batch.Select(x => x.UserId).Distinct().ToArray();
            var confirmed = (await db.Users
                .Where(x => users.Contains(x.Id) && x.EmailConfirmed && x.Email != null && !x.BusinessSuspended)
                .Select(x => x.Id).ToArrayAsync(ct)).ToHashSet();
            foreach (var candidate in batch.DistinctBy(x => x.Key).Where(x => confirmed.Contains(x.UserId)))
            {
                if (existing.TryGetValue(candidate.Key, out var queued))
                {
                    if (queued.Status == "Cancelled" && queued.FirstAttemptAt == null)
                    {
                        queued.Status = "Scheduled";
                        queued.NextAttemptAt = now;
                        queued.Title = candidate.Title;
                        queued.Note = candidate.Note;
                    }
                }
                else
                {
                    Reminders.Add(new()
                    {
                        UserId = candidate.UserId,
                        ReferenceId = candidate.ReferenceId,
                        AutomaticKey = candidate.Key,
                        Kind = candidate.Kind,
                        Title = candidate.Title,
                        Note = candidate.Note,
                        RemindAt = now,
                        NextAttemptAt = now,
                    });
                }
            }
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
    }

    public async Task DeliverDueAsync(IScheduledReminderSender sender, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var due = await Reminders.AsNoTracking()
            .Where(x => (x.Status == "Scheduled" || x.Status == "Retrying") && x.NextAttemptAt <= now)
            .OrderBy(x => x.NextAttemptAt).ThenBy(x => x.Id)
            .Select(x => x.Id).Take(100).ToArrayAsync(ct);
        foreach (var id in due)
        {
            db.ChangeTracker.Clear();
            var resource = Resource(id);
            var locked = false;
            await db.Database.OpenConnectionAsync(ct);
            try
            {
                await LockAsync(resource, "Session", ct);
                locked = true;
                var row = await Reminders.SingleAsync(x => x.Id == id, ct);
                await DeliverAsync(row, sender, clock.GetUtcNow(), ct);
            }
            finally
            {
                try
                {
                    if (locked)
                        await db.Database.ExecuteSqlInterpolatedAsync(
                            $"EXEC sp_releaseapplock @Resource={resource}, @LockOwner='Session';",
                            CancellationToken.None
                        );
                }
                finally
                {
                    await db.Database.CloseConnectionAsync();
                }
            }
        }
    }

    private async Task DeliverAsync(
        ScheduledReminder row, IScheduledReminderSender sender, DateTimeOffset now, CancellationToken ct
    )
    {
        if (row.Status is not ("Scheduled" or "Retrying") || row.NextAttemptAt > now)
            return;
        var email = await RecipientEmailAsync(row.UserId, requireConfirmed: row.AutomaticKey != null, ct);
        if (row.FirstAttemptAt is { } first && now - first >= TimeSpan.FromHours(23))
            row.Status = "Unknown";
        else if (row.AutomaticKey != null && !await deadlines.IsCurrentAsync(row, now, ct))
            row.Status = "Cancelled";
        else if (string.IsNullOrWhiteSpace(email) || row.Recipient != null && row.Recipient != email)
            row.Status = "Failed";
        else
        {
            row.FirstAttemptAt ??= now;
            row.NextAttemptAt = now.AddMinutes(15);
            row.Recipient ??= email;
            row.PayloadJson ??= Render(row, email);
            row.Status = "Retrying";
            // Commit the stable request before HTTP so a retry after a crash uses the same provider key and payload.
            await db.SaveChangesAsync(ct);
            try
            {
                switch (await sender.SendAsync(row.Id, row.PayloadJson, ct))
                {
                    case ReminderDeliveryResult.Accepted:
                        row.Status = "Sent";
                        row.SentAt = now;
                        break;
                    case ReminderDeliveryResult.Failed:
                        row.Status = "Failed";
                        break;
                }
            }
            catch (HttpRequestException)
            {
                logger.LogWarning("Reminder delivery connection failed for {ReminderId}", row.Id);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                logger.LogWarning("Reminder delivery timed out for {ReminderId}", row.Id);
            }
        }
        if (row.Status != "Retrying")
        {
            row.PayloadJson = null;
            row.Recipient = null;
        }
        await db.SaveChangesAsync(ct);
    }

    private string Render(ScheduledReminder row, string email)
    {
        var text = row.Kind == "Personal"
            ? $"Lịch nhắc của bạn / Your reminder\n{row.Title}\n{row.RemindAt.ToOffset(TimeSpan.FromHours(7)):dd/MM/yyyy HH:mm} (UTC+7)\n{row.Note}"
            : $"VYGO · {row.Title}\n{row.Note}";
        var site = configuration["AccountEmail:WebsiteUrl"]?.TrimEnd('/');
        if (row.ReferenceId is { } id && Uri.TryCreate(site, UriKind.Absolute, out var origin)
            && (origin.Scheme == "https" || origin.Scheme == "http" && origin.IsLoopback)
            && origin.Query.Length == 0 && origin.Fragment.Length == 0 && origin.UserInfo.Length == 0)
        {
            var path = row.Kind switch
            {
                "Rfq" => $"rfqs/{id}",
                "Shipment" => $"seller/sales/{id}",
                _ => $"buyer/sales/{id}",
            };
            text += $"\n\n{site}/{path}";
        }
        return JsonSerializer.Serialize(new
        {
            from = ScheduledReminderSender.From(configuration),
            to = new[] { email },
            subject = $"VYGO · {OneLine(row.Title)}",
            text,
        });
    }

    private static string OneLine(string value) => value.Replace('\r', ' ').Replace('\n', ' ').Trim();
    private static string Resource(Guid id) => $"VYGO:ScheduledReminder:{id:N}";

    private Task<int> LockAsync(string resource, string owner, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"DECLARE @r int; EXEC @r=sp_getapplock @Resource={resource}, @LockMode='Exclusive', @LockOwner={owner}, @LockTimeout=10000; IF @r < 0 THROW 51001, 'Reminder busy', 1;",
            ct
        );
}
