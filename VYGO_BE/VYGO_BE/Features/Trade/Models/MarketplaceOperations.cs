namespace VYGO.Api.Features.Trade.Models;

public sealed class MarketplaceSalesSettings
{
    public Guid OrganizationId { get; set; }
    public bool RequireApproval { get; set; }
}

public sealed class MarketplaceNotice
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public Guid? DocumentId { get; set; }
    public Guid? RfqId { get; set; }
    public Guid? ConversationId { get; set; }
    public Guid? SourcingRequestId { get; set; }
    public Guid? CalendarEventId { get; set; }
    public DateOnly? CalendarOn { get; set; }
    public DateTimeOffset? CalendarStartsAt { get; set; }
    public string Title { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ReadAt { get; set; }
    public DateTimeOffset? MobilePushNextAttemptAt { get; set; }
    public DateTimeOffset? MobilePushCompletedAt { get; set; }
}

public sealed class MarketplaceFeeStatement
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SellerId { get; set; }
    public string Currency { get; set; } = "VND";
    public DateOnly PeriodFrom { get; set; }
    public DateOnly PeriodTo { get; set; }
    public DateOnly DueOn { get; set; }
    public string SnapshotJson { get; set; } = "";
    public Guid CreatedBy { get; set; }
    public Guid RequestKey { get; set; }
    public string Fingerprint { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? RemindedAt { get; set; }
}
