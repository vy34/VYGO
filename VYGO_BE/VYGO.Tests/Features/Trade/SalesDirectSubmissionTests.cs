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
    public async Task SentAdvanceAndRefund_RequireCounterpartyConfirmation_AndRetryWithoutDuplicates()
    {
        var f = await Seed();
        var order = await Order(f);
        var advance = await CashWithEvidence(f.Buyer, CashInput(f.Rfq, order, "Advance", 1000));
        Assert.Contains("SubmitDocument", advance.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, advance, "Confirm"));
        var advanceVersion = advance.Version;
        var key = Guid.NewGuid();
        advance = await Act(f.Buyer, advance, "SubmitDocument", "", key);
        Assert.Equal("Approved", advance.State);
        Assert.Equal(
            "Approved",
            (await Act(f.Buyer, advance with { Version = advanceVersion }, "SubmitDocument", "", key)).State
        );
        var seller = await Call(s => s.GetAsync(f.Seller, advance.Id, default));
        Assert.Contains("Confirm", seller.AllowedActions);
        advance = await Act(f.Seller, seller, "Confirm");
        var refund = await CashWithEvidence(f.Seller, CashInput(f.Rfq, advance, "Refund", 700));
        refund = await Act(f.Seller, refund, "SubmitDocument", "");
        Assert.Equal("Approved", refund.State);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, refund, "Confirm"));
        Assert.Equal(1000, (await Call(s => s.GetAsync(f.Seller, advance.Id, default))).Unallocated);
        var buyer = await Call(s => s.GetAsync(f.Buyer, refund.Id, default));
        Assert.Contains("Confirm", buyer.AllowedActions);
        await Act(f.Buyer, buyer, "Confirm");
        Assert.Equal(300, (await Call(s => s.GetAsync(f.Seller, advance.Id, default))).Unallocated);
    }

    [Fact]
    public async Task SentReturn_RequiresSellerConfirmation()
    {
        var f = await Seed();
        var x = await Executed(f, true);
        var returned = await Create(f.Buyer, Input(f.Rfq, x.Receipt, "Return", 2));
        returned = await Act(f.Buyer, returned, "SubmitDocument", "");
        Assert.Equal("Approved", returned.State);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, returned, "Confirm"));
        returned = await Call(s => s.GetAsync(f.Seller, returned.Id, default));
        Assert.Contains("Confirm", returned.AllowedActions);
        Assert.Equal("Confirmed", (await Act(f.Seller, returned, "Confirm")).State);
    }

    [Fact]
    public async Task LegacyPendingOrder_CanBeSentWithoutReview_AndStillNeedsBuyerAcceptance()
    {
        var fixture = await Seed();
        var quote = await Quote(fixture);
        var order = await Create(fixture.Seller, Input(fixture.Rfq, quote, "Order"));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var saved = await db.Set<SalesDocument>().SingleAsync(d => d.Id == order.Id);
            saved.State = "PendingApproval";
            db.Add(
                new SalesApproval
                {
                    DocumentId = order.Id,
                    UserId = fixture.Seller,
                    Round = 1,
                    Active = true,
                }
            );
            await db.SaveChangesAsync();
        }
        order = await Call(s => s.GetAsync(fixture.Seller, order.Id, default));
        Assert.Contains("Submit", order.AllowedActions);
        Assert.DoesNotContain("Approve", order.AllowedActions);
        order = await Act(fixture.Seller, order, "Submit");
        Assert.Equal("Approved", order.State);
        Assert.DoesNotContain(order.Approvals, a => a.Active);
        var buyer = await Call(s => s.GetAsync(fixture.Buyer, order.Id, default));
        Assert.Contains("Accept", buyer.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(fixture.Buyer, buyer, "Submit"));
        order = await Act(fixture.Buyer, buyer, "Accept");
        Assert.Equal("Accepted", order.State);
    }

    [Fact]
    public async Task OldApprovalSetting_CannotReenableTheRetiredWorkflow()
    {
        var fixture = await Seed();
        using var scope = factory.Services.CreateScope();
        var operations = scope.ServiceProvider.GetRequiredService<IMarketplaceOperations>();
        Assert.False((await operations.SettingsAsync(fixture.Seller, fixture.Seller, null, default)).RequireApproval);
        Assert.False((await operations.SettingsAsync(fixture.Seller, fixture.Seller, true, default)).RequireApproval);
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.False(
            await db.Set<MarketplaceSalesSettings>()
                .Where(s => s.OrganizationId == fixture.Seller)
                .Select(s => s.RequireApproval)
                .SingleAsync()
        );
    }
}
