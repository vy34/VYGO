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
                .AddInMemoryCollection(new Dictionary<string, string?> {
                    ["ReminderEmail:From"] = "VYGO <reminders@vygo.example>",
                    ["AccountEmail:WebsiteUrl"] = "https://vygo.example",
                })
                .Build(),
            NullLogger<ScheduledReminderService>.Instance
        );

    private static Task<int> ConfirmReminderEmail(VygoDbContext db, Guid owner) =>
        db.Users.Where(x => x.Id == owner).ExecuteUpdateAsync(
            s => s.SetProperty(x => x.EmailConfirmed, true).SetProperty(x => x.Email, $"{owner:N}@example.test")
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
        var response = await client.PostAsJsonAsync("/api/v1/auth/register", new
        {
            displayName = "Reminder test",
            companyName = "Reminder test",
            email = $"{Guid.NewGuid():N}@example.test",
            password = "Vygo_Test!2026",
            role,
        });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        await Csrf();
        return (client, auth.User.Id);
    }

    [Fact]
    public async Task ScheduledReminders_PersonalCrud_AllowsUnverifiedSignInEmailAndKeepsOwnership()
    {
        var buyer = await ReminderAccount("Buyer");
        var seller = await ReminderAccount("Seller");
        using var client = buyer.Client;
        using var other = seller.Client;
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var due = DateTimeOffset.UtcNow.AddHours(4);
        var input = new SaveScheduledReminder { Title = "Gọi đối tác", Note = "Trao đổi về báo giá", RemindAt = due };
        const string url = "/api/v1/reminders";
        Assert.False(await db.Users.Where(x => x.Id == buyer.Owner).Select(x => x.EmailConfirmed).SingleAsync());
        var created = await client.PostAsJsonAsync(url, input);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var row = (await created.Content.ReadFromJsonAsync<ScheduledReminderResponse>())!;
        var rowUrl = $"{url}/{row.Id}";
        Assert.Equal(due, row.RemindAt);
        Assert.Empty((await other.GetFromJsonAsync<ScheduledReminderResponse[]>(url))!);
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync(rowUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync(rowUrl, input)).StatusCode);
        var edited = await client.PutAsJsonAsync(rowUrl,
            new SaveScheduledReminder { Title = "Gọi sau", RemindAt = due.AddHours(1) });
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        Assert.Equal("Gọi sau", (await edited.Content.ReadFromJsonAsync<ScheduledReminderResponse>())!.Title);
        Assert.Equal(HttpStatusCode.OK, (await client.DeleteAsync(rowUrl)).StatusCode);
        Assert.Equal("Cancelled", Assert.Single((await client.GetFromJsonAsync<ScheduledReminderResponse[]>(url))!).Status);
    }

    [Fact]
    public async Task ScheduledReminders_PersonalDelivery_UsesSignInEmailAndKeepsRetryPayload()
    {
        var party = await Seed();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        const string email = "reminder@example.test";
        await db.Users.Where(x => x.Id == party.Buyer).ExecuteUpdateAsync(s => s.SetProperty(x => x.Email, email));
        var clock = new ReminderClock(DateTimeOffset.UtcNow);
        var service = Reminders(scope.ServiceProvider, clock);
        var reminder = await service.SaveAsync(party.Buyer, null,
            new SaveScheduledReminder { Title = "Call", Note = "Details", RemindAt = clock.Current.AddMinutes(1) }, default);
        var sender = new ReminderSender { Result = ReminderDeliveryResult.Retry };
        await service.DeliverDueAsync(sender, default);
        Assert.Empty(sender.Calls);
        clock.Current = clock.Current.AddMinutes(1);
        await service.DeliverDueAsync(sender, default);
        await service.DeliverDueAsync(sender, default);
        Assert.Single(sender.Calls);
        Assert.Equal(reminder.Id, sender.Calls[0].Id);
        using var payload = JsonDocument.Parse(sender.Calls[0].Payload);
        Assert.Equal(email, payload.RootElement.GetProperty("to")[0].GetString());
        sender.Result = ReminderDeliveryResult.Accepted;
        clock.Current = clock.Current.AddMinutes(15);
        await service.DeliverDueAsync(sender, default);
        await service.DeliverDueAsync(sender, default);
        Assert.Equal(2, sender.Calls.Count);
        Assert.Equal(sender.Calls[0], sender.Calls[1]);
        Assert.Equal("Sent", Assert.Single(await service.ListAsync(party.Buyer, default)).Status);
    }

    [Fact]
    public async Task ScheduledReminders_RfqQueuesOnce_AndStopsAfterQuotation()
    {
        var party = await Seed();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        await ConfirmReminderEmail(db, party.Seller);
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
        Assert.Equal("Cancelled", (await db.Set<ScheduledReminder>().AsNoTracking().SingleAsync(x => x.Id == row.Id)).Status);

        await db.Rfqs.Where(x => x.Id == party.Rfq).ExecuteUpdateAsync(s => s.SetProperty(x => x.Revision, 2));
        await service.QueueTradeDeadlinesAsync(clock.Current, default);
        var revised = await db.Set<ScheduledReminder>().AsNoTracking()
            .SingleAsync(x => x.ReferenceId == party.Rfq && x.Id != row.Id);
        await service.DeliverDueAsync(sender, default);
        Assert.Contains(sender.Calls, x => x.Id == revised.Id && x.Payload.Contains($"/rfqs/{party.Rfq}"));
    }

    [Fact]
    public async Task ScheduledReminders_HandOffAndReceiptGoToTheResponsibleParties()
    {
        var party = await Seed();
        var order = await Order(party);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        await ConfirmReminderEmail(db, party.Seller);
        await ConfirmReminderEmail(db, party.Buyer);
        var clock = new ReminderClock(DateTimeOffset.UtcNow);
        var date = PaymentScheduleCalculator.Date(clock.Current, null).AddDays(2);
        await db.Set<SalesDocument>().Where(x => x.Id == order.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.ShipByOn, date).SetProperty(x => x.NeededOn, date));
        var service = Reminders(scope.ServiceProvider, clock);
        await service.QueueTradeDeadlinesAsync(clock.Current, default);
        var shipment = await db.Set<ScheduledReminder>().AsNoTracking().SingleAsync(x => x.ReferenceId == order.Id);
        Assert.Equal("Shipment", shipment.Kind);
        Assert.Equal(party.Seller, shipment.UserId);

        await Act(party.Seller, await Create(party.Seller, Input(party.Rfq, order, "Delivery", 4)), "Confirm");
        await service.QueueTradeDeadlinesAsync(clock.Current, default);
        var receipt = await db.Set<ScheduledReminder>().AsNoTracking()
            .SingleAsync(x => x.ReferenceId == order.Id && x.Kind == "Receipt");
        Assert.Equal(party.Buyer, receipt.UserId);
        var sender = new ReminderSender();
        await service.DeliverDueAsync(sender, default);
        Assert.Contains(sender.Calls, x => x.Id == receipt.Id && x.Payload.Contains($"/buyer/sales/{order.Id}"));
    }
}
