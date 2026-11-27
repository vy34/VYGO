using System.ComponentModel.DataAnnotations;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Catalog.Services;

public sealed class ProductEmailRecipientException(string code, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

public sealed class ChangeProductEmailRecipient
{
    [Required, EmailAddress, StringLength(254)]
    public string Email { get; init; } = "";

    [RegularExpression("^(vi|en)$")]
    public string Locale { get; init; } = "vi";
}

public sealed class ConfirmProductEmailRecipient
{
    [Required, RegularExpression("^[0-9]{6}$")]
    public string Code { get; init; } = "";
}

public sealed class ProductEmailRecipientService(
    VygoDbContext db,
    TimeProvider clock,
    IDataProtectionProvider protection,
    IProductEmailVerificationSender sender,
    ProductDigestService digests
)
{
    private Task Lock(Guid buyer, CancellationToken ct)
    {
        var resource = "VYGO.ProductEmailRecipient:" + buyer.ToString("N");
        return db.Database.ExecuteSqlInterpolatedAsync(
            $"DECLARE @r int; EXEC @r = sp_getapplock @Resource={resource}, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=15000; IF @r < 0 THROW 51001, 'Product email busy', 1;",
            ct
        );
    }

    private IDataProtector Protector(Guid buyer, string email) =>
        protection.CreateProtector("VYGO.ProductEmailRecipient.v1", buyer.ToString("N"), email);

    public async Task<ProductEmailSettings> RequestAsync(
        Guid buyer,
        ChangeProductEmailRecipient request,
        CancellationToken ct
    )
    {
        var email = request.Email.Trim();
        if (
            email.Length > 254
            || !MailAddress.TryCreate(email, out var address)
            || address.Address != email
            || request.Locale is not ("vi" or "en")
        )
            throw new ProductEmailRecipientException("EMAIL_INVALID");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(buyer, ct);
        var now = clock.GetUtcNow();
        var subscription = await db.Set<ProductEmailSubscription>().SingleOrDefaultAsync(s => s.BuyerId == buyer, ct);
        if (subscription == null)
        {
            subscription = new()
            {
                BuyerId = buyer,
                Locale = request.Locale,
                UnsubscribeToken = ProductDigestService.Token(),
                UpdatedAt = now,
            };
            db.Add(subscription);
        }
        var current =
            subscription.Recipient ?? await db.Users.Where(u => u.Id == buyer).Select(u => u.Email).SingleAsync(ct);
        if (string.Equals(current, email, StringComparison.OrdinalIgnoreCase) && subscription.PendingRecipient == null)
            throw new ProductEmailRecipientException("NEWSLETTER_EMAIL_UNCHANGED");
        if (subscription.RecipientCodeSentAt > now.AddMinutes(-1))
            throw new ProductEmailRecipientException("NEWSLETTER_CODE_COOLDOWN", 429);
        if (subscription.RecipientSendWindowAt == null || subscription.RecipientSendWindowAt <= now.AddHours(-1))
        {
            subscription.RecipientSendWindowAt = now;
            subscription.RecipientSendCount = 0;
        }
        if (subscription.RecipientSendCount >= 5)
            throw new ProductEmailRecipientException("NEWSLETTER_CODE_RATE_LIMIT", 429);
        string? previousCode = null;
        if (subscription.PendingRecipient != null && subscription.RecipientCodeProtected != null)
        {
            try
            {
                previousCode = Protector(buyer, subscription.PendingRecipient)
                    .Unprotect(subscription.RecipientCodeProtected);
            }
            catch (CryptographicException)
            { /* A new challenge replaces an unreadable old challenge. */
            }
        }
        string code;
        do
        {
            code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
        } while (code == previousCode);
        subscription.PendingRecipient = email;
        subscription.RecipientCodeProtected = Protector(buyer, email).Protect(code);
        subscription.RecipientCodeExpiresAt = now.AddMinutes(15);
        subscription.RecipientCodeSentAt = now;
        subscription.RecipientCodeAttempts = 0;
        subscription.RecipientSendCount++;
        subscription.UpdatedAt = now;
        subscription.UnsubscribeToken = ProductDigestService.Token();
        // Pause delivery to the old address immediately, including already queued messages.
        await ProductDigestService.CancelQueuedAsync(db, buyer, ct);
        await db.SaveChangesAsync(ct);
        await sender.SendAsync(Guid.NewGuid(), email, code, request.Locale, ct);
        await tx.CommitAsync(ct);
        return await digests.SettingsAsync(buyer, ct);
    }

    public async Task<ProductEmailSettings> ConfirmAsync(Guid buyer, string code, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(buyer, ct);
        var subscription = await db.Set<ProductEmailSubscription>().SingleOrDefaultAsync(s => s.BuyerId == buyer, ct);
        var now = clock.GetUtcNow();
        if (
            subscription?.PendingRecipient == null
            || subscription.RecipientCodeProtected == null
            || subscription.RecipientCodeExpiresAt == null
            || subscription.RecipientCodeExpiresAt <= now
            || subscription.RecipientCodeAttempts >= 5
        )
            throw new ProductEmailRecipientException("NEWSLETTER_CODE_EXPIRED");
        string expected;
        try
        {
            expected = Protector(buyer, subscription.PendingRecipient).Unprotect(subscription.RecipientCodeProtected);
        }
        catch (CryptographicException)
        {
            throw new ProductEmailRecipientException("NEWSLETTER_CODE_EXPIRED");
        }
        if (
            code.Length != 6
            || !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(code))
        )
        {
            subscription.RecipientCodeAttempts++;
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            throw new ProductEmailRecipientException("NEWSLETTER_CODE_INVALID");
        }
        subscription.Recipient = subscription.PendingRecipient;
        ClearPending(subscription);
        subscription.UpdatedAt = now;
        subscription.UnsubscribeToken = ProductDigestService.Token();
        await ProductDigestService.CancelQueuedAsync(db, buyer, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await digests.SettingsAsync(buyer, ct);
    }

    public async Task<ProductEmailSettings> CancelAsync(Guid buyer, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(buyer, ct);
        var subscription = await db.Set<ProductEmailSubscription>().SingleOrDefaultAsync(s => s.BuyerId == buyer, ct);
        if (subscription != null)
        {
            ClearPending(subscription);
            subscription.UpdatedAt = clock.GetUtcNow();
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return await digests.SettingsAsync(buyer, ct);
    }

    private static void ClearPending(ProductEmailSubscription subscription)
    {
        subscription.PendingRecipient = null;
        subscription.RecipientCodeProtected = null;
        subscription.RecipientCodeExpiresAt = null;
        subscription.RecipientCodeAttempts = 0;
    }
}
