using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Models;

namespace VYGO.Api.Features.Catalog.Persistence;

internal static class ProductDigestConfiguration
{
    internal static void ConfigureProductDigests(this ModelBuilder builder)
    {
        builder
            .Entity<VYGO.Api.Features.Trade.Models.SalesLine>()
            .Property(x => x.PurchasedCategoryCode)
            .HasMaxLength(30);
        builder.Entity<ProductEmailSubscription>(e =>
        {
            e.HasKey(x => x.BuyerId);
            e.Property(x => x.Locale).HasMaxLength(2);
            e.Property(x => x.UnsubscribeToken).HasMaxLength(64);
            e.Property(x => x.Recipient).HasMaxLength(254);
            e.Property(x => x.PendingRecipient).HasMaxLength(254);
            e.Property(x => x.RecipientCodeProtected).HasMaxLength(2048);
            e.HasIndex(x => x.UnsubscribeToken).IsUnique();
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.BuyerId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<ProductDigestItem>(e =>
        {
            e.HasIndex(x => new { x.BuyerId, x.ProductId }).IsUnique();
            e.HasIndex(x => new { x.State, x.CreatedAt });
            e.Property(x => x.State).HasMaxLength(20);
            e.HasOne<Product>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.BuyerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ProductEmailDigest>().WithMany().HasForeignKey(x => x.DigestId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<ProductEmailDigest>(e =>
        {
            e.HasIndex(x => new { x.BuyerId, x.Day }).IsUnique();
            e.HasIndex(x => new { x.State, x.NextAttemptAt });
            e.Property(x => x.State).HasMaxLength(20);
            e.Property(x => x.Recipient).HasMaxLength(256);
            e.Property(x => x.SubscriptionToken).HasMaxLength(64);
            e.Property(x => x.ProviderId).HasMaxLength(200);
            e.Property(x => x.ErrorCode).HasMaxLength(100);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.BuyerId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
