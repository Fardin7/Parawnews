using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record CreateSection(LocalizedText Name, string Slug, string? ParentId = null, LocalizedText? Description = null, bool Active = true);
public sealed record UpdateSection(LocalizedPatch? Name = null, string? Slug = null, Optional<string> ParentId = default, LocalizedPatch? Description = null, bool? Active = null);
public sealed record CreateContentType(LocalizedText Name, string Slug, bool Active = true);
public sealed record UpdateContentType(LocalizedPatch? Name = null, string? Slug = null, bool? Active = null);
public sealed record CreatePlace(LocalizedText Name, string Slug, decimal? Latitude, decimal? Longitude, LocalizedText? Region = null, bool Active = true);
public sealed record UpdatePlace(LocalizedPatch? Name = null, string? Slug = null, LocalizedPatch? Region = null, decimal? Latitude = null, decimal? Longitude = null, bool? Active = null);

/// <summary>What the three lists share: create, rename, reorder, switch on and off. There is no delete.</summary>
public abstract class TermService<T>(ITermRepository<T> terms, IUnitOfWork unit, AuditWriter audit, string permission, string entityType) where T : Term
{
    protected ITermRepository<T> Terms { get; } = terms;

    public async Task<IReadOnlyList<T>> ListAsync(Actor actor, CancellationToken ct = default)
    {
        actor.RequireActive();
        return [.. (await Terms.ListAsync(ct)).OrderBy(t => t.Order).ThenBy(t => t.Id, StringComparer.Ordinal)];
    }

    protected async Task<T> CreateAsync(Actor actor, T term, IEnumerable<Term> siblings, FieldErrors errors, IReadOnlyList<T> all, CancellationToken ct)
    {
        term.Id = term.Slug = term.Slug.Trim();
        if (TaxonomyRules.CheckSlug(term.Slug, all, null) is { } key) errors["slug"] = key;
        TaxonomyRules.CheckNames(term.Name, errors);
        errors.ToViolation().ThrowIfRefused();
        term.Name = term.Name.Trimmed();
        term.Order = TaxonomyRules.NextOrder(siblings);
        Terms.Add(term);
        audit.Write(actor, $"{entityType}.create", entityType, term.Id, $"Created {term.Id}");
        await unit.SaveChangesAsync(ct);
        return term;
    }

    protected async Task<(T Term, IReadOnlyList<T> All)> OpenAsync(Actor actor, string id, int? expectedRevision, CancellationToken ct)
    {
        actor.Require(permission);
        var all = await Terms.ListAsync(ct);
        var term = all.FirstOrDefault(t => t.Id == id) ?? throw new DomainException(Violation.NotFound());
        Guard.Revision(term.Revision, expectedRevision);
        return (term, all);
    }

    protected static (LocalizedText Name, string Slug) CheckNameAndSlug(T term, IReadOnlyList<T> all, LocalizedPatch? name, string? slug, FieldErrors errors)
    {
        var newName = name?.ApplyTo(term.Name) ?? term.Name;
        var newSlug = slug?.Trim() ?? term.Slug;
        TaxonomyRules.CheckNames(newName, errors);
        if (TaxonomyRules.CheckSlug(newSlug, all, term.Id) is { } key) errors["slug"] = key;
        return (newName, newSlug);
    }

    /// <summary>The id stays when the slug changes: stories keep pointing at it.</summary>
    protected static List<string> ApplyNameAndSlug(T term, (LocalizedText Name, string Slug) next)
    {
        var changed = new List<string>();
        if (next.Name != term.Name) { term.Name = next.Name; changed.Add("name"); }
        if (next.Slug != term.Slug) { term.Slug = next.Slug; changed.Add("slug"); }
        return changed;
    }

