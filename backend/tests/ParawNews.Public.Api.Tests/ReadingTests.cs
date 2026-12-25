using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ParawNews.ContractTesting;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Services;
using ParawNews.Data;
using ParawNews.Data.Seed;

namespace ParawNews.Public.Api.Tests;

public class ReadingTests
{
    // ---- read-only

    [Fact]
    public async Task There_are_exactly_the_addresses_of_the_contract_and_they_only_read()
    {
        await using var site = await Site.OpenAsync();
        var endpoints = site.Host.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>().Where(e => !e.RoutePattern.RawText!.StartsWith("/health")).ToList();
        Assert.Equal(OpenApiContract.PublicOperations.Select(o => o.Id).Order(), endpoints.Select(e => e.Metadata.GetMetadata<IEndpointNameMetadata>()!.EndpointName).Order());
        Assert.All(endpoints, e => Assert.Equal(["GET"], e.Metadata.GetRequiredMetadata<HttpMethodMetadata>().HttpMethods));
        foreach (var path in new[] { "/articles", "/articles/x", "/breaking", "/sections", "/places" })
            foreach (var method in new[] { "POST", "PUT", "PATCH", "DELETE" })
                Assert.Equal(HttpStatusCode.MethodNotAllowed, (await site.SendAsync(method, path + "?lang=fa")).StatusCode);
        foreach (var path in new[] { "/users", "/audit-log", "/media", "/../articles" }) Assert.Equal(HttpStatusCode.NotFound, (await site.SendAsync("GET", path)).StatusCode);
    }

    [Fact]
    public async Task Nothing_in_this_process_can_write()
    {
        await using var site = await Site.OpenAsync();
        using var scope = site.Host.Services.CreateScope();
        var services = typeof(ArticleService).Assembly.GetTypes().Where(t => t is { IsClass: true, IsAbstract: false, Namespace: "ParawNews.Core.Services" } && t.Name.EndsWith("Service"));
        foreach (var type in services.Concat([typeof(IArticleRepository), typeof(IArticleVersionRepository), typeof(IUserRepository), typeof(IRoleRepository), typeof(IMediaRepository), typeof(IAuditLog), typeof(IUnitOfWork), typeof(DatabaseSeeder)]))
            Assert.Null(scope.ServiceProvider.GetService(type));

        var db = scope.ServiceProvider.GetRequiredService<ParawNewsDbContext>();
        db.Sections.First().Name = new("x");
        await Assert.ThrowsAsync<InvalidOperationException>(() => db.SaveChangesAsync());
        Assert.Throws<InvalidOperationException>(() => db.SaveChanges());
        Assert.Contains("readonly", (await Assert.ThrowsAnyAsync<Exception>(() => db.Database.ExecuteSqlRawAsync("DELETE FROM FeatureFlags"))).Message);
        Assert.DoesNotContain(typeof(Program).Assembly.GetReferencedAssemblies(), a => a.Name!.Contains("Admin"));
    }

    [Fact]
    public async Task The_local_file_is_refused_outside_development()
    {
        await using var host = new WebApplicationFactory<Program>().WithWebHostBuilder(b => b.UseEnvironment("Production").UseSetting("Database:File", "x.db"));
        Assert.Contains("only for local development", Assert.ThrowsAny<Exception>(() => host.CreateClient()).ToString());
    }

    // ---- lists

    private static Article Story(string slug, int day, string section, string? place = null, string? second = null) => new()
    {
        Id = Guid.NewGuid(), Slug = slug, TypeId = "news", PlaceId = place, AuthorId = Newsroom.Reporter, CreatedById = Newsroom.Reporter, Status = ArticleStatus.Published,
        PublishedAt = Newsroom.Start.AddDays(day), PublishedLanguages = [Language.Fa],
        Sections = second is null ? [new() { SectionId = section }] : [new() { SectionId = section }, new() { SectionId = second, Position = 1 }],
        Translations = [new() { Language = Language.Fa, Status = TranslationStatus.Approved, Headline = slug }],
    };

