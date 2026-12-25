using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using ParawNews.Core.Common;
using ParawNews.Core.Services;

namespace ParawNews.Admin.Api.Security;

/// <summary>
/// Sign-in with Microsoft Entra ID: standard OpenID Connect, code flow with PKCE. Everything that is special about Microsoft is in this file.
/// The app registration must add the optional claims "amr" and "xms_edov" to the ID token (backend/README.md). A missing
/// claim counts as "no second factor" or "address not verified", so an unfinished registration refuses people instead of letting them in.
/// </summary>
public static class ExternalSignIn
{
    public const string Scheme = "provider", CallbackPath = "/auth/callback";
    private static readonly Guid PrivateAccounts = new("9188040d-6c67-4c5b-b112-36a304b66dad");

    public static void AddExternalSignIn(this AuthenticationBuilder authentication, SignInOptions settings)
    {
        var microsoft = settings.Microsoft;
        foreach (var (name, value) in new[] { ("PanelUrl", settings.PanelUrl), ("Microsoft:TenantId", microsoft.TenantId), ("Microsoft:ClientId", microsoft.ClientId), ("Microsoft:ClientSecret", microsoft.ClientSecret) })
            if (string.IsNullOrWhiteSpace(value)) throw new InvalidOperationException($"Authentication:{name} is missing.");
        // "common", "organizations" and the tenant of private accounts would let any organisation in the world vouch for an address.
        if (!Guid.TryParse(microsoft.TenantId, out var tenant) || tenant == PrivateAccounts)
            throw new InvalidOperationException("Authentication:Microsoft:TenantId must be the id of the newsroom's own organisation.");

        authentication.AddOpenIdConnect(Scheme, o =>
        {
            (o.Authority, o.ClientId, o.ClientSecret) = ($"https://login.microsoftonline.com/{tenant}/v2.0", microsoft.ClientId, microsoft.ClientSecret);
            o.SignInScheme = Session.Scheme;
            o.ResponseType = OpenIdConnectResponseType.Code;
            o.ResponseMode = OpenIdConnectResponseMode.Query;
            o.CallbackPath = CallbackPath;
            o.UsePkce = true;
            o.MapInboundClaims = false;
            o.SaveTokens = false; // Microsoft's tokens are not needed after the sign-in
            o.Scope.Clear();
            foreach (var scope in new[] { "openid", "profile", "email" }) o.Scope.Add(scope);
            o.Events.OnRedirectToIdentityProvider = context =>
            {
                context.ProtocolMessage.Prompt = "select_account"; // newsroom computers are shared: never continue silently as somebody else
                return Task.CompletedTask;
            };
            o.Events.OnTicketReceived = context => AcceptAsync(context, settings);
            o.Events.OnRemoteFailure = context =>
            {
                Refused(context.HttpContext, "failed");
                Return(context.Response, settings, "failed");
                context.HandleResponse();
                return Task.CompletedTask;
            };
        });
    }

    /// <summary>Microsoft says who it is; our own accounts decide whether that person may come in.</summary>
    private static async Task AcceptAsync(TicketReceivedContext context, SignInOptions settings)
    {
        var claims = context.Principal!;
        var twoFactor = claims.FindAll("amr").Any(c => c.Value == "mfa");
        try
        {
            // Microsoft does not promise that "email" is right. "xms_edov" says that the owner of the domain confirmed it. The address only
            // finds the invitation at the first sign-in; after that the permanent "oid" counts.
            var isVerified = claims.FindFirstValue("xms_edov") is "1" or "true" or "True";
            if (!isVerified || claims.FindFirst("oid") is not { } person) throw new DomainException(Violation.Unauthorized("invalid_credentials"));
            var user = await context.HttpContext.RequestServices.GetRequiredService<SessionService>()
                .SignInAsync(new(claims.FindFirstValue("email") ?? "", $"{claims.FindFirstValue("iss")}|{person.Value}", twoFactor), context.HttpContext.RequestAborted);
            context.Principal = Session.PrincipalFor(user, twoFactor, context.HttpContext.RequestServices.GetRequiredService<TimeProvider>().GetUtcNow());
            context.Properties = new AuthenticationProperties(); // our lifetime, not Microsoft's
            context.ReturnUri = settings.PanelUrl;
        }
        catch (DomainException refused)
        {
            Refused(context.HttpContext, refused.Violation.Code);
            Return(context.Response, settings, refused.Violation.Code);
            context.HandleResponse();
        }
    }

    private static void Refused(HttpContext http, string code) =>
        Http.RequestLog.SignInRefused(http.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("ParawNews.SignIn"), code, http.TraceIdentifier);

    private static void Return(HttpResponse response, SignInOptions settings, string code) => response.Redirect($"{settings.PanelUrl}?signin={code}");
}
