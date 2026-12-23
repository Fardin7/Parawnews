using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Encodings.Web;
using System.Web;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Mvc.Testing.Handlers;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using ParawNews.Core.Entities;

namespace ParawNews.Admin.Api.Tests;

public class SecurityTests
{
    [Fact]
    public async Task A_change_needs_the_anti_forgery_token_of_the_same_person()
    {
        await using var newsroom = new Newsroom();
        var (neda, lena) = (await newsroom.SignInAsync(Newsroom.Neda), await newsroom.SignInAsync(Newsroom.Lena));
        var story = new { sectionIds = new[] { "local" } };
        var token = neda.CsrfToken;
        foreach (var wrong in new[] { null, "nonsense", lena.CsrfToken })
        {
            neda.CsrfToken = wrong;
            Assert.Equal("csrf_failed", (await neda.PostAsync("/articles", story)).Code);
        }
        neda.CsrfToken = token;
        Assert.Equal(HttpStatusCode.Created, (await neda.PostAsync("/articles", story)).Status);
        neda.CsrfToken = (string)(await neda.GetAsync("/auth/me")).Ok["csrfToken"]!; // after a reload of the panel
        Assert.Equal(HttpStatusCode.Created, (await neda.PostAsync("/articles", story)).Status);
        Assert.Equal(HttpStatusCode.NoContent, (await neda.SendAsync("DELETE", "/auth/session")).Status);
        Assert.Equal(HttpStatusCode.Unauthorized, (await neda.GetAsync("/auth/me")).Status);
    }

    [Fact]
    public async Task The_cookie_is_closed_to_scripts_and_other_sites_and_answers_are_never_cached()
    {
        await using var newsroom = new Newsroom { Settings = { ["Cors:Origins:0"] = "https://panel.example" } };
        var answer = await newsroom.CreateDefaultClient().PostAsJsonAsync("/api/v1/auth/session", new { username = Newsroom.Lena, password = "any" });
        foreach (var cookie in answer.Headers.GetValues("Set-Cookie")) Assert.Contains("samesite=strict; httponly", cookie);
        Assert.Equal("no-store", answer.Headers.CacheControl?.ToString());
        Assert.Equal("nosniff", answer.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Contains("frame-ancestors 'none'", answer.Headers.GetValues("Content-Security-Policy").Single());
        Assert.False(answer.Headers.Contains("Server"));

        foreach (var (origin, allowed) in new[] { ("https://panel.example", true), ("https://evil.example", false), ("https://panel.example.evil.example", false) })
        {
            var preflight = new HttpRequestMessage(HttpMethod.Options, "/api/v1/articles") { Headers = { { "Origin", origin }, { "Access-Control-Request-Method", "POST" }, { "Access-Control-Request-Headers", "x-csrf-token,if-match" } } };
            Assert.Equal(allowed, (await newsroom.CreateDefaultClient().SendAsync(preflight)).Headers.Contains("Access-Control-Allow-Origin"));
        }
    }

    [Fact]
    public async Task Too_many_changes_or_sign_ins_are_slowed_down_and_reading_is_not()
    {
        await using var newsroom = new Newsroom { Settings = { ["RateLimits:WritesPerMinute"] = "5", ["RateLimits:SignInsPerMinute"] = "3" } };
        var lena = await newsroom.SignInAsync(Newsroom.Lena);
        Answer last = null!;
        for (var i = 0; i < 6; i++) last = await lena.PostAsync("/articles", new { sectionIds = new[] { "local" } });
        Assert.Equal((HttpStatusCode.TooManyRequests, "too_many_requests"), (last.Status, last.Code));
        Assert.NotNull(last.Message.Headers.RetryAfter);
        Assert.Equal(HttpStatusCode.OK, (await lena.GetAsync("/articles")).Status);
        for (var i = 0; i < 3; i++) last = await newsroom.Anonymous().PostAsync("/auth/session", new { username = "a@b.example", password = "guess" });
        Assert.Equal(HttpStatusCode.TooManyRequests, last.Status);
    }

    [Fact]
    public async Task Without_a_setting_nobody_can_sign_in()
    {
        await using var newsroom = new Newsroom { Environment = "Production", Settings = { ["Authentication:Provider"] = "None" } };
        Assert.Equal(HttpStatusCode.NotImplemented, (await newsroom.CreateDefaultClient(new Uri("https://localhost")).PostAsJsonAsync("/api/v1/auth/session", new { username = Newsroom.Admin, password = "any" })).StatusCode);
        Assert.Equal(0, await newsroom.InDatabaseAsync(db => Task.FromResult(db.Users.Count()))); // no sample accounts either
    }

    [Fact]
    public async Task The_development_sign_in_does_not_start_in_production()
    {
        await using var newsroom = new Newsroom { Environment = "Production", Settings = { ["Authentication:Provider"] = "Development" } };
        Assert.Contains("Development environment", Assert.ThrowsAny<Exception>(() => newsroom.Server).ToString());
    }

    /// <summary>The real program with real addresses, because the test server has none.</summary>
    [Theory]
    [InlineData("http://0.0.0.0:0", false)]
    [InlineData("http://127.0.0.1:0", true)]
    public async Task The_development_sign_in_only_listens_on_this_computer(string address, bool starts)
    {
        var start = new ProcessStartInfo("dotnet", [typeof(Program).Assembly.Location, "--urls", address]) { RedirectStandardOutput = true, RedirectStandardError = true };
        start.Environment["ASPNETCORE_ENVIRONMENT"] = "Development";
        start.Environment["Authentication__Provider"] = "Development";
        using var api = Process.Start(start)!;
        try
        {
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(60));
            var errors = api.StandardError.ReadToEndAsync(limit.Token);
            var started = false;
            while (!started && await api.StandardOutput.ReadLineAsync(limit.Token) is { } line) started = line.Contains("Application started");
            Assert.Equal(starts, started);
            if (!starts) Assert.Contains("must not listen on", await errors);
        }
        finally { if (!api.HasExited) api.Kill(); }
    }

