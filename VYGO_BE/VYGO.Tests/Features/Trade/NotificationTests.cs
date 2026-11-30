using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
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
        order = await Act(f.Buyer, order, "PlaceOrder");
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
