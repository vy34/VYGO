using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Infrastructure.Health;
using VYGO.Infrastructure.Identity;
using VYGO.Infrastructure.Persistence;
using VYGO.Application.Suppliers;
using VYGO.Infrastructure.Suppliers;

namespace VYGO.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("ConnectionString");
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException(
                "Configure ConnectionStrings:ConnectionString in appsettings, user-secrets or environment variables.");

        services.AddDbContext<VygoDbContext>(options => options.UseSqlServer(connectionString));
        services.AddScoped<ISupplierService, SupplierService>();
        services.AddSingleton<Microsoft.Extensions.Caching.Memory.IMemoryCache>(_ => new Microsoft.Extensions.Caching.Memory.MemoryCache(new Microsoft.Extensions.Caching.Memory.MemoryCacheOptions { SizeLimit = 500 }));
        services.AddHttpClient<ISupplierTranslationService, GoogleSupplierTranslationService>(client => client.Timeout = TimeSpan.FromSeconds(20));
        services.AddScoped<VYGO.Application.Trade.ITradeService, VYGO.Infrastructure.Trade.TradeService>();
        services.AddScoped<VYGO.Application.Trade.ISalesService, VYGO.Infrastructure.Trade.SalesService>();
        services.AddScoped<VYGO.Application.Trade.ISupplierChatService, VYGO.Infrastructure.Trade.SupplierChatService>();
        services.AddScoped<VYGO.Application.Trade.IMarketplaceService, VYGO.Infrastructure.Trade.SalesService>();
        services.AddScoped<VYGO.Application.Trade.IMarketplaceOperations, VYGO.Infrastructure.Trade.SalesService>();
        services.AddHostedService<VYGO.Infrastructure.Trade.NoticeRetentionService>();
        services.AddScoped<VYGO.Infrastructure.Catalog.ProductDigestService>();
        services.AddHttpClient<VYGO.Infrastructure.Catalog.IProductDigestSender, VYGO.Infrastructure.Catalog.ResendProductDigestSender>(client => client.Timeout = TimeSpan.FromSeconds(20));
        services.AddHostedService<VYGO.Infrastructure.Catalog.ProductDigestWorker>();
        services.AddScoped<VYGO.Application.Catalog.ICatalogService, VYGO.Infrastructure.Catalog.CatalogService>();
        services.AddScoped<VYGO.Application.Catalog.IProductExperienceService, VYGO.Infrastructure.Catalog.ProductExperienceService>();
        services.AddScoped<VYGO.Application.Catalog.ICatalogImageProcessor, VYGO.Infrastructure.Catalog.CatalogImageProcessor>();
        services.AddScoped<VYGO.Application.Onboarding.IOnboardingService, VYGO.Infrastructure.Onboarding.OnboardingService>();
        services.AddScoped<VYGO.Infrastructure.Onboarding.L3Service>();
        services.AddScoped<VYGO.Infrastructure.Onboarding.L3SecurityService>();
        services.AddSingleton<VYGO.Application.Onboarding.IL3EvidenceStore>(provider =>
            configuration["L3:StorageProvider"] == "AzureBlob"
                ? new VYGO.Infrastructure.Onboarding.AzureL3EvidenceStore(configuration)
                : new VYGO.Infrastructure.Onboarding.LocalL3EvidenceStore(configuration));
        services.AddSingleton<VYGO.Application.Onboarding.IL3EvidenceScanner, VYGO.Infrastructure.Onboarding.ClamAvL3Scanner>();
        services.AddHostedService<VYGO.Infrastructure.Onboarding.L3ExpiryWorker>();
        services.AddScoped<VYGO.Application.Onboarding.IDocumentOcr, VYGO.Infrastructure.Onboarding.LocalDocumentOcr>();
        services.AddScoped<VYGO.Application.Onboarding.IBusinessRegistryLookup, VYGO.Infrastructure.Onboarding.NationalBusinessRegistryLookup>();
        services.AddScoped<VYGO.Application.Onboarding.IBusinessDocumentVerifier, VYGO.Infrastructure.Onboarding.BusinessDocumentVerifier>();
        services.AddScoped<VYGO.Application.Onboarding.ICertificateVerificationService, VYGO.Infrastructure.Onboarding.CertificateVerificationService>();
        services.AddScoped<VYGO.Application.Onboarding.IVerificationSourceService, VYGO.Infrastructure.Onboarding.VerificationSourceService>();
        services.AddDataProtection();
        services.AddIdentityCore<ApplicationUser>(options =>
        {
            options.User.RequireUniqueEmail = true;
            options.Password.RequiredLength = 10;
            options.Lockout.MaxFailedAccessAttempts = 5;
            options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
        })
            .AddRoles<IdentityRole<Guid>>()
            .AddEntityFrameworkStores<VygoDbContext>()
            .AddDefaultTokenProviders();
        services.AddHealthChecks().AddCheck<SqlServerHealthCheck>(
            "sql-server", tags: ["ready"], timeout: TimeSpan.FromSeconds(5));
        return services;
    }
}
