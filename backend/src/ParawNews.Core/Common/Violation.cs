namespace ParawNews.Core.Common;

/// <summary>Kind of refusal. The Admin API maps it to an HTTP status in one place.</summary>
public enum ViolationKind
{
    /// <summary>400: the input is wrong.</summary>
    Validation,
    /// <summary>401: not signed in, or the sign-in was refused.</summary>
    Unauthorized,
    /// <summary>403.</summary>
    Forbidden,
    /// <summary>404. Also used for stories the person may not see, so their existence is not revealed.</summary>
    NotFound,
    /// <summary>409: not possible in the current state.</summary>
    Conflict,
    /// <summary>412: somebody else saved in the meantime.</summary>
    StaleRevision,
    /// <summary>422: something is missing before this step is possible.</summary>
    Preconditions,
    /// <summary>501: planned, but not connected yet.</summary>
    NotConnected,
}

/// <summary>
/// Why a rule refused. <paramref name="Code"/> and the message keys in <paramref name="Errors"/> are the stable codes
/// of contracts/openapi.yaml, the same ones the admin panel translates.
/// </summary>
public sealed record Violation(ViolationKind Kind, string Code, IReadOnlyDictionary<string, string>? Errors = null)
{
    public static Violation Invalid(IReadOnlyDictionary<string, string> errors) => new(ViolationKind.Validation, "validation", errors);
    public static Violation Invalid(string field, string key) => Invalid(new Dictionary<string, string> { [field] = key });
    public static Violation Unauthorized(string code = "unauthorized") => new(ViolationKind.Unauthorized, code);
    public static Violation Forbidden(string code = "forbidden") => new(ViolationKind.Forbidden, code);
    public static Violation NotFound() => new(ViolationKind.NotFound, "not_found");
    public static Violation Conflict(string code) => new(ViolationKind.Conflict, code);
    public static Violation NotConnected() => new(ViolationKind.NotConnected, "not_connected");
    public static Violation Stale() => new(ViolationKind.StaleRevision, "stale_revision");
    public static Violation Missing(IReadOnlyDictionary<string, string> errors, string code = "preconditions_failed") => new(ViolationKind.Preconditions, code, errors);
}

public sealed class DomainException(Violation violation) : Exception(Describe(violation))
{
    public Violation Violation { get; } = violation;

    private static string Describe(Violation v) => v.Errors is { Count: > 0 }
        ? $"{v.Code}: {string.Join(", ", v.Errors.Select(e => $"{e.Key}={e.Value}"))}"
        : v.Code;
}

/// <summary>Collects field errors, then refuses once with all of them.</summary>
public sealed class FieldErrors : Dictionary<string, string>
{
    public Violation? ToViolation() => Count == 0 ? null : Violation.Invalid(this);
}

public static class Guard
{
    public static void ThrowIfRefused(this Violation? violation)
    {
        if (violation is not null) throw new DomainException(violation);
    }

    /// <summary>Optimistic concurrency: null = the caller sent no revision (If-Match is optional in the contract).</summary>
    public static void Revision(int current, int? expected)
    {
        if (expected is not null && expected != current) throw new DomainException(Violation.Stale());
    }
}
