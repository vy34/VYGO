using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed class CommissionOrderFilter
{
    public string? Number { get; init; }
    public string? Buyer { get; init; }
    public string? Seller { get; init; }
    public string? Currency { get; init; }
    public string? State { get; init; }
    public int Page { get; init; } = 1;
}

public sealed record CommissionOrderRow(
    Guid OrderId,
    string OrderNumber,
    string BuyerName,
    string Currency,
    DateTimeOffset CompletedAt,
    decimal? Charge,
    decimal Paid,
    decimal? Outstanding,
    string State
)
{
    public Guid SellerId { get; init; }
    public string SellerName { get; init; } = "";
}

public sealed record CommissionOrderPage(
    IReadOnlyList<CommissionOrderRow> Items,
    int Page,
    int TotalPages,
    int TotalCount
);

public sealed record CommissionBankResponse(
    string Currency,
    string BankName,
    string AccountNumber,
    string AccountHolder,
    string Version
);

public sealed class CommissionBankRequest
{
    [Required, StringLength(200)]
    public string BankName { get; init; } = "";

    [Required, StringLength(50)]
    public string AccountNumber { get; init; } = "";

    [Required, StringLength(200)]
    public string AccountHolder { get; init; } = "";
    public string ExpectedVersion { get; init; } = "";
}

public sealed record CommissionProofInput(string Name, string ContentType, byte[] Content);

public sealed record CommissionPaymentInput(
    Guid RequestKey,
    decimal Amount,
    string Reference,
    string BankVersion,
    IReadOnlyList<CommissionProofInput> Files
);

public sealed record CommissionProofResponse(Guid Id, string Name, string ContentType, int Size);

public sealed record CommissionPaymentQueueResponse(
    int PendingCount,
    IReadOnlyList<CommissionPaymentResponse> Payments
);

public sealed record CommissionPaymentResponse(
    Guid Id,
    Guid OrderId,
    string OrderNumber,
    Guid SellerId,
    string SellerName,
    decimal Amount,
    string Currency,
    string Reference,
    string BankName,
    string AccountNumber,
    string AccountHolder,
    string TransferMemo,
    string State,
    string ReviewNote,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ReviewedAt,
    IReadOnlyList<CommissionProofResponse> Files
)
{
    public string PaymentSource { get; init; } = "Manual";
}

public sealed class CommissionPaymentReview
{
    public Guid RequestKey { get; init; }

    [Required, RegularExpression("^(Confirm|Reject)$")]
    public string Action { get; init; } = "Confirm";

    [StringLength(200)]
    public string Reference { get; init; } = "";

    [StringLength(1000)]
    public string Note { get; init; } = "";
}
