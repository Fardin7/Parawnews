using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using ParawNews.Admin.Api.Contract;
using ParawNews.Admin.Api.Http;
using ParawNews.Admin.Api.Security;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;
using ParawNews.Core.Services;

namespace ParawNews.Admin.Api.Endpoints;

/// <summary>Media, audit log and feature flags.</summary>
internal static class OtherEndpoints
{
    public static void MapMedia(this RouteGroupBuilder api)
    {
        api.MapGet("/media", async (string? q, string? status, int? page, int? pageSize, Actor actor, MediaService media, CancellationToken ct) =>
            (await media.ListAsync(actor, q, Json.ParseEnum<MediaStatus>("status", status) ?? MediaStatus.Active, page ?? 1, pageSize ?? 20, ct)).ToDto(Mapping.ToDto))
            .WithName("listMedia").ForEveryoneSignedIn();
        api.MapGet("/media/{mediaId}", async (Id mediaId, Actor actor, MediaService media, CancellationToken ct) => (await media.GetAsync(actor, mediaId, ct)).ToDto()).WithName("getMedia").ForEveryoneSignedIn();
        api.MapPatch("/media/{mediaId}", async (Id mediaId, MediaPatch body, Revision revision, Actor actor, MediaService media, CancellationToken ct) =>
            (await media.UpdateAsync(actor, mediaId, new(body.Alt, body.Caption, body.Credit, body.Status), revision, ct)).ToDto())
            .WithName("updateMedia").Needs(Permissions.MediaUpload, Permissions.MediaManage);
        api.MapPost("/media", async (HttpRequest request, Actor actor, MediaService media, CancellationToken ct) =>
        {
            if (!request.HasFormContentType) throw new BadHttpRequestException("Send multipart/form-data.", 415);
            var form = await request.ReadFormAsync(ct);
            var file = form.Files.GetFile("file");
            var bytes = new MemoryStream();
            if (file is not null) await file.CopyToAsync(bytes, ct); // the whole request is limited below
            await media.UploadAsync(actor, new(file?.FileName ?? "", file?.ContentType ?? "", file?.Length ?? 0, bytes.ToArray(), Text(form, "alt"), Text(form, "caption"), form["credit"].ToString()));
            return Results.StatusCode(201);
        }).WithName("uploadMedia").Needs(Permissions.MediaUpload).WithMetadata(new RequestSizeLimitAttribute(MediaRules.MaxBytes + 1024 * 1024));
    }

    /// <summary>A form carries the three languages as one piece of JSON.</summary>
    private static LocalizedText Text(IFormCollection form, string field)
    {
        try { return form[field].ToString() is { Length: > 0 } json ? JsonSerializer.Deserialize<LocalizedPatch>(json, JsonSerializerOptions.Web).ToText() : new(); }
        catch (JsonException) { throw new BadHttpRequestException($"{field} is not valid JSON."); }
    }

    public static void MapAudit(this RouteGroupBuilder api) =>
        api.MapGet("/audit-log", async (string? actorId, string? action, string? entityType, string? entityId, DateTimeOffset? from, DateTimeOffset? to, int? page, int? pageSize, Actor actor, AuditService audit, CancellationToken ct) =>
            (await audit.QueryAsync(actor, new AuditFilter
            {
                ActorId = string.IsNullOrEmpty(actorId) ? null : Id.Of(actorId), Action = string.IsNullOrEmpty(action) ? null : action, EntityType = string.IsNullOrEmpty(entityType) ? null : entityType,
                EntityId = string.IsNullOrEmpty(entityId) ? null : entityId, From = from, To = to, Page = page ?? 1, PageSize = pageSize ?? 20,
            }, ct)).ToDto(Mapping.ToDto)).WithName("listAuditLog").Needs(Permissions.AuditLogView);

    public static void MapFlags(this RouteGroupBuilder api)
    {
        api.MapGet("/feature-flags", async (Actor actor, FeatureFlagService flags, CancellationToken ct) => (await flags.ListAsync(actor, ct)).Select(Mapping.ToDto)).WithName("listFeatureFlags").ForEveryoneSignedIn();
        api.MapPatch("/feature-flags/{key}", async (string key, FlagBody body, Actor actor, FeatureFlagService flags, CancellationToken ct) => (await flags.SetAsync(actor, key, body.Enabled, ct)).ToDto())
            .WithName("updateFeatureFlag").Needs(Permissions.RoleManage);
    }
}
