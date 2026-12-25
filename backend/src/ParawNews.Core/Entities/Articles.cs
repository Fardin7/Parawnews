using ParawNews.Core.Common;

namespace ParawNews.Core.Entities;

public enum ArticleStatus { Draft, InReview, Approved, Scheduled, Published, Unpublished }

public enum TranslationStatus { NotStarted, Draft, AwaitingReview, Approved }

/// <summary>How the text was produced. Whatever it says, nothing goes live without approval.</summary>
public enum TranslationOrigin { Human, PastedFromTool, Machine }

public sealed class Article
{
    public Guid Id { get; set; }
    public string Slug { get; set; } = "";
    public ArticleStatus Status { get; set; }
    public string TypeId { get; set; } = "";
    /// <summary>One or two categories; position 0 is the primary one.</summary>
    public List<ArticleSection> Sections { get; set; } = [];
    /// <summary>Only the id: names and coordinates always come from the location, so stories and map cannot disagree.</summary>
    public string? PlaceId { get; set; }
    public List<string> Tags { get; set; } = [];
    public Guid AuthorId { get; set; }
    /// <summary>Hide the author's name for sensitive coverage.</summary>
    public bool IsBylineHidden { get; set; }
    public List<ArticleTranslation> Translations { get; set; } = [];
    public List<Source> Sources { get; set; } = [];
    public List<ArticleImage> Images { get; set; } = [];
    public List<ArticleCorrection> Corrections { get; set; } = [];
    /// <summary>Corrections written for approval. Readers see none of it until somebody else approves.</summary>
    public List<CorrectionProposal> CorrectionProposals { get; set; } = [];
    public bool IsBreaking { get; set; }
    public BreakingInfo Breaking { get; set; } = new();
    public ReviewComment LastReview { get; set; } = new();
    public DateTimeOffset? Deadline { get; set; }
    public DateTimeOffset? ScheduledAt { get; set; }
    /// <summary>First publication.</summary>
    public DateTimeOffset? PublishedAt { get; set; }
    public DateTimeOffset? LastPublishedAt { get; set; }
    public Guid? PublishedById { get; set; }
    /// <summary>Which languages readers can see while the story is published.</summary>
    public List<Language> PublishedLanguages { get; set; } = [];
    public DateTimeOffset? CorrectedAt { get; set; }
    public DateTimeOffset? UnpublishedAt { get; set; }
    public Guid? UnpublishedById { get; set; }
    public string? UnpublishReason { get; set; }
    public Guid? ApprovedById { get; set; }
    public DateTimeOffset? ApprovedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid CreatedById { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public int Revision { get; set; } = 1;

    public ArticleTranslation Translation(Language language) => Translations.Single(t => t.Language == language);

    /// <summary>The one correction that waits for a decision. There is never more than one.</summary>
    public CorrectionProposal? OpenCorrection => CorrectionProposals.SingleOrDefault(p => p.Status == CorrectionStatus.Open);

    public IReadOnlyList<string> SectionIds => [.. Sections.OrderBy(s => s.Position).Select(s => s.SectionId)];
}

public sealed class ArticleSection
{
    public Guid ArticleId { get; set; }
    public string SectionId { get; set; } = "";
    public int Position { get; set; }
}

/// <summary>One language version with its own status and approval. Persian (the source) follows the article workflow.</summary>
public sealed class ArticleTranslation
{
    public Guid ArticleId { get; set; }
    public Language Language { get; set; }
    public TranslationStatus Status { get; set; }
    public string Headline { get; set; } = "";
    public string Standfirst { get; set; } = "";
    /// <summary>The three lines of the "Key points" box.</summary>
    public List<string> KeyPoints { get; set; } = ["", "", ""];
    /// <summary>Sanitised HTML (allow-list: shared/sanitize-policy.json).</summary>
    public string BodyHtml { get; set; } = "";
    public TranslationOrigin Origin { get; set; }
    public Guid? ReviewerId { get; set; }
    public DateTimeOffset? ReviewedAt { get; set; }
    /// <summary>The Persian text changed after this text was approved. Cleared when a native reviewer approves or confirms it.</summary>
    public DateTimeOffset? SourceChangedAt { get; set; }
    public ReviewComment LastReview { get; set; } = new();
    public DateTimeOffset? UpdatedAt { get; set; }
    public Guid? UpdatedById { get; set; }
}

/// <summary>The comment of the last send-back. Empty when there is none.</summary>
public sealed class ReviewComment
{
    public Guid? ById { get; set; }
    public DateTimeOffset? At { get; set; }
    public string? Text { get; set; }
}

public sealed class BreakingInfo
{
    public Guid? FlaggedById { get; set; }
    public DateTimeOffset? FlaggedAt { get; set; }
    /// <summary>Chief editor. The ticker shows the item only when this is set.</summary>
    public Guid? ConfirmedById { get; set; }
    public DateTimeOffset? ConfirmedAt { get; set; }
    public LocalizedText TickerLabel { get; set; } = new();
    public Guid? WithdrawnById { get; set; }
    public DateTimeOffset? WithdrawnAt { get; set; }
    public string? WithdrawReason { get; set; }
}

public sealed class Source
{
    public Guid Id { get; set; }
    public Guid ArticleId { get; set; }
    public int Position { get; set; }
    public LocalizedText Label { get; set; } = new();
    public string? Url { get; set; }
    /// <summary>Protected source: only for holders of source.confidential.view and the author. Never published.</summary>
    public bool IsConfidential { get; set; }
    /// <summary>A confidential source: name, link and note, encrypted. The three readable fields stay empty then (SourceVault).</summary>
    public string? Sealed { get; set; }
    /// <summary>Internal; never published.</summary>
    public string? Note { get; set; }
}

public enum ImageRole { Lead, Inline }

public sealed class ArticleImage
{
    public Guid ArticleId { get; set; }
    public int Position { get; set; }
    public Guid MediaId { get; set; }
    public ImageRole Role { get; set; }
}

/// <summary>A public "corrected on" entry. The date is the approval, when readers got the new text.</summary>
public sealed class ArticleCorrection
{
    public Guid Id { get; set; }
    public Guid ArticleId { get; set; }
    public DateTimeOffset At { get; set; }
    public Guid ById { get; set; }
    public Guid ApprovedById { get; set; }
    /// <summary>One note per language whose readers see the correction; the others stay empty and show nothing.</summary>
    public LocalizedText Notes { get; set; } = new();
}

public enum CorrectionStatus { Open, Approved, SentBack, Withdrawn }

/// <summary>A correction of a published story, written by one person and decided by another.</summary>
public sealed class CorrectionProposal
{
    public Guid Id { get; set; }
    public Guid ArticleId { get; set; }
    public CorrectionStatus Status { get; set; }
    public Guid ProposedById { get; set; }
    public DateTimeOffset ProposedAt { get; set; }
    /// <summary>The public notes readers see once the correction is approved, each in its own language.</summary>
    public LocalizedText Notes { get; set; } = new();
    /// <summary>Whose text changes; decides which review languages the approver needs. Persian when only details change.</summary>
    public List<Language> Languages { get; set; } = [];
    /// <summary>CorrectionContent as JSON. Confidential sources in it are sealed.</summary>
    public string ContentJson { get; set; } = "";
    public Guid? RestoredFromId { get; set; }
    public Guid? DecidedById { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
    public string? DecisionComment { get; set; }
}

public enum VersionKind { Created, Edit, Transition, Correction, Restore, Translation }

/// <summary>Written once, never changed. Restoring copies its content into a new version.</summary>
public sealed class ArticleVersion
{
    public Guid Id { get; set; }
    public Guid ArticleId { get; set; }
    public int Number { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid CreatedById { get; set; }
    /// <summary>Corrections only: the second person.</summary>
    public Guid? ApprovedById { get; set; }
    public VersionKind Kind { get; set; }
    public string Summary { get; set; } = "";
    public LocalizedText CorrectionNotes { get; set; } = new();
    public Guid? RestoredFromId { get; set; }
    /// <summary>ArticleSnapshot as JSON. Confidential sources in it are sealed.</summary>
    public string SnapshotJson { get; set; } = "";
}
