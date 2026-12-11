using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    public async Task<IReadOnlyList<PaymentAttentionResponse>> PaymentAttentionAsync(
        Guid actor,
        string workspace,
        CancellationToken ct
    ) => (await LoadWorkAttentionAsync(actor, workspace, includeShipments: false, ct)).Payments;

    public Task<WorkAttentionResponse> WorkAttentionAsync(Guid actor, string workspace, CancellationToken ct) =>
        LoadWorkAttentionAsync(actor, workspace, includeShipments: workspace == "seller", ct);

    private async Task<WorkAttentionResponse> LoadWorkAttentionAsync(
        Guid actor,
        string workspace,
        bool includeShipments,
        CancellationToken ct
    )
    {
        Need(workspace is "buyer" or "seller", "FILTER_INVALID", 400);
        var visible = VisibleDocuments(actor).Where(d => d.Kind == "Order");
        var ids = await visible
            .Where(d =>
                d.CompletedAt == null
                && (d.State == "Accepted" || d.State == "Closed")
                && (workspace == "buyer" ? d.BuyerId == actor : d.BuyerId != actor)
                && !visible.Any(newer => newer.RootId == d.RootId && newer.Revision > d.Revision)
            )
            .OrderBy(d => d.Id)
            .Select(d => d.Id)
            .ToArrayAsync(ct);
        var payments = new List<PaymentAttentionResponse>();
        var shipments = new List<ShipmentAttentionResponse>();
        var now = Now;
        foreach (var id in ids)
        {
            var order = await Full.SingleAsync(d => d.Id == id, ct);
            var docs = await OrderDocuments(order, ct);
            var money = await OrderMoney(order, ct, documents: docs);
            var progress = Progress(order, docs);
            var schedule = PaymentScheduleCalculator.Calculate(order, docs, progress, money, now);
            if (
                includeShipments
                && order.ShipByOn is { } due
                && ShipmentAttentionStatus(order, progress, schedule) is { } status
            )
            {
                var overdueDays = Math.Max(0, schedule.Today.DayNumber - due.DayNumber);
                shipments.Add(new(id, order.Number, order.BuyerName, due, overdueDays, status));
            }
            foreach (var row in schedule.Installments.Where(r => r.Outstanding > 0))
            {
                var pending = Math.Min(row.Outstanding, row.Pending);
                void Add(string status, decimal amount) =>
                    payments.Add(
                        new(
                            id,
                            order.Number,
                            workspace == "buyer" ? order.SellerName : order.BuyerName,
                            order.Currency,
                            row.Key,
                            row.Label,
                            row.DueOn,
                            row.OverdueDays,
                            status,
                            amount
                        )
                    );
                if (pending > 0)
                    Add("Pending", pending);
                var missing = row.Outstanding - pending;
                if (missing <= 0 || row.DueOn == null || row.DueOn > schedule.Today.AddDays(7))
                    continue;
                Add(
                    row.DueOn < schedule.Today ? "Overdue"
                        : row.DueOn == schedule.Today ? "Today"
                        : "Upcoming",
                    missing
                );
            }
        }
        return new(
            payments.OrderBy(r => r.DueOn).ThenBy(r => r.OrderNumber).ThenBy(r => r.InstallmentKey).ToArray(),
            shipments.OrderBy(r => r.DueOn).ThenBy(r => r.OrderNumber).ToArray()
        );
    }
}
