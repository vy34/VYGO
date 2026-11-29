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
    public async Task SalesColumnFilters_CombineBeforePagination_AndRespectCounterpartyAndOwnership()
    {
        var f = await Seed();
        var first = await Create(f.Seller, Input(f.Rfq));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var rfq = await db.Rfqs.SingleAsync(x => x.Id == f.Rfq);
            for (var i = 0; i < 12; i++)
            {
                var extra = new Rfq
                {
                    BuyerId = rfq.BuyerId,
                    SellerProfileId = rfq.SellerProfileId,
                    BuyerName = rfq.BuyerName,
                    SellerName = rfq.SellerName,
                    Subject = "Extra RFQ",
                    RequestKey = Guid.NewGuid(),
                    RequestFingerprint = new string('B', 64),
                    CreatedAt = DateTimeOffset.UtcNow,
                    UpdatedAt = DateTimeOffset.UtcNow,
                };
                db.Add(extra);
                await db.SaveChangesAsync();
                await Create(f.Seller, Input(extra.Id));
            }
        }
        var page = await Call(s => s.ListAsync(f.Seller, "Quotation", null, null, 1, default));
        Assert.Equal(13, page.TotalCount);
        Assert.DoesNotContain(page.Items, x => x.Id == first.Id);
        var columns = new SalesColumnFilters(first.Number[4..], "buyer", "Duong");
        var result = await Call(s => s.ListAsync(f.Seller, "Quotation", "Draft", null, 1, default, columns: columns));
        Assert.Equal(first.Id, Assert.Single(result.Items).Id);
        Assert.Equal(1, result.TotalCount);
        Assert.Equal(1, result.TotalPages);
        var register = await Call(s =>
            s.RegisterAsync(f.Seller, "Quotation", "Draft", null, 1, default, null, null, columns, null)
        );
        Assert.Equal(first.Id, Assert.Single(register.Items).Id);
        Assert.True(register.Items[0].CanEdit);
        Assert.Equal(1, register.TotalCount);
        Assert.Empty(
            (
                await Call(s =>
                    s.RegisterAsync(f.Buyer, "Quotation", null, null, 1, default, null, null, columns, null)
                )
            ).Items
        );
        Assert.Empty(
            (
                await Call(s =>
                    s.ListAsync(
                        f.Seller,
                        "Quotation",
                        null,
                        null,
                        1,
                        default,
                        columns: columns with
                        {
                            Partner = "supplier",
                        }
                    )
                )
            ).Items
        );
        Assert.Empty(
            (
                await Call(s =>
                    s.ListAsync(
                        f.Seller,
                        "Quotation",
                        null,
                        null,
                        1,
                        default,
                        columns: columns with
                        {
                            Destination = "missing",
                        }
                    )
                )
            ).Items
        );
        Assert.Empty(
            (await Call(s => s.ListAsync(f.Buyer, "Quotation", null, null, 1, default, columns: columns))).Items
        );
        Assert.Empty(
            (await Call(s => s.ListAsync(Guid.NewGuid(), "Quotation", null, null, 1, default, columns: columns))).Items
        );
        await Error(
            "FILTER_INVALID",
            () =>
                Call(s =>
                    s.ListAsync(f.Seller, null, null, null, 1, default, columns: new(Destination: new string('x', 201)))
                )
        );

        first = await Act(f.Seller, first, "SendQuote");
        var buyer = await Call(s =>
            s.ListAsync(f.Buyer, "Quotation", null, null, 1, default, columns: new(first.Number, "supplier", "Duong"))
        );
        Assert.Equal(first.Id, Assert.Single(buyer.Items).Id);
        Assert.Empty(
            (
                await Call(s =>
                    s.ListAsync(f.Buyer, "Quotation", null, null, 1, default, columns: new(first.Number, "buyer"))
                )
            ).Items
        );
    }

    [Fact]
    public async Task MarketplaceColumnFilters_KeepSellerAndBuyerSeparate_AndRequireAdmin()
    {
        var f = await Seed();
        var admin = await Admin();
        // Order numbers repeat per seller. Give this test unique partner names so
        // the shared integration database cannot contribute another matching row.
        var suffix = Guid.NewGuid().ToString("N");
        var sellerName = "supplier " + suffix;
        var buyerName = "buyer " + suffix;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            (await db.Users.SingleAsync(x => x.Id == f.Seller)).CompanyName = sellerName;
            (await db.Users.SingleAsync(x => x.Id == f.Buyer)).CompanyName = buyerName;
            (await db.SellerProfiles.SingleAsync(x => x.OwnerUserId == f.Seller)).DisplayName = sellerName;
            var rfq = await db.Rfqs.SingleAsync(x => x.Id == f.Rfq);
            rfq.SellerName = sellerName;
            rfq.BuyerName = buyerName;
            await db.SaveChangesAsync();
        }
        var order = await Order(f);
        var columns = new MarketplaceOrderColumnFilters(order.Number[4..], sellerName, buyerName);
        var result = await Market(s => s.OrdersAsync(admin, null, "Accepted", 1, default, columns));
        Assert.Equal(order.Id, Assert.Single(result.Items).Id);
        Assert.Equal(1, result.TotalCount);
        Assert.Empty(
            (await Market(s => s.OrdersAsync(admin, null, null, 1, default, columns with { Seller = "buyer" }))).Items
        );
        Assert.Empty(
            (await Market(s => s.OrdersAsync(admin, null, null, 1, default, columns with { Buyer = "supplier" }))).Items
        );
        await Error(
            "FILTER_INVALID",
            () => Market(s => s.OrdersAsync(admin, null, null, 1, default, new(Buyer: new string('x', 201))))
        );
        await Error(
            "MARKETPLACE_ADMIN_REQUIRED",
            () => Market(s => s.OrdersAsync(f.Seller, null, null, 1, default, columns))
        );
    }
}
