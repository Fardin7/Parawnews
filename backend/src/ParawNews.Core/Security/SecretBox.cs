using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace ParawNews.Core.Security;

/// <summary>
/// Encrypts single values with AES-256-GCM before they reach the database. A sealed value names its key, so a new key
/// can be used while old values stay readable. It is also bound to its purpose (whose email, which story's source): a
/// value copied to another row cannot be opened there. Without the key nobody can read the values again, us included.
/// </summary>
public sealed class SecretBox
{
    public const int KeyBytes = 32;
    private const string Version = "v1";
    private const int NonceBytes = 12, TagBytes = 16;

    private readonly Dictionary<string, (byte[] Encrypt, byte[] Fingerprint)> _keys;
    private readonly string _current;

    /// <param name="keys">Key id -> 32 random bytes as base64 (<see cref="NewKey"/>). Never in the repository.</param>
    /// <param name="current">The key for everything that is written from now on.</param>
    public SecretBox(IReadOnlyDictionary<string, string> keys, string current)
    {
        if (!keys.ContainsKey(current)) throw new ArgumentException("The current encryption key is not in the list of keys.");
        _keys = keys.ToDictionary(k => IsKeyId(k.Key) ? k.Key : throw new ArgumentException("A key id has 1 to 20 lowercase letters, digits or hyphens."), k => Derive(k.Value));
        _current = current;
    }

    public static string NewKey() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(KeyBytes));

    public string Seal(string text, string purpose)
    {
        var plain = Encoding.UTF8.GetBytes(text);
        var sealed_ = new byte[NonceBytes + plain.Length + TagBytes];
        RandomNumberGenerator.Fill(sealed_.AsSpan(0, NonceBytes));
        using var aes = new AesGcm(_keys[_current].Encrypt, TagBytes);
        aes.Encrypt(sealed_.AsSpan(0, NonceBytes), plain, sealed_.AsSpan(NonceBytes, plain.Length), sealed_.AsSpan(NonceBytes + plain.Length), Bind(_current, purpose));
        return $"{Version}.{_current}.{Base64Url.EncodeToString(sealed_)}";
    }

    /// <summary>Throws when the key is missing, the value was changed, or it belongs to another purpose.</summary>
    public string Open(string value, string purpose)
    {
        var parts = value.Split('.');
        if (parts.Length != 3 || parts[0] != Version) throw new CryptographicException("Not a sealed value.");
        if (!_keys.TryGetValue(parts[1], out var key)) throw new CryptographicException($"The encryption key '{parts[1]}' is not configured.");
        var bytes = Base64Url.DecodeFromChars(parts[2]);
        if (bytes.Length < NonceBytes + TagBytes) throw new CryptographicException("Not a sealed value.");
        var plain = new byte[bytes.Length - NonceBytes - TagBytes];
        using var aes = new AesGcm(key.Encrypt, TagBytes);
        aes.Decrypt(bytes.AsSpan(0, NonceBytes), bytes.AsSpan(NonceBytes, plain.Length), bytes.AsSpan(NonceBytes + plain.Length), plain, Bind(parts[1], purpose));
        return Encoding.UTF8.GetString(plain);
    }

    public bool IsCurrent(string value) => value.StartsWith($"{Version}.{_current}.", StringComparison.Ordinal);

    /// <summary>Finds a value without storing it: equal texts give equal fingerprints, and only a holder of the key can compute one.</summary>
    public string Fingerprint(string text) => Fingerprint(_current, text);

    /// <summary>With every known key, for values written before a key was replaced.</summary>
    public IReadOnlyList<string> Fingerprints(string text) => [.. _keys.Keys.Select(k => Fingerprint(k, text))];

    private string Fingerprint(string key, string text) => Convert.ToHexStringLower(HMACSHA256.HashData(_keys[key].Fingerprint, Encoding.UTF8.GetBytes(text)));

    private static byte[] Bind(string key, string purpose) => Encoding.UTF8.GetBytes($"{Version}.{key}.{purpose}");
    private static bool IsKeyId(string id) => id.Length is >= 1 and <= 20 && id.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '-');

    /// <summary>Two independent keys from one secret, so that a fingerprint says nothing about the encryption key.</summary>
    private static (byte[], byte[]) Derive(string base64)
    {
        var secret = new byte[KeyBytes + 1];
        if (!Convert.TryFromBase64String(base64, secret, out var length) || length != KeyBytes) throw new ArgumentException("An encryption key must be 32 bytes as base64.");
        byte[] For(string use) => HKDF.DeriveKey(HashAlgorithmName.SHA256, secret.AsSpan(0, KeyBytes).ToArray(), KeyBytes, info: Encoding.UTF8.GetBytes($"parawnews/{use}"));
        return (For("encrypt"), For("fingerprint"));
    }
}
