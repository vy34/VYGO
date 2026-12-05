namespace VYGO.Api.Features.Trade.Contracts;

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
