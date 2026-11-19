namespace VYGO.Api.Features.Trade.Models;

public sealed class CommissionBankAccount
{
    public string Currency { get; set; } = "VND";
    public string BankName { get; set; } = "";
    public string AccountNumber { get; set; } = "";
    public string AccountHolder { get; set; } = "";
    public byte[] RowVersion { get; set; } = [];
}

public sealed class CommissionPayment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrderId { get; set; }
    public Guid SellerId { get; set; }
    public Guid RequestKey { get; set; }
    public string Fingerprint { get; set; } = "";
    public decimal Amount { get; set; }
    public string Currency { get; set; } = "VND";
    public string Reference { get; set; } = "";
    public string BankName { get; set; } = "";
    public string AccountNumber { get; set; } = "";
    public string AccountHolder { get; set; } = "";
    public string TransferMemo { get; set; } = "";
    public string State { get; set; } = "Pending";
    public string ReviewNote { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ReviewedAt { get; set; }
    public Guid? ReviewedBy { get; set; }
    public Guid? ReceiptId { get; set; }
    public List<CommissionPaymentFile> Files { get; set; } = [];
}

public sealed class CommissionPaymentFile
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid PaymentId { get; set; }
    public string Name { get; set; } = "";
    public string ContentType { get; set; } = "";
    public byte[] Content { get; set; } = [];
}
