namespace VYGO.Api.Features.Calendar;

internal static class CalendarRecurrence
{
    internal static TimeZoneInfo Zone(string timeZoneId)
    {
        if (string.IsNullOrWhiteSpace(timeZoneId) || !TimeZoneInfo.TryFindSystemTimeZoneById(timeZoneId, out var zone))
            throw new CalendarException("CALENDAR_TIME_ZONE", 400);
        return zone;
    }

    internal static DateTimeOffset Instant(DateTime local, TimeZoneInfo zone)
    {
        // Preserve the wall-clock minute across a spring-forward gap. Ambiguous times use standard time.
        if (zone.IsInvalidTime(local))
            local += zone.GetUtcOffset(local.AddDays(2)) - zone.GetUtcOffset(local.AddDays(-2));
        return new(TimeZoneInfo.ConvertTimeToUtc(local, zone), TimeSpan.Zero);
    }

    internal static CalendarPersonalOccurrence Occurrence(PersonalCalendarEvent item, DateTime start, TimeZoneInfo zone)
    {
        var end = start + (item.EndLocal - item.StartLocal);
        var startsAt = Instant(start, zone);
        var endsAt = Instant(end, zone);
        if (endsAt <= startsAt)
            endsAt = startsAt + (item.EndLocal - item.StartLocal);
        return new(
            item.Id,
            item.Version,
            DateOnly.FromDateTime(start),
            start,
            end,
            startsAt,
            endsAt,
            item.StartLocal,
            item.EndLocal,
            item.TimeZoneId,
            item.AllDay,
            item.Title,
            item.Description,
            item.Location,
            item.Color,
            item.Repeat,
            item.ReminderMinutes
        );
    }

    internal static IEnumerable<DateTime> Starts(PersonalCalendarEvent item, DateOnly from)
    {
        var first = DateOnly.FromDateTime(item.StartLocal);
        if (item.Repeat == "None")
        {
            if (first >= from)
                yield return item.StartLocal;
            yield break;
        }

        // Start at the requested period even for series created years earlier.
        var index = Math.Max(0, Position(item, from));
        var time = TimeOnly.FromDateTime(item.StartLocal);
        var last = DateOnly.FromDateTime(DateTime.MaxValue - (item.EndLocal - item.StartLocal)).AddDays(-2);
        for (; ; index++)
        {
            DateOnly date;
            if (item.Repeat is "Daily" or "Weekly")
            {
                var dayNumber = first.DayNumber + index * (item.Repeat == "Weekly" ? 7 : 1);
                if (dayNumber > last.DayNumber)
                    yield break;
                date = DateOnly.FromDayNumber(dayNumber);
            }
            else
            {
                var months = first.Month - 1 + index * (item.Repeat == "Yearly" ? 12 : 1);
                var year = first.Year + months / 12;
                var month = months % 12 + 1;
                if (year > last.Year || year == last.Year && month > last.Month)
                    yield break;
                // A monthly event on the 31st and a yearly event on Feb 29 skip invalid dates.
                if (first.Day > DateTime.DaysInMonth(year, month))
                    continue;
                date = new(year, month, first.Day);
            }
            if (date > last)
                yield break;
            if (date >= from)
                yield return date.ToDateTime(time);
        }
    }

    // Count periods from the series start so moving a series preserves its completed occurrences.
    internal static int Position(PersonalCalendarEvent item, DateOnly on)
    {
        var first = DateOnly.FromDateTime(item.StartLocal);
        var days = on.DayNumber - first.DayNumber;
        return item.Repeat switch
        {
            "None" => 0,
            "Daily" => days,
            "Weekly" => days / 7,
            "Monthly" => (on.Year - first.Year) * 12 + on.Month - first.Month,
            "Yearly" => on.Year - first.Year,
            _ => throw new InvalidOperationException("Invalid calendar recurrence."),
        };
    }

    internal static IEnumerable<CalendarPersonalOccurrence> InRange(PersonalCalendarEvent item, CalendarRange range)
    {
        var zone = Zone(item.TimeZoneId);
        var localFrom = item.AllDay
            ? range.From
            : DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(range.StartsAt, zone).DateTime);
        var localTo = item.AllDay
            ? range.To
            : DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(range.EndsAt, zone).DateTime);
        var durationDays = (int)Math.Ceiling((item.EndLocal - item.StartLocal).TotalDays);
        var lookback = DateOnly.FromDayNumber(Math.Max(0, localFrom.DayNumber - durationDays - 1));
        foreach (var start in Starts(item, lookback))
        {
            var on = DateOnly.FromDateTime(start);
            if (on > localTo)
                yield break;
            var occurrence = Occurrence(item, start, zone);
            if (
                item.AllDay
                    ? on < range.To && DateOnly.FromDateTime(occurrence.EndLocal) > range.From
                    : occurrence.StartsAt < range.EndsAt && occurrence.EndsAt > range.StartsAt
            )
                yield return occurrence;
        }
    }

    internal static void SetNextReminder(PersonalCalendarEvent item, DateTimeOffset from)
    {
        item.NextReminderAt = null;
        item.NextReminderOn = null;
        if (item.ReminderMinutes is not int minutes)
            return;

        var zone = Zone(item.TimeZoneId);
        var local = TimeZoneInfo.ConvertTime(from.AddMinutes(minutes), zone);
        var searchFrom = DateOnly.FromDateTime(local.DateTime).AddDays(-1);
        foreach (var start in Starts(item, searchFrom))
        {
            var on = DateOnly.FromDateTime(start);
            if (on <= item.LastReminderOn)
                continue;
            var due = Instant(start, zone).AddMinutes(-minutes);
            if (due < from)
                continue;
            item.NextReminderAt = due;
            item.NextReminderOn = on;
            return;
        }
    }
}
