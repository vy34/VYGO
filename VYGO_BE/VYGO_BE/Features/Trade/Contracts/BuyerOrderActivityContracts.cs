namespace VYGO.Api.Features.Trade.Contracts;

public sealed record BuyerOrderActivityMonth(string Month, int Count);

public sealed record BuyerOrderActivityStatus(string Status, int Count);

public sealed record PendingSellerOrder(Guid Id, string Number, string BuyerName);

public sealed record BuyerOrderActivityResponse(
    IReadOnlyList<BuyerOrderActivityMonth> Months,
    IReadOnlyList<BuyerOrderActivityStatus> Statuses,
    int Total
)
{
    public PendingSellerOrder? LatestPendingOrder { get; init; }
}
