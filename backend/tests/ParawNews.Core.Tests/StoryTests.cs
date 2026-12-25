using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Services;

namespace ParawNews.Core.Tests;

public class StoryTests
{
    // ---- ownership

    [Fact]
    public async Task A_reporter_does_not_even_learn_that_a_foreign_story_exists()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter);
        var other = await room.As(Newsroom.OtherReporter);
        await Expect.Refused("not_found", () => room.Do<ArticleService>(s => s.GetAsync(other, id)));
        await Expect.Refused("not_found", () => room.Save(Newsroom.OtherReporter, id, Language.Fa, Newsroom.Text("x")));
        await Expect.Refused("not_found", () => room.Update(Newsroom.OtherReporter, id, new() { SectionIds = ["tech"] }));
        await Expect.Refused("not_found", () => room.Move(Newsroom.OtherReporter, id, new(ArticleAction.Submit)));
        await Expect.Refused("not_found", () => room.Do<VersionService>(s => s.ListAsync(other, id)));
        Assert.Empty((await room.Ask<ArticleService, PagedResult<Article>>(s => s.ListAsync(other, new()))).Items);
        await Expect.Refused("not_found", () => room.Do<ArticleService>(s => s.GetAsync(other, Guid.NewGuid())));
    }

    [Fact]
    public async Task A_reporter_edits_only_drafts()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.InReview(Newsroom.Reporter);
        await Expect.Refused("forbidden", () => room.Save(Newsroom.Reporter, id, Language.Fa, new() { Headline = "x" }));
        await Expect.Refused("forbidden", () => room.Update(Newsroom.Reporter, id, new() { SectionIds = ["tech"] }));
        await room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = "Better" });
        await room.Move(Newsroom.Editor, id, new(ArticleAction.SendBack, "Please check the second number"));
        await room.Save(Newsroom.Reporter, id, Language.Fa, new() { Headline = "Fixed" });
    }

    [Fact]
    public async Task An_administrator_reads_but_does_not_write()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter);
        var admin = await room.As(Newsroom.Admin);
        Assert.DoesNotContain((await room.Ask<ArticleService, Article>(s => s.GetAsync(admin, id))).Sources, s => s.IsConfidential);
        await Expect.Refused("forbidden", () => room.Save(Newsroom.Admin, id, Language.Fa, new() { Headline = "x" }));
        await Expect.Refused("forbidden", () => room.Draft(Newsroom.Admin));
    }

    // ---- confidential sources

    [Fact]
    public async Task Confidential_sources_reach_only_the_author_and_people_with_the_permission()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter);
        foreach (var (who, sees) in new[] { (Newsroom.Reporter, true), (Newsroom.Editor, true), (Newsroom.Chief, true), (Newsroom.Admin, false) })
        {
            var actor = await room.As(who);
            Assert.Equal(sees ? 2 : 1, (await room.Ask<ArticleService, Article>(s => s.GetAsync(actor, id))).Sources.Count);
            var latest = (await room.Ask<VersionService, IReadOnlyList<VersionSummary>>(s => s.ListAsync(actor, id)))[0];
            Assert.Equal(sees ? 2 : 1, (await room.Ask<VersionService, (VersionSummary, ArticleSnapshot Snapshot)>(s => s.GetAsync(actor, id, latest.Id))).Snapshot.Sources.Count);
        }
        Assert.DoesNotContain(await room.Audit(), e => e.Summary.Contains("محرمانه") || e.Summary.Contains("phone"));
    }

    [Fact]
    public async Task Somebody_without_access_cannot_delete_a_confidential_source_by_leaving_it_out()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Editor);
        await room.Grant(Newsroom.Admin, Security.Permissions.ArticleEditAny);
        var seen = await room.Update(Newsroom.Admin, id, new() { Sources = [new(null, new("منبع تازه")), new(null, new("پنهان"), null, true)] });
        Assert.Equal("منبع تازه", Assert.Single(seen.Sources).Label.Fa);
        var stored = (await room.Read(id)).Sources;
        Assert.Single(stored, s => s.IsConfidential);
        Assert.Equal(["منبع محرمانه"], (await room.Show(Newsroom.Editor, id)).Select(s => s.Label.Fa));
    }

    // ---- creating and details

    [Fact]
    public async Task A_new_story_is_a_draft_of_its_author_with_three_languages()
    {
        using var room = await Newsroom.OpenAsync();
        var story = await room.Read(await room.Draft(Newsroom.Reporter));
        Assert.Equal((ArticleStatus.Draft, Newsroom.Reporter, "news", "berlin"), (story.Status, story.AuthorId, story.TypeId, story.PlaceId));
        Assert.Equal([TranslationStatus.Draft, TranslationStatus.NotStarted, TranslationStatus.NotStarted], Languages.All.Select(l => story.Translation(l).Status));
        Assert.Equal(VersionKind.Created, Assert.Single(await room.Versions(story.Id)).Kind);
    }

    [Fact]
    public async Task Categories_type_and_location_of_a_new_story_must_exist_and_be_active()
    {
        using var room = await Newsroom.OpenAsync();
        var actor = await room.As(Newsroom.Reporter);
        Task Create(CreateArticle input) => room.Do<ArticleService>(s => s.CreateAsync(actor, input));
        foreach (var bad in new string[][] { [], ["ghost"], ["politics", "politics"], ["politics", "tech", "local"] })
            await Expect.Refused("validation", () => Create(new(bad)), "sectionIds", "val.sections");
        await Expect.Refused("validation", () => Create(new(["tech"], "ghost")), "typeId", "val.type");
        await Expect.Refused("validation", () => Create(new(["tech"], "news", "ghost")), "place", "val.place");
    }

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("mailto:a@example.org")]
    [InlineData("example.org")]
    public async Task Source_links_are_web_addresses(string url)
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Draft(Newsroom.Reporter);
        await Expect.Refused("validation", () => room.Update(Newsroom.Reporter, id, new() { Sources = [new(null, new("x"), url)] }), "sources", "val.sourceUrl");
    }

    [Fact]
    public async Task Text_goes_through_the_sanitiser_and_has_limits()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Draft(Newsroom.Reporter);
        Assert.Equal("<p>a</p>", (await room.Save(Newsroom.Reporter, id, Language.Fa, new() { BodyHtml = "<script><p>a</p>" })).Translation(Language.Fa).BodyHtml);
        await Expect.Refused("validation", () => room.Save(Newsroom.Reporter, id, Language.Fa, new() { Headline = new string('a', 201) }), "headline", "val.tooLong");
        await Expect.Refused("validation", () => room.Save(Newsroom.Reporter, id, Language.Fa, new() { KeyPoints = ["1", "2", "3", "4"] }), "keyPoints", "val.tooLong");
    }

    [Fact]
    public async Task Two_people_cannot_overwrite_each_other()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Draft(Newsroom.Reporter);
        await room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = "First" }, revision: 1);
        var refused = await Expect.Refused("stale_revision", () => room.Save(Newsroom.Reporter, id, Language.Fa, new() { Headline = "Second" }, revision: 1));
        Assert.Equal(ViolationKind.StaleRevision, refused.Kind);
        Assert.Equal("First", (await room.Read(id)).Translation(Language.Fa).Headline);
    }

    [Fact]
    public async Task Autosave_keeps_text_but_writes_no_version()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Draft(Newsroom.Reporter);
        await room.Save(Newsroom.Reporter, id, Language.Fa, new() { Headline = "Auto" }, autosave: true);
        Assert.Equal("Auto", (await room.Read(id)).Translation(Language.Fa).Headline);
        Assert.Single(await room.Versions(id));
        await room.Save(Newsroom.Reporter, id, Language.Fa, new() { Headline = "Saved" });
        Assert.Equal(2, (await room.Versions(id)).Count);
    }

    [Fact]
    public async Task The_list_filters_searches_sorts_and_pages()
    {
        using var room = await Newsroom.OpenAsync();
        var first = await room.Draft(Newsroom.Reporter);
        room.Clock.Now += TimeSpan.FromMinutes(1);
        var second = await room.Draft(Newsroom.OtherReporter);
        await room.Save(Newsroom.OtherReporter, second, Language.Fa, new() { Headline = "کتاب‌های ۱۴۰۵" });
        await room.Update(Newsroom.OtherReporter, second, new() { SectionIds = ["tech"], Deadline = (DateTimeOffset?)Newsroom.Start.AddHours(1) });
        var editor = await room.As(Newsroom.Editor);
        async Task<Guid[]> List(ArticleQuery q) => [.. (await room.Ask<ArticleService, PagedResult<Article>>(s => s.ListAsync(editor, q))).Items.Select(a => a.Id)];
        Assert.Equal([second, first], await List(new()));
        Assert.Equal([first], await List(new() { Page = 2, PageSize = 1 }));
        Assert.Equal([second], await List(new() { SectionId = "tech" }));
        Assert.Equal([second], await List(new() { Search = "كتاب های 1405" })); // Arabic kaf, plain space, Latin digits
        Assert.Equal([first], await List(new() { AuthorId = Newsroom.Reporter }));
        Assert.Empty(await List(new() { OnlyOverdue = true }));
        room.Clock.Now += TimeSpan.FromHours(2);
        Assert.Equal([second], await List(new() { OnlyOverdue = true }));
        Assert.Empty(await List(new() { ReviewableBy = editor }));
        var waiting = await room.InReview(Newsroom.Reporter);
        Assert.Equal([waiting], await List(new() { ReviewableBy = editor }));
        editor = await room.As(Newsroom.GermanEditor); // cannot approve Persian, so nothing waits here
        Assert.Empty(await List(new() { ReviewableBy = editor }));
    }

    [Fact]
    public async Task Hard_delete_is_for_administrators_with_a_reason_and_never_while_published()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        var (admin, chief) = (await room.As(Newsroom.Admin), await room.As(Newsroom.Chief));
        await Expect.Refused("forbidden", () => room.Do<ArticleService>(s => s.HardDeleteAsync(chief, id, "Court order")));
        await Expect.Refused("transition_not_allowed", () => room.Do<ArticleService>(s => s.HardDeleteAsync(admin, id, "Court order")));
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Unpublish, Reason: "Court order"));
        await Expect.Refused("validation", () => room.Do<ArticleService>(s => s.HardDeleteAsync(admin, id, "")), "reason", "val.reason");
        await room.Do<ArticleService>(s => s.HardDeleteAsync(admin, id, "Court order"));
        Assert.Empty(await room.Versions(id));
        Assert.NotEmpty(await room.Audit("article.publish")); // the log outlives the story
    }

    // ---- media

    [Fact]
    public async Task Media_texts_and_archive_have_their_own_permissions()
    {
        using var room = await Newsroom.OpenAsync();
        var (reporter, editor) = (await room.As(Newsroom.Reporter), await room.As(Newsroom.Editor));
        Task<MediaAsset> Change(Security.Actor by, UpdateMedia patch) => room.Ask<MediaService, MediaAsset>(s => s.UpdateAsync(by, Newsroom.Image, patch));
        await Change(reporter, new(Alt: new(En: "Wet street in Berlin")));
        await Expect.Refused("forbidden", () => Change(reporter, new(Status: MediaStatus.Archived)));
        await Expect.Refused("validation", () => Change(editor, new(Alt: new(Fa: ""))), "alt.fa", "val.media.alt");
        await Expect.Refused("validation", () => Change(editor, new(Credit: " ")), "credit", "val.media.credit");
        Assert.Equal(MediaStatus.Archived, (await Change(editor, new(Status: MediaStatus.Archived))).Status);
        Assert.Equal(["media.archive", "media.update"], (await room.Audit("media")).Select(e => e.Action).Order());
    }

    [Fact]
    public void Uploads_are_judged_by_content_not_by_name()
    {
        byte[] jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0, 0, 0, 0], png = [0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10, 0, 0, 0, 0], webp = [.. "RIFF"u8, 1, 2, 3, 4, .. "WEBP"u8];
        Assert.Null(MediaRules.CheckFile("a.jpg", "image/jpeg", 100, jpeg, 800));
        Assert.Null(MediaRules.CheckFile("a.PNG", "image/png", MediaRules.MaxBytes, png, 900));
        Assert.Null(MediaRules.CheckFile("a.webp", "image/webp", 100, webp, 900));
        Assert.Equal("val.media.content", MediaRules.CheckFile("a.jpg", "image/jpeg", 100, "<svg onload=1>"u8, 900));
        Assert.Equal("val.media.type", MediaRules.CheckFile("a.svg", "image/svg+xml", 100, jpeg, 900));
        Assert.Equal("val.media.type", MediaRules.CheckFile("a.exe", "image/jpeg", 100, jpeg, 900));
        Assert.Equal("val.media.size", MediaRules.CheckFile("a.jpg", "image/jpeg", MediaRules.MaxBytes + 1, jpeg, 900));
        Assert.Equal("val.media.small", MediaRules.CheckFile("a.jpg", "image/jpeg", 100, jpeg, 799));
        Assert.Equal("val.media.empty", MediaRules.CheckFile("a.jpg", "image/jpeg", 0, jpeg, 900));
    }
}
