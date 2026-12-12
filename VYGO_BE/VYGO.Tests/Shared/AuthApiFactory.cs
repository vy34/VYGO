using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed class AuthApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public string DatabaseName { get; } = $"VYGO_AuthTests_{Guid.NewGuid():N}";
    public TestAccountEmailSender AccountEmails { get; } = new();
    public TestProductEmailVerificationSender NewsletterEmails { get; } = new();
    private string DocumentsPath => Path.Combine(Path.GetTempPath(), "VYGO-test-documents", DatabaseName);
    private readonly string connectionString;

    public AuthApiFactory()
    {
        var source = Environment.GetEnvironmentVariable("VYGO_TEST_CONNECTION");
        if (string.IsNullOrWhiteSpace(source))
        {
            var directory = new DirectoryInfo(AppContext.BaseDirectory);
            while (
                directory is not null
                && !File.Exists(Path.Combine(directory.FullName, "VYGO_BE", "VYGO_BE", "appsettings.json"))
            )
                directory = directory.Parent;
            if (directory is null)
                throw new InvalidOperationException("Set VYGO_TEST_CONNECTION to a SQL Server test connection.");
            using var settings = JsonDocument.Parse(
                File.ReadAllText(Path.Combine(directory.FullName, "VYGO_BE", "VYGO_BE", "appsettings.json"))
            );
            source = settings.RootElement.GetProperty("ConnectionStrings").GetProperty("ConnectionString").GetString();
        }
        connectionString = new SqlConnectionStringBuilder(source)
        {
            InitialCatalog = DatabaseName,
            ConnectTimeout = 3,
        }.ConnectionString;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureLogging(logging => logging.ClearProviders().AddConsole());
        builder.ConfigureAppConfiguration(
            (_, config) =>
                config.AddInMemoryCollection(
                    new Dictionary<string, string?>
                    {
                        ["ConnectionStrings:ConnectionString"] = connectionString,
                        ["Jwt:SigningKey"] = "integration-test-signing-key-not-for-production-1234567890",
                        ["Auth:RateLimitPermitLimit"] = "1000",
                        ["CommissionCollection:Enabled"] = "false",
                        ["PaymentPolicy:Enabled"] = "false"
                        // Local Bank Hub secrets must never start real provider polling in tests.
                        ,
                        ["BankHub:Enabled"] = "false",
                        ["ReminderEmail:Enabled"] = "false",
                        ["ProductEmail:Enabled"] = "false",
                        // Background pre-translation is exercised explicitly via ContentTranslationWorker.RunOnceAsync.
                        ["Assistant:PretranslateContent"] = "false",
                        ["Documents:StoragePath"] = DocumentsPath,
                    }
                )
        );
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<VygoDbContext>>();
            services.RemoveAll<VygoDbContext>();
            services.AddDbContext<VygoDbContext>(options => options.UseSqlServer(connectionString));
            services.RemoveAll<IAccountEmailSender>();
            services.AddSingleton<IAccountEmailSender>(AccountEmails);
            services.RemoveAll<VYGO.Api.Features.Catalog.Contracts.IProductEmailVerificationSender>();
            services.AddSingleton<VYGO.Api.Features.Catalog.Contracts.IProductEmailVerificationSender>(
                NewsletterEmails
            );
        });
    }

    public async Task InitializeAsync()
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(DatabaseName, db.Database.GetDbConnection().Database);
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                await db.Database.MigrateAsync();
                break;
            }
            catch (SqlException) when (attempt < 29)
            {
                await Task.Delay(1000);
            }
        }
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        using (var scope = Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            if (
                !DatabaseName.StartsWith("VYGO_AuthTests_", StringComparison.Ordinal)
                || db.Database.GetDbConnection().Database != DatabaseName
            )
                throw new InvalidOperationException("Refusing to delete a database outside this test fixture.");
            await db.Database.EnsureDeletedAsync();
        }
        await base.DisposeAsync();
        var documents = Path.GetFullPath(DocumentsPath);
        if (
            Path.GetFileName(documents) == DatabaseName
            && Path.GetDirectoryName(documents)
                == Path.GetFullPath(Path.Combine(Path.GetTempPath(), "VYGO-test-documents"))
            && Directory.Exists(documents)
        )
            Directory.Delete(documents, recursive: true);
    }

    public HttpClient NewClient(bool cookies = true) =>
        CreateClient(
            new WebApplicationFactoryClientOptions
            {
                BaseAddress = new Uri("http://localhost"),
                AllowAutoRedirect = false,
                HandleCookies = cookies,
            }
        );
}

public sealed class TestAccountEmailSender : IAccountEmailSender
{
    public System.Collections.Concurrent.ConcurrentDictionary<
        (string Email, bool Verification),
        string
    > Tokens { get; } = new();

    public Task SendAsync(string email, string token, bool verification, CancellationToken ct)
    {
        Tokens[(email, verification)] = token;
        return Task.CompletedTask;
    }
}

public sealed class TestProductEmailVerificationSender
    : VYGO.Api.Features.Catalog.Contracts.IProductEmailVerificationSender
{
    public System.Collections.Concurrent.ConcurrentDictionary<string, string> Codes { get; } = new();
    public bool Fail { get; set; }

    public Task SendAsync(Guid requestId, string email, string code, string locale, CancellationToken ct)
    {
        if (Fail)
            throw new VYGO.Api.Features.Catalog.Contracts.ProductEmailRecipientException(
                "EMAIL_DELIVERY_UNAVAILABLE",
                503
            );
        Codes[email] = code;
        return Task.CompletedTask;
    }
}
