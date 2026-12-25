using ParawNews.Admin.Api.Contract;
using ParawNews.Admin.Api.Http;
using ParawNews.Admin.Api.Security;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;
using ParawNews.Core.Services;

namespace ParawNews.Admin.Api.Endpoints;

/// <summary>Stories: list, details, workflow, language versions, corrections and history.</summary>
internal static class ArticleEndpoints
{
    /// <summary>A story as the contract shows it. Its location comes from the managed list, never from a copy.</summary>
    internal sealed class Presenter(Actor actor, PlaceService places)
    {
        public async Task<ArticleDto> ShowAsync(Article article, CancellationToken ct) => article.ToDto(await places.ListAsync(actor, ct));
    }

    public static void MapArticles(this RouteGroupBuilder api)
    {
        api.MapGet("/articles", ListAsync).WithName("listArticles").ForEveryoneSignedIn();
        api.MapPost("/articles", async (ArticleInput body, Actor actor, ArticleService articles, Presenter present, CancellationToken ct) =>
            Results.Json(await present.ShowAsync(await articles.CreateAsync(actor, new(body.SectionIds, body.TypeId, body.Place?.PlaceId, body.IsBreaking, body.Deadline), ct), ct), statusCode: 201))
            .WithName("createArticle").Needs(Permissions.ArticleCreate);

        var article = api.MapGroup("/articles/{articleId}");
        article.MapGet("", async (Id articleId, Actor actor, HttpContext http, ArticleService articles, Presenter present, CancellationToken ct) =>
        {
            var found = await articles.GetAsync(actor, articleId, ct);
            http.Response.Headers.ETag = $"\"{found.Revision}\"";
            return await present.ShowAsync(found, ct);
        }).WithName("getArticle").ForEveryoneSignedIn();
        article.MapPatch("", async (Id articleId, ArticlePatch body, Revision revision, Actor actor, ArticleService articles, Presenter present, CancellationToken ct) =>
            await present.ShowAsync(await articles.UpdateAsync(actor, articleId, body.ToCore(), revision, ct), ct))
            .WithName("updateArticle").Needs(Permissions.ArticleEditOwn, Permissions.ArticleEditAny);
        article.MapDelete("", async (Id articleId, string? reason, Actor actor, ArticleService articles, CancellationToken ct) =>
        {
            await articles.HardDeleteAsync(actor, articleId, reason, ct);
            return Results.NoContent();
        }).WithName("hardDeleteArticle").Needs(Permissions.ArticleDeleteHard);

        // POST, because it changes something: every look at a confidential source is written to the audit log. The author may
        // look too and has no permission code for it, so the service decides.
        article.MapPost("/confidential-sources", async (Id articleId, ShowSourcesBody? body, Actor actor, ConfidentialSourceService sources, CancellationToken ct) =>
            (await sources.ShowAsync(actor, articleId, Given(body?.VersionId) is { } v ? Id.Of(v) : null, Given(body?.CorrectionId) is { } c ? Id.Of(c) : null, ct)).Select(Mapping.ToDto))
            .WithName("showConfidentialSources").ForEveryoneSignedIn();

        article.MapPost("/transitions", async (Id articleId, TransitionBody body, Revision revision, Actor actor, WorkflowService workflow, Presenter present, CancellationToken ct) =>
            await present.ShowAsync(await workflow.TransitionAsync(actor, articleId, new(body.Action, body.Comment, body.Reason, body.ScheduledAt, body.Languages), revision, ct), ct))
            .WithName("transitionArticle").Needs(Permissions.ArticleSubmit, Permissions.ArticleApprove, Permissions.ArticleReview, Permissions.ArticleSchedule, Permissions.ArticlePublish, Permissions.ArticleUnpublish);
        article.MapPost("/breaking/confirm", async (Id articleId, Revision revision, Actor actor, WorkflowService workflow, Presenter present, CancellationToken ct) =>
            await present.ShowAsync(await workflow.ConfirmBreakingAsync(actor, articleId, revision, ct), ct)).WithName("confirmBreaking").Needs(Permissions.BreakingConfirm);
        article.MapPost("/breaking/withdraw", async (Id articleId, ReasonBody body, Revision revision, Actor actor, WorkflowService workflow, Presenter present, CancellationToken ct) =>
            await present.ShowAsync(await workflow.WithdrawBreakingAsync(actor, articleId, body.Reason, revision, ct), ct)).WithName("withdrawBreaking").Needs(Permissions.BreakingWithdraw);

        article.MapPut("/translations/{language}", async (Id articleId, string language, bool? autosave, TranslationInput body, Revision revision, Actor actor, ArticleService articles, CancellationToken ct) =>
            Saved(await articles.SaveTranslationAsync(actor, articleId, LanguageOf(language), body.ToCore(), autosave ?? false, revision, ct), language))
            .WithName("saveTranslation").Needs(Permissions.TranslationEdit);
        article.MapPost("/translations/{language}/transitions", async (Id articleId, string language, TranslationTransitionBody body, Revision revision, Actor actor, WorkflowService workflow, CancellationToken ct) =>
            Saved(await workflow.TransitionTranslationAsync(actor, articleId, LanguageOf(language), body.Action, body.Comment, revision, ct), language))
            .WithName("transitionTranslation").Needs(Permissions.TranslationEdit, Permissions.TranslationApprove);
        article.MapPost("/translations/{language}/machine-translation", IResult () => throw new DomainException(Violation.NotConnected()))
            .WithName("requestMachineTranslation").Needs(Permissions.TranslationEdit);

        article.MapPost("/corrections", async (Id articleId, CorrectionInput body, Revision revision, Actor actor, CorrectionService corrections, Presenter present, CancellationToken ct) =>
            Results.Json(await present.ShowAsync(await corrections.ProposeAsync(actor, articleId, body.ToCore(), revision, ct), ct), statusCode: 201))
            .WithName("proposeCorrection").Needs(Permissions.ArticleEditOwn, Permissions.ArticleEditAny);
        article.MapGet("/corrections/{correctionId}", async (Id articleId, Id correctionId, Actor actor, CorrectionService corrections, CancellationToken ct) =>
            (await corrections.GetAsync(actor, articleId, correctionId, ct)).ToDto()).WithName("getCorrection").ForEveryoneSignedIn();
        article.MapPost("/corrections/{correctionId}/transitions", async (Id articleId, Id correctionId, CorrectionTransitionBody body, Revision revision, Actor actor, CorrectionService corrections, Presenter present, CancellationToken ct) =>
            await present.ShowAsync(await corrections.TransitionAsync(actor, articleId, correctionId, body.Action, body.Comment, revision, ct), ct))
            .WithName("transitionCorrection").Needs(Permissions.CorrectionApprove, Permissions.ArticleEditOwn, Permissions.ArticleEditAny);

        article.MapGet("/versions", async (Id articleId, Actor actor, VersionService versions, CancellationToken ct) => (await versions.ListAsync(actor, articleId, ct)).Select(v => v.ToDto(articleId)))
            .WithName("listVersions").ForEveryoneSignedIn();
        article.MapGet("/versions/{versionId}", async (Id articleId, Id versionId, Actor actor, VersionService versions, CancellationToken ct) =>
        {
            var (summary, snapshot) = await versions.GetAsync(actor, articleId, versionId, ct);
            return summary.ToDto(articleId) with { Snapshot = snapshot.ToDto() };
        }).WithName("getVersion").ForEveryoneSignedIn();
        article.MapPost("/versions/{versionId}/restore", async (Id articleId, Id versionId, RestoreBody? body, Revision revision, Actor actor, VersionService versions, Presenter present, CancellationToken ct) =>
            await present.ShowAsync(await versions.RestoreAsync(actor, articleId, versionId, (body?.CorrectionNotes).ToText(), revision, ct), ct))
            .WithName("restoreVersion").Needs(Permissions.ArticleEditAny);
    }

