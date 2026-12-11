using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Calendar;

public sealed class CalendarReminderWorker(
    IServiceScopeFactory scopes,
    TimeProvider clock,
    ILogger<CalendarReminderWorker> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), clock);
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                await DeliverDueAsync(
                    scope.ServiceProvider.GetRequiredService<VygoDbContext>(),
                    clock.GetUtcNow(),
                    stoppingToken
                );
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception error)
            {
                logger.LogError(error, "Could not deliver calendar reminders.");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    public static async Task DeliverDueAsync(VygoDbContext db, DateTimeOffset now, CancellationToken ct)
    {
        var due = await db.Set<PersonalCalendarEvent>()
            .Where(x => x.NextReminderAt <= now && x.NextReminderOn != null)
            .OrderBy(x => x.NextReminderAt)
            .ThenBy(x => x.Id)
            .Take(200)
            .ToArrayAsync(ct);
        foreach (var item in due)
        {
            var on = item.NextReminderOn!.Value;
            // Save the notification and advance the recurrence together. The row version arbitrates concurrent workers.
            var notice = new MarketplaceNotice
            {
                UserId = item.OwnerId,
                CalendarEventId = item.Id,
                CalendarOn = on,
                CalendarStartsAt = item.AllDay
                    ? null
                    : CalendarRecurrence.Instant(
                        on.ToDateTime(TimeOnly.FromDateTime(item.StartLocal)),
                        CalendarRecurrence.Zone(item.TimeZoneId)
                    ),
                Title = item.Title,
                CreatedAt = now,
            };
            db.Add(notice);
            item.LastReminderOn = on;
            CalendarRecurrence.SetNextReminder(item, now.AddTicks(1));
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                db.Entry(notice).State = EntityState.Detached;
                db.Entry(item).State = EntityState.Detached;
            }
        }
    }
}
