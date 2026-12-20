# ADR 0007: Permission model: fixed permission list, roles as data, direct grants, invite-only accounts

Status: accepted (v0.10.0, 2026-12-20, addendum v4 to the admin brief)

## Context
Until v0.9.0 roles were names with a hard-coded role → permission matrix in `config/permissions.js`. Hedi asked that the
administrator can define what each role may do, and give one person a few extra permissions without changing the
role for everyone. Decisions from the addendum (Hedi, Nadia, Elena, Priya): one role per user; a role is a set of
permissions; direct permissions on top; the permission list is fixed; three dangerous permissions stay with the
Administrator role; every grant and removal has a written reason; grants may expire; editing a role says how many people
it affects; invite-only access; the front end hides buttons only as a convenience, the server is the gatekeeper.

## Decision
1. **One fixed list** of 27 permission codes in 7 areas (`PERMISSION_LIST` in `config/permissions.js`, frozen; the
   contract's `PermissionCode` enum is the same list; a unit test compares them and checks every `x-permission`).
   Fardin approved the proposed list **plus four codes** that keep v3 behaviour: `correction.approve`,
   `workflow.override` (chief editor), `breaking.withdraw` (editors take items off the ticker),
   `source.confidential.view` (editors + chief, not administrators). Older internal codes were folded in:
   view own / dashboard / media library / version history = every signed-in user; move a story between categories and
   restore a version = `article.edit.any`; send back = `article.review`; bring back an unpublished story =
   `article.unpublish`; flag breaking = whoever may edit the story; settings = `role.manage`; hard delete =
   `article.delete.hard`; `section/contentType/place.manage` = `category/contenttype/location.manage`.
2. **Roles are data** (`db.roles`: id = permanent slug, names FA/EN/DE, description, `permissionCodes`, active, order).
   Seed roles reporter / editor / chief / admin reproduce v0.9.0 exactly. Never deleted; deactivation is refused for the
   Administrator role and for any role that active or invited users have.
3. **Dangerous permissions** `user.manage`, `role.manage`, `article.delete.hard`: only in the Administrator role (which
   always keeps all three), never in another role, never as a direct grant. `effectivePermissions` drops them outside the
   Administrator role even if stored data contains them (defence in depth).
4. **Direct grants** (`UserPermissionGrant`): reason required (5–1000 chars), optional `expiresAt` (end of the chosen day,
   Tehran time; at most one year). A grant the role already gives, or a second active grant of the same code, is refused.
   Removal sets `removedBy/At/removalReason`; records are never deleted. State is derived: active / expired / removed.
5. **Effective permissions = role (if active) + active direct grants**, computed server-side (`domain/access.js`, used by
   the mock on every call, so expiry takes effect without a job). `GET /auth/me` and `GET /me/permissions` return them;
   screens call one helper, `can(code)` in `state.js` (wraps the pure `can(user, code)`). It fails closed.
6. **Invite-only accounts**: `status` invited → active (first sign-in) → deactivated (reason; access stops at once,
   also for an open session); reactivation returns to active, or invited if the person never signed in. Email is unique
   and stored lowercase. Role changes need a reason. The last ACTIVE administrator cannot be deactivated or lose the role
   (an invited administrator does not count).
7. **UI**: the menu item becomes "Users and roles" with tabs Users / Roles / Direct grants and a profile page per user;
   the left menu does not grow. Direct permissions are a checklist grouped by area: role permissions pre-ticked and
   locked, dangerous ones visible but locked with a visible explanation (and a title tooltip), ticking opens a
   reason + expiry dialog, unticking a removal dialog. Role edits that change permissions open a confirmation dialog
   "This changes permissions for N users" with the added/removed list and a reason.
8. **Login**: "Sign in with Google" visible, disabled, "Not connected yet", behind the provider-neutral flag
   `externalSignIn` (the identity provider is still open); text "Only invited accounts can sign in"; display-only
   two-factor note behind `twoFactorAuth`.
9. **Demo**: Kian (reporter) has one direct grant, `media.manage` (30 days), so the role switcher shows a journalist who
   sees Archive / Restore in the media library; Arash has an expired grant so the report shows both states.
10. **Data**: mock schema 3 → 4 (`role` → `roleId`, `status`, `roles`, `grants`, Kian added); nothing is wiped.

## Consequences
- The C# Admin.Api must store roles, role-permission links and grants, compute effective permissions per request
  (including expiry), and apply `domain/access.js` + `domain/accounts.js` rules. Until then: **server-side, not built yet**.
- Custom roles work everywhere because screens and domain rules check permission codes, never role names (the authors
  filter uses `article.create`, the reviewer list `translation.approve`).
- Open (OPEN-QUESTIONS 28–32): final list (Maria), identity provider (Hedi, Elena), lighter login for reporters, which
  permissions may expire, invitation email.
