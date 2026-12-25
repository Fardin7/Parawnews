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
    public static IServiceCollection AddParawNewsDatabase(this IServiceCollection services, DatabaseTarget target) => services
        .AddDbContext<ParawNewsDbContext>(o => target.Configure(o)).AddScoped<DatabaseSeeder>();

    /// <summary>
    /// Everything the Public API gets: one reader. The context refuses to save, a file is opened read-only and the SQL Server
    /// account may only read public fields (backend/database), so not even a mistake in this process can change a story.
    /// </summary>
    public static IServiceCollection AddParawNewsPublishedContent(this IServiceCollection services, DatabaseTarget target) => services
        .AddDbContext<ParawNewsDbContext>(o => { target.Configure(o, readOnly: true); o.AddInterceptors(new RefuseToSave()); })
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
