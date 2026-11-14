using Microsoft.Extensions.Diagnostics.HealthChecks;
using VYGO.Infrastructure.Persistence;

namespace VYGO.Infrastructure.Health;

public sealed class SqlServerHealthCheck(VygoDbContext dbContext) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        return await dbContext.Database.CanConnectAsync(cancellationToken)
            ? HealthCheckResult.Healthy()
            : HealthCheckResult.Unhealthy("Database connection is unavailable.");
    }
}
