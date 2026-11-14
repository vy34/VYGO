using VYGO.Application.Trade;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private static SaveSalesRequest Merged(Guid rfq, SalesDocumentResponse a, SalesDocumentResponse b) => new()
    {
        RfqId = rfq, SourceId = a.Id, AdditionalSourceIds = [b.Id], Kind = "Order", RequestKey = Guid.NewGuid(), Currency = a.Currency,
        Destination = a.Destination, PaymentTerms = a.PaymentTerms, ValidUntil = a.ValidUntil,
        Lines = new[] { a, b }.Select(q => new SalesLineInput { SourceLineId = q.Lines[0].Id, Name = q.Lines[0].Name, Unit = q.Lines[0].Unit, Quantity = 3, UnitPrice = 1000, TaxTreatment = "NotDeclared" }).ToArray()
    };
    [Fact]
    public async Task MergedOrder_ReservesEveryQuoteRoot_AndCancellationReleasesAllSources()
    {
        var f = await Seed(); var a = await Quote(f); var b = await Quote((f.Seller, f.Buyer, await AdditionalRfq(f.Rfq)));
        Assert.Contains(await Call(s => s.CompatibleQuotesAsync(f.Seller, a.Id, default)), x => x.Id == b.Id);
        var order = await Create(f.Seller, Merged(f.Rfq, a, b)); Assert.Equal(2, order.Sources.Count); Assert.Equal(6000, order.Total);
        await Error("DOCUMENT_HAS_PENDING_CHILDREN", () => Act(f.Seller, b, "Close"));
        await Error("QUOTATION_ALREADY_CONVERTED", () => Create(f.Seller, Input(b.RfqId, b, "Order")));
        await Error("QUOTATION_ALREADY_CONVERTED", () => Create(f.Seller, Input(b.RfqId, b, "Contract")));
        order = await Act(f.Seller, order, "Cancel"); Assert.Equal(2, order.Sources.Count);
        var replacement = await Create(f.Seller, Input(b.RfqId, b, "Order")); Assert.Single(replacement.Sources);
        var available = await Call(s => s.SourceLinesAsync(f.Seller, a.Id, "Order", default)); Assert.Equal(10, available[0].Available);
    }
    [Fact]
    public async Task ConcurrentMergeAndSingleConversion_CannotConsumeSecondQuoteTwice()
    {
        var f = await Seed(); var a = await Quote(f); var b = await Quote((f.Seller, f.Buyer, await AdditionalRfq(f.Rfq)));
        async Task<bool> Run(SaveSalesRequest request)
        { try { await Create(f.Seller, request); return true; } catch (TradeException e) { Assert.Equal("QUOTATION_ALREADY_CONVERTED", e.Code); return false; } }
        var results = await Task.WhenAll(Run(Merged(f.Rfq, a, b)), Run(Input(b.RfqId, b, "Order")));
        Assert.Single(results, x => x);
    }
    [Fact]
    public async Task IncompatibleQuotation_IsRejectedBeforeAnySourceIsReserved()
    {
        var f = await Seed(); var a = await Quote(f);
        var b = await Create(f.Seller, new() { RfqId = await AdditionalRfq(f.Rfq), RequestKey = Guid.NewGuid(), Destination = "Different port", PaymentTerms = a.PaymentTerms, ValidUntil = a.ValidUntil,
            Lines = [new() { Name = "Coffee", Unit = "tons", Quantity = 10, UnitPrice = 1000, TaxTreatment = "NotDeclared" }] });
        b = await Approved(f.Seller, b); b = await Act(f.Seller, b, "Publish"); b = await Act(f.Buyer, b, "Accept");
        await Error("SOURCE_TERMS_MISMATCH", () => Create(f.Seller, Merged(f.Rfq, a, b)));
        Assert.Empty(await Call(s => s.CompatibleQuotesAsync(f.Seller, a.Id, default)));
        Assert.Equal(10, (await Call(s => s.SourceLinesAsync(f.Seller, a.Id, "Order", default)))[0].Available);
    }
}
