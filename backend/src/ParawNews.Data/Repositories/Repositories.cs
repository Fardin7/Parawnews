using Microsoft.EntityFrameworkCore;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Entities;

namespace ParawNews.Data.Repositories;

internal sealed class UserRepository(ParawNewsDbContext db) : IUserRepository
{
    public Task<User?> FindAsync(Guid id, CancellationToken ct) => db.Users.Include(u => u.Grants).FirstOrDefaultAsync(u => u.Id == id, ct);
    public async Task<IReadOnlyList<User>> ListAsync(CancellationToken ct) => await db.Users.Include(u => u.Grants).ToListAsync(ct);
    public void Add(User user) => db.Users.Add(user);
    public void AddGrant(UserPermissionGrant grant) => db.UserPermissionGrants.Add(grant);
    public void Remove(User user) => db.Users.Remove(user);

    public async Task<bool> HasContentAsync(Guid id, CancellationToken ct) =>
        await db.Articles.AnyAsync(a => a.AuthorId == id || a.CreatedById == id, ct)
        || await db.ArticleVersions.AnyAsync(v => v.CreatedById == id || v.ApprovedById == id, ct)
        || await db.Set<CorrectionProposal>().AnyAsync(p => p.ProposedById == id || p.DecidedById == id, ct)
        || await db.Media.AnyAsync(m => m.UploadedById == id, ct);
}

internal sealed class RoleRepository(ParawNewsDbContext db) : IRoleRepository
{
    public async Task<IReadOnlyList<Role>> ListAsync(CancellationToken ct) => await db.Roles.Include(r => r.Permissions).OrderBy(r => r.Order).ToListAsync(ct);
    public void Add(Role role) => db.Roles.Add(role);
}

internal sealed class TermRepository<T>(ParawNewsDbContext db) : ITermRepository<T> where T : Term
{
    public async Task<IReadOnlyList<T>> ListAsync(CancellationToken ct) => await db.Set<T>().ToListAsync(ct);
    public void Add(T term) => db.Set<T>().Add(term);
}

internal sealed class ArticleRepository(ParawNewsDbContext db) : IArticleRepository
{
    private IQueryable<Article> Whole => db.Articles
        .Include(a => a.Translations).Include(a => a.Sections).Include(a => a.Sources).Include(a => a.Images).Include(a => a.Corrections).Include(a => a.CorrectionProposals)
        .AsSplitQuery();

    public Task<Article?> FindAsync(Guid id, CancellationToken ct) => Whole.FirstOrDefaultAsync(a => a.Id == id, ct);

    public async Task<Article?> FindReadOnlyAsync(Guid id, CancellationToken ct)
    {
        var article = await Whole.AsNoTracking().FirstOrDefaultAsync(a => a.Id == id, ct);
        article?.Sources.Sort((x, y) => x.Position.CompareTo(y.Position));
        article?.Images.Sort((x, y) => x.Position.CompareTo(y.Position));
        return article;
    }

    public Task<bool> SlugExistsAsync(string slug, CancellationToken ct) => db.Articles.AnyAsync(a => a.Slug == slug, ct);

    public async Task<IReadOnlyList<Article>> ListAsync(ArticleFilter f, CancellationToken ct)
    {
        var q = db.Articles.AsNoTracking().Include(a => a.Translations).Include(a => a.Sections).Include(a => a.CorrectionProposals).AsSplitQuery();
        if (f.VisibleToAuthorId is { } viewer) q = q.Where(a => a.AuthorId == viewer);
        if (f.Statuses.Count > 0) q = q.Where(a => f.Statuses.Contains(a.Status));
        if (f.SectionIds.Count > 0) q = q.Where(a => a.Sections.Any(s => f.SectionIds.Contains(s.SectionId)));
        if (f.TypeId is not null) q = q.Where(a => a.TypeId == f.TypeId);
        if (f.PlaceId is not null) q = q.Where(a => a.PlaceId == f.PlaceId);
        if (f.AuthorId is { } author) q = q.Where(a => a.AuthorId == author);
        if (f.IsBreaking is { } breaking) q = q.Where(a => a.IsBreaking == breaking);
        if (f.UpdatedFrom is { } from) q = q.Where(a => a.UpdatedAt >= from);
        if (f.UpdatedTo is { } to) q = q.Where(a => a.UpdatedAt <= to);
        return await q.ToListAsync(ct);
    }

