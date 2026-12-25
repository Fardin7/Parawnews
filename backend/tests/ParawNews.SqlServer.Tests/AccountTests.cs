extern alias AdminApi;
extern alias PublicApi;

using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Logging;
using ParawNews.LogTesting;

namespace ParawNews.SqlServer.Tests;

/// <summary>Both real APIs on one SQL Server database, each with an account that has only the rights of database/02-accounts.sql.</summary>
public sealed class AccountTests : IDisposable
{
    private readonly TestDatabase _database = Server.WhyNot is null ? new() : null!;
    private readonly string _admin = "", _public = "";

    public AccountTests()
    {
        if (_database is null) return;
        Server.Run(_database.Address, Server.Script("02-accounts.sql"));
        Server.Run(_database.Address, Server.Script("02-accounts.sql")); // may run again
        (_admin, _public) = (_database.LoginWith("parawnews_admin_api"), _database.LoginWith("parawnews_public_api"));
    }

    private static WebApplicationFactory<T> Host<T>(string address, LogCatcher? log = null) where T : class => new WebApplicationFactory<T>()
        .WithWebHostBuilder(b => (log is null ? b : b.ConfigureLogging(l => l.AddProvider(log))).UseEnvironment("Development").UseSetting("ConnectionStrings:ParawNews", address).UseSetting("Cache:Seconds", "0"));

    [Fact]
    public async Task Both_apis_do_all_their_work_with_their_own_account()
    {
        await using var admin = Host<AdminApi::Program>(_admin);
        await using var pub = Host<PublicApi::Program>(_public);
        var (lena, neda, tech) = (await SignIn(admin, "lena"), await SignIn(admin, "neda"), await SignIn(admin, "admin"));
        var reader = pub.CreateClient();
        async Task<HttpStatusCode> Read(string path) => (await reader.GetAsync("/api/v1/public" + path)).StatusCode;

        // A story from the first word to the readers, a correction, off the site, and gone.
        var story = await Send(neda, "POST", "/articles", new { sectionIds = new[] { "politics" }, place = new { placeId = "berlin" } });
        var (id, slug) = ((string)story["id"]!, (string)story["slug"]!);
        object Text(string headline) => new { headline, standfirst = "s", keyPoints = new[] { "1", "2", "3" }, bodyHtml = "<p>متن</p>" };
        await Send(neda, "PUT", $"/articles/{id}/translations/fa", Text("تیتر"));
        await Send(neda, "PATCH", $"/articles/{id}", new { sources = new object[] { new { label = new { fa = "شهرداری" }, confidential = false }, new { label = new { fa = "امید" }, confidential = true } } });
        await Send(neda, "POST", $"/articles/{id}/transitions", new { action = "submit" });
        await Send(lena, "POST", $"/articles/{id}/transitions", new { action = "approve" });
        Assert.Equal(HttpStatusCode.NotFound, await Read($"/articles/{slug}?lang=fa"));
        await Send(lena, "POST", $"/articles/{id}/transitions", new { action = "publish" });
        foreach (var path in new[] { $"/articles/{slug}?lang=fa", "/articles?lang=fa&section=politics&place=berlin", "/breaking?lang=fa", "/sections?lang=fa", "/places?lang=fa" })
            Assert.Contains(await Read(path), new[] { HttpStatusCode.OK, HttpStatusCode.NoContent });
        Assert.Single((await Send(lena, "POST", $"/articles/{id}/confidential-sources", new { })).AsArray());

        var proposal = await Send(lena, "POST", $"/articles/{id}/corrections", new { notes = new { fa = "تیتر اصلاح شد" }, translations = new[] { new { language = "fa", headline = "تیتر درست" } } });
        var maria = await SignIn(admin, "maria");
        await Send(maria, "POST", $"/articles/{id}/corrections/{proposal["pendingCorrection"]!["id"]}/transitions", new { action = "approve" });
        Assert.Contains("تیتر درست", (string)JsonNode.Parse(await reader.GetStringAsync($"/api/v1/public/articles/{slug}?lang=fa"))!["headline"]!);
        await Send(lena, "POST", $"/articles/{id}/transitions", new { action = "unpublish", reason = "Published by mistake" });
        Assert.Equal(HttpStatusCode.Gone, await Read($"/articles/{slug}?lang=fa"));
        await Send(tech, "DELETE", $"/articles/{id}?reason=Data%20protection%20request");

        // The lists that administrators change.
        await Send(tech, "PATCH", "/roles/editor", new { permissionCodes = new[] { "article.read", "article.create" }, reason = "Only for this test" });
        var user = await Send(tech, "POST", "/users", new { displayName = new { fa = "سارا", en = "Sara" }, email = "sara@paranews.example", roleId = "reporter" });
        var grant = await Send(tech, "POST", $"/users/{user["id"]}/permission-grants", new { permissionCode = "media.manage", reason = "Holiday cover" });
        await Send(tech, "POST", $"/users/{user["id"]}/permission-grants/{grant["id"]}/removal", new { reason = "Holiday is over" });
        await Send(tech, "DELETE", $"/users/{user["id"]}?reason=Data%20protection%20request");
        await Send(tech, "PATCH", "/places/berlin", new { region = new { en = "Germany" } });
        Assert.True((int)(await Send(tech, "GET", "/audit-log?pageSize=100"))["total"]! > 10);
    }

