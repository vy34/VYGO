using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Theory]
    [InlineData("Published")]
    [InlineData("Accepted")]
    [InlineData("Declined")]
    public async Task QuotationClosure_OnlySellerCanClose(string state)
    {
        var f = await Seed();
        var quote = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq)), "SendQuote");
        if (state != "Published")
            quote = await Act(
                f.Buyer,
                await Call(s => s.GetAsync(f.Buyer, quote.Id, default)),
                state == "Accepted" ? "Accept" : "Decline"
            );

        var buyerView = await Call(s => s.GetAsync(f.Buyer, quote.Id, default));
        Assert.DoesNotContain("Close", buyerView.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, buyerView, "Close"));

        var sellerView = await Call(s => s.GetAsync(f.Seller, quote.Id, default));
        Assert.Equal(state, sellerView.State);
        Assert.Contains("Close", sellerView.AllowedActions);
        var closed = await Act(f.Seller, sellerView, "Close");
        Assert.Equal("Closed", closed.State);
        Assert.Equal("Closed", (await Call(s => s.GetAsync(f.Buyer, quote.Id, default))).State);
    }
}
