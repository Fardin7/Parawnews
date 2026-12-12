// Hand-crafted editorial illustrations, one per sample story (flat style, SVG).
// They replace the abstract placeholders. No photos, no real people, no copyright issues.
// Run: node tools/make-illustrations.mjs   (no dependencies)
import { writeFileSync, mkdirSync } from 'node:fs';
const OUT = new URL('../src/assets/img/samples/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const W = 1600, H = 900;
const RED = '#C8102E', INK = '#1d1d1f', INK2 = '#3a3a3c';
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const R = (a, b) => a + rnd() * (b - a);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

/* ---------- building blocks ---------- */
const grad = (id, stops, vertical = true) => `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const sky = (a, b, id = 'sky') => `<defs>${grad(id, [a, b])}</defs><rect width="${W}" height="${H}" fill="url(#${id})"/>`;
const person = (x, y, s = 1, c = INK2, { arms = 'down', head = null } = {}) => {
  const a = arms === 'up' ? `<rect x="-34" y="-190" width="11" height="66" rx="5" transform="rotate(-15 -28 -125)"/><rect x="23" y="-190" width="11" height="66" rx="5" transform="rotate(15 28 -125)"/>`
    : arms === 'hold' ? `<rect x="-34" y="-122" width="11" height="40" rx="5" transform="rotate(-50 -28 -120)"/><rect x="23" y="-122" width="11" height="40" rx="5" transform="rotate(50 28 -120)"/>`
    : `<rect x="-34" y="-122" width="11" height="58" rx="5"/><rect x="23" y="-122" width="11" height="58" rx="5"/>`;
  return `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}"><circle cx="0" cy="-152" r="20" fill="${head || c}"/><path d="M-25 -126 Q0 -136 25 -126 L21 -60 L-21 -60 Z"/>${a}<rect x="-19" y="-64" width="15" height="64" rx="6"/><rect x="4" y="-64" width="15" height="64" rx="6"/></g>`;
};
const bust = (x, y, s = 1, c = INK2) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}"><circle cx="0" cy="-58" r="20"/><path d="M-36 0 Q-36 -36 0 -36 Q36 -36 36 0 Z"/></g>`;
const runner = (x, y, s = 1, c = INK2, ph = 0) => {
  const f = ph ? -1 : 1;
  return `<g transform="translate(${x} ${y}) scale(${s})" stroke="${c}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" fill="none">
  <path d="M0 -78 L14 -132"/><path d="M0 -78 L${28 * f} -42 L${10 * f} -4"/><path d="M0 -78 L${-24 * f} -40 L${-46 * f} -30"/>
  <path d="M12 -124 L${34 * f} -100 L${48 * f} -116"/><path d="M12 -124 L${-14 * f} -104 L${-30 * f} -86"/><circle cx="20" cy="-152" r="17" fill="${c}" stroke="none"/></g>`;
};
const tree = (x, y, s = 1, c = '#6f8f6a', t = '#6b5a48') => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-8" y="-90" width="16" height="90" fill="${t}"/><circle cx="0" cy="-130" r="58" fill="${c}"/><circle cx="-38" cy="-100" r="38" fill="${c}"/><circle cx="38" cy="-104" r="40" fill="${c}"/></g>`;
const cypress = (x, y, h = 300, c = '#4f6b4c') => `<path d="M${x} ${y - h} C${x + h * 0.13} ${y - h * 0.7} ${x + h * 0.12} ${y - h * 0.2} ${x + h * 0.05} ${y} L${x - h * 0.05} ${y} C${x - h * 0.12} ${y - h * 0.2} ${x - h * 0.13} ${y - h * 0.7} ${x} ${y - h} Z" fill="${c}"/>`;
const arch = (x, yb, w, h, fill) => { const top = yb - h, s = top + w * 0.55; return `<path d="M${x} ${yb} V${s} Q${x} ${top + w * 0.12} ${x + w / 2} ${top} Q${x + w} ${top + w * 0.12} ${x + w} ${s} V${yb} Z" fill="${fill}"/>`; };
const cloud = (x, y, s = 1, c = '#fff', o = 0.85) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}" opacity="${o}"><ellipse cx="0" cy="0" rx="90" ry="34"/><ellipse cx="-50" cy="8" rx="55" ry="26"/><ellipse cx="45" cy="-18" rx="50" ry="36"/></g>`;
const crowd = (x0, x1, y, rows, c = '#2c2c2e', s = 0.7) => { let o = ''; for (let r = 0; r < rows; r++) for (let x = x0 + (r % 2) * 30; x < x1; x += R(52, 70)) o += bust(x, y + r * 46, s + r * 0.06, r === rows - 1 ? c : INK2); return o; };
const lamp = (x, y, c = '#ffd27a') => `<circle cx="${x}" cy="${y}" r="9" fill="${c}"/><circle cx="${x}" cy="${y}" r="22" fill="${c}" opacity=".25"/>`;

/* ---------- scenes ---------- */
const S = {};

