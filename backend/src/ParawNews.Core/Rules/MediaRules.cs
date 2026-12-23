using System.Buffers.Binary;
using ParawNews.Core.Common;

namespace ParawNews.Core.Rules;

/// <summary>Checks on an upload. The first bytes decide the type: the file name and the declared type can both lie.</summary>
public static class MediaRules
{
    public const int AltMin = 5, AltMax = 250, CaptionMax = 300, CreditMax = 200;
    public const long MaxBytes = 10 * 1024 * 1024;
    public const int MinWidth = 800;

    private static readonly Dictionary<string, string[]> Extensions = new()
    {
        ["image/jpeg"] = [".jpg", ".jpeg"],
        ["image/png"] = [".png"],
        ["image/webp"] = [".webp"],
    };

    public static string? SniffType(ReadOnlySpan<byte> head)
    {
        if (head.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF])) return "image/jpeg";
        if (head.StartsWith((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47])) return "image/png";
        if (head.Length >= 12 && head.StartsWith("RIFF"u8) && head[8..].StartsWith("WEBP"u8)) return "image/webp";
        return null;
    }

    /// <summary>The width written in the file itself; null when it cannot be found, which CheckFile refuses.</summary>
    public static int? ReadWidth(ReadOnlySpan<byte> file)
    {
        switch (SniffType(file))
        {
            case "image/png" when file.Length >= 24:
                return BinaryPrimitives.ReadInt32BigEndian(file[16..]);
            case "image/webp" when file.Length >= 30:
                if (file[12..].StartsWith("VP8X"u8)) return 1 + (file[24] | file[25] << 8 | file[26] << 16);
                if (file[12..].StartsWith("VP8L"u8)) return 1 + ((file[21] | file[22] << 8) & 0x3FFF);
                return file[12..].StartsWith("VP8 "u8) ? BinaryPrimitives.ReadUInt16LittleEndian(file[26..]) & 0x3FFF : null;
            case "image/jpeg":
                // Walk the segments up to the frame header (SOF0-SOF15 without the tables DHT, JPG and DAC).
                for (var i = 2; i + 9 <= file.Length && file[i] == 0xFF; i += 2 + BinaryPrimitives.ReadUInt16BigEndian(file[(i + 2)..]))
                    if (file[i + 1] is >= 0xC0 and <= 0xCF and not (0xC4 or 0xC8 or 0xCC)) return BinaryPrimitives.ReadUInt16BigEndian(file[(i + 7)..]);
                return null;
            default:
                return null;
        }
    }

    /// <summary>One message key, the most useful first; null = fine.</summary>
    public static string? CheckFile(string fileName, string declaredType, long size, ReadOnlySpan<byte> head, int? width)
    {
        if (string.IsNullOrWhiteSpace(fileName)) return "val.media.fileMissing";
        if (!Extensions.TryGetValue(declaredType, out var allowed) || !allowed.Contains(Path.GetExtension(fileName).ToLowerInvariant())) return "val.media.type";
        if (size <= 0) return "val.media.empty";
        if (SniffType(head) != declaredType) return "val.media.content";
        if (size > MaxBytes) return "val.media.size";
        return width is null or < MinWidth ? "val.media.small" : null;
    }

    /// <summary>Persian alt text and caption and the credit are required.</summary>
    public static Violation? CheckTexts(LocalizedText alt, LocalizedText caption, string credit)
    {
        var errors = new FieldErrors();
        if (alt.Fa.Trim().Length < AltMin) errors["alt.fa"] = "val.media.alt";
        if (caption.Fa.Trim().Length == 0) errors["caption.fa"] = "val.media.caption";
        if (credit.Trim().Length == 0) errors["credit"] = "val.media.credit";
        else if (credit.Trim().Length > CreditMax) errors["credit"] = "val.tooLong";
        foreach (var (field, key) in TextRules.TooLong("alt", alt, AltMax).Concat(TextRules.TooLong("caption", caption, CaptionMax))) errors[field] = key;
        return errors.ToViolation();
    }
}
