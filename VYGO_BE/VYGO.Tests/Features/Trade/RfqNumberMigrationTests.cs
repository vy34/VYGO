using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed class RfqNumberMigrationTests
{
    [Fact]
    public async Task GlobalUpgrade_ReassignsOnlyDuplicates_PreservesLinks_AndRejectsDuplicateNumbers()
    {
        var factory = new AuthApiFactory();
        await factory.InitializeAsync();
        try
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            Assert.Equal(factory.DatabaseName, db.Database.GetDbConnection().Database);
            var seller = new ApplicationUser
            {
                Id = Guid.NewGuid(),
                UserName = Guid.NewGuid().ToString(),
                DisplayName = "Seller",
            };
            var buyer = new ApplicationUser
            {
                Id = Guid.NewGuid(),
                UserName = Guid.NewGuid().ToString(),
                DisplayName = "Buyer",
            };
            var other = new ApplicationUser
            {
                Id = Guid.NewGuid(),
                UserName = Guid.NewGuid().ToString(),
                DisplayName = "Other",
            };
            var profile = new SellerProfile
            {
                OwnerUserId = seller.Id,
                DisplayName = "Seller",
                Status = SellerProfileStatus.Published,
            };
            db.AddRange(seller, buyer, other);
            db.Add(profile);
            await db.SaveChangesAsync();
            // Seed current auth entities before removing columns required by their current EF mapping.
            // RFQs are inserted only after the downgrade so duplicates exercise the historical index.
            await db.GetService<IMigrator>().MigrateAsync("20261117024909_PasswordResetCodes");
            db.ChangeTracker.Clear();
            Rfq Document(Guid owner, int day, string number) =>
                new()
                {
                    BuyerId = owner,
                    SellerProfileId = profile.Id,
                    RequestKey = Guid.NewGuid(),
                    Number = number,
                    Status = "Open",
                    Revision = 2,
                    Subject = "Keep subject",
                    CreatedAt = new DateTimeOffset(2026, 11, day, 0, 0, 0, TimeSpan.Zero),
                };
            var first = Document(buyer.Id, 1, "1");
            var duplicate = Document(other.Id, 2, "1");
            var unique = Document(buyer.Id, 3, "5");
            db.AddRange(first, duplicate, unique);
            await db.SaveChangesAsync();
            var snapshot = new RfqSnapshot
            {
                RfqId = duplicate.Id,
                Revision = 2,
                Subject = "Keep snapshot",
                ItemsJson = "[]",
            };
            db.Add(snapshot);
            await db.SaveChangesAsync();
            await db.GetService<IMigrator>().MigrateAsync();
            db.ChangeTracker.Clear();
            var rows = await db.Rfqs.OrderBy(x => x.CreatedAt).ToArrayAsync();
            Assert.Equal(new[] { first.Id, duplicate.Id, unique.Id }, rows.Select(x => x.Id));
            Assert.Equal(new[] { "1", "6", "5" }, rows.Select(x => x.Number));
            Assert.All(
                rows,
                r =>
                {
                    Assert.Equal("Open", r.Status);
                    Assert.Equal(2, r.Revision);
                    Assert.Equal("Keep subject", r.Subject);
                }
            );
            Assert.Equal(duplicate.Id, (await db.Set<RfqSnapshot>().SingleAsync()).RfqId);
            await Assert.ThrowsAsync<Microsoft.Data.SqlClient.SqlException>(() =>
                db
                    .Rfqs.Where(x => x.Id == duplicate.Id)
                    .ExecuteUpdateAsync(update => update.SetProperty(x => x.Number, "1"))
            );
        }
        finally
        {
            await ((IAsyncLifetime)factory).DisposeAsync();
        }
    }

    [Fact]
    public async Task UpgradeNumbersLegacyDocumentsInCreationOrderPerBuyer_PreservingIdsAndState()
    {
        var factory = new AuthApiFactory();
        await factory.InitializeAsync();
        try
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            Assert.Equal(factory.DatabaseName, db.Database.GetDbConnection().Database);
            var seller = new ApplicationUser
            {
                Id = Guid.NewGuid(),
                UserName = Guid.NewGuid().ToString(),
                DisplayName = "Seller",
            };
            var buyer = new ApplicationUser
            {
                Id = Guid.NewGuid(),
                UserName = Guid.NewGuid().ToString(),
                DisplayName = "Buyer",
            };
            var other = new ApplicationUser
            {
                Id = Guid.NewGuid(),
                UserName = Guid.NewGuid().ToString(),
                DisplayName = "Other buyer",
            };
            db.AddRange(seller, buyer, other);
            var profile = new SellerProfile
            {
                OwnerUserId = seller.Id,
                DisplayName = "Seller",
                Status = SellerProfileStatus.Published,
            };
            db.Add(profile);
            await db.SaveChangesAsync();
            // Insert users before downgrading past columns required by the current auth model.
            await db.GetService<IMigrator>().MigrateAsync("20261113105442_LinkRfqNotifications");
            Rfq Document(Guid owner, int day, string number) =>
                new()
                {
                    BuyerId = owner,
                    SellerProfileId = profile.Id,
                    RequestKey = Guid.NewGuid(),
                    Number = number,
                    Status = "Submitted",
                    Revision = 3,
                    Subject = "Preserved subject",
                    CreatedAt = new DateTimeOffset(2026, 11, day, 0, 0, 0, TimeSpan.Zero),
                };
            var first = Document(buyer.Id, 1, "");
            var second = Document(buyer.Id, 2, "RFQ-0000002");
            var third = Document(buyer.Id, 3, "RFQ-" + Guid.NewGuid().ToString("N"));
            var independent = Document(other.Id, 4, "RFQ-0000001");
            db.AddRange(third, independent, second, first);
            await db.SaveChangesAsync();
            await db.GetService<IMigrator>().MigrateAsync("20261113120000_ShortenRfqNumbers");
            db.ChangeTracker.Clear();
            var rows = await db.Rfqs.OrderBy(x => x.CreatedAt).ToArrayAsync();
            Assert.Equal(new[] { first.Id, second.Id, third.Id, independent.Id }, rows.Select(x => x.Id).ToArray());
            Assert.Equal(new[] { "1", "2", "3", "1" }, rows.Select(x => x.Number).ToArray());
            Assert.Equal(first.CreatedAt, rows[0].SubmittedAt);
            Assert.All(
                rows,
                row =>
                {
                    Assert.Equal("Submitted", row.Status);
                    Assert.Equal(3, row.Revision);
                    Assert.Equal("Preserved subject", row.Subject);
                }
            );
        }
        finally
        {
            await ((IAsyncLifetime)factory).DisposeAsync();
        }
    }
}
