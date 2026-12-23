using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

/// <summary>What this installation can really do. Registered by the host; a switch never makes a missing integration work.</summary>
public sealed record ConnectedFeatures(IReadOnlySet<string> Keys);

/// <summary>A feature is on when it is connected AND switched on.</summary>
public sealed class FeatureFlagService(IFeatureFlagRepository flags, ConnectedFeatures connected, IUnitOfWork unit, AuditWriter audit)
{
    public async Task<IReadOnlyList<(FeatureFlag Flag, bool IsOn)>> ListAsync(Actor actor, CancellationToken ct = default)
    {
        actor.RequireActive();
        return [.. (await flags.ListAsync(ct)).Select(f => (f, IsOn(f)))];
    }

    public async Task<(FeatureFlag Flag, bool IsOn)> SetAsync(Actor actor, string key, bool enabled, CancellationToken ct = default)
    {
        actor.Require(Permissions.RoleManage);
        var flag = (await flags.ListAsync(ct)).FirstOrDefault(f => f.Key == key) ?? throw new DomainException(Violation.NotFound());
        if (enabled && !connected.Keys.Contains(key)) throw new DomainException(Violation.NotConnected());
        if (flag.IsEnabled != enabled)
        {
            flag.IsEnabled = enabled;
            audit.Write(actor, "flag.update", "flag", key, enabled ? "Switched on" : "Switched off");
            await unit.SaveChangesAsync(ct);
        }
        return (flag, IsOn(flag));
    }

    private bool IsOn(FeatureFlag flag) => flag.IsEnabled && connected.Keys.Contains(flag.Key);
}