// c1 - caravanserai courtyard turned library
S.c1 = () => {
  const brick = '#c99a6b', brickD = '#b3845a', shade = '#7a5137';
  let s = sky('#f3e3cf', '#e9c9a4');
  s += `<rect x="0" y="200" width="${W}" height="520" fill="${brick}"/>`;
  for (let y = 210; y < 720; y += 22) s += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${brickD}" stroke-width="2" opacity=".5"/>`;
  for (let i = 0; i < 6; i++) { const x = 40 + i * 120 + (i > 2 ? 520 : 0); s += arch(x, 440, 86, 190, shade) + arch(x, 700, 86, 210, shade); }
  // central iwan
  s += `<rect x="560" y="140" width="480" height="580" fill="${brickD}"/>` + arch(620, 720, 360, 540, '#5b3a26');
  s += `<g fill="#e8d3b4">${Array.from({ length: 5 }, (_, i) => `<rect x="${660 + i * 58}" y="420" width="44" height="270" rx="4"/>`).join('')}</g>`;
  s += `<g>${Array.from({ length: 25 }, (_, i) => `<rect x="${662 + (i % 5) * 58}" y="${430 + Math.floor(i / 5) * 52}" width="40" height="${R(28, 40)}" fill="${pick(['#8b2e2e', '#2f4f6f', '#6b7f4e', '#b0853a', RED])}"/>`).join('')}</g>`;
  s += `<rect x="0" y="700" width="${W}" height="200" fill="#e6d2b5"/><path d="M0 700 H${W}" stroke="${brickD}" stroke-width="6"/>`;
  s += `<ellipse cx="800" cy="800" rx="260" ry="42" fill="#7fb3c6"/><ellipse cx="800" cy="796" rx="236" ry="32" fill="#a6cfdc"/>`;
  s += person(380, 840, 0.9, INK2) + person(450, 845, 0.75, '#5a4636') + person(1180, 850, 0.95, INK) + person(1260, 845, 0.7, '#8a3a3a');
  s += `<circle cx="1400" cy="110" r="46" fill="#fff4dc" opacity=".9"/>`;
  return s;
};

// c2 - cathedral nave, concert seating, choir
S.c2 = () => {
  let s = sky('#3b3f4a', '#23252b');
  for (let i = 0; i < 4; i++) { const x = 110 + i * 380; s += arch(x, 560, 150, 420, '#2c2e35') + arch(x + 20, 520, 110, 360, `url(#glass${i})`); }
  s += `<defs>${[0, 1, 2, 3].map((i) => grad(`glass${i}`, [pick(['#c94f4f', '#4f7ac9', '#d9a441']), pick(['#4fa38f', '#8a5fc9', '#c94f4f']), '#2a3a5a'])).join('')}</defs>`;
  for (let i = 0; i < 5; i++) s += `<rect x="${60 + i * 380}" y="40" width="34" height="620" fill="#4a4d57"/>`;
  s += `<rect x="0" y="560" width="${W}" height="340" fill="#5b4a3c"/>`;
  s += `<rect x="420" y="520" width="760" height="60" rx="8" fill="#7b6450"/>`;
  for (let i = 0; i < 12; i++) s += person(470 + i * 60, 560, 0.55, '#151517', { head: '#d8b48f', arms: 'hold' }) + `<rect x="${458 + i * 60}" y="${488}" width="24" height="16" fill="${i % 3 ? '#f2f2f2' : RED}"/>`;
  for (let r = 0; r < 4; r++) s += `<rect x="80" y="${640 + r * 64}" width="${W - 160}" height="26" rx="6" fill="#3e3127"/><rect x="80" y="${666 + r * 64}" width="${W - 160}" height="10" fill="#2d241d"/>`;
  s += crowd(120, 1480, 640, 2, '#1f1f22', 0.55);
  for (let i = 0; i < 6; i++) s += lamp(260 + i * 216, 480, '#ffcf7a');
  return s;
};

// c3 - open-air poetry stage in a garden at dusk
S.c3 = () => {
  let s = sky('#2f3f63', '#e6a07a');
  s += `<rect x="0" y="560" width="${W}" height="340" fill="#3e5a3c"/>`;
  for (let i = 0; i < 9; i++) s += cypress(60 + i * 190, 600, R(260, 360), '#26391f');
  s += `<path d="M120 170 Q800 330 1480 170" fill="none" stroke="#1a1a1a" stroke-width="3"/>`;
  for (let i = 0; i <= 24; i++) { const t = i / 24, x = 120 + t * 1360, y = 170 + 4 * 160 * t * (1 - t) * 0.5 + 4 * 0; s += lamp(x, (1 - t) * (1 - t) * 170 + 2 * (1 - t) * t * 330 + t * t * 170 + 10); }
  s += `<rect x="520" y="430" width="560" height="150" fill="#6e4b33"/><rect x="500" y="420" width="600" height="20" fill="#8a6244"/>`;
  s += `<rect x="560" y="250" width="480" height="150" rx="6" fill="#f4ead8"/><path d="M760 300 h80 M720 330 h160 M740 360 h120" stroke="${INK2}" stroke-width="10" stroke-linecap="round"/><path d="M640 280 q20 -14 40 0 v70 q-20 -14 -40 0 z M680 280 q20 -14 40 0 v70 q-20 -14 -40 0z" fill="${RED}"/>`;
  s += `<rect x="770" y="350" width="60" height="80" fill="#3a2a1e"/>` + person(800, 430, 0.75, '#141414', { head: '#c79a76' });
  s += crowd(80, 1520, 700, 4, '#121212', 0.8);
  return s;
};

// p1 - committee meeting room
S.p1 = () => {
  let s = sky('#e9e6df', '#dcd6cc');
  s += `<rect x="0" y="0" width="${W}" height="520" fill="#d9d2c4"/>`;
  for (let i = 0; i < 8; i++) s += `<rect x="${i * 200 + 10}" y="40" width="180" height="420" fill="#cfc6b6"/>`;
  s += `<rect x="560" y="80" width="480" height="270" rx="8" fill="#2b2f36"/><rect x="590" y="110" width="420" height="210" fill="#f5f2ec"/><path d="M620 150 h200 M620 190 h340 M620 225 h300 M620 260 h260" stroke="#8a8a8a" stroke-width="12" stroke-linecap="round"/><rect x="620" y="140" width="40" height="24" fill="${RED}"/>`;
  s += `<circle cx="1360" cy="150" r="56" fill="#f8f6f1" stroke="${INK2}" stroke-width="8"/><path d="M1360 150 V112 M1360 150 L1388 166" stroke="${INK2}" stroke-width="8" stroke-linecap="round"/>`;
  s += `<rect x="0" y="520" width="${W}" height="380" fill="#9b8a72"/>`;
  s += `<path d="M120 620 Q800 520 1480 620 L1480 700 Q800 600 120 700 Z" fill="#5a4231"/><path d="M120 700 Q800 600 1480 700 L1480 720 Q800 620 120 720Z" fill="#3e2d21"/>`;
  for (let i = 0; i < 9; i++) { const x = 200 + i * 150, y = 630 - Math.sin((i / 8) * Math.PI) * 70; s += bust(x, y, 0.95, i % 3 === 1 ? '#2d3e57' : INK2) + `<path d="M${x + 30} ${y + 4} l18 -40" stroke="#111" stroke-width="4"/><circle cx="${x + 48}" cy="${y - 38}" r="6" fill="${RED}"/>`; }
  for (let i = 0; i < 6; i++) s += `<rect x="${170 + i * 240}" y="${770 + (i % 2) * 20}" width="110" height="70" rx="12" fill="#2a2a2c"/>`;
  return s;
};

