using System.Net;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using ParawNews.ContractTesting;

namespace ParawNews.Public.Api.Tests;

/// <summary>
/// The newsroom (real services, no web) and the running Public API on one SQLite file, as on a developer's computer.
/// So the queries run as SQL. Every answer is checked against the contract.
/// </summary>
public sealed class Site : IAsyncDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("parawnews-").FullName;
    public Newsroom Room { get; private set; } = null!;
    public WebApplicationFactory<Program> Host { get; private set; } = null!;
    private HttpClient _client = null!;

    public static async Task<Site> OpenAsync(int cacheSeconds = 0, int requestsPerMinute = 100_000)
    {
        var site = new Site();
        var file = Path.Combine(site._folder, "news.db");
        site.Room = await Newsroom.OpenAsync(file);
        site.Host = new WebApplicationFactory<Program>().WithWebHostBuilder(b => b.UseEnvironment("Development")
            .UseSetting("Database:File", file).UseSetting("Cache:Seconds", $"{cacheSeconds}").UseSetting("RateLimits:RequestsPerMinute", $"{requestsPerMinute}"));
        site._client = site.Host.CreateClient();
        return site;
    }

    public Task<HttpResponseMessage> SendAsync(string method, string path) => _client.SendAsync(new(new(method), "/api/v1/public" + path));

    public async Task<(HttpStatusCode Status, JsonNode? Body)> GetAsync(string path)
    {
        using var answer = await SendAsync("GET", path);
        var text = await answer.Content.ReadAsStringAsync();
        var body = text.Length == 0 ? null : JsonNode.Parse(text);
        var operation = OpenApiContract.Find("GET", "/public" + path.Split('?')[0]) ?? throw new InvalidOperationException($"{path} is not in the contract");
        var differences = OpenApiContract.CheckResponse(operation, (int)answer.StatusCode, body).ToList();
        Assert.True(differences.Count == 0, $"{path} answers {(int)answer.StatusCode}: {string.Join("; ", differences)}");
        return (answer.StatusCode, body);
    }

    public async Task<JsonNode> OkAsync(string path)
    {
        var (status, body) = await GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, status);
        return body!;
    }

    public async Task<List<string>> SlugsAsync(string query) => [.. (await OkAsync($"/articles?{query}&pageSize=50"))["items"]!.AsArray().Select(i => (string)i!["slug"]!)];

    public async ValueTask DisposeAsync()
    {
        await Host.DisposeAsync();
        Room.Dispose();
        SqliteConnection.ClearAllPools();
        try { Directory.Delete(_folder, recursive: true); } catch (IOException) { /* Windows: still open somewhere; it is in the temp folder */ }
    }
}
