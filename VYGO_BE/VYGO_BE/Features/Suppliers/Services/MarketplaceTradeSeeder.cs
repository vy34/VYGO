using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

// Development-only purchase history between the seeded buyers and the seeded/catalogue sellers,
// January 2025 → today, for purchase-trend pages and admin statistics. Each order is a complete
// document chain (RFQ → quotation → order → payment/delivery/receipt) in the shapes the sales
// workflow writes, with commission accounts so admin revenue figures have data.
// Deterministic (fixed random seed) and run once: skipped when any seeded buyer already has an RFQ
// or sales document. Accounts owned by real users are never involved.
public static partial class MarketplaceTradeSeeder
{
    private const string Zone = "Asia/Ho_Chi_Minh";
    private static readonly DateTimeOffset Start = new(2025, 1, 1, 0, 0, 0, TimeSpan.Zero);
    private static readonly double[] MonthWeight = [1.45, 0.75, 0.9, 0.95, 1.0, 1.0, 1.05, 1.15, 1.2, 1.05, 1.15, 1.4];

    public sealed class Result
    {
        public bool Skipped { get; set; }
        public int Orders { get; set; }
        public int Completed { get; set; }
        public int InProgress { get; set; }
        public int Cancelled { get; set; }
        public int Declined { get; set; }
        public int Documents { get; set; }
        public int Policies { get; set; }
        public int FeesSettled { get; set; }
        public decimal CompletedValue { get; set; }
    }

    private sealed record Buyer(Guid Id, MarketplaceSeeder.BuyerEntry Entry);

    private sealed record Seller(Guid Owner, SellerProfile Profile, Product[] Products);

    private sealed record Line(
        Product Product,
        decimal Quantity,
        decimal UnitPrice,
        decimal DiscountRate,
        decimal TaxRate
    );

    private sealed record Terms(string Text, object[] Schedule, decimal DepositShare, int BalanceDays, bool Prepaid);

    private sealed class Numbers(Dictionary<(Guid, string), long> next)
    {
        public string Take(Guid organization, string kind)
        {
            var key = (organization, kind);
            var value = next.GetValueOrDefault(key, 1);
            next[key] = value + 1;
            return $"{kind[..3].ToUpperInvariant()}-{value:D7}";
        }
    }

    public static async Task<Result> SeedAsync(
        IServiceProvider services,
        MarketplaceSeeder.Seed seed,
        DateTimeOffset now
    )
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var result = new Result();

        var buyers = new List<Buyer>();
        foreach (var entry in seed.Buyers)
            if (await users.FindByEmailAsync(MarketplaceSeeder.BuyerEmail(entry.TaxId)) is { } user)
                buyers.Add(new Buyer(user.Id, entry));
        var buyerIds = buyers.Select(b => b.Id).ToArray();
        if (
            buyers.Count == 0
            || await db.Rfqs.AnyAsync(r => buyerIds.Contains(r.BuyerId))
            || await db.Set<SalesDocument>().AnyAsync(d => buyerIds.Contains(d.BuyerId))
        )
        {
            result.Skipped = true;
            result.FeesSettled = await SettleOldFeesAsync(db, users, buyerIds, DateTimeOffset.UtcNow);
            return result;
        }
        var admin =
            (await users.GetUsersInRoleAsync(UserRoles.Admin)).OrderBy(u => u.Email).FirstOrDefault()
            ?? throw new InvalidOperationException(
                "Purchase history needs an admin account (run --bootstrap-admin first)."
            );

        // Only placeholder accounts: seeded sellers and catalogue suppliers, never real users.
        var sellerRows = await (
            from profile in db.SellerProfiles
            join user in db.Users on profile.OwnerUserId equals user.Id
            where
                profile.Status == SellerProfileStatus.Published
                && (user.Email!.EndsWith("@seed.vygo.invalid") || user.Email!.EndsWith("@catalog.vygo.invalid"))
            orderby profile.DisplayName
            select profile
        ).ToListAsync();
        var profileIds = sellerRows.Select(p => p.Id).ToArray();
        var products = await db
            .Products.Where(p =>
                profileIds.Contains(p.SellerProfileId)
                && p.Status == ProductStatus.Published
                && p.ReferencePrice > 0
                && p.Currency == "VND"
            )
            .OrderBy(p => p.NameVi)
            .ToListAsync();
        var sellers = sellerRows
            .Select(p => new Seller(p.OwnerUserId, p, [.. products.Where(x => x.SellerProfileId == p.Id)]))
            .Where(s => s.Products.Length > 0)
            .ToArray();

        await using var transaction = await db.Database.BeginTransactionAsync();
        var policies = await EnsurePoliciesAsync(db, sellers, admin.Id, result);
        var numbers = new Numbers(await NextNumbersAsync(db, sellers));
        var rfqNumber = await NextRfqNumberAsync(db);
        var random = new Random(20250101);
        var feeReference = 0;
        db.ChangeTracker.AutoDetectChangesEnabled = false;

