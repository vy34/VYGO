using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

// Explicit, Development-only seed of sign-in-capable seller and buyer accounts for
// local demos and load tests. Never runs during normal startup.
// Accounts use the reserved `.invalid` domain: no real company mailbox is claimed and
// no email can be delivered. All accounts share one password from configuration.
public static partial class MarketplaceSeeder
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly string[] Units = ["kg", "tons", "boxes", "packs", "cans", "fruits", "pieces", "containers"];

    public static string SellerEmail(string taxId) => $"seller-{taxId}@seed.vygo.invalid";

    public static string BuyerEmail(string taxId) => $"buyer-{taxId}@seed.vygo.invalid";

    public static string CatalogEmail(string taxId) => $"supplier-{taxId}@catalog.vygo.invalid";

    public static async Task<Seed> LoadAsync(string path)
    {
        var seed =
            JsonSerializer.Deserialize<Seed>(await File.ReadAllTextAsync(path), Json)
            ?? throw new InvalidOperationException("Marketplace seed is empty.");
        Validate(seed, Path.GetDirectoryName(path)!);
        return seed;
    }

    public static async Task<Result> SeedAsync(
        IServiceProvider services,
        string path,
        string password,
        string mediaRoot
    )
    {
        var seed = await LoadAsync(path);

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var categories = await db.SupplierCategories.Select(c => c.Code).ToListAsync();
        var markets = await db.SupplierMarkets.Select(m => m.Code).ToListAsync();
        if (seed.Sellers.SelectMany(s => s.Products).Any(p => !categories.Contains(p.Category)))
            throw new InvalidOperationException("Unknown product category in marketplace seed.");
        if (seed.Sellers.SelectMany(s => s.Markets).Any(m => !markets.Contains(m)))
            throw new InvalidOperationException("Unknown market in marketplace seed.");

        var result = new Result();
        var newFiles = new List<string>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        try
        {
            foreach (var seller in seed.Sellers)
                await SeedSellerAsync(
                    db,
                    users,
                    seller,
                    password,
                    mediaRoot,
                    Path.GetDirectoryName(path)!,
                    newFiles,
                    result
                );
            foreach (var buyer in seed.Buyers)
                await SeedBuyerAsync(db, users, buyer, password, result);
            foreach (var catalog in seed.CatalogSellers ?? [])
                await RefreshCatalogSellerAsync(db, users, catalog, Path.GetDirectoryName(path)!, result);
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }
        catch
        {
            foreach (var file in newFiles)
                File.Delete(file);
            throw;
        }
        return result;
    }
}
