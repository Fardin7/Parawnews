using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;

namespace ParawNews.Maintenance;

/// <summary>
/// An encrypted file of any size: AES-256-GCM in blocks. Every file has its own key, derived from the backup key and a
/// random salt. A changed, missing, moved or cut-off block is noticed, so a file either opens completely or not at all.
/// </summary>
public static class BackupFile
{
    private static readonly byte[] Magic = Encoding.ASCII.GetBytes("PNBACKUP1");
    private const int SaltBytes = 32, TagBytes = 16, BlockBytes = 1 << 20;

    public static async Task EncryptAsync(Stream input, Stream output, byte[] key, CancellationToken ct = default)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        await output.WriteAsync(Magic, ct);
        await output.WriteAsync(salt, ct);
        using var aes = Cipher(key, salt);
        var (block, next, sealed_) = (new byte[BlockBytes], new byte[BlockBytes], new byte[BlockBytes + TagBytes]);
        var length = await input.ReadAtLeastAsync(block, BlockBytes, throwOnEndOfStream: false, ct);
        for (ulong number = 0; ; number++)
        {
            var following = length < BlockBytes ? 0 : await input.ReadAtLeastAsync(next, BlockBytes, throwOnEndOfStream: false, ct);
            aes.Encrypt(Nonce(number, isLast: following == 0), block.AsSpan(0, length), sealed_.AsSpan(0, length), sealed_.AsSpan(length, TagBytes));
            await output.WriteAsync(sealed_.AsMemory(0, length + TagBytes), ct);
            if (following == 0) return;
            (block, next, length) = (next, block, following);
        }
    }

    public static async Task DecryptAsync(Stream input, Stream output, byte[] key, CancellationToken ct = default)
    {
        var head = new byte[Magic.Length + SaltBytes];
        if (await input.ReadAtLeastAsync(head, head.Length, throwOnEndOfStream: false, ct) < head.Length || !head.AsSpan(0, Magic.Length).SequenceEqual(Magic))
            throw new CryptographicException("Not an encrypted backup.");
        using var aes = Cipher(key, head[Magic.Length..]);
        var (block, next, plain) = (new byte[BlockBytes + TagBytes], new byte[BlockBytes + TagBytes], new byte[BlockBytes]);
        var length = await input.ReadAtLeastAsync(block, block.Length, throwOnEndOfStream: false, ct);
        for (ulong number = 0; ; number++)
        {
            if (length < TagBytes) throw new CryptographicException("The backup is not complete.");
            var following = length < block.Length ? 0 : await input.ReadAtLeastAsync(next, next.Length, throwOnEndOfStream: false, ct);
            var size = length - TagBytes;
            aes.Decrypt(Nonce(number, isLast: following == 0), block.AsSpan(0, size), block.AsSpan(size, TagBytes), plain.AsSpan(0, size));
            await output.WriteAsync(plain.AsMemory(0, size), ct);
            if (following == 0) return;
            (block, next, length) = (next, block, following);
        }
    }

    private static AesGcm Cipher(byte[] key, byte[] salt) => new(HKDF.DeriveKey(HashAlgorithmName.SHA256, key, 32, salt, Encoding.UTF8.GetBytes("parawnews/backup")), TagBytes);

    /// <summary>The number keeps the order, the last byte marks the end.</summary>
    private static byte[] Nonce(ulong number, bool isLast)
    {
        var nonce = new byte[12];
        BinaryPrimitives.WriteUInt64BigEndian(nonce, number);
        nonce[11] = isLast ? (byte)1 : (byte)0;
        return nonce;
    }
}