// p2 - council documents on a table (top-down still life)
S.p2 = () => {
  let s = `<rect width="${W}" height="${H}" fill="#8b6a4e"/>`;
  for (let i = 0; i < 18; i++) s += `<path d="M0 ${i * 52 + R(0, 20)} Q800 ${i * 52 + R(-20, 40)} ${W} ${i * 52 + R(0, 20)}" stroke="#7d5f45" stroke-width="3" fill="none" opacity=".6"/>`;
  s += `<g transform="rotate(-6 560 450)"><rect x="300" y="160" width="520" height="680" fill="#fdfcf8"/><rect x="340" y="200" width="300" height="34" fill="${INK2}"/>${Array.from({ length: 12 }, (_, i) => `<rect x="340" y="${270 + i * 36}" width="${R(300, 440)}" height="12" fill="#bdbab3"/>`).join('')}<rect x="340" y="720" width="160" height="60" fill="none" stroke="${RED}" stroke-width="5"/></g>`;
  s += `<g transform="rotate(5 1060 430)"><rect x="840" y="140" width="460" height="600" fill="#ffffff"/><circle cx="1070" cy="360" r="150" fill="#e3e0d8"/><path d="M1070 360 L1070 210 A150 150 0 0 1 1211 410 Z" fill="${RED}"/><path d="M1070 360 L1211 410 A150 150 0 0 1 990 488 Z" fill="#6c7a89"/><path d="M1070 360 L990 488 A150 150 0 0 1 940 300 Z" fill="#b0a58f"/>${Array.from({ length: 5 }, (_, i) => `<rect x="900" y="${560 + i * 30}" width="${R(200, 330)}" height="12" fill="#c9c5bc"/>`).join('')}</g>`;
  s += `<g transform="rotate(-20 1360 760)"><rect x="1200" y="740" width="330" height="22" rx="10" fill="#222"/><path d="M1530 740 l40 11 -40 11z" fill="#d9b25f"/></g>`;
  s += `<circle cx="210" cy="720" r="92" fill="#f2efe9"/><circle cx="210" cy="720" r="70" fill="#5a3a24"/><path d="M290 700 q60 0 50 40 q-10 30 -55 24" stroke="#f2efe9" stroke-width="20" fill="none"/>`;
  s += `<rect x="1330" y="120" width="190" height="260" rx="16" fill="#3a3c40"/><rect x="1352" y="142" width="146" height="60" fill="#c8d6b9"/>${Array.from({ length: 12 }, (_, i) => `<rect x="${1352 + (i % 3) * 52}" y="${222 + Math.floor(i / 3) * 38}" width="40" height="28" rx="5" fill="${i === 11 ? RED : '#6a6d72'}"/>`).join('')}`;
  return s;
};

// p3 - step-free polling station
S.p3 = () => {
  let s = sky('#cfe2ef', '#eef4f7');
  s += cloud(260, 140, 1.1) + cloud(1300, 110, 0.9);
  s += `<rect x="200" y="240" width="1200" height="480" fill="#efe7da"/><rect x="180" y="220" width="1240" height="40" fill="#cdbfa8"/>`;
  for (let i = 0; i < 5; i++) s += `<rect x="${260 + i * 230}" y="300" width="120" height="160" fill="#8fb1c7"/><rect x="${260 + i * 230}" y="300" width="120" height="160" fill="none" stroke="#fff" stroke-width="8"/>`;
  s += `<rect x="720" y="500" width="160" height="220" fill="#5b4a3c"/><rect x="740" y="520" width="56" height="200" fill="#6e5a49"/><rect x="804" y="520" width="56" height="200" fill="#6e5a49"/>`;
  s += `<rect x="900" y="510" width="150" height="110" rx="10" fill="#fff" stroke="${INK2}" stroke-width="5"/><rect x="935" y="560" width="80" height="45" fill="${INK2}"/><rect x="955" y="535" width="40" height="38" fill="#fff" stroke="${INK2}" stroke-width="5" transform="rotate(-8 975 554)"/>`;
  s += `<path d="M880 720 L1400 640 L1400 660 L880 740 Z" fill="#a7a39b"/><path d="M880 704 L1400 624" stroke="#555" stroke-width="8"/>`;
  s += `<rect x="0" y="720" width="${W}" height="180" fill="#b9b3a8"/>`;
  // wheelchair user on the ramp
  s += `<g transform="translate(1160 676) rotate(-8)"><circle cx="0" cy="0" r="40" fill="none" stroke="${INK}" stroke-width="10"/><circle cx="58" cy="22" r="14" fill="${INK}"/><path d="M-10 -40 h60 v30" stroke="${INK}" stroke-width="10" fill="none"/>${person(10, -40, 0.62, '#2d4f7a').replace('<rect x="-19" y="-64" width="15" height="64" rx="6"/><rect x="4" y="-64" width="15" height="64" rx="6"/>', '<rect x="-14" y="-64" width="60" height="16" rx="6"/>')}</g>`;
  s += person(560, 800, 1, '#5a3d3d') + person(470, 810, 0.8, INK2) + tree(110, 720, 1, '#7a9c6e') + tree(1500, 720, 0.9, '#7a9c6e');
  return s;
};

