using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;

namespace ParawNews.Admin.Api.Tests;

public class StoryTests
{
    private static readonly object Text = new
    {
        headline = "پل تازهٔ کرمانشاه باز شد",
        keyPoints = new[] { "پل تازه روز شنبه باز شد.", "ساخت آن دو سال طول کشید.", "عبور از پل رایگان است." },
        bodyHtml = "<p>پل تازه روز شنبه با حضور مردم باز شد.</p><script>steal()</script>",
    };

    private static int RevisionOf(Answer answer) => (int)answer.Ok["revision"]!;

    /// <summary>The whole way of a story. Every call is also checked against the contract.</summary>
    [Fact]
    public async Task From_the_first_draft_to_an_approved_correction()
    {
        await using var newsroom = new Newsroom();
        var (neda, lena, jonas, maria) = (await newsroom.SignInAsync(Newsroom.Neda), await newsroom.SignInAsync(Newsroom.Lena), await newsroom.SignInAsync(Newsroom.Jonas), await newsroom.SignInAsync(Newsroom.Maria));

        // Neda writes.
        var story = (await neda.PostAsync("/articles", new { sectionIds = new[] { "local" }, place = new { placeId = "kermanshah" }, typeId = "report" })).Ok;
        var path = $"/articles/{story["id"]}";
        var saved = await neda.PutAsync($"{path}/translations/fa", Text, (int)story["revision"]!);
        Assert.Equal("<p>پل تازه روز شنبه با حضور مردم باز شد.</p>", (string)saved.Ok["bodyHtml"]!);
        var patched = await neda.PatchAsync(path, new { sources = new[] { new { label = new { fa = "شهرداری", en = "City hall", de = "Stadtverwaltung" }, confidential = false } }, deadline = (string?)null }, RevisionOf(saved));
        var submitted = await neda.PostAsync($"{path}/transitions", new { action = "submit" }, RevisionOf(patched));
        Assert.Equal("in_review", (string)submitted.Ok["status"]!);
        Assert.Equal(HttpStatusCode.Forbidden, (await jonas.PostAsync($"{path}/transitions", new { action = "approve" })).Status); // not a Persian reviewer

        // Lena approves and publishes, Jonas writes English, Lena approves it.
        _ = (await lena.PostAsync($"{path}/transitions", new { action = "approve" }, RevisionOf(submitted))).Ok;
        _ = (await lena.PostAsync($"{path}/transitions", new { action = "publish", languages = new[] { "fa" } })).Ok;
        _ = (await jonas.PutAsync($"{path}/translations/en", new { headline = "New bridge opens", keyPoints = new[] { "It opened on Saturday.", "It took two years.", "It is free." }, bodyHtml = "<p>The bridge opened.</p>", origin = "human" })).Ok;
        _ = (await jonas.PostAsync($"{path}/translations/en/transitions", new { action = "request_review" })).Ok;
        Assert.Equal(HttpStatusCode.Forbidden, (await jonas.PostAsync($"{path}/translations/en/transitions", new { action = "approve" })).Status); // own text
        _ = (await lena.PostAsync($"{path}/translations/en/transitions", new { action = "approve" })).Ok;
        _ = (await lena.PostAsync($"{path}/transitions", new { action = "publish_languages", languages = new[] { "en" } })).Ok;

        // A correction: readers keep the old text until a second person approves.
        var proposed = await lena.PostAsync($"{path}/corrections", new { notes = new { fa = "The opening day was wrong." }, translations = new[] { new { language = "fa", headline = "پل تازهٔ کرمانشاه یکشنبه باز شد" } } });
        var correction = $"{path}/corrections/{proposed.Ok["pendingCorrection"]!["id"]}";
        Assert.Equal("پل تازهٔ کرمانشاه باز شد", (string)proposed.Ok["headline"]!["fa"]!);
        Assert.Equal("پل تازهٔ کرمانشاه یکشنبه باز شد", (string)(await maria.GetAsync(correction)).Ok["after"]!["translations"]![0]!["headline"]!);
        Assert.Equal(HttpStatusCode.Forbidden, (await lena.PostAsync($"{correction}/transitions", new { action = "approve" })).Status);
        Assert.Equal("پل تازهٔ کرمانشاه باز شد", (string)(await neda.GetAsync(path)).Ok["headline"]!["fa"]!);
        var corrected = (await maria.PostAsync($"{correction}/transitions", new { action = "approve" })).Ok;
        Assert.Equal("پل تازهٔ کرمانشاه یکشنبه باز شد", (string)corrected["headline"]!["fa"]!);
        Assert.Equal("The opening day was wrong.", (string)corrected["corrections"]![0]!["notes"]!["fa"]!);
        Assert.Equal(["en"], corrected["needsCheck"]!.AsArray().Select(l => (string)l!)); // the live English text may be outdated now

        _ = (await maria.PostAsync($"{path}/transitions", new { action = "unpublish", reason = "The bridge closed again" })).Ok;

        // Every step is in the log, once.
        var log = (await maria.GetAsync($"/audit-log?entityId={story["id"]}&pageSize=100")).Ok["items"]!.AsArray().Select(e => (string)e!["action"]!).ToList();
        foreach (var action in new[] { "article.create", "article.submit", "article.approve", "article.publish", "translation.approve", "correction.propose", "correction.approve", "article.unpublish" })
            Assert.Single(log, action);
    }

