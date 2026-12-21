using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Banking.Contracts;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Banking.Services;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task SePayWebhook_VerifiedLiveTransferCreditsOnlyItsSellerAndOnlyOnce()
    {
        var first = await Seed();
        var second = await Seed();
        var order = await ScheduledOrder(first);
        var otherOrder = await ScheduledOrder(second);
        await BankAccount(first.Seller);
        var sandboxRequest = await BankCall(s => s.CreateBankPaymentAsync(
            first.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default));
        var firstAccountId = Guid.NewGuid();
        var secondAccountId = Guid.NewGuid();
        var verifiedId = Guid.NewGuid();
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["SePayWebhooks:Enabled"] = "true",
            [$"SePayWebhooks:Sellers:{first.Seller}:BankAccountId"] = firstAccountId.ToString(),
            [$"SePayWebhooks:Sellers:{first.Seller}:ApiToken"] = "test-first-token",
            [$"SePayWebhooks:Sellers:{first.Seller}:WebhookApiKey"] = "test-first-key",
            [$"SePayWebhooks:Sellers:{second.Seller}:BankAccountId"] = secondAccountId.ToString(),
            [$"SePayWebhooks:Sellers:{second.Seller}:ApiToken"] = "test-second-token",
            [$"SePayWebhooks:Sellers:{second.Seller}:WebhookApiKey"] = "test-second-key",
        }).Build();
        var settings = new SePayWebhookSettings(config);
        var date = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7))
            .ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
        string memo = "";
        using var http = new HttpClient(new SePayTestHandler(request =>
        {
            var uri = request.RequestUri!;
            if (uri.AbsolutePath == "/v2/transactions")
            {
                Assert.Equal("test-first-token", request.Headers.Authorization!.Parameter);
                var query = QueryHelpers.ParseQuery(uri.Query);
                Assert.Equal(firstAccountId.ToString(), query["bank_account_id"].ToString());
                Assert.Equal("FT123", query["reference_number"].ToString());
                return new { status = "success", data = new[] { new
                {
                    id = verifiedId, bank_account_id = firstAccountId, account_number = "0123456789",
                    transaction_date = date, reference_number = "FT123", transfer_type = "in",
                    amount_in = 3000, amount_out = 0, transaction_content = memo,
                } } };
            }
            var firstSeller = uri.AbsolutePath.EndsWith(firstAccountId.ToString(), StringComparison.Ordinal);
            Assert.Equal(firstSeller ? "test-first-token" : "test-second-token", request.Headers.Authorization!.Parameter);
            return new { status = "success", data = new
            {
                id = firstSeller ? firstAccountId : secondAccountId, active = true, va_only = false,
                account_number = firstSeller ? "0123456789" : "0987654321", bank_bin = "970422",
                account_holder_name = "SELLER", bank_short_name = "MBBank",
            } };
        })) { BaseAddress = new Uri("https://userapi.sepay.vn/v2/") };
        var client = new SePayWebhookClient(http, settings);
        Assert.True(client.Authenticate(first.Seller, "Apikey test-first-key"));
        Assert.False(client.Authenticate(second.Seller, "Apikey test-first-key"));

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        foreach (var profile in await db.SellerProfiles.Where(x => x.OwnerUserId == first.Seller || x.OwnerUserId == second.Seller).ToArrayAsync())
        {
            profile.TrustLevel = 1;
            profile.VerifiedAt = DateTimeOffset.UtcNow;
        }
        await db.SaveChangesAsync();
        var bankAccounts = new BankAccountService(db, scope.ServiceProvider.GetRequiredService<IBankHubClient>(), config, settings, client);
        var sales = new SalesService(db, settings, bankAccounts);
        Assert.True((await sales.BankPaymentsAsync(first.Buyer, order.Id, false, default)).HasActiveAccount);
        Assert.True((await sales.BankPaymentsAsync(second.Buyer, otherOrder.Id, false, default)).HasActiveAccount);
        var payment = await sales.CreateBankPaymentAsync(first.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default);
        var other = await sales.CreateBankPaymentAsync(second.Buyer, otherOrder.Id, otherOrder.PaymentSchedule!.Installments[0].Key, default);
        Assert.Equal("0123456789", payment.AccountNumber);
        Assert.Equal("0987654321", other.AccountNumber);
        Assert.NotEqual(sandboxRequest.Id, payment.Id);
        Assert.Equal("Superseded", (await db.Set<BankPaymentRequest>().FindAsync(sandboxRequest.Id))!.Status);
        memo = payment.TransferMemo;
        JsonElement Payload(long id, int amount = 3000) => JsonSerializer.SerializeToElement(new
        {
            id, referenceCode = "FT123", accountNumber = payment.AccountNumber, transferType = "in",
            transferAmount = amount, transactionDate = date, content = other.TransferMemo,
        });
        var payload = Payload(811);
        var unverified = await Assert.ThrowsAsync<TradeException>(() => client.VerifyAsync(first.Seller, Payload(811, 4000), default));
        Assert.Equal("SEPAY_TRANSACTION_UNVERIFIED", unverified.Code);
        var inbox = new BankWebhookService(db, config);
        await inbox.EnqueueSePayWebhookAsync(first.Seller, payload, default);
        await inbox.EnqueueSePayWebhookAsync(first.Seller, payload, default);
        var item = await db.Set<BankWebhookInbox>().SingleAsync(x => x.DedupKey == $"sepay-webhook:{first.Seller:N}:811");
        var credit = await client.VerifyAsync(first.Seller, payload, default);
        Assert.Equal(payment.PaymentCode, credit.PaymentCode);
        Assert.True(await sales.ProcessBankInboxAsync(default, item.Id, credit));
        Assert.False(await sales.ProcessBankInboxAsync(default, item.Id, credit));
        await inbox.EnqueueSePayWebhookAsync(first.Seller, Payload(812), default);
        var replay = await db.Set<BankWebhookInbox>().SingleAsync(x => x.DedupKey == $"sepay-webhook:{first.Seller:N}:812");
        Assert.True(await sales.ProcessBankInboxAsync(default, replay.Id, credit));
        Assert.Equal(3000, (await Call(s => s.GetAsync(first.Buyer, order.Id, default))).Money!.NetReceived);
        Assert.Equal(0, (await Call(s => s.GetAsync(second.Buyer, otherOrder.Id, default))).Money!.NetReceived);
        var allocation = await db.Set<BankPaymentAllocation>().SingleAsync(x => x.PaymentRequestId == payment.Id);
        Assert.Equal("SePayWebhooks", (await Call(s => s.GetAsync(first.Buyer, allocation.SalesPaymentId, default))).PaymentSource);
    }

    private sealed class SePayTestHandler(Func<HttpRequestMessage, object> response) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(response(request)) });
    }
}
