# ADR 0003: Editorial workflow as one pure state table; corrections and restores never rewrite history

Status: accepted (phase 3, 2026-12-12)

## Context
Stories move draft → in review → approved → scheduled → published → unpublished. Editors approve, send back,
schedule, publish and unpublish; reporters only submit. Published stories must stay correctable without silently
changing what readers saw. The future .NET Admin.Api must enforce the same rules as the mock, and the UI must show
only the buttons the server will accept.

## Decision
- **One pure module, `src/js/domain/workflow.js`**, holds the transition table (action → from-statuses → to-status →
  permission), input limits and `checkTransition()`. The UI uses it to decide which buttons to show; the mock uses
  the same function to refuse requests (400 unknown action, 403 forbidden / `own_story`, 409 wrong status, 422
  preconditions with field errors). The .NET back end ports this table 1:1 (contract: `TransitionRequest`).
- **Actions:** submit, approve, send_back (comment ≥ 5 chars), schedule (≥ 5 min ahead, ≤ 365 days), unschedule,
  publish (choose approved languages; Persian always), unpublish (reason ≥ 5 chars), restore (unpublished → draft).
  `unschedule` was added to the contract so a scheduled story can go back to approved without a send-back.
- **Four-eyes rule:** nobody approves their own story unless they hold `workflow.override` (chief).
- **Changing approved Persian text** on an approved/scheduled story sends it back to review (Persian awaiting review,
  other approved languages to draft, schedule cleared) and is logged as `article.reopened`. *Why:* what was approved
  must be what is published.
- **Corrections** (replaced in v0.11.0 by [ADR 0008](0008-corrections-second-person.md): they now wait for a second person)**:** a published story opens in correction mode. No autosave; every save needs a public correction note
  (≥ 10 chars), goes live at once, appends to `corrections[]` (shown publicly as "corrected on"), and writes a
  version of kind `correction` plus audit `article.correct`. Chief approval of corrections (`correction.approve`) is
  modelled but not required yet (open question 8).
- **Version restore copies, never rewinds:** the chosen snapshot's text, sections, place, byline, sources and images
  become a **new** version (`kind: restore`, `restoredFrom`). Status is kept; on a published story a correction note
  is required. Older versions are never deleted.
- **Every transition** writes a version of kind `transition` and an audit entry `article.<action>` with
  `{from, to}` and the comment/reason.
- **Scheduling is stored, auto-publish is not connected** (`scheduledPublishing` flag, shown as "Not connected yet"
  next to the scheduled time). The back end's scheduler will publish at `scheduledAt`.

## Consequences
- UI and mock cannot drift: both call the same function, and unit tests cover the table per role.
- The audit log is the single trail for "who did what"; filters (person, action group, story, date range) live in the
  URL so a filtered view can be shared.
- Restores and corrections grow the version list; paging/archiving versions is a back-end concern for later.
