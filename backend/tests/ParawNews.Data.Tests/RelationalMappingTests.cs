using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Abstractions;
using ParawNews.Data;
using ParawNews.Data.Seed;

namespace ParawNews.Data.Tests;

/// <summary>
/// The in-memory provider checks no keys and no uniqueness, so the same mapping also runs on SQLite (in memory, tests
/// only). It does not replace the run against a real SQL Server before go-live.
/// </summary>
public sealed class RelationalMappingTests : IDisposable
{
    private readonly SqliteConnection _connection = new("DataSource=:memory:");
    private static readonly Guid User = Guid.NewGuid(), Story = Guid.NewGuid();

    public RelationalMappingTests()
    {
        _connection.Open();
        using var db = Open();
        db.Database.EnsureCreated();
        new DatabaseSeeder(db, TimeProvider.System).SeedAsync().GetAwaiter().GetResult();
        db.Users.Add(Person(User, "a@example.org"));
        db.Articles.Add(NewStory(Story, "first"));
        db.SaveChanges();
    }

    private ParawNewsDbContext Open() => new(new DbContextOptionsBuilder<ParawNewsDbContext>().UseSqlite(_connection).Options);

    private static User Person(Guid id, string email) => new() { Id = id, DisplayName = new("نام", "Name"), SealedEmail = email, EmailFingerprint = email, RoleId = "editor", ReviewLanguages = [Language.Fa, Language.De] };

    private static Article NewStory(Guid id, string slug) => new()
    {
        Id = id, Slug = slug, TypeId = "news", PlaceId = "berlin", AuthorId = User, CreatedById = User, Tags = ["a", "b"],
        UpdatedAt = new(2027, 1, 10, 12, 0, 0, TimeSpan.FromHours(3.5)),
        Sections = [new() { ArticleId = id, SectionId = "politics" }],
        Translations = [.. Languages.All.Select(l => new ArticleTranslation { ArticleId = id, Language = l, Headline = l.Code() })],
        Sources = [new() { Id = Guid.NewGuid(), ArticleId = id, Label = new("منبع") }],
    };

    private void Refused(Action<ParawNewsDbContext> change)
    {
        using var db = Open();
        change(db);
        Assert.ThrowsAny<DbUpdateException>(() => db.SaveChanges());
    }

    [Fact]
    public void A_story_is_read_back_as_written()
    {
        using var db = Open();
        var story = db.Articles.AsNoTracking().Include(a => a.Translations).Include(a => a.Sources).Single();
        Assert.Equal(["a", "b"], story.Tags);
        Assert.Equal("de", story.Translation(Language.De).Headline);
        Assert.Equal(["", "", ""], story.Translation(Language.De).KeyPoints);
        Assert.Equal(new LocalizedText("منبع"), story.Sources[0].Label);
        Assert.Equal(new DateTimeOffset(2027, 1, 10, 8, 30, 0, TimeSpan.Zero), story.UpdatedAt); // always UTC
        Assert.NotNull(story.Breaking.TickerLabel);
        Assert.NotNull(story.LastReview);
        Assert.Equal([Language.Fa, Language.De], db.Users.Single().ReviewLanguages);
        Assert.InRange(db.Places.Single(p => p.Id == "kermanshah").Longitude, 47m, 47.1m);
    }

    [Fact]
    public void Addresses_emails_and_version_numbers_are_unique()
    {
        Refused(db => db.Articles.Add(NewStory(Guid.NewGuid(), "first")));
        Refused(db => db.Users.Add(Person(Guid.NewGuid(), "a@example.org")));
        Refused(db => db.Places.Add(new Place { Id = "x", Slug = "berlin" }));
        Refused(db => { for (var i = 0; i < 2; i++) db.ArticleVersions.Add(new() { Id = Guid.NewGuid(), ArticleId = Story, Number = 1, CreatedById = User }); });
    }

    [Fact]
    public void Links_point_at_something_that_exists()
    {
        Refused(db => { var s = NewStory(Guid.NewGuid(), "x"); s.TypeId = "ghost"; db.Articles.Add(s); });
        Refused(db => { var s = NewStory(Guid.NewGuid(), "x"); s.PlaceId = "ghost"; db.Articles.Add(s); });
        Refused(db => { var s = NewStory(Guid.NewGuid(), "x"); s.Sections[0].SectionId = "ghost"; db.Articles.Add(s); });
        Refused(db => db.UserPermissionGrants.Add(new() { Id = Guid.NewGuid(), UserId = User, PermissionCode = "ghost" }));
    }

    [Fact]
    public void What_is_in_use_cannot_be_deleted()
    {
        using var db = Open();
        foreach (var sql in new[] { "DELETE FROM Places WHERE Id = 'berlin'", "DELETE FROM Roles WHERE Id = 'editor'", "DELETE FROM Users" })
            Assert.Throws<SqliteException>(() => db.Database.ExecuteSqlRaw(sql));
    }

    [Fact]
    public async Task The_slower_of_two_saves_is_refused()
    {
        using var one = Open();
        using var two = Open();
        var (a, b) = (one.Articles.Single(), two.Articles.Single());
        a.Revision++;
        b.Revision++;
        await ((IUnitOfWork)one).SaveChangesAsync();
        Assert.Equal("stale_revision", (await Assert.ThrowsAsync<DomainException>(() => ((IUnitOfWork)two).SaveChangesAsync())).Violation.Code);
    }

    [Fact]
    public async Task Repository_queries_translate_to_SQL()
    {
        using var db = Open();
        var repository = new Repositories.ArticleRepository(db);
        var found = await repository.ListAsync(new ArticleFilter
        {
            VisibleToAuthorId = User, Statuses = [ArticleStatus.Draft], SectionIds = ["politics"], TypeId = "news", PlaceId = "berlin", AuthorId = User, IsBreaking = false,
            UpdatedFrom = new(2027, 1, 10, 8, 30, 0, TimeSpan.Zero), UpdatedTo = new(2027, 1, 10, 8, 30, 0, TimeSpan.Zero),
        }, default);
        Assert.Equal(3, Assert.Single(found).Translations.Count);
        Assert.NotNull(await repository.FindAsync(Story, default));
        Assert.Equal(0, await new Repositories.ArticleVersionRepository(db).LastNumberAsync(Story, default));
        Assert.True(await new Repositories.UserRepository(db).HasContentAsync(User, default));
        var log = new Repositories.AuditLogRepository(db);
        log.Append(new() { Id = Guid.NewGuid(), At = DateTimeOffset.UtcNow, Action = "article.create", EntityType = "article", EntityId = $"{Story}:de" });
        await db.SaveChangesAsync();
        Assert.Equal(1, (await log.QueryAsync(new AuditFilter { Action = "article", EntityId = Story.ToString(), From = DateTimeOffset.UtcNow.AddDays(-1) }, default)).Total);
    }

    public void Dispose() => _connection.Dispose();
}
