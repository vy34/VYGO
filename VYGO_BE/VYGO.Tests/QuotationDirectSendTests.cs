using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task QuotationChat_IsAvailableAfterSending_AllowsShortMessages_AndRetriesWithoutDuplicates()
    {
        var fixture = await Seed();
        var draft = await Create(fixture.Seller, Input(fixture.Rfq));
        Assert.DoesNotContain("Message", draft.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(fixture.Seller, draft, "Message", "Hi"));
        var quote = await Act(fixture.Seller, draft, "SendQuote");
        var key = Guid.NewGuid();
        var sent = await Act(fixture.Seller, quote, "Message", "Hi", key);
        var replay = await Act(fixture.Seller, quote, "Message", "Hi", key);
        Assert.Single(replay.Events, e => e.Action == "Message");
        var buyer = await Call(s => s.GetAsync(fixture.Buyer, sent.Id, default));
        Assert.Equal("Hi", Assert.Single(buyer.Events, e => e.Action == "Message").Message);
        buyer = await Act(fixture.Buyer, buyer, "Message", "Ok");
        Assert.Equal(2, buyer.Events.Count(e => e.Action == "Message"));
        await Error("MESSAGE_REQUIRED", () => Act(fixture.Buyer, buyer, "Message", " "));
    }

    [Fact]
    public async Task Quotation_SendsDirectlyEvenWhenOrganizationRequiresApproval()
    {
        var fixture = await Seed();
        var quote = await Create(fixture.Seller, Input(fixture.Rfq));
        Assert.Contains("SendQuote", quote.AllowedActions);
        Assert.DoesNotContain("Submit", quote.AllowedActions);
        quote = await Act(fixture.Seller, quote, "SendQuote");
        Assert.Equal("Published", quote.State);
        Assert.DoesNotContain(quote.Approvals, approval => approval.Active);
        var buyer = await Call(s => s.GetAsync(fixture.Buyer, quote.Id, default));
        Assert.Equal("Published", buyer.State);
        Assert.Contains("Create:Order", buyer.AllowedActions);
        Assert.DoesNotContain("SendQuote", buyer.AllowedActions);
    }

    [Fact]
    public async Task Quotation_AlreadyPendingApproval_CanBeSentDirectly()
    {
        var fixture = await Seed();
        var quote = await Create(fixture.Seller, Input(fixture.Rfq));
        quote = await Act(fixture.Seller, quote, "Submit");
        Assert.Equal("PendingApproval", quote.State);
        Assert.Contains("SendQuote", quote.AllowedActions);
        Assert.DoesNotContain("Approve", quote.AllowedActions);
        quote = await Act(fixture.Seller, quote, "SendQuote");
        Assert.Equal("Published", quote.State);
        Assert.DoesNotContain(quote.Approvals, approval => approval.Active);
    }
}
