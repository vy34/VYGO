using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed record CommissionDebtResponse(
    Guid OrderId,
    string Number,
    string Currency,
    decimal Outstanding,
    int Day,
    bool PaymentPending,
    DateTimeOffset CompletedAt
);

public sealed record CommissionCollectionResponse(
    Guid SellerId,
    bool Blocked,
    bool CanBlock,
    string Reason,
    IReadOnlyList<CommissionDebtResponse> Orders
);

public sealed class SellerOrderRestrictionRequest
{
    public bool Blocked { get; init; }

    [Required, StringLength(1000, MinimumLength = 3)]
    public string Reason { get; init; } = "";
}
