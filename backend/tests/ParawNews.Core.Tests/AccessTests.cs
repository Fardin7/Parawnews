using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;
using ParawNews.Core.Services;

namespace ParawNews.Core.Tests;

public class AccessTests
{
    private const string Reason = "Agreed with the chief editor";

    [Fact]
    public async Task Effective_permissions_are_role_plus_active_grants()
    {
        using var room = await Newsroom.OpenAsync();
        Assert.False((await room.As(Newsroom.Reporter)).Can(Permissions.MediaManage));
        await room.Grant(Newsroom.Reporter, Permissions.MediaManage);
        Assert.True((await room.As(Newsroom.Reporter)).Can(Permissions.MediaManage));
        Assert.False((await room.As(Newsroom.OtherReporter)).Can(Permissions.MediaManage));
        var me = await room.As(Newsroom.Reporter);
        var mine = await room.Ask<AccessService, MyPermissions>(s => s.GetMyPermissionsAsync(me));
        Assert.False(mine.Sources.Single(s => s.Code == Permissions.MediaManage).FromRole);
        Assert.DoesNotContain(Permissions.MediaManage, mine.RolePermissions);
    }

    [Fact]
    public async Task A_grant_stops_exactly_at_its_expiry()
    {
        using var room = await Newsroom.OpenAsync();
        var end = Newsroom.Start.AddDays(2);
        await room.Grant(Newsroom.Reporter, Permissions.MediaManage, end);
        room.Clock.Now = end.AddTicks(-1);
        Assert.True((await room.As(Newsroom.Reporter)).Can(Permissions.MediaManage));
        room.Clock.Now = end;
        Assert.False((await room.As(Newsroom.Reporter)).Can(Permissions.MediaManage));
        await room.Grant(Newsroom.Reporter, Permissions.MediaManage); // an expired grant does not block a new one
    }

    [Fact]
    public async Task Removing_a_grant_needs_a_reason_keeps_the_record_and_works_once()
    {
        using var room = await Newsroom.OpenAsync();
        var grant = await room.Grant(Newsroom.Reporter, Permissions.MediaManage);
        var admin = await room.As(Newsroom.Admin);
        Task Remove(string? reason) => room.Do<AccountService>(s => s.RemoveGrantAsync(admin, Newsroom.Reporter, grant.Id, reason));
        await Expect.Refused("validation", () => Remove(" "), "reason", "acc.val.reason");
        await Remove(Reason);
        Assert.False((await room.As(Newsroom.Reporter)).Can(Permissions.MediaManage));
        var kept = Assert.Single((await room.ReadUser(Newsroom.Reporter)).Grants);
        Assert.Equal((Newsroom.Admin, Reason), (kept.RemovedById, kept.RemovalReason));
        await Expect.Refused("grant_removed", () => Remove(Reason));
        Assert.Equal(Reason, Assert.Single(await room.Audit("permission.revoke")).Reason);
    }

    [Theory]
    [InlineData("user.manage", "permission_dangerous")]
    [InlineData("role.manage", "permission_dangerous")]
    [InlineData("article.delete.hard", "permission_dangerous")]
    [InlineData("article.create", "permission_in_role")]
    [InlineData("root", "validation")]
    public async Task Some_grants_are_refused(string code, string expected)
    {
        using var room = await Newsroom.OpenAsync();
        await Expect.Refused(expected, () => room.Grant(Newsroom.Reporter, code));
    }

    [Fact]
    public async Task Grants_need_a_reason_and_a_sensible_expiry_and_are_not_doubled()
    {
        using var room = await Newsroom.OpenAsync();
        var admin = await room.As(Newsroom.Admin);
        Task Give(string? reason, DateTimeOffset? end) => room.Do<AccountService>(s => s.GrantAsync(admin, Newsroom.Reporter, new(Permissions.MediaManage, reason, end)));
        await Expect.Refused("validation", () => Give("no", null), "reason", "acc.val.reason");
        await Expect.Refused("validation", () => Give(Reason, Newsroom.Start), "expiresAt", "acc.val.expiryPast");
        await Expect.Refused("validation", () => Give(Reason, Newsroom.Start.AddDays(367)), "expiresAt", "acc.val.expiryFar");
        await Give(Reason, Newsroom.Start.AddDays(366));
        await Expect.Refused("permission_granted", () => Give(Reason, null));
    }

