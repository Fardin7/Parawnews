using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record MyPermissions(Guid UserId, string RoleId, IReadOnlyList<string> RolePermissions, IReadOnlyList<string> Effective, IReadOnlyList<PermissionSource> Sources);

/// <summary>Turns an account into an Actor. Call it once per request; never put the result in a long-lived token.</summary>
public sealed class AccessService(IUserRepository users, IRoleRepository roles, TimeProvider clock)
{
    /// <summary>
    /// Null when the account is unknown or not active, or when its role needs two-factor sign-in and this session did
    /// not have it (the role may have changed since): the caller must refuse the request.
    /// </summary>
    public async Task<Actor?> FindActorAsync(Guid userId, bool hasTwoFactor = true, CancellationToken ct = default)
    {
        if (await users.FindAsync(userId, ct) is not { Status: UserStatus.Active } user) return null;
        var role = await RoleOf(user, ct);
        return role?.RequiresTwoFactor == true && !hasTwoFactor ? null : AccessRules.ToActor(user, role, clock.GetUtcNow());
    }

    public async Task<MyPermissions> GetMyPermissionsAsync(Actor actor, CancellationToken ct = default)
    {
        actor.RequireActive();
        var user = await users.FindAsync(actor.UserId, ct) ?? throw new DomainException(Violation.NotFound());
        var role = await RoleOf(user, ct);
        var now = clock.GetUtcNow();
        return new(user.Id, user.RoleId, AccessRules.RolePermissions(role), AccessRules.EffectivePermissions(user, role, now), AccessRules.Sources(user, role, now));
    }

    private async Task<Role?> RoleOf(User user, CancellationToken ct) => (await roles.ListAsync(ct)).FirstOrDefault(r => r.Id == user.RoleId);
}
