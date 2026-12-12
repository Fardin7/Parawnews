# ADR 0005: Breaking lane, media library, sections + users, preview with the public templates

Status: accepted (phase 5, 2026-12-12)

## Context
The brief asks for a fast breaking-news lane that still needs the chief editor's confirmation before the ticker
shows it, a media library with required alt text / caption / credit, sections with counts (administrator switches
them on and off), user and role management for the administrator, and an exact preview with the public site's
templates on desktop and phone in every language. No file storage, email or real sign-in exists yet; nothing may be
hard-deleted from normal screens; unpublished text must not leave the system.

## Decision
- **Breaking lane** (`domain/breaking.js`, used by UI and mock). Flag + ticker text (fa required, en/de optional,
  max 90 characters) are saved from their own box and need **no correction note** on a published story (they are not
  story text). The **chief editor confirms** (`confirmBreaking`, check box "I checked text, time and sources");
  preconditions: Persian ticker text, at least one public source, flag time. **Changing the ticker text resets the
  confirmation.** A confirmed item leaves the ticker only through **`withdrawBreaking`** (new operation, editors and
  chief, reason required, audit log); the story itself stays. The ticker shows an item only while it is **confirmed
  AND published (live) in that language with a label there** (`tickerItem`, mirrored by mock `getBreaking`), so it
  never links to an unpublished page or shows unreviewed text. New permission `breaking.withdraw` (editor, chief).
- **Media library** (`domain/media-rules.js`). Edit alt / caption per language + credit (`updateMedia`), archive /
  restore (never delete; stories keep archived images). Upload: file type by **magic bytes** + extension + MIME,
  max 10 MB, min 800 px wide (decoded with `createImageBitmap`), Persian alt (>= 5) + caption + credit required.
  The mock runs the same checks, then answers **501 not_connected (`fileStorage`)**; the screen says "All checks
  passed. The image was not saved". The preview uses a `blob:` URL; the file never leaves the browser.
- **Sections:** counts link to the filtered articles list (published / taken off / all); publishing stays in the
  story's workflow bar. Only the administrator activates / deactivates (confirm dialog, audit). Inactive = not
  selectable for new stories; existing stories keep it.
- **Users** (`domain/accounts.js`): list + filters, create (no invitation: `emailNotifications` "Not connected yet",
  audit says "no invitation sent"), change role / review languages / active. Guards on both sides: no own role change
  or self-deactivation (`self_lockout`), last active administrator stays (`last_admin`). Deactivation ends sessions.
  **Hard delete** (`hardDeleteUser`, `hardDeleteArticle`) exists in the mock for the administrator only, with a
  reason, and **no screen offers it**; a person with stories cannot be hard-deleted (`in_use`), a published story must
  be unpublished first.
- **Preview = the public templates themselves.** `parawnews/src/templates/pages.mjs` gained `articleView(ctx, story,
  view)`; `article()` calls it with no options, and the public pages stay **byte-identical** (rebuild diff + unit test
  against the committed `dist/fa/article-c1.html`). `admin/build.mjs` copies the templates into
  `dist/js/preview/tpl/` and swaps the single Node-only line (JSON loading) for a generated `data.js`; it fails the
  build if that line changes. The public CSS/fonts/images/script are copied from `parawnews/dist/assets`.
  `preview.html` runs in a same-origin iframe, reads the **saved** story through the same API layer, maps it with
  `preview/preview-model.js` (public sources only, hidden byline stays hidden, sanitised body) and swaps its own
  document for the result. Links inside do nothing. Desktop = full width, phone = 390 px; FA/EN/DE with `dir`.
  The editor saves pending edits before opening it.
- **CSP:** the panel keeps `style-src 'self'`. `preview.html` has its own policy with `style-src 'self'
  'unsafe-inline'` because the public templates use a few inline `style` attributes; scripts stay `'self'` only,
  `connect-src 'none'`, `form-action 'none'`.

## Consequences
- Back end: implement `confirmBreaking`, `withdrawBreaking`, `getBreaking` with the same rules; storage endpoint
  re-checks files (magic bytes, size, EXIF/GPS strip, re-encode); users/sections endpoints enforce the guards.
- Preview depends on `parawnews/dist` being built (it is committed). If the public templates change their data
  loading, the admin build stops with a clear error instead of shipping a broken preview.
- Unpublished stories show the preview time as "Published"; a notice above the frame says it is not on the site.
