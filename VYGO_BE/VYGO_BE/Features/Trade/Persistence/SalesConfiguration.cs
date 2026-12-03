using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Persistence;

internal static class SalesConfiguration
{
    internal static void ConfigureSales(this ModelBuilder b)
    {
        b.ConfigureMarketplace();
        b.Entity<ScheduledReminder>(e =>
        {
            e.Property(x => x.AutomaticKey).HasMaxLength(120);
            e.Property(x => x.Kind).HasMaxLength(20);
            e.Property(x => x.Status).HasMaxLength(20);
            e.Property(x => x.Title).HasMaxLength(120);
            e.Property(x => x.Note).HasMaxLength(1000);
            e.Property(x => x.Recipient).HasMaxLength(256);
            e.HasIndex(x => x.AutomaticKey).IsUnique();
            e.HasIndex(x => new { x.Status, x.NextAttemptAt });
            e.HasIndex(x => new { x.UserId, x.RemindAt });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PaymentReminderEmail>(e =>
        {
            e.Property(x => x.InstallmentKey).HasMaxLength(100);
            e.Property(x => x.Phase).HasMaxLength(40);
            e.Property(x => x.Email).HasMaxLength(256);
            e.Property(x => x.Subject).HasMaxLength(200);
            e.Property(x => x.Message).HasMaxLength(3000);
            e.HasIndex(x => new
            {
                x.SentAt,
                x.CancelledAt,
                x.CreatedAt,
            });
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PaymentScheduleReminder>(e =>
        {
            e.Property(x => x.InstallmentKey).HasMaxLength(100);
            e.Property(x => x.Stage).HasMaxLength(40);
            e.HasIndex(x => new
                {
                    x.OrderId,
                    x.Revision,
                    x.InstallmentKey,
                    x.DueOn,
                    x.Stage,
                })
                .IsUnique();
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesNumberReservation>(e =>
        {
            e.Property(x => x.Kind).HasMaxLength(20);
            e.Property(x => x.Number).HasMaxLength(40);
            e.HasIndex(x => new { x.ActorId, x.Key }).IsUnique();
            e.HasIndex(x => new
                {
                    x.OrganizationId,
                    x.Kind,
                    x.Number,
                })
                .IsUnique();
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Rfq>().WithMany().HasForeignKey(x => x.RfqId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesDocument>(e =>
        {
            e.Property(x => x.RowVersion).IsRowVersion();
            e.Property(x => x.Kind).HasMaxLength(20);
            e.Property(x => x.Number).HasMaxLength(40);
            e.Property(x => x.State).HasMaxLength(30);
            e.Property(x => x.Currency).HasMaxLength(3);
            e.Property(x => x.Market).HasMaxLength(20);
            e.Property(x => x.ApprovalMode).HasMaxLength(20);
            e.Property(x => x.BuyerName).HasMaxLength(200);
            e.Property(x => x.SellerName).HasMaxLength(200);
            e.Property(x => x.Incoterm).HasMaxLength(3);
            e.Property(x => x.IncotermPlace).HasMaxLength(300);
            e.Property(x => x.Destination).HasMaxLength(500);
            e.Property(x => x.PaymentTerms).HasMaxLength(1000);
            e.Property(x => x.DeliveryMethod).HasMaxLength(200);
            e.Property(x => x.DeliveryMode).HasMaxLength(20);
            e.Property(x => x.Packaging).HasMaxLength(1000);
            e.Property(x => x.Notes).HasMaxLength(3000);
            e.Property(x => x.InternalNotes).HasMaxLength(3000);
            e.Property(x => x.Issuer).HasMaxLength(200);
            e.Property(x => x.ExternalReference).HasMaxLength(200);
            e.Property(x => x.ExchangeRateSource).HasMaxLength(200);
            e.Property(x => x.ExchangeRate).HasPrecision(28, 6);
            e.HasIndex(x => new
                {
                    x.OrganizationId,
                    x.Kind,
                    x.Number,
                    x.Revision,
                })
                .IsUnique();
            e.HasIndex(x => new { x.BuyerId, x.UpdatedAt });
            e.HasIndex(x => new { x.OrganizationId, x.UpdatedAt });
            e.HasIndex(x => x.SourceId);
            e.HasIndex(x => x.RootId);
            e.HasIndex(x => x.DirectQuotationRootId);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.SourceId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SalesDocument>()
                .WithMany()
                .HasForeignKey(x => x.RelatedReturnId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Rfq>().WithMany().HasForeignKey(x => x.RfqId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(x => x.OrganizationId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.BuyerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<VYGO.Api.Features.Suppliers.Models.SellerProfile>()
                .WithMany()
                .HasForeignKey(x => x.SellerProfileId)
                .OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesLine>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Unit).HasMaxLength(20);
            e.Property(x => x.Specifications).HasMaxLength(1000);
            e.Property(x => x.Lot).HasMaxLength(100);
            e.Property(x => x.Warehouse).HasMaxLength(100);
            e.Property(x => x.TaxTreatment).HasMaxLength(20);
            e.Property(x => x.TaxCode).HasMaxLength(10);
            e.HasOne<SalesDocument>()
                .WithMany(x => x.Lines)
                .HasForeignKey(x => x.DocumentId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SalesLine>().WithMany().HasForeignKey(x => x.SourceLineId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.DocumentId, x.Position }).IsUnique();
        });
        b.Entity<SalesEvent>(e =>
        {
            e.Property(x => x.Action).HasMaxLength(40);
            e.Property(x => x.Message).HasMaxLength(3000);
            e.HasOne<SalesDocument>()
                .WithMany(x => x.Events)
                .HasForeignKey(x => x.DocumentId)
                .OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesApproval>(e =>
            e.HasOne<SalesDocument>()
                .WithMany(x => x.Approvals)
                .HasForeignKey(x => x.DocumentId)
                .OnDelete(DeleteBehavior.Restrict)
        );
        b.Entity<SalesHold>(e =>
        {
            e.Property(x => x.Reason).HasMaxLength(3000);
            e.HasOne<SalesDocument>()
                .WithMany(x => x.Holds)
                .HasForeignKey(x => x.DocumentId)
                .OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesCommand>(e =>
        {
            e.HasIndex(x => new { x.ActorId, x.Key }).IsUnique();
            e.Property(x => x.Fingerprint).HasMaxLength(64);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesTeamMember>(e =>
        {
            e.HasIndex(x => new { x.OrganizationId, x.UserId }).IsUnique();
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Role).HasMaxLength(20);
            e.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(x => x.OrganizationId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesAttachment>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.ContentType).HasMaxLength(100);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesPaymentAllocation>(e =>
        {
            e.HasIndex(x => new { x.PaymentId, x.InvoiceId }).IsUnique();
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.PaymentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.InvoiceId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesCase>(e =>
        {
            e.Property(x => x.State).HasMaxLength(20);
            e.Property(x => x.Reason).HasMaxLength(3000);
            e.Property(x => x.Resolution).HasMaxLength(3000);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesSourceLink>(e =>
        {
            e.HasIndex(x => new { x.DocumentId, x.SourceId }).IsUnique();
            e.HasIndex(x => x.DirectQuotationRootId);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.SourceId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SalesHold>()
            .HasOne<SalesCase>()
            .WithMany()
            .HasForeignKey(x => x.CaseId)
            .OnDelete(DeleteBehavior.Restrict);
        foreach (var type in new[] { typeof(SalesDocument), typeof(SalesLine), typeof(SalesPaymentAllocation) })
        foreach (var property in b.Entity(type).Metadata.GetProperties().Where(p => p.ClrType == typeof(decimal)))
        {
            property.SetPrecision(28);
            property.SetScale(6);
        }
    }
}
