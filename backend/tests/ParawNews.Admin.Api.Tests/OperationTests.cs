using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using ParawNews.LogTesting;

namespace ParawNews.Admin.Api.Tests;

/// <summary>Settings, health, session keys and logs of a real server.</summary>
public class OperationTests
{
    [Theory]
    [InlineData("Database:InMemory", "ConnectionStrings:ParawNews is missing")]
    [InlineData("Encryption:CurrentKey", "encryption key")]
    [InlineData("Encryption:Keys:test", "32 bytes")]
    [InlineData("SessionKeys:Folder", "SessionKeys:Folder is missing")]
    [InlineData("SessionKeys:CertificateFile", "SessionKeys needs")]
    public async Task A_missing_setting_stops_the_start_in_production(string setting, string message)
    {
        await using var newsroom = new Newsroom { Environment = "Production", Settings = { ["Authentication:Provider"] = "None", [setting] = "" } };
        Assert.Contains(message, Assert.ThrowsAny<Exception>(() => newsroom.Server).ToString());
    }

    [Fact]
    public async Task Session_keys_are_stored_encrypted_and_survive_a_restart()
    {
        var folder = Directory.CreateTempSubdirectory("parawnews-keys-");
        Newsroom Start(string certificate = "") => new() { Environment = "Production", Settings = { ["Authentication:Provider"] = "None", ["SessionKeys:Folder"] = folder.FullName, ["SessionKeys:CertificateFile"] = certificate.Length > 0 ? certificate : Newsroom.Certificate.Value } };
        string cookie;
        await using (var first = Start()) cookie = first.Services.GetDataProtector("test").Protect("Lena");
        var file = await File.ReadAllTextAsync(Assert.Single(folder.GetFiles()).FullName);
        Assert.Contains("EncryptedData", file);
        Assert.DoesNotContain("<value>", file);
        await using (var second = Start()) Assert.Equal("Lena", second.Services.GetDataProtector("test").Unprotect(cookie));
        await using (var thief = Start(Newsroom.NewCertificate())) Assert.ThrowsAny<CryptographicException>(() => thief.Services.GetDataProtector("test").Unprotect(cookie));
        folder.Delete(recursive: true);
    }

    [Fact]
    public async Task Health_says_yes_or_no_and_nothing_else()
    {
        await using var newsroom = new Newsroom();
        foreach (var path in new[] { "/health", "/health/ready" })
            Assert.Equal("Healthy", await newsroom.CreateClient().GetStringAsync(path));
    }

    [Fact]
    public async Task Refusals_are_logged_with_a_number_and_without_personal_data()
    {
        var log = new LogCatcher();
        await using var newsroom = new Newsroom { Replace = s => s.AddLogging(l => l.AddProvider(log)) };
        var refused = await newsroom.Anonymous().PostAsync("/auth/session", new { username = "stranger@example.org", password = "hunter2" });
        var number = Assert.Single(refused.Message.Headers.GetValues("X-Request-Id"));
        Assert.Contains($"Refused 401 POST /api/v1/auth/session person (null) request {number}", log.Text);

        var neda = await newsroom.SignInAsync(Newsroom.Neda);
        Assert.Equal(HttpStatusCode.Forbidden, (await neda.GetAsync("/users?q=somebody")).Status);
        Assert.Contains($"Refused 403 GET /api/v1/users person {neda.Id}", log.Text);
        foreach (var word in new[] { "stranger", "hunter2", "@", "somebody" }) Assert.DoesNotContain(word, log.Text);
    }
}
