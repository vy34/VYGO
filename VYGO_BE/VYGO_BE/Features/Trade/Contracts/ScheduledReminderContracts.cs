using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed class SaveScheduledReminder
{
    [Required, StringLength(120)]
    public string Title { get; init; } = "";

    [StringLength(1000)]
    public string? Note { get; init; }

    public DateTimeOffset RemindAt { get; init; }
}

public sealed record ScheduledReminderResponse(
    Guid Id,
    string Title,
    string Note,
    DateTimeOffset RemindAt,
    string Status
);

public enum ReminderDeliveryResult
{
    Accepted,
    Retry,
    Failed,
}

public interface IScheduledReminderSender
{
    Task<ReminderDeliveryResult> SendAsync(Guid reminderId, string payloadJson, CancellationToken ct);
}
