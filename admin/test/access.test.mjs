// v0.10.0 (addendum v4): roles, direct grants, effective permissions, invite-only accounts. Pure rules + mock server.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  effectivePermissions, rolePermissions, permissionSources, grantState, expiryFromDate, checkReason, validateRoleInput,
  checkRoleDeactivate, roleChange, checkGrant, checkGrantRemoval, roleUsers, reactivatedStatus,
} from '../src/js/domain/access.js';
import { checkAccountChange, checkAccountReason } from '../src/js/domain/accounts.js';
import { SEED_ROLES, DANGEROUS, seedPermissionsFor } from '../src/js/config/permissions.js';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { migrateDb } from '../src/js/api/seed.js';
import { MemoryStorage, seedContent } from './helpers.mjs';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const day = 864e5;
const roles = SEED_ROLES.map((r) => ({ ...r, active: true }));
const neda = { id: 'a1', roleId: 'reporter', status: 'active' };
const grant = (code, extra = {}) => ({ id: `g-${code}`, userId: 'a1', permissionCode: code, reason: 'photo desk cover', grantedBy: 'u-admin', grantedAt: new Date(NOW - day).toISOString(), expiresAt: null, removedAt: null, ...extra });

test('effective permissions = role + active direct grants (expired and removed ones do not count)', () => {
  const grants = [
    grant('media.manage'),
    grant('auditlog.view', { expiresAt: new Date(NOW - 1000).toISOString() }),
    grant('breaking.confirm', { removedAt: new Date(NOW - 1000).toISOString() }),
  ];
  const eff = effectivePermissions(neda, roles, grants, NOW);
  assert.ok(eff.includes('media.manage'));
  assert.equal(eff.includes('auditlog.view'), false, 'expired');
  assert.equal(eff.includes('breaking.confirm'), false, 'removed');
  assert.deepEqual(new Set(eff), new Set([...rolePermissions(neda, roles), 'media.manage']));
  const src = permissionSources(neda, roles, grants, NOW);
  assert.deepEqual(src.find((s) => s.code === 'media.manage'), { code: 'media.manage', from: 'direct', expiresAt: null });
  assert.equal(src.find((s) => s.code === 'article.create').from, 'role');
});

test('expiry: a grant stops at its expiry time; dates end at 23:59:59 Tehran time', () => {
  const g = grant('media.manage', { expiresAt: new Date(NOW + day).toISOString() });
  assert.equal(grantState(g, NOW), 'active');
  assert.equal(grantState(g, NOW + 2 * day), 'expired');
  assert.equal(grantState({ ...g, removedAt: new Date(NOW).toISOString() }, NOW), 'removed');
  assert.equal(expiryFromDate('2026-12-31'), '2026-12-31T20:29:59.000Z');
  assert.equal(expiryFromDate(''), null);
  assert.equal(expiryFromDate('31.12.2026'), undefined);
});

test('dangerous permissions are never effective outside the Administrator role, even if stored data says so', () => {
  const sneaky = [{ ...roles[0], permissionCodes: [...roles[0].permissionCodes, 'user.manage'] }, ...roles.slice(1)];
  assert.equal(effectivePermissions(neda, sneaky, [], NOW).includes('user.manage'), false);
  assert.equal(effectivePermissions(neda, roles, [grant('role.manage')], NOW).includes('role.manage'), false);
  for (const c of DANGEROUS) assert.ok(effectivePermissions({ id: 'x', roleId: 'admin', status: 'active' }, roles, [], NOW).includes(c));
});

test('deactivated users and inactive roles give nothing', () => {
  assert.deepEqual(effectivePermissions({ ...neda, status: 'deactivated' }, roles, [grant('media.manage')], NOW), []);
  const off = roles.map((r) => (r.id === 'reporter' ? { ...r, active: false } : r));
  assert.deepEqual(effectivePermissions(neda, off, [], NOW), []);
});

