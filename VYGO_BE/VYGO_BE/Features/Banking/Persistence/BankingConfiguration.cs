using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Banking.Persistence;

public static class BankingConfiguration
{
    public static void ConfigureBanking(this ModelBuilder b)
    {
        b.Entity<BankCompany>(e =>
        {
            e.HasIndex(x => x.IsPlatform).IsUnique().HasFilter("[IsPlatform] = 1");
            e.HasKey(x => x.SellerId);
            e.Property(x => x.CompanyXid).HasMaxLength(100);
            e.HasIndex(x => x.CompanyXid).IsUnique();
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.SellerId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SellerBankAccount>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.BankAccountXid).IsUnique();
            e.HasIndex(x => x.SellerId).IsUnique().HasFilter("[IsDefault] = 1");
            e.Property(x => x.CompanyXid).HasMaxLength(100);
            e.Property(x => x.BankAccountXid).HasMaxLength(100);
            e.Property(x => x.BankBin).HasMaxLength(20);
            e.Property(x => x.BankName).HasMaxLength(100);
            e.Property(x => x.AccountNumber).HasMaxLength(100);
            e.Property(x => x.AccountHolder).HasMaxLength(200);
            e.Property(x => x.Status).HasMaxLength(30);
            e.HasOne<BankCompany>().WithMany().HasForeignKey(x => x.SellerId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<BankLinkSession>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.ProviderReference).HasMaxLength(100);
            e.HasIndex(x => x.ProviderReference).IsUnique();
            e.Property(x => x.Purpose).HasMaxLength(40);
            e.Property(x => x.Status).HasMaxLength(30);
            e.Property(x => x.BankAccountXid).HasMaxLength(100);
            e.HasOne<BankCompany>().WithMany().HasForeignKey(x => x.SellerId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<BankPaymentRequest>(e =>
        {
            e.Property(x => x.Purpose).HasMaxLength(20);
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.PaymentCode).IsUnique();
            e.HasIndex(x => new
            {
                x.OrderId,
                x.ScheduleRevision,
                x.InstallmentKey,
            });
            e.Property(x => x.PaymentCode).HasMaxLength(40);
            e.Property(x => x.InstallmentKey).HasMaxLength(100);
            e.Property(x => x.TransferMemo).HasMaxLength(200);
            e.HasIndex(x => new { x.BankAccountXid, x.CreatedAt });
            e.Property(x => x.BankAccountXid).HasMaxLength(100);
            e.Property(x => x.AccountNumber).HasMaxLength(100);
            e.Property(x => x.AccountHolder).HasMaxLength(200);
            e.Property(x => x.BankBin).HasMaxLength(20);
            e.Property(x => x.BankName).HasMaxLength(100);
            e.Property(x => x.Status).HasMaxLength(30);
            e.Property(x => x.ExpectedAmount).HasPrecision(19, 0);
            e.Property(x => x.PaidAmount).HasPrecision(19, 0);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SellerBankAccount>()
                .WithMany()
                .HasForeignKey(x => x.BankAccountId)
                .OnDelete(DeleteBehavior.Restrict);
            e.ToTable(t =>
                t.HasCheckConstraint(
                    "CK_BankPaymentRequest_Amounts",
                    "[ExpectedAmount] > 0 AND [PaidAmount] >= 0 AND [PaidAmount] <= [ExpectedAmount]"
                )
            );
        });
        b.Entity<BankWebhookInbox>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.DedupKey).HasMaxLength(200);
            e.HasIndex(x => x.DedupKey).IsUnique();
            e.Property(x => x.EventType).HasMaxLength(40);
            e.Property(x => x.Status).HasMaxLength(30);
            e.Property(x => x.ErrorCode).HasMaxLength(100);
            e.HasIndex(x => new { x.Status, x.NextAttemptAt });
        });
        b.Entity<BankTransaction>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Provider).HasMaxLength(30);
            e.Property(x => x.TransactionId).HasMaxLength(100);
            e.HasIndex(x => new { x.Provider, x.TransactionId }).IsUnique();
            e.HasIndex(x => new { x.Status, x.CreatedAt });
            e.Property(x => x.BankAccountXid).HasMaxLength(100);
            e.Property(x => x.AccountNumber).HasMaxLength(100);
            e.Property(x => x.Direction).HasMaxLength(10);
            e.Property(x => x.Status).HasMaxLength(30);
            e.Property(x => x.ReviewReason).HasMaxLength(100);
            e.Property(x => x.Amount).HasPrecision(19, 0);
            e.Property(x => x.AllocatedAmount).HasPrecision(19, 0);
            e.HasOne<BankWebhookInbox>().WithMany().HasForeignKey(x => x.InboxId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<BankPaymentRequest>()
                .WithMany()
                .HasForeignKey(x => x.PaymentRequestId)
                .OnDelete(DeleteBehavior.Restrict);
            e.ToTable(t =>
                t.HasCheckConstraint(
                    "CK_BankTransaction_Amounts",
                    "[Amount] >= 0 AND [AllocatedAmount] >= 0 AND [AllocatedAmount] <= [Amount]"
                )
            );
        });
        b.Entity<BankPaymentAllocation>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.BankTransactionId).IsUnique();
            e.HasIndex(x => x.SalesPaymentId).IsUnique();
            e.Property(x => x.Amount).HasPrecision(19, 0);
            e.HasOne<BankPaymentRequest>()
                .WithMany()
                .HasForeignKey(x => x.PaymentRequestId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<BankTransaction>()
                .WithMany()
                .HasForeignKey(x => x.BankTransactionId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SalesDocument>().WithMany().HasForeignKey(x => x.SalesPaymentId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<BankOutboxMessage>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.PublishedAt);
            e.Property(x => x.Purpose).HasMaxLength(20);
        });
        b.Entity<CommissionBankAllocation>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.BankTransactionId).IsUnique();
            e.HasIndex(x => x.CommissionPaymentId).IsUnique();
            e.HasIndex(x => x.CommissionReceiptId).IsUnique();
            e.Property(x => x.Amount).HasPrecision(19, 0);
            e.HasOne<BankPaymentRequest>()
                .WithMany()
                .HasForeignKey(x => x.PaymentRequestId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<BankTransaction>()
                .WithMany()
                .HasForeignKey(x => x.BankTransactionId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<CommissionPayment>()
                .WithMany()
                .HasForeignKey(x => x.CommissionPaymentId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<MarketplaceCommissionReceipt>()
                .WithMany()
                .HasForeignKey(x => x.CommissionReceiptId)
                .OnDelete(DeleteBehavior.Restrict);
            e.ToTable(t => t.HasCheckConstraint("CK_CommissionBankAllocation_Amount", "[Amount] > 0"));
        });
        b.Entity<BankAuditEvent>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Action).HasMaxLength(100);
            e.HasIndex(x => new { x.ResourceId, x.CreatedAt });
        });
    }
}
