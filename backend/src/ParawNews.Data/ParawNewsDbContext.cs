using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;

namespace ParawNews.Data;

/// <summary>Data only: no business rule and no permission check belongs here.</summary>
public sealed class ParawNewsDbContext(DbContextOptions<ParawNewsDbContext> options) : DbContext(options), IUnitOfWork
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<Permission> Permissions => Set<Permission>();
    public DbSet<UserPermissionGrant> UserPermissionGrants => Set<UserPermissionGrant>();
    public DbSet<Section> Sections => Set<Section>();
    public DbSet<ContentType> ContentTypes => Set<ContentType>();
    public DbSet<Place> Places => Set<Place>();
    public DbSet<Article> Articles => Set<Article>();
    public DbSet<ArticleVersion> ArticleVersions => Set<ArticleVersion>();
    public DbSet<MediaAsset> Media => Set<MediaAsset>();
    public DbSet<AuditLogEntry> AuditLog => Set<AuditLogEntry>();
    public DbSet<FeatureFlag> FeatureFlags => Set<FeatureFlag>();

    protected override void ConfigureConventions(ModelConfigurationBuilder builder)
    {
        // Readable values in the database, and times as plain UTC so that every engine can sort and compare them.
        builder.Properties<Enum>().HaveConversion<string>().HaveMaxLength(40);
        builder.Properties<DateTimeOffset>().HaveConversion<UtcConverter>();
    }

    protected override void OnModelCreating(ModelBuilder builder) => builder.ApplyConfigurationsFromAssembly(typeof(ParawNewsDbContext).Assembly);

    async Task IUnitOfWork.SaveChangesAsync(CancellationToken ct)
    {
        try { await SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new DomainException(Violation.Stale()); }
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        RefuseHistoryChanges();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        RefuseHistoryChanges();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    /// <summary>Second lock behind IAuditLog: the audit log is append-only and a version is never edited.</summary>
    private void RefuseHistoryChanges()
    {
        ChangeTracker.DetectChanges();
        if (ChangeTracker.Entries<AuditLogEntry>().Any(e => e.State is EntityState.Modified or EntityState.Deleted))
            throw new InvalidOperationException("The audit log is append-only.");
        if (ChangeTracker.Entries<ArticleVersion>().Any(e => e.State is EntityState.Modified))
            throw new InvalidOperationException("Versions are never changed; restore copies them into a new version.");
    }

    private sealed class UtcConverter() : ValueConverter<DateTimeOffset, DateTime>(
        v => v.UtcDateTime, v => new DateTimeOffset(DateTime.SpecifyKind(v, DateTimeKind.Utc)));
}

internal static class MappingExtensions
{
    /// <summary>FA/EN/DE in three columns. Owned types: EF Core 10 complex types fail on the in-memory provider.</summary>
    public static void Localized<T>(this EntityTypeBuilder<T> builder, System.Linq.Expressions.Expression<Func<T, LocalizedText?>> text, int maxLength) where T : class
    {
        builder.OwnsOne(text, t =>
        {
            t.Property(x => x.Fa).HasMaxLength(maxLength);
            t.Property(x => x.En).HasMaxLength(maxLength);
            t.Property(x => x.De).HasMaxLength(maxLength);
        });
        builder.Navigation(text).IsRequired();
    }

    public static void Revisioned<T>(this EntityTypeBuilder<T> builder, System.Linq.Expressions.Expression<Func<T, int>> revision) where T : class =>
        builder.Property(revision).IsConcurrencyToken();
}
