using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

/// <summary>Every status change of a story, of a language and of a breaking item. Each one is versioned and audited.</summary>
public sealed class WorkflowService(ArticleService articles, IMediaRepository media, IUnitOfWork unit, ArticleHistory history, AuditWriter audit, TimeProvider clock)
{
    public async Task<Article> TransitionAsync(Actor actor, Guid id, TransitionRequest request, int? expectedRevision = null, CancellationToken ct = default)
    {
        var article = await articles.OpenAsync(actor, id, ct);
        Guard.Revision(article.Revision, expectedRevision);
        var now = clock.GetUtcNow();
        var images = await media.ListAsync([.. article.Images.Select(i => i.MediaId)], ct);
        WorkflowRules.Check(actor, article, request, images, now).ThrowIfRefused();

        var from = article.Status;
        var source = article.Translation(Languages.Source);
        article.Status = WorkflowRules.Transitions[request.Action].To;
        string summary;
        string? reason = null;
        switch (request.Action)
        {
            case ArticleAction.Submit:
                SetStatus(source, TranslationStatus.AwaitingReview);
                summary = "Submitted for review";
                break;
            case ArticleAction.Approve:
                Approve(source, actor, now);
                article.LastReview = new ReviewComment();
                (article.ApprovedById, article.ApprovedAt) = (actor.UserId, now);
                summary = "Approved";
                break;
            case ArticleAction.SendBack:
                SetStatus(source, TranslationStatus.Draft);
                reason = request.Comment!.Trim();
                article.LastReview = new ReviewComment { ById = actor.UserId, At = now, Text = reason };
                ClearApproval(article);
                summary = $"Sent back (was {from})";
                break;
            case ArticleAction.Schedule:
                article.ScheduledAt = request.ScheduledAt!.Value.ToUniversalTime();
                summary = $"Scheduled for {article.ScheduledAt:yyyy-MM-dd HH:mm} UTC";
                break;
            case ArticleAction.Unschedule:
                article.ScheduledAt = null;
                summary = "Schedule cancelled";
                break;
            case ArticleAction.Publish:
                article.PublishedLanguages = [.. WorkflowRules.LanguagesFor(article, request)];
                article.PublishedAt ??= now;
                article.LastPublishedAt = now;
                article.PublishedById = actor.UserId;
                article.ScheduledAt = null;
                article.UnpublishedAt = null;
                article.UnpublishedById = null;
                article.UnpublishReason = null; // stays in the audit log and the versions
                summary = $"Published ({Codes(article.PublishedLanguages)})";
                break;
            case ArticleAction.PublishLanguages:
                var added = WorkflowRules.LanguagesFor(article, request);
                article.PublishedLanguages = [.. article.PublishedLanguages.Union(added).Order()];
                article.LastPublishedAt = now;
                summary = $"Languages published ({Codes(added)})";
                break;
            case ArticleAction.Unpublish:
                reason = request.Reason!.Trim();
                (article.UnpublishedAt, article.UnpublishedById, article.UnpublishReason) = (now, actor.UserId, reason);
                // Nothing marked "needs checking" may go live again unchecked, and an open correction has lost its text.
                foreach (var t in article.Translations.Where(t => t.SourceChangedAt is not null && t.Status == TranslationStatus.Approved)) ArticleService.SendToReview(t);
                if (article.OpenCorrection is { } open)
                {
                    (open.Status, open.DecidedById, open.DecidedAt) = (CorrectionStatus.Withdrawn, actor.UserId, now);
                    audit.Write(actor, "correction.withdraw", "article", id.ToString(), "Open correction closed: the story was unpublished");
                }
                summary = "Unpublished";
                break;
            case ArticleAction.Restore:
                SetStatus(source, TranslationStatus.Draft); // goes through review again
                ClearApproval(article);
                summary = "Back to draft after unpublishing";
                break;
            default: throw new ArgumentOutOfRangeException(nameof(request));
        }
        history.Touch(article);
        await history.AddVersionAsync(actor, article, VersionKind.Transition, summary, ct: ct);
        audit.Write(actor, $"article.{CamelCase(request.Action)}", "article", id.ToString(), $"{summary}; {from} -> {article.Status}", reason);
        await unit.SaveChangesAsync(ct);
        return await articles.GetAsync(actor, id, ct);
    }

