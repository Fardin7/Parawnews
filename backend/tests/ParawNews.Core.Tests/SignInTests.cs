using ParawNews.Core.Common;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;
using ParawNews.Core.Rules;
using ParawNews.Core.Services;

namespace ParawNews.Core.Tests;

public class SignInTests
{
    private const string Reason = "Agreed with the chief editor";
    private static string Mail(Guid id) => $"{id:N}@example.org";
    private static Task<User> SignIn(Newsroom room, string email, string? subject = "issuer|1", bool twoFactor = true) =>
        room.Ask<SessionService, User>(s => s.SignInAsync(new(email, subject, twoFactor)));

    [Fact]
    public async Task Only_registered_and_not_deactivated_people_get_in_and_every_refusal_looks_the_same()
    {
        using var room = await Newsroom.OpenAsync();
        await Expect.Refused("invalid_credentials", () => SignIn(room, "stranger@example.org"));
        await Expect.Refused("invalid_credentials", () => SignIn(room, ""));
        var admin = await room.As(Newsroom.Admin);
        await room.Do<AccountService>(s => s.UpdateAsync(admin, Newsroom.Reporter, new(Active: false, Reason: Reason)));
        await Expect.Refused("invalid_credentials", () => SignIn(room, Mail(Newsroom.Reporter)));
        Assert.Empty(await room.Audit("session"));
    }

    [Fact]
    public async Task The_first_sign_in_accepts_the_invitation()
    {
        using var room = await Newsroom.OpenAsync();
        var admin = await room.As(Newsroom.Admin);
        var invited = (await room.Ask<AccountService, AccountView>(s => s.InviteAsync(admin, new(new("نام", "Name"), "new@example.org", "reporter")))).User;
        await SignIn(room, " New@Example.org");
        await SignIn(room, "new@example.org");
        var user = await room.ReadUser(invited.Id);
        Assert.Equal((UserStatus.Active, "issuer|1", Newsroom.Start), (user.Status, user.ExternalSubjectId, user.FirstSignInAt));
        Assert.Single(await room.Audit("user.firstSignIn"));
        Assert.Equal(2, (await room.Audit("session.login")).Count);
    }

    [Fact]
    public async Task A_linked_account_cannot_be_taken_over_with_its_address()
    {
        using var room = await Newsroom.OpenAsync();
        await SignIn(room, Mail(Newsroom.Reporter), "issuer|1");
        await Expect.Refused("invalid_credentials", () => SignIn(room, Mail(Newsroom.Reporter), "issuer|2"));
        Assert.Equal(Newsroom.Reporter, (await SignIn(room, "renamed@example.org", "issuer|1")).Id); // same person, new address there
    }

    [Fact]
    public async Task Roles_that_need_two_factor_need_it_at_sign_in_and_on_every_request()
    {
        using var room = await Newsroom.OpenAsync();
        await SignIn(room, Mail(Newsroom.Reporter), "issuer|1", twoFactor: false);
        foreach (var id in new[] { Newsroom.Editor, Newsroom.Chief, Newsroom.Admin })
            await Expect.Refused("two_factor_required", () => SignIn(room, Mail(id), $"issuer|{id}", twoFactor: false));

        Task<Actor?> Find() => room.Ask<AccessService, Actor?>(s => s.FindActorAsync(Newsroom.Reporter, hasTwoFactor: false));
        Assert.NotNull(await Find());
        var admin = await room.As(Newsroom.Admin);
        await Expect.Refused("validation", () => room.Do<RoleService>(s => s.UpdateAsync(admin, "reporter", new(RequiresTwoFactor: true))), "reason", "acc.val.reason");
        await room.Do<RoleService>(s => s.UpdateAsync(admin, "reporter", new(RequiresTwoFactor: true, Reason: Reason)));
        Assert.Null(await Find()); // the running session ends too
        await Expect.Refused("validation", () => room.Do<RoleService>(s => s.UpdateAsync(admin, "admin", new(RequiresTwoFactor: false, Reason: Reason))), "requiresTwoFactor", "acc.val.adminTwoFactor");
    }

    [Fact]
    public async Task Lists_filter_accounts_and_grants()
    {
        using var room = await Newsroom.OpenAsync();
        await room.Grant(Newsroom.Reporter, Permissions.MediaManage, Newsroom.Start.AddDays(1));
        var admin = await room.As(Newsroom.Admin);
        Task<PagedResult<AccountView>> Users(UserQuery q) => room.Ask<AccountService, PagedResult<AccountView>>(s => s.ListAsync(admin, q));
        Assert.Equal(2, (await Users(new(RoleId: "reporter"))).Total);
        var direct = Assert.Single((await Users(new(HasDirect: true))).Items);
        Assert.Equal((Newsroom.Reporter, 1), (direct.User.Id, direct.DirectCount));
        Assert.Contains(Permissions.MediaManage, direct.Permissions);
        Assert.Equal(0, (await Users(new(IsActive: false))).Total);
        room.Clock.Now += TimeSpan.FromDays(1);
        Task<PagedResult<GrantView>> Report(params GrantState[] states) => room.Ask<AccountService, PagedResult<GrantView>>(s => s.ReportGrantsAsync(admin, new(states)));
        Assert.Equal((0, 1), ((await Report(GrantState.Active)).Total, (await Report(GrantState.Expired)).Total));
        Assert.Equal(1, (await room.Ask<RoleService, IReadOnlyList<RoleView>>(s => s.ListAsync(admin))).Single(r => r.Role.Id == "admin").UserCount);
    }

    [Fact]
    public async Task A_switch_never_makes_a_missing_integration_work()
    {
        using var room = await Newsroom.OpenAsync();
        var admin = await room.As(Newsroom.Admin);
        await Expect.Refused("not_connected", () => room.Do<FeatureFlagService>(s => s.SetAsync(admin, "fileStorage", true)));
        await Expect.Refused("not_found", () => room.Do<FeatureFlagService>(s => s.SetAsync(admin, "teleport", true)));
        Assert.All(await room.Ask<FeatureFlagService, IReadOnlyList<(FeatureFlag Flag, bool IsOn)>>(s => s.ListAsync(admin)), f => Assert.False(f.IsOn));
    }
}
