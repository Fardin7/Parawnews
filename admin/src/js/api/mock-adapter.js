// Mock implementation of contracts/openapi.yaml, backed by localStorage (this stage only).
// Method names = OpenAPI operationIds. It SIMULATES the server: it checks the session token and the
// permission matrix on every call and writes the audit log, so screens behave as they will against
// the .NET Admin.Api. It is not security: anything in the browser can be changed by the user.
// Nothing here talks to the network.

import { ApiError, unauthorized, forbidden, notFound, staleRevision, validation, notConnected, notInMockYet } from './errors.js';
import { can, canViewArticle, canEditArticle, canSeeConfidential, canApproveTranslation, PERMISSION_LIST, AREA_NAMES, orderCodes } from '../config/permissions.js';
import { diffSummary, LIMITS, mergeSources, normImages } from '../domain/article-rules.js';
import { TRANSITIONS, checkTransition, approvedLanguages, unpublishedApproved, isLive, needsCheck, checkTranslationTransition } from '../domain/workflow.js';
import { applyCorrection, checkProposal, checkCorrectionTransition, correctionBlockReason, currentCorrection, openCorrection } from '../domain/corrections.js';
import { checkBreakingConfirm, checkBreakingWithdraw, checkTickerLabel, tickerItem } from '../domain/breaking.js';
import { validateMediaMeta, validateMediaFile } from '../domain/media-rules.js';
import { validateUserInput, checkAccountChange, checkAccountReason, normEmail } from '../domain/accounts.js';
import { effectivePermissions, rolePermissions, permissionSources, grantState, roleUsers, validateRoleInput, checkRoleDeactivate, roleChange, checkGrant, checkGrantRemoval, checkReason, reactivatedStatus, hasDirectGrants, isDeactivated } from '../domain/access.js';
import { flagList } from '../config/feature-flags.js';
import { buildSeed, migrateDb } from './seed.js';
import { validateTermInput, checkParent, isSelectable, descendants, nextOrder, checkReorder, childrenOf } from '../domain/taxonomy.js';
import { validatePlaceInput, placeRecord } from '../domain/places.js';

const DB_KEY = 'pn.admin.db.v1';
const SESSION_KEY = 'pn.admin.session';
const SCHEMA_VERSION = 6;
const LANGS = ['fa', 'en', 'de'];
const STATUSES = ['draft', 'in_review', 'approved', 'scheduled', 'published', 'unpublished'];
const OPEN_STATUSES = ['draft', 'in_review', 'approved'];

