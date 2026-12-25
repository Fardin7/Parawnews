using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.Primitives;
using ParawNews.Admin.Api.Http;

namespace ParawNews.Admin.Api.Security;

public static class Hardening
{
    public const string SignInLimit = "sign-in";
    public const long MaxBody = 4 * 1024 * 1024;

    /// <summary>Exactly the panel's addresses (Cors:Origins). None configured = no other origin may call.</summary>
    public static IServiceCollection AddPanelCors(this IServiceCollection services, IConfiguration configuration)
    {
        var origins = configuration.GetSection("Cors:Origins").Get<string[]>() ?? [];
        if (origins.Any(o => o.Contains('*'))) throw new InvalidOperationException("Cors:Origins must list exact addresses.");
        return services.AddCors(c => c.AddDefaultPolicy(p => p.WithOrigins(origins).AllowCredentials()
            .WithMethods("GET", "POST", "PUT", "PATCH", "DELETE").WithHeaders("Content-Type", "If-Match", Session.CsrfHeader).WithExposedHeaders("ETag", "Retry-After", Http.RequestLog.Header)));
    }

    /// <summary>Writes are counted per person, sign-ins per network address. An open editor saves every 5 seconds, 12 times a minute.</summary>
    public static IServiceCollection AddLimits(this IServiceCollection services, IConfiguration configuration)
    {
        var (writes, signIns) = (configuration.GetValue("RateLimits:WritesPerMinute", 120), configuration.GetValue("RateLimits:SignInsPerMinute", 10));
        return services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = 429;
            o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http => HttpMethods.IsGet(http.Request.Method) || HttpMethods.IsHead(http.Request.Method)
                ? RateLimitPartition.GetNoLimiter("read")
                : PerMinute(http.FindActor()?.UserId.ToString() ?? Address(http), writes));
            o.AddPolicy(SignInLimit, http => PerMinute(Address(http), signIns));
            o.OnRejected = (context, _) =>
            {
                var wait = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var after) ? after : TimeSpan.FromMinutes(1);
                context.HttpContext.Response.Headers.RetryAfter = ((int)Math.Ceiling(wait.TotalSeconds)).ToString();
                return new ValueTask(Problems.WriteStatusAsync(context.HttpContext));
            };
        });
    }

    private static string Address(HttpContext http) => http.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    private static RateLimitPartition<string> PerMinute(string key, int permits) =>
        RateLimitPartition.GetFixedWindowLimiter(key, _ => new() { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 });

    /// <summary>Behind a proxy (Proxy:Addresses): only its own addresses may say who the caller is and that HTTPS was used.</summary>
    public static IServiceCollection AddProxySupport(this IServiceCollection services, IConfiguration configuration) =>
        services.Configure<ForwardedHeadersOptions>(o =>
        {
            o.KnownIPNetworks.Clear();
            o.KnownProxies.Clear();
            foreach (var address in configuration.GetSection("Proxy:Addresses").Get<string[]>() ?? []) o.KnownProxies.Add(IPAddress.Parse(address));
            o.ForwardedHeaders = o.KnownProxies.Count > 0 ? ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto : ForwardedHeaders.None;
        });

    /// <summary>Unpublished stories: nothing may be cached, framed or read by another site.</summary>
    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app) => app.Use((http, next) =>
    {
        http.Response.OnStarting(() =>
        {
            foreach (var (name, value) in Headers) http.Response.Headers[name] = value;
            return Task.CompletedTask;
        });
        return next(http);
    });

    private static readonly Dictionary<string, StringValues> Headers = new()
    {
        ["Cache-Control"] = "no-store",
        ["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'",
        ["X-Content-Type-Options"] = "nosniff",
        ["X-Frame-Options"] = "DENY",
        ["Referrer-Policy"] = "no-referrer",
        ["Cross-Origin-Resource-Policy"] = "same-site",
    };
}
