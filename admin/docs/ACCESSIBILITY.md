# Admin panel: accessibility checklist (WCAG 2.2 AA)

Status: completed for v0.6.0 (2026-12-12). Persian (RTL) and English (LTR), phone (360 px) and desktop (1366 px).

**How it was checked**
- **Automated, in the test suite:** `test/browser/a11y.test.mjs` runs axe-core (rules WCAG 2.0 / 2.1 / 2.2 A + AA +
  best practice) on **37 views per run × 4 runs = 148 checks**: login, every screen of every role, and every dialog
  (send back, schedule, publish, unpublish, version, move section, link, image picker, upload, media details, language
  approval, breaking confirmation, section switch, new / edit account), plus the preview. It also fails on sideways page
  scroll and on page errors. Result: **0 violations, 0 sideways scroll**.
- **Keyboard test** in the same file: skip link first, sign in with Tab + Enter, every focus stop has a visible focus
  ring, dialogs take focus and give it back on Escape.
- **Code review:** reduced-motion rule (`02-admin-base.css`), logical CSS properties for RTL, `lang`/`dir` on mixed
  text, live regions for status messages. The 360 px runs also cover reflow (360 px ≈ 400 % zoom of a 1440 px window).
- **Not done yet (needs people):** sessions with screen reader users (NVDA + Firefox, VoiceOver + Safari, TalkBack) and
  the usability check with Maria's team that the brief asks for.

Legend: ✅ pass · ⚠️ pass with a note · ⏳ needs a person / the real back end.

## Perceivable