    [Fact]
    public void The_admin_api_cannot_rewrite_history_or_change_tables()
    {
        foreach (var sql in new[]
        {
            "UPDATE AuditLog SET Summary = 'x'", "DELETE FROM AuditLog", "TRUNCATE TABLE AuditLog", "UPDATE ArticleVersions SET SnapshotJson = 'x'", "DELETE FROM __EFMigrationsHistory",
            "DELETE FROM Roles", "DELETE FROM Sections", "CREATE TABLE x (id int)", "ALTER TABLE Articles ADD x int", "DROP TABLE AuditLog", "ALTER ROLE db_owner ADD MEMBER parawnews_admin_api",
        }) Refused(_admin, sql);
    }

    [Fact]
    public void The_public_api_can_read_public_columns_and_nothing_else()
    {
        foreach (var sql in new[]
        {
            "SELECT Id FROM AuditLog", "SELECT Id FROM ArticleVersions", "SELECT Id FROM CorrectionProposal", "SELECT Code FROM Permissions", "SELECT Id FROM Roles", "SELECT Id FROM UserPermissionGrants",
            "SELECT SealedEmail FROM Users", "SELECT EmailFingerprint FROM Users", "SELECT ExternalSubjectId FROM Users", "SELECT RoleId FROM Users", "SELECT Sealed FROM Source", "SELECT Note FROM Source",
            "SELECT UnpublishReason FROM Articles", "SELECT LastReview_Text FROM ArticleTranslation", "SELECT ById FROM ArticleCorrection", "SELECT FileName FROM Media", "SELECT * FROM Articles",
            "UPDATE Articles SET Slug = 'x'", "DELETE FROM Articles", "INSERT INTO FeatureFlags VALUES ('x', 1, '')", "CREATE TABLE x (id int)",
        }) Refused(_public, sql);

        // The whole list, so that a wider right added by mistake is noticed.
        Server.Run(_public, "SELECT Id FROM Articles");
        var rights = Server.Read(_database.Address, """
            SELECT DISTINCT OBJECT_NAME(p.major_id), p.permission_name FROM sys.database_permissions p
            WHERE p.grantee_principal_id = DATABASE_PRINCIPAL_ID('parawnews_public_api') ORDER BY 1
            """);
        Assert.Equal("Sections,Places,ArticleSection,ArticleImage,Articles,ArticleTranslation,ArticleCorrection,Source,Media,Users".Split(',').Select(t => $"{t}|SELECT").Order(StringComparer.Ordinal), rights.Order(StringComparer.Ordinal));
    }