    [Fact]
    public async Task Changing_approved_Persian_text_sends_approved_languages_back_to_review()
    {
        await using var newsroom = new Newsroom();
        var (lena, story) = (await newsroom.SignInAsync(Newsroom.Lena), await newsroom.StoryAsync("article-d7"));
        Assert.Equal(TranslationStatus.Approved, story.Translation(Language.En).Status);
        _ = (await lena.PutAsync($"/articles/{story.Id}/translations/fa", new { headline = "شورای شهر مونیخ طرح تازه را تصویب کرد" }, story.Revision)).Ok;
        Assert.Equal(TranslationStatus.AwaitingReview, (await newsroom.StoryAsync("article-d7")).Translation(Language.En).Status);
    }

    [Fact]
    public async Task Breaking_news_needs_the_chief_editor()
    {
        await using var newsroom = new Newsroom();
        var (lena, maria, story) = (await newsroom.SignInAsync(Newsroom.Lena), await newsroom.SignInAsync(Newsroom.Maria), await newsroom.StoryAsync("article-d4"));
        Assert.Equal(HttpStatusCode.Forbidden, (await lena.PostAsync($"/articles/{story.Id}/breaking/confirm")).Status);
        Assert.True((bool)(await maria.PostAsync($"/articles/{story.Id}/breaking/confirm", revision: story.Revision)).Ok["breakingConfirmed"]!);
        Assert.False((bool)(await lena.PostAsync($"/articles/{story.Id}/breaking/withdraw", new { reason = "The road is open again" })).Ok["isBreaking"]!);
    }

    [Fact]
    public async Task Categories_types_locations_and_roles_can_be_managed()
    {
        await using var newsroom = new Newsroom();
        var (maria, admin) = (await newsroom.SignInAsync(Newsroom.Maria), await newsroom.SignInAsync(Newsroom.Admin));
        object Name(string text) => new { fa = text, en = text, de = text };
        Assert.Equal("politics", (string)(await maria.PostAsync("/sections", new { name = Name("Council"), slug = "council", parentId = "politics" })).Ok["parentId"]!);
        Assert.Null((await maria.PatchAsync("/sections/council", new { parentId = (string?)null })).Ok["parentId"]); // to the top level
        Assert.Equal("culture", (string)(await maria.PutAsync("/section-order", new { parentId = (string?)null, orderedIds = new[] { "culture", "politics", "economy", "sports", "tech", "local", "council" } })).Ok[0]!["id"]!);
        _ = (await maria.PostAsync("/content-types", new { name = Name("Opinion"), slug = "opinion" })).Ok;
        _ = (await maria.PatchAsync("/content-types/opinion", new { active = false })).Ok;
        _ = (await maria.PutAsync("/content-type-order", new { orderedIds = new[] { "report", "news", "article", "opinion" } })).Ok;
        var place = (await maria.PostAsync("/places", new { name = Name("New York"), slug = "new-york", lat = 40.71, lon = -74.01 })).Ok;
        Assert.Null(place["x"]); // not on the sample map
        _ = (await maria.PatchAsync("/places/new-york", new { region = Name("USA") }, (int)place["revision"]!)).Ok;
        _ = (await maria.PutAsync("/place-order", new { orderedIds = new[] { "new-york", "berlin", "cologne", "munich", "kermanshah", "tehran", "shiraz" } })).Ok;
        var role = (await admin.PostAsync("/roles", new { id = "photo-desk", name = Name("Photo desk"), permissionCodes = new[] { "media.upload", "media.manage" }, reason = "A new desk starts" })).Ok;
        Assert.True((bool)role["requiresTwoFactor"]!);
        _ = (await admin.PatchAsync("/roles/photo-desk", new { active = false, reason = "The desk moved" }, (int)role["revision"]!)).Ok;
        Assert.Equal(HttpStatusCode.NotImplemented, (await admin.PatchAsync("/feature-flags/fileStorage", new { enabled = true })).Status);
    }