    [Fact]
    public void Dangerous_permissions_in_bad_data_are_never_effective()
    {
        var role = new Role { Id = "editor", Permissions = [new() { PermissionCode = Permissions.UserManage }, new() { PermissionCode = Permissions.ArticleRead }] };
        var user = Newsroom.Person(Guid.NewGuid(), "editor");
        user.Grants.Add(new() { PermissionCode = Permissions.RoleManage, Reason = Reason });
        Assert.Equal([Permissions.ArticleRead], AccessRules.EffectivePermissions(user, role, Newsroom.Start));
    }

    [Fact]
    public void Missing_or_inactive_role_gives_nothing_and_inactive_people_can_do_nothing()
    {
        var user = Newsroom.Person(Guid.NewGuid(), "editor");
        var role = new Role { Id = "editor", IsActive = false, Permissions = [new() { PermissionCode = Permissions.ArticleRead }] };
        Assert.Empty(AccessRules.EffectivePermissions(user, null, Newsroom.Start));
        Assert.Empty(AccessRules.EffectivePermissions(user, role, Newsroom.Start));
        role.IsActive = true;
        user.Status = UserStatus.Invited;
        Assert.False(AccessRules.ToActor(user, role, Newsroom.Start).Can(Permissions.ArticleRead));
        user.Status = UserStatus.Deactivated;
        Assert.Empty(AccessRules.EffectivePermissions(user, role, Newsroom.Start));
    }

    // ---- accounts

    [Fact]
    public async Task Only_administrators_manage_accounts_and_roles()
    {
        using var room = await Newsroom.OpenAsync();
        foreach (var who in new[] { Newsroom.Reporter, Newsroom.Editor, Newsroom.Chief })
        {
            var actor = await room.As(who);
            await Expect.Refused("forbidden", () => room.Do<AccountService>(s => s.InviteAsync(actor, new(new("نام", "Name"), "a@example.org", "reporter"))));
            await Expect.Refused("forbidden", () => room.Do<AccountService>(s => s.GrantAsync(actor, who, new(Permissions.MediaManage, Reason))));
            await Expect.Refused("forbidden", () => room.Do<RoleService>(s => s.UpdateAsync(actor, "reporter", new(Active: false, Reason: Reason))));
            await Expect.Refused("forbidden", () => room.Do<AccountService>(s => s.HardDeleteAsync(actor, Newsroom.OtherReporter, Reason)));
        }
    }

    [Fact]
    public async Task The_first_administrator_is_invited_on_the_server_only_while_there_is_none()
    {
        using var room = await Newsroom.OpenAsync();
        Task<User> First(string email) => room.Ask<AccountSetup, User>(s => s.InviteFirstAdministratorAsync(new("مدیر", "Admin"), email));
        await Expect.Refused("administrator_exists", () => First("boss@example.org"));

        await room.Do<ParawNews.Data.ParawNewsDbContext>(async db =>
        {
            db.Users.Remove((await db.Users.FindAsync(Newsroom.Admin))!);
            await db.SaveChangesAsync();
        });
        await Expect.Refused("validation", () => First("no address"), "email", "val.user.email");
        await Expect.Refused("validation", () => First($"{Newsroom.Chief:N}@example.org"), "email", "val.user.emailTaken");
        var user = await First("bos@example.org");
        Assert.Equal((UserStatus.Invited, "admin"), (user.Status, user.RoleId));
        var corrected = await First("boss@example.org"); // a typing mistake does not lock everybody out
        Assert.Equal((user.Id, "boss@example.org"), (corrected.Id, await room.Email(corrected)));
        var entries = await room.Audit("user.firstAdministrator");
        Assert.Equal(2, entries.Count);
        Assert.DoesNotContain(entries, e => e.Summary.Contains('@'));

        await room.Ask<SessionService, User>(s => s.SignInAsync(new("boss@example.org", "issuer|1", true)));
        await Expect.Refused("administrator_exists", () => First("other@example.org"));
    }

