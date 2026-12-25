using Microsoft.EntityFrameworkCore;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Publishing;
using ParawNews.Core.Rules;

namespace ParawNews.Data.Repositories;

/// <summary>
/// Every query on stories starts at <see cref="Visible"/> and selects single public fields, never a whole record.
/// The one exception is the lookup of a story that was taken down, which reads its status and nothing else.
/// </summary>
internal sealed class PublishedContent(ParawNewsDbContext db) : IPublishedContent
{
    private const int HeadlinesPerPlace = 3;

    private IQueryable<Article> Visible(Language language) => db.Articles.AsNoTracking().Where(PublicationRules.VisibleIn(language));
    private IQueryable<ArticleTranslation> Texts(Language language) => db.Set<ArticleTranslation>().AsNoTracking().Where(t => t.Language == language);

    private sealed record Row(Guid Id, string Slug, string Headline, string Standfirst, string? PlaceId, DateTimeOffset? PublishedAt, List<Language> PublishedLanguages);

    private IQueryable<Row> Rows(IQueryable<Article> visible, Language language) =>
        from a in visible
        join t in Texts(language) on a.Id equals t.ArticleId
        orderby a.PublishedAt descending, a.Slug
        select new Row(a.Id, a.Slug, t.Headline, t.Standfirst, a.PlaceId, a.PublishedAt, a.PublishedLanguages);

    public async Task<PagedResult<PublicArticleSummary>> ListAsync(Language language, string? sectionId, string? placeId, int page, int pageSize, CancellationToken ct)
    {
        var sections = await db.Sections.AsNoTracking().ToListAsync(ct);
        var stories = Visible(language);
        if (sectionId is not null)
        {
            string[] ids = [sectionId, .. TaxonomyRules.Descendants(sections, sectionId)];
            stories = stories.Where(a => a.Sections.Any(s => ids.Contains(s.SectionId)));
        }
        if (placeId is not null) stories = stories.Where(a => a.PlaceId == placeId);

        var total = await stories.CountAsync(ct);
        var rows = await Rows(stories.OrderByDescending(a => a.PublishedAt).ThenBy(a => a.Slug).Skip((page - 1) * pageSize).Take(pageSize), language).ToListAsync(ct);
        return new(await SummariesAsync(rows, sections, language, ct), page, pageSize, total);
    }

    public async Task<StoryLookup> FindAsync(string slug, Language language, CancellationToken ct)
    {
        var story = Visible(language).Where(a => a.Slug == slug);
        if (await Rows(story, language).FirstOrDefaultAsync(ct) is not { } row)
        {
            var other = await db.Articles.Where(a => a.Slug == slug).Select(a => new { a.Status, a.PublishedAt }).FirstOrDefaultAsync(ct);
            return new(null, other is not null && PublicationRules.IsTakenDown(other.Status, other.PublishedAt));
        }
        var summary = (await SummariesAsync([row], await db.Sections.AsNoTracking().ToListAsync(ct), language, ct)).Single();
        var text = await Texts(language).Where(t => t.ArticleId == row.Id).Select(t => new { t.KeyPoints, t.BodyHtml }).SingleAsync(ct);
        var author = await story.Where(a => !a.IsBylineHidden).Join(db.Users, a => a.AuthorId, u => u.Id, (a, u) => u.DisplayName).FirstOrDefaultAsync(ct);
        var corrections = await db.Set<ArticleCorrection>().AsNoTracking().Where(c => c.ArticleId == row.Id).Select(c => new { c.At, c.Notes }).ToListAsync(ct);
        var sources = await db.Set<Source>().AsNoTracking().Where(s => s.ArticleId == row.Id && !s.IsConfidential).OrderBy(s => s.Position).Select(s => new { s.Label, s.Url }).ToListAsync(ct);
        return new(new PublicArticle(summary)
        {
            KeyPoints = [.. text.KeyPoints.Where(k => !string.IsNullOrWhiteSpace(k))],
            BodyHtml = text.BodyHtml,
            Byline = author is null ? null : Pick(author, language),
            Corrections = [.. corrections.Where(c => c.Notes[language].Length > 0).OrderByDescending(c => c.At).Select(c => new PublicCorrection(c.At, c.Notes[language]))],
            Sources = [.. sources.Where(s => s.Label.HasAny).Select(s => new PublicSource(Pick(s.Label, language), s.Url))],
        }, false);
    }

