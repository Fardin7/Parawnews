// Media library rules (pure). The browser checks type, size and required text BEFORE anything is sent;
// the server repeats every check (magic bytes, size, re-encode, EXIF/GPS strip) because the client can be bypassed.
import { APP_CONFIG } from '../config/app-config.js';

export const MEDIA_LIMITS = Object.freeze({ alt: 250, caption: 300, credit: 200, altMin: 5 });
const EXT = { 'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'] };

/** Sniffs the first bytes: the file name and the browser's MIME type can both lie. */
export function sniffImageType(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

/**
 * file: { name, type, size, head (first 16 bytes), width? }. Returns { file: 'val.*' } or null.
 * One message per file; the most useful one first (type before size before dimensions).
 */
export function validateMediaFile(file, cfg = APP_CONFIG.media) {
  if (!file || !file.name) return { file: 'val.media.fileMissing' };
  const ext = String(file.name).split('.').pop().toLowerCase();
  const sniffed = file.head ? sniffImageType(file.head) : null;
  if (!cfg.types.includes(file.type) || !EXT[file.type]?.includes(ext)) return { file: 'val.media.type' };
  if (file.head && sniffed !== file.type) return { file: 'val.media.content' };
  if (!(file.size > 0)) return { file: 'val.media.empty' };
  if (file.size > cfg.maxBytes) return { file: 'val.media.size' };
  if (file.width != null && file.width < cfg.minWidth) return { file: 'val.media.small' };
  return null;
}

/** alt + caption required in Persian (source language), credit required; other languages optional but limited. */
export function validateMediaMeta({ alt = {}, caption = {}, credit = '' } = {}) {
  const errors = {};
  const len = (s) => String(s || '').trim().length;
  if (len(alt.fa) < MEDIA_LIMITS.altMin) errors['alt.fa'] = 'val.media.alt';
  if (!len(caption.fa)) errors['caption.fa'] = 'val.media.caption';
  if (!len(credit)) errors.credit = 'val.media.credit';
  for (const l of ['fa', 'en', 'de']) {
    if (len(alt[l]) > MEDIA_LIMITS.alt) errors[`alt.${l}`] = 'val.tooLong';
    if (len(caption[l]) > MEDIA_LIMITS.caption) errors[`caption.${l}`] = 'val.tooLong';
  }
  if (len(credit) > MEDIA_LIMITS.credit) errors.credit = 'val.tooLong';
  return Object.keys(errors).length ? errors : null;
}
