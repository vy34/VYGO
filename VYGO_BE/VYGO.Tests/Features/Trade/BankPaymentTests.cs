using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Banking.Contracts;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Banking.Services;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private async Task<T> BankCall<T>(Func<SalesService, Task<T>> task)
    {
        using var scope = factory.Services.CreateScope();
        return await task(scope.ServiceProvider.GetRequiredService<SalesService>());
    }

    private async Task<SellerBankAccount> BankAccount(Guid seller, bool makeDefault = true)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var company = await db.Set<BankCompany>().SingleOrDefaultAsync(x => x.SellerId == seller);
        if (company == null)
        {
            company = new() { SellerId = seller, CompanyXid = Guid.NewGuid().ToString() };
            db.Add(company);
        }
        var account = new SellerBankAccount
        {
            SellerId = seller,
            CompanyXid = company.CompanyXid,
            BankAccountXid = Guid.NewGuid().ToString(),
            AccountNumber = "123456789",
            AccountHolder = "SELLER",
            BankName = "MBBank",
            BankBin = "970422",
            Status = "Active",
            IsDefault = makeDefault,
            VerifiedAt = DateTimeOffset.UtcNow,
        };
        db.Add(account);
        await db.SaveChangesAsync();
        return account;
    }

    private static JsonElement BankPayload(
        SellerBankAccount bank,
        string code,
        decimal amount,
        string? transaction = null,
        string direction = "credit",
        DateTimeOffset? occurred = null,
        string? content = null
    ) =>
        JsonSerializer.SerializeToElement(
            new
            {
                transaction_id = transaction ?? Guid.NewGuid().ToString(),
                bank_account_xid = bank.BankAccountXid,
                account_number = bank.AccountNumber,
                content = content ?? "Transfer " + code,
                payment_code = code,
                amount,
                transfer_type = direction,
                transaction_date = (occurred ?? DateTimeOffset.UtcNow).ToString("O"),
            }
        );

    private async Task IngestBank(JsonElement payload)
    {
        using (var scope = factory.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<BankWebhookService>().EnqueueAsync(payload, false, default);
        await BankCall(s => s.ProcessBankInboxAsync(default));
    }

    [Fact]
    public async Task BankPayments_AllowDepositBeforeDeadline_ButRejectUntriggeredReceiptMilestones()
    {
        var f = await Seed();
        var order = await Order(f);
        var bank = await BankAccount(f.Seller);
        var terms = DepositSchedule() with
        {
            Lines =
            [
                new()
                {
                    Label = "Deposit",
                    AmountType = "Percentage",
                    Value = 30,
                    Days = 3,
                    RequiredBeforeDelivery = true,
                },
                new()
                {
                    Label = "Balance",
                    Trigger = "FullReceipt",
                    Days = 0,
                },
            ],
        };
        order = await Schedule(f.Seller, order, "Propose", terms);
        await Error(
            "BANK_PAYMENT_UNAVAILABLE",
            () => BankCall(s => s.CreateBankPaymentAsync(f.Buyer, order.Id, terms.Lines[0].Id.ToString("N"), default))
        );
        order = await Schedule(f.Buyer, order, "Accept");
        var deposit = order.PaymentSchedule!.Installments[0];
        Assert.True(deposit.DueOn > order.PaymentSchedule.Today);
        Assert.Equal(0, order.PaymentSchedule.Due);
        var balance = order.PaymentSchedule.Installments[1];
        Assert.Null(balance.DueOn);
        await Error(
            "PAYMENT_NOT_DUE",
            () => BankCall(s => s.CreateBankPaymentAsync(f.Buyer, order.Id, balance.Key, default))
        );

        var request = await BankCall(s => s.CreateBankPaymentAsync(f.Buyer, order.Id, deposit.Key, default));
        Assert.Equal(3000, request.ExpectedAmount);
        Assert.Contains("amount=3000", request.QrImageUrl);
        var context = await BankCall(s => s.BankPaymentsAsync(f.Buyer, order.Id, true, default));
        Assert.Equal(request.QrImageUrl, Assert.Single(context.Requests).QrImageUrl);
        Assert.Equal(
            request.Id,
            (await BankCall(s => s.CreateBankPaymentAsync(f.Buyer, order.Id, deposit.Key, default))).Id
        );
        await IngestBank(BankPayload(bank, request.PaymentCode, 3000));
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(3000, order.Money!.NetReceived);
        Assert.Equal(0, order.PaymentSchedule!.BeforeDeliveryOutstanding);
        Assert.Equal(0, order.PaymentSchedule.Installments[0].Outstanding);
        Assert.Equal(deposit.DueOn, order.PaymentSchedule.Installments[0].DueOn);
        Assert.Null(order.PaymentSchedule.Installments[1].DueOn);
        Assert.Null(
            Assert
                .Single((await BankCall(s => s.BankPaymentsAsync(f.Buyer, order.Id, true, default))).Requests)
                .QrImageUrl
        );
        await Error(
            "BANK_PAYMENT_UNAVAILABLE",
            () => BankCall(s => s.CreateBankPaymentAsync(f.Buyer, order.Id, deposit.Key, default))
        );
    }

    [Fact]
    public async Task BankPayments_PartialAndExcessTransfers_UpdateExistingLedgerExactlyOnce()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var bank = await BankAccount(f.Seller);
        var request = await BankCall(s =>
            s.CreateBankPaymentAsync(f.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default)
        );
        Assert.Equal(3000, request.ExpectedAmount);
        Assert.Contains("amount=3000", request.QrImageUrl);
        Assert.Matches($"^VYGO {order.Number.Replace("-", "")} D1 [A-F0-9]{{12}}$", request.PaymentCode);
        Assert.Equal($"Thanh toan tien coc 30% don hang {order.Number}", request.TransferMemo);
        Assert.Contains("-print.svg?", request.QrImageUrl);
        Assert.Contains("addInfo=" + Uri.EscapeDataString(request.TransferMemo), request.QrImageUrl);
        Assert.Equal(
            request.Id,
            (await BankCall(s => s.CreateBankPaymentAsync(f.Buyer, order.Id, request.InstallmentKey, default))).Id
        );
        var first = BankPayload(
            bank,
            "",
            1000,
            content: "Transfer " + request.TransferMemo.Replace(" ", "").ToUpperInvariant()
        );
        await IngestBank(first);
        await IngestBank(first);
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(1000, order.Money!.NetReceived);
        Assert.Equal(1000, order.PaymentSchedule!.Installments[0].Received);
        var partial = Assert.Single(
            (await BankCall(s => s.BankPaymentsAsync(f.Buyer, order.Id, true, default))).Requests
        );
        Assert.Equal("PartiallyPaid", partial.Status);
        Assert.Equal(2000, partial.RemainingAmount);
        Assert.Contains("amount=2000", partial.QrImageUrl);
        await IngestBank(BankPayload(bank, request.PaymentCode, 2500));
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(3000, order.Money!.NetReceived);
        Assert.Equal(0, order.PaymentSchedule!.BeforeDeliveryOutstanding);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var transactions = await db.Set<BankTransaction>().Where(x => x.PaymentRequestId == request.Id).ToArrayAsync();
        Assert.Equal(2, transactions.Length);
        Assert.Equal(3000, transactions.Sum(x => x.AllocatedAmount));
        Assert.Contains(transactions, x => x.ReviewReason == "EXCESS_AMOUNT" && x.Amount - x.AllocatedAmount == 500);
        var allocations = await db.Set<BankPaymentAllocation>()
            .Where(x => x.PaymentRequestId == request.Id)
            .ToArrayAsync();
        Assert.Equal(2, allocations.Length);
        foreach (var allocation in allocations)
        {
            var receipt = await Call(s => s.GetAsync(f.Buyer, allocation.SalesPaymentId, default));
            Assert.Equal("Confirmed", receipt.State);
            Assert.Equal("SePayBankHub", receipt.PaymentSource);
            Assert.Empty(receipt.Files);
        }
        Assert.Equal(2, await db.Set<BankOutboxMessage>().CountAsync(x => x.OrderId == order.Id));
        Assert.True(await db.Set<MarketplaceNotice>().AnyAsync(x => x.UserId == f.Seller && x.DocumentId == order.Id));
    }

    [Fact]
    public async Task BankPayments_IsolateSellersAndAccounts_AndRejectUntrustedMatching()
    {
        var f = await Seed();
        var other = await Seed();
        var order = await ScheduledOrder(f);
        var bank = await BankAccount(f.Seller);
        var secondAccount = await BankAccount(f.Seller, false);
        var foreign = await BankAccount(other.Seller);
        var request = await BankCall(s =>
            s.CreateBankPaymentAsync(f.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default)
        );
        await Error("SALES_NOT_FOUND", () => BankCall(s => s.BankPaymentsAsync(other.Buyer, order.Id, true, default)));
        await Error(
            "SALES_NOT_FOUND",
            () => BankCall(s => s.CreateBankPaymentAsync(other.Seller, order.Id, request.InstallmentKey, default))
        );
        await IngestBank(BankPayload(foreign, request.PaymentCode, 3000));
        await IngestBank(BankPayload(secondAccount, request.PaymentCode, 3000));
        await IngestBank(BankPayload(bank, "UNKNOWN", 3000));
        await IngestBank(BankPayload(bank, request.PaymentCode, 3000, direction: "debit"));
        Assert.Equal(0, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
        var otherOrder = await ScheduledOrder(other);
        var otherRequest = await BankCall(s =>
            s.CreateBankPaymentAsync(
                other.Buyer,
                otherOrder.Id,
                otherOrder.PaymentSchedule!.Installments[0].Key,
                default
            )
        );
        await Task.WhenAll(
            IngestBank(BankPayload(bank, "", 3000, content: request.TransferMemo)),
            IngestBank(BankPayload(foreign, "", 3000, content: otherRequest.TransferMemo))
        );
        // Drain remaining durable work when concurrent consumers race for the same head.
        while (await BankCall(s => s.ProcessBankInboxAsync(default))) { }
        Assert.Equal(3000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
        Assert.Equal(3000, (await Call(s => s.GetAsync(other.Buyer, otherOrder.Id, default))).Money!.NetReceived);
    }

    [Fact]
    public async Task BankPayments_HumanMemoUpgradePreservesIssuedCodeAndReconcilesBothFormats()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var bank = await BankAccount(f.Seller);
        var request = await BankCall(s =>
            s.CreateBankPaymentAsync(f.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default)
        );
        var legacyCode = "VYGO" + Guid.NewGuid().ToString("N")[..24].ToUpperInvariant();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var saved = await db.Set<BankPaymentRequest>().SingleAsync(r => r.Id == request.Id);
            saved.PaymentCode = legacyCode;
            saved.TransferMemo = "";
            await db.SaveChangesAsync();
        }
        var upgraded = await BankCall(s =>
            s.CreateBankPaymentAsync(f.Buyer, order.Id, request.InstallmentKey, default)
        );
        Assert.Equal(request.Id, upgraded.Id);
        Assert.Equal(legacyCode, upgraded.PaymentCode);
        Assert.Equal($"Thanh toan tien coc 30% don hang {order.Number}", upgraded.TransferMemo);
        Assert.Contains("addInfo=" + Uri.EscapeDataString(upgraded.TransferMemo), upgraded.QrImageUrl);
        await IngestBank(BankPayload(bank, legacyCode, 1000));
        await IngestBank(BankPayload(bank, "", 2000, content: $"Thanh toán tiền cọc 30% đơn hàng {order.Number}"));
        Assert.Equal(3000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
    }

    [Fact]
    public async Task BankPayments_AmbiguousHumanMemoAfterScheduleChangeRequiresReview()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var bank = await BankAccount(f.Seller);
        var previous = await BankCall(s =>
            s.CreateBankPaymentAsync(f.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default)
        );
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        order = await Schedule(f.Seller, order, "Propose", DepositSchedule());
        order = await Schedule(f.Buyer, order, "Accept");
        var current = await BankCall(s =>
            s.CreateBankPaymentAsync(f.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default)
        );
        Assert.Equal(previous.TransferMemo, current.TransferMemo);
        var transaction = Guid.NewGuid().ToString();
        await IngestBank(BankPayload(bank, "", 3000, transaction, content: current.TransferMemo));
        Assert.Equal(0, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(
            "PAYMENT_MEMO_AMBIGUOUS",
            (await db.Set<BankTransaction>().SingleAsync(t => t.TransactionId == transaction)).ReviewReason
        );
        await IngestBank(BankPayload(bank, current.PaymentCode, 3000));
        Assert.Equal(3000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
    }

    [Fact]
    public async Task BankPayments_ConcurrentDuplicatesAndSeparateTransfers_NeverExceedInstallment()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var bank = await BankAccount(f.Seller);
        var requests = await Task.WhenAll(
            Enumerable
                .Range(0, 4)
                .Select(_ =>
                    BankCall(s =>
                        s.CreateBankPaymentAsync(f.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default)
                    )
                )
        );
        Assert.Single(requests.Select(r => r.Id).Distinct());
        var request = requests[0];
        var duplicate = BankPayload(bank, request.PaymentCode, 1000);
        await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => IngestBank(duplicate)));
        await Task.WhenAll(
            Enumerable.Range(0, 3).Select(_ => IngestBank(BankPayload(bank, request.PaymentCode, 1000)))
        );
        while (await BankCall(s => s.ProcessBankInboxAsync(default))) { }
        Assert.Equal(3000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(
            3000,
            await db.Set<BankPaymentAllocation>().Where(x => x.PaymentRequestId == request.Id).SumAsync(x => x.Amount)
        );
    }

    [Fact]
    public async Task BankPayments_ReviewExpiredAndChangedSchedules_ButAcceptDelayedNotificationWithinValidity()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var bank = await BankAccount(f.Seller);
        var request = await BankCall(s =>
            s.CreateBankPaymentAsync(f.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default)
        );
        await IngestBank(BankPayload(bank, request.PaymentCode, 1000, occurred: DateTimeOffset.UtcNow.AddDays(-2)));
        Assert.Equal(0, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
        // Notification delivered after expiration; the actual bank timestamp was within the original window.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var r = await db.Set<BankPaymentRequest>().SingleAsync(x => x.Id == request.Id);
            r.CreatedAt = DateTimeOffset.UtcNow.AddDays(-2);
            r.ExpiresAt = DateTimeOffset.UtcNow.AddDays(-1);
            await db.SaveChangesAsync();
        }
        await IngestBank(BankPayload(bank, request.PaymentCode, 1000, occurred: DateTimeOffset.UtcNow.AddHours(-36)));
        Assert.Equal(1000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
        await IngestBank(BankPayload(bank, request.PaymentCode, 1000)); // actually transferred after expiration
        Assert.Equal(1000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        order = await Schedule(f.Seller, order, "Propose", DepositSchedule());
        order = await Schedule(f.Buyer, order, "Accept");
        await IngestBank(BankPayload(bank, request.PaymentCode, 1000, occurred: DateTimeOffset.UtcNow.AddHours(-36)));
        Assert.Equal(1000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
    }

    [Fact]
    public async Task BankPayments_ManualDeclarationsRequireReview_InsteadOfDuplicateReceipt()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var bank = await BankAccount(f.Seller);
        var request = await BankCall(s =>
            s.CreateBankPaymentAsync(f.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default)
        );
        await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 1000));
        var payload = BankPayload(bank, request.PaymentCode, 1000);
        await IngestBank(payload);
        Assert.Equal(0, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(
            "MANUAL_PAYMENT_PENDING",
            (
                await db.Set<BankTransaction>()
                    .SingleAsync(x => x.TransactionId == BankHubPayload.Text(payload, "transaction_id"))
            ).ReviewReason
        );
    }

    [Fact]
    public async Task BankPayments_ManualConfirmationCannotReuseAnAlreadyAllocatedBankTransaction()
    {
        var f = await Seed();
        var order = await ScheduledOrder(f);
        var bank = await BankAccount(f.Seller);
        var request = await BankCall(s =>
            s.CreateBankPaymentAsync(f.Buyer, order.Id, order.PaymentSchedule!.Installments[0].Key, default)
        );
        var id = Guid.NewGuid().ToString();
        await IngestBank(BankPayload(bank, request.PaymentCode, 1000, id));
        var input = new SaveSalesRequest
        {
            RequestKey = Guid.NewGuid(),
            RfqId = f.Rfq,
            SourceId = order.Id,
            Kind = "Payment",
            Currency = "VND",
            PaidAmount = 1000,
            ExternalReference = id,
            Issuer = "MBBank manual",
        };
        var manual = await CashWithEvidence(f.Seller, input);
        await Error("BANK_TRANSACTION_ALREADY_ALLOCATED", () => Act(f.Seller, manual, "Confirm"));
        Assert.Equal(1000, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
    }

    [Fact]
    public async Task BankAccounts_HostedLinkCannotActivateAccounts_OnlyProviderSyncCan_AndDefaultIsScoped()
    {
        var f = await Seed();
        var fake = new FakeBankHub();
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["BankHub:Enabled"] = "true" })
            .Build();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var profile = await db.SellerProfiles.SingleAsync(x => x.OwnerUserId == f.Seller);
            profile.TrustLevel = 1;
            profile.VerifiedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
            var service = new BankAccountService(db, fake, config);
            var link = await service.LinkAsync(f.Seller, null, default);
            Assert.StartsWith("https://", link.HostedLinkUrl);
            Assert.Empty(await service.ListAsync(f.Seller, default));
        }
        var company = fake.Company;
        object Remote(string xid, string owner, string active = "1") =>
            new
            {
                xid,
                company_xid = owner,
                account_number = "123456789",
                account_holder_name = "SELLER",
                bank_bin = "970422",
                brand_name = "MBBank",
                active,
                bank_api_connected = "1",
            };
        fake.Accounts =
        [
            JsonSerializer.SerializeToElement(Remote("bank-A", company)),
            JsonSerializer.SerializeToElement(Remote("bank-B", company)),
        ];
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var service = new BankAccountService(db, fake, config);
            await service.SyncAsync(f.Seller, default);
            var accounts = await service.ListAsync(f.Seller, default);
            Assert.Equal(2, accounts.Count);
            Assert.Single(accounts, x => x.IsDefault);
            Assert.All(accounts, a => Assert.Equal("•••• 6789", a.MaskedAccount));
            var second = accounts.Single(x => !x.IsDefault);
            await service.SetDefaultAsync(f.Seller, second.Id, default);
            Assert.Equal(second.Id, (await service.ListAsync(f.Seller, default)).Single(x => x.IsDefault).Id);
            await Error("BANK_ACCOUNT_NOT_FOUND", () => service.SetDefaultAsync(Guid.NewGuid(), second.Id, default));
        }
        fake.Accounts = [JsonSerializer.SerializeToElement(Remote("bank-A", "another-seller-company"))];
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var service = new BankAccountService(db, fake, config);
            await Error("BANK_COMPANY_REVIEW_REQUIRED", () => service.SyncAsync(f.Seller, default));
            Assert.Equal(2, (await service.ListAsync(f.Seller, default)).Count(x => x.Status == "Active"));
        }
        fake.Accounts =
        [
            JsonSerializer.SerializeToElement(Remote("bank-A", company, "0")),
            JsonSerializer.SerializeToElement(Remote("bank-B", company)),
        ];
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var service = new BankAccountService(db, fake, config);
            await service.SyncAsync(f.Seller, default);
            var inactive = (await service.ListAsync(f.Seller, default)).Single(x => x.Status != "Active");
            await Error("BANK_ACCOUNT_NOT_FOUND", () => service.SetDefaultAsync(f.Seller, inactive.Id, default));
        }
    }

    private sealed class FakeBankHub : IBankHubClient
    {
        public string Company { get; } = Guid.NewGuid().ToString();
        public IReadOnlyList<JsonElement> Accounts { get; set; } = [];

        public Task<string> EnsureCompanyAsync(Guid seller, CancellationToken ct) => Task.FromResult(Company);

        public Task<BankLinkResponseData> LinkAsync(
            string company,
            string purpose,
            string? account,
            CancellationToken ct,
            bool platform = false
        ) =>
            Task.FromResult(
                new BankLinkResponseData(
                    Guid.NewGuid().ToString(),
                    "https://bankhub.sepay.vn/test-link",
                    DateTimeOffset.UtcNow.AddMinutes(10)
                )
            );

        public Task<IReadOnlyList<JsonElement>> AccountsAsync(string company, CancellationToken ct) =>
            Task.FromResult(Accounts);

        public Task<IReadOnlyList<JsonElement>> TransactionsAsync(
            string company,
            DateTimeOffset from,
            DateTimeOffset through,
            CancellationToken ct
        ) => Task.FromResult<IReadOnlyList<JsonElement>>([]);
    }
}

