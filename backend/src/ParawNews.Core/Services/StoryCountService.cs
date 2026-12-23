using ParawNews.Core.Abstractions;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record SectionCounts(int Published, int Unpublished, int InProgress);

/// <summary>How many stories use a category, type or location. Numbers only, so they include stories the person cannot open.</summary>
public sealed class StoryCountService(IArticleRepository articles)
{
    public async Task<Func<string, SectionCounts>> BySectionAsync(Actor actor, CancellationToken ct = default)
    {
        actor.RequireActive();
        var bySection = (await articles.ListFilingAsync(ct)).SelectMany(s => s.SectionIds, (s, id) => (Id: id, s.Status)).ToLookup(x => x.Id, x => x.Status);
        return id =>
        {
            var (published, unpublished) = (bySection[id].Count(s => s == ArticleStatus.Published), bySection[id].Count(s => s == ArticleStatus.Unpublished));
            return new(published, unpublished, bySection[id].Count() - published - unpublished);
        };
    }

    public Task<Func<string, int>> ByTypeAsync(Actor actor, CancellationToken ct = default) => CountAsync(actor, s => s.TypeId, ct);
    public Task<Func<string, int>> ByPlaceAsync(Actor actor, CancellationToken ct = default) => CountAsync(actor, s => s.PlaceId, ct);

    private async Task<Func<string, int>> CountAsync(Actor actor, Func<StoryFiling, string?> key, CancellationToken ct)
    {
        actor.RequireActive();
        var counts = (await articles.ListFilingAsync(ct)).ToLookup(key);
        return id => counts[id].Count();
    }
}
