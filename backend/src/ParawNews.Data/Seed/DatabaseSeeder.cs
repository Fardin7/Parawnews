using Microsoft.EntityFrameworkCore;
using ParawNews.Core.Entities;
using ParawNews.Core.Security;

namespace ParawNews.Data.Seed;

/// <summary>
/// Fills an empty database. Safe to run at every start: the permission table follows the code, everything else is only
/// written when its table is empty, so changes made by editors are never overwritten. Creates no accounts.
/// </summary>
public sealed class DatabaseSeeder(ParawNewsDbContext db, TimeProvider clock)
{
    public async Task SeedAsync(CancellationToken ct = default)
    {
        var known = await db.Permissions.Select(p => p.Code).ToListAsync(ct);
        db.Permissions.AddRange(Permissions.All.Select((p, i) => new Permission
        {
            Code = p.Code, Area = p.Area.ToString().ToLowerInvariant(), Name = p.Name with { }, IsDangerous = p.Dangerous, Order = i + 1,
        }).Where(p => !known.Contains(p.Code)));

        if (!await db.Roles.AnyAsync(ct))
            db.Roles.AddRange(SeedRoles.All.Select((r, i) => new Role
            {
                Id = r.Id, Name = r.Name with { }, Description = r.Description with { }, Order = i + 1, RequiresTwoFactor = r.RequiresTwoFactor, CreatedAt = clock.GetUtcNow(),
                Permissions = [.. r.PermissionCodes.Select(c => new RolePermission { RoleId = r.Id, PermissionCode = c })],
            }));
        if (!await db.Sections.AnyAsync(ct)) db.Sections.AddRange(SeedData.Sections());
        if (!await db.ContentTypes.AnyAsync(ct)) db.ContentTypes.AddRange(SeedData.ContentTypes());
        if (!await db.Places.AnyAsync(ct)) db.Places.AddRange(SeedData.Places());
        var flags = await db.FeatureFlags.Select(f => f.Key).ToListAsync(ct);
        db.FeatureFlags.AddRange(SeedData.FeatureFlags().Where(f => !flags.Contains(f.Key)));
        await db.SaveChangesAsync(ct);
    }
}
