using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Calendar;

public sealed class SaveCalendarEvent
{
    public Guid Id { get; init; }
    public Guid Version { get; init; }

    [Required, StringLength(160)]
    public string Title { get; init; } = "";

    [StringLength(3000)]
    public string? Description { get; init; }

    [StringLength(300)]
    public string? Location { get; init; }

    [Required, RegularExpression("^#[0-9a-fA-F]{6}$")]
    public string Color { get; init; } = "";
    public DateTime StartLocal { get; init; }
    public DateTime EndLocal { get; init; }

    [Required, StringLength(100)]
    public string TimeZoneId { get; init; } = "";
    public bool AllDay { get; init; }

    [Required, RegularExpression("^(None|Daily|Weekly|Monthly|Yearly)$")]
    public string Repeat { get; init; } = "None";

    [Range(0, 40320)]
    public int? ReminderMinutes { get; init; }
}

public sealed record SetCalendarCompletion(DateOnly OccurrenceOn, Guid Version, bool Completed);

public sealed record CalendarSystemEvent(
    string Id,
    string Kind,
    string Number,
    string Subject,
    string Status,
    DateOnly? On,
    DateTimeOffset? At,
    string Source,
    Guid SourceId
);

public sealed record CalendarPersonalOccurrence(
    Guid Id,
    Guid Version,
    DateOnly OccurrenceOn,
    DateTime StartLocal,
    DateTime EndLocal,
    DateTimeOffset StartsAt,
    DateTimeOffset EndsAt,
    DateTime SeriesStartLocal,
    DateTime SeriesEndLocal,
    string TimeZoneId,
    bool AllDay,
    string Title,
    string Description,
    string Location,
    string Color,
    string Repeat,
    int? ReminderMinutes
)
{
    public bool Completed { get; init; }
}

public sealed record CalendarResponse(
    IReadOnlyList<CalendarSystemEvent> System,
    IReadOnlyList<CalendarPersonalOccurrence> Personal
);

internal readonly record struct CalendarRange(
    DateOnly From,
    DateOnly To,
    DateTimeOffset StartsAt,
    DateTimeOffset EndsAt
)
{
    public bool Contains(DateOnly? date) => date >= From && date < To;

    public bool Contains(DateTimeOffset? instant) => instant >= StartsAt && instant < EndsAt;
}