// e1 - freight train at a terminal
S.e1 = () => {
  let s = sky('#dbe6ee', '#f2efe8');
  s += cloud(1250, 130, 1.2) + cloud(300, 90, 0.8);
  s += `<path d="M0 560 L250 460 L460 520 L700 430 L980 520 L1200 460 L1600 540 V600 H0Z" fill="#b8c3c9"/>`;
  for (let i = 0; i < 2; i++) { const x = 980 + i * 300; s += `<rect x="${x}" y="230" width="22" height="370" fill="#d07a1d"/><rect x="${x + 160}" y="230" width="22" height="370" fill="#d07a1d"/><rect x="${x - 60}" y="210" width="320" height="30" fill="#e08a2a"/><rect x="${x + 40}" y="240" width="8" height="120" fill="#333"/><rect x="${x + 10}" y="360" width="70" height="30" fill="#2f5d8a"/>`; }
  s += `<rect x="0" y="600" width="${W}" height="300" fill="#9c958b"/>`;
  for (let i = 0; i < 40; i++) s += `<rect x="${i * 42}" y="780" width="26" height="14" fill="#6f665b"/>`;
  s += `<path d="M0 772 H${W} M0 804 H${W}" stroke="#4a4a4a" stroke-width="8"/>`;
  for (let i = 0; i < 6; i++) s += `<rect x="${120 + i * 270}" y="380" width="8" height="380" fill="#555"/><path d="M${80 + i * 270} 400 h90" stroke="#555" stroke-width="6"/>`;
  s += `<path d="M0 420 H${W}" stroke="#444" stroke-width="3"/>`;
  s += `<path d="M80 660 h260 v-150 h-170 l-90 60 z" fill="${RED}"/><rect x="200" y="530" width="110" height="60" fill="#cfe1ee"/><rect x="80" y="660" width="260" height="40" fill="#2b2b2b"/>`;
  const cols = ['#2f5d8a', '#d07a1d', '#3f7a52', '#7a3d3d', '#5b5f66', '#2f5d8a'];
  for (let i = 0; i < 5; i++) { const x = 360 + i * 250; s += `<rect x="${x}" y="690" width="235" height="20" fill="#2b2b2b"/><rect x="${x + 5}" y="560" width="225" height="130" fill="${cols[i]}"/>${Array.from({ length: 10 }, (_, k) => `<rect x="${x + 15 + k * 21}" y="572" width="8" height="106" fill="#000" opacity=".15"/>`).join('')}`; }
  for (let i = 0; i < 13; i++) s += `<circle cx="${120 + i * 104}" cy="${762}" r="20" fill="#1e1e1e"/>`;
  return s;
};

// e2 - citrus orchard, crates and a picker
S.e2 = () => {
  let s = sky('#cfe3ef', '#f6efe0');
  s += `<path d="M0 420 L200 300 L380 380 L560 260 L800 380 L1040 280 L1300 360 L1600 300 V480 H0Z" fill="#a9a7b8"/>`;
  s += `<rect x="0" y="440" width="${W}" height="460" fill="#c8b98d"/>`;
  for (let r = 0; r < 4; r++) for (let i = 0; i < 9 - r; i++) { const sc = 0.45 + r * 0.25, x = 60 + i * (1600 / (9 - r)) + r * 40, y = 470 + r * 110;
    s += tree(x, y, sc, '#3f6b38', '#5c4a36');
    for (let k = 0; k < 6; k++) s += `<circle cx="${x + R(-55, 55) * sc}" cy="${y - R(80, 170) * sc}" r="${9 * sc + 2}" fill="#f08a1c"/>`; }
  s += `<g><rect x="1050" y="700" width="230" height="140" fill="#b9874f"/><path d="M1050 740 h230 M1050 790 h230" stroke="#8a6034" stroke-width="6"/>${Array.from({ length: 14 }, (_, i) => `<circle cx="${1070 + (i % 7) * 32}" cy="${690 - Math.floor(i / 7) * 22}" r="17" fill="#f39a26"/>`).join('')}</g>`;
  s += `<g><rect x="1300" y="740" width="200" height="110" fill="#a8783f"/>${Array.from({ length: 6 }, (_, i) => `<circle cx="${1325 + i * 30}" cy="732" r="16" fill="#f5a83a"/>`).join('')}</g>`;
  s += person(900, 860, 1.1, '#3d5a7a', { head: '#a5785a', arms: 'hold' }) + `<path d="M840 740 q60 70 120 0 z" fill="#b9874f"/>`;
  s += `<circle cx="1420" cy="120" r="60" fill="#fff3c4"/>`;
  return s;
};

