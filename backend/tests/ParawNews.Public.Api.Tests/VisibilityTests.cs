using System.Net;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Services;
using ParawNews.Data;

namespace ParawNews.Public.Api.Tests;

/// <summary>The acceptance criterion of this API: nothing unpublished and no unapproved language ever leaves it.</summary>
public class VisibilityTests
{
    private const string Marker = "INTERNAL";

    private static Article Story(string slug, string mark = "") => new()
    {
        Id = Guid.NewGuid(), Slug = slug, TypeId = "news", PlaceId = "berlin", AuthorId = Newsroom.Reporter, CreatedById = Newsroom.Reporter, CreatedAt = Newsroom.Start,
        Sections = [new() { SectionId = "politics" }],
        Translations = [.. Languages.All.Select(l => new ArticleTranslation { Language = l, Headline = $"{slug} {l.Code()}", Standfirst = "s" + mark, BodyHtml = "<p>b</p>" + mark, KeyPoints = ["1", "2", "3"] })],
    };

    /// <summary>All 72 combinations of story status, status of the English text and "switched on for English"; once with a publication date from before.</summary>
    [Fact]
    public async Task Only_published_approved_and_switched_on_text_is_readable_at_any_address()
    {
        await using var site = await Site.OpenAsync();
        var visible = new List<string>();
        var expected = new Dictionary<string, HttpStatusCode>();
        await site.Room.Do<ParawNewsDbContext>(async db =>
        {
            foreach (var status in Enum.GetValues<ArticleStatus>())
                foreach (var text in Enum.GetValues<TranslationStatus>())
                    foreach (var isOn in new[] { true, false })
                        foreach (var wasPublic in new[] { true, false })
                        {
                            if (status == ArticleStatus.Published && !wasPublic) continue; // a published story always has a date
                            var story = Story($"{status}-{text}-{isOn}-{wasPublic}".ToLowerInvariant());
                            (story.Status, story.Translation(Language.En).Status, story.Translation(Language.Fa).Status) = (status, text, TranslationStatus.Approved);
                            story.PublishedLanguages = isOn ? [Language.Fa, Language.En] : [Language.Fa];
                            story.PublishedAt = wasPublic ? Newsroom.Start : null;
                            (story.IsBreaking, story.Breaking.ConfirmedAt, story.Breaking.TickerLabel) = (true, Newsroom.Start.AddMinutes(expected.Count), new("خبر", story.Slug));
                            db.Articles.Add(story);
                            var isVisible = status == ArticleStatus.Published && text == TranslationStatus.Approved && isOn;
                            if (isVisible) visible.Add(story.Slug);
                            expected[story.Slug] = isVisible ? HttpStatusCode.OK : status != ArticleStatus.Published && wasPublic ? HttpStatusCode.Gone : HttpStatusCode.NotFound;
                        }
            await db.SaveChangesAsync();
        });
        Assert.Equal(88, expected.Count);
        Assert.Single(visible);

        foreach (var query in new[] { "lang=en", "lang=en&section=politics", "lang=en&place=berlin" }) Assert.Equal(visible, await site.SlugsAsync(query));
        var berlin = (await site.OkAsync("/places?lang=en")).AsArray().Single(p => (string)p!["id"]! == "berlin")!;
        Assert.Equal((1, visible[0]), ((int)berlin["storyCount"]!, (string)berlin["latest"]!.AsArray().Single()!["slug"]!));
        Assert.Equal(visible[0], (string)(await site.OkAsync("/breaking?lang=en"))["slug"]!);
        foreach (var (slug, status) in expected) Assert.Equal((slug, status), (slug, (await site.GetAsync($"/articles/{slug}?lang=en")).Status));
        // Persian readers are told about English only where they can read it.
        foreach (var story in (await site.OkAsync("/articles?lang=fa&pageSize=50"))["items"]!.AsArray())
            Assert.Equal(visible.Contains((string)story!["slug"]!) ? ["fa", "en"] : ["fa"], story["availableLanguages"]!.AsArray().Select(l => (string)l!));
    }

