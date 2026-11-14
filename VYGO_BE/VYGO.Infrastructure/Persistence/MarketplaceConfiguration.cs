using Microsoft.EntityFrameworkCore;
using VYGO.Domain.Trade;
using VYGO.Infrastructure.Identity;
namespace VYGO.Infrastructure.Persistence;

internal static class MarketplaceConfiguration
{
    internal static void ConfigureMarketplace(this ModelBuilder b)
    {
        b.Entity<MarketplaceSalesSettings>().HasKey(x => x.OrganizationId);
        b.Entity<MarketplaceNotice>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(200);
            e.HasIndex(x => new { x.UserId, x.CreatedAt });
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Rfq>().WithMany().HasForeignKey(x => x.RfqId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<MarketplaceFeeStatement>(e =>
        {
            e.Property(x => x.Currency).HasMaxLength(3); e.Property(x => x.Fingerprint).HasMaxLength(64);
            e.HasIndex(x => new { x.CreatedBy, x.RequestKey }).IsUnique();
            e.HasIndex(x => new { x.SellerId, x.CreatedAt });
        });
        b.Entity<MarketplaceCommissionPolicy>(e =>
        {
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.SellerId).OnDelete(DeleteBehavior.Restrict);
            e.Property(x => x.Terms).HasMaxLength(3000); e.HasIndex(x => new { x.SellerId, x.CreatedAt });
        });
        b.Entity<MarketplaceCommissionAccount>(e =>
        {
            e.HasKey(x => x.OrderId);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<MarketplaceCommissionPolicy>().WithMany().HasForeignKey(x => x.PolicyId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<MarketplaceCommissionEntry>(e =>
        {
            e.HasOne<MarketplaceCommissionAccount>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            e.Property(x => x.Reason).HasMaxLength(200);
        });
        b.Entity<MarketplaceCommissionReceipt>(e =>
        {
            e.HasOne<MarketplaceCommissionAccount>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            e.Property(x => x.Reference).HasMaxLength(200); e.Property(x => x.Issuer).HasMaxLength(200);
            e.HasIndex(x => new { x.Reference, x.Issuer }).IsUnique();
        });
        foreach (var type in new[] { typeof(MarketplaceCommissionPolicy), typeof(MarketplaceCommissionAccount), typeof(MarketplaceCommissionEntry), typeof(MarketplaceCommissionReceipt) })
            foreach (var p in b.Entity(type).Metadata.GetProperties().Where(x => x.ClrType == typeof(decimal))) { p.SetPrecision(28); p.SetScale(6); }
    }
}
