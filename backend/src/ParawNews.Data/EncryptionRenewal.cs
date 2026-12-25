using Microsoft.EntityFrameworkCore;
using ParawNews.Core.Entities;
using ParawNews.Core.Services;

namespace ParawNews.Data;

/// <summary>
/// Replaces an encryption key: everything written with an older key is opened and sealed with the current one. It can be
/// stopped and started again at any time. It also rewrites old versions, only their sealed parts, which is why neither
/// API can do this: it needs the database account for migrations.
/// </summary>
public sealed class EncryptionRenewal(ParawNewsDbContext db, SourceVault sources, EmailVault emails)
{
    /// <summary>How many values were changed.</summary>
    public async Task<int> RunAsync(CancellationToken ct = default)
    {
        var changed = (await db.Users.ToListAsync(ct)).Count(emails.Renew);
        await db.SaveChangesAsync(ct);

        foreach (var s in await db.Set<Source>().AsNoTracking().Where(s => s.Sealed != null).Select(s => new { s.Id, s.ArticleId, s.Sealed }).ToListAsync(ct))
            if (sources.Renew(s.ArticleId, s.Sealed!) is { } value) // unless somebody has just changed it
                changed += await db.Set<Source>().Where(x => x.Id == s.Id && x.Sealed == s.Sealed).ExecuteUpdateAsync(x => x.SetProperty(y => y.Sealed, value), ct);

        // One at a time: a version holds a whole story.
        foreach (var id in await db.ArticleVersions.Select(v => v.Id).ToListAsync(ct))
        {
            var version = await db.ArticleVersions.AsNoTracking().Where(v => v.Id == id).Select(v => new { v.ArticleId, v.SnapshotJson }).SingleAsync(ct);
            var (snapshot, count) = (ArticleSnapshot.FromJson(version.SnapshotJson), 0);
            snapshot = snapshot with { Sources = [.. snapshot.Sources.Select(s => Renewed(version.ArticleId, s.Sealed, ref count) is { } value ? s with { Sealed = value } : s)] };
            if (count > 0) await db.ArticleVersions.Where(v => v.Id == id).ExecuteUpdateAsync(x => x.SetProperty(v => v.SnapshotJson, snapshot.ToJson()), ct);
            changed += count;
        }
        foreach (var proposal in await db.Set<CorrectionProposal>().AsNoTracking().Select(p => new { p.Id, p.ArticleId, p.ContentJson }).ToListAsync(ct))
        {
            var (content, count) = (CorrectionContent.FromJson(proposal.ContentJson), 0);
            content = content with { Sources = content.Sources?.Select(s => Renewed(proposal.ArticleId, s.Sealed, ref count) is { } value ? s with { Sealed = value } : s).ToList() };
            if (count > 0) await db.Set<CorrectionProposal>().Where(p => p.Id == proposal.Id).ExecuteUpdateAsync(x => x.SetProperty(p => p.ContentJson, content.ToJson()), ct);
            changed += count;
        }
        return changed;
    }

    private string? Renewed(Guid articleId, string? value, ref int count)
    {
        var renewed = value is null ? null : sources.Renew(articleId, value);
        if (renewed is not null) count++;
        return renewed;
    }
}