    [Fact]
    public async Task A_draft_and_an_address_that_never_existed_get_the_same_answer()
    {
        await using var site = await Site.OpenAsync();
        var draft = await site.Room.Read(await site.Room.ReadyDraft(Newsroom.Reporter));
        var (hidden, unknown) = (await site.GetAsync($"/articles/{draft.Slug}?lang=fa"), await site.GetAsync("/articles/never-existed?lang=fa"));
        Assert.Equal((HttpStatusCode.NotFound, unknown.Status), (hidden.Status, hidden.Status));
        Assert.Equal(unknown.Body!.ToJsonString(), hidden.Body!.ToJsonString());
    }

    /// <summary>Every internal field of a public story and of a hidden one carries a marker; no answer may contain it.</summary>
    [Fact]
    public async Task No_internal_field_leaves_the_api()
    {
        await using var site = await Site.OpenAsync();
        var people = new[] { Newsroom.Reporter, Newsroom.Editor, Newsroom.Chief };
        await site.Room.Do<ParawNewsDbContext>(async db =>
        {
            foreach (var user in db.Users.Where(u => people.Contains(u.Id))) (user.DisplayName, user.Email) = (new(Marker, Marker, Marker), $"{Marker}{user.Id:N}@example.org");
            foreach (var isPublic in new[] { true, false })
            {
                var story = Story(isPublic ? "public" : "hidden", isPublic ? "" : Marker);
                (story.Status, story.PublishedAt, story.PublishedLanguages) = (isPublic ? ArticleStatus.Published : ArticleStatus.Unpublished, Newsroom.Start, [Language.Fa, Language.En]);
                var comment = new ReviewComment { ById = Newsroom.Editor, At = Newsroom.Start, Text = Marker };
                foreach (var t in story.Translations)
                {
                    (t.Status, t.ReviewerId, t.UpdatedById, t.LastReview) = (TranslationStatus.Approved, Newsroom.Chief, Newsroom.Editor, new() { ById = comment.ById, At = comment.At, Text = Marker });
                    if (t.Language == Language.De) (t.Headline, t.Standfirst, t.BodyHtml, t.KeyPoints, t.Status) = (Marker, Marker, Marker, [Marker], TranslationStatus.Draft);
                }
                (story.IsBylineHidden, story.Tags, story.LastReview, story.UnpublishReason, story.UnpublishedById, story.ApprovedById, story.PublishedById) =
                    (true, [Marker], comment, Marker, Newsroom.Chief, Newsroom.Chief, Newsroom.Editor);
                (story.IsBreaking, story.Breaking) = (true, new()
                {
                    FlaggedById = Newsroom.Reporter, ConfirmedById = Newsroom.Chief, ConfirmedAt = Newsroom.Start, WithdrawnById = Newsroom.Chief, WithdrawReason = Marker, TickerLabel = new("فوری", "Breaking", Marker),
                });
                story.Sources =
                [
                    new() { Id = Guid.NewGuid(), Label = new("شهرداری", "City", Marker), Note = Marker },
                    new() { Id = Guid.NewGuid(), Label = new(Marker, Marker, Marker), Url = $"https://{Marker}.example", Note = Marker, IsConfidential = true, Position = 1 },
                ];
                story.Images = [new() { MediaId = Newsroom.Image }];
                story.Corrections = [new() { Id = Guid.NewGuid(), At = Newsroom.Start, ById = Newsroom.Editor, ApprovedById = Newsroom.Chief, Notes = new("اصلاح شد", "Corrected", Marker) }];
                story.CorrectionProposals = [new() { Id = Guid.NewGuid(), ProposedById = Newsroom.Editor, ProposedAt = Newsroom.Start, Notes = new(Marker, Marker, Marker), ContentJson = Marker, DecisionComment = Marker, Languages = [Language.Fa] }];
                db.Articles.Add(story);
            }
            (await db.Media.FindAsync(Newsroom.Image))!.FileName = Marker;
            await db.SaveChangesAsync();
        });

        foreach (var lang in new[] { "fa", "en" })
        {
            var story = await site.OkAsync($"/articles/public?lang={lang}");
            Assert.False(story.AsObject().ContainsKey("byline"));
            Assert.Equal((1, 1), (story["sources"]!.AsArray().Count, story["corrections"]!.AsArray().Count));
            foreach (var path in new[] { "/articles/public", "/articles/hidden", "/articles", "/breaking", "/places", "/sections" })
            {
                var text = (await site.GetAsync($"{path}?lang={lang}")).Body!.ToJsonString();
                Assert.DoesNotContain(Marker, text, StringComparison.OrdinalIgnoreCase);
                Assert.DoesNotContain(people, id => text.Contains(id.ToString(), StringComparison.OrdinalIgnoreCase));
            }
        }
        Assert.Equal(HttpStatusCode.NotFound, (await site.GetAsync("/articles/public?lang=de")).Status);
    }

