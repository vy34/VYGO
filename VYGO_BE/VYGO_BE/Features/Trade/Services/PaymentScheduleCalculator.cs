using System.Text.Json;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

// Operational obligations, independent of invoice accounting and seller-platform fees.
public static class PaymentScheduleCalculator
{
    public static T? Read<T>(string json) =>
        string.IsNullOrWhiteSpace(json) ? default : JsonSerializer.Deserialize<T>(json);

    public static TimeZoneInfo Zone(PaymentScheduleTerms? terms) =>
        TimeZoneInfo.FindSystemTimeZoneById(terms?.TimeZoneId ?? "Asia/Ho_Chi_Minh");

    public static DateOnly Date(DateTimeOffset value, PaymentScheduleTerms? terms) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(value, Zone(terms)).DateTime);

    public static decimal Round(decimal amount, string currency) =>
        Math.Round(amount, currency == "VND" ? 0 : 2, MidpointRounding.AwayFromZero);

    public static decimal[] Amounts(PaymentScheduleTerms terms, decimal total, string currency)
    {
        var amounts = terms
            .Lines.Select(l =>
                l.AmountType switch
                {
                    "Fixed" => l.Value,
                    "Percentage" => Round(total * l.Value / 100, currency),
                    _ => 0m,
                }
            )
            .ToArray();
        if (amounts.Length > 0 && terms.Lines[^1].AmountType == "Balance")
            amounts[^1] = total - amounts.Sum();
        return amounts;
    }

    private static void ReduceFromLast(decimal[] amounts, decimal reduction)
    {
        for (var i = amounts.Length - 1; i >= 0 && reduction > 0; i--)
        {
            var cut = Math.Min(amounts[i], reduction);
            amounts[i] -= cut;
            reduction -= cut;
        }
    }

    public static PaymentScheduleResponse Calculate(
        SalesDocument order,
        SalesDocument[] docs,
        SalesOrderProgress[] progress,
        OrderMoneyResponse money,
        DateTimeOffset now
    )
    {
        var terms = Read<PaymentScheduleTerms>(order.PaymentScheduleJson);
        var today = Date(now, terms);
        var active = order.State is "Accepted" or "Closed";
        var proposal = Read<PaymentScheduleProposal>(order.PaymentScheduleProposalJson);
        if (terms == null)
            return new(
                null,
                order.PaymentScheduleRevision,
                active,
                today,
                0,
                0,
                0,
                null,
                0,
                [],
                proposal,
                false,
                false,
                false
            );
        var confirmedAt = order
            .Events.Where(e => e.Action is "ConfirmOrder" or "Accept")
            .OrderBy(e => e.CreatedAt)
            .FirstOrDefault()
            ?.CreatedAt;
        var confirmedOn = confirmedAt == null ? (DateOnly?)null : Date(confirmedAt.Value, terms);
        var posted = docs.Where(d => d.State is "Confirmed" or "Closed").ToArray();
        var receipts = posted
            .Where(d => d.Kind == "Receipt")
            .Concat(
                posted.Where(d =>
                    d.Kind == "Delivery"
                    && d.GoodsReceivedOn != null
                    && !posted.Any(r => r.Kind == "Receipt" && r.SourceId == d.Id)
                )
            )
            .OrderBy(d =>
                d.GoodsReceivedOn
                ?? Date(
                    d.Events.Where(e => e.Action == "Confirm").OrderBy(e => e.CreatedAt).FirstOrDefault()?.CreatedAt
                    ?? d.UpdatedAt,
                    terms
                )
            )
            .ThenBy(d => d.Id)
            .ToArray();
        DateOnly ReceiptDate(SalesDocument d) =>
            d.GoodsReceivedOn
            ?? Date(
                d.Events.Where(e => e.Action == "Confirm").OrderBy(e => e.CreatedAt).FirstOrDefault()?.CreatedAt
                ?? d.UpdatedAt,
                terms
            );
        var fullReceipt =
            active
            && progress.Length > 0
            && progress.All(p => p.Received + p.Closed >= p.Ordered)
            && receipts.Length > 0
                ? receipts.Max(ReceiptDate)
                : (DateOnly?)null;
        // A later exchange must not silently erase or restart an already triggered deadline.
        if (
            active
            && DateOnly.TryParseExact(
                order.Events.FirstOrDefault(e => e.Action == "FullReceiptMilestone")?.Message,
                "yyyy-MM-dd",
                System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None,
                out var establishedReceipt
            )
        )
            fullReceipt = establishedReceipt;
        // Reductions consume later installments first, preserving the original advance agreement.
        var discount = SalesService.LateShipmentDiscount(order, order.Total);
        var scheduledAmounts = Amounts(terms, order.Total, order.Currency);
        ReduceFromLast(scheduledAmounts, discount);
        var amounts = scheduledAmounts.ToArray();
        ReduceFromLast(amounts, Math.Max(0, order.Total - discount - money.Expected));
        var rows = new List<PaymentInstallmentResponse>();
        for (var i = 0; i < terms.Lines.Length; i++)
        {
            var line = terms.Lines[i];
            var amount = amounts[i];
            var key = line.Id.ToString("N");
            DateOnly? due = !active
                ? null
                : line.Trigger switch
                {
                    "FixedDate" => line.DueOn,
                    "OrderConfirmed" => confirmedOn?.AddDays(line.Days),
                    "FullReceipt" => fullReceipt?.AddDays(line.Days),
                    _ => null,
                };
            if (line.Trigger == "EachReceipt" && active)
            {
                decimal accrued = 0;
                foreach (var receipt in receipts)
                {
                    var relatedReceiptIds = posted
                        .Where(r => r.Kind == "Receipt" && r.SourceId == receipt.Id)
                        .Select(r => r.Id)
                        .Append(receipt.Id)
                        .ToArray();
                    var returned = posted
                        .Where(r =>
                            r.Kind == "Return" && r.SourceId != null && relatedReceiptIds.Contains(r.SourceId.Value)
                        )
                        .Sum(r => r.Total);
                    var portion = Math.Min(
                        amount - accrued,
                        Math.Max(
                            0,
                            Round(
                                (
                                    order.Total == 0
                                        ? 0
                                        : scheduledAmounts[i] * Math.Max(0, receipt.Total - returned) / order.Total
                                ),
                                order.Currency
                            )
                        )
                    );
                    // Give any currency rounding remainder to the last receipt once all goods are received.
                    if (fullReceipt != null && receipt.Id == receipts[^1].Id)
                        portion = amount - accrued;
                    if (portion > 0)
                        rows.Add(
                            Row(
                                key + ":" + receipt.Id.ToString("N"),
                                line,
                                line.Label + " · " + receipt.Number,
                                ReceiptDate(receipt).AddDays(line.Days),
                                portion
                            )
                        );
                    accrued += portion;
                }
                if (amount > accrued)
                    rows.Add(Row(key + ":remaining", line, line.Label, null, amount - accrued));
            }
            else
                rows.Add(Row(key, line, line.Label, due, amount));
        }
        rows = rows.OrderBy(r => r.DueOn ?? DateOnly.MaxValue)
            .ThenBy(r => terms.Lines.ToList().FindIndex(l => l.Id == r.LineId))
            .ThenBy(r => r.Key)
            .ToList();
        var incoming = docs.Where(d =>
                d.SourceId == order.Id && d.Kind is "Payment" or "Advance" && d.State != "Cancelled"
            )
            .OrderBy(d => d.PaymentDate ?? Date(d.CreatedAt, terms))
            .ThenBy(d => d.CreatedAt)
            .ThenBy(d => d.Id)
            .ToArray();
        var confirmed = incoming.Where(d => d.State is "Confirmed" or "Closed").ToArray();
        decimal Net(SalesDocument d) =>
            Math.Max(
                0,
                d.PaidAmount - posted.Where(r => r.Kind == "Refund" && r.SourceId == d.Id).Sum(r => r.PaidAmount)
            );
        void Apply(IEnumerable<SalesDocument> payments, bool pending, decimal total)
        {
            var pool = new List<(SalesDocument? Doc, decimal Amount)>();
            foreach (var payment in payments)
            {
                var available = Math.Min(total, pending ? payment.PaidAmount : Net(payment));
                total -= available;
                foreach (var application in Read<PaymentApplicationInput[]>(payment.PaymentApplicationsJson) ?? [])
                {
                    var index = rows.FindIndex(r => r.Key == application.InstallmentKey);
                    if (index < 0 || available <= 0)
                        continue;
                    var used = Put(index, Math.Min(available, application.Amount), payment, pending);
                    available -= used;
                }
                if (available > 0)
                    pool.Add((payment, available));
            }
            if (total > 0)
                pool.Add((null, total)); // Legacy confirmed invoice receipts already included by OrderMoney.
            foreach (var (payment, amount) in pool)
            {
                var left = amount;
                for (var index = 0; index < rows.Count && left > 0; index++)
                    left -= Put(index, left, payment, pending);
            }
        }
        decimal Put(int index, decimal available, SalesDocument? doc, bool pending)
        {
            var row = rows[index];
            var used = Math.Min(available, Math.Max(0, row.Amount - row.Received - (pending ? row.Pending : 0)));
            if (used <= 0)
                return 0;
            rows[index] = pending
                ? row with
                {
                    Pending = row.Pending + used,
                }
                : row with
                {
                    Received = row.Received + used,
                    Receipts = row
                        .Receipts.Append(
                            new PaymentScheduleReceipt(doc?.Id, doc?.Number ?? "Legacy", used, doc?.PaymentDate)
                        )
                        .ToArray(),
                };
            return used;
        }
        Apply(confirmed, false, Math.Max(0, money.NetReceived));
        Apply(
            incoming.Where(d =>
                d.Kind == "Payment"
                    ? d.State == "Approved"
                        || d.State == "Draft" && d.Events.Any(e => e.Action == "Create" && e.ActorId != d.BuyerId)
                    : d.State is "Draft" or "Approved"
            ),
            true,
            money.DeclaredPending
        );
        rows = rows.Select(r =>
                r with
                {
                    Outstanding = Math.Max(0, r.Amount - r.Received),
                    OverdueDays =
                        active && r.DueOn < today && r.Amount > r.Received
                            ? today.DayNumber - r.DueOn.Value.DayNumber
                            : 0,
                }
            )
            .ToList();
        var next = rows.FirstOrDefault(r => r.Outstanding > 0 && r.DueOn >= today);
        return new(
            terms,
            order.PaymentScheduleRevision,
            active,
            today,
            active ? rows.Where(r => r.DueOn <= today).Sum(r => r.Outstanding) : 0,
            rows.Where(r => r.OverdueDays > 0).Sum(r => r.Outstanding),
            active ? rows.Where(r => r.RequiredBeforeDelivery).Sum(r => r.Outstanding) : 0,
            next?.DueOn,
            next == null ? 0 : rows.Where(r => r.DueOn == next.DueOn).Sum(r => r.Outstanding),
            rows,
            proposal,
            false,
            false,
            false
        );
    }

    private static PaymentInstallmentResponse Row(
        string key,
        PaymentScheduleLine line,
        string label,
        DateOnly? due,
        decimal amount
    ) => new(key, line.Id, label, line.Trigger, due, amount, 0, 0, amount, 0, line.RequiredBeforeDelivery, []);
}
