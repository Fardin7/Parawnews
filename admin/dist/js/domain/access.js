// Access rules (v0.10.0, addendum v4): roles, direct permission grants, effective permissions.
// Pure: used by the Users and roles screens (to explain and pre-check) AND by the mock adapter (to refuse).
// Real enforcement is SERVER-SIDE, NOT BUILT YET: the C# Admin.Api must apply exactly these rules.
//
//   effective permissions = permissions of the user's (active) role + the user's ACTIVE direct grants
//   - a grant is active until it is removed or its expiry passes; expired and removed grants stay on record
//   - dangerous permissions (user.manage, role.manage, article.delete.hard) exist only in the Administrator role:
//     never in another role, never as a direct grant (even if stored data says otherwise, they are not effective)
//   - every grant and every removal needs a written reason; a grant may carry an expiry date
//   - a deactivated user has no permissions; the last active administrator keeps the role and stays active
import { PERMISSION_CODES, DANGEROUS, ADMIN_ROLE_ID, isDangerous, orderCodes } from '../config/permissions.js';
import { LANGS, validateTermInput } from './taxonomy.js';

export const ACCESS_LIMITS = Object.freeze({ reasonMin: 5, reasonMax: 1000, descriptionMax: 300, expiryMaxDays: 366 });
export const USER_STATUSES = Object.freeze(['invited', 'active', 'deactivated']);
/** Tehran has no daylight saving time since 2022: a chosen expiry day ends at 23:59:59 +03:30. */
const TEHRAN_OFFSET = '+03:30';

const ms = (iso) => (iso ? Date.parse(iso) : NaN);
const nowMs = (now) => (now instanceof Date ? now.getTime() : typeof now === 'number' ? now : Date.now());

/** 'active' | 'expired' | 'removed'. */
export function grantState(grant, now = Date.now()) {
  if (grant.removedAt) return 'removed';
  if (grant.expiresAt && ms(grant.expiresAt) <= nowMs(now)) return 'expired';
  return 'active';
}
export const isGrantActive = (grant, now) => grantState(grant, now) === 'active';

