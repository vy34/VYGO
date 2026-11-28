using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Persistence;

internal static class SupplierChatConfiguration
{
    internal static void ConfigureSupplierChat(this ModelBuilder builder)
    {
        builder.Entity<SupplierConversation>(entity =>
        {
            entity.HasIndex(x => new { x.BuyerId, x.SellerProfileId }).IsUnique();
            entity.HasIndex(x => x.UpdatedAt);
            entity.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.BuyerId).OnDelete(DeleteBehavior.Restrict);
            entity
                .HasOne<SellerProfile>()
                .WithMany()
                .HasForeignKey(x => x.SellerProfileId)
                .OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<SupplierChatMessage>(entity =>
        {
            entity.Property(x => x.Text).HasMaxLength(3000).IsRequired();
            entity.HasIndex(x => new { x.ConversationId, x.Id });
            entity.HasIndex(x => new { x.SenderId, x.RequestKey }).IsUnique();
            entity
                .HasOne<SupplierConversation>()
                .WithMany()
                .HasForeignKey(x => x.ConversationId)
                .OnDelete(DeleteBehavior.Cascade);
            entity
                .HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(x => x.SenderId)
                .OnDelete(DeleteBehavior.Restrict);
        });
        builder
            .Entity<MarketplaceNotice>()
            .HasOne<SupplierConversation>()
            .WithMany()
            .HasForeignKey(x => x.ConversationId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
