using ParawNews.Admin.Api.Http;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;
using ParawNews.Core.Services;

namespace ParawNews.Admin.Api.Contract;

/// <summary>Between the contract and the core. No rule and no permission check belongs here.</summary>
public static class Mapping
{
    // ---------------------------------------------------------------- answers

    public static Paged<TOut> ToDto<TIn, TOut>(this PagedResult<TIn> page, Func<TIn, TOut> map) => new([.. page.Items.Select(map)], page.Page, page.PageSize, page.Total);

    public static PermissionSourceDto ToDto(this PermissionSource s) => new(s.Code, s.FromRole ? "role" : "direct", s.ExpiresAt);

    public static RoleDto ToDto(this RoleView v) => new(v.Role.Id, v.Role.Name, v.Role.Description, Permissions.InOrder(v.Role.Permissions.Select(p => p.PermissionCode)),
        v.Role.RequiresTwoFactor, v.Role.IsActive, v.Role.Order, v.UserCount, v.Role.Revision);

    public static PersonDto ToPerson(this AccountView v) => new(v.User.Id, v.User.DisplayName, v.User.RoleId, v.User.ReviewLanguages, v.User.Status, v.User.Status != UserStatus.Deactivated, v.Permissions);

    public static UserDto ToDto(this AccountView v, bool withSources = false) =>
        new(v.User.Id, v.User.DisplayName, v.Email, v.User.RoleId, v.User.Status, v.User.ReviewLanguages, v.User.Status != UserStatus.Deactivated, v.Permissions)
        {
            Sources = withSources ? v.Sources.Select(ToDto) : null, DirectCount = v.DirectCount, CreatedAt = v.User.CreatedAt, InvitedAt = v.User.InvitedAt, InvitedBy = v.User.InvitedById,
            FirstSignInAt = v.User.FirstSignInAt, LastSeenAt = v.User.LastSeenAt, Revision = v.User.Revision,
        };

    public static GrantDto ToDto(this GrantView v) => new(v.Grant.Id, v.Grant.UserId, v.Grant.PermissionCode, v.Grant.Reason, v.Grant.GrantedById, v.Grant.GrantedAt, v.Grant.ExpiresAt,
        v.Grant.RemovedById, v.Grant.RemovedAt, v.Grant.RemovalReason, v.State);

    public static SectionDto ToDto(this Section s, SectionCounts c) => new(s.Id, s.Slug, s.ParentId, s.Order, s.Name, s.Description, s.IsActive, new(c.Published, c.Unpublished, c.InProgress), s.Revision);
    public static ContentTypeDto ToDto(this ContentType t, int stories) => new(t.Id, t.Slug, t.Name, t.IsActive, t.Order, new(stories), t.Revision);
    public static PlaceDto ToDto(this Place p, int stories)
    {
        var onMap = PlaceRules.MapPosition(p.Latitude, p.Longitude);
        return new(p.Id, p.Slug, p.Name, p.Region, p.Latitude, p.Longitude, onMap?.X, onMap?.Y, p.IsActive, p.Order, new(stories), p.Revision);
    }

    public static MediaDto ToDto(this MediaAsset m) => new(m.Id, m.Url, m.FileName, m.MimeType, m.SizeBytes, m.Width, m.Height, m.Alt, m.Caption, m.Credit, m.Status, m.UploadedById, m.CreatedAt, m.Revision);
    public static AuditDto ToDto(this AuditLogEntry e) => new(e.Id, e.At, e.ActorId, e.ActorRoleId, e.Action, e.EntityType, e.EntityId, e.Summary, e.Reason);
    public static FlagDto ToDto(this (FeatureFlag Flag, bool IsOn) f) => new(f.Flag.Key, f.IsOn, f.Flag.PlannedFor);