// e3 - shared office / coworking
S.e3 = () => {
  let s = `<rect width="${W}" height="${H}" fill="#eceae5"/>`;
  s += `<rect x="80" y="60" width="900" height="460" fill="#b9d3e2"/>${[0, 1, 2].map((i) => `<rect x="${80 + i * 300}" y="60" width="12" height="460" fill="#fff"/>`).join('')}<rect x="80" y="280" width="900" height="12" fill="#fff"/>`;
  s += `<path d="M120 500 L240 380 L380 420 L520 330 L640 360 L780 250 L940 300 V500 Z" fill="#9fbccc"/>`;
  s += `<rect x="1060" y="90" width="420" height="300" rx="10" fill="#fff"/><path d="M1100 340 L1180 300 L1250 315 L1330 240 L1420 170" stroke="${RED}" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M1100 350 H1440 M1100 120 V350" stroke="#999" stroke-width="4"/>`;
  s += `<rect x="0" y="560" width="${W}" height="340" fill="#cbbfae"/>`;
  s += `<rect x="140" y="560" width="1320" height="36" rx="6" fill="#f5f1ea"/><rect x="180" y="596" width="20" height="230" fill="#555"/><rect x="1400" y="596" width="20" height="230" fill="#555"/>`;
  const ppl = [[300, '#2d4f7a'], [620, '#7a3d3d'], [940, '#3f6b52'], [1240, INK2]];
  for (const [x, c] of ppl) s += bust(x, 560, 1.15, c) + `<path d="M${x - 62} 562 l10 -46 h104 l-10 46z" fill="#2f2f33"/><circle cx="${x}" cy="540" r="6" fill="#ddd"/><rect x="${x + 70}" y="536" width="22" height="26" rx="4" fill="#fff"/>`;
  s += `<rect x="1490" y="480" width="70" height="80" fill="#b06a3b"/><circle cx="1525" cy="430" r="70" fill="#5e8a52"/><circle cx="1490" cy="460" r="40" fill="#6f9a60"/>`;
  s += `<rect x="40" y="480" width="70" height="80" fill="#b06a3b"/><circle cx="75" cy="440" r="56" fill="#5e8a52"/>`;
  return s;
};

// s1 - indoor handball
S.s1 = () => {
  let s = `<rect width="${W}" height="${H}" fill="#3a3f48"/>`;
  for (let i = 0; i < 8; i++) s += `<rect x="${i * 210 + 30}" y="40" width="150" height="20" rx="6" fill="#fff6d8"/><path d="M${i * 210 + 30} 60 l-60 120 h270 l-60 -120z" fill="#fff6d8" opacity=".06"/>`;
  s += crowd(0, 1600, 300, 4, '#2a2d33', 0.55);
  s += `<rect x="0" y="470" width="${W}" height="430" fill="#d9894a"/><rect x="0" y="470" width="${W}" height="12" fill="#b96a30"/>`;
  s += `<path d="M1300 900 Q1180 680 1600 640" stroke="#fff" stroke-width="8" fill="none"/><path d="M1180 900 Q1050 640 1600 590" stroke="#fff" stroke-width="5" fill="none" stroke-dasharray="26 22"/>`;
  s += `<g><rect x="1450" y="420" width="16" height="220" fill="${RED}"/><rect x="1450" y="420" width="150" height="16" fill="${RED}"/>${Array.from({ length: 8 }, (_, i) => `<path d="M${1466 + i * 18} 436 v200" stroke="#fff" stroke-width="2" opacity=".7"/>`).join('')}${Array.from({ length: 11 }, (_, i) => `<path d="M1466 ${450 + i * 18} h134" stroke="#fff" stroke-width="2" opacity=".7"/>`).join('')}</g>`;
  s += `<g transform="translate(700 760) rotate(-8)">${person(0, 0, 1.6, '#fff', { head: '#c79a76', arms: 'up' })}</g><circle cx="770" cy="420" r="26" fill="#f2c94c" stroke="#333" stroke-width="3"/>`;
  s += person(1000, 790, 1.5, '#2d4f7a', { head: '#8a5c3f', arms: 'up' }) + person(1180, 760, 1.35, '#2d4f7a', { head: '#c79a76', arms: 'hold' }) + person(420, 800, 1.4, '#fff', { head: '#e0b48f' });
  return s;
};

// s2 - runners on a park path (family route)
S.s2 = () => {
  let s = sky('#cfe6f2', '#f4f1e6');
  s += cloud(300, 120) + cloud(1150, 90, 1.2);
  s += `<rect x="0" y="430" width="${W}" height="470" fill="#8fbf74"/>`;
  for (let i = 0; i < 10; i++) s += tree(80 + i * 170, 470 + (i % 2) * 20, R(0.7, 1), pick(['#5f8f4f', '#6f9f5c', '#4f7f45']));
  s += `<path d="M-50 900 Q500 640 820 560 T1650 470 L1650 560 Q1150 600 900 680 T200 900 Z" fill="#e8dcc1"/>`;
  s += `<rect x="1240" y="380" width="14" height="160" fill="#555"/><rect x="1200" y="360" width="140" height="70" rx="8" fill="${RED}"/><text x="1270" y="408" font-family="Arial,Helvetica,sans-serif" font-size="38" font-weight="700" fill="#fff" text-anchor="middle">5 km</text>`;
  s += runner(520, 820, 1.4, '#2d4f7a') + runner(660, 780, 1.1, RED, 1) + runner(760, 730, 1.3, INK2, 1) + runner(900, 690, 1.0, '#3f6b52') + runner(1020, 650, 0.9, '#7a3d3d', 1);
  return s;
};

// s3 - wrestling mat in a gym
S.s3 = () => {
  let s = `<rect width="${W}" height="${H}" fill="#e7e1d6"/>`;
  for (let i = 0; i < 6; i++) s += `<rect x="${120 + i * 230}" y="90" width="170" height="120" fill="#fff" stroke="#8a7f6e" stroke-width="8"/><rect x="${140 + i * 230}" y="110" width="130" height="80" fill="${pick(['#b9b2a6', '#a7a196', '#c9c1b2'])}"/>${bust(205 + i * 230, 190, 0.5, '#6a6156')}`;
  s += `<rect x="560" y="240" width="480" height="110" rx="8" fill="${RED}"/><text x="800" y="318" font-family="Arial,Helvetica,sans-serif" font-size="72" font-weight="800" fill="#fff" text-anchor="middle">40</text>`;
  s += `<rect x="0" y="420" width="${W}" height="480" fill="#b5ab9b"/>`;
  s += `<ellipse cx="800" cy="690" rx="700" ry="190" fill="#2f5d8a"/><ellipse cx="800" cy="690" rx="520" ry="140" fill="#c94a3a"/><ellipse cx="800" cy="690" rx="380" ry="100" fill="#f0c33c"/><ellipse cx="800" cy="690" rx="300" ry="78" fill="#c94a3a"/>`;
  s += `<g transform="translate(720 700)">${person(0, 0, 1.4, '#2d4f7a', { head: '#a5785a', arms: 'hold' })}</g><g transform="translate(880 700)">${person(0, 0, 1.4, RED, { head: '#c79a76', arms: 'hold' })}</g>`;
  s += person(300, 840, 1.1, '#4a4a4a', { head: '#8a5c3f' }) + person(1320, 850, 1, INK2) + person(1420, 850, 0.8, '#3f6b52');
  return s;
};

