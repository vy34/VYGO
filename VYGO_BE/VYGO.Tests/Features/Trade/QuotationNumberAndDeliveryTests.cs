using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private static SaveSalesRequest NumberedQuotation(
        Guid rfq,
        Guid key,
        string delivery = "Seller delivery by road"
    ) =>
        new()
        {
            RfqId = rfq,
            RequestKey = Guid.NewGuid(),
            NumberReservationKey = key,
            DeliveryMethod = delivery,
            ValidUntil = DateTimeOffset.UtcNow.AddDays(7),
            ShipByOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(14)),
            Destination = "Buyer warehouse",
            PaymentTerms = "Balance on delivery",
            Lines =
            [
                new()
                {
                    Name = "Coffee",
                    Unit = "tons",
                    Quantity = 10,
                    UnitPrice = 1000,
                    TaxTreatment = "NotDeclared",
                },
            ],
        };

    [Fact]
    public async Task QuotationNumber_ReservesImmediately_IsIdempotent_AndSurvivesConcurrentCreation()
    {
        var f = await Seed();
        var key = Guid.NewGuid();
        var number = await Call(s => s.ReserveQuotationNumberAsync(f.Seller, new(f.Rfq, key), default));
        Assert.Equal("QUO-0000001", number.Number);
        Assert.Equal(number, await Call(s => s.ReserveQuotationNumberAsync(f.Seller, new(f.Rfq, key), default)));
        await Error(
            "SALES_FORBIDDEN",
            () => Call(s => s.ReserveQuotationNumberAsync(f.Buyer, new(f.Rfq, Guid.NewGuid()), default))
        );
        var next = await Task.WhenAll(
            Enumerable
                .Range(0, 3)
                .Select(_ => Call(s => s.ReserveQuotationNumberAsync(f.Seller, new(f.Rfq, Guid.NewGuid()), default)))
        );
        Assert.Equal(3, next.Select(x => x.Number).Distinct().Count());
        Assert.DoesNotContain(next, x => x.Number == number.Number);
        var fifth = await Call(s => s.ReserveQuotationNumberAsync(f.Seller, new(f.Rfq, Guid.NewGuid()), default));
        Assert.Equal("QUO-0000005", fifth.Number);
        var request = NumberedQuotation(f.Rfq, key);
        var saved = await Create(f.Seller, request);
        Assert.Equal(number.Number, saved.Number);
        Assert.Equal(saved.Id, (await Create(f.Seller, request)).Id);
        await Error("RFQ_QUOTATION_EXISTS", () => Create(f.Seller, NumberedQuotation(f.Rfq, key)));
        await Error("RFQ_QUOTATION_EXISTS", () => Create(f.Seller, Input(f.Rfq)));
        var other = await Seed();
        await Error(
            "REQUEST_KEY_REUSED",
            () => Call(s => s.ReserveQuotationNumberAsync(f.Seller, new(other.Rfq, key), default))
        );
        await Error("NUMBER_RESERVATION_INVALID", () => Create(other.Seller, NumberedQuotation(other.Rfq, key)));
    }

    [Fact]
    public async Task DeliveryMethod_Persists_IsPublished_AndPassesToBuyerOrderAndDelivery()
    {
        var f = await Seed();
        var number = await Call(s => s.ReserveQuotationNumberAsync(f.Seller, new(f.Rfq, Guid.NewGuid()), default));
        var quote = await Create(f.Seller, NumberedQuotation(f.Rfq, number.RequestKey));
        Assert.Equal("Seller delivery by road", quote.DeliveryMethod);
        await Ops(s => s.SettingsAsync(f.Seller, f.Seller, false, default));
        quote = await Act(f.Seller, quote, "SendQuote");
        Assert.Equal(quote.DeliveryMethod, (await Call(s => s.GetAsync(f.Buyer, quote.Id, default))).DeliveryMethod);
        var order = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        Assert.Equal(quote.DeliveryMethod, order.DeliveryMethod);
        order = await Act(f.Buyer, order, "PlaceOrder");
        order = await Act(f.Seller, order, "ConfirmOrder", shipByOn: order.RequestedDeliveryOn ?? order.ShipByOn);
        var delivery = await Create(f.Seller, Input(f.Rfq, order, "Delivery"));
        Assert.Equal(quote.DeliveryMethod, delivery.DeliveryMethod);
    }

    [Fact]
    public async Task DeliveryMethod_IsPreservedWhenQuotationIsRevised()
    {
        var f = await Seed();
        var number = await Call(s => s.ReserveQuotationNumberAsync(f.Seller, new(f.Rfq, Guid.NewGuid()), default));
        var quote = await Create(f.Seller, NumberedQuotation(f.Rfq, number.RequestKey, "Buyer pickup"));
        await Ops(s => s.SettingsAsync(f.Seller, f.Seller, false, default));
        quote = await Act(f.Seller, quote, "SendQuote");
        var revision = await Act(f.Seller, quote, "Revise");
        Assert.Equal("Buyer pickup", revision.DeliveryMethod);
        Assert.Equal(quote.Number, revision.Number);
    }
}
