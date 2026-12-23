using ParawNews.Core.Abstractions;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record MyPermissions(Guid UserId, string RoleId, IReadOnlyList<string> RolePermissions, IReadOnlyList<string> Effective, IReadOnlyList<PermissionSource> Sources);

/// <summary>Turns an account into an Actor. Call it once per request; never put the result in a long-lived token.</summary>
public sealed class AccessService(IUserRepository users, IRoleRepository roles, TimeProvider clock)
{
    /// <summary>Null when the account is unknown or not active: the caller must refuse the request.</summary>
    public async Task<Actor?> FindActorAsync(Guid userId, CancellationToken ct = default)
    {
        if (await users.FindAsync(userId, ct) is not { Status: UserStatus.Active } user) return null;
        return AccessRules.ToActor(user, await RoleOf(user, ct), clock.GetUtcNow());
    }

    public async Task<MyPermissions?> GetMyPermissionsAsync(Guid userId, CancellationToken ct = default)
    {
        if (await users.FindAsync(userId, ct) is not { Status: UserStatus.Active } user) return null;
        var role = await RoleOf(user, ct);
        var now = clock.GetUtcNow();
        return new(user.Id, user.RoleId, AccessRules.RolePermissions(role), AccessRules.EffectivePermissions(user, role, now), AccessRules.Sources(user, role, now));
    }

    private async Task<Role?> RoleOf(User user, CancellationToken ct) => (await roles.ListAsync(ct)).FirstOrDefault(r => r.Id == user.RoleId);
}
