// The adapter for the real API: what it sends, and that its answers and errors look like the mock's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createHttpAdapter } from '../src/js/api/http-adapter.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/** An adapter whose server answers with the given [status, body] pairs, in order. */
function withServer(...answers) {
  const sent = [];
  const fetch = async (url, init) => {
    sent.push({ url: String(url), ...init });
    const [status, body] = answers.shift() ?? [200, {}];
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  };
  return { api: createHttpAdapter({ baseUrl: 'https://admin-api.example/api/v1/', fetch }), sent };
}

test('the generated client belongs to the current contract (otherwise: npm run client)', () => {
  assert.ok(read('../src/js/api/client.generated.js').includes(createHash('sha256').update(read('../../contracts/openapi.yaml')).digest('hex')));
});

test('addresses, queries, bodies and revisions are sent as the contract says', async () => {
  const { api, sent } = withServer();
  await api.listArticles({ status: ['draft', 'in_review'], q: '', page: 2 });
  await api.saveTranslation('a/b', 'en', { headline: 'x' }, { revision: 7, autosave: true });
  assert.deepEqual([sent[0].method, sent[0].url, sent[0].body], ['GET', 'https://admin-api.example/api/v1/articles?status=draft%2Cin_review&page=2', undefined]);
  assert.deepEqual([sent[1].method, sent[1].url, sent[1].body], ['PUT', 'https://admin-api.example/api/v1/articles/a%2Fb/translations/en?autosave=true', '{"headline":"x"}']);
  assert.equal(sent[1].headers['If-Match'], '"7"');
  assert.ok(sent.every((r) => r.credentials === 'include' && r.redirect === 'error' && r.cache === 'no-store'));
});

test('changes carry the anti-CSRF token of the signed-in person, reads do not', async () => {
  const { api, sent } = withServer([201, { csrfToken: 'one' }], [200, []], [201, {}], [200, { csrfToken: 'two' }], [201, {}], [204], [201, {}]);
  await api.login({ username: 'a', password: 'b' });
  await api.listPeople();
  await api.createArticle({});
  await api.getMe();
  await api.createArticle({});
  assert.equal(await api.logout(), undefined);
  await api.createArticle({});
  assert.deepEqual(sent.map((r) => r.headers['X-CSRF-Token']), [undefined, undefined, 'one', undefined, 'two', 'two', undefined]);
});

test('an upload is sent as a form', async () => {
  const { api, sent } = withServer();
  await api.uploadMedia({ file: new File(['x'], 'bridge.png', { type: 'image/png' }), alt: { fa: 'پل' }, credit: 'Neda' });
  assert.equal(sent[0].headers['Content-Type'], undefined);
  assert.deepEqual([sent[0].body.get('file').name, sent[0].body.get('alt'), sent[0].body.get('credit')], ['bridge.png', '{"fa":"پل"}', 'Neda']);
});

test('problems look the same as from the mock', async () => {
  const { api } = withServer([400, { code: 'validation', errors: { reason: ['val.required'] } }], [502, undefined]);
  await assert.rejects(api.createRole({}), (e) => e.status === 400 && e.problem.code === 'validation' && e.problem.errors.reason === 'val.required');
  await assert.rejects(api.listRoles(), (e) => e.status === 502 && e.problem.code === 'http_error');
  const offline = createHttpAdapter({ baseUrl: 'https://admin-api.example', fetch: async () => { throw new TypeError('offline'); } });
  await assert.rejects(offline.getMe(), (e) => e.status === 0 && e.problem.code === 'network');
});
