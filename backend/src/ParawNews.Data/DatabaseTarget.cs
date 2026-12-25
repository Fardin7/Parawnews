using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace ParawNews.Data;

/// <summary>
/// Which database a host uses. ConnectionStrings:ParawNews = SQL Server, everywhere outside development. Database:File =
/// one SQLite file both APIs share on a developer's computer. Neither = memory, lost at the end.
/// </summary>
public sealed record DatabaseTarget
{
    public const string ConnectionName = "ParawNews";

    public string? ConnectionString { get; private init; }
    public string? File { get; private init; }

    public static readonly DatabaseTarget InMemory = new();
    public static DatabaseTarget SqlServer(string connectionString) => new() { ConnectionString = connectionString };
    public static DatabaseTarget SqliteFile(string path) => new() { File = path };

    /// <summary>Outside Development a forgotten setting stops the start, so nobody writes stories into memory. A SQLite file is not backed up or protected, so it is refused there.</summary>
    public static DatabaseTarget Of(IConfiguration configuration, string contentRoot, string environment)
    {
        if (configuration.GetConnectionString(ConnectionName) is { Length: > 0 } connection) return SqlServer(connection);
        var file = configuration["Database:File"] is { Length: > 0 } name ? name : null;
        if (environment == "Development") return file is null ? InMemory : SqliteFile(Path.GetFullPath(file, contentRoot));
        if (file is not null) throw new InvalidOperationException("Database:File is only for local development.");
        if (configuration["Database:InMemory"] == "true") return InMemory; // tests of the production settings
        throw new InvalidOperationException($"ConnectionStrings:{ConnectionName} is missing.");
    }

    internal void Configure(DbContextOptionsBuilder options, bool readOnly = false)
    {
        if (ConnectionString is not null) options.UseSqlServer(ConnectionString);
        else if (File is not null) options.UseSqlite(new SqliteConnectionStringBuilder { DataSource = File, Mode = readOnly ? SqliteOpenMode.ReadOnly : SqliteOpenMode.ReadWriteCreate }.ToString());
        else options.UseInMemoryDatabase("parawnews");
    }
}

public static class DatabaseStart
{
    /// <summary>Says at the start where stories are stored: without the setting, a developer's API works but forgets everything. Never the address, it can hold a password.</summary>
    public static void AnnounceDatabase(this ILogger logger, DatabaseTarget target)
    {
        if (target.ConnectionString is not null) logger.LogInformation("Stories are stored in SQL Server.");
        else if (target.File is not null) logger.LogInformation("Stories are stored in the local SQLite file {File}, not in SQL Server.", target.File);
        else logger.LogWarning("NOT CONNECTED TO SQL SERVER: everything is kept in memory and is LOST when this window closes. ConnectionStrings:ParawNews is not set, see backend/docs/LOCAL-SETUP.md.");
    }

    /// <summary>
    /// Creates the tables of a local SQLite file. On SQL Server it changes nothing and only checks: the APIs run with
    /// accounts that may not change tables, and a migration is applied by a person after a backup (backend/database/README.md).
    /// </summary>
    public static async Task PrepareAsync(IServiceProvider services, CancellationToken ct = default)
    {
        var database = services.GetRequiredService<ParawNewsDbContext>().Database;
        if (database.IsSqlite())
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(database.GetDbConnection().DataSource))!);
            await database.EnsureCreatedAsync(ct); // does not change old tables: after an update of the model, delete the file
        }
        if (database.IsSqlServer() && (await database.GetPendingMigrationsAsync(ct)).ToList() is { Count: > 0 } missing)
            throw new InvalidOperationException($"The database does not have these migrations yet: {string.Join(", ", missing)}. See backend/database/README.md.");
    }
}

/// <summary>Only for the "dotnet ef" tool, which writes migrations. It never connects to this address.</summary>
internal sealed class DesignTimeFactory : IDesignTimeDbContextFactory<ParawNewsDbContext>
{
    public ParawNewsDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<ParawNewsDbContext>().UseSqlServer("Server=design-time-only").Options);
}
