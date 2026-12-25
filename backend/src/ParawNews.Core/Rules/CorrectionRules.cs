using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Core.Rules;

public enum CorrectionAction { Approve, SendBack, Withdraw }

/// <summary>
/// A published story changes only through a correction that a second person approves. There is no exception for the
/// chief editor: workflow.override does not count here. Mirrors admin/src/js/domain/corrections.js.
/// </summary>
public static class CorrectionRules
{
    /// <summary>What the panel shows: the open correction, or the last one when it was sent back. Older ones are history.</summary>
    public static CorrectionProposal? Current(Article article) =>
        article.CorrectionProposals.MaxBy(p => (p.ProposedAt, p.Id)) is { Status: CorrectionStatus.Open or CorrectionStatus.SentBack } last ? last : null;

    /// <summary>Whether this person may write a correction now. Null = yes.</summary>
    public static Violation? BlockedToPropose(Actor actor, Article article)
    {
        if (!ArticleRules.CanEdit(actor, article)) return Violation.Forbidden();
        if (article.Status != ArticleStatus.Published) return Violation.Conflict("transition_not_allowed");
        return article.OpenCorrection is null ? null : Violation.Conflict("correction_open");
    }

    /// <summary>
    /// Languages whose readers are told about the correction, so a note is needed in each: the changed texts, or every
    /// live language when only shared details (sources, images, author name) change.
    /// </summary>
    public static IReadOnlyList<Language> NoteLanguages(Article article, IEnumerable<Language> changedTexts)
    {
        var changed = changedTexts.Distinct().Order().ToList();
        return changed.Count > 0 ? changed : [.. Languages.All.Where(l => ArticleRules.IsLive(article, l))];
    }

    /// <summary>Null = every needed note is there. Otherwise the message key per missing note.</summary>
    public static Violation? CheckNotes(LocalizedText? notes, IEnumerable<Language> languages)
    {
        var errors = languages.Select(l => (Language: l, Key: ArticleRules.CheckCorrectionNote(notes?[l]))).Where(x => x.Key is not null)
            .ToDictionary(x => $"notes.{x.Language.Code()}", x => x.Key!);
        return errors.Count > 0 ? Violation.Invalid(errors) : null;
    }

    public static Violation? Blocked(Actor actor, CorrectionProposal correction, CorrectionAction action)
    {
        if (correction.Status != CorrectionStatus.Open) return Violation.Conflict("transition_not_allowed");
        var isOwn = correction.ProposedById == actor.UserId;
        if (action == CorrectionAction.Withdraw) return actor.IsActive && isOwn ? null : Violation.Forbidden();
        if (!actor.Can(Permissions.CorrectionApprove)) return Violation.Forbidden();
        if (isOwn) return Violation.Forbidden("own_correction");
        return correction.Languages.All(l => ArticleRules.IsNativeReviewer(actor, l)) ? null : Violation.Forbidden("not_native_reviewer");
    }

    public static Violation? Check(Actor actor, CorrectionProposal correction, CorrectionAction action, string? comment)
    {
        if (Blocked(actor, correction, action) is { } blocked) return blocked;
        return action == CorrectionAction.SendBack && TextRules.CheckLength(comment, WorkflowRules.CommentMin, WorkflowRules.CommentMax, "val.comment") is { } key
            ? Violation.Missing(new Dictionary<string, string> { ["comment"] = key })
            : null;
    }
}
