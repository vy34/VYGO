using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task Upgrade_BackfillsHistoricalPendingCommissionNotices_WithoutDuplicatingReadNotices()
    {
        var migrationFactory = new AuthApiFactory();
        try
        {
            await migrationFactory.InitializeAsync();
            await new SalesWorkflowTests(migrationFactory).VerifyCommissionNoticeBackfill();
        }
        finally
        {
            await ((IAsyncLifetime)migrationFactory).DisposeAsync();
        }
    }

    private async Task VerifyCommissionNoticeBackfill()
    {
        var f = await CommissionDue();
        var otherAdmin = await Admin();
        var bank = await TestCommissionBank(f.Admin);
        var payment = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                f.Order.Id,
                new CommissionPaymentInput(Guid.NewGuid(), 500, "", bank.Version, [CommissionProof()]),
                default
            )
        );
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(factory.DatabaseName, db.Database.GetDbConnection().Database);
        await db.Set<MarketplaceNotice>()
            .Where(n => n.DocumentId == f.Order.Id && n.Title.StartsWith("Yêu cầu xác nhận thanh toán hoa hồng"))
            .ExecuteDeleteAsync();
        var read = new MarketplaceNotice
        {
            UserId = f.Admin,
            DocumentId = f.Order.Id,
            Title =
                "Yêu cầu xác nhận thanh toán hoa hồng / Commission payment awaiting confirmation · " + f.Order.Number,
            CreatedAt = DateTimeOffset.UtcNow,
            ReadAt = DateTimeOffset.UtcNow,
        };
        db.Add(read);
        // Reviewed payments must not create review requests during the repair.
        var reviewed = new CommissionPayment
        {
            OrderId = f.Order.Id,
            SellerId = f.Seller,
            RequestKey = Guid.NewGuid(),
            Fingerprint = Guid.NewGuid().ToString("N"),
            State = "Rejected",
            Amount = 1,
            CreatedAt = DateTimeOffset.UtcNow,
        };
        db.Add(reviewed);
        await db.SaveChangesAsync();
        // Seed through the current EF model before rolling back columns it requires.
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync("20261115085015_VerificationSources");
        await migrator.MigrateAsync();
        var old = Assert.Single(
            await Ops(s => s.NoticesAsync(f.Admin, null, default)),
            n => n.DocumentId == f.Order.Id && n.Title.StartsWith("Yêu cầu xác nhận thanh toán hoa hồng")
        );
        Assert.Equal(read.Id, old.Id);
        Assert.NotNull(old.ReadAt);
        var added = Assert.Single(
            await Ops(s => s.NoticesAsync(otherAdmin, null, default)),
            n => n.DocumentId == f.Order.Id && n.Title.StartsWith("Yêu cầu xác nhận thanh toán hoa hồng")
        );
        Assert.Null(added.ReadAt);
        Assert.Equal("Pending", payment.State);
        await migrator.MigrateAsync();
        Assert.Single(
            await Ops(s => s.NoticesAsync(otherAdmin, null, default)),
            n => n.DocumentId == f.Order.Id && n.Title.StartsWith("Yêu cầu xác nhận thanh toán hoa hồng")
        );
        await Ops(s => s.DeleteNoticeAsync(otherAdmin, added.Id, default));
        await migrator.MigrateAsync();
        Assert.DoesNotContain(await Ops(s => s.NoticesAsync(otherAdmin, null, default)), n => n.Id == added.Id);
    }
}
