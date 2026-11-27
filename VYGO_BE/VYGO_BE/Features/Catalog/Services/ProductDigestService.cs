using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Onboarding.Services;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Catalog.Services;

public sealed record ProductEmailSettings(bool Enabled, string Locale, string[] Categories)
{
    public int SendHourVietnam { get; init; } = 9;
    public string? Recipient { get; init; }
    public string? PendingRecipient { get; init; }
    public DateTimeOffset? VerificationExpiresAt { get; init; }
}

public sealed record SaveProductEmailSettings(bool Enabled, string Locale);

public sealed record ProductEmailHistory(
    Guid Id,
    DateOnly Day,
    string State,
    int Attempts,
    DateTimeOffset? SentAt,
    string? ErrorCode,
    int ProductCount
);

public sealed class ProductDigestService(VygoDbContext db, TimeProvider clock, IConfiguration configuration)
{
    private DateTimeOffset Now => clock.GetUtcNow();
    private IQueryable<Product> Visible =>
        db.Products.Where(x => x.Status == ProductStatus.Published && x.Seller.Status == SellerProfileStatus.Published);

    private async Task<Dictionary<Guid, HashSet<string>>> Interests(Guid[] buyers, CancellationToken ct)
    {
        var result = buyers.ToDictionary(id => id, _ => new HashSet<string>());
        var records = await db
            .OnboardingRecords.AsNoTracking()
            .Where(x => buyers.Contains(x.OwnerId) && x.Role == "Buyer" && x.Completed)
            .ToListAsync(ct);
        foreach (var record in records)
        {
            using var json = JsonDocument.Parse(record.DraftJson);
            if (
                json.RootElement.TryGetProperty("profile", out var profile)
                && profile.ValueKind == JsonValueKind.Object
            )
                result[record.OwnerId].UnionWith(BuyerCategoryPolicy.Read(profile));
        }
        // Only completed orders count; quotations, RFQs, drafts and reopened orders do not.
        var purchases = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Where(x => buyers.Contains(x.BuyerId) && x.Kind == "Order" && x.State == "Closed" && x.CompletedAt != null)
            .SelectMany(x =>
                x.Lines.Where(l => l.PurchasedCategoryCode != null && l.CompletedAcceptedQuantity > 0)
                    .Select(l => new { x.BuyerId, Category = l.PurchasedCategoryCode! })
            )
            .Distinct()
            .ToListAsync(ct);
        foreach (var purchase in purchases)
            result[purchase.BuyerId].Add(purchase.Category);
        return result;
    }

    public async Task<ProductEmailSettings> SettingsAsync(Guid buyer, CancellationToken ct)
    {
        var subscription = await db.Set<ProductEmailSubscription>()
            .AsNoTracking()
            .SingleOrDefaultAsync(x => x.BuyerId == buyer, ct);
        var interests = await Interests([buyer], ct);
        var email =
            subscription?.Recipient
            ?? await db.Users.Where(u => u.Id == buyer).Select(u => u.Email).SingleOrDefaultAsync(ct);
        return new(subscription?.Enabled ?? false, subscription?.Locale ?? "vi", interests[buyer].Order().ToArray())
        {
            SendHourVietnam = configuration.GetValue("ProductEmail:SendHourVietnam", 9),
            Recipient = email,
            PendingRecipient = subscription?.PendingRecipient,
            VerificationExpiresAt = subscription?.RecipientCodeExpiresAt,
        };
    }

