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
    public async Task RevisionDraft_PreservesReasonOnSave_AndCanSendWithTheSameMessage()
    {
        var f = await Seed();
        var original = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq)), "SendQuote");
        var revision = await Act(f.Seller, original, "Revise", "");
        const string reason = "Thực hiện theo yêu cầu của khách hàng";
        var request = new SaveSalesRequest
        {
            RequestKey = Guid.NewGuid(),
            ExpectedVersion = revision.Version,
            RfqId = f.Rfq,
            ValidUntil = revision.ValidUntil,
            ShipByOn = revision.ShipByOn,
            Destination = revision.Destination,
            PaymentTerms = revision.PaymentTerms,
            ActionMessage = reason,
            Lines =
            [
                new()
                {
                    Name = "Coffee",
                    Unit = "kg",
                    Quantity = 10,
                    UnitPrice = 160000,
                    TaxTreatment = "Rate",
                    TaxRate = 5,
                },
            ],
        };
        revision = await Call(s => s.SaveAsync(f.Seller, revision.Id, request, default));
        Assert.Equal("Draft", revision.State);
        Assert.Equal(reason, Assert.Single(revision.Events, x => x.Action == "Save").Message);
        var loaded = await Call(s => s.GetAsync(f.Seller, revision.Id, default));
        Assert.Equal(reason, Assert.Single(loaded.Events, x => x.Action == "Save").Message);
        revision = await Act(f.Seller, loaded, "SendQuote", reason);
        var received = await Call(s => s.GetAsync(f.Buyer, revision.Id, default));
        Assert.Equal("Published", received.State);
        Assert.Equal(reason, Assert.Single(received.Events, x => x.Action == "SendQuote").Message);
        Assert.DoesNotContain(received.Events, x => x.Action == "Save");
        Assert.Equal(1680000, received.Total);
    }

    [Fact]
    public async Task RevisionAndPublication_PreserveUserReasonsInHistory_WithoutDuplicateRetryEvents()
    {
        var f = await Seed();
        var original = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq)), "SendQuote");
        const string reason = "Thực hiện theo yêu cầu của khách hàng";
        var key = Guid.NewGuid();
        var revision = await Act(f.Seller, original, "Revise", reason, key);
        var replay = await Act(f.Seller, original, "Revise", reason, key);
        Assert.Equal(revision.Id, replay.Id);
        revision = await Act(f.Seller, revision, "SendQuote", "Gửi báo giá đã điều chỉnh theo yêu cầu");
        var history = await Call(s => s.HistoryAsync(f.Seller, revision.Id, default));
        var revised = Assert.Single(history.Single(x => x.Id == revision.Id).Events, x => x.Action == "Revise");
        Assert.Equal(reason, revised.Message);
        Assert.Equal(f.Seller, revised.ActorId);
        Assert.Equal(
            "Gửi báo giá đã điều chỉnh theo yêu cầu",
            Assert.Single(history[0].Events, x => x.Action == "SendQuote").Message
        );
        Assert.Contains(history[0].Events, x => x.Action == "RevisedFrom" && x.Message == original.Id.ToString());
    }

    [Fact]
    public async Task List_UsesLatestRevisionBeforeFilters_AndCountsDocuments()
    {
        var f = await Seed();
        var original = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq)), "SendQuote");
        var revision = await Act(f.Seller, original, "Revise");
        var other = await Create(f.Seller, Input(await AdditionalRfq(f.Rfq)));
        // An old revision can be updated later (e.g. superseded); revision number defines the current row.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db.Set<SalesDocument>()
                .Where(x => x.Id == original.Id)
                .ExecuteUpdateAsync(update => update.SetProperty(x => x.UpdatedAt, DateTimeOffset.UtcNow.AddDays(1)));
        }
        var list = await Call(s => s.ListAsync(f.Seller, "Quotation", null, null, 1, default));
        Assert.Equal(2, list.TotalCount);
        Assert.Equal(1, list.TotalPages);
        Assert.Equal(2, list.Items.Count);
        Assert.Contains(list.Items, x => x.Id == revision.Id);
        Assert.Contains(list.Items, x => x.Id == other.Id);
        Assert.DoesNotContain(list.Items, x => x.Id == original.Id);
        var published = await Call(s => s.ListAsync(f.Seller, "Quotation", "Published", original.Number, 1, default));
        Assert.Empty(published.Items);
        Assert.Equal(0, published.TotalCount);
        revision = await Act(f.Seller, revision, "Cancel", "Replace this quotation later");
        var cancelled = await Call(s => s.ListAsync(f.Seller, "Quotation", "Cancelled", original.Number, 1, default));
        Assert.Equal(revision.Id, Assert.Single(cancelled.Items).Id);
        var history = await Call(s => s.HistoryAsync(f.Seller, revision.Id, default));
        Assert.Equal(new[] { revision.Id, original.Id }, history.Select(x => x.Id));
        Assert.Contains(history[0].Events, x => x.Action == "Cancel" && x.Message == "Replace this quotation later");
        Assert.Equal(original.Total, history[1].Amount);
    }

    [Fact]
    public async Task History_RespectsBuyerVisibility_AndIncludesAllSharedRevisions()
    {
        var f = await Seed();
        var original = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq)), "SendQuote");
        var revision = await Act(f.Seller, original, "Revise");
        var buyerList = await Call(s => s.ListAsync(f.Buyer, "Quotation", null, null, 1, default));
        Assert.Equal(original.Id, Assert.Single(buyerList.Items).Id);
        var buyerHistory = await Call(s => s.HistoryAsync(f.Buyer, original.Id, default));
        Assert.Equal(original.Id, Assert.Single(buyerHistory).Id);
        await Error("SALES_NOT_FOUND", () => Call(s => s.HistoryAsync(f.Buyer, revision.Id, default)));
        await Error("SALES_NOT_FOUND", () => Call(s => s.HistoryAsync(Guid.NewGuid(), original.Id, default)));
        var sellerHistory = await Call(s => s.HistoryAsync(f.Seller, original.Id, default));
        Assert.Equal(2, sellerHistory.Count);
        Assert.Contains(sellerHistory[0].Events, x => x.Action == "RevisedFrom");
        revision = await Act(f.Seller, revision, "SendQuote");
        buyerList = await Call(s => s.ListAsync(f.Buyer, "Quotation", null, null, 1, default));
        Assert.Equal(revision.Id, Assert.Single(buyerList.Items).Id);
        buyerHistory = await Call(s => s.HistoryAsync(f.Buyer, revision.Id, default));
        Assert.Equal(new[] { revision.Id, original.Id }, buyerHistory.Select(x => x.Id));
        Assert.DoesNotContain(buyerHistory.SelectMany(x => x.Events), x => x.Action == "RevisedFrom");
    }
}
