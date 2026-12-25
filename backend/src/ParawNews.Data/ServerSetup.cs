using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Logging;

namespace ParawNews.Data;

/// <summary>What both hosts need to run safely.</summary>
public static class ServerSetup
{
    /// <summary>Entity Framework writes the messages of SQL Server to the log, and those contain the text that was refused. The hosts log the error number themselves.</summary>
    public static ILoggingBuilder HideDatabaseMessages(this ILoggingBuilder logging) => logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.None);

    /// <summary>For /health/ready: can this process reach its database? The answer never says why not.</summary>
    public sealed class DatabaseCheck(IServiceScopeFactory scopes) : IHealthCheck
    {
        public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default)
        {
            await using var scope = scopes.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<ParawNewsDbContext>().Database.CanConnectAsync(ct) ? HealthCheckResult.Healthy() : HealthCheckResult.Unhealthy();
        }
    }
}