    [Fact]
    public async Task A_correction_is_invisible_until_approved_and_then_only_in_its_language()
    {
        await using var site = await Site.OpenAsync();
        var room = site.Room;
        var id = await room.Approved(Newsroom.Reporter);
        await room.ApproveLanguage(id, Language.En, Newsroom.Chief, Newsroom.Editor);
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Publish));
        var path = $"/articles/{(await room.Read(id)).Slug}?lang=";
        var before = (await site.OkAsync(path + "fa")).ToJsonString();

        await room.Propose(Newsroom.Editor, id, new(new("تاریخ اصلاح شد.")) { Texts = new Dictionary<Language, SaveTranslation> { [Language.Fa] = new() { Headline = "تیتر درست" } } });
        Assert.Equal(before, (await site.OkAsync(path + "fa")).ToJsonString());

        room.Clock.Now += TimeSpan.FromHours(1);
        await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve);
        var persian = await site.OkAsync(path + "fa");
        Assert.Equal(("تیتر درست", "تاریخ اصلاح شد.", "2027-01-10T09:00:00.000Z"), ((string)persian["headline"]!, (string)persian["corrections"]![0]!["note"]!, (string)persian["corrections"]![0]!["at"]!));
        var english = await site.OkAsync(path + "en");
        Assert.Equal(("Headline en", 0), ((string)english["headline"]!, english["corrections"]!.AsArray().Count));
    }

    [Fact]
    public async Task A_story_that_was_taken_down_is_gone_after_the_cache_time_at_the_latest()
    {
        await using var site = await Site.OpenAsync(cacheSeconds: 2);
        var id = await site.Room.Published(Newsroom.Reporter);
        var slug = (await site.Room.Read(id)).Slug;
        Assert.Equal([slug], await site.SlugsAsync("lang=fa"));
        await site.OkAsync($"/articles/{slug}?lang=fa");
        await site.Room.Move(Newsroom.Chief, id, new(ArticleAction.Unpublish, Reason: "Serious mistake"));
        Assert.Equal(HttpStatusCode.OK, (await site.GetAsync($"/articles/{slug}?lang=fa")).Status); // the kept answer: the cache works
        await Task.Delay(TimeSpan.FromSeconds(2.5));
        Assert.Equal(HttpStatusCode.Gone, (await site.GetAsync($"/articles/{slug}?lang=fa")).Status);
        Assert.Empty(await site.SlugsAsync("lang=fa"));
        // In work again: for readers it stays a story that was taken down.
        await site.Room.Move(Newsroom.Chief, id, new(ArticleAction.Restore));
        Assert.Equal(HttpStatusCode.Gone, (await site.GetAsync($"/articles/{slug}?lang=fa")).Status);
    }
}
