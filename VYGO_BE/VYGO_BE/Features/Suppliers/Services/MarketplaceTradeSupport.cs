using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

public static partial class MarketplaceTradeSeeder
{
    private static async Task<Dictionary<Guid, MarketplaceCommissionPolicy>> EnsurePoliciesAsync(
        VygoDbContext db,
        Seller[] sellers,
        Guid admin,
        Result result
    )
    {
        var owners = sellers.Select(s => s.Owner).ToArray();
        var existing = await db.Set<MarketplaceCommissionPolicy>()
            .Where(p => owners.Contains(p.SellerId) && p.AcceptedAt != null)
            .ToListAsync();
        var policies = new Dictionary<Guid, MarketplaceCommissionPolicy>();
        foreach (var seller in sellers)
        {
            var current = existing.Where(p => p.SellerId == seller.Owner).MaxBy(p => p.CreatedAt);
            if (current is null)
            {
                var rate = 3 + SHA256.HashData(seller.Owner.ToByteArray())[0] % 3;
                current = new MarketplaceCommissionPolicy
                {
                    SellerId = seller.Owner,
                    Rate = rate,
                    Terms = $"Phí sàn {rate}% trên giá trị đơn hàng hoàn tất (dữ liệu demo).",
                    CreatedBy = admin,
                    CreatedAt = Start.AddDays(-12),
                    AcceptedAt = Start.AddDays(-11),
                };
                db.Add(current);
                result.Policies++;
            }
            policies[seller.Owner] = current;
        }
        await db.SaveChangesAsync();
        return policies;
    }

    private static async Task<Dictionary<(Guid, string), long>> NextNumbersAsync(VygoDbContext db, Seller[] sellers)
    {
        var owners = sellers.Select(s => s.Owner).ToArray();
        var rows = await db.Set<SalesDocument>()
            .Where(d => owners.Contains(d.OrganizationId))
            .Select(d => new
            {
                d.OrganizationId,
                d.Kind,
                d.Number,
            })
            .ToListAsync();
        var next = new Dictionary<(Guid, string), long>();
        foreach (var row in rows)
        {
            var dash = row.Number.IndexOf('-');
            if (dash >= 0 && long.TryParse(row.Number[(dash + 1)..], out var value))
                next[(row.OrganizationId, row.Kind)] = Math.Max(
                    next.GetValueOrDefault((row.OrganizationId, row.Kind), 1),
                    value + 1
                );
        }
        return next;
    }

    private static async Task<long> NextRfqNumberAsync(VygoDbContext db)
    {
        var numbers = await db.Rfqs.Where(r => r.Number != "").Select(r => r.Number).ToListAsync();
        return numbers.Select(n => long.TryParse(n, out var v) ? v : 0).DefaultIfEmpty(0).Max() + 1;
    }

    private static DateTimeOffset Business(DateTimeOffset at) =>
        at.ToOffset(TimeSpan.FromHours(7)).DayOfWeek == DayOfWeek.Sunday ? at.AddDays(1) : at;

    private static int Poisson(Random random, double mean)
    {
        var limit = Math.Exp(-mean);
        var count = 0;
        var product = random.NextDouble();
        while (product > limit)
        {
            count++;
            product *= random.NextDouble();
        }
        return count;
    }

    private static int Weighted(Random random, double[] weights)
    {
        var total = weights.Sum();
        var pick = random.NextDouble() * total;
        for (var i = 0; i < weights.Length; i++)
        {
            pick -= weights[i];
            if (pick < 0)
                return i;
        }
        return weights.Length - 1;
    }

    private static string Cut(string value, int length) => value.Length <= length ? value : value[..length];
}
