using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Onboarding.Persistence;

internal static class L3Configuration
{
    internal static void ConfigureL3(this ModelBuilder b)
    {
        b.Entity<L3Application>(e =>
        {
            e.ToTable("L3Applications", t => t.IsTemporal());
            e.Property(x => x.State).HasMaxLength(30);
            e.Property(x => x.SnapshotHash).HasMaxLength(64);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasIndex(x => x.OwnerId)
                .IsUnique()
                .HasFilter("[State] IN ('Draft','Submitted','UnderReview','ReadyForApproval','ChangesRequested')");
            e.HasIndex(x => new { x.State, x.UpdatedAt });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SellerProfile>()
                .WithMany()
                .HasForeignKey(x => x.SellerProfileId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<L3Application>().WithMany().HasForeignKey(x => x.PreviousId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<VerificationCase>().WithMany().HasForeignKey(x => x.BasicCaseId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<VerificationCase>()
                .WithMany()
                .HasForeignKey(x => x.CertificateCaseId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<VerificationCase>().WithMany().HasForeignKey(x => x.GrantCaseId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<L3Evidence>(e =>
        {
            e.Property(x => x.Kind).HasMaxLength(40);
            e.Property(x => x.Name).HasMaxLength(255);
            e.Property(x => x.ContentType).HasMaxLength(100);
            e.Property(x => x.Sha256).HasMaxLength(64);
            e.Property(x => x.ScanState).HasMaxLength(20);
            e.HasOne<L3Application>().WithMany().HasForeignKey(x => x.ApplicationId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.ApplicationId);
        });
        b.Entity<L3Event>(e =>
        {
            e.ToTable(
                "L3Events",
                t =>
                {
                    t.IsTemporal();
                    t.HasTrigger("TR_L3Events_AppendOnly");
                }
            );
            e.Property(x => x.Action).HasMaxLength(50);
            e.Property(x => x.Details).HasMaxLength(2000);
            e.HasOne<L3Application>().WithMany().HasForeignKey(x => x.ApplicationId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.ApplicationId, x.CreatedAt });
        });
        b.Entity<L3Command>(e =>
        {
            e.Property(x => x.Fingerprint).HasMaxLength(64);
            e.HasIndex(x => new { x.ActorId, x.RequestKey }).IsUnique();
            e.HasOne<L3Application>().WithMany().HasForeignKey(x => x.ApplicationId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<L3MfaSession>(e =>
        {
            e.HasKey(x => x.SessionId);
            e.Property(x => x.SecurityStamp).HasMaxLength(256);
            e.HasOne<AuthSession>().WithMany().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<L3MfaUse>(e =>
        {
            e.HasKey(x => new { x.UserId, x.CodeHash });
            e.Property(x => x.CodeHash).HasMaxLength(64);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
