using Microsoft.AspNetCore.Diagnostics;
using ParawNews.Core.Common;

namespace ParawNews.Admin.Api.Http;

/// <summary>RFC 9457 with the contract's stable <c>code</c>. The only place that knows HTTP statuses for refusals.</summary>
public static class Problems
{
    public static int StatusOf(ViolationKind kind) => kind switch
    {
        ViolationKind.Validation => 400,
        ViolationKind.Unauthorized => 401,
        ViolationKind.Forbidden => 403,
        ViolationKind.NotFound => 404,
        ViolationKind.Conflict => 409,
        ViolationKind.StaleRevision => 412,
        ViolationKind.Preconditions => 422,
        ViolationKind.NotConnected => 501,
        _ => 500,
    };

    public static Task WriteAsync(HttpContext http, int status, string code, IReadOnlyDictionary<string, string>? errors = null)
    {
        http.Response.StatusCode = status;
        return http.Response.WriteAsJsonAsync(new Problem($"https://paranews.com/problems/{code}", code, status, code, errors?.ToDictionary(e => e.Key, e => new[] { e.Value })),
            options: null, contentType: "application/problem+json");
    }

    public static Task WriteAsync(HttpContext http, Violation violation) => WriteAsync(http, StatusOf(violation.Kind), violation.Code, violation.Errors);

    /// <summary>A body for refusals that come from the framework (authorisation, routing, unreadable JSON).</summary>
    public static Task WriteStatusAsync(HttpContext http) => WriteAsync(http, http.Response.StatusCode, CodeOf(http.Response.StatusCode));

    private static string CodeOf(int status) => status switch
    {
        400 => "validation",
        401 => "unauthorized",
        403 => "forbidden",
        404 => "not_found",
        405 => "method_not_allowed",
        413 => "too_large",
        415 => "unsupported_media_type",
        429 => "too_many_requests",
        _ => "server_error",
    };

    private sealed record Problem(string Type, string Title, int Status, string Code, Dictionary<string, string[]>? Errors);

    public sealed class Handler(ILogger<Handler> logger) : IExceptionHandler
    {
        public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception exception, CancellationToken ct)
        {
            switch (exception)
            {
                case DomainException refused:
                    await WriteAsync(http, refused.Violation);
                    return true;
                case BadHttpRequestException bad:
                    http.Response.StatusCode = bad.StatusCode;
                    await WriteStatusAsync(http);
                    return true;
                case OperationCanceledException when http.RequestAborted.IsCancellationRequested:
                    return true;
                default:
                    // The route only: addresses with ids or search words can say too much about unpublished work.
                    logger.LogError(exception, "Unexpected error in {Endpoint}", http.GetEndpoint()?.DisplayName);
                    await WriteAsync(http, 500, "server_error");
                    return true;
            }
        }
    }
}
