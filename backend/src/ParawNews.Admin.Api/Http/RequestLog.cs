using Microsoft.AspNetCore.Diagnostics;
using Microsoft.Data.SqlClient;
using ParawNews.Admin.Api.Security;

namespace ParawNews.Admin.Api.Http;

/// <summary>
/// What the technical log may hold: route pattern, status, account id, request number. Never an address with ids or search
/// words, a request body, a name, an email address or the message of an exception, because SQL Server puts the refused
/// text into its messages. Who did what in the newsroom is in the audit log.
/// </summary>
public static partial class RequestLog
{
    public const string Header = "X-Request-Id";

    /// <summary>Refused and failed requests. The number is also in the answer, so that a person can report it.</summary>
    public static IApplicationBuilder UseRequestLog(this IApplicationBuilder app) => app.Use(async (http, next) =>
    {
        http.Response.Headers[Header] = http.TraceIdentifier;
        http.Response.OnStarting(() => { http.Response.Headers[Header] = http.TraceIdentifier; return Task.CompletedTask; }); // the error handler clears headers
        await next(http);
        if (http.Response.StatusCode is 401 or 403 or 429)
            Refused(http.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("ParawNews.Requests"), http.Response.StatusCode, http.Request.Method, Route(http), http.FindActor()?.UserId, http.TraceIdentifier);
    });

    /// <summary>The error handler takes the endpoint off the request and keeps it in a feature.</summary>
    public static string Route(HttpContext http) =>
        ((http.GetEndpoint() ?? http.Features.Get<IExceptionHandlerFeature>()?.Endpoint) as RouteEndpoint)?.RoutePattern.RawText ?? "no route";

    /// <summary>Kind of error and place in the code, without its message.</summary>
    public static string Describe(Exception exception)
    {
        var kinds = new List<string>();
        for (var e = exception; e is not null; e = e.InnerException) kinds.Add(e is SqlException sql ? $"{e.GetType().Name} {sql.Number}" : e.GetType().Name);
        return $"{string.Join(" <- ", kinds)}{Environment.NewLine}{exception.StackTrace}";
    }

    [LoggerMessage(LogLevel.Warning, "Refused {Status} {Method} {Route} person {Person} request {RequestId}")]
    private static partial void Refused(ILogger logger, int status, string method, string route, Guid? person, string requestId);

    [LoggerMessage(LogLevel.Warning, "Sign-in at the provider refused: {Code}, request {RequestId}")]
    public static partial void SignInRefused(ILogger logger, string code, string requestId);

    [LoggerMessage(LogLevel.Error, "Unexpected error in {Route}, request {RequestId}: {Error}")]
    public static partial void Unexpected(ILogger logger, string route, string requestId, string error);
}
