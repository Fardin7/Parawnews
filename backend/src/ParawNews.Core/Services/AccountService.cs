using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record InviteUser(LocalizedText DisplayName, string Email, string RoleId, IReadOnlyList<Language>? ReviewLanguages = null, string? Reason = null);

public sealed record UpdateUser(LocalizedPatch? DisplayName = null, string? RoleId = null, IReadOnlyList<Language>? ReviewLanguages = null, bool? Active = null, string? Reason = null);

public sealed record NewGrant(string PermissionCode, string? Reason, DateTimeOffset? ExpiresAt = null);

/// <summary>Accounts and direct permissions. Invite-only; nobody is deleted on normal screens.</summary>
public sealed class AccountService(IUserRepository users, IRoleRepository roles, IUnitOfWork unit, AuditWriter audit, TimeProvider clock)
{
    public async Task<User> InviteAsync(Actor actor, InviteUser input, CancellationToken ct = default)
    {
        actor.Require(Permissions.UserManage);
        var errors = new FieldErrors();
        AccountRules.CheckDisplayName(input.DisplayName, errors);
        if (AccountRules.CheckEmail(input.Email, await users.ListAsync(ct)) is { } e) errors["email"] = e;
        if (!AccountRules.CanHaveRole(await FindRole(input.RoleId, ct), null)) errors["roleId"] = "val.user.role";
        errors.ToViolation().ThrowIfRefused();

        var now = clock.GetUtcNow();
        var name = input.DisplayName.Trimmed();
        var user = new User
        {
            Id = Guid.CreateVersion7(),
            DisplayName = name.De.Length == 0 ? name with { De = name.En } : name,
            Email = AccountRules.NormalizeEmail(input.Email),
            RoleId = input.RoleId,
            Status = UserStatus.Invited,
            ReviewLanguages = Sorted(input.ReviewLanguages ?? []),
            CreatedAt = now,
            InvitedAt = now,
            InvitedById = actor.UserId,
        };
        users.Add(user);
        audit.Write(actor, "user.invite", "user", user.Id.ToString(), $"Invited as {user.RoleId}; no invitation email sent", input.Reason);
        await unit.SaveChangesAsync(ct);
        return user;
    }

    public async Task<User> UpdateAsync(Actor actor, Guid userId, UpdateUser patch, int? expectedRevision = null, CancellationToken ct = default)
    {
        actor.Require(Permissions.UserManage);
        var user = await Find(userId, ct);
        Guard.Revision(user.Revision, expectedRevision);

        var changesRole = patch.RoleId is not null && patch.RoleId != user.RoleId;
        var changesState = patch.Active is { } wanted && wanted == (user.Status == UserStatus.Deactivated);
        var name = patch.DisplayName?.ApplyTo(user.DisplayName) ?? user.DisplayName;

        var errors = new FieldErrors();
        if (patch.DisplayName is not null) AccountRules.CheckDisplayName(name, errors);
        if (patch.RoleId is not null && !AccountRules.CanHaveRole(await FindRole(patch.RoleId, ct), user.RoleId)) errors["roleId"] = "val.user.role";
        if ((changesRole || changesState) && AccessRules.CheckReason(patch.Reason) is { } r) errors["reason"] = r;
        errors.ToViolation().ThrowIfRefused();
        AccountRules.CheckChange(actor, user, patch.RoleId, patch.Active, await users.ListAsync(ct)).ThrowIfRefused();

        var id = user.Id.ToString();
        var changed = false;
        if (name != user.DisplayName)
        {
            user.DisplayName = name;
            changed = true;
            audit.Write(actor, "user.update", "user", id, "Display name changed");
        }
        if (changesRole)
        {
            audit.Write(actor, "user.role", "user", id, $"Role {user.RoleId} -> {patch.RoleId}", patch.Reason);
            user.RoleId = patch.RoleId!;
            changed = true;
        }
        if (patch.ReviewLanguages is not null && !Sorted(patch.ReviewLanguages).SequenceEqual(user.ReviewLanguages.Order()))
        {
            user.ReviewLanguages = Sorted(patch.ReviewLanguages);
            changed = true;
            audit.Write(actor, "user.reviewLanguages", "user", id, $"Review languages: {string.Join(", ", user.ReviewLanguages.Select(l => l.Code()))}");
        }
        if (changesState)
        {
            user.Status = patch.Active == true ? AccountRules.StatusAfterReactivation(user) : UserStatus.Deactivated;
            changed = true;
            audit.Write(actor, patch.Active == true ? "user.activate" : "user.deactivate", "user", id,
                patch.Active == true ? "Account reactivated" : "Account deactivated; access stops at once", patch.Reason);
        }
        if (!changed) return user;
        user.Revision++;
        await unit.SaveChangesAsync(ct);
        return user;
    }

