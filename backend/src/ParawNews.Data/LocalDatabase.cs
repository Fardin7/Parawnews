using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace ParawNews.Data;

/// <summary>The SQLite file both APIs share on a developer's computer (setting Database:File). Production gets SQL Server.</summary>
public static class LocalDatabase
{
    /// <summary>Null = no file, data stays in memory. Refused outside Development: the file is not encrypted.</summary>
    public static string? File(IConfiguration configuration, string contentRoot, string environment)
    {
        if (configuration["Database:File"] is not { Length: > 0 } file) return null;
        if (environment != "Development") throw new InvalidOperationException("Database:File is only for local development.");
        return Path.GetFullPath(file, contentRoot);
    }

    /// <summary>Creates the file and its tables when they are missing. It does not change old tables: after an update of the model, delete the file.</summary>
    public static async Task CreateAsync(IServiceProvider services)
    {
        var database = services.GetRequiredService<ParawNewsDbContext>().Database;
        if (!database.IsSqlite()) return;
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(database.GetDbConnection().DataSource))!);
        await database.EnsureCreatedAsync();
    }
}
