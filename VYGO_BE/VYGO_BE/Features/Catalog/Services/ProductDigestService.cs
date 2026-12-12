using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Onboarding.Services;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Catalog.Services;

public sealed class ProductDigestService(VygoDbContext db, TimeProvider clock, IConfiguration configuration)
{
    private DateTimeOffset Now => clock.GetUtcNow();
    private IQueryable<Product> Visible =>
        db.Products.Where(x => x.Status == ProductStatus.Published && x.Seller.Status == SellerProfileStatus.Published);

    private IQueryable<ApplicationUser> AvailableBuyers() =>
        from buyer in db.Users.AsNoTracking()
        join userRole in db.UserRoles on buyer.Id equals userRole.UserId
        join role in db.Roles on userRole.RoleId equals role.Id
        where !buyer.BusinessSuspended && role.NormalizedName == "BUYER"
        select buyer;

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
        await AddRequestedProductCategories(buyers, result, ct);
        return result;
    }

    private async Task AddRequestedProductCategories(
        Guid[] buyers,
        Dictionary<Guid, HashSet<string>> interests,
        CancellationToken ct
    )
    {
        var requests = await db
            .Rfqs.AsNoTracking()
            .Where(x =>
                buyers.Contains(x.BuyerId)
                && x.Status != "Draft"
                && x.Status != "Cancelled"
                && (x.SubmittedAt != null || x.Number == "")
            )
            .Select(x => new { x.BuyerId, x.ItemsJson })
            .ToListAsync(ct);
        var requestedProducts = new HashSet<(Guid BuyerId, Guid ProductId)>();
        foreach (var request in requests)
        {
            RfqItemRequest[]? items;
            try
            {
                items = JsonSerializer.Deserialize<RfqItemRequest[]>(request.ItemsJson);
            }
            catch (JsonException)
            {
                // A malformed legacy request cannot supply an interest or block publishing.
                continue;
            }
            foreach (var item in items ?? [])
                if (item?.ProductId is { } productId)
                    requestedProducts.Add((request.BuyerId, productId));
        }
        if (requestedProducts.Count == 0)
            return;

        var productIds = requestedProducts.Select(x => x.ProductId).Distinct().ToArray();
        var categories = await db
            .Products.AsNoTracking()
            .Where(x => productIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.CategoryCode, ct);
        foreach (var (buyer, product) in requestedProducts)
            if (categories.TryGetValue(product, out var category))
                interests[buyer].Add(category);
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
            Recipient = email,
            PendingRecipient = subscription?.PendingRecipient,
            VerificationExpiresAt = subscription?.RecipientCodeExpiresAt,
        };
    }

    internal static string Token() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();

    public async Task<bool> UnsubscribeAsync(string token, CancellationToken ct)
    {
        if (token.Length != 64)
            return false;
        var subscriptions = db.Set<ProductEmailSubscription>();
        var buyer = await subscriptions
            .Where(x => x.UnsubscribeToken == token)
            .Select(x => (Guid?)x.BuyerId)
            .SingleOrDefaultAsync(ct);
        if (buyer is null)
            return false;

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await ProductEmailRecipientService.LockAsync(db, buyer.Value, ct);
        var subscription = await subscriptions.SingleOrDefaultAsync(
            x => x.BuyerId == buyer.Value && x.UnsubscribeToken == token,
            ct
        );
        if (subscription is null)
            return false;
        subscription.Enabled = false;
        subscription.UpdatedAt = Now;
        await CancelQueuedAsync(db, subscription.BuyerId, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }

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
        var buyers = await AvailableBuyers()
            .Where(x =>
                x.Id != product.Seller.OwnerUserId
                && db.Set<ProductEmailSubscription>()
                    .Any(s => s.BuyerId == x.Id && s.Enabled && s.PendingRecipient == null)
            )
            .Select(x => x.Id)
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
            .ThenByDescending(x => x.FirstAttemptAt ?? x.NextAttemptAt)
            .ThenByDescending(x => x.Id)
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

    public async Task<bool> BuildQueuedAsync(CancellationToken ct)
    {
        const int buyerLimit = 100;
        const int productLimit = 100;
        var now = Now;
        var day = LocalDay(now);
        var queued = db.Set<ProductDigestItem>().Where(x => x.State == "Pending" && x.DigestId == null);
        var buyers = await queued
            .GroupBy(x => x.BuyerId)
            .OrderBy(group => group.Min(x => x.CreatedAt))
            .ThenBy(group => group.Key)
            .Select(group => group.Key)
            .Take(buyerLimit)
            .ToArrayAsync(ct);
        var mayHaveMore = buyers.Length == buyerLimit;
        foreach (var buyer in buyers)
        {
            var subscription = await db.Set<ProductEmailSubscription>()
                .AsNoTracking()
                .SingleOrDefaultAsync(x => x.BuyerId == buyer && x.Enabled, ct);
            if (subscription is null || subscription.PendingRecipient != null)
            {
                await CancelQueuedAsync(db, buyer, ct);
                continue;
            }
            var items = await queued
                .Where(x => x.BuyerId == buyer)
                .OrderBy(x => x.CreatedAt)
                .ThenBy(x => x.Id)
                .Take(productLimit)
                .ToListAsync(ct);
            mayHaveMore |= items.Count == productLimit;
            var email =
                subscription.Recipient ?? await db.Users.Where(x => x.Id == buyer).Select(x => x.Email).SingleAsync(ct);
            if (string.IsNullOrWhiteSpace(email))
            {
                await CancelQueuedAsync(db, buyer, ct);
                continue;
            }
            var ids = items.Select(x => x.ProductId).ToArray();
            var products = await Visible
                .AsNoTracking()
                .Where(x => ids.Contains(x.Id))
                .Include(x => x.Seller)
                .ToListAsync(ct);
            foreach (var item in items.Where(x => products.All(p => p.Id != x.ProductId)))
                item.State = "Cancelled";
            if (products.Count == 0)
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
            digest.PayloadJson = ProductDigestEmail.Render(products, subscription, email, configuration);
            db.Add(digest);
            foreach (var item in items.Where(x => x.State == "Pending"))
                item.DigestId = digest.Id;
            await db.SaveChangesAsync(ct);
        }
        return mayHaveMore;
    }

    public async Task<bool> SendDueAsync(IProductDigestSender sender, CancellationToken ct)
    {
        const int limit = 100;
        var due = await db.Set<ProductEmailDigest>()
            .Where(x => (x.State == "Pending" || x.State == "Retry") && x.NextAttemptAt <= Now)
            .OrderBy(x => x.NextAttemptAt)
            .ThenBy(x => x.Id)
            .Take(limit)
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
                var buyer = await AvailableBuyers()
                    .Where(x => x.Id == digest.BuyerId)
                    .Select(x => new { x.Email })
                    .SingleOrDefaultAsync(ct);
                var email = subscription?.Recipient ?? buyer?.Email;
                var items = await db.Set<ProductDigestItem>().Where(x => x.DigestId == digest.Id).ToListAsync(ct);
                var ids = items.Select(x => x.ProductId).ToArray();
                var visible = await Visible.CountAsync(x => ids.Contains(x.Id), ct);
                // Never alter a request after an ambiguous attempt: that would invalidate the provider's idempotency key.
                if (
                    buyer is null
                    || subscription?.Enabled != true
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
        return due.Count == limit;
    }
}
