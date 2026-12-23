namespace ParawNews.Admin.Api.Http;

/// <summary>An id from an address. Anything that is not an id becomes the empty one, which finds nothing: 404, not 400.</summary>
public readonly record struct Id(Guid Value)
{
    public static Id Of(string? text) => new(Guid.TryParse(text, out var id) ? id : Guid.Empty);

    public static bool TryParse(string? text, out Id id)
    {
        id = Of(text);
        return true;
    }

    public static implicit operator Guid(Id id) => id.Value;
}

/// <summary>If-Match: "7". Optional; without it the last writer wins.</summary>
public sealed record Revision(int? Value)
{
    public static ValueTask<Revision?> BindAsync(HttpContext http)
    {
        var text = http.Request.Headers.IfMatch.ToString().Trim();
        if (text is "" or "*") return ValueTask.FromResult<Revision?>(new((int?)null));
        return int.TryParse(text.Trim('"'), out var revision)
            ? ValueTask.FromResult<Revision?>(new(revision))
            : throw new BadHttpRequestException("If-Match must be a quoted revision.");
    }

    public static implicit operator int?(Revision revision) => revision.Value;
}
