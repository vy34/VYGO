namespace VYGO.Api.Features.Catalog.Models;

public sealed class ProductEmailSubscription
{
    public Guid BuyerId { get; set; }
    public bool Enabled { get; set; }
    public string Locale { get; set; } = "vi";
    public string UnsubscribeToken { get; set; } = "";
    public DateTimeOffset UpdatedAt { get; set; }
    public string? Recipient { get; set; }
    public string? PendingRecipient { get; set; }
    public string? RecipientCodeProtected { get; set; }
    public DateTimeOffset? RecipientCodeExpiresAt { get; set; }
    public DateTimeOffset? RecipientCodeSentAt { get; set; }
    public int RecipientCodeAttempts { get; set; }
    public DateTimeOffset? RecipientSendWindowAt { get; set; }
    public int RecipientSendCount { get; set; }
}

public sealed class ProductDigestItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BuyerId { get; set; }
    public Guid ProductId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid? DigestId { get; set; }
    public string State { get; set; } = "Pending";
}

public sealed class ProductEmailDigest
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BuyerId { get; set; }
    public DateOnly Day { get; set; }
    public string State { get; set; } = "Pending";

    // Freeze the complete provider request before the first attempt for safe idempotent retries.
    public string PayloadJson { get; set; } = "";
    public string Recipient { get; set; } = "";
    public string SubscriptionToken { get; set; } = "";
    public int Attempts { get; set; }
    public DateTimeOffset? FirstAttemptAt { get; set; }
    public DateTimeOffset NextAttemptAt { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public string? ProviderId { get; set; }
    public string? ErrorCode { get; set; }
}
