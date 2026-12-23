using ParawNews.Core.Common;

namespace ParawNews.Core.Security;

/// <summary>
/// The signed-in person as the rules see them: effective permissions, computed on the server for this request.
/// Rules ask for permission codes, never for role names.
/// </summary>
public sealed record Actor(
    Guid UserId,
    string RoleId,
    bool IsActive,
    IReadOnlySet<string> EffectivePermissions,
    IReadOnlySet<Language> ReviewLanguages)
{
    /// <summary>Fails closed: somebody who is not active may do nothing, whatever the list says.</summary>
    public bool Can(string permission) => IsActive && EffectivePermissions.Contains(permission);

    public bool CanAny(params ReadOnlySpan<string> permissions)
    {
        foreach (var p in permissions)
            if (Can(p)) return true;
        return false;
    }

    public void Require(string permission)
    {
        if (!Can(permission)) throw new DomainException(Violation.Forbidden());
    }

    public void RequireActive()
    {
        if (!IsActive) throw new DomainException(Violation.Forbidden());
    }
}
