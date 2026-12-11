using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    public async Task<SalesFileResponse> UploadAsync(
        Guid actor,
        Guid id,
        string name,
        string type,
        bool shared,
        byte[] bytes,
        CancellationToken ct,
        Guid? requestKey = null
    )
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var d = await Owned(actor, id, ct);
        var evidence =
            d.Kind == "Order" && await db.Set<SalesCase>().AnyAsync(x => x.OrderId == id && x.State != "Resolved", ct);
        Need(
            d.State != "Cancelled"
                && (
                    (await Actions(d, actor, ct)).Contains("Edit")
                    || evidence
                    || actor == d.BuyerId && SellerRecordedPayment(d) && Posted(d)
                    || d.Kind == "Contract" && d.State is "Approved" or "Accepted"
                ),
            "DOCUMENT_LOCKED"
        );
        Need(actor != d.BuyerId || shared, "SALES_FORBIDDEN", 403);
        Need(bytes.Length is > 4 and <= 5_000_000 && name.Length is > 0 and <= 200, "FILE_INVALID", 400);
        var valid =
            type == "application/pdf" && bytes.AsSpan(0, 4).SequenceEqual("%PDF"u8)
            || type == "image/png"
                && bytes.Length > 8
                && bytes.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
            || type == "image/jpeg" && bytes[0] == 255 && bytes[1] == 216 && bytes[2] == 255;
        Need(valid, "FILE_INVALID", 400);
        if (requestKey is Guid key)
        {
            Need(key != Guid.Empty, "REQUEST_KEY_REQUIRED", 400);
            var previous = await db.Set<SalesAttachment>().SingleOrDefaultAsync(x => x.Id == key, ct);
            if (previous != null)
            {
                Need(
                    previous.DocumentId == id
                        && previous.Name == Path.GetFileName(name)
                        && previous.ContentType == type
                        && previous.Shared == shared
                        && previous.Content.AsSpan().SequenceEqual(bytes),
                    "REQUEST_KEY_REUSED"
                );
                return new(previous.Id, previous.Name, previous.Shared) { Size = previous.Content.Length };
            }
        }
        Need(await db.Set<SalesAttachment>().CountAsync(x => x.DocumentId == id, ct) < 10, "FILE_LIMIT", 400);
        var file = new SalesAttachment
        {
            Id = requestKey ?? Guid.NewGuid(),
            DocumentId = id,
            Name = Path.GetFileName(name),
            ContentType = type,
            Shared = shared,
            Content = bytes,
        };
        db.Add(file);
        Event(d, actor, "Attachment", shared ? file.Name : "Internal attachment", !shared);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(file.Id, file.Name, file.Shared) { Size = bytes.Length };
    }

    public async Task<SalesDocumentResponse> DeleteFileAsync(Guid actor, Guid id, Guid file, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var d = await Owned(actor, id, ct);
        Need((await Actions(d, actor, ct)).Contains("Edit"), "DOCUMENT_LOCKED");
        var attachment = await db.Set<SalesAttachment>()
            .SingleOrDefaultAsync(x => x.Id == file && x.DocumentId == id, ct);
        Need(attachment != null, "FILE_NOT_FOUND", 404);
        db.Remove(attachment!);
        Event(
            d,
            actor,
            "RemoveAttachment",
            attachment!.Shared ? attachment.Name : "Internal attachment",
            !attachment.Shared
        );
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(actor, id, ct);
    }

    public async Task<(string Name, string Type, byte[] Content)> FileAsync(
        Guid actor,
        Guid id,
        Guid file,
        CancellationToken ct
    )
    {
        var d = await Owned(actor, id, ct);
        var role = await Role(actor, d.OrganizationId, ct);
        var f = await db.Set<SalesAttachment>()
            .SingleOrDefaultAsync(x => x.Id == file && x.DocumentId == id && (role != null || x.Shared), ct);
        Need(f is not null, "FILE_NOT_FOUND", 404);
        return (f!.Name, f.ContentType, f.Content);
    }
}
