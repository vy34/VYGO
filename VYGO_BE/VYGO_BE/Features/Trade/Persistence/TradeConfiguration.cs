using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Persistence;

internal static class TradeConfiguration
{
    internal static void ConfigureTrade(this ModelBuilder builder)
    {
        builder.Entity<MemberAccount>(e =>
        {
            e.HasKey(x => x.OwnerId);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<MembershipEvent>(e =>
        {
            e.Property(x => x.Action).HasMaxLength(40);
            e.HasIndex(x => new { x.OwnerId, x.CreatedAt });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<SourcingRequest>(e =>
        {
            e.ToTable("SourcingRequests");
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.ProductName).HasMaxLength(200);
            e.Property(x => x.CategoryCode).HasMaxLength(60);
            e.Property(x => x.Quantity).HasPrecision(18, 3);
            e.Property(x => x.Unit).HasMaxLength(20);
            e.Property(x => x.Market).HasMaxLength(20);
            e.Property(x => x.Destination).HasMaxLength(500);
            e.Property(x => x.Details).HasMaxLength(1000);
            e.HasIndex(x => x.BuyerId).IsUnique().HasFilter("[ClosedAt] IS NULL");
            e.HasIndex(x => new { x.BuyerId, x.CreatedAt });
            e.HasIndex(x => new
            {
                x.ClosedAt,
                x.CategoryCode,
                x.CreatedAt,
            });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.BuyerId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<SourcingProposal>(e =>
        {
            e.ToTable("SourcingProposals");
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => new { x.RequestId, x.SellerProfileId }).IsUnique();
            e.HasOne<SourcingRequest>().WithMany().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Seller).WithMany().HasForeignKey(x => x.SellerProfileId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<Rfq>(e =>
        {
            e.Property(x => x.Subject).HasMaxLength(200);
            e.Property(x => x.Message).HasMaxLength(3000);
            e.Property(x => x.Kind).HasMaxLength(20).HasDefaultValue("Quotation");
            e.Property(x => x.BuyerName).HasMaxLength(200);
            e.Property(x => x.SellerName).HasMaxLength(200);
            e.Property(x => x.Status).HasMaxLength(20);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.Property(x => x.RequestFingerprint).HasMaxLength(64).IsFixedLength();
            e.Property(x => x.Number).HasMaxLength(40);
            e.HasIndex(x => x.Number).IsUnique().HasFilter("[Number] <> N''");
            e.HasIndex(x => new { x.BuyerId, x.RequestKey }).IsUnique();
            e.HasIndex(x => new { x.BuyerId, x.CreatedAt });
            e.HasIndex(x => new { x.SellerProfileId, x.CreatedAt });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.BuyerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Seller).WithMany().HasForeignKey(x => x.SellerProfileId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<RfqEvent>(e =>
        {
            e.Property(x => x.Action).HasMaxLength(20);
            e.Property(x => x.ActorRole).HasMaxLength(10);
            e.Property(x => x.Message).HasMaxLength(3000);
            e.HasOne(x => x.Rfq).WithMany(x => x.Events).HasForeignKey(x => x.RfqId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<RfqSnapshot>(e =>
        {
            e.HasIndex(x => new { x.RfqId, x.Revision }).IsUnique();
            e.Property(x => x.Subject).HasMaxLength(200);
            e.Property(x => x.Message).HasMaxLength(3000);
            e.HasOne<Rfq>().WithMany().HasForeignKey(x => x.RfqId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<RfqCommand>(e =>
        {
            e.HasIndex(x => new { x.ActorId, x.Key }).IsUnique();
            e.Property(x => x.Fingerprint).HasMaxLength(64);
            e.HasOne<Rfq>().WithMany().HasForeignKey(x => x.RfqId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<RfqAttachment>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.ContentType).HasMaxLength(100);
            e.HasOne<Rfq>().WithMany().HasForeignKey(x => x.RfqId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
