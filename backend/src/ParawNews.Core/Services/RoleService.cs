using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record CreateRole(string Id, LocalizedText Name, IReadOnlyList<string> PermissionCodes, LocalizedText? Description = null, bool RequiresTwoFactor = true, string? Reason = null);

public sealed record UpdateRole(LocalizedPatch? Name = null, LocalizedPatch? Description = null, IReadOnlyList<string>? PermissionCodes = null, bool? RequiresTwoFactor = null, bool? Active = null, string? Reason = null);

/// <param name="UserCount">People with the role who are not deactivated.</param>
public sealed record RoleView(Role Role, int UserCount);

/// <summary>Roles are data: sets of permissions from the fixed list. Never deleted.</summary>
public sealed class RoleService(IRoleRepository roles, IUserRepository users, IUnitOfWork unit, AuditWriter audit, TimeProvider clock)
{
    public const int DescriptionMax = 300;

    /// <summary>For everyone who is signed in: role names are shown in many places.</summary>
    public async Task<IReadOnlyList<RoleView>> ListAsync(Actor actor, CancellationToken ct = default)
    {
        actor.RequireActive();
        var people = await users.ListAsync(ct);
        return [.. (await roles.ListAsync(ct)).Select(r => new RoleView(r, CountPeople(r, people)))];
    }

    private static int CountPeople(Role role, IEnumerable<User> people) => people.Count(u => u.RoleId == role.Id && u.Status != UserStatus.Deactivated);

    public async Task<RoleView> CreateAsync(Actor actor, CreateRole input, CancellationToken ct = default)
    {
        actor.Require(Permissions.RoleManage);
        var all = await roles.ListAsync(ct);
        var description = (input.Description ?? new()).Trimmed();
        var errors = new FieldErrors();
        if (!TaxonomyRules.IsSlug(input.Id)) errors["id"] = "tax.val.slug";
        else if (all.Any(r => r.Id == input.Id)) errors["id"] = "acc.val.roleTaken";
        TaxonomyRules.CheckNames(input.Name, errors);
        foreach (var (field, key) in TextRules.TooLong("description", description, DescriptionMax)) errors[field] = key;
        if (AccessRules.CheckRolePermissions(input.Id, input.PermissionCodes) is { } p) errors["permissionCodes"] = p;
        errors.ToViolation().ThrowIfRefused();

        var role = new Role
        {
            Id = input.Id,
            Name = input.Name.Trimmed(),
            Description = description,
            RequiresTwoFactor = input.RequiresTwoFactor,
            Order = all.Select(r => r.Order).DefaultIfEmpty(0).Max() + 1,
            CreatedAt = clock.GetUtcNow(),
            Permissions = [.. Permissions.InOrder(input.PermissionCodes).Select(c => new RolePermission { RoleId = input.Id, PermissionCode = c })],
        };
        roles.Add(role);
        audit.Write(actor, "role.create", "role", role.Id, $"Role created with: {List(role.Permissions.Select(x => x.PermissionCode))}", input.Reason);
        await unit.SaveChangesAsync(ct);
        return new(role, 0);
    }

    public async Task<RoleView> UpdateAsync(Actor actor, string roleId, UpdateRole patch, int? expectedRevision = null, CancellationToken ct = default)
    {
        actor.Require(Permissions.RoleManage);
        var role = (await roles.ListAsync(ct)).FirstOrDefault(r => r.Id == roleId) ?? throw new DomainException(Violation.NotFound());
        Guard.Revision(role.Revision, expectedRevision);
        var people = await users.ListAsync(ct);

        var name = patch.Name?.ApplyTo(role.Name) ?? role.Name;
        var description = patch.Description?.ApplyTo(role.Description) ?? role.Description;
        var before = role.Permissions.Select(p => p.PermissionCode).ToHashSet();
        var after = patch.PermissionCodes?.ToHashSet() ?? before;
        var added = after.Except(before).ToList();
        var removed = before.Except(after).ToList();
        var toggles = patch.Active is { } wanted && wanted != role.IsActive;
        var togglesTwoFactor = patch.RequiresTwoFactor is { } two && two != role.RequiresTwoFactor;

        var errors = new FieldErrors();
        TaxonomyRules.CheckNames(name, errors);
        foreach (var (field, key) in TextRules.TooLong("description", description, DescriptionMax)) errors[field] = key;
        if (patch.PermissionCodes is not null && AccessRules.CheckRolePermissions(role.Id, after) is { } p) errors["permissionCodes"] = p;
        if ((added.Count > 0 || removed.Count > 0 || toggles || togglesTwoFactor) && AccessRules.CheckReason(patch.Reason) is { } r) errors["reason"] = r;
        if (togglesTwoFactor && role.Id == SeedRoles.Administrator) errors["requiresTwoFactor"] = "acc.val.adminTwoFactor";
        errors.ToViolation().ThrowIfRefused();
        if (toggles && patch.Active == false) AccessRules.CheckRoleDeactivation(role, people).ThrowIfRefused();

        var changed = false;
        if (added.Count > 0 || removed.Count > 0)
        {
            role.Permissions.RemoveAll(x => removed.Contains(x.PermissionCode));
            role.Permissions.AddRange(added.Select(c => new RolePermission { RoleId = role.Id, PermissionCode = c }));
            audit.Write(actor, "role.update", "role", role.Id, $"Permissions changed for {CountPeople(role, people)} people. Added: {List(added)}. Removed: {List(removed)}", patch.Reason);
            changed = true;
        }
        if (name != role.Name || description != role.Description)
        {
            if (name != role.Name) role.Name = name;
            if (description != role.Description) role.Description = description;
            audit.Write(actor, "role.update", "role", role.Id, "Name or description changed", patch.Reason);
            changed = true;
        }
        if (togglesTwoFactor)
        {
            role.RequiresTwoFactor = patch.RequiresTwoFactor!.Value;
            audit.Write(actor, "role.update", "role", role.Id, role.RequiresTwoFactor ? "Two-factor sign-in is now required" : "Two-factor sign-in is no longer required", patch.Reason);
            changed = true;
        }
        if (toggles)
        {
            role.IsActive = patch.Active!.Value;
            audit.Write(actor, role.IsActive ? "role.activate" : "role.deactivate", "role", role.Id, role.IsActive ? "Role can be chosen again" : "Role can no longer be chosen", patch.Reason);
            changed = true;
        }
        if (!changed) return new(role, CountPeople(role, people));
        role.Revision++;
        await unit.SaveChangesAsync(ct);
        return new(role, CountPeople(role, people));
    }

    private static string List(IEnumerable<string> codes) => string.Join(", ", Permissions.InOrder(codes)) is { Length: > 0 } s ? s : "none";
}
