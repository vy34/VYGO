using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    // Settlement fixtures follow the buyer declaration / seller receipt flow.
    private async Task<SalesDocumentResponse> DeclaredPayment(Guid buyer, SaveSalesRequest input)
    {
        var payment = await Create(buyer, input);
        await Call(s => s.UploadAsync(buyer, payment.Id, "transfer-proof.pdf", "application/pdf", true, "%PDF-1.4 payment proof"u8.ToArray(), default));
        payment = await Call(s => s.GetAsync(buyer, payment.Id, default));
        return await Act(buyer, payment, "SubmitPayment", "");
    }

    [Fact]
    public async Task PaymentProof_OnlyBuyerDeclares_RequiresEvidence_OnlySellerConfirms()
    {
        var f = await Seed(); var order = await Order(f);
        var sellerOrder = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.DoesNotContain("Create:Payment", sellerOrder.AllowedActions);
        await Error("PAYMENT_BUYER_REQUIRED", () => Create(f.Seller, CashInput(f.Rfq, order, "Payment", 100)));
        var input = new SaveSalesRequest { RequestKey = Guid.NewGuid(), RfqId = f.Rfq, SourceId = order.Id, Kind = "Payment", PaidAmount = 100, Currency = "VND" };
        var payment = await Create(f.Buyer, input);
        Assert.Contains("SubmitPayment", payment.AllowedActions);
        Assert.DoesNotContain("Confirm", payment.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, payment, "Confirm", ""));
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, payment, "Confirm", ""));
        await Error("PAYMENT_EVIDENCE_REQUIRED", () => Act(f.Buyer, payment, "SubmitPayment", ""));
        await Error("SALES_FORBIDDEN", () => Call(s => s.UploadAsync(f.Buyer, payment.Id, "private.pdf", "application/pdf", false, "%PDF-1.4 proof"u8.ToArray(), default)));
        await Call(s => s.UploadAsync(f.Buyer, payment.Id, "bank-transfer.png", "image/png", true, new byte[] {137,80,78,71,13,10,26,10,1}, default));
        payment = await Call(s => s.GetAsync(f.Buyer, payment.Id, default));
        var key = Guid.NewGuid(); var version = payment.Version;
        payment = await Act(f.Buyer, payment, "SubmitPayment", "", key);
        Assert.Equal("Approved", payment.State);
        Assert.Equal(payment.Id, (await Act(f.Buyer, payment with { Version = version }, "SubmitPayment", "", key)).Id);
        Assert.DoesNotContain("Edit", payment.AllowedActions);
        Assert.DoesNotContain("Confirm", payment.AllowedActions);
        var seller = await Call(s => s.GetAsync(f.Seller, payment.Id, default));
        Assert.Contains("Confirm", seller.AllowedActions);
        Assert.DoesNotContain("Edit", seller.AllowedActions);
        Assert.Single(seller.Files);
        Assert.NotEmpty((await Call(s => s.FileAsync(f.Seller, payment.Id, seller.Files[0].Id, default))).Content);
        await Error("DOCUMENT_LOCKED", () => Call(s => s.DeleteFileAsync(f.Buyer, payment.Id, seller.Files[0].Id, default)));
        var pending = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal(100, pending.Money!.DeclaredPending); Assert.Equal(0, pending.Money.NetReceived);
        var confirmed = await Act(f.Seller, seller, "Confirm", "");
        Assert.Equal("Confirmed", confirmed.State);
        Assert.Equal(100, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
    }
}
