using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public static class OrderPaymentPolicy
{
    public static string ReminderPhase(int delta) =>
        delta switch
        {
            >= -7 and < -3 => "Upcoming7",
            >= -3 and < 0 => "Upcoming",
            0 => "Due",
            >= 1 and < 3 => "Overdue0",
            >= 3 and < 7 => "Overdue3",
            7 => "Overdue7",
            >= 8 => "Overdue" + ((delta - 1) / 7),
            _ => "Scheduled",
        };

    public static OrderPaymentPolicyResponse Evaluate(
        SalesDocument order,
        PaymentScheduleResponse schedule,
        OrderMoneyResponse money,
        bool shipped,
        bool disputed
    )
    {
        var cancelled = order.State == "Cancelled" && order.Events.Any(e => e.Action == "PaymentOverdueCancelled");
        // A declaration is not confirmed money. It pauses collection of that amount,
        // but cannot restore purchasing privileges before the receipt is verified.
        var rows = schedule.Installments.Where(r => r.OverdueDays > 0 && r.Outstanding > 0).ToArray();
        var days = rows.Select(r => r.OverdueDays).DefaultIfEmpty(0).Max();
        var active = schedule.Active && order.CompletedAt == null && !disputed;
        return new(
            days,
            rows.Sum(r => Math.Max(0, r.Outstanding - r.Pending)),
            active && shipped && days > 0,
            active && shipped && days >= 8,
            active && shipped && days > 0,
            active && shipped && days >= 30,
            active && !shipped && days > 0 && money.DeclaredPending == 0,
            cancelled && money.NetReceived > 0,
            disputed
        );
    }
}
