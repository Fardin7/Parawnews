// Reads everything the site needs from the Public API (contracts/openapi.yaml, tag "publishing"). GET only, no sign-in.
// Every problem except "this story is no longer there" is thrown: the build must stop rather than publish half a site.
const PAGE_SIZE = 50, AT_ONCE = 6, ATTEMPTS = 4;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export function publicApi(base, { fetch = globalThis.fetch, sleep = wait, timeoutMs = 20000 } = {}) {
  /** The answer, or null for 204, 404 and 410. */
  async function get(path, { mayBeMissing = false } = {}) {
    const url = base.replace(/\/$/, '') + path;
    for (let attempt = 1; ; attempt++) {
      let response, problem;
      try {
        response = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
        if (response.status === 204) return null;
        if (response.ok) return await response.json();
        if (mayBeMissing && (response.status === 404 || response.status === 410)) return null;
        problem = `answered ${response.status}`;
      } catch (e) { problem = e.cause?.code || e.message; }
      const worthAnotherTry = !response || response.ok || response.status === 429 || response.status >= 500;
      if (!worthAnotherTry || attempt === ATTEMPTS) throw new Error(`The Public API is not usable: ${url} ${problem}`);
      const seconds = Number(response?.headers.get('retry-after'));
      await sleep(seconds > 0 ? Math.min(seconds, 60) * 1000 : 500 * 2 ** (attempt - 1));
    }
  }

  /** All slugs of a language. A story that is taken down while we turn pages moves the others up, so a short list is read again. */
  async function slugs(lang) {
    for (let attempt = 1; ; attempt++) {
      const found = new Set();
      let total = 0;
      for (let page = 1; ; page++) {
        const answer = await get(`/public/articles?lang=${lang}&page=${page}&pageSize=${PAGE_SIZE}`);
        total = answer.total;
        for (const item of answer.items) found.add(item.slug);
        if (!answer.items.length || page * PAGE_SIZE >= total) break;
      }
      if (found.size >= total) return [...found];
      if (attempt === ATTEMPTS) throw new Error(`The Public API is not usable: the ${lang} list has ${total} stories but only ${found.size} could be read`);
      await sleep(1000);
    }
  }

  async function stories(lang) {
    const todo = await slugs(lang), result = [];
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let slug; (slug = todo.shift());) {
        const story = await get(`/public/articles/${encodeURIComponent(slug)}?lang=${lang}`, { mayBeMissing: true });
        if (story) result.push(story); // null: taken down since the list was read
      }
    }));
    return result.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));
  }

  return {
    async language(lang) {
      const [sections, places, breaking] = await Promise.all([get(`/public/sections?lang=${lang}`), get(`/public/places?lang=${lang}`), get(`/public/breaking?lang=${lang}`)]);
      return { sections, places, breaking, stories: await stories(lang) };
    },
  };
}
