using ParawNews.Core.Common;

namespace ParawNews.Core.Entities;

public enum MediaStatus { Active, Archived }

public sealed class MediaAsset
{
    public Guid Id { get; set; }
    public string Url { get; set; } = "";
    public string FileName { get; set; } = "";
    public string MimeType { get; set; } = "";
    public long SizeBytes { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public LocalizedText Alt { get; set; } = new();
    public LocalizedText Caption { get; set; } = new();
    public string Credit { get; set; } = "";
    public MediaStatus Status { get; set; }
    public Guid UploadedById { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public int Revision { get; set; } = 1;
}

/// <summary>Who, when, what and why. Append-only: IAuditLog has no update or delete, and the DbContext refuses both.</summary>
public sealed class AuditLogEntry
{
    public Guid Id { get; set; }
    public DateTimeOffset At { get; set; }
    /// <summary>No foreign key: the entry outlives the account and the record it is about.</summary>
    public Guid ActorId { get; set; }
    public string ActorRoleId { get; set; } = "";
    public string Action { get; set; } = "";
    public string EntityType { get; set; } = "";
    public string EntityId { get; set; } = "";
    public string Summary { get; set; } = "";
    public string? Reason { get; set; }
}

/// <summary>Unfinished integrations. Off = the operation answers "not connected".</summary>
public sealed class FeatureFlag
{
    public string Key { get; set; } = "";
    public bool IsEnabled { get; set; }
    public string PlannedFor { get; set; } = "";
}
