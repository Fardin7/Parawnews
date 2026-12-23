using ParawNews.Core.Abstractions;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

/// <summary>Writes who, when, what and why. Never pass an email address or a confidential source in the texts.</summary>
public sealed class AuditWriter(IAuditLog log, TimeProvider clock)
{
    public void Write(Actor actor, string action, string entityType, string entityId, string summary, string? reason = null) =>
        log.Append(new AuditLogEntry
        {
            Id = Guid.CreateVersion7(),
            At = clock.GetUtcNow(),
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
