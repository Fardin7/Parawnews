# Back end changelog

Newest first, with the reason.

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
