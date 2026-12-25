using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Services;

namespace ParawNews.Core;

public static class CoreServiceCollectionExtensions
{
    /// <summary>The write side. Only the Admin API registers it, together with the <see cref="Security.SecretBox"/> that holds the encryption keys.</summary>
    public static IServiceCollection AddParawNewsEditorialServices(this IServiceCollection services)
    {
        services.TryAddSingleton(TimeProvider.System);
        services.TryAddSingleton<IRichTextSanitizer, MissingSanitizer>();
        services.TryAddSingleton(new ConnectedFeatures(new HashSet<string>())); // a host says what it has connected
        return services
            .AddSingleton<AuditClock>().AddScoped<AuditWriter>().AddScoped<AuditService>().AddScoped<AccessService>()
            .AddScoped<AccountService>().AddScoped<AccountSetup>().AddScoped<RoleService>()
            .AddScoped<SectionService>().AddScoped<ContentTypeService>().AddScoped<PlaceService>()
            .AddScoped<ArticleHistory>().AddScoped<ArticleService>().AddScoped<WorkflowService>().AddScoped<CorrectionService>().AddScoped<VersionService>().AddScoped<MediaService>()
            .AddSingleton<SourceVault>().AddSingleton<EmailVault>().AddScoped<ConfidentialSourceService>()
            .AddScoped<SessionService>().AddScoped<StoryCountService>().AddScoped<FeatureFlagService>();
    }

    /// <summary>Fails closed: without a real sanitiser, story text cannot be saved unsanitised by mistake.</summary>
    private sealed class MissingSanitizer : IRichTextSanitizer
    {
        public string Sanitize(string html) => throw new InvalidOperationException("No rich text sanitiser is registered.");
    }
}
