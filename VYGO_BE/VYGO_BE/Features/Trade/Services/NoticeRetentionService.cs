using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

// Runs independently of visits; expired notices are also excluded immediately by the read API.
public sealed class NoticeRetentionService(IServiceScopeFactory scopes, ILogger<NoticeRetentionService> logger)
    : BackgroundService
{
    public static Task<int> PurgeAsync(VygoDbContext db, DateTimeOffset now, CancellationToken ct) =>
        db.Set<MarketplaceNotice>().Where(x => x.CreatedAt <= now.AddDays(-30)).ExecuteDeleteAsync(ct);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
                var now = DateTimeOffset.UtcNow;
                await PurgeAsync(db, now, stoppingToken);
                await db.Set<OrderPush>().Where(x => x.CreatedAt <= now.AddDays(-1)).ExecuteDeleteAsync(stoppingToken);
                await db.Set<OrderPushDevice>()
                    .Where(x => db.AuthSessions.Any(s => s.Id == x.SessionId && (s.RevokedAt != null || s.ExpiresAt <= now)))
                    .ExecuteDeleteAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception e)
            {
                logger.LogError(e, "Could not remove expired marketplace notifications");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
