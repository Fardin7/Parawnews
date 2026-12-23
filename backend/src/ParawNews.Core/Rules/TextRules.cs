using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using ParawNews.Core.Common;

namespace ParawNews.Core.Rules;

/// <summary>Small text helpers shared by the rules.</summary>
public static partial class TextRules
{
    public const int ReasonMin = 5;
    public const int ReasonMax = 1000;

    /// <summary>Checks a required text; returns a message key or null.</summary>
    public static string? CheckLength(string? text, int min, int max, string tooShortKey)
    {
        var length = (text ?? "").Trim().Length;
        return length < min ? tooShortKey : length > max ? "val.tooLong" : null;
    }

    /// <summary>Characters a reader would see in rich text (tags and entities removed).</summary>
    public static int VisibleLength(string? html) => VisibleText(html).Length;

    private static string VisibleText(string? html) =>
        WebUtility.HtmlDecode(Tag().Replace(html ?? "", "")).Trim();

    /// <summary>Latin digits for Persian and Arabic ones.</summary>
    public static string ToLatinDigits(string text)
    {
        var sb = new StringBuilder(text.Length);
        foreach (var c in text)
            sb.Append(c switch
            {
                >= '\u06F0' and <= '\u06F9' => (char)('0' + (c - '\u06F0')),
                >= '\u0660' and <= '\u0669' => (char)('0' + (c - '\u0660')),
                _ => c,
            });
        return sb.ToString();
    }

    /// <summary>For search: one form for Arabic/Persian letters and digits, zero-width non-joiner, case and spaces.</summary>
    public static string NormalizeForSearch(string? text)
    {
        var s = ToLatinDigits((text ?? "").ToLowerInvariant())
            .Replace('\u064A', '\u06CC').Replace('\u0649', '\u06CC') // Arabic yeh, alef maksura -> Persian yeh
            .Replace('\u0643', '\u06A9')                             // Arabic kaf -> Persian kaf
            .Replace('\u200C', ' ');
        return Spaces().Replace(s, " ").Trim();
    }

    public static IEnumerable<KeyValuePair<string, string>> TooLong(string field, LocalizedText text, int max) =>
        Languages.All.Where(l => text[l].Trim().Length > max).Select(l => KeyValuePair.Create($"{field}.{l.Code()}", "val.tooLong"));

    [GeneratedRegex("<[^>]*>")]
    private static partial Regex Tag();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}
