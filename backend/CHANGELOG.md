# Back end changelog

Newest first, with the reason.

## v0.2.0 – 2026-12-23: Phase 2, Admin API

### Built
- All 56 admin operations of the contract, on the services of Phase 1. Stories, language versions, workflow, corrections, versions,
  categories, content types, locations, media details, accounts, roles, direct permissions, audit log, feature flags.
- Sign-in with Microsoft Entra ID (standard OpenID Connect, one organisation only; not connected yet). Invite-only. Two-factor sign-in is a setting of
  each role, on for editor, chief editor and administrator; the Administrator role cannot switch it off.
- A development sign-in with the panel's sample newsroom, which cannot run in production (ADR 0004).
- One policy per permission code, a session cookie closed to scripts, an anti-CSRF token, rate limits, exact CORS origins, security headers.
- The server cleans all story text with `shared/sanitize-policy.json`, the panel's own list.
- An upload is checked by content, size and width, and then answers "not connected": there is no file storage yet. The same goes
  for password reset and machine translation.
- Sessions end after 40 minutes without use and after eight hours at the latest.
- 181 tests. The API tests compare every call with `contracts/openapi.yaml`.

### Changed rules (Fardin's answers, 2026-12-23)
- **A correction needs a second person.** One person writes it, any other editor or the chief editor approves it; readers keep the old text until
  then. No exception for the chief editor. The Editor role gains `correction.approve`. *Why:* a chief-only rule would stop urgent
  corrections, and nobody could approve the chief's own.
- **When approved Persian text changes, approved English and German go back to review.** Languages that are already public stay
  public and are marked "needs checking" until a native reviewer confirms or changes them.

### Decisions
- **Minimal APIs without generated server code.** *Why:* an endpoint is one line around a service. A test makes sure that API and contract match, so nothing
  can drift, and no generator has to be maintained.
- **Permissions are read on every request, never stored in the session** (ADR 0003). *Why:* a deactivation works at once.
- **`listPeople` never contains an address.** *Why:* every signed-in person can call it.
- **Microsoft.Bcl.Cryptography is set to 10.0.16.** *Why:* the OpenID Connect package asks for a version with a known vulnerability.

## v0.1.0 – 2026-12-23: Phase 1, shared core

### Built
- Solution with a core, a data project, two API hosts and two test projects.
- Entities and EF Core mapping for accounts, roles, permissions, direct grants, categories, content types, locations,
  stories with three languages, versions, sources, media, audit log and feature flags.
- Every rule of the brief in `Core/Rules` and `Core/Services`: permissions, story workflow, language approval, corrections,
  breaking news, versions and restore, category tree, locations, accounts, audit.
- Seed: 27 permissions, four roles, six categories, three content types, six locations, nine feature flags. No accounts.
- 99 tests. 816 combinations of action, status, role and ownership are compared with the panel's own rules.

### Decisions
- **Two APIs on one core** (ADR 0001), **EF Core with an in-memory database** (ADR 0002), **permissions computed per
  request** (ADR 0003). Fardin approved the plan on 2026-12-23.
- **Persian text needs a reviewer with Persian as a review language.** The brief asks for native review in every
  language; the panel's mock does not check it for Persian yet.
- **Text is refused while no sanitiser is connected** (Phase 2). *Why:* a forgotten registration must not store raw HTML.
- **Stricter than the panel's mock:** a story stores only the location's id, not its own coordinates; the last active
  top-level category cannot be moved under another; a correction or restore cannot leave public text incomplete; a new
  slug cannot equal another item's permanent id; restoring approved text that is not public yet needs a new approval;
  source links are http(s) only; the audit log never contains an email address.
- **SQLite in tests only.** *Why:* the in-memory provider checks neither foreign keys nor uniqueness.

### Contract (`contracts/openapi.yaml` 0.10.1)
- Fixed two wrongly indented lines: the file was invalid YAML since v0.10.0, so no tool could read it.
- Corrected texts that named old permissions; documented `not_native_reviewer` for approving Persian.
