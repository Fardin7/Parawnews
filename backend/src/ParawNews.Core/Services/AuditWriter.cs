using ParawNews.Core.Abstractions;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

/// <summary>
/// Gives every entry of this process its own moment, so that the log keeps its order. The id cannot do that: SQL Server
/// sorts unique ids by other bytes than the ones that hold the time.
/// </summary>
public sealed class AuditClock(TimeProvider clock)
{
    private readonly Lock _lock = new();
    private DateTimeOffset _last;

    public DateTimeOffset Next()
    {
        lock (_lock)
        {
            var now = clock.GetUtcNow();
            // Only for entries at the same moment; a clock that is set back stays visible.
            return _last = now <= _last && _last - now < TimeSpan.FromMilliseconds(1) ? _last.AddTicks(1) : now;
        }
    }
}

/// <summary>Writes who, when, what and why. Never pass an email address or a confidential source in the texts.</summary>
public sealed class AuditWriter(IAuditLog log, AuditClock clock)
{
    public void Write(Actor actor, string action, string entityType, string entityId, string summary, string? reason = null) =>
        log.Append(new AuditLogEntry
        {
            Id = Guid.CreateVersion7(),
            At = clock.Next(),
            ActorId = actor.UserId,
            ActorRoleId = actor.RoleId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            Summary = summary,
            Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim(),
        });
}

public sealed class AuditService(IAuditLog log)
{
    public Task<PagedResult<AuditLogEntry>> QueryAsync(Actor actor, AuditFilter filter, CancellationToken ct = default)
    {
        actor.Require(Permissions.AuditLogView);
        return log.QueryAsync(filter with { Page = Math.Max(1, filter.Page), PageSize = Math.Clamp(filter.PageSize, 1, 100) }, ct);
    }
}
