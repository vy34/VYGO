using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class CommissionReminderSenderTests
{
    private sealed class Handler : HttpMessageHandler
    {
        public int Calls { get; private set; }
        public string? Key { get; private set; }
        public string? Body { get; private set; }
        public string? Token { get; private set; }
        public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken
        )
        {
            Calls++;
            Key = request.Headers.GetValues("Idempotency-Key").Single();
            Token = request.Headers.Authorization?.Parameter;
            Body = await request.Content!.ReadAsStringAsync(cancellationToken);
            return new(Status) { Content = new StringContent("{}") };
        }
    }

    private static CommissionReminderSender Sender(Handler handler, Dictionary<string, string?> settings) =>
        new(new HttpClient(handler), new ConfigurationBuilder().AddInMemoryCollection(settings).Build());

    [Fact]
    public async Task ReminderEmail_UsesAccountMailConfigurationAndStableProviderKey()
    {
        var handler = new Handler();
        var sender = Sender(
            handler,
            new()
            {
                ["CommissionEmail:ApiKey"] = "",
                ["AccountEmail:ApiKey"] = "test-api-key",
                ["AccountEmail:From"] = "VYGO <fees@example.test>",
            }
        );
        var reminder = new CommissionReminder
        {
            Email = "seller@example.test",
            Message = "Commission for ORD-0001: 500 VND",
        };
        await sender.SendAsync(reminder, default);
        Assert.Equal("test-api-key", handler.Token);
        Assert.Equal($"vygo-commission-reminder/{reminder.Id:N}", handler.Key);
        using var body = JsonDocument.Parse(handler.Body!);
        Assert.Equal("seller@example.test", body.RootElement.GetProperty("to")[0].GetString());
        Assert.Equal(reminder.Message, body.RootElement.GetProperty("text").GetString());
    }

    [Fact]
    public async Task ReminderEmail_MissingConfigurationDoesNotAttemptDelivery_ProviderFailureIsReported()
    {
        var handler = new Handler();
        var reminder = new CommissionReminder { Email = "seller@example.test", Message = "Reminder" };
        await Assert.ThrowsAsync<InvalidOperationException>(() => Sender(handler, new()).SendAsync(reminder, default));
        Assert.Equal(0, handler.Calls);
        handler.Status = HttpStatusCode.ServiceUnavailable;
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Sender(handler, new() { ["AccountEmail:ApiKey"] = "test-key", ["AccountEmail:From"] = "fees@example.test" })
                .SendAsync(reminder, default)
        );
        Assert.Equal(1, handler.Calls);
    }
}
