using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Banking.Services;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private async Task<SellerBankAccount> PlatformCommissionBank(Guid admin)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var company = await db.Set<BankCompany>().SingleOrDefaultAsync(x => x.IsPlatform);
        SellerBankAccount bank;
        if (company == null)
        {
            bank = await BankAccount(admin);
            company = await db.Set<BankCompany>().SingleAsync(x => x.SellerId == admin);
            company.IsPlatform = true;
        }
        else
            bank = await db.Set<SellerBankAccount>().SingleAsync(x => x.SellerId == company.SellerId && x.IsDefault);
        bank.VerifiedAt = DateTimeOffset.UtcNow;
        // BankAccount returns a detached entity when the company was just created.
        if (db.Entry(bank).State == EntityState.Detached)
            db.Update(bank);
        await db.SaveChangesAsync();
        var settings = await Market(s => s.CommissionBankAsync(admin, "VND", default));
        await Market(s =>
            s.SaveCommissionBankAsync(
                admin,
                "VND",
                new()
                {
                    BankName = bank.BankName,
                    AccountNumber = bank.AccountNumber,
                    AccountHolder = bank.AccountHolder,
                    ExpectedVersion = settings?.Version ?? "",
                },
                default
            )
        );
        return bank;
    }

    [Fact]
    public async Task CommissionBank_PartialDuplicateAndExcessTransfers_UpdateFeeLedgerOnly()
    {
        var f = await CommissionDue();
        var bank = await PlatformCommissionBank(f.Admin);
        var request = await BankCall(s => s.CreateCommissionBankPaymentAsync(f.Seller, f.Order.Id, default));
        Assert.Equal(500, request.ExpectedAmount);
        Assert.Contains("VYGO HH " + f.Order.Number, request.TransferMemo);
        Assert.Contains(request.PaymentCode, request.TransferMemo);
        Assert.Equal(
            request.Id,
            (await BankCall(s => s.CreateCommissionBankPaymentAsync(f.Seller, f.Order.Id, default))).Id
        );
        var first = BankPayload(bank, "", 200, content: request.TransferMemo);
        await IngestBank(first);
        await IngestBank(first);
        var partial = await BankCall(s => s.CommissionBankPaymentsAsync(f.Seller, f.Order.Id, true, default));
        Assert.Equal(300, partial.Outstanding);
        Assert.Equal("PartiallyPaid", Assert.Single(partial.Requests).Status);
        Assert.Contains("amount=300", partial.Requests[0].QrImageUrl);
        await IngestBank(BankPayload(bank, request.PaymentCode, 400));
        var fee = await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default));
        Assert.Equal(500, fee.Paid);
        Assert.Equal(0, fee.Outstanding);
        Assert.Equal(2, fee.Receipts.Count);
        var paid = await BankCall(s => s.CommissionBankPaymentsAsync(f.Seller, f.Order.Id, true, default));
        Assert.Equal(0, paid.Outstanding);
        Assert.Equal("Paid", Assert.Single(paid.Requests).Status);
        Assert.Null(paid.Requests[0].QrImageUrl);
        Assert.Empty((await BankCall(s => s.BankPaymentsAsync(f.Buyer, f.Order.Id, true, default))).Requests);
        var buyerOrder = await Call(s => s.GetAsync(f.Buyer, f.Order.Id, default));
        Assert.Equal(10000, buyerOrder.Money!.NetReceived);
        Assert.DoesNotContain(buyerOrder.Events, e => e.Action.StartsWith("CommissionBank"));
        var history = await Market(s => s.CommissionPaymentsAsync(f.Seller, f.Order.Id, null, false, default));
        Assert.Equal(2, history.Count);
        Assert.All(
            history,
            p =>
            {
                Assert.Equal("Confirmed", p.State);
                Assert.Equal("SePayBankHub", p.PaymentSource);
                Assert.Empty(p.Files);
            }
        );
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(2, await db.Set<CommissionBankAllocation>().CountAsync(x => x.PaymentRequestId == request.Id));
        Assert.Equal(0, await db.Set<BankPaymentAllocation>().CountAsync(x => x.PaymentRequestId == request.Id));
        var excess = await db.Set<BankTransaction>()
            .SingleAsync(x => x.PaymentRequestId == request.Id && x.ReviewReason == "EXCESS_AMOUNT");
        Assert.Equal(100, excess.Amount - excess.AllocatedAmount);
        Assert.All(
            await db.Set<BankOutboxMessage>().Where(x => x.OrderId == f.Order.Id).ToArrayAsync(),
            item =>
            {
                Assert.Equal("Commission", item.Purpose);
                Assert.Equal(Guid.Empty, item.BuyerId);
            }
        );
        Assert.False(
            await db.Set<MarketplaceNotice>()
                .AnyAsync(x => x.UserId == f.Buyer && x.DocumentId == f.Order.Id && x.Title.Contains("CommissionBank"))
        );
        await Error(
            "COMMISSION_RECEIPT_EXCEEDS_DUE",
            () => BankCall(s => s.CreateCommissionBankPaymentAsync(f.Seller, f.Order.Id, default))
        );
    }

    [Fact]
    public async Task CommissionBank_RejectsWrongOwnerAccountTimeAndUncompletedOrder()
    {
        var f = await CommissionDue(false);
        var bank = await PlatformCommissionBank(f.Admin);
        await Error(
            "COMMISSION_ORDER_NOT_COMPLETED",
            () => BankCall(s => s.CreateCommissionBankPaymentAsync(f.Seller, f.Order.Id, default))
        );
        var completed = await GoodsCompletedWithCommission(f.Seller, f.Buyer, f.Order);
        await Error(
            "SALES_NOT_FOUND",
            () => BankCall(s => s.CreateCommissionBankPaymentAsync(f.Buyer, completed.Id, default))
        );
        await Error(
            "SALES_NOT_FOUND",
            () => BankCall(s => s.CommissionBankPaymentsAsync(Guid.NewGuid(), completed.Id, true, default))
        );
        var request = await BankCall(s => s.CreateCommissionBankPaymentAsync(f.Seller, completed.Id, default));
        var wrong = await BankAccount(f.Seller);
        await IngestBank(BankPayload(wrong, request.PaymentCode, 500));
        await IngestBank(BankPayload(bank, request.PaymentCode, 500, occurred: DateTimeOffset.UtcNow.AddDays(-2)));
        await IngestBank(BankPayload(bank, request.PaymentCode, 500, direction: "debit"));
        Assert.Equal(500, (await Market(s => s.CommissionAsync(f.Seller, completed.Id, default))).Outstanding);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var reasons = await db.Set<BankTransaction>()
            .Where(x => x.PaymentRequestId == request.Id)
            .Select(x => x.ReviewReason)
            .ToArrayAsync();
        Assert.Contains("BANK_ACCOUNT_MISMATCH", reasons);
        Assert.Contains("PAYMENT_TIME_OUTSIDE_REQUEST", reasons);
    }

    [Fact]
    public async Task CommissionBank_DoesNotDoubleCountPendingOrConfirmedManualPayment()
    {
        var f = await CommissionDue();
        var bank = await PlatformCommissionBank(f.Admin);
        var settings = (await Market(s => s.CommissionBankAsync(f.Seller, "VND", default)))!;
        var request = await BankCall(s => s.CreateCommissionBankPaymentAsync(f.Seller, f.Order.Id, default));
        var manual = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                f.Order.Id,
                new(Guid.NewGuid(), 200, "", settings.Version, [CommissionProof()]),
                default
            )
        );
        await Error(
            "COMMISSION_PAYMENT_PENDING",
            () => BankCall(s => s.CreateCommissionBankPaymentAsync(f.Seller, f.Order.Id, default))
        );
        await IngestBank(BankPayload(bank, request.PaymentCode, 200));
        Assert.Equal(500, (await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default))).Outstanding);
        var reference = "manual-" + Guid.NewGuid();
        await Market(s =>
            s.ReviewCommissionPaymentAsync(
                f.Admin,
                manual.Id,
                new() { RequestKey = Guid.NewGuid(), Reference = reference },
                default
            )
        );
        await IngestBank(BankPayload(bank, request.PaymentCode, 200, transaction: reference));
        Assert.Equal(300, (await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default))).Outstanding);
        var automatic = BankPayload(bank, request.PaymentCode, 100);
        await IngestBank(automatic);
        await Error(
            "BANK_TRANSACTION_ALREADY_ALLOCATED",
            () =>
                Market(s =>
                    s.CollectCommissionAsync(
                        f.Admin,
                        f.Order.Id,
                        new()
                        {
                            RequestKey = Guid.NewGuid(),
                            Amount = 100,
                            Reference = automatic.GetProperty("transaction_id").GetString()!,
                            Issuer = "Another bank",
                        },
                        default
                    )
                )
        );
    }

    [Fact]
    public async Task CommissionBank_ReopenedOrderAndChangedReceivingSettingsRequireReview()
    {
        var f = await CommissionDue();
        var bank = await PlatformCommissionBank(f.Admin);
        var request = await BankCall(s => s.CreateCommissionBankPaymentAsync(f.Seller, f.Order.Id, default));
        var settings = (await Market(s => s.CommissionBankAsync(f.Admin, "VND", default)))!;
        await SetCommissionBank(f.Admin, settings.Version, "different-account");
        Assert.False(
            (await BankCall(s => s.CommissionBankPaymentsAsync(f.Seller, f.Order.Id, true, default))).HasActiveAccount
        );
        await Error(
            "BANK_ACCOUNT_UNAVAILABLE",
            () => BankCall(s => s.CreateCommissionBankPaymentAsync(f.Seller, f.Order.Id, default))
        );
        // Issued requests retain the receiving-account snapshot even after settings change.
        await IngestBank(BankPayload(bank, request.PaymentCode, 100));
        Assert.Equal(400, (await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default))).Outstanding);
        var cash = (await Flow(f.Buyer, f.Order.Id)).Documents.Single(x => x.Kind == "Payment");
        var refund = await CashWithEvidence(f.Seller, CashInput(f.Order.RfqId, cash, "Refund", 2000));
        await Act(f.Buyer, refund, "Confirm");
        await IngestBank(BankPayload(bank, request.PaymentCode, 400));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Contains(
            await db.Set<BankTransaction>().Where(x => x.PaymentRequestId == request.Id).ToArrayAsync(),
            x => x.ReviewReason == "ORDER_REQUIRES_REVIEW"
        );
        Assert.Single(
            await db.Set<CommissionBankAllocation>().Where(x => x.PaymentRequestId == request.Id).ToArrayAsync()
        );
    }

    [Fact]
    public async Task CommissionBank_PlatformLinkRequiresAdminAndSynchronizesWithoutSellerProfile()
    {
        var f = await Seed();
        var admin = await Admin();
        var fake = new FakeBankHub();
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["BankHub:Enabled"] = "true" })
            .Build();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var service = new BankAccountService(db, fake, config);
        await Error("MARKETPLACE_ADMIN_REQUIRED", () => service.LinkAsync(f.Seller, null, default, platform: true));
        await service.LinkAsync(admin, null, default, platform: true);
        var owner = await service.PlatformOwnerAsync(admin, default);
        var company = await db.Set<BankCompany>().SingleAsync(x => x.IsPlatform);
        fake.Accounts =
        [
            System.Text.Json.JsonSerializer.SerializeToElement(
                new
                {
                    xid = Guid.NewGuid().ToString(),
                    company_xid = company.CompanyXid,
                    account_number = "123456789",
                    account_holder_name = "VYGO",
                    bank_bin = "970422",
                    brand_name = "MBBank",
                    active = "1",
                    bank_api_connected = "1",
                }
            ),
        ];
        await service.SyncAsync(owner, default);
        Assert.Single(await service.ListAsync(owner, default), x => x.Status == "Active" && x.IsDefault);
        Assert.Equal(owner, await service.PlatformOwnerAsync(await Admin(), default));
    }
}
