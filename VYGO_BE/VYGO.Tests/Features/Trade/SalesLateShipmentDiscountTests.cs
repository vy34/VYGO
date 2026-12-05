using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Services;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task LateShipmentDiscount_AppliesOnlyToNextConfirmedOrder(bool buyerPlaced)
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var terms = new PaymentScheduleTerms { Lines = [new() { Label = "On receipt", Trigger = "EachReceipt" }] };
        var quote = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, schedule: terms)), "SendQuote");
        quote = await Act(f.Buyer, quote, "Accept");
        Assert.Null(quote.AvailableLateShipmentDiscountPercent);

        async Task<SalesDocumentResponse> PrepareOrder(bool placedByBuyer)
        {
            var input = Input(f.Rfq, quote, "Order", schedule: terms, shipByOn: today);
            return placedByBuyer
                ? await Act(f.Buyer, await Create(f.Buyer, input), "PlaceOrder")
                : await Approved(f.Seller, await Create(f.Seller, input));
        }

        Task<SalesDocumentResponse> ConfirmOrder(SalesDocumentResponse order, bool placedByBuyer, Guid? key = null) =>
            placedByBuyer
                ? Act(f.Seller, order, "ConfirmOrder", key: key, shipByOn: today)
                : Act(f.Buyer, order, "Accept", key: key);

        var first = await ConfirmOrder(await PrepareOrder(false), false);
        var onTime = await Create(f.Seller, Input(f.Rfq, first, "Delivery", quantity: 2));
        onTime = await Act(f.Seller, onTime, "Confirm", occurredOn: today);
        Assert.False(onTime.Shipment!.IsLate);

        var beforeLateShipment = await ConfirmOrder(await PrepareOrder(true), true);
        Assert.Equal(0m, beforeLateShipment.Money!.LateShipmentDiscount);

        first = await SetShipmentDeadline(f.Seller, first, today.AddDays(-1));
        var late = await Create(f.Seller, Input(f.Rfq, first, "Delivery", quantity: 2));
        var next = await PrepareOrder(buyerPlaced);
        Assert.Equal(0m, next.Money!.LateShipmentDiscount);
        Assert.True((await Act(f.Seller, late, "Confirm", occurredOn: today)).Shipment!.IsLate);

        var quoteWithDiscount = await Call(s => s.GetAsync(f.Buyer, quote.Id, default));
        Assert.Equal(10, quoteWithDiscount.AvailableLateShipmentDiscountPercent);
        var orderWithEstimate = await Call(s => s.GetAsync(f.Buyer, next.Id, default));
        Assert.Equal(10, orderWithEstimate.AvailableLateShipmentDiscountPercent);
        Assert.Equal(0m, orderWithEstimate.Money!.LateShipmentDiscount);
        Assert.Equal(10000m, orderWithEstimate.Money.Expected);

        var key = Guid.NewGuid();
        var discounted = await ConfirmOrder(next, buyerPlaced, key);
        Assert.Null(discounted.AvailableLateShipmentDiscountPercent);
        Assert.Equal(1000m, discounted.Money!.LateShipmentDiscount);
        Assert.Equal(9000m, discounted.Money.Expected);
        Assert.Equal(9000m, discounted.Money.Outstanding);
        Assert.Equal(9000m, Assert.Single(discounted.PaymentSchedule!.Installments).Amount);
        Assert.Equal(discounted.Money, (await ConfirmOrder(next, buyerPlaced, key)).Money);
        Assert.Equal(10000m, (await Call(s => s.GetAsync(f.Buyer, first.Id, default))).Money!.Expected);
        Assert.Null((await Call(s => s.GetAsync(f.Buyer, quote.Id, default))).AvailableLateShipmentDiscountPercent);

        var partial = await Create(f.Seller, Input(f.Rfq, discounted, "Delivery", quantity: 4));
        partial = await Act(f.Seller, partial, "Confirm", occurredOn: today);
        await Act(f.Buyer, partial, "AcknowledgeDelivery", occurredOn: today);
        discounted = await Call(s => s.GetAsync(f.Buyer, discounted.Id, default));
        Assert.Equal(3600m, discounted.PaymentSchedule!.Due);
        await Error("PAYMENT_EXCEEDS_BALANCE", () => Create(f.Buyer, CashInput(f.Rfq, discounted, "Payment", 10000)));

        var anotherBatch = await Create(f.Seller, Input(f.Rfq, first, "Delivery", quantity: 2));
        Assert.True((await Act(f.Seller, anotherBatch, "Confirm", occurredOn: today)).Shipment!.IsLate);
        var following = await ConfirmOrder(await PrepareOrder(!buyerPlaced), !buyerPlaced);
        Assert.Equal(0m, following.Money!.LateShipmentDiscount);
        Assert.Equal(10000m, following.Money.Expected);
    }
}
