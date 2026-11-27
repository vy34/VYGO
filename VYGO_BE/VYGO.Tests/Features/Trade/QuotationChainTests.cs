using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private async Task<Guid> AdditionalRfq(Guid sourceId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var source = await db.Rfqs.SingleAsync(x => x.Id == sourceId);
        var copy = new Rfq
        {
            BuyerId = source.BuyerId,
            SellerProfileId = source.SellerProfileId,
            BuyerName = source.BuyerName,
            SellerName = source.SellerName,
            Subject = source.Subject,
            Message = source.Message,
            Status = source.Status,
            ItemsJson = source.ItemsJson,
            TermsJson = source.TermsJson,
            RequestKey = Guid.NewGuid(),
            RequestFingerprint = new string('A', 64),
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        db.Add(copy);
        await db.SaveChangesAsync();
        return copy.Id;
    }

    private async Task<T> Trade<T>(Func<ITradeService, Task<T>> task)
    {
        using var scope = factory.Services.CreateScope();
        return await task(scope.ServiceProvider.GetRequiredService<ITradeService>());
    }

    [Fact]
    public async Task QuotationChain_BlocksIndependentDuplicates_AndConcurrentCreation()
    {
        var f = await Seed();
        async Task<string> Attempt()
        {
            try
            {
                await Create(f.Seller, Input(f.Rfq));
                return "Created";
            }
            catch (TradeException error)
            {
                return error.Code;
            }
        }
        var results = await Task.WhenAll(Attempt(), Attempt());
        Assert.Single(results, x => x == "Created");
        Assert.Single(results, x => x == "RFQ_QUOTATION_EXISTS");
        await Error(
            "RFQ_QUOTATION_EXISTS",
            () => Call(s => s.ReserveQuotationNumberAsync(f.Seller, new(f.Rfq, Guid.NewGuid()), default))
        );
    }

    [Fact]
    public async Task QuotationProgress_HidesDraftsFromBuyer_AndTracksPublishedRevisions()
    {
        var f = await Seed();
        var draft = await Create(f.Seller, Input(f.Rfq));
        var seller = await Trade(s => s.GetAsync(f.Seller, f.Rfq, default));
        var buyer = await Trade(s => s.GetAsync(f.Buyer, f.Rfq, default));
        Assert.Equal(draft.Id, seller.QuotationId);
        Assert.DoesNotContain("CreateQuotation", seller.AllowedActions);
        Assert.Null(buyer.QuotationId);
        Assert.False(buyer.HasSentQuotation);
        var quote = await Act(f.Seller, draft, "SendQuote");
        var revision = await Act(f.Seller, quote, "Revise");
        Assert.Equal(quote.BuyerName, revision.BuyerName);
        Assert.Equal(quote.SellerName, revision.SellerName);
        buyer = await Trade(s => s.GetAsync(f.Buyer, f.Rfq, default));
        Assert.True(buyer.HasSentQuotation);
        Assert.Equal(quote.Id, buyer.QuotationId);
        await Error("REVISION_ALREADY_EXISTS", () => Act(f.Seller, quote, "Revise"));
        revision = await Act(f.Seller, revision, "SendQuote");
        var received = await Call(s => s.GetAsync(f.Buyer, revision.Id, default));
        Assert.Equal(quote.BuyerName, received.BuyerName);
        Assert.Equal(quote.SellerName, received.SellerName);
        Assert.Equal(quote.Number, revision.Number);
        Assert.Equal(quote.Revision + 1, revision.Revision);
        Assert.Equal("Superseded", (await Call(s => s.GetAsync(f.Seller, quote.Id, default))).State);
        Assert.Equal(revision.Id, (await Trade(s => s.GetAsync(f.Buyer, f.Rfq, default))).QuotationId);
        var list = await Trade(s => s.ListAsync(f.Buyer, 1, default));
        Assert.True(Assert.Single(list.Items, x => x.Id == f.Rfq).HasSentQuotation);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task LegacyRevision_MissingParties_UsesOriginalQuotationThenRfq(bool rootAlsoMissing)
    {
        var f = await Seed();
        var original = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq)), "SendQuote");
        var revision = await Act(f.Seller, original, "Revise");
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db.Set<SalesDocument>()
                .Where(x => x.Id == revision.Id || rootAlsoMissing && x.Id == original.Id)
                .ExecuteUpdateAsync(update =>
                    update.SetProperty(x => x.BuyerName, "").SetProperty(x => x.SellerName, "")
                );
        }
        revision = await Call(s => s.GetAsync(f.Seller, revision.Id, default));
        Assert.Equal(original.BuyerName, revision.BuyerName);
        Assert.Equal(original.SellerName, revision.SellerName);
        revision = await Act(f.Seller, revision, "SendQuote");
        var received = await Call(s => s.GetAsync(f.Buyer, revision.Id, default));
        Assert.Equal(original.BuyerName, received.BuyerName);
        Assert.Equal(original.SellerName, received.SellerName);
        // Published broken revisions must also render without rewriting their historical snapshot on read.
        string publication;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var saved = await db.Set<SalesDocument>().AsNoTracking().SingleAsync(x => x.Id == revision.Id);
            Assert.Equal(original.BuyerName, saved.BuyerName);
            Assert.Equal(original.SellerName, saved.SellerName);
            publication = saved.PublicationJson;
            Assert.Contains(original.BuyerName, publication);
            Assert.Contains(original.SellerName, publication);
            await db.Set<SalesDocument>()
                .Where(x => x.Id == revision.Id)
                .ExecuteUpdateAsync(update =>
                    update.SetProperty(x => x.BuyerName, "").SetProperty(x => x.SellerName, "")
                );
        }
        received = await Call(s => s.GetAsync(f.Buyer, revision.Id, default));
        Assert.Equal(original.BuyerName, received.BuyerName);
        Assert.Equal(original.SellerName, received.SellerName);
        var page = await Call(s => s.ListAsync(f.Buyer, "Quotation", null, null, 1, default, f.Rfq));
        Assert.All(
            page.Items,
            x =>
            {
                Assert.Equal(original.BuyerName, x.BuyerName);
                Assert.Equal(original.SellerName, x.SellerName);
            }
        );
        var next = await Act(f.Seller, await Call(s => s.GetAsync(f.Seller, revision.Id, default)), "Revise");
        Assert.Equal(original.BuyerName, next.BuyerName);
        Assert.Equal(original.SellerName, next.SellerName);
        using var finalScope = factory.Services.CreateScope();
        var finalDb = finalScope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(
            publication,
            (await finalDb.Set<SalesDocument>().SingleAsync(x => x.Id == revision.Id)).PublicationJson
        );
    }

    [Fact]
    public async Task ClosedRfq_BlocksNewPublications_ButExistingQuoteCanBeAccepted()
    {
        var f = await Seed();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var rfq = await db.Rfqs.SingleAsync(x => x.Id == f.Rfq);
            rfq.Status = "Open";
            await db.SaveChangesAsync();
        }
        var quote = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq)), "SendQuote");
        var revision = await Act(f.Seller, quote, "Revise");
        var buyerRfq = await Trade(s => s.GetAsync(f.Buyer, f.Rfq, default));
        var close = new RfqActionRequest
        {
            ExpectedVersion = buyerRfq.Version,
            Action = "Close",
            Message = "Stop receiving quotes",
            RequestKey = Guid.NewGuid(),
        };
        var closed = await Trade(s => s.ActAsync(f.Buyer, f.Rfq, close, default));
        Assert.Equal("Closed", closed.Status);
        Assert.Equal("Closed", (await Trade(s => s.ActAsync(f.Buyer, f.Rfq, close, default))).Status);
        Assert.True(closed.HasSentQuotation);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, revision, "SendQuote"));
        Assert.Equal(
            "Accepted",
            (await Act(f.Buyer, await Call(s => s.GetAsync(f.Buyer, quote.Id, default)), "Accept")).State
        );
    }

    [Theory]
    [InlineData("Quotation")]
    [InlineData("Order")]
    public async Task CancelledDocument_HasNoActions_AndRejectsMutations(string kind)
    {
        var f = await Seed();
        var draft =
            kind == "Quotation"
                ? await Create(f.Seller, Input(f.Rfq))
                : await Create(f.Seller, Input(f.Rfq, await Quote(f), "Order"));
        var file = await Call(s =>
            s.UploadAsync(f.Seller, draft.Id, "terms.pdf", "application/pdf", true, "%PDF-1.4 QA"u8.ToArray(), default)
        );
        draft = await Call(s => s.GetAsync(f.Seller, draft.Id, default));
        var cancelled = await Act(f.Seller, draft, "Cancel");
        Assert.Empty(cancelled.AllowedActions);
        Assert.Empty((await Call(s => s.GetAsync(f.Seller, cancelled.Id, default))).AllowedActions);
        foreach (
            var action in new[]
            {
                "Revise",
                "Message",
                "Reopen",
                "SendQuote",
                "Accept",
                "Cancel",
                "Hold",
                "Release",
                "Confirm",
            }
        )
            await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, cancelled, action));
        await Error(
            "DOCUMENT_LOCKED",
            () =>
                Call(s =>
                    s.UploadAsync(
                        f.Seller,
                        cancelled.Id,
                        "extra.pdf",
                        "application/pdf",
                        true,
                        "%PDF-1.4 extra"u8.ToArray(),
                        default
                    )
                )
        );
        await Error("DOCUMENT_LOCKED", () => Call(s => s.DeleteFileAsync(f.Seller, cancelled.Id, file.Id, default)));
        await Error("RFQ_QUOTATION_EXISTS", () => Create(f.Seller, Input(f.Rfq)));
        var unchanged = await Call(s => s.GetAsync(f.Seller, cancelled.Id, default));
        Assert.Equal(cancelled.Version, unchanged.Version);
        Assert.Equal(cancelled.Events.Count, unchanged.Events.Count);
        Assert.Single(unchanged.Files);
    }
}