test('direct grant rules: reason required, never dangerous, not already in the role or granted, expiry in the future', () => {
  const ctx = { roles, grants: [], now: NOW };
  assert.equal(checkGrant(neda, { permissionCode: 'media.manage', reason: 'photo desk cover' }, ctx), null);
  assert.equal(checkGrant(neda, { permissionCode: 'media.manage', reason: 'x' }, ctx).errors.reason, 'acc.val.reason');
  assert.equal(checkGrant(neda, { permissionCode: 'media.manage', reason: '' }, ctx).errors.reason, 'acc.val.reason');
  for (const c of DANGEROUS) assert.equal(checkGrant(neda, { permissionCode: c, reason: 'needed today' }, ctx).code, 'permission_dangerous', c);
  assert.equal(checkGrant(neda, { permissionCode: 'article.create', reason: 'needed today' }, ctx).code, 'permission_in_role');
  assert.equal(checkGrant(neda, { permissionCode: 'media.manage', reason: 'again please' }, { ...ctx, grants: [grant('media.manage')] }).code, 'permission_granted');
  assert.equal(checkGrant(neda, { permissionCode: 'media.manage', reason: 'again please' }, { ...ctx, grants: [grant('media.manage', { expiresAt: new Date(NOW - 1).toISOString() })] }), null, 'an expired grant can be renewed');
  assert.equal(checkGrant(neda, { permissionCode: 'media.manage', reason: 'photo desk', expiresAt: new Date(NOW - day).toISOString() }, ctx).errors.expiresAt, 'acc.val.expiryPast');
  assert.equal(checkGrant(neda, { permissionCode: 'media.manage', reason: 'photo desk', expiresAt: new Date(NOW + 400 * day).toISOString() }, ctx).errors.expiresAt, 'acc.val.expiryFar');
  assert.equal(checkGrant(neda, { permissionCode: 'no.such', reason: 'photo desk' }, ctx).errors.permissionCode, 'acc.val.unknownPermission');
  assert.equal(checkGrant({ ...neda, status: 'deactivated' }, { permissionCode: 'media.manage', reason: 'photo desk' }, ctx).code, 'user_deactivated');
});

test('removing a grant needs a reason and happens once', () => {
  assert.equal(checkGrantRemoval(grant('media.manage'), 'no longer needed'), null);
  assert.equal(checkGrantRemoval(grant('media.manage'), '').errors.reason, 'acc.val.reason');
  assert.equal(checkGrantRemoval(grant('media.manage', { removedAt: new Date(NOW).toISOString() }), 'again').code, 'grant_removed');
  assert.equal(checkGrantRemoval(undefined, 'whatever').status, 404);
  assert.equal(checkReason('  four '), 'acc.val.reason');
});

test('roles: names in three languages, unique id, fixed codes only, dangerous only (and always) in the Administrator role', () => {
  const input = { id: 'photo-desk', name: { fa: 'میز عکس', en: 'Photo desk', de: 'Bildredaktion' }, permissionCodes: ['media.upload', 'media.manage'] };
  assert.equal(validateRoleInput(input, roles), null);
  assert.equal(validateRoleInput({ ...input, id: 'editor' }, roles).id, 'acc.val.roleTaken');
  assert.equal(validateRoleInput({ ...input, id: 'Photo Desk' }, roles).id, 'tax.val.slug');
  assert.ok(validateRoleInput({ ...input, name: { fa: '', en: 'x', de: '' } }, roles)['name.fa']);
  assert.equal(validateRoleInput({ ...input, permissionCodes: ['media.invent'] }, roles).permissionCodes, 'acc.val.unknownPermission');
  assert.equal(validateRoleInput({ ...input, permissionCodes: ['user.manage'] }, roles).permissionCodes, 'acc.val.dangerousRole');
  assert.equal(validateRoleInput({ permissionCodes: ['article.read'] }, roles, { creating: false, roleId: 'admin' }).permissionCodes, 'acc.val.adminKeepsDangerous');
  assert.equal(validateRoleInput({ permissionCodes: ['article.read', ...DANGEROUS] }, roles, { creating: false, roleId: 'admin' }), null);
  assert.equal(validateRoleInput({ permissionCodes: [...seedPermissionsFor('editor'), 'role.manage'] }, roles, { creating: false, roleId: 'editor' }).permissionCodes, 'acc.val.dangerousRole');
});

