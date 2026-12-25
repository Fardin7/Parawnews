using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;

namespace ParawNews.Data.Configurations;

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> b)
    {
        b.Property(x => x.Id).ValueGeneratedNever();
        b.Localized(x => x.DisplayName, AccountRules.NameMax);
        b.Property(x => x.SealedEmail).HasMaxLength(1200); // 200 characters of UTF-8, encrypted, as base64
        b.Property(x => x.EmailFingerprint).HasMaxLength(64);
        b.HasIndex(x => x.EmailFingerprint).IsUnique();
        b.Property(x => x.ExternalSubjectId).HasMaxLength(200);
        b.HasIndex(x => x.ExternalSubjectId).IsUnique();
        b.PrimitiveCollection(x => x.ReviewLanguages).ElementType().HasConversion<string>();
        b.HasOne(x => x.Role).WithMany().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Restrict);
        b.HasMany(x => x.Grants).WithOne().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        b.Revisioned(x => x.Revision);
    }
}

internal sealed class RoleConfiguration : IEntityTypeConfiguration<Role>
{
    public void Configure(EntityTypeBuilder<Role> b)
    {
        b.Property(x => x.Id).HasMaxLength(TaxonomyRules.SlugMax);
        b.Localized(x => x.Name, TaxonomyRules.NameMax);
        b.Localized(x => x.Description, Core.Services.RoleService.DescriptionMax);
        b.HasMany(x => x.Permissions).WithOne().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Cascade);
        b.Revisioned(x => x.Revision);
    }
}

internal sealed class PermissionConfiguration : IEntityTypeConfiguration<Permission>
{
    public void Configure(EntityTypeBuilder<Permission> b)
    {
        b.HasKey(x => x.Code);
        b.Property(x => x.Code).HasMaxLength(60);
        b.Property(x => x.Area).HasMaxLength(40);
        b.Localized(x => x.Name, 200);
    }
}

internal sealed class RolePermissionConfiguration : IEntityTypeConfiguration<RolePermission>
{
    public void Configure(EntityTypeBuilder<RolePermission> b)
    {
        b.HasKey(x => new { x.RoleId, x.PermissionCode });
        b.HasOne<Permission>().WithMany().HasForeignKey(x => x.PermissionCode).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class UserPermissionGrantConfiguration : IEntityTypeConfiguration<UserPermissionGrant>
{
    public void Configure(EntityTypeBuilder<UserPermissionGrant> b)
    {
        b.Property(x => x.Id).ValueGeneratedNever();
        b.Property(x => x.Reason).HasMaxLength(TextRules.ReasonMax);
        b.Property(x => x.RemovalReason).HasMaxLength(TextRules.ReasonMax);
        b.HasOne<Permission>().WithMany().HasForeignKey(x => x.PermissionCode).OnDelete(DeleteBehavior.Restrict);
    }
}
