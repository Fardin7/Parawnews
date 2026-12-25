extern alias Tool;

using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;
using ParawNews.Core.Services;
using ParawNews.Core.Tests;
using ParawNews.Data;
using Tool::ParawNews.Maintenance;

namespace ParawNews.SqlServer.Tests;

/// <summary>Encryption as an attacker with the database or a backup would see it, and the way back from a backup.</summary>
public class ToolTests
{
    private const string Secret = "OMIDSECRET";
    private static readonly string BackupKey = SecretBox.NewKey();

    /// <summary>A story whose secret went everywhere it can go: story, old versions, a waiting correction.</summary>
    private static async Task<Guid> SecretStory(Newsroom room)
    {
        var id = await room.ReadyDraft(Newsroom.Reporter);
        SourceInput[] sources = [new(null, new("شهرداری")), new(null, new(Secret, Secret, Secret), $"https://{Secret}.example", true, Secret)];
        await room.Update(Newsroom.Reporter, id, new() { Sources = sources });
        await room.Move(Newsroom.Reporter, id, new(ArticleAction.Submit));
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Approve));
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Publish));
        await room.Propose(Newsroom.Editor, id, new(new("یادداشت اصلاح")) { Sources = [.. sources, new(null, new($"{Secret}2"), null, true)] });
        return id;
    }

    private static List<string> TextColumnsWith(string address, string text) =>
        [.. Server.Read(address, "SELECT QUOTENAME(TABLE_NAME), QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS WHERE DATA_TYPE LIKE '%char'")
            .Where(c => Server.Read(address, $"SELECT TOP 1 1 FROM {c.Split('|')[0]} WHERE {c.Split('|')[1]} LIKE N'%{text}%'").Count > 0)];

    [Fact]
    public async Task No_table_holds_a_readable_source_or_address()
    {
        using var room = await Newsroom.OpenAsync();
        await SecretStory(room);
        var address = room.Target.ConnectionString!;
        Assert.Empty(TextColumnsWith(address, Secret));
        Assert.Empty(TextColumnsWith(address, "@example.org"));
        Assert.Contains("[Source]|[Sealed]", TextColumnsWith(address, "v1.test.")); // the search itself works
        Assert.Contains("[ArticleVersions]|[SnapshotJson]", TextColumnsWith(address, "v1.test."));
        Assert.Contains("[CorrectionProposal]|[ContentJson]", TextColumnsWith(address, "v1.test."));
    }

    [Fact]
    public async Task After_renewal_the_old_key_is_not_needed_any_more()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await SecretStory(room);
        var story = await room.Read(id);
        var versions = (await room.Versions(id)).ToDictionary(v => v.Id, v => v.SnapshotJson.Length);
        var (first, second) = (Newsroom.Key, SecretBox.NewKey());
        SecretBox both = new(new Dictionary<string, string> { ["test"] = first, ["next"] = second }, "next"), onlyNew = new(new Dictionary<string, string> { ["next"] = second }, "next");

        async Task<int> Renew(SecretBox box) => await room.Ask<ParawNewsDbContext, int>(db => new EncryptionRenewal(db, new(box), new(box)).RunAsync());
        Assert.True(await Renew(both) > 6 + versions.Count);
        Assert.Equal(0, await Renew(both));
        Assert.Empty(TextColumnsWith(room.Target.ConnectionString!, "v1.test."));

        await room.Do<ParawNewsDbContext>(async db =>
        {
            foreach (var user in await db.Users.ToListAsync()) Assert.EndsWith("@example.org", new EmailVault(onlyNew).Read(user));
            foreach (var version in await db.ArticleVersions.ToListAsync())
                foreach (var source in ArticleSnapshot.FromJson(version.SnapshotJson).Sources.Where(s => s.IsConfidential)) Assert.NotNull(onlyNew.Open(source.Sealed!, $"source:{id:N}"));
            Assert.Contains(Secret, onlyNew.Open((await db.Set<Source>().SingleAsync(s => s.IsConfidential)).Sealed!, $"source:{id:N}"));
        });
        // Nothing but the sealed parts changed.
        Assert.Equal(versions.Keys.Order(), (await room.Versions(id)).Select(v => v.Id).Order());
        Assert.Equal((story.Revision, story.Translation(Language.Fa).BodyHtml), ((await room.Read(id)).Revision, (await room.Read(id)).Translation(Language.Fa).BodyHtml));
    }

    /// <summary>Needs a folder that this program and SQL Server both see under the same name (PARAWNEWS_TEST_BACKUPS).</summary>
    [BackupFact]
    public async Task A_backup_is_encrypted_and_can_be_restored()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await SecretStory(room);
        var folder = Directory.CreateDirectory(Path.Combine(BackupFactAttribute.Folder!, Guid.NewGuid().ToString("N")));
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(folder.FullName, (UnixFileMode)0b111_111_111);
        var restored = $"pntest_restored_{Guid.NewGuid():N}";
        try
        {
            string Old(int days) => Path.Combine(folder.FullName, $"parawnews-{DateTimeOffset.UtcNow.AddDays(-days):yyyyMMdd-HHmmss}.bak.enc");
            foreach (var name in new[] { Old(40), Old(10), Path.Combine(folder.FullName, "parawnews-keep.bak.enc") }) await File.WriteAllTextAsync(name, "");
            var backup = new DatabaseBackup(room.Target.ConnectionString!, BackupKey, TimeProvider.System);
            var file = await backup.CreateAsync(folder.FullName, daysToKeep: 30);

            Assert.Equal(3, Directory.GetFiles(folder.FullName).Length); // the readable file and the 40 days old one are gone
            Assert.False(Contains(await File.ReadAllBytesAsync(file), "Headline fa"));

            var plain = Path.Combine(folder.FullName, "restore.bak");
            await Assert.ThrowsAnyAsync<CryptographicException>(() => new DatabaseBackup("", SecretBox.NewKey(), TimeProvider.System).DecryptAsync(file, plain));
            Assert.False(File.Exists(plain));
            await backup.DecryptAsync(file, plain);
            var bytes = await File.ReadAllBytesAsync(plain);
            Assert.True(Contains(bytes, "Headline fa")); // the story is readable for whoever has this file, so it must not lie around ...
            Assert.False(Contains(bytes, Secret)); // ... but its source is not
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(plain, (UnixFileMode)0b110_100_100);

            var moves = Server.Read(Server.To("master"), $"RESTORE FILELISTONLY FROM DISK = '{plain}'").Select(r => r.Split('|')).Select(r => $"MOVE '{r[0]}' TO '{r[1].Replace(Path.GetFileNameWithoutExtension(r[1]), $"{restored}{r[2]}")}'");
            Server.Run(Server.To("master"), $"RESTORE DATABASE [{restored}] FROM DISK = '{plain}' WITH {string.Join(", ", moves)}");
            await using var db = new ParawNewsDbContext(new DbContextOptionsBuilder<ParawNewsDbContext>().UseSqlServer(Server.To(restored)).Options);
            Assert.Equal((await room.Versions(id)).Count, await db.ArticleVersions.CountAsync());
            Assert.Equal((await room.Audit()).Count, await db.AuditLog.CountAsync());
            var source = await db.Set<Source>().SingleAsync(s => s.IsConfidential);
            Assert.Contains(Secret, Newsroom.Box.Open(source.Sealed!, $"source:{id:N}"));
        }
        finally
        {
            Server.Run(Server.To("master"), $"IF DB_ID('{restored}') IS NOT NULL BEGIN ALTER DATABASE [{restored}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{restored}] END");
            folder.Delete(recursive: true);
        }
    }

    private static bool Contains(byte[] bytes, string text) =>
        bytes.AsSpan().IndexOf(System.Text.Encoding.Unicode.GetBytes(text)) >= 0 || bytes.AsSpan().IndexOf(System.Text.Encoding.UTF8.GetBytes(text)) >= 0;

    // ---- no server needed

    [Xunit.Theory]
    [InlineData(0)]
    [InlineData(1000)]
    [InlineData(1 << 20)]
    [InlineData((3 << 20) + 7)]
    public async Task A_damaged_backup_file_does_not_open(int size)
    {
        var (data, key) = (RandomNumberGenerator.GetBytes(size), RandomNumberGenerator.GetBytes(32));
        var file = new MemoryStream();
        await BackupFile.EncryptAsync(new MemoryStream(data), file, key);
        var bytes = file.ToArray();
        async Task<byte[]> Open(byte[] content) { var plain = new MemoryStream(); await BackupFile.DecryptAsync(new MemoryStream(content), plain, key); return plain.ToArray(); }

        Assert.Equal(data, await Open(bytes));
        const int head = 41, block = (1 << 20) + 16;
        List<byte[]> damaged = [bytes[..^1], bytes[..head], [.. bytes, 0], [.. bytes[..^1], (byte)(bytes[^1] ^ 1)], [.. bytes[..20], (byte)(bytes[20] ^ 1), .. bytes[21..]]];
        if (size > 2 << 20) damaged.AddRange([bytes[..(head + block)], [.. bytes[..head], .. bytes[(head + block)..(head + 2 * block)], .. bytes[head..(head + block)], .. bytes[(head + 2 * block)..]]]);
        foreach (var content in damaged) await Assert.ThrowsAnyAsync<CryptographicException>(() => Open(content));
    }
}

[AttributeUsage(AttributeTargets.Method)]
internal sealed class BackupFactAttribute : Xunit.FactAttribute
{
    public static readonly string? Folder = Environment.GetEnvironmentVariable("PARAWNEWS_TEST_BACKUPS");
    public BackupFactAttribute() => Skip = Server.WhyNot ?? (Folder is null ? "Set PARAWNEWS_TEST_BACKUPS to a folder that SQL Server can write to (backend/README.md)." : null);
}