/** 'YYYY-MM-DD' (date input) -> ISO time at the end of that day, Tehran time. '' / null -> null. Invalid -> undefined. */
export function expiryFromDate(date) {
  if (date == null || date === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return undefined;
  const iso = new Date(`${date}T23:59:59${TEHRAN_OFFSET}`);
  return Number.isNaN(iso.getTime()) ? undefined : iso.toISOString();
}

/** Reason text for grants, removals and account/role changes. Returns an i18n key or null. */
export function checkReason(reason) {
  const r = String(reason ?? '').trim();
  if (r.length < ACCESS_LIMITS.reasonMin) return 'acc.val.reason';
  if (r.length > ACCESS_LIMITS.reasonMax) return 'val.tooLong';
  return null;
}

export const isDeactivated = (user) => user?.status === 'deactivated' || user?.active === false;

/** Permissions the user's role gives (none when the role is missing or inactive; dangerous only in the Administrator role). */
export function rolePermissions(user, roles = []) {
  const role = roles.find((r) => r.id === user?.roleId);
  if (!role || role.active === false) return [];
  return orderCodes((role.permissionCodes || []).filter((c) => !isDangerous(c) || role.id === ADMIN_ROLE_ID));
}

/** Direct grants of this user that count now (never dangerous ones, never ones the role already gives). */
export function activeDirectCodes(user, grants = [], now = Date.now()) {
  return orderCodes(grants.filter((g) => g.userId === user?.id && isGrantActive(g, now) && !isDangerous(g.permissionCode)).map((g) => g.permissionCode));
}

/** Role + active direct grants, in the fixed list order. Deactivated users: none. */
export function effectivePermissions(user, roles = [], grants = [], now = Date.now()) {
  if (!user || isDeactivated(user)) return [];
  return orderCodes([...rolePermissions(user, roles), ...activeDirectCodes(user, grants, now)]);
}

/** Where each effective permission comes from: [{ code, from: 'role' | 'direct', expiresAt? }]. */
export function permissionSources(user, roles = [], grants = [], now = Date.now()) {
  const fromRole = rolePermissions(user, roles);
  const direct = grants.filter((g) => g.userId === user?.id && isGrantActive(g, now) && !isDangerous(g.permissionCode));
  return effectivePermissions(user, roles, grants, now).map((code) => (fromRole.includes(code)
    ? { code, from: 'role' }
    : { code, from: 'direct', expiresAt: direct.find((g) => g.permissionCode === code)?.expiresAt || null }));
}

/** Users counted for a role: everyone with it who is not deactivated (active + invited). */
export const roleUsers = (roleId, users = []) => users.filter((u) => u.roleId === roleId && !isDeactivated(u));

/**
 * Role input: { id (creating only: slug, permanent), name{fa,en,de}, description{fa,en,de}?, permissionCodes[] }.
 * Returns field -> i18n key, or null.
 */
export function validateRoleInput(input = {}, roles = [], { creating = true, roleId } = {}) {
  const id = creating ? String(input.id ?? '').trim() : roleId;
  const errors = {};
  if (creating || input.name !== undefined) {
    const others = roles.filter((r) => r.id !== roleId).map((r) => ({ slug: r.id }));
    const e = validateTermInput({ name: input.name, slug: id }, creating ? others : []) || {};
    for (const [k, v] of Object.entries(e)) errors[k === 'slug' ? 'id' : k] = v === 'tax.val.slugTaken' ? 'acc.val.roleTaken' : v;
  }
  if (input.description !== undefined) {
    for (const l of LANGS) if (String(input.description?.[l] ?? '').length > ACCESS_LIMITS.descriptionMax) errors[`description.${l}`] = 'val.tooLong';
  }
  if (creating || input.permissionCodes !== undefined) {
    const codes = Array.isArray(input.permissionCodes) ? input.permissionCodes : null;
    if (!codes || codes.some((c) => !PERMISSION_CODES.includes(c))) errors.permissionCodes = 'acc.val.unknownPermission';
    else if (id !== ADMIN_ROLE_ID && codes.some(isDangerous)) errors.permissionCodes = 'acc.val.dangerousRole';
    else if (id === ADMIN_ROLE_ID && DANGEROUS.some((c) => !codes.includes(c))) errors.permissionCodes = 'acc.val.adminKeepsDangerous';
  }
  if (id === ADMIN_ROLE_ID && input.requiresTwoFactor === false) errors.requiresTwoFactor = 'acc.val.adminTwoFactor';
  return Object.keys(errors).length ? errors : null;
}

/** Deactivating a role: never the Administrator role, never while someone (active or invited) has it. Error code or null. */
export function checkRoleDeactivate(role, users = []) {
  if (role.id === ADMIN_ROLE_ID) return 'role_admin';
  if (roleUsers(role.id, users).length) return 'role_in_use';
  return null;
}

/** What a role edit changes: { added[], removed[], users } (users = how many people it affects). */
export function roleChange(role, nextCodes = [], users = []) {
  const before = role.permissionCodes || [];
  return {
    added: orderCodes(nextCodes.filter((c) => !before.includes(c))),
    removed: orderCodes(before.filter((c) => !nextCodes.includes(c))),
    users: roleUsers(role.id, users).length,
  };
}

/**
 * New direct grant: { permissionCode, reason, expiresAt (ISO or null) } for `user`.
 * Returns { status, code, errors? } or null (allowed). 400 = input, 409 = conflicts with a rule.
 */
export function checkGrant(user, input = {}, { roles = [], grants = [], now = Date.now() } = {}) {
  const code = input.permissionCode;
  if (!PERMISSION_CODES.includes(code)) return { status: 400, code: 'validation', errors: { permissionCode: 'acc.val.unknownPermission' } };
  if (isDangerous(code)) return { status: 409, code: 'permission_dangerous' };
  if (isDeactivated(user)) return { status: 409, code: 'user_deactivated' };
  if (rolePermissions(user, roles).includes(code)) return { status: 409, code: 'permission_in_role' };
  if (grants.some((g) => g.userId === user.id && g.permissionCode === code && isGrantActive(g, now))) return { status: 409, code: 'permission_granted' };
  const errors = {};
  const r = checkReason(input.reason);
  if (r) errors.reason = r;
  if (input.expiresAt != null && input.expiresAt !== '') {
    const t = ms(input.expiresAt);
    if (Number.isNaN(t)) errors.expiresAt = 'acc.val.expiry';
    else if (t <= nowMs(now)) errors.expiresAt = 'acc.val.expiryPast';
    else if (t - nowMs(now) > ACCESS_LIMITS.expiryMaxDays * 864e5) errors.expiresAt = 'acc.val.expiryFar';
  }
  return Object.keys(errors).length ? { status: 400, code: 'validation', errors } : null;
}

/** Removing a grant (active or expired): reason required; a removed grant cannot be removed again. */
export function checkGrantRemoval(grant, reason) {
  if (!grant) return { status: 404, code: 'not_found' };
  if (grant.removedAt) return { status: 409, code: 'grant_removed' };
  const r = checkReason(reason);
  return r ? { status: 400, code: 'validation', errors: { reason: r } } : null;
}

/** Status a reactivated account returns to: active if it ever signed in, otherwise invited. */
export const reactivatedStatus = (user) => (user.firstSignInAt || user.lastSeenAt ? 'active' : 'invited');

/** Users with at least one active direct grant (the "has direct permissions" filter). */
export const hasDirectGrants = (user, grants = [], now = Date.now()) => grants.some((g) => g.userId === user.id && isGrantActive(g, now));