    protected async Task<T> FinishAsync(Actor actor, T term, List<string> changed, bool? active, CancellationToken ct)
    {
        if (changed.Count > 0) audit.Write(actor, $"{entityType}.update", entityType, term.Id, $"Changed: {string.Join(", ", changed)}");
        if (active is { } on && on != term.IsActive)
        {
            term.IsActive = on;
            changed.Add("active");
            audit.Write(actor, on ? $"{entityType}.activate" : $"{entityType}.deactivate", entityType, term.Id, on ? "Can be chosen again" : "Can no longer be chosen; stories keep it");
        }
        if (changed.Count == 0) return term;
        term.Revision++;
        await unit.SaveChangesAsync(ct);
        return term;
    }

    protected async Task<IReadOnlyList<T>> ReorderAsync(Actor actor, IReadOnlyList<T> siblings, IReadOnlyList<string> orderedIds, string groupId, CancellationToken ct)
    {
        if (!TaxonomyRules.IsCompleteOrder(siblings, orderedIds)) throw new DomainException(Violation.Invalid("orderedIds", "tax.val.order"));
        for (var i = 0; i < orderedIds.Count; i++)
        {
            var term = siblings.First(s => s.Id == orderedIds[i]);
            if (term.Order == i + 1) continue;
            term.Order = i + 1;
            term.Revision++;
        }
        audit.Write(actor, $"{entityType}.reorder", entityType, groupId, $"New order: {string.Join(", ", orderedIds)}");
        await unit.SaveChangesAsync(ct);
        return [.. siblings.OrderBy(s => s.Order)];
    }
}

public sealed class SectionService(ITermRepository<Section> sections, IUnitOfWork unit, AuditWriter audit)
    : TermService<Section>(sections, unit, audit, Permissions.CategoryManage, "section")
{
    public async Task<Section> CreateAsync(Actor actor, CreateSection input, CancellationToken ct = default)
    {
        actor.Require(Permissions.CategoryManage);
        var all = await Terms.ListAsync(ct);
        var errors = new FieldErrors();
        if (TaxonomyRules.CheckParent(all, null, input.ParentId) is { } key) errors["parentId"] = key;
        var section = new Section { Name = input.Name, Slug = input.Slug, ParentId = input.ParentId, Description = (input.Description ?? new()).Trimmed(), IsActive = input.Active };
        return await CreateAsync(actor, section, all.Where(s => s.ParentId == input.ParentId), errors, all, ct);
    }

    public async Task<Section> UpdateAsync(Actor actor, string id, UpdateSection patch, int? expectedRevision = null, CancellationToken ct = default)
    {
        var (section, all) = await OpenAsync(actor, id, expectedRevision, ct);
        var errors = new FieldErrors();
        var next = CheckNameAndSlug(section, all, patch.Name, patch.Slug, errors);
        var moves = patch.ParentId.IsSet && patch.ParentId.Value != section.ParentId;
        if (moves && TaxonomyRules.CheckParent(all, id, patch.ParentId.Value) is { } key) errors["parentId"] = key;
        errors.ToViolation().ThrowIfRefused();
        if (patch.Active == false || moves) TaxonomyRules.CheckLastTopLevel(all, section).ThrowIfRefused();

        var changed = ApplyNameAndSlug(section, next);
        if (patch.Description?.ApplyTo(section.Description) is { } description && description != section.Description)
        {
            section.Description = description;
            changed.Add("description");
        }
        if (moves)
        {
            section.Order = TaxonomyRules.NextOrder(all.Where(s => s.Id != id && s.ParentId == patch.ParentId.Value));
            section.ParentId = patch.ParentId.Value;
            changed.Add(section.ParentId is null ? "moved to the top level" : $"moved under {section.ParentId}");
        }
        return await FinishAsync(actor, section, changed, patch.Active, ct);
    }

    public async Task<IReadOnlyList<Section>> ReorderAsync(Actor actor, string? parentId, IReadOnlyList<string> orderedIds, CancellationToken ct = default)
    {
        actor.Require(Permissions.CategoryManage);
        var siblings = (await Terms.ListAsync(ct)).Where(s => s.ParentId == parentId).ToList();
        return await ReorderAsync(actor, siblings, orderedIds, parentId ?? "root", ct);
    }
}

