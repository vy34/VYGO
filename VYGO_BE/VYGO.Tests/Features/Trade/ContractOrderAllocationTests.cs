using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task BuyerCanCreateAnOrderFromAnAcceptedContract_AndSubmittedOrdersReserveTheRemainingQuantity()
    {
        var f = await Seed();
        var quote = await Quote(f);
        var contract = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, quote, "Contract")));
        contract = await Act(f.Buyer, contract, "Accept");
        Assert.Contains("Create:Order", contract.AllowedActions);
        Assert.Equal(10, (await Call(s => s.SourceLinesAsync(f.Buyer, contract.Id, "Order", default)))[0].Available);
        var order = await Create(f.Buyer, Input(f.Rfq, contract, "Order", 3));
        Assert.Equal(contract.Id, order.SourceId);
        Assert.Equal(10, (await Call(s => s.SourceLinesAsync(f.Buyer, contract.Id, "Order", default)))[0].Available);
        order = await Act(f.Buyer, order, "PlaceOrder");
        Assert.Equal(7, (await Call(s => s.SourceLinesAsync(f.Buyer, contract.Id, "Order", default)))[0].Available);
        var sellerView = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        order = await Act(
            f.Seller,
            sellerView,
            "ConfirmOrder",
            shipByOn: sellerView.RequestedDeliveryOn ?? sellerView.ShipByOn
        );
        Assert.Equal("Accepted", order.State);
        var current = await Call(s => s.GetAsync(f.Buyer, contract.Id, default));
        Assert.Equal(3, current.Lines[0].OrderedQuantity);
    }

    [Fact]
    public async Task ContractAllocation_SeparatesConfirmedOrdersFromReservations_AndReleasesCancelledOrDeclinedOrders()
    {
        var f = await Seed();
        var quote = await Quote(f);
        var contract = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, quote, "Contract")));
        contract = await Act(f.Buyer, contract, "Accept");
        var confirmed = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, contract, "Order", 3)));
        await Act(f.Buyer, confirmed, "Accept");
        var pending = await Create(f.Seller, Input(f.Rfq, contract, "Order", 2));

        var current = await Call(s => s.GetAsync(f.Seller, contract.Id, default));
        Assert.Equal(10, current.Lines[0].Quantity);
        Assert.Equal(3, current.Lines[0].OrderedQuantity);
        Assert.Equal(5, current.Lines[0].Reserved);
        Assert.Equal(5, (await Call(s => s.SourceLinesAsync(f.Seller, contract.Id, "Order", default)))[0].Available);

        await Act(f.Seller, pending, "Cancel");
        var declined = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, contract, "Order", 2)));
        await Act(f.Buyer, declined, "Decline");
        current = await Call(s => s.GetAsync(f.Seller, contract.Id, default));
        Assert.Equal(3, current.Lines[0].OrderedQuantity);
        Assert.Equal(3, current.Lines[0].Reserved);
        Assert.Equal(7, (await Call(s => s.SourceLinesAsync(f.Seller, contract.Id, "Order", default)))[0].Available);
    }
}
