using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed class RfqNumberMigrationTests
{
    [Fact]
    public async Task UpgradeNumbersLegacyDocumentsInCreationOrderPerBuyer_PreservingIdsAndState()
    {
        var factory = new AuthApiFactory(); await factory.InitializeAsync();
        try
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            Assert.Equal(factory.DatabaseName, db.Database.GetDbConnection().Database);
            await db.GetService<IMigrator>().MigrateAsync("20261113105442_LinkRfqNotifications");
            var seller = new ApplicationUser { Id = Guid.NewGuid(), UserName = Guid.NewGuid().ToString(), DisplayName = "Seller" };
            var buyer = new ApplicationUser { Id = Guid.NewGuid(), UserName = Guid.NewGuid().ToString(), DisplayName = "Buyer" };
            var other = new ApplicationUser { Id = Guid.NewGuid(), UserName = Guid.NewGuid().ToString(), DisplayName = "Other buyer" };
            db.AddRange(seller, buyer, other);
            var profile = new SellerProfile { OwnerUserId = seller.Id, DisplayName = "Seller", Status = SellerProfileStatus.Published };
            db.Add(profile);
            Rfq Document(Guid owner, int day, string number) => new() {
                BuyerId = owner, SellerProfileId = profile.Id, RequestKey = Guid.NewGuid(),
                Number = number, Status = "Submitted", Revision = 3, Subject = "Preserved subject",
                CreatedAt = new DateTimeOffset(2026, 11, day, 0, 0, 0, TimeSpan.Zero)
            };
            var first = Document(buyer.Id, 1, "");
            var second = Document(buyer.Id, 2, "RFQ-0000002");
            var third = Document(buyer.Id, 3, "RFQ-" + Guid.NewGuid().ToString("N"));
            var independent = Document(other.Id, 4, "RFQ-0000001");
            db.AddRange(third, independent, second, first); await db.SaveChangesAsync();
            await db.GetService<IMigrator>().MigrateAsync(); db.ChangeTracker.Clear();
            var rows = await db.Rfqs.OrderBy(x => x.CreatedAt).ToArrayAsync();
            Assert.Equal(new[] { first.Id, second.Id, third.Id, independent.Id }, rows.Select(x => x.Id).ToArray());
            Assert.Equal(new[] { "1", "2", "3", "1" }, rows.Select(x => x.Number).ToArray());
            Assert.Equal(first.CreatedAt, rows[0].SubmittedAt);
            Assert.All(rows, row => { Assert.Equal("Submitted", row.Status); Assert.Equal(3, row.Revision); Assert.Equal("Preserved subject", row.Subject); });
        }
        finally { await ((IAsyncLifetime)factory).DisposeAsync(); }
    }
}
