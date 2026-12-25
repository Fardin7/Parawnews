using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Mvc.Testing.Handlers;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ParawNews.Core.Entities;
using ParawNews.Core.Services;
using ParawNews.Data;

using ParawNews.ContractTesting;

namespace ParawNews.Admin.Api.Tests;

/// <summary>The real API with the sample newsroom, in memory. Every call through it is also checked against the contract.</summary>
public sealed class Newsroom : WebApplicationFactory<Program>
{
    public const string Neda = "neda@paranews.example", Arash = "arash@paranews.example", Lena = "lena@paranews.example", Jonas = "jonas@paranews.example",
        Maria = "maria@paranews.example", Admin = "admin@paranews.example";

    private readonly string _database = Guid.NewGuid().ToString();
    public Dictionary<string, string?> Settings { get; init; } = [];
    public string Environment { get; init; } = "Development";
    public Action<IServiceCollection> Replace { get; init; } = _ => { };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment(Environment);
        builder.UseSetting("RateLimits:WritesPerMinute", "10000").UseSetting("RateLimits:SignInsPerMinute", "10000");
        // Production refuses to start without these; the values protect nothing but test data.
        if (Environment != "Development")
            builder.UseSetting("Database:InMemory", "true").UseSetting("Encryption:CurrentKey", "test").UseSetting("Encryption:Keys:test", Convert.ToBase64String(new byte[32]))
                .UseSetting("SessionKeys:Folder", Path.Combine(Path.GetTempPath(), "parawnews-test-keys")).UseSetting("SessionKeys:CertificateFile", Certificate.Value);
        foreach (var (key, value) in Settings) builder.UseSetting(key, value);
        builder.ConfigureTestServices(s =>
        {
            s.AddDbContext<ParawNewsDbContext>(o => o.UseInMemoryDatabase(_database));
            Replace(s);
        });
    }

    /// <summary>One for all tests; the file has no password and protects nothing but test sessions.</summary>
    public static readonly Lazy<string> Certificate = new(NewCertificate);
    public static string NewCertificate()
    {
        using var key = System.Security.Cryptography.RSA.Create(2048);
        using var certificate = new System.Security.Cryptography.X509Certificates.CertificateRequest("CN=parawnews-test", key, System.Security.Cryptography.HashAlgorithmName.SHA256, System.Security.Cryptography.RSASignaturePadding.Pkcs1)
            .CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(1));
        var file = Path.Combine(Path.GetTempPath(), $"parawnews-test-{Guid.NewGuid():N}.pfx");
        File.WriteAllBytes(file, certificate.Export(System.Security.Cryptography.X509Certificates.X509ContentType.Pfx));
        return file;
    }

    public Person Anonymous() => new(CreateDefaultClient(new ContractCheck(), new CookieContainerHandler(new CookieContainer())));

    public async Task<Person> SignInAsync(string email)
    {
        var person = Anonymous();
        await person.SignInAsync(email);
        return person;
    }

    public async Task<T> InDatabaseAsync<T>(Func<ParawNewsDbContext, Task<T>> read)
    {
        using var scope = Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<ParawNewsDbContext>());
    }

    public async Task InviteAsync(params (string Email, string Role)[] people) => await InDatabaseAsync(async db =>
    {
        foreach (var (email, role) in people)
        {
            var user = new User { Id = Guid.NewGuid(), RoleId = role, Status = UserStatus.Invited };
            Services.GetRequiredService<EmailVault>().Set(user, email);
            db.Users.Add(user);
        }
        return await db.SaveChangesAsync();
    });

    /// <summary>A sample story by its slug: article-d1 is Neda's draft, article-d2 Arash's story in review, article-e1 is published.</summary>
    public Task<Article> StoryAsync(string slug) => InDatabaseAsync(db => db.Articles.AsNoTracking().Include(a => a.Translations).Include(a => a.Sources).SingleAsync(a => a.Slug == slug));
}

public sealed record Answer(HttpStatusCode Status, JsonNode? Body, HttpResponseMessage Message)
{
    public string? Code => (string?)Body?["code"];
    public JsonNode Ok => (int)Status < 300 ? Body! : throw new InvalidOperationException($"{(int)Status} {Body?.ToJsonString()}");
}

/// <summary>One browser: its cookies and its anti-CSRF token.</summary>
public sealed class Person(HttpClient client)
{
    public HttpClient Client => client;
    public string? CsrfToken { get; set; }
    public string Id { get; private set; } = "";

    public async Task SignInAsync(string email)
    {
        var session = (await PostAsync("/auth/session", new { username = email, password = "any" })).Ok;
        (CsrfToken, Id) = ((string)session["csrfToken"]!, (string)session["user"]!["id"]!);
    }

    public Task<Answer> GetAsync(string path) => SendAsync("GET", path);
    public Task<Answer> PostAsync(string path, object? body = null, int? revision = null) => SendAsync("POST", path, body, revision);
    public Task<Answer> PatchAsync(string path, object? body = null, int? revision = null) => SendAsync("PATCH", path, body, revision);
    public Task<Answer> PutAsync(string path, object? body = null, int? revision = null) => SendAsync("PUT", path, body, revision);

    public async Task<Answer> SendAsync(string method, string path, object? body = null, int? revision = null)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), "/api/v1" + path);
        if (body is not null) request.Content = body as HttpContent ?? JsonContent.Create(body);
        if (revision is not null) request.Headers.TryAddWithoutValidation("If-Match", $"\"{revision}\"");
        if (CsrfToken is not null) request.Headers.Add("X-CSRF-Token", CsrfToken);
        var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        return new(response.StatusCode, text.Length > 0 ? JsonNode.Parse(text) : null, response);
    }
}

/// <summary>Compares every successful call with contracts/openapi.yaml, both directions.</summary>
internal sealed class ContractCheck : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var sent = request.Content is JsonContent content ? JsonNode.Parse(await content.ReadAsStringAsync(ct)) : null;
        var response = await base.SendAsync(request, ct);
        var path = request.RequestUri!.AbsolutePath;
        if ((int)response.StatusCode >= 400 || !path.StartsWith("/api/v1")) return response;

        await response.Content.LoadIntoBufferAsync(ct);
        var text = await response.Content.ReadAsStringAsync(ct);
        var operation = OpenApiContract.Find(request.Method.Method, path["/api/v1".Length..]) ?? throw new InvalidOperationException($"{request.Method} {path} is not in the contract");
        var errors = OpenApiContract.CheckRequest(operation, sent).Concat(OpenApiContract.CheckResponse(operation, (int)response.StatusCode, text.Length > 0 ? JsonNode.Parse(text) : null)).ToList();
        return errors.Count == 0 ? response : throw new InvalidOperationException($"{operation.Id} differs from the contract:\n{string.Join('\n', errors.Take(10))}");
    }
}
