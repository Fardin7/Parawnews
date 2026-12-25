using Microsoft.AspNetCore.Authorization;
using ParawNews.Core.Security;

namespace ParawNews.Admin.Api.Security;

/// <summary>Any one of these codes. The first gate only: the services check again, together with ownership.</summary>
public sealed record PermissionRequirement(IReadOnlyList<string> AnyOf) : IAuthorizationRequirement;

internal sealed class PermissionHandler(IHttpContextAccessor http) : AuthorizationHandler<PermissionRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, PermissionRequirement requirement)
    {
        if (http.HttpContext?.FindActor() is { } actor && requirement.AnyOf.Any(actor.Can)) context.Succeed(requirement);
        return Task.CompletedTask;
    }
}

public static class Access
{
    public static IServiceCollection AddAccessRules(this IServiceCollection services)
    {
        services.AddHttpContextAccessor();
        services.AddSingleton<IAuthorizationHandler, PermissionHandler>();
        // The person behind the request, for endpoints. Throws where nobody is signed in, so it can never be forgotten.
        services.AddScoped(p => p.GetRequiredService<IHttpContextAccessor>().HttpContext?.FindActor() ?? throw new InvalidOperationException("Nobody is signed in."));
        services.AddAuthorization(o =>
        {
            // One policy for each code of the fixed list.
            foreach (var code in Permissions.Codes) o.AddPolicy(code, PolicyFor(code));
            // Deny by default: an endpoint without a rule is closed for everybody, signed in or not.
            o.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().RequireAssertion(_ => false).Build();
        });
        return services;
    }

    private static AuthorizationPolicy PolicyFor(params string[] anyOf) =>
        new AuthorizationPolicyBuilder().RequireAuthenticatedUser().AddRequirements(new PermissionRequirement(anyOf)).Build();

    /// <summary>One of the codes is needed.</summary>
    public static RouteHandlerBuilder Needs(this RouteHandlerBuilder endpoint, params string[] anyOf)
    {
        if (anyOf.FirstOrDefault(c => !Permissions.Codes.Contains(c)) is { } unknown) throw new ArgumentException($"Unknown permission {unknown}");
        endpoint.WithMetadata(new PermissionRequirement(anyOf));
        return anyOf.Length == 1 ? endpoint.RequireAuthorization(anyOf[0]) : endpoint.RequireAuthorization(PolicyFor(anyOf));
    }

    /// <summary>Every signed-in, active person. What they get to see is decided in the service.</summary>
    public static RouteHandlerBuilder ForEveryoneSignedIn(this RouteHandlerBuilder endpoint) => endpoint.RequireAuthorization(p => p.RequireAuthenticatedUser());
}
