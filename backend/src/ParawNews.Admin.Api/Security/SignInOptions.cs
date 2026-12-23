namespace ParawNews.Admin.Api.Security;

public enum SignInProvider
{
    /// <summary>Nobody can sign in. The default, so a forgotten setting closes the API instead of opening it.</summary>
    None,
    /// <summary>Microsoft Entra ID, one organisation (tenant).</summary>
    Microsoft,
    /// <summary>Sample accounts without a password. Exists only in a Debug build and only runs on this computer.</summary>
    Development,
}

/// <summary>Section "Authentication". The client secret comes from user secrets or the environment, never from a file in the repository.</summary>
public sealed class SignInOptions
{
    public SignInProvider Provider { get; init; }
    /// <summary>Where the browser returns after signing in at Microsoft: the address of the admin panel.</summary>
    public string PanelUrl { get; init; } = "";
    public MicrosoftSettings Microsoft { get; init; } = new();

    public sealed class MicrosoftSettings
    {
        /// <summary>The "Directory (tenant) ID" of the newsroom's organisation. Accounts of any other organisation cannot even try.</summary>
        public string TenantId { get; init; } = "";
        public string ClientId { get; init; } = "";
        public string ClientSecret { get; init; } = "";
    }
}