| Criterion | Result | Evidence / note |
|---|---|---|
| 1.1.1 Non-text content | ✅ | Icons are `aria-hidden`; icon-only buttons have text (`.vh`); images need alt text before review; upload requires Persian alt text |
| 1.3.1 Info and relationships | ✅ | Landmarks (header, nav, main), one `h1` per screen, lists, tables with `th`/caption, fieldsets for check-box groups, labels for every field |
| 1.3.2 Meaningful sequence | ✅ | DOM order = reading order in RTL and LTR (logical CSS properties only) |
| 1.3.4 Orientation | ✅ | No orientation lock |
| 1.3.5 Identify input purpose | ✅ | `autocomplete` on sign-in fields and account e-mail |
| 1.4.1 Use of colour | ✅ | Status badges carry text; errors carry an icon + text; "Not connected yet" has a label, not just grey |
| 1.4.3 Contrast (minimum) | ✅ | Shared tokens; `test/contrast.test.mjs` checks 15 colour pairs (tightest: grey "Not connected yet" text #6B6B6B on #EDEDEB 4.55:1; muted text #4D4D4D on white 8.45:1) |
| 1.4.4 Resize text | ✅ | rem-based type and spacing; layout reflows down to 320 px (see 1.4.10) |
| 1.4.10 Reflow | ✅ | No sideways scroll at 320/360 px on any checked view (automated). **Fixed in phase 6:** the login page scrolled sideways on phones (long "Not connected yet" buttons) |
| 1.4.11 Non-text contrast | ✅ | Focus ring #1F5BD8 5.9:1 on white; breaking icon 3:1 pair in the contrast test; field borders use the strong border token |
| 1.4.12 Text spacing | ✅ | No fixed heights on text containers |
| 1.4.13 Content on hover or focus | ✅ | "Not connected yet" tooltips appear on hover **and** focus, stay while hovered, Escape dismisses. **Fixed in phase 6:** the top-bar tooltip opens towards the page instead of off-screen |

## Operable

| Criterion | Result | Evidence / note |
|---|---|---|
| 2.1.1 Keyboard | ✅ | Every action is a button, link or form control; editor toolbar, dialogs, menu, role switcher work with the keyboard (keyboard test) |
| 2.1.2 No keyboard trap | ✅ | Native `<dialog>` (Escape closes); the editor's Tab leaves the text area |
| 2.1.4 Character key shortcuts | ✅ | Only the editor's standard shortcuts (Ctrl/Cmd + key) while it has focus |
| 2.2.1 Timing adjustable | ⚠️ | Idle sign-out after 30 minutes without input saves open work first and says why on the login page; no warning before it yet. Autosave never interrupts. Open question 19 |
| 2.3.1 Three flashes | ✅ | No flashing; the breaking ticker is static in the panel |
| 2.4.1 Bypass blocks | ✅ | Skip link is the first focus stop (keyboard test) |
| 2.4.2 Page titled | ✅ | `document.title` = "<screen> · ParawNews newsroom", per language |
| 2.4.3 Focus order | ✅ | Focus moves to the `h1` after each navigation, into dialogs on open and back to the opener on close (keyboard test) |
| 2.4.4 Link purpose | ✅ | Row actions have accessible names that include the story title |
| 2.4.6 Headings and labels | ✅ | Plain-language labels; every side box has a heading |
| 2.4.7 Focus visible | ✅ | 3 px blue ring on every focus stop (keyboard test) |
| 2.4.11 Focus not obscured (minimum) | ✅ | **Fixed in phase 5:** the sticky editor bar sat over the top bar; it now starts below it |
| 2.5.3 Label in name | ✅ | Visible text is part of the accessible name |
| 2.5.7 Dragging movements | ✅ | No drag needed: image picking and section moves are buttons; image resizing has a drag handle AND toolbar buttons (smaller / larger / full width) with the size announced |
| 2.5.8 Target size (minimum) | ✅ | 44 × 44 px for main controls; axe target-size rule passes on all views |

## Understandable

| Criterion | Result | Evidence / note |
|---|---|---|
| 3.1.1 Language of page | ✅ | `<html lang dir>` follows the UI language (fa / en) |
| 3.1.2 Language of parts | ✅ | English/German story text carries `lang` + `dir`; mixed Persian/English paragraphs use `dir="auto"` per paragraph |
| 3.2.1 / 3.2.2 On focus / on input | ✅ | No context change on focus; filters apply on submit |
| 3.2.3 / 3.2.4 Consistent navigation and identification | ✅ | One shell; one "Not connected yet" component everywhere (`e2e.test.mjs` checks all of them) |
| 3.2.6 Consistent help | ✅ | First-time hints in the same place; tooltips for unfinished features |
| 3.3.1 Error identification | ✅ | Error summary at the top with links to the fields; field errors next to the field with `aria-invalid` + `aria-describedby` |
| 3.3.2 Labels or instructions | ✅ | Limits shown as counters ("45 of 200"), required fields marked |
| 3.3.3 Error suggestion | ✅ | Messages say what to do ("Add a reason of at least 5 characters") |
| 3.3.4 Error prevention (legal, financial, data) | ✅ | Publish, unpublish, confirm breaking, approve language, deactivate account and section switch all use a confirmation dialog; unpublish/withdraw need a reason |
| 3.3.7 Redundant entry | ✅ | Recovery copy restores unsaved text after a crash; filters stay in the URL |
| 3.3.8 Accessible authentication | ✅ | Paste allowed in password; no cognitive test (real sign-in: ⏳ with the identity provider) |

## Robust

| Criterion | Result | Evidence / note |
|---|---|---|
| 4.1.2 Name, role, value | ✅ | Native controls; the editor surface has `role="textbox"`, `aria-multiline` and a label; "Not connected yet" buttons use `aria-disabled` + `aria-describedby` to stay focusable |
| 4.1.3 Status messages | ✅ | Saved / saving / errors via `role="status"` and an `aria-live` announcer; toasts are announced |

## Open items

1. ⏳ Screen reader sessions (NVDA + Firefox in Persian, VoiceOver, TalkBack) with newsroom staff.
2. ⏳ Usability check with Maria's team: "a first-time user can create and submit an article without help".
3. ⚠️ Idle sign-out warning (2.2.1): add a "You will be signed out in 2 minutes, stay signed in" dialog when the real
   session lifetime is known (open question 19).
4. ⏳ Persian date picker: native date-time field + live Jalali preview today (open question 7).
