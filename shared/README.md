# Shared between the public site and the admin panel

- `css/01-tokens.css`: design tokens (colours with contrast ratios, type scale, spacing, layout). Both builds put it
  first in their concatenated CSS. Change it once; rebuild both `parawnews/` and `admin/`.
- `fonts/`: self-hosted Inter, Source Serif 4, Vazirmatn (SIL OFL 1.1, licences included). Copied to `assets/fonts/` by both builds.
- `sanitize-policy.json`: the one allow-list for article rich text, for the front end (DOMPurify) and the future .NET back end.

Any new colour pair must pass contrast checks (`parawnews/tools/contrast.mjs`, `admin/test/contrast.test.mjs`) and be listed in `parawnews/docs/SPEC.md` §1.2.