public sealed class BankHubPayloadTests
{
    [Theory]
    [InlineData("Thanh toán tiền cọc 30% đơn hàng ORD-0000008", true)]
    [InlineData("IBFT THANHTOANTIENCOC30DONHANGORD0000008 NGUYEN A", true)]
    [InlineData("Thanh toan tien coc 30% don hang ORD-00000080", false)]
    [InlineData("Thanh toan tien coc 30% don hang ORD-0000008A", false)]
    [InlineData("Thanh toan tien coc 50% don hang ORD-0000008", false)]
    public void BankHub_HumanMemoMatchesAccentsAndWhitespaceWithoutMatchingAnotherOrder(string content, bool expected)
    {
        Assert.Equal(expected, BankHubPayload.ContainsMemo(content, "Thanh toan tien coc 30% don hang ORD-0000008"));
    }

    [Theory]
    [InlineData("VYGO ORD0000008 D1 1A2B3C4D5E6F", "")]
    [InlineData("vygoord0000008d11a2b3c4d5e6f", "")]
    [InlineData("VYGO  ORD0000008   D1  1A2B3C4D5E6F", "VYGOORD0000008D11A2B3C4D5E6F")]
    public void BankHub_ReadableMemoRecognizesBankWhitespaceAndCase(string content, string explicitCode)
    {
        var payload = JsonSerializer.SerializeToElement(
            new
            {
                transaction_id = "T1",
                bank_account_xid = "A1",
                account_number = "123",
                amount = 100,
                transfer_type = "credit",
                transaction_date = "2026-11-23 10:30:00",
                content,
                payment_code = explicitCode,
            }
        );
        Assert.Equal("VYGO ORD0000008 D1 1A2B3C4D5E6F", BankHubPayload.Parse(payload).PaymentCode);
    }

