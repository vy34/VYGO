using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed class SupplierChatTests(AuthApiFactory factory)
{
    private async Task<T> Call<T>(Func<ISupplierChatService, Task<T>> action)
    {
        using var scope = factory.Services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<ISupplierChatService>());
    }

    private async Task<(Guid Buyer, Guid Seller, Guid Profile, Guid Stranger)> Seed()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var buyer = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = Guid.NewGuid().ToString(),
            DisplayName = "Buyer",
            CompanyName = "Buyer company",
        };
        var seller = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = Guid.NewGuid().ToString(),
            DisplayName = "Seller",
        };
        var stranger = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = Guid.NewGuid().ToString(),
            DisplayName = "Other user",
        };
        var profile = new SellerProfile
        {
            OwnerUserId = seller.Id,
            DisplayName = "Supplier company",
            Status = SellerProfileStatus.Published,
        };
        db.AddRange(buyer, seller, stranger, profile);
        await db.SaveChangesAsync();
        return (buyer.Id, seller.Id, profile.Id, stranger.Id);
    }

    private Task<SupplierChatMessageResponse> Send(Guid actor, Guid thread, string text, Guid? key = null) =>
        Call(service =>
            service.SendAsync(actor, thread, new() { Text = text, RequestKey = key ?? Guid.NewGuid() }, default)
        );

    [Fact]
    public async Task Receipts_ArePersisted_Monotonic_AndOnlyAcknowledgeIncomingMessages()
    {
        var fixture = await Seed();
        var thread = await Call(service => service.StartAsync(fixture.Buyer, fixture.Profile, default));
        var first = await Send(fixture.Buyer, thread.Id, "First");
        var second = await Send(fixture.Buyer, thread.Id, "Second");
        var delivered = await Call(service =>
            service.AcknowledgeAsync(fixture.Seller, thread.Id, new(second.Id), default)
        );
        Assert.Equal(new SupplierChatReceipt(second.Id, 0), delivered);
        Assert.Equal(
            delivered,
            (await Call(service => service.GetAsync(fixture.Buyer, thread.Id, null, default))).PartnerReceipt
        );
        await Task.WhenAll(
            Call(service => service.AcknowledgeAsync(fixture.Seller, thread.Id, new(second.Id, true), default)),
            Call(service => service.AcknowledgeAsync(fixture.Seller, thread.Id, new(first.Id, true), default))
        );
        var receipt = (await Call(service => service.GetAsync(fixture.Buyer, thread.Id, null, default))).PartnerReceipt;
        Assert.Equal(new SupplierChatReceipt(second.Id, second.Id), receipt);
        Assert.Equal(
            receipt,
            await Call(service => service.AcknowledgeAsync(fixture.Seller, thread.Id, new(first.Id), default))
        );
        await Assert.ThrowsAsync<TradeException>(() =>
            Call(service => service.AcknowledgeAsync(fixture.Buyer, thread.Id, new(first.Id, true), default))
        );
        await Assert.ThrowsAsync<TradeException>(() =>
            Call(service => service.AcknowledgeAsync(fixture.Stranger, thread.Id, new(first.Id, true), default))
        );
        await Assert.ThrowsAsync<TradeException>(() =>
            Call(service => service.AcknowledgeAsync(fixture.Seller, thread.Id, new(long.MaxValue, true), default))
        );
        var reply = await Send(fixture.Seller, thread.Id, "Reply");
        var buyerReceipt = await Call(service =>
            service.AcknowledgeAsync(fixture.Buyer, thread.Id, new(reply.Id, true), default)
        );
        Assert.Equal(new SupplierChatReceipt(reply.Id, reply.Id), buyerReceipt);
        Assert.Equal(
            buyerReceipt,
            (await Call(service => service.GetAsync(fixture.Seller, thread.Id, null, default))).PartnerReceipt
        );
        var other = await Call(service => service.StartAsync(fixture.Stranger, fixture.Profile, default));
        await Assert.ThrowsAsync<TradeException>(() =>
            Call(service => service.AcknowledgeAsync(fixture.Stranger, other.Id, new(reply.Id, true), default))
        );
    }

    [Fact]
    public async Task Start_OpensOneConversationWithoutRfq_AndConcurrentRetriesReuseIt()
    {
        var fixture = await Seed();
        var results = await Task.WhenAll(
            Enumerable
                .Range(0, 4)
                .Select(_ => Call(service => service.StartAsync(fixture.Buyer, fixture.Profile, default)))
        );
        Assert.Single(results.Select(x => x.Id).Distinct());
        Assert.All(
            results,
            result =>
            {
                var greeting = Assert.Single(result.Messages);
                Assert.True(greeting.IsAutomatic);
                Assert.False(greeting.IsBuyer);
                Assert.Equal(fixture.Seller, greeting.SenderId);
                Assert.Equal("Supplier company", greeting.SenderName);
                Assert.Contains("Supplier company", greeting.Text);
                Assert.True(result.IsBuyer);
                Assert.Equal("Supplier company", result.SellerName);
            }
        );
        Assert.Single(results.Select(x => x.Messages.Single().Id).Distinct());
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.False(await db.Rfqs.AnyAsync(x => x.BuyerId == fixture.Buyer));
        Assert.False(await db.Set<MarketplaceNotice>().AnyAsync(x => x.ConversationId == results[0].Id));
        await Assert.ThrowsAsync<TradeException>(() =>
            Call(service =>
                service.AcknowledgeAsync(fixture.Buyer, results[0].Id, new(results[0].Messages[0].Id, true), default)
            )
        );
        Assert.Empty((await Call(service => service.ListAsync(fixture.Seller, 1, default))).Items);
        await Assert.ThrowsAsync<TradeException>(() =>
            Send(fixture.Seller, results[0].Id, "Cannot initiate before buyer connects")
        );
        await Send(fixture.Buyer, results[0].Id, "Hello");
        Assert.Single((await Call(service => service.ListAsync(fixture.Seller, 1, default))).Items);
        var self = await Assert.ThrowsAsync<TradeException>(() =>
            Call(service => service.StartAsync(fixture.Seller, fixture.Profile, default))
        );
        Assert.Equal("CHAT_SELF_NOT_ALLOWED", self.Code);
    }

    [Fact]
    public async Task Messages_ArePrivate_TwoWay_Idempotent_AndNotifyTheCounterparty()
    {
        var fixture = await Seed();
        var thread = await Call(service => service.StartAsync(fixture.Buyer, fixture.Profile, default));
        var key = Guid.NewGuid();
        var message = await Send(fixture.Buyer, thread.Id, "Hi", key);
        Assert.Equal(message.Id, (await Send(fixture.Buyer, thread.Id, "Hi", key)).Id);
        Assert.True(message.IsBuyer);
        var reply = await Send(fixture.Seller, thread.Id, "Ok");
        Assert.False(reply.IsBuyer);
        var sellerView = await Call(service => service.GetAsync(fixture.Seller, thread.Id, null, default));
        Assert.Equal(new[] { "Hi", "Ok" }, sellerView.Messages.Where(x => !x.IsAutomatic).Select(x => x.Text));
        Assert.False(sellerView.IsBuyer);
        var reuse = await Assert.ThrowsAsync<TradeException>(() =>
            Send(fixture.Buyer, thread.Id, "Different text", key)
        );
        Assert.Equal("REQUEST_KEY_REUSED", reuse.Code);
        var unauthorized = await Assert.ThrowsAsync<TradeException>(() =>
            Call(service => service.GetAsync(fixture.Stranger, thread.Id, null, default))
        );
        Assert.Equal(404, unauthorized.Status);
        await Assert.ThrowsAsync<TradeException>(() => Send(fixture.Stranger, thread.Id, "Unwanted message"));
        Assert.Empty((await Call(service => service.ListAsync(fixture.Stranger, 1, default))).Items);
        Assert.Single((await Call(service => service.ListAsync(fixture.Seller, 1, default, "Buyer company"))).Items);
        Assert.Single((await Call(service => service.ListAsync(fixture.Buyer, 1, default, "Supplier company"))).Items);
        Assert.Empty((await Call(service => service.ListAsync(fixture.Seller, 1, default, "Unrelated company"))).Items);
        using var scope = factory.Services.CreateScope();
        var operations = scope.ServiceProvider.GetRequiredService<IMarketplaceOperations>();
        Assert.Contains(
            await operations.NoticesAsync(fixture.Seller, null, default),
            notice => notice.ConversationId == thread.Id && !notice.IsBuyer
        );
        Assert.Contains(
            await operations.NoticesAsync(fixture.Buyer, null, default),
            notice => notice.ConversationId == thread.Id && notice.IsBuyer
        );
        var invalid = await Assert.ThrowsAsync<TradeException>(() => Send(fixture.Buyer, thread.Id, " "));
        Assert.Equal("MESSAGE_INVALID", invalid.Code);
    }

    [Fact]
    public async Task SellerStaff_MustBeAcceptedAndActive_ToAccessTheConversation()
    {
        var fixture = await Seed();
        var thread = await Call(service => service.StartAsync(fixture.Buyer, fixture.Profile, default));
        await Send(fixture.Buyer, thread.Id, "Hello");
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.Add(
                new SalesTeamMember
                {
                    OrganizationId = fixture.Seller,
                    UserId = fixture.Stranger,
                    Name = "Staff",
                    Role = "Operator",
                    Accepted = false,
                    Active = true,
                }
            );
            await db.SaveChangesAsync();
        }
        await Assert.ThrowsAsync<TradeException>(() =>
            Call(service => service.GetAsync(fixture.Stranger, thread.Id, null, default))
        );
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            (await db.Set<SalesTeamMember>().SingleAsync(x => x.OrganizationId == fixture.Seller)).Accepted = true;
            await db.SaveChangesAsync();
        }
        Assert.False((await Call(service => service.GetAsync(fixture.Stranger, thread.Id, null, default))).IsBuyer);
        await Send(fixture.Stranger, thread.Id, "Reply from staff");
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            (await db.Set<SalesTeamMember>().SingleAsync(x => x.OrganizationId == fixture.Seller)).Active = false;
            await db.SaveChangesAsync();
        }
        await Assert.ThrowsAsync<TradeException>(() => Send(fixture.Stranger, thread.Id, "After revocation"));
    }

    [Fact]
    public async Task SellerCanInitiateFromReceivedRfq_AndReusesTheBuyerSupplierConversation()
    {
        var fixture = await Seed();
        var rfqId = Guid.NewGuid();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.Rfqs.Add(
                new Rfq
                {
                    Id = rfqId,
                    BuyerId = fixture.Buyer,
                    SellerProfileId = fixture.Profile,
                    BuyerName = "Buyer company",
                    SellerName = "Supplier company",
                    Status = "Draft",
                    Subject = "Coffee enquiry",
                    Message = "Please quote coffee",
                    RequestKey = Guid.NewGuid(),
                    RequestFingerprint = new string('A', 64),
                }
            );
            await db.SaveChangesAsync();
        }
        await Assert.ThrowsAsync<TradeException>(() =>
            Call(service => service.StartFromRfqAsync(fixture.Seller, rfqId, default))
        );
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var rfq = await db.Rfqs.SingleAsync(x => x.Id == rfqId);
            rfq.Status = "Open";
            rfq.SubmittedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
        }
        await Assert.ThrowsAsync<TradeException>(() =>
            Call(service => service.StartFromRfqAsync(fixture.Stranger, rfqId, default))
        );
        await Assert.ThrowsAsync<TradeException>(() =>
            Call(service => service.StartFromRfqAsync(fixture.Buyer, rfqId, default))
        );
        var sellerThread = await Call(service => service.StartFromRfqAsync(fixture.Seller, rfqId, default));
        Assert.False(sellerThread.IsBuyer);
        Assert.Equal("Buyer company", sellerThread.BuyerName);
        await Send(fixture.Seller, sellerThread.Id, "I can advise on this RFQ");
        var buyerThread = await Call(service => service.StartAsync(fixture.Buyer, fixture.Profile, default));
        Assert.Equal(sellerThread.Id, buyerThread.Id);
        Assert.Single(buyerThread.Messages);
    }

    [Fact]
    public async Task History_IsPaged_AndSuspendedSupplierCannotReceiveNewMessages()
    {
        var fixture = await Seed();
        var thread = await Call(service => service.StartAsync(fixture.Buyer, fixture.Profile, default));
        for (var index = 0; index < 53; index++)
            await Send(fixture.Buyer, thread.Id, $"Message {index}");
        var latest = await Call(service => service.GetAsync(fixture.Buyer, thread.Id, null, default));
        Assert.Equal(50, latest.Messages.Count);
        Assert.True(latest.HasMore);
        var older = await Call(service => service.GetAsync(fixture.Buyer, thread.Id, latest.Messages[0].Id, default));
        Assert.Equal(4, older.Messages.Count);
        Assert.False(older.HasMore);
        Assert.Single(older.Messages, x => x.IsAutomatic);
        Assert.Empty(older.Messages.Select(x => x.Id).Intersect(latest.Messages.Select(x => x.Id)));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            (await db.SellerProfiles.SingleAsync(x => x.Id == fixture.Profile)).Status = SellerProfileStatus.Suspended;
            await db.SaveChangesAsync();
        }
        Assert.False((await Call(service => service.GetAsync(fixture.Buyer, thread.Id, null, default))).CanSend);
        var blocked = await Assert.ThrowsAsync<TradeException>(() => Send(fixture.Buyer, thread.Id, "Another message"));
        Assert.Equal("SUPPLIER_UNAVAILABLE", blocked.Code);
    }

    [Fact]
    public async Task ExistingEmptyThread_GetsOneGreeting_ButExistingHistoryIsNotChanged()
    {
        var empty = await Seed();
        var active = await Seed();
        var emptyThread = new SupplierConversation
        {
            BuyerId = empty.Buyer,
            SellerProfileId = empty.Profile,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        var activeThread = new SupplierConversation
        {
            BuyerId = active.Buyer,
            SellerProfileId = active.Profile,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.AddRange(emptyThread, activeThread);
            await db.SaveChangesAsync();
        }
        var original = await Send(active.Buyer, activeThread.Id, "Already talking");
        var greeted = await Call(service => service.StartAsync(empty.Buyer, empty.Profile, default));
        Assert.Equal(emptyThread.Id, greeted.Id);
        Assert.True(Assert.Single(greeted.Messages).IsAutomatic);
        var reopened = await Call(service => service.StartAsync(empty.Buyer, empty.Profile, default));
        Assert.Equal(greeted.Messages[0].Id, Assert.Single(reopened.Messages).Id);
        var unchanged = await Call(service => service.StartAsync(active.Buyer, active.Profile, default));
        Assert.Equal(original.Id, Assert.Single(unchanged.Messages).Id);
        Assert.False(unchanged.Messages[0].IsAutomatic);
        // Reopening after a real message still does not append another welcome.
        await Send(empty.Buyer, emptyThread.Id, "Thanks");
        var afterReply = await Call(service => service.StartAsync(empty.Buyer, empty.Profile, default));
        Assert.Equal(2, afterReply.Messages.Count);
        Assert.Single(afterReply.Messages, x => x.IsAutomatic);
    }
}
