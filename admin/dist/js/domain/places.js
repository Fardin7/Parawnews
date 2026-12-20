// Locations (places) for stories and the public map (v0.9.0). Pure rules shared by the "Locations" screen AND the
// mock adapter (later Admin.Api). A location has names in fa/en/de, an optional region name (country / province) per
// language, a slug (= permanent id at creation) and coordinates. Nothing is deleted: a location is deactivated, stories
// that use it keep it, and it can no longer be chosen for a story.
import { LANGS, validateTermInput } from './taxonomy.js';

export const REGION_MAX = 60;

/** Decimal degrees with at most 6 decimals (about 10 cm): enough for a city or a street corner. */
const coord = (v) => Math.round(Number(v) * 1e6) / 1e6;

/**
 * Names (all three languages), slug, optional region names, latitude -90..90 and longitude -180..180.
 * @returns {null | Record<string, string>} i18n error keys per field
 */
export function validatePlaceInput(input = {}, others = []) {
  const errors = validateTermInput(input, others) || {};
  for (const l of LANGS) {
    const r = String(input.region?.[l] ?? '').trim();
    if (r.length > REGION_MAX) errors[`region.${l}`] = 'tax.val.nameLong';
  }
  const lat = input.lat === '' || input.lat == null ? NaN : Number(input.lat);
  const lon = input.lon === '' || input.lon == null ? NaN : Number(input.lon);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) errors.lat = 'place.val.lat';
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) errors.lon = 'place.val.lon';
  return Object.keys(errors).length ? errors : null;
}

/** Accepts "34.31" and Persian/Arabic digits or a decimal comma ("۳۴٫۳۱", "34,31"): newsrooms type both. */
export function parseCoord(s) {
  if (typeof s === 'number') return s;
  const t = String(s ?? '').trim()
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫,]/g, '.').replace(/[−–]/g, '-');
  return t === '' || !/^-?\d+(\.\d+)?$/.test(t) ? NaN : Number(t);
}

/**
 * Position on the public sample map (parawnews/src/assets/img/map-base.svg, made by tools/make-map.mjs: Mercator fitted
 * to lon 3..61 / lat 25..56.5 in an 800 x 520 frame), in percent like places.json `x`/`y`. Constants fitted exactly to the
 * six sample places. null = outside the sample map (the location still works; the real map library replaces this, SPEC §9).
 */
export function mapPosition(lat, lon) {
  const merc = Math.log(Math.tan(Math.PI / 4 + (Number(lat) * Math.PI) / 360));
  const x = 1.4546575976 * Number(lon) + 3.4527921319;
  const y = -128.2259201234 * merc + 155.8913211572;
  if (!(x >= 0 && x <= 100 && y >= 0 && y <= 100)) return null;
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
}

/** Normalised stored shape (names trimmed, empty region languages dropped, coordinates rounded, map position). */
export function placeRecord(input, base = {}) {
  const lat = coord(input.lat), lon = coord(input.lon);
  const pos = mapPosition(lat, lon);
  const region = Object.fromEntries(LANGS.map((l) => [l, String(input.region?.[l] ?? '').trim()]).filter(([, v]) => v));
  return {
    ...base,
    slug: String(input.slug).trim(),
    name: Object.fromEntries(LANGS.map((l) => [l, String(input.name[l]).trim()])),
    region, lat, lon,
    x: pos ? pos.x : null, y: pos ? pos.y : null,
  };
}

/** "Kermanshah (Iran)" style label for pickers. */
export function placeLabel(p, lang) {
  if (!p) return '';
  const n = p.name?.[lang] || p.name?.fa || p.id;
  const r = p.region?.[lang] || p.region?.fa || '';
  return r ? `${n} (${r})` : n;
}
