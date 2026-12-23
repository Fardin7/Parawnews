using Microsoft.AspNetCore.Authentication;
using ParawNews.Admin.Api.Contract;
using ParawNews.Admin.Api.Security;
using ParawNews.Core.Common;
using ParawNews.Core.Security;
using ParawNews.Core.Services;

namespace ParawNews.Admin.Api.Endpoints;

internal static class AuthEndpoints
{
    public static void MapAuth(this RouteGroupBuilder api, SignInOptions settings)
    {
        // The three open doors, besides /health.
        api.MapGet("/auth/sign-in", () => settings.Provider == SignInProvider.Microsoft
                ? Results.Challenge(new AuthenticationProperties { RedirectUri = settings.PanelUrl }, [ExternalSignIn.Scheme])
                : throw new DomainException(Violation.NotConnected()))
            .WithName("startSignIn").AllowAnonymous().RequireRateLimiting(Hardening.SignInLimit);

        api.MapPost("/auth/session", (LoginRequest body, HttpContext http, SessionService sessions, AccountService accounts, CancellationToken ct) =>
        {
#if DEBUG
            if (settings.Provider == SignInProvider.Development) return Development.DevelopmentSignIn.SignInAsync(body, http, sessions, accounts, ct);
#endif
            return Task.FromException<IResult>(new DomainException(Violation.NotConnected()));
        }).WithName("login").AllowAnonymous().RequireRateLimiting(Hardening.SignInLimit);

        api.MapPost("/auth/password-reset", IResult () => throw new DomainException(Violation.NotConnected()))
            .WithName("requestPasswordReset").AllowAnonymous().RequireRateLimiting(Hardening.SignInLimit);

        api.MapDelete("/auth/session", async (Actor actor, HttpContext http, SessionService sessions, CancellationToken ct) =>
        {
            await sessions.SignOutAsync(actor, ct);
            await http.SignOutAsync(Session.Scheme);
            return Results.NoContent();
        }).WithName("logout").ForEveryoneSignedIn();

        api.MapGet("/auth/me", async (Actor actor, HttpContext http, AccountService accounts, CancellationToken ct) =>
            (await accounts.GetMeAsync(actor, ct)).ToDto() with { CsrfToken = http.IssueCsrfToken() }).WithName("getMe").ForEveryoneSignedIn();

        api.MapGet("/me/permissions", async (Actor actor, AccessService access, CancellationToken ct) =>
        {
            var p = await access.GetMyPermissionsAsync(actor, ct);
            return new MyPermissionsDto(p.UserId, p.RoleId, p.RolePermissions, p.Effective, p.Sources.Select(Mapping.ToDto));
        }).WithName("getMyPermissions").ForEveryoneSignedIn();
    }
}