    [Theory]
    [InlineData(Newsroom.Neda, true, false, null)] // a reporter may work without two factors
    [InlineData(Newsroom.Lena, true, false, "two_factor_required")]
    [InlineData(Newsroom.Lena, true, true, null)]
    [InlineData(Newsroom.Lena, false, true, "invalid_credentials")] // nobody confirmed the address
    [InlineData("stranger@paranews.example", true, true, "invalid_credentials")]
    public async Task Signing_in_at_a_provider(string email, bool verified, bool twoFactor, string? refusal)
    {
        await using var newsroom = Provider(out var provider);
        await newsroom.InDatabaseAsync(async db =>
        {
            db.Users.AddRange(
                new User { Id = Guid.NewGuid(), Email = Newsroom.Neda, RoleId = "reporter", Status = UserStatus.Invited },
                new User { Id = Guid.NewGuid(), Email = Newsroom.Lena, RoleId = "editor", Status = UserStatus.Invited });
            return await db.SaveChangesAsync();
        });
        var browser = newsroom.CreateDefaultClient(new Uri("https://localhost"), new CookieContainerHandler(new CookieContainer()));

        var toProvider = (await browser.GetAsync("/api/v1/auth/sign-in")).Headers.Location!;
        var question = HttpUtility.ParseQueryString(toProvider.Query);
        Assert.StartsWith($"{FakeProvider.Issuer}/authorize", toProvider.ToString());
        Assert.Equal(("select_account", "openid profile email"), (question["prompt"], question["scope"]));
        Assert.Equal(("code", "S256", "https://localhost/auth/callback"), (question["response_type"], question["code_challenge_method"], question["redirect_uri"]));

        provider.Claims = new() { ["sub"] = "for-this-app-only", ["oid"] = "person-1", ["email"] = email, ["xms_edov"] = verified, ["nonce"] = question["nonce"]!, ["amr"] = twoFactor ? new[] { "pwd", "mfa" } : ["pwd"] };
        var back = (await browser.GetAsync($"/auth/callback?code=abc&state={UrlEncoder.Default.Encode(question["state"]!)}")).Headers.Location!.ToString();
        Assert.Equal(refusal is null ? "https://panel.example/" : $"https://panel.example/?signin={refusal}", back);
        Assert.Equal(refusal is null ? HttpStatusCode.OK : HttpStatusCode.Unauthorized, (await browser.GetAsync("/api/v1/auth/me")).StatusCode);
    }

    /// <summary>Claims that are missing (the app registration was not finished) or that somebody else issued.</summary>
    [Theory]
    [InlineData("amr", "two_factor_required")]
    [InlineData("xms_edov", "invalid_credentials")]
    [InlineData("oid", "invalid_credentials")]
    [InlineData("iss", "failed")] // a token of another organisation
    public async Task What_Microsoft_does_not_confirm_counts_as_no(string missing, string refusal)
    {
        await using var newsroom = Provider(out var provider);
        await newsroom.InDatabaseAsync(async db =>
        {
            db.Users.Add(new User { Id = Guid.NewGuid(), Email = Newsroom.Lena, RoleId = "editor", Status = UserStatus.Invited });
            return await db.SaveChangesAsync();
        });
        var browser = newsroom.CreateDefaultClient(new Uri("https://localhost"), new CookieContainerHandler(new CookieContainer()));
        var question = HttpUtility.ParseQueryString((await browser.GetAsync("/api/v1/auth/sign-in")).Headers.Location!.Query);
        provider.Claims = new() { ["sub"] = "for-this-app-only", ["oid"] = "person-1", ["email"] = Newsroom.Lena, ["xms_edov"] = "1", ["amr"] = new[] { "pwd", "mfa" }, ["nonce"] = question["nonce"]! };
        provider.Claims.Remove(missing);
        if (missing == "iss") provider.TokenIssuer = "https://login.microsoftonline.com/22222222-2222-2222-2222-222222222222/v2.0";
        var back = (await browser.GetAsync($"/auth/callback?code=abc&state={UrlEncoder.Default.Encode(question["state"]!)}")).Headers.Location!.ToString();
        Assert.Equal($"https://panel.example/?signin={refusal}", back);
    }

