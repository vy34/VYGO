using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Catalog.Services;

public sealed class ProductDigestWorker(
    IServiceScopeFactory scopes,
    ProductDigestSignal signal,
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
            logger.LogError("Product email worker disabled: configure API key, sender and HTTPS public URLs.");
            return;
        }
        while (!stoppingToken.IsCancellationRequested)
        {
            var wait = TimeSpan.FromMinutes(1);
            try
            {
                if (await RunOnceAsync(stoppingToken))
                    wait = TimeSpan.FromSeconds(1);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Product email queue processing failed.");
            }

            try
            {
                await signal.WaitAsync(wait, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
        }
    }

    private bool ValidConfiguration() =>
        !string.IsNullOrWhiteSpace(configuration["ProductEmail:ApiKey"])
        && !string.IsNullOrWhiteSpace(configuration["ProductEmail:From"])
        && new[] { "WebsiteUrl", "PublicApiUrl" }.All(key =>
            Uri.TryCreate(configuration[$"ProductEmail:{key}"], UriKind.Absolute, out var uri)
            && uri.Scheme == "https"
            && string.IsNullOrEmpty(uri.Query)
            && string.IsNullOrEmpty(uri.Fragment)
            && string.IsNullOrEmpty(uri.UserInfo)
        );

    public async Task<bool> RunOnceAsync(CancellationToken ct)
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
                return true;
            var service = scope.ServiceProvider.GetRequiredService<ProductDigestService>();
            var moreQueued = await service.BuildQueuedAsync(ct);
            var moreDue = await service.SendDueAsync(
                scope.ServiceProvider.GetRequiredService<IProductDigestSender>(),
                ct
            );
            return moreQueued || moreDue;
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
