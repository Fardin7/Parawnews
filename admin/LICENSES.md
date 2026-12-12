# Third-party code in the admin panel

Shipped to the browser (inside `src/vendor/editor-vendor.js`, licence texts kept at the end of the file):

| Package | Version | Licence |
|---|---|---|
| @tiptap/core | 3.35.2 | MIT |
| @tiptap/pm (ProseMirror: model, state, view, transform, commands, keymap, history, schema-list, gapcursor, dropcursor, inputrules) | 3.35.2 | MIT |
| @tiptap/starter-kit (+ the extensions it bundles) | 3.35.2 | MIT |
| @tiptap/extension-placeholder | 3.35.2 | MIT |
| dompurify | 3.5.1 | MPL-2.0 OR Apache-2.0 (used under Apache-2.0) |

Build-time only (not shipped): esbuild 0.28.2 (MIT). Test-time only, not a dependency: Playwright (Apache-2.0),
axe-core for manual accessibility runs (MPL-2.0).

Fonts come from `../shared/fonts/` (SIL OFL 1.1, see the public site). No paid or "Pro" TipTap extensions, no
cloud services.
