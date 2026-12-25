using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Core.Rules;

public enum GrantState { Active, Expired, Removed }

public sealed record PermissionSource(string Code, bool FromRole, DateTimeOffset? ExpiresAt);

/// <summary>
/// Effective permissions = permissions of the (active) role + active direct grants. Computed per request, so an expiry
/// or a removal takes effect at once without a job.
/// </summary>
public static class AccessRules
{
    public const int GrantMaxDays = 366;

    public static GrantState StateOf(UserPermissionGrant grant, DateTimeOffset now) =>
        grant.RemovedAt is not null ? GrantState.Removed
        : grant.ExpiresAt is { } end && end <= now ? GrantState.Expired
        : GrantState.Active;

    /// <summary>Dangerous codes count only in the Administrator role, even if stored data says otherwise.</summary>
    public static IReadOnlyList<string> RolePermissions(Role? role) =>
        role is not { IsActive: true }
            ? []
            : Permissions.InOrder(role.Permissions.Select(p => p.PermissionCode)
                .Where(c => !Permissions.IsDangerous(c) || role.Id == SeedRoles.Administrator));

    private static IEnumerable<UserPermissionGrant> CountingGrants(User user, DateTimeOffset now) =>
        user.Grants.Where(g => StateOf(g, now) == GrantState.Active && !Permissions.IsDangerous(g.PermissionCode));

    public static IReadOnlyList<string> EffectivePermissions(User user, Role? role, DateTimeOffset now) =>
        user.Status == UserStatus.Deactivated
            ? []
            : Permissions.InOrder(RolePermissions(role).Concat(CountingGrants(user, now).Select(g => g.PermissionCode)));

    /// <summary>Where each effective permission comes from.</summary>
    public static IReadOnlyList<PermissionSource> Sources(User user, Role? role, DateTimeOffset now)
    {
        var fromRole = RolePermissions(role).ToHashSet();
        var direct = CountingGrants(user, now).ToLookup(g => g.PermissionCode);
        return [.. EffectivePermissions(user, role, now).Select(code => fromRole.Contains(code)
            ? new PermissionSource(code, true, null)
            : new PermissionSource(code, false, direct[code].First().ExpiresAt))];
    }

    /// <summary>Only a person whose account is active acts; an invited one must sign in first.</summary>
    public static Actor ToActor(User user, Role? role, DateTimeOffset now) => new(
        user.Id, user.RoleId, user.Status == UserStatus.Active,
        EffectivePermissions(user, role, now).ToHashSet(), user.ReviewLanguages.ToHashSet());

    public static string? CheckReason(string? reason) =>
        TextRules.CheckLength(reason, TextRules.ReasonMin, TextRules.ReasonMax, "acc.val.reason");

    public static Violation? CheckGrant(User user, Role? role, string permissionCode, string? reason, DateTimeOffset? expiresAt, DateTimeOffset now)
    {
        if (!Permissions.Codes.Contains(permissionCode)) return Violation.Invalid("permissionCode", "acc.val.unknownPermission");
        if (Permissions.IsDangerous(permissionCode)) return Violation.Conflict("permission_dangerous");
        if (user.Status == UserStatus.Deactivated) return Violation.Conflict("user_deactivated");
        if (RolePermissions(role).Contains(permissionCode)) return Violation.Conflict("permission_in_role");
        if (user.Grants.Any(g => g.PermissionCode == permissionCode && StateOf(g, now) == GrantState.Active)) return Violation.Conflict("permission_granted");
        var errors = new FieldErrors();
        if (CheckReason(reason) is { } r) errors["reason"] = r;
        if (expiresAt <= now) errors["expiresAt"] = "acc.val.expiryPast";
        else if (expiresAt > now.AddDays(GrantMaxDays)) errors["expiresAt"] = "acc.val.expiryFar";
        return errors.ToViolation();
    }

    /// <summary>An expired grant can still be removed (tidy record); a removed one cannot be removed twice.</summary>
    public static Violation? CheckGrantRemoval(UserPermissionGrant grant, string? reason) =>
        grant.RemovedAt is not null ? Violation.Conflict("grant_removed")
        : CheckReason(reason) is { } key ? Violation.Invalid("reason", key)
        : null;

    /// <summary>Dangerous codes: never outside the Administrator role, always inside it.</summary>
    public static string? CheckRolePermissions(string roleId, IReadOnlyCollection<string> codes)
    {
        if (codes.Any(c => !Permissions.Codes.Contains(c))) return "acc.val.unknownPermission";
        if (roleId != SeedRoles.Administrator && codes.Any(Permissions.IsDangerous)) return "acc.val.dangerousRole";
        if (roleId == SeedRoles.Administrator && Permissions.Dangerous.Any(c => !codes.Contains(c))) return "acc.val.adminKeepsDangerous";
        return null;
    }

    public static Violation? CheckRoleDeactivation(Role role, IEnumerable<User> users) =>
        role.Id == SeedRoles.Administrator ? Violation.Conflict("role_admin")
        : users.Any(u => u.RoleId == role.Id && u.Status != UserStatus.Deactivated) ? Violation.Conflict("role_in_use")
        : null;
}
