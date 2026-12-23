namespace ParawNews.Core.Common;

/// <summary>Persian is the source language; English and German are written from it by hand.</summary>
public enum Language { Fa, En, De }

public static class Languages
{
    public const Language Source = Language.Fa;
    public static readonly IReadOnlyList<Language> All = [Language.Fa, Language.En, Language.De];

    /// <summary>The code used in the contract: fa, en, de.</summary>
    public static string Code(this Language language) => language switch
    {
        Language.Fa => "fa",
        Language.En => "en",
        Language.De => "de",
        _ => throw new ArgumentOutOfRangeException(nameof(language)),
    };
}