    public async Task<ProductEmailSettings> SaveSettingsAsync(
        Guid buyer,
        SaveProductEmailSettings request,
        CancellationToken ct
    )
    {
        if (request.Locale is not ("vi" or "en"))
            throw new ArgumentException("LOCALE_INVALID");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        await ApplyConsentAsync(db, Now, buyer, request, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await SettingsAsync(buyer, ct);
    }

    // The caller owns the transaction and persists this together with the completed onboarding record.
    internal static async Task ApplyConsentAsync(
        VygoDbContext db,
        DateTimeOffset now,
        Guid buyer,
        SaveProductEmailSettings request,
        CancellationToken ct
    )
    {
        var subscription = await db.Set<ProductEmailSubscription>().SingleOrDefaultAsync(x => x.BuyerId == buyer, ct);
        if (subscription is null)
        {
            subscription = new() { BuyerId = buyer, UnsubscribeToken = Token() };
            db.Add(subscription);
        }
        if (subscription.Enabled != request.Enabled)
        {
            // Re-enabling starts a new consent period; an old email cannot revoke new consent.
            subscription.UnsubscribeToken = Token();
            await CancelQueuedAsync(db, buyer, ct);
        }
        subscription.Enabled = request.Enabled;
        subscription.Locale = request.Locale;
        subscription.UpdatedAt = now;
    }

    internal static string Token() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();

    public async Task<bool> UnsubscribeAsync(string token, CancellationToken ct)
    {
        if (token.Length != 64)
            return false;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var subscription = await db.Set<ProductEmailSubscription>()
            .SingleOrDefaultAsync(x => x.UnsubscribeToken == token, ct);
        if (subscription is null)
            return false;
        subscription.Enabled = false;
        subscription.UpdatedAt = Now;
        await CancelQueuedAsync(subscription.BuyerId, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }

    private Task CancelQueuedAsync(Guid buyer, CancellationToken ct) => CancelQueuedAsync(db, buyer, ct);

    internal static async Task CancelQueuedAsync(VygoDbContext db, Guid buyer, CancellationToken ct)
    {
        await db.Set<ProductDigestItem>()
            .Where(x => x.BuyerId == buyer && x.State == "Pending")
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.State, "Cancelled"), ct);
        await db.Set<ProductEmailDigest>()
            .Where(x => x.BuyerId == buyer && (x.State == "Pending" || x.State == "Retry"))
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.State, "Cancelled"), ct);
    }

    // Called before the catalog save: the first-publication marker and queue commit together.
    public async Task EnqueueFirstPublicationAsync(Product product, CancellationToken ct)
    {
        if (product.FirstPublishedAt != null)
            return;
        product.FirstPublishedAt = Now;
        var buyerRole = await db.Roles.Where(x => x.NormalizedName == "BUYER").Select(x => x.Id).SingleAsync(ct);
        var buyers = await db.Set<ProductEmailSubscription>()
            .Where(x =>
                x.Enabled
                && x.PendingRecipient == null
                && x.BuyerId != product.Seller.OwnerUserId
                && db.UserRoles.Any(r => r.UserId == x.BuyerId && r.RoleId == buyerRole)
            )
            .Select(x => x.BuyerId)
            .ToArrayAsync(ct);
        // Bound SQL IN clauses for large subscriber lists.
        foreach (var chunk in buyers.Chunk(500))
        {
            var interests = await Interests(chunk, ct);
            foreach (var buyer in chunk.Where(id => interests[id].Contains(product.CategoryCode)))
                db.Add(
                    new ProductDigestItem
                    {
                        BuyerId = buyer,
                        ProductId = product.Id,
                        CreatedAt = Now,
                    }
                );
        }
    }

    public async Task<IReadOnlyList<ProductEmailHistory>> HistoryAsync(Guid buyer, CancellationToken ct) =>
        await db.Set<ProductEmailDigest>()
            .AsNoTracking()
            .Where(x => x.BuyerId == buyer)
            .OrderByDescending(x => x.Day)
            .Take(20)
            .Select(x => new ProductEmailHistory(
                x.Id,
                x.Day,
                x.State,
                x.Attempts,
                x.SentAt,
                x.ErrorCode,
                db.Set<ProductDigestItem>().Count(i => i.DigestId == x.Id)
            ))
            .ToListAsync(ct);

    public static DateOnly LocalDay(DateTimeOffset now) =>
        DateOnly.FromDateTime(now.ToOffset(TimeSpan.FromHours(7)).DateTime);

    public static DateTimeOffset DailyCutoff(DateOnly day, int hour) =>
        new(day.ToDateTime(new TimeOnly(hour, 0)), TimeSpan.FromHours(7));

    public async Task BuildDailyAsync(CancellationToken ct)
    {
        var now = Now;
        var day = LocalDay(now);
        var cutoff = DailyCutoff(day, configuration.GetValue("ProductEmail:SendHourVietnam", 9));
        if (now < cutoff)
            return;
        var midnight = DailyCutoff(day, 0);
        var buyers = await db.Set<ProductDigestItem>()
            .Where(x =>
                x.State == "Pending"
                && x.DigestId == null
                && x.CreatedAt < midnight
                && !db.Set<ProductEmailDigest>()
                    .Any(d =>
                        d.BuyerId == x.BuyerId
                        && (d.Day == day || d.State == "Pending" || d.State == "Retry" || d.SentAt >= midnight)
                    )
            )
            .Select(x => x.BuyerId)
            .Distinct()
            .Take(200)
            .ToArrayAsync(ct);
        foreach (var buyer in buyers)
        {
            var subscription = await db.Set<ProductEmailSubscription>()
                .AsNoTracking()
                .SingleOrDefaultAsync(x => x.BuyerId == buyer && x.Enabled, ct);
            if (subscription is null || subscription.PendingRecipient != null)
            {
                await CancelQueuedAsync(buyer, ct);
                continue;
            }
            var items = await db.Set<ProductDigestItem>()
                .Where(x => x.BuyerId == buyer && x.State == "Pending" && x.DigestId == null && x.CreatedAt < midnight)
                .OrderBy(x => x.CreatedAt)
                .ThenBy(x => x.Id)
                .Take(100)
                .ToListAsync(ct);
            var ids = items.Select(x => x.ProductId).ToArray();
            var products = await Visible
                .AsNoTracking()
                .Where(x => ids.Contains(x.Id))
                .Include(x => x.Seller)
                .ToListAsync(ct);
            foreach (var item in items.Where(x => products.All(p => p.Id != x.ProductId)))
                item.State = "Cancelled";
            var email =
                subscription.Recipient ?? await db.Users.Where(x => x.Id == buyer).Select(x => x.Email).SingleAsync(ct);
            if (products.Count == 0 || string.IsNullOrWhiteSpace(email))
            {
                await db.SaveChangesAsync(ct);
                continue;
            }
            var digest = new ProductEmailDigest
            {
                BuyerId = buyer,
                Day = day,
                Recipient = email,
                SubscriptionToken = subscription.UnsubscribeToken,
                NextAttemptAt = now,
            };
            digest.PayloadJson = Render(products, subscription, email);
            db.Add(digest);
            foreach (var item in items.Where(x => x.State == "Pending"))
                item.DigestId = digest.Id;
            await db.SaveChangesAsync(ct);
        }
    }

    public async Task SendDueAsync(IProductDigestSender sender, CancellationToken ct)
    {
        var due = await db.Set<ProductEmailDigest>()
            .Where(x => (x.State == "Pending" || x.State == "Retry") && x.NextAttemptAt <= Now)
            .OrderBy(x => x.NextAttemptAt)
            .Take(100)
            .ToListAsync(ct);
        foreach (var digest in due)
        {
            await db.Database.OpenConnectionAsync(ct);
            var locked = false;
            var resource = "VYGO.ProductEmailRecipient:" + digest.BuyerId.ToString("N");
            try
            {
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"DECLARE @r int; EXEC @r = sp_getapplock @Resource={resource}, @LockMode='Exclusive', @LockOwner='Session', @LockTimeout=15000; IF @r < 0 THROW 51001, 'Product email busy', 1;",
                    ct
                );
                locked = true;
                // Recipient changes can cancel a digest after the initial due query.
                await db.Entry(digest).ReloadAsync(ct);
                if (digest.State is not ("Pending" or "Retry") || digest.NextAttemptAt > Now)
                    continue;
                var subscription = await db.Set<ProductEmailSubscription>()
                    .AsNoTracking()
                    .SingleOrDefaultAsync(x => x.BuyerId == digest.BuyerId, ct);
                var email =
                    subscription?.Recipient
                    ?? await db.Users.Where(x => x.Id == digest.BuyerId).Select(x => x.Email).SingleOrDefaultAsync(ct);
                var items = await db.Set<ProductDigestItem>().Where(x => x.DigestId == digest.Id).ToListAsync(ct);
                var ids = items.Select(x => x.ProductId).ToArray();
                var visible = await Visible.CountAsync(x => ids.Contains(x.Id), ct);
                // Never alter a request after an ambiguous attempt: that would invalidate the provider's idempotency key.
                if (
                    subscription?.Enabled != true
                    || subscription.PendingRecipient != null
                    || subscription.UnsubscribeToken != digest.SubscriptionToken
                    || email != digest.Recipient
                    || visible != ids.Length
                    || items.Any(x => x.State != "Pending")
                )
                {
                    digest.State = "Cancelled";
                    digest.ErrorCode = "NO_LONGER_ELIGIBLE";
                    foreach (var item in items)
                        item.State = "Cancelled";
                    await db.SaveChangesAsync(ct);
                    continue;
                }
                if (digest.FirstAttemptAt is { } first && Now - first >= TimeSpan.FromHours(23))
                {
                    digest.State = "Unknown";
                    digest.ErrorCode = "IDEMPOTENCY_WINDOW_EXPIRED";
                    await db.SaveChangesAsync(ct);
                    continue;
                }
                digest.FirstAttemptAt ??= Now;
                digest.Attempts++;
                digest.State = "Retry";
                digest.NextAttemptAt = Now.AddMinutes(Math.Min(180, Math.Pow(2, Math.Min(digest.Attempts, 8))));
                await db.SaveChangesAsync(ct);
                try
                {
                    digest.ProviderId = await sender.SendAsync(digest.Id, digest.PayloadJson, ct);
                    digest.State = "Sent";
                    digest.SentAt = Now;
                    digest.ErrorCode = null;
                    foreach (var item in items)
                        item.State = "Sent";
                }
                catch (ProductEmailSendException ex)
                {
                    digest.ErrorCode = ex.Code;
                    if (!ex.Retryable)
                        digest.State = "Failed";
                }
                catch (HttpRequestException)
                {
                    digest.ErrorCode = "PROVIDER_UNAVAILABLE";
                }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested)
                {
                    digest.ErrorCode = "PROVIDER_TIMEOUT";
                }
                await db.SaveChangesAsync(ct);
            }
            finally
            {
                if (locked)
                    await db.Database.ExecuteSqlInterpolatedAsync(
                        $"EXEC sp_releaseapplock @Resource={resource}, @LockOwner='Session';",
                        CancellationToken.None
                    );
                await db.Database.CloseConnectionAsync();
            }
        }
    }

    private string Render(List<Product> products, ProductEmailSubscription subscription, string email)
    {
        static string E(string value) => WebUtility.HtmlEncode(value);
        var site = configuration["ProductEmail:WebsiteUrl"]!.TrimEnd('/');
        var api = configuration["ProductEmail:PublicApiUrl"]!.TrimEnd('/');
        var unsubscribe = $"{api}/api/v1/product-emails/unsubscribe/{subscription.UnsubscribeToken}";
        var vi = subscription.Locale == "vi";
        var subject = vi
            ? "VYGO — Nông sản mới phù hợp với nhu cầu của bạn"
            : "VYGO — New products for your sourcing needs";
        var links = products
            .OrderBy(x => x.Id)
            .Select(p =>
                (
                    Name: !vi && !string.IsNullOrWhiteSpace(p.NameEn) ? p.NameEn! : p.NameVi,
                    Seller: p.Seller.DisplayName,
                    Url: $"{site}/products/{p.Id}"
                )
            )
            .ToArray();
        var html =
            $"<h1>{E(subject)}</h1><p>{(vi ? "Dựa trên ngành hàng bạn quan tâm và các đơn mua đã hoàn tất." : "Based on your saved interests and completed purchases.")}</p><ul>"
            + string.Join("", links.Select(p => $"<li><a href=\"{E(p.Url)}\">{E(p.Name)}</a> — {E(p.Seller)}</li>"))
            + $"</ul><p><a href=\"{E(unsubscribe)}\">{(vi ? "Hủy đăng ký nhận email" : "Unsubscribe")}</a></p>";
        var text =
            subject
            + "\n\n"
            + string.Join("\n", links.Select(p => $"{p.Name} — {p.Seller}: {p.Url}"))
            + $"\n\nUnsubscribe: {unsubscribe}";
        return JsonSerializer.Serialize(
            new
            {
                from = configuration["ProductEmail:From"],
                to = new[] { email },
                subject,
                html,
                text,
                headers = new Dictionary<string, string>
                {
                    ["List-Unsubscribe"] = $"<{unsubscribe}>",
                    ["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click",
                },
            }
        );
    }
}
