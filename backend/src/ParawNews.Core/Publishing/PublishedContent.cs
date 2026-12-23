using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;

namespace ParawNews.Core.Publishing;

// What leaves the house, in one language. No account ids, reviewers, comments, reasons or confidential sources:
// a field that is not here cannot leak.

public sealed record PublicName(string Id, string Name);
public sealed record PublicImage(string Url, string Alt, string Caption, string Credit, int Width, int Height);
public sealed record PublicSource(string Label, string? Url);
public sealed record PublicCorrection(DateTimeOffset At, string Note);

/// <param name="Section">The main category, also when it is no longer in the menu.</param>
public record PublicArticleSummary(
    string Slug, Language Language, string Headline, string Standfirst, PublicName Section, PublicName? Place, PublicImage? LeadImage, DateTimeOffset PublishedAt, IReadOnlyList<Language> AvailableLanguages);

public sealed record PublicArticle : PublicArticleSummary
{
    public PublicArticle(PublicArticleSummary summary) : base(summary) { }
    public required IReadOnlyList<string> KeyPoints { get; init; }
    public required string BodyHtml { get; init; }
    /// <summary>Null when the author's name is hidden.</summary>
    public string? Byline { get; init; }
    public required IReadOnlyList<PublicCorrection> Corrections { get; init; }
    public required IReadOnlyList<PublicSource> Sources { get; init; }
}

public sealed record PublicBreaking(string Slug, string Label, DateTimeOffset PublishedAt, DateTimeOffset ConfirmedAt);
public sealed record PublicSection(string Id, string Slug, string Name, string Description, IReadOnlyList<PublicSection> Children);
public sealed record PublicHeadline(string Slug, string Headline, DateTimeOffset PublishedAt);
public sealed record PublicPlace(string Id, string Slug, string Name, string Region, decimal Lat, decimal Lon, int StoryCount, IReadOnlyList<PublicHeadline> Latest);

/// <summary>Story is null when readers may not see it; IsTakenDown says whether they once could.</summary>
public sealed record StoryLookup(PublicArticle? Story, bool IsTakenDown);

/// <summary>The only way from the database to the public. It has no method that writes and none that returns an entity.</summary>
public interface IPublishedContent
{
    Task<PagedResult<PublicArticleSummary>> ListAsync(Language language, string? sectionId, string? placeId, int page, int pageSize, CancellationToken ct = default);
    Task<StoryLookup> FindAsync(string slug, Language language, CancellationToken ct = default);
    Task<PublicBreaking?> BreakingAsync(Language language, CancellationToken ct = default);
    Task<IReadOnlyList<PublicSection>> SectionsAsync(Language language, CancellationToken ct = default);
    Task<IReadOnlyList<PublicPlace>> PlacesAsync(Language language, CancellationToken ct = default);
}