    public async Task<PublicBreaking?> BreakingAsync(Language language, CancellationToken ct)
    {
        var items = await Visible(language).Where(a => a.IsBreaking && a.Breaking.ConfirmedAt != null)
            .Select(a => new { a.Slug, a.Breaking.TickerLabel, a.PublishedAt, a.Breaking.ConfirmedAt }).ToListAsync(ct);
        return items.Where(i => !string.IsNullOrWhiteSpace(i.TickerLabel[language])).OrderByDescending(i => i.ConfirmedAt)
            .Select(i => new PublicBreaking(i.Slug, i.TickerLabel[language].Trim(), i.PublishedAt!.Value, i.ConfirmedAt!.Value)).FirstOrDefault();
    }

    public async Task<IReadOnlyList<PublicSection>> SectionsAsync(Language language, CancellationToken ct)
    {
        var active = await db.Sections.AsNoTracking().Where(s => s.IsActive).ToListAsync(ct);
        // From the top down: whatever hangs below an inactive category is never reached.
        List<PublicSection> Below(string? parent) => [.. active.Where(s => s.ParentId == parent).OrderBy(s => s.Order)
            .Select(s => new PublicSection(s.Id, s.Slug, Pick(s.Name, language), Pick(s.Description, language), Below(s.Id)))];
        return Below(null);
    }

    public async Task<IReadOnlyList<PublicPlace>> PlacesAsync(Language language, CancellationToken ct)
    {
        var places = await db.Places.AsNoTracking().Where(p => p.IsActive).OrderBy(p => p.Order).ToListAsync(ct);
        var stories = (await Rows(Visible(language).Where(a => a.PlaceId != null), language).ToListAsync(ct)).ToLookup(r => r.PlaceId);
        return [.. places.Select(p => new PublicPlace(p.Id, p.Slug, Pick(p.Name, language), Pick(p.Region, language), p.Latitude, p.Longitude, stories[p.Id].Count(),
            [.. stories[p.Id].Take(HeadlinesPerPlace).Select(r => new PublicHeadline(r.Slug, r.Headline, r.PublishedAt!.Value))]))];
    }

    private async Task<List<PublicArticleSummary>> SummariesAsync(List<Row> rows, List<Section> sections, Language language, CancellationToken ct)
    {
        var ids = rows.ConvertAll(r => r.Id);
        var primary = await db.Set<ArticleSection>().Where(s => ids.Contains(s.ArticleId) && s.Position == 0).ToDictionaryAsync(s => s.ArticleId, s => s.SectionId, ct);
        var approved = (await db.Set<ArticleTranslation>().Where(t => ids.Contains(t.ArticleId) && t.Status == TranslationStatus.Approved).Select(t => new { t.ArticleId, t.Language }).ToListAsync(ct))
            .ToLookup(t => t.ArticleId, t => t.Language);
        var images = (await db.Set<ArticleImage>().Where(i => ids.Contains(i.ArticleId) && i.Role == ImageRole.Lead).OrderBy(i => i.Position)
            .Join(db.Media, i => i.MediaId, m => m.Id, (i, m) => new { i.ArticleId, m.Url, m.Alt, m.Caption, m.Credit, m.Width, m.Height }).AsNoTracking().ToListAsync(ct)).ToLookup(i => i.ArticleId);
        var places = await db.Places.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.Name, ct);

        PublicName Main(string sectionId)
        {
            var top = TaxonomyRules.Ancestors(sections, sectionId).LastOrDefault() ?? sections.Single(s => s.Id == sectionId);
            return new(top.Id, Pick(top.Name, language));
        }
        return rows.ConvertAll(r => new PublicArticleSummary(
            r.Slug, language, r.Headline, r.Standfirst, Main(primary[r.Id]), r.PlaceId is null ? null : new(r.PlaceId, Pick(places[r.PlaceId], language)),
            images[r.Id].Select(i => new PublicImage(i.Url, Pick(i.Alt, language), Pick(i.Caption, language), i.Credit, i.Width, i.Height)).FirstOrDefault(),
            r.PublishedAt!.Value, [.. r.PublishedLanguages.Intersect(approved[r.Id]).Order()]));
    }

    /// <summary>Names of people, places, images and sources may be missing in one language; stories themselves never fall back.</summary>
    private static string Pick(LocalizedText text, Language language) =>
        new[] { language, Languages.Source, Language.En, Language.De }.Select(l => text[l].Trim()).FirstOrDefault(t => t.Length > 0) ?? "";
}