test('role edits report how many people they affect; roles in use or the Administrator role cannot be deactivated', () => {
  const users = [neda, { id: 'a3', roleId: 'reporter', status: 'invited' }, { id: 'x', roleId: 'reporter', status: 'deactivated' }];
  assert.equal(roleUsers('reporter', users).length, 2, 'active + invited, not deactivated');
  const ch = roleChange(roles[0], [...roles[0].permissionCodes.filter((c) => c !== 'media.upload'), 'auditlog.view'], users);
  assert.deepEqual(ch, { added: ['auditlog.view'], removed: ['media.upload'], users: 2 });
  assert.equal(checkRoleDeactivate(roles[0], users), 'role_in_use');
  assert.equal(checkRoleDeactivate(roles[0], [users[2]]), null);
  assert.equal(checkRoleDeactivate({ id: 'admin' }, []), 'role_admin');
});

test('accounts: the last active administrator keeps the role and stays active; reason for role and state changes', () => {
  const admin = { id: 'u-admin', roleId: 'admin', status: 'active' };
  const invitedAdmin = { id: 'u-2', roleId: 'admin', status: 'invited' };
  const other = { id: 'u-x' };
  assert.equal(checkAccountChange(other, admin, { active: false }, [admin, invitedAdmin]), 'last_admin', 'an invited admin does not count');
  assert.equal(checkAccountChange(other, admin, { roleId: 'editor' }, [admin]), 'last_admin');
  assert.equal(checkAccountChange(other, admin, { active: false }, [admin, { ...invitedAdmin, status: 'active' }]), null);
  assert.equal(checkAccountChange(admin, admin, { roleId: 'editor' }, [admin]), 'self_lockout');
  assert.deepEqual(checkAccountReason(neda, { roleId: 'editor' }), { reason: 'acc.val.reason' });
  assert.deepEqual(checkAccountReason(neda, { active: false, reason: 'no' }), { reason: 'acc.val.reason' });
  assert.equal(checkAccountReason(neda, { roleId: 'editor', reason: 'promoted to desk editor' }), null);
  assert.equal(checkAccountReason(neda, { displayName: { fa: 'x', en: 'x' } }), null, 'a name change needs no reason');
  assert.equal(reactivatedStatus({ status: 'deactivated' }), 'invited');
  assert.equal(reactivatedStatus({ status: 'deactivated', firstSignInAt: '2026-11-01T00:00:00Z' }), 'active');
});

