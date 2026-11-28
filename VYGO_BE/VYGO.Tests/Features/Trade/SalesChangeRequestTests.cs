using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Theory]
    [InlineData("Contract", false)]
    [InlineData("Contract", true)]
    [InlineData("Order", false)]
    [InlineData("Order", true)]
    public async Task BuyerChangeRequest_AllowsSellerToEditAndResend(string kind, bool legacy)
    {
        var f = await Seed();
        var quote = await Quote(f);
        var sent = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, quote, kind)));
        Assert.DoesNotContain("Edit", sent.AllowedActions);
        var requested = await Act(f.Buyer, sent, "RequestChange", "Please change payment terms");
        Assert.Equal("ChangesRequested", requested.State);
        Assert.Contains(
            requested.Events,
            e => e.Action == "ChangeRequested" && e.Message == "Please change payment terms"
        );
        if (legacy)
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var saved = await db.Set<SalesDocument>().SingleAsync(x => x.Id == sent.Id);
            saved.State = "Approved";
            await db.SaveChangesAsync();
        }
        var buyerView = await Call(s => s.GetAsync(f.Buyer, sent.Id, default));
        Assert.DoesNotContain("Edit", buyerView.AllowedActions);
        Assert.DoesNotContain("Accept", buyerView.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, buyerView, "Accept"));
        var sellerView = await Call(s => s.GetAsync(f.Seller, sent.Id, default));
        Assert.Contains("Edit", sellerView.AllowedActions);
        Assert.Contains("Submit", sellerView.AllowedActions);
        var input = Input(f.Rfq, quote, kind);
        var edited = await Call(s =>
            s.SaveAsync(
                f.Seller,
                sent.Id,
                new SaveSalesRequest
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = sellerView.Version,
                    RfqId = f.Rfq,
                    SourceId = quote.Id,
                    Kind = kind,
                    Currency = input.Currency,
                    Market = input.Market,
                    ValidUntil = input.ValidUntil,
                    Destination = input.Destination,
                    PaymentTerms = "Payment within 45 days",
                    Lines = input.Lines,
                    EffectiveFrom = input.EffectiveFrom,
                    EffectiveUntil = input.EffectiveUntil,
                },
                default
            )
        );
        Assert.Equal("ChangesRequested", edited.State);
        buyerView = await Call(s => s.GetAsync(f.Buyer, sent.Id, default));
        Assert.DoesNotContain("Accept", buyerView.AllowedActions);
        var resent = await Act(f.Seller, edited, "Submit");
        Assert.Equal("Approved", resent.State);
        Assert.DoesNotContain("Edit", resent.AllowedActions);
        buyerView = await Call(s => s.GetAsync(f.Buyer, sent.Id, default));
        Assert.Equal("Payment within 45 days", buyerView.PaymentTerms);
        Assert.Contains("Accept", buyerView.AllowedActions);
        Assert.Equal("Accepted", (await Act(f.Buyer, buyerView, "Accept")).State);
    }
}
