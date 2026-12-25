#!/usr/bin/env node
// ParawNews static build with the sample content. Zero dependencies, Node >= 18.
//   node build.mjs        -> writes ./dist  (serve it with any static server)
// Each template is written ONCE and rendered for en / de / fa. The site with real stories: build-live.mjs.
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, writeAssets, writeLanguage } from './lib/site.mjs';
import * as H from './src/templates/helpers.mjs';
import * as P from './src/templates/pages.mjs';

const dist = join(ROOT, 'dist');
rmSync(dist, { recursive: true, force: true });
writeAssets(dist);
let count = 1;
for (const lang of H.LANGS) count += writeLanguage({ H, P, dist, lang });
writeFileSync(join(dist, 'index.html'), P.hub());
console.log(`ParawNews: built ${count} pages into dist/`);