    public async Task<Article> TransitionTranslationAsync(Actor actor, Guid id, Language language, TranslationAction action, string? comment = null, int? expectedRevision = null, CancellationToken ct = default)
    {
        var article = await articles.OpenAsync(actor, id, ct);
        Guard.Revision(article.Revision, expectedRevision);
        WorkflowRules.Check(actor, article, language, action, comment).ThrowIfRefused();

        var t = article.Translation(language);
        var (from, now) = (t.Status, clock.GetUtcNow());
        if (action is TranslationAction.Approve or TranslationAction.Confirm) Approve(t, actor, now);
        else SetStatus(t, WorkflowRules.TranslationTransitions[action].To);
        if (action == TranslationAction.SendBack) t.LastReview = new ReviewComment { ById = actor.UserId, At = now, Text = comment!.Trim() };

        history.Touch(article);
        var summary = action == TranslationAction.Confirm ? $"{language.Code()}: still right after the Persian change" : $"{language.Code()}: {from} -> {t.Status}";
        await history.AddVersionAsync(actor, article, VersionKind.Transition, summary, ct: ct);
        audit.Write(actor, $"translation.{CamelCase(action)}", "translation", $"{id}:{language.Code()}", summary, action == TranslationAction.SendBack ? comment : null);
        await unit.SaveChangesAsync(ct);
        return await articles.GetAsync(actor, id, ct);
    }

    public async Task<Article> ConfirmBreakingAsync(Actor actor, Guid id, int? expectedRevision = null, CancellationToken ct = default)
    {
        var article = await articles.OpenAsync(actor, id, ct);
        Guard.Revision(article.Revision, expectedRevision);
        BreakingRules.CheckConfirm(actor, article).ThrowIfRefused();
        (article.Breaking.ConfirmedById, article.Breaking.ConfirmedAt) = (actor.UserId, clock.GetUtcNow());
        history.Touch(article);
        audit.Write(actor, "breaking.confirm", "article", id.ToString(), "Breaking item confirmed for the ticker");
        await unit.SaveChangesAsync(ct);
        return await articles.GetAsync(actor, id, ct);
    }

    public async Task<Article> WithdrawBreakingAsync(Actor actor, Guid id, string? reason, int? expectedRevision = null, CancellationToken ct = default)
    {
        var article = await articles.OpenAsync(actor, id, ct);
        Guard.Revision(article.Revision, expectedRevision);
        BreakingRules.CheckWithdraw(actor, article, reason).ThrowIfRefused();
        article.IsBreaking = false;
        (article.Breaking.WithdrawnById, article.Breaking.WithdrawnAt, article.Breaking.WithdrawReason) = (actor.UserId, clock.GetUtcNow(), reason!.Trim());
        history.Touch(article);
        audit.Write(actor, "breaking.withdraw", "article", id.ToString(), "Removed from the breaking ticker", reason);
        await unit.SaveChangesAsync(ct);
        return await articles.GetAsync(actor, id, ct);
    }

    private static void Approve(ArticleTranslation t, Actor actor, DateTimeOffset now)
    {
        t.Status = TranslationStatus.Approved;
        (t.ReviewerId, t.ReviewedAt, t.SourceChangedAt) = (actor.UserId, now, null);
        t.LastReview = new ReviewComment();
    }

    private static void SetStatus(ArticleTranslation t, TranslationStatus status)
    {
        t.Status = status;
        (t.ReviewerId, t.ReviewedAt) = (null, null);
    }

    private static void ClearApproval(Article article) => (article.ApprovedById, article.ApprovedAt, article.ScheduledAt) = (null, null, null);

    private static string Codes(IEnumerable<Language> languages) => string.Join(", ", languages.Select(l => l.Code()));

    private static string CamelCase<T>(T action) where T : struct, Enum
    {
        var name = action.ToString();
        return char.ToLowerInvariant(name[0]) + name[1..];
    }
}
