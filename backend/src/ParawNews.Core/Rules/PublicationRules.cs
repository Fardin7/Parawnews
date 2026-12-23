using System.Linq.Expressions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;

namespace ParawNews.Core.Rules;

/// <summary>What the public may read. The one place with this rule; as expressions, so the database applies it.</summary>
public static class PublicationRules
{
    /// <summary>Published, switched on for this language, and this text approved. Anything else does not exist for readers.</summary>
    public static Expression<Func<Article, bool>> VisibleIn(Language language) => a =>
        a.Status == ArticleStatus.Published && a.PublishedLanguages.Contains(language)
        && a.Translations.Any(t => t.Language == language && t.Status == TranslationStatus.Approved);

    /// <summary>
    /// Was public once and is not any more: its address says "no longer available". A story that never was public gets
    /// no such answer, because that would tell strangers that it exists.
    /// </summary>
    public static bool IsTakenDown(ArticleStatus status, DateTimeOffset? publishedAt) => status != ArticleStatus.Published && publishedAt is not null;
}
