using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task QuotationAttachments_RetryDoesNotDuplicate_AndDraftFilesCanBeDeleted()
    {
        var f = await Seed();
        var quote = await Create(f.Seller, Input(f.Rfq));
        var bytes = "%PDF-1.4 quotation attachment"u8.ToArray();
        var key = Guid.NewGuid();
        var file = await Call(s =>
            s.UploadAsync(f.Seller, quote.Id, "terms.pdf", "application/pdf", true, bytes, default, key)
        );
        Assert.Equal(key, file.Id);
        Assert.Equal(bytes.Length, file.Size);
        Assert.Equal(
            file,
            await Call(s =>
                s.UploadAsync(f.Seller, quote.Id, "terms.pdf", "application/pdf", true, bytes, default, key)
            )
        );
        var current = await Call(s => s.GetAsync(f.Seller, quote.Id, default));
        Assert.Single(current.Files);
        Assert.Single(current.Events, e => e.Action == "Attachment");
        Assert.Equal(bytes.Length, current.Files[0].Size);
        await Error(
            "REQUEST_KEY_REUSED",
            () =>
                Call(s =>
                    s.UploadAsync(f.Seller, quote.Id, "changed.pdf", "application/pdf", true, bytes, default, key)
                )
        );
        var another = await Create(f.Seller, Input(await AdditionalRfq(f.Rfq)));
        await Error(
            "REQUEST_KEY_REUSED",
            () =>
                Call(s =>
                    s.UploadAsync(f.Seller, another.Id, "terms.pdf", "application/pdf", true, bytes, default, key)
                )
        );
        await Error("SALES_NOT_FOUND", () => Call(s => s.DeleteFileAsync(f.Buyer, quote.Id, file.Id, default)));
        var deleted = await Call(s => s.DeleteFileAsync(f.Seller, quote.Id, file.Id, default));
        Assert.Empty(deleted.Files);
        Assert.Contains(deleted.Events, e => e.Action == "RemoveAttachment");
        await Error("FILE_NOT_FOUND", () => Call(s => s.FileAsync(f.Seller, quote.Id, file.Id, default)));
    }

    [Fact]
    public async Task QuotationAttachments_TenFileLimitStillAllowsRetry_AndRespectsPublishedPrivacy()
    {
        var f = await Seed();
        var quote = await Create(f.Seller, Input(f.Rfq));
        var bytes = "%PDF-1.4 attachment"u8.ToArray();
        var keys = Enumerable.Range(0, 10).Select(_ => Guid.NewGuid()).ToArray();
        foreach (var key in keys)
            await Call(s =>
                s.UploadAsync(f.Seller, quote.Id, "terms.pdf", "application/pdf", key != keys[0], bytes, default, key)
            );
        await Call(s =>
            s.UploadAsync(f.Seller, quote.Id, "terms.pdf", "application/pdf", true, bytes, default, keys[1])
        );
        Assert.Equal(10, (await Call(s => s.GetAsync(f.Seller, quote.Id, default))).Files.Count);
        await Error(
            "FILE_LIMIT",
            () =>
                Call(s =>
                    s.UploadAsync(
                        f.Seller,
                        quote.Id,
                        "extra.pdf",
                        "application/pdf",
                        true,
                        bytes,
                        default,
                        Guid.NewGuid()
                    )
                )
        );
        await Ops(s => s.SettingsAsync(f.Seller, f.Seller, false, default));
        quote = await Call(s => s.GetAsync(f.Seller, quote.Id, default));
        quote = await Act(f.Seller, quote, "SendQuote");
        Assert.Equal(9, (await Call(s => s.GetAsync(f.Buyer, quote.Id, default))).Files.Count);
        await Error("FILE_NOT_FOUND", () => Call(s => s.FileAsync(f.Buyer, quote.Id, keys[0], default)));
        await Error("DOCUMENT_LOCKED", () => Call(s => s.DeleteFileAsync(f.Seller, quote.Id, keys[1], default)));
    }
}
