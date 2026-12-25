using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record InviteUser(LocalizedText DisplayName, string Email, string RoleId, IReadOnlyList<Language>? ReviewLanguages = null, string? Reason = null);

public sealed record UpdateUser(LocalizedPatch? DisplayName = null, string? RoleId = null, IReadOnlyList<Language>? ReviewLanguages = null, bool? Active = null, string? Reason = null);

public sealed record NewGrant(string PermissionCode, string? Reason, DateTimeOffset? ExpiresAt = null);

/// <summary>An account with what it may do right now.</summary>
/// <param name="Email">Empty where the address is not needed (<see cref="AccountService.ListPeopleAsync"/>).</param>
public sealed record AccountView(User User, string Email, IReadOnlyList<string> Permissions, IReadOnlyList<PermissionSource> Sources, int DirectCount);

public sealed record UserQuery(string? RoleId = null, UserStatus? Status = null, bool? IsActive = null, bool? HasDirect = null, string? Search = null, int Page = 1, int PageSize = 20);

public sealed record GrantView(UserPermissionGrant Grant, GrantState State);

/// <param name="States">Empty = all.</param>
public sealed record GrantQuery(IReadOnlyCollection<GrantState> States, string? PermissionCode = null, Guid? UserId = null, int Page = 1, int PageSize = 100);

/// <summary>Accounts and direct permissions. Invite-only; nobody is deleted on normal screens.</summary>
public sealed class AccountService(IUserRepository users, EmailVault emails, IRoleRepository roles, IUnitOfWork unit, AuditWriter audit, TimeProvider clock)
{
    // ---------------------------------------------------------------- reading

    /// <summary>Everyone, for names in bylines and history, without addresses.</summary>
    public async Task<IReadOnlyList<AccountView>> ListPeopleAsync(Actor actor, CancellationToken ct = default)
    {
        actor.RequireActive();
        return [.. (await ViewsAsync(ct)).Select(v => v with { Email = "" })];
    }

    public async Task<PagedResult<AccountView>> ListAsync(Actor actor, UserQuery query, CancellationToken ct = default)
    {
        actor.Require(Permissions.UserManage);
        var text = TextRules.NormalizeForSearch(query.Search);
        var found = (await ViewsAsync(ct)).Where(v =>
            (query.RoleId is null || v.User.RoleId == query.RoleId)
            && (query.Status is null || v.User.Status == query.Status)
            && (query.IsActive is null || v.User.Status != UserStatus.Deactivated == query.IsActive)
            && (query.HasDirect is null || v.DirectCount > 0 == query.HasDirect)
            && TextRules.NormalizeForSearch($"{v.User.DisplayName.Fa} {v.User.DisplayName.En} {v.User.DisplayName.De} {v.Email}").Contains(text, StringComparison.Ordinal));
        return PagedResult<AccountView>.Of([.. found], query.Page, query.PageSize);
    }

    public async Task<AccountView> GetAsync(Actor actor, Guid userId, CancellationToken ct = default)
    {
        actor.Require(Permissions.UserManage);
        var user = await Find(userId, ct);
        return View(user, await FindRole(user.RoleId, ct));
    }

    /// <summary>The signed-in person's own account; needs no permission.</summary>
    public async Task<AccountView> GetMeAsync(Actor actor, CancellationToken ct = default)
    {
        actor.RequireActive();
        var user = await Find(actor.UserId, ct);
        return View(user, await FindRole(user.RoleId, ct));
    }

    /// <summary>Newest first; expired and removed ones stay visible.</summary>
    public async Task<IReadOnlyList<GrantView>> ListGrantsAsync(Actor actor, Guid userId, CancellationToken ct = default)
    {
        actor.Require(Permissions.UserManage);
        return Newest((await Find(userId, ct)).Grants);
    }

    /// <summary>The report for a regular review: everyone's direct permissions.</summary>
    public async Task<PagedResult<GrantView>> ReportGrantsAsync(Actor actor, GrantQuery query, CancellationToken ct = default)
    {
        actor.Require(Permissions.UserManage);
        var found = Newest((await users.ListAsync(ct)).SelectMany(u => u.Grants)).Where(g =>
            (query.States.Count == 0 || query.States.Contains(g.State))
            && (query.PermissionCode is null || g.Grant.PermissionCode == query.PermissionCode)
            && (query.UserId is null || g.Grant.UserId == query.UserId));
        return PagedResult<GrantView>.Of([.. found], query.Page, query.PageSize);
    }

    private GrantView View(UserPermissionGrant grant) => new(grant, AccessRules.StateOf(grant, clock.GetUtcNow()));
    private List<GrantView> Newest(IEnumerable<UserPermissionGrant> grants) => [.. grants.OrderByDescending(g => g.GrantedAt).Select(View)];

    private async Task<List<AccountView>> ViewsAsync(CancellationToken ct)
    {
        var all = (await roles.ListAsync(ct)).ToDictionary(r => r.Id);
        return [.. (await users.ListAsync(ct)).OrderBy(u => u.CreatedAt).ThenBy(u => u.Id).Select(u => View(u, all.GetValueOrDefault(u.RoleId)))];
    }

    private AccountView View(User user, Role? role)
    {
        var now = clock.GetUtcNow();
        return new(user, emails.Read(user), AccessRules.EffectivePermissions(user, role, now), AccessRules.Sources(user, role, now), user.Grants.Count(g => AccessRules.StateOf(g, now) == GrantState.Active));
    }

    // ---------------------------------------------------------------- changing

    public async Task<AccountView> InviteAsync(Actor actor, InviteUser input, CancellationToken ct = default)
    {
        actor.Require(Permissions.UserManage);
        var errors = new FieldErrors();
        AccountRules.CheckDisplayName(input.DisplayName, errors);
        if (AccountRules.CheckEmail(input.Email, (await users.ListAsync(ct)).Any(emails.Has(input.Email))) is { } e) errors["email"] = e;
        if (!AccountRules.CanHaveRole(await FindRole(input.RoleId, ct), null)) errors["roleId"] = "val.user.role";
        errors.ToViolation().ThrowIfRefused();

        var now = clock.GetUtcNow();
        var name = input.DisplayName.Trimmed();
        var user = new User
        {
            Id = Guid.CreateVersion7(),
            DisplayName = name.De.Length == 0 ? name with { De = name.En } : name,
            RoleId = input.RoleId,
            Status = UserStatus.Invited,
            ReviewLanguages = Sorted(input.ReviewLanguages ?? []),
            CreatedAt = now,
            InvitedAt = now,
            InvitedById = actor.UserId,
        };
        emails.Set(user, input.Email);
        users.Add(user);
        audit.Write(actor, "user.invite", "user", user.Id.ToString(), $"Invited as {user.RoleId}; no invitation email sent", input.Reason);
        await unit.SaveChangesAsync(ct);
        return View(user, await FindRole(user.RoleId, ct));
    }

    public async Task<AccountView> UpdateAsync(Actor actor, Guid userId, UpdateUser patch, int? expectedRevision = null, CancellationToken ct = default)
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
        if (changed)
        {
            user.Revision++;
            await unit.SaveChangesAsync(ct);
        }
        return View(user, await FindRole(user.RoleId, ct));
    }

    public async Task<GrantView> GrantAsync(Actor actor, Guid userId, NewGrant input, CancellationToken ct = default)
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
        return View(grant);
    }

    public async Task<GrantView> RemoveGrantAsync(Actor actor, Guid userId, Guid grantId, string? reason, CancellationToken ct = default)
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
        return View(grant);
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
