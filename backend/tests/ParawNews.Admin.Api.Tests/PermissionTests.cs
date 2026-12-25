using System.Net;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using ParawNews.Admin.Api.Security;
using ParawNews.Core.Security;

using ParawNews.ContractTesting;

namespace ParawNews.Admin.Api.Tests;

public sealed class PermissionTests(Newsroom newsroom) : IClassFixture<Newsroom>
{
    [Fact]
    public async Task There_is_one_policy_for_each_of_the_27_permissions()
    {
        var policies = newsroom.Services.GetRequiredService<IAuthorizationPolicyProvider>();
        Assert.Equal(27, Permissions.Codes.Count);
        foreach (var code in Permissions.Codes)
            Assert.Equal([code], (await policies.GetPolicyAsync(code))!.Requirements.OfType<PermissionRequirement>().Single().AnyOf);
        Assert.Throws<ArgumentException>(() => new Microsoft.AspNetCore.Builder.RouteHandlerBuilder([]).Needs("no.such.permission"));
    }

    /// <summary>Every operation of the contract, for every sample role: without one of its permissions the answer is 403.</summary>
    [Theory]
    [InlineData(Newsroom.Neda, "reporter")]
    [InlineData(Newsroom.Lena, "editor")]
    [InlineData(Newsroom.Maria, "chief")]
    [InlineData(Newsroom.Admin, "admin")]
    public async Task Without_the_permission_every_operation_refuses(string email, string role)
    {
        var person = await newsroom.SignInAsync(email);
        var own = SeedRoles.All.Single(r => r.Id == role).PermissionCodes;
        foreach (var operation in OpenApiContract.Operations.Where(o => o.Permissions.Length > 0))
        {
            var allowed = operation.Permissions.Any(own.Contains);
            // Ids that do not exist: whoever passes the gate gets another refusal, and nothing changes.
            var answer = await person.SendAsync(operation.Method, Regex.Replace(operation.Path, @"\{\w+\}", "x"), operation.Method is "GET" or "DELETE" ? null : new { });
            Assert.True(allowed != (answer.Status == HttpStatusCode.Forbidden), $"{operation.Id} as {role}: {(int)answer.Status}");
        }
    }

    [Fact]
    public async Task A_reporter_can_neither_see_nor_edit_a_draft_of_somebody_else()
    {
        var neda = await newsroom.SignInAsync(Newsroom.Neda);
        var theirs = await newsroom.StoryAsync("article-d2");
        Assert.DoesNotContain((await neda.GetAsync("/articles?pageSize=100")).Ok["items"]!.AsArray(), a => (string)a!["id"]! == theirs.Id.ToString());
        foreach (var answer in new[]
        {
            await neda.GetAsync($"/articles/{theirs.Id}"),
            await neda.PatchAsync($"/articles/{theirs.Id}", new { tags = new[] { "x" } }),
            await neda.PutAsync($"/articles/{theirs.Id}/translations/fa", new { headline = "x" }),
            await neda.PostAsync($"/articles/{theirs.Id}/transitions", new { action = "submit" }),
            await neda.GetAsync($"/articles/{theirs.Id}/versions"),
        }) Assert.Contains(answer.Status, new[] { HttpStatusCode.NotFound, HttpStatusCode.Forbidden });
        Assert.Equal(theirs.Revision, (await newsroom.StoryAsync("article-d2")).Revision);
    }

    [Fact]
    public async Task A_reporter_can_neither_publish_nor_grant_permissions()
    {
        var neda = await newsroom.SignInAsync(Newsroom.Neda);
        var own = await newsroom.StoryAsync("article-d1");
        foreach (var action in new[] { "approve", "publish", "schedule", "publish_languages", "unpublish" })
            Assert.Contains((await neda.PostAsync($"/articles/{own.Id}/transitions", new { action, reason = "Just trying", scheduledAt = DateTimeOffset.UtcNow.AddHours(1) })).Code, new[] { "forbidden", "transition_not_allowed" });
        Assert.Equal(HttpStatusCode.Forbidden, (await neda.PostAsync($"/users/{neda.Id}/permission-grants", new { permissionCode = "article.publish", reason = "I would like to" })).Status);
        Assert.Equal(own.Revision, (await newsroom.StoryAsync("article-d1")).Revision);

        // Also not when the story is ready for it.
        var arash = await newsroom.SignInAsync(Newsroom.Arash);
        Assert.Equal(HttpStatusCode.Forbidden, (await arash.PostAsync($"/articles/{(await newsroom.StoryAsync("article-d2")).Id}/transitions", new { action = "approve" })).Status);
    }

