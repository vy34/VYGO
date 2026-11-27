using System.Net.Http.Headers;
using System.Net.Http.Json;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public interface ICommissionReminderSender
{
    Task SendAsync(CommissionReminder reminder, CancellationToken ct);
}

public sealed class CommissionReminderSender(HttpClient client, IConfiguration configuration)
    : ICommissionReminderSender
{
    public async Task SendAsync(CommissionReminder reminder, CancellationToken ct)
    {
        var key = configuration["CommissionEmail:ApiKey"];
        if (string.IsNullOrWhiteSpace(key))
            key = configuration["AccountEmail:ApiKey"];
        if (string.IsNullOrWhiteSpace(key))
            key = configuration["ProductEmail:ApiKey"];
        var from = configuration["CommissionEmail:From"];
        if (string.IsNullOrWhiteSpace(from))
            from = configuration["AccountEmail:From"];
        if (
            string.IsNullOrWhiteSpace(key)
            || string.IsNullOrWhiteSpace(from)
            || string.IsNullOrWhiteSpace(reminder.Email)
        )
            throw new InvalidOperationException("COMMISSION_EMAIL_UNAVAILABLE");
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        request.Headers.Add("Idempotency-Key", $"vygo-commission-reminder/{reminder.Id:N}");
        request.Content = JsonContent.Create(
            new
            {
                from,
                to = new[] { reminder.Email },
                subject = "Nhắc thanh toán hoa hồng VYGO / VYGO commission reminder",
                text = reminder.Message,
            }
        );
        using var response = await client.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException("COMMISSION_EMAIL_DELIVERY_FAILED");
    }
}
