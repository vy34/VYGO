namespace VYGO.Api.Features.Trade.Services;

public sealed class CommissionCollectionWorker(
    IServiceScopeFactory scopes,
    IConfiguration configuration,
    ILogger<CommissionCollectionWorker> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("CommissionCollection:Enabled", true))
            return;
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(15));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                await scope
                    .ServiceProvider.GetRequiredService<CommissionCollectionService>()
                    .SendRemindersAsync(
                        scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
                        stoppingToken
                    );
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception e)
            {
                logger.LogError(e, "Could not process commission reminders");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
