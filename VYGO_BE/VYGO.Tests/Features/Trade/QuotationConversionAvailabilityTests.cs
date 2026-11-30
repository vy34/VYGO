using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ValidQuotation_AllowsRepeatedFullOrders_AndKeepsQuotedAmounts(bool buyerPlaces)
    {
        var f = await Seed();
        var quote = buyerPlaces ? await Published(f) : await Quote(f);
        var actor = buyerPlaces ? f.Buyer : f.Seller;
        for (var i = 0; i < 3; i++)
        {
            var order = await Create(actor, Input(f.Rfq, quote, "Order"));
            order = await Act(actor, order, buyerPlaces ? "PlaceOrder" : "Submit");
            Assert.Equal(quote.Total, order.Total);
            Assert.Equal(quote.Lines[0].Quantity, order.Lines[0].Quantity);
            Assert.Equal(quote.Lines[0].UnitPrice, order.Lines[0].UnitPrice);
            var current = await Call(s => s.GetAsync(actor, quote.Id, default));
            Assert.Contains("Create:Order", current.AllowedActions);
            Assert.Equal(10, (await Call(s => s.SourceLinesAsync(actor, quote.Id, "Order", default)))[0].Available);
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ExpiredQuotation_BlocksNewOrdersAndSendingEarlierDrafts_ButExistingOrderRemainsExecutable(
        bool acceptedQuote
    )
    {
        var f = await Seed();
        var quote = acceptedQuote ? await Quote(f) : await Published(f);
        var first = await Act(f.Buyer, await Create(f.Buyer, Input(f.Rfq, quote, "Order")), "PlaceOrder");
        first = await Act(f.Seller, first, "ConfirmOrder", shipByOn: first.RequestedDeliveryOn ?? first.ShipByOn);
        var draft = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db.Set<SalesDocument>()
                .Where(d => d.Id == quote.Id)
                .ExecuteUpdateAsync(update =>
                    update.SetProperty(d => d.ValidUntil, DateTimeOffset.UtcNow.AddSeconds(-1))
                );
        }
        var expired = await Call(s => s.GetAsync(f.Buyer, quote.Id, default));
        Assert.DoesNotContain("Create:Order", expired.AllowedActions);
        await Error("SOURCE_UNAVAILABLE", () => Call(s => s.SourceLinesAsync(f.Buyer, quote.Id, "Order", default)));
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Buyer, Input(f.Rfq, quote, "Order")));
        await Error("SOURCE_UNAVAILABLE", () => Act(f.Buyer, draft, "PlaceOrder"));
        var delivery = await Create(f.Seller, Input(f.Rfq, first, "Delivery"));
        Assert.Equal("Confirmed", (await Act(f.Seller, delivery, "Confirm")).State);
    }

    [Fact]
    public async Task RepeatedBuyerOrders_IndependentlyApplyDiscountTaxAndFees()
    {
        var f = await Seed();
        var quote = await Create(
            f.Seller,
            new()
            {
                RfqId = f.Rfq,
                RequestKey = Guid.NewGuid(),
                ValidUntil = DateTimeOffset.UtcNow.AddDays(7),
                ShipByOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(14)),
                Destination = "Warehouse",
                PaymentTerms = "On receipt",
                DocumentDiscount = 3,
                Fee = 5,
                FeeTaxRate = 8,
                Lines =
                [
                    new()
                    {
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 10,
                        UnitPrice = 17,
                        DiscountRate = 2,
                        TaxTreatment = "Rate",
                        TaxRate = 8,
                    },
                ],
            }
        );
        quote = await Act(f.Seller, quote, "SendQuote");
        for (var i = 0; i < 3; i++)
        {
            var request = new VYGO.Api.Features.Trade.Contracts.SaveSalesRequest
            {
                RfqId = f.Rfq,
                RequestKey = Guid.NewGuid(),
                Kind = "Order",
                SourceId = quote.Id,
                ValidUntil = quote.ValidUntil,
                Destination = quote.Destination,
                PaymentTerms = quote.PaymentTerms,
                Lines =
                [
                    new()
                    {
                        SourceLineId = quote.Lines[0].Id,
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 10,
                        UnitPrice = 17,
                        DiscountRate = 2,
                        TaxTreatment = "Rate",
                        TaxRate = 8,
                    },
                ],
            };
            var order = await Act(f.Buyer, await Create(f.Buyer, request), "PlaceOrder");
            Assert.Equal(quote.Total, order.Total);
            Assert.Equal(quote.Fee, order.Fee);
            Assert.Equal(quote.DocumentDiscount, order.DocumentDiscount);
            Assert.Equal(quote.Lines[0].Tax, order.Lines[0].Tax);
        }
    }
}
