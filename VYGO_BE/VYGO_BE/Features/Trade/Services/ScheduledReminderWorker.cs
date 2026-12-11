using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Services;

public sealed class ScheduledReminderWorker(
    IServiceScopeFactory scopes,
    TimeProvider clock,
    IConfiguration configuration,
    ILogger<ScheduledReminderWorker> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("ReminderEmail:Enabled", true))
            return;
        if (ScheduledReminderSender.Key(configuration) == null || ScheduledReminderSender.From(configuration) == null)
        {
            logger.LogWarning("Scheduled reminder emails need a configured sender and API key.");
            return;
        }

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), clock);
        var nextScan = DateTimeOffset.MinValue;
        do
        {
            var now = clock.GetUtcNow();
            if (now >= nextScan)
            {
                nextScan = now.AddMinutes(5);
                await RunAsync(
                    (services, ct) =>
                        services.GetRequiredService<ScheduledReminderService>().QueueTradeDeadlinesAsync(now, ct),
                    stoppingToken
                );
            }
            await RunAsync(
                (services, ct) =>
                    services
                        .GetRequiredService<ScheduledReminderService>()
                        .DeliverDueAsync(services.GetRequiredService<IScheduledReminderSender>(), ct),
                stoppingToken
            );
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task RunAsync(Func<IServiceProvider, CancellationToken, Task> action, CancellationToken ct)
    {
        try
        {
            using var scope = scopes.CreateScope();
            await action(scope.ServiceProvider, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
        catch (Exception error)
        {
            logger.LogError(error, "Could not process scheduled reminders.");
        }
    }
}
