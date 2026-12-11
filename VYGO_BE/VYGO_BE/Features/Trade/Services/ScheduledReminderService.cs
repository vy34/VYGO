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
    private sealed record ReminderRecipient(string? Email, bool Confirmed);

    private DbSet<ScheduledReminder> Reminders => db.Set<ScheduledReminder>();

    private Task<ReminderRecipient?> RecipientAsync(Guid user, CancellationToken ct) =>
        db
            .Users.Where(x => x.Id == user && !x.BusinessSuspended)
            .Select(x => new ReminderRecipient(x.Email, x.EmailConfirmed))
            .SingleOrDefaultAsync(ct);

    public async Task QueueTradeDeadlinesAsync(DateTimeOffset now, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockAsync("VYGO:TradeDeadlineReminders", "Transaction", ct);
        var candidates = await deadlines.FindAsync(now, ct);
        foreach (var batch in candidates.Chunk(200))
        {
            var keys = batch.Select(x => x.Key).ToArray();
            var existing = await Reminders
                .Where(x => keys.Contains(x.AutomaticKey!))
                .ToDictionaryAsync(x => x.AutomaticKey!, ct);
            var users = batch.Select(x => x.UserId).Distinct().ToArray();
            var recipients = (
                await db
                    .Users.Where(x => users.Contains(x.Id) && x.Email != null && x.Email != "" && !x.BusinessSuspended)
                    .Select(x => x.Id)
                    .ToArrayAsync(ct)
            ).ToHashSet();
            foreach (var candidate in batch.DistinctBy(x => x.Key).Where(x => recipients.Contains(x.UserId)))
            {
                if (existing.TryGetValue(candidate.Key, out var queued))
                {
                    if (queued.Status is ("Cancelled" or "Failed") && queued.FirstAttemptAt == null)
                    {
                        queued.Status = "Scheduled";
                        queued.NextAttemptAt = now;
                        queued.Title = candidate.Title;
                        queued.Note = candidate.Note;
                    }
                }
                else
                {
                    Reminders.Add(
                        new()
                        {
                            UserId = candidate.UserId,
                            ReferenceId = candidate.ReferenceId,
                            AutomaticKey = candidate.Key,
                            Kind = candidate.Kind,
                            Title = candidate.Title,
                            Note = candidate.Note,
                            RemindAt = now,
                            NextAttemptAt = now,
                        }
                    );
                }
            }
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
    }

    public async Task DeliverDueAsync(IScheduledReminderSender sender, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var due = await Reminders
            .AsNoTracking()
            .Where(x =>
                x.AutomaticKey != null && (x.Status == "Scheduled" || x.Status == "Retrying") && x.NextAttemptAt <= now
            )
            .OrderBy(x => x.NextAttemptAt)
            .ThenBy(x => x.Id)
            .Select(x => x.Id)
            .Take(100)
            .ToArrayAsync(ct);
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
        ScheduledReminder row,
        IScheduledReminderSender sender,
        DateTimeOffset now,
        CancellationToken ct
    )
    {
        if (row.AutomaticKey == null || row.Status is not ("Scheduled" or "Retrying") || row.NextAttemptAt > now)
            return;
        var recipient = await RecipientAsync(row.UserId, ct);
        var email = recipient?.Email;
        var confirmed = recipient?.Confirmed == true;
        if (row.FirstAttemptAt is { } first && now - first >= TimeSpan.FromHours(23))
            row.Status = "Unknown";
        else if (!await deadlines.IsCurrentAsync(row, now, ct))
            row.Status = "Cancelled";
        else if (string.IsNullOrWhiteSpace(email) || row.Recipient != null && row.Recipient != email)
            row.Status = "Failed";
        else
        {
            row.FirstAttemptAt ??= now;
            row.NextAttemptAt = now.AddMinutes(15);
            row.Recipient ??= email;
            row.PayloadJson ??= Render(row, email, confirmed);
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

    private string Render(ScheduledReminder row, string email, bool confirmed)
    {
        // An unverified sign-in address receives the reminder with details behind sign-in.
        var summaryOnly = !confirmed;
        var dueToday = row.AutomaticKey?.EndsWith(":Due", StringComparison.Ordinal) == true;
        var title = summaryOnly
            ? row.Kind switch
            {
                "Rfq" => "Sắp đến hạn gửi báo giá / Quotation due soon",
                "Shipment" when dueToday => "Đến hạn bàn giao hôm nay / Shipment due today",
                "Shipment" => "Sắp đến hạn bàn giao / Shipment due soon",
                "Receipt" when dueToday => "Đến hạn nhận hàng hôm nay / Receipt due today",
                _ => "Sắp đến hạn nhận hàng / Receipt due soon",
            }
            : row.Title;
        var text = summaryOnly
            ? $"VYGO · {title}\nĐăng nhập VYGO để xem chi tiết. / Sign in to VYGO for details."
            : $"VYGO · {title}\n{row.Note}";
        var site = configuration["AccountEmail:WebsiteUrl"]?.TrimEnd('/');
        if (
            row.ReferenceId is { } id
            && Uri.TryCreate(site, UriKind.Absolute, out var origin)
            && (origin.Scheme == "https" || origin.Scheme == "http" && origin.IsLoopback)
            && origin.Query.Length == 0
            && origin.Fragment.Length == 0
            && origin.UserInfo.Length == 0
        )
        {
            var path = row.Kind switch
            {
                "Rfq" when summaryOnly => "rfqs",
                "Rfq" => $"rfqs/{id}",
                "Shipment" when summaryOnly => "seller/sales",
                "Shipment" => $"seller/sales/{id}",
                _ when summaryOnly => "buyer/sales",
                _ => $"buyer/sales/{id}",
            };
            text += $"\n\n{site}/{path}";
        }
        return JsonSerializer.Serialize(
            new
            {
                from = ScheduledReminderSender.From(configuration),
                to = new[] { email },
                subject = $"VYGO · {OneLine(title)}",
                text,
            }
        );
    }

    private static string OneLine(string value) => value.Replace('\r', ' ').Replace('\n', ' ').Trim();

    private static string Resource(Guid id) => $"VYGO:ScheduledReminder:{id:N}";

    private Task<int> LockAsync(string resource, string owner, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"DECLARE @r int; EXEC @r=sp_getapplock @Resource={resource}, @LockMode='Exclusive', @LockOwner={owner}, @LockTimeout=10000; IF @r < 0 THROW 51001, 'Reminder busy', 1;",
            ct
        );
}
