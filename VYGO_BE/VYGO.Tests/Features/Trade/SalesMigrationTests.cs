using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed class SalesMigrationTests
{
    [Fact]
    public async Task Upgrade_PreservesLegacyPaymentStateAmountsAndSourceReferences()
    {
        var factory = new AuthApiFactory();
        await factory.InitializeAsync();
        try
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            Assert.StartsWith("VYGO_AuthTests_", db.Database.GetDbConnection().Database);
            Assert.Equal(factory.DatabaseName, db.Database.GetDbConnection().Database);
            var seller = new ApplicationUser
            {
                Id = Guid.NewGuid(),
                UserName = Guid.NewGuid().ToString(),
                DisplayName = "Migration seller",
            };
            var buyer = new ApplicationUser
            {
                Id = Guid.NewGuid(),
                UserName = Guid.NewGuid().ToString(),
                DisplayName = "Migration buyer",
            };
            db.AddRange(seller, buyer);
            var profile = new SellerProfile
            {
                OwnerUserId = seller.Id,
                DisplayName = "Migration seller",
                Status = SellerProfileStatus.Published,
            };
            db.Add(profile);
            var rfq = new Rfq
            {
                BuyerId = buyer.Id,
                SellerProfileId = profile.Id,
                RequestKey = Guid.NewGuid(),
                RequestFingerprint = new string('A', 64),
                BuyerName = "Buyer",
                SellerName = "Seller",
            };
            db.Add(rfq);
            SalesDocument Document(string kind, string state, decimal paid = 0) =>
                new()
                {
                    OrganizationId = seller.Id,
                    BuyerId = buyer.Id,
                    SellerProfileId = profile.Id,
                    RfqId = rfq.Id,
                    Kind = kind,
                    State = state,
                    Number = Guid.NewGuid().ToString("N"),
                    RootId = Guid.NewGuid(),
                    PaidAmount = paid,
                };
            var invoice = Document("Invoice", "Confirmed");
            invoice.Total = 1000;
            db.Add(invoice);
            var posted = Document("Payment", "Confirmed", 350);
            posted.SourceId = invoice.Id;
            var draft = Document("Payment", "Draft", 150);
            draft.SourceId = invoice.Id;
            var cancelled = Document("Payment", "Cancelled", 50);
            cancelled.SourceId = invoice.Id;
            db.AddRange(posted, draft, cancelled);
            await db.SaveChangesAsync();
            // Recreate the exact schema preceding this release in this dedicated disposable database only.
            await db.GetService<IMigrator>().MigrateAsync("20261113083624_ReplaceLegacyRfqWithDocumentWorkflow");
            await db.GetService<IMigrator>().MigrateAsync();
            db.ChangeTracker.Clear();
            var allocations = await db.Set<SalesPaymentAllocation>()
                .Where(x => x.InvoiceId == invoice.Id)
                .ToArrayAsync();
            Assert.Equal(3, allocations.Length);
            Assert.Equal(350, allocations.Single(x => x.PaymentId == posted.Id).Amount);
            Assert.Equal("Draft", (await db.Set<SalesDocument>().SingleAsync(x => x.Id == draft.Id)).State);
            Assert.Equal("Cancelled", (await db.Set<SalesDocument>().SingleAsync(x => x.Id == cancelled.Id)).State);
            Assert.Equal(3, await db.Set<SalesSourceLink>().CountAsync());
            Assert.False((await db.Set<SalesSourceLink>().SingleAsync(x => x.DocumentId == cancelled.Id)).Active);
            var view = await scope
                .ServiceProvider.GetRequiredService<ISalesService>()
                .GetAsync(buyer.Id, invoice.Id, default);
            Assert.Equal(1000, view.Total);
            Assert.Equal(350, view.Paid);
            Assert.Equal(650, view.Outstanding);
            Assert.Null(view.CompletedAt);
        }
        finally
        {
            await ((IAsyncLifetime)factory).DisposeAsync();
        }
    }
}
