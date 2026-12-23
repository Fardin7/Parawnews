using ParawNews.Core.Common;

namespace ParawNews.Core.Entities;

/// <summary>What categories, content types and locations share: a permanent id, an editable slug, names, an order, never deleted.</summary>
public abstract class Term
{
    /// <summary>The slug at creation; permanent. Stories point at it.</summary>
    public string Id { get; set; } = "";
    /// <summary>Part of the public web address; may change later.</summary>
    public string Slug { get; set; } = "";
    public LocalizedText Name { get; set; } = new();
    public bool IsActive { get; set; } = true;
    /// <summary>Position among siblings, from 1.</summary>
    public int Order { get; set; }
    public int Revision { get; set; } = 1;
}

/// <summary>A category. Up to three levels.</summary>
public sealed class Section : Term
{
    public string? ParentId { get; set; }
    public LocalizedText Description { get; set; } = new();
}

public sealed class ContentType : Term;

/// <summary>A location for stories and the public map.</summary>
public sealed class Place : Term
{
    /// <summary>Optional country or province.</summary>
    public LocalizedText Region { get; set; } = new();
    public decimal Latitude { get; set; }
    public decimal Longitude { get; set; }
}
