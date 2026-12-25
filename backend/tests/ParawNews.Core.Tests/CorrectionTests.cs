using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Services;

namespace ParawNews.Core.Tests;

/// <summary>Corrections need a second person; changed Persian text reopens English and German.</summary>
public class CorrectionTests
{
    private const string Note = "The date was wrong and is corrected.";
    /// <summary>A note in all three languages; only the ones readers need are kept.</summary>
    private static readonly LocalizedText Notes = new(Note, Note + " (en)", Note + " (de)");

    private static ProposeCorrection Headline(string text, Language language = Language.Fa) =>
        new(Notes) { Texts = new Dictionary<Language, SaveTranslation> { [language] = new() { Headline = text } } };

    /// <summary>Published in Persian and English; written by the reporter, English approved by the editor.</summary>
    private static async Task<Guid> Bilingual(Newsroom room)
    {
        var id = await room.Approved(Newsroom.Reporter);
        await room.ApproveLanguage(id, Language.En, Newsroom.Chief, Newsroom.Editor);
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Publish));
        return id;
    }

    [Fact]
    public async Task Live_text_and_details_are_never_saved_directly()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        await Expect.Refused("forbidden", () => room.Save(Newsroom.Reporter, id, Language.Fa, new() { Headline = "x" }));
        await Expect.Refused("correction_required", () => room.Save(Newsroom.Chief, id, Language.Fa, new() { Headline = "x" }));
        await Expect.Refused("correction_required", () => room.Save(Newsroom.Chief, id, Language.Fa, new() { Headline = "x" }, autosave: true));
        await Expect.Refused("correction_required", () => room.Update(Newsroom.Chief, id, new() { Tags = ["a"] }));
    }

    [Fact]
    public async Task Readers_see_a_correction_only_after_a_second_person_approved_it()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        await room.Propose(Newsroom.Editor, id, Headline("Right") with { Tags = ["a"], IsBylineHidden = true });
        var waiting = await room.Read(id);
        Assert.Equal(("Headline fa", false, 0, 0), (waiting.Translation(Language.Fa).Headline, waiting.IsBylineHidden, waiting.Tags.Count, waiting.Corrections.Count));
        Assert.Null(waiting.CorrectedAt);

        await Expect.Refused("own_correction", () => room.Decide(Newsroom.Editor, id, CorrectionAction.Approve));
        await Expect.Refused("own_correction", () => room.Decide(Newsroom.Editor, id, CorrectionAction.SendBack, "Not right yet"));
        await Expect.Refused("not_native_reviewer", () => room.Decide(Newsroom.GermanEditor, id, CorrectionAction.Approve));
        await Expect.Refused("forbidden", () => room.Decide(Newsroom.Reporter, id, CorrectionAction.Approve));
        await Expect.Refused("not_found", () => room.Decide(Newsroom.OtherReporter, id, CorrectionAction.Approve));
        await Expect.Refused("correction_open", () => room.Propose(Newsroom.Chief, id, Headline("Also right")));

        room.Clock.Now += TimeSpan.FromHours(1);
        var story = await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve);
        Assert.Equal(("Right", true, "a", room.Clock.Now), (story.Translation(Language.Fa).Headline, story.IsBylineHidden, story.Tags.Single(), story.CorrectedAt));
        var entry = Assert.Single(story.Corrections);
        Assert.Equal((new LocalizedText(Note), Newsroom.Editor, Newsroom.Chief, room.Clock.Now), (entry.Notes, entry.ById, entry.ApprovedById, entry.At));
        var version = (await room.Versions(id)).MaxBy(v => v.Number)!;
        Assert.Equal((VersionKind.Correction, Newsroom.Editor, (Guid?)Newsroom.Chief, new LocalizedText(Note)), (version.Kind, version.CreatedById, version.ApprovedById, version.CorrectionNotes));
        Assert.Equal(["correction.approve", "correction.propose"], (await room.Audit("correction")).Select(e => e.Action));
        await Expect.Refused("transition_not_allowed", () => room.Decide(Newsroom.Chief, id, CorrectionAction.Approve));
    }

    [Fact]
    public async Task The_chief_editor_has_no_exception()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        await room.Propose(Newsroom.Chief, id, Headline("Right"));
        await Expect.Refused("own_correction", () => room.Decide(Newsroom.Chief, id, CorrectionAction.Approve));
        Assert.Equal("Right", (await room.Decide(Newsroom.Editor, id, CorrectionAction.Approve)).Translation(Language.Fa).Headline);
    }

    [Fact]
    public async Task A_correction_needs_a_note_a_change_and_complete_text()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        await Expect.Refused("validation", () => room.Propose(Newsroom.Editor, id, Headline("x") with { Notes = new("typo", Note) }), "notes.fa", "val.correctionNote");
        await Expect.Refused("nothing_changed", () => room.Propose(Newsroom.Editor, id, Headline("Headline fa")));
        await Expect.Refused("preconditions_failed", () => room.Propose(Newsroom.Editor, id, Headline(" ")), "headline", "val.headline");
        await Expect.Refused("validation", () => room.Propose(Newsroom.Editor, id, Headline(new string('x', 201))), "headline", "val.tooLong");
        await Expect.Refused("language_not_live", () => room.Propose(Newsroom.Editor, id, Headline("x", Language.En)));
        await Expect.Refused("forbidden", () => room.Propose(Newsroom.Reporter, id, Headline("x")));
        var draft = await room.ReadyDraft(Newsroom.Reporter);
        await Expect.Refused("transition_not_allowed", () => room.Propose(Newsroom.Editor, draft, Headline("x")));
        await room.Propose(Newsroom.Editor, id, new(Notes) { Texts = new Dictionary<Language, SaveTranslation> { [Language.Fa] = new() { BodyHtml = "<p>New<script></p>" } } });
        Assert.DoesNotContain("<script>", (await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve)).Translation(Language.Fa).BodyHtml);
    }

    [Fact]
    public async Task Every_language_readers_see_changing_needs_its_own_note_and_no_other_gets_one()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await Bilingual(room);
        async Task<LocalizedText> Correct(ProposeCorrection correction)
        {
            room.Clock.Now += TimeSpan.FromMinutes(1);
            await room.Propose(Newsroom.Editor, id, correction);
            return (await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve)).Corrections.MaxBy(c => c.At)!.Notes;
        }
        Assert.Equal(new("", Notes.En), await Correct(Headline("Right", Language.En)));
        await Expect.Refused("validation", () => room.Propose(Newsroom.Editor, id, Headline("Wrong note", Language.En) with { Notes = new(Note) }), "notes.en", "val.correctionNote");

        // Shared details: readers of every live language see them. German is not live.
        var details = new ProposeCorrection(Notes) { IsBylineHidden = true };
        await Expect.Refused("validation", () => room.Propose(Newsroom.Editor, id, details with { Notes = new(Note) }), "notes.en", "val.correctionNote");
        Assert.Equal(new(Notes.Fa, Notes.En), await Correct(details));
    }

    [Fact]
    public async Task Sent_back_or_withdrawn_corrections_change_nothing()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        await room.Propose(Newsroom.Editor, id, Headline("Wrong"));
        await Expect.Refused("preconditions_failed", () => room.Decide(Newsroom.Chief, id, CorrectionAction.SendBack, ""), "comment", "val.comment");
        await Expect.Refused("forbidden", () => room.Decide(Newsroom.Chief, id, CorrectionAction.Withdraw));
        var story = await room.Decide(Newsroom.Chief, id, CorrectionAction.SendBack, "Please check the source");
        Assert.Equal((CorrectionStatus.SentBack, "Please check the source"), (story.CorrectionProposals[0].Status, story.CorrectionProposals[0].DecisionComment));
        room.Clock.Now += TimeSpan.FromMinutes(1);
        await room.Propose(Newsroom.Editor, id, Headline("Wrong again"));
        story = await room.Decide(Newsroom.Editor, id, CorrectionAction.Withdraw);
        Assert.Null(story.OpenCorrection);
        Assert.Equal(("Headline fa", 0), (story.Translation(Language.Fa).Headline, story.Corrections.Count));
    }

    [Fact]
    public async Task Work_that_happens_while_a_correction_waits_is_kept()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        await room.Propose(Newsroom.Editor, id, Headline("Right"));
        await room.Update(Newsroom.Chief, id, new() { SectionIds = ["tech"] });
        await room.Save(Newsroom.Chief, id, Language.En, Newsroom.Text("en"));
        var story = await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve);
        Assert.Equal(("Right", "tech", "Headline en"), (story.Translation(Language.Fa).Headline, story.SectionIds.Single(), story.Translation(Language.En).Headline));
    }

    [Fact]
    public async Task Before_and_after_can_be_compared_without_revealing_confidential_sources()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        var sources = (await room.Read(id)).Sources.Select(s => new SourceInput(s.Id, s.IsConfidential ? null : (LocalizedPatch)s.Label, s.Url, s.IsConfidential, s.Note)).Append(new(null, new("راز"), null, true, "secret"));
        var proposal = (await room.Propose(Newsroom.Editor, id, Headline("Right") with { Sources = [.. sources] })).OpenCorrection!;
        async Task<CorrectionView> See(Guid who) { var a = await room.As(who); return await room.Ask<CorrectionService, CorrectionView>(s => s.GetAsync(a, id, proposal.Id)); }

        var chief = await See(Newsroom.Chief);
        Assert.Equal(("Headline fa", "Right"), (chief.Before.Texts[Language.Fa].Headline, chief.After.Texts[Language.Fa].Headline));
        Assert.Equal((2, 3), (chief.Before.Sources.Count, chief.After.Sources.Count));
        var admin = await See(Newsroom.Admin);
        Assert.Equal((1, 1), (admin.Before.Sources.Count, admin.After.Sources.Count));
        await Expect.Refused("not_found", () => See(Newsroom.OtherReporter));
        Assert.DoesNotContain(await room.Audit(), e => e.Summary.Contains("راز") || e.Summary.Contains("secret"));
    }

    [Fact]
    public async Task Restoring_a_published_story_waits_for_a_second_person_too()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        var old = (await room.Versions(id)).MaxBy(v => v.Number)!;
        var first = (await room.Versions(id)).MinBy(v => v.Number)!;
        await room.Propose(Newsroom.Editor, id, Headline("Worse"));
        await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve);
        room.Clock.Now += TimeSpan.FromMinutes(1);
        var editor = await room.As(Newsroom.Editor);
        Task<Article> Restore(Guid version, LocalizedText? note) => room.Ask<VersionService, Article>(s => s.RestoreAsync(editor, id, version, note));
        await Expect.Refused("validation", () => Restore(old.Id, null), "notes.fa", "val.correctionNote");
        await Expect.Refused("preconditions_failed", () => Restore(first.Id, Notes)); // the first version was empty
        Assert.Equal("Worse", (await Restore(old.Id, Notes)).Translation(Language.Fa).Headline);
        var story = await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve);
        Assert.Equal(("Headline fa", 2), (story.Translation(Language.Fa).Headline, story.Corrections.Count));
        var version = (await room.Versions(id)).MaxBy(v => v.Number)!;
        Assert.Equal((VersionKind.Restore, (Guid?)old.Id), (version.Kind, version.RestoredFromId));
    }

    // ---- changed Persian text

    [Fact]
    public async Task Changed_Persian_text_sends_approved_languages_back_to_review()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Approved(Newsroom.Reporter);
        await room.ApproveLanguage(id, Language.En, Newsroom.Chief, Newsroom.Editor);
        await room.Save(Newsroom.Editor, id, Language.Fa, new() { Headline = "New" }, autosave: true);
        var story = await room.Read(id);
        Assert.Equal((ArticleStatus.InReview, TranslationStatus.AwaitingReview, TranslationStatus.NotStarted), (story.Status, story.Translation(Language.En).Status, story.Translation(Language.De).Status));
        Assert.NotNull(story.Translation(Language.En).SourceChangedAt);
        await room.MoveLanguage(Newsroom.Editor, id, Language.En, TranslationAction.Approve);
        Assert.Null((await room.Read(id)).Translation(Language.En).SourceChangedAt);
    }

    [Fact]
    public async Task A_live_translation_stays_visible_but_is_marked_until_somebody_confirms_it()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await Bilingual(room);
        await Expect.Refused("transition_not_allowed", () => room.MoveLanguage(Newsroom.Editor, id, Language.En, TranslationAction.Confirm));
        await room.Propose(Newsroom.Editor, id, Headline("Right"));
        var story = await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve);
        var english = story.Translation(Language.En);
        Assert.True(ArticleRules.IsLive(story, Language.En) && ArticleRules.NeedsCheck(story, english) && ArticleRules.NeedsReviewBy(await room.As(Newsroom.Editor), story));
        await Expect.Refused("not_native_reviewer", () => room.MoveLanguage(Newsroom.GermanEditor, id, Language.En, TranslationAction.Confirm));
        await Expect.Refused("language_live", () => room.MoveLanguage(Newsroom.Editor, id, Language.En, TranslationAction.SendBack, "Check it"));
        story = await room.MoveLanguage(Newsroom.Editor, id, Language.En, TranslationAction.Confirm);
        Assert.False(ArticleRules.NeedsCheck(story, story.Translation(Language.En)));
        Assert.Single(await room.Audit("translation.confirm"));
    }

    [Fact]
    public async Task Correcting_the_translation_brings_it_up_to_date()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await Bilingual(room);
        await room.Propose(Newsroom.Editor, id, new(Notes) { Texts = new Dictionary<Language, SaveTranslation> { [Language.Fa] = new() { Headline = "Right" }, [Language.En] = new() { Headline = "Right too" } } });
        var story = await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve);
        Assert.Null(story.Translation(Language.En).SourceChangedAt);
        Assert.Equal(TranslationStatus.Approved, story.Translation(Language.En).Status);
    }

    [Fact]
    public async Task Unpublishing_closes_the_correction_and_unchecked_text_cannot_go_live_again()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await Bilingual(room);
        await room.Propose(Newsroom.Editor, id, Headline("Right"));
        await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve);
        room.Clock.Now += TimeSpan.FromMinutes(1);
        await room.Propose(Newsroom.Editor, id, Headline("More"));
        var story = await room.Move(Newsroom.Chief, id, new(ArticleAction.Unpublish, Reason: "Serious mistake"));
        Assert.Null(story.OpenCorrection);
        Assert.Equal(TranslationStatus.AwaitingReview, story.Translation(Language.En).Status);
    }
}
