using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class OnboardingService
{
    private async Task CheckFile(Guid owner, JsonElement attachment, bool image, CancellationToken ct)
    {
        var id = Text(attachment, "id");
        Require(
            id.StartsWith(owner + "/", StringComparison.Ordinal) && Guid.TryParse(id.Split('/').Last(), out _),
            "FILE_MISSING"
        );
        var guid = Guid.Parse(id.Split('/').Last());
        var file = await db.PrivateAttachments.SingleOrDefaultAsync(x => x.Id == guid && x.OwnerId == owner, ct);
        Require(
            file is not null
                && File.Exists(Path.Combine(StorageRoot, guid.ToString("N")))
                && (
                    image
                        ? file.ContentType.StartsWith("image/") && file.Size <= 5 * 1024 * 1024
                        : file.ContentType is "application/pdf" or "image/png" or "image/jpeg"
                ),
            "FILE_MISSING"
        );
    }

    public async Task<AttachmentResponse> UploadAsync(
        Guid owner,
        string name,
        string contentType,
        byte[] bytes,
        CancellationToken ct
    )
    {
        Require(bytes.Length is > 0 and <= 15 * 1024 * 1024, "FILE_INVALID");
        var pdf =
            contentType == "application/pdf"
            && bytes.AsSpan().StartsWith("%PDF-"u8)
            && System.Text.Encoding.Latin1.GetString(bytes.AsSpan(Math.Max(0, bytes.Length - 1024))).Contains("%%EOF");
        var png =
            contentType == "image/png"
            && bytes.Length >= 33
            && bytes.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
            && bytes.AsSpan(12, 4).SequenceEqual("IHDR"u8);
        var jpg =
            contentType == "image/jpeg"
            && bytes.Length >= 4
            && bytes[0] == 255
            && bytes[1] == 216
            && bytes[^2] == 255
            && bytes[^1] == 217;
        var webp =
            contentType == "image/webp"
            && bytes.Length >= 16
            && bytes.AsSpan(0, 4).SequenceEqual("RIFF"u8)
            && bytes.AsSpan(8, 4).SequenceEqual("WEBP"u8);
        Require(pdf || png || jpg || webp, "FILE_INVALID");
        Require(!contentType.StartsWith("image/") || bytes.Length <= 5 * 1024 * 1024 || !webp, "FILE_INVALID");
        // Bound unsubmitted uploads per account to avoid unbounded private storage usage.
        Require(await db.PrivateAttachments.Where(x => x.OwnerId == owner).CountAsync(ct) < 300, "FILE_QUOTA_EXCEEDED");
        var file = new PrivateAttachment
        {
            OwnerId = owner,
            Name = Path.GetFileName(name)[..Math.Min(255, Path.GetFileName(name).Length)],
            ContentType = contentType,
            Size = bytes.Length,
            Sha256 = Convert.ToHexString(SHA256.HashData(bytes)),
            CreatedAt = Now,
        };
        Directory.CreateDirectory(StorageRoot);
        var path = Path.Combine(StorageRoot, file.Id.ToString("N"));
        await File.WriteAllBytesAsync(path, bytes, ct);
        try
        {
            db.PrivateAttachments.Add(file);
            await Persist(ct);
        }
        catch
        {
            File.Delete(path);
            throw;
        }
        return new AttachmentResponse($"{owner}/{file.Id}", file.Name, file.Size, file.ContentType);
    }

    public async Task<PrivateFile> FileAsync(Guid owner, bool admin, Guid id, CancellationToken ct)
    {
        var file = await db
            .PrivateAttachments.AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == id && (x.OwnerId == owner || admin), ct);
        if (file is null)
            throw new OnboardingException("FILE_NOT_FOUND", 404);
        var path = Path.Combine(StorageRoot, id.ToString("N"));
        if (!File.Exists(path))
            throw new OnboardingException("FILE_NOT_FOUND", 404);
        return new PrivateFile(await File.ReadAllBytesAsync(path, ct), file.Name, file.ContentType);
    }
}
