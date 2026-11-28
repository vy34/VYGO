using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task SentContract_AllowsBothPartiesToAddFiles_WithoutUnlockingItsTerms()
    {
        var f = await Seed();
        var quote = await Quote(f);
        var contract = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, quote, "Contract")));
        Assert.True(contract.CanAddAttachments);
        Assert.DoesNotContain("Edit", contract.AllowedActions);
        var sellerFile = await Call(s =>
            s.UploadAsync(
                f.Seller,
                contract.Id,
                "contract.pdf",
                "application/pdf",
                true,
                "%PDF-1.4 contract"u8.ToArray(),
                default
            )
        );
        var buyerFile = await Call(s =>
            s.UploadAsync(
                f.Buyer,
                contract.Id,
                "signed.pdf",
                "application/pdf",
                true,
                "%PDF-1.4 signed"u8.ToArray(),
                default
            )
        );
        await Error(
            "SALES_FORBIDDEN",
            () =>
                Call(s =>
                    s.UploadAsync(
                        f.Buyer,
                        contract.Id,
                        "private.pdf",
                        "application/pdf",
                        false,
                        "%PDF-1.4 private"u8.ToArray(),
                        default
                    )
                )
        );
        var buyer = await Call(s => s.GetAsync(f.Buyer, contract.Id, default));
        Assert.Contains(buyer.Files, file => file.Id == sellerFile.Id);
        Assert.Contains(buyer.Files, file => file.Id == buyerFile.Id);
        Assert.Equal("Approved", buyer.State);
        contract = await Act(f.Buyer, buyer, "Accept");
        Assert.True(contract.CanAddAttachments);
        await Call(s =>
            s.UploadAsync(
                f.Seller,
                contract.Id,
                "appendix.pdf",
                "application/pdf",
                true,
                "%PDF-1.4 appendix"u8.ToArray(),
                default
            )
        );
        await Error(
            "DOCUMENT_LOCKED",
            () => Call(s => s.DeleteFileAsync(f.Buyer, contract.Id, sellerFile.Id, default))
        );
        await Error(
            "SALES_NOT_FOUND",
            () =>
                Call(s =>
                    s.UploadAsync(
                        Guid.NewGuid(),
                        contract.Id,
                        "other.pdf",
                        "application/pdf",
                        true,
                        "%PDF-1.4 other"u8.ToArray(),
                        default
                    )
                )
        );
    }
}
