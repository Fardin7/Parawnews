using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Publishing;
using ParawNews.Core.Security;
using ParawNews.Core.Services;
using ParawNews.Data;
using ParawNews.Data.Repositories;
using ParawNews.Data.Seed;

namespace ParawNews.Core.Tests;

/// <summary>
/// A whole newsroom without any web layer: the real services and repositories on an in-memory database, with a clock the
/// test moves. Every call gets its own scope, as every web request will.
/// </summary>
public sealed class Newsroom : IDisposable
{
    public static readonly DateTimeOffset Start = new(2027, 1, 10, 8, 0, 0, TimeSpan.Zero);
    public static readonly Guid Reporter = Id(1), OtherReporter = Id(2), Editor = Id(3), GermanEditor = Id(4), Chief = Id(5), Admin = Id(6), Image = Id(100);

    public static readonly string Key = SecretBox.NewKey();
    public static readonly SecretBox Box = new(new Dictionary<string, string> { ["test"] = Key }, "test");

    private readonly ServiceProvider _services;
    public TestClock Clock { get; } = new();

    /// <summary>Set by ParawNews.SqlServer.Tests, which runs the same tests on a real SQL Server.</summary>
    public static Func<(DatabaseTarget Target, Action? Drop)>? NewDatabase { get; set; }
    private readonly Action? _drop;
    public DatabaseTarget Target { get; }

    private Newsroom(string? file)
    {
        var database = Guid.NewGuid().ToString();
        (Target, _drop) = file is not null ? (DatabaseTarget.SqliteFile(file), null) : NewDatabase?.Invoke() ?? (DatabaseTarget.InMemory, null);
        var services = new ServiceCollection()
            .AddSingleton<TimeProvider>(Clock)
            .AddSingleton<IRichTextSanitizer, FakeSanitizer>().AddSingleton(Box)
            .AddParawNewsDatabase(Target).AddParawNewsRepositories().AddParawNewsEditorialServices()
            .AddScoped<IPublishedContent, PublishedContent>();
        if (Target == DatabaseTarget.InMemory) services.AddDbContext<ParawNewsDbContext>(o => o.UseInMemoryDatabase(database));
        _services = services.BuildServiceProvider(new ServiceProviderOptions { ValidateScopes = true, ValidateOnBuild = true });
    }

    /// <param name="file">A SQLite file that another host reads too; null = in memory.</param>
    public static async Task<Newsroom> OpenAsync(string? file = null)
    {
        var room = new Newsroom(file);
        using (var scope = room._services.CreateScope()) await DatabaseStart.PrepareAsync(scope.ServiceProvider);
        await room.Do<DatabaseSeeder>(s => s.SeedAsync());
        await room.Do<ParawNewsDbContext>(async db =>
        {
            db.Users.AddRange(
                Person(Reporter, SeedRoles.Reporter), Person(OtherReporter, SeedRoles.Reporter),
                Person(Editor, SeedRoles.Editor, Language.Fa, Language.En), Person(GermanEditor, SeedRoles.Editor, Language.De),
                Person(Chief, SeedRoles.Chief, Language.Fa, Language.En, Language.De), Person(Admin, SeedRoles.Administrator));
            db.Media.Add(new MediaAsset
            {
                Id = Image, Url = "/media/1.jpg", FileName = "1.jpg", MimeType = "image/jpeg", Alt = new("خیابان خیس در برلین"), Caption = new("برلین"),
                Credit = "Sample", UploadedById = Editor, CreatedAt = Start,
            });
            await db.SaveChangesAsync();
        });
        return room;
    }

    public static User Person(Guid id, string role, params Language[] reviews)
    {
        var user = NewPerson(id, role, reviews);
        new EmailVault(Box).Set(user, $"{id:N}@example.org");
        return user;
    }

    private static User NewPerson(Guid id, string role, Language[] reviews) => new()
    {
        Id = id, DisplayName = new($"{role} {id:N}"[^8..], "Test person", "Testperson"), RoleId = role, Status = UserStatus.Active,
        ReviewLanguages = [.. reviews], CreatedAt = Start, FirstSignInAt = Start,
    };

    private static Guid Id(int n) => new(n, 0, 0, new byte[8]);

    // ---- calls

    public async Task<T> Ask<TService, T>(Func<TService, Task<T>> call) where TService : notnull
    {
        await using var scope = _services.CreateAsyncScope();
        return await call(scope.ServiceProvider.GetRequiredService<TService>());
    }

    public Task Do<TService>(Func<TService, Task> call) where TService : notnull => Ask<TService, bool>(async s => { await call(s); return true; });

    /// <summary>The person as the server sees them now: loaded and computed again for every call.</summary>
    public async Task<Actor> As(Guid userId) => await Ask<AccessService, Actor?>(s => s.FindActorAsync(userId)) ?? throw new InvalidOperationException("Not active");

    public Task<Article> Read(Guid id) => Ask<IArticleRepository, Article>(async r => (await r.FindReadOnlyAsync(id))!);
    public Task<User> ReadUser(Guid id) => Ask<IUserRepository, User>(async r => (await r.FindAsync(id))!);
    public Task<string> Email(User user) => Ask<EmailVault, string>(v => Task.FromResult(v.Read(user)));

    public async Task<IReadOnlyList<ShownSource>> Show(Guid who, Guid id, Guid? version = null, Guid? correction = null)
    {
        var actor = await As(who);
        return await Ask<ConfidentialSourceService, IReadOnlyList<ShownSource>>(s => s.ShowAsync(actor, id, version, correction));
    }

