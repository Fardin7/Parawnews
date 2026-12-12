# ADR 0002: Editor = TipTap open-source core, one sanitiser allow-list, structured boxes

Status: accepted (phase 2, 2026-12-12)

## Context
Reporters write in Persian (RTL) with English names and quotes, often pasting from Word or Google Docs. Key points
(3 lines) and sources are required editorial fields. Unpublished text and sources are sensitive. The local
machine cannot reach the npm registry. CSP is `default-src 'self'` with no inline styles or scripts.

## Decision
- TipTap 3 open-source core (MIT) on ProseMirror; StarterKit with headings 2–3, no code/strike/underline/rules.
- Custom nodes: `keyPoints` (exactly 3 `keyPoint` lines, no marks), `sources` (lines with links only), `figure`
  (media-library image + caption + credit). Document schema: `keyPoints block+ sources`.
- Saved as structured data: `translation.keyPoints[3]`, `translation.bodyHtml` (body only), `article.sources[]`.
  Confidential sources are never in the document.
- Sanitising: `shared/sanitize-policy.json` drives DOMPurify on paste, on save and on load. The back end must
  re-sanitise with the same list (the client is not a security boundary).
- Paste: `transformPastedHTML` → `cleanPastedHtml` (inert DOMParser document, structure kept, styles dropped,
  text untouched) → sanitiser.
- Bundle: esbuild into one committed ES module, dynamically imported by the editor screen only.
- `injectCSS: false`; ProseMirror base CSS copied into `css/05-editor.css` (CSP).

## Consequences
- + No network or paid service needed; same rules front and back; Persian text is byte-preserved.
- + Changing TipTap needs `npm install && npm run vendor` on a machine with registry access.
- − Pasting mid-paragraph merges the first pasted block into that paragraph (standard editor behaviour).
- − Chromium logs a CSP report when pasted HTML contains inline handlers (`onerror=`), even though the cleaning
  documents are inert and nothing runs; the browser test asserts no handler executes.
- Rejected: Quill/Lexical (weaker RTL per paragraph or larger API change), contenteditable by hand (paste and
  undo would be rebuilt from scratch), TipTap Pro / collaboration (paid, cloud).
