extern alias AdminApi;
extern alias PublicApi;

using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Services;
using ParawNews.Data;

namespace ParawNews.Data.Tests;

public class HostTests
{
    [Fact]
    public async Task Both_hosts_start_with_seed_data_and_answer_health()
    {
        await using var admin = new WebApplicationFactory<AdminApi::Program>();
        await using var pub = new WebApplicationFactory<PublicApi::Program>();
        Assert.Equal(HttpStatusCode.OK, (await admin.CreateClient().GetAsync("/health")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await pub.CreateClient().GetAsync("/health")).StatusCode);
        using var scope = admin.Services.CreateScope();
        Assert.Equal(6, scope.ServiceProvider.GetRequiredService<ParawNewsDbContext>().Places.Count());
    }

    /// <summary>A test once emptied a table of a developer's real database, because the host found its address in the user secrets.</summary>
    [Fact]
    public async Task Tests_never_use_the_database_of_the_developer()
    {
        await using var admin = new WebApplicationFactory<AdminApi::Program>();
        await using var pub = new WebApplicationFactory<PublicApi::Program>();
        foreach (var services in new[] { admin.Services, pub.Services })
        {
            Assert.Equal("", services.GetRequiredService<IConfiguration>().GetConnectionString(DatabaseTarget.ConnectionName));
            using var scope = services.CreateScope();
            Assert.EndsWith("InMemory", scope.ServiceProvider.GetRequiredService<ParawNewsDbContext>().Database.ProviderName);
        }
    }

    /// <summary>Deny by default: an endpoint somebody adds without thinking about access is closed.</summary>
    [Fact]
    public async Task An_admin_endpoint_without_a_rule_is_closed()
    {
        await using var admin = new WebApplicationFactory<AdminApi::Program>().WithWebHostBuilder(b => b.ConfigureServices(s => s.AddSingleton<IStartupFilter, ForgottenEndpoint>()));
        Assert.Equal(HttpStatusCode.Unauthorized, (await admin.CreateClient().GetAsync("/forgotten")).StatusCode);
    }

    [Fact]
    public async Task The_admin_host_can_build_every_service()
    {
        await using var admin = new WebApplicationFactory<AdminApi::Program>();
        using var scope = admin.Services.CreateScope();
        foreach (var type in typeof(ArticleService).Assembly.GetTypes().Where(t => t is { IsClass: true, IsAbstract: false, Namespace: "ParawNews.Core.Services" } && t.Name.EndsWith("Service")))
            Assert.NotNull(scope.ServiceProvider.GetService(type));
    }

    private sealed class ForgottenEndpoint : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            next(app);
            app.UseRouting();
            app.UseAuthorization();
            app.UseEndpoints(e => e.MapGet("/forgotten", () => Results.Ok("secret")));
        };
    }
}
