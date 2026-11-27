using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Catalog.Services;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task ProductEmails_RealOrderCompletionSnapshotsCategory_AndLaterProductEditsDoNotChangeIt()
    {
        var parties = await Seed();
        var executed = await Executed(parties, pay: true);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var order = await db.Set<SalesDocument>().AsNoTracking().SingleAsync(x => x.Id == executed.Order.Id);
        var product = new Product
        {
            SellerProfileId = order.SellerProfileId,
            NameVi = "Purchased coffee",
            CategoryCode = "coffee",
            Unit = "tons",
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        db.Add(product);
        var line = await db.Set<SalesLine>().SingleAsync(x => x.DocumentId == order.Id);
        line.ProductId = product.Id;
        await db.SaveChangesAsync();
        var current = await Call(s => s.GetAsync(parties.Seller, order.Id, default));
        current = await Act(parties.Seller, current, "Finalize");
        current = await Act(parties.Buyer, current, "Finalize");
        Assert.NotNull(current.CompletedAt);
        Assert.Equal(
            "coffee",
            await db.Set<SalesLine>().Where(x => x.Id == line.Id).Select(x => x.PurchasedCategoryCode).SingleAsync()
        );
        product.CategoryCode = "rice";
        await db.SaveChangesAsync();
        var service = new ProductDigestService(db, TimeProvider.System, new ConfigurationBuilder().Build());
        Assert.Equal(new[] { "coffee" }, (await service.SettingsAsync(parties.Buyer, default)).Categories);
    }
}
