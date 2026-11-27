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
    public async Task CommissionLedger_OneOrderPersistsAcrossUnpaidPartialPendingAndSettledStates()
    {
        var f = await CommissionDue();
        var bank = await TestCommissionBank(f.Admin);
        async Task<CommissionOrderRow> Row() =>
            Assert.Single(
                (
                    await Market(s =>
                        s.CommissionOrdersAsync(f.Seller, new() { Number = f.Order.Number }, false, default)
                    )
                ).Items
            );
        var row = await Row();
        Assert.Equal(f.Order.Id, row.OrderId);
        Assert.Equal("Unpaid", row.State);
        Assert.Equal(500m, row.Charge);
        Assert.Equal(0, row.Paid);
        Assert.Equal(500m, row.Outstanding);
        Assert.Empty(await Market(s => s.CommissionPaymentsAsync(f.Seller, f.Order.Id, null, false, default)));

        var partial = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                f.Order.Id,
                new(Guid.NewGuid(), 200, "PARTIAL", bank.Version, [CommissionProof()]),
                default
            )
        );
        row = await Row();
        Assert.Equal("Pending", row.State);
        Assert.Equal(0, row.Paid);
        Assert.Equal(500m, row.Outstanding);
        await Market(s =>
            s.ReviewCommissionPaymentAsync(
                f.Admin,
                partial.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Action = "Confirm",
                    Reference = "LEDGER-PARTIAL-" + Guid.NewGuid(),
                },
                default
            )
        );
        row = await Row();
        Assert.Equal("PartiallyPaid", row.State);
        Assert.Equal(200, row.Paid);
        Assert.Equal(300m, row.Outstanding);

        var final = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                f.Order.Id,
                new(Guid.NewGuid(), 300, "FINAL", bank.Version, [CommissionProof()]),
                default
            )
        );
        row = await Row();
        Assert.Equal("Pending", row.State);
        Assert.Equal(200, row.Paid);
        Assert.Equal(300m, row.Outstanding);
        await Market(s =>
            s.ReviewCommissionPaymentAsync(
                f.Admin,
                final.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Action = "Confirm",
                    Reference = "LEDGER-FINAL-" + Guid.NewGuid(),
                },
                default
            )
        );
        row = await Row();
        Assert.Equal("Settled", row.State);
        Assert.Equal(500, row.Paid);
        Assert.Equal(0m, row.Outstanding);
        Assert.Equal(
            2,
            (await Market(s => s.CommissionPaymentsAsync(f.Seller, f.Order.Id, null, false, default))).Count
        );
        Assert.Equal(
            1,
            (
                await Market(s => s.CommissionOrdersAsync(f.Seller, new() { State = "Settled" }, false, default))
            ).TotalCount
        );
    }

    [Fact]
    public async Task CommissionLedger_EnforcesSellerOwnershipCompletionAndFilterValidation()
    {
        var f = await CommissionDue(false);
        var other = await Seed();
        Assert.Empty((await Market(s => s.CommissionOrdersAsync(f.Seller, new(), false, default))).Items);
        await GoodsCompletedWithCommission(f.Seller, f.Buyer, f.Order);
        Assert.DoesNotContain(
            (await Market(s => s.CommissionOrdersAsync(other.Seller, new(), false, default))).Items,
            row => row.OrderId == f.Order.Id
        );
        Assert.Contains(
            (
                await Market(s => s.CommissionOrdersAsync(f.Admin, new() { Number = f.Order.Number }, true, default))
            ).Items,
            row => row.OrderId == f.Order.Id
        );
        await Error("SALES_FORBIDDEN", () => Market(s => s.CommissionOrdersAsync(f.Buyer, new(), false, default)));
        await Error(
            "MARKETPLACE_ADMIN_REQUIRED",
            () => Market(s => s.CommissionOrdersAsync(f.Seller, new(), true, default))
        );
        foreach (
            var filters in new CommissionOrderFilter[]
            {
                new() { Page = 0 },
                new() { Page = 10001 },
                new() { State = "Confirmed" },
                new() { Currency = "INVALID" },
                new() { Buyer = new string('X', 201) },
                new() { Seller = new string('X', 201) },
            }
        )
            await Error(
                "FILTER_INVALID",
                () => Market(s => s.CommissionOrdersAsync(f.Seller, filters, false, default))
            );
    }

    [Fact]
    public async Task CommissionLedger_AdminSeesPaidAndUnpaidOrdersAcrossSellersWithoutProofSubmissions()
    {
        var unpaid = await CommissionDue();
        var settled = await CommissionDue();
        var prefix = "Admin ledger " + Guid.NewGuid().ToString("N");
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            (await db.Set<SalesDocument>().SingleAsync(x => x.Id == unpaid.Order.Id)).SellerName = prefix + " unpaid";
            (await db.Set<SalesDocument>().SingleAsync(x => x.Id == settled.Order.Id)).SellerName = prefix + " settled";
            await db.SaveChangesAsync();
        }
        await Market(s =>
            s.CollectCommissionAsync(
                unpaid.Admin,
                settled.Order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Amount = 500,
                    Reference = "ADMIN-LEDGER-" + Guid.NewGuid(),
                    Issuer = "Test bank",
                },
                default
            )
        );
        var page = await Market(s => s.CommissionOrdersAsync(unpaid.Admin, new() { Seller = prefix }, true, default));
        Assert.Equal(2, page.TotalCount);
        var due = Assert.Single(page.Items, x => x.OrderId == unpaid.Order.Id);
        Assert.Equal("Unpaid", due.State);
        Assert.Equal(0, due.Paid);
        Assert.Equal(500m, due.Outstanding);
        Assert.Equal(unpaid.Seller, due.SellerId);
        Assert.Equal(prefix + " unpaid", due.SellerName);
        var paid = Assert.Single(page.Items, x => x.OrderId == settled.Order.Id);
        Assert.Equal("Settled", paid.State);
        Assert.Equal(500, paid.Paid);
        Assert.Equal(0m, paid.Outstanding);
        Assert.Equal(settled.Seller, paid.SellerId);
        Assert.Equal(unpaid.Order.Id, page.Items[0].OrderId);
        Assert.Empty(await Market(s => s.CommissionPaymentsAsync(unpaid.Admin, unpaid.Order.Id, null, true, default)));
        Assert.Empty(await Market(s => s.CommissionPaymentsAsync(unpaid.Admin, settled.Order.Id, null, true, default)));
        foreach (var state in new[] { "Unpaid", "Settled" })
        {
            var filtered = await Market(s =>
                s.CommissionOrdersAsync(unpaid.Admin, new() { Seller = prefix, State = state }, true, default)
            );
            Assert.Equal(state, Assert.Single(filtered.Items).State);
        }
        var sellerOnly = await Market(s =>
            s.CommissionOrdersAsync(unpaid.Seller, new() { Seller = prefix }, false, default)
        );
        Assert.Equal(unpaid.Order.Id, Assert.Single(sellerOnly.Items).OrderId);
    }

    [Fact]
    public async Task CommissionLedger_FiltersAndPaginatesAllStatesWithCorrectNullAndCurrencyBalances()
    {
        var f = await Seed();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var profile = await db.SellerProfiles.SingleAsync(p => p.OwnerUserId == f.Seller);
            var policy = await db.Set<MarketplaceCommissionPolicy>().SingleAsync(p => p.SellerId == f.Seller);
            for (var i = 0; i < 26; i++)
            {
                var order = new SalesDocument
                {
                    OrganizationId = f.Seller,
                    BuyerId = f.Buyer,
                    SellerProfileId = profile.Id,
                    RfqId = f.Rfq,
                    Kind = "Order",
                    State = "Accepted",
                    Number = $"LEDGER-{i:00}",
                    BuyerName = i == 5 ? "USD customer" : "VND customer",
                    SellerName = "Ledger seller",
                    Currency = i == 5 ? "USD" : "VND",
                    CreatedAt = DateTimeOffset.UtcNow,
                    UpdatedAt = DateTimeOffset.UtcNow,
                    CompletedAt = DateTimeOffset.UtcNow.AddDays(-1),
                };
                order.RootId = order.Id;
                db.Add(order);
                if (i != 0)
                    db.Add(
                        new MarketplaceCommissionAccount
                        {
                            OrderId = order.Id,
                            PolicyId = policy.Id,
                            Rate = 5,
                            Charge =
                                i == 1 ? 0
                                : i == 5 ? 1.23m
                                : 100,
                        }
                    );
                if (i is 2 or 3 or 5)
                    db.Add(
                        new MarketplaceCommissionReceipt
                        {
                            OrderId = order.Id,
                            ActorId = f.Seller,
                            Amount =
                                i == 2 ? 40
                                : i == 3 ? 100
                                : .23m,
                            Reference = "LEDGER-" + Guid.NewGuid(),
                            Issuer = "Test bank",
                            CreatedAt = DateTimeOffset.UtcNow,
                        }
                    );
                if (i == 4 || i == 6)
                    db.Add(
                        new CommissionPayment
                        {
                            OrderId = order.Id,
                            SellerId = f.Seller,
                            RequestKey = Guid.NewGuid(),
                            Fingerprint = new string('A', 64),
                            Currency = "VND",
                            Amount = 100,
                            State = i == 4 ? "Pending" : "Rejected",
                            CreatedAt = DateTimeOffset.UtcNow,
                        }
                    );
            }
            await db.SaveChangesAsync();
        }
        Task<CommissionOrderPage> Read(CommissionOrderFilter filters) =>
            Market(s => s.CommissionOrdersAsync(f.Seller, filters, false, default));
        var first = await Read(new());
        var second = await Read(new() { Page = 2 });
        Assert.Equal(26, first.TotalCount);
        Assert.Equal(2, first.TotalPages);
        Assert.Equal(20, first.Items.Count);
        Assert.Equal(6, second.Items.Count);
        Assert.Equal(26, first.Items.Concat(second.Items).Select(row => row.OrderId).Distinct().Count());
        Assert.All(first.Items, row => Assert.Equal("Unpaid", row.State));
        var missing = Assert.Single((await Read(new() { State = "AwaitingPolicy" })).Items);
        Assert.Null(missing.Charge);
        Assert.Null(missing.Outstanding);
        var settled = await Read(new() { State = "Settled" });
        Assert.Equal(2, settled.TotalCount);
        Assert.Contains(settled.Items, row => row.Charge == 0 && row.Paid == 0 && row.Outstanding == 0);
        var pending = Assert.Single((await Read(new() { State = "Pending" })).Items);
        Assert.Equal(0, pending.Paid);
        Assert.Equal(100m, pending.Outstanding);
        Assert.Equal(2, (await Read(new() { State = "PartiallyPaid" })).TotalCount);
        var usd = Assert.Single(
            (
                await Read(
                    new()
                    {
                        Currency = "USD",
                        Buyer = "USD",
                        Number = "LEDGER-05",
                    }
                )
            ).Items
        );
        Assert.Equal(1.23m, usd.Charge);
        Assert.Equal(.23m, usd.Paid);
        Assert.Equal(1m, usd.Outstanding);
        Assert.Equal("PartiallyPaid", usd.State);
        Assert.Empty((await Read(new() { State = "Unpaid", Currency = "USD" })).Items);
    }
}
