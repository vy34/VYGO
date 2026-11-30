using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private static SaveSalesRequest TaxQuotation(Guid rfq, string code, string treatment, decimal rate) =>
        new()
        {
            RfqId = rfq,
            RequestKey = Guid.NewGuid(),
            ValidUntil = DateTimeOffset.UtcNow.AddDays(7),
            ShipByOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(14)),
            Destination = "Buyer warehouse",
            PaymentTerms = "Within 10 days",
            Lines =
            [
                new()
                {
                    Name = "Coffee",
                    Unit = "tons",
                    Quantity = 10,
                    UnitPrice = 1000,
                    TaxCode = code,
                    TaxTreatment = treatment,
                    TaxRate = rate,
                },
            ],
        };

    [Theory]
    [InlineData("00", "Rate", 0, 10000)]
    [InlineData("05", "Rate", 5, 10500)]
    [InlineData("08", "Rate", 8, 10800)]
    [InlineData("10", "Rate", 10, 11000)]
    [InlineData("KT", "Exempt", 0, 10000)]
    [InlineData("NK05", "NotDeclared", 0, 10000)]
    [InlineData("NK08", "NotDeclared", 0, 10000)]
    [InlineData("NK10", "NotDeclared", 0, 10000)]
    public async Task TaxCatalogue_PersistsCode_AndCalculatesWithTheSelectedTreatment(
        string code,
        string treatment,
        decimal rate,
        decimal total
    )
    {
        var f = await Seed();
        var quote = await Create(f.Seller, TaxQuotation(f.Rfq, code, treatment, rate));
        Assert.Equal(code, quote.Lines[0].TaxCode);
        Assert.Equal(total, quote.Total);
        Assert.Equal(code, (await Call(s => s.GetAsync(f.Seller, quote.Id, default))).Lines[0].TaxCode);
    }

    [Fact]
    public async Task TaxCatalogue_RejectsMismatchedCodeAndRate_AndUnknownCodes()
    {
        var f = await Seed();
        await Error("TAX_CODE_MISMATCH", () => Create(f.Seller, TaxQuotation(f.Rfq, "08", "Rate", 10)));
        await Error("TAX_CODE_MISMATCH", () => Create(f.Seller, TaxQuotation(f.Rfq, "NK08", "Rate", 8)));
        await Error("TAX_CODE_MISMATCH", () => Create(f.Seller, TaxQuotation(f.Rfq, "UNKNOWN", "Rate", 0)));
    }

    [Fact]
    public async Task TaxCatalogue_PreservesNotDeclaredGroup_ThroughRevisionAndBuyerOrder()
    {
        var f = await Seed();
        var quote = await Create(f.Seller, TaxQuotation(f.Rfq, "NK08", "NotDeclared", 0));
        await Ops(s => s.SettingsAsync(f.Seller, f.Seller, false, default));
        quote = await Act(f.Seller, quote, "SendQuote");
        var revision = await Act(f.Seller, quote, "Revise");
        Assert.Equal("NK08", revision.Lines[0].TaxCode);
        revision = await Act(f.Seller, revision, "SendQuote");
        Assert.Equal("NK08", (await Call(s => s.GetAsync(f.Buyer, revision.Id, default))).Lines[0].TaxCode);
        var changedCode = new SaveSalesRequest
        {
            RfqId = f.Rfq,
            SourceId = revision.Id,
            Kind = "Order",
            RequestKey = Guid.NewGuid(),
            Lines =
            [
                new()
                {
                    SourceLineId = revision.Lines[0].Id,
                    Name = "Coffee",
                    Unit = "tons",
                    Quantity = 10,
                    UnitPrice = 1000,
                    TaxCode = "NK05",
                    TaxTreatment = "NotDeclared",
                    TaxRate = 0,
                },
            ],
        };
        await Error("SOURCE_PRICE_MISMATCH", () => Create(f.Buyer, changedCode));
        var order = await Create(f.Buyer, Input(f.Rfq, revision, "Order"));
        Assert.Equal("NK08", order.Lines[0].TaxCode);
        Assert.Equal(10000, order.Total);
    }
}
