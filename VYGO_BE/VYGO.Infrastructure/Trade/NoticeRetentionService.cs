using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VYGO.Domain.Trade;
using VYGO.Infrastructure.Persistence;

namespace VYGO.Infrastructure.Trade;

// Runs independently of visits; expired notices are also excluded immediately by the read API.
public sealed class NoticeRetentionService(IServiceScopeFactory scopes, ILogger<NoticeRetentionService> logger) : BackgroundService
{
    public static Task<int> PurgeAsync(VygoDbContext db, DateTimeOffset now, CancellationToken ct) =>
        db.Set<MarketplaceNotice>().Where(x => x.CreatedAt <= now.AddDays(-30)).ExecuteDeleteAsync(ct);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        do {
            try {
                using var scope = scopes.CreateScope();
                await PurgeAsync(scope.ServiceProvider.GetRequiredService<VygoDbContext>(), DateTimeOffset.UtcNow, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception e) { logger.LogError(e, "Could not remove expired marketplace notifications"); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
