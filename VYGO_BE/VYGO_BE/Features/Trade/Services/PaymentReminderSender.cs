using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public interface IPaymentReminderSender
{
    Task SendAsync(PaymentReminderEmail reminder, CancellationToken ct);
}

public sealed class PaymentReminderSender(HttpClient client, IConfiguration configuration) : IPaymentReminderSender
{
    public async Task SendAsync(PaymentReminderEmail reminder, CancellationToken ct)
    {
        var key =
            configuration["PaymentEmail:ApiKey"]
            ?? configuration["AccountEmail:ApiKey"]
            ?? configuration["ProductEmail:ApiKey"];
        var from = configuration["PaymentEmail:From"] ?? configuration["AccountEmail:From"];
        if (string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(from))
            throw new InvalidOperationException("PAYMENT_EMAIL_UNAVAILABLE");
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        request.Headers.Add("Idempotency-Key", $"vygo-payment-reminder/{reminder.Id:N}");
        request.Content = JsonContent.Create(
            new
            {
                from,
                to = new[] { reminder.Email },
                subject = reminder.Subject,
                text = reminder.Message,
            }
        );
        using var response = await client.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException("PAYMENT_EMAIL_DELIVERY_FAILED");
    }
}

public sealed partial class SalesService
{
    private async Task QueuePaymentReminder(
        SalesDocument order,
        PaymentInstallmentResponse row,
        string phase,
        Guid user,
        DateTimeOffset now,
        string title,
        CancellationToken ct
    )
    {
        Notice(user, order.Id, title);
        var email = await db
            .Users.Where(u => u.Id == user && u.EmailConfirmed)
            .Select(u => u.Email)
            .SingleOrDefaultAsync(ct);
        if (string.IsNullOrWhiteSpace(email))
            return;
        db.Add(
            new PaymentReminderEmail
            {
                OrderId = order.Id,
                UserId = user,
                Revision = order.PaymentScheduleRevision,
                InstallmentKey = row.Key,
                DueOn = row.DueOn!.Value,
                Phase = phase,
                Email = email,
                Subject =
                    "VYGO · "
                    + order.Number
                    + (
                        user == order.BuyerId
                            ? " · Nhắc thanh toán / Payment reminder"
                            : " · Theo dõi thanh toán / Payment review"
                    ),
                Message = title,
                CreatedAt = now,
            }
        );
    }

    public async Task DeliverPaymentReminderEmailsAsync(
        DateTimeOffset now,
        IPaymentReminderSender sender,
        IConfiguration configuration,
        ILogger logger,
        CancellationToken ct
    )
    {
        var ids = await db.Set<PaymentReminderEmail>()
            .Where(r =>
                r.SentAt == null
                && r.CancelledAt == null
                && (r.LastAttemptAt == null || r.LastAttemptAt <= now.AddMinutes(-15))
            )
            .OrderBy(r => r.CreatedAt)
            .Take(100)
            .Select(r => r.Id)
            .ToArrayAsync(ct);
        foreach (var id in ids)
        {
            // Each dispatch must read fresh cash documents, including confirmations
            // made by another request since this worker scope first loaded them.
            db.ChangeTracker.Clear();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var resource = "VYGO:PaymentReminderEmail:" + id.ToString("N");
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"DECLARE @r int; EXEC @r = sp_getapplock @Resource={resource}, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r < 0 THROW 51001, 'Reminder busy', 1;",
                ct
            );
            var email = await db.Set<PaymentReminderEmail>().SingleAsync(r => r.Id == id, ct);
            await db.Entry(email).ReloadAsync(ct);
            if (email.SentAt != null || email.CancelledAt != null || email.LastAttemptAt > now.AddMinutes(-15))
            {
                await tx.CommitAsync(ct);
                continue;
            }
            var order = await Full.SingleAsync(d => d.Id == email.OrderId, ct);
            await db.Entry(order).ReloadAsync(ct);
            var docs = await OrderDocuments(order, ct);
            var money = await OrderMoney(order, ct, documents: docs);
            var schedule = PaymentScheduleCalculator.Calculate(order, docs, Progress(order, docs), money, now);
            var row = schedule.Installments.SingleOrDefault(i => i.Key == email.InstallmentKey);
            var policy = await PaymentPolicy(order, docs, money, schedule, ct);
            var buyer = email.UserId == order.BuyerId;
            var delta = row?.DueOn is { } due ? schedule.Today.DayNumber - due.DayNumber : int.MinValue;
            var currentEmail = await db
                .Users.Where(u => u.Id == email.UserId && u.EmailConfirmed)
                .Select(u => u.Email)
                .SingleOrDefaultAsync(ct);
            if (
                !schedule.Active
                || order.CompletedAt != null
                || order.PaymentScheduleRevision != email.Revision
                || row == null
                || row.DueOn != email.DueOn
                || row.Outstanding <= 0
                || OrderPaymentPolicy.ReminderPhase(delta) != email.Phase
                || buyer && (row.Outstanding <= row.Pending || policy.Disputed)
                || string.IsNullOrWhiteSpace(currentEmail)
            )
            {
                email.CancelledAt = now;
            }
            else
            {
                email.Email = currentEmail;
                var amount =
                    buyer ? Math.Max(0, row.Outstanding - row.Pending)
                    : row.Pending > 0 ? row.Pending
                    : row.Outstanding;
                var status =
                    !buyer && row.Pending > 0 ? "Cần đối soát tiền / Review payment"
                    : delta > 0 ? $"Quá hạn {delta} ngày / {delta} days overdue"
                    : delta == 0 ? "Đến hạn / Due today"
                    : $"Còn {-delta} ngày đến hạn / Due in {-delta} days";
                var web = (
                    configuration["PaymentEmail:WebsiteUrl"] ?? configuration["AccountEmail:WebsiteUrl"] ?? ""
                ).TrimEnd('/');
                var link =
                    Uri.TryCreate(web, UriKind.Absolute, out var origin)
                    && (origin.Scheme == "https" || origin.Scheme == "http" && origin.IsLoopback)
                        ? $"{web}/{(buyer ? "buyer" : "seller")}/sales/{order.Id}"
                        : "Mở đơn hàng trong tài khoản VYGO / Open this order in your VYGO account";
                email.Message =
                    $"{status}\n{order.Number} · {row.Label}\n{amount:N2} {order.Currency}\nHạn thanh toán / Due: {row.DueOn:dd/MM/yyyy}\n\n{link}";
                email.LastAttemptAt = now;
                email.Attempts++;
                try
                {
                    await sender.SendAsync(email, ct);
                    email.SentAt = now;
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception e)
                {
                    logger.LogWarning(e, "Payment reminder email failed for {ReminderId}", id);
                }
            }
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
    }
}
