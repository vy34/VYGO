using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Services;

public sealed class PaymentScheduleReminderWorker(
    IServiceScopeFactory scopes,
    IConfiguration configuration,
    ILogger<PaymentScheduleReminderWorker> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("PaymentPolicy:Enabled", true))
            return;
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(15));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                var service = (SalesService)scope.ServiceProvider.GetRequiredService<ISalesService>();
                await service.SendPaymentRemindersAsync(DateTimeOffset.UtcNow, stoppingToken);
                await service.DeliverPaymentReminderEmailsAsync(
                    DateTimeOffset.UtcNow,
                    scope.ServiceProvider.GetRequiredService<IPaymentReminderSender>(),
                    scope.ServiceProvider.GetRequiredService<IConfiguration>(),
                    logger,
                    stoppingToken
                );
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception e)
            {
                logger.LogError(e, "Could not send payment schedule reminders");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
