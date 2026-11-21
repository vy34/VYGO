using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed record PaymentAttentionResponse(Guid OrderId, string OrderNumber, string PartnerName, string Currency,
    string InstallmentKey, string Label, DateOnly? DueOn, int OverdueDays, string Status, decimal Amount);

public sealed record PaymentScheduleLine
{
    public Guid Id { get; init; } = Guid.NewGuid();
    [Required, StringLength(120)] public string Label { get; init; } = "";
    [RegularExpression("^(Percentage|Fixed|Balance)$")] public string AmountType { get; init; } = "Balance";
    public decimal Value { get; init; }
    [RegularExpression("^(OrderConfirmed|FullReceipt|EachReceipt|FixedDate)$")] public string Trigger { get; init; } = "OrderConfirmed";
    [Range(0, 3650)] public int Days { get; init; }
    public DateOnly? DueOn { get; init; }
    public bool RequiredBeforeDelivery { get; init; }
}

public sealed record PaymentScheduleTerms
{
    [Required, StringLength(100)] public string TimeZoneId { get; init; } = "Asia/Ho_Chi_Minh";
    [Required, MinLength(1), MaxLength(12)] public PaymentScheduleLine[] Lines { get; init; } = [];
}

public sealed record PaymentApplicationInput(string InstallmentKey, decimal Amount);
public sealed record PaymentScheduleReceipt(Guid? DocumentId, string Number, decimal Amount, DateOnly? PaidOn);
public sealed record PaymentInstallmentResponse(string Key, Guid LineId, string Label, string Trigger,
    DateOnly? DueOn, decimal Amount, decimal Received, decimal Pending, decimal Outstanding,
    int OverdueDays, bool RequiredBeforeDelivery, IReadOnlyList<PaymentScheduleReceipt> Receipts);
public sealed record PaymentScheduleProposal(PaymentScheduleTerms Terms, bool ProposedByBuyer, string Reason, DateTimeOffset CreatedAt);
public sealed record PaymentScheduleResponse(PaymentScheduleTerms? Terms, int Revision, bool Active,
    DateOnly Today, decimal Due, decimal Overdue, decimal BeforeDeliveryOutstanding,
    DateOnly? NextDueOn, decimal NextDueAmount, IReadOnlyList<PaymentInstallmentResponse> Installments,
    PaymentScheduleProposal? Proposal, bool CanPropose, bool CanReview, bool CanWithdraw)
{
    public bool DeliveryPaymentOverridden { get; init; }
    public bool CanOverrideDelivery { get; init; }
}

public sealed class PaymentScheduleCommand
{
    public Guid RequestKey { get; init; }
    [Required] public string ExpectedVersion { get; init; } = "";
    [RegularExpression("^(Propose|Accept|Reject|Withdraw|Remind|OverrideDelivery)$")]
    public string Action { get; init; } = "Propose";
    public PaymentScheduleTerms? Terms { get; init; }
    [StringLength(1500)] public string Reason { get; init; } = "";
}
