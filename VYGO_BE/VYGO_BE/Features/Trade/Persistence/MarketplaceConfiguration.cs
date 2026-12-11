using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Persistence;

internal static class MarketplaceConfiguration
{
    internal static void ConfigureMarketplace(this ModelBuilder b)
    {
        b.Entity<CommissionReminder>(e =>
        {
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new
                {
                    x.OrderId,
                    x.CompletedAt,
                    x.Day,
                })
                .IsUnique();
            e.Property(x => x.Email).HasMaxLength(320);
            e.Property(x => x.Message).HasMaxLength(4000);
        });
        b.Entity<SellerOrderRestriction>(e =>
        {
            e.HasKey(x => x.SellerId);
            e.Property(x => x.Reason).HasMaxLength(1000);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.SellerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.ChangedBy).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SellerOrderRestrictionEvent>(e =>
        {
            e.Property(x => x.Reason).HasMaxLength(1000);
            e.HasIndex(x => new { x.SellerId, x.CreatedAt });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.SellerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<CommissionBankAccount>(e =>
        {
            e.HasKey(x => x.Currency);
            e.Property(x => x.Currency).HasMaxLength(3);
            e.Property(x => x.BankName).HasMaxLength(200);
            e.Property(x => x.AccountNumber).HasMaxLength(50);
            e.Property(x => x.AccountHolder).HasMaxLength(200);
            e.Property(x => x.RowVersion).IsRowVersion();
        });
        b.Entity<CommissionPayment>(e =>
        {
            e.HasOne<MarketplaceCommissionAccount>()
                .WithMany()
                .HasForeignKey(x => x.OrderId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.SellerId, x.RequestKey }).IsUnique();
            e.HasIndex(x => new { x.OrderId, x.State });
            e.Property(x => x.Amount).HasPrecision(28, 6);
            e.Property(x => x.Currency).HasMaxLength(3);
            e.Property(x => x.Fingerprint).HasMaxLength(64);
            e.Property(x => x.State).HasMaxLength(20);
            e.Property(x => x.Reference).HasMaxLength(200);
            e.Property(x => x.BankName).HasMaxLength(200);
            e.Property(x => x.AccountNumber).HasMaxLength(50);
            e.Property(x => x.AccountHolder).HasMaxLength(200);
            e.Property(x => x.TransferMemo).HasMaxLength(200);
            e.Property(x => x.ReviewNote).HasMaxLength(1000);
        });
        b.Entity<CommissionPaymentFile>(e =>
        {
            e.HasOne<CommissionPayment>()
                .WithMany(x => x.Files)
                .HasForeignKey(x => x.PaymentId)
                .OnDelete(DeleteBehavior.Cascade);
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.ContentType).HasMaxLength(100);
        });
        b.Entity<MarketplaceSalesSettings>().HasKey(x => x.OrganizationId);
        b.Entity<MarketplaceNotice>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(200);
            e.HasIndex(x => new { x.UserId, x.CreatedAt });
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Rfq>().WithMany().HasForeignKey(x => x.RfqId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SourcingRequest>()
                .WithMany()
                .HasForeignKey(x => x.SourcingRequestId)
                .OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<MarketplaceFeeStatement>(e =>
        {
            e.Property(x => x.Currency).HasMaxLength(3);
            e.Property(x => x.Fingerprint).HasMaxLength(64);
            e.HasIndex(x => new { x.CreatedBy, x.RequestKey }).IsUnique();
            e.HasIndex(x => new { x.SellerId, x.CreatedAt });
        });
        b.Entity<MarketplaceCommissionPolicy>(e =>
        {
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.SellerId).OnDelete(DeleteBehavior.Restrict);
            e.Property(x => x.Terms).HasMaxLength(3000);
            e.HasIndex(x => new { x.SellerId, x.CreatedAt });
        });
        b.Entity<MarketplaceCommissionAccount>(e =>
        {
            e.HasKey(x => x.OrderId);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<MarketplaceCommissionPolicy>()
                .WithMany()
                .HasForeignKey(x => x.PolicyId)
                .OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<MarketplaceCommissionEntry>(e =>
        {
            e.HasOne<MarketplaceCommissionAccount>()
                .WithMany()
                .HasForeignKey(x => x.OrderId)
                .OnDelete(DeleteBehavior.Restrict);
            e.Property(x => x.Reason).HasMaxLength(200);
        });
        b.Entity<MarketplaceCommissionReceipt>(e =>
        {
            e.HasOne<MarketplaceCommissionAccount>()
                .WithMany()
                .HasForeignKey(x => x.OrderId)
                .OnDelete(DeleteBehavior.Restrict);
            e.Property(x => x.Reference).HasMaxLength(200);
            e.Property(x => x.Issuer).HasMaxLength(200);
            e.HasIndex(x => new { x.Reference, x.Issuer }).IsUnique();
        });
        foreach (
            var type in new[]
            {
                typeof(MarketplaceCommissionPolicy),
                typeof(MarketplaceCommissionAccount),
                typeof(MarketplaceCommissionEntry),
                typeof(MarketplaceCommissionReceipt),
            }
        )
        foreach (var p in b.Entity(type).Metadata.GetProperties().Where(x => x.ClrType == typeof(decimal)))
        {
            p.SetPrecision(28);
            p.SetScale(6);
        }
    }
}
