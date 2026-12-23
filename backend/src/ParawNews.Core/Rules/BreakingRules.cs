using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Core.Rules;

public sealed record TickerItem(string Slug, string Label, DateTimeOffset? PublishedAt, DateTimeOffset ConfirmedAt);

/// <summary>
/// The fast lane, never unchecked: whoever edits the story flags it, the chief editor confirms, and the ticker shows it
/// only while it is confirmed AND the story is live in that language.
/// </summary>
public static class BreakingRules
{
    public const int LabelMax = 90;

    public static void CheckLabel(LocalizedText label, FieldErrors errors)
    {
        foreach (var l in Languages.All)
            if (label[l].Trim().Length > LabelMax) errors[$"tickerLabel.{l.Code()}"] = "val.tickerTooLong";
    }

    public static Violation? CheckConfirm(Actor actor, Article article)
    {
        if (!actor.Can(Permissions.BreakingConfirm)) return Violation.Forbidden();
        if (!article.IsBreaking) return Violation.Conflict("not_breaking");
        if (article.Breaking.ConfirmedAt is not null) return Violation.Conflict("already_confirmed");
        if (article.Status == ArticleStatus.Unpublished) return Violation.Conflict("transition_not_allowed");
        var errors = new FieldErrors();
        CheckLabel(article.Breaking.TickerLabel, errors);
        if (errors.Count > 0 || string.IsNullOrWhiteSpace(article.Breaking.TickerLabel.Fa)) errors["tickerLabel"] = "val.breaking.label";
        if (!article.Sources.Any(s => !s.IsConfidential && s.Label.HasAny)) errors["sources"] = "val.breaking.source";
        if (article.Breaking.FlaggedAt is null) errors["flaggedAt"] = "val.breaking.time";
        return errors.Count == 0 ? null : Violation.Missing(errors, "breaking_not_ready");
    }

    public static Violation? CheckWithdraw(Actor actor, Article article, string? reason)
    {
        if (!actor.Can(Permissions.BreakingWithdraw)) return Violation.Forbidden();
        if (!article.IsBreaking) return Violation.Conflict("not_breaking");
        return TextRules.CheckLength(reason, TextRules.ReasonMin, TextRules.ReasonMax, "val.reason") is { } key ? Violation.Invalid("reason", key) : null;
    }

    /// <summary>What the ticker shows in one language: the newest confirmed item, or null (ticker hidden).</summary>
    public static TickerItem? Ticker(IEnumerable<Article> articles, Language language) => articles
        .Where(a => a.IsBreaking && a.Breaking.ConfirmedAt is not null && ArticleRules.IsLive(a, language)
            && !string.IsNullOrWhiteSpace(a.Breaking.TickerLabel[language]))
        .OrderByDescending(a => a.Breaking.ConfirmedAt)
        .Select(a => new TickerItem(a.Slug, a.Breaking.TickerLabel[language].Trim(), a.PublishedAt, a.Breaking.ConfirmedAt!.Value))
        .FirstOrDefault();
}
