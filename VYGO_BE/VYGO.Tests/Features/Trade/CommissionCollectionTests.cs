using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private sealed class CommissionClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class CommissionEmailProbe : ICommissionReminderSender
    {
        public bool Fail { get; set; }
        public ConcurrentQueue<(Guid Id, string Email, string Message)> Attempts { get; } = new();

        public (Guid Id, string Email, string Message)[] ForSeller(Guid seller) =>
            Attempts.Where(a => a.Email == $"seller-{seller:N}@example.test").ToArray();

        public Task SendAsync(CommissionReminder reminder, CancellationToken ct)
        {
            Attempts.Enqueue((reminder.Id, reminder.Email, reminder.Message));
            if (Fail)
                throw new HttpRequestException("Test delivery failure");
            return Task.CompletedTask;
        }
    }

    private async Task<T> Collection<T>(
        DateTimeOffset now,
        CommissionEmailProbe email,
        Func<CommissionCollectionService, Task<T>> task
    )
    {
        using var scope = factory.Services.CreateScope();
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?> { ["AccountEmail:WebsiteUrl"] = "https://vygo.example" }
            )
            .Build();
        var service = new CommissionCollectionService(
            scope.ServiceProvider.GetRequiredService<VygoDbContext>(),
            new CommissionClock(now),
            email,
            configuration,
            NullLogger<CommissionCollectionService>.Instance
        );
        return await task(service);
    }

    private async Task CommissionAge(Guid id, Guid seller, DateTimeOffset completed)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        (await db.Set<SalesDocument>().SingleAsync(d => d.Id == id)).CompletedAt = completed;
        (await db.Users.SingleAsync(u => u.Id == seller)).Email = $"seller-{seller:N}@example.test";
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task CommissionCollection_DaysOneToSevenSendOneEmailAndSellerNoticePerDay_DayEightStops()
    {
        var f = await CommissionDue();
        var completed = DateTimeOffset.UtcNow;
        var email = new CommissionEmailProbe();
        await CommissionAge(f.Order.Id, f.Seller, completed);
        for (var day = 0; day < 7; day++)
        {
            var now = completed.AddDays(day).AddMinutes(1);
            await Collection(now, email, s => s.SendRemindersAsync(now, default));
            await Collection(now.AddMinutes(1), email, s => s.SendRemindersAsync(now.AddMinutes(1), default));
        }
        var eighth = completed.AddDays(7);
        await Collection(eighth, email, s => s.SendRemindersAsync(eighth, default));
        Assert.Equal(7, email.ForSeller(f.Seller).Length);
        Assert.Equal(7, email.ForSeller(f.Seller).Select(a => a.Id).Distinct().Count());
        Assert.All(
            email.ForSeller(f.Seller),
            attempt =>
            {
                Assert.Contains(f.Order.Number, attempt.Message);
                Assert.Contains("https://vygo.example/seller/sales/", attempt.Message);
            }
        );
        Assert.True((await Collection(eighth, email, s => s.GetAsync(f.Admin, f.Seller, default))).CanBlock);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(
            7,
            await db.Set<CommissionReminder>().CountAsync(r => r.OrderId == f.Order.Id && r.EmailSentAt != null)
        );
        Assert.Equal(
            7,
            await db.Set<MarketplaceNotice>()
                .CountAsync(n =>
                    n.DocumentId == f.Order.Id && n.UserId == f.Seller && n.Title.StartsWith("Nhắc thanh toán hoa hồng")
                )
        );
        Assert.False(
            await db.Set<MarketplaceNotice>()
                .AnyAsync(n =>
                    n.DocumentId == f.Order.Id && n.UserId == f.Buyer && n.Title.StartsWith("Nhắc thanh toán hoa hồng")
                )
        );
    }

    [Fact]
    public async Task CommissionCollection_FailedEmailRetriesSameMessageWithoutRepeatingNotice_ConcurrentWorkersDoNotDuplicate()
    {
        var f = await CommissionDue();
        var now = DateTimeOffset.UtcNow;
        var email = new CommissionEmailProbe { Fail = true };
        await CommissionAge(f.Order.Id, f.Seller, now);
        await Collection(now, email, s => s.SendRemindersAsync(now, default));
        email.Fail = false;
        var retry = now.AddMinutes(16);
        await Task.WhenAll(
            Collection(retry, email, s => s.SendRemindersAsync(retry, default)),
            Collection(retry, email, s => s.SendRemindersAsync(retry, default))
        );
        Assert.Equal(2, email.ForSeller(f.Seller).Length);
        Assert.Single(email.ForSeller(f.Seller).Select(a => a.Id).Distinct());
        Assert.Single(email.ForSeller(f.Seller).Select(a => a.Message).Distinct());
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var reminder = await db.Set<CommissionReminder>().SingleAsync(r => r.OrderId == f.Order.Id);
        Assert.NotNull(reminder.EmailSentAt);
        Assert.Equal(2, reminder.Attempts);
        Assert.Equal(
            1,
            await db.Set<MarketplaceNotice>()
                .CountAsync(n => n.DocumentId == f.Order.Id && n.Title.StartsWith("Nhắc thanh toán hoa hồng"))
        );
    }

    [Fact]
    public async Task CommissionCollection_PendingProofPausesReminderAndBlocking_RejectionRestoresEligibility()
    {
        var f = await CommissionDue();
        var now = DateTimeOffset.UtcNow;
        var email = new CommissionEmailProbe();
        await CommissionAge(f.Order.Id, f.Seller, now.AddDays(-1));
        var bank = await TestCommissionBank(f.Admin);
        var payment = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                f.Order.Id,
                new(Guid.NewGuid(), 500, "PENDING", bank.Version, [CommissionProof()]),
                default
            )
        );
        await Collection(now, email, s => s.SendRemindersAsync(now, default));
        var eighth = now.AddDays(6);
        Assert.False((await Collection(eighth, email, s => s.GetAsync(f.Admin, f.Seller, default))).CanBlock);
        await Error(
            "COMMISSION_RESTRICTION_NOT_ELIGIBLE",
            () =>
                Collection(
                    eighth,
                    email,
                    s =>
                        s.SetBlockedAsync(
                            f.Admin,
                            f.Seller,
                            new() { Blocked = true, Reason = "Pending proof" },
                            default
                        )
                )
        );
        await Market(s =>
            s.ReviewCommissionPaymentAsync(
                f.Admin,
                payment.Id,
                new()
                {
                    Action = "Reject",
                    RequestKey = Guid.NewGuid(),
                    Note = "Transfer not received",
                },
                default
            )
        );
        Assert.True((await Collection(eighth, email, s => s.GetAsync(f.Admin, f.Seller, default))).CanBlock);
        Assert.Empty(email.ForSeller(f.Seller));
    }

    [Fact]
    public async Task CommissionCollection_DayEightAdminCanBlockNewOrders_ExistingDeliveryAndPaymentRemainAvailable()
    {
        var f = await CommissionDue();
        var now = DateTimeOffset.UtcNow;
        var email = new CommissionEmailProbe();
        await CommissionAge(f.Order.Id, f.Seller, now.AddDays(-7).AddSeconds(1));
        var quote = await Call(s => s.GetAsync(f.Seller, f.Order.SourceId!.Value, default));
        var existing = await Act(
            f.Buyer,
            await Approved(f.Seller, await Create(f.Seller, Input(f.Order.RfqId, quote, "Order"))),
            "Accept"
        );
        var draft = await Create(f.Buyer, Input(f.Order.RfqId, quote, "Order"));
        var block = new SellerOrderRestrictionRequest { Blocked = true, Reason = "Commission unpaid after seven days" };
        await Error(
            "MARKETPLACE_ADMIN_REQUIRED",
            () => Collection(now, email, s => s.SetBlockedAsync(f.Seller, f.Seller, block, default))
        );
        await Error("SALES_FORBIDDEN", () => Collection(now, email, s => s.GetAsync(f.Buyer, f.Seller, default)));
        await Error(
            "COMMISSION_RESTRICTION_NOT_ELIGIBLE",
            () => Collection(now, email, s => s.SetBlockedAsync(f.Admin, f.Seller, block, default))
        );
        Assert.True(
            (
                await Collection(now.AddSeconds(1), email, s => s.SetBlockedAsync(f.Admin, f.Seller, block, default))
            ).Blocked
        );
        await Collection(now.AddSeconds(1), email, s => s.SetBlockedAsync(f.Admin, f.Seller, block, default));
        await Error("SELLER_NEW_ORDERS_BLOCKED", () => Act(f.Buyer, draft, "PlaceOrder"));
        var delivery = await Act(
            f.Seller,
            await Create(f.Seller, Input(f.Order.RfqId, existing, "Delivery")),
            "Confirm"
        );
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        var payment = await DeclaredPayment(f.Buyer, ScheduledCash(f.Order.RfqId, existing, 10000));
        await Act(f.Seller, payment, "Confirm");
        var open = new SellerOrderRestrictionRequest { Blocked = false, Reason = "Admin restored access" };
        Assert.False(
            (
                await Collection(now.AddSeconds(2), email, s => s.SetBlockedAsync(f.Admin, f.Seller, open, default))
            ).Blocked
        );
        draft = await Call(s => s.GetAsync(f.Buyer, draft.Id, default));
        draft = await Act(f.Buyer, draft, "PlaceOrder");
        await Act(f.Seller, draft, "ConfirmOrder", shipByOn: draft.RequestedDeliveryOn ?? draft.ShipByOn);
        using var scope = factory.Services.CreateScope();
        Assert.Equal(
            2,
            await scope
                .ServiceProvider.GetRequiredService<VygoDbContext>()
                .Set<SellerOrderRestrictionEvent>()
                .CountAsync(r => r.SellerId == f.Seller)
        );
    }

    [Fact]
    public async Task CommissionCollection_ConfirmedFullPaymentStopsRemindersAndRemovesBlockEligibility()
    {
        var f = await CommissionDue();
        var now = DateTimeOffset.UtcNow;
        var email = new CommissionEmailProbe();
        await CommissionAge(f.Order.Id, f.Seller, now);
        await Collection(now, email, s => s.SendRemindersAsync(now, default));
        await Market(s =>
            s.CollectCommissionAsync(
                f.Admin,
                f.Order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Amount = 500,
                    Reference = "SETTLED-" + Guid.NewGuid(),
                    Issuer = "VYGO bank",
                },
                default
            )
        );
        await Collection(now.AddDays(1), email, s => s.SendRemindersAsync(now.AddDays(1), default));
        Assert.Empty((await Collection(now.AddDays(8), email, s => s.GetAsync(f.Admin, f.Seller, default))).Orders);
        Assert.Single(email.ForSeller(f.Seller));
    }
}
