using System.Security.Cryptography;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record CreateArticle(IReadOnlyList<string> SectionIds, string? TypeId = null, string? PlaceId = null, bool IsBreaking = false, DateTimeOffset? Deadline = null);

public sealed record SourceInput(Guid? Id, LocalizedPatch? Label, string? Url = null, bool IsConfidential = false, string? Note = null, string? Sealed = null);

public sealed record ImageInput(Guid MediaId, ImageRole? Role = null);

public sealed record UpdateArticle
{
    public string? TypeId { get; init; }
    public IReadOnlyList<string>? SectionIds { get; init; }
    public Optional<string> PlaceId { get; init; }
    public IReadOnlyList<string>? Tags { get; init; }
    public bool? IsBylineHidden { get; init; }
    public IReadOnlyList<SourceInput>? Sources { get; init; }
    public IReadOnlyList<ImageInput>? Images { get; init; }
    public bool? IsBreaking { get; init; }
    public LocalizedPatch? TickerLabel { get; init; }
    public Optional<DateTimeOffset?> Deadline { get; init; }
    private bool ChangesClassification => TypeId is not null || SectionIds is not null || PlaceId.IsSet;
    private bool ChangesBreaking => IsBreaking is not null || TickerLabel is not null;
    private bool ChangesContent => Tags is not null || IsBylineHidden is not null || Sources is not null || Images is not null || Deadline.IsSet;

    /// <summary>Only type, category or location: not story text, so no correction.</summary>
    public bool IsClassificationOnly => ChangesClassification && !ChangesBreaking && !ChangesContent;
    /// <summary>On a published story these change only through a correction (CorrectionService).</summary>
    public bool NeedsCorrection => ChangesContent;
}

public sealed record SaveTranslation
{
    public string? Headline { get; init; }
    public string? Standfirst { get; init; }
    public IReadOnlyList<string>? KeyPoints { get; init; }
    public string? BodyHtml { get; init; }
    public TranslationOrigin? Origin { get; init; }
    /// <summary>English and German only: source id -> label in this language.</summary>
    public IReadOnlyDictionary<Guid, string>? SourceLabels { get; init; }
}

public sealed record ArticleQuery
{
    /// <summary>Includes the subcategories.</summary>
    public string? SectionId { get; init; }
    public string? TypeId { get; init; }
    public string? PlaceId { get; init; }
    public IReadOnlyCollection<ArticleStatus> Statuses { get; init; } = [];
    public Language? Language { get; init; }
    public TranslationStatus? LanguageStatus { get; init; }
    public Guid? AuthorId { get; init; }
    public bool? IsBreaking { get; init; }
    public bool OnlyOverdue { get; init; }
    /// <summary>Only what waits for this person's review.</summary>
    public Actor? ReviewableBy { get; init; }
    public DateTimeOffset? From { get; init; }
    public DateTimeOffset? To { get; init; }
    public string? Search { get; init; }
    public ArticleSort Sort { get; init; } = ArticleSort.UpdatedNewest;
    public int Page { get; init; } = 1;
    public int PageSize { get; init; } = 20;
}

public enum ArticleSort { UpdatedNewest, UpdatedOldest, PublishedNewest, PublishedOldest, Deadline, ScheduledAt }

