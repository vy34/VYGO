using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed class OpenSourcingRequest
{
    public Guid RequestKey { get; init; }

    [Required, StringLength(200, MinimumLength = 3)]
    public string ProductName { get; init; } = "";

    [Required, StringLength(60)]
    public string CategoryCode { get; init; } = "";

    [Range(typeof(decimal), "0.001", "1000000000")]
    public decimal Quantity { get; init; }

    [Required, RegularExpression("^(kg|tons|containers|pieces|boxes)$")]
    public string Unit { get; init; } = "kg";

    [Required, RegularExpression("^(Domestic|International)$")]
    public string Market { get; init; } = "Domestic";

    [Required, StringLength(500)]
    public string Destination { get; init; } = "";

    public DateOnly? NeededOn { get; init; }

    [Required, StringLength(1000, MinimumLength = 10)]
    public string Details { get; init; } = "";
}

public sealed record SourcingProposalRequest([StringLength(500)] string? Note);

public sealed record SourcingRequestSummary(
    Guid Id,
    string ProductName,
    string CategoryCode,
    decimal Quantity,
    string Unit,
    string Destination,
    DateOnly? NeededOn,
    string Details,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ClosedAt
)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int? ProposalCount { get; init; }
}

public sealed record BuyerSourcingRequestPage(
    Guid? OpenRequestId,
    IReadOnlyList<SourcingRequestSummary> Items,
    int TotalPages
);

public sealed record BuyerSourcingProposal(
    Guid Id,
    Guid SellerProfileId,
    string SellerName,
    bool SellerAvailable,
    string Note,
    DateTimeOffset CreatedAt,
    Guid? RfqId,
    string? RfqStatus
);

public sealed record BuyerSourcingRequestDetail(
    SourcingRequestSummary Request,
    IReadOnlyList<BuyerSourcingProposal> Proposals
);

public sealed record SellerSourcingOpportunity(
    SourcingRequestSummary Request,
    bool QuantityFits,
    bool ProposalSent
);

public sealed record SellerSourcingOpportunityPage(
    bool HasPublishedProfile,
    IReadOnlyList<SellerSourcingOpportunity> Items,
    int TotalPages
);

public sealed record SourcingInvitation(Guid RfqId);
