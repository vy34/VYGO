using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private async Task<SalesDocumentResponse> CashWithEvidence(Guid actor, SaveSalesRequest input)
    {
        var cash = await Create(actor, input);
        await Call(s =>
            s.UploadAsync(
                actor,
                cash.Id,
                "transfer-proof.pdf",
                "application/pdf",
                true,
                "%PDF-1.4 settlement proof"u8.ToArray(),
                default
            )
        );
        return await Call(s => s.GetAsync(actor, cash.Id, default));
    }

    [Theory]
    [InlineData("Advance", true, "SubmitDocument")]
    [InlineData("Advance", false, "Confirm")]
    [InlineData("Payment", false, "Confirm")]
    [InlineData("Refund", false, "SubmitDocument")]
    [InlineData("Refund", true, "Confirm")]
    public async Task CashSubmission_RequiresSharedEvidence(string kind, bool buyer, string action)
    {
        var f = await Seed();
        var order = await Order(f);
        var source =
            kind == "Refund"
                ? await Act(
                    f.Seller,
                    await CashWithEvidence(f.Seller, CashInput(f.Rfq, order, "Advance", 100)),
                    "Confirm"
                )
                : order;
        var actor = buyer ? f.Buyer : f.Seller;
        // Refunds originate with the seller; the buyer confirms the same evidence.
        var owner = kind == "Refund" ? f.Seller : actor;
        var cash = await Create(owner, CashInput(f.Rfq, source, kind, 50));
        await Error("PAYMENT_EVIDENCE_REQUIRED", () => Act(actor, cash, action));
        Assert.Equal("Draft", (await Call(s => s.GetAsync(owner, cash.Id, default))).State);
        if (!buyer || kind == "Refund")
        {
            await Call(s =>
                s.UploadAsync(
                    owner,
                    cash.Id,
                    "internal.pdf",
                    "application/pdf",
                    false,
                    "%PDF-1.4 internal"u8.ToArray(),
                    default
                )
            );
            cash = await Call(s => s.GetAsync(owner, cash.Id, default));
            await Error("PAYMENT_EVIDENCE_REQUIRED", () => Act(actor, cash, action));
        }
        var proof = await Call(s =>
            s.UploadAsync(owner, cash.Id, "proof.pdf", "application/pdf", true, "%PDF-1.4 shared"u8.ToArray(), default)
        );
        cash = await Call(s => s.DeleteFileAsync(owner, cash.Id, proof.Id, default));
        await Error("PAYMENT_EVIDENCE_REQUIRED", () => Act(actor, cash, action));
        await Call(s =>
            s.UploadAsync(owner, cash.Id, "proof.pdf", "application/pdf", true, "%PDF-1.4 shared"u8.ToArray(), default)
        );
        cash = await Call(s => s.GetAsync(actor, cash.Id, default));
        var result = await Act(actor, cash, action);
        Assert.Equal(action == "Confirm" ? "Confirmed" : "Approved", result.State);
    }

    // Settlement fixtures follow the buyer declaration / seller receipt flow.
    private async Task<SalesDocumentResponse> DeclaredPayment(Guid buyer, SaveSalesRequest input)
    {
        var payment = await Create(buyer, input);
        await Call(s =>
            s.UploadAsync(
                buyer,
                payment.Id,
                "transfer-proof.pdf",
                "application/pdf",
                true,
                "%PDF-1.4 payment proof"u8.ToArray(),
                default
            )
        );
        payment = await Call(s => s.GetAsync(buyer, payment.Id, default));
        return await Act(buyer, payment, "SubmitPayment", "");
    }

    [Fact]
    public async Task PaymentProof_BuyerDeclarationRequiresEvidence_OnlySellerConfirms_SellerCanRecordActualReceipt()
    {
        var f = await Seed();
        var order = await Order(f);
        var sellerOrder = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Contains("Create:Payment", sellerOrder.AllowedActions);
        var actual = await Create(f.Seller, CashInput(f.Rfq, order, "Payment", 50));
        Assert.Contains("Confirm", actual.AllowedActions);
        Assert.DoesNotContain("SubmitPayment", actual.AllowedActions);
        await Act(f.Seller, actual, "Cancel");
        var input = new SaveSalesRequest
        {
            RequestKey = Guid.NewGuid(),
            RfqId = f.Rfq,
            SourceId = order.Id,
            Kind = "Payment",
            PaidAmount = 100,
            Currency = "VND",
        };
        var payment = await Create(f.Buyer, input);
        Assert.Contains("SubmitPayment", payment.AllowedActions);
        Assert.DoesNotContain("Confirm", payment.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, payment, "Confirm", ""));
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, payment, "Confirm", ""));
        await Error("PAYMENT_EVIDENCE_REQUIRED", () => Act(f.Buyer, payment, "SubmitPayment", ""));
        await Error(
            "SALES_FORBIDDEN",
            () =>
                Call(s =>
                    s.UploadAsync(
                        f.Buyer,
                        payment.Id,
                        "private.pdf",
                        "application/pdf",
                        false,
                        "%PDF-1.4 proof"u8.ToArray(),
                        default
                    )
                )
        );
        await Call(s =>
            s.UploadAsync(
                f.Buyer,
                payment.Id,
                "bank-transfer.png",
                "image/png",
                true,
                new byte[] { 137, 80, 78, 71, 13, 10, 26, 10, 1 },
                default
            )
        );
        payment = await Call(s => s.GetAsync(f.Buyer, payment.Id, default));
        var key = Guid.NewGuid();
        var version = payment.Version;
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
        await Error(
            "DOCUMENT_LOCKED",
            () => Call(s => s.DeleteFileAsync(f.Buyer, payment.Id, seller.Files[0].Id, default))
        );
        var pending = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal(100, pending.Money!.DeclaredPending);
        Assert.Equal(0, pending.Money.NetReceived);
        var confirmed = await Act(f.Seller, seller, "Confirm", "");
        Assert.Equal("Confirmed", confirmed.State);
        Assert.Equal(100, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.NetReceived);
    }
}
