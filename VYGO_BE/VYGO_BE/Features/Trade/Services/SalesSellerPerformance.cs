using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private const int TopProductLimit = 3;
    private const int DestinationLimit = 3;

    /// <summary>
    /// The seller overview's ledger: money on confirmed orders, how quote requests convert,
    /// best-selling products and where goods ship. Zero months includes the full history.
    /// </summary>
    public async Task<SellerPerformanceResponse> SellerPerformanceAsync(Guid actor, int months, CancellationToken ct)
    {
        Need(months is 0 or 3 or 6 or 12, "FILTER_INVALID", 400);
        var now = Now;
        var today = PaymentScheduleCalculator.Date(now, null);
        DateTimeOffset? start = months == 0 ? null : TradeReportingPeriod.StartOfMonths(now, months);

        // ---- Confirmed orders: the same scope and revision rule as the order activity chart ----------
        var visible = VisibleDocuments(actor).Where(d => d.Kind == "Order" && d.BuyerId != actor);
        var latest = visible.Where(d => !visible.Any(newer => newer.RootId == d.RootId && newer.Revision > d.Revision));
        var orders = await latest
            .AsNoTracking()
            .Where(d =>
                (start == null || d.CreatedAt >= start)
                && d.CreatedAt <= now
                && (d.CompletedAt != null || d.State == "Accepted" || d.State == "Closed")
            )
            .Include(d => d.Lines)
            .Include(d => d.Events)
            .AsSplitQuery()
            .ToArrayAsync(ct);

        var documentsByOrder = await RegisterOrderDocuments(orders, ct);
        var collected = new List<(string Currency, decimal Ordered, decimal Collected, decimal Outstanding)>();
        foreach (var order in orders)
        {
            var cash = await OrderMoney(
                order,
                ct,
                documents: documentsByOrder.TryGetValue(order.Id, out var documents) ? documents : null
            );
            collected.Add((order.Currency, order.Total, cash.NetReceived, cash.Outstanding));
        }

        // Use the work queue's payment schedule for orders included in this period.
        var dueBy = today.AddDays(30);
        var orderIds = orders.Select(order => order.Id).ToHashSet();
        var installments = orderIds.Count == 0
            ? []
            : (await PaymentAttentionAsync(actor, "seller", ct)).Where(row => orderIds.Contains(row.OrderId)).ToArray();
        var currencies = collected
            .Select(x => x.Currency)
            .Concat(installments.Where(x => x.Status != "Pending").Select(x => x.Currency))
            .Distinct()
            .OrderBy(x => x == "VND" ? 0 : 1)
            .ThenBy(x => x);
        var money = currencies
            .Select(currency =>
            {
                var rows = collected.Where(x => x.Currency == currency).ToArray();
                var due = installments.Where(x => x.Currency == currency).ToArray();
                return new SellerPerformanceMoney(
                    currency,
                    rows.Length,
                    rows.Sum(x => x.Ordered),
                    rows.Sum(x => x.Collected),
                    rows.Sum(x => x.Outstanding),
                    due.Where(x => x.Status == "Overdue").Sum(x => x.Amount),
                    due.Where(x => x.Status is "Today" or "Upcoming" && (x.DueOn == null || x.DueOn <= dueBy))
                        .Sum(x => x.Amount)
                );
            })
            .ToArray();

        // ---- Quote requests received in the period and how far each got -----------------------------
        var organizations = db.Set<SalesTeamMember>()
            .Where(x => x.UserId == actor && x.Active && x.Accepted)
            .Select(x => x.OrganizationId);
        var profiles = db.SellerProfiles.Where(s => s.OwnerUserId == actor || organizations.Contains(s.OwnerUserId))
            .Select(s => s.Id);
        var requests = await db
            .Rfqs.AsNoTracking()
            .Where(r =>
                profiles.Contains(r.SellerProfileId)
                && r.Status != "Draft"
                && r.BuyerId != actor
                && (start == null || (r.SubmittedAt ?? r.CreatedAt) >= start)
                && (r.SubmittedAt ?? r.CreatedAt) <= now
            )
            .Select(r => new PerformanceRequest(r.Id, r.SubmittedAt ?? r.CreatedAt, r.SellerProfileId, r.Kind, r.ItemsJson))
            .ToArrayAsync(ct);
        var requestIds = requests.Select(r => r.Id).ToArray();
        var firstQuotes = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Where(d => d.Kind == "Quotation" && requestIds.Contains(d.RfqId))
            .SelectMany(d => d.Events.Where(e => e.Action == "Publish" || e.Action == "SendQuote"), (d, e) => new { d.RfqId, e.CreatedAt })
            .GroupBy(x => x.RfqId)
            .Select(g => new { RfqId = g.Key, At = g.Min(x => x.CreatedAt) })
            .ToDictionaryAsync(x => x.RfqId, x => x.At, ct);
        var won = await latest
            .Where(d => requestIds.Contains(d.RfqId) && d.State != "Cancelled" && d.State != "Declined" && d.State != "Draft")
            .Select(d => d.RfqId)
            .Distinct()
            .CountAsync(ct);
        var responseHours = requests
            .Where(r => firstQuotes.ContainsKey(r.Id))
            .Select(r => Math.Max(0, (firstQuotes[r.Id] - r.At).TotalHours))
            .Order()
            .ToArray();
        double? median = responseHours.Length switch
        {
            0 => null,
            var n when n % 2 == 1 => responseHours[n / 2],
            var n => (responseHours[n / 2 - 1] + responseHours[n / 2]) / 2,
        };

        // ---- What sells, where it goes and who comes back --------------------------------------------
        var topProducts = orders
            .SelectMany(o => o.Lines.Select(line => (Order: o, Line: line)))
            .GroupBy(x => (Name: x.Line.Name.Trim(), x.Line.Unit, x.Order.Currency))
            .Select(g => new SellerTopProduct(
                g.Key.Name,
                g.Key.Unit,
                g.Key.Currency,
                g.Sum(x => x.Line.Quantity),
                g.Sum(x => x.Line.Total),
                g.Select(x => x.Order.RootId).Distinct().Count()
            ))
            .Where(x => x.Name.Length > 0)
            .OrderByDescending(x => x.Orders)
            .ThenByDescending(x => x.Value)
            .Take(TopProductLimit)
            .ToArray();
        var destinations = orders
            .Where(o => !string.IsNullOrWhiteSpace(o.Destination))
            .GroupBy(o => o.Destination.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(g => new SellerDestination(g.First().Destination.Trim(), g.Count()))
            .OrderByDescending(x => x.Orders)
            .ThenBy(x => x.Destination)
            .Take(DestinationLimit)
            .ToArray();
        var ordersPerBuyer = orders.GroupBy(o => o.BuyerId).Select(g => g.Count()).ToArray();
        var (products, unassignedOrders) = await ProductPerformanceAsync(profiles, requests, orders, ct);

        return new(
            months,
            money,
            new(requests.Length, firstQuotes.Count, won, median),
            topProducts,
            destinations,
            ordersPerBuyer.Length,
            ordersPerBuyer.Count(count => count > 1)
        )
        {
            Products = products,
            UnassignedProductOrders = unassignedOrders,
        };
    }
}
