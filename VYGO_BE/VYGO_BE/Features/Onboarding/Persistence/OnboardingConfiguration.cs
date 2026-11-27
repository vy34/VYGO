using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Onboarding.Persistence;

internal static class OnboardingConfiguration
{
    internal static void ConfigureOnboarding(this ModelBuilder builder)
    {
        builder.Entity<VerificationSource>(e =>
        {
            e.HasKey(x => x.Host);
            e.Property(x => x.Host).HasMaxLength(253).IsUnicode(false);
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.RowVersion).IsRowVersion();
        });
        builder.Entity<OnboardingRecord>(e =>
        {
            e.HasIndex(x => new { x.OwnerId, x.Role }).IsUnique();
            e.Property(x => x.Role).HasMaxLength(10);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<PrivateAttachment>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(255);
            e.Property(x => x.ContentType).HasMaxLength(100);
            e.Property(x => x.Sha256).HasMaxLength(64).IsFixedLength();
            e.HasIndex(x => new { x.OwnerId, x.CreatedAt });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<VerificationCase>(e =>
        {
            e.ToTable("VerificationCases", table => table.IsTemporal());
            e.Property(x => x.CertificateReviewsJson).HasDefaultValue("[]");
            e.Property(x => x.Status).HasMaxLength(30);
            e.Property(x => x.PolicyVersion).HasMaxLength(30);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasIndex(x => new { x.OwnerId, x.CreatedAt });
            e.HasOne<SellerProfile>()
                .WithMany()
                .HasForeignKey(x => x.SellerProfileId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<VerificationDecision>(e =>
        {
            e.ToTable(
                "VerificationDecisions",
                table =>
                {
                    table.IsTemporal();
                    table.HasTrigger("TR_VerificationDecisions_AppendOnly");
                }
            );
            e.Property(x => x.ActorType).HasMaxLength(10);
            e.Property(x => x.Action).HasMaxLength(30);
            e.Property(x => x.Reason).HasMaxLength(2000);
            e.Property(x => x.SourceNotes).HasMaxLength(4000);
            e.HasOne(x => x.Case)
                .WithMany(x => x.Decisions)
                .HasForeignKey(x => x.CaseId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.AdminId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
