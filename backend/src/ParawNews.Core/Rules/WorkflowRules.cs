using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Core.Rules;

public enum ArticleAction { Submit, Approve, SendBack, Schedule, Unschedule, Publish, PublishLanguages, Unpublish, Restore }

/// <summary>Confirm: a live text is still right although the Persian text changed.</summary>
public enum TranslationAction { RequestReview, Approve, SendBack, Confirm }

public sealed record Transition(IReadOnlyList<ArticleStatus> From, ArticleStatus To, string Permission);

public sealed record TransitionRequest(
    ArticleAction Action, string? Comment = null, string? Reason = null,
    DateTimeOffset? ScheduledAt = null, IReadOnlyList<Language>? Languages = null);

/// <summary>
/// The status machine of a story and of each language. Mirrors admin/src/js/domain/workflow.js; a test compares both
/// tables.
/// </summary>
public static class WorkflowRules
{
    public const int CommentMin = 5, CommentMax = 2000;
    public static readonly TimeSpan ScheduleMin = TimeSpan.FromMinutes(5);
    public static readonly TimeSpan ScheduleMax = TimeSpan.FromDays(365);

    public static readonly IReadOnlyDictionary<ArticleAction, Transition> Transitions = new Dictionary<ArticleAction, Transition>
    {
        [ArticleAction.Submit] = new([ArticleStatus.Draft], ArticleStatus.InReview, Permissions.ArticleSubmit),
        [ArticleAction.Approve] = new([ArticleStatus.InReview], ArticleStatus.Approved, Permissions.ArticleApprove),
        [ArticleAction.SendBack] = new([ArticleStatus.InReview, ArticleStatus.Approved, ArticleStatus.Scheduled], ArticleStatus.Draft, Permissions.ArticleReview),
        [ArticleAction.Schedule] = new([ArticleStatus.Approved], ArticleStatus.Scheduled, Permissions.ArticleSchedule),
        [ArticleAction.Unschedule] = new([ArticleStatus.Scheduled], ArticleStatus.Approved, Permissions.ArticleSchedule),
        [ArticleAction.Publish] = new([ArticleStatus.Approved, ArticleStatus.Scheduled], ArticleStatus.Published, Permissions.ArticlePublish),
        [ArticleAction.PublishLanguages] = new([ArticleStatus.Published], ArticleStatus.Published, Permissions.ArticlePublish),
        [ArticleAction.Unpublish] = new([ArticleStatus.Published], ArticleStatus.Unpublished, Permissions.ArticleUnpublish),
        [ArticleAction.Restore] = new([ArticleStatus.Unpublished], ArticleStatus.Draft, Permissions.ArticleUnpublish),
    };

    public static bool IsOwnStory(Actor actor, Article article) => article.AuthorId == actor.UserId || article.CreatedById == actor.UserId;

    /// <summary>Status and person only (which buttons to offer). Null = available.</summary>
    public static Violation? Blocked(Actor actor, Article article, ArticleAction action)
    {
        var transition = Transitions[action];
        if (!transition.From.Contains(article.Status)) return Violation.Conflict("transition_not_allowed");
        if (!actor.Can(transition.Permission)) return Violation.Forbidden();
        if (action == ArticleAction.Submit && !ArticleRules.CanEdit(actor, article)) return Violation.Forbidden();
        if (action == ArticleAction.Approve)
        {
            // Four eyes: nobody approves their own story, except with workflow.override (chief editor).
            if (IsOwnStory(actor, article) && !actor.Can(Permissions.WorkflowOverride)) return Violation.Forbidden("own_story");
            if (!ArticleRules.IsNativeReviewer(actor, Languages.Source)) return Violation.Forbidden("not_native_reviewer");
        }
        if (action == ArticleAction.PublishLanguages && ArticleRules.ApprovedNotLive(article).Count == 0) return Violation.Conflict("transition_not_allowed");
        return null;
    }