// ---------------------------------------------------------------- mock server
let api;
beforeEach(() => { api = createMockAdapter({ storage: new MemoryStorage(), sessionStorage: new MemoryStorage(), seedContent }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });

test('mock: invite-only - invited user appears as invited, signs in, becomes active; unknown emails are refused', async () => {
  await as('admin');
  const u = await api.inviteUser({ displayName: { fa: 'سارا', en: 'Sara' }, email: '  Sara.New@Paranews.Example ', roleId: 'reporter' });
  assert.equal(u.status, 'invited');
  assert.equal(u.email, 'sara.new@paranews.example', 'stored lowercase');
  assert.equal((await api.listUsers({ status: 'invited' })).items.length, 1);
  await assert.rejects(api.inviteUser({ displayName: { fa: 'x', en: 'x' }, email: 'SARA.NEW@paranews.example', roleId: 'reporter' }), (e) => e.problem.errors.email === 'val.user.emailTaken');
  await assert.rejects(api.login({ username: 'stranger@paranews.example', password: 'x' }), (e) => e.status === 401, 'no self-registration');
  assert.equal(typeof api.register, 'undefined');
  await api.login({ username: 'sara.new@paranews.example', password: 'x' });
  assert.equal((await api.getMe()).status, 'active');
  await as('admin');
  assert.ok((await api.listAuditLog({ action: 'user.invite' })).items[0].summary.includes('no invitation email sent'));
});

test('mock: effective permissions from /me/permissions; the demo journalist sees one more permission than a normal one', async () => {
  await as('neda');
  const plain = await api.getMyPermissions();
  await as('kian');
  const kian = await api.getMyPermissions();
  assert.deepEqual(kian.permissions.filter((c) => !plain.permissions.includes(c)), ['media.manage']);
  assert.deepEqual(kian.rolePermissions, plain.rolePermissions, 'same role');
  assert.equal(kian.sources.find((s) => s.code === 'media.manage').from, 'direct');
  const m = (await api.listMedia({})).items[0];
  await api.updateMedia(m.id, { status: 'archived' }, { revision: m.revision }); // Kian may archive
  await as('neda');
  const m2 = (await api.listMedia({})).items[0];
  await assert.rejects(api.updateMedia(m2.id, { status: 'archived' }, { revision: m2.revision }), (e) => e.status === 403, 'Neda may not');
});

test('mock: grant and remove direct permissions with reasons; dangerous refused; audit records who, when, why', async () => {
  await as('admin');
  await assert.rejects(api.addPermissionGrant('a1', { permissionCode: 'auditlog.view' }), (e) => Boolean(e.status === 400 && e.problem.errors.reason));
  await assert.rejects(api.addPermissionGrant('a1', { permissionCode: 'user.manage', reason: 'help with accounts' }), (e) => e.status === 409 && e.problem.code === 'permission_dangerous');
  const g = await api.addPermissionGrant('a1', { permissionCode: 'auditlog.view', reason: 'Fact-check week', expiresAt: new Date(Date.now() + 7 * day).toISOString() });
  assert.equal(g.state, 'active');
  assert.ok((await api.getUser('a1')).permissions.includes('auditlog.view'));
  assert.ok((await api.listUsers({ hasDirect: 'true' })).items.some((u) => u.id === 'a1'));
  await assert.rejects(api.removePermissionGrant('a1', g.id, {}), (e) => e.status === 400);
  await api.removePermissionGrant('a1', g.id, { reason: 'Fact-check finished' });
  assert.equal((await api.getUser('a1')).permissions.includes('auditlog.view'), false);
  const history = await api.listUserGrants('a1');
  assert.equal(history[0].state, 'removed'); assert.equal(history[0].removalReason, 'Fact-check finished'); assert.equal(history[0].removedBy, 'u-admin');
  const log = (await api.listAuditLog({ action: 'permission' })).items;
  assert.deepEqual(log.slice(0, 2).map((e) => [e.action, e.actorId, e.reason]), [['permission.revoke', 'u-admin', 'Fact-check finished'], ['permission.grant', 'u-admin', 'Fact-check week']]);
  assert.ok(log[0].at);
});

test('mock: direct grants report lists everyone with direct permissions (active + expired by default)', async () => {
  await as('admin');
  const rep = await api.listPermissionGrants({});
  assert.deepEqual(rep.items.map((g) => [g.userId, g.permissionCode, g.state]).sort(), [['a3', 'auditlog.view', 'expired'], ['u-kian', 'media.manage', 'active']]);
  assert.equal((await api.listPermissionGrants({ state: 'active' })).total, 1);
  for (const g of rep.items) { assert.ok(g.reason); assert.ok(g.grantedBy); assert.ok(g.grantedAt); }
  await as('maria');
  await assert.rejects(api.listPermissionGrants({}), (e) => e.status === 403);
});

test('mock: roles - create from the fixed list, edit with reason (affects everyone), dangerous refused, no deactivation while in use', async () => {
  await as('maria');
  await assert.rejects(api.createRole({ id: 'x', name: { fa: 'x', en: 'x', de: 'x' }, permissionCodes: [] }), (e) => e.status === 403);
  await as('admin');
  await assert.rejects(api.createRole({ id: 'desk', name: { fa: 'میز', en: 'Desk', de: 'Desk' }, permissionCodes: ['role.manage'] }), (e) => e.problem.errors.permissionCodes === 'acc.val.dangerousRole');
  const r = await api.createRole({ id: 'photo-desk', name: { fa: 'میز عکس', en: 'Photo desk', de: 'Bildredaktion' }, permissionCodes: ['media.manage', 'media.upload'] });
  assert.deepEqual(r.permissionCodes, ['media.upload', 'media.manage'], 'fixed order');
  const reporter = (await api.listRoles()).find((x) => x.id === 'reporter');
  assert.equal(reporter.userCount, 3);
  await assert.rejects(api.updateRole('reporter', { permissionCodes: [...reporter.permissionCodes, 'auditlog.view'] }, { revision: reporter.revision }), (e) => Boolean(e.problem.errors.reason));
  await api.updateRole('reporter', { permissionCodes: [...reporter.permissionCodes, 'auditlog.view'], reason: 'Reporters check corrections' }, { revision: reporter.revision });
  const e = (await api.listAuditLog({ action: 'role.update' })).items[0];
  assert.equal(e.details.users, 3); assert.deepEqual(e.details.added, ['auditlog.view']); assert.equal(e.reason, 'Reporters check corrections');
  await as('neda');
  assert.ok((await api.getMe()).permissions.includes('auditlog.view'), 'the role change reaches every reporter');
  await as('admin');
  await assert.rejects(api.updateRole('reporter', { active: false, reason: 'not needed' }), (er) => er.status === 409 && er.problem.code === 'role_in_use');
  await assert.rejects(api.updateRole('admin', { active: false, reason: 'not needed' }), (er) => er.problem.code === 'role_admin');
  await assert.rejects(api.updateRole('admin', { permissionCodes: ['article.read'], reason: 'trim it down' }), (er) => er.problem.errors.permissionCodes === 'acc.val.adminKeepsDangerous');
  await api.updateRole('photo-desk', { active: false, reason: 'merged into editors' }, { revision: 1 });
  await assert.rejects(api.inviteUser({ displayName: { fa: 'x', en: 'x' }, email: 'p@paranews.example', roleId: 'photo-desk' }), (er) => er.problem.errors.roleId === 'val.user.role');
});

test('mock: deactivation stops access at once (open session too); last active administrator protected; role change needs a reason', async () => {
  await as('neda');
  const other = api;
  await as('admin');
  await assert.rejects(api.updateUser('a1', { roleId: 'editor' }), (e) => Boolean(e.status === 400 && e.problem.errors.reason));
  await api.updateUser('a1', { roleId: 'editor', reason: 'Promoted to desk editor' });
  assert.equal((await api.listAuditLog({ action: 'user.role' })).items[0].reason, 'Promoted to desk editor');
  await assert.rejects(api.updateUser('u-admin', { active: false, reason: 'leaving' }), (e) => e.problem.code === 'self_lockout');
  await api.updateUser('a1', { active: false, reason: 'Contract ended' });
  assert.equal((await api.getUser('a1')).status, 'deactivated');
  assert.deepEqual((await api.getUser('a1')).permissions, []);
  await assert.rejects(as('neda'), (e) => e.status === 401);
  await api.updateUser('a1', { active: true, reason: 'Back from leave' });
  assert.equal((await api.getUser('a1')).status, 'active');
  assert.equal((await api.listAuditLog({ action: 'user.activate' })).items[0].reason, 'Back from leave');
  void other;
});

test('migration schema 3 -> 4 keeps people and roles, adds status, roles, grants and the demo journalist', () => {
  const old = { schemaVersion: 3, users: [{ id: 'a1', role: 'reporter', active: true, email: 'neda@paranews.example', displayName: {}, createdAt: '2026-11-01T08:00:00Z' }, { id: 'z', role: 'editor', active: false, email: 'z@x.y', displayName: {} }], audit: [{ actorId: 'a1' }], articles: [], counters: {} };
  const db = migrateDb(old);
  assert.equal(db.schemaVersion, 5);
  assert.equal(db.users[0].roleId, 'reporter'); assert.equal(db.users[0].role, undefined); assert.equal(db.users[0].status, 'active');
  assert.equal(db.users[1].status, 'deactivated');
  assert.ok(db.users.some((u) => u.id === 'u-kian'));
  assert.equal(db.roles.length, 4);
  assert.ok(db.grants.length >= 1);
  assert.equal(db.audit[0].actorRole, 'reporter');
});
