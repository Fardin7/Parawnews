using System.Text.Json;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

/// <summary>What is secret about a confidential source.</summary>
public sealed record SourceSecret(LocalizedText Label, string? Url, string? Note)
{
    public bool IsEmpty => !Label.HasAny && string.IsNullOrEmpty(Url) && string.IsNullOrEmpty(Note);
}

/// <summary>
/// Confidential sources are sealed as soon as they arrive and travel sealed through stories, versions and corrections.
/// They are shown to a person only by <see cref="ConfidentialSourceService"/>, which writes that down.
/// </summary>
public sealed class SourceVault(SecretBox box)
{
    public string Seal(Guid articleId, SourceSecret secret) => box.Seal(JsonSerializer.Serialize(secret), Purpose(articleId));
    internal SourceSecret Open(Guid articleId, string value) => JsonSerializer.Deserialize<SourceSecret>(box.Open(value, Purpose(articleId)))!;

    /// <summary>For imported or sample data that arrives readable.</summary>
    public void Protect(Guid articleId, Source source)
    {
        if (!source.IsConfidential || source.Sealed is not null) return;
        source.Sealed = Seal(articleId, new(source.Label, source.Url, source.Note));
        (source.Label, source.Url, source.Note) = (new(), null, null);
    }

    /// <summary>The same content under the current key; null when it already is.</summary>
    public string? Renew(Guid articleId, string value) => box.IsCurrent(value) ? null : box.Seal(box.Open(value, Purpose(articleId)), Purpose(articleId));

    private static string Purpose(Guid articleId) => $"source:{articleId:N}";
}

/// <summary>Email addresses of the staff: sealed, with a fingerprint to find the account at sign-in.</summary>
public sealed class EmailVault(SecretBox box)
{
    public void Set(User user, string email)
    {
        var address = AccountRules.NormalizeEmail(email);
        (user.SealedEmail, user.EmailFingerprint) = (box.Seal(address, Purpose(user)), box.Fingerprint(address));
    }

    public string Read(User user) => box.Open(user.SealedEmail, Purpose(user));

    public Func<User, bool> Has(string? email)
    {
        var address = AccountRules.NormalizeEmail(email);
        if (address.Length == 0) return _ => false;
        var fingerprints = box.Fingerprints(address).ToHashSet();
        return user => fingerprints.Contains(user.EmailFingerprint);
    }

    public bool Renew(User user)
    {
        if (box.IsCurrent(user.SealedEmail)) return false;
        Set(user, Read(user));
        return true;
    }

    private static string Purpose(User user) => $"email:{user.Id:N}";
}
