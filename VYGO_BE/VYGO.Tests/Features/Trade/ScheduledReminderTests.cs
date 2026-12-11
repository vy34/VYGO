using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private sealed class ReminderClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Current { get; set; } = now;

        public override DateTimeOffset GetUtcNow() => Current;
    }

    private sealed class ReminderSender : IScheduledReminderSender
    {
        public List<(Guid Id, string Payload)> Calls { get; } = [];
        public ReminderDeliveryResult Result { get; set; } = ReminderDeliveryResult.Accepted;

        public Task<ReminderDeliveryResult> SendAsync(Guid reminderId, string payloadJson, CancellationToken ct)
        {
            Calls.Add((reminderId, payloadJson));
            return Task.FromResult(Result);
        }
    }

    private static ScheduledReminderService Reminders(IServiceProvider services, ReminderClock clock) =>
        new(
            services.GetRequiredService<VygoDbContext>(),
            services.GetRequiredService<TradeDeadlineReminders>(),
            clock,
            new ConfigurationBuilder()
                .AddInMemoryCollection(
                    new Dictionary<string, string?>
                    {
                        ["ReminderEmail:From"] = "VYGO <reminders@vygo.example>",
                        ["AccountEmail:WebsiteUrl"] = "https://vygo.example",
                    }
                )
                .Build(),
            NullLogger<ScheduledReminderService>.Instance
        );

    private static Task<int> SetReminderEmail(VygoDbContext db, Guid owner, bool confirmed) =>
        db
            .Users.Where(x => x.Id == owner)
            .ExecuteUpdateAsync(s =>
                s.SetProperty(x => x.EmailConfirmed, confirmed).SetProperty(x => x.Email, $"{owner:N}@example.test")
            );

    private async Task<(HttpClient Client, Guid Owner)> ReminderAccount(string role)
    {
        var client = factory.NewClient();
        async Task Csrf()
        {
            client.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
            var token = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
            client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", token.GetProperty("token").GetString());
        }
        await Csrf();
        var response = await client.PostAsJsonAsync(
            "/api/v1/auth/register",
            new
            {
                displayName = "Reminder test",
                companyName = "Reminder test",
                email = $"{Guid.NewGuid():N}@example.test",
                password = "Vygo_Test!2026",
                role,
            }
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        await Csrf();
        return (client, auth.User.Id);
    }

    [Fact]
    public async Task ScheduledReminders_PersonalEndpointHasBeenRemoved()
    {
        using var client = (await ReminderAccount("Buyer")).Client;
        const string url = "/api/v1/reminders";
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(url)).StatusCode);
        var create = await client.PostAsJsonAsync(
            url,
            new { title = "Legacy reminder", remindAt = DateTimeOffset.UtcNow.AddHours(4) }
        );
        Assert.Contains(create.StatusCode, new[] { HttpStatusCode.NotFound, HttpStatusCode.MethodNotAllowed });
    }

    [Fact]
    public async Task ScheduledReminders_OnlyTradeRemindersAreSentAndTheirRetryPayloadIsStable()
    {
        var party = await Seed();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        await SetReminderEmail(db, party.Seller, confirmed: true);
        var clock = new ReminderClock(DateTimeOffset.UtcNow);
        var terms = JsonSerializer.Serialize(new RfqTerms { ResponseDeadline = clock.Current.AddHours(4) });
        await db.Rfqs.Where(x => x.Id == party.Rfq).ExecuteUpdateAsync(s => s.SetProperty(x => x.TermsJson, terms));
        var legacy = new[] { "Scheduled", "Retrying" }
            .Select(status => new ScheduledReminder
            {
                UserId = party.Seller,
                Title = "Legacy reminder",
                Status = status,
                RemindAt = clock.Current,
                NextAttemptAt = clock.Current,
            })
            .ToArray();
        db.AddRange(legacy);
        await db.SaveChangesAsync();

        var service = Reminders(scope.ServiceProvider, clock);
        await service.QueueTradeDeadlinesAsync(clock.Current, default);
        var tradeReminder = await db.Set<ScheduledReminder>()
            .AsNoTracking()
            .SingleAsync(x => x.ReferenceId == party.Rfq);
        var sender = new ReminderSender { Result = ReminderDeliveryResult.Retry };
        await service.DeliverDueAsync(sender, default);
        await service.DeliverDueAsync(sender, default);
        Assert.Equal(tradeReminder.Id, Assert.Single(sender.Calls).Id);
        using var payload = JsonDocument.Parse(sender.Calls[0].Payload);
        Assert.Equal($"{party.Seller:N}@example.test", payload.RootElement.GetProperty("to")[0].GetString());
        sender.Result = ReminderDeliveryResult.Accepted;
        clock.Current = clock.Current.AddMinutes(15);
        await service.DeliverDueAsync(sender, default);
        await service.DeliverDueAsync(sender, default);
        Assert.Equal(2, sender.Calls.Count);
        Assert.Equal(sender.Calls[0], sender.Calls[1]);
        Assert.Equal(
            "Sent",
            (await db.Set<ScheduledReminder>().AsNoTracking().SingleAsync(x => x.Id == tradeReminder.Id)).Status
        );
        var legacyIds = legacy.Select(x => x.Id).ToArray();
        Assert.All(
            await db.Set<ScheduledReminder>().AsNoTracking().Where(x => legacyIds.Contains(x.Id)).ToArrayAsync(),
            reminder => Assert.Null(reminder.SentAt)
        );
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ScheduledReminders_RfqQueuesOnce_AndStopsAfterQuotation(bool emailConfirmed)
    {
        var party = await Seed();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        await SetReminderEmail(db, party.Seller, emailConfirmed);
        var clock = new ReminderClock(DateTimeOffset.UtcNow);
        var terms = JsonSerializer.Serialize(new RfqTerms { ResponseDeadline = clock.Current.AddHours(4) });
        await db.Rfqs.Where(x => x.Id == party.Rfq).ExecuteUpdateAsync(s => s.SetProperty(x => x.TermsJson, terms));
        var service = Reminders(scope.ServiceProvider, clock);
        await service.QueueTradeDeadlinesAsync(clock.Current, default);
        await service.QueueTradeDeadlinesAsync(clock.Current, default);
        var row = await db.Set<ScheduledReminder>().AsNoTracking().SingleAsync(x => x.ReferenceId == party.Rfq);
        Assert.Equal(party.Seller, row.UserId);
        Assert.Equal("Rfq", row.Kind);
        await Quote(party);
        var sender = new ReminderSender();
        await service.DeliverDueAsync(sender, default);
        Assert.DoesNotContain(sender.Calls, x => x.Id == row.Id);
        Assert.Equal(
            "Cancelled",
            (await db.Set<ScheduledReminder>().AsNoTracking().SingleAsync(x => x.Id == row.Id)).Status
        );

        await db.Rfqs.Where(x => x.Id == party.Rfq).ExecuteUpdateAsync(s => s.SetProperty(x => x.Revision, 2));
        await service.QueueTradeDeadlinesAsync(clock.Current, default);
        var revised = await db.Set<ScheduledReminder>()
            .AsNoTracking()
            .SingleAsync(x => x.ReferenceId == party.Rfq && x.Id != row.Id);
        if (!emailConfirmed)
        {
            // A reminder blocked by the old recipient check never reached the provider.
            await db.Set<ScheduledReminder>()
                .Where(x => x.Id == revised.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.Status, "Failed"));
            db.ChangeTracker.Clear();
            await service.QueueTradeDeadlinesAsync(clock.Current, default);
        }
        await service.DeliverDueAsync(sender, default);
        using var payload = JsonDocument.Parse(Assert.Single(sender.Calls, x => x.Id == revised.Id).Payload);
        Assert.Equal($"{party.Seller:N}@example.test", payload.RootElement.GetProperty("to")[0].GetString());
        var url = emailConfirmed ? $"https://vygo.example/rfqs/{party.Rfq}" : "https://vygo.example/rfqs";
        Assert.EndsWith(url, payload.RootElement.GetProperty("text").GetString());
    }

    [Fact]
    public async Task ScheduledReminders_ShipmentDueTodayUsesUnverifiedSignInEmailWithoutOrderDetails()
    {
        var party = await Seed();
        var order = await Order(party);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var email = $"{party.Seller:N}@example.test";
        await SetReminderEmail(db, party.Seller, confirmed: false);
        var clock = new ReminderClock(DateTimeOffset.UtcNow);
        var date = PaymentScheduleCalculator.Date(clock.Current, null);
        await db.Set<SalesDocument>()
            .Where(x => x.Id == order.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.ShipByOn, date));
        var service = Reminders(scope.ServiceProvider, clock);
        await service.QueueTradeDeadlinesAsync(clock.Current, default);
        await service.QueueTradeDeadlinesAsync(clock.Current, default);

        var reminder = await db.Set<ScheduledReminder>()
            .AsNoTracking()
            .SingleAsync(x => x.ReferenceId == order.Id && x.Kind == "Shipment");
        Assert.EndsWith(":Due", reminder.AutomaticKey);
        var sender = new ReminderSender();
        await service.DeliverDueAsync(sender, default);
        await service.DeliverDueAsync(sender, default);
        using var payload = JsonDocument.Parse(Assert.Single(sender.Calls, x => x.Id == reminder.Id).Payload);
        var body = payload.RootElement;
        Assert.Equal(email, body.GetProperty("to")[0].GetString());
        Assert.Contains("Đến hạn bàn giao hôm nay", body.GetProperty("subject").GetString());
        Assert.Contains("https://vygo.example/seller/sales", body.GetProperty("text").GetString());
        Assert.DoesNotContain(order.Number, body.GetRawText());
        Assert.DoesNotContain(order.Id.ToString(), body.GetRawText());
        Assert.Equal(
            "Sent",
            (await db.Set<ScheduledReminder>().AsNoTracking().SingleAsync(x => x.Id == reminder.Id)).Status
        );
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ScheduledReminders_HandOffAndReceiptGoToTheResponsibleParties(bool emailConfirmed)
    {
        var party = await Seed();
        var order = await Order(party);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        await SetReminderEmail(db, party.Seller, emailConfirmed);
        await SetReminderEmail(db, party.Buyer, emailConfirmed);
        var clock = new ReminderClock(DateTimeOffset.UtcNow);
        var date = PaymentScheduleCalculator.Date(clock.Current, null).AddDays(2);
        await db.Set<SalesDocument>()
            .Where(x => x.Id == order.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.ShipByOn, date).SetProperty(x => x.NeededOn, date));
        var service = Reminders(scope.ServiceProvider, clock);
        await service.QueueTradeDeadlinesAsync(clock.Current, default);
        var shipment = await db.Set<ScheduledReminder>().AsNoTracking().SingleAsync(x => x.ReferenceId == order.Id);
        Assert.Equal("Shipment", shipment.Kind);
        Assert.Equal(party.Seller, shipment.UserId);

        await Act(party.Seller, await Create(party.Seller, Input(party.Rfq, order, "Delivery", 4)), "Confirm");
        await service.QueueTradeDeadlinesAsync(clock.Current, default);
        var receipt = await db.Set<ScheduledReminder>()
            .AsNoTracking()
            .SingleAsync(x => x.ReferenceId == order.Id && x.Kind == "Receipt");
        Assert.Equal(party.Buyer, receipt.UserId);
        var sender = new ReminderSender();
        await service.DeliverDueAsync(sender, default);
        using var payload = JsonDocument.Parse(Assert.Single(sender.Calls, x => x.Id == receipt.Id).Payload);
        Assert.Equal($"{party.Buyer:N}@example.test", payload.RootElement.GetProperty("to")[0].GetString());
        var url = emailConfirmed ? $"https://vygo.example/buyer/sales/{order.Id}" : "https://vygo.example/buyer/sales";
        Assert.EndsWith(url, payload.RootElement.GetProperty("text").GetString());
    }
}