    public static ArticleSummaryDto ToSummary(this Article a) => new(a.Id, a.Slug, a.Status, a.TypeId, new(a.Translation(Language.Fa).Headline, a.Translation(Language.En).Headline, a.Translation(Language.De).Headline),
        a.SectionIds, a.PlaceId, a.AuthorId, a.IsBylineHidden, a.IsBreaking, a.Breaking.ConfirmedAt is not null)
    {
        LanguageStatus = a.Translations.OrderBy(t => t.Language).ToDictionary(t => t.Language.Code(), t => t.Status),
        PendingCorrection = CorrectionRules.Current(a)?.ToDto(),
        NeedsCheck = a.Translations.Where(t => ArticleRules.NeedsCheck(a, t)).Select(t => t.Language).Order(),
        Deadline = a.Deadline, ScheduledAt = a.ScheduledAt, PublishedAt = a.PublishedAt, CorrectedAt = a.CorrectedAt, UpdatedAt = a.UpdatedAt,
    };

    public static ArticleDto ToDto(this Article a, IEnumerable<Place> places) => new(a.ToSummary())
    {
        Place = places.FirstOrDefault(p => p.Id == a.PlaceId) is { } p ? new(p.Id, p.Name, p.Latitude, p.Longitude) : null,
        Tags = a.Tags,
        Translations = a.Translations.OrderBy(t => t.Language).Select(t => t.ToDto()),
        Sources = a.Sources.OrderBy(s => s.Position).Select(s => new SourceDto(s.Id, s.IsConfidential ? null : s.Label, s.Url, s.IsConfidential, s.Note)),
        Images = a.Images.OrderBy(i => i.Position).Select(i => new ImageDto(i.MediaId, i.Role)),
        Breaking = a.IsBreaking || a.Breaking.WithdrawnAt is not null
            ? new(a.Breaking.FlaggedById, a.Breaking.FlaggedAt, a.Breaking.ConfirmedById, a.Breaking.ConfirmedAt, a.Breaking.TickerLabel, a.Breaking.WithdrawnById, a.Breaking.WithdrawnAt, a.Breaking.WithdrawReason)
            : null,
        UnpublishedAt = a.UnpublishedAt, UnpublishReason = a.UnpublishReason, UnpublishedBy = a.UnpublishedById,
        ApprovedBy = a.ApprovedById, ApprovedAt = a.ApprovedAt, PublishedBy = a.PublishedById, LastPublishedAt = a.LastPublishedAt, PublishedLanguages = a.PublishedLanguages,
        Corrections = a.Corrections.OrderBy(c => c.At).Select(c => new PublishedCorrectionDto(c.At, c.ById, c.Notes, c.ApprovedById)),
        LastReview = a.LastReview.ToDto(Languages.Source), CreatedAt = a.CreatedAt, CreatedBy = a.CreatedById, Revision = a.Revision,
    };

    public static TranslationDto ToDto(this ArticleTranslation t, int? revision = null) =>
        new(t.Language, t.Status, t.Language == Languages.Source, t.Headline, t.Standfirst, t.KeyPoints, t.BodyHtml, t.Origin)
        {
            ReviewerId = t.ReviewerId, ReviewedAt = t.ReviewedAt, LastReview = t.LastReview.ToDto(t.Language), UpdatedAt = t.UpdatedAt, UpdatedBy = t.UpdatedById, SourceChangedAt = t.SourceChangedAt, Revision = revision,
        };

    private static ReviewCommentDto? ToDto(this ReviewComment c, Language language) => c.At is null ? null : new(c.ById, c.At, language, c.Text);

    public static SourceDto ToDto(this ShownSource s) => new(s.Id, s.Label, s.Url, true, s.Note);

    public static CorrectionDto ToDto(this CorrectionProposal c) => new(c.Id, c.Status, c.ProposedById, c.ProposedAt, c.Notes, c.Languages, c.RestoredFromId, c.DecidedById, c.DecidedAt, c.DecisionComment);
    public static CorrectionDto ToDto(this CorrectionView v) => v.Correction.ToDto() with { Before = Side(v.Before), After = Side(v.After) };

