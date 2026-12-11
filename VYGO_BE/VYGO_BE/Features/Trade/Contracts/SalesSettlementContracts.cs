using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed record SalesSourceResponse(Guid Id, string Number, int Revision, Guid RfqId, string Kind);

public sealed class SalesAllocationInput
{
    public Guid InvoiceId { get; init; }

    [Range(typeof(decimal), "0.01", "1000000000000000")]
    public decimal Amount { get; init; }
}

public sealed record SalesAllocationResponse(Guid InvoiceId, string Number, decimal Amount);

public sealed record SalesSettlementOption(Guid Id, string Number, string Kind, decimal Total, decimal Available);

public sealed record SalesSourceLineOption(Guid LineId, decimal Available);

public sealed class AllocateSalesRequest
{
    public Guid RequestKey { get; init; }

    [Required]
    public string ExpectedVersion { get; init; } = "";

    [Required, MinLength(1), MaxLength(100)]
    public SalesAllocationInput[] Allocations { get; init; } = [];
}

public sealed record SalesCaseResponse(
    Guid Id,
    string State,
    string Reason,
    string Resolution,
    bool ProposedByBuyer,
    DateTimeOffset CreatedAt,
    IReadOnlyList<string> AllowedActions
)
{
    public decimal PriceReduction { get; init; }
    public bool AcceptRejectedGoods { get; init; }
}

public sealed class SalesCaseRequest
{
    [Range(typeof(decimal), "0", "1000000000000000")]
    public decimal PriceReduction { get; init; }
    public bool AcceptRejectedGoods { get; init; }
    public Guid RequestKey { get; init; }

    [Required]
    public string ExpectedVersion { get; init; } = "";
    public Guid? CaseId { get; init; }

    [RegularExpression("^(Open|Propose|Accept|Reject)$")]
    public string Action { get; init; } = "Open";

    [Required, StringLength(3000, MinimumLength = 3)]
    public string Message { get; init; } = "";
}

public sealed record SalesOrderProgress(
    Guid LineId,
    string Name,
    string Unit,
    decimal Ordered,
    decimal Shipped,
    decimal Received,
    decimal Accepted,
    decimal Returned,
    decimal Closed,
    decimal Invoiced
)
{
    public decimal ReplacementReturned { get; init; }
    public decimal RefundedQuantity => Returned - ReplacementReturned;
}

public sealed record SalesFlowResponse(
    Guid OrderId,
    DateTimeOffset? CompletedAt,
    IReadOnlyList<SalesDocumentResponse> Documents,
    IReadOnlyList<SalesOrderProgress> Lines,
    IReadOnlyList<string> CompletionBlockers,
    IReadOnlyList<SalesCaseResponse> Cases,
    decimal Invoiced,
    decimal Credited,
    decimal Paid,
    decimal Outstanding,
    decimal Unallocated
)
{
    public bool CanManageCases { get; init; }
    public bool CompletionConfirmedByMe { get; init; }
    public bool BothCompletionConfirmed { get; init; }
    public decimal CommissionOutstanding { get; init; }
    public bool CommissionPaymentPending { get; init; }
    public bool CommissionPolicyMissing { get; init; }
    public OrderGuidanceResponse? Guidance { get; init; }
}
