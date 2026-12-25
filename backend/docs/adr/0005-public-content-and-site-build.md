# ADR 0005: Published content and how the public site gets it

Status: accepted (approved by Fardin as the Phase 3 plan, 2026-12-23)

## Context
Readers may see only published, approved text, per language. The public site is static, works without JavaScript and publishes two or three stories a week.

## Decision
1. **One rule, one reader.** `PublicationRules.VisibleIn(language)` is the only definition of "public". `PublishedContent` is the only class that applies it, and
   it selects single fields into records that have no place for internal data. The Public API can resolve nothing else.
2. **The site is built, not loaded.** `parawnews/build-live.mjs` reads the API and writes finished pages with the same templates as the sample site. Browsers
   never call the API, so it needs no CORS and can stay on the internal network.
3. **All or nothing.** Pages are written to a new folder that replaces the old one at the end. If anything fails, the last good pages stay online.
4. **A story exists only in the languages in which it can be read.** There is no fallback to another language; the language switch then leads to that
   language's front page. Only names (locations, people, sources) fall back.
5. **410 for a story that was public, 404 for everything else.** A 410 for a draft would tell strangers that it exists.
6. **Development uses one SQLite file** for both APIs. It is created from the model, without migrations, and refused outside Development.

## Alternatives
- **The browser reads the API:** changes show within a minute, but pages need JavaScript and a running API, and search engines see less.
- **The Admin API writes the pages itself:** faster, but the process with the confidential data would also produce public files.
- **A local SQL Server for development:** closer to production, but everybody would have to install it.

## Consequences
- Changes appear with the next build. **Unpublishing is not immediate** either: next build plus up to 60 seconds of cache. For an emergency, run the build by hand.
- Until there is file storage, only the sample pictures are shown. A picture from another host is dropped, so that no reader's browser contacts it.
- The story page is `article-<slug>.html`. The slug never changes after publishing, and the build refuses anything that is not a plain name.
- The build reads every story each time. That is fine for some thousand stories; later it could fetch only what changed.
