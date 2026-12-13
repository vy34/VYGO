using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Catalog.Services;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class CatalogTests
{
    private sealed class DigestClock : TimeProvider
    {
        public DateTimeOffset Now = new(2031, 1, 10, 2, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class DigestSender : IProductDigestSender
    {
        public readonly List<(Guid Id, string Payload)> Calls = [];
        public bool Fail;
        public bool Permanent;

        public Task<string> SendAsync(Guid digestId, string payload, CancellationToken ct)
        {
            Calls.Add((digestId, payload));
            if (Fail)
                throw new ProductEmailSendException("TEST_FAILURE", !Permanent);
            return Task.FromResult("test-" + digestId);
        }
    }

    private sealed class BlockingDigestSender : IProductDigestSender
    {
        public readonly TaskCompletionSource Entered = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public readonly TaskCompletionSource Release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public readonly List<Guid> Calls = [];

        public async Task<string> SendAsync(Guid digestId, string payload, CancellationToken ct)
        {
            Calls.Add(digestId);
            Entered.TrySetResult();
            await Release.Task.WaitAsync(ct);
            return "test-" + digestId;
        }
    }

    private static ProductDigestService Digests(VygoDbContext db, DigestClock clock) =>
        new(
            db,
            clock,
            new ConfigurationBuilder()
                .AddInMemoryCollection(
                    new Dictionary<string, string?>
                    {
                        ["ProductEmail:WebsiteUrl"] = "https://vygo.example",
                        ["ProductEmail:PublicApiUrl"] = "https://api.vygo.example",
                        ["ProductEmail:From"] = "VYGO <news@vygo.example>",
                    }
                )
                .Build()
        );

    private async Task<(HttpClient Client, Guid Owner)> EmailBuyer(
        string category = "coffee",
        bool? enabled = true,
        string locale = "en"
    )
    {
        var buyer = await Account("Buyer");
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        db.Add(
            new OnboardingRecord
            {
                OwnerId = buyer.Owner,
                Role = "Buyer",
                Completed = true,
                DraftJson = JsonSerializer.Serialize(new { profile = new { categories = new[] { category } } }),
                UpdatedAt = DateTimeOffset.UtcNow,
            }
        );
        if (enabled is { } preference)
        {
            db.Add(
                new ProductEmailSubscription
                {
                    BuyerId = buyer.Owner,
                    Enabled = preference,
                    Locale = locale,
                    UnsubscribeToken = Convert.ToHexString(
                        System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)
                    ),
                    UpdatedAt = DateTimeOffset.UtcNow,
                }
            );
        }
        await db.SaveChangesAsync();
        return buyer;
    }

    [Fact]
    public async Task ProductEmails_FirstPublicationMatchesSubscribedBuyers_AndHonorsUnsubscribe()
    {
        var seller = await Account();
        using var sellerClient = seller.Client;
        await Profile(sellerClient);
        var buyer = await EmailBuyer();
        using var buyerClient = buyer.Client;
        var optedOut = await EmailBuyer(enabled: false);
        using var outClient = optedOut.Client;
        var other = await EmailBuyer("rice");
        using var otherClient = other.Client;
        var unregistered = await EmailBuyer(enabled: null);
        using var unregisteredClient = unregistered.Client;
        using var guest = factory.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/v1/product-emails")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await sellerClient.GetAsync("/api/v1/product-emails/history")).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.MethodNotAllowed,
            (
                await unregisteredClient.PutAsJsonAsync("/api/v1/product-emails", new { enabled = true, locale = "en" })
            ).StatusCode
        );
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var emailSignal = scope.ServiceProvider.GetRequiredService<ProductDigestSignal>();
        await emailSignal.WaitAsync(TimeSpan.Zero, default);
        Assert.False(await db.Set<ProductEmailSubscription>().AnyAsync(x => x.BuyerId == unregistered.Owner));
        var draft = await Create(sellerClient);
        Assert.False(await emailSignal.WaitAsync(TimeSpan.Zero, default));
        Assert.False(await db.Set<ProductDigestItem>().AnyAsync(x => x.ProductId == draft.Product.Id));
        var published = (await (await Publish(sellerClient, draft)).Content.ReadFromJsonAsync<OwnProductResponse>())!;
        Assert.True(await emailSignal.WaitAsync(TimeSpan.Zero, default));
        var recipients = await db.Set<ProductDigestItem>()
            .Where(x => x.ProductId == draft.Product.Id)
            .Select(x => x.BuyerId)
            .ToListAsync();
        Assert.Contains(buyer.Owner, recipients);
        Assert.DoesNotContain(optedOut.Owner, recipients);
        Assert.DoesNotContain(other.Owner, recipients);
        Assert.DoesNotContain(unregistered.Owner, recipients);
        var hidden = (
            await (await Publish(sellerClient, published, false)).Content.ReadFromJsonAsync<OwnProductResponse>()
        )!;
        Assert.Equal(HttpStatusCode.OK, (await Publish(sellerClient, hidden)).StatusCode);
        Assert.False(await emailSignal.WaitAsync(TimeSpan.Zero, default));
        Assert.Equal(
            recipients.Count,
            await db.Set<ProductDigestItem>().CountAsync(x => x.ProductId == draft.Product.Id)
        );
        var json = await buyerClient.GetStringAsync("/api/v1/product-emails");
        Assert.DoesNotContain("unsubscribeToken", json, StringComparison.OrdinalIgnoreCase);
        Assert.Empty(
            (await otherClient.GetFromJsonAsync<List<ProductEmailHistory>>("/api/v1/product-emails/history"))!
        );

        var service = Digests(db, new DigestClock());
        var sender = new DigestSender();
        await service.BuildQueuedAsync(default);
        await service.SendDueAsync(sender, default);
        var digest = await db.Set<ProductEmailDigest>().SingleAsync(x => x.BuyerId == buyer.Owner);
        Assert.Equal("Sent", digest.State);
        Assert.Single(sender.Calls, x => x.Id == digest.Id);
        Assert.Equal(
            await db.Users.Where(x => x.Id == buyer.Owner).Select(x => x.Email).SingleAsync(),
            digest.Recipient
        );
        var unsubscribe = await guest.PostAsync($"/api/v1/product-emails/unsubscribe/{digest.SubscriptionToken}", null);
        Assert.Equal(HttpStatusCode.OK, unsubscribe.StatusCode);
        var laterProduct = await Create(sellerClient);
        Assert.Equal(HttpStatusCode.OK, (await Publish(sellerClient, laterProduct)).StatusCode);
        Assert.False(
            await db.Set<ProductDigestItem>()
                .AnyAsync(x => x.ProductId == laterProduct.Product.Id && x.BuyerId == buyer.Owner)
        );
    }

    [Fact]
    public async Task ProductEmails_RetryKeepsPayload_AndDoesNotDelayOtherProductsOnTheSameDay()
    {
        var seller = await Account();
        using var sellerClient = seller.Client;
        await Profile(sellerClient);
        var buyer = await EmailBuyer();
        using var buyerClient = buyer.Client;
        for (var i = 0; i < 2; i++)
        {
            var product = await Create(sellerClient, Body($"Email product {i}", referencePrice: i == 0 ? 45000 : null));
            Assert.Equal(HttpStatusCode.OK, (await Publish(sellerClient, product)).StatusCode);
        }
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var clock = new DigestClock();
        var service = Digests(db, clock);
        var sender = new DigestSender { Fail = true };
        await service.BuildQueuedAsync(default);
        await service.BuildQueuedAsync(default);
        var digest = await db.Set<ProductEmailDigest>().SingleAsync(x => x.BuyerId == buyer.Owner);
        Assert.Equal(2, await db.Set<ProductDigestItem>().CountAsync(x => x.DigestId == digest.Id));
        await service.SendDueAsync(sender, default);
        Assert.Equal("Retry", digest.State);
        Assert.Equal(1, digest.Attempts);

        var nextProduct = await Create(sellerClient);
        Assert.Equal(HttpStatusCode.OK, (await Publish(sellerClient, nextProduct)).StatusCode);
        await service.BuildQueuedAsync(default);
        var nextDigest = await db.Set<ProductEmailDigest>()
            .SingleAsync(x => x.BuyerId == buyer.Owner && x.Id != digest.Id);
        Assert.Equal(digest.Day, nextDigest.Day);
        sender.Fail = false;
        await service.SendDueAsync(sender, default);
        Assert.Equal("Retry", digest.State);
        Assert.Equal("Sent", nextDigest.State);
        Assert.Contains(
            $"/products/{nextProduct.Product.Id}",
            Assert.Single(sender.Calls, x => x.Id == nextDigest.Id).Payload
        );

        clock.Now = clock.Now.AddMinutes(5);
        await service.SendDueAsync(sender, default);
        await service.SendDueAsync(sender, default);
        var calls = sender.Calls.Where(x => x.Id == digest.Id).ToArray();
        Assert.Equal(2, calls.Length);
        Assert.Equal(calls[0].Payload, calls[1].Payload);
        Assert.Equal("Sent", digest.State);
        using var payload = JsonDocument.Parse(calls[0].Payload);
        var html = payload.RootElement.GetProperty("html").GetString();
        Assert.Equal("VYGO | New product update", payload.RootElement.GetProperty("subject").GetString());
        Assert.Contains("Dear VYGO Member,", html);
        Assert.Contains("2 new products in the categories relevant to your business", html);
        Assert.Contains("Vietnamese coffee", html);
        Assert.Contains("Reference price: 45,000 VND/kg", html);
        Assert.Contains("Contact the supplier for a quote", html);
        Assert.Contains("/products/", html);
        Assert.Contains("View product details", html);
        Assert.Contains("Thank you for choosing VYGO.", html);
        Assert.Contains("Kind regards,<br><strong>The VYGO team</strong>", html);
        Assert.Contains("Unsubscribe", html);
        Assert.DoesNotContain("<img", html);
        var history = (
            await buyerClient.GetFromJsonAsync<List<ProductEmailHistory>>("/api/v1/product-emails/history")
        )!;
        Assert.Equal(2, history.Count);
        Assert.All(history, email => Assert.Equal("Sent", email.State));
        Assert.Equal(2, Assert.Single(history, x => x.Id == digest.Id).ProductCount);
        Assert.Equal(1, Assert.Single(history, x => x.Id == nextDigest.Id).ProductCount);
    }

    [Fact]
    public async Task ProductEmails_DigestUsesVietnameseCopyAndPublicProductDetails()
    {
        var seller = await Account();
        using var sellerClient = seller.Client;
        var profile = await Profile(sellerClient);
        var buyer = await EmailBuyer(locale: "vi");
        using var buyerClient = buyer.Client;

        const string name = "Cà phê & cacao";
        var product = await Create(sellerClient, Body(name, unit: "tons", moq: 1.5m));
        Assert.Equal(HttpStatusCode.OK, (await Publish(sellerClient, product)).StatusCode);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        await Digests(db, new DigestClock()).BuildQueuedAsync(default);
        var digest = await db.Set<ProductEmailDigest>().SingleAsync(x => x.BuyerId == buyer.Owner);
        using var payload = JsonDocument.Parse(digest.PayloadJson);
        var html = payload.RootElement.GetProperty("html").GetString();
        var text = payload.RootElement.GetProperty("text").GetString();
        var headers = payload.RootElement.GetProperty("headers");
        var productUrl = $"https://vygo.example/products/{product.Product.Id}";
        var unsubscribe = $"https://api.vygo.example/api/v1/product-emails/unsubscribe/{digest.SubscriptionToken}";

        Assert.Equal("VYGO | Thông báo sản phẩm mới", payload.RootElement.GetProperty("subject").GetString());
        Assert.Contains("<html lang=\"vi\">", html);
        Assert.Contains("Kính gửi Quý Doanh nghiệp,", html);
        Assert.Contains("VYGO trân trọng giới thiệu 1 sản phẩm mới thuộc nhóm hàng Quý Doanh nghiệp quan tâm.", html);
        Assert.Contains(">Cà phê &amp; cacao</strong>", html);
        Assert.Contains($"Nhà cung cấp: {profile.Profile.DisplayName}", html);
        Assert.Contains("Số lượng tối thiểu: 1,5 tấn", html);
        Assert.Contains("Giá tham khảo: 45.000 VND/tấn", html);
        Assert.Contains($"href=\"{productUrl}\">Xem chi tiết sản phẩm", html);
        const string thanks = "Xin chân thành cảm ơn Quý Doanh nghiệp đã tin tưởng và đồng hành cùng VYGO.";
        Assert.Contains(thanks, html);
        Assert.Contains("Trân trọng,<br><strong>Đội ngũ VYGO</strong>", html);
        Assert.Contains($"href=\"{unsubscribe}\"", html);
        Assert.StartsWith("Kính gửi Quý Doanh nghiệp,\n\n", text);
        Assert.Contains($"{name}\nNhà cung cấp: {profile.Profile.DisplayName}\nSố lượng tối thiểu: 1,5 tấn", text);
        Assert.Contains("Giá tham khảo: 45.000 VND/tấn", text);
        Assert.Contains($"Xem chi tiết sản phẩm: {productUrl}", text);
        Assert.Contains($"{thanks}\n\nTrân trọng,\nĐội ngũ VYGO", text);
        Assert.Contains($"Hủy đăng ký nhận email: {unsubscribe}", text);
        Assert.Equal($"<{unsubscribe}>", headers.GetProperty("List-Unsubscribe").GetString());
        Assert.Equal("List-Unsubscribe=One-Click", headers.GetProperty("List-Unsubscribe-Post").GetString());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ProductEmails_RechecksProductAndStorefrontBeforeSending(bool hideStorefront)
    {
        var seller = await Account();
        using var sellerClient = seller.Client;
        var profile = await Profile(sellerClient);
        var buyer = await EmailBuyer();
        using var buyerClient = buyer.Client;
        var product = (
            await (
                await Publish(sellerClient, await Create(sellerClient))
            ).Content.ReadFromJsonAsync<OwnProductResponse>()
        )!;
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var service = Digests(db, new DigestClock());
        await service.BuildQueuedAsync(default);
        var digest = await db.Set<ProductEmailDigest>().SingleAsync(x => x.BuyerId == buyer.Owner);
        if (hideStorefront)
            await db
                .SellerProfiles.Where(x => x.Id == profile.Profile.Id)
                .ExecuteUpdateAsync(s =>
                    s.SetProperty(x => x.Status, VYGO.Api.Features.Suppliers.Models.SellerProfileStatus.Draft)
                );
        else
            Assert.Equal(HttpStatusCode.OK, (await Publish(sellerClient, product, false)).StatusCode);
        var sender = new DigestSender();
        await service.SendDueAsync(sender, default);
        Assert.DoesNotContain(sender.Calls, x => x.Id == digest.Id);
        Assert.Equal("Cancelled", digest.State);
    }

    [Fact]
    public async Task ProductEmails_UnsubscribeRequiresConfirmationAndIsIdempotent()
    {
        var buyer = await EmailBuyer();
        using var buyerClient = buyer.Client;
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var token = await db.Set<ProductEmailSubscription>()
            .Where(x => x.BuyerId == buyer.Owner)
            .Select(x => x.UnsubscribeToken)
            .SingleAsync();
        using var guest = factory.NewClient();
        var path = "/api/v1/product-emails/unsubscribe/" + token;
        Assert.Equal(HttpStatusCode.OK, (await guest.GetAsync(path)).StatusCode);
        Assert.True((await buyerClient.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!.Enabled);
        Assert.Equal(HttpStatusCode.OK, (await guest.PostAsync(path, null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await guest.PostAsync(path, null)).StatusCode);
        Assert.False((await buyerClient.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!.Enabled);
    }

    [Fact]
    public async Task ProductEmails_CancelAfterOptOut_AndStopRetriesBeforeIdempotencyExpires()
    {
        var seller = await Account();
        using var sellerClient = seller.Client;
        await Profile(sellerClient);
        var buyer = await EmailBuyer();
        using var buyerClient = buyer.Client;
        await Publish(sellerClient, await Create(sellerClient));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var clock = new DigestClock();
        var service = Digests(db, clock);
        var sender = new DigestSender { Fail = true };
        await service.BuildQueuedAsync(default);
        await service.SendDueAsync(sender, default);
        var digest = await db.Set<ProductEmailDigest>().SingleAsync(x => x.BuyerId == buyer.Owner);
        clock.Now = clock.Now.AddHours(23);
        await service.SendDueAsync(sender, default);
        Assert.Equal("Unknown", digest.State);
        Assert.Single(sender.Calls, x => x.Id == digest.Id);
        await Publish(sellerClient, await Create(sellerClient));
        using var guest = factory.NewClient();
        Assert.Equal(
            HttpStatusCode.OK,
            (await guest.PostAsync($"/api/v1/product-emails/unsubscribe/{digest.SubscriptionToken}", null)).StatusCode
        );
        Assert.False(
            await db.Set<ProductDigestItem>()
                .AsNoTracking()
                .AnyAsync(x => x.BuyerId == buyer.Owner && x.State == "Pending")
        );
    }

    [Fact]
    public async Task ProductEmails_CompletedPurchasesSupplementInterests_AndExcludeIncompleteOrders()
    {
        var seller = await Account();
        using var sellerClient = seller.Client;
        var profile = await Profile(sellerClient);
        var buyer = await EmailBuyer("rice");
        using var buyerClient = buyer.Client;
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var rfq = new Rfq
        {
            BuyerId = buyer.Owner,
            SellerProfileId = profile.Profile.Id,
            BuyerName = "Buyer",
            SellerName = "Seller",
            Subject = "Purchase",
            RequestKey = Guid.NewGuid(),
            RequestFingerprint = new string('A', 64),
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        db.Add(rfq);
        db.Add(
            new SalesDocument
            {
                OrganizationId = seller.Owner,
                BuyerId = buyer.Owner,
                SellerProfileId = profile.Profile.Id,
                RfqId = rfq.Id,
                Kind = "Order",
                State = "Closed",
                Number = "EMAIL-" + Guid.NewGuid().ToString("N"),
                CompletedAt = DateTimeOffset.UtcNow,
                Lines =
                [
                    new()
                    {
                        Name = "Coffee",
                        PurchasedCategoryCode = "coffee",
                        Quantity = 1,
                        CompletedAcceptedQuantity = 1,
                    },
                ],
            }
        );
        db.Add(
            new SalesDocument
            {
                OrganizationId = seller.Owner,
                BuyerId = buyer.Owner,
                SellerProfileId = profile.Profile.Id,
                RfqId = rfq.Id,
                Kind = "Order",
                State = "Confirmed",
                Number = "EMAIL-" + Guid.NewGuid().ToString("N"),
                Lines =
                [
                    new()
                    {
                        Name = "Pepper",
                        PurchasedCategoryCode = "pepper",
                        Quantity = 1,
                        CompletedAcceptedQuantity = 1,
                    },
                ],
            }
        );
        await db.SaveChangesAsync();
        var settings = (await buyerClient.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!;
        Assert.Equal(new[] { "coffee", "rice" }, settings.Categories);
        var product = await Create(sellerClient);
        await Publish(sellerClient, product);
        Assert.True(
            await db.Set<ProductDigestItem>()
                .AnyAsync(x => x.ProductId == product.Product.Id && x.BuyerId == buyer.Owner)
        );
    }

    [Fact]
    public async Task ProductEmails_MatchesProductsInSubmittedRfqs_AndIgnoresDraftsAndCancelledRequests()
    {
        var seller = await Account();
        using var sellerClient = seller.Client;
        var profile = await Profile(sellerClient);
        var inquiry = await EmailBuyer("rice");
        using var inquiryClient = inquiry.Client;
        var draft = await EmailBuyer("rice");
        using var draftClient = draft.Client;
        var cancelled = await EmailBuyer("rice");
        using var cancelledClient = cancelled.Client;

        var original = await Create(sellerClient, Body("Coffee from the previous harvest"));
        Assert.Equal(HttpStatusCode.OK, (await Publish(sellerClient, original)).StatusCode);
        var items = new RfqItemRequest[]
        {
            new()
            {
                ProductId = original.Product.Id,
                Name = "Coffee",
                Quantity = 3,
                Unit = "tons",
            },
        };
        var submitted = await inquiryClient.PostAsJsonAsync(
            "/api/v1/rfqs",
            new CreateRfqRequest
            {
                SellerId = profile.Profile.Id,
                RequestKey = Guid.NewGuid(),
                Subject = "Coffee inquiry",
                Message = "Please send a quote for this product.",
                Terms = new() { Destination = "Hamburg" },
                Items = items,
            }
        );
        Assert.True(submitted.IsSuccessStatusCode, await submitted.Content.ReadAsStringAsync());

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        foreach (
            var (buyer, status, submittedAt) in new[]
            {
                (draft.Owner, "Draft", (DateTimeOffset?)null),
                (cancelled.Owner, "Cancelled", DateTimeOffset.UtcNow),
            }
        )
        {
            db.Add(
                new Rfq
                {
                    BuyerId = buyer,
                    SellerProfileId = profile.Profile.Id,
                    Subject = "Coffee inquiry",
                    RequestKey = Guid.NewGuid(),
                    ItemsJson = JsonSerializer.Serialize(items),
                    Status = status,
                    SubmittedAt = submittedAt,
                }
            );
        }
        await db.SaveChangesAsync();

        var anotherSeller = await Account();
        using var anotherSellerClient = anotherSeller.Client;
        await Profile(anotherSellerClient);
        var matching = await Create(anotherSellerClient, Body("Coffee from the new harvest"));
        Assert.Equal(HttpStatusCode.OK, (await Publish(anotherSellerClient, matching)).StatusCode);
        var recipients = await db.Set<ProductDigestItem>()
            .Where(x => x.ProductId == matching.Product.Id)
            .Select(x => x.BuyerId)
            .ToListAsync();
        Assert.Contains(inquiry.Owner, recipients);
        Assert.DoesNotContain(draft.Owner, recipients);
        Assert.DoesNotContain(cancelled.Owner, recipients);
    }

    [Fact]
    public async Task ProductEmails_PublishedBeforeNineIsDueImmediately_AndPermanentFailureIsNotRetried()
    {
        var seller = await Account();
        using var sellerClient = seller.Client;
        await Profile(sellerClient);
        var buyer = await EmailBuyer();
        using var buyerClient = buyer.Client;
        var product = await Create(sellerClient);
        await Publish(sellerClient, product);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var clock = new DigestClock { Now = new(2031, 1, 10, 1, 0, 0, TimeSpan.Zero) };
        var service = Digests(db, clock);
        await db.Set<ProductDigestItem>()
            .Where(x => x.BuyerId == buyer.Owner)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, clock.Now));
        await service.BuildQueuedAsync(default);
        var digest = await db.Set<ProductEmailDigest>().SingleAsync(x => x.BuyerId == buyer.Owner);
        Assert.Equal(clock.Now, digest.NextAttemptAt);
        var sender = new DigestSender { Fail = true, Permanent = true };
        await service.SendDueAsync(sender, default);
        clock.Now = clock.Now.AddHours(1);
        await service.SendDueAsync(sender, default);
        Assert.Equal("Failed", digest.State);
        Assert.Single(sender.Calls, x => x.Id == digest.Id);
    }

    [Fact]
    public async Task ProductEmails_ConcurrentWorkersUseDatabaseLock_AndDeliverOneDigest()
    {
        var seller = await Account();
        using var sellerClient = seller.Client;
        await Profile(sellerClient);
        var buyer = await EmailBuyer();
        using var buyerClient = buyer.Client;
        await Publish(sellerClient, await Create(sellerClient));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var clock = new DigestClock();
        var sender = new BlockingDigestSender();
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["ProductEmail:WebsiteUrl"] = "https://vygo.example",
                    ["ProductEmail:PublicApiUrl"] = "https://api.vygo.example",
                    ["ProductEmail:From"] = "VYGO <news@vygo.example>",
                }
            )
            .Build();
        var services = new ServiceCollection();
        services.AddSingleton<IConfiguration>(configuration);
        services.AddSingleton<TimeProvider>(clock);
        services.AddSingleton<IProductDigestSender>(sender);
        services.AddScoped<ProductDigestService>();
        services.AddDbContext<VygoDbContext>(options => options.UseSqlServer(db.Database.GetConnectionString()));
        using var provider = services.BuildServiceProvider();
        var scopes = provider.GetRequiredService<IServiceScopeFactory>();
        var first = new ProductDigestWorker(scopes, new(), configuration, NullLogger<ProductDigestWorker>.Instance);
        var second = new ProductDigestWorker(scopes, new(), configuration, NullLogger<ProductDigestWorker>.Instance);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var processing = first.RunOnceAsync(timeout.Token);
        try
        {
            await sender.Entered.Task.WaitAsync(timeout.Token);
            await second.RunOnceAsync(timeout.Token);
            Assert.Single(sender.Calls);
        }
        finally
        {
            sender.Release.TrySetResult();
            await processing;
        }
        var digest = await db.Set<ProductEmailDigest>().AsNoTracking().SingleAsync(x => x.BuyerId == buyer.Owner);
        Assert.Equal("Sent", digest.State);
        Assert.Single(sender.Calls, id => id == digest.Id);
    }

    [Theory]
    [InlineData("2031-01-09T23:59:59+07:00", "2031-01-09")]
    [InlineData("2031-01-10T00:00:00+07:00", "2031-01-10")]
    public void ProductEmails_DayUsesVietnamTime(string now, string expected) =>
        Assert.Equal(DateOnly.Parse(expected), ProductDigestService.LocalDay(DateTimeOffset.Parse(now)));
}
