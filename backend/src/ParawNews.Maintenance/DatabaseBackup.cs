using System.Globalization;
using Microsoft.Data.SqlClient;
using ParawNews.Core.Security;

namespace ParawNews.Maintenance;

/// <summary>
/// SQL Server Express can neither encrypt backups nor run them on a schedule. This does the first; the Windows Task
/// Scheduler does the second. Runs on the database server, because SQL Server writes the file itself.
/// </summary>
public sealed class DatabaseBackup(string connectionString, string key, TimeProvider clock)
{
    private const string Prefix = "parawnews-", Extension = ".bak.enc";

    /// <summary>Returns the encrypted file. Old backups are deleted only after the new one has been checked.</summary>
    public async Task<string> CreateAsync(string folder, int daysToKeep, CancellationToken ct = default)
    {
        var secret = Key();
        folder = Path.GetFullPath(folder);
        var now = clock.GetUtcNow();
        var target = Path.Combine(folder, $"{Prefix}{now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture)}{Extension}");
        var (plain, part) = (target[..^".enc".Length], target + ".part");
        try
        {
            await using (var connection = new SqlConnection(connectionString))
            {
                await connection.OpenAsync(ct);
                await RunAsync(connection, "DECLARE @name sysname = DB_NAME(); BACKUP DATABASE @name TO DISK = @file WITH CHECKSUM, FORMAT", plain, ct);
                await RunAsync(connection, "RESTORE VERIFYONLY FROM DISK = @file WITH CHECKSUM", plain, ct);
            }
            await using (var input = File.OpenRead(plain))
            await using (var output = File.Create(part))
                await BackupFile.EncryptAsync(input, output, secret, ct);
            await using (var check = File.OpenRead(part)) await BackupFile.DecryptAsync(check, Stream.Null, secret, ct);
            File.Move(part, target);
        }
        finally
        {
            File.Delete(plain);
            File.Delete(part);
        }
        foreach (var old in Directory.EnumerateFiles(folder, $"{Prefix}*{Extension}").Where(f => f != target && TakenAt(f) < now.AddDays(-daysToKeep)).ToList()) File.Delete(old);
        return target;
    }

    public async Task DecryptAsync(string file, string target, CancellationToken ct = default)
    {
        var secret = Key();
        await using var input = File.OpenRead(file);
        await using var output = new FileStream(target, FileMode.CreateNew);
        try { await BackupFile.DecryptAsync(input, output, secret, ct); }
        catch
        {
            output.Close();
            File.Delete(target);
            throw;
        }
    }

    private byte[] Key()
    {
        var secret = new byte[SecretBox.KeyBytes + 1];
        return Convert.TryFromBase64String(key, secret, out var length) && length == SecretBox.KeyBytes ? secret[..length] : throw new InvalidOperationException("Backup:Key must be 32 bytes as base64 (new-key).");
    }

    /// <summary>From the name, because copying a file changes its dates. Unknown names are never deleted.</summary>
    private static DateTimeOffset? TakenAt(string file) =>
        DateTimeOffset.TryParseExact(Path.GetFileName(file)[Prefix.Length..^Extension.Length], "yyyyMMdd-HHmmss", CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) ? at : null;

    private static async Task RunAsync(SqlConnection connection, string sql, string file, CancellationToken ct)
    {
        await using var command = new SqlCommand(sql, connection) { CommandTimeout = 0 };
        command.Parameters.AddWithValue("@file", file);
        await command.ExecuteNonQueryAsync(ct);
    }
}
