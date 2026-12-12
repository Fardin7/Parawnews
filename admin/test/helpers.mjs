// Test helpers: in-memory Storage + the public sample content (same input build.mjs ships).
import { readFileSync } from 'node:fs';

export class MemoryStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  clear() { this.m.clear(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
}

const load = (f) => JSON.parse(readFileSync(new URL(`../../parawnews/src/content/${f}`, import.meta.url), 'utf8'));
export const seedContent = {
  stories: load('stories.json'), sections: load('sections.json'), places: load('places.json'),
  authors: load('authors.json'), breaking: load('breaking.json'),
};
