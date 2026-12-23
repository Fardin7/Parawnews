namespace ParawNews.Core.Common;

/// <summary>Tells "not sent" apart from "sent as null" in a patch (for example: remove the deadline).</summary>
public readonly record struct Optional<T>(T? Value, bool IsSet)
{
    public static implicit operator Optional<T>(T? value) => new(value, true);
}
