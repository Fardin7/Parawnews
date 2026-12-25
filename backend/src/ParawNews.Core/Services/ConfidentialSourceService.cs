using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record ShownSource(Guid Id, LocalizedText Label, string? Url, string? Note);

/// <summary>The only way to read confidential sources. Every time is written to the audit log first; if that fails, nothing is shown.</summary>
public sealed class ConfidentialSourceService(ArticleService articles, VersionService versions, CorrectionService corrections, SourceVault vault, IUnitOfWork unit, AuditWriter audit)
{
    /// <param name="versionId">The sources as they were in this version.</param>
    /// <param name="correctionId">The sources as they would be after this correction.</param>
    public async Task<IReadOnlyList<ShownSource>> ShowAsync(Actor actor, Guid articleId, Guid? versionId = null, Guid? correctionId = null, CancellationToken ct = default)
    {
        var article = await articles.GetAsync(actor, articleId, ct);
        if (!ArticleRules.CanSeeConfidentialSources(actor, article)) throw new DomainException(Violation.Forbidden());
        if (versionId is not null && correctionId is not null) throw new DomainException(Violation.Invalid("versionId", "val.unknown"));

        var (sources, where) = (ArticleSnapshot.Of(article).Sources, "");
        if (versionId is { } version)
        {
            var (summary, snapshot) = await versions.GetAsync(actor, articleId, version, ct);
            (sources, where) = (snapshot.Sources, $" of version {summary.Number}");
        }
        if (correctionId is { } correction) (sources, where) = ((await corrections.GetAsync(actor, articleId, correction, ct)).After.Sources, " of a correction");

        var confidential = sources.Where(s => s is { IsConfidential: true, Sealed: not null }).ToList();
        audit.Write(actor, "source.view", "article", articleId.ToString(), $"Confidential sources{where} shown: {confidential.Count}");
        await unit.SaveChangesAsync(ct);
        return confidential.ConvertAll(s =>
        {
            var secret = vault.Open(articleId, s.Sealed!);
            return new ShownSource(s.Id, secret.Label, secret.Url, secret.Note);
        });
    }
}