// t1 - phone with a reading app in front of library shelves
S.t1 = () => {
  let s = `<rect width="${W}" height="${H}" fill="#6b4f3a"/>`;
  for (let sh = 0; sh < 5; sh++) { const y = 40 + sh * 175; s += `<rect x="0" y="${y + 150}" width="${W}" height="18" fill="#4e3727"/>`; for (let x = 10; x < W; x += R(26, 46)) { const h = R(100, 148); s += `<rect x="${x}" y="${y + 150 - h}" width="${R(20, 38)}" height="${h}" fill="${pick(['#8b2e2e', '#2f4f6f', '#6b7f4e', '#b0853a', '#5a4a6e', '#c9b48a', '#3c3c3c'])}" opacity=".9"/>`; } }
  s += `<rect width="${W}" height="${H}" fill="#000" opacity=".35"/>`;
  s += `<path d="M560 900 C560 760 600 700 680 650 L760 640 L780 900Z" fill="#c79a76"/>`;
  s += `<g transform="rotate(-6 800 470)"><rect x="620" y="110" width="360" height="720" rx="48" fill="#111"/><rect x="644" y="160" width="312" height="620" rx="12" fill="#f8f6f1"/><rect x="664" y="185" width="140" height="18" rx="9" fill="#ccc"/>${Array.from({ length: 6 }, (_, i) => `<rect x="${664 + (i % 3) * 98}" y="${225 + Math.floor(i / 3) * 170}" width="80" height="120" rx="4" fill="${['#2f4f6f', RED, '#6b7f4e', '#b0853a', '#5a4a6e', '#3c3c3c'][i]}"/><rect x="${664 + (i % 3) * 98}" y="${352 + Math.floor(i / 3) * 170}" width="60" height="10" rx="5" fill="#bbb"/>`).join('')}<rect x="664" y="580" width="272" height="56" rx="28" fill="${RED}"/><rect x="730" y="602" width="140" height="12" rx="6" fill="#fff"/><rect x="664" y="660" width="272" height="12" rx="6" fill="#ddd"/><rect x="664" y="690" width="200" height="12" rx="6" fill="#ddd"/></g>`;
  s += `<path d="M960 560 q60 -20 70 40 q8 50 -40 90 l-60 40z" fill="#c79a76"/>`;
  return s;
};

// t2 - air-quality sensor box on a school wall
S.t2 = () => {
  let s = sky('#d8e4ea', '#eef2f3');
  for (let i = 0; i < 40; i++) s += `<circle cx="${R(0, W)}" cy="${R(0, 500)}" r="${R(2, 6)}" fill="#a7b4bb" opacity=".6"/>`;
  s += `<rect x="0" y="200" width="${W}" height="700" fill="#d9b48a"/>`;
  for (let y = 220; y < 900; y += 40) s += `<path d="M0 ${y} H${W}" stroke="#c39c72" stroke-width="3"/>`;
  s += `<rect x="120" y="300" width="380" height="300" fill="#9fbccc" stroke="#fff" stroke-width="12"/><path d="M310 300 V600 M120 450 H500" stroke="#fff" stroke-width="10"/>`;
  s += `<g><rect x="760" y="300" width="300" height="360" rx="22" fill="#f4f4f2" stroke="#9a9a9a" stroke-width="6"/>${Array.from({ length: 6 }, (_, i) => `<rect x="800" y="${330 + i * 22}" width="220" height="10" rx="5" fill="#c9c9c9"/>`).join('')}<rect x="800" y="490" width="220" height="120" rx="10" fill="#1e2a33"/><text x="910" y="568" font-family="Arial,Helvetica,sans-serif" font-size="58" font-weight="700" fill="#7be08a" text-anchor="middle">PM 12</text><rect x="1040" y="230" width="10" height="80" fill="#555"/><circle cx="1045" cy="226" r="10" fill="${RED}"/></g>`;
  for (let r = 1; r <= 3; r++) s += `<path d="M${1045 + r * 30} ${226 - r * 30} a${r * 42} ${r * 42} 0 0 1 0 ${r * 60}" stroke="${RED}" stroke-width="7" fill="none" opacity="${1 - r * 0.25}" transform="rotate(-40 1045 226)"/>`;
  s += `<rect x="1180" y="420" width="300" height="200" rx="14" fill="#fff" stroke="#ccc" stroke-width="4"/><path d="M1210 580 L1260 540 L1310 560 L1360 500 L1450 470" stroke="#2f5d8a" stroke-width="9" fill="none" stroke-linecap="round"/><rect x="1210" y="445" width="120" height="14" rx="7" fill="#bbb"/>`;
  s += `<rect x="0" y="760" width="${W}" height="140" fill="#9b9b97"/>` + person(560, 860, 0.9, '#2d4f7a') + person(640, 870, 0.65, RED) + person(700, 870, 0.62, '#3f6b52');
  return s;
};

