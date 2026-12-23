using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ParawNews.Core.Abstractions;
using ParawNews.Data.Repositories;
using ParawNews.Data.Seed;

namespace ParawNews.Data;

public static class DataServiceCollectionExtensions
{
    /// <summary>
    /// The one place that names a database engine. Later: options.UseSqlServer(connectionString) and migrations.
    /// In-memory data belongs to one process and is lost when it stops.
    /// </summary>
    public static IServiceCollection AddParawNewsDatabase(this IServiceCollection services, string inMemoryName = "parawnews")
    {
        services.AddDbContext<ParawNewsDbContext>(o => o.UseInMemoryDatabase(inMemoryName));
        return services.AddScoped<DatabaseSeeder>();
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