    /// <summary>SQL Server repeats refused data in its messages ("The duplicate key value is (...)"). None of it may reach the log.</summary>
    [Fact]
    public async Task An_unexpected_database_error_is_logged_without_the_text_of_the_story()
    {
        const string secret = "UNPUBLISHEDHEADLINE";
        var log = new LogCatcher();
        await using var admin = Host<AdminApi::Program>(_admin, log);
        var neda = await SignIn(admin, "neda");
        Server.Run(_database.Address, "CREATE UNIQUE INDEX broken ON ArticleTranslation (Headline) WHERE Language = 'Fa' AND Status = 'Draft' AND Headline <> ''");
        HttpResponseMessage? answer = null;
        for (var i = 0; i < 2; i++)
        {
            var id = (string)(await Send(neda, "POST", "/articles", new { sectionIds = new[] { "politics" } }))["id"]!;
            answer = await neda.PutAsJsonAsync($"/api/v1/articles/{id}/translations/fa", new { headline = secret });
        }
        Assert.Equal(HttpStatusCode.InternalServerError, answer!.StatusCode);
        Assert.Contains("SqlException 2601", log.Text);
        Assert.Contains(answer.Headers.GetValues("X-Request-Id").Single(), log.Text);
        Assert.DoesNotContain(secret, log.Text + await answer.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Without_its_database_an_api_runs_but_is_not_ready()
    {
        await using var pub = Host<PublicApi::Program>("Server=127.0.0.1,1;User ID=x;Password=y;Connect Timeout=1;ConnectRetryCount=0");
        var client = pub.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health")).StatusCode);
        var ready = await client.GetAsync("/health/ready");
        Assert.Equal((HttpStatusCode.ServiceUnavailable, "Unhealthy"), (ready.StatusCode, await ready.Content.ReadAsStringAsync()));
    }

    /// <summary>A new table must be added to the script, or the Admin API fails in production and nowhere else.</summary>
    [Fact]
    public void Every_table_is_in_the_script() =>
        Assert.Empty(Server.Read(_database.Address, """
            SELECT name FROM sys.tables t WHERE NOT EXISTS (SELECT 1 FROM sys.database_permissions p
            WHERE p.major_id = t.object_id AND p.grantee_principal_id = DATABASE_PRINCIPAL_ID('parawnews_admin_api') AND p.permission_name = 'SELECT')
            """));

    private static void Refused(string address, string sql)
    {
        // 229/230: no right on the table or column. 262: may not create. 1088/3701/4902/15151: "does not exist or you do not have permissions".
        var error = Record.Exception(() => Server.Run(address, sql)) as SqlException;
        Assert.True(error?.Number is 229 or 230 or 262 or 1088 or 3701 or 4902 or 15151 or 15247, $"{sql}: {error?.Number} {error?.Message}");
    }

    private static async Task<HttpClient> SignIn(WebApplicationFactory<AdminApi::Program> host, string name)
    {
        var client = host.CreateClient();
        var session = await Send(client, "POST", "/auth/session", new { username = $"{name}@paranews.example", password = "any" });
        client.DefaultRequestHeaders.Add("X-CSRF-Token", (string)session["csrfToken"]!);
        return client;
    }

    private static async Task<JsonNode> Send(HttpClient client, string method, string path, object? body = null)
    {
        using var answer = await client.SendAsync(new(new(method), "/api/v1" + path) { Content = body is null ? null : JsonContent.Create(body) });
        var text = await answer.Content.ReadAsStringAsync();
        Assert.True(answer.IsSuccessStatusCode, $"{method} {path}: {(int)answer.StatusCode} {text}");
        return text.Length == 0 ? new JsonObject() : JsonNode.Parse(text)!;
    }

    public void Dispose() => _database?.Dispose();
}
