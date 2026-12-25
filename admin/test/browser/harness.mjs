// Browser test harness: serves admin/dist on a random port and drives Chromium with Playwright.
// Playwright is not an npm dependency of admin/ (see README): it is resolved from NODE_PATH / a global install.
// If it is missing, the browser tests are skipped (unit tests still run with `npm test`).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));
const FIX = fileURLToPath(new URL('../fixtures/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };

export function loadPlaywright() {
  try { return createRequire(import.meta.url)('playwright'); } catch { return null; }
}
export const fixture = (name) => readFile(join(FIX, name), 'utf8');

/** dist and host: another build at another address (real-api.test.mjs). */
export async function start({ dist = DIST, host = '127.0.0.1' } = {}) {
  const server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = normalize(join(dist, p));
    if (!file.startsWith(dist)) { res.writeHead(403).end(); return; }
    try { const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body); }
    catch { res.writeHead(404).end('not found'); }
  });
  await new Promise((r) => server.listen(0, host, r));
  const base = `http://${host}:${server.address().port}/`;
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  return {
    base, browser,
    async page({ width = 1366, height = 900 } = {}) {
      const ctx = await browser.newContext({ viewport: { width, height } });
      const page = await ctx.newPage();
      page.errors = [];
      page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
      page.on('pageerror', (e) => page.errors.push(e.message));
      page.external = []; // privacy check: the panel must never call another host (no CDN, analytics, fonts, translation)
      page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !/^(data|blob|about):/.test(u)) page.external.push(u); });
      return page;
    },
    async close() { await browser.close(); server.close(); },
  };
}

/** Sign in with a demo account and open a route. */
export async function signIn(env, page, email, route = '#/dashboard') {
  await page.goto(env.base + '#/login');
  await page.click(`[data-action="demo-login"][data-email="${email}"]`);
  await page.waitForSelector('#sidenav', { state: 'attached' }); // signed-in shell (the login page has its own h1)
  await page.waitForSelector('#main h1');
  if (route) { await page.goto(env.base + route); }
}
export async function openEditor(env, page, id) {
  await page.goto(env.base + '#/articles/' + id);
  await page.waitForSelector('.ed-body');
}
/** Paste HTML into the editor exactly as a browser paste would deliver it. */
export async function pasteHtml(page, htmlText, plain = '') {
  await page.evaluate(([h, p]) => {
    const target = document.querySelector('.ed-body');
    const dt = new DataTransfer();
    dt.setData('text/html', h);
    dt.setData('text/plain', p || h.replace(/<[^>]+>/g, ''));
    target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [htmlText, plain]);
}
/** Put the caret at the end of the last body paragraph. */
export async function caretInBody(page) {
  await page.evaluate(() => {
    const ps = [...document.querySelectorAll('.ed-body > p')];
    const p = ps[ps.length - 1];
    const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    document.querySelector('.ed-body').focus();
  });
}
export const dbArticle = (page, id) => page.evaluate((i) => JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === i), id);
