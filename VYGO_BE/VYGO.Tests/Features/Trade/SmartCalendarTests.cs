using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Calendar;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task SmartCalendar_PersonalSeriesIsPrivateAndSaveCanBeRetried()
    {
        var buyer = await ReminderAccount("Buyer");
        var seller = await ReminderAccount("Seller");
        using var owner = buyer.Client;
        using var other = seller.Client;
        const string personal = "/api/v1/calendar/personal";
        const string query = "from=2028-02-26&to=2028-05-25&timeZone=Asia%2FHo_Chi_Minh";
        var id = Guid.NewGuid();
        object Input(string start, string end, Guid? version = null) =>
            new
            {
                id,
                version = version ?? Guid.Empty,
                title = "Planning",
                color = "#286697",
                startLocal = start,
                endLocal = end,
                allDay = true,
                timeZoneId = "America/New_York",
                repeat = "Monthly",
            };
        var create = Input("2028-01-31T00:00", "2028-02-02T00:00");
        var posted = await owner.PostAsJsonAsync(personal, create);
        Assert.Equal(HttpStatusCode.Created, posted.StatusCode);
        var created = (await posted.Content.ReadFromJsonAsync<CalendarPersonalOccurrence>())!;
        Assert.Equal(id, created.Id);
        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsJsonAsync(personal, create)).StatusCode);
        var list = $"/api/v1/calendar?workspace=buyer&{query}";
        var row = Assert.Single((await owner.GetFromJsonAsync<CalendarResponse>(list))!.Personal);
        Assert.Equal(new DateOnly(2028, 3, 31), row.OccurrenceOn);
        Assert.Equal(new DateTime(2028, 4, 2), row.EndLocal);
        Assert.Equal(HttpStatusCode.Forbidden, (await other.GetAsync(list)).StatusCode);
        Assert.Empty((await other.GetFromJsonAsync<CalendarResponse>(list.Replace("buyer", "seller")))!.Personal);

        var moved = Input("2028-01-30T00:00", "2028-02-02T00:00", created.Version);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync($"{personal}/{id}", moved)).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await other.DeleteAsync($"{personal}/{id}?version={created.Version}")).StatusCode
        );
        var updated = await owner.PutAsJsonAsync($"{personal}/{id}", moved);
        updated.EnsureSuccessStatusCode();
        var version = (await updated.Content.ReadFromJsonAsync<CalendarPersonalOccurrence>())!.Version;
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync($"{personal}/{id}", moved)).StatusCode);
        Assert.Equal(2, (await owner.GetFromJsonAsync<CalendarResponse>(list))!.Personal.Count);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await owner.DeleteAsync($"{personal}/{id}?version={version}")).StatusCode
        );
        Assert.Empty((await owner.GetFromJsonAsync<CalendarResponse>(list))!.Personal);
    }

    [Fact]
    public async Task SmartCalendar_CompletionIsPrivateAndFollowsEachOccurrenceWhenMoved()
    {
        using var owner = (await ReminderAccount("Buyer")).Client;
        using var other = (await ReminderAccount("Seller")).Client;
        const string personal = "/api/v1/calendar/personal";
        const string list = "/api/v1/calendar?workspace=buyer&from=2028-01-04&to=2028-02-01&timeZone=UTC";
        var id = Guid.NewGuid();
        var url = $"{personal}/{id}/completion";
        var start = new DateTime(2028, 1, 4, 9, 0, 0);
        var on = DateOnly.FromDateTime(start.AddDays(7));
        SaveCalendarEvent Input(DateTime date, Guid version = default, string repeat = "Weekly") =>
            new()
            {
                Id = id,
                Version = version,
                Title = "Weekly review",
                Color = "#286697",
                TimeZoneId = "UTC",
                StartLocal = date,
                EndLocal = date.AddHours(1),
                Repeat = repeat,
            };
        var create = await owner.PostAsJsonAsync(personal, Input(start));
        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        var created = (await create.Content.ReadFromJsonAsync<CalendarPersonalOccurrence>())!;
        Assert.False(created.Completed);
        var mark = new SetCalendarCompletion(on, created.Version, true);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync(url, mark)).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await owner.PutAsJsonAsync(url, mark with { OccurrenceOn = on.AddDays(1) })).StatusCode
        );
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PutAsJsonAsync(url, mark)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PutAsJsonAsync(url, mark)).StatusCode);

        async Task<CalendarPersonalOccurrence[]> Completed() =>
            (await owner.GetFromJsonAsync<CalendarResponse>(list))!.Personal.Where(x => x.Completed).ToArray();

        Assert.Equal(on, Assert.Single(await Completed()).OccurrenceOn);
        var move = await owner.PutAsJsonAsync($"{personal}/{id}", Input(start.AddDays(1), created.Version));
        move.EnsureSuccessStatusCode();
        var moved = (await move.Content.ReadFromJsonAsync<CalendarPersonalOccurrence>())!;
        Assert.Equal(on.AddDays(1), Assert.Single(await Completed()).OccurrenceOn);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(url, mark)).StatusCode);
        var undo = new SetCalendarCompletion(on.AddDays(1), moved.Version, false);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PutAsJsonAsync(url, undo)).StatusCode);
        Assert.Empty(await Completed());

        Assert.Equal(
            HttpStatusCode.NoContent,
            (await owner.PutAsJsonAsync(url, undo with { Completed = true })).StatusCode
        );
        var change = await owner.PutAsJsonAsync($"{personal}/{id}", Input(start.AddDays(1), moved.Version, "Daily"));
        change.EnsureSuccessStatusCode();
        Assert.Empty(await Completed());
    }

    [Fact]
    public async Task SmartCalendar_ReadsHandoverAndShipmentDatesIndependentlyFromQuote()
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var due = today.AddDays(10);
        var deadline = DateTimeOffset.UtcNow.AddDays(1);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var rfqTerms = JsonSerializer.Serialize(new RfqTerms { ResponseDeadline = deadline });
        await db.Rfqs.Where(x => x.Id == f.Rfq).ExecuteUpdateAsync(s => s.SetProperty(x => x.TermsJson, rfqTerms));
        var quote = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, shipByOn: today.AddDays(3))), "SendQuote");
        var terms = new PaymentScheduleTerms
        {
            Lines =
            [
                new()
                {
                    Label = "Final payment",
                    Trigger = "FixedDate",
                    DueOn = due,
                },
            ],
        };
        var order = await Act(
            f.Buyer,
            await Create(f.Buyer, Input(f.Rfq, quote, "Order", neededOn: today.AddDays(8))),
            "PlaceOrder"
        );
        order = await Act(f.Seller, order, "ConfirmOrder", shipByOn: today.AddDays(6));
        await db.Set<SalesDocument>()
            .Where(d => d.Id == order.Id)
            .ExecuteUpdateAsync(s =>
                s.SetProperty(d => d.PaymentScheduleJson, JsonSerializer.Serialize(terms, (JsonSerializerOptions?)null))
            );
        var first = await Act(
            f.Seller,
            await Create(f.Seller, Input(f.Rfq, order, "Delivery", 2)),
            "Confirm",
            occurredOn: today
        );
        var second = await Act(
            f.Seller,
            await Create(f.Seller, Input(f.Rfq, order, "Delivery", 3)),
            "Confirm",
            occurredOn: today
        );
        var movedShipment = JsonSerializer.Serialize(new ShipmentRecord(today.AddDays(-1), today.AddDays(6)));
        await db.Set<SalesEvent>()
            .Where(e => e.DocumentId == first.Id && e.Action == "ShipmentRecorded")
            .ExecuteUpdateAsync(s => s.SetProperty(e => e.Message, movedShipment));

        var calendar = scope.ServiceProvider.GetRequiredService<CalendarService>();
        var result = await calendar.ListAsync(
            f.Buyer,
            "buyer",
            today.AddDays(-2),
            today.AddDays(20),
            "Asia/Ho_Chi_Minh",
            default
        );
        Assert.Equal(deadline, Assert.Single(result.System, e => e.Kind == "RfqResponse").At);
        Assert.Equal(quote.Id, Assert.Single(result.System, e => e.Kind == "QuotationExpiry").SourceId);
        Assert.Equal(today.AddDays(6), Assert.Single(result.System, e => e.Kind == "OrderHandover").On);
        Assert.Equal(today.AddDays(3), Assert.Single(result.System, e => e.Kind == "QuotationExpectedDelivery").On);
        Assert.Equal(today.AddDays(8), Assert.Single(result.System, e => e.Kind == "OrderNeeded").On);
        Assert.Equal(due, Assert.Single(result.System, e => e.Kind == "PaymentDue").On);
        Assert.Equal(
            today.AddDays(-1),
            Assert.Single(result.System, e => e.Kind == "Shipment" && e.SourceId == first.Id).On
        );
        Assert.Equal(today, Assert.Single(result.System, e => e.Kind == "Shipment" && e.SourceId == second.Id).On);
        Assert.Equal(result.System.Count, result.System.Select(e => e.Id).Distinct().Count());
        var stranger = await Seed();
        Assert.Empty(
            (
                await calendar.ListAsync(
                    stranger.Buyer,
                    "buyer",
                    today.AddDays(-2),
                    today.AddDays(20),
                    "Asia/Ho_Chi_Minh",
                    default
                )
            ).System
        );

        await db.Set<SalesDocument>()
            .Where(d => d.Id == first.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(d => d.State, "Cancelled"));
        await db.Set<SalesDocument>()
            .Where(d => d.Id == order.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(d => d.ShipByOn, today.AddDays(9)));
        var current = await calendar.ListAsync(
            f.Seller,
            "seller",
            today.AddDays(-2),
            today.AddDays(20),
            "Asia/Ho_Chi_Minh",
            default
        );
        Assert.Equal(today.AddDays(9), Assert.Single(current.System, e => e.Kind == "OrderHandover").On);
        Assert.Equal(second.Id, Assert.Single(current.System, e => e.Kind == "Shipment").SourceId);
    }

    [Fact]
    public async Task SmartCalendar_RemindersAdvanceWithoutDuplicateNotices()
    {
        var f = await Seed();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var start = new DateTime(2030, 3, 9, 9, 0, 0);
        var clock = new ReminderClock(new DateTimeOffset(2030, 3, 8, 0, 0, 0, TimeSpan.Zero));
        var calendar = new CalendarService(db, scope.ServiceProvider.GetRequiredService<SalesService>(), clock);
        var id = Guid.NewGuid();
        await calendar.SaveAsync(
            f.Buyer,
            null,
            new SaveCalendarEvent
            {
                Id = id,
                Title = "Daily planning",
                Color = "#286697",
                TimeZoneId = "America/New_York",
                StartLocal = start,
                EndLocal = start.AddHours(1),
                Repeat = "Daily",
                ReminderMinutes = 60,
            },
            default
        );
        var first = new DateTimeOffset(2030, 3, 9, 13, 0, 0, TimeSpan.Zero);
        var second = new DateTimeOffset(2030, 3, 10, 12, 0, 0, TimeSpan.Zero);
        await CalendarReminderWorker.DeliverDueAsync(db, first, default);
        await CalendarReminderWorker.DeliverDueAsync(db, first, default);
        await CalendarReminderWorker.DeliverDueAsync(db, second, default);
        var notices = await db.Set<MarketplaceNotice>()
            .Where(n => n.CalendarEventId == id)
            .OrderBy(n => n.CreatedAt)
            .ToArrayAsync();
        Assert.Equal(2, notices.Length);
        Assert.All(notices, notice => Assert.Equal(f.Buyer, notice.UserId));
        Assert.Equal(first.AddHours(1), notices[0].CalendarStartsAt);
        Assert.Equal(second.AddHours(1), notices[1].CalendarStartsAt);
    }
}
