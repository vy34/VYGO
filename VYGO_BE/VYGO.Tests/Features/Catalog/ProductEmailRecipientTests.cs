using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class CatalogTests
{
    private static Task<HttpResponseMessage> ChangeRecipient(HttpClient client, string email) =>
        client.PostAsJsonAsync(
            "/api/v1/product-emails/recipient",
            new ChangeProductEmailRecipient { Email = email, Locale = "en" }
        );

    private static Task<HttpResponseMessage> ConfirmRecipient(HttpClient client, string code) =>
        client.PostAsJsonAsync(
            "/api/v1/product-emails/recipient/confirm",
            new ConfirmProductEmailRecipient { Code = code }
        );

    private async Task AllowNewsletterResend(Guid buyer)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        await db.Set<ProductEmailSubscription>()
            .Where(s => s.BuyerId == buyer)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.RecipientCodeSentAt, DateTimeOffset.UtcNow.AddMinutes(-2)));
    }

    [Fact]
    public async Task NewsletterRecipient_VerifiedChangeUpdatesDigestOnly_PausesOldAddressAndCancelsItsQueue()
    {
        var buyer = await EmailBuyer();
        using var client = buyer.Client;
        var seller = await Account();
        using var sellerClient = seller.Client;
        await Profile(sellerClient);
        await Publish(sellerClient, await Create(sellerClient));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var clock = new DigestClock();
        var service = Digests(db, clock);
        await service.BuildDailyAsync(default);
        var oldDigest = await db.Set<ProductEmailDigest>().SingleAsync(d => d.BuyerId == buyer.Owner);
        var original = await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails");
        var oldToken = await db.Set<ProductEmailSubscription>()
            .Where(s => s.BuyerId == buyer.Owner)
            .Select(s => s.UnsubscribeToken)
            .SingleAsync();
        var email = $"newsletter-{Guid.NewGuid():N}@example.test";
        var response = await ChangeRecipient(client, email);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var pending = (await response.Content.ReadFromJsonAsync<ProductEmailSettings>())!;
        Assert.Equal(original!.Recipient, pending.Recipient);
        Assert.Equal(email, pending.PendingRecipient);
        var sender = new DigestSender();
        await service.SendDueAsync(sender, default);
        Assert.DoesNotContain(sender.Calls, c => c.Id == oldDigest.Id);
        Assert.Equal(
            "Cancelled",
            (await db.Set<ProductEmailDigest>().AsNoTracking().SingleAsync(d => d.Id == oldDigest.Id)).State
        );
        var code = factory.NewsletterEmails.Codes[email];
        Assert.Equal(HttpStatusCode.OK, (await ConfirmRecipient(client, code)).StatusCode);
        var settings = (await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!;
        Assert.Equal(email, settings.Recipient);
        Assert.Null(settings.PendingRecipient);
        Assert.True(settings.Enabled);
        Assert.Equal(
            original.Recipient,
            await db.Users.Where(u => u.Id == buyer.Owner).Select(u => u.Email).SingleAsync()
        );
        using var guest = factory.NewClient();
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.PostAsync($"/api/v1/product-emails/unsubscribe/{oldToken}", null)).StatusCode
        );
        await Publish(sellerClient, await Create(sellerClient));
        clock.Now = clock.Now.AddDays(1);
        await service.BuildDailyAsync(default);
        await service.SendDueAsync(sender, default);
        Assert.Contains(
            await db.Set<ProductEmailDigest>().AsNoTracking().Where(d => d.BuyerId == buyer.Owner).ToListAsync(),
            d => d.Recipient == email && d.State == "Sent"
        );
        var json = await client.GetStringAsync("/api/v1/product-emails");
        Assert.DoesNotContain("recipientCode", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task NewsletterRecipient_RequiresBuyerRole_RejectsWrongExpiredAndExhaustedCodes()
    {
        using var guest = factory.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await ChangeRecipient(guest, "new@example.test")).StatusCode);
        var seller = await Account();
        using var sellerClient = seller.Client;
        Assert.Equal(HttpStatusCode.Forbidden, (await ChangeRecipient(sellerClient, "new@example.test")).StatusCode);
        var buyer = await EmailBuyer();
        using var client = buyer.Client;
        Assert.Equal(HttpStatusCode.BadRequest, (await ChangeRecipient(client, "invalid-email")).StatusCode);
        var email = $"verify-{Guid.NewGuid():N}@example.test";
        Assert.Equal(HttpStatusCode.OK, (await ChangeRecipient(client, email)).StatusCode);
        var code = factory.NewsletterEmails.Codes[email];
        var wrong = code == "000000" ? "111111" : "000000";
        var other = await EmailBuyer();
        using var otherClient = other.Client;
        Assert.Equal(HttpStatusCode.BadRequest, (await ConfirmRecipient(otherClient, code)).StatusCode);
        for (var i = 0; i < 5; i++)
            Assert.Equal(HttpStatusCode.BadRequest, (await ConfirmRecipient(client, wrong)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ConfirmRecipient(client, code)).StatusCode);
        await AllowNewsletterResend(buyer.Owner);
        Assert.Equal(HttpStatusCode.OK, (await ChangeRecipient(client, email)).StatusCode);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db.Set<ProductEmailSubscription>()
                .Where(s => s.BuyerId == buyer.Owner)
                .ExecuteUpdateAsync(s =>
                    s.SetProperty(x => x.RecipientCodeExpiresAt, DateTimeOffset.UtcNow.AddSeconds(-1))
                );
        }
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await ConfirmRecipient(client, factory.NewsletterEmails.Codes[email])).StatusCode
        );
    }

    [Fact]
    public async Task NewsletterRecipient_ResendInvalidatesOldCode_EnforcesCooldownAndHourlyLimit()
    {
        var buyer = await EmailBuyer();
        using var client = buyer.Client;
        var email = $"resend-{Guid.NewGuid():N}@example.test";
        Assert.Equal(HttpStatusCode.OK, (await ChangeRecipient(client, email)).StatusCode);
        var first = factory.NewsletterEmails.Codes[email];
        Assert.Equal(HttpStatusCode.TooManyRequests, (await ChangeRecipient(client, email)).StatusCode);
        await AllowNewsletterResend(buyer.Owner);
        Assert.Equal(HttpStatusCode.OK, (await ChangeRecipient(client, email)).StatusCode);
        Assert.NotEqual(first, factory.NewsletterEmails.Codes[email]);
        Assert.Equal(HttpStatusCode.BadRequest, (await ConfirmRecipient(client, first)).StatusCode);
        for (var i = 0; i < 3; i++)
        {
            await AllowNewsletterResend(buyer.Owner);
            Assert.Equal(HttpStatusCode.OK, (await ChangeRecipient(client, email)).StatusCode);
        }
        await AllowNewsletterResend(buyer.Owner);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await ChangeRecipient(client, email)).StatusCode);
    }

    [Fact]
    public async Task NewsletterRecipient_CancelRestoresCurrentAddress_VerificationDoesNotOptInOrChangeSignInEmail()
    {
        var buyer = await EmailBuyer(enabled: false);
        using var client = buyer.Client;
        var original = (await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!;
        var email = $"cancel-{Guid.NewGuid():N}@example.test";
        Assert.Equal(HttpStatusCode.OK, (await ChangeRecipient(client, email)).StatusCode);
        var firstCode = factory.NewsletterEmails.Codes[email];
        Assert.Equal(HttpStatusCode.OK, (await client.DeleteAsync("/api/v1/product-emails/recipient")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ConfirmRecipient(client, firstCode)).StatusCode);
        var cancelled = (await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!;
        Assert.Equal(original.Recipient, cancelled.Recipient);
        Assert.Null(cancelled.PendingRecipient);
        await AllowNewsletterResend(buyer.Owner);
        Assert.Equal(HttpStatusCode.OK, (await ChangeRecipient(client, email)).StatusCode);
        var response = await ConfirmRecipient(client, factory.NewsletterEmails.Codes[email]);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False((await response.Content.ReadFromJsonAsync<ProductEmailSettings>())!.Enabled);
    }

    [Fact]
    public async Task NewsletterRecipient_EmailFailureRollsBackRecipientAndQueueChanges()
    {
        var buyer = await EmailBuyer();
        using var client = buyer.Client;
        var original = (await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!;
        factory.NewsletterEmails.Fail = true;
        try
        {
            Assert.Equal(
                HttpStatusCode.ServiceUnavailable,
                (await ChangeRecipient(client, $"failure-{Guid.NewGuid():N}@example.test")).StatusCode
            );
        }
        finally
        {
            factory.NewsletterEmails.Fail = false;
        }
        var settings = (await client.GetFromJsonAsync<ProductEmailSettings>("/api/v1/product-emails"))!;
        Assert.Equal(original.Recipient, settings.Recipient);
        Assert.Null(settings.PendingRecipient);
        Assert.True(settings.Enabled);
    }
}
