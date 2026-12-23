using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

/// <summary>What the sign-in proved about a person. Provider-neutral: any provider is turned into this.</summary>
/// <param name="Email">Verified by the provider; the host must refuse unverified ones.</param>
/// <param name="Subject">The person's permanent id there, with its issuer. Null only for the development sign-in.</param>
public sealed record ExternalIdentity(string Email, string? Subject, bool HasTwoFactor);

/// <summary>Invite-only: a sign-in at the provider opens nothing unless an administrator registered the address.</summary>
public sealed class SessionService(IUserRepository users, IRoleRepository roles, IUnitOfWork unit, AuditWriter audit, TimeProvider clock)
{
    /// <summary>Every refusal except the missing second factor looks the same, so nobody can find out who has an account.</summary>
    public async Task<User> SignInAsync(ExternalIdentity identity, CancellationToken ct = default)
    {
        var all = await users.ListAsync(ct);
        var email = AccountRules.NormalizeEmail(identity.Email);
        // Once linked, only the same account at the provider counts: a reassigned address must not inherit an account.
        var user = all.FirstOrDefault(u => identity.Subject is not null && u.ExternalSubjectId == identity.Subject)
            ?? all.FirstOrDefault(u => email.Length > 0 && u.Email == email && (identity.Subject is null || u.ExternalSubjectId is null));
        if (user is null || user.Status == UserStatus.Deactivated) throw new DomainException(Violation.Unauthorized("invalid_credentials"));
        var role = (await roles.ListAsync(ct)).FirstOrDefault(r => r.Id == user.RoleId);
        if (role is null or { RequiresTwoFactor: true } && !identity.HasTwoFactor) throw new DomainException(Violation.Forbidden("two_factor_required"));

        var now = clock.GetUtcNow();
        var self = AccessRules.ToActor(user, role, now);
        user.ExternalSubjectId ??= identity.Subject;
        user.LastSeenAt = now;
        if (user.Status == UserStatus.Invited)
        {
            user.Status = UserStatus.Active;
            user.FirstSignInAt = now;
            user.Revision++;
            audit.Write(self, "user.firstSignIn", "user", user.Id.ToString(), "Invitation accepted: first sign-in");
        }
        audit.Write(self, "session.login", "session", user.Id.ToString(), "Signed in");
        await unit.SaveChangesAsync(ct);
        return user;
    }

    public async Task SignOutAsync(Actor actor, CancellationToken ct = default)
    {
        audit.Write(actor, "session.logout", "session", actor.UserId.ToString(), "Signed out");
        await unit.SaveChangesAsync(ct);
    }
}