    /// <summary>The full check: status, person and input.</summary>
    public static Violation? Check(Actor actor, Article article, TransitionRequest request, IReadOnlyCollection<MediaAsset> images, DateTimeOffset now)
    {
        if (Blocked(actor, article, request.Action) is { } blocked) return blocked;
        var errors = new FieldErrors();
        switch (request.Action)
        {
            case ArticleAction.Submit or ArticleAction.Approve:
                errors = ArticleRules.CheckReadyForReview(article, images);
                break;
            case ArticleAction.SendBack:
                if (TextRules.CheckLength(request.Comment, CommentMin, CommentMax, "val.comment") is { } c) errors["comment"] = c;
                break;
            case ArticleAction.Unpublish:
                if (TextRules.CheckLength(request.Reason, TextRules.ReasonMin, TextRules.ReasonMax, "val.reason") is { } r) errors["reason"] = r;
                break;
            case ArticleAction.Schedule:
                if (request.ScheduledAt is not { } at) errors["scheduledAt"] = "val.scheduleMissing";
                else if (at < now + ScheduleMin) errors["scheduledAt"] = "val.schedulePast";
                else if (at > now + ScheduleMax) errors["scheduledAt"] = "val.scheduleFar";
                break;
            case ArticleAction.Publish:
                var approved = ArticleRules.ApprovedLanguages(article);
                var chosen = LanguagesFor(article, request);
                if (!approved.Contains(Languages.Source)) errors["languages"] = "val.sourceNotApproved";
                else if (chosen.Any(l => !approved.Contains(l))) errors["languages"] = "val.langNotApproved";
                else if (!chosen.Contains(Languages.Source)) errors["languages"] = "val.sourceRequired";
                break;
            case ArticleAction.PublishLanguages:
                var open = ArticleRules.ApprovedNotLive(article);
                if (LanguagesFor(article, request).Any(l => !open.Contains(l))) errors["languages"] = "val.langNotApproved";
                break;
        }
        return errors.Count == 0 ? null : Violation.Missing(errors);
    }

    /// <summary>The chosen languages, or every one that can go live.</summary>
    public static IReadOnlyList<Language> LanguagesFor(Article article, TransitionRequest request) =>
        request.Languages is { Count: > 0 } chosen ? [.. chosen.Distinct().Order()]
        : request.Action == ArticleAction.PublishLanguages ? ArticleRules.ApprovedNotLive(article)
        : ArticleRules.ApprovedLanguages(article);

    // ---- English and German

    public static readonly IReadOnlyDictionary<TranslationAction, (IReadOnlyList<TranslationStatus> From, TranslationStatus To)> TranslationTransitions =
        new Dictionary<TranslationAction, (IReadOnlyList<TranslationStatus>, TranslationStatus)>
        {
            [TranslationAction.RequestReview] = ([TranslationStatus.Draft], TranslationStatus.AwaitingReview),
            [TranslationAction.Approve] = ([TranslationStatus.AwaitingReview], TranslationStatus.Approved),
            [TranslationAction.SendBack] = ([TranslationStatus.AwaitingReview, TranslationStatus.Approved], TranslationStatus.Draft),
            [TranslationAction.Confirm] = ([TranslationStatus.Approved], TranslationStatus.Approved),
        };

    public static Violation? Blocked(Actor actor, Article article, Language language, TranslationAction action)
    {
        if (language == Languages.Source) return Violation.Conflict("source_language"); // Persian follows the article workflow
        var t = article.Translation(language);
        if (!TranslationTransitions[action].From.Contains(t.Status)) return Violation.Conflict("transition_not_allowed");
        if (action == TranslationAction.Confirm && t.SourceChangedAt is null) return Violation.Conflict("transition_not_allowed");
        if (action == TranslationAction.RequestReview)
            return actor.Can(Permissions.TranslationEdit) && ArticleRules.CanEdit(actor, article) ? null : Violation.Forbidden();
        if (!actor.Can(Permissions.TranslationApprove) || !ArticleRules.IsNativeReviewer(actor, language)) return Violation.Forbidden("not_native_reviewer");
        if (action == TranslationAction.SendBack && ArticleRules.IsLive(article, language)) return Violation.Conflict("language_live"); // use a correction
        if (action == TranslationAction.Approve && t.UpdatedById == actor.UserId && !actor.Can(Permissions.WorkflowOverride)) return Violation.Forbidden("own_text");
        return null;
    }

    public static Violation? Check(Actor actor, Article article, Language language, TranslationAction action, string? comment)
    {
        if (Blocked(actor, article, language, action) is { } blocked) return blocked;
        var errors = new FieldErrors();
        if (action == TranslationAction.SendBack)
        {
            if (TextRules.CheckLength(comment, CommentMin, CommentMax, "val.comment") is { } c) errors["comment"] = c;
        }
        else ArticleRules.CheckText(article.Translation(language), errors);
        return errors.Count == 0 ? null : Violation.Missing(errors);
    }
}
