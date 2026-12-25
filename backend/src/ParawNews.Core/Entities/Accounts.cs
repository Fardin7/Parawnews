using ParawNews.Core.Common;

namespace ParawNews.Core.Entities;

/// <summary>Invited until the first sign-in. Never deleted on normal screens, only deactivated.</summary>
public enum UserStatus { Invited, Active, Deactivated }

public sealed class User
{
    public Guid Id { get; set; }
    public LocalizedText DisplayName { get; set; } = new();
    /// <summary>Sensitive: administrators only, encrypted (EmailVault). Never written to logs or the audit log.</summary>
    public string SealedEmail { get; set; } = "";
    /// <summary>Finds the account at sign-in without knowing the address. Unique.</summary>
    public string EmailFingerprint { get; set; } = "";
    /// <summary>The account's id at the identity provider, set at the first sign-in there. From then on the address alone is not enough.</summary>
    public string? ExternalSubjectId { get; set; }
    public string RoleId { get; set; } = "";
    public Role? Role { get; set; }
    public UserStatus Status { get; set; }
    /// <summary>Languages this person may approve as a native reviewer.</summary>
    public List<Language> ReviewLanguages { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? InvitedAt { get; set; }
    public Guid? InvitedById { get; set; }
    public DateTimeOffset? FirstSignInAt { get; set; }
    public DateTimeOffset? LastSeenAt { get; set; }
    public int Revision { get; set; } = 1;
    public List<UserPermissionGrant> Grants { get; set; } = [];
}

public sealed class Role
{
    /// <summary>The slug at creation; permanent.</summary>
    public string Id { get; set; } = "";
    public LocalizedText Name { get; set; } = new();
    public LocalizedText Description { get; set; } = new();
    public bool IsActive { get; set; } = true;
    /// <summary>People with this role can only work after a two-factor sign-in. Always on for the Administrator role.</summary>
    public bool RequiresTwoFactor { get; set; } = true;
    public int Order { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public int Revision { get; set; } = 1;
    public List<RolePermission> Permissions { get; set; } = [];
}

/// <summary>One row per code of the fixed list, so that links to it can be real foreign keys.</summary>
public sealed class Permission
{
    public string Code { get; set; } = "";
    public string Area { get; set; } = "";
    public LocalizedText Name { get; set; } = new();
    public bool IsDangerous { get; set; }
    public int Order { get; set; }
}

public sealed class RolePermission
{
    public string RoleId { get; set; } = "";
    public string PermissionCode { get; set; } = "";
}

/// <summary>A direct permission on top of the role. Removing it keeps the record.</summary>
public sealed class UserPermissionGrant
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string PermissionCode { get; set; } = "";
    public string Reason { get; set; } = "";
    public Guid GrantedById { get; set; }
    public DateTimeOffset GrantedAt { get; set; }
    public DateTimeOffset? ExpiresAt { get; set; }
    public Guid? RemovedById { get; set; }
    public DateTimeOffset? RemovedAt { get; set; }
    public string? RemovalReason { get; set; }
}
