// One-off asset generator: renders the schematic base map + marker positions.
// Dev-only. Needs: npm i world-atlas topojson-client d3-geo (run from a scratch dir
// and pass NODE_PATH, or install locally). Output is committed to src/, so the
// normal build has ZERO dependencies.
//
// Data: Natural Earth 110m land via world-atlas (Natural Earth is public domain).
// Only the land mass is drawn - NO country borders - so the prototype takes no
// position on disputed borders (see docs/ASSUMPTIONS-AND-QUESTIONS.md).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.env.MAP_DEPS || import.meta.url);
const { feature } = require('topojson-client');
const d3 = require('d3-geo');

const out = new URL('../src/', import.meta.url);
const places = JSON.parse(readFileSync(new URL('content/places.json', out)));
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/land-50m.json')));
const land = feature(topo, topo.objects.land);

const W = 800, H = 520;
const extent = { type: 'MultiPoint', coordinates: [[3, 25], [61, 56.5]] };
const proj = d3.geoMercator().fitExtent([[10, 10], [W - 10, H - 10]], extent);
proj.clipExtent([[-2, -2], [W + 2, H + 2]]); // drop geometry outside the frame
const path = d3.geoPath(proj).digits(1);

// graticule every 10 degrees (subtle orientation aid)
const grat = d3.geoGraticule().step([10, 10]).extent([[-10, 15], [75, 65]]);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">
<rect width="${W}" height="${H}" fill="var(--map-water,#e9eef2)"/>
<path d="${path(grat())}" fill="none" stroke="var(--map-grid,#d5dde3)" stroke-width="0.6"/>
<path d="${path(land)}" fill="var(--map-land,#fbfbfa)" stroke="var(--map-coast,#b9c3ca)" stroke-width="0.8" stroke-linejoin="round"/>
</svg>
`;
writeFileSync(new URL('assets/img/map-base.svg', out), svg);

for (const p of places) {
  const [x, y] = proj([p.lon, p.lat]);
  p.x = +(x / W * 100).toFixed(2);
  p.y = +(y / H * 100).toFixed(2);
}
writeFileSync(new URL('content/places.json', out), JSON.stringify(places, null, 2) + '\n');
console.log('map ok', places.map(p => `${p.id}:${p.x},${p.y}`).join(' '), (svg.length / 1024).toFixed(1) + 'KB');
