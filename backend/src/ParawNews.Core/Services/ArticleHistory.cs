using System.Text.Json;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record SourceSnapshot(Guid Id, LocalizedText Label, string? Url, bool IsConfidential, string? Note);
public sealed record ImageSnapshot(Guid MediaId, ImageRole Role);

/// <summary>The content of a story at one moment: everything a restore brings back, plus the status it had.</summary>
public sealed record ArticleSnapshot(
    ArticleStatus Status, string TypeId, IReadOnlyList<string> SectionIds, string? PlaceId, IReadOnlyList<string> Tags, bool IsBylineHidden,
    IReadOnlyDictionary<Language, TextSnapshot> Texts, IReadOnlyList<SourceSnapshot> Sources, IReadOnlyList<ImageSnapshot> Images)
{
    public static ArticleSnapshot Of(Article a) => new(
        a.Status, a.TypeId, a.SectionIds, a.PlaceId, [.. a.Tags], a.IsBylineHidden,
        a.Translations.ToDictionary(t => t.Language, TextSnapshot.Of),
        [.. a.Sources.OrderBy(s => s.Position).Select(s => new SourceSnapshot(s.Id, s.Label, s.Url, s.IsConfidential, s.Note))],
        [.. a.Images.OrderBy(i => i.Position).Select(i => new ImageSnapshot(i.MediaId, i.Role))]);

    public string ToJson() => JsonSerializer.Serialize(this);
    public static ArticleSnapshot FromJson(string json) => JsonSerializer.Deserialize<ArticleSnapshot>(json)!;
}

/// <summary>Adds versions and public corrections. Versions are written once and never changed.</summary>
public sealed class ArticleHistory(IArticleVersionRepository versions, AuditWriter audit, TimeProvider clock)
{
    /// <summary>The panel saves text and details in two calls: the same note from the same person within this time is one correction.</summary>
    private static readonly TimeSpan SameCorrection = TimeSpan.FromSeconds(10);

    public async Task AddVersionAsync(Actor actor, Article article, VersionKind kind, string summary, string? correctionNote = null, Guid? restoredFrom = null, CancellationToken ct = default) =>
        versions.Add(new ArticleVersion
        {
            Id = Guid.CreateVersion7(),
            ArticleId = article.Id,
            Number = await versions.LastNumberAsync(article.Id, ct) + 1,
            CreatedAt = clock.GetUtcNow(),
            CreatedById = actor.UserId,
            Kind = kind,
            Summary = summary,
            CorrectionNote = correctionNote?.Trim(),
            RestoredFromId = restoredFrom,
            SnapshotJson = ArticleSnapshot.Of(article).ToJson(),
        });

    /// <summary>Readers can see the change: a public note is needed and "corrected on" is set.</summary>
    public static void RequireNote(string? note)
    {
        if (string.IsNullOrWhiteSpace(note)) throw new DomainException(Violation.Conflict("correction_required"));
        if (ArticleRules.CheckCorrectionNote(note) is { } key) throw new DomainException(Violation.Invalid("correctionNote", key));
    }

    public void AddCorrection(Actor actor, Article article, string note)
    {
        var now = clock.GetUtcNow();
        var text = note.Trim();
        var last = article.Corrections.MaxBy(c => c.At);
        if (last is null || last.ById != actor.UserId || last.Note != text || now - last.At >= SameCorrection)
        {
            article.Corrections.Add(new ArticleCorrection { Id = Guid.CreateVersion7(), ArticleId = article.Id, At = now, ById = actor.UserId, Note = text });
            audit.Write(actor, "article.correct", "article", article.Id.ToString(), "Correction published", text);
        }
        article.CorrectedAt = now;
    }

    public void Touch(Article article)
    {
        article.Revision++;
        article.UpdatedAt = clock.GetUtcNow();
    }
}
