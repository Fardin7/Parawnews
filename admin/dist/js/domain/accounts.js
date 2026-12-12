// Account rules for the Users screen (pure; UI and mock). Accounts are never deleted on normal screens:
// they are deactivated, which ends their sessions and keeps their names on bylines and in the audit log.
import { ROLES } from '../config/permissions.js';

const LANGS = ['fa', 'en', 'de'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** input: { displayName{fa,en,de}, email, role, reviewLanguages[] }; users: existing accounts (unique email). */
export function validateUserInput(input = {}, users = [], { creating = true } = {}) {
  const errors = {};
  const dn = input.displayName || {};
  if (creating || input.displayName !== undefined) {
    if (!String(dn.fa || '').trim()) errors['displayName.fa'] = 'val.user.name';
    if (!String(dn.en || '').trim()) errors['displayName.en'] = 'val.user.name';
    for (const l of LANGS) if (String(dn[l] || '').length > 120) errors[`displayName.${l}`] = 'val.tooLong';
  }
  if (creating) {
    const email = String(input.email || '').trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 200) errors.email = 'val.user.email';
    else if (users.some((u) => u.email.toLowerCase() === email)) errors.email = 'val.user.emailTaken';
  }
  if ((creating || input.role !== undefined) && !ROLES.includes(input.role)) errors.role = 'val.user.role';
  if (input.reviewLanguages !== undefined && (!Array.isArray(input.reviewLanguages) || input.reviewLanguages.some((l) => !LANGS.includes(l)))) errors.reviewLanguages = 'val.user.languages';
  return Object.keys(errors).length ? errors : null;
}

/**
 * Guards against locking the newsroom out: nobody changes their own role or deactivates themselves, and
 * the last active administrator stays. Returns an error code or null.
 */
export function checkAccountChange(actor, target, patch = {}, users = []) {
  const demotes = patch.role !== undefined && patch.role !== target.role;
  const deactivates = patch.active === false && target.active;
  if (actor.id === target.id && (demotes || deactivates)) return 'self_lockout';
  if (target.role === 'admin' && target.active && (deactivates || (demotes && patch.role !== 'admin'))) {
    const admins = users.filter((u) => u.role === 'admin' && u.active);
    if (admins.length <= 1) return 'last_admin';
  }
  return null;
}
