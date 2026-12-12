using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private sealed record PerformanceRequest(Guid Id, DateTimeOffset At, Guid SellerProfileId, string Kind, string ItemsJson);

    private async Task<(SellerProductPerformance[] Products, int UnassignedOrders)> ProductPerformanceAsync(
        IQueryable<Guid> profiles,
        IReadOnlyList<PerformanceRequest> requests,
        IReadOnlyList<SalesDocument> orders,
        CancellationToken ct
    )
    {
        var products = await db.Products.AsNoTracking()
            .Where(p => profiles.Contains(p.SellerProfileId))
            .Select(p => new
            {
                p.Id,
                p.SellerProfileId,
                p.NameVi,
                p.NameEn,
                p.Status,
                StorefrontStatus = p.Seller.Status,
            })
            .ToArrayAsync(ct);
        var productIds = products.ToDictionary(p => p.Id, p => p.SellerProfileId);
        var uniqueNames = products
            .SelectMany(p => new[] { ProductPerformanceName(p.NameVi), ProductPerformanceName(p.NameEn) }
                .Distinct()
                .Where(name => name.Length > 0)
                .Select(name => (p.SellerProfileId, Name: name, p.Id)))
            .GroupBy(p => (p.SellerProfileId, p.Name))
            .Where(group => group.Count() == 1)
            .ToDictionary(group => group.Key, group => group.Single().Id);

        Guid? MatchProduct(Guid seller, Guid? id, string? name)
        {
            if (id is { } productId)
                return productIds.TryGetValue(productId, out var owner) && owner == seller ? productId : null;
            return uniqueNames.TryGetValue((seller, ProductPerformanceName(name)), out var match) ? match : null;
        }

        var sales = orders.SelectMany(order => order.Lines.Select(line => new
        {
            ProductId = MatchProduct(order.SellerProfileId, line.ProductId, line.Name),
            OrderId = order.RootId,
            order.Currency,
            line.Unit,
            line.Quantity,
            Value = line.Total,
        })).ToLookup(line => line.ProductId);
        var quotes = requests.Where(request => request.Kind == "Quotation")
            .SelectMany(request => PerformanceRequestItems(request.ItemsJson)
                .Select(item => MatchProduct(request.SellerProfileId, item.ProductId, item.Name))
                .Distinct())
            .OfType<Guid>()
            .ToLookup(id => id);

        return (
            products.Select(p =>
            {
                var lines = sales[p.Id];
                return new SellerProductPerformance(
                    p.Id,
                    p.NameVi,
                    p.NameEn,
                    p.Status.ToString(),
                    p.Status == ProductStatus.Published && p.StorefrontStatus == SellerProfileStatus.Published,
                    lines.Select(line => line.OrderId).Distinct().Count(),
                    quotes[p.Id].Count(),
                    lines.GroupBy(line => line.Unit, StringComparer.OrdinalIgnoreCase)
                        .OrderBy(group => group.Key, StringComparer.OrdinalIgnoreCase)
                        .Select(group => new SellerProductQuantity(group.Key, group.Sum(line => line.Quantity)))
                        .ToArray(),
                    lines.GroupBy(line => line.Currency, StringComparer.OrdinalIgnoreCase)
                        .OrderBy(group => group.Key, StringComparer.OrdinalIgnoreCase)
                        .Select(group => new SellerProductOrderValue(group.Key, group.Sum(line => line.Value)))
                        .ToArray()
                );
            })
                .OrderByDescending(p => p.Orders)
                .ThenBy(p => p.NameVi, StringComparer.OrdinalIgnoreCase)
                .ThenBy(p => p.ProductId)
                .ToArray(),
            sales[null].Select(line => line.OrderId).Distinct().Count()
        );
    }

    private static string ProductPerformanceName(string? name) => name?.Trim().ToUpperInvariant() ?? "";

    private static IEnumerable<RfqItemRequest> PerformanceRequestItems(string json)
    {
        try
        {
            return (JsonSerializer.Deserialize<RfqItemRequest[]>(json) ?? []).OfType<RfqItemRequest>();
        }
        catch (JsonException)
        {
            return [];
        }
    }
}