/// <summary>Reading, writing and classifying stories. Status changes are in WorkflowService.</summary>
public sealed class ArticleService(
    IArticleRepository articles, ITermRepository<Section> sections, ITermRepository<ContentType> types, ITermRepository<Place> places,
    IMediaRepository media, IRichTextSanitizer sanitizer, SourceVault vault, IUnitOfWork unit, ArticleHistory history, AuditWriter audit, TimeProvider clock)
{
    // ---------------------------------------------------------------- reading

    /// <summary>Not found also when the person may not see it. Confidential sources are removed for everyone without access and sealed for the others.</summary>
    public async Task<Article> GetAsync(Actor actor, Guid id, CancellationToken ct = default)
    {
        var article = await articles.FindReadOnlyAsync(id, ct);
        if (article is null || !ArticleRules.CanView(actor, article)) throw new DomainException(Violation.NotFound());
        if (!ArticleRules.CanSeeConfidentialSources(actor, article)) article.Sources.RemoveAll(s => s.IsConfidential);
        return article;
    }

    public async Task<PagedResult<Article>> ListAsync(Actor actor, ArticleQuery query, CancellationToken ct = default)
    {
        actor.RequireActive();
        string[] sectionIds = query.SectionId is null ? [] : [query.SectionId, .. TaxonomyRules.Descendants(await sections.ListAsync(ct), query.SectionId)];
        var found = await articles.ListAsync(new ArticleFilter
        {
            VisibleToAuthorId = actor.Can(Permissions.ArticleRead) ? null : actor.UserId,
            Statuses = query.Statuses, SectionIds = sectionIds, TypeId = query.TypeId, PlaceId = query.PlaceId,
            AuthorId = query.AuthorId, IsBreaking = query.IsBreaking, UpdatedFrom = query.From, UpdatedTo = query.To,
        }, ct);

        var now = clock.GetUtcNow();
        IEnumerable<Article> list = found;
        if (query.Language is { } language)
            list = list.Where(a => query.LanguageStatus is { } wanted ? a.Translation(language).Status == wanted : a.Translation(language).Status != TranslationStatus.NotStarted);
        if (query.OnlyOverdue) list = list.Where(a => ArticleRules.IsOverdue(a, now));
        if (query.ReviewableBy is { } reviewer) list = list.Where(a => ArticleRules.NeedsReviewBy(reviewer, a));
        if (TextRules.NormalizeForSearch(query.Search) is { Length: > 0 } text)
            list = list.Where(a => a.Translations.Any(t => TextRules.NormalizeForSearch($"{t.Headline} {t.Standfirst}").Contains(text, StringComparison.Ordinal)));

        var never = DateTimeOffset.MaxValue;
        list = query.Sort switch
        {
            ArticleSort.UpdatedOldest => list.OrderBy(a => a.UpdatedAt),
            ArticleSort.PublishedNewest => list.OrderByDescending(a => a.PublishedAt ?? DateTimeOffset.MinValue),
            ArticleSort.PublishedOldest => list.OrderBy(a => a.PublishedAt ?? never),
            ArticleSort.Deadline => list.OrderBy(a => a.Deadline ?? never),
            ArticleSort.ScheduledAt => list.OrderBy(a => a.ScheduledAt ?? never),
            _ => list.OrderByDescending(a => a.UpdatedAt),
        };
        return PagedResult<Article>.Of([.. list], query.Page, query.PageSize);
    }

    // ---------------------------------------------------------------- creating

    public async Task<Article> CreateAsync(Actor actor, CreateArticle input, CancellationToken ct = default)
    {
        actor.Require(Permissions.ArticleCreate);
        var allTypes = await types.ListAsync(ct);
        var typeId = input.TypeId ?? allTypes.Where(t => t.IsActive).OrderBy(t => t.Order).Select(t => t.Id).FirstOrDefault();
        var errors = new FieldErrors();
        if (!AreValidSections(input.SectionIds, await sections.ListAsync(ct), [])) errors["sectionIds"] = "val.sections";
        if (!allTypes.Any(t => t.Id == typeId && t.IsActive)) errors["typeId"] = "val.type";
        if (input.PlaceId is not null && !(await places.ListAsync(ct)).Any(p => p.Id == input.PlaceId && p.IsActive)) errors["place"] = "val.place";
        errors.ToViolation().ThrowIfRefused();

        var now = clock.GetUtcNow();
        var id = Guid.CreateVersion7();
        var article = new Article
        {
            Id = id,
            Slug = await NewSlugAsync(ct),
            Status = ArticleStatus.Draft,
            TypeId = typeId!,
            Sections = ToLinks(id, input.SectionIds),
            PlaceId = input.PlaceId,
            AuthorId = actor.UserId,
            CreatedById = actor.UserId,
            CreatedAt = now,
            UpdatedAt = now,
            Deadline = input.Deadline?.ToUniversalTime(),
            IsBreaking = input.IsBreaking,
            Translations = [.. Languages.All.Select(l => new ArticleTranslation
            {
                ArticleId = id, Language = l, Status = l == Languages.Source ? TranslationStatus.Draft : TranslationStatus.NotStarted,
            })],
        };
        if (input.IsBreaking) article.Breaking = new BreakingInfo { FlaggedById = actor.UserId, FlaggedAt = now };
        articles.Add(article);
        await history.AddVersionAsync(actor, article, VersionKind.Created, "Created", ct: ct);
        audit.Write(actor, "article.create", "article", id.ToString(), "Draft created");
        if (input.IsBreaking) audit.Write(actor, "breaking.flag", "article", id.ToString(), "Flagged as breaking; waiting for the chief editor");
        await unit.SaveChangesAsync(ct);
        return await GetAsync(actor, id, ct);
    }

    // ---------------------------------------------------------------- details

    public async Task<Article> UpdateAsync(Actor actor, Guid id, UpdateArticle patch, int? expectedRevision = null, CancellationToken ct = default)
    {
        var article = await OpenAsync(actor, id, ct);
        if (!(patch.IsClassificationOnly ? ArticleRules.CanClassify(actor, article) : ArticleRules.CanEdit(actor, article))) throw new DomainException(Violation.Forbidden());
        Guard.Revision(article.Revision, expectedRevision);
        if (article.Status == ArticleStatus.Published && patch.NeedsCorrection) throw new DomainException(Violation.Conflict("correction_required"));

        var errors = await CheckPatchAsync(article, patch, ct);
        errors.ToViolation().ThrowIfRefused();
        if (patch.IsBreaking == false && article is { IsBreaking: true, Breaking.ConfirmedAt: not null }) throw new DomainException(Violation.Conflict("use_withdraw"));
        if (patch.TickerLabel is not null && !(patch.IsBreaking ?? article.IsBreaking)) throw new DomainException(Violation.Conflict("not_breaking"));

        var classified = ApplyClassification(article, patch);
        var changed = ApplyDetails(article, patch, ArticleRules.CanSeeConfidentialSources(actor, article));
        ApplyBreaking(actor, article, patch, changed);
        if (classified.Count == 0 && changed.Count == 0) return await GetAsync(actor, id, ct);

        history.Touch(article);
        string[] all = [.. classified, .. changed];
        var summary = $"Changed: {string.Join(", ", all)}";
        audit.Write(actor, changed.Count == 0 ? "article.classify" : "article.update", "article", id.ToString(), summary);
        await history.AddVersionAsync(actor, article, VersionKind.Edit, summary, ct: ct);
        await unit.SaveChangesAsync(ct);
        return await GetAsync(actor, id, ct);
    }

    internal async Task<FieldErrors> CheckPatchAsync(Article article, UpdateArticle patch, CancellationToken ct)
    {
        var errors = new FieldErrors();
        if (patch.SectionIds is not null && !AreValidSections(patch.SectionIds, await sections.ListAsync(ct), article.SectionIds)) errors["sectionIds"] = "val.sections";
        // A new choice must be active; what the story already has may stay after it is switched off.
        if (patch.TypeId is not null && patch.TypeId != article.TypeId && !(await types.ListAsync(ct)).Any(t => t.Id == patch.TypeId && t.IsActive)) errors["typeId"] = "val.type";
        if (patch.PlaceId is { IsSet: true, Value: { } placeId } && placeId != article.PlaceId && !(await places.ListAsync(ct)).Any(p => p.Id == placeId && p.IsActive)) errors["place"] = "val.place";
        if (patch.TickerLabel is not null) BreakingRules.CheckLabel(patch.TickerLabel.ApplyTo(article.Breaking.TickerLabel), errors);
        if (patch.Tags?.Count > ArticleRules.TagsMax) errors["tags"] = "val.tooLong";
        if (patch.Images is { } images && (images.Select(i => i.MediaId).Distinct().Count() != images.Count
            || (await media.ListAsync([.. images.Select(i => i.MediaId)], ct)).Count != images.Count)) errors["images"] = "val.images";
        if (patch.Sources is { } sources)
        {
            if (sources.Count > ArticleRules.SourcesMax) errors["sources"] = "val.sourcesMany";
            else if (sources.Any(s => s.Url is { Length: > 0 } url && !IsWebAddress(url))) errors["sources"] = "val.sourceUrl";
            else if (sources.Any(s => TextRules.TooLong("label", s.Label?.ApplyTo(new()) ?? new(), ArticleRules.SourceLabelMax).Any() || s.Note?.Length > ArticleRules.SourceNoteMax)) errors["sources"] = "val.tooLong";
        }
        return errors;
    }

    private static List<string> ApplyClassification(Article article, UpdateArticle patch)
    {
        var changed = new List<string>();
        if (patch.SectionIds is { } ids && !ids.SequenceEqual(article.SectionIds))
        {
            article.Sections.RemoveAll(s => !ids.Contains(s.SectionId));
            for (var i = 0; i < ids.Count; i++)
            {
                if (article.Sections.FirstOrDefault(s => s.SectionId == ids[i]) is { } link) link.Position = i;
                else article.Sections.Add(new ArticleSection { ArticleId = article.Id, SectionId = ids[i], Position = i });
            }
            changed.Add("sections");
        }
        if (patch.TypeId is { } typeId && typeId != article.TypeId) { article.TypeId = typeId; changed.Add("type"); }
        if (patch.PlaceId.IsSet && patch.PlaceId.Value != article.PlaceId) { article.PlaceId = patch.PlaceId.Value; changed.Add("place"); }
        return changed;
    }

    internal List<string> ApplyDetails(Article article, UpdateArticle patch, bool maySeeConfidential)
    {
        var changed = new List<string>();
        if (patch.Tags is not null)
        {
            var tags = patch.Tags.Select(t => t.Trim()).Where(t => t.Length > 0).Distinct().ToList();
            if (!tags.SequenceEqual(article.Tags)) { article.Tags = tags; changed.Add("tags"); }
        }
        if (patch.IsBylineHidden is { } hidden && hidden != article.IsBylineHidden) { article.IsBylineHidden = hidden; changed.Add("byline"); }
        if (patch.Deadline.IsSet && patch.Deadline.Value?.ToUniversalTime() != article.Deadline) { article.Deadline = patch.Deadline.Value?.ToUniversalTime(); changed.Add("deadline"); }
        if (patch.Sources is not null && ReplaceSources(article, patch.Sources, maySeeConfidential)) changed.Add("sources");
        if (patch.Images is not null && ReplaceImages(article, [.. patch.Images.Select((x, i) => new ImageSnapshot(x.MediaId, i == 0 && x.Role != ImageRole.Inline ? ImageRole.Lead : ImageRole.Inline))])) changed.Add("images");
        return changed;
    }

    private void ApplyBreaking(Actor actor, Article article, UpdateArticle patch, List<string> changed)
    {
        var id = article.Id.ToString();
        if (patch.IsBreaking is { } flag && flag != article.IsBreaking)
        {
            article.IsBreaking = flag;
            // A new flag always needs a new confirmation; the ticker text may stay.
            article.Breaking = new BreakingInfo
            {
                TickerLabel = article.Breaking.TickerLabel with { },
                FlaggedById = flag ? actor.UserId : null,
                FlaggedAt = flag ? clock.GetUtcNow() : null,
            };
            audit.Write(actor, flag ? "breaking.flag" : "breaking.unflag", "article", id, flag ? "Flagged as breaking; waiting for the chief editor" : "Breaking flag removed");
            changed.Add("breaking");
        }
        if (patch.TickerLabel?.ApplyTo(article.Breaking.TickerLabel) is { } label && label != article.Breaking.TickerLabel)
        {
            article.Breaking.TickerLabel = label;
            if (article.Breaking.ConfirmedAt is not null)
            {
                article.Breaking.ConfirmedAt = null;
                article.Breaking.ConfirmedById = null;
                audit.Write(actor, "breaking.unconfirm", "article", id, "Ticker text changed; confirmation reset");
            }
            changed.Add("ticker text");
        }
    }

    // ---------------------------------------------------------------- text of one language

    /// <summary>
    /// Autosave writes no version. Changing approved text needs a new approval; a live language changes only through a
    /// correction that a second person approves (CorrectionService).
    /// </summary>
    public async Task<Article> SaveTranslationAsync(Actor actor, Guid id, Language language, SaveTranslation input, bool autosave = false, int? expectedRevision = null, CancellationToken ct = default)
    {
        var article = await OpenAsync(actor, id, ct);
        if (!actor.Can(Permissions.TranslationEdit) || !ArticleRules.CanEdit(actor, article)) throw new DomainException(Violation.Forbidden());
        if (ArticleRules.IsLive(article, language)) throw new DomainException(Violation.Conflict("correction_required"));
        Guard.Revision(article.Revision, expectedRevision);

        var t = article.Translation(language);
        var before = TextSnapshot.Of(t);
        var after = Merge(before, input);
        CheckLimits(after, input).ToViolation().ThrowIfRefused();

        var labelsChanged = language != Languages.Source && ApplySourceLabels(article, language, input.SourceLabels);
        var textChanged = !after.SameAs(before);
        var originChanged = input.Origin is TranslationOrigin.Human or TranslationOrigin.PastedFromTool && input.Origin != t.Origin;
        if (!textChanged && !labelsChanged && !originChanged) return await GetAsync(actor, id, ct);

        (t.Headline, t.Standfirst, t.KeyPoints, t.BodyHtml) = (after.Headline, after.Standfirst, [.. after.KeyPoints], after.BodyHtml);
        if (originChanged) t.Origin = input.Origin!.Value;
        if (t.Status == TranslationStatus.NotStarted) t.Status = TranslationStatus.Draft;
        t.UpdatedAt = clock.GetUtcNow();
        t.UpdatedById = actor.UserId;
        if (textChanged || labelsChanged) ReopenApproval(actor, article, t);
        if (textChanged && language == Languages.Source) SourceTextChanged(actor, article);
        history.Touch(article);

        var summary = ArticleRules.DescribeChange(language, before, after) + (labelsChanged ? "; source names" : "");
        if (!autosave)
        {
            await history.AddVersionAsync(actor, article, VersionKind.Edit, summary, ct: ct);
            audit.Write(actor, "translation.save", "translation", $"{id}:{language.Code()}", summary);
        }
        await unit.SaveChangesAsync(ct);
        return await GetAsync(actor, id, ct);
    }

    /// <summary>What is not sent stays as it is. All new HTML goes through the sanitiser here.</summary>
    internal TextSnapshot Merge(TextSnapshot before, SaveTranslation input) => new(
        input.Headline ?? before.Headline, input.Standfirst ?? before.Standfirst,
        input.KeyPoints is null ? before.KeyPoints : [.. Enumerable.Range(0, 3).Select(i => input.KeyPoints.ElementAtOrDefault(i) ?? "")],
        input.BodyHtml is null ? before.BodyHtml : sanitizer.Sanitize(input.BodyHtml));

    internal static FieldErrors CheckLimits(TextSnapshot text, SaveTranslation input)
    {
        var errors = new FieldErrors();
        if (text.Headline.Length > ArticleRules.HeadlineMax) errors["headline"] = "val.tooLong";
        if (text.Standfirst.Length > ArticleRules.StandfirstMax) errors["standfirst"] = "val.tooLong";
        if (text.KeyPoints.Any(k => k.Length > ArticleRules.KeyPointMax) || input.KeyPoints?.Count > 3) errors["keyPoints"] = "val.tooLong";
        if (text.BodyHtml.Length > ArticleRules.BodyMax) errors["body"] = "val.tooLong";
        if (input.SourceLabels?.Values.Any(v => v.Length > ArticleRules.SourceLabelMax) == true) errors["sourceLabels"] = "val.tooLong";
        return errors;
    }

    internal static bool ApplySourceLabels(Article article, Language language, IReadOnlyDictionary<Guid, string>? labels)
    {
        var changed = false;
        foreach (var source in article.Sources.Where(s => !s.IsConfidential)) // confidential ones are never translated
        {
            if (labels is null || !labels.TryGetValue(source.Id, out var label) || label.Trim() == source.Label[language]) continue;
            source.Label = source.Label.With(language, label.Trim());
            changed = true;
        }
        return changed;
    }

    /// <summary>What was approved must be what is published: a changed approved text is approved again.</summary>
    internal void ReopenApproval(Actor actor, Article article, ArticleTranslation t)
    {
        if (t.Status != TranslationStatus.Approved) return;
        t.ReviewerId = null;
        t.ReviewedAt = null;
        if (t.Language != Languages.Source || article.Status is not (ArticleStatus.Approved or ArticleStatus.Scheduled))
        {
            t.Status = TranslationStatus.Draft;
            return;
        }
        t.Status = TranslationStatus.AwaitingReview;
        article.Status = ArticleStatus.InReview;
        article.ScheduledAt = null;
        article.ApprovedAt = null;
        article.ApprovedById = null;
        audit.Write(actor, "article.reopened", "article", article.Id.ToString(), "Approved text changed: back to review");
    }

    /// <summary>
    /// English and German were approved against the old Persian text. Not live yet: they go back to review. Live: readers
    /// keep them, but they are marked until a native reviewer confirms or corrects them.
    /// </summary>
    internal void SourceTextChanged(Actor actor, Article article)
    {
        foreach (var t in article.Translations.Where(t => t.Language != Languages.Source && t.Status == TranslationStatus.Approved))
        {
            t.SourceChangedAt = clock.GetUtcNow();
            if (!ArticleRules.IsLive(article, t.Language)) SendToReview(t);
            audit.Write(actor, "translation.reopened", "translation", $"{article.Id}:{t.Language.Code()}",
                t.Status == TranslationStatus.Approved ? "Persian text changed: live text needs checking" : "Persian text changed: back to review");
        }
    }

    internal static void SendToReview(ArticleTranslation t)
    {
        t.Status = TranslationStatus.AwaitingReview;
        (t.ReviewerId, t.ReviewedAt) = (null, null);
    }

    /// <summary>A correction must not leave readers with an empty headline, key point or body.</summary>
    internal static void RequireCompleteText(ArticleTranslation t)
    {
        var errors = new FieldErrors();
        ArticleRules.CheckText(t, errors);
        if (errors.Count > 0) throw new DomainException(Violation.Missing(errors));
    }

    // ---------------------------------------------------------------- hard delete

    /// <summary>Administrators only, reason required, never while published. The audit log keeps the record of it.</summary>
    public async Task HardDeleteAsync(Actor actor, Guid id, string? reason, CancellationToken ct = default)
    {
        actor.Require(Permissions.ArticleDeleteHard);
        if (AccessRules.CheckReason(reason) is not null) throw new DomainException(Violation.Invalid("reason", "val.reason"));
        var article = await articles.FindAsync(id, ct) ?? throw new DomainException(Violation.NotFound());
        if (article.Status == ArticleStatus.Published) throw new DomainException(Violation.Conflict("transition_not_allowed"));
        await articles.RemoveAsync(article, ct);
        audit.Write(actor, "article.hardDelete", "article", id.ToString(), "Story and its versions permanently deleted", reason);
        await unit.SaveChangesAsync(ct);
    }

    // ---------------------------------------------------------------- helpers

    internal async Task<Article> OpenAsync(Actor actor, Guid id, CancellationToken ct)
    {
        var article = await articles.FindAsync(id, ct);
        return article is not null && ArticleRules.CanView(actor, article) ? article : throw new DomainException(Violation.NotFound());
    }

    private static bool AreValidSections(IReadOnlyList<string> ids, IReadOnlyList<Section> all, IReadOnlyList<string> current) =>
        ids.Count is >= 1 and <= ArticleRules.SectionsMax && ids.Distinct().Count() == ids.Count
        && ids.All(id => current.Contains(id) || TaxonomyRules.IsSelectable(all, id));

    private static List<ArticleSection> ToLinks(Guid articleId, IReadOnlyList<string> ids) =>
        [.. ids.Select((s, i) => new ArticleSection { ArticleId = articleId, SectionId = s, Position = i })];

    private static bool IsWebAddress(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https";

    /// <summary>
    /// Replaces the list. Labels are merged per language with the stored source of the same id. Somebody who may not see
    /// confidential sources can neither add, change nor (by leaving them out) delete them. A confidential source sent with
    /// its id and no label keeps what is stored, so nobody has to open it to change something else.
    /// </summary>
    internal bool ReplaceSources(Article article, IReadOnlyList<SourceInput> input, bool maySeeConfidential)
    {
        var before = article.Sources.OrderBy(s => s.Position).Select(Shape).ToList();
        var editable = article.Sources.Where(s => maySeeConfidential || !s.IsConfidential).ToDictionary(s => s.Id);
        var next = article.Sources.Where(s => !editable.ContainsKey(s.Id)).ToList();
        foreach (var x in input.Where(x => maySeeConfidential || !x.IsConfidential))
        {
            if (x.Id is not { } sourceId || !editable.Remove(sourceId, out var source))
                source = new Source { Id = Guid.CreateVersion7(), ArticleId = article.Id };
            if (x.IsConfidential)
            {
                var stored = Secret(source);
                var secret = Secret(article.Id, x, stored);
                if (secret.IsEmpty) continue;
                if (source.Sealed is null || secret != stored) source.Sealed = x.Sealed ?? vault.Seal(article.Id, secret);
                (source.IsConfidential, source.Url, source.Note) = (true, null, null);
                if (source.Label.HasAny) source.Label = new();
            }
            else
            {
                // A confidential source that becomes public gets only what was sent now: what is stored is never uncovered this way.
                var label = (x.Label ?? new()).ApplyTo(source.Label);
                if (label != source.Label) source.Label = label;
                (source.IsConfidential, source.Sealed) = (false, null);
                source.Url = Given(x.Url);
                source.Note = Given(x.Note);
            }
            next.Add(source);
        }
        for (var i = 0; i < next.Count; i++) next[i].Position = i;
        article.Sources.RemoveAll(s => !next.Contains(s));
        article.Sources.AddRange(next.Where(s => !article.Sources.Contains(s)).ToList());
        return !before.SequenceEqual(next.Select(Shape));

        static (LocalizedText, string?, bool, string?, string?) Shape(Source s) => (s.Label, s.Url, s.IsConfidential, s.Note, s.Sealed);
    }

    private SourceSecret Secret(Source s) => s.Sealed is null ? new(s.Label, s.Url, s.Note) : vault.Open(s.ArticleId, s.Sealed);
    private SourceSecret Secret(Guid articleId, SourceInput x, SourceSecret stored) =>
        x.Sealed is not null ? vault.Open(articleId, x.Sealed) : x.Label is null ? stored : new(x.Label.ApplyTo(stored.Label), Given(x.Url), Given(x.Note));

    /// <summary>The same list for storage: a correction that waits for a decision holds no readable confidential source either.</summary>
    internal IReadOnlyList<SourceInput>? SealInput(Article article, IReadOnlyList<SourceInput>? input) => input?.Select(x =>
    {
        if (!x.IsConfidential || x.Sealed is not null) return x;
        var stored = article.Sources.FirstOrDefault(s => s.Id == x.Id);
        var secret = Secret(article.Id, x, stored is null ? new(new(), null, null) : Secret(stored));
        return new SourceInput(x.Id, null, null, true, null, secret.IsEmpty ? null : vault.Seal(article.Id, secret));
    }).ToList();

    private static string? Given(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();

    internal static bool ReplaceImages(Article article, IReadOnlyList<ImageSnapshot> next)
    {
        if (article.Images.OrderBy(i => i.Position).Select(i => new ImageSnapshot(i.MediaId, i.Role)).SequenceEqual(next)) return false;
        article.Images.RemoveAll(i => next.All(n => n.MediaId != i.MediaId));
        for (var i = 0; i < next.Count; i++)
        {
            if (article.Images.FirstOrDefault(x => x.MediaId == next[i].MediaId) is { } image) (image.Position, image.Role) = (i, next[i].Role);
            else article.Images.Add(new ArticleImage { ArticleId = article.Id, MediaId = next[i].MediaId, Position = i, Role = next[i].Role });
        }
        return true;
    }

    /// <summary>The web address stays for the life of the story. Random, so it says nothing about drafts.</summary>
    private async Task<string> NewSlugAsync(CancellationToken ct)
    {
        string slug;
        do slug = $"article-{Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(5))}";
        while (await articles.SlugExistsAsync(slug, ct));
        return slug;
    }
}
