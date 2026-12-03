namespace VYGO.Api.Features.Trade.Models;

public sealed class ScheduledReminder
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public Guid? ReferenceId { get; set; }
    public string? AutomaticKey { get; set; }
    public string Kind { get; set; } = "Personal";
    public string Title { get; set; } = "";
    public string Note { get; set; } = "";
    public string Status { get; set; } = "Scheduled";
    public DateTimeOffset RemindAt { get; set; }
    public DateTimeOffset NextAttemptAt { get; set; }
    public DateTimeOffset? FirstAttemptAt { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public string? PayloadJson { get; set; }
    public string? Recipient { get; set; }
}
