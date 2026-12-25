using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Diagnostics;

namespace ParawNews.Public.Api;

// The same shapes as the Admin API, written again on purpose: this host shares no code with the one that can write.

public static class Json
{
    public static void Configure(JsonSerializerOptions options)
    {
        options.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
        options.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower, allowIntegerValues: false));
        options.Converters.Add(new UtcConverter());
    }

    private sealed class UtcConverter : JsonConverter<DateTimeOffset>
    {
        public override DateTimeOffset Read(ref Utf8JsonReader reader, Type type, JsonSerializerOptions options) => reader.GetDateTimeOffset();
        public override void Write(Utf8JsonWriter writer, DateTimeOffset value, JsonSerializerOptions options) => writer.WriteStringValue(value.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture));
    }
}

/// <summary>RFC 9457 with the contract's stable <c>code</c>.</summary>
public static class Problems
{
    private sealed record Problem(string Type, string Title, int Status, string Code, Dictionary<string, string[]>? Errors);

    private static Problem Of(int status, Dictionary<string, string[]>? errors)
    {
        var code = status switch { 400 => "validation", 404 => "not_found", 405 => "method_not_allowed", 410 => "gone", 413 => "too_large", 429 => "too_many_requests", _ => "server_error" };
        return new($"https://paranews.com/problems/{code}", code, status, code, errors);
    }

    public static IResult Result(int status, Dictionary<string, string[]>? errors = null) => Results.Json(Of(status, errors), statusCode: status, contentType: "application/problem+json");

    public static Task WriteAsync(HttpContext http, int status)
    {
        http.Response.StatusCode = status;
        return http.Response.WriteAsJsonAsync(Of(status, null), options: null, contentType: "application/problem+json");
    }

    /// <summary>Kind of error and place in the code. Not the message: SQL Server repeats data in it.</summary>
    private static string Describe(Exception exception)
    {
        var kinds = new List<string>();
        for (var e = exception; e is not null; e = e.InnerException) kinds.Add(e is Microsoft.Data.SqlClient.SqlException sql ? $"{e.GetType().Name} {sql.Number}" : e.GetType().Name);
        return $"{string.Join(" <- ", kinds)}{Environment.NewLine}{exception.StackTrace}";
    }

    public sealed class Handler(ILogger<Handler> logger) : IExceptionHandler
    {
        public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception exception, CancellationToken ct)
        {
            if (exception is OperationCanceledException && http.RequestAborted.IsCancellationRequested) return true;
            if (exception is not BadHttpRequestException) logger.LogError("Unexpected error in {Route}, request {RequestId}: {Error}", (http.Features.Get<IExceptionHandlerFeature>()?.Endpoint as RouteEndpoint)?.RoutePattern.RawText, http.TraceIdentifier, Describe(exception));
            await WriteAsync(http, (exception as BadHttpRequestException)?.StatusCode ?? 500);
            return true;
        }
    }
}