    [Theory]
    [InlineData("common")]
    [InlineData("9188040d-6c67-4c5b-b112-36a304b66dad")] // private Microsoft accounts
    [InlineData("")]
    public async Task Only_one_organisation_can_be_connected(string tenant)
    {
        await using var newsroom = Provider(out _, new() { ["Authentication:Microsoft:TenantId"] = tenant });
        Assert.Contains("TenantId", Assert.ThrowsAny<Exception>(() => newsroom.Server).ToString());
    }

    [Fact]
    public async Task A_session_ends_when_nobody_uses_it_and_after_a_working_day()
    {
        var clock = new Clock();
        await using var newsroom = new Newsroom { Replace = s => s.AddSingleton<TimeProvider>(clock) };
        async Task<HttpStatusCode> After(Person person, double minutes)
        {
            clock.Now += TimeSpan.FromMinutes(minutes);
            return (await person.GetAsync("/auth/me")).Status;
        }

        var idle = await newsroom.SignInAsync(Newsroom.Neda);
        Assert.Equal(HttpStatusCode.OK, await After(idle, 39));
        Assert.Equal(HttpStatusCode.OK, await After(idle, 39)); // every request starts the time again
        Assert.Equal(HttpStatusCode.Unauthorized, await After(idle, 41));

        var busy = await newsroom.SignInAsync(Newsroom.Neda);
        for (var minutes = 30; minutes < 8 * 60; minutes += 30) Assert.Equal(HttpStatusCode.OK, await After(busy, 30));
        Assert.Equal(HttpStatusCode.Unauthorized, await After(busy, 30));
    }

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    [Fact]
    public async Task An_answer_nobody_asked_for_opens_nothing()
    {
        await using var newsroom = Provider(out _);
        var browser = newsroom.CreateDefaultClient(new Uri("https://localhost"), new CookieContainerHandler(new CookieContainer()));
        Assert.Equal("https://panel.example/?signin=failed", (await browser.GetAsync("/auth/callback?code=abc&state=forged")).Headers.Location!.ToString());
    }

    private static Newsroom Provider(out FakeProvider provider, Dictionary<string, string?>? extra = null)
    {
        var fake = provider = new FakeProvider();
        var newsroom = new Newsroom
        {
            Environment = "Production",
            Settings =
            {
                ["Authentication:Provider"] = "Microsoft", ["Authentication:PanelUrl"] = "https://panel.example/", ["Authentication:Microsoft:TenantId"] = FakeProvider.Tenant,
                ["Authentication:Microsoft:ClientId"] = "panel", ["Authentication:Microsoft:ClientSecret"] = "for-this-test-only",
            },
            Replace = s => s.PostConfigure<OpenIdConnectOptions>("provider", o =>
            {
                o.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(new() { Issuer = FakeProvider.Issuer, AuthorizationEndpoint = $"{FakeProvider.Issuer}/authorize", TokenEndpoint = $"{FakeProvider.Issuer}/token", SigningKeys = { FakeProvider.Key } });
                o.Backchannel = new HttpClient(fake);
            }),
        };
        foreach (var (key, value) in extra ?? []) newsroom.Settings[key] = value;
        return newsroom;
    }

    /// <summary>Stands in for Microsoft's token address: signs whatever claims the test sets.</summary>
    private sealed class FakeProvider : HttpMessageHandler
    {
        public const string Tenant = "11111111-1111-1111-1111-111111111111", Issuer = $"https://login.microsoftonline.com/{Tenant}/v2.0";
        public static readonly SymmetricSecurityKey Key = new(Enumerable.Range(1, 32).Select(i => (byte)i).ToArray());
        public Dictionary<string, object> Claims { get; set; } = [];
        public string TokenIssuer { get; set; } = Issuer;

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor { Issuer = TokenIssuer, Audience = "panel", Claims = Claims, SigningCredentials = new(Key, SecurityAlgorithms.HmacSha256) });
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new { id_token = token, access_token = "unused", token_type = "Bearer" }) });
        }
    }
}
