using System.Text.RegularExpressions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;

namespace ParawNews.Core.Rules;

/// <summary>Categories (a tree of up to three levels) and content types. Nothing is deleted, only deactivated.</summary>
public static partial class TaxonomyRules
{
    public const int MaxDepth = 3;
    public const int NameMax = 60;
    public const int SlugMax = 60;

    public static bool IsSlug(string? slug) => slug is { Length: > 0 and <= SlugMax } && SlugShape().IsMatch(slug);

    /// <summary>Names in all three languages.</summary>
    public static void CheckNames(LocalizedText name, FieldErrors errors)
    {
        foreach (var l in Languages.All)
        {
            var length = name[l].Trim().Length;
            if (length == 0) errors[$"name.{l.Code()}"] = "tax.val.name";
            else if (length > NameMax) errors[$"name.{l.Code()}"] = "tax.val.nameLong";
        }
    }

    /// <summary>
    /// Unique per kind. A new item's slug also becomes its permanent id, so it must not equal the id of an item whose slug
    /// was changed later. <paramref name="ownId"/> is null when creating.
    /// </summary>
    public static string? CheckSlug(string? slug, IEnumerable<Term> all, string? ownId)
    {
        if (!IsSlug(slug)) return "tax.val.slug";
        return all.Any(t => t.Id != ownId && (t.Slug == slug || (ownId is null && t.Id == slug))) ? "tax.val.slugTaken" : null;
    }

    /// <summary>Parent, grandparent, … nearest first. Stops at a broken or circular chain.</summary>
    public static IReadOnlyList<Section> Ancestors(IReadOnlyCollection<Section> all, string id)
    {
        var result = new List<Section>();
        var seen = new HashSet<string> { id };
        var current = all.FirstOrDefault(s => s.Id == id);
        while (current?.ParentId is { } parentId && seen.Add(parentId))
        {
            current = all.FirstOrDefault(s => s.Id == parentId);
            if (current is not null) result.Add(current);
        }
        return result;
    }

    /// <summary>Every id below this category.</summary>
    public static IReadOnlySet<string> Descendants(IReadOnlyCollection<Section> all, string id)
    {
        var result = new HashSet<string>();
        var open = new Queue<string>([id]);
        while (open.TryDequeue(out var parent))
            foreach (var child in all.Where(s => s.ParentId == parent && s.Id != id))
                if (result.Add(child.Id)) open.Enqueue(child.Id);
        return result;
    }

    private static int Height(IReadOnlyCollection<Section> all, string id) =>
        1 + all.Where(s => s.ParentId == id).Select(s => Height(all, s.Id)).DefaultIfEmpty(0).Max();

    /// <summary>May this category (null = a new one) sit under that parent? Its whole subtree moves with it.</summary>
    public static string? CheckParent(IReadOnlyCollection<Section> all, string? id, string? parentId)
    {
        if (parentId is null) return null;
        if (all.All(s => s.Id != parentId)) return "tax.val.parentMissing";
        if (id is not null && (id == parentId || Descendants(all, id).Contains(parentId))) return "tax.val.parentCycle";
        var parentDepth = Ancestors(all, parentId).Count + 1;
        return parentDepth + (id is null ? 1 : Height(all, id)) > MaxDepth ? "tax.val.depth" : null;
    }

    /// <summary>Can be chosen for a story: the category and everything above it are active.</summary>
    public static bool IsSelectable(IReadOnlyCollection<Section> all, string id) =>
        all.FirstOrDefault(s => s.Id == id) is { IsActive: true } && Ancestors(all, id).All(a => a.IsActive);

    /// <summary>One top-level category must stay active: checked when one is switched off or moved below another.</summary>
    public static Violation? CheckLastTopLevel(IEnumerable<Section> all, Section leaving) =>
        leaving is { ParentId: null, IsActive: true } && !all.Any(s => s.Id != leaving.Id && s is { ParentId: null, IsActive: true })
            ? Violation.Conflict("last_active") : null;

    /// <summary>The last active content type or location can never be switched off.</summary>
    public static Violation? CheckLastActive(IEnumerable<Term> all, Term leaving) =>
        leaving.IsActive && !all.Any(t => t.Id != leaving.Id && t.IsActive) ? Violation.Conflict("last_active") : null;

    /// <summary>A new order names exactly the current siblings, each once.</summary>
    public static bool IsCompleteOrder(IEnumerable<Term> siblings, IReadOnlyCollection<string> orderedIds)
    {
        var ids = siblings.Select(s => s.Id).ToHashSet();
        return ids.Count == orderedIds.Count && ids.SetEquals(orderedIds);
    }

    public static int NextOrder(IEnumerable<Term> siblings) => siblings.Select(s => s.Order).DefaultIfEmpty(0).Max() + 1;

    [GeneratedRegex(@"\A[a-z0-9]+(?:-[a-z0-9]+)*\z")]
    private static partial Regex SlugShape();
}
