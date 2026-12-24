/**
 * Рисованная карта мира для экрана загрузки → client/src/ui/worldmap.svg.
 * Запуск из shared/: npx tsx ../tools/art/worldmap.ts
 * Это настоящая карта открытого мира с зерном MAP_SEED: над ним же летит камера, пока просыпается сервер, поэтому
 * отметка на карте показывает настоящее место (x·K + CX, z·K + CY — см. client/src/ui/voyage.ts).
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GATE_POS, Rng, cityRot, cityToWorld, generateOpenWorld } from '../../shared/src/index.ts';

const MAP_SEED = 77;
const W = 1600, H = 1100, K = 5, CX = 800, CY = 560;
const w = generateOpenWorld(MAP_SEED);
const rng = new Rng(4242);
const INK = '#4b2d17';
const n = (v: number) => +v.toFixed(1);
const X = (x: number) => n(CX + x * K);
const Y = (z: number) => n(CY + z * K);

// Берег — та же кривая, что у острова в игре (render/island.ts, shoreRadius)
const shore = (a: number) => (35.4 + 0.9 * Math.sin(3 * a + 1.3) + 0.6 * Math.sin(5 * a + 0.4) + 0.35 * Math.sin(11 * a + 2)) * ((w.radius + 2.4) / 35.4);
const coast = (off: number, wob = 0) => {
  let d = '';
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const r = shore(a) + off + Math.sin(a * 23 + off) * wob + Math.sin(a * 41) * wob * 0.6;
    d += `${i ? 'L' : 'M'}${X(Math.cos(a) * r)} ${Y(Math.sin(a) * r)}`;
  }
  return d + 'Z';
};

interface Item { y: number; s: string }
const items: Item[] = [];
const put = (id: string, x: number, y: number, k = 1, extra = '') => items.push({ y, s: `<use href="#wm-${id}" transform="translate(${n(x)} ${n(y)}) scale(${n(k * 100) / 100})"${extra}/>` });
const taken: [number, number, number][] = [];
const free = (x: number, y: number, r: number) => taken.every(([a, b, q]) => Math.hypot(a - x, b - y) > q + r);

// Дороги от костра к воротам городов (как roadPoints в render/island.ts)
let roads = '';
for (const c of w.cities!) {
  const g = cityToWorld(c, cityRot(c), GATE_POS.x, GATE_POS.z);
  const len = Math.hypot(g.x, g.z);
  const k = Math.sin(c.x * 0.7 + c.z);
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, env = Math.sin(Math.PI * t);
    const b = (env * env * 1.3 * k + Math.sin(3 * Math.PI * t) * env * 0.45) * 1.6;
    const x = X(g.x * t - (g.z / len) * b), y = Y(g.z * t + (g.x / len) * b);
    roads += `${i ? 'L' : 'M'}${x} ${y}`;
    taken.push([x, y, 12]);
  }
}

w.cities!.forEach((c, i) => {
  put('city', X(c.x), Y(c.z) + 30, 1.25, ` fill="${['#c23a2a', '#6a3fd0', '#2f8f46'][i]}"`);
  taken.push([X(c.x), Y(c.z), 78]);
});
taken.push([CX, CY, 40]);
put('fire', CX, CY + 12, 1.1);
w.camps!.forEach((c) => {
  const x = X(c.x), y = Y(c.z);
  put(c.boss ? (c.pack[0] === 'ogre' ? 'ogre' : 'treant') : c.pack[0] === 'bandit' ? 'tent' : c.pack[0] === 'boar' ? 'boar' : 'wolf', x, y + (c.boss ? 26 : 12), c.boss ? 1.2 : 0.95);
  taken.push([x, y, c.boss ? 46 : 26]);
});
w.farms!.forEach((f) => {
  const x = X(f.x), y = Y(f.z);
  if (!free(x, y, -48)) return;
  put('farm', x, y + 10, 0.95);
  taken.push([x, y, 24]);
});
// Рощи — настоящие деревья, но не гуще, чем читается на бумаге; между ними — холмы и горы
for (const o of w.obstacles) {
  if (o.kind !== 'tree') continue;
  const x = X(o.x), y = Y(o.z);
  if (!free(x, y, 9)) continue;
  put(o.variant === 1 ? 'pine' : 'oak', x, y + 12, 0.8 + rng.range(0, 0.25));
  taken.push([x, y, 7]);
}
for (let t = 0, k = 0; t < 900 && k < 46; t++) {
  const a = rng.range(0, 6.283), d = Math.sqrt(rng.range(0.02, 0.9)) * w.radius;
  const x = X(Math.cos(a) * d), y = Y(Math.sin(a) * d);
  const big = k < 12;
  if (!free(x, y, big ? 26 : 16)) continue;
  put(big ? 'mount' : k % 3 ? 'pine' : 'hill', x, y + (big ? 20 : 8), big ? rng.range(0.75, 1.15) : rng.range(0.7, 0.95));
  taken.push([x, y, big ? 24 : 13]);
  k++;
}

// Море: волны, кораблик, змей, логово дракона, остров первых волн
const inSea = (x: number, y: number, pad: number) => Math.hypot(x - CX, y - CY) > (w.radius + 2.4) * K + pad;
const LAIR = [1385, 250], ISLE = [215, 800];
const sea: [number, number, number][] = [[LAIR[0], LAIR[1], 170], [ISLE[0], ISLE[1], 130], [215, 260, 120], [1370, 880, 130], [1130, 1010, 90]];
let waves = '';
for (let t = 0, k = 0; t < 2000 && k < 120; t++) {
  const x = rng.range(40, W - 40), y = rng.range(40, H - 40);
  if (!inSea(x, y, 45) || !sea.every(([a, b, q]) => Math.hypot(a - x, b - y) > q)) continue;
  sea.push([x, y, 46]);
  waves += `M${n(x - 14)} ${n(y)}q7-9 14 0t14 0`;
  k++;
}

const isle = (cx: number, cy: number, r: number, seed: number, off = 0) => {
  let d = '';
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const q = r * (1 + 0.1 * Math.sin(3 * a + seed) + 0.07 * Math.sin(5 * a + seed * 2)) + off;
    d += `${i ? 'L' : 'M'}${n(cx + Math.cos(a) * q * 1.18)} ${n(cy + Math.sin(a) * q * 0.86)}`;
  }
  return d + 'Z';
};
const hatch = (f: (o: number) => string) => [8, 17, 28].map((o, i) => `<path d="${f(o)}" opacity="${[0.5, 0.32, 0.18][i]}"/>`).join('');

const defs = `
<g id="wm-oak" stroke="${INK}" stroke-width="2"><path d="M-2 0V-9H2V0Z" fill="#7a5230"/><path d="M-11-9C-16-16-11-22-7-22C-6-30 6-30 7-22C12-22 15-15 11-9C6-5-6-5-11-9Z" fill="#8fa855"/><path d="M-5-13q3 3 7 1M1-20q4 0 5 4" fill="none" stroke-width="1.4"/></g>
<g id="wm-pine" stroke="${INK}" stroke-width="2" stroke-linejoin="round"><path d="M-1.6 0V-7H1.6V0Z" fill="#7a5230"/><path d="M0-34L7-23H4L10-14H6L12-6H-12L-6-14H-10L-4-23H-7Z" fill="#6f9350"/><path d="M3-28L8-13L9-7H3Z" fill="#4b6f3c" stroke="none" opacity=".55"/></g>
<g id="wm-hill" stroke="${INK}" stroke-width="2" fill="#d3b679"><path d="M-22 0Q-8-24 10-6Q16-14 26 0"/><path d="M-4-10q5 3 6 8" fill="none" stroke-width="1.4"/></g>
<g id="wm-mount" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"><path d="M-36 0L-12-46L-2-30L10-54L38 0Z" fill="#d8c49a"/><path d="M10-54L38 0H12L16-18L7-28Z M-12-46L-2-30L-8-14L-4 0H-16L-14-20Z" fill="#a98d63" stroke="none"/><path d="M10-54L18-38L12-41L8-35L3-40Z M-12-46L-6-36L-11-38L-15-33L-18-35Z" fill="#fdf6e3" stroke-width="1.6"/></g>
<g id="wm-city" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"><ellipse cx="0" cy="0" rx="50" ry="12" fill="#b99a62" stroke="none" opacity=".6"/><g fill="#efe0bd"><path d="M-16-62H16V0H-16Z"/><path d="M-46-34H-28V0H-46ZM28-34H46V0H28Z"/><path d="M-32-22H-26V-27H-20V-22H-14V-27H-8V-22H-2V-27H4V-22H10V-27H16V-22H22V-27H28V-22H32V0H-32Z"/></g><path d="M-20-62L0-92L20-62ZM-50-34L-37-56L-24-34ZM24-34L37-56L50-34Z"/><path d="M-9 0V-12Q0-22 9-12V0Z" fill="${INK}"/><path d="M-4-45h8v9h-8ZM-39-24h4v7h-4ZM35-24h4v7h-4Z" fill="${INK}" stroke="none"/><path d="M0-92V-112" fill="none"/><path d="M0-112L20-106L0-99Z"/></g>
<g id="wm-tent" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"><path d="M-20 0L0-28L20 0Z" fill="#c98a4a"/><path d="M-6 0L0-16L6 0Z" fill="${INK}"/><path d="M0-28L-4-34M0-28L4-34" fill="none"/><path d="M8-17L20 0H12Z" fill="#8f5a2c" stroke="none"/></g>
<g id="wm-wolf" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"><path d="M-15-30L-9-20H9L15-30L16-14L7-4L0 2L-7-4L-16-14Z" fill="#a9a08f"/><path d="M-8-13L-3-11M8-13L3-11" stroke-width="2.8"/><path d="M-3-4H3L0 0Z" fill="${INK}"/></g>
<g id="wm-boar" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"><path d="M-14-26L-6-20H6L14-26L15-14Q12-4 6-2H-6Q-12-4-15-14Z" fill="#a4734a"/><ellipse cx="0" cy="-6" rx="7" ry="5" fill="#d9a583"/><path d="M-9-2Q-13-6-12-11M9-2Q13-6 12-11" fill="none" stroke="#fdf6e3" stroke-width="3"/><path d="M-7-15h.1M7-15h.1" stroke-width="4" stroke-linecap="round"/></g>
<g id="wm-ogre" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"><path d="M-22-24Q-34-34-30-50Q-22-38-14-40Q0-48 14-40Q22-38 30-50Q34-34 22-24Q24-6 12 2H-12Q-24-6-22-24Z" fill="#c9a06a"/><path d="M-14-22L-5-18M14-22L5-18" stroke-width="4"/><path d="M-10-5Q0-10 10-5" fill="none"/><path d="M-9-5L-7-14L-4-6ZM9-5L7-14L4-6Z" fill="#fdf6e3" stroke-width="1.6"/></g>
<g id="wm-treant" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"><path d="M-14 4L-10-14L-12-34H12L10-14L14 4L4-2L0 4L-4-2Z" fill="#9a6b3c"/><path d="M-26-32C-34-44-24-54-16-52C-12-64 12-64 16-52C26-54 34-42 26-32C14-24-14-24-26-32Z" fill="#6f9350"/><path d="M-7-20L-2-17M7-20L2-17" stroke-width="3.4"/><path d="M-5-8Q0-4 5-8" fill="none"/></g>
<g id="wm-farm" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"><path d="M4-2L30-8L38 4L10 10Z" fill="#e3c45a"/><path d="M11 0L18 8M18-2L26 7M25-4L33 5" stroke-width="1.2"/><path d="M-20-10H2V4H-20Z" fill="#efe0bd"/><path d="M-24-9L-9-24L6-9Z" fill="#c9983e"/><path d="M-12 4V-4H-6V4Z" fill="${INK}"/></g>
<g id="wm-fire" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"><path d="M-17 2L17-6M-17-6L17 2" stroke="#7a4a24" stroke-width="7" stroke-linecap="round"/><path d="M0-38C4-26 14-22 12-10C10-1-10-1-12-10C-13-17-8-19-7-25C-4-23-2-27 0-38Z" fill="#f08a24"/><path d="M0-22C2-16 7-14 6-8C4-3-4-3-6-8C-6-13-2-14 0-22Z" fill="#ffe07a" stroke="none"/></g>`;

const dragon = `<g transform="translate(${LAIR[0] - 8} ${LAIR[1] - 58}) scale(1.05)" stroke="#3a0d08" stroke-width="3" stroke-linejoin="round">
<path d="M10-8C44-62 88-66 128-52C108-44 104-34 104-20C90-28 80-22 74-8C62-18 50-14 42 4Z" fill="#8f1c12"/><path d="M10-8L128-52M10-8L104-20M10-8L74-8" fill="none" stroke-width="2.4"/>
<path d="M-14-8C-44-58-84-64-122-46C-104-40-98-30-100-16C-86-24-76-18-70-4C-58-14-48-10-40 6Z" fill="#a8241a"/><path d="M-14-8L-122-46M-14-8L-100-16M-14-8L-70-4" fill="none" stroke-width="2.4"/>
<path d="M26 20C40 40 62 44 78 34C74 52 48 62 22 48C6 58-20 50-18 26C-17 8-14-6-26-22C-34-30-46-28-58-22L-74-20L-64-32C-56-44-34-50-20-40L-8-54L-6-36C8-20 20 2 26 20Z" fill="#c8321f"/>
<path d="M78 34L96 26L88 46Z" fill="#8f1c12"/><path d="M-20-22C-8-6-12 10-12 26C-12 38-2 46 8 44" fill="none" stroke="#f0b063" stroke-width="7"/><path d="M-38-34L-33-32" stroke="#ffe07a" stroke-width="5" stroke-linecap="round"/>
<path class="wm-breath" d="M-72-22C-92-26-104-14-128-20C-116-8-128 2-140 4C-114 12-92 2-72-14Z" fill="#ffb02e" stroke="#c8321f"/></g>`;

const volcano = `<g transform="translate(${LAIR[0]} ${LAIR[1] + 70})" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"><path d="M-96 0L-34-78Q-24-70-14-76Q0-68 12-76Q24-70 32-80L104 0Z" fill="#8c6a52"/><path d="M32-80L104 0H44L38-30L20-48Z" fill="#5d4336" stroke="none"/><path d="M-34-78Q-24-70-14-76L-18-50L-28-30L-22-10L-34 0H-50L-40-28L-34-50Z M12-76Q24-70 32-80L30-56L40-36L36-14L22-34L18-54Z" fill="#ff8a2a" stroke-width="1.8"/></g>`;

const ship = `<g transform="translate(228 268)" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"><path d="M-50 0Q0 14 54-6L42 26Q0 38-36 26Z" fill="#8a5a32"/><path d="M-20 4V-66M18 2V-78" fill="none" stroke-width="3.4"/><path d="M-42-54Q-20-48 0-56Q-8-30 2-12Q-20-4-40-12Q-32-34-42-54Z" fill="#fbf1d8"/><path d="M0-68Q18-60 40-70Q30-40 42-16Q20-6 2-14Q10-40 0-68Z" fill="#fbf1d8"/><path d="M10-52Q20-48 32-54M9-36Q18-32 33-38" stroke="#c23a2a" stroke-width="5" fill="none"/><path d="M18-78L36-84L18-90Z" fill="#c23a2a"/><path d="M-60 34q10-10 20 0t20 0t20 0t20 0t20 0t20 0" fill="none"/></g>`;
const serpent = `<g transform="translate(1130 1010)" stroke="${INK}" stroke-width="2.6" fill="#6f9a86" stroke-linejoin="round"><path d="M-66 12C-66-26-34-30-30 12H-42C-44-8-54-8-54 12ZM-18 12C-16-16 12-18 14 12H4C2-2-6-2-8 12Z"/><path d="M26 12C26-24 34-44 56-44C70-44 80-36 86-28L66-24C52-28 44-14 44 12Z"/><path d="M60-36h.1" stroke-width="6" stroke-linecap="round"/><path d="M46-42L42-54L56-46" /><path d="M-78 16q9-8 18 0t18 0t18 0t18 0t18 0t18 0t18 0" fill="none"/></g>`;
const rose = `<g transform="translate(1372 884)" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"><circle r="66" fill="none" opacity=".7"/><circle r="58" fill="none" stroke-width="1.4" stroke-dasharray="3 5"/><g fill="#d9a441"><path id="wm-n" d="M0-50L9-9L50 0L9 9L0 50L-9 9L-50 0L-9-9Z" transform="rotate(45) scale(.78)"/></g><path d="M0-92L13-13L92 0L13 13L0 92L-13 13L-92 0L-13-13Z" fill="#f3e4bd"/><path d="M0-92L13-13L0 0ZM92 0L13 13L0 0ZM0 92L-13 13L0 0ZM-92 0L-13-13L0 0Z" fill="#c23a2a" stroke="none"/><circle r="7" fill="#d9a441"/></g>`;
const arena = `<g transform="translate(${ISLE[0] + 26} ${ISLE[1] + 12})" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"><ellipse cx="0" cy="-20" rx="50" ry="17" fill="#c9a56a"/><path d="M-50-20V4Q-46 22 0 24Q46 22 50 4V-20Q46-2 0 0Q-46-2-50-20Z" fill="#efe0bd"/><path d="M-38 10v-9q4-5 8 1v10ZM-20 15v-10q4-6 9 0v11ZM-2 17v-11q5-5 9 0v11ZM18 15v-10q4-6 9 0v9ZM34 10v-9q4-5 7-1v7Z" fill="${INK}" stroke="none"/></g>`;

// Рамка карты: двойная линия с чередующимися делениями, как на старых картах
let ticks = '';
for (let x = 40; x < W - 40; x += 80) ticks += `M${x} 26H${x + 40}M${x + 40} ${H - 26}H${x + 80}`;
for (let y = 40; y < H - 60; y += 80) ticks += `M26 ${y}V${y + 40}M${W - 26} ${y + 40}V${y + 80}`;

items.sort((a, b) => a.y - b.y);
const svg = `<svg class="wm" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
<defs>${defs}
<radialGradient id="wm-paper" cx="50%" cy="48%" r="72%"><stop offset="0" stop-color="#f3e2b6"/><stop offset=".62" stop-color="#e3c88f"/><stop offset="1" stop-color="#b98d52"/></radialGradient>
<radialGradient id="wm-sea"><stop offset=".55" stop-color="#6fa9a8" stop-opacity=".5"/><stop offset="1" stop-color="#6fa9a8" stop-opacity="0"/></radialGradient>
<radialGradient id="wm-land" cx="50%" cy="46%" r="60%"><stop offset="0" stop-color="#efe2a8"/><stop offset=".7" stop-color="#dccf8a"/><stop offset="1" stop-color="#e8d199"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="url(#wm-paper)"/>
<g fill="#a87b42" opacity=".13"><ellipse cx="330" cy="520" rx="190" ry="120"/><ellipse cx="1210" cy="610" rx="150" ry="210"/><ellipse cx="760" cy="60" rx="260" ry="70"/><ellipse cx="620" cy="1060" rx="230" ry="60"/></g>
<path d="M533 0V${H}M1066 0V${H}M0 366H${W}M0 733H${W}" stroke="#8a6232" stroke-width="3" opacity=".16"/>
<g fill="url(#wm-sea)"><ellipse cx="${CX}" cy="${CY}" rx="690" ry="640"/><ellipse cx="${LAIR[0]}" cy="${LAIR[1] + 30}" rx="215" ry="170"/><ellipse cx="${ISLE[0]}" cy="${ISLE[1]}" rx="190" ry="150"/></g>
<g fill="none" stroke="#3f6f76" stroke-width="2.4">${hatch((o) => coast(o / 3.4, 0.25))}${hatch((o) => isle(LAIR[0], LAIR[1] + 30, 96, 1, o))}${hatch((o) => isle(ISLE[0], ISLE[1], 70, 4, o))}<path d="${waves}" opacity=".55" stroke-linecap="round"/></g>
<path d="${coast(0, 0.4)}" fill="url(#wm-land)" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
<path d="${isle(LAIR[0], LAIR[1] + 30, 96, 1)}" fill="#b08a68" stroke="${INK}" stroke-width="3.4"/><path d="${isle(ISLE[0], ISLE[1], 70, 4)}" fill="#e6d79a" stroke="${INK}" stroke-width="3.4"/>
<path d="${roads}" fill="none" stroke="#a8763c" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/><path d="${roads}" fill="none" stroke="#f6e8c0" stroke-width="4.5" stroke-dasharray="11 7"/>
${items.map((i) => i.s).join('\n')}
<use href="#wm-oak" transform="translate(${ISLE[0] - 52} ${ISLE[1] + 4})"/><use href="#wm-pine" transform="translate(${ISLE[0] - 34} ${ISLE[1] - 20})"/>
${arena}${volcano}${dragon}${ship}${serpent}${rose}
<g fill="none" stroke="${INK}"><rect x="18" y="18" width="${W - 36}" height="${H - 36}" stroke-width="3"/><rect x="34" y="34" width="${W - 68}" height="${H - 68}" stroke-width="2"/><path d="${ticks}" stroke-width="8" opacity=".75"/></g>
</svg>
`;
const out = fileURLToPath(new URL('../../client/src/ui/worldmap.svg', import.meta.url));
writeFileSync(out, svg);
console.log('client/src/ui/worldmap.svg', (svg.length / 1024).toFixed(1), 'КБ; города', w.cities!.map((c) => `${X(c.x)},${Y(c.z)}`).join(' '));
