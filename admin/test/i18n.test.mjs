import { test } from 'node:test';
import assert from 'node:assert/strict';
import fa from '../src/js/i18n/fa.js';
import en from '../src/js/i18n/en.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

test('fa and en have exactly the same keys and no empty strings', () => {
  assert.deepEqual(Object.keys(fa).sort(), Object.keys(en).sort());
  for (const [k, v] of Object.entries({ ...fa, ...en })) assert.ok(String(v).trim(), k);
});

test('placeholders match between languages', () => {
  const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const k of Object.keys(en)) assert.equal(vars(fa[k]), vars(en[k]), k);
});

test("every t('key') used in screens exists", () => {
  const dir = new URL('../src/js/', import.meta.url).pathname;
  const files = [];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.js') && !p.includes('/i18n/')) files.push(p); } };
  walk(dir);
  for (const f of files) {
    for (const m of readFileSync(f, 'utf8').matchAll(/\bt\('([\w.]+)'/g)) assert.ok(m[1] in en, `${m[1]} in ${f}`);
  }
});
