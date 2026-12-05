namespace VYGO.Api.Features.Calendar;

public sealed class PersonalCalendarEvent
{
    public Guid Id { get; set; }
    public Guid OwnerId { get; set; }
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public string Location { get; set; } = "";
    public string Color { get; set; } = "";
    public DateTime StartLocal { get; set; }
    public DateTime EndLocal { get; set; }
    public string TimeZoneId { get; set; } = "";
    public bool AllDay { get; set; }
    public string Repeat { get; set; } = "None";
    public int? ReminderMinutes { get; set; }
    public DateTimeOffset? NextReminderAt { get; set; }
    public DateOnly? NextReminderOn { get; set; }
    public DateOnly? LastReminderOn { get; set; }
    public Guid Version { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
