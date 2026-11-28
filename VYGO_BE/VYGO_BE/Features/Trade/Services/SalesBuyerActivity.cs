using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    public Task<BuyerOrderActivityResponse> BuyerOrderActivityAsync(Guid actor, int months, CancellationToken ct) =>
        OrderActivityAsync(actor, true, months, ct);

    public Task<BuyerOrderActivityResponse> SellerOrderActivityAsync(Guid actor, int months, CancellationToken ct) =>
        OrderActivityAsync(actor, false, months, ct);

    private async Task<BuyerOrderActivityResponse> OrderActivityAsync(
        Guid actor,
        bool buyer,
        int months,
        CancellationToken ct
    )
    {
        Need(months is 3 or 6 or 12, "FILTER_INVALID", 400);
        var today = PaymentScheduleCalculator.Date(Now, null);
        var first = new DateOnly(today.Year, today.Month, 1).AddMonths(1 - months);
        var zone = PaymentScheduleCalculator.Zone(null);
        var localStart = first.ToDateTime(TimeOnly.MinValue);
        var start = new DateTimeOffset(localStart, zone.GetUtcOffset(localStart));
        var visible = VisibleDocuments(actor)
            .Where(d => d.Kind == "Order" && (buyer ? d.BuyerId == actor : d.BuyerId != actor));
        var rows = await visible
            .AsNoTracking()
            .Where(d =>
                d.State != "Draft"
                && d.State != "PendingApproval"
                && d.CreatedAt >= start
                && d.CreatedAt <= Now
                && !visible.Any(newer => newer.RootId == d.RootId && newer.Revision > d.Revision)
            )
            .Select(d => new
            {
                d.CreatedAt,
                d.State,
                d.CompletedAt,
            })
            .ToArrayAsync(ct);
        var monthly = Enumerable
            .Range(0, months)
            .Select(index =>
            {
                var month = first.AddMonths(index);
                return new BuyerOrderActivityMonth(
                    month.ToString("yyyy-MM"),
                    rows.Count(row =>
                    {
                        var date = PaymentScheduleCalculator.Date(row.CreatedAt, null);
                        return date.Year == month.Year && date.Month == month.Month;
                    })
                );
            })
            .ToArray();
        string Status(string state, DateTimeOffset? completedAt) =>
            completedAt != null ? "Completed"
            : state is "Cancelled" or "Declined" ? "Cancelled"
            : state is "Accepted" or "Closed" ? "InProgress"
            : "AwaitingConfirmation";
        var statuses = new[] { "AwaitingConfirmation", "InProgress", "Completed", "Cancelled" }
            .Select(status => new BuyerOrderActivityStatus(
                status,
                rows.Count(row => Status(row.State, row.CompletedAt) == status)
            ))
            .ToArray();
        return new(monthly, statuses, rows.Length);
    }
}