        var plans = new List<(Buyer Buyer, DateTimeOffset At)>();
        foreach (var buyer in buyers)
        {
            var rate = 0.8 + 0.35 * buyer.Entry.Categories.Length;
            for (var month = Start; month < now; month = month.AddMonths(1))
            {
                var growth = 0.8 + 0.5 * (month - Start).TotalDays / 730;
                var count = Poisson(random, rate * MonthWeight[month.Month - 1] * growth);
                for (var i = 0; i < count; i++)
                {
                    var at = month
                        .AddDays(random.Next(DateTime.DaysInMonth(month.Year, month.Month)))
                        .AddHours(1 + random.Next(9))
                        .AddMinutes(random.Next(60));
                    if (at < now.AddHours(-6))
                        plans.Add((buyer, at));
                }
            }
        }
        var preferred = buyers.ToDictionary(b => b.Id, b => Preferred(random, b, sellers));

        var pending = 0;
        foreach (var (buyer, at) in plans.OrderBy(p => p.At).ThenBy(p => p.Buyer.Entry.TaxId))
        {
            var choices = preferred[buyer.Id];
            if (choices.Length == 0)
                continue;
            var seller =
                random.NextDouble() < 0.15
                    ? Compatible(sellers, buyer.Entry).OrderBy(_ => random.Next()).FirstOrDefault() ?? choices[0]
                    : choices[Weighted(random, choices.Select((_, i) => 1.0 / (i + 1)).ToArray())];
            var lines = Lines(random, buyer.Entry, seller, at);
            if (lines.Count == 0)
                continue;
            var policy = policies[seller.Owner];
            Order(
                db,
                random,
                numbers,
                buyer,
                seller,
                lines,
                at,
                now,
                policy,
                admin.Id,
                ref rfqNumber,
                ref feeReference,
                result
            );
            if (++pending % 100 == 0)
            {
                db.ChangeTracker.DetectChanges();
                await db.SaveChangesAsync();
                db.ChangeTracker.Clear();
            }
        }
        db.ChangeTracker.DetectChanges();
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        db.ChangeTracker.AutoDetectChangesEnabled = true;
        return result;
    }

    private const int OutstandingDays = 10;

    private static DateTimeOffset FeePaidAt(DateTimeOffset completedAt, DateTimeOffset now, int days)
    {
        var paidAt = completedAt.AddDays(2 + days);
        return paidAt < now ? paidAt : completedAt.AddHours(12);
    }

    // Brings an existing seed in line with the rule above: commission of seeded orders completed more
    // than OutstandingDays ago is recorded as received. Only orders of seeded buyers without any receipt.
    private static async Task<int> SettleOldFeesAsync(
        VygoDbContext db,
        UserManager<ApplicationUser> users,
        Guid[] buyerIds,
        DateTimeOffset now
    )
    {
        var admin = (await users.GetUsersInRoleAsync(UserRoles.Admin)).OrderBy(u => u.Email).FirstOrDefault();
        if (admin is null)
            return 0;
        var cutoff = now.AddDays(-OutstandingDays);
        var due = await (
            from order in db.Set<SalesDocument>()
            join account in db.Set<MarketplaceCommissionAccount>() on order.Id equals account.OrderId
            where
                buyerIds.Contains(order.BuyerId)
                && order.Kind == "Order"
                && order.CompletedAt != null
                && order.CompletedAt < cutoff
                && account.Charge > 0
                && !db.Set<MarketplaceCommissionReceipt>().Any(r => r.OrderId == order.Id)
            orderby order.CompletedAt
            select new
            {
                order.Id,
                CompletedAt = order.CompletedAt!.Value,
                account.Charge,
            }
        ).ToListAsync();
        if (due.Count == 0)
            return 0;
        var references = await db.Set<MarketplaceCommissionReceipt>()
            .Where(r => r.Issuer == "DEMO" && r.Reference.StartsWith("DEMO-FEE-"))
            .Select(r => r.Reference)
            .ToListAsync();
        var next = references
            .Select(r => int.TryParse(r["DEMO-FEE-".Length..], out var n) ? n : 0)
            .DefaultIfEmpty(0)
            .Max();
        var random = new Random(20261208);
        foreach (var item in due)
            db.Add(
                new MarketplaceCommissionReceipt
                {
                    OrderId = item.Id,
                    ActorId = admin.Id,
                    Amount = item.Charge,
                    Reference = $"DEMO-FEE-{++next:D6}",
                    Issuer = "DEMO",
                    CreatedAt = FeePaidAt(item.CompletedAt, now, random.Next(9)),
                }
            );
        await db.SaveChangesAsync();
        return due.Count;
    }
}
