using Microsoft.Extensions.Diagnostics.HealthChecks;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.SystemHealth.Services;

public sealed class SqlServerHealthCheck(VygoDbContext dbContext) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default
    )
    {
        return await dbContext.Database.CanConnectAsync(cancellationToken)
            ? HealthCheckResult.Healthy()
            : HealthCheckResult.Unhealthy("Database connection is unavailable.");
    }
}
