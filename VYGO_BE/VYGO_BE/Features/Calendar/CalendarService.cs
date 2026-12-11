using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Calendar;

internal sealed class CalendarException(string code, int status) : Exception(code)
{
    public string Code => Message;
    public int Status => status;
}

public sealed class CalendarService(VygoDbContext db, SalesService sales, TimeProvider clock)
{
    private IQueryable<PersonalCalendarEvent> Owned(Guid owner) =>
        db.Set<PersonalCalendarEvent>().Where(x => x.OwnerId == owner);

    private DbSet<PersonalCalendarCompletion> Completions => db.Set<PersonalCalendarCompletion>();

    public async Task<CalendarResponse> ListAsync(
        Guid owner,
        string workspace,
        DateOnly from,
        DateOnly to,
        string timeZoneId,
        CancellationToken ct
    )
    {
        if (from.Year < 1900 || to.Year > 9998 || to.DayNumber - from.DayNumber is < 1 or > 93)
            throw new CalendarException("CALENDAR_RANGE", 400);
        var zone = CalendarRecurrence.Zone(timeZoneId);
        var range = new CalendarRange(
            from,
            to,
            CalendarRecurrence.Instant(from.ToDateTime(TimeOnly.MinValue), zone),
            CalendarRecurrence.Instant(to.ToDateTime(TimeOnly.MinValue), zone)
        );
        var lower = from.AddDays(-2).ToDateTime(TimeOnly.MinValue);
        var upper = to.AddDays(2).ToDateTime(TimeOnly.MinValue);
        var series = await Owned(owner)
            .AsNoTracking()
            .Where(x => x.StartLocal < upper && (x.Repeat != "None" || x.EndLocal > lower))
            .ToArrayAsync(ct);
        var system = new List<CalendarSystemEvent>();
        if (workspace is "buyer" or "seller")
        {
            await AddRfqsAsync(owner, workspace == "buyer", range, system, ct);
            await sales.AddCalendarEventsAsync(owner, workspace == "buyer", range, system, ct);
        }
        var occurrences = series
            .SelectMany(item =>
                CalendarRecurrence
                    .InRange(item, range)
                    .Select(occurrence =>
                        (Event: occurrence, Index: CalendarRecurrence.Position(item, occurrence.OccurrenceOn))
                    )
            )
            .ToArray();
        if (occurrences.Length == 0)
            return new(system.OrderBy(x => x.Id, StringComparer.Ordinal).ToArray(), []);

        var ids = occurrences.Select(x => x.Event.Id).Distinct().ToArray();
        var first = occurrences.Min(x => x.Index);
        var last = occurrences.Max(x => x.Index);
        var completed = (
            await Completions
                .AsNoTracking()
                .Where(x => ids.Contains(x.EventId) && x.OccurrenceIndex >= first && x.OccurrenceIndex <= last)
                .Select(x => new { x.EventId, x.OccurrenceIndex })
                .ToArrayAsync(ct)
        )
            .Select(x => (x.EventId, x.OccurrenceIndex))
            .ToHashSet();
        return new(
            system.OrderBy(x => x.Id, StringComparer.Ordinal).ToArray(),
            occurrences
                .Select(x => x.Event with { Completed = completed.Contains((x.Event.Id, x.Index)) })
                .OrderBy(x => x.StartsAt)
                .ThenBy(x => x.Id)
                .ToArray()
        );
    }

    private async Task AddRfqsAsync(
        Guid owner,
        bool buyer,
        CalendarRange range,
        List<CalendarSystemEvent> events,
        CancellationToken ct
    )
    {
        var rows = TradeService
            .VisibleRfqs(db, owner)
            .AsNoTracking()
            .Where(r =>
                (buyer ? r.BuyerId == owner : r.BuyerId != owner)
                && r.Kind == "Quotation"
                && r.Status != "Cancelled"
                && r.Status != "Draft"
                && r.TermsJson != ""
            )
            .Select(r => new
            {
                r.Id,
                r.Number,
                r.Subject,
                r.Status,
                r.TermsJson,
            });
        var now = clock.GetUtcNow();
        await foreach (var r in rows.AsAsyncEnumerable().WithCancellation(ct))
        {
            RfqTerms? terms;
            try
            {
                terms = PaymentScheduleCalculator.Read<RfqTerms>(r.TermsJson);
            }
            catch (JsonException)
            {
                continue;
            }
            if (range.Contains(terms?.ResponseDeadline))
            {
                var deadline = terms!.ResponseDeadline;
                var status = deadline <= now && r.Status is "Open" or "Submitted" ? "Overdue" : r.Status;
                events.Add(
                    new(
                        $"RfqResponse:{r.Id:N}",
                        "RfqResponse",
                        r.Number,
                        r.Subject,
                        status,
                        null,
                        deadline,
                        "Rfq",
                        r.Id
                    )
                );
            }
            if (range.Contains(terms?.NeededOn))
                events.Add(
                    new(
                        $"RfqNeeded:{r.Id:N}",
                        "RfqNeeded",
                        r.Number,
                        r.Subject,
                        r.Status,
                        terms!.NeededOn,
                        null,
                        "Rfq",
                        r.Id
                    )
                );
        }
    }