    [Fact]
    public async Task Pictures_are_checked_by_content_and_then_not_stored_yet()
    {
        await using var newsroom = new Newsroom();
        var lena = await newsroom.SignInAsync(Newsroom.Lena);
        byte[] png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, .. "IHDR"u8, 0, 0, 4, 0xB0, 0, 0, 2, 0xA3, 8, 2, 0, 0, 0];
        async Task<Answer> Upload(byte[] bytes, string type, string alt = """{"fa":"پل تازهٔ شهر","en":"Bridge","de":"Brücke"}""")
        {
            var file = new ByteArrayContent(bytes);
            file.Headers.ContentType = new(type);
            return await lena.PostAsync("/media", new MultipartFormDataContent { { file, "file", "bridge.png" }, { new StringContent(alt), "alt" }, { new StringContent("""{"fa":"پل تازه"}"""), "caption" }, { new StringContent("Photo: Neda"), "credit" } });
        }
        Assert.Equal("not_connected", (await Upload(png, "image/png")).Code);
        Assert.Equal(400, (int)(await Upload("<svg onload=alert(1)>"u8.ToArray(), "image/png")).Status);
        Assert.Equal(400, (int)(await Upload([.. png[..16], 0, 0, 0, 100, .. png[20..]], "image/png")).Status); // 100 pixels wide
        Assert.Equal(400, (int)(await Upload(png, "image/png", alt: "no json")).Status);
        Assert.Equal(400, (int)(await Upload(new byte[10 * 1024 * 1024 + 1], "image/png")).Status);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, (await lena.PostAsync("/media", new { })).Status);
        var picture = (await lena.GetAsync("/media")).Ok["items"]![0]!["id"];
        _ = (await lena.PatchAsync($"/media/{picture}", new { status = "archived" })).Ok;
    }

    /// <summary>The log can be read by many people for a long time: no address, no protected source.</summary>
    [Fact]
    public async Task The_audit_log_holds_no_address_and_no_protected_source()
    {
        await using var newsroom = new Newsroom();
        var (admin, lena, story) = (await newsroom.SignInAsync(Newsroom.Admin), await newsroom.SignInAsync(Newsroom.Lena), await newsroom.StoryAsync("article-d2"));
        var sara = (await admin.PostAsync("/users", new { displayName = new { fa = "سارا", en = "Sara", de = "Sara" }, email = "sara@paranews.example", roleId = "reporter" })).Ok["id"];
        _ = (await admin.PatchAsync($"/users/{sara}", new { roleId = "editor", reason = "Joins the desk" })).Ok;
        _ = (await admin.PostAsync($"/users/{sara}/permission-grants", new { permissionCode = "breaking.confirm", reason = "Holiday cover" })).Ok;
        _ = (await admin.PatchAsync("/roles/editor", new { description = new { en = "Reviews and publishes" }, reason = "Clearer words" })).Ok;
        _ = (await lena.PatchAsync($"/articles/{story.Id}", new { sources = new[] { new { label = new { fa = "منبع", en = "Whistleblower Omid", de = "Quelle" }, confidential = true, note = "Meets at the station" } } })).Ok;

        var log = await newsroom.InDatabaseAsync(db => db.AuditLog.AsNoTracking().ToListAsync());
        foreach (var action in new[] { "user.invite", "user.role", "permission.grant", "role.update", "session.login" }) Assert.Contains(log, e => e.Action == action);
        Assert.DoesNotContain(log, e => $"{e.Summary} {e.Reason} {e.EntityId}" is var text && (text.Contains('@') || text.Contains("Omid") || text.Contains("station") || text.Contains("Baker")));
    }

    [Theory]
    [InlineData("<p>a<script>alert(1)</script>b</p>", "<p>ab</p>")]
    [InlineData("<p onclick=\"x()\" style=\"color:red\" class=\"c\">a</p>", "<p>a</p>")]
    [InlineData("<a href=\"javascript:alert(1)\">a</a>", "<a rel=\"noopener noreferrer nofollow\">a</a>")]
    [InlineData("<a href=\"java&#10;script:alert(1)\">a</a>", "<a rel=\"noopener noreferrer nofollow\">a</a>")]
    [InlineData("<svg><script>alert(1)</script></svg><p>a</p>", "<p>a</p>")]
    [InlineData("<iframe src=\"https://evil.example\"></iframe><p>a</p>", "<p>a</p>")]
    [InlineData("<img src=x onerror=alert(1)>", "")]
    [InlineData("<img data-media-id=\"m1\" src=\"https://evil.example/pixel.png\">", "")]
    [InlineData("<img data-media-id=\"m1\" src=\"//evil.example/pixel.png\">", "")]
    [InlineData("<div><font>a</font></div>", "a")]
    [InlineData("<math><mtext><table><mglyph><style><!--</style><img title=\"--&gt;&lt;img src=1 onerror=alert(1)&gt;\">", "")]
    public async Task Unsafe_text_is_cleaned(string sent, string kept)
    {
        await using var newsroom = new Newsroom();
        Assert.Equal(kept, newsroom.Services.GetRequiredService<IRichTextSanitizer>().Sanitize(sent));
    }

    [Theory]
    [InlineData("<p dir=\"rtl\">متن <strong>مهم</strong></p>")]
    [InlineData("<figure data-width=\"50\"><img src=\"assets/samples/e1.svg\" alt=\"a\" data-media-id=\"m1\"><figcaption>b</figcaption></figure>")]
    [InlineData("<a href=\"https://example.org/a?b=1\" rel=\"noopener noreferrer nofollow\">a</a>")]
    [InlineData("<ul><li>a</li></ul><blockquote><p>b</p></blockquote><h2>c</h2>")]
    public async Task Text_from_the_editor_stays_as_it_is(string text)
    {
        await using var newsroom = new Newsroom();
        Assert.Equal(text, newsroom.Services.GetRequiredService<IRichTextSanitizer>().Sanitize(text));
    }
}
