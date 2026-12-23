using System.Text.Json;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record ProposeCorrection(LocalizedText? Notes)
{
    /// <summary>Only languages readers can see. Any other language is still ordinary translation work.</summary>
    public IReadOnlyDictionary<Language, SaveTranslation> Texts { get; init; } = new Dictionary<Language, SaveTranslation>();
    public IReadOnlyList<string>? Tags { get; init; }
    public bool? IsBylineHidden { get; init; }
    public IReadOnlyList<SourceInput>? Sources { get; init; }
    public IReadOnlyList<ImageInput>? Images { get; init; }

    internal UpdateArticle Details => new() { Tags = Tags, IsBylineHidden = IsBylineHidden, Sources = Sources, Images = Images };
}

/// <summary>What a correction changes and nothing else, so work on other parts of the story is never overwritten.</summary>
public sealed record CorrectionContent(
    IReadOnlyDictionary<Language, TextSnapshot> Texts, IReadOnlyDictionary<Language, IReadOnlyDictionary<Guid, string>> SourceLabels,
    IReadOnlyList<string>? Tags, bool? IsBylineHidden, IReadOnlyList<SourceInput>? Sources, IReadOnlyList<ImageInput>? Images, bool MayChangeConfidential)
{
    public string ToJson() => JsonSerializer.Serialize(this);
    public static CorrectionContent FromJson(string json) => JsonSerializer.Deserialize<CorrectionContent>(json)!;
}

/// <summary>The story as readers see it now, and as it would be after the correction.</summary>
public sealed record CorrectionView(CorrectionProposal Correction, ArticleSnapshot Before, ArticleSnapshot After);

/// <summary>Corrections of published stories: one person writes, another one decides. Readers see nothing before that.</summary>
public sealed class CorrectionService(ArticleService articles, IUnitOfWork unit, ArticleHistory history, AuditWriter audit, TimeProvider clock)
{
    public async Task<Article> ProposeAsync(Actor actor, Guid articleId, ProposeCorrection input, int? expectedRevision = null, CancellationToken ct = default)
    {
        var article = await articles.OpenAsync(actor, articleId, ct);
        CorrectionRules.BlockedToPropose(actor, article).ThrowIfRefused();
        Guard.Revision(article.Revision, expectedRevision);
        if (input.Texts.Count > 0 && !actor.Can(Permissions.TranslationEdit)) throw new DomainException(Violation.Forbidden());
        if (input.Texts.Keys.Any(l => !ArticleRules.IsLive(article, l))) throw new DomainException(Violation.Conflict("language_not_live"));

        (await articles.CheckPatchAsync(article, input.Details, ct)).ToViolation().ThrowIfRefused();
        var texts = new Dictionary<Language, TextSnapshot>();
        var labels = new Dictionary<Language, IReadOnlyDictionary<Guid, string>>();
        foreach (var (language, text) in input.Texts)
        {
            var before = TextSnapshot.Of(article.Translation(language));
            var after = articles.Merge(before, text);
            ArticleService.CheckLimits(after, text).ToViolation().ThrowIfRefused();
            if (!after.SameAs(before)) texts[language] = after;
            if (language != Languages.Source && text.SourceLabels is { Count: > 0 }) labels[language] = text.SourceLabels;
        }
        var content = new CorrectionContent(texts, labels, input.Tags, input.IsBylineHidden, input.Sources, input.Images, ArticleRules.CanSeeConfidentialSources(actor, article));
        return await SaveAsync(actor, article, content, input.Notes, null, ct);
    }

    /// <summary>
    /// Restoring an old version of a published story. Covers what readers see; categories, type and location are changed
    /// without a correction, and languages that are not live stay as they are.
    /// </summary>
    internal async Task<Article> ProposeRestoreAsync(Actor actor, Article article, ArticleVersion version, ArticleSnapshot old, LocalizedText? notes, CancellationToken ct)
    {
        CorrectionRules.BlockedToPropose(actor, article).ThrowIfRefused();
        var texts = old.Texts.Where(x => ArticleRules.IsLive(article, x.Key) && !x.Value.SameAs(TextSnapshot.Of(article.Translation(x.Key)))).ToDictionary(x => x.Key, x => x.Value);
        var content = new CorrectionContent(texts, new Dictionary<Language, IReadOnlyDictionary<Guid, string>>(), old.Tags, old.IsBylineHidden,
            [.. old.Sources.Select(s => new SourceInput(s.Id, s.Label, s.Url, s.IsConfidential, s.Note))],
            [.. old.Images.Select(i => new ImageInput(i.MediaId, i.Role))], ArticleRules.CanSeeConfidentialSources(actor, article));
        return await SaveAsync(actor, article, content, notes, version, ct);
    }