    private static async Task<Paged<ArticleSummaryDto>> ListAsync(
        string? section, string? type, string? place, string? status, string? language, string? languageStatus, string? authorId, bool? breaking, bool? overdue, string? reviewableBy,
        DateTimeOffset? from, DateTimeOffset? to, string? q, string? sort, int? page, int? pageSize, Actor actor, ArticleService articles, AccessService access, CancellationToken ct)
    {
        Actor? reviewer = null;
        if (!string.IsNullOrEmpty(reviewableBy))
        {
            reviewer = await access.FindActorAsync(Id.Of(reviewableBy), ct: ct);
            if (reviewer is null) return new([], 1, Math.Clamp(pageSize ?? 20, 1, 100), 0);
        }
        var found = await articles.ListAsync(actor, new ArticleQuery
        {
            SectionId = Given(section), TypeId = Given(type), PlaceId = Given(place),
            Statuses = [.. (status ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries).Select(s => Json.ParseEnum<ArticleStatus>("status", s)!.Value)],
            Language = Json.ParseEnum<Language>("language", language), LanguageStatus = Json.ParseEnum<TranslationStatus>("languageStatus", languageStatus),
            AuthorId = Given(authorId) is { } author ? Id.Of(author) : null, IsBreaking = breaking, OnlyOverdue = overdue ?? false, ReviewableBy = reviewer, From = from, To = to, Search = q,
            Sort = Given(sort) switch
            {
                null or "-updatedAt" => ArticleSort.UpdatedNewest,
                "updatedAt" => ArticleSort.UpdatedOldest,
                "-publishedAt" => ArticleSort.PublishedNewest,
                "publishedAt" => ArticleSort.PublishedOldest,
                "deadline" => ArticleSort.Deadline,
                "scheduledAt" => ArticleSort.ScheduledAt,
                _ => throw new DomainException(Violation.Invalid("sort", "val.unknown")),
            },
            Page = page ?? 1, PageSize = pageSize ?? 20,
        }, ct);
        return found.ToDto(Mapping.ToSummary);
    }

    private static string? Given(string? text) => string.IsNullOrEmpty(text) ? null : text;
    private static Language LanguageOf(string code) => Languages.All.Where(l => l.Code() == code).Cast<Language?>().FirstOrDefault() ?? throw new DomainException(Violation.NotFound());
    private static TranslationDto Saved(Article article, string language) => article.Translation(LanguageOf(language)).ToDto(article.Revision);
}
