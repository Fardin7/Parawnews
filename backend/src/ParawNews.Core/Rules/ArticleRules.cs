using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Core.Rules;

/// <summary>Ownership, readiness and limits of a story.</summary>
public static class ArticleRules
{
    public const int HeadlineMax = 200, StandfirstMax = 400, KeyPointMax = 240, BodyMax = 200_000;
    public const int SourceLabelMax = 300, SourceNoteMax = 1000, SourcesMax = 30, TagsMax = 20, SectionsMax = 2;
    public const int CorrectionNoteMin = 10, CorrectionNoteMax = 1000;

    // ---- ownership (checked here, not only in controller attributes)

    /// <summary>Everyone sees their own stories; article.read sees all.</summary>
    public static bool CanView(Actor actor, Article article) =>
        actor.IsActive && (actor.Can(Permissions.ArticleRead) || article.AuthorId == actor.UserId);

    /// <summary>Published: only as a correction, which somebody else approves (CorrectionRules). Otherwise any story, or the person's own DRAFT.</summary>
    public static bool CanEdit(Actor actor, Article article)
    {
        if (article.Status == ArticleStatus.Published) return CanView(actor, article) && actor.Can(Permissions.ArticleCorrect);
        if (actor.Can(Permissions.ArticleEditAny)) return true;
        return actor.Can(Permissions.ArticleEditOwn) && article.AuthorId == actor.UserId && article.Status == ArticleStatus.Draft;
    }

    /// <summary>Categories, type and location may be changed by editors at any status.</summary>
    public static bool CanClassify(Actor actor, Article article) => actor.Can(Permissions.ArticleEditAny) || CanEdit(actor, article);

    public static bool CanSeeConfidentialSources(Actor actor, Article article) =>
        actor.IsActive && (actor.Can(Permissions.SourceConfidentialView) || article.AuthorId == actor.UserId);

    /// <summary>A native reviewer: the permission AND the language on their profile.</summary>
    public static bool IsNativeReviewer(Actor actor, Language language) => actor.ReviewLanguages.Contains(language);

    // ---- what readers see

    public static IReadOnlyList<Language> LiveLanguages(Article article) =>
        article.Status == ArticleStatus.Published ? article.PublishedLanguages : [];

    public static bool IsLive(Article article, Language language) => LiveLanguages(article).Contains(language);

    public static IReadOnlyList<Language> ApprovedLanguages(Article article) =>
        [.. article.Translations.Where(t => t.Status == TranslationStatus.Approved).Select(t => t.Language).Order()];

    /// <summary>Approved languages of a published story that readers do not see yet.</summary>
    public static IReadOnlyList<Language> ApprovedNotLive(Article article) =>
        article.Status == ArticleStatus.Published ? [.. ApprovedLanguages(article).Where(l => !IsLive(article, l))] : [];

    // ---- readiness

    /// <summary>Headline, three key points and body, for any language.</summary>
    public static void CheckText(ArticleTranslation t, FieldErrors errors)
    {
        if (string.IsNullOrWhiteSpace(t.Headline)) errors["headline"] = "val.headline";
        else if (t.Headline.Length > HeadlineMax) errors["headline"] = "val.headlineLong";
        if (t.KeyPoints.Count != 3 || t.KeyPoints.Any(string.IsNullOrWhiteSpace)) errors["keyPoints"] = "val.keyPoints";
        else if (t.KeyPoints.Any(k => k.Length > KeyPointMax)) errors["keyPoints"] = "val.keyPointLong";
        if (TextRules.VisibleLength(t.BodyHtml) < 1) errors["body"] = "val.body";
    }

    /// <summary>What must be there before a story is submitted or approved.</summary>
    public static FieldErrors CheckReadyForReview(Article article, IReadOnlyCollection<MediaAsset> images)
    {
        var errors = new FieldErrors();
        CheckText(article.Translation(Languages.Source), errors);
        if (article.Sections.Count is < 1 or > SectionsMax) errors["sections"] = "val.sections";
        if (article.PlaceId is null) errors["place"] = "val.place";
        if (!article.Sources.Any(s => s.IsConfidential || s.Label.HasAny)) errors["sources"] = "val.sources";
        if (images.Any(m => string.IsNullOrWhiteSpace(m.Alt.Fa) && string.IsNullOrWhiteSpace(m.Alt.En))) errors["images"] = "val.imageAlt";
        return errors;
    }

    public static string? CheckCorrectionNote(string? note) =>
        TextRules.CheckLength(note, CorrectionNoteMin, CorrectionNoteMax, "val.correctionNote");

    public static bool IsOverdue(Article article, DateTimeOffset now) =>
        article.Deadline < now && article.Status is ArticleStatus.Draft or ArticleStatus.InReview or ArticleStatus.Approved && article.Deadline is not null;

    /// <summary>The story or one of its languages waits for this person.</summary>
    public static bool NeedsReviewBy(Actor actor, Article article) =>
        article.Status == ArticleStatus.InReview && actor.Can(Permissions.ArticleApprove) && IsNativeReviewer(actor, Languages.Source)
        || actor.Can(Permissions.TranslationApprove) && article.Translations.Any(t =>
            t.Language != Languages.Source && IsNativeReviewer(actor, t.Language) && (t.Status == TranslationStatus.AwaitingReview || NeedsCheck(article, t)))
        || article.OpenCorrection is { } correction && CorrectionRules.Blocked(actor, correction, CorrectionAction.Approve) is null;

    /// <summary>Readers see this text, but the Persian text changed after it was approved.</summary>
    public static bool NeedsCheck(Article article, ArticleTranslation t) => t.SourceChangedAt is not null && IsLive(article, t.Language);

    /// <summary>One line for the version list, e.g. "fa: headline, body (+120 characters)".</summary>
    public static string DescribeChange(Language language, TextSnapshot before, TextSnapshot after)
    {
        var changed = new List<string>();
        if (before.Headline != after.Headline) changed.Add("headline");
        if (before.Standfirst != after.Standfirst) changed.Add("standfirst");
        if (!before.KeyPoints.SequenceEqual(after.KeyPoints)) changed.Add("key points");
        if (before.BodyHtml != after.BodyHtml) changed.Add("body");
        if (changed.Count == 0) return $"{language.Code()}: no text changes";
        var delta = after.Length - before.Length;
        return $"{language.Code()}: {string.Join(", ", changed)} ({(delta >= 0 ? "+" : "")}{delta} characters)";
    }
}

/// <summary>The text of one language at one moment.</summary>
public sealed record TextSnapshot(string Headline, string Standfirst, IReadOnlyList<string> KeyPoints, string BodyHtml)
{
    public static TextSnapshot Of(ArticleTranslation t) => new(t.Headline, t.Standfirst, [.. t.KeyPoints], t.BodyHtml);

    public bool SameAs(TextSnapshot other) =>
        Headline == other.Headline && Standfirst == other.Standfirst && BodyHtml == other.BodyHtml && KeyPoints.SequenceEqual(other.KeyPoints);

    public int Length => Headline.Length + Standfirst.Length + KeyPoints.Sum(k => k.Length) + TextRules.VisibleLength(BodyHtml);
}
