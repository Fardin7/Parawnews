using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Configuration;
using ParawNews.Core.Security;

namespace ParawNews.Data;

/// <summary>
/// Section "Encryption": CurrentKey names one of Keys. For the Admin API and the maintenance tool only; the Public API
/// never gets a key. The keys come from user secrets or the environment, never from a file in the repository.
/// </summary>
public static class EncryptionSettings
{
    public static SecretBox Read(IConfiguration configuration, string environment)
    {
        var section = configuration.GetSection("Encryption");
        var keys = section.GetSection("Keys").GetChildren().ToDictionary(k => k.Key.ToLowerInvariant(), k => k.Value ?? "");
        if (keys.Count > 0) return new(keys, section["CurrentKey"]?.ToLowerInvariant() ?? "");
        // Everybody can compute this key, so it protects nothing. It only lets a developer start without any setup.
        if (environment == "Development") return new(new Dictionary<string, string> { ["development"] = Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes("no secret"))) }, "development");
        throw new InvalidOperationException("Encryption:CurrentKey and Encryption:Keys are missing (backend/README.md).");
    }
}
