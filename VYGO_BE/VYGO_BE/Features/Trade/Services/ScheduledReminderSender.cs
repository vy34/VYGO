using System.Net.Http.Headers;
using System.Text;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Services;

public sealed class ScheduledReminderSender(HttpClient client, IConfiguration configuration) : IScheduledReminderSender
{
    internal static string? Key(IConfiguration config) =>
        First(config["ReminderEmail:ApiKey"], config["AccountEmail:ApiKey"], config["ProductEmail:ApiKey"]);

    internal static string? From(IConfiguration config) =>
        First(config["ReminderEmail:From"], config["AccountEmail:From"]);

    private static string? First(params string?[] values) => values.FirstOrDefault(x => !string.IsNullOrWhiteSpace(x));

    public async Task<ReminderDeliveryResult> SendAsync(Guid reminderId, string payloadJson, CancellationToken ct)
    {
        var key = Key(configuration);
        if (key == null)
            return ReminderDeliveryResult.Retry;
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        request.Headers.Add("Idempotency-Key", $"vygo-scheduled-reminder/{reminderId:N}");
        request.Content = new StringContent(payloadJson, Encoding.UTF8, "application/json");
        using var response = await client.SendAsync(request, ct);
        if (response.IsSuccessStatusCode)
            return ReminderDeliveryResult.Accepted;
        var status = (int)response.StatusCode;
        return status is 408 or 409 or 429 || status >= 500
            ? ReminderDeliveryResult.Retry
            : ReminderDeliveryResult.Failed;
    }
}
