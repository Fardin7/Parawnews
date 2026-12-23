# ADR 0003: Permissions computed per request, closed by default

Status: accepted (2026-12-23), completed in Phase 2. Sign-in: [ADR 0004](0004-identity-and-sessions.md).

## Decision
- 27 fixed permission codes. Roles are data. Effective permissions = active role + direct grants that are neither removed nor
  expired. They are computed for each request (`AccessService.FindActorAsync`), **not** stored in a token, so a removal,
  an expiry or a deactivation works at once.
- `user.manage`, `role.manage` and `article.delete.hard` count only in the Administrator role, even if stored data says otherwise.
- Ownership, native review and four-eyes are rules in the core and need the story, so they cannot live in an attribute only.
- A story the person may not see answers "not found", not "forbidden": its existence is not revealed.
- Two gates. The endpoint has a policy, one per permission code, generated from the list. The service then checks again, together
  with ownership and the state of the story. The first gate is cheap and visible; the second one is the rule.
- The Admin API has a fallback policy: an endpoint without its own rule is closed for everybody. Open are only `/health`,
  the two ways to sign in and the password reset. Tests call every endpoint without a session and with every sample role.

## Alternatives
- **Permissions as token claims:** saves a query per request, but a removed permission would work until the token ends. If the
  query ever costs too much, add a short cache that is cleared on change.

## Consequences
- Every request reads the account, its role and its grants.
- `transitionArticle` and similar operations carry several actions, so their policy accepts any of several codes; which one is
  needed for which action is decided in the service.
