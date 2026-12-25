using System.Text.Json.Serialization;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;

namespace ParawNews.Admin.Api.Contract;

// Answers as in contracts/openapi.yaml. Null is left out, except where the contract says a field can be null.

public sealed record Paged<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total);

public sealed record SessionDto(string CsrfToken, DateTimeOffset ExpiresAt, UserDto User);
public sealed record PermissionSourceDto(string Code, string From, DateTimeOffset? ExpiresAt);
public sealed record MyPermissionsDto(Guid UserId, string RoleId, IReadOnlyList<string> RolePermissions, IReadOnlyList<string> Permissions, IEnumerable<PermissionSourceDto> Sources);
public sealed record PermissionDto(string Code, string Area, bool Dangerous, LocalizedText Name);
public sealed record RoleDto(string Id, LocalizedText Name, LocalizedText Description, IReadOnlyList<string> PermissionCodes, bool RequiresTwoFactor, bool Active, int Order, int UserCount, int Revision);

/// <summary>For everyone in the newsroom. There is deliberately no field for an address.</summary>
public sealed record PersonDto(Guid Id, LocalizedText DisplayName, string RoleId, IReadOnlyList<Language> ReviewLanguages, UserStatus Status, bool Active, IReadOnlyList<string> Permissions);

public sealed record UserDto(Guid Id, LocalizedText DisplayName, string Email, string RoleId, UserStatus Status, IReadOnlyList<Language> ReviewLanguages, bool Active, IReadOnlyList<string> Permissions)
{
    public IEnumerable<PermissionSourceDto>? Sources { get; init; }
    public int DirectCount { get; init; }
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset? InvitedAt { get; init; }
    public Guid? InvitedBy { get; init; }
    public DateTimeOffset? FirstSignInAt { get; init; }
    public DateTimeOffset? LastSeenAt { get; init; }
    public int Revision { get; init; }
    /// <summary>getMe only.</summary>
    public string? CsrfToken { get; init; }
}

public sealed record GrantDto(
    Guid Id, Guid UserId, string PermissionCode, string Reason, Guid GrantedBy, DateTimeOffset GrantedAt, DateTimeOffset? ExpiresAt,
    Guid? RemovedBy, DateTimeOffset? RemovedAt, string? RemovalReason, GrantState State);

public sealed record SectionCountsDto(int Published, int Unpublished, int InProgress);
public sealed record StoryCountDto(int Articles);
public sealed record SectionDto(
    string Id, string Slug, [property: JsonIgnore(Condition = JsonIgnoreCondition.Never)] string? ParentId, int Order, LocalizedText Name, LocalizedText Description, bool Active, SectionCountsDto Counts, int Revision);
public sealed record ContentTypeDto(string Id, string Slug, LocalizedText Name, bool Active, int Order, StoryCountDto Counts, int Revision);
public sealed record PlaceDto(
    string Id, string Slug, LocalizedText Name, LocalizedText Region, decimal Lat, decimal Lon,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.Never)] double? X, [property: JsonIgnore(Condition = JsonIgnoreCondition.Never)] double? Y,
    bool Active, int Order, StoryCountDto Counts, int Revision);

public sealed record PlaceRefDto(string PlaceId, LocalizedText Name, decimal Lat, decimal Lon);
/// <summary>A confidential source has no label, link or note here, except in the answer of showConfidentialSources.</summary>
public sealed record SourceDto(Guid Id, LocalizedText? Label, string? Url, bool Confidential, string? Note);
public sealed record ImageDto(Guid MediaId, ImageRole Role);
public sealed record ReviewCommentDto(Guid? By, DateTimeOffset? At, Language Language, string? Text);
public sealed record BreakingDto(
    Guid? FlaggedBy, DateTimeOffset? FlaggedAt, Guid? ConfirmedBy, DateTimeOffset? ConfirmedAt, LocalizedText TickerLabel, Guid? WithdrawnBy, DateTimeOffset? WithdrawnAt, string? WithdrawReason);

public record TranslationDto(Language Language, TranslationStatus Status, bool IsSource, string Headline, string Standfirst, IReadOnlyList<string> KeyPoints, string BodyHtml, TranslationOrigin Origin)
{
    public Guid? ReviewerId { get; init; }
    public DateTimeOffset? ReviewedAt { get; init; }
    public ReviewCommentDto? LastReview { get; init; }
    public DateTimeOffset? UpdatedAt { get; init; }
    public Guid? UpdatedBy { get; init; }
    public DateTimeOffset? SourceChangedAt { get; init; }
    /// <summary>Only in answers to a change of one language: the revision of the whole story.</summary>
    public int? Revision { get; init; }
}

