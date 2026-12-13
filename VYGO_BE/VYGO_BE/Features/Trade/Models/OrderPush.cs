namespace VYGO.Api.Features.Trade.Models;

public sealed class OrderPushDevice
{
    public string Token { get; set; } = "";
    public Guid SessionId { get; set; }
    public DateTimeOffset RegisteredAt { get; set; }
    public string Locale { get; set; } = "vi";
}

public sealed class OrderPush
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrderId { get; set; }
    public Guid SellerId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset NextAttemptAt { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
}
