using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Catalog.Services;

public sealed class ProductDigestWorker(
    IServiceScopeFactory scopes,
    IConfiguration configuration,
    ILogger<ProductDigestWorker> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue<bool>("ProductEmail:Enabled"))
            return;
        if (!ValidConfiguration())
        {
            logger.LogError(
                "Product email worker disabled: configure API key, sender, HTTPS public URLs and send hour (0–23)."
            );
            return;
        }
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        do
        {
            try
            {
                await RunOnceAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Product email queue processing failed; retrying next minute.");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private bool ValidConfiguration() =>
        !string.IsNullOrWhiteSpace(configuration["ProductEmail:ApiKey"])
        && !string.IsNullOrWhiteSpace(configuration["ProductEmail:From"])
        && configuration.GetValue("ProductEmail:SendHourVietnam", 9) is >= 0 and <= 23
        && new[] { "WebsiteUrl", "PublicApiUrl" }.All(key =>
            Uri.TryCreate(configuration[$"ProductEmail:{key}"], UriKind.Absolute, out var uri)
            && uri.Scheme == "https"
            && string.IsNullOrEmpty(uri.Query)
            && string.IsNullOrEmpty(uri.Fragment)
            && string.IsNullOrEmpty(uri.UserInfo)
        );

    public async Task RunOnceAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        await db.Database.OpenConnectionAsync(ct);
        var locked = false;
        try
        {
            // A database session lock serializes workers across API replicas without holding a transaction during HTTP.
            using var command = db.Database.GetDbConnection().CreateCommand();
            command.CommandText =
                "DECLARE @result int; EXEC @result = sp_getapplock @Resource = 'VYGO.ProductDigests', @LockMode = 'Exclusive', @LockOwner = 'Session', @LockTimeout = 0; SELECT @result;";
            locked = Convert.ToInt32(await command.ExecuteScalarAsync(ct)) >= 0;
            if (!locked)
                return;
            var service = scope.ServiceProvider.GetRequiredService<ProductDigestService>();
            await service.BuildDailyAsync(ct);
            await service.SendDueAsync(scope.ServiceProvider.GetRequiredService<IProductDigestSender>(), ct);
        }
        finally
        {
            if (locked)
            {
                using var release = db.Database.GetDbConnection().CreateCommand();
                release.CommandText =
                    "EXEC sp_releaseapplock @Resource = 'VYGO.ProductDigests', @LockOwner = 'Session';";
                await release.ExecuteNonQueryAsync(CancellationToken.None);
            }
            await db.Database.CloseConnectionAsync();
        }
    }
}
