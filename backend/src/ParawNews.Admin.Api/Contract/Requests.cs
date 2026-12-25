using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;

namespace ParawNews.Admin.Api.Contract;

// Bodies as in contracts/openapi.yaml. Anything the contract calls optional is nullable here; the services decide what is missing.

public sealed record LoginRequest(string Username, string Password);
public sealed record ReasonBody(string? Reason = null);
public sealed record OrderBody(IReadOnlyList<string> OrderedIds, string? ParentId = null);
public sealed record FlagBody(bool Enabled);

public sealed record RoleInput(string Id, LocalizedPatch Name, IReadOnlyList<string> PermissionCodes, LocalizedPatch? Description = null, bool RequiresTwoFactor = true, string? Reason = null);
public sealed record RolePatch(LocalizedPatch? Name = null, LocalizedPatch? Description = null, IReadOnlyList<string>? PermissionCodes = null, bool? RequiresTwoFactor = null, bool? Active = null, string? Reason = null);
public sealed record UserInput(LocalizedPatch DisplayName, string Email, string RoleId, IReadOnlyList<Language>? ReviewLanguages = null);
public sealed record UserPatch(LocalizedPatch? DisplayName = null, string? RoleId = null, IReadOnlyList<Language>? ReviewLanguages = null, bool? Active = null, string? Reason = null);
public sealed record GrantInput(string PermissionCode, string? Reason = null, DateTimeOffset? ExpiresAt = null);

public sealed record SectionInput(LocalizedPatch Name, string Slug, string? ParentId = null, LocalizedPatch? Description = null, bool Active = true);
public sealed record SectionPatch(LocalizedPatch? Name = null, string? Slug = null, Optional<string> ParentId = default, LocalizedPatch? Description = null, bool? Active = null);
public sealed record ContentTypeInput(LocalizedPatch Name, string Slug, bool Active = true);
public sealed record ContentTypePatch(LocalizedPatch? Name = null, string? Slug = null, bool? Active = null);
public sealed record PlaceInput(LocalizedPatch Name, string Slug, decimal? Lat = null, decimal? Lon = null, LocalizedPatch? Region = null, bool Active = true);
public sealed record PlacePatch(LocalizedPatch? Name = null, string? Slug = null, LocalizedPatch? Region = null, decimal? Lat = null, decimal? Lon = null, bool? Active = null);

/// <summary>Only the id counts; name and coordinates always come from the location itself.</summary>
public sealed record PlaceChoice(string PlaceId);
public sealed record SourceBody(LocalizedPatch? Label = null, string? Id = null, string? Url = null, bool Confidential = false, string? Note = null);
/// <summary>Which sources to show: of the story as it is, of an old version, or as a correction would leave them.</summary>
public sealed record ShowSourcesBody(string? VersionId = null, string? CorrectionId = null);
public sealed record ImageBody(string MediaId, ImageRole? Role = null);
public sealed record ArticleInput(IReadOnlyList<string> SectionIds, string? TypeId = null, PlaceChoice? Place = null, bool IsBreaking = false, DateTimeOffset? Deadline = null);
public sealed record ArticlePatch(
    string? TypeId = null, IReadOnlyList<string>? SectionIds = null, Optional<PlaceChoice> Place = default, IReadOnlyList<string>? Tags = null, bool? BylineHidden = null,
    IReadOnlyList<SourceBody>? Sources = null, IReadOnlyList<ImageBody>? Images = null, bool? IsBreaking = null, LocalizedPatch? TickerLabel = null, Optional<DateTimeOffset?> Deadline = default);
public sealed record TransitionBody(ArticleAction Action, string? Comment = null, string? Reason = null, DateTimeOffset? ScheduledAt = null, IReadOnlyList<Language>? Languages = null);

public record TranslationInput(
    string? Headline = null, string? Standfirst = null, IReadOnlyList<string>? KeyPoints = null, string? BodyHtml = null, TranslationOrigin? Origin = null, IReadOnlyDictionary<string, string>? SourceLabels = null);
public sealed record CorrectedText(
    Language Language, string? Headline = null, string? Standfirst = null, IReadOnlyList<string>? KeyPoints = null, string? BodyHtml = null, IReadOnlyDictionary<string, string>? SourceLabels = null);
public sealed record TranslationTransitionBody(TranslationAction Action, string? Comment = null);
public sealed record CorrectionInput(
    LocalizedPatch? Notes = null, IReadOnlyList<CorrectedText>? Translations = null, IReadOnlyList<string>? Tags = null, bool? BylineHidden = null, IReadOnlyList<SourceBody>? Sources = null, IReadOnlyList<ImageBody>? Images = null);
public sealed record CorrectionTransitionBody(CorrectionAction Action, string? Comment = null);
public sealed record RestoreBody(LocalizedPatch? CorrectionNotes = null);
public sealed record MediaPatch(LocalizedPatch? Alt = null, LocalizedPatch? Caption = null, string? Credit = null, MediaStatus? Status = null);
