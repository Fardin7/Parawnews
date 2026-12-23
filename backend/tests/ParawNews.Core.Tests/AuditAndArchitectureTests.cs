using System.Reflection;
using Microsoft.EntityFrameworkCore;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Services;
using ParawNews.Data;

namespace ParawNews.Core.Tests;

public class AuditAndArchitectureTests
{
    [Fact]
    public async Task The_audit_log_says_who_when_what_and_is_filtered()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.InReview(Newsroom.Reporter);
        await room.Save(Newsroom.Editor, id, Language.En, Newsroom.Text("en"));
        room.Clock.Now += TimeSpan.FromDays(1);
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Approve));
        var chief = await room.As(Newsroom.Chief);
        Task<PagedResult<AuditLogEntry>> Query(AuditFilter f) => room.Ask<AuditService, PagedResult<AuditLogEntry>>(s => s.QueryAsync(chief, f));
        var newest = (await Query(new())).Items[0];
        Assert.Equal((Newsroom.Editor, "editor", "article.approve", id.ToString(), room.Clock.Now), (newest.ActorId, newest.ActorRoleId, newest.Action, newest.EntityId, newest.At));
        Assert.Equal(1, (await Query(new() { From = room.Clock.Now })).Total);
        Assert.Equal(1, (await Query(new() { Action = "translation", ActorId = Newsroom.Editor })).Total);
        Assert.Contains((await Query(new() { EntityId = id.ToString() })).Items, e => e.EntityType == "translation"); // a story's log includes its languages
        Assert.Single((await Query(new() { PageSize = 1, Page = 2 })).Items);
        var reporter = await room.As(Newsroom.Reporter);
        await Expect.Refused("forbidden", () => room.Do<AuditService>(s => s.QueryAsync(reporter, new())));
    }

    [Fact]
    public async Task A_refused_action_leaves_no_trace_in_the_data()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.InReview(Newsroom.Editor);
        var (log, versions) = ((await room.Audit()).Count, (await room.Versions(id)).Count);
        await Expect.Refused("own_story", () => room.Move(Newsroom.Editor, id, new(ArticleAction.Approve)));
        Assert.Equal((log, versions), ((await room.Audit()).Count, (await room.Versions(id)).Count));
    }

    [Fact]
    public async Task The_database_refuses_to_change_history()
    {
        using var room = await Newsroom.OpenAsync();
        await room.Draft(Newsroom.Reporter);
        await Assert.ThrowsAsync<InvalidOperationException>(() => room.Do<ParawNewsDbContext>(async db => { (await db.AuditLog.FirstAsync()).Summary = "nothing happened"; await db.SaveChangesAsync(); }));
        await Assert.ThrowsAsync<InvalidOperationException>(() => room.Do<ParawNewsDbContext>(async db => { db.Remove(await db.AuditLog.FirstAsync()); await db.SaveChangesAsync(); }));
        await Assert.ThrowsAsync<InvalidOperationException>(() => room.Do<ParawNewsDbContext>(async db => { (await db.ArticleVersions.FirstAsync()).SnapshotJson = "{}"; await db.SaveChangesAsync(); }));
    }

    [Fact]
    public void The_audit_interface_can_only_append_and_read() =>
        Assert.Equal(["Append", "QueryAsync"], typeof(IAuditLog).GetMethods().Select(m => m.Name).Order());

    [Fact]
    public void The_core_knows_no_web_and_no_database()
    {
        var names = typeof(DomainException).Assembly.GetReferencedAssemblies().Select(a => a.Name!).ToList();
        Assert.DoesNotContain(names, n => n.StartsWith("Microsoft.AspNetCore") || n.StartsWith("Microsoft.EntityFrameworkCore") || n.StartsWith("ParawNews."));
    }

    /// <summary>Every public operation of every service takes the acting person first, so a permission check cannot be forgotten silently. Signing in is the exception: it finds that person.</summary>
    [Fact]
    public void Every_service_operation_knows_who_is_asking()
    {
        var services = typeof(ArticleService).Assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false, Namespace: "ParawNews.Core.Services" } && t.Name.EndsWith("Service") && t != typeof(AccessService)).ToList();
        Assert.Equal(14, services.Count);
        foreach (var method in services.SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Instance)).Where(m => m.DeclaringType != typeof(object) && m.Name != nameof(SessionService.SignInAsync)))
            Assert.True(method.GetParameters().FirstOrDefault()?.ParameterType == typeof(Security.Actor), $"{method.DeclaringType!.Name}.{method.Name}");
    }

    [Fact]
    public async Task Somebody_without_any_permission_can_do_nothing()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        var nobody = new Security.Actor(Guid.NewGuid(), "none", true, new HashSet<string>(), new HashSet<Language>(Languages.All));
        var name = new LocalizedText("نام", "Name", "Name");
        await Expect.Refused("not_found", () => room.Do<ArticleService>(s => s.GetAsync(nobody, id)));
        Func<Task>[] writes =
        [
            () => room.Do<ArticleService>(s => s.CreateAsync(nobody, new(["tech"]))),
            () => room.Do<ArticleService>(s => s.HardDeleteAsync(nobody, id, "Because I can")),
            () => room.Do<AccountService>(s => s.InviteAsync(nobody, new(name, "x@example.org", "admin"))),
            () => room.Do<AccountService>(s => s.UpdateAsync(nobody, Newsroom.Reporter, new(RoleId: "admin", Reason: "Because I can"))),
            () => room.Do<RoleService>(s => s.CreateAsync(nobody, new("x", name, []))),
            () => room.Do<SectionService>(s => s.CreateAsync(nobody, new(name, "x"))),
            () => room.Do<ContentTypeService>(s => s.CreateAsync(nobody, new(name, "x"))),
            () => room.Do<PlaceService>(s => s.CreateAsync(nobody, new(name, "x", 1, 1))),
            () => room.Do<MediaService>(s => s.UpdateAsync(nobody, Newsroom.Image, new(Credit: "Me"))),
            () => room.Do<FeatureFlagService>(s => s.SetAsync(nobody, "fileStorage", true)),
            () => room.Do<AccountService>(s => s.ListAsync(nobody, new())),
            () => room.Do<AccountService>(s => s.ReportGrantsAsync(nobody, new([]))),
            () => room.Do<AuditService>(s => s.QueryAsync(nobody, new())),
        ];
        foreach (var write in writes) await Expect.Refused("forbidden", write);
    }
}
