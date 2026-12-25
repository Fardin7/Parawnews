using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.DataProtection;

namespace ParawNews.Admin.Api.Security;

/// <summary>
/// The keys that encrypt the session cookies. Whoever has them can sign in as anybody, so outside Development they are
/// kept in a folder of our own and encrypted with a certificate. Without this setting ASP.NET Core would choose a place
/// itself, on some servers unencrypted or lost at every restart.
/// </summary>
public static class SessionKeys
{
    public static void AddSessionKeys(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        var settings = configuration.GetSection("SessionKeys");
        var protection = services.AddDataProtection().SetApplicationName("parawnews-admin");
        if (settings["Folder"] is not { Length: > 0 } folder)
        {
            if (environment.IsDevelopment()) return;
            throw new InvalidOperationException("SessionKeys:Folder is missing (backend/README.md).");
        }
        // Windows: a certificate in the store of this computer. Elsewhere: a .pfx file.
        var certificate = settings["CertificateThumbprint"] is { Length: > 0 } thumbprint ? FromStore(thumbprint)
            : settings["CertificateFile"] is { Length: > 0 } file ? X509CertificateLoader.LoadPkcs12FromFile(file, settings["CertificatePassword"])
            : throw new InvalidOperationException("SessionKeys needs CertificateThumbprint or CertificateFile.");
        if (!certificate.HasPrivateKey) throw new InvalidOperationException("The certificate of SessionKeys has no private key that this account may use.");
        protection.PersistKeysToFileSystem(Directory.CreateDirectory(folder)).ProtectKeysWithCertificate(certificate).UnprotectKeysWithAnyCertificate(certificate);
    }

    private static X509Certificate2 FromStore(string thumbprint)
    {
        using var store = new X509Store(StoreName.My, StoreLocation.LocalMachine);
        store.Open(OpenFlags.ReadOnly);
        return store.Certificates.Find(X509FindType.FindByThumbprint, thumbprint, validOnly: false).FirstOrDefault()
            ?? throw new InvalidOperationException("The certificate of SessionKeys:CertificateThumbprint is not in the store of this computer.");
    }
}
