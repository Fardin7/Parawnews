using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Services;
using ParawNews.Core.Tests;
using ParawNews.Data;

namespace ParawNews.SqlServer.Tests;

public class MigrationTests
{
    /// <summary>Needs no server: it compares files.</summary>
    [Xunit.Fact]
    public void Model_migration_and_script_belong_together()
    {
        using var db = new ParawNewsDbContext(new DbContextOptionsBuilder<ParawNewsDbContext>().UseSqlServer("Server=nowhere").Options);
        Assert.False(db.Database.HasPendingModelChanges(), "The model changed: write a migration (backend/database/README.md).");
        var script = db.GetService<IMigrator>().GenerateScript(options: MigrationsSqlGenerationOptions.Idempotent);
        Assert.True(Lines(script).SequenceEqual(Lines(Server.Script("01-tables.sql"))), "database/01-tables.sql is not up to date (backend/database/README.md).");

        static IEnumerable<string> Lines(string text) => text.TrimStart('\uFEFF').Split('\n').Select(l => l.TrimEnd()).Where(l => l.Length > 0);
    }

    [Fact]
    public async Task The_script_can_run_again_on_a_database_with_stories()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        Server.Run(room.Target.ConnectionString!, Server.Script("01-tables.sql"));
        Assert.Equal("Headline fa", (await room.Read(id)).Translation(Language.Fa).Headline);
        Assert.Single(await room.Show(Newsroom.Editor, id));
        await room.Do<ParawNewsDbContext>(async db => Assert.Empty(await db.Database.GetPendingMigrationsAsync()));
    }

    [Fact]
    public async Task An_api_does_not_start_on_an_old_database_and_does_not_change_it()
    {
        using var database = new TestDatabase(withTables: false);
        await using var services = new ServiceCollection().AddParawNewsDatabase(DatabaseTarget.SqlServer(database.Address)).BuildServiceProvider();
        await using var scope = services.CreateAsyncScope();
        Assert.Contains("_Initial", (await Assert.ThrowsAsync<InvalidOperationException>(() => DatabaseStart.PrepareAsync(scope.ServiceProvider))).Message);
        Assert.Empty(Server.Read(database.Address, "SELECT name FROM sys.tables"));
    }

    [Fact]
    public async Task Persian_text_comes_back_exactly()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Draft(Newsroom.Reporter);
        // Zero-width non-joiner, Persian and Arabic letters that look alike, digits, a symbol outside the basic plane.
        const string text = "می‌خواهد «کرمانشاه» ي ك ۱۴۰۵ é 📰";
        await room.Save(Newsroom.Reporter, id, Language.Fa, new() { Headline = text, BodyHtml = $"<p>{text}</p>" });
        var story = (await room.Read(id)).Translation(Language.Fa);
        Assert.Equal((text, $"<p>{text}</p>"), (story.Headline, story.BodyHtml));
        var actor = await room.As(Newsroom.Reporter);
        Assert.Single((await room.Ask<ArticleService, PagedResult<Core.Entities.Article>>(s => s.ListAsync(actor, new ArticleQuery { Search = "كرمانشاه" }))).Items);
    }

    /// <summary>Really at the same time: exactly one save wins, the others are told to reload, and nothing is half written.</summary>
    [Fact]
    public async Task Of_many_people_saving_at_once_one_wins()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter);
        var (revision, versions) = ((await room.Read(id)).Revision, (await room.Versions(id)).Count);
        var saves = await Task.WhenAll(Enumerable.Range(0, 8).Select(i => Task.Run(async () =>
        {
            try { await room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = $"Writer {i}" }, revision: revision); return "saved"; }
            catch (DomainException refused) { return refused.Violation.Code; }
        })));
        Assert.Single(saves, "saved");
        Assert.All(saves, s => Assert.Contains(s, new[] { "saved", "stale_revision" }));
        Assert.Equal((revision + 1, versions + 1), ((await room.Read(id)).Revision, (await room.Versions(id)).Count));
    }
}
