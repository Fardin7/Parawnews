using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Services;

namespace ParawNews.Core.Tests;

public class WorkflowTests
{
    private const string Note = "The number of visitors was corrected";

    [Fact]
    public async Task The_whole_life_of_a_story()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Approved(Newsroom.Reporter);
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Schedule, ScheduledAt: Newsroom.Start.AddHours(3)));
        Assert.Equal(ArticleStatus.Scheduled, (await room.Read(id)).Status);
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Unschedule));
        var story = await room.Move(Newsroom.Editor, id, new(ArticleAction.Publish));
        Assert.Equal([Language.Fa], story.PublishedLanguages);
        Assert.Equal((Newsroom.Start, Newsroom.Editor), (story.PublishedAt, story.PublishedById));
        await Expect.Refused("preconditions_failed", () => room.Move(Newsroom.Editor, id, new(ArticleAction.Unpublish)), "reason", "val.reason");
        story = await room.Move(Newsroom.Editor, id, new(ArticleAction.Unpublish, Reason: "Wrong person named"));
        Assert.Empty(ArticleRules.LiveLanguages(story));
        story = await room.Move(Newsroom.Editor, id, new(ArticleAction.Restore));
        Assert.Equal((ArticleStatus.Draft, TranslationStatus.Draft, null), (story.Status, story.Translation(Language.Fa).Status, story.ApprovedById));

        Assert.Equal(["submit", "approve", "schedule", "unschedule", "publish", "unpublish", "restore"],
            (await room.Audit("article")).Reverse().Select(e => e.Action["article.".Length..]).Where(a => a is not ("create" or "update")));
        Assert.Equal("Wrong person named", Assert.Single(await room.Audit("article.unpublish")).Reason);
        Assert.Equal(7, (await room.Versions(id)).Count(v => v.Kind == VersionKind.Transition));
    }

    [Fact]
    public async Task An_incomplete_story_is_not_submitted()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Draft(Newsroom.Reporter);
        await room.Update(Newsroom.Reporter, id, new() { PlaceId = new Optional<string>(null, true) });
        var refused = await Expect.Refused("preconditions_failed", () => room.Move(Newsroom.Reporter, id, new(ArticleAction.Submit)));
        Assert.Equal(["body", "headline", "keyPoints", "place", "sources"], refused.Errors!.Keys.Order());
        await room.Save(Newsroom.Reporter, id, Language.Fa, new() { BodyHtml = "<p>&nbsp;</p>" }); // looks empty to a reader
        Assert.Contains("body", (await Expect.Refused("preconditions_failed", () => room.Move(Newsroom.Reporter, id, new(ArticleAction.Submit)))).Errors!.Keys);
    }

    [Fact]
    public async Task Nobody_approves_their_own_story_except_with_the_override()
    {
        using var room = await Newsroom.OpenAsync();
        var editors = await room.InReview(Newsroom.Editor);
        await Expect.Refused("own_story", () => room.Move(Newsroom.Editor, editors, new(ArticleAction.Approve)));
        await room.Move(Newsroom.Chief, editors, new(ArticleAction.Approve));
        var chiefs = await room.InReview(Newsroom.Chief);
        await room.Move(Newsroom.Chief, chiefs, new(ArticleAction.Approve));
        await Expect.Refused("forbidden", async () => await room.Move(Newsroom.Reporter, await room.InReview(Newsroom.Reporter), new(ArticleAction.Approve)));
    }

    [Fact]
    public async Task Persian_is_approved_only_by_a_native_reviewer()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.InReview(Newsroom.Reporter);
        var refused = await Expect.Refused("not_native_reviewer", () => room.Move(Newsroom.GermanEditor, id, new(ArticleAction.Approve)));
        Assert.Equal(ViolationKind.Forbidden, refused.Kind);
        var story = await room.Move(Newsroom.Editor, id, new(ArticleAction.Approve));
        Assert.Equal(Newsroom.Editor, story.Translation(Language.Fa).ReviewerId);
    }

    [Theory]
    [InlineData(4, "val.schedulePast")]
    [InlineData(5, null)]
    [InlineData(365 * 24 * 60, null)]
    [InlineData(365 * 24 * 60 + 1, "val.scheduleFar")]
    [InlineData(null, "val.scheduleMissing")]
    public async Task Schedule_time_has_limits(int? minutes, string? error)
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Approved(Newsroom.Reporter);
        Task Schedule() => room.Move(Newsroom.Editor, id, new(ArticleAction.Schedule, ScheduledAt: minutes is { } m ? Newsroom.Start.AddMinutes(m) : null));
        if (error is null) await Schedule();
        else await Expect.Refused("preconditions_failed", Schedule, "scheduledAt", error);
    }

    [Fact]
    public async Task Sending_back_needs_a_comment_which_the_next_approval_clears()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.InReview(Newsroom.Reporter);
        await Expect.Refused("preconditions_failed", () => room.Move(Newsroom.Editor, id, new(ArticleAction.SendBack, "no")), "comment", "val.comment");
        var story = await room.Move(Newsroom.Editor, id, new(ArticleAction.SendBack, "Please name the source"));
        Assert.Equal((ArticleStatus.Draft, "Please name the source"), (story.Status, story.LastReview.Text));
        await room.Move(Newsroom.Reporter, id, new(ArticleAction.Submit));
        Assert.Null((await room.Move(Newsroom.Editor, id, new(ArticleAction.Approve))).LastReview.Text);
    }

    [Fact]
    public async Task Changing_approved_text_goes_back_to_review()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Approved(Newsroom.Reporter);
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Schedule, ScheduledAt: Newsroom.Start.AddHours(3)));
        var story = await room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = "Changed after approval" });
        Assert.Equal((ArticleStatus.InReview, null, null), (story.Status, story.ScheduledAt, story.ApprovedById));
        await Expect.Refused("transition_not_allowed", () => room.Move(Newsroom.Editor, id, new(ArticleAction.Publish)));
        Assert.Single(await room.Audit("article.reopened"));
    }

    // ---- languages

    [Fact]
    public async Task Only_approved_languages_are_published_and_more_can_follow()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Approved(Newsroom.Reporter);
        await room.Save(Newsroom.Editor, id, Language.De, Newsroom.Text("de"));
        await Expect.Refused("preconditions_failed", () => room.Move(Newsroom.Editor, id, new(ArticleAction.Publish, Languages: [Language.Fa, Language.De])), "languages", "val.langNotApproved");
        await Expect.Refused("transition_not_allowed", () => room.Move(Newsroom.Editor, id, new(ArticleAction.PublishLanguages)));
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Publish));
        await Expect.Refused("transition_not_allowed", () => room.Move(Newsroom.Editor, id, new(ArticleAction.PublishLanguages)));
        await room.MoveLanguage(Newsroom.Editor, id, Language.De, TranslationAction.RequestReview);
        await room.MoveLanguage(Newsroom.GermanEditor, id, Language.De, TranslationAction.Approve);
        Assert.False(ArticleRules.IsLive(await room.Read(id), Language.De)); // approved is not yet public
        Assert.Equal([Language.Fa, Language.De], (await room.Move(Newsroom.Editor, id, new(ArticleAction.PublishLanguages))).PublishedLanguages);
    }

    [Fact]
    public async Task Persian_is_always_part_of_a_publication()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Approved(Newsroom.Reporter);
        await room.ApproveLanguage(id, Language.En, Newsroom.Chief, Newsroom.Editor);
        await Expect.Refused("preconditions_failed", () => room.Move(Newsroom.Editor, id, new(ArticleAction.Publish, Languages: [Language.En])), "languages", "val.sourceRequired");
        Assert.Equal([Language.Fa, Language.En], (await room.Move(Newsroom.Editor, id, new(ArticleAction.Publish))).PublishedLanguages);
    }

    [Fact]
    public async Task A_language_needs_a_native_reviewer_who_did_not_write_it()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter);
        await room.Save(Newsroom.Editor, id, Language.En, Newsroom.Text("en") with { Origin = TranslationOrigin.PastedFromTool });
        await Expect.Refused("transition_not_allowed", () => room.MoveLanguage(Newsroom.Chief, id, Language.En, TranslationAction.Approve));
        await room.MoveLanguage(Newsroom.Reporter, id, Language.En, TranslationAction.RequestReview);
        await Expect.Refused("not_native_reviewer", () => room.MoveLanguage(Newsroom.GermanEditor, id, Language.En, TranslationAction.Approve));
        await Expect.Refused("not_native_reviewer", () => room.MoveLanguage(Newsroom.Reporter, id, Language.En, TranslationAction.Approve));
        await Expect.Refused("own_text", () => room.MoveLanguage(Newsroom.Editor, id, Language.En, TranslationAction.Approve));
        await Expect.Refused("preconditions_failed", () => room.MoveLanguage(Newsroom.Chief, id, Language.En, TranslationAction.SendBack), "comment", "val.comment");
        await room.MoveLanguage(Newsroom.Chief, id, Language.En, TranslationAction.Approve);
        await Expect.Refused("source_language", () => room.MoveLanguage(Newsroom.Chief, id, Language.Fa, TranslationAction.Approve));
        Assert.Equal(TranslationStatus.Draft, (await room.Save(Newsroom.Editor, id, Language.En, new() { Headline = "New" })).Translation(Language.En).Status);
    }

    [Fact]
    public async Task An_empty_language_is_not_sent_to_review()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter);
        await Expect.Refused("transition_not_allowed", () => room.MoveLanguage(Newsroom.Reporter, id, Language.En, TranslationAction.RequestReview));
        await room.Save(Newsroom.Reporter, id, Language.En, new() { Headline = "Only a headline" });
        await Expect.Refused("preconditions_failed", () => room.MoveLanguage(Newsroom.Reporter, id, Language.En, TranslationAction.RequestReview), "body", "val.body");
    }

    // ---- corrections

    [Fact]
    public async Task Published_text_changes_only_with_a_public_note()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        await Expect.Refused("forbidden", () => room.Save(Newsroom.Reporter, id, Language.Fa, new() { Headline = "x", CorrectionNote = Note }));
        await Expect.Refused("correction_required", () => room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = "x" }));
        await Expect.Refused("correction_required", () => room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = "x", CorrectionNote = Note }, autosave: true));
        await Expect.Refused("validation", () => room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = "x", CorrectionNote = "typo" }), "correctionNote", "val.correctionNote");
        await Expect.Refused("preconditions_failed", () => room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = " ", CorrectionNote = Note }), "headline", "val.headline");
        room.Clock.Now += TimeSpan.FromHours(1);
        var story = await room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = "Right", CorrectionNote = Note });
        Assert.Equal((ArticleStatus.Published, room.Clock.Now, Newsroom.Start), (story.Status, story.CorrectedAt, story.PublishedAt));
        Assert.Equal(Note, Assert.Single(story.Corrections).Note);
        Assert.Equal((VersionKind.Correction, Note), (await room.Versions(id)).OrderBy(v => v.Number).Select(v => (v.Kind, v.CorrectionNote)).Last());
        Assert.Equal(Note, Assert.Single(await room.Audit("article.correct")).Reason);
    }

    [Fact]
    public async Task Text_and_details_saved_together_are_one_correction()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        await Expect.Refused("correction_required", () => room.Update(Newsroom.Editor, id, new() { Tags = ["a"] }));
        await room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = "Right", CorrectionNote = Note });
        room.Clock.Now += TimeSpan.FromSeconds(2);
        Assert.Single((await room.Update(Newsroom.Editor, id, new() { Tags = ["a"], CorrectionNote = Note })).Corrections);
        room.Clock.Now += TimeSpan.FromMinutes(1);
        Assert.Equal(2, (await room.Update(Newsroom.Editor, id, new() { Tags = ["b"], CorrectionNote = Note })).Corrections.Count);
    }

    [Fact]
    public async Task Classification_and_languages_that_are_not_public_need_no_note()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        await room.Update(Newsroom.Editor, id, new() { SectionIds = ["tech"], TypeId = "report", PlaceId = "tehran" });
        await room.Save(Newsroom.Editor, id, Language.En, Newsroom.Text("en"), autosave: true);
        var story = await room.Read(id);
        Assert.Empty(story.Corrections);
        Assert.Null(story.CorrectedAt);
        Assert.Equal("tehran", story.PlaceId);
        Assert.Single(await room.Audit("article.classify"));
    }

    // ---- breaking news

    [Fact]
    public async Task The_ticker_shows_only_confirmed_and_published_items()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter, breaking: true);
        await room.Update(Newsroom.Reporter, id, new() { TickerLabel = new("زلزله", "Earthquake") });
        async Task<string?> Ticker(Language l) => BreakingRules.Ticker([await room.Read(id)], l)?.Label;
        async Task Confirm(Guid who) { var a = await room.As(who); await room.Do<WorkflowService>(s => s.ConfirmBreakingAsync(a, id)); }

        await room.Move(Newsroom.Reporter, id, new(ArticleAction.Submit));
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Approve));
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Publish));
        Assert.Null(await Ticker(Language.Fa)); // published but not confirmed
        await Expect.Refused("forbidden", () => Confirm(Newsroom.Editor));
        await Confirm(Newsroom.Chief);
        await Expect.Refused("already_confirmed", () => Confirm(Newsroom.Chief));
        Assert.Equal("زلزله", await Ticker(Language.Fa));
        Assert.Null(await Ticker(Language.En)); // English is not live
        await Expect.Refused("use_withdraw", () => room.Update(Newsroom.Editor, id, new() { IsBreaking = false }));

        await room.Update(Newsroom.Editor, id, new() { TickerLabel = new(Fa: "زلزله در تهران") });
        Assert.Null(await Ticker(Language.Fa)); // new text, new confirmation
        await Confirm(Newsroom.Chief);
        var (editor, reporter) = (await room.As(Newsroom.Editor), await room.As(Newsroom.Reporter));
        await Expect.Refused("forbidden", () => room.Do<WorkflowService>(s => s.WithdrawBreakingAsync(reporter, id, "Not true")));
        await Expect.Refused("validation", () => room.Do<WorkflowService>(s => s.WithdrawBreakingAsync(editor, id, "")), "reason", "val.reason");
        await room.Do<WorkflowService>(s => s.WithdrawBreakingAsync(editor, id, "No longer current"));
        Assert.Null(await Ticker(Language.Fa));
        Assert.Equal("No longer current", Assert.Single(await room.Audit("breaking.withdraw")).Reason);
    }

    [Fact]
    public async Task Confirmation_needs_a_text_and_an_open_source()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Draft(Newsroom.Reporter, breaking: true);
        await room.Update(Newsroom.Reporter, id, new() { Sources = [new(null, new("محرمانه"), null, true)] });
        var chief = await room.As(Newsroom.Chief);
        var refused = await Expect.Refused("breaking_not_ready", () => room.Do<WorkflowService>(s => s.ConfirmBreakingAsync(chief, id)));
        Assert.Equal(["sources", "tickerLabel"], refused.Errors!.Keys.Order());
        await Expect.Refused("validation", () => room.Update(Newsroom.Reporter, id, new() { TickerLabel = new(De: new string('x', 91)) }), "tickerLabel.de", "val.tickerTooLong");
        var plain = await room.Draft(Newsroom.Reporter);
        await Expect.Refused("not_breaking", () => room.Do<WorkflowService>(s => s.ConfirmBreakingAsync(chief, plain)));
        await Expect.Refused("not_breaking", () => room.Update(Newsroom.Reporter, plain, new() { TickerLabel = new("x") }));
    }

    // ---- versions

    [Fact]
    public async Task Restoring_copies_an_old_version_into_a_new_one()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter);
        var old = (await room.Versions(id)).MaxBy(v => v.Number)!;
        await room.Save(Newsroom.Reporter, id, Language.Fa, new() { Headline = "Worse" });
        await room.Update(Newsroom.Reporter, id, new() { SectionIds = ["tech"], Sources = [], Images = [] });
        var before = await room.Versions(id);
        Task<Article> Restore(Security.Actor by) => room.Ask<VersionService, Article>(s => s.RestoreAsync(by, id, old.Id));
        var (reporter, editor) = (await room.As(Newsroom.Reporter), await room.As(Newsroom.Editor));
        await Expect.Refused("forbidden", () => Restore(reporter));
        var story = await Restore(editor);
        Assert.Equal(("Headline fa", "politics", 2, 1), (story.Translation(Language.Fa).Headline, story.SectionIds[0], story.Sources.Count, story.Images.Count));
        var after = await room.Versions(id);
        Assert.Equal(before.Count + 1, after.Count);
        Assert.Equal(old.Id, after.MaxBy(v => v.Number)!.RestoredFromId);
        Assert.All(before, b => Assert.Equal(b.SnapshotJson, after.Single(a => a.Id == b.Id).SnapshotJson));
        Assert.Equal(Enumerable.Range(1, after.Count), after.Select(v => v.Number).Order());
    }

    [Fact]
    public async Task Restoring_a_published_story_is_a_correction_and_approved_text_is_approved_again()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Approved(Newsroom.Reporter);
        await room.ApproveLanguage(id, Language.En, Newsroom.Chief, Newsroom.Editor);
        var published = await room.Move(Newsroom.Editor, id, new(ArticleAction.Publish, Languages: [Language.Fa]));
        var editor = await room.As(Newsroom.Editor);
        var versions = (await room.Versions(id)).OrderBy(v => v.Number).ToList();
        Task<Article> Restore(Guid version, string? note) => room.Ask<VersionService, Article>(s => s.RestoreAsync(editor, id, version, note));
        await Expect.Refused("correction_required", () => Restore(versions[2].Id, null));
        await Expect.Refused("preconditions_failed", () => Restore(versions[0].Id, Note)); // the first version was empty
        var story = await Restore(versions[2].Id, Note); // before English was written
        Assert.Equal((ArticleStatus.Published, TranslationStatus.Draft), (story.Status, story.Translation(Language.En).Status));
        Assert.Single(story.Corrections);
        Assert.Equal(published.PublishedAt, story.PublishedAt);
    }
}
