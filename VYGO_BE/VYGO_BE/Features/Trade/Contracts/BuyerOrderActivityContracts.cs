namespace VYGO.Api.Features.Trade.Contracts;

public sealed record BuyerOrderActivityMonth(string Month, int Count);

public sealed record BuyerOrderActivityStatus(string Status, int Count);

public sealed record BuyerOrderActivityResponse(
    IReadOnlyList<BuyerOrderActivityMonth> Months,
    IReadOnlyList<BuyerOrderActivityStatus> Statuses,
    int Total
);