    [Fact]
    public async Task Lists_are_paged_newest_first_and_a_category_includes_its_subcategories()
    {
        await using var site = await Site.OpenAsync();
        await site.Room.Do<ParawNewsDbContext>(async db =>
        {
            db.Sections.AddRange(
                new Section { Id = "iran", Slug = "iran", Name = new("ایران", "Iran", "Iran"), ParentId = "politics", Order = 1 },
                new Section { Id = "west", Slug = "west", Name = new("غرب", "West", "West"), ParentId = "iran", Order = 1 },
                new Section { Id = "old", Slug = "old", Name = new("قدیمی", "Old", "Alt"), IsActive = false, Order = 99 },
                new Section { Id = "below-old", Slug = "below-old", Name = new("زیر", "Below", "Unter"), ParentId = "old", Order = 1 });
            db.Articles.AddRange(Story("a", 1, "politics", "tehran"), Story("b", 2, "west", "tehran"), Story("c", 3, "tech", "berlin", second: "iran"), Story("d", 4, "below-old"), Story("e", 5, "tech", "tehran"), Story("f", 6, "tech", "tehran"));
            await db.SaveChangesAsync();
        });
        Assert.Equal(["f", "e", "d", "c", "b", "a"], await site.SlugsAsync("lang=fa"));
        Assert.Equal(["c", "b", "a"], await site.SlugsAsync("lang=fa&section=politics"));
        Assert.Equal(["b"], await site.SlugsAsync("lang=fa&section=west"));
        Assert.Equal(["f", "e", "b", "a"], await site.SlugsAsync("lang=fa&place=tehran"));
        Assert.Empty(await site.SlugsAsync("lang=fa&section=nonsense"));
        Assert.Empty(await site.SlugsAsync("lang=en"));

        var page = await site.OkAsync("/articles?lang=fa&page=2&pageSize=4");
        Assert.Equal((2, 4, 6, "b"), ((int)page["page"]!, (int)page["pageSize"]!, (int)page["total"]!, (string)page["items"]![0]!["slug"]!));
        Assert.False(page["items"]![0]!.AsObject().ContainsKey("bodyHtml"));
        // The main category, also when it left the menu.
        Assert.Equal("politics", (string)(await site.OkAsync("/articles/b?lang=fa"))["section"]!["id"]!);
        Assert.Equal("قدیمی", (string)(await site.OkAsync("/articles/d?lang=fa"))["section"]!["name"]!);
        var menu = (await site.OkAsync("/sections?lang=fa")).AsArray();
        Assert.Equal((6, "west"), (menu.Count, (string)menu.Single(s => (string)s!["id"]! == "politics")!["children"]![0]!["children"]![0]!["id"]!));
        var tehran = (await site.OkAsync("/places?lang=fa")).AsArray().Single(p => (string)p!["id"]! == "tehran")!;
        Assert.Equal(4, (int)tehran["storyCount"]!);
        Assert.Equal(["f", "e", "b"], tehran["latest"]!.AsArray().Select(h => (string)h!["slug"]!));
    }

    [Fact]
    public async Task A_story_has_its_author_image_and_open_sources()
    {
        await using var site = await Site.OpenAsync();
        var slug = (await site.Room.Read(await site.Room.Published(Newsroom.Reporter))).Slug;
        var story = await site.OkAsync($"/articles/{slug}?lang=fa");
        Assert.Equal((3, "<p>Body fa</p>", "/media/1.jpg", "https://example.org/a"),
            (story["keyPoints"]!.AsArray().Count, (string)story["bodyHtml"]!, (string)story["leadImage"]!["url"]!, (string)story["sources"]!.AsArray().Single()!["url"]!));
        Assert.Equal((await site.Room.ReadUser(Newsroom.Reporter)).DisplayName.Fa, (string)story["byline"]!);
    }

    [Theory]
    [InlineData("/articles", "lang")]
    [InlineData("/articles?lang=xx", "lang")]
    [InlineData("/articles?lang=fa&page=0", "page")]
    [InlineData("/articles?lang=fa&page=x", "page")]
    [InlineData("/articles?lang=fa&pageSize=51", "pageSize")]
    [InlineData("/articles/x", "lang")]
    [InlineData("/breaking", "lang")]
    [InlineData("/sections?lang=FA", "lang")]
    [InlineData("/places", "lang")]
    public async Task Wrong_input_is_a_clear_refusal(string path, string field)
    {
        await using var site = await Site.OpenAsync();
        var (status, body) = await site.GetAsync(path);
        Assert.Equal((HttpStatusCode.BadRequest, "validation"), (status, (string)body!["code"]!));
        Assert.True(body["errors"]!.AsObject().ContainsKey(field));
    }

    [Fact]
    public async Task Without_a_confirmed_item_there_is_no_ticker()
    {
        await using var site = await Site.OpenAsync();
        var id = await site.Room.Published(Newsroom.Reporter);
        await site.Room.Do<ParawNewsDbContext>(async db =>
        {
            var story = await db.Articles.SingleAsync(a => a.Id == id);
            (story.IsBreaking, story.Breaking.TickerLabel) = (true, new("خبر"));
            await db.SaveChangesAsync();
        });
        Assert.Equal(HttpStatusCode.NoContent, (await site.GetAsync("/breaking?lang=fa")).Status);
    }

    // ---- hardening

    [Fact]
    public async Task Answers_carry_the_security_headers_and_open_the_api_to_no_other_site()
    {
        await using var site = await Site.OpenAsync(cacheSeconds: 60);
        for (var i = 0; i < 2; i++) // the second answer comes from the cache
        {
            var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/public/sections?lang=fa") { Headers = { { "Origin", "https://elsewhere.example" } } };
            var headers = (await site.Host.CreateClient().SendAsync(request)).Headers;
            Assert.Equal(("nosniff", "no-cache"), (headers.GetValues("X-Content-Type-Options").Single(), headers.CacheControl!.ToString()));
            Assert.False(headers.Contains("Access-Control-Allow-Origin") || headers.Contains("Set-Cookie") || headers.Contains("Server"));
        }
    }

    [Fact]
    public async Task Too_many_requests_from_one_address_are_slowed_down()
    {
        await using var site = await Site.OpenAsync(requestsPerMinute: 3);
        for (var i = 0; i < 3; i++) await site.OkAsync("/sections?lang=fa");
        var refused = await site.SendAsync("GET", "/sections?lang=fa");
        Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
        Assert.NotNull(refused.Headers.RetryAfter);
    }
}
