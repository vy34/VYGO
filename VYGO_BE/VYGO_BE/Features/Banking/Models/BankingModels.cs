namespace VYGO.Api.Features.Banking.Models;

public sealed class BankCompany
{
    public bool IsPlatform { get; set; }
    public Guid SellerId { get; set; }
    public string CompanyXid { get; set; } = "";
    public DateTimeOffset? LastSyncAt { get; set; }
    public DateTimeOffset? TransactionsThrough { get; set; }
}

public sealed class SellerBankAccount
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SellerId { get; set; }
    public string CompanyXid { get; set; } = "";
    public string BankAccountXid { get; set; } = "";
    public string BankName { get; set; } = "";
    public string BankBin { get; set; } = "";
    public string AccountNumber { get; set; } = "";
    public string AccountHolder { get; set; } = "";
    public string Status { get; set; } = "PendingVerification";
    public bool IsDefault { get; set; }
    public DateTimeOffset VerifiedAt { get; set; }
}

public sealed class BankLinkSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SellerId { get; set; }
    public string ProviderReference { get; set; } = "";
    public string Purpose { get; set; } = "";
    public string? BankAccountXid { get; set; }
    public string Status { get; set; } = "Initiated";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
}

public sealed class BankPaymentRequest
{
    public string Purpose { get; set; } = "Order";
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrderId { get; set; }
    public Guid SellerId { get; set; }
    public Guid BuyerId { get; set; }
    public Guid BankAccountId { get; set; }
    public int ScheduleRevision { get; set; }
    public string InstallmentKey { get; set; } = "";
    public string PaymentCode { get; set; } = "";
    public string TransferMemo { get; set; } = "";
    public string BankAccountXid { get; set; } = "";
    public string AccountNumber { get; set; } = "";
    public string AccountHolder { get; set; } = "";
    public string BankBin { get; set; } = "";
    public string BankName { get; set; } = "";
    public decimal ExpectedAmount { get; set; }
    public decimal PaidAmount { get; set; }
    public string Status { get; set; } = "Pending";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
}

public sealed class BankWebhookInbox
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string DedupKey { get; set; } = "";
    public string EventType { get; set; } = "Ipn";
    public string Payload { get; set; } = "";
    public string Status { get; set; } = "Received";
    public int RetryCount { get; set; }
    public string? ErrorCode { get; set; }
    public DateTimeOffset ReceivedAt { get; set; }
    public DateTimeOffset NextAttemptAt { get; set; }
    public DateTimeOffset? ProcessedAt { get; set; }
}

public sealed class BankTransaction
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Provider { get; set; } = "SePayBankHub";
    public string TransactionId { get; set; } = "";
    public string BankAccountXid { get; set; } = "";
    public string AccountNumber { get; set; } = "";
    public string Direction { get; set; } = "";
    public decimal Amount { get; set; }
    public decimal AllocatedAmount { get; set; }
    public string Content { get; set; } = "";
    public string Status { get; set; } = "Unmatched";
    public string? ReviewReason { get; set; }
    public Guid InboxId { get; set; }
    public Guid? PaymentRequestId { get; set; }
    public DateTimeOffset TransactionDate { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class BankPaymentAllocation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid PaymentRequestId { get; set; }
    public Guid BankTransactionId { get; set; }
    public Guid SalesPaymentId { get; set; }
    public decimal Amount { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class BankOutboxMessage
{
    public string Purpose { get; set; } = "Order";
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrderId { get; set; }
    public Guid BuyerId { get; set; }
    public Guid SellerId { get; set; }
    public Guid PaymentRequestId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? PublishedAt { get; set; }
}

public sealed class CommissionBankAllocation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid PaymentRequestId { get; set; }
    public Guid BankTransactionId { get; set; }
    public Guid CommissionPaymentId { get; set; }
    public Guid CommissionReceiptId { get; set; }
    public decimal Amount { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class BankAuditEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ActorId { get; set; }
    public Guid ResourceId { get; set; }
    public string Action { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
