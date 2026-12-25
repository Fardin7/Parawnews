// Public API answers of one language -> the content files the templates read (same shape as src/content). Pure.
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/; // also the file name, so nothing else may pass
const SAMPLE_IMAGE = /^assets\/samples\/([a-z0-9-]+\.svg)$/;

/** Only the site's own pictures: no story may make a reader's browser call another host. Uploads come with file storage. */
const localImage = (url) => { const m = SAMPLE_IMAGE.exec(url ?? ''); return m ? `../assets/img/samples/${m[1]}` : null; };

/** Same formula as mapPosition() in admin/src/js/domain/places.js (the extent of tools/make-map.mjs); a test compares them. */
export function mapPosition(lat, lon) {
  const merc = Math.log(Math.tan(Math.PI / 4 + (Number(lat) * Math.PI) / 360));
  const x = 1.4546575976 * Number(lon) + 3.4527921319;
  const y = -128.2259201234 * merc + 155.8913211572;
  if (!(x >= 0 && x <= 100 && y >= 0 && y <= 100)) return null;
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
}

export function readMinutes(text) {
  return Math.max(1, Math.round(text.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length / 200));
}

/** The API sends sanitised HTML; here only picture addresses and the figure style of the public pages are adapted. */
export function prepareBody(bodyHtml) {
  return bodyHtml
    .replace(/<img\b[^>]*>/g, (tag) => {
      const src = localImage(/\bsrc="([^"]*)"/.exec(tag)?.[1]);
      return src ? tag.replace(/\bsrc="[^"]*"/, `src="${src}"`) : '';
    })
    .replace(/<figure\b/g, '<figure class="figure"');
}

// The Admin API makes slugs that already start with "article-".
const storyFile = (slug) => `article-${slug.replace(/^article-/, '')}.html`;

function story(a, lang) {
  if (!SLUG.test(a.slug)) throw new Error(`Not a usable story address: ${JSON.stringify(a.slug)}`);
  const url = localImage(a.leadImage?.url);
  const image = url ? { url, alt: a.leadImage.alt, caption: a.leadImage.caption, credit: a.leadImage.credit } : null;
  const correction = [...a.corrections].sort((x, y) => x.at.localeCompare(y.at)).at(-1);
  return {
    id: a.slug, url: storyFile(a.slug), section: a.section.id, place: a.place?.id ?? null, published: a.publishedAt,
    corrected: correction?.at, image,
    readMin: readMinutes([a.headline, a.standfirst, ...a.keyPoints, a.bodyHtml].join(' ')),
    [lang]: { headline: a.headline, standfirst: a.standfirst, keyPoints: a.keyPoints, caption: image?.caption ?? '', correction: correction?.note ?? '' },
    view: { bodyHtml: prepareBody(a.bodyHtml), sources: a.sources.map((s) => s.label), author: a.byline ?? null, image },
  };
}

/** Entries of the menu or the map, plus the names of those that are switched off but still used by a story. */
function withHidden(active, used, name) {
  const known = new Set(active.map((x) => x.id));
  const hidden = new Map(used.filter((x) => x && !known.has(x.id)).map((x) => [x.id, x]));
  return [...active, ...[...hidden.values()].map((x) => ({ id: x.id, name: name(x.name), desc: name(''), region: name(''), hidden: true }))];
}

export function liveContent({ sections, places, breaking, stories }, lang, { chiefEditor }) {
  const name = (text) => ({ [lang]: text ?? '' });
  for (const p of places) if (!SLUG.test(p.id)) throw new Error(`Not a usable location: ${JSON.stringify(p.id)}`);
  const flash = breaking && stories.some((s) => s.slug === breaking.slug) ? breaking : null;
  return {
    site: { live: true },
    sections: withHidden(sections.map((s) => ({ id: s.id, name: name(s.name), desc: name(s.description) })), stories.map((s) => s.section), name),
    places: withHidden(places.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, ...mapPosition(p.lat, p.lon), name: name(p.name), region: name(p.region) })), stories.map((s) => s.place), name),
    stories: stories.map((s) => story(s, lang)),
    authors: {},
    breaking: flash ? { url: storyFile(flash.slug), published: flash.publishedAt, confirmedAt: flash.confirmedAt, confirmedBy: chiefEditor, [lang]: { label: flash.label } } : {},
  };
}
