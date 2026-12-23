using System.Reflection;
using System.Text.Json;
using System.Text.RegularExpressions;
using AngleSharp.Dom;
using Ganss.Xss;
using ParawNews.Core.Abstractions;

namespace ParawNews.Admin.Api.Security;

/// <summary>
/// Story text with the allow-list of shared/sanitize-policy.json, the file the panel uses too. Same rules as
/// admin/src/js/editor/sanitize.js; this one counts, because the panel's can be bypassed.
/// </summary>
public sealed partial class PolicySanitizer : IRichTextSanitizer
{
    /// <summary>Removed with everything inside. Other unknown tags only lose the tag.</summary>
    private static readonly HashSet<string> Dropped = new(StringComparer.OrdinalIgnoreCase)
    {
        "script", "style", "iframe", "object", "embed", "noscript", "template", "svg", "math", "title", "textarea", "select", "xmp", "noembed", "noframes", "plaintext", "audio", "video",
    };

    private sealed record Policy(string[] AllowedTags, Dictionary<string, string[]> AllowedAttributes, string[] AllowedUrlSchemes, string LinkRel);

    private readonly HtmlSanitizer _sanitizer;
    private readonly Policy _policy;

    public PolicySanitizer()
    {
        using var file = Assembly.GetExecutingAssembly().GetManifestResourceStream("sanitize-policy.json")!;
        _policy = JsonSerializer.Deserialize<Policy>(file, JsonSerializerOptions.Web)!;
        _sanitizer = new HtmlSanitizer(new HtmlSanitizerOptions
        {
            AllowedTags = new HashSet<string>(_policy.AllowedTags, StringComparer.OrdinalIgnoreCase),
            AllowedAttributes = new HashSet<string>(_policy.AllowedAttributes.Values.SelectMany(a => a), StringComparer.OrdinalIgnoreCase),
            AllowedSchemes = new HashSet<string>(_policy.AllowedUrlSchemes, StringComparer.OrdinalIgnoreCase),
            UriAttributes = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "href", "src" },
        }) { KeepChildNodes = true, AllowDataAttributes = false };
        _sanitizer.RemovingTag += (_, e) => { if (Dropped.Contains(e.Tag.LocalName)) e.Tag.InnerHtml = ""; };
        _sanitizer.PostProcessNode += (_, e) => { if (e.Node is IElement element) Check(element); };
    }

    public string Sanitize(string html) => _sanitizer.Sanitize(html);

    private void Check(IElement element)
    {
        var allowed = _policy.AllowedAttributes["*"].Concat(_policy.AllowedAttributes.GetValueOrDefault(element.LocalName, []));
        foreach (var attribute in element.Attributes.Select(a => a.Name).Except(allowed).ToList()) element.RemoveAttribute(attribute);
        if (element.GetAttribute("dir") is not (null or "rtl" or "ltr" or "auto")) element.RemoveAttribute("dir");
        if (element.GetAttribute("data-width") is { } width && !FigureWidth().IsMatch(width)) element.RemoveAttribute("data-width");
        if (element.LocalName == "a")
        {
            if (!WebLink().IsMatch(element.GetAttribute("href") ?? "")) element.RemoveAttribute("href");
            element.SetAttribute("rel", _policy.LinkRel);
            if (element.HasAttribute("target")) element.SetAttribute("target", "_blank");
        }
        // Only images of our own library, never another host's.
        if (element.LocalName == "img" && (string.IsNullOrEmpty(element.GetAttribute("data-media-id")) || !OwnImage().IsMatch(element.GetAttribute("src") ?? ""))) element.Remove();
    }

    /// <summary>20 to 95 in steps of 5: the widths the style sheets know.</summary>
    [GeneratedRegex(@"\A[2-9][05]\z", RegexOptions.CultureInvariant)]
    private static partial Regex FigureWidth();
    [GeneratedRegex(@"\A(https?://|mailto:)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex WebLink();
    [GeneratedRegex(@"\A(?!//)[A-Za-z0-9_./%-]+\z", RegexOptions.CultureInvariant)]
    private static partial Regex OwnImage();
}
