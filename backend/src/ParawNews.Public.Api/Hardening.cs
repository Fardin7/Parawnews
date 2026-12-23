using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;

namespace ParawNews.Public.Api;

public static class Hardening
{
    public const string AnswerCache = "published";

    /// <summary>
    /// Answers with content are kept in this process for Cache:Seconds (60). That is also the longest time a story stays
    /// readable after it was taken down. Errors are never kept, so a new story appears at once.
    /// </summary>
    public static IServiceCollection AddAnswerCache(this IServiceCollection services, IConfiguration configuration) => services.AddOutputCache(o =>
    {
        var seconds = configuration.GetValue("Cache:Seconds", 60);
        o.AddPolicy(AnswerCache, p => _ = seconds > 0
            ? p.Expire(TimeSpan.FromSeconds(seconds)).SetVaryByQuery("lang", "section", "place", "page", "pageSize").SetVaryByHost(false)
            : p.NoCache());
    });

    /// <summary>Per network address. Generous: the build of the site asks once per story.</summary>
    public static IServiceCollection AddRequestLimit(this IServiceCollection services, IConfiguration configuration)
    {
        var permits = configuration.GetValue("RateLimits:RequestsPerMinute", 1200);
        return services.AddRateLimiter(o =>
        {
            o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http => RateLimitPartition.GetFixedWindowLimiter(
                http.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new() { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            o.OnRejected = (context, _) =>
            {
                var wait = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var after) ? after : TimeSpan.FromMinutes(1);
                context.HttpContext.Response.Headers.RetryAfter = ((int)Math.Ceiling(wait.TotalSeconds)).ToString();
                return new ValueTask(Problems.WriteAsync(context.HttpContext, 429));
            };
        });
    }

    /// <summary>Behind a proxy (Proxy:Addresses): only its own addresses may say who the caller is and that HTTPS was used.</summary>
    public static IServiceCollection AddProxySupport(this IServiceCollection services, IConfiguration configuration) =>
        services.Configure<ForwardedHeadersOptions>(o =>
        {
            o.KnownIPNetworks.Clear();
            o.KnownProxies.Clear();
            foreach (var address in configuration.GetSection("Proxy:Addresses").Get<string[]>() ?? []) o.KnownProxies.Add(IPAddress.Parse(address));
            o.ForwardedHeaders = o.KnownProxies.Count > 0 ? ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto : ForwardedHeaders.None;
        });

    /// <summary>
    /// No CORS header at all: the site is built from this API, browsers do not call it. "no-cache" keeps other caches
    /// from adding their own waiting time to ours.
    /// </summary>
    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app) => app.Use((http, next) =>
    {
        http.Response.OnStarting(() =>
        {
            var headers = http.Response.Headers;
            headers.CacheControl = "no-cache";
            headers.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'";
            headers.XContentTypeOptions = "nosniff";
            headers.XFrameOptions = "DENY";
            headers["Referrer-Policy"] = "no-referrer";
            headers["Cross-Origin-Resource-Policy"] = "same-site";
            return Task.CompletedTask;
        });
        return next(http);
    });
}