    public async Task<UserPermissionGrant> GrantAsync(Actor actor, Guid userId, NewGrant input, CancellationToken ct = default)
    {
        actor.Require(Permissions.UserManage);
        var user = await Find(userId, ct);
        var now = clock.GetUtcNow();
        AccessRules.CheckGrant(user, await FindRole(user.RoleId, ct), input.PermissionCode, input.Reason, input.ExpiresAt, now).ThrowIfRefused();

        var grant = new UserPermissionGrant
        {
            Id = Guid.CreateVersion7(),
            UserId = user.Id,
            PermissionCode = input.PermissionCode,
            Reason = input.Reason!.Trim(),
            GrantedById = actor.UserId,
            GrantedAt = now,
            ExpiresAt = input.ExpiresAt?.ToUniversalTime(),
        };
        users.AddGrant(grant);
        audit.Write(actor, "permission.grant", "user", user.Id.ToString(),
            $"Direct permission {grant.PermissionCode} granted{(grant.ExpiresAt is { } end ? $" until {end:yyyy-MM-dd}" : " (no expiry)")}", grant.Reason);
        await unit.SaveChangesAsync(ct);
        return grant;
    }

    public async Task<UserPermissionGrant> RemoveGrantAsync(Actor actor, Guid userId, Guid grantId, string? reason, CancellationToken ct = default)
    {
        actor.Require(Permissions.UserManage);
        var user = await Find(userId, ct);
        var grant = user.Grants.FirstOrDefault(g => g.Id == grantId) ?? throw new DomainException(Violation.NotFound());
        AccessRules.CheckGrantRemoval(grant, reason).ThrowIfRefused();
        grant.RemovedById = actor.UserId;
        grant.RemovedAt = clock.GetUtcNow();
        grant.RemovalReason = reason!.Trim();
        audit.Write(actor, "permission.revoke", "user", user.Id.ToString(), $"Direct permission {grant.PermissionCode} removed", reason);
        await unit.SaveChangesAsync(ct);
        return grant;
    }

    /// <summary>For data-protection requests only; no screen offers it. Refused while the person's name is on any content.</summary>
    public async Task HardDeleteAsync(Actor actor, Guid userId, string? reason, CancellationToken ct = default)
    {
        actor.Require(Permissions.ArticleDeleteHard);
        if (AccessRules.CheckReason(reason) is { } key) throw new DomainException(Violation.Invalid("reason", key));
        var user = await Find(userId, ct);
        if (user.Id == actor.UserId) throw new DomainException(Violation.Conflict("self_lockout"));
        if (await users.HasContentAsync(user.Id, ct)) throw new DomainException(Violation.Conflict("in_use"));
        users.Remove(user);
        audit.Write(actor, "user.hardDelete", "user", user.Id.ToString(), "Account permanently deleted", reason);
        await unit.SaveChangesAsync(ct);
    }

    private async Task<User> Find(Guid id, CancellationToken ct) => await users.FindAsync(id, ct) ?? throw new DomainException(Violation.NotFound());
    private async Task<Role?> FindRole(string id, CancellationToken ct) => (await roles.ListAsync(ct)).FirstOrDefault(r => r.Id == id);
    private static List<Language> Sorted(IEnumerable<Language> languages) => [.. languages.Distinct().Order()];
}