// t3 - cycle lane in the rain
S.t3 = () => {
  let s = sky('#7c8a96', '#b9c3cb');
  s += cloud(300, 100, 1.6, '#6c7884', 1) + cloud(900, 80, 1.9, '#66727e', 1) + cloud(1400, 120, 1.4, '#6c7884', 1);
  s += `<path d="M0 520 L120 380 h80 v140 L260 300 h120 v220 L470 420 h90 v100 L640 340 h140 v180 L860 410 h120 v110 L1080 330 h110 v190 L1300 400 h120 v120 L1600 360 V520Z" fill="#5d6a75"/>`;
  s += `<rect x="0" y="520" width="${W}" height="380" fill="#4c5258"/><path d="M0 700 L${W} 620 L${W} 720 L0 820Z" fill="#3f7a52"/><path d="M0 696 L${W} 616" stroke="#fff" stroke-width="6"/><path d="M0 824 L${W} 724" stroke="#fff" stroke-width="6" stroke-dasharray="40 30"/>`;
  s += `<g opacity=".5">${Array.from({ length: 22 }, () => `<ellipse cx="${R(0, W)}" cy="${R(560, 880)}" rx="${R(30, 80)}" ry="6" fill="#9ab"/>`).join('')}</g>`;
  s += `<g transform="translate(820 740)" stroke="${INK}" stroke-width="10" fill="none" stroke-linecap="round"><circle cx="-110" cy="0" r="70"/><circle cx="110" cy="-20" r="70"/><path d="M-110 0 L-30 -110 L80 -120 L110 -20 M-30 -110 L10 -10 L-110 0 M10 -10 L80 -120 M60 -140 h40"/><path d="M-40 -125 h-50"/></g>`;
  s += `<g transform="translate(790 640)"><path d="M0 -10 L-20 -150 L50 -170 L60 -40 Z" fill="${RED}"/><circle cx="20" cy="-200" r="28" fill="#c79a76"/><path d="M-12 -215 q32 -40 64 0z" fill="#ffd23f"/><path d="M50 -150 L120 -110" stroke="${RED}" stroke-width="22" stroke-linecap="round"/><path d="M0 -20 L40 70 M10 -30 L-20 60" stroke="#2b2b2b" stroke-width="22" stroke-linecap="round"/></g>`;
  s += `<g stroke="#dfe7ee" stroke-width="3" opacity=".7">${Array.from({ length: 160 }, () => { const x = R(-100, W), y = R(-50, H); return `<path d="M${x} ${y} l-14 40"/>`; }).join('')}</g>`;
  return s;
};

// l1 - city bus at a stop, old bazaar behind
S.l1 = () => {
  let s = sky('#cde3ee', '#f3ead9');
  s += `<rect x="0" y="260" width="${W}" height="380" fill="#d6b88f"/>`;
  for (let i = 0; i < 7; i++) s += arch(40 + i * 225, 640, 150, 300, '#8a6446') + `<path d="M${40 + i * 225} 260 h150" stroke="#b39070" stroke-width="10"/>`;
  s += `<path d="M560 260 Q800 40 1040 260Z" fill="#4f8ea0"/><path d="M640 260 Q800 110 960 260Z" fill="#5fa0b2"/><rect x="790" y="40" width="20" height="40" fill="#d9b25f"/>`;
  s += `<rect x="0" y="640" width="${W}" height="260" fill="#6f6f72"/><rect x="0" y="620" width="${W}" height="30" fill="#bdb6aa"/><path d="M0 800 H${W}" stroke="#ddd" stroke-width="8" stroke-dasharray="70 50"/>`;
  s += `<g><rect x="380" y="400" width="900" height="300" rx="34" fill="${RED}"/><rect x="380" y="640" width="900" height="30" fill="#8e0b20"/>${Array.from({ length: 6 }, (_, i) => `<rect x="${430 + i * 130}" y="440" width="110" height="130" rx="10" fill="#cfe4ef"/>`).join('')}<rect x="1210" y="440" width="50" height="210" rx="6" fill="#cfe4ef"/><rect x="430" y="410" width="200" height="24" rx="4" fill="#111"/><text x="530" y="430" font-family="Arial,Helvetica,sans-serif" font-size="22" font-weight="700" fill="#ffb84d" text-anchor="middle">12 · UNIVERSITY</text><circle cx="520" cy="700" r="46" fill="#1d1d1f"/><circle cx="1130" cy="700" r="46" fill="#1d1d1f"/><circle cx="520" cy="700" r="18" fill="#888"/><circle cx="1130" cy="700" r="18" fill="#888"/></g>`;
  s += `<rect x="1380" y="380" width="12" height="260" fill="#444"/><circle cx="1386" cy="380" r="40" fill="#2f5d8a"/><text x="1386" y="394" font-family="Arial,Helvetica,sans-serif" font-size="36" font-weight="700" fill="#fff" text-anchor="middle">H</text>`;
  s += person(1450, 640, 0.8, '#3f6b52') + person(1520, 640, 0.75, '#5a3d3d') + person(250, 640, 0.8, INK2);
  return s;
};

// l2 - young trees along a river, volunteers
S.l2 = () => {
  let s = sky('#d4e7f0', '#f4efe2');
  s += `<g fill="#9aa5ad"><rect x="120" y="250" width="90" height="170"/><rect x="230" y="200" width="70" height="220"/><path d="M640 420 V170 L670 60 L700 170 V420Z"/><path d="M720 420 V170 L750 60 L780 170 V420Z"/><rect x="600" y="260" width="220" height="160"/><rect x="900" y="230" width="110" height="190"/><rect x="1030" y="280" width="140" height="140"/><rect x="1300" y="210" width="90" height="210"/></g>`;
  s += `<rect x="0" y="420" width="${W}" height="140" fill="#6f9fbf"/><g stroke="#cfe3ee" stroke-width="4" opacity=".7">${Array.from({ length: 18 }, () => { const x = R(0, W), y = R(440, 540); return `<path d="M${x} ${y} h${R(40, 120)}"/>`; }).join('')}</g>`;
  s += `<rect x="0" y="560" width="${W}" height="340" fill="#8dbb6e"/><path d="M0 600 H${W}" stroke="#b9c9a8" stroke-width="40"/>`;
  for (let i = 0; i < 7; i++) { const x = 120 + i * 230; s += `<rect x="${x - 3}" y="640" width="6" height="110" fill="#6b5a48"/><rect x="${x + 22}" y="650" width="5" height="100" fill="#b39070"/><circle cx="${x}" cy="625" r="34" fill="#5f9a4f"/><circle cx="${x - 18}" cy="645" r="22" fill="#6faa5c"/><ellipse cx="${x}" cy="752" rx="40" ry="10" fill="#6b5a48"/>`; }
  s += person(470, 860, 1.05, '#3f6b52', { arms: 'hold' }) + `<path d="M420 760 l-60 120" stroke="#6b5a48" stroke-width="10"/><path d="M350 870 l20 -20 30 30z" fill="#777"/>`;
  s += person(980, 870, 1, RED, { arms: 'hold' }) + `<path d="M1030 790 h60 l10 40 h-80z" fill="#2f5d8a"/><path d="M1090 800 l40 -20" stroke="#2f5d8a" stroke-width="10"/>` + person(1300, 860, 0.8, '#2d4f7a');
  return s;
};

