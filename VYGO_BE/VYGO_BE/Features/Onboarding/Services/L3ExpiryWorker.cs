using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VYGO.Api.Features.Onboarding.Contracts;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed class L3ExpiryWorker(IServiceScopeFactory scopes, IConfiguration config, ILogger<L3ExpiryWorker> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Opt-in after migration. Reads still enforce validity with the worker off.
        if (!config.GetValue("L3:ExpiryWorkerEnabled", false))
            return;
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(10));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                using var scope = scopes.CreateScope();
                await scope.ServiceProvider.GetRequiredService<IOnboardingService>().ExpireAsync(stoppingToken);
                await scope.ServiceProvider.GetRequiredService<L3Service>().SendRenewalRemindersAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogWarning("Verification expiry unavailable ({ErrorType}).", ex.GetType().Name);
            }
        }
    }
}
