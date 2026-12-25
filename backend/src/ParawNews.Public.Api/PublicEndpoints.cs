using System.Diagnostics.CodeAnalysis;
using ParawNews.Core.Common;
using ParawNews.Core.Publishing;

namespace ParawNews.Public.Api;

/// <summary>All of them GET, all of them through IPublishedContent, which holds the rule of what is visible.</summary>
public static class PublicEndpoints
{
    public const int DefaultPageSize = 20, MaxPageSize = 50;

    public static void MapPublishedContent(this RouteGroupBuilder api)
    {
        api.CacheOutput(Hardening.AnswerCache);

        api.MapGet("/articles", (string? lang, string? section, string? place, string? page, string? pageSize, IPublishedContent content, CancellationToken ct) =>
            InLanguage(lang, async language => TryNumber(page, 1, int.MaxValue / MaxPageSize, out var number) ?? TryNumber(pageSize, DefaultPageSize, MaxPageSize, out var size, "pageSize")
                ?? Results.Ok(await content.ListAsync(language, section, place, number, size, ct)))).WithName("listPublishedArticles");

        api.MapGet("/articles/{slug}", (string slug, string? lang, IPublishedContent content, CancellationToken ct) => InLanguage(lang, async language =>
        {
            var found = await content.FindAsync(slug, language, ct);
            return found.Story is not null ? Results.Ok(found.Story) : Problems.Result(found.IsTakenDown ? 410 : 404);
        })).WithName("getPublishedArticle");

        api.MapGet("/breaking", (string? lang, IPublishedContent content, CancellationToken ct) =>
            InLanguage(lang, async language => await content.BreakingAsync(language, ct) is { } item ? Results.Ok(item) : Results.NoContent())).WithName("getBreaking");

        api.MapGet("/sections", (string? lang, IPublishedContent content, CancellationToken ct) =>
            InLanguage(lang, async language => Results.Ok(await content.SectionsAsync(language, ct)))).WithName("listPublicSections");

        api.MapGet("/places", (string? lang, IPublishedContent content, CancellationToken ct) =>
            InLanguage(lang, async language => Results.Ok(await content.PlacesAsync(language, ct)))).WithName("listPublicPlaces");
    }

    private static async Task<IResult> InLanguage(string? code, Func<Language, Task<IResult>> answer)
    {
        foreach (var language in Languages.All)
            if (language.Code() == code) return await answer(language);
        return Problems.Result(400, new() { ["lang"] = ["val.unknown"] });
    }

    private static IResult? TryNumber(string? text, int standard, int max, out int number, string field = "page")
    {
        number = standard;
        return string.IsNullOrEmpty(text) || int.TryParse(text, out number) && number >= 1 && number <= max ? null : Problems.Result(400, new() { [field] = ["val.unknown"] });
    }
}