    private static CorrectionSideDto Side(ArticleSnapshot s) => new(Texts(s), s.Tags, s.IsBylineHidden, SourcesOf(s), ImagesOf(s));
    private static IEnumerable<LanguageTextDto> Texts(ArticleSnapshot s) => s.Texts.OrderBy(t => t.Key).Select(t => new LanguageTextDto(t.Key, t.Value.Headline, t.Value.Standfirst, t.Value.KeyPoints, t.Value.BodyHtml));
    private static IEnumerable<SourceDto> SourcesOf(ArticleSnapshot s) => s.Sources.Select(x => new SourceDto(x.Id, x.IsConfidential ? null : x.Label, x.Url, x.IsConfidential, x.Note));
    private static IEnumerable<ImageDto> ImagesOf(ArticleSnapshot s) => s.Images.Select(x => new ImageDto(x.MediaId, x.Role));

    public static VersionDto ToDto(this VersionSummary v, Guid articleId) => new(v.Id, articleId, v.Number, v.CreatedAt, v.CreatedById, v.Kind, v.Summary, v.CorrectionNotes.HasAny ? v.CorrectionNotes : null, v.ApprovedById, v.RestoredFromId);
    public static SnapshotDto ToDto(this ArticleSnapshot s) => new(s.Status, s.TypeId, s.SectionIds, s.PlaceId, s.Tags, s.IsBylineHidden, Texts(s), SourcesOf(s), ImagesOf(s));

    // ---------------------------------------------------------------- requests

    public static LocalizedText ToText(this LocalizedPatch? patch) => patch?.ApplyTo(new()) ?? new();

    public static UpdateArticle ToCore(this ArticlePatch p) => new()
    {
        TypeId = p.TypeId, SectionIds = p.SectionIds, PlaceId = new(p.Place.Value?.PlaceId, p.Place.IsSet), Tags = Texts(p.Tags), IsBylineHidden = p.BylineHidden,
        Sources = ToCore(p.Sources), Images = ToCore(p.Images), IsBreaking = p.IsBreaking, TickerLabel = p.TickerLabel, Deadline = p.Deadline,
    };

    public static SaveTranslation ToCore(this TranslationInput t) => new()
    {
        Headline = t.Headline, Standfirst = t.Standfirst, KeyPoints = Texts(t.KeyPoints), BodyHtml = t.BodyHtml, Origin = t.Origin, SourceLabels = Labels(t.SourceLabels),
    };

    public static ProposeCorrection ToCore(this CorrectionInput c)
    {
        var texts = c.Translations ?? [];
        if (texts.Any(t => t is null) || texts.DistinctBy(t => t.Language).Count() != texts.Count) throw new DomainException(Violation.Invalid("translations", "val.unknown"));
        return new(c.Notes.ToText())
        {
            Texts = texts.ToDictionary(t => t.Language, t => new SaveTranslation { Headline = t.Headline, Standfirst = t.Standfirst, KeyPoints = Texts(t.KeyPoints), BodyHtml = t.BodyHtml, SourceLabels = Labels(t.SourceLabels) }),
            Tags = Texts(c.Tags), IsBylineHidden = c.BylineHidden, Sources = ToCore(c.Sources), Images = ToCore(c.Images),
        };
    }

    private static List<SourceInput>? ToCore(IReadOnlyList<SourceBody>? sources) =>
        sources?.Where(s => s is not null).Select(s => new SourceInput(Guid.TryParse(s.Id, out var id) ? id : null, s.Label, s.Url, s.Confidential, s.Note)).ToList();
    private static List<ImageInput>? ToCore(IReadOnlyList<ImageBody>? images) => images?.Where(i => i is not null).Select(i => new ImageInput(Id.Of(i.MediaId), i.Role)).ToList();

    // JSON lists and maps can carry null where the contract does not allow it.
    private static List<string>? Texts(IReadOnlyList<string>? texts) => texts?.Select(t => t ?? "").ToList();
    private static Dictionary<Guid, string>? Labels(IReadOnlyDictionary<string, string>? labels) =>
        labels?.Where(l => l.Value is not null && Guid.TryParse(l.Key, out _)).DistinctBy(l => Guid.Parse(l.Key)).ToDictionary(l => Guid.Parse(l.Key), l => l.Value);
}