    [Theory]
    [InlineData("VYGO ORD0000008 D1 1A2B3C4D5E6F VYGOFFFFFFFFFFFFFFFFFFFFFFFF", "")]
    [InlineData("VYGO ORD0000008 D1 1A2B3C4D5E6F", "VYGO ORD0000008 D2 1A2B3C4D5E6F")]
    [InlineData("VYGO ORD0000008 D1 1A2B3C4D5E6F VYGO ORD0000008 D2 1A2B3C4D5E6F", "")]
    public void BankHub_ReadableMemoRejectsAmbiguousOrConflictingCodes(string content, string explicitCode)
    {
        var payload = JsonSerializer.SerializeToElement(
            new
            {
                transaction_id = "T1",
                bank_account_xid = "A1",
                account_number = "123",
                amount = 100,
                transfer_type = "credit",
                transaction_date = "2026-11-23 10:30:00",
                content,
                payment_code = explicitCode,
            }
        );
        Assert.Equal("AMBIGUOUS", BankHubPayload.Parse(payload).PaymentCode);
    }

    [Fact]
    public void BankHub_UsesDocumentedApiKeyHeaderAndFailsClosed()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["BankHub:Enabled"] = "true",
                    ["BankHub:IpnApiKey"] = "secret",
                    ["BankHub:EventSecretKey"] = "event-secret",
                }
            )
            .Build();
        var service = new BankWebhookService(null!, config);
        Assert.True(service.Authenticate("Apikey secret", false));
        Assert.False(service.Authenticate("Bearer secret", false));
        Assert.False(service.Authenticate("Apikey wrong", false));
        Assert.False(service.Authenticate("Apikey secret", true));
        Assert.False(service.Authenticate("Apikey event-secret", true));
        Assert.True(service.Authenticate("event-secret", true));
        config["BankHub:Enabled"] = "false";
        Assert.False(service.Authenticate("Apikey secret", false));
    }

    [Fact]
    public void BankHub_ParsesProviderTimezoneAndExactUnambiguousPaymentCode()
    {
        const string code = "VYGO0123456789ABCDEF01234567";
        var payload = JsonSerializer.SerializeToElement(
            new
            {
                transaction_id = "T1",
                bank_account_xid = "A1",
                account_number = "123",
                amount = 1234,
                transfer_type = "credit",
                transaction_date = "2026-11-23 10:30:00",
                content = "Transfer " + code,
            }
        );
        var parsed = BankHubPayload.Parse(payload);
        Assert.Equal(code, parsed.PaymentCode);
        Assert.Equal(TimeSpan.FromHours(7), parsed.OccurredAt.Offset);
        var ambiguous = JsonSerializer.SerializeToElement(
            new
            {
                transaction_id = "T1",
                bank_account_xid = "A1",
                account_number = "123",
                amount = 1234,
                transfer_type = "credit",
                transaction_date = "2026-11-23 10:30:00",
                content = code + " VYGOFFFFFFFFFFFFFFFFFFFFFFFF",
            }
        );
        Assert.Equal("AMBIGUOUS", BankHubPayload.Parse(ambiguous).PaymentCode);
        Assert.Throws<VYGO.Api.Features.Trade.Contracts.TradeException>(() => BankHubPayload.Date("2026-11-23 10:30"));
    }
}
