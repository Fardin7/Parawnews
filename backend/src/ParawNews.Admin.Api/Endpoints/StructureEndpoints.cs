using ParawNews.Admin.Api.Contract;
using ParawNews.Admin.Api.Http;
using ParawNews.Admin.Api.Security;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;
using ParawNews.Core.Services;

namespace ParawNews.Admin.Api.Endpoints;

/// <summary>Categories, content types and locations.</summary>
internal static class StructureEndpoints
{
    public static void MapStructure(this RouteGroupBuilder api)
    {
        api.MapGet("/sections", async (Actor actor, SectionService sections, StoryCountService counts, CancellationToken ct) => await Show(await sections.ListAsync(actor, ct), actor, counts, ct))
            .WithName("listSections").ForEveryoneSignedIn();
        api.MapPost("/sections", async (SectionInput body, Actor actor, SectionService sections, StoryCountService counts, CancellationToken ct) =>
        {
            var section = await sections.CreateAsync(actor, new(body.Name.ToText(), body.Slug, body.ParentId, body.Description.ToText(), body.Active), ct);
            return Results.Json((await Show([section], actor, counts, ct)).Single(), statusCode: 201);
        }).WithName("createSection").Needs(Permissions.CategoryManage);
        api.MapPatch("/sections/{sectionId}", async (string sectionId, SectionPatch body, Revision revision, Actor actor, SectionService sections, StoryCountService counts, CancellationToken ct) =>
            (await Show([await sections.UpdateAsync(actor, sectionId, new(body.Name, body.Slug, body.ParentId, body.Description, body.Active), revision, ct)], actor, counts, ct)).Single())
            .WithName("updateSection").Needs(Permissions.CategoryManage);
        api.MapPut("/section-order", async (OrderBody body, Actor actor, SectionService sections, StoryCountService counts, CancellationToken ct) =>
            await Show(await sections.ReorderAsync(actor, body.ParentId, body.OrderedIds, ct), actor, counts, ct))
            .WithName("reorderSections").Needs(Permissions.CategoryManage);

        api.MapGet("/content-types", async (Actor actor, ContentTypeService types, StoryCountService counts, CancellationToken ct) => await Show(await types.ListAsync(actor, ct), actor, counts, ct))
            .WithName("listContentTypes").ForEveryoneSignedIn();
        api.MapPost("/content-types", async (ContentTypeInput body, Actor actor, ContentTypeService types, StoryCountService counts, CancellationToken ct) =>
            Results.Json((await Show([await types.CreateAsync(actor, new(body.Name.ToText(), body.Slug, body.Active), ct)], actor, counts, ct)).Single(), statusCode: 201))
            .WithName("createContentType").Needs(Permissions.ContentTypeManage);
        api.MapPatch("/content-types/{contentTypeId}", async (string contentTypeId, ContentTypePatch body, Revision revision, Actor actor, ContentTypeService types, StoryCountService counts, CancellationToken ct) =>
            (await Show([await types.UpdateAsync(actor, contentTypeId, new(body.Name, body.Slug, body.Active), revision, ct)], actor, counts, ct)).Single())
            .WithName("updateContentType").Needs(Permissions.ContentTypeManage);
        api.MapPut("/content-type-order", async (OrderBody body, Actor actor, ContentTypeService types, StoryCountService counts, CancellationToken ct) =>
            await Show(await types.ReorderAsync(actor, body.OrderedIds, ct), actor, counts, ct))
            .WithName("reorderContentTypes").Needs(Permissions.ContentTypeManage);

        api.MapGet("/places", async (Actor actor, PlaceService places, StoryCountService counts, CancellationToken ct) => await Show(await places.ListAsync(actor, ct), actor, counts, ct))
            .WithName("listPlaces").ForEveryoneSignedIn();
        api.MapPost("/places", async (PlaceInput body, Actor actor, PlaceService places, StoryCountService counts, CancellationToken ct) =>
            Results.Json((await Show([await places.CreateAsync(actor, new(body.Name.ToText(), body.Slug, body.Lat, body.Lon, body.Region.ToText(), body.Active), ct)], actor, counts, ct)).Single(), statusCode: 201))
            .WithName("createPlace").Needs(Permissions.LocationManage);
        api.MapPatch("/places/{placeId}", async (string placeId, PlacePatch body, Revision revision, Actor actor, PlaceService places, StoryCountService counts, CancellationToken ct) =>
            (await Show([await places.UpdateAsync(actor, placeId, new(body.Name, body.Slug, body.Region, body.Lat, body.Lon, body.Active), revision, ct)], actor, counts, ct)).Single())
            .WithName("updatePlace").Needs(Permissions.LocationManage);
        api.MapPut("/place-order", async (OrderBody body, Actor actor, PlaceService places, StoryCountService counts, CancellationToken ct) =>
            await Show(await places.ReorderAsync(actor, body.OrderedIds, ct), actor, counts, ct))
            .WithName("reorderPlaces").Needs(Permissions.LocationManage);
    }

    private static async Task<IEnumerable<SectionDto>> Show(IReadOnlyList<Section> sections, Actor actor, StoryCountService counts, CancellationToken ct)
    {
        var count = await counts.BySectionAsync(actor, ct);
        return sections.Select(s => s.ToDto(count(s.Id)));
    }

    private static async Task<IEnumerable<ContentTypeDto>> Show(IReadOnlyList<ContentType> types, Actor actor, StoryCountService counts, CancellationToken ct)
    {
        var count = await counts.ByTypeAsync(actor, ct);
        return types.Select(t => t.ToDto(count(t.Id)));
    }

    private static async Task<IEnumerable<PlaceDto>> Show(IReadOnlyList<Place> places, Actor actor, StoryCountService counts, CancellationToken ct)
    {
        var count = await counts.ByPlaceAsync(actor, ct);
        return places.Select(p => p.ToDto(count(p.Id)));
    }
}
