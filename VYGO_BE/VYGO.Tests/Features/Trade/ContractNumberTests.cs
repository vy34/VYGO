using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private static SaveSalesRequest NumberedContract(Guid rfq, SalesDocumentResponse quote, Guid numberKey) =>
        new()
        {
            RequestKey = Guid.NewGuid(),
            NumberReservationKey = numberKey,
            RfqId = rfq,
            SourceId = quote.Id,
            Kind = "Contract",
            Currency = "VND",
            Market = "Domestic",
            EffectiveFrom = DateOnly.FromDateTime(DateTime.UtcNow),
            EffectiveUntil = DateOnly.FromDateTime(DateTime.UtcNow).AddYears(1),
            PaymentTerms = "On delivery",
            Destination = "Warehouse",
            Lines =
            [
                new()
                {
                    SourceLineId = quote.Lines[0].Id,
                    Name = "Coffee",
                    Unit = "tons",
                    Quantity = 1,
                    UnitPrice = 1000,
                    TaxTreatment = "NotDeclared",
                },
            ],
        };

    [Fact]
    public async Task ContractNumber_IsReservedBeforeSaving_AndSavedWithoutAConfirmationDeadline()
    {
        var f = await Seed();
        var quote = await Quote(f);
        var key = Guid.NewGuid();
        var number = await Call(s => s.ReserveContractNumberAsync(f.Seller, new(quote.Id, key), default));
        Assert.Equal("CON-0000001", number.Number);
        Assert.Equal(number, await Call(s => s.ReserveContractNumberAsync(f.Seller, new(quote.Id, key), default)));
        var input = NumberedContract(f.Rfq, quote, key);
        var saved = await Create(f.Seller, input);
        Assert.Equal(number.Number, saved.Number);
        Assert.Null(saved.ValidUntil);
        Assert.Equal(saved.Id, (await Create(f.Seller, input)).Id);
        saved = await Approved(f.Seller, saved);
        saved = await Act(f.Buyer, saved, "Accept");
        Assert.Equal("Accepted", saved.State);
        var sellerView = await Call(s => s.GetAsync(f.Seller, saved.Id, default));
        Assert.Contains("Create:Order", sellerView.AllowedActions);
        await Error("NUMBER_RESERVATION_INVALID", () => Create(f.Seller, NumberedContract(f.Rfq, quote, key)));
    }

    [Fact]
    public async Task ContractNumbers_AreUniqueUnderConcurrency_AndReservationsCannotCrossDocumentKinds()
    {
        var f = await Seed();
        var quote = await Quote(f);
        await Error(
            "SALES_FORBIDDEN",
            () => Call(s => s.ReserveContractNumberAsync(f.Buyer, new(quote.Id, Guid.NewGuid()), default))
        );
        var numbers = await Task.WhenAll(
            Enumerable
                .Range(0, 3)
                .Select(_ => Call(s => s.ReserveContractNumberAsync(f.Seller, new(quote.Id, Guid.NewGuid()), default)))
        );
        Assert.Equal(3, numbers.Select(x => x.Number).Distinct().Count());
        Assert.All(numbers, number => Assert.StartsWith("CON-", number.Number));
        await Error(
            "REQUEST_KEY_REUSED",
            () => Call(s => s.ReserveQuotationNumberAsync(f.Seller, new(f.Rfq, numbers[0].RequestKey), default))
        );
    }
}
