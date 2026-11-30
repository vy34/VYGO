using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed record OrderChangeLine(Guid LineId, decimal Quantity, decimal UnitPrice);

public sealed record OrderChangeProposal(
    Guid Id,
    int Revision,
    bool ProposedByBuyer,
    string Destination,
    DateOnly? NeededOn,
    string Reason,
    IReadOnlyList<OrderChangeLine> Lines
)
{
    public DateOnly? ShipByOn { get; init; }
}

public sealed record OrderChangeHistory(
    OrderChangeProposal Proposal,
    string Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ResolvedAt,
    bool? ResolvedByBuyer
);

public sealed record OrderChangeResponse(
    OrderChangeProposal? Proposal,
    bool CanPropose,
    bool CanReview,
    bool CanWithdraw,
    bool CanChangeAmounts
)
{
    public IReadOnlyList<OrderChangeHistory> History { get; init; } = [];
}

public sealed class OrderChangeCommand
{
    public Guid RequestKey { get; init; }

    [Required]
    public string ExpectedVersion { get; init; } = "";

    [RegularExpression("^(Propose|Accept|Reject|Withdraw)$")]
    public string Action { get; init; } = "Propose";

    [StringLength(500)]
    public string Destination { get; init; } = "";
    public DateOnly? NeededOn { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateOnly? ShipByOn { get; init; }

    [StringLength(500)]
    public string Reason { get; init; } = "";

    [MaxLength(100)]
    public OrderChangeLine[] Lines { get; init; } = [];
}
