// Crash-recovery copies of UNSAVED editor text, kept in this browser only (localStorage) until the server save
// succeeds. Hardening (phase 6):
// - Keys carry the user id (pn.admin.recovery.<userId>.<articleId>[.<lang>]): another account on the same
//   computer never sees, restores or overwrites someone else's unsaved text.
// - Signing out (or the idle sign-out) deletes the user's copies after the last save attempt: newsroom
//   computers are shared, and these copies are unpublished text.
// - Confidential source notes are NEVER written here (see stripConfidential): they live on the server only.
// - A full storage quota or a broken record never breaks the editor (writes return false, reads return null).
const PREFIX = 'pn.admin.recovery.';
const keyOf = (userId, key) => `${PREFIX}${userId}.${key}`;

export function writeRecovery(storage, userId, key, record) {
  if (!userId) return false;
  try { storage.setItem(keyOf(userId, key), JSON.stringify({ ...record, userId })); return true; } catch { return false; }
}

export function readRecovery(storage, userId, key) {
  if (!userId) return null;
  let rec = null;
  try { rec = JSON.parse(storage.getItem(keyOf(userId, key)) || 'null'); } catch { rec = null; }
  if (!rec || rec.userId !== userId) { removeRecovery(storage, userId, key); return null; }
  return rec;
}

export function removeRecovery(storage, userId, key) {
  if (userId) try { storage.removeItem(keyOf(userId, key)); } catch { /* ignore */ }
}

/** Delete every recovery copy of this user, plus records in the pre-0.6 format (no user id in the key). */
export function purgeRecovery(storage, userId) {
  const keys = [];
  for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(PREFIX)) keys.push(k); }
  let n = 0;
  for (const k of keys) {
    const own = userId && k.startsWith(`${PREFIX}${userId}.`);
    if (own || legacyRecord(storage, k)) { storage.removeItem(k); n++; }
  }
  return n;
}
/** Records written before 0.6 have no userId: nobody can tell whose text they are, so they go too. */
function legacyRecord(storage, k) {
  try { const r = JSON.parse(storage.getItem(k) || 'null'); return !r || !('userId' in r); } catch { return true; }
}

/** Article editor snapshot without confidential sources (labels and notes stay server-side only). */
export function stripConfidential(snapshot) {
  if (!snapshot?.meta?.sources) return snapshot;
  return { ...snapshot, meta: { ...snapshot.meta, sources: snapshot.meta.sources.filter((s) => !s.confidential) } };
}
