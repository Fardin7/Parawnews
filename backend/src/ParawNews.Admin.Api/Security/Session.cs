using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;
using ParawNews.Core.Services;

namespace ParawNews.Admin.Api.Security;

/// <summary>
/// The session is an encrypted HttpOnly cookie that only says WHO signed in and whether two factors were used. Status,
/// role and permissions are read again on every request, so a deactivation or a removed permission works at once.
/// It ends after <see cref="IdleLimit"/> without a request and in any case after <see cref="Lifetime"/>.
/// </summary>
public static class Session
{
    public const string Scheme = "session", CookieName = "pn-admin-session", CsrfHeader = "X-CSRF-Token";
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(8);

    /// <summary>
    /// Longer than the panel's own 30 minutes on purpose: the panel saves open work before it signs out, and that needs a session.
    /// The panel reports activity at least every five minutes (admin/src/js/main.js).
    /// </summary>
    public static readonly TimeSpan IdleLimit = TimeSpan.FromMinutes(40);
    private static readonly TimeSpan RenewAfter = TimeSpan.FromMinutes(1);
    private const string TwoFactorClaim = "two_factor", StartedClaim = "started";

    public static AuthenticationBuilder AddSession(this IServiceCollection services, IHostEnvironment environment)
    {
        var secure = environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
        services.AddAntiforgery(o =>
        {
            o.HeaderName = CsrfHeader;
            o.Cookie = new() { Name = "pn-admin-csrf", HttpOnly = true, SameSite = SameSiteMode.Strict, SecurePolicy = secure, IsEssential = true };
        });
        return services.AddAuthentication(Scheme).AddCookie(Scheme, o =>
        {
            o.Cookie = new() { Name = CookieName, HttpOnly = true, SameSite = SameSiteMode.Strict, SecurePolicy = secure, IsEssential = true };
            o.ExpireTimeSpan = IdleLimit;
            o.SlidingExpiration = false; // the built-in one renews only after half the time, so the idle limit would vary; see LoadActorAsync
            o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; }; // an API never redirects
            o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
            o.Events.OnValidatePrincipal = LoadActorAsync;
        });
    }

    private static async Task LoadActorAsync(CookieValidatePrincipalContext context)
    {
        var http = context.HttpContext;
        var now = http.RequestServices.GetRequiredService<TimeProvider>().GetUtcNow();
        var isOver = !long.TryParse(context.Principal?.FindFirstValue(StartedClaim), CultureInfo.InvariantCulture, out var started) || now >= DateTimeOffset.FromUnixTimeSeconds(started) + Lifetime;
        var id = Guid.TryParse(context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var parsed) ? parsed : Guid.Empty;
        var actor = isOver ? null : await http.RequestServices.GetRequiredService<AccessService>().FindActorAsync(id, context.Principal?.HasClaim(TwoFactorClaim, "true") == true, http.RequestAborted);
        if (actor is not null)
        {
            http.Items[typeof(Actor)] = actor;
            context.ShouldRenew = now - context.Properties.IssuedUtc >= RenewAfter;
            return;
        }
        context.RejectPrincipal();
        await http.SignOutAsync(Scheme);
    }

    public static Actor? FindActor(this HttpContext http) => http.Items[typeof(Actor)] as Actor;

    public static ClaimsPrincipal PrincipalFor(User user, bool hasTwoFactor, DateTimeOffset now) => new(new ClaimsIdentity(
        [new(ClaimTypes.NameIdentifier, user.Id.ToString()), new(TwoFactorClaim, hasTwoFactor ? "true" : "false"),
            new(StartedClaim, now.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture))], Scheme));

    /// <summary>Also sets the anti-CSRF cookie that belongs to this token.</summary>
    public static string IssueCsrfToken(this HttpContext http) =>
        http.RequestServices.GetRequiredService<IAntiforgery>().GetAndStoreTokens(http).RequestToken!;

    /// <summary>After authorisation, so a missing session is 401 and not a CSRF problem.</summary>
    public static IApplicationBuilder UseCsrfProtection(this IApplicationBuilder app) => app.Use(async (http, next) =>
    {
        var reads = HttpMethods.IsGet(http.Request.Method) || HttpMethods.IsHead(http.Request.Method) || HttpMethods.IsOptions(http.Request.Method);
        if (!reads && http.User.Identity?.IsAuthenticated == true && !await http.RequestServices.GetRequiredService<IAntiforgery>().IsRequestValidAsync(http))
            throw new DomainException(Violation.Forbidden("csrf_failed"));
        await next(http);
    });
}