    public Task<IReadOnlyList<ArticleVersion>> Versions(Guid id) => Ask<IArticleVersionRepository, IReadOnlyList<ArticleVersion>>(r => r.ListAsync(id));

    public async Task<IReadOnlyList<AuditLogEntry>> Audit(string? action = null) =>
        (await Ask<IAuditLog, PagedResult<AuditLogEntry>>(l => l.QueryAsync(new AuditFilter { Action = action, PageSize = 1000 }))).Items;

    // ---- stories

    public async Task<Guid> Draft(Guid author, bool breaking = false)
    {
        var actor = await As(author);
        return (await Ask<ArticleService, Article>(s => s.CreateAsync(actor, new CreateArticle(["politics"], "news", "berlin", breaking)))).Id;
    }

    /// <summary>A draft with everything a review needs.</summary>
    public async Task<Guid> ReadyDraft(Guid author, bool breaking = false)
    {
        var id = await Draft(author, breaking);
        await Save(author, id, Language.Fa, Text("fa"));
        await Update(author, id, new UpdateArticle
        {
            Sources = [new(null, new("شهرداری", "City", "Stadt"), "https://example.org/a"), new(null, new("منبع محرمانه"), null, true, "phone")],
            Images = [new(Image)],
        });
        return id;
    }

    public async Task<Guid> InReview(Guid author)
    {
        var id = await ReadyDraft(author);
        await Move(author, id, new(Rules.ArticleAction.Submit));
        return id;
    }

    public async Task<Guid> Approved(Guid author)
    {
        var id = await InReview(author);
        await Move(Editor == author ? Chief : Editor, id, new(Rules.ArticleAction.Approve));
        return id;
    }

    public async Task<Guid> Published(Guid author)
    {
        var id = await Approved(author);
        await Move(Editor, id, new(Rules.ArticleAction.Publish));
        return id;
    }

    /// <summary>Writes a language, asks for its review and approves it.</summary>
    public async Task ApproveLanguage(Guid id, Language language, Guid writer, Guid reviewer)
    {
        await Save(writer, id, language, Text(language.Code()));
        await MoveLanguage(writer, id, language, Rules.TranslationAction.RequestReview);
        await MoveLanguage(reviewer, id, language, Rules.TranslationAction.Approve);
    }

    public static SaveTranslation Text(string mark) => new()
    {
        Headline = $"Headline {mark}", Standfirst = $"Standfirst {mark}", KeyPoints = ["one", "two", "three"], BodyHtml = $"<p>Body {mark}</p>",
    };

    public async Task<Article> Save(Guid who, Guid id, Language language, SaveTranslation text, bool autosave = false, int? revision = null)
    {
        var actor = await As(who);
        return await Ask<ArticleService, Article>(s => s.SaveTranslationAsync(actor, id, language, text, autosave, revision));
    }

    public async Task<Article> Update(Guid who, Guid id, UpdateArticle patch, int? revision = null)
    {
        var actor = await As(who);
        return await Ask<ArticleService, Article>(s => s.UpdateAsync(actor, id, patch, revision));
    }

    public async Task<Article> Move(Guid who, Guid id, Rules.TransitionRequest request)
    {
        var actor = await As(who);
        return await Ask<WorkflowService, Article>(s => s.TransitionAsync(actor, id, request));
    }

    public async Task<Article> MoveLanguage(Guid who, Guid id, Language language, Rules.TranslationAction action, string? comment = null)
    {
        var actor = await As(who);
        return await Ask<WorkflowService, Article>(s => s.TransitionTranslationAsync(actor, id, language, action, comment));
    }

    public async Task<Article> Propose(Guid who, Guid id, ProposeCorrection correction)
    {
        var actor = await As(who);
        return await Ask<CorrectionService, Article>(s => s.ProposeAsync(actor, id, correction));
    }

    /// <summary>Decides about the correction that is open now.</summary>
    public async Task<Article> Decide(Guid who, Guid id, Rules.CorrectionAction action, string? comment = null)
    {
        var actor = await As(who);
        var last = (await Read(id)).CorrectionProposals.MaxBy(p => p.ProposedAt)!;
        return await Ask<CorrectionService, Article>(s => s.TransitionAsync(actor, id, last.Id, action, comment));
    }

    public async Task<UserPermissionGrant> Grant(Guid user, string code, DateTimeOffset? expires = null)
    {
        var admin = await As(Admin);
        return (await Ask<AccountService, GrantView>(s => s.GrantAsync(admin, user, new NewGrant(code, "Needed for the weekend", expires)))).Grant;
    }

    public void Dispose()
    {
        _services.Dispose();
        _drop?.Invoke();
    }

    public sealed class TestClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = Start;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    /// <summary>Stands in for the Phase 2 sanitiser: proves that the text goes through it.</summary>
    private sealed class FakeSanitizer : IRichTextSanitizer
    {
        public string Sanitize(string html) => html.Replace("<script>", "", StringComparison.Ordinal);
    }
}

public static class Expect
{
    /// <summary>The call must be refused with exactly this code (and this field error).</summary>
    public static async Task<Violation> Refused(string code, Func<Task> call, string? field = null, string? key = null)
    {
        var violation = (await Assert.ThrowsAsync<DomainException>(call)).Violation;
        Assert.Equal(code, violation.Code);
        if (field is not null) Assert.Equal(key, violation.Errors?.GetValueOrDefault(field));
        return violation;
    }
}