public record CorrectionDto(
    Guid Id, CorrectionStatus Status, Guid ProposedBy, DateTimeOffset ProposedAt, LocalizedText Notes, IReadOnlyList<Language> Languages,
    Guid? RestoredFrom, Guid? DecidedBy, DateTimeOffset? DecidedAt, string? DecisionComment)
{
    /// <summary>getCorrection only.</summary>
    public CorrectionSideDto? Before { get; init; }
    public CorrectionSideDto? After { get; init; }
}
public sealed record LanguageTextDto(Language Language, string Headline, string Standfirst, IReadOnlyList<string> KeyPoints, string BodyHtml);
public sealed record CorrectionSideDto(IEnumerable<LanguageTextDto> Translations, IReadOnlyList<string> Tags, bool BylineHidden, IEnumerable<SourceDto> Sources, IEnumerable<ImageDto> Images);
public sealed record PublishedCorrectionDto(DateTimeOffset At, Guid By, LocalizedText Notes, Guid ApprovedBy);

public record ArticleSummaryDto(Guid Id, string Slug, ArticleStatus Status, string TypeId, LocalizedText Headline, IReadOnlyList<string> SectionIds, string? PlaceId, Guid AuthorId, bool BylineHidden, bool IsBreaking, bool BreakingConfirmed)
{
    public required IReadOnlyDictionary<string, TranslationStatus> LanguageStatus { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.Never)] public CorrectionDto? PendingCorrection { get; init; }
    public required IEnumerable<Language> NeedsCheck { get; init; }
    public DateTimeOffset? Deadline { get; init; }
    public DateTimeOffset? ScheduledAt { get; init; }
    public DateTimeOffset? PublishedAt { get; init; }
    public DateTimeOffset? CorrectedAt { get; init; }
    public DateTimeOffset UpdatedAt { get; init; }
}

public sealed record ArticleDto : ArticleSummaryDto
{
    [System.Diagnostics.CodeAnalysis.SetsRequiredMembers]
    public ArticleDto(ArticleSummaryDto summary) : base(summary) { }

    public PlaceRefDto? Place { get; init; }
    public IReadOnlyList<string> Tags { get; init; } = [];
    public IEnumerable<TranslationDto> Translations { get; init; } = [];
    public IEnumerable<SourceDto> Sources { get; init; } = [];
    public IEnumerable<ImageDto> Images { get; init; } = [];
    public BreakingDto? Breaking { get; init; }
    public DateTimeOffset? UnpublishedAt { get; init; }
    public string? UnpublishReason { get; init; }
    public Guid? UnpublishedBy { get; init; }
    public Guid? ApprovedBy { get; init; }
    public DateTimeOffset? ApprovedAt { get; init; }
    public Guid? PublishedBy { get; init; }
    public DateTimeOffset? LastPublishedAt { get; init; }
    public IReadOnlyList<Language> PublishedLanguages { get; init; } = [];
    public IEnumerable<PublishedCorrectionDto> Corrections { get; init; } = [];
    public ReviewCommentDto? LastReview { get; init; }
    public DateTimeOffset CreatedAt { get; init; }
    public Guid CreatedBy { get; init; }
    public int Revision { get; init; }
}

public sealed record VersionDto(
    Guid Id, Guid ArticleId, int Number, DateTimeOffset CreatedAt, Guid CreatedBy, VersionKind Kind, string Summary, LocalizedText? CorrectionNotes, Guid? ApprovedBy, Guid? RestoredFrom)
{
    /// <summary>getVersion only.</summary>
    public SnapshotDto? Snapshot { get; init; }
}
public sealed record SnapshotDto(
    ArticleStatus Status, string TypeId, IReadOnlyList<string> SectionIds, string? PlaceId, IReadOnlyList<string> Tags, bool BylineHidden,
    IEnumerable<LanguageTextDto> Translations, IEnumerable<SourceDto> Sources, IEnumerable<ImageDto> Images);

public sealed record MediaDto(
    Guid Id, string Url, string FileName, string MimeType, long SizeBytes, int Width, int Height, LocalizedText Alt, LocalizedText Caption, string Credit, MediaStatus Status, Guid UploadedBy, DateTimeOffset CreatedAt, int Revision);
public sealed record AuditDto(Guid Id, DateTimeOffset At, Guid ActorId, string ActorRole, string Action, string EntityType, string EntityId, string Summary, string? Reason);
public sealed record FlagDto(string Key, bool Enabled, string PlannedFor);