    [Fact]
    public async Task An_invited_person_cannot_act_and_the_email_is_not_in_the_audit_log()
    {
        using var room = await Newsroom.OpenAsync();
        var admin = await room.As(Newsroom.Admin);
        Task<AccountView> Invite(string email, string role = "reporter") => room.Ask<AccountService, AccountView>(s => s.InviteAsync(admin, new(new("نام", "Name"), email, role)));
        var user = (await Invite("  New.Person@Example.org ")).User;
        Assert.Equal((UserStatus.Invited, "new.person@example.org"), (user.Status, await room.Email(user)));
        Assert.Null(await room.Ask<AccessService, Actor?>(s => s.FindActorAsync(user.Id)));
        await Expect.Refused("validation", () => Invite("NEW.person@example.org"), "email", "val.user.emailTaken");
        await Expect.Refused("validation", () => Invite("not an address"), "email", "val.user.email");
        await Expect.Refused("validation", () => Invite("b@example.org", "ghost"), "roleId", "val.user.role");
        Assert.DoesNotContain(await room.Audit(), e => $"{e.Summary} {e.Reason}".Contains('@'));
    }

    [Fact]
    public async Task Nobody_locks_themselves_out_and_the_last_active_administrator_stays()
    {
        using var room = await Newsroom.OpenAsync();
        var admin = await room.As(Newsroom.Admin);
        Task Change(Actor by, Guid who, UpdateUser patch) => room.Do<AccountService>(s => s.UpdateAsync(by, who, patch));
        await Expect.Refused("self_lockout", () => Change(admin, Newsroom.Admin, new(Active: false, Reason: Reason)));
        await Expect.Refused("self_lockout", () => Change(admin, Newsroom.Admin, new(RoleId: "editor", Reason: Reason)));
        var second = (await room.Ask<AccountService, AccountView>(s => s.InviteAsync(admin, new(new("نام", "Name"), "second@example.org", "admin")))).User;
        // Somebody else with the right to do it: the invited administrator does not count as a replacement.
        var other = admin with { UserId = Guid.NewGuid() };
        await Expect.Refused("last_admin", () => Change(other, Newsroom.Admin, new(Active: false, Reason: Reason)));
        await room.Do<ParawNews.Data.ParawNewsDbContext>(async db => { (await db.Users.FindAsync(second.Id))!.Status = UserStatus.Active; await db.SaveChangesAsync(); });
        await Change(other, Newsroom.Admin, new(Active: false, Reason: Reason));
    }

    [Fact]
    public async Task Role_change_and_deactivation_need_a_reason_and_work_at_once()
    {
        using var room = await Newsroom.OpenAsync();
        var admin = await room.As(Newsroom.Admin);
        Task Change(UpdateUser patch, int? revision = null) => room.Do<AccountService>(s => s.UpdateAsync(admin, Newsroom.Reporter, patch, revision));
        await Expect.Refused("validation", () => Change(new(RoleId: "editor")), "reason", "acc.val.reason");
        await Change(new(RoleId: "editor", Reason: Reason), 1);
        Assert.True((await room.As(Newsroom.Reporter)).Can(Permissions.ArticlePublish));
        await Expect.Refused("stale_revision", () => Change(new(RoleId: "reporter", Reason: Reason), 1));
        await Change(new(Active: false, Reason: Reason));
        Assert.Null(await room.Ask<AccessService, Actor?>(s => s.FindActorAsync(Newsroom.Reporter)));
        await Expect.Refused("user_deactivated", () => room.Grant(Newsroom.Reporter, Permissions.BreakingConfirm));
        await Change(new(Active: true, Reason: Reason));
        Assert.Equal(UserStatus.Active, (await room.ReadUser(Newsroom.Reporter)).Status);
        Assert.Equal(["user.activate", "user.deactivate", "user.role"], (await room.Audit("user")).Select(e => e.Action).Order());
    }

