import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_FLAGS, FLAG_KEYS, isEnabled, applyServerFlags, loadOverrides, resetFlagState, flagList } from '../src/js/config/feature-flags.js';
import { MemoryStorage } from './helpers.mjs';
import fa from '../src/js/i18n/fa.js';
import en from '../src/js/i18n/en.js';

beforeEach(resetFlagState);

test('all unfinished features ship disabled', () => {
  for (const k of FLAG_KEYS) assert.equal(isEnabled(k), false, k);
  for (const k of ['aiTranslation', 'realAuth', 'passwordReset', 'serverPermissions', 'fileStorage', 'scheduledPublishing', 'emailNotifications']) assert.ok(FLAG_KEYS.includes(k), k);
});

test('config is frozen (flags change in one place, not at runtime)', () => {
  assert.ok(Object.isFrozen(FEATURE_FLAGS));
});

test('unknown flag is off (fail closed)', () => {
  assert.equal(isEnabled('doesNotExist'), false);
});

test('server flags override defaults; unknown server keys are ignored', () => {
  applyServerFlags([{ key: 'aiTranslation', enabled: true }, { key: 'evil', enabled: true }]);
  assert.equal(isEnabled('aiTranslation'), true);
  assert.equal(isEnabled('evil'), false);
});

test('dev overrides win over server flags and ignore invalid JSON / non-boolean values', () => {
  const s = new MemoryStorage();
  applyServerFlags([{ key: 'realAuth', enabled: true }]);
  s.setItem('pn.admin.flags', JSON.stringify({ realAuth: false, fileStorage: 'yes' }));
  loadOverrides(s);
  assert.equal(isEnabled('realAuth'), false);
  assert.equal(isEnabled('fileStorage'), false);
  s.setItem('pn.admin.flags', '{not json');
  loadOverrides(s);
  assert.equal(isEnabled('realAuth'), true);
});

test('every flag has a tooltip and a name in every UI language', () => {
  for (const k of FLAG_KEYS) for (const d of [fa, en]) {
    assert.ok(d[`nc.tip.${k}`], `tooltip ${k}`);
    assert.ok(d[`flag.${k}`], `name ${k}`);
  }
  assert.equal(en['nc.label'], 'Not connected yet');
});

test('flagList exposes the shape of the FeatureFlag schema', () => {
  for (const f of flagList()) { assert.equal(typeof f.key, 'string'); assert.equal(typeof f.enabled, 'boolean'); }
});
