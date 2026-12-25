using ParawNews.Admin.Api.Contract;
using ParawNews.Admin.Api.Http;
using ParawNews.Admin.Api.Security;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;
using ParawNews.Core.Services;

namespace ParawNews.Admin.Api.Endpoints;

internal static class UserEndpoints
{
    public static void MapUsers(this RouteGroupBuilder api)
    {
        api.MapGet("/permissions", () => Permissions.All.Select(p => new PermissionDto(p.Code, p.Area.ToString().ToLowerInvariant(), p.Dangerous, p.Name))).WithName("listPermissions").ForEveryoneSignedIn();
        api.MapGet("/people", async (Actor actor, AccountService accounts, CancellationToken ct) => (await accounts.ListPeopleAsync(actor, ct)).Select(Mapping.ToPerson)).WithName("listPeople").ForEveryoneSignedIn();

        api.MapGet("/roles", async (Actor actor, RoleService roles, CancellationToken ct) => (await roles.ListAsync(actor, ct)).Select(Mapping.ToDto)).WithName("listRoles").ForEveryoneSignedIn();
        api.MapPost("/roles", async (RoleInput body, Actor actor, RoleService roles, CancellationToken ct) =>
        {
            var role = await roles.CreateAsync(actor, new(body.Id, body.Name.ToText(), body.PermissionCodes, body.Description.ToText(), body.RequiresTwoFactor, body.Reason), ct);
            return Results.Json(role.ToDto(), statusCode: 201);
        }).WithName("createRole").Needs(Permissions.RoleManage);
        api.MapPatch("/roles/{roleId}", async (string roleId, RolePatch body, Revision revision, Actor actor, RoleService roles, CancellationToken ct) =>
            (await roles.UpdateAsync(actor, roleId, new(body.Name, body.Description, body.PermissionCodes, body.RequiresTwoFactor, body.Active, body.Reason), revision, ct)).ToDto())
            .WithName("updateRole").Needs(Permissions.RoleManage);

        api.MapGet("/users", async (string? roleId, string? status, bool? active, bool? hasDirect, string? q, int? page, int? pageSize, Actor actor, AccountService accounts, CancellationToken ct) =>
            (await accounts.ListAsync(actor, new(roleId, Json.ParseEnum<UserStatus>("status", status), active, hasDirect, q, page ?? 1, pageSize ?? 20), ct)).ToDto(u => u.ToDto()))
            .WithName("listUsers").Needs(Permissions.UserManage);
        api.MapPost("/users", async (UserInput body, Actor actor, AccountService accounts, CancellationToken ct) =>
            Results.Json((await accounts.InviteAsync(actor, new(body.DisplayName.ToText(), body.Email, body.RoleId, body.ReviewLanguages), ct)).ToDto(), statusCode: 201))
            .WithName("inviteUser").Needs(Permissions.UserManage);
        api.MapGet("/users/{userId}", async (Id userId, Actor actor, AccountService accounts, CancellationToken ct) => (await accounts.GetAsync(actor, userId, ct)).ToDto(withSources: true))
            .WithName("getUser").Needs(Permissions.UserManage);
        api.MapPatch("/users/{userId}", async (Id userId, UserPatch body, Revision revision, Actor actor, AccountService accounts, CancellationToken ct) =>
            (await accounts.UpdateAsync(actor, userId, new(body.DisplayName, body.RoleId, body.ReviewLanguages, body.Active, body.Reason), revision, ct)).ToDto())
            .WithName("updateUser").Needs(Permissions.UserManage);
        api.MapDelete("/users/{userId}", async (Id userId, string? reason, Actor actor, AccountService accounts, CancellationToken ct) =>
        {
            await accounts.HardDeleteAsync(actor, userId, reason, ct);
            return Results.NoContent();
        }).WithName("hardDeleteUser").Needs(Permissions.ArticleDeleteHard);

        api.MapGet("/users/{userId}/permission-grants", async (Id userId, Actor actor, AccountService accounts, CancellationToken ct) => (await accounts.ListGrantsAsync(actor, userId, ct)).Select(Mapping.ToDto))
            .WithName("listUserGrants").Needs(Permissions.UserManage);
        api.MapPost("/users/{userId}/permission-grants", async (Id userId, GrantInput body, Actor actor, AccountService accounts, CancellationToken ct) =>
            Results.Json((await accounts.GrantAsync(actor, userId, new(body.PermissionCode, body.Reason, body.ExpiresAt), ct)).ToDto(), statusCode: 201))
            .WithName("addPermissionGrant").Needs(Permissions.UserManage);
        api.MapPost("/users/{userId}/permission-grants/{grantId}/removal", async (Id userId, Id grantId, ReasonBody body, Actor actor, AccountService accounts, CancellationToken ct) =>
            (await accounts.RemoveGrantAsync(actor, userId, grantId, body.Reason, ct)).ToDto())
            .WithName("removePermissionGrant").Needs(Permissions.UserManage);
        api.MapGet("/permission-grants", async (string? state, string? permissionCode, string? userId, int? page, int? pageSize, Actor actor, AccountService accounts, CancellationToken ct) =>
        {
            GrantState[] states = state switch
            {
                null or "" or "current" => [GrantState.Active, GrantState.Expired],
                "all" => [],
                _ => [Json.ParseEnum<GrantState>("state", state)!.Value],
            };
            return (await accounts.ReportGrantsAsync(actor, new(states, permissionCode, userId is null ? null : Id.Of(userId), page ?? 1, pageSize ?? 100), ct)).ToDto(Mapping.ToDto);
        }).WithName("listPermissionGrants").Needs(Permissions.UserManage);
    }
}
