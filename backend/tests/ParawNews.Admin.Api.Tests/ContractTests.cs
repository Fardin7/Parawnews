using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using ParawNews.Admin.Api.Security;
using ParawNews.Core.Entities;

using ParawNews.ContractTesting;

namespace ParawNews.Admin.Api.Tests;

public sealed class ContractTests(Newsroom newsroom) : IClassFixture<Newsroom>
{
    private List<RouteEndpoint> Endpoints()
    {
        _ = newsroom.Server;
        return [.. newsroom.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>().Where(e => !e.RoutePattern.RawText!.StartsWith("/health"))];
    }

    /// <summary>Nothing missing, nothing extra, the same address, the same permission.</summary>
    [Fact]
    public void The_api_has_exactly_the_operations_of_the_contract()
    {
        var api = Endpoints().Select(e =>
        {
            var anyOf = e.Metadata.GetMetadata<PermissionRequirement>()?.AnyOf ?? [];
            var access = e.Metadata.GetMetadata<IAllowAnonymous>() is not null ? "open" : anyOf.Count == 0 ? "signed in" : string.Join(' ', anyOf.Order());
            return $"{e.Metadata.GetMetadata<IEndpointNameMetadata>()?.EndpointName}: {e.Metadata.GetRequiredMetadata<HttpMethodMetadata>().HttpMethods.Single()} {e.RoutePattern.RawText!["/api/v1".Length..].TrimEnd('/')} ({access})";
        });
        var contract = OpenApiContract.Operations.Select(o => $"{o.Id}: {o.Method} {o.Path} ({(o.IsAnonymous ? "open" : o.Permissions.Length == 0 ? "signed in" : string.Join(' ', o.Permissions.Order()))})");
        Assert.Equal(contract.Order(), api.Order());
    }

    /// <summary>Calls every endpoint there is, also ones added later, without a session.</summary>
    [Fact]
    public async Task Nothing_answers_without_a_sign_in()
    {
        string[] open = ["startSignIn", "login", "requestPasswordReset"];
        var person = newsroom.Anonymous();
        var answered = new List<string>();
        var closed = 0;
        foreach (var endpoint in Endpoints())
        {
            if (open.Contains(endpoint.Metadata.GetMetadata<IEndpointNameMetadata>()?.EndpointName)) continue;
            var path = System.Text.RegularExpressions.Regex.Replace(endpoint.RoutePattern.RawText!["/api/v1".Length..], @"\{\w+\}", "x");
            foreach (var method in endpoint.Metadata.GetRequiredMetadata<HttpMethodMetadata>().HttpMethods)
                if ((await person.SendAsync(method, path, method is "GET" or "DELETE" ? null : new { })) is { Status: var status } answer && ((int)status != 401 || answer.Code != "unauthorized")) answered.Add($"{method} {path}: {(int)status}");
                else closed++;
        }
        Assert.Empty(answered);
        Assert.Equal(OpenApiContract.Operations.Count - open.Length, closed);
    }

    /// <summary>The check itself lives in Newsroom: an answer that differs from the contract throws.</summary>
    [Fact]
    public async Task Every_answer_that_can_be_read_has_the_shape_of_the_contract()
    {
        var (maria, admin) = (await newsroom.SignInAsync(Newsroom.Maria), await newsroom.SignInAsync(Newsroom.Admin));
        foreach (var path in new[] { "/auth/me", "/me/permissions", "/permissions", "/people", "/roles", "/sections", "/content-types", "/places", "/articles?pageSize=100", "/media", "/audit-log?pageSize=100", "/feature-flags" })
            _ = (await maria.GetAsync(path)).Ok;
        foreach (var path in new[] { "/users", "/permission-grants?state=all", $"/users/{admin.Id}", $"/users/{admin.Id}/permission-grants" })
            _ = (await admin.GetAsync(path)).Ok;
        foreach (var story in (await maria.GetAsync("/articles?pageSize=100")).Ok["items"]!.AsArray())
        {
            _ = (await maria.GetAsync($"/articles/{story!["id"]}")).Ok;
            var versions = (await maria.GetAsync($"/articles/{story["id"]}/versions")).Ok.AsArray();
            _ = (await maria.GetAsync($"/articles/{story["id"]}/versions/{versions[0]!["id"]}")).Ok;
        }
    }

    [Theory]
    [InlineData("/articles?status=in_review", 2)]
    [InlineData("/articles?status=in_review,draft", 4)]
    [InlineData("/articles?section=local&status=draft", 1)]
    [InlineData("/articles?languageStatus=awaiting_review&language=de", 1)]
    [InlineData("/articles?overdue=true", 1)]
    [InlineData("/articles?q=WLAN&status=scheduled", 1)]
    [InlineData("/articles?authorId=nobody", 0)]
    public async Task The_list_filters_of_the_contract_work(string path, int expected) =>
        Assert.Equal(expected, (int)(await (await newsroom.SignInAsync(Newsroom.Maria)).GetAsync(path)).Ok["total"]!);

    [Theory]
    [InlineData("/articles?status=nonsense", 400)]
    [InlineData("/articles?sort=nonsense", 400)]
    [InlineData("/articles?page=abc", 400)]
    [InlineData("/articles/nonsense", 404)]
    public async Task Wrong_input_is_a_clear_refusal(string path, int status)
    {
        var answer = await (await newsroom.SignInAsync(Newsroom.Maria)).GetAsync(path);
        Assert.Equal(status, (int)answer.Status);
        Assert.Equal(status == 400 ? "validation" : "not_found", answer.Code);
        Assert.Equal("application/problem+json", answer.Message.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task An_older_revision_never_overwrites_newer_work()
    {
        var (neda, story) = (await newsroom.SignInAsync(Newsroom.Neda), await newsroom.StoryAsync("article-d6"));
        Assert.Equal(200, (int)(await neda.PutAsync($"/articles/{story.Id}/translations/fa", new { standfirst = "الف" }, story.Revision)).Status);
        Assert.Equal("stale_revision", (await neda.PutAsync($"/articles/{story.Id}/translations/fa", new { standfirst = "ب" }, story.Revision)).Code);
        Assert.Equal("الف", (await newsroom.StoryAsync("article-d6")).Translation(Core.Common.Language.Fa).Standfirst);
    }

    [Fact]
    public async Task What_is_not_built_says_so()
    {
        var lena = await newsroom.SignInAsync(Newsroom.Lena);
        var story = await newsroom.StoryAsync("article-d1");
        Assert.Equal("not_connected", (await lena.PostAsync($"/articles/{story.Id}/translations/en/machine-translation")).Code);
        Assert.Equal("not_connected", (await newsroom.Anonymous().PostAsync("/auth/password-reset", new { username = Newsroom.Lena })).Code);
        Assert.Equal(501, (int)(await newsroom.Anonymous().GetAsync("/auth/sign-in")).Status);
        Assert.Equal(["serverPermissions"], (await lena.GetAsync("/feature-flags")).Ok.AsArray().Where(f => (bool)f!["enabled"]!).Select(f => (string)f!["key"]!));
        Assert.Equal(ArticleStatus.Draft, story.Status);
    }
}
