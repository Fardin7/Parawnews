# ADR 0003: Permissions computed per request, closed by default

Status: accepted (2026-12-23). Sign-in itself is open.

## Decision
- 27 fixed permission codes. Roles are data. Effective permissions = active role + direct grants that are neither removed nor
  expired. They are computed for each request (`AccessService.FindActorAsync`), **not** stored in a token, so a removal,
  an expiry or a deactivation works at once.
- `user.manage`, `role.manage` and `article.delete.hard` count only in the Administrator role, even if stored data says otherwise.
- Ownership, native review and four-eyes are rules in the core and need the story, so they cannot live in an attribute only.
- A story the person may not see answers "not found", not "forbidden": its existence is not revealed.
- The Admin API has a fallback policy: an endpoint without its own rule answers 401. Only `/health` is open. Until sign-in exists,
  the authentication handler lets nobody in.

## Alternatives
- **Permissions as token claims:** saves a query per request, but a removed permission would work until the token ends. If the
  query ever costs too much, add a short cache that is cleared on change.

## Consequences
- Identity can be added later without touching the rules: it only has to map a login to a user id
  (`User.ExternalSubjectId`).