// l3 - Persian garden: water channel, cypress rows, pavilion at evening
S.l3 = () => {
  let s = sky('#f2c49a', '#7f8fb8');
  s += `<rect x="560" y="200" width="480" height="300" fill="#e9dcc6"/>`;
  for (let i = 0; i < 3; i++) s += arch(600 + i * 150, 500, 110, 200, '#6a4a34');
  s += `<rect x="540" y="180" width="520" height="30" fill="#cdbb9d"/><path d="M700 180 Q800 90 900 180Z" fill="#4f8ea0"/>`;
  s += `<path d="M0 500 H${W} V900 H0Z" fill="#7a9a63"/>`;
  s += `<path d="M720 500 L880 500 L1000 900 L600 900 Z" fill="#e3d6bd"/><path d="M760 500 L840 500 L900 900 L700 900 Z" fill="#6ba3c0"/><path d="M790 500 L810 500 L820 900 L780 900Z" fill="#9cc7db"/>`;
  for (let i = 0; i < 6; i++) { const t = i / 5, sc = 0.45 + t * 0.9; s += cypress(640 - t * 520, 520 + t * 360, 260 * sc, '#2f4a2c') + cypress(960 + t * 520, 520 + t * 360, 260 * sc, '#2f4a2c'); }
  for (let i = 0; i < 5; i++) { const t = (i + 0.5) / 5; s += lamp(700 - t * 160, 520 + t * 360, '#ffd27a') + lamp(900 + t * 160, 520 + t * 360, '#ffd27a'); }
  s += person(760, 700, 0.55, INK2) + person(830, 720, 0.5, '#5a3d3d');
  return s;
};

// b1 - power outage: dark districts, repair crew, replacement bus
S.b1 = () => {
  let s = sky('#151b2b', '#2b3550');
  for (let i = 0; i < 60; i++) s += `<circle cx="${R(0, W)}" cy="${R(0, 300)}" r="${R(1, 2.5)}" fill="#fff" opacity="${R(0.3, 0.9)}"/>`;
  let x = 0; while (x < W) { const w = R(90, 180), h = R(220, 520); s += `<rect x="${x}" y="${720 - h}" width="${w}" height="${h}" fill="#1c2232"/>`;
    for (let wy = 720 - h + 20; wy < 700; wy += 40) for (let wx = x + 14; wx < x + w - 20; wx += 30) s += `<rect x="${wx}" y="${wy}" width="14" height="20" fill="${x > 1050 && rnd() > 0.4 ? '#ffd27a' : '#252c3e'}"/>`; x += w + 6; }
  s += `<rect x="0" y="720" width="${W}" height="180" fill="#20242c"/>`;
  s += `<g stroke="#7a8496" stroke-width="7" fill="none"><path d="M300 720 L360 260 L420 720 M330 480 h60 M315 600 h90 M300 300 h120 M340 360 h40"/><path d="M300 300 Q700 380 1100 280" stroke-width="3"/><path d="M420 300 Q800 400 1200 300" stroke-width="3"/></g>`;
  s += `<g><rect x="760" y="660" width="260" height="90" rx="10" fill="#e8e8e8"/><rect x="980" y="620" width="60" height="130" rx="8" fill="#e8e8e8"/><path d="M820 660 L900 470" stroke="#f2a900" stroke-width="18"/><rect x="860" y="410" width="110" height="70" rx="6" fill="#f2a900"/>${person(915, 420, 0.6, '#f2a900', { head: '#c79a76', arms: 'up' })}<circle cx="915" cy="320" r="6" fill="#fff"/><path d="M915 320 L780 210 L1040 210Z" fill="#fff6c8" opacity=".25"/><circle cx="800" cy="760" r="26" fill="#111"/><circle cx="990" cy="760" r="26" fill="#111"/></g>`;
  s += `<g><rect x="1120" y="640" width="440" height="140" rx="20" fill="#f2a900"/>${Array.from({ length: 5 }, (_, i) => `<rect x="${1145 + i * 80}" y="665" width="60" height="55" rx="6" fill="#ffe8a8"/>`).join('')}<circle cx="1200" cy="785" r="26" fill="#111"/><circle cx="1480" cy="785" r="26" fill="#111"/><rect x="1150" y="645" width="150" height="14" fill="#111"/></g>`;
  return s;
};

const label = `<rect x="40" y="${H - 96}" width="300" height="56" rx="6" fill="#111" opacity=".78"/><text x="190" y="${H - 60}" fill="#fff" font-family="Arial,Helvetica,sans-serif" font-size="26" font-weight="700" text-anchor="middle" letter-spacing="3">SAMPLE IMAGE</text>`;
let n = 0;
for (const [id, fn] of Object.entries(S)) {
  seed = 11 + n * 97;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#ddd"/>${fn()}${label}</svg>\n`;
  writeFileSync(new URL(`${id}.svg`, OUT), svg); n++;
}
console.log('illustrations:', n);
