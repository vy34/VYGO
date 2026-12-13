using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Calendar;
using VYGO.Api.Features.Catalog.Persistence;
using VYGO.Api.Features.Onboarding.Persistence;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Suppliers.Persistence;
using VYGO.Api.Features.Trade.Persistence;
using RoleNames = VYGO.Api.Features.Auth.Models.UserRoles;

namespace VYGO.Api.Shared.Persistence;

public sealed class VygoDbContext(DbContextOptions<VygoDbContext> options)
    : IdentityDbContext<ApplicationUser, IdentityRole<Guid>, Guid>(options)
{
    public DbSet<AuthSession> AuthSessions => Set<AuthSession>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<SellerProfile> SellerProfiles => Set<SellerProfile>();
    public DbSet<VYGO.Api.Features.Catalog.Models.Product> Products => Set<VYGO.Api.Features.Catalog.Models.Product>();
    public DbSet<VYGO.Api.Features.Catalog.Models.ProductAsset> ProductAssets =>
        Set<VYGO.Api.Features.Catalog.Models.ProductAsset>();
    public DbSet<VYGO.Api.Features.Catalog.Models.ProductReview> ProductReviews =>
        Set<VYGO.Api.Features.Catalog.Models.ProductReview>();
    public DbSet<VYGO.Api.Features.Catalog.Models.ProductImage> ProductImages =>
        Set<VYGO.Api.Features.Catalog.Models.ProductImage>();
    public DbSet<VYGO.Api.Features.Catalog.Models.ProductMarket> ProductMarkets =>
        Set<VYGO.Api.Features.Catalog.Models.ProductMarket>();
    public DbSet<VYGO.Api.Features.Onboarding.Models.OnboardingRecord> OnboardingRecords =>
        Set<VYGO.Api.Features.Onboarding.Models.OnboardingRecord>();
    public DbSet<VYGO.Api.Features.Onboarding.Models.PrivateAttachment> PrivateAttachments =>
        Set<VYGO.Api.Features.Onboarding.Models.PrivateAttachment>();
    public DbSet<VYGO.Api.Features.Onboarding.Models.VerificationCase> VerificationCases =>
        Set<VYGO.Api.Features.Onboarding.Models.VerificationCase>();
    public DbSet<VYGO.Api.Features.Onboarding.Models.VerificationDecision> VerificationDecisions =>
        Set<VYGO.Api.Features.Onboarding.Models.VerificationDecision>();
    public DbSet<VYGO.Api.Features.Onboarding.Models.VerificationSource> VerificationSources =>
        Set<VYGO.Api.Features.Onboarding.Models.VerificationSource>();
    public DbSet<SupplierCategory> SupplierCategories => Set<SupplierCategory>();
    public DbSet<SupplierMarket> SupplierMarkets => Set<SupplierMarket>();
    public DbSet<VYGO.Api.Features.Trade.Models.MemberAccount> MemberAccounts =>
        Set<VYGO.Api.Features.Trade.Models.MemberAccount>();
    public DbSet<VYGO.Api.Features.Trade.Models.MembershipEvent> MembershipEvents =>
        Set<VYGO.Api.Features.Trade.Models.MembershipEvent>();
    public DbSet<VYGO.Api.Features.Trade.Models.Rfq> Rfqs => Set<VYGO.Api.Features.Trade.Models.Rfq>();
    public DbSet<VYGO.Api.Features.Trade.Models.RfqEvent> RfqEvents => Set<VYGO.Api.Features.Trade.Models.RfqEvent>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.ConfigureSuppliers();
        builder.ConfigureOnboarding();
        builder.ConfigureL3();
        builder.ConfigureCatalog();
        builder.ConfigureProductDigests();
        builder.ConfigureTrade();
        builder.ConfigureSales();
        builder.ConfigureOrderPush();
        builder.ConfigureCalendar();
        VYGO.Api.Features.Banking.Persistence.BankingConfiguration.ConfigureBanking(builder);
        builder.ConfigureEInvoices();
        builder.ConfigureSupplierChat();
        VYGO.Api.Features.Assistant.Persistence.AssistantConfiguration.ConfigureAssistant(builder);
        builder.Entity<VYGO.Api.Features.Workspace.Models.BusinessModerationEvent>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.ActorName).HasMaxLength(200).IsRequired();
            e.Property(x => x.Action).HasMaxLength(20).IsRequired();
            e.Property(x => x.Reason).HasMaxLength(1000).IsRequired();
            e.HasIndex(x => new { x.BusinessUserId, x.CreatedAt });
            e.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(x => x.BusinessUserId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.Restrict);
        });
        builder
            .Entity<IdentityRole<Guid>>()
            .HasData(
                new IdentityRole<Guid>
                {
                    Id = Guid.Parse("00000000-0000-0000-0000-000000000001"),
                    Name = RoleNames.Buyer,
                    NormalizedName = "BUYER",
                    ConcurrencyStamp = "vygo-buyer-v1",
                },
                new IdentityRole<Guid>
                {
                    Id = Guid.Parse("00000000-0000-0000-0000-000000000002"),
                    Name = RoleNames.Seller,
                    NormalizedName = "SELLER",
                    ConcurrencyStamp = "vygo-seller-v1",
                },
                new IdentityRole<Guid>
                {
                    Id = Guid.Parse("00000000-0000-0000-0000-000000000003"),
                    Name = RoleNames.Admin,
                    NormalizedName = "ADMIN",
                    ConcurrencyStamp = "vygo-admin-v1",
                }
            );
        builder.Entity<AuthSession>(session =>
        {
            session.HasKey(x => x.Id);
            session.Property(x => x.SecurityStamp).HasMaxLength(256).IsRequired();
            session.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            session.HasIndex(x => new { x.UserId, x.ExpiresAt });
        });
        builder.Entity<RefreshToken>(token =>
        {
            token.HasKey(x => x.Id);
            token.Property(x => x.TokenHash).HasMaxLength(64).IsFixedLength().IsRequired();
            token.HasIndex(x => x.TokenHash).IsUnique();
            token.Property(x => x.RowVersion).IsRowVersion();
            token.HasOne(x => x.Session).WithMany().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<ApplicationUser>(user =>
        {
            user.Property(x => x.DisplayName).HasMaxLength(200).IsRequired();
            user.Property(x => x.CompanyName).HasMaxLength(200);
            user.Property(x => x.PasswordResetCodeHash).HasMaxLength(64);
            user.Property(x => x.CreatedAt).HasPrecision(3);
        });
    }
}