    private async Task<Article> SaveAsync(Actor actor, Article article, CorrectionContent content, LocalizedText? notes, ArticleVersion? restored, CancellationToken ct)
    {
        var draft = Copy(article);
        var changed = Apply(draft, content);
        if (changed.Count == 0) throw new DomainException(Violation.Conflict("nothing_changed"));
        var languages = content.Texts.Keys.Union(content.SourceLabels.Keys).Order().ToList();
        var noteLanguages = CorrectionRules.NoteLanguages(article, languages);
        CorrectionRules.CheckNotes(notes, noteLanguages).ThrowIfRefused();
        // A note for a language that does not change would tell its readers about a correction they cannot find.
        notes = noteLanguages.Aggregate(new LocalizedText(), (kept, l) => kept.With(l, notes![l].Trim()));
        foreach (var language in content.Texts.Keys) ArticleService.RequireCompleteText(draft.Translation(language));

        article.CorrectionProposals.Add(new CorrectionProposal
        {
            Id = Guid.CreateVersion7(), ArticleId = article.Id, ProposedById = actor.UserId, ProposedAt = clock.GetUtcNow(), Notes = notes,
            Languages = languages.Count > 0 ? languages : [Languages.Source], ContentJson = content.ToJson(), RestoredFromId = restored?.Id,
        });
        history.Touch(article);
        var summary = restored is null ? $"Waiting for a second person. Changes: {string.Join(", ", changed)}" : $"Waiting for a second person. Restores version {restored.Number}";
        audit.Write(actor, "correction.propose", "article", article.Id.ToString(), summary, ForAudit(notes));
        await unit.SaveChangesAsync(ct);
        return await articles.GetAsync(actor, article.Id, ct);
    }

    public async Task<CorrectionView> GetAsync(Actor actor, Guid articleId, Guid correctionId, CancellationToken ct = default)
    {
        var article = await articles.GetAsync(actor, articleId, ct); // a detached copy, already without what this person may not see
        var correction = Find(article, correctionId);
        var content = CorrectionContent.FromJson(correction.ContentJson);
        var after = Copy(article);
        Apply(after, content);
        if (!ArticleRules.CanSeeConfidentialSources(actor, article)) after.Sources.RemoveAll(s => s.IsConfidential);
        return new(correction, ArticleSnapshot.Of(article), ArticleSnapshot.Of(after));
    }

    public async Task<Article> TransitionAsync(Actor actor, Guid articleId, Guid correctionId, CorrectionAction action, string? comment = null, int? expectedRevision = null, CancellationToken ct = default)
    {
        var article = await articles.OpenAsync(actor, articleId, ct);
        Guard.Revision(article.Revision, expectedRevision);
        var correction = Find(article, correctionId);
        CorrectionRules.Check(actor, correction, action, comment).ThrowIfRefused();

        var now = clock.GetUtcNow();
        (correction.DecidedById, correction.DecidedAt) = (actor.UserId, now);
        history.Touch(article);
        switch (action)
        {
            case CorrectionAction.Approve:
                correction.Status = CorrectionStatus.Approved;
                await PublishAsync(actor, article, correction, now, ct);
                break;
            case CorrectionAction.SendBack:
                (correction.Status, correction.DecisionComment) = (CorrectionStatus.SentBack, comment!.Trim());
                audit.Write(actor, "correction.sendBack", "article", articleId.ToString(), "Correction sent back; readers keep the current text", comment);
                break;
            default:
                correction.Status = CorrectionStatus.Withdrawn;
                audit.Write(actor, "correction.withdraw", "article", articleId.ToString(), "Correction withdrawn by its author");
                break;
        }
        await unit.SaveChangesAsync(ct);
        return await articles.GetAsync(actor, articleId, ct);
    }