    [Fact]
    public async Task An_account_with_content_is_never_hard_deleted()
    {
        using var room = await Newsroom.OpenAsync();
        await room.Draft(Newsroom.Reporter);
        var admin = await room.As(Newsroom.Admin);
        Task Delete(Guid id, string? reason = Reason) => room.Do<AccountService>(s => s.HardDeleteAsync(admin, id, reason));
        await Expect.Refused("in_use", () => Delete(Newsroom.Reporter));
        await Expect.Refused("validation", () => Delete(Newsroom.OtherReporter, null));
        await Expect.Refused("self_lockout", () => Delete(Newsroom.Admin));
        await Delete(Newsroom.OtherReporter);
        Assert.Single(await room.Audit("user.hardDelete"));
    }

    // ---- roles

    [Fact]
    public async Task Role_changes_reach_everybody_with_that_role_at_once()
    {
        using var room = await Newsroom.OpenAsync();
        var admin = await room.As(Newsroom.Admin);
        string[] codes = [.. SeedRoles.All[0].PermissionCodes.Where(c => c != Permissions.MediaUpload), Permissions.ArticleRead];
        await Expect.Refused("validation", () => room.Do<RoleService>(s => s.UpdateAsync(admin, "reporter", new(PermissionCodes: codes))), "reason", "acc.val.reason");
        await room.Do<RoleService>(s => s.UpdateAsync(admin, "reporter", new(PermissionCodes: codes, Reason: Reason), 1));
        var reporter = await room.As(Newsroom.OtherReporter);
        Assert.True(reporter.Can(Permissions.ArticleRead));
        Assert.False(reporter.Can(Permissions.MediaUpload));
        Assert.Contains("2 people", Assert.Single(await room.Audit("role.update")).Summary);
    }

    [Fact]
    public async Task Dangerous_permissions_stay_in_the_administrator_role()
    {
        using var room = await Newsroom.OpenAsync();
        var admin = await room.As(Newsroom.Admin);
        var name = new LocalizedText("نقش", "Role", "Rolle");
        Task Create(string id, params string[] codes) => room.Do<RoleService>(s => s.CreateAsync(admin, new(id, name, codes)));
        await Expect.Refused("validation", () => Create("boss", Permissions.UserManage), "permissionCodes", "acc.val.dangerousRole");
        await Expect.Refused("validation", () => Create("boss", "root"), "permissionCodes", "acc.val.unknownPermission");
        await Expect.Refused("validation", () => Create("editor"), "id", "acc.val.roleTaken");
        await Expect.Refused("validation", () => room.Do<RoleService>(s => s.UpdateAsync(admin, "admin", new(PermissionCodes: [Permissions.UserManage], Reason: Reason))), "permissionCodes", "acc.val.adminKeepsDangerous");
        await Create("photo", Permissions.MediaManage);
    }

    [Fact]
    public async Task A_role_in_use_and_the_administrator_role_cannot_be_switched_off()
    {
        using var room = await Newsroom.OpenAsync();
        var admin = await room.As(Newsroom.Admin);
        Task SwitchOff(string id) => room.Do<RoleService>(s => s.UpdateAsync(admin, id, new(Active: false, Reason: Reason)));
        await Expect.Refused("role_in_use", () => SwitchOff("reporter"));
        await Expect.Refused("role_admin", () => SwitchOff("admin"));
        await room.Do<RoleService>(s => s.CreateAsync(admin, new("photo", new("عکاس", "Photo", "Foto"), [Permissions.MediaManage])));
        await SwitchOff("photo");
        await Expect.Refused("validation", () => room.Do<AccountService>(s => s.UpdateAsync(admin, Newsroom.Reporter, new(RoleId: "photo", Reason: Reason))), "roleId", "val.user.role");
    }
}