const clone = (x) => (x === undefined ? x : structuredClone(x));
const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());
/** Search normalisation: Arabic vs Persian letters, ZWNJ, digits, case. */
export function normalize(s = '') {
  return String(s).toLowerCase()
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/‌/g, ' ')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ').trim();
}
function randomToken() {
  const b = new Uint8Array(24);
  globalThis.crypto.getRandomValues(b);
  return 'mock_' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
function paginate(list, { page = 1, pageSize = 20 } = {}) {
  const size = Math.min(100, Math.max(1, Number(pageSize) || 20));
  const total = list.length;
  const last = Math.max(1, Math.ceil(total / size));
  const p = Math.min(last, Math.max(1, Number(page) || 1));
  return { items: list.slice((p - 1) * size, p * size), page: p, pageSize: size, total };
}
const asList = (v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : String(v).split(','));

/** A proposal without its content (the content comes from getCorrection). */
const proposalSummary = (c) => { if (!c) return null; const { content: _content, ...rest } = c; return rest; };

export function summarize(a) {
  const t = Object.fromEntries(a.translations.map((x) => [x.language, x]));
  return {
    id: a.id, slug: a.slug, status: a.status,
    headline: Object.fromEntries(LANGS.map((l) => [l, t[l]?.headline || ''])),
    typeId: a.typeId, sectionIds: a.sectionIds, placeId: a.placeId, authorId: a.authorId, bylineHidden: a.bylineHidden,
    isBreaking: a.isBreaking, breakingConfirmed: Boolean(a.breaking?.confirmedAt),
    languageStatus: Object.fromEntries(LANGS.map((l) => [l, t[l]?.status || 'not_started'])),
    pendingCorrection: proposalSummary(currentCorrection(a)), needsCheck: LANGS.filter((l) => needsCheck(a, l)),
    deadline: a.deadline, scheduledAt: a.scheduledAt, publishedAt: a.publishedAt, correctedAt: a.correctedAt, updatedAt: a.updatedAt,
  };
}

export function isOverdue(a, now = Date.now()) {
  return Boolean(a.deadline) && OPEN_STATUSES.includes(a.status) && Date.parse(a.deadline) < now;
}

export function needsReviewBy(user, a) {
  if (a.status === 'in_review' && can(user, 'article.approve') && (user.reviewLanguages || []).includes('fa')) return true;
  const open = openCorrection(a);
  if (open && !correctionBlockReason(user, open, 'approve')) return true;
  return a.translations.some((t) => (t.status === 'awaiting_review' || needsCheck(a, t.language)) && t.language !== 'fa' && canApproveTranslation(user, t.language));
}

export function createMockAdapter({ storage, sessionStorage, seedContent, latencyMs = 0, now = () => new Date() } = {}) {
  if (!storage || !sessionStorage) throw new Error('mock adapter needs storage + sessionStorage');

  // ---------- persistence ----------
  function load() {
    let db = null;
    try { db = JSON.parse(storage.getItem(DB_KEY) || 'null'); } catch { db = null; }
    if (db?.schemaVersion >= 1 && db.schemaVersion < SCHEMA_VERSION) { db = migrateDb(db); try { save(db); } catch { /* run from memory */ } }
    if (!db || db.schemaVersion !== SCHEMA_VERSION) {
      db = buildSeed(seedContent, now());
      try { save(db); } catch { /* full storage: run from memory, every later write reports storage_full */ }
    }
    refresh(db);
    return db;
  }
  /** Server-side view of every account: `active` follows status, `permissions` = role + active direct grants (expiry checked now). */
  function refresh(d) {
    for (const u of d.users || []) {
      u.active = u.status !== 'deactivated';
      u.permissions = effectivePermissions(u, d.roles || [], d.grants || [], now());
    }
  }
  // Browser storage is small (about 5 MB). If it is full the change is NOT kept (the next call reloads the last
  // stored state) and the screen says so instead of pretending it saved. Mock-only: the real API has no such limit.
  const save = (db) => {
    refresh(db);
    try { storage.setItem(DB_KEY, JSON.stringify(db)); }
    catch { throw new ApiError(507, 'storage_full', 'Browser storage is full; the change was not kept.'); }
  };
  let db = load();

  // ---------- simulated server-side checks ----------
  function currentUser() {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { s = null; }
    if (!s || !s.token || Date.parse(s.expiresAt) < now().getTime()) return null;
    const u = db.users.find((x) => x.id === s.userId);
    return u && !isDeactivated(u) ? u : null;
  }
  function requireUser() {
    const u = currentUser();
    if (!u) throw unauthorized();
    return u;
  }
  function requirePerm(perm) {
    const u = requireUser();
    if (!can(u, perm)) throw forbidden(Array.isArray(perm) ? perm.join('|') : perm);
    return u;
  }
  function audit(actor, action, entityType, entityId, summary, reason, details) {
    db.counters.audit += 1;
    db.audit.unshift({
      id: `al-${String(db.counters.audit).padStart(4, '0')}`, at: now().toISOString(), actorId: actor.id, actorRole: actor.roleId,
      action, entityType, entityId, summary, ...(reason ? { reason } : {}), ...(details ? { details } : {}),
    });
  }
  function checkRevision(entity, revision) {
    if (revision != null && Number(revision) !== entity.revision) throw staleRevision();
  }
  const snapshotOf = ({ correctionProposals: _proposals, ...rest }) => clone(rest); // proposals are not part of the story yet
  function pushVersion(a, u, kind, summary, extra = {}) {
    const number = Math.max(0, ...db.versions.filter((v) => v.articleId === a.id).map((v) => v.number)) + 1;
    db.versions.push({ id: `${a.id}-v${number}`, articleId: a.id, number, createdAt: now().toISOString(), createdBy: u.id, kind, summary, ...extra, snapshot: snapshotOf(a) });
  }
  /** Metadata saves right after a text save (same user, < 10 s) update that version instead of adding one. */
  function versionAfterMetaChange(a, u, summary) {
    const last = db.versions.filter((v) => v.articleId === a.id).sort((x, y) => y.number - x.number)[0];
    if (last && last.createdBy === u.id && last.kind === 'edit' && now() - Date.parse(last.createdAt) < 10000) {
      last.snapshot = snapshotOf(a); last.summary = `${last.summary}; ${summary}`;
    } else pushVersion(a, u, 'edit', summary);
  }
  /**
   * English and German were approved against the old Persian text. Not live yet: back to review. Live: readers keep
   * them, marked until a native reviewer confirms or corrects them.
   */
  function sourceTextChanged(a, u) {
    for (const t of a.translations) {
      if (t.language === 'fa' || t.status !== 'approved') continue;
      t.sourceChangedAt = now().toISOString();
      if (!isLive(a, t.language)) sendToReview(t);
      audit(u, 'translation.reopened', 'translation', `${a.id}:${t.language}`, t.status === 'approved' ? 'Persian text changed: live text needs checking' : 'Persian text changed: back to review');
    }
  }
  const sendToReview = (t) => { t.status = 'awaiting_review'; delete t.reviewerId; delete t.reviewedAt; };
  /** Saves a correction for a second person. `content` holds complete texts; readers see nothing yet. */
  function propose(a, u, content, input, extra = {}) {
    const { problem, changed, languages, notes } = checkProposal(u, a, content, input);
    if (problem) throw new ApiError(problem.status, problem.code, `Cannot propose: ${problem.code}`, problem.errors ? { errors: problem.errors } : undefined);
    a.correctionProposals = a.correctionProposals || [];
    db.counters.correction = (db.counters.correction || 0) + 1;
    const c = { id: `cp-${db.counters.correction}`, status: 'open', proposedBy: u.id, proposedAt: now().toISOString(), notes, languages, ...extra, content: clone(content) };
    a.correctionProposals.push(c);
    a.revision += 1; a.updatedAt = c.proposedAt;
    audit(u, 'correction.propose', 'article', a.id, `Waiting for a second person. Changes: ${changed.join(', ')}`, auditNotes(c.notes));
    save(db);
    return view(a, u);
  }
  const auditNotes = (notes) => LANGS.filter((l) => notes[l]).map((l) => `${l}: ${notes[l]}`).join(' / ');
  function findArticle(id, user) {
    const a = db.articles.find((x) => x.id === id);
    if (!a || !canViewArticle(user, a)) throw notFound('Article'); // 404, not 403: don't reveal existence
    return a;
  }

  /** What leaves the "server": the open (or sent back) correction without its content, and no confidential sources without access. */
  const view = (a, u) => { const { correctionProposals: _proposals, ...rest } = redact(a, u); return { ...rest, pendingCorrection: proposalSummary(currentCorrection(a)) }; };
  /** Editors, the chief editor and the author see that there is a confidential source. What it says: showConfidentialSources. */
  const redact = (a, u) => ({ ...a, sources: (a.sources || []).filter((x) => !x.confidential || canSeeConfidential(u, a)).map((x) => (x.confidential ? { id: x.id, confidential: true } : x)) });

  // Every public method: simulated latency, then a fresh read of storage (another tab may have written).
  const op = (fn) => async (...args) => { await sleep(latencyMs); db = load(); return clone(await fn(...args)); };

  const api = {
    kind: 'mock',

    // ---------- auth ----------
    startSignIn: op(() => { throw notConnected('externalSignIn'); }),
    login: op(({ username, password } = {}) => {
      const errors = {};
      if (!username) errors.username = ['required'];
      if (!password) errors.password = ['required'];
      if (Object.keys(errors).length) throw validation(errors);
      // Invite-only: only addresses the administrator registered, and never a deactivated account. No self-registration.
      const u = db.users.find((x) => normEmail(x.email) === normEmail(username) && !isDeactivated(x));
      if (!u) throw new ApiError(401, 'invalid_credentials', 'Email or password is not correct'); // generic: no account enumeration
      // MOCK: any non-empty password is accepted. Real check happens in the identity provider (flag realAuth).
      const session = { token: randomToken(), userId: u.id, expiresAt: new Date(now().getTime() + 8 * 3600e3).toISOString() };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      u.lastSeenAt = now().toISOString();
      if (u.status === 'invited') {
        u.status = 'active'; u.firstSignInAt = u.lastSeenAt; u.revision += 1;
        audit(u, 'user.firstSignIn', 'user', u.id, 'Invitation accepted: first sign-in');
      }
      audit(u, 'session.login', 'session', u.id, 'Signed in (mock)');
      save(db);
      return { token: session.token, expiresAt: session.expiresAt, user: u };
    }),
    logout: op(() => {
      const u = currentUser();
      if (u) { audit(u, 'session.logout', 'session', u.id, 'Signed out'); save(db); }
      sessionStorage.removeItem(SESSION_KEY);
    }),
    getMe: op(() => {
      const u = requireUser();
      return u;
    }),
    /** Effective permissions of the signed-in person, with where each one comes from (role or direct grant). */
    getMyPermissions: op(() => {
      const u = requireUser();
      return { userId: u.id, roleId: u.roleId, rolePermissions: rolePermissions(u, db.roles), permissions: u.permissions, sources: permissionSources(u, db.roles, db.grants, now()) };
    }),
    requestPasswordReset: op(() => { throw notConnected('passwordReset'); }),

    // ---------- permissions, roles, users, direct grants (v0.10.0) ----------
    /** The fixed list (code, area, dangerous, names). Readable by every signed-in person; nobody can add to it. */
    listPermissions: op(() => {
      requireUser();
      return PERMISSION_LIST.map((p) => ({ ...p, areaName: AREA_NAMES[p.area] }));
    }),
    /** Roles with their permissions and how many people have them. Names are needed everywhere (top bar, lists). */
    listRoles: op(() => {
      requireUser();
      return [...db.roles].sort((a, b) => a.order - b.order).map((r) => ({ ...r, userCount: roleUsers(r.id, db.users).length }));
    }),
    createRole: op((input = {}) => {
      const u = requirePerm('role.manage');
      const body = { ...input, id: String(input.id ?? '').trim(), permissionCodes: Array.isArray(input.permissionCodes) ? input.permissionCodes : [] };
      const errors = validateRoleInput(body, db.roles, { creating: true });
      if (errors) throw validation(errors);
      const role = {
        id: body.id, name: Object.fromEntries(LANGS.map((l) => [l, String(body.name[l]).trim()])),
        description: Object.fromEntries(LANGS.map((l) => [l, String(body.description?.[l] ?? '').trim()]).filter(([, v]) => v)),
        permissionCodes: orderCodes(body.permissionCodes), requiresTwoFactor: input.requiresTwoFactor !== false, active: true,
        order: Math.max(0, ...db.roles.map((r) => r.order || 0)) + 1, revision: 1, createdAt: now().toISOString(),
      };
      db.roles.push(role);
      audit(u, 'role.create', 'role', role.id, `Role created with ${role.permissionCodes.length} permissions: ${role.permissionCodes.join(', ') || 'none'}`, String(input.reason || '').trim() || undefined);
      save(db);
      return { ...role, userCount: 0 };
    }),
    /** Names, description, permissions, or (de)activate. A permission change affects everyone with the role: reason required. */
    updateRole: op((id, patch = {}, { revision } = {}) => {
      const u = requirePerm('role.manage');
      const role = db.roles.find((r) => r.id === id);
      if (!role) throw notFound('Role');
      checkRevision(role, revision);
      const errors = validateRoleInput(patch, db.roles, { creating: false, roleId: id }) || {};
      const codes = patch.permissionCodes !== undefined ? orderCodes(patch.permissionCodes) : null;
      const change = codes ? roleChange(role, codes, db.users) : { added: [], removed: [], users: 0 };
      const togglesActive = typeof patch.active === 'boolean' && patch.active !== role.active;
      const toggles2fa = typeof patch.requiresTwoFactor === 'boolean' && patch.requiresTwoFactor !== role.requiresTwoFactor;
      if ((change.added.length || change.removed.length || togglesActive || toggles2fa) && checkReason(patch.reason)) errors.reason = checkReason(patch.reason);
      if (Object.keys(errors).length) throw validation(errors);
      if (togglesActive && !patch.active) {
        const err = checkRoleDeactivate(role, db.users);
        if (err) throw new ApiError(409, err, err === 'role_admin' ? 'The Administrator role cannot be deactivated' : 'People still have this role; give them another role first');
      }
      const reason = String(patch.reason || '').trim() || undefined;
      const changed = [];
      if (patch.name) { const n = Object.fromEntries(LANGS.map((l) => [l, String(patch.name[l] ?? role.name[l]).trim()])); if (JSON.stringify(n) !== JSON.stringify(role.name)) { role.name = n; changed.push('name'); } }
      if (patch.description) { const d = Object.fromEntries(LANGS.map((l) => [l, String(patch.description[l] ?? '').trim()]).filter(([, v]) => v)); if (JSON.stringify(d) !== JSON.stringify(role.description || {})) { role.description = d; changed.push('description'); } }
      if (change.added.length || change.removed.length) {
        role.permissionCodes = codes; changed.push('permissions');
        audit(u, 'role.update', 'role', id, `Permissions changed for ${change.users} people. Added: ${change.added.join(', ') || 'none'}. Removed: ${change.removed.join(', ') || 'none'}`, reason, { added: change.added, removed: change.removed, users: change.users });
      }
      if (changed.some((c) => c === 'name' || c === 'description')) audit(u, 'role.update', 'role', id, 'Name or description changed', reason);
      if (toggles2fa) { role.requiresTwoFactor = patch.requiresTwoFactor; changed.push('twoFactor'); audit(u, 'role.update', 'role', id, patch.requiresTwoFactor ? 'Two-factor sign-in is now required' : 'Two-factor sign-in is no longer required', reason); }
      if (togglesActive) { role.active = patch.active; changed.push('active'); audit(u, patch.active ? 'role.activate' : 'role.deactivate', 'role', id, patch.active ? 'Role can be chosen again' : 'Role deactivated (cannot be chosen)', reason); }
      if (changed.length) { role.revision += 1; save(db); }
      return { ...role, userCount: roleUsers(id, db.users).length };
    }),
    listUsers: op((q = {}) => {
      requirePerm('user.manage');
      const t = now();
      let list = db.users;
      const roleId = q.roleId || q.role;
      if (roleId) list = list.filter((u) => u.roleId === roleId);
      if (q.status) list = list.filter((u) => u.status === q.status);
      if (q.active != null && q.active !== '') list = list.filter((u) => u.active === (q.active === true || q.active === 'true'));
      if (q.hasDirect != null && q.hasDirect !== '') list = list.filter((u) => hasDirectGrants(u, db.grants, t) === (q.hasDirect === true || q.hasDirect === 'true'));
      if (q.q) { const n = normalize(q.q); list = list.filter((u) => normalize(Object.values(u.displayName).join(' ') + ' ' + u.email).includes(n)); }
      const page = paginate(list, q);
      return { ...page, items: page.items.map((u) => ({ ...u, directCount: db.grants.filter((g) => g.userId === u.id && grantState(g, t) === 'active').length })) };
    }),
    getUser: op((id) => {
      requirePerm('user.manage');
      const u = db.users.find((x) => x.id === id);
      if (!u) throw notFound('User');
      return { ...u, sources: permissionSources(u, db.roles, db.grants, now()) };
    }),
    /** Directory of names for bylines and audit display. Emails are NOT included (sensitive). */
    listPeople: op(() => {
      requireUser();
      return db.users.map(({ id, displayName, roleId, reviewLanguages, active, status, permissions }) => ({ id, displayName, roleId, reviewLanguages, active, status, permissions }));
    }),
    /** Invite-only access: the administrator registers the email; the account is "invited" until the first sign-in. */
    inviteUser: op((input = {}) => {
      const u = requirePerm('user.manage');
      const errors = validateUserInput(input, db.users, { creating: true, roles: db.roles });
      if (errors) throw validation(errors);
      db.counters.user = (db.counters.user || 0) + 1;
      const id = `u-n${db.counters.user}`;
      const dn = input.displayName;
      const ts = now().toISOString();
      const user = {
        id, roleId: input.roleId, status: 'invited', active: true, email: normEmail(input.email),
        displayName: { fa: dn.fa.trim(), en: dn.en.trim(), de: String(dn.de || dn.en).trim() },
        reviewLanguages: [...new Set(input.reviewLanguages || [])], createdAt: ts, invitedAt: ts, invitedBy: u.id, revision: 1,
      };
      db.users.push(user);
      // The invitation email is NOT sent (flag emailNotifications); the summary must not claim otherwise.
      audit(u, 'user.invite', 'user', id, `Invited as ${user.roleId}; no invitation email sent`, String(input.reason || '').trim() || undefined);
      save(db);
      return user;
    }),
    /** Names, role, review languages, deactivate / reactivate (active=false/true). Never deletes. Reason for role and state changes. */
    updateUser: op((id, patch = {}, { revision } = {}) => {
      const u = requirePerm('user.manage');
      const target = db.users.find((x) => x.id === id);
      if (!target) throw notFound('User');
      checkRevision(target, revision);
      const errors = { ...(validateUserInput(patch, db.users, { creating: false, roles: db.roles, currentRoleId: target.roleId }) || {}), ...(checkAccountReason(target, patch) || {}) };
      if (Object.keys(errors).length) throw validation(errors);
      const lock = checkAccountChange(u, target, patch, db.users);
      if (lock) throw new ApiError(409, lock, lock === 'self_lockout' ? 'You cannot change your own role or deactivate yourself' : 'At least one active administrator must remain');
      const reason = String(patch.reason || '').trim() || undefined;
      const changed = [];
      if (patch.displayName) { const dn = { ...target.displayName, ...patch.displayName }; if (JSON.stringify(dn) !== JSON.stringify(target.displayName)) { target.displayName = dn; changed.push('name'); } }
      if (patch.roleId !== undefined && patch.roleId !== target.roleId) { audit(u, 'user.role', 'user', id, `Role ${target.roleId} -> ${patch.roleId}`, reason); target.roleId = patch.roleId; changed.push('role'); }
      if (patch.reviewLanguages !== undefined) {
        const langs = LANGS.filter((l) => patch.reviewLanguages.includes(l));
        if (JSON.stringify(langs) !== JSON.stringify(LANGS.filter((l) => (target.reviewLanguages || []).includes(l)))) { target.reviewLanguages = langs; changed.push('reviewLanguages'); audit(u, 'user.reviewLanguages', 'user', id, `Review languages: ${langs.join(', ') || 'none'}`); }
      }
      if (typeof patch.active === 'boolean' && patch.active === isDeactivated(target)) {
        target.status = patch.active ? reactivatedStatus(target) : 'deactivated'; changed.push('active');
        audit(u, patch.active ? 'user.activate' : 'user.deactivate', 'user', id, patch.active ? `Account reactivated (${target.status})` : 'Account deactivated; access stops at once', reason);
      }
      if (changed.includes('name')) audit(u, 'user.update', 'user', id, 'Display name changed');
      if (changed.length) { target.revision += 1; save(db); }
      return target;
    }),
    /** One person's direct grants, newest first, with their state now (active / expired / removed). */
    listUserGrants: op((id) => {
      requirePerm('user.manage');
      if (!db.users.some((x) => x.id === id)) throw notFound('User');
      const t = now();
      return db.grants.filter((g) => g.userId === id).sort((a, b) => b.grantedAt.localeCompare(a.grantedAt)).map((g) => ({ ...g, state: grantState(g, t) }));
    }),
    /** Direct grants report for regular review: everyone with direct permissions. state=current (default: active + expired, not removed) | active | expired | removed | all. */
    listPermissionGrants: op((q = {}) => {
      requirePerm('user.manage');
      const t = now();
      const want = q.state || 'current';
      let list = db.grants.map((g) => ({ ...g, state: grantState(g, t) }));
      if (want === 'current') list = list.filter((g) => g.state !== 'removed');
      else if (want !== 'all') list = list.filter((g) => g.state === want);
      if (q.permissionCode) list = list.filter((g) => g.permissionCode === q.permissionCode);
      if (q.userId) list = list.filter((g) => g.userId === q.userId);
      list.sort((a, b) => b.grantedAt.localeCompare(a.grantedAt));
      return paginate(list, { pageSize: 100, ...q });
    }),
    /** Direct grant on top of the role: reason required, optional expiry; never a dangerous permission. */
    addPermissionGrant: op((id, input = {}) => {
      const u = requirePerm('user.manage');
      const target = db.users.find((x) => x.id === id);
      if (!target) throw notFound('User');
      const problem = checkGrant(target, input, { roles: db.roles, grants: db.grants, now: now() });
      if (problem?.errors) throw validation(problem.errors);
      if (problem) throw new ApiError(problem.status, problem.code, {
        permission_dangerous: 'This permission belongs to the Administrator role only and is never granted directly',
        permission_in_role: 'The role already gives this permission', permission_granted: 'An active grant for this permission exists',
        user_deactivated: 'The account is deactivated' }[problem.code]);
      db.counters.grant = (db.counters.grant || 0) + 1;
      const g = {
        id: `g-${db.counters.grant}`, userId: id, permissionCode: input.permissionCode, reason: String(input.reason).trim(),
        grantedBy: u.id, grantedAt: now().toISOString(), expiresAt: input.expiresAt ? new Date(input.expiresAt).toISOString() : null,
        removedBy: null, removedAt: null, removalReason: null,
      };
      db.grants.push(g);
      audit(u, 'permission.grant', 'user', id, `Direct permission ${g.permissionCode} granted${g.expiresAt ? ` until ${g.expiresAt.slice(0, 10)}` : ' (no expiry)'}`, g.reason, { grantId: g.id, permissionCode: g.permissionCode, expiresAt: g.expiresAt });
      save(db);
      return { ...g, state: 'active' };
    }),
    /** Removal keeps the record (who, when, why); reason required. */
    removePermissionGrant: op((id, grantId, { reason } = {}) => {
      const u = requirePerm('user.manage');
      const g = db.grants.find((x) => x.id === grantId && x.userId === id);
      const problem = checkGrantRemoval(g, reason);
      if (problem?.status === 404) throw notFound('Grant');
      if (problem?.errors) throw validation(problem.errors);
      if (problem) throw new ApiError(problem.status, problem.code, 'The grant was already removed');
      Object.assign(g, { removedBy: u.id, removedAt: now().toISOString(), removalReason: String(reason).trim() });
      audit(u, 'permission.revoke', 'user', id, `Direct permission ${g.permissionCode} removed`, g.removalReason, { grantId: g.id, permissionCode: g.permissionCode });
      save(db);
      return { ...g, state: 'removed' };
    }),
    /** Administrator only, never offered on normal screens (no button anywhere in the panel). Reason required. */
    hardDeleteUser: op((id, { reason } = {}) => {
      const u = requirePerm('article.delete.hard');
      if (!reason || String(reason).trim().length < 5) throw validation({ reason: 'val.reason' });
      const target = db.users.find((x) => x.id === id);
      if (!target) throw notFound('User');
      if (target.id === u.id) throw new ApiError(409, 'self_lockout', 'You cannot delete your own account');
      if (db.articles.some((a) => a.authorId === id || a.createdBy === id)) throw new ApiError(409, 'in_use', 'The person has stories; deactivate instead so bylines and history stay intact');
      db.users = db.users.filter((x) => x.id !== id);
      audit(u, 'user.hardDelete', 'user', id, 'Account permanently deleted', String(reason).trim());
      save(db);
    }),

    // ---------- categories (sections + nested subcategories) ----------
    listSections: op(() => {
      requireUser();
      return db.sections.map((s) => {
        const inSec = db.articles.filter((a) => a.sectionIds.includes(s.id));
        return { ...s, counts: {
          published: inSec.filter((a) => a.status === 'published').length,
          unpublished: inSec.filter((a) => a.status === 'unpublished').length,
          inProgress: inSec.filter((a) => !['published', 'unpublished'].includes(a.status)).length,
        } };
      });
    }),
    createSection: op((input = {}) => {
      const u = requirePerm('category.manage');
      const parentId = input.parentId || null;
      const body = { name: input.name, slug: String(input.slug ?? '').trim() };
      const errors = validateTermInput(body, db.sections) || {};
      const perr = checkParent(db.sections, undefined, parentId);
      if (perr) errors.parentId = perr;
      if (Object.keys(errors).length) throw validation(errors);
      const s = {
        id: body.slug, slug: body.slug, parentId, order: nextOrder(db.sections, parentId),
        name: Object.fromEntries(LANGS.map((l) => [l, String(input.name[l]).trim()])),
        description: Object.fromEntries(LANGS.map((l) => [l, String(input.description?.[l] ?? '').trim()]).filter(([, v]) => v)),
        active: input.active !== false, revision: 1,
      };
      if (db.sections.some((x) => x.id === s.id)) throw validation({ slug: 'tax.val.slugTaken' });
      db.sections.push(s);
      audit(u, 'section.create', 'section', s.id, `Created category ${s.id}${parentId ? ` under ${parentId}` : ''}`);
      save(db);
      return s;
    }),
    updateSection: op((id, patch = {}, { revision } = {}) => {
      const u = requirePerm('category.manage');
      const s = db.sections.find((x) => x.id === id);
      if (!s) throw notFound('Section');
      checkRevision(s, revision);
      const changed = [];
      if (patch.name !== undefined || patch.slug !== undefined) {
        const body = { name: { ...s.name, ...(patch.name || {}) }, slug: patch.slug !== undefined ? String(patch.slug).trim() : s.slug };
        const errors = validateTermInput(body, db.sections.filter((x) => x.id !== id));
        if (errors) throw validation(errors);
        const name = Object.fromEntries(LANGS.map((l) => [l, String(body.name[l]).trim()]));
        if (JSON.stringify(name) !== JSON.stringify(s.name)) { s.name = name; changed.push('name'); }
        if (body.slug !== s.slug) { s.slug = body.slug; changed.push('slug'); } // the id stays: stories keep pointing at it
      }
      if (patch.description !== undefined) { s.description = { ...(s.description || {}), ...patch.description }; changed.push('description'); }
      if (patch.parentId !== undefined && (patch.parentId || null) !== (s.parentId || null)) {
        const err = checkParent(db.sections, id, patch.parentId || null);
        if (err) throw validation({ parentId: err });
        s.parentId = patch.parentId || null;
        s.order = nextOrder(db.sections.filter((x) => x.id !== id), s.parentId);
        audit(u, 'section.move', 'section', id, `Moved category ${id} ${s.parentId ? `under ${s.parentId}` : 'to the top level'}`);
      }
      if (typeof patch.active === 'boolean' && patch.active !== s.active) {
        if (!patch.active && !s.parentId && db.sections.filter((x) => !x.parentId && x.active).length <= 1) {
          throw new ApiError(409, 'last_active', 'At least one top-level category must stay active');
        }
        s.active = patch.active;
        audit(u, patch.active ? 'section.activate' : 'section.deactivate', 'section', id, `${patch.active ? 'Activated' : 'Deactivated'} section ${id}`);
      }
      if (changed.length) audit(u, 'section.update', 'section', id, `Changed: ${changed.join(', ')}`);
      s.revision += 1;
      save(db);
      return s;
    }),
    reorderSections: op((body = {}) => {
      const u = requirePerm('category.manage');
      const parentId = body.parentId || null;
      if (!checkReorder(db.sections, parentId, body.orderedIds)) throw validation({ orderedIds: 'tax.val.order' });
      body.orderedIds.forEach((id, i) => { const s = db.sections.find((x) => x.id === id); if (s.order !== i + 1) { s.order = i + 1; s.revision += 1; } });
      audit(u, 'section.reorder', 'section', parentId || 'root', `New order: ${body.orderedIds.join(', ')}`);
      save(db);
      return childrenOf(db.sections, parentId);
    }),

    // ---------- content types (News, Article, Report, ...) ----------
    listContentTypes: op(() => {
      requireUser();
      return [...db.contentTypes].sort((a, b) => a.order - b.order).map((c) => ({ ...c, counts: { articles: db.articles.filter((a) => a.typeId === c.id).length } }));
    }),
    createContentType: op((input = {}) => {
      const u = requirePerm('contenttype.manage');
      const body = { name: input.name, slug: String(input.slug ?? '').trim() };
      const errors = validateTermInput(body, db.contentTypes);
      if (errors) throw validation(errors);
      if (db.contentTypes.some((x) => x.id === body.slug)) throw validation({ slug: 'tax.val.slugTaken' });
      const c = {
        id: body.slug, slug: body.slug, name: Object.fromEntries(LANGS.map((l) => [l, String(input.name[l]).trim()])),
        active: input.active !== false, order: nextOrder(db.contentTypes, null), revision: 1,
      };
      db.contentTypes.push(c);
      audit(u, 'contentType.create', 'contentType', c.id, `Created content type ${c.id}`);
      save(db);
      return c;
    }),
    updateContentType: op((id, patch = {}, { revision } = {}) => {
      const u = requirePerm('contenttype.manage');
      const c = db.contentTypes.find((x) => x.id === id);
      if (!c) throw notFound('ContentType');
      checkRevision(c, revision);
      if (patch.name !== undefined || patch.slug !== undefined) {
        const body = { name: { ...c.name, ...(patch.name || {}) }, slug: patch.slug !== undefined ? String(patch.slug).trim() : c.slug };
        const errors = validateTermInput(body, db.contentTypes.filter((x) => x.id !== id));
        if (errors) throw validation(errors);
        c.name = Object.fromEntries(LANGS.map((l) => [l, String(body.name[l]).trim()]));
        c.slug = body.slug;
        audit(u, 'contentType.update', 'contentType', id, 'Changed: name, slug');
      }
      if (typeof patch.active === 'boolean' && patch.active !== c.active) {
        if (!patch.active && db.contentTypes.filter((x) => x.active).length <= 1) throw new ApiError(409, 'last_active', 'At least one content type must stay active');
        c.active = patch.active;
        audit(u, patch.active ? 'contentType.activate' : 'contentType.deactivate', 'contentType', id, `${patch.active ? 'Activated' : 'Deactivated'} content type ${id}`);
      }
      c.revision += 1;
      save(db);
      return c;
    }),
    reorderContentTypes: op((body = {}) => {
      const u = requirePerm('contenttype.manage');
      if (!checkReorder(db.contentTypes, null, body.orderedIds)) throw validation({ orderedIds: 'tax.val.order' });
      body.orderedIds.forEach((id, i) => { const c = db.contentTypes.find((x) => x.id === id); if (c.order !== i + 1) { c.order = i + 1; c.revision += 1; } });
      audit(u, 'contentType.reorder', 'contentType', 'all', `New order: ${body.orderedIds.join(', ')}`);
      save(db);
      return [...db.contentTypes].sort((a, b) => a.order - b.order);
    }),

    // ---------- locations (places on the map; v0.9.0) ----------
    listPlaces: op(() => {
      requireUser();
      return [...db.places].sort((a, b) => a.order - b.order).map((p) => ({ ...p, counts: { articles: db.articles.filter((a) => a.placeId === p.id).length } }));
    }),
    createPlace: op((input = {}) => {
      const u = requirePerm('location.manage');
      const body = { ...input, slug: String(input.slug ?? '').trim() };
      const errors = validatePlaceInput(body, db.places);
      if (errors) throw validation(errors);
      if (db.places.some((x) => x.id === body.slug)) throw validation({ slug: 'tax.val.slugTaken' });
      const p = placeRecord(body, { id: body.slug });
      Object.assign(p, { active: input.active !== false, order: nextOrder(db.places, null), revision: 1 });
      db.places.push(p);
      audit(u, 'place.create', 'place', p.id, `Created location ${p.id} (${p.lat}, ${p.lon})`);
      save(db);
      return p;
    }),
    updatePlace: op((id, patch = {}, { revision } = {}) => {
      const u = requirePerm('location.manage');
      const p = db.places.find((x) => x.id === id);
      if (!p) throw notFound('Place');
      checkRevision(p, revision);
      const keys = ['name', 'slug', 'region', 'lat', 'lon'].filter((k) => patch[k] !== undefined);
      if (keys.length) {
        const body = {
          name: { ...p.name, ...(patch.name || {}) }, region: { ...(p.region || {}), ...(patch.region || {}) },
          slug: patch.slug !== undefined ? String(patch.slug).trim() : p.slug,
          lat: patch.lat !== undefined ? patch.lat : p.lat, lon: patch.lon !== undefined ? patch.lon : p.lon,
        };
        const errors = validatePlaceInput(body, db.places.filter((x) => x.id !== id));
        if (errors) throw validation(errors);
        const next = placeRecord(body, p); // the id stays: stories keep pointing at it
        const changed = ['name', 'slug', 'region', 'lat', 'lon'].filter((k) => JSON.stringify(next[k]) !== JSON.stringify(p[k]));
        Object.assign(p, next);
        if (changed.length) {
          // Stories keep a copy of the name + coordinates for the public map: refresh it so all stories agree.
          for (const a of db.articles) if (a.placeId === id && a.place) Object.assign(a.place, { name: clone(p.name), lat: p.lat, lon: p.lon });
          audit(u, 'place.update', 'place', id, `Changed: ${changed.join(', ')}`);
        }
      }
      if (typeof patch.active === 'boolean' && patch.active !== p.active) {
        if (!patch.active && db.places.filter((x) => x.active).length <= 1) throw new ApiError(409, 'last_active', 'At least one location must stay active');
        p.active = patch.active;
        audit(u, patch.active ? 'place.activate' : 'place.deactivate', 'place', id, `${patch.active ? 'Activated' : 'Deactivated'} location ${id}`);
      }
      p.revision += 1;
      save(db);
      return p;
    }),
    reorderPlaces: op((body = {}) => {
      const u = requirePerm('location.manage');
      if (!checkReorder(db.places, null, body.orderedIds)) throw validation({ orderedIds: 'tax.val.order' });
      body.orderedIds.forEach((id, i) => { const p = db.places.find((x) => x.id === id); if (p.order !== i + 1) { p.order = i + 1; p.revision += 1; } });
      audit(u, 'place.reorder', 'place', 'all', `New order: ${body.orderedIds.join(', ')}`);
      save(db);
      return [...db.places].sort((a, b) => a.order - b.order);
    }),

    // ---------- articles ----------
    listArticles: op((q = {}) => {
      const u = requireUser(); // everyone sees their own stories; article.read sees all
      const t = now().getTime();
      let list = db.articles.filter((a) => canViewArticle(u, a)); // server-side scoping: reporters see their own
      const statuses = asList(q.status).filter((s) => STATUSES.includes(s));
      if (statuses.length) list = list.filter((a) => statuses.includes(a.status));
      if (q.section) { // a category includes its subcategories
        const ids = [q.section, ...descendants(db.sections, q.section)];
        list = list.filter((a) => a.sectionIds.some((x) => ids.includes(x)));
      }
      if (q.type) list = list.filter((a) => a.typeId === q.type);
      if (q.place) list = list.filter((a) => a.placeId === q.place);
      if (q.authorId) list = list.filter((a) => a.authorId === q.authorId);
      if (q.breaking != null && q.breaking !== '') list = list.filter((a) => a.isBreaking === (q.breaking === true || q.breaking === 'true'));
      if (q.language) {
        list = list.filter((a) => {
          const st = a.translations.find((x) => x.language === q.language)?.status || 'not_started';
          return q.languageStatus ? st === q.languageStatus : st !== 'not_started';
        });
      }
      if (q.overdue === true || q.overdue === 'true') list = list.filter((a) => isOverdue(a, t));
      if (q.reviewableBy) {
        const rv = db.users.find((x) => x.id === q.reviewableBy);
        list = rv ? list.filter((a) => needsReviewBy(rv, a)) : [];
      }
      if (q.from) list = list.filter((a) => a.updatedAt >= q.from);
      if (q.to) list = list.filter((a) => a.updatedAt <= q.to);
      if (q.q) {
        const n = normalize(q.q);
        list = list.filter((a) => normalize(a.translations.map((x) => `${x.headline} ${x.standfirst}`).join(' ')).includes(n));
      }
      const sort = q.sort || '-updatedAt';
      const key = sort.replace(/^-/, '');
      const dirn = sort.startsWith('-') ? -1 : 1;
      list = [...list].sort((a, b) => dirn * String(a[key] || '￿').localeCompare(String(b[key] || '￿')));
      const page = paginate(list, q);
      return { ...page, items: page.items.map(summarize) };
    }),
    getArticle: op((id) => { const u = requireUser(); return view(findArticle(id, u), u); }),
    createArticle: op((input = {}) => {
      const u = requirePerm('article.create');
      const sectionIds = asList(input.sectionIds);
      const errors = {};
      if (!sectionIds.length || sectionIds.length > 2 || new Set(sectionIds).size !== sectionIds.length || !sectionIds.every((s) => isSelectable(db.sections, s))) errors.sectionIds = ['sectionInvalid'];
      const firstType = [...db.contentTypes].sort((x, y) => x.order - y.order).find((c) => c.active);
      const typeId = input.typeId || firstType?.id;
      if (!db.contentTypes.some((c) => c.id === typeId && c.active)) errors.typeId = ['val.type'];
      const place = input.place?.placeId ? db.places.find((p) => p.id === input.place.placeId) : null;
      if (input.place?.placeId && !place?.active) errors.place = ['val.place'];
      if (Object.keys(errors).length) throw validation(errors);
      db.counters.article += 1;
      const id = `n${db.counters.article}`;
      const ts = now().toISOString();
      const a = {
        id, slug: `article-${id}`, status: 'draft', typeId, sectionIds, placeId: place?.id, place: place ? { placeId: place.id, name: place.name, lat: place.lat, lon: place.lon } : undefined,
        tags: [], authorId: u.id, bylineHidden: false, isBreaking: Boolean(input.isBreaking),
        translations: LANGS.map((l) => ({ language: l, isSource: l === 'fa', status: l === 'fa' ? 'draft' : 'not_started', headline: '', standfirst: '', keyPoints: ['', '', ''], bodyHtml: '', origin: 'human' })),
        sources: [], images: [], corrections: [], correctionProposals: [], deadline: input.deadline, createdAt: ts, createdBy: u.id, updatedAt: ts, revision: 1,
      };
      db.articles.push(a);
      db.versions.push({ id: `${id}-v1`, articleId: id, number: 1, createdAt: ts, createdBy: u.id, kind: 'created', summary: 'Created', snapshot: snapshotOf(a) });
      audit(u, 'article.create', 'article', id, 'Draft created');
      save(db);
      return view(a, u);
    }),
    updateArticle: op((id, patch = {}, { revision } = {}) => {
      const u = requireUser();
      const a = findArticle(id, u);
      checkRevision(a, revision);
      const keys = Object.keys(patch).filter((k) => patch[k] !== undefined);
      // Classification (categories, content type, location) is not story text: editors may change it at any status without a correction.
      const onlySections = keys.length > 0 && keys.every((k) => k === 'sectionIds' || k === 'typeId' || k === 'place');
      // Breaking flag + ticker text are not story text: no correction; whoever may edit the story may flag it.
      const onlyBreaking = keys.length > 0 && keys.every((k) => k === 'isBreaking' || k === 'tickerLabel');
      // Moving / double-tagging a story is allowed at any status for editors ("without rewriting").
      const allowed = onlySections && can(u, 'article.edit.any') ? true : canEditArticle(u, a);
      if (!allowed) throw forbidden(onlySections ? 'article.edit.any' : 'article.edit');
      if (a.status === 'published' && !onlySections && !onlyBreaking) {
        throw new ApiError(409, 'correction_required', 'Published stories change only through a correction (proposeCorrection)');
      }
      const errors = {};
      const changed = [];
      if (patch.sectionIds !== undefined) {
        const ids = [...new Set(asList(patch.sectionIds))];
        // New choices must be selectable (active, parents active); a category the story already has may stay.
        if (!ids.length || ids.length > 2 || !ids.every((x) => a.sectionIds.includes(x) || isSelectable(db.sections, x))) errors.sectionIds = ['val.sections'];
        else if (JSON.stringify(ids) !== JSON.stringify(a.sectionIds)) { a.sectionIds = ids; changed.push('sections'); }
      }
      if (patch.typeId !== undefined && patch.typeId !== a.typeId) {
        if (!db.contentTypes.some((c) => c.id === patch.typeId && c.active)) errors.typeId = ['val.type'];
        else { a.typeId = patch.typeId; changed.push('type'); }
      }
      if (patch.place !== undefined) {
        const pl = patch.place;
        if (pl === null) { if (a.place) { a.place = undefined; a.placeId = undefined; changed.push('place'); } }
        else {
          const known = pl.placeId && db.places.find((x) => x.id === pl.placeId);
          const lat = Number(pl.lat ?? known?.lat), lon = Number(pl.lon ?? known?.lon);
          // A new choice must be an active location; the one the story already has may stay after it is switched off.
          const usable = known && (known.active !== false || a.place?.placeId === known.id);
          if (!usable || !(lat >= -90 && lat <= 90) || !(lon >= -180 && lon <= 180)) errors.place = ['val.place'];
          else if (a.place?.placeId !== known.id || a.place.lat !== lat || a.place.lon !== lon) { a.place = { placeId: known.id, name: known.name, lat, lon }; a.placeId = known.id; changed.push('place'); }
        }
      }
      if (patch.bylineHidden !== undefined && Boolean(patch.bylineHidden) !== a.bylineHidden) { a.bylineHidden = Boolean(patch.bylineHidden); changed.push('byline'); }
      if (patch.isBreaking !== undefined && Boolean(patch.isBreaking) !== a.isBreaking) {
        a.isBreaking = Boolean(patch.isBreaking);
        if (!a.isBreaking && a.breaking?.confirmedAt) throw new ApiError(409, 'use_withdraw', 'A confirmed item leaves the ticker through withdrawBreaking (reason required)');
        a.breaking = a.isBreaking ? { flaggedBy: u.id, flaggedAt: now().toISOString(), tickerLabel: a.breaking?.tickerLabel } : undefined; // confirmation resets
        audit(u, a.isBreaking ? 'breaking.flag' : 'breaking.unflag', 'article', a.id, a.isBreaking ? 'Flagged as breaking; waiting for chief editor' : 'Breaking flag removed');
        changed.push('breaking');
      }
      if (patch.tickerLabel !== undefined) {
        if (!a.isBreaking) throw new ApiError(409, 'not_breaking', 'Flag the story as breaking first');
        const err = checkTickerLabel(patch.tickerLabel);
        if (err) Object.assign(errors, err);
        else {
          const next = Object.fromEntries(LANGS.map((l) => [l, String(patch.tickerLabel?.[l] ?? a.breaking.tickerLabel?.[l] ?? '').trim()]).filter(([, v]) => v));
          if (JSON.stringify(next) !== JSON.stringify(a.breaking.tickerLabel || {})) {
            const wasConfirmed = Boolean(a.breaking.confirmedAt);
            a.breaking = { ...a.breaking, tickerLabel: next, confirmedAt: undefined, confirmedBy: undefined }; // new text = new confirmation
            if (wasConfirmed) audit(u, 'breaking.unconfirm', 'article', a.id, 'Ticker text changed; confirmation reset');
            changed.push('tickerLabel');
          }
        }
      }
      if (patch.deadline !== undefined && (patch.deadline || undefined) !== a.deadline) { a.deadline = patch.deadline || undefined; changed.push('deadline'); }
      if (patch.tags !== undefined) { const tags = asList(patch.tags).map(String).slice(0, 20); if (JSON.stringify(tags) !== JSON.stringify(a.tags)) { a.tags = tags; changed.push('tags'); } }
      if (patch.sources !== undefined) {
        const list = Array.isArray(patch.sources) ? patch.sources : [];
        if (list.length > LIMITS.sources) errors.sources = ['val.sourcesMany'];
        const bad = list.some((x) => x.url && !/^https?:\/\//i.test(x.url)); // web addresses only: a mailto: link would publish a person's address
        if (bad) errors.sources = ['val.sourceUrl'];
        if (!errors.sources) {
          const next = mergeSources(a, list, { maySeeConfidential: canSeeConfidential(u, a), nextId: () => `${a.id}-s${++db.counters.source}` });
          const strip = (arr) => JSON.stringify(arr.map(({ id: _i, ...r }) => r));
          if (strip(next) !== strip(a.sources)) { a.sources = next; changed.push('sources'); }
        }
      }
      if (patch.images !== undefined) {
        const list = (Array.isArray(patch.images) ? patch.images : []).filter((im) => db.media.some((m) => m.id === im.mediaId));
        const next = normImages(list);
        if (JSON.stringify(next) !== JSON.stringify(a.images)) { a.images = next; changed.push('images'); }
      }
      if (Object.keys(errors).length) throw validation(errors);
      if (changed.length) {
        a.revision += 1; a.updatedAt = now().toISOString();
        const isMove = changed.every((c) => c === 'sections' || c === 'type') && a.authorId !== u.id;
        const moveAction = changed.includes('sections') ? 'article.moveSection' : 'article.changeType';
        audit(u, isMove ? moveAction : 'article.update', 'article', a.id, `Changed: ${changed.join(', ')}`, undefined, isMove ? { sectionIds: a.sectionIds, typeId: a.typeId } : undefined);
        if (!isMove) versionAfterMetaChange(a, u, `Changed: ${changed.join(', ')}`);
        save(db);
      }
      return view(a, u);
    }),
    hardDeleteArticle: op((id, { reason } = {}) => {
      const u = requirePerm('article.delete.hard');
      if (!reason || String(reason).trim().length < 5) throw validation({ reason: 'val.reason' });
      const a = db.articles.find((x) => x.id === id);
      if (!a) throw notFound('Article');
      if (a.status === 'published') throw new ApiError(409, 'transition_not_allowed', 'Unpublish first');
      db.articles = db.articles.filter((x) => x.id !== id);
      db.versions = db.versions.filter((v) => v.articleId !== id);
      audit(u, 'article.hardDelete', 'article', id, 'Story and its versions permanently deleted', String(reason).trim()); // the log entry stays
      save(db);
    }),
    confirmBreaking: op((id, { revision } = {}) => {
      const u = requireUser();
      const a = findArticle(id, u);
      checkRevision(a, revision);
      const p = checkBreakingConfirm(u, a);
      if (p) throw new ApiError(p.status, p.code, `Cannot confirm: ${p.code}`, p.errors ? { errors: p.errors } : undefined);
      const ts = now().toISOString();
      a.breaking = { ...a.breaking, confirmedBy: u.id, confirmedAt: ts };
      a.revision += 1; a.updatedAt = ts;
      audit(u, 'breaking.confirm', 'article', a.id, 'Breaking item confirmed for the ticker');
      save(db);
      return view(a, u);
    }),
    withdrawBreaking: op((id, { reason } = {}, { revision } = {}) => {
      const u = requireUser();
      const a = findArticle(id, u);
      checkRevision(a, revision);
      const p = checkBreakingWithdraw(u, a, reason);
      if (p) throw new ApiError(p.status, p.code, `Cannot withdraw: ${p.code}`, p.errors ? { errors: p.errors } : undefined);
      const ts = now().toISOString();
      a.isBreaking = false;
      a.breaking = { ...a.breaking, withdrawnBy: u.id, withdrawnAt: ts, withdrawReason: reason.trim() }; // kept for the record; the ticker ignores it
      a.revision += 1; a.updatedAt = ts;
      audit(u, 'breaking.withdraw', 'article', a.id, 'Removed from the breaking ticker', reason.trim());
      save(db);
      return view(a, u);
    }),
    transitionArticle: op((id, req = {}, { revision } = {}) => {
      const u = requireUser();
      const a = findArticle(id, u);
      checkRevision(a, revision);
      const mediaById = Object.fromEntries(db.media.map((m) => [m.id, m]));
      const problem = checkTransition(u, a, req, { now: now().getTime(), mediaById });
      if (problem) {
        if (problem.status === 403) throw new ApiError(403, problem.code, problem.code === 'own_story' ? 'You cannot approve your own story' : problem.code === 'not_native_reviewer' ? 'Only a native Persian reviewer can approve the story' : `Not allowed: ${TRANSITIONS[req.action]?.perm}`);
        throw new ApiError(problem.status, problem.code, `Cannot ${req.action} from ${a.status}`, problem.errors ? { errors: problem.errors } : undefined);
      }
      const ts = now().toISOString();
      const fa = a.translations.find((t) => t.language === 'fa');
      const from = a.status;
      a.status = TRANSITIONS[req.action].to;
      let summary = '', reason;
      switch (req.action) {
        case 'submit': fa.status = 'awaiting_review'; summary = 'Submitted for review'; break;
        case 'approve': fa.status = 'approved'; fa.reviewerId = u.id; fa.reviewedAt = ts; a.lastReview = undefined; a.approvedBy = u.id; a.approvedAt = ts; summary = 'Approved'; break;
        case 'send_back':
          if (['awaiting_review', 'approved'].includes(fa.status)) fa.status = 'draft';
          reason = req.comment.trim();
          a.lastReview = { by: u.id, at: ts, language: 'fa', text: reason };
          a.scheduledAt = undefined; summary = `Sent back (was ${from})`; break;
        case 'schedule': a.scheduledAt = new Date(req.scheduledAt).toISOString(); summary = `Scheduled for ${a.scheduledAt}`; break;
        case 'unschedule': a.scheduledAt = undefined; summary = 'Schedule cancelled'; break;
        case 'publish': {
          const langs = req.languages?.length ? req.languages : approvedLanguages(a);
          a.publishedAt = a.publishedAt || ts; a.lastPublishedAt = ts; a.publishedLanguages = langs; a.scheduledAt = undefined;
          a.unpublishedAt = undefined; a.publishedBy = u.id;
          summary = `Published (${langs.join(', ')})`; break;
        }
        case 'publish_languages': {
          const langs = req.languages?.length ? req.languages : unpublishedApproved(a);
          a.publishedLanguages = [...new Set([...(a.publishedLanguages ?? []), ...langs])]; a.lastPublishedAt = ts;
          summary = `Languages published (${langs.join(', ')})`; break;
        }
        case 'unpublish': reason = req.reason.trim(); a.unpublishedAt = ts; a.unpublishReason = reason; a.unpublishedBy = u.id; summary = 'Unpublished';
          // Nothing marked "needs checking" may go live again unchecked, and an open correction has lost its text.
          for (const t of a.translations) if (t.sourceChangedAt && t.status === 'approved') sendToReview(t);
          { const open = openCorrection(a); if (open) { Object.assign(open, { status: 'withdrawn', decidedBy: u.id, decidedAt: ts }); audit(u, 'correction.withdraw', 'article', a.id, 'Open correction closed: the story was unpublished'); } }
          break;
        case 'restore': if (fa.status === 'approved') fa.status = 'draft'; summary = 'Restored to draft after unpublishing'; break;
        default: break;
      }
      a.revision += 1; a.updatedAt = ts;
      pushVersion(a, u, 'transition', summary);
      const auditName = { send_back: 'sendBack', publish_languages: 'publishLanguages' }[req.action] || req.action;
      audit(u, `article.${auditName}`, 'article', a.id, summary, reason, { from, to: a.status });
      save(db);
      return view(a, u);
    }),
    saveTranslation: op((id, lang, input = {}, { revision, autosave = false } = {}) => {
      const u = requirePerm('translation.edit');
      const a = findArticle(id, u);
      if (!LANGS.includes(lang)) throw notFound('Language');
      if (!canEditArticle(u, a)) throw forbidden('article.edit');
      if (a.status === 'published' && !a.publishedLanguages) a.publishedLanguages = approvedLanguages(a); // freeze before edits
      // Only text readers can see needs a correction; a language not live yet is edited like a draft.
      if (isLive(a, lang)) throw new ApiError(409, 'correction_required', 'Text readers can see changes only through a correction (proposeCorrection)');
      checkRevision(a, revision);
      const t = a.translations.find((x) => x.language === lang);
      const before = clone(t);
      const errors = {};
      const str = (v, max, key) => { if (v === undefined) return undefined; const x = String(v); if (x.length > max) errors[key] = ['val.tooLong']; return x; };
      const next = {
        headline: str(input.headline, LIMITS.headline, 'headline'),
        standfirst: str(input.standfirst, LIMITS.standfirst, 'standfirst'),
        keyPoints: input.keyPoints === undefined ? undefined : [0, 1, 2].map((i) => str(input.keyPoints[i] ?? '', LIMITS.keyPoint, 'keyPoints')),
        // MOCK: the client sanitises before sending. The real server MUST sanitise again with
        // shared/sanitize-policy.json (server-side, not built yet). The mock never renders this HTML itself.
        bodyHtml: input.bodyHtml === undefined ? undefined : String(input.bodyHtml).slice(0, 200000),
      };
      // Source labels of a translation (en/de): stored on the article's public sources. Confidential sources are never translated.
      const labelsBefore = JSON.stringify(a.sources.map((x) => x.label?.[lang] ?? ''));
      if (input.sourceLabels && typeof input.sourceLabels === 'object' && lang !== 'fa') {
        for (const src of a.sources) {
          const v = input.sourceLabels[src.id];
          if (v === undefined || src.confidential) continue;
          if (String(v).length > LIMITS.sourceLabel) { errors.sourceLabels = ['val.tooLong']; continue; }
          src.label = { ...(src.label || {}), [lang]: String(v) };
        }
      }
      if (Object.keys(errors).length) throw validation(errors);
      for (const [k, v] of Object.entries(next)) if (v !== undefined) t[k] = v;
      if (input.origin === 'pasted_from_tool' || input.origin === 'human') t.origin = input.origin;
      if (t.status === 'not_started') t.status = 'draft';
      const textChanged = ['headline', 'standfirst', 'keyPoints', 'bodyHtml'].some((k) => JSON.stringify(before[k]) !== JSON.stringify(t[k]))
        || labelsBefore !== JSON.stringify(a.sources.map((x) => x.label?.[lang] ?? ''));
      // Changed approved text needs a new approval (no silent edits after sign-off).
      let reopened = false;
      if (textChanged && t.status === 'approved') {
        if (lang === 'fa' && ['approved', 'scheduled'].includes(a.status)) {
          t.status = 'awaiting_review'; a.status = 'in_review'; a.scheduledAt = undefined; reopened = true;
        } else t.status = 'draft';
      }
      t.updatedAt = now().toISOString(); t.updatedBy = u.id;
      if (!textChanged && autosave) { save(db); return { ...t, revision: a.revision }; }
      a.revision += 1; a.updatedAt = t.updatedAt;
      if (textChanged && lang === 'fa') sourceTextChanged(a, u);
      if (reopened) audit(u, 'article.reopened', 'article', a.id, 'Approved text changed: back to review');
      if (!autosave) {
        const summary = diffSummary(lang, before, t);
        pushVersion(a, u, 'edit', summary);
        audit(u, 'translation.save', 'translation', `${a.id}:${lang}`, summary);
      }
      save(db);
      return { ...t, revision: a.revision };
    }),
    transitionTranslation: op((id, lang, req = {}, { revision } = {}) => {
      const u = requireUser();
      const a = findArticle(id, u);
      if (!LANGS.includes(lang)) throw notFound('Language');
      checkRevision(a, revision);
      const problem = checkTranslationTransition(u, a, lang, req);
      if (problem) {
        const msg = { not_native_reviewer: `Only a native reviewer for ${lang} can do this`, own_text: 'You cannot approve a translation you last edited',
          language_live: 'This language is live: change it with a correction', source_language: 'Persian follows the article workflow' }[problem.code];
        throw new ApiError(problem.status, problem.code, msg || `Cannot ${req.action} ${lang}`, problem.errors ? { errors: problem.errors } : undefined);
      }
      const t = a.translations.find((x) => x.language === lang);
      const from = t.status;
      const ts = now().toISOString();
      t.status = { request_review: 'awaiting_review', approve: 'approved', send_back: 'draft', confirm: 'approved' }[req.action];
      let reason;
      if (['approve', 'confirm'].includes(req.action)) { t.reviewerId = u.id; t.reviewedAt = ts; t.lastReview = undefined; t.sourceChangedAt = undefined; }
      if (req.action === 'send_back') { reason = req.comment.trim(); t.lastReview = { by: u.id, at: ts, text: reason }; t.reviewerId = undefined; t.reviewedAt = undefined; }
      a.revision += 1; a.updatedAt = ts;
      const summary = req.action === 'confirm' ? `${lang}: still right after the Persian change` : `${lang}: ${from} -> ${t.status}`;
      pushVersion(a, u, 'transition', summary);
      audit(u, `translation.${{ request_review: 'requestReview', send_back: 'sendBack' }[req.action] || req.action}`, 'translation', `${a.id}:${lang}`, summary, reason, { from, to: t.status });
      save(db);
      return { ...t, revision: a.revision };
    }),
    // ---------- corrections: one person writes, another one approves (v0.11.0) ----------
    proposeCorrection: op((id, input = {}, { revision } = {}) => {
      const u = requireUser();
      const a = findArticle(id, u);
      checkRevision(a, revision);
      if (a.status === 'published' && !a.publishedLanguages) a.publishedLanguages = approvedLanguages(a);
      const errors = {};
      const texts = {}, sourceLabels = {};
      for (const x of input.translations || []) {
        if (!LANGS.includes(x.language)) throw notFound('Language');
        const t = a.translations.find((y) => y.language === x.language);
        const text = {
          headline: String(x.headline ?? t.headline), standfirst: String(x.standfirst ?? t.standfirst),
          keyPoints: x.keyPoints ? [0, 1, 2].map((i) => String(x.keyPoints[i] ?? '')) : [...t.keyPoints], bodyHtml: String(x.bodyHtml ?? t.bodyHtml).slice(0, 200000),
        };
        for (const [k, v] of Object.entries(text)) if (k !== 'bodyHtml' && [v].flat().some((y) => y.length > LIMITS[k === 'keyPoints' ? 'keyPoint' : k])) errors[k] = 'val.tooLong';
        if (['headline', 'standfirst', 'keyPoints', 'bodyHtml'].some((k) => JSON.stringify(text[k]) !== JSON.stringify(t[k]))) texts[x.language] = text;
        if (x.language !== 'fa' && x.sourceLabels && Object.keys(x.sourceLabels).length) sourceLabels[x.language] = Object.fromEntries(Object.entries(x.sourceLabels).map(([k, v]) => [k, String(v)]));
      }
      if (input.sources?.length > LIMITS.sources) errors.sources = 'val.sourcesMany';
      else if (input.sources?.some((x) => x.url && !/^https?:\/\//i.test(x.url))) errors.sources = 'val.sourceUrl';
      if (input.images?.some((im) => !db.media.some((m) => m.id === im.mediaId))) errors.images = 'val.images';
      if (Object.keys(errors).length) throw validation(errors);
      const content = { texts, sourceLabels, tags: input.tags, bylineHidden: input.bylineHidden, sources: input.sources, images: input.images, mayChangeConfidential: canSeeConfidential(u, a) };
      return propose(a, u, content, input.notes);
    }),
    /** The story as readers see it now, and as it would be with the correction. */
    getCorrection: op((id, correctionId) => {
      const u = requireUser();
      const a = findArticle(id, u);
      const c = (a.correctionProposals || []).find((x) => x.id === correctionId);
      if (!c) throw notFound('Correction');
      const part = (x) => { const r = redact(x, u); return { translations: r.translations.map(({ language, headline, standfirst, keyPoints, bodyHtml }) => ({ language, headline, standfirst, keyPoints, bodyHtml })), tags: r.tags, bylineHidden: r.bylineHidden, sources: r.sources, images: r.images }; };
      const after = clone(a);
      applyCorrection(after, c.content);
      return { ...proposalSummary(c), before: part(a), after: part(after) };
    }),
    /** The only way to read confidential sources; every time is written to the audit log. */
    showConfidentialSources: op((id, { versionId, correctionId } = {}) => {
      const u = requireUser();
      const a = findArticle(id, u);
      if (!canSeeConfidential(u, a)) throw forbidden('source.confidential.view');
      if (versionId && correctionId) throw validation({ versionId: 'val.unknown' });
      let [story, where] = [a, ''];
      if (versionId) {
        const v = db.versions.find((x) => x.articleId === a.id && x.id === versionId);
        if (!v) throw notFound('Version');
        [story, where] = [v.snapshot, ` of version ${v.number}`];
      }
      if (correctionId) {
        const c = (a.correctionProposals || []).find((x) => x.id === correctionId);
        if (!c) throw notFound('Correction');
        [story, where] = [clone(a), ' of a correction'];
        applyCorrection(story, c.content);
      }
      const sources = story.sources.filter((x) => x.confidential);
      audit(u, 'source.view', 'article', a.id, `Confidential sources${where} shown: ${sources.length}`);
      save(db);
      return sources;
    }),
    transitionCorrection: op((id, correctionId, req = {}, { revision } = {}) => {
      const u = requireUser();
      const a = findArticle(id, u);
      checkRevision(a, revision);
      const c = (a.correctionProposals || []).find((x) => x.id === correctionId);
      if (!c) throw notFound('Correction');
      const problem = checkCorrectionTransition(u, c, req);
      if (problem) throw new ApiError(problem.status, problem.code, `Cannot ${req.action}: ${problem.code}`, problem.errors ? { errors: problem.errors } : undefined);
      const ts = now().toISOString();
      Object.assign(c, { decidedBy: u.id, decidedAt: ts, status: { approve: 'approved', send_back: 'sent_back', withdraw: 'withdrawn' }[req.action] });
      a.revision += 1; a.updatedAt = ts;
      if (req.action === 'approve') {
        const changed = applyCorrection(a, c.content, { nextId: () => `${a.id}-s${++db.counters.source}` });
        if (c.content.texts.fa) sourceTextChanged(a, u); // first mark English and German, then clear the ones corrected here
        for (const l of Object.keys(c.content.texts)) Object.assign(a.translations.find((t) => t.language === l), { updatedAt: ts, updatedBy: c.proposedBy, reviewerId: u.id, reviewedAt: ts, sourceChangedAt: undefined });
        a.corrections = [...(a.corrections || []), { at: ts, by: c.proposedBy, approvedBy: u.id, notes: c.notes }];
        a.correctedAt = ts;
        pushVersion(a, { id: c.proposedBy }, c.restoredFrom ? 'restore' : 'correction', `Correction: ${changed.join(', ')}`, { correctionNotes: c.notes, approvedBy: u.id, ...(c.restoredFrom ? { restoredFrom: c.restoredFrom } : {}) });
        audit(u, 'correction.approve', 'article', a.id, 'Correction approved and published', auditNotes(c.notes));
      } else if (req.action === 'send_back') {
        c.decisionComment = req.comment.trim();
        audit(u, 'correction.sendBack', 'article', a.id, 'Correction sent back; readers keep the current text', c.decisionComment);
      } else audit(u, 'correction.withdraw', 'article', a.id, 'Correction withdrawn by its author');
      save(db);
      return view(a, u);
    }),
    requestMachineTranslation: op(() => { requirePerm('translation.edit'); throw notConnected('aiTranslation'); }),
    listVersions: op((id) => {
      const a = findArticle(id, requireUser());
      return db.versions.filter((v) => v.articleId === a.id).sort((x, y) => y.number - x.number).map(({ snapshot, ...rest }) => rest);
    }),
    getVersion: op((id, versionId) => {
      const a = findArticle(id, requireUser());
      const v = db.versions.find((x) => x.articleId === a.id && x.id === versionId);
      if (!v) throw notFound('Version');
      return { ...v, snapshot: redact(v.snapshot, requireUser()) };
    }),
    restoreVersion: op((id, versionId, body = {}, { revision } = {}) => {
      const u = requirePerm('article.edit.any');
      const a = findArticle(id, u);
      checkRevision(a, revision);
      if (!canEditArticle(u, a)) throw forbidden('article.edit');
      const v = db.versions.find((x) => x.articleId === a.id && x.id === versionId);
      if (!v) throw notFound('Version');
      const snap = v.snapshot;
      if (a.status === 'published') { // readers see this story: the restore waits for a second person
        const texts = {};
        for (const t of snap.translations) {
          const cur = a.translations.find((x) => x.language === t.language);
          const { headline, standfirst, keyPoints, bodyHtml } = t;
          if (isLive(a, t.language) && ['headline', 'standfirst', 'keyPoints', 'bodyHtml'].some((k) => JSON.stringify(t[k]) !== JSON.stringify(cur[k]))) texts[t.language] = { headline, standfirst, keyPoints, bodyHtml };
        }
        return propose(a, u, { texts, sourceLabels: {}, tags: snap.tags || [], bylineHidden: snap.bylineHidden, sources: snap.sources, images: snap.images, mayChangeConfidential: canSeeConfidential(u, a) }, body.correctionNotes, { restoredFrom: v.id });
      }
      // Content only; status, workflow dates and history stay as they are (history is never rewritten).
      for (const t of a.translations) {
        const old = snap.translations.find((x) => x.language === t.language);
        if (!old) continue;
        const changed = ['headline', 'standfirst', 'keyPoints', 'bodyHtml'].some((k) => JSON.stringify(old[k]) !== JSON.stringify(t[k]));
        Object.assign(t, { headline: old.headline, standfirst: old.standfirst, keyPoints: clone(old.keyPoints), bodyHtml: old.bodyHtml });
        if (changed && t.status === 'approved') {
          if (t.language === 'fa' && ['approved', 'scheduled'].includes(a.status)) { t.status = 'awaiting_review'; a.status = 'in_review'; a.scheduledAt = undefined; }
          else t.status = 'draft';
        }
        if (changed && t.language === 'fa') sourceTextChanged(a, u);
      }
      Object.assign(a, { typeId: snap.typeId || a.typeId, sectionIds: clone(snap.sectionIds), place: clone(snap.place), placeId: snap.placeId, bylineHidden: snap.bylineHidden,
        sources: clone(snap.sources), images: clone(snap.images) });
      const ts = now().toISOString();
      a.revision += 1; a.updatedAt = ts;
      pushVersion(a, u, 'restore', `Restored version ${v.number}`, { restoredFrom: v.id });
      audit(u, 'version.restore', 'article', a.id, `Restored version ${v.number}`, undefined, { versionId: v.id });
      save(db);
      return view(a, u);
    }),

    // ---------- media ----------
    listMedia: op((q = {}) => {
      requireUser();
      let list = db.media.filter((m) => (q.status ? m.status === q.status : m.status === 'active'));
      if (q.q) { const n = normalize(q.q); list = list.filter((m) => normalize(`${Object.values(m.alt).join(' ')} ${Object.values(m.caption).join(' ')} ${m.credit} ${m.fileName}`).includes(n)); }
      return paginate(list, q);
    }),
    getMedia: op((id) => { requireUser(); const m = db.media.find((x) => x.id === id); if (!m) throw notFound('Media'); return m; }),
    uploadMedia: op((input = {}) => {
      requirePerm('media.upload');
      // Same checks as the server will run, then stop: there is no file storage yet. Never pretend it was saved.
      const errors = { ...(validateMediaFile(input.file) || {}), ...(validateMediaMeta(input) || {}) };
      if (Object.keys(errors).length) throw validation(errors);
      throw notConnected('fileStorage');
    }),
    updateMedia: op((id, patch = {}, { revision } = {}) => {
      const u = requirePerm(['media.upload', 'media.manage']);
      const m = db.media.find((x) => x.id === id);
      if (!m) throw notFound('Media');
      checkRevision(m, revision);
      const changed = [];
      if (patch.status !== undefined && patch.status !== m.status) {
        if (!can(u, 'media.manage')) throw forbidden('media.manage');
        if (!['active', 'archived'].includes(patch.status)) throw validation({ status: 'val.media.status' });
        m.status = patch.status; changed.push('status');
        audit(u, patch.status === 'archived' ? 'media.archive' : 'media.restore', 'media', id, patch.status === 'archived' ? 'Archived (not deleted; stories that use it keep it)' : 'Back in the library');
      }
      const textKeys = ['alt', 'caption', 'credit'].filter((k) => patch[k] !== undefined);
      if (textKeys.length) {
        if (!can(u, ['media.upload', 'media.manage'])) throw forbidden('media.upload');
        const next = {
          alt: { ...m.alt, ...(patch.alt || {}) }, caption: { ...m.caption, ...(patch.caption || {}) }, credit: patch.credit !== undefined ? String(patch.credit).trim() : m.credit,
        };
        for (const k of ['alt', 'caption']) for (const l of LANGS) next[k][l] = String(next[k][l] || '').trim();
        const errors = validateMediaMeta(next);
        if (errors) throw validation(errors);
        if (JSON.stringify(next) !== JSON.stringify({ alt: m.alt, caption: m.caption, credit: m.credit })) {
          Object.assign(m, next); changed.push('text');
          audit(u, 'media.update', 'media', id, 'Alt text, caption or credit changed');
        }
      }
      if (changed.length) { m.revision += 1; m.updatedAt = now().toISOString(); save(db); }
      return m;
    }),

    // ---------- audit ----------
    listAuditLog: op((q = {}) => {
      requirePerm('auditlog.view');
      let list = db.audit;
      if (q.actorId) list = list.filter((e) => e.actorId === q.actorId);
      if (q.action) list = list.filter((e) => e.action === q.action || e.action.startsWith(q.action + '.'));
      if (q.entityType) list = list.filter((e) => e.entityType === q.entityType);
      if (q.entityId) list = list.filter((e) => e.entityId === q.entityId || e.entityId.startsWith(`${q.entityId}:`)); // story + its languages
      if (q.from) list = list.filter((e) => e.at >= q.from);
      if (q.to) list = list.filter((e) => e.at <= q.to);
      return paginate(list, q);
    }),

    // ---------- feature flags ----------
    listFeatureFlags: op(() => flagList()),
    /** Publishing.Api preview (no sign-in): what the public ticker would show in one language, or null (= 204). */
    getBreaking: op((lang = 'fa') => tickerItem(db.articles, lang)),
    updateFeatureFlag: op(() => { requirePerm('role.manage'); throw notInMockYet('updateFeatureFlag (flags are set in admin/src/js/config/feature-flags.js in this stage)'); }),

    // ---------- prototype-only helpers (not part of the contract) ----------
    /** Re-seed the demo data. Prototype tools only. */
    resetDemoData: async () => { storage.removeItem(DB_KEY); db = load(); },
    /** True when a mock session exists (used by the router before calling getMe). */
    hasSession: () => Boolean(currentUser()),
    /** Demo sign-in for the role switcher: same path as login with the demo account email. */
    demoAccounts: () => db.users.filter((u) => u.status === 'active').map(({ id, roleId, displayName, email }) => ({
      id, roleId, displayName, email, roleName: db.roles.find((r) => r.id === roleId)?.name || {},
      directCount: db.grants.filter((g) => g.userId === id && grantState(g, now()) === 'active').length,
    })),
  };
  return api;
}
