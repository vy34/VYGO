using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Controllers;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task Notifications_ArePrivate_Readable_Deletable_AndExpireAfterThirtyDays()
    {
        var f = await Seed();
        var now = DateTimeOffset.UtcNow;
        var own = new MarketplaceNotice
        {
            UserId = f.Buyer,
            Title = "New buyer notice",
            CreatedAt = now,
        };
        var another = new MarketplaceNotice
        {
            UserId = f.Seller,
            Title = "Seller notice",
            CreatedAt = now,
        };
        var expired = new MarketplaceNotice
        {
            UserId = f.Buyer,
            Title = "Expired",
            CreatedAt = now.AddDays(-30).AddSeconds(-1),
        };
        var oldRead = new MarketplaceNotice
        {
            UserId = f.Seller,
            Title = "Expired read",
            CreatedAt = now.AddDays(-31),
            ReadAt = now.AddDays(-30),
        };
        var boundary = new MarketplaceNotice
        {
            UserId = f.Buyer,
            Title = "Boundary",
            CreatedAt = now.AddDays(-30),
        };
        var retained = new MarketplaceNotice
        {
            UserId = f.Buyer,
            Title = "Retained",
            CreatedAt = now.AddDays(-29),
        };
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.AddRange(own, another, expired, oldRead, boundary, retained);
            await db.SaveChangesAsync();
        }
        var list = await Ops(s => s.NoticesAsync(f.Buyer, null, default));
        Assert.Equal(2, list.Count);
        Assert.DoesNotContain(list, n => n.Id == another.Id || n.Id == expired.Id || n.Id == boundary.Id);
        await Error("NOTICE_NOT_FOUND", () => Ops(s => s.NoticesAsync(f.Seller, own.Id, default)));
        await Error("NOTICE_NOT_FOUND", () => Ops(s => s.DeleteNoticeAsync(f.Seller, own.Id, default)));
        var read = Assert.Single(await Ops(s => s.NoticesAsync(f.Buyer, own.Id, default)), n => n.Id == own.Id);
        Assert.NotNull(read.ReadAt);
        Assert.Equal(
            read.ReadAt,
            Assert.Single(await Ops(s => s.NoticesAsync(f.Buyer, own.Id, default)), n => n.Id == own.Id).ReadAt
        );
        Assert.All(await Ops(s => s.ReadAllNoticesAsync(f.Buyer, default)), n => Assert.NotNull(n.ReadAt));
        Assert.Null(Assert.Single(await Ops(s => s.NoticesAsync(f.Seller, null, default))).ReadAt);
        Assert.DoesNotContain(await Ops(s => s.DeleteNoticeAsync(f.Buyer, own.Id, default)), n => n.Id == own.Id);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await NoticeRetentionService.PurgeAsync(db, now, default);
            Assert.False(
                await db.Set<MarketplaceNotice>()
                    .AnyAsync(n => n.Id == expired.Id || n.Id == oldRead.Id || n.Id == boundary.Id)
            );
            Assert.True(await db.Set<MarketplaceNotice>().AnyAsync(n => n.Id == retained.Id));
        }
    }

    [Fact]
    public async Task Notifications_QuotesAndOrders_NotifyCounterpartyOnce_AndIdentifyWorkspace()
    {
        var f = await Seed();
        var quote = await Create(f.Seller, Input(f.Rfq));
        Assert.Empty(await Ops(s => s.NoticesAsync(f.Buyer, null, default)));
        await Ops(s => s.SettingsAsync(f.Seller, f.Seller, false, default));
        var key = Guid.NewGuid();
        var draft = quote;
        quote = await Act(f.Seller, quote, "SendQuote", key: key);
        await Act(f.Seller, draft, "SendQuote", key: key);
        var sent = Assert.Single(await Ops(s => s.NoticesAsync(f.Buyer, null, default)));
        Assert.Equal(quote.Id, sent.DocumentId);
        Assert.Contains("SendQuote", sent.Title);
        Assert.True(sent.IsBuyer);
        var order = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        Assert.Empty(await Ops(s => s.NoticesAsync(f.Seller, null, default)));
        var orderDraft = order;
        var placeKey = Guid.NewGuid();
        order = await Act(f.Buyer, orderDraft, "PlaceOrder", key: placeKey);
        await Act(f.Buyer, orderDraft, "PlaceOrder", key: placeKey);
        var placed = Assert.Single(
            await Ops(s => s.NoticesAsync(f.Seller, null, default)),
            n => n.DocumentId == order.Id
        );
        Assert.Contains("PlaceOrder", placed.Title);
        Assert.False(placed.IsBuyer);
        order = await Act(f.Seller, order, "ConfirmOrder", shipByOn: order.RequestedDeliveryOn ?? order.ShipByOn);
        Assert.Contains(
            await Ops(s => s.NoticesAsync(f.Buyer, null, default)),
            n => n.DocumentId == order.Id && n.Title.Contains("ConfirmOrder")
        );
        var cash = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 100));
        Assert.Contains(
            await Ops(s => s.NoticesAsync(f.Seller, null, default)),
            n => n.DocumentId == cash.Id && n.Title.Contains("SubmitPayment")
        );
        await Act(f.Seller, cash, "Confirm");
        Assert.Contains(
            await Ops(s => s.NoticesAsync(f.Buyer, null, default)),
            n => n.DocumentId == cash.Id && n.Title.Contains("Confirm")
        );
    }

    [Fact]
    public async Task MobilePush_UsesTheSameNoticesAndSkipsHistoryAndCompletedDeliveries()
    {
        var f = await Seed();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var seller = await db.Users.SingleAsync(x => x.Id == f.Seller);
        seller.SecurityStamp = Guid.NewGuid().ToString();
        var now = DateTimeOffset.UtcNow;
        var session = new AuthSession
        {
            UserId = seller.Id,
            SecurityStamp = seller.SecurityStamp,
            CreatedAt = now.AddMinutes(-5),
            ExpiresAt = now.AddDays(1),
        };
        db.Add(session);
        var device = new OrderPushDevice
        {
            SessionId = session.Id,
            Token = Guid.NewGuid().ToString(),
            RegisteredAt = now.AddMinutes(-2),
        };
        db.Add(device);
        var quote = new MarketplaceNotice
        {
            UserId = seller.Id,
            RfqId = f.Rfq,
            Title = "RFQ Submit",
            CreatedAt = now.AddMinutes(-1),
        };
        var payment = new MarketplaceNotice { UserId = seller.Id, Title = "Đã thanh toán / Payment received", CreatedAt = now };
        db.AddRange(
            quote,
            payment,
            new MarketplaceNotice { UserId = f.Buyer, Title = "Order ConfirmOrder", CreatedAt = now },
            new MarketplaceNotice { UserId = seller.Id, Title = "Old notice", CreatedAt = now.AddMinutes(-3) },
            new MarketplaceNotice { UserId = seller.Id, Title = "Delivered", CreatedAt = now, MobilePushCompletedAt = now },
            new MarketplaceNotice { UserId = seller.Id, Title = "Claimed", CreatedAt = now, MobilePushNextAttemptAt = now.AddMinutes(2) }
        );
        await db.SaveChangesAsync();

        var controller = new MobilePushController(db, TimeProvider.System)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity([
                        new Claim("sub", seller.Id.ToString()),
                        new Claim("sid", session.Id.ToString()),
                    ])),
                },
            },
        };
        Assert.IsType<NoContentResult>(await controller.Register(new(device.Token, "en"), default));
        var registered = await db.Set<OrderPushDevice>().AsNoTracking().SingleAsync(x => x.Token == device.Token);
        Assert.Equal(device.RegisteredAt, registered.RegisteredAt);
        Assert.Equal("en", registered.Locale);

        var pending = MobileNoticePushWorker.PendingNotices(db, now).Where(x => x.UserId == seller.Id || x.UserId == f.Buyer);
        Assert.Equal(new[] { quote.Id, payment.Id }.Order(), (await pending.Select(x => x.Id).ToArrayAsync()).Order());
        var pendingSinceActivation = MobileNoticePushWorker.PendingNotices(db, now, deliverFrom: now)
            .Where(x => x.UserId == seller.Id);
        Assert.Equal(payment.Id, await pendingSinceActivation.Select(x => x.Id).SingleAsync());
        var claimed = pending.Where(x => x.Id == quote.Id);
        Assert.Equal(1, await claimed.ExecuteUpdateAsync(set => set.SetProperty(x => x.MobilePushNextAttemptAt, now.AddMinutes(2))));
        Assert.Equal(0, await claimed.ExecuteUpdateAsync(set => set.SetProperty(x => x.MobilePushNextAttemptAt, now.AddMinutes(2))));
        Assert.Equal(payment.Id, await pending.Select(x => x.Id).SingleAsync());
    }

    [Fact]
    public async Task Notifications_PrivateDraftCancellation_DoesNotNotifyTheOtherParty()
    {
        var f = await Seed();
        var quote = await Create(f.Seller, Input(f.Rfq));
        quote = await Act(f.Seller, quote, "Cancel");
        Assert.Empty(await Ops(s => s.NoticesAsync(f.Buyer, null, default)));
        var published = await Published((f.Seller, f.Buyer, await AdditionalRfq(f.Rfq)));
        var order = await Create(f.Buyer, Input(published.RfqId, published, "Order"));
        await Act(f.Buyer, order, "Cancel");
        Assert.Empty(await Ops(s => s.NoticesAsync(f.Seller, null, default)));
    }
}
