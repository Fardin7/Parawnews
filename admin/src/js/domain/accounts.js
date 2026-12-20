// Account rules for the Users screen (pure; UI and mock). Accounts are never deleted on normal screens:
// they are deactivated, which ends their sessions and keeps their names on bylines and in the audit log.
// v0.10.0: invite-only accounts (status invited / active / deactivated), one role per user (roleId), reason required
// for a role change and for (re)activation. Real enforcement is server-side, not built yet.
import { ADMIN_ROLE_ID } from '../config/permissions.js';
import { checkReason, isDeactivated } from './access.js';

const LANGS = ['fa', 'en', 'de'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Emails are stored trimmed and lowercase (one account per address). */
export const normEmail = (s) => String(s || '').trim().toLowerCase();

/**
 * input: { displayName{fa,en,de}, email, roleId, reviewLanguages[] }; users: existing accounts (unique email);
 * roles: role records (a new choice must be an active role; a user's current inactive role may stay).
 */
export function validateUserInput(input = {}, users = [], { creating = true, roles = [], currentRoleId } = {}) {
  const errors = {};
  const dn = input.displayName || {};
  if (creating || input.displayName !== undefined) {
    if (!String(dn.fa || '').trim()) errors['displayName.fa'] = 'val.user.name';
    if (!String(dn.en || '').trim()) errors['displayName.en'] = 'val.user.name';
    for (const l of LANGS) if (String(dn[l] || '').length > 120) errors[`displayName.${l}`] = 'val.tooLong';
  }
  if (creating) {
    const email = normEmail(input.email);
    if (!EMAIL.test(email) || email.length > 200) errors.email = 'val.user.email';
    else if (users.some((u) => normEmail(u.email) === email)) errors.email = 'val.user.emailTaken';
  }
  if (creating || input.roleId !== undefined) {
    const role = roles.find((r) => r.id === input.roleId);
    if (!role || (role.active === false && role.id !== currentRoleId)) errors.roleId = 'val.user.role';
  }
  if (input.reviewLanguages !== undefined && (!Array.isArray(input.reviewLanguages) || input.reviewLanguages.some((l) => !LANGS.includes(l)))) errors.reviewLanguages = 'val.user.languages';
  return Object.keys(errors).length ? errors : null;
}

/** A role change or (re)activation needs a written reason (audit "why"). Returns field -> key or null. */
export function checkAccountReason(target, patch = {}) {
  const changesRole = patch.roleId !== undefined && patch.roleId !== target.roleId;
  const changesState = typeof patch.active === 'boolean' && patch.active === isDeactivated(target);
  if (!changesRole && !changesState) return null;
  const r = checkReason(patch.reason);
  return r ? { reason: r } : null;
}

/**
 * Guards against locking the newsroom out: nobody changes their own role or deactivates themselves, and
 * the last ACTIVE administrator keeps the role and stays active. Returns an error code or null.
 */
export function checkAccountChange(actor, target, patch = {}, users = []) {
  const demotes = patch.roleId !== undefined && patch.roleId !== target.roleId;
  const deactivates = patch.active === false && !isDeactivated(target);
  if (actor.id === target.id && (demotes || deactivates)) return 'self_lockout';
  if (target.roleId === ADMIN_ROLE_ID && target.status === 'active' && (deactivates || (demotes && patch.roleId !== ADMIN_ROLE_ID))) {
    const admins = users.filter((u) => u.roleId === ADMIN_ROLE_ID && u.status === 'active');
    if (admins.length <= 1) return 'last_admin';
  }
  return null;
}
