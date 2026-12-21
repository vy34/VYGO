using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Services;
using VYGO.Api.Features.SystemHealth.Services;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Shared;

public static class DependencyInjection
{
    public static IServiceCollection AddBackendServices(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment? environment = null
    )
    {
        var connectionString = configuration.GetConnectionString("ConnectionString");
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException(
                "Configure ConnectionStrings:ConnectionString in appsettings, user-secrets or environment variables."
            );

        services.AddDbContext<VygoDbContext>(options => options.UseSqlServer(connectionString));
        services.AddScoped<VYGO.Api.Features.Trade.Services.SalesService>();
        services.AddScoped<VYGO.Api.Features.Calendar.CalendarService>();
        services.AddHostedService<VYGO.Api.Features.Calendar.CalendarReminderWorker>();
        services.AddScoped<VYGO.Api.Features.Banking.Services.BankAccountService>();
        services.AddScoped<VYGO.Api.Features.Banking.Services.BankWebhookService>();
        services.AddScoped<VYGO.Api.Features.Banking.Services.BankReviewService>();
        services.AddSingleton(new VYGO.Api.Features.Banking.Services.SePayWebhookSettings(configuration));
        services.AddHttpClient<VYGO.Api.Features.Banking.Services.SePayWebhookClient>(client =>
        {
            client.BaseAddress = new Uri("https://userapi.sepay.vn/v2/");
            client.Timeout = TimeSpan.FromSeconds(10);
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        services
            .AddHttpClient<
                VYGO.Api.Features.Banking.Contracts.IBankHubClient,
                VYGO.Api.Features.Banking.Services.SePayBankHubClient
            >(client =>
            {
                client.BaseAddress = new Uri(
                    (configuration["BankHub:BaseUrl"] ?? "https://bankhub-api.sepay.vn/v1/").TrimEnd('/') + "/"
                );
                client.Timeout = TimeSpan.FromSeconds(15);
            })
            .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        services.AddHostedService<VYGO.Api.Features.Banking.Services.BankHubWorker>();
        VYGO.Api.Features.Banking.Services.BankHubConfiguration.Validate(configuration, environment);
        services.AddScoped<ISupplierService, SupplierService>();
        services.AddScoped<VYGO.Api.Features.Workspace.Services.AdminBusinessService>();
        services.AddScoped<VYGO.Api.Features.Trade.Services.PurchaseRecommendations>();
        services.AddScoped<VYGO.Api.Features.Workspace.Services.SellerCustomerInsightsService>();
        services.AddSingleton<Microsoft.Extensions.Caching.Memory.IMemoryCache>(
            _ => new Microsoft.Extensions.Caching.Memory.MemoryCache(
                new Microsoft.Extensions.Caching.Memory.MemoryCacheOptions { SizeLimit = 500 }
            )
        );
        services.AddScoped<SupplierTranslationService>();
        services.AddScoped<ISupplierTranslationService>(provider =>
            provider.GetRequiredService<SupplierTranslationService>()
        );
        services.AddSingleton<VYGO.Api.Features.Assistant.Services.ContentTranslationSignal>();
        services.AddHostedService<VYGO.Api.Features.Assistant.Services.ContentTranslationWorker>();
        // Assistant:Provider chooses the language model: Ollama (default, local Qwen2.5), Grok or Anthropic.
        services.AddSingleton<VYGO.Api.Features.Assistant.Services.ClaudeJsonClient>();
        services.AddHttpClient(
            VYGO.Api.Features.Assistant.Services.OllamaJsonClient.HttpClientName,
            client =>
                client.Timeout = TimeSpan.FromSeconds(
                    Math.Clamp(configuration.GetValue("Assistant:Ollama:TimeoutSeconds", 180), 10, 600)
                )
        );
        services.AddSingleton<VYGO.Api.Features.Assistant.Services.OllamaJsonClient>();
        services.AddHttpClient(
            VYGO.Api.Features.Assistant.Services.GrokJsonClient.HttpClientName,
            client =>
                client.Timeout = TimeSpan.FromSeconds(
                    Math.Clamp(configuration.GetValue("Assistant:Grok:TimeoutSeconds", 90), 10, 600)
                )
        );
        services.AddSingleton<VYGO.Api.Features.Assistant.Services.GrokJsonClient>();
        services.AddSingleton<VYGO.Api.Features.Assistant.Contracts.ILanguageModelClient>(
            VYGO.Api.Features.Assistant.Services.AssistantProviderSelector.Select
        );
        // Order matters for TranslationProvider=Auto: the free local OPUS-MT service is preferred over Google.
        services.AddHttpClient<VYGO.Api.Features.Assistant.Services.OpusMtTranslator>(client =>
            client.Timeout = TimeSpan.FromSeconds(60)
        );
        services.AddHttpClient<VYGO.Api.Features.Assistant.Services.GoogleTextTranslator>(client =>
            client.Timeout = TimeSpan.FromSeconds(15)
        );
        services.AddTransient<VYGO.Api.Features.Assistant.Contracts.IMachineTranslator>(provider =>
            provider.GetRequiredService<VYGO.Api.Features.Assistant.Services.OpusMtTranslator>()
        );
        services.AddTransient<VYGO.Api.Features.Assistant.Contracts.IMachineTranslator>(provider =>
            provider.GetRequiredService<VYGO.Api.Features.Assistant.Services.GoogleTextTranslator>()
        );
        services.AddScoped<
            VYGO.Api.Features.Assistant.Contracts.IChatTranslationService,
            VYGO.Api.Features.Assistant.Services.ChatTranslationService
        >();
        services.AddScoped<
            VYGO.Api.Features.Assistant.Contracts.IQuotationAssistantService,
            VYGO.Api.Features.Assistant.Services.QuotationAssistantService
        >();
        services.AddScoped<
            VYGO.Api.Features.Trade.Contracts.ITradeService,
            VYGO.Api.Features.Trade.Services.TradeService
        >();
        services.AddScoped<
            VYGO.Api.Features.Trade.Contracts.ISalesService,
            VYGO.Api.Features.Trade.Services.SalesService
        >();
        services.AddScoped<
            VYGO.Api.Features.Trade.Contracts.ISupplierChatService,
            VYGO.Api.Features.Trade.Services.SupplierChatService
        >();
        services.AddScoped<
            VYGO.Api.Features.Trade.Contracts.IMarketplaceService,
            VYGO.Api.Features.Trade.Services.SalesService
        >();
        services.AddScoped<
            VYGO.Api.Features.Trade.Contracts.IMarketplaceOperations,
            VYGO.Api.Features.Trade.Services.SalesService
        >();
        services.AddHostedService<VYGO.Api.Features.Trade.Services.NoticeRetentionService>();
        services.AddHostedService<VYGO.Api.Features.Trade.Services.MobileNoticePushWorker>();
        services.AddHostedService<VYGO.Api.Features.Trade.Services.PaymentScheduleReminderWorker>();
        services.AddScoped<VYGO.Api.Features.Trade.Services.TradeDeadlineReminders>();
        services.AddScoped<VYGO.Api.Features.Trade.Services.ScheduledReminderService>();
        services.AddHostedService<VYGO.Api.Features.Trade.Services.ScheduledReminderWorker>();
        services.AddHttpClient<
            VYGO.Api.Features.Trade.Contracts.IScheduledReminderSender,
            VYGO.Api.Features.Trade.Services.ScheduledReminderSender
        >(client => client.Timeout = TimeSpan.FromSeconds(15));
        services.AddHttpClient<
            VYGO.Api.Features.Trade.Contracts.IPaymentReminderSender,
            VYGO.Api.Features.Trade.Services.PaymentReminderSender
        >(client => client.Timeout = TimeSpan.FromSeconds(15));
        services.AddScoped<VYGO.Api.Features.Trade.Services.CommissionCollectionService>();
        services.AddHttpClient<
            VYGO.Api.Features.Trade.Contracts.ICommissionReminderSender,
            VYGO.Api.Features.Trade.Services.CommissionReminderSender
        >(client => client.Timeout = TimeSpan.FromSeconds(15));
        services.AddHostedService<VYGO.Api.Features.Trade.Services.CommissionCollectionWorker>();
        services.AddScoped<VYGO.Api.Features.Catalog.Services.ProductDigestService>();
        services.AddSingleton<VYGO.Api.Features.Catalog.Services.ProductDigestSignal>();
        services.AddScoped<VYGO.Api.Features.Catalog.Services.ProductEmailRecipientService>();
        services.AddHttpClient<
            VYGO.Api.Features.Catalog.Contracts.IProductEmailVerificationSender,
            VYGO.Api.Features.Catalog.Services.ProductEmailVerificationSender
        >(client => client.Timeout = TimeSpan.FromSeconds(15));
        services.AddHttpClient<
            VYGO.Api.Features.Catalog.Contracts.IProductDigestSender,
            VYGO.Api.Features.Catalog.Services.ResendProductDigestSender
        >(client => client.Timeout = TimeSpan.FromSeconds(20));
        services.AddHostedService<VYGO.Api.Features.Catalog.Services.ProductDigestWorker>();
        services.AddScoped<
            VYGO.Api.Features.Catalog.Contracts.ICatalogService,
            VYGO.Api.Features.Catalog.Services.CatalogService
        >();
        services.AddScoped<
            VYGO.Api.Features.Catalog.Contracts.IMarketTrendService,
            VYGO.Api.Features.Catalog.Services.MarketTrendService
        >();
        services.AddScoped<
            VYGO.Api.Features.Catalog.Contracts.IProductExperienceService,
            VYGO.Api.Features.Catalog.Services.ProductExperienceService
        >();
        services.AddScoped<
            VYGO.Api.Features.Catalog.Contracts.ICatalogImageProcessor,
            VYGO.Api.Features.Catalog.Services.CatalogImageProcessor
        >();
        services.AddScoped<
            VYGO.Api.Features.Onboarding.Contracts.IOnboardingService,
            VYGO.Api.Features.Onboarding.Services.OnboardingService
        >();
        services.AddScoped<VYGO.Api.Features.Onboarding.Services.L3Service>();
        services.AddScoped<VYGO.Api.Features.Onboarding.Services.L3SecurityService>();
        services.AddSingleton<VYGO.Api.Features.Onboarding.Contracts.IL3EvidenceStore>(provider =>
            configuration["L3:StorageProvider"] == "AzureBlob"
                ? new VYGO.Api.Features.Onboarding.Services.AzureL3EvidenceStore(configuration)
                : new VYGO.Api.Features.Onboarding.Services.LocalL3EvidenceStore(configuration)
        );
        services.AddSingleton<
            VYGO.Api.Features.Onboarding.Contracts.IL3EvidenceScanner,
            VYGO.Api.Features.Onboarding.Services.ClamAvL3Scanner
        >();
        services.AddHostedService<VYGO.Api.Features.Onboarding.Services.L3ExpiryWorker>();
        services.AddScoped<VYGO.Api.Features.Onboarding.Services.LocalDocumentOcr>();
        services.AddScoped<VYGO.Api.Features.Onboarding.Contracts.IDocumentOcr>(provider =>
            provider.GetRequiredService<VYGO.Api.Features.Onboarding.Services.LocalDocumentOcr>()
        );
        services.AddHttpClient<
            VYGO.Api.Features.Onboarding.Contracts.IBusinessDocumentAi,
            VYGO.Api.Features.Onboarding.Services.GroqBusinessDocumentOcr
        >();
        services.AddScoped<
            VYGO.Api.Features.Onboarding.Contracts.IBusinessRegistryLookup,
            VYGO.Api.Features.Onboarding.Services.NationalBusinessRegistryLookup
        >();
        services.AddScoped<
            VYGO.Api.Features.Onboarding.Contracts.IBusinessDocumentVerifier,
            VYGO.Api.Features.Onboarding.Services.BusinessDocumentVerifier
        >();
        services.AddScoped<
            VYGO.Api.Features.Onboarding.Contracts.ICertificateVerificationService,
            VYGO.Api.Features.Onboarding.Services.CertificateVerificationService
        >();
        services.AddScoped<
            VYGO.Api.Features.Onboarding.Contracts.IVerificationSourceService,
            VYGO.Api.Features.Onboarding.Services.VerificationSourceService
        >();
        services.AddDataProtection();
        services
            .AddIdentityCore<ApplicationUser>(options =>
            {
                options.User.RequireUniqueEmail = true;
                options.Password.RequiredLength = 10;
                options.Lockout.MaxFailedAccessAttempts = 5;
                options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
            })
            .AddRoles<IdentityRole<Guid>>()
            .AddEntityFrameworkStores<VygoDbContext>()
            .AddDefaultTokenProviders();
        services
            .AddHealthChecks()
            .AddCheck<SqlServerHealthCheck>("sql-server", tags: ["ready"], timeout: TimeSpan.FromSeconds(5));
        return services;
    }
}
