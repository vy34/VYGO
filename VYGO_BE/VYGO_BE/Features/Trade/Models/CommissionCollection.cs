namespace VYGO.Api.Features.Trade.Models;

public sealed class CommissionReminder
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrderId { get; set; }
    public DateTimeOffset CompletedAt { get; set; }
    public int Day { get; set; }
    public string Email { get; set; } = "";
    public string Message { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? EmailSentAt { get; set; }
    public DateTimeOffset? LastAttemptAt { get; set; }
    public int Attempts { get; set; }
}

public sealed class SellerOrderRestriction
{
    public Guid SellerId { get; set; }
    public bool Blocked { get; set; }
    public Guid ChangedBy { get; set; }
    public string Reason { get; set; } = "";
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class SellerOrderRestrictionEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SellerId { get; set; }
    public bool Blocked { get; set; }
    public Guid ActorId { get; set; }
    public string Reason { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}