    public async Task<IReadOnlyList<StoryFiling>> ListFilingAsync(CancellationToken ct) =>
        await db.Articles.AsNoTracking().Select(a => new StoryFiling(a.Status, a.TypeId, a.PlaceId, a.Sections.Select(s => s.SectionId).ToList())).ToListAsync(ct);

    public void Add(Article article) => db.Articles.Add(article);

    public async Task RemoveAsync(Article article, CancellationToken ct)
    {
        db.ArticleVersions.RemoveRange(await db.ArticleVersions.Where(v => v.ArticleId == article.Id).ToListAsync(ct));
        db.Articles.Remove(article);
    }
}

internal sealed class ArticleVersionRepository(ParawNewsDbContext db) : IArticleVersionRepository
{
    public async Task<int> LastNumberAsync(Guid articleId, CancellationToken ct) =>
        await db.ArticleVersions.Where(v => v.ArticleId == articleId).MaxAsync(v => (int?)v.Number, ct) ?? 0;
    public async Task<IReadOnlyList<ArticleVersion>> ListAsync(Guid articleId, CancellationToken ct) =>
        await db.ArticleVersions.AsNoTracking().Where(v => v.ArticleId == articleId).ToListAsync(ct);
    public Task<ArticleVersion?> FindAsync(Guid articleId, Guid versionId, CancellationToken ct) =>
        db.ArticleVersions.AsNoTracking().FirstOrDefaultAsync(v => v.ArticleId == articleId && v.Id == versionId, ct);
    public void Add(ArticleVersion version) => db.ArticleVersions.Add(version);
}

internal sealed class MediaRepository(ParawNewsDbContext db) : IMediaRepository
{
    public Task<MediaAsset?> FindAsync(Guid id, CancellationToken ct) => db.Media.FirstOrDefaultAsync(m => m.Id == id, ct);
    public async Task<IReadOnlyList<MediaAsset>> ListAsync(IReadOnlyCollection<Guid> ids, CancellationToken ct) =>
        ids.Count == 0 ? [] : await db.Media.Where(m => ids.Contains(m.Id)).ToListAsync(ct);
    public async Task<IReadOnlyList<MediaAsset>> ListAllAsync(MediaStatus status, CancellationToken ct) => await db.Media.AsNoTracking().Where(m => m.Status == status).ToListAsync(ct);
}

internal sealed class FeatureFlagRepository(ParawNewsDbContext db) : IFeatureFlagRepository
{
    public async Task<IReadOnlyList<FeatureFlag>> ListAsync(CancellationToken ct) => await db.FeatureFlags.OrderBy(f => f.Key).ToListAsync(ct);
}

internal sealed class AuditLogRepository(ParawNewsDbContext db) : IAuditLog
{
    public void Append(AuditLogEntry entry) => db.AuditLog.Add(entry);

    public async Task<PagedResult<AuditLogEntry>> QueryAsync(AuditFilter f, CancellationToken ct)
    {
        var q = db.AuditLog.AsNoTracking();
        if (f.ActorId is { } actor) q = q.Where(e => e.ActorId == actor);
        if (f.Action is { } action) q = q.Where(e => e.Action == action || e.Action.StartsWith(action + "."));
        if (f.EntityType is { } type) q = q.Where(e => e.EntityType == type);
        if (f.EntityId is { } id) q = q.Where(e => e.EntityId == id || e.EntityId.StartsWith(id + ":")); // a story and its languages
        if (f.From is { } from) q = q.Where(e => e.At >= from);
        if (f.To is { } to) q = q.Where(e => e.At <= to);
        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(e => e.At).ThenByDescending(e => e.Id).Skip((f.Page - 1) * f.PageSize).Take(f.PageSize).ToListAsync(ct);
        return new(items, f.Page, f.PageSize, total);
    }
}
