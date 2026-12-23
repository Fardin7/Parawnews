extern alias AdminApi;
extern alias PublicApi;

using System.Net;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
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
        using var scope = pub.Services.CreateScope();
        Assert.Equal(6, scope.ServiceProvider.GetRequiredService<ParawNewsDbContext>().Places.Count());
    }

    /// <summary>Deny by default: an endpoint somebody adds without thinking about access is closed.</summary>
    [Fact]
    public async Task An_admin_endpoint_without_a_rule_is_closed()
    {
        await using var admin = new WebApplicationFactory<AdminApi::Program>().WithWebHostBuilder(b => b.ConfigureServices(s => s.AddSingleton<IStartupFilter, ForgottenEndpoint>()));
        Assert.Equal(HttpStatusCode.Unauthorized, (await admin.CreateClient().GetAsync("/forgotten")).StatusCode);
    }

    [Fact]
    public async Task Only_health_is_anonymous_in_the_admin_api()
    {
        await using var admin = new WebApplicationFactory<AdminApi::Program>();
        _ = admin.CreateClient();
        var open = admin.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>().Where(e => e.Metadata.GetMetadata<IAllowAnonymous>() is not null);
        Assert.Equal(["/health"], open.Select(e => e.RoutePattern.RawText));
    }

    [Fact]
    public async Task The_public_host_has_nothing_that_can_write_or_reveal_drafts()
    {
        await using var pub = new WebApplicationFactory<PublicApi::Program>();
        using var scope = pub.Services.CreateScope();
        foreach (var type in new[] { typeof(ArticleService), typeof(WorkflowService), typeof(AccountService), typeof(IArticleRepository), typeof(IUserRepository), typeof(IAuditLog), typeof(IUnitOfWork) })
            Assert.Null(scope.ServiceProvider.GetService(type));
    }

    [Fact]
    public async Task The_admin_host_can_build_every_service()
    {
        await using var admin = new WebApplicationFactory<AdminApi::Program>();
        using var scope = admin.Services.CreateScope();
        foreach (var type in typeof(ArticleService).Assembly.GetTypes().Where(t => t is { IsClass: true, IsAbstract: false, Namespace: "ParawNews.Core.Services" } && t.Name.EndsWith("Service")))
            Assert.NotNull(scope.ServiceProvider.GetService(type));
    }

    /// <summary>Until the real sanitiser is connected, story text is refused rather than stored as it came.</summary>
    [Fact]
    public async Task Without_a_sanitiser_no_text_is_accepted()
    {
        await using var admin = new WebApplicationFactory<AdminApi::Program>();
        Assert.Throws<InvalidOperationException>(() => admin.Services.GetRequiredService<IRichTextSanitizer>().Sanitize("<p>a</p>"));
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
