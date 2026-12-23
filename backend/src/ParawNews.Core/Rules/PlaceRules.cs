using System.Globalization;
using System.Text.RegularExpressions;
using ParawNews.Core.Common;

namespace ParawNews.Core.Rules;

/// <summary>Locations: a flat list with coordinates.</summary>
public static partial class PlaceRules
{
    public const int RegionMax = 60;
    public const int Decimals = 6;

    /// <summary>
    /// Reads what people type: "34.31", a decimal comma, Persian or Arabic digits. Null = not a number.
    /// </summary>
    public static decimal? ParseCoordinate(string? text)
    {
        var s = TextRules.ToLatinDigits((text ?? "").Trim())
            .Replace('\u066B', '.').Replace(',', '.')   // Persian decimal separator, comma
            .Replace('\u2212', '-').Replace('\u2013', '-');
        return Number().IsMatch(s) && decimal.TryParse(s, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var v) ? v : null;
    }

    /// <summary>At most six decimals (about 10 cm).</summary>
    public static decimal Round(decimal value) => Math.Round(value, Decimals, MidpointRounding.AwayFromZero);

    public static void Check(LocalizedText region, decimal? latitude, decimal? longitude, FieldErrors errors)
    {
        foreach (var l in Languages.All)
            if (region[l].Trim().Length > RegionMax) errors[$"region.{l.Code()}"] = "tax.val.nameLong";
        if (latitude is not (>= -90 and <= 90)) errors["lat"] = "place.val.lat";
        if (longitude is not (>= -180 and <= 180)) errors["lon"] = "place.val.lon";
    }

    /// <summary>
    /// Position in percent on the public sample map (parawnews/tools/make-map.mjs), null = outside it. Same constants as
    /// admin/src/js/domain/places.js; goes away with the real map library.
    /// </summary>
    public static (double X, double Y)? MapPosition(decimal latitude, decimal longitude)
    {
        var mercator = Math.Log(Math.Tan(Math.PI / 4 + (double)latitude * Math.PI / 360));
        var x = 1.4546575976 * (double)longitude + 3.4527921319;
        var y = -128.2259201234 * mercator + 155.8913211572;
        return x is >= 0 and <= 100 && y is >= 0 and <= 100 ? (Math.Round(x, 2), Math.Round(y, 2)) : null;
    }

    [GeneratedRegex(@"\A-?[0-9]+(\.[0-9]+)?\z")]
    private static partial Regex Number();
}
