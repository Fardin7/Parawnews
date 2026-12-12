# Assumptions and open questions

Following the brief, nothing outside it was decided silently. Section A lists the assumptions I made so the prototype could be built; each one is easy to reverse. Section B lists the questions that need a decision.

## A. Assumptions made (change any of these)

1. **No framework.** The prototype is plain HTML, CSS and JS, with a tiny Node script that renders each template once per language. That honours "build once as a template" without picking a framework. The templates translate directly into components in any framework.
2. **URL scheme is `/en/`, `/de/`, `/fa/`** (one folder per language) with `hreflang` alternates. The root page lets the reader choose. There's no automatic redirect by browser language yet.
3. **The brand stays in Latin script** ("ParawNews") on Persian pages, including inside Persian sentences, because the brand spelling is fixed.
4. **The logo was redrawn as SVG** in the same direction (red circle, white mountain, bold black wordmark, thin red rule). I don't have the original file, so the exact red is my pick: `#C8102E`, chosen to pass AA as a link colour.
5. **Persian dates use the Solar Hijri calendar with Persian digits** and Tehran time. English and German use Berlin time with the zone shown.
6. **Fonts:** Inter (UI), Source Serif 4 (Latin article text) and Vazirmatn (Persian), all OFL and self-hosted.
7. **The ticker doesn't scroll** (no marquee). It's static, can be dismissed, and is shown only after an editor confirms.
8. **Sample locations:** Berlin, Cologne, Munich, Kermanshah, Tehran and Shiraz, each with three sample stories. They're chosen for an even spread of Germany and Iran.
9. **Personalisation sample:** the reader location and topic are faked per language (EN: Berlin/Tech, DE: Munich/Sport, FA: Kermanshah/Culture) to show the strip.
10. **Search** works on the sample headlines in the browser. **Sign-in** is a disabled design only. **Privacy** is a placeholder page.
11. **Error colour is burnt orange `#A53A08`**, not red, so it can't be confused with the brand accent. It's always shown with an icon and text.
12. **The map shows land only, with no country borders.** It's a schematic, not a political map.
13. **Social links** (Mastodon, Instagram, Telegram, YouTube) are placeholders. Which networks to use is a question below.
14. **The contact address `hello@paranews.com` is a sample.**

## B. Open questions for the team

### From the brief (still open)

1. Do all three languages launch with content, or only the layouts at first?
2. Who is the primary audience: Iran, Germany or global English? This affects the default language, the root redirect and the default map place.
3. How do we handle analytics and consent? This needs a legal check. The prototype has none.
4. How do we protect sources and keep editorial independence for coverage that reaches Iran? (See B.2.)
5. Which map library, tile provider and budget? (Options and trade-offs are in SPEC §9.)
6. Who writes the daily digest in each language, and who covers the servers at night?

### Raised while building

7. **Homepage:** Option A, Option B or a hybrid? (See HOMEPAGE-OPTIONS.md.)
8. **Map borders:** Should the real map show country borders? If so, whose border data, given that disputed borders are sensitive for this audience?
9. **Brand in Persian:** Should the wordmark get a Persian-script version (for example «پراو نیوز»), or stay Latin everywhere? How is "Paraw" pronounced, and what does it mean? That affects the transliteration.
10. **Brand red:** Do you have the exact red from the original logo file? `#C8102E` is my choice.
11. **Secure tips channel:** The contact form tells people not to send sensitive material. Do we offer SecureDrop, Signal or an onion service, and should the contact page explain operational security for sources in Iran?
12. **Reachability in Iran:** Should we plan mirrors, a Tor onion address or a lite version? Some foreign CDNs and tile servers are throttled or blocked there, which is one reason this prototype loads nothing from third parties.
13. **Time zones:** Should timestamps show in the reader's local time (needs JS) or a fixed newsroom zone per language, as now?
14. **Persian calendar:** Is Solar Hijri only right for Persian pages, or should Gregorian appear alongside it for diaspora readers?
15. **Language fallback:** If an article exists in only one language, do we hide it in the others, show it with a "Only available in…" note, or machine-translate it (automatic translation is out of scope for now)?
16. **Section page:** The menu currently opens the all-sections page at that section. Do we need a dedicated page per section with pagination for v1?
17. **Social networks:** Which ones, and in which language? Telegram and Instagram matter for Iran; Mastodon and others for Germany.
18. **Corrections policy text, privacy notice and imprint** (Impressum is legally required in Germany): who drafts them? The Impressum isn't in the brief and may be required at launch.
19. **Newsletter:** double opt-in? It's required in practice for German GDPR compliance.
20. **Sign-in:** If accounts are a later phase, should the header button be hidden at launch rather than lead to a placeholder?
21. **Article meta:** Should we show "Updated" times on non-breaking articles as well?
22. **Accessibility testing:** Who runs the manual screen-reader passes (NVDA, VoiceOver), especially in Persian?
23. **Native-speaker review** of all German and Persian sample text and UI strings, as the brief requires.