    [Fact]
    public async Task Confidential_sources_and_addresses_reach_only_those_who_may_see_them()
    {
        var story = await newsroom.StoryAsync("article-d2");
        var (admin, lena) = (await newsroom.SignInAsync(Newsroom.Admin), await newsroom.SignInAsync(Newsroom.Lena));
        const string secret = "Baker in district 12";
        // Lena sees that there is one. What it says takes a second step, and that is written down.
        var seen = (await lena.GetAsync($"/articles/{story.Id}")).Ok;
        Assert.Single(seen["sources"]!.AsArray(), s => (bool)s!["confidential"]!);
        Assert.DoesNotContain(secret, seen.ToJsonString());
        var before = await newsroom.InDatabaseAsync(db => db.AuditLog.CountAsync(e => e.Action == "source.view"));
        Assert.Contains(secret, (await lena.PostAsync($"/articles/{story.Id}/confidential-sources", new { })).Ok.ToJsonString());
        Assert.Equal(before + 1, await newsroom.InDatabaseAsync(db => db.AuditLog.CountAsync(e => e.Action == "source.view" && e.ActorId == Guid.Parse(lena.Id))));
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsync($"/articles/{story.Id}/confidential-sources", new { })).Status);
        Assert.DoesNotContain(secret, (await admin.GetAsync($"/articles/{story.Id}")).Ok.ToJsonString());
        var version = (await admin.GetAsync($"/articles/{story.Id}/versions")).Ok[0]!["id"];
        Assert.DoesNotContain(secret, (await admin.GetAsync($"/articles/{story.Id}/versions/{version}")).Ok.ToJsonString());
        Assert.DoesNotContain("@", (await lena.GetAsync("/people")).Ok.ToJsonString());
    }

    [Fact]
    public async Task A_change_of_rights_works_at_once_for_a_session_that_is_open()
    {
        await using var own = new Newsroom();
        var (admin, arash) = (await own.SignInAsync(Newsroom.Admin), await own.SignInAsync(Newsroom.Arash));
        Assert.Equal(HttpStatusCode.Forbidden, (await arash.GetAsync("/audit-log")).Status);
        var grant = (await admin.PostAsync($"/users/{arash.Id}/permission-grants", new { permissionCode = "auditlog.view", reason = "Checks the December corrections" })).Ok;
        Assert.Equal(HttpStatusCode.OK, (await arash.GetAsync("/audit-log")).Status);
        _ = (await admin.PostAsync($"/users/{arash.Id}/permission-grants/{grant["id"]}/removal", new { reason = "The check is finished" })).Ok;
        Assert.Equal(HttpStatusCode.Forbidden, (await arash.GetAsync("/audit-log")).Status);

        _ = (await admin.PatchAsync($"/users/{arash.Id}", new { active = false, reason = "Left the newsroom" })).Ok;
        Assert.Equal(HttpStatusCode.Unauthorized, (await arash.GetAsync("/articles")).Status);
        Assert.Equal(HttpStatusCode.Unauthorized, (await own.Anonymous().PostAsync("/auth/session", new { username = Newsroom.Arash, password = "any" })).Status);
    }

    [Fact]
    public async Task Accounts_exist_only_by_invitation()
    {
        await using var own = new Newsroom();
        var stranger = own.Anonymous();
        Assert.Equal("invalid_credentials", (await stranger.PostAsync("/auth/session", new { username = "sara@paranews.example", password = "any" })).Code);
        var admin = await own.SignInAsync(Newsroom.Admin);
        var invited = (await admin.PostAsync("/users", new { displayName = new { fa = "سارا", en = "Sara", de = "Sara" }, email = "Sara@paranews.example", roleId = "reporter", reviewLanguages = Array.Empty<string>() })).Ok;
        Assert.Equal("invited", (string)invited["status"]!);
        await stranger.SignInAsync("sara@paranews.example");
        Assert.Equal("active", (string)(await stranger.GetAsync("/auth/me")).Ok["status"]!);
    }
}
