using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private static SaveSalesRequest Merged(Guid rfq, SalesDocumentResponse a, SalesDocumentResponse b) =>
        new()
        {
            RfqId = rfq,
            SourceId = a.Id,
            AdditionalSourceIds = [b.Id],
            Kind = "Order",
            RequestKey = Guid.NewGuid(),
            Currency = a.Currency,
            Destination = a.Destination,
            PaymentTerms = a.PaymentTerms,
            ValidUntil = a.ValidUntil,
            Lines = new[] { a, b }
                .Select(q => new SalesLineInput
                {
                    SourceLineId = q.Lines[0].Id,
                    Name = q.Lines[0].Name,
                    Unit = q.Lines[0].Unit,
                    Quantity = 3,
                    UnitPrice = 1000,
                    TaxTreatment = "NotDeclared",
                })
                .ToArray(),
        };

    [Fact]
    public async Task MergedOrder_TracksEveryQuoteRoot_WithoutPreventingReuse()
    {
        var f = await Seed();
        var a = await Quote(f);
        var b = await Quote((f.Seller, f.Buyer, await AdditionalRfq(f.Rfq)));
        Assert.Contains(await Call(s => s.CompatibleQuotesAsync(f.Seller, a.Id, default)), x => x.Id == b.Id);
        var order = await Create(f.Seller, Merged(f.Rfq, a, b));
        Assert.Equal(2, order.Sources.Count);
        Assert.Equal(6000, order.Total);
        await Error("DOCUMENT_HAS_PENDING_CHILDREN", () => Act(f.Seller, b, "Close"));
        Assert.Single((await Create(f.Seller, Input(b.RfqId, b, "Order"))).Sources);
        Assert.Single((await Create(f.Seller, Input(b.RfqId, b, "Contract"))).Sources);
        order = await Act(f.Seller, order, "Cancel");
        Assert.Equal(2, order.Sources.Count);
        var replacement = await Create(f.Seller, Input(b.RfqId, b, "Order"));
        Assert.Single(replacement.Sources);
        var available = await Call(s => s.SourceLinesAsync(f.Seller, a.Id, "Order", default));
        Assert.Equal(10, available[0].Available);
    }

    [Fact]
    public async Task ConcurrentMergeAndSingleOrder_CanReuseTheSameQuotation()
    {
        var f = await Seed();
        var a = await Quote(f);
        var b = await Quote((f.Seller, f.Buyer, await AdditionalRfq(f.Rfq)));
        var results = await Task.WhenAll(
            Create(f.Seller, Merged(f.Rfq, a, b)),
            Create(f.Seller, Input(b.RfqId, b, "Order"))
        );
        Assert.NotEqual(results[0].Id, results[1].Id);
    }

    [Fact]
    public async Task IncompatibleQuotation_IsRejectedBeforeAnySourceIsReserved()
    {
        var f = await Seed();
        var a = await Quote(f);
        var b = await Create(
            f.Seller,
            new()
            {
                RfqId = await AdditionalRfq(f.Rfq),
                RequestKey = Guid.NewGuid(),
                Destination = "Different port",
                PaymentTerms = a.PaymentTerms,
                ValidUntil = a.ValidUntil,
                ShipByOn = a.ShipByOn,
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
            }
        );
        b = await Approved(f.Seller, b);
        b = await Act(f.Seller, b, "Publish");
        b = await Act(f.Buyer, b, "Accept");
        await Error("SOURCE_TERMS_MISMATCH", () => Create(f.Seller, Merged(f.Rfq, a, b)));
        Assert.Empty(await Call(s => s.CompatibleQuotesAsync(f.Seller, a.Id, default)));
        Assert.Equal(10, (await Call(s => s.SourceLinesAsync(f.Seller, a.Id, "Order", default)))[0].Available);
    }
}
