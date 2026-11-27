using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Persistence;

internal static class EInvoiceConfiguration
{
    internal static void ConfigureEInvoices(this ModelBuilder b)
    {
        b.Entity<EInvoiceProfile>(e =>
        {
            e.HasKey(x => x.OrganizationId);
            e.Property(x => x.LegalName).HasMaxLength(200);
            e.Property(x => x.TaxCode).HasMaxLength(20);
            e.Property(x => x.Address).HasMaxLength(500);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(x => x.OrganizationId)
                .OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<EInvoiceDraft>(e =>
        {
            e.HasKey(x => x.DocumentId);
            e.Property(x => x.SourceVersion).HasMaxLength(40);
            e.Property(x => x.ProfileVersion).HasMaxLength(40);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UpdatedBy).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
