namespace VYGO.Api.Features.Trade.Models;

public sealed class PaymentScheduleReminder
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrderId { get; set; }
    public int Revision { get; set; }
    public string InstallmentKey { get; set; } = "";
    public DateOnly DueOn { get; set; }
    public string Stage { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}
