using ParawNews.Core.Common;
using ParawNews.Core.Entities;

namespace ParawNews.Core.Abstractions;

// The seam for a real database. Entities returned here are tracked: change them, then call IUnitOfWork.SaveChangesAsync
// once, so a change, its version and its audit entry are saved together.

public interface IUnitOfWork
{
    /// <summary>Throws DomainException (stale_revision) when somebody else saved the same record first.</summary>
    Task SaveChangesAsync(CancellationToken ct = default);
}

public interface IUserRepository
{
    /// <summary>With direct grants.</summary>
    Task<User?> FindAsync(Guid id, CancellationToken ct = default);
    /// <summary>All accounts with their direct grants (a newsroom has a handful).</summary>
    Task<IReadOnlyList<User>> ListAsync(CancellationToken ct = default);
    void Add(User user);
    void AddGrant(UserPermissionGrant grant);
    void Remove(User user);
    /// <summary>Stories, versions or images carry this person's name.</summary>
    Task<bool> HasContentAsync(Guid id, CancellationToken ct = default);
}

public interface IRoleRepository
{
    /// <summary>With permission links.</summary>
    Task<IReadOnlyList<Role>> ListAsync(CancellationToken ct = default);
    void Add(Role role);
}

public interface ITermRepository<T> where T : Term
{
    Task<IReadOnlyList<T>> ListAsync(CancellationToken ct = default);
    void Add(T term);
}

/// <summary>Filters the database can answer. Rules (who sees what, subcategories) are resolved before this is built.</summary>
public sealed record ArticleFilter
{
    /// <summary>Only stories of this author: set for people without article.read.</summary>
    public Guid? VisibleToAuthorId { get; init; }
    public IReadOnlyCollection<ArticleStatus> Statuses { get; init; } = [];
    public IReadOnlyCollection<string> SectionIds { get; init; } = [];
    public string? TypeId { get; init; }
    public string? PlaceId { get; init; }
    public Guid? AuthorId { get; init; }
    public bool? IsBreaking { get; init; }
    public DateTimeOffset? UpdatedFrom { get; init; }
    public DateTimeOffset? UpdatedTo { get; init; }
}

public sealed record StoryFiling(ArticleStatus Status, string TypeId, string? PlaceId, IReadOnlyList<string> SectionIds);

public interface IArticleRepository
{
    /// <summary>The whole story: translations, sources, images, categories, corrections and their proposals.</summary>
    Task<Article?> FindAsync(Guid id, CancellationToken ct = default);
    /// <summary>The same as a detached copy: safe to redact, changes are never saved.</summary>
    Task<Article?> FindReadOnlyAsync(Guid id, CancellationToken ct = default);
    Task<bool> SlugExistsAsync(string slug, CancellationToken ct = default);
    /// <summary>Read-only, with translations, categories and correction proposals.</summary>
    Task<IReadOnlyList<Article>> ListAsync(ArticleFilter filter, CancellationToken ct = default);
    /// <summary>Where every story is filed, for the counts beside categories, types and locations.</summary>
    Task<IReadOnlyList<StoryFiling>> ListFilingAsync(CancellationToken ct = default);
    void Add(Article article);
    /// <summary>Hard delete with all versions. The audit log stays.</summary>
    Task RemoveAsync(Article article, CancellationToken ct = default);
}

public interface IArticleVersionRepository
{
    Task<int> LastNumberAsync(Guid articleId, CancellationToken ct = default);
    Task<IReadOnlyList<ArticleVersion>> ListAsync(Guid articleId, CancellationToken ct = default);
    Task<ArticleVersion?> FindAsync(Guid articleId, Guid versionId, CancellationToken ct = default);
    void Add(ArticleVersion version);
}

public interface IMediaRepository
{
    Task<MediaAsset?> FindAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<MediaAsset>> ListAsync(IReadOnlyCollection<Guid> ids, CancellationToken ct = default);
    Task<IReadOnlyList<MediaAsset>> ListAllAsync(MediaStatus status, CancellationToken ct = default);
}

public interface IFeatureFlagRepository
{
    Task<IReadOnlyList<FeatureFlag>> ListAsync(CancellationToken ct = default);
}

public sealed record AuditFilter
{
    public Guid? ActorId { get; init; }
    /// <summary>An action ("article.publish") or a group ("article").</summary>
    public string? Action { get; init; }
    public string? EntityType { get; init; }
    public string? EntityId { get; init; }
    public DateTimeOffset? From { get; init; }
    public DateTimeOffset? To { get; init; }
    public int Page { get; init; } = 1;
    public int PageSize { get; init; } = 20;
}

public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total)
{
    /// <summary>One page of a list in memory. A page past the end becomes the last one.</summary>
    public static PagedResult<T> Of(IReadOnlyList<T> all, int page, int pageSize)
    {
        var size = Math.Clamp(pageSize, 1, 100);
        var number = Math.Clamp(page, 1, Math.Max(1, (all.Count + size - 1) / size));
        return new([.. all.Skip((number - 1) * size).Take(size)], number, size, all.Count);
    }
}

/// <summary>Append and read. There is deliberately no update and no delete.</summary>
public interface IAuditLog
{
    void Append(AuditLogEntry entry);
    Task<PagedResult<AuditLogEntry>> QueryAsync(AuditFilter filter, CancellationToken ct = default);
}

/// <summary>Cleans rich text with the allow-list in shared/sanitize-policy.json. Implemented in the Admin API.</summary>
public interface IRichTextSanitizer
{
    string Sanitize(string html);
}
