using System.Text.Json;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record SourceSnapshot(Guid Id, LocalizedText Label, string? Url, bool IsConfidential, string? Note, string? Sealed = null)
{
    public SourceInput ToInput() => new(Id, IsConfidential ? null : (LocalizedPatch)Label, Url, IsConfidential, Note, Sealed);
}
public sealed record ImageSnapshot(Guid MediaId, ImageRole Role);

/// <summary>The content of a story at one moment: everything a restore brings back, plus the status it had.</summary>
public sealed record ArticleSnapshot(
    ArticleStatus Status, string TypeId, IReadOnlyList<string> SectionIds, string? PlaceId, IReadOnlyList<string> Tags, bool IsBylineHidden,
    IReadOnlyDictionary<Language, TextSnapshot> Texts, IReadOnlyList<SourceSnapshot> Sources, IReadOnlyList<ImageSnapshot> Images)
{
    public static ArticleSnapshot Of(Article a) => new(
        a.Status, a.TypeId, a.SectionIds, a.PlaceId, [.. a.Tags], a.IsBylineHidden,
        a.Translations.ToDictionary(t => t.Language, TextSnapshot.Of),
        [.. a.Sources.OrderBy(s => s.Position).Select(s => new SourceSnapshot(s.Id, s.Label, s.Url, s.IsConfidential, s.Note, s.Sealed))],
        [.. a.Images.OrderBy(i => i.Position).Select(i => new ImageSnapshot(i.MediaId, i.Role))]);

    public string ToJson() => JsonSerializer.Serialize(this);
    public static ArticleSnapshot FromJson(string json) => JsonSerializer.Deserialize<ArticleSnapshot>(json)!;
}

/// <summary>Adds versions. They are written once and never changed.</summary>
public sealed class ArticleHistory(IArticleVersionRepository versions, TimeProvider clock)
{
    public async Task AddVersionAsync(Actor actor, Article article, VersionKind kind, string summary, LocalizedText? correctionNotes = null, Guid? restoredFrom = null, Guid? writtenBy = null, Guid? approvedBy = null, CancellationToken ct = default) =>
        versions.Add(new ArticleVersion
        {
            Id = Guid.CreateVersion7(),
            ArticleId = article.Id,
            Number = await versions.LastNumberAsync(article.Id, ct) + 1,
            CreatedAt = clock.GetUtcNow(),
            CreatedById = writtenBy ?? actor.UserId,
            ApprovedById = approvedBy,
            Kind = kind,
            Summary = summary,
            CorrectionNotes = correctionNotes ?? new(),
            RestoredFromId = restoredFrom,
            SnapshotJson = ArticleSnapshot.Of(article).ToJson(),
        });

    public void Touch(Article article)
    {
        article.Revision++;
        article.UpdatedAt = clock.GetUtcNow();
    }
}
