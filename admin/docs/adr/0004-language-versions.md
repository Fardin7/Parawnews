# ADR 0004: Language versions with their own status, native-reviewer approval and side-by-side review

Status: accepted (phase 4, 2026-12-12)

## Context
Persian is the source. English and German are written from it by hand (pasted from outside tools for now). Every
language needs approval by a native speaker before it is published; tool translations are never published unreviewed.
Automatic translation is planned but not connected, and unpublished text must never leave the browser/back end.

## Decision
- **Own status per language** (`not_started → draft → awaiting_review → approved`) in `ArticleTranslation`. Persian's
  status follows the article workflow (ADR 0003); English/German use `transitionTranslation`
  (`request_review`, `approve`, `send_back`), defined in the same pure module `domain/workflow.js`
  (`TR_TRANSITIONS`, `checkTranslationTransition`) so UI and mock agree.
- **Native reviewers only:** approve and send back need `translation.approve` AND the language in
  `user.reviewLanguages`. **Four-eyes on text:** the person who last edited a translation cannot approve it
  (`own_text`), except the chief (`workflow.override`). The approve dialog asks the reviewer to confirm they are a
  native speaker and compared the text with the Persian original.
- **Origin is recorded:** "pasted from a translation tool" (`origin: pasted_from_tool`) shows a warning to writer and
  reviewer; it changes nothing in the rules, because every language needs approval anyway.
- **Separate screen per language, side by side:** `#/articles/<id>/lang/<en|de>` shows the Persian original
  (read only, sanitised again on render) next to the translation editor on wide screens, stacked with the original
  folded on phones. Tabs on both screens are real links with each language's status chip and a "Live" mark.
- **Translations have no Sources box in the text.** Sources belong to the article (set in Persian); their labels are
  translated in a small form and saved through `saveTranslation.sourceLabels` (merged per language, confidential
  sources are never translated).
- **Publishing:** only approved languages can be chosen. A language approved after the story went live is added
  with the new article action `publish_languages`. `publishedLanguages` decides what is live: only a live language
  is in correction mode (note required, no autosave); a language not yet live is edited like a draft. A live
  language cannot be sent back (`language_live`).
- **Translate from Persian** stays visible and disabled ("Not connected yet", flag `aiTranslation`) on the language
  screen and in the Persian editor's side panel; `requestMachineTranslation` answers 501.

## Consequences
- The .NET back end ports two small tables and the native-reviewer check; `ReviewComment` is reused per language.
- Older records without `publishedLanguages` are treated as "all approved languages are live" and frozen on the
  first edit.
