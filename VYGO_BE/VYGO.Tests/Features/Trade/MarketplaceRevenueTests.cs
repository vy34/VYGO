using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task MarketplaceRevenue_CountsManualAndConfirmedReceiptsOnce_AndKeepsPendingSeparate()
    {
        var f = await CommissionDue();
        var bank = await TestCommissionBank(f.Admin);
        var from = DateTimeOffset.UtcNow.AddDays(-1);
        var before = DateTimeOffset.UtcNow.AddDays(1);
        Task<MarketplaceRevenueResponse> Snapshot() => Market(s => s.RevenueAsync(f.Admin, from, before, default));
        var baseline = await Snapshot();
        var initial = baseline.Currencies.Single(x => x.Currency == "VND");
        await Market(s =>
            s.CollectCommissionAsync(
                f.Admin,
                f.Order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Amount = 200,
                    Issuer = "Dashboard test",
                    Reference = Guid.NewGuid().ToString(),
                },
                default
            )
        );
        var payment = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                f.Order.Id,
                new(Guid.NewGuid(), 300, "", bank.Version, [CommissionProof()]),
                default
            )
        );
        var pending = (await Snapshot()).Currencies.Single(x => x.Currency == "VND");
        Assert.Equal(initial.Received + 200, pending.Received);
        Assert.Equal(initial.Outstanding - 200, pending.Outstanding);
        Assert.Equal(initial.PendingConfirmation + 300, pending.PendingConfirmation);
        var request = new CommissionPaymentReview
        {
            RequestKey = Guid.NewGuid(),
            Action = "Confirm",
            Reference = Guid.NewGuid().ToString(),
        };
        await Market(s => s.ReviewCommissionPaymentAsync(f.Admin, payment.Id, request, default));
        await Market(s => s.ReviewCommissionPaymentAsync(f.Admin, payment.Id, request, default));
        var result = await Snapshot();
        var confirmed = result.Currencies.Single(x => x.Currency == "VND");
        Assert.Equal(initial.Received + 500, confirmed.Received);
        Assert.Equal(initial.Outstanding - 500, confirmed.Outstanding);
        Assert.Equal(initial.PendingConfirmation, confirmed.PendingConfirmation);
        Assert.Equal(
            baseline.Receipts.Where(x => x.Currency == "VND").Sum(x => x.Amount) + 500,
            result.Receipts.Where(x => x.Currency == "VND").Sum(x => x.Amount)
        );
        await Error("MARKETPLACE_ADMIN_REQUIRED", () => Market(s => s.RevenueAsync(f.Seller, from, before, default)));
        await Error("FILTER_INVALID", () => Market(s => s.RevenueAsync(f.Admin, before, from, default)));
        using var guest = factory.NewClient();
        Assert.Equal(
            System.Net.HttpStatusCode.Unauthorized,
            (await guest.GetAsync("/api/v1/admin/marketplace/revenue")).StatusCode
        );
    }

    [Fact]
    public async Task MarketplaceRevenue_IncludesMoreThan100Receipts_SeparatesCurrenciesCreditAndDateBoundaries()
    {
        var f = await Seed();
        var admin = await Admin();
        var orderA = await Order(f);
        var orderB = await Order(await Seed());
        var orderUsd = await Order(await Seed());
        var from = DateTimeOffset.UtcNow.AddDays(-2);
        var before = from.AddDays(1);
        Task<MarketplaceRevenueResponse> Snapshot() => Market(s => s.RevenueAsync(admin, from, before, default));
        var baseline = await Snapshot();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var a = await db.Set<MarketplaceCommissionAccount>().SingleAsync(x => x.OrderId == orderA.Id);
            a.Charge = 50;
            var b = await db.Set<MarketplaceCommissionAccount>().SingleAsync(x => x.OrderId == orderB.Id);
            b.Charge = 200;
            foreach (
                var order in await db.Set<SalesDocument>()
                    .Where(x => x.Id == orderA.Id || x.Id == orderB.Id)
                    .ToArrayAsync()
            )
                order.CompletedAt = DateTimeOffset.UtcNow;
            var usd = await db.Set<SalesDocument>().SingleAsync(x => x.Id == orderUsd.Id);
            usd.Currency = "USD";
            for (var i = 0; i < 105; i++)
                db.Add(
                    new MarketplaceCommissionReceipt
                    {
                        OrderId = orderA.Id,
                        ActorId = admin,
                        Amount = 1,
                        CreatedAt = from,
                        Issuer = "Revenue fixture",
                        Reference = Guid.NewGuid().ToString(),
                    }
                );
            db.Add(
                new MarketplaceCommissionReceipt
                {
                    OrderId = orderUsd.Id,
                    ActorId = admin,
                    Amount = 7,
                    CreatedAt = before,
                    Issuer = "Revenue fixture",
                    Reference = Guid.NewGuid().ToString(),
                }
            );
            db.Add(
                new CommissionPayment
                {
                    OrderId = orderB.Id,
                    SellerId = orderB.OrganizationId,
                    RequestKey = Guid.NewGuid(),
                    Amount = 900,
                    State = "Rejected",
                    CreatedAt = from,
                }
            );
            await db.SaveChangesAsync();
        }
        var result = await Snapshot();
        var vnd = result.Currencies.Single(x => x.Currency == "VND");
        var oldVnd = baseline.Currencies.Single(x => x.Currency == "VND");
        Assert.Equal(oldVnd.Received + 105, vnd.Received);
        Assert.Equal(oldVnd.Outstanding + 200, vnd.Outstanding);
        Assert.Equal(oldVnd.SellerCredit + 55, vnd.SellerCredit);
        Assert.Equal(oldVnd.PendingConfirmation, vnd.PendingConfirmation);
        Assert.Equal(
            (baseline.Currencies.SingleOrDefault(x => x.Currency == "USD")?.Received ?? 0) + 7,
            result.Currencies.Single(x => x.Currency == "USD").Received
        );
        Assert.Equal(baseline.Receipts.Count + 105, result.Receipts.Count);
        Assert.DoesNotContain(result.Receipts, x => x.CreatedAt >= before);
    }
}
