using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record VersionSummary(Guid Id, int Number, DateTimeOffset CreatedAt, Guid CreatedById, VersionKind Kind, string Summary, string? CorrectionNote, Guid? RestoredFromId)
{
    public static VersionSummary Of(ArticleVersion v) => new(v.Id, v.Number, v.CreatedAt, v.CreatedById, v.Kind, v.Summary, v.CorrectionNote, v.RestoredFromId);
}

public sealed class VersionService(ArticleService articles, IArticleVersionRepository versions, IUnitOfWork unit, ArticleHistory history, AuditWriter audit)
{
    public async Task<IReadOnlyList<VersionSummary>> ListAsync(Actor actor, Guid articleId, CancellationToken ct = default)
    {
        await articles.GetAsync(actor, articleId, ct); // refuses when the person may not see the story
        return [.. (await versions.ListAsync(articleId, ct)).OrderByDescending(v => v.Number).Select(VersionSummary.Of)];
    }

    /// <summary>Confidential sources are removed from old versions too.</summary>
    public async Task<(VersionSummary Summary, ArticleSnapshot Snapshot)> GetAsync(Actor actor, Guid articleId, Guid versionId, CancellationToken ct = default)
    {
        var article = await articles.GetAsync(actor, articleId, ct);
        var version = await versions.FindAsync(articleId, versionId, ct) ?? throw new DomainException(Violation.NotFound());
        var snapshot = ArticleSnapshot.FromJson(version.SnapshotJson);
        if (!ArticleRules.CanSeeConfidentialSources(actor, article)) snapshot = snapshot with { Sources = [.. snapshot.Sources.Where(s => !s.IsConfidential)] };
        return (VersionSummary.Of(version), snapshot);
    }

    /// <summary>
    /// Copies the content of an old version into a NEW version; history is never rewritten and the status is kept, except
    /// that approved text that changes needs a new approval. On a published story it is a correction.
    /// </summary>
    public async Task<Article> RestoreAsync(Actor actor, Guid articleId, Guid versionId, string? correctionNote = null, int? expectedRevision = null, CancellationToken ct = default)
    {
        var article = await articles.OpenAsync(actor, articleId, ct);
        if (!actor.Can(Permissions.ArticleEditAny) || !ArticleRules.CanEdit(actor, article)) throw new DomainException(Violation.Forbidden());
        Guard.Revision(article.Revision, expectedRevision);
        var version = await versions.FindAsync(articleId, versionId, ct) ?? throw new DomainException(Violation.NotFound());
        var isCorrection = article.Status == ArticleStatus.Published;
        if (isCorrection) ArticleHistory.RequireNote(correctionNote);

        var old = ArticleSnapshot.FromJson(version.SnapshotJson);
        history.Touch(article);
        foreach (var t in article.Translations)
        {
            if (!old.Texts.TryGetValue(t.Language, out var text) || text.SameAs(TextSnapshot.Of(t))) continue;
            (t.Headline, t.Standfirst, t.KeyPoints, t.BodyHtml) = (text.Headline, text.Standfirst, [.. text.KeyPoints], text.BodyHtml);
            (t.UpdatedAt, t.UpdatedById) = (article.UpdatedAt, actor.UserId);
            if (t.Status == TranslationStatus.NotStarted) t.Status = TranslationStatus.Draft;
            if (ArticleRules.IsLive(article, t.Language)) ArticleService.RequireCompleteText(t);
            else articles.ReopenApproval(actor, article, t); // approved but not live yet: must be approved again
        }
        article.TypeId = old.TypeId;
        article.IsBylineHidden = old.IsBylineHidden;
        article.PlaceId = old.PlaceId;
        article.Tags = [.. old.Tags];
        article.Sections.RemoveAll(s => !old.SectionIds.Contains(s.SectionId));
        for (var i = 0; i < old.SectionIds.Count; i++)
        {
            if (article.Sections.FirstOrDefault(s => s.SectionId == old.SectionIds[i]) is { } link) link.Position = i;
            else article.Sections.Add(new ArticleSection { ArticleId = article.Id, SectionId = old.SectionIds[i], Position = i });
        }
        ArticleService.ReplaceSources(article, [.. old.Sources.Select(s => new SourceInput(s.Id, s.Label, s.Url, s.IsConfidential, s.Note))], ArticleRules.CanSeeConfidentialSources(actor, article));
        ArticleService.ReplaceImages(article, old.Images);

        if (isCorrection) history.AddCorrection(actor, article, correctionNote!);
        var summary = $"Restored version {version.Number}";
        await history.AddVersionAsync(actor, article, VersionKind.Restore, summary, isCorrection ? correctionNote : null, version.Id, ct);
        audit.Write(actor, "version.restore", "article", articleId.ToString(), summary, isCorrection ? correctionNote : null);
        await unit.SaveChangesAsync(ct);
        return await articles.GetAsync(actor, articleId, ct);
    }
}
