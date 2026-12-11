using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed record SalesPage(IReadOnlyList<SalesDocumentResponse> Items, int Page, int TotalPages, int TotalCount);

public sealed record SalesRegisterPayment(bool HasTerms, decimal Overdue, DateOnly? NextDueOn);

public sealed record SalesRegisterRow(
    Guid Id,
    string Kind,
    string Number,
    string State,
    string BuyerName,
    string SellerName,
    string Destination,
    string Currency,
    decimal Total,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ValidUntil,
    DateOnly? EffectiveFrom,
    DateOnly? EffectiveUntil,
    bool IsBuyer,
    bool CanEdit,
    bool OnHold,
    DateTimeOffset? CompletedAt,
    string? WorkflowStatus,
    decimal CommissionOutstanding,
    SalesRegisterPayment? PaymentSchedule
)
{
    public OrderDeliveryTimingResponse? DeliveryTiming { get; init; }
}

public sealed record SalesRegisterPage(IReadOnlyList<SalesRegisterRow> Items, int Page, int TotalPages, int TotalCount);

public sealed record SalesTeamResponse(
    Guid OrganizationId,
    Guid UserId,
    string Name,
    string Role,
    bool Accepted,
    bool Active
);

public sealed class SalesTeamRequest
{
    public Guid OrganizationId { get; init; }

    [Required, EmailAddress]
    public string Email { get; init; } = "";

    [RegularExpression("^(Operator|Approver)$")]
    public string Role { get; init; } = "Operator";
    public bool Active { get; init; } = true;
}