    public async Task<CalendarPersonalOccurrence> SaveAsync(
        Guid owner,
        Guid? id,
        SaveCalendarEvent request,
        CancellationToken ct
    )
    {
        if (
            request.Id == Guid.Empty
            || id.HasValue && id.Value != request.Id
            || string.IsNullOrWhiteSpace(request.Title)
            || request.StartLocal.Kind != DateTimeKind.Unspecified
            || request.EndLocal.Kind != DateTimeKind.Unspecified
            || request.StartLocal.Year < 1900
            || request.EndLocal.Year > 9998
            || request.EndLocal <= request.StartLocal
            || request.EndLocal - request.StartLocal > TimeSpan.FromDays(366)
            || request.AllDay
                && (request.StartLocal.TimeOfDay != TimeSpan.Zero || request.EndLocal.TimeOfDay != TimeSpan.Zero)
        )
            throw new CalendarException("CALENDAR_EVENT_INVALID", 400);
        var zone = CalendarRecurrence.Zone(request.TimeZoneId);
        var existing = await Owned(owner).SingleOrDefaultAsync(x => x.Id == request.Id, ct);
        if (id == null && existing != null)
            return await FirstOccurrenceAsync(existing, CalendarRecurrence.Zone(existing.TimeZoneId), ct);
        if (id != null && existing == null)
            throw new CalendarException("CALENDAR_NOT_FOUND", 404);
        if (existing != null && existing.Version != request.Version)
            throw new CalendarException("CALENDAR_CHANGED", 409);

        var item = existing ?? new PersonalCalendarEvent { Id = request.Id, OwnerId = owner };
        if (existing != null && item.Repeat != request.Repeat)
            Completions.RemoveRange(await Completions.Where(x => x.EventId == item.Id).ToArrayAsync(ct));
        if (item.StartLocal.Date != request.StartLocal.Date || item.Repeat != request.Repeat)
            item.LastReminderOn = null;
        item.Title = request.Title.Trim();
        item.Description = request.Description?.Trim() ?? "";
        item.Location = request.Location?.Trim() ?? "";
        item.Color = request.Color.ToLowerInvariant();
        item.StartLocal = request.StartLocal;
        item.EndLocal = request.EndLocal;
        item.TimeZoneId = request.TimeZoneId;
        item.AllDay = request.AllDay;
        item.Repeat = request.Repeat;
        item.ReminderMinutes = request.ReminderMinutes;
        item.Version = Guid.NewGuid();
        CalendarRecurrence.SetNextReminder(item, clock.GetUtcNow());
        if (existing == null)
            db.Add(item);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new CalendarException("CALENDAR_CHANGED", 409);
        }
        catch (DbUpdateException error)
            when (existing == null && error.InnerException is SqlException { Number: 2627 or 2601 })
        {
            var saved = await Owned(owner).AsNoTracking().SingleOrDefaultAsync(x => x.Id == request.Id, ct);
            if (saved != null)
                return await FirstOccurrenceAsync(saved, CalendarRecurrence.Zone(saved.TimeZoneId), ct);
            throw new CalendarException("CALENDAR_CHANGED", 409);
        }
        return await FirstOccurrenceAsync(item, zone, ct);
    }

    private async Task<CalendarPersonalOccurrence> FirstOccurrenceAsync(
        PersonalCalendarEvent item,
        TimeZoneInfo zone,
        CancellationToken ct
    ) =>
        CalendarRecurrence.Occurrence(item, item.StartLocal, zone) with
        {
            Completed = await Completions.AnyAsync(x => x.EventId == item.Id && x.OccurrenceIndex == 0, ct),
        };

    public async Task SetCompletionAsync(Guid owner, Guid id, SetCalendarCompletion request, CancellationToken ct)
    {
        var item =
            await Owned(owner).SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new CalendarException("CALENDAR_NOT_FOUND", 404);
        if (item.Version != request.Version)
            throw new CalendarException("CALENDAR_CHANGED", 409);
        var start = CalendarRecurrence.Starts(item, request.OccurrenceOn).FirstOrDefault();
        if (start == default || DateOnly.FromDateTime(start) != request.OccurrenceOn)
            throw new CalendarException("CALENDAR_NOT_FOUND", 404);
        var index = CalendarRecurrence.Position(item, request.OccurrenceOn);
        var completion = await Completions.SingleOrDefaultAsync(x => x.EventId == id && x.OccurrenceIndex == index, ct);
        if ((completion != null) == request.Completed)
            return;

        if (request.Completed)
            Completions.Add(new PersonalCalendarCompletion { EventId = id, OccurrenceIndex = index });
        else
            Completions.Remove(completion!);

        // Check the parent row version in the same transaction as the completion change.
        db.Entry(item).Property(x => x.Version).IsModified = true;
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new CalendarException("CALENDAR_CHANGED", 409);
        }
        catch (DbUpdateException error) when (error.InnerException is SqlException { Number: 547 or 2627 or 2601 })
        {
            throw new CalendarException("CALENDAR_CHANGED", 409);
        }
    }

    public async Task DeleteAsync(Guid owner, Guid id, Guid version, CancellationToken ct)
    {
        var deleted = await Owned(owner).Where(x => x.Id == id && x.Version == version).ExecuteDeleteAsync(ct);
        if (deleted == 0)
            throw await Owned(owner).AnyAsync(x => x.Id == id, ct)
                ? new CalendarException("CALENDAR_CHANGED", 409)
                : new CalendarException("CALENDAR_NOT_FOUND", 404);
    }
}
