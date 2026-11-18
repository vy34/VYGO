using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using VYGO.Infrastructure.Identity;
using VYGO.Domain.Identity;
using RoleNames = VYGO.Domain.Identity.UserRoles;
using VYGO.Domain.Suppliers;

namespace VYGO.Infrastructure.Persistence;

public sealed class VygoDbContext(DbContextOptions<VygoDbContext> options)
    : IdentityDbContext<ApplicationUser, IdentityRole<Guid>, Guid>(options)
{
    public DbSet<AuthSession> AuthSessions => Set<AuthSession>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<SellerProfile> SellerProfiles => Set<SellerProfile>();
    public DbSet<VYGO.Domain.Catalog.Product> Products => Set<VYGO.Domain.Catalog.Product>();
    public DbSet<VYGO.Domain.Catalog.ProductAsset> ProductAssets => Set<VYGO.Domain.Catalog.ProductAsset>();
    public DbSet<VYGO.Domain.Catalog.ProductReview> ProductReviews => Set<VYGO.Domain.Catalog.ProductReview>();
    public DbSet<VYGO.Domain.Catalog.ProductImage> ProductImages => Set<VYGO.Domain.Catalog.ProductImage>();
    public DbSet<VYGO.Domain.Catalog.ProductMarket> ProductMarkets => Set<VYGO.Domain.Catalog.ProductMarket>();
    public DbSet<VYGO.Domain.Onboarding.OnboardingRecord> OnboardingRecords => Set<VYGO.Domain.Onboarding.OnboardingRecord>();
    public DbSet<VYGO.Domain.Onboarding.PrivateAttachment> PrivateAttachments => Set<VYGO.Domain.Onboarding.PrivateAttachment>();
    public DbSet<VYGO.Domain.Onboarding.VerificationCase> VerificationCases => Set<VYGO.Domain.Onboarding.VerificationCase>();
    public DbSet<VYGO.Domain.Onboarding.VerificationDecision> VerificationDecisions => Set<VYGO.Domain.Onboarding.VerificationDecision>();
    public DbSet<VYGO.Domain.Onboarding.VerificationSource> VerificationSources => Set<VYGO.Domain.Onboarding.VerificationSource>();
    public DbSet<SupplierCategory> SupplierCategories => Set<SupplierCategory>();
    public DbSet<SupplierMarket> SupplierMarkets => Set<SupplierMarket>();
    public DbSet<VYGO.Domain.Trade.MemberAccount> MemberAccounts => Set<VYGO.Domain.Trade.MemberAccount>();
    public DbSet<VYGO.Domain.Trade.MembershipEvent> MembershipEvents => Set<VYGO.Domain.Trade.MembershipEvent>();
    public DbSet<VYGO.Domain.Trade.Rfq> Rfqs => Set<VYGO.Domain.Trade.Rfq>();
    public DbSet<VYGO.Domain.Trade.RfqEvent> RfqEvents => Set<VYGO.Domain.Trade.RfqEvent>();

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
        builder.ConfigureSupplierChat();
        builder.Entity<IdentityRole<Guid>>().HasData(
            new IdentityRole<Guid> { Id = Guid.Parse("00000000-0000-0000-0000-000000000001"), Name = RoleNames.Buyer, NormalizedName = "BUYER", ConcurrencyStamp = "vygo-buyer-v1" },
            new IdentityRole<Guid> { Id = Guid.Parse("00000000-0000-0000-0000-000000000002"), Name = RoleNames.Seller, NormalizedName = "SELLER", ConcurrencyStamp = "vygo-seller-v1" },
            new IdentityRole<Guid> { Id = Guid.Parse("00000000-0000-0000-0000-000000000003"), Name = RoleNames.Admin, NormalizedName = "ADMIN", ConcurrencyStamp = "vygo-admin-v1" });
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
