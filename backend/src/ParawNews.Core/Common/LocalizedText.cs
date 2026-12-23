using System.Text.Json.Serialization;

namespace ParawNews.Core.Common;

/// <summary>A short text in Persian, English and German. Empty string = not given.</summary>
public sealed record LocalizedText(string Fa = "", string En = "", string De = "")
{
    public string this[Language language] => language switch
    {
        Language.Fa => Fa,
        Language.En => En,
        _ => De,
    };

    public LocalizedText With(Language language, string value) => language switch
    {
        Language.Fa => this with { Fa = value },
        Language.En => this with { En = value },
        _ => this with { De = value },
    };

    public LocalizedText Trimmed() => new(Fa.Trim(), En.Trim(), De.Trim());

    [JsonIgnore]
    public bool HasAny => Languages.All.Any(l => !string.IsNullOrWhiteSpace(this[l]));
}

/// <summary>A partial change: null leaves that language as it is, an empty string clears it.</summary>
public sealed record LocalizedPatch(string? Fa = null, string? En = null, string? De = null)
{
    public LocalizedText ApplyTo(LocalizedText current) =>
        new LocalizedText(Fa ?? current.Fa, En ?? current.En, De ?? current.De).Trimmed();

    public static implicit operator LocalizedPatch(LocalizedText text) => new(text.Fa, text.En, text.De);
}
