using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Publishing;
using ParawNews.Data.Repositories;
using ParawNews.Data.Seed;

namespace ParawNews.Data;

public static class DataServiceCollectionExtensions
{
    /// <summary>
    /// The one place that names a database engine. Later: options.UseSqlServer(connectionString) and migrations.
    /// Without a file the data belongs to one process and is lost when it stops. A SQLite file lets the Admin API and the
    /// Public API see the same stories on a developer's computer; it is not encrypted, so it never holds real stories.
    /// </summary>
    public static IServiceCollection AddParawNewsDatabase(this IServiceCollection services, string? file = null)
    {
        services.AddDbContext<ParawNewsDbContext>(o => _ = file is null ? o.UseInMemoryDatabase("parawnews") : o.UseSqlite(new SqliteConnectionStringBuilder { DataSource = file }.ToString()));
        return services.AddScoped<DatabaseSeeder>();
    }

    /// <summary>
    /// Everything the Public API gets: one reader. The context refuses to save, and a file is opened read-only, so not
    /// even a mistake in this process can change a story. It creates and fills no database; the Admin API does.
    /// </summary>
    public static IServiceCollection AddParawNewsPublishedContent(this IServiceCollection services, string? file = null) => services
        .AddDbContext<ParawNewsDbContext>(o => _ = (file is null
            ? o.UseInMemoryDatabase("parawnews")
            : o.UseSqlite(new SqliteConnectionStringBuilder { DataSource = file, Mode = SqliteOpenMode.ReadOnly }.ToString())).AddInterceptors(new RefuseToSave()))
        .AddScoped<IPublishedContent, PublishedContent>();

    private sealed class RefuseToSave : SaveChangesInterceptor
    {
        private static InvalidOperationException Refused() => new("The Public API never writes.");
        public override InterceptionResult<int> SavingChanges(DbContextEventData data, InterceptionResult<int> result) => throw Refused();
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData data, InterceptionResult<int> result, CancellationToken ct = default) => throw Refused();
    }

    /// <summary>Repositories that can write. Only the Admin API registers them.</summary>
    public static IServiceCollection AddParawNewsRepositories(this IServiceCollection services) => services
        .AddScoped<IUnitOfWork>(p => p.GetRequiredService<ParawNewsDbContext>())
        .AddScoped<IUserRepository, UserRepository>()
        .AddScoped<IRoleRepository, RoleRepository>()
        .AddScoped(typeof(ITermRepository<>), typeof(TermRepository<>))
        .AddScoped<IArticleRepository, ArticleRepository>()
        .AddScoped<IArticleVersionRepository, ArticleVersionRepository>()
        .AddScoped<IMediaRepository, MediaRepository>()
        .AddScoped<IFeatureFlagRepository, FeatureFlagRepository>()
        .AddScoped<IAuditLog, AuditLogRepository>();
}