    private async Task PublishAsync(Actor actor, Article article, CorrectionProposal correction, DateTimeOffset now, CancellationToken ct)
    {
        var content = CorrectionContent.FromJson(correction.ContentJson);
        var changed = Apply(article, content);
        // First mark English and German, then clear the ones this correction has just brought up to date.
        if (content.Texts.ContainsKey(Languages.Source)) articles.SourceTextChanged(actor, article);
        foreach (var language in content.Texts.Keys)
        {
            var t = article.Translation(language);
            ArticleService.RequireCompleteText(t);
            (t.UpdatedAt, t.UpdatedById) = (now, correction.ProposedById);
            (t.ReviewedAt, t.ReviewerId, t.SourceChangedAt) = (now, actor.UserId, null);
        }
        article.Corrections.Add(new ArticleCorrection
        {
            Id = Guid.CreateVersion7(), ArticleId = article.Id, At = now, ById = correction.ProposedById, ApprovedById = actor.UserId, Notes = correction.Notes,
        });
        article.CorrectedAt = now;
        await history.AddVersionAsync(actor, article, correction.RestoredFromId is null ? VersionKind.Correction : VersionKind.Restore,
            $"Correction: {string.Join(", ", changed)}", correction.Notes, correction.RestoredFromId, correction.ProposedById, actor.UserId, ct);
        audit.Write(actor, "correction.approve", "article", article.Id.ToString(), "Correction approved and published", ForAudit(correction.Notes));
    }

    private static string ForAudit(LocalizedText notes) =>
        string.Join(" / ", Languages.All.Where(l => notes[l].Length > 0).Select(l => $"{l.Code()}: {notes[l]}"));

    private static CorrectionProposal Find(Article article, Guid id) =>
        article.CorrectionProposals.FirstOrDefault(p => p.Id == id) ?? throw new DomainException(Violation.NotFound());

    /// <summary>Puts the correction on a story (or on a copy, to look at it). Returns what changed.</summary>
    private static List<string> Apply(Article article, CorrectionContent content)
    {
        var changed = new List<string>();
        foreach (var (language, text) in content.Texts.OrderBy(x => x.Key))
        {
            var t = article.Translation(language);
            changed.Add(ArticleRules.DescribeChange(language, TextSnapshot.Of(t), text));
            (t.Headline, t.Standfirst, t.KeyPoints, t.BodyHtml) = (text.Headline, text.Standfirst, [.. text.KeyPoints], text.BodyHtml);
        }
        changed.AddRange(ArticleService.ApplyDetails(article,
            new UpdateArticle { Tags = content.Tags, IsBylineHidden = content.IsBylineHidden, Sources = content.Sources, Images = content.Images }, content.MayChangeConfidential));
        foreach (var (language, labels) in content.SourceLabels)
            if (ArticleService.ApplySourceLabels(article, language, labels)) changed.Add($"{language.Code()}: source names");
        return changed;
    }

    /// <summary>Enough of a copy to try a correction on without touching the stored story.</summary>
    private static Article Copy(Article a) => new()
    {
        Id = a.Id, Status = a.Status, TypeId = a.TypeId, Sections = a.Sections, PlaceId = a.PlaceId, Tags = [.. a.Tags], IsBylineHidden = a.IsBylineHidden,
        Translations = [.. a.Translations.Select(t => new ArticleTranslation
        {
            ArticleId = a.Id, Language = t.Language, Status = t.Status, Headline = t.Headline, Standfirst = t.Standfirst, KeyPoints = [.. t.KeyPoints], BodyHtml = t.BodyHtml,
        })],
        Sources = [.. a.Sources.Select(s => new Source { Id = s.Id, ArticleId = a.Id, Position = s.Position, Label = s.Label, Url = s.Url, IsConfidential = s.IsConfidential, Note = s.Note })],
        Images = [.. a.Images.Select(i => new ArticleImage { ArticleId = a.Id, MediaId = i.MediaId, Position = i.Position, Role = i.Role })],
    };
}
