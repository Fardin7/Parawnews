using System.Text.RegularExpressions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Core.Rules;

public static partial class AccountRules
{
    public const int NameMax = 120;
    public const int EmailMax = 200;

    /// <summary>One account per address: stored trimmed and lowercase.</summary>
    public static string NormalizeEmail(string? email) => (email ?? "").Trim().ToLowerInvariant();

    public static string? CheckEmail(string? email, IEnumerable<User> others)
    {
        var e = NormalizeEmail(email);
        if (e.Length > EmailMax || !EmailShape().IsMatch(e)) return "val.user.email";
        return others.Any(u => NormalizeEmail(u.Email) == e) ? "val.user.emailTaken" : null;
    }

    public static void CheckDisplayName(LocalizedText name, FieldErrors errors)
    {
        if (string.IsNullOrWhiteSpace(name.Fa)) errors["displayName.fa"] = "val.user.name";
        if (string.IsNullOrWhiteSpace(name.En)) errors["displayName.en"] = "val.user.name";
        foreach (var (field, key) in TextRules.TooLong("displayName", name, NameMax)) errors[field] = key;
    }

    /// <summary>A new choice must be an active role; a person may keep a role that was switched off.</summary>
    public static bool CanHaveRole(Role? role, string? currentRoleId) => role is not null && (role.IsActive || role.Id == currentRoleId);

    /// <summary>
    /// Nobody changes their own role or deactivates themselves, and the last ACTIVE administrator keeps the role and stays
    /// active. An invited administrator does not count: that person may never sign in.
    /// </summary>
    public static Violation? CheckChange(Actor actor, User target, string? newRoleId, bool? active, IEnumerable<User> users)
    {
        var changesRole = newRoleId is not null && newRoleId != target.RoleId;
        var deactivates = active == false && target.Status != UserStatus.Deactivated;
        if (!changesRole && !deactivates) return null;
        if (actor.UserId == target.Id) return Violation.Conflict("self_lockout");
        if (IsActiveAdministrator(target) && !users.Any(u => u.Id != target.Id && IsActiveAdministrator(u))) return Violation.Conflict("last_admin");
        return null;
    }

    public static bool IsActiveAdministrator(User user) => user.RoleId == SeedRoles.Administrator && user.Status == UserStatus.Active;

    /// <summary>Back to active if the person ever signed in, otherwise invited again.</summary>
    public static UserStatus StatusAfterReactivation(User user) =>
        user.FirstSignInAt is not null || user.LastSeenAt is not null ? UserStatus.Active : UserStatus.Invited;

    [GeneratedRegex(@"^[^\s@]+@[^\s@]+\.[^\s@]+$")]
    private static partial Regex EmailShape();
}
