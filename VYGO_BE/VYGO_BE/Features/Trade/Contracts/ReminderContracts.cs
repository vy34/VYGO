using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Contracts;

public interface ICommissionReminderSender
{
    Task SendAsync(CommissionReminder reminder, CancellationToken ct);
}

public interface IPaymentReminderSender
{
    Task SendAsync(PaymentReminderEmail reminder, CancellationToken ct);
}