public sealed class ContentTypeService(ITermRepository<ContentType> types, IUnitOfWork unit, AuditWriter audit)
    : TermService<ContentType>(types, unit, audit, Permissions.ContentTypeManage, "contentType")
{
    public async Task<ContentType> CreateAsync(Actor actor, CreateContentType input, CancellationToken ct = default)
    {
        actor.Require(Permissions.ContentTypeManage);
        var all = await Terms.ListAsync(ct);
        return await CreateAsync(actor, new ContentType { Name = input.Name, Slug = input.Slug, IsActive = input.Active }, all, new FieldErrors(), all, ct);
    }

    public async Task<ContentType> UpdateAsync(Actor actor, string id, UpdateContentType patch, int? expectedRevision = null, CancellationToken ct = default)
    {
        var (type, all) = await OpenAsync(actor, id, expectedRevision, ct);
        var errors = new FieldErrors();
        var next = CheckNameAndSlug(type, all, patch.Name, patch.Slug, errors);
        errors.ToViolation().ThrowIfRefused();
        if (patch.Active == false) TaxonomyRules.CheckLastActive(all, type).ThrowIfRefused();
        return await FinishAsync(actor, type, ApplyNameAndSlug(type, next), patch.Active, ct);
    }

    public async Task<IReadOnlyList<ContentType>> ReorderAsync(Actor actor, IReadOnlyList<string> orderedIds, CancellationToken ct = default)
    {
        actor.Require(Permissions.ContentTypeManage);
        return await ReorderAsync(actor, await Terms.ListAsync(ct), orderedIds, "all", ct);
    }
}

public sealed class PlaceService(ITermRepository<Place> places, IUnitOfWork unit, AuditWriter audit)
    : TermService<Place>(places, unit, audit, Permissions.LocationManage, "place")
{
    public async Task<Place> CreateAsync(Actor actor, CreatePlace input, CancellationToken ct = default)
    {
        actor.Require(Permissions.LocationManage);
        var all = await Terms.ListAsync(ct);
        var region = (input.Region ?? new()).Trimmed();
        var errors = new FieldErrors();
        PlaceRules.Check(region, input.Latitude, input.Longitude, errors);
        var place = new Place
        {
            Name = input.Name, Slug = input.Slug, Region = region, IsActive = input.Active,
            Latitude = PlaceRules.Round(input.Latitude ?? 0), Longitude = PlaceRules.Round(input.Longitude ?? 0),
        };
        return await CreateAsync(actor, place, all, errors, all, ct);
    }

    /// <summary>Stories store only the location's id, so every story shows the new name and coordinates at once.</summary>
    public async Task<Place> UpdateAsync(Actor actor, string id, UpdatePlace patch, int? expectedRevision = null, CancellationToken ct = default)
    {
        var (place, all) = await OpenAsync(actor, id, expectedRevision, ct);
        var errors = new FieldErrors();
        var next = CheckNameAndSlug(place, all, patch.Name, patch.Slug, errors);
        var region = patch.Region?.ApplyTo(place.Region) ?? place.Region;
        var (lat, lon) = (patch.Latitude ?? place.Latitude, patch.Longitude ?? place.Longitude);
        PlaceRules.Check(region, lat, lon, errors);
        errors.ToViolation().ThrowIfRefused();
        if (patch.Active == false) TaxonomyRules.CheckLastActive(all, place).ThrowIfRefused();

        var changed = ApplyNameAndSlug(place, next);
        if (region != place.Region) { place.Region = region; changed.Add("region"); }
        if (PlaceRules.Round(lat) != place.Latitude) { place.Latitude = PlaceRules.Round(lat); changed.Add("lat"); }
        if (PlaceRules.Round(lon) != place.Longitude) { place.Longitude = PlaceRules.Round(lon); changed.Add("lon"); }
        return await FinishAsync(actor, place, changed, patch.Active, ct);
    }

    public async Task<IReadOnlyList<Place>> ReorderAsync(Actor actor, IReadOnlyList<string> orderedIds, CancellationToken ct = default)
    {
        actor.Require(Permissions.LocationManage);
        return await ReorderAsync(actor, await Terms.ListAsync(ct), orderedIds, "all", ct);
    }
}
