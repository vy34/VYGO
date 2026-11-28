using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task Delivery_CanBeInvoicedAndPaidWithoutIssueOrReceipt()
    {
        var f = await Seed();
        var order = await Order(f);
        Assert.DoesNotContain("Create:Issue", order.AllowedActions);
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Seller, Input(f.Rfq, order, "Issue")));
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        Assert.DoesNotContain("Create:Issue", delivery.AllowedActions);
        Assert.Contains("Create:Invoice", delivery.AllowedActions);
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Seller, Input(f.Rfq, delivery, "Issue")));
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, delivery, "Invoice")), "Confirm");
        await Act(
            f.Seller,
            await DeclaredPayment(f.Buyer, CashInput(f.Rfq, invoice, "Payment", invoice.Total)),
            "Confirm"
        );
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        var flow = await Flow(f.Seller, order.Id);
        Assert.Empty(flow.CompletionBlockers);
        Assert.DoesNotContain(flow.Documents, d => d.Kind == "Issue");
        Assert.Equal(10, flow.Lines[0].Shipped);
        Assert.Equal(10, flow.Lines[0].Accepted);
        order = await Act(f.Seller, await Call(s => s.GetAsync(f.Seller, order.Id, default)), "Finalize");
        order = await Act(f.Buyer, order, "Finalize");
        Assert.NotNull(order.CompletedAt);
    }

    [Theory]
    [InlineData("Draft")]
    [InlineData("PendingApproval")]
    [InlineData("Approved")]
    public async Task LegacyUnsentIssue_DoesNotBlockDelivery_AndCanOnlyBeCancelled(string state)
    {
        var f = await Seed();
        var order = await Order(f);
        var legacy = await Create(f.Seller, Input(f.Rfq, order, "Delivery"));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var saved = await db.Set<SalesDocument>().SingleAsync(d => d.Id == legacy.Id);
            saved.Kind = "Issue";
            saved.State = state;
            await db.SaveChangesAsync();
        }
        legacy = await Call(s => s.GetAsync(f.Seller, legacy.Id, default));
        Assert.Contains("Cancel", legacy.AllowedActions);
        Assert.DoesNotContain("Edit", legacy.AllowedActions);
        Assert.DoesNotContain("Confirm", legacy.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, legacy, "Confirm"));
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        Assert.Equal(10, (await Flow(f.Seller, order.Id)).Lines[0].Shipped);
        Assert.Equal("Cancelled", (await Act(f.Seller, legacy, "Cancel")).State);
    }

    [Fact]
    public async Task LegacyConfirmedIssue_PreservesShipmentAndInvoiceRoute()
    {
        var f = await Seed();
        var order = await Order(f);
        var legacy = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var saved = await db.Set<SalesDocument>().SingleAsync(d => d.Id == legacy.Id);
            saved.Kind = "Issue";
            await db.SaveChangesAsync();
        }
        legacy = await Call(s => s.GetAsync(f.Seller, legacy.Id, default));
        Assert.Contains("Create:Invoice", legacy.AllowedActions);
        await Error("SOURCE_ROUTE_CONFLICT", () => Create(f.Seller, Input(f.Rfq, order, "Delivery")));
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, legacy, "Invoice")), "Confirm");
        Assert.Equal(legacy.Id, invoice.SourceId);
        var flow = await Flow(f.Seller, order.Id);
        Assert.Equal(10, flow.Lines[0].Shipped);
        Assert.Equal(0, flow.Lines[0].Accepted);
    }
}
