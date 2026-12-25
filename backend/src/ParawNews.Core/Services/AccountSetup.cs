using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

/// <summary>
/// Accounts exist only by invitation, and only an administrator invites, so somebody has to invite the first one. Used by
/// the maintenance tool on the server; no web address reaches it.
/// </summary>
public sealed class AccountSetup(IUserRepository users, IRoleRepository roles, EmailVault emails, IUnitOfWork unit, AuditWriter audit, TimeProvider clock)
{
    /// <summary>While the first administrator has not signed in yet, a second call corrects the address instead of adding a person.</summary>
    public async Task<User> InviteFirstAdministratorAsync(LocalizedText displayName, string email, CancellationToken ct = default)
    {
        var all = await users.ListAsync(ct);
        if (all.Any(AccountRules.IsActiveAdministrator)) throw new DomainException(Violation.Conflict("administrator_exists"));
        var user = all.FirstOrDefault(u => u is { RoleId: SeedRoles.Administrator, Status: UserStatus.Invited });
        var hasAddress = emails.Has(email);
        var errors = new FieldErrors();
        AccountRules.CheckDisplayName(displayName, errors);
        if (AccountRules.CheckEmail(email, all.Any(u => u != user && hasAddress(u))) is { } key) errors["email"] = key;
        errors.ToViolation().ThrowIfRefused();
        var role = (await roles.ListAsync(ct)).Single(r => r.Id == SeedRoles.Administrator);

        var now = clock.GetUtcNow();
        if (user is null)
        {
            user = new User { Id = Guid.CreateVersion7(), RoleId = role.Id, Status = UserStatus.Invited, CreatedAt = now, InvitedAt = now };
            users.Add(user);
        }
        else user.Revision++;
        var name = displayName.Trimmed();
        user.DisplayName = name.De.Length == 0 ? name with { De = name.En } : name;
        emails.Set(user, email);
        audit.Write(AccessRules.ToActor(user, role, now), "user.firstAdministrator", "user", user.Id.ToString(), "First administrator invited on the server");
        await unit.SaveChangesAsync(ct);
        return user;
    }
}
