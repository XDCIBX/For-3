import * as THREE from 'three';
import { armhole, mix, mul, sheet, type AY, type Body, type V3 } from './bodywork';
import { pouch, rope, sheathKnife, tassel, wrapStrip } from './attire';
import { buckle, seat } from './classArmor';
import { fine, leafMantle } from './details';
import { lathe, plate, tube } from './forge';
import { crumpled } from './garments';
import { merge } from './trader';
import { hoodGeo, hoodLine, hoodRim, type HoodSpec } from './face';
import { memo } from './pace';
import { clothTex, leatherTex } from './textures';
import { G, part } from './toon';
import { DETAIL } from './detail';

/**
 * Тень: ребёнок с ночных крыш. Пальто с чужого плеча — рукава закатаны, полы до колен, заплаты разного цвета;
 * горчичный шарф дважды вокруг шеи, концы летят за спиной; капюшон с мягкими кошачьими ушками и длинным хвостом,
 * на конце — бубенец без язычка. Перевязь метательных ножей, моток верёвки с крюком, обмотки поверх мягких сапог.
 */
export const UMBRA_COL = {
  coat: 0x44425a,
  coatDark: 0x2b2a3b,
  lining: 0x8d7f9f,
  shirt: 0xcfc5b4,
  hood: 0x383650,
  scarf: 0xe0a72e,
  scarf2: 0xb5761f,
  wrap: 0xb9ab8f,
  pants: 0x5f5450,
  boot: 0x5a4330,
  leather: 0x5f4028,
  moon: 0xc9d3f0,
  patch: [0x8a5238, 0x5d7478, 0x77604a],
};
const C = UMBRA_COL;
const N = { outline: false as const };
const TWO = { outline: false as const, side: THREE.DoubleSide };
const IRON = { metal: 0.82, rough: 0.32, outline: false as const };
const PI2 = Math.PI * 2;

const cache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => memo(cache, `${DETAIL.level}|${key}`, make);

export interface UmbraKit {
  B: Body;
  elbows: [THREE.Group, THREE.Group];
  knees: [THREE.Group, THREE.Group];
  limb: number;
  shin: number;
  fore: number;
  /** Деталь образа (прячется под доспехом из лавки): по умолчанию — на торс. */
  base<O extends THREE.Object3D>(o: O, to?: THREE.Object3D): O;
  /** Мягкий подол: ляжет на ноги. */
  cloth<O extends THREE.Object3D>(o: O): O;
  hang(o: THREE.Object3D, a: number, y: number, off: number, tilt?: number, roll?: number): THREE.Object3D;
  /** Деталь у шеи: под шлемом из лавки прячется. */
  neck(o: THREE.Object3D): void;
  /** Лента на цепочке пружин: концы шарфа. */
  chain(pivot: V3, parts: THREE.Mesh[], len: number): void;
}

/** Серп месяца: знак Тени — на спине, бляхах, наплечниках. Лежит в плоскости xy рогами вправо-вверх. */
export function crescent(r: number, thick = 0.008, bevel = 0.003): THREE.BufferGeometry {
  const pts: [number, number][] = [];
  const n = 22;
  for (let i = 0; i <= n; i++) {
    const a = 0.55 + ((PI2 - 1.1) * i) / n;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  for (let i = n - 1; i > 0; i--) {
    const a = 0.55 + ((PI2 - 1.1) * i) / n;
    const q = Math.sin((i / n) * Math.PI);
    pts.push([Math.cos(a) * r * 0.82 + r * 0.34 - r * 0.02 * q, Math.sin(a) * r * 0.8]);
  }
  return plate(`crescent|${r.toFixed(3)}|${thick}`, pts, thick, bevel);
}

/** Бубенец без язычка: две чаши, ободок, прорезь крестом и ушко. */
export function bell(r: number, col = 0xd8dce8): THREE.Group {
  const g = new THREE.Group();
  const M = { ...N, metal: 0.9, rough: 0.24 };
  const k = r.toFixed(3);
  g.add(part(lathe(`bell|${k}`, [[0, -r], [r * 0.5, -r * 0.87], [r * 0.87, -r * 0.5], [r * 0.98, -r * 0.08], [r * 1.1, -r * 0.04], [r * 1.1, r * 0.06], [r * 0.98, r * 0.1], [r * 0.85, r * 0.54], [r * 0.46, r * 0.9], [0, r]], fine() ? 20 : 12), col, M));
  g.add(part(G.torus(r * 0.3, r * 0.1, PI2, 5, 12), col, { pos: [0, r * 1.16, 0], ...M }));
  for (const a of [0, Math.PI / 2]) g.add(part(G.box(r * 1.5, r * 0.5, r * 0.16), 0x14121c, { pos: [0, -r * 0.72, 0], rot: [0, a, 0], ...N }));
  return g;
}

/** Стежки вдоль линии на теле: светлая нитка через край. */
function stitches(k: UmbraKit, pts: AY[], n: number, off: number, col = C.moon, tilt = 0) {
  if (!fine()) return;
  const cv = new THREE.CatmullRomCurve3(pts.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const p = cv.getPoint((i + 0.5) / n), q = cv.getPoint((i + 0.7) / n);
    g.add(seat(part(G.box(0.019, 0.0048, 0.004), col, N), k.B, p.x, p.y, off, Math.atan2(q.y - p.y, (q.x - p.x) * 0.3) + tilt));
  }
  k.base(g);
}

/** Полуугол распаха пальто на высоте y: у горла шире, у пояса почти сходится. */
const gap = (y: number) => 0.12 + 0.46 * Math.max(0, (y - 0.16) / 0.58) ** 1.2;

export function buildUmbra(k: UmbraKit) {
  const { B, base, cloth } = k;
  const cl = clothTex(), lt = leatherTex();
  const WOOL = { map: cl, rough: 0.94 };
  const L = k.limb;

  // ---------------------------------------------------------------- Пальто: верх с напуском над поясом
  const top = 0.74, low = 0.05;
  const ya = (v: number) => top + (low - top) * v;
  const puff = (a: number, y: number) => 0.024 + 0.026 * Math.exp(-(((y - 0.215) / 0.075) ** 2)) + 0.0045 * Math.sin(a * 9 + y * 22) * Math.exp(-(((y - 0.25) / 0.14) ** 2));
  base(part(B.skin('umCoat', { a0: (v) => gap(ya(v)), a1: (v) => PI2 - gap(ya(v)), top, low, off: puff, nu: 72, nv: 20, rep: [5, 3] }), C.coat, { ...TWO, ...WOOL }));
  // Лацканы: отвёрнутый край подкладкой наружу
  for (const s of [-1, 1]) {
    const edge = (d: number, y0: number, y1: number, n = 12): AY[] => Array.from({ length: n }, (_, i) => { const y = y0 + ((y1 - y0) * i) / (n - 1); return [s * (gap(y) + d), y] as AY; });
    base(part(B.strap(`umLapel${s}`, edge(0.1, 0.72, 0.3), 0.072, 0.038, 20, [1, 5]), C.lining, { ...TWO, ...WOOL }));
    base(part(B.pipe(`umEdge${s}`, edge(0, 0.73, 0.06, 16), 0.0068, 0.03, 34), C.coatDark, { ...N, ...WOOL }));
    base(part(B.pipe(`umArm${s}`, armhole(s, 0.47, 0.14), 0.0075, 0.026, 30), C.coatDark, { ...N, ...WOOL }));
    stitches(k, armhole(s, 0.56, 0.17), 18, 0.03, C.moon, 1.5);
  }
  // Две разные пуговицы: одна латунная, одна деревянная
  for (const [i, y] of [0.33, 0.235].entries()) base(seat(part(lathe(`umBtn${i}`, [[0, 0.013], [0.014, 0.011], [0.021, 0.004], [0.022, -0.003]], 12), i ? 0x9a6a3c : 0xcfa24a, { rot: [Math.PI / 2, 0, 0], ...(i ? N : IRON) }), B, 0.2 * (i ? 1 : 1.25), y, 0.034));
  // Заплаты: на груди, на боку и на спине
  for (const [i, a0, a1, t, l, off] of [[0, 0.78, 1.18, 0.36, 0.22, 0.05], [1, -1.42, -1.02, 0.53, 0.41, 0.032], [2, 2.35, 2.78, 0.33, 0.2, 0.052]] as const) {
    base(part(B.skin(`umPatch${i}`, { a0, a1, top: (a) => t + 0.012 * Math.sin(a * 9), low: (a) => l + 0.01 * Math.cos(a * 8), off: (a, y) => puff(a, y) + 0.0045, nu: 10, nv: 6, rep: [1, 0.8] }), C.patch[i], { ...N, ...WOOL }));
    stitches(k, [[a0, l], [a0, t], [a1, t], [a1, l], [a0, l]], 16, off, C.shirt, Math.PI / 2);
  }
  // Месяц на спине: вышит светлой ниткой, под ним — три стежка-звезды
  const m = new THREE.Group();
  m.add(part(crescent(0.078, 0.007), C.moon, { ...N, ...WOOL, rot: [0, 0, 0.5] }));
  for (const [x, y, r] of [[0.07, 0.03, 0.011], [0.095, -0.02, 0.008], [0.05, -0.05, 0.007]] as const) m.add(part(plate(`umStar${r}`, [[0, r * 1.7], [r * 0.4, r * 0.4], [r * 1.7, 0], [r * 0.4, -r * 0.4], [0, -r * 1.7], [-r * 0.4, -r * 0.4], [-r * 1.7, 0], [-r * 0.4, r * 0.4]], 0.005, 0.0015), C.moon, { pos: [x, y, 0], ...N }));
  base(seat(m, B, Math.PI, 0.45, 0.034));

  // ---------------------------------------------------------------- Полы: до колен, край неровный, спереди расходятся
  const hem = (a: number) => -0.4 - 0.035 * Math.sin(a * 3.1 + 0.6) - 0.02 * Math.abs(Math.sin(a * 7.3));
  const tail = { a0: 0.5, a1: PI2 - 0.5, y0: 0.085, y1: hem, flare: 0.115, folds: 9, amp: 0.02, off: 0.026 };
  base(cloth(part(B.tail('umTail', { ...tail, nu: 84, nv: 10, rep: [8, 2.4] }), C.coat, { ...TWO, ...WOOL })));
  base(cloth(part(B.tail('umTailIn', { ...tail, nu: 56, nv: 5, off: 0.017, v0: 0.25, v1: 0.985, rep: [6, 1.6] }), C.lining, { ...TWO, ...WOOL })));
  base(cloth(part(B.tail('umHem', { ...tail, nu: 84, nv: 2, v0: 0.955, v1: 1.004, off: 0.0295, rep: [26, 1] }), C.coatDark, { ...TWO, ...WOOL })));
  for (const s of [-1, 1]) {
    const e = s > 0 ? [0.492, 0.56] : [PI2 - 0.56, PI2 - 0.492];
    base(cloth(part(B.tail(`umFront${s}`, { ...tail, a0: e[0], a1: e[1], nu: 3, nv: 10, off: 0.0295, rep: [1, 6] }), C.coatDark, { ...TWO, ...WOOL })));
  }
  // Заплаты на полах: квадрат другой ткани и узкая полоска
  for (const [i, a0, a1, v0, v1] of [[0, 1.45, 1.92, 0.42, 0.72], [1, 3.5, 3.84, 0.62, 0.9], [2, 5.0, 5.4, 0.3, 0.56]] as const) {
    base(cloth(part(B.tail(`umTPatch${i}`, { ...tail, a0, a1, v0, v1, off: 0.031, nu: 8, nv: 4, rep: [1, 1] }), C.patch[(i + 1) % 3], { ...TWO, ...WOOL })));
    if (fine()) for (const [b0, b1, q0, q1] of [[a0 - 0.012, a1 + 0.012, v0 - 0.012, v0 + 0.014], [a0 - 0.012, a1 + 0.012, v1 - 0.014, v1 + 0.012]] as const) base(cloth(part(B.tail(`umTSt${i}${q0}`, { ...tail, a0: b0, a1: b1, v0: q0, v1: q1, off: 0.0335, nu: 8, nv: 1 }), C.shirt, { ...TWO, ...WOOL })));
  }

  // ---------------------------------------------------------------- Перевязь: метательные ножи через грудь
  const sash: AY[] = [[-0.98, 0.72], [-0.62, 0.58], [-0.28, 0.44], [0.12, 0.32], [0.62, 0.22], [1.25, 0.15], [1.9, 0.17], [2.6, 0.32], [3.3, 0.5], [4.1, 0.64], [5.3, 0.72]];
  const sOff = (v: number) => 0.045 + 0.018 * Math.exp(-(((v - 0.45) / 0.16) ** 2));
  base(part(B.strap('umSashU', sash, 0.062, (v) => sOff(v) - 0.004, 44, [1, 6]), mul(C.leather, 0.6), { ...N, rough: 0.7 }));
  base(part(B.strap('umSash', sash, 0.05, sOff, 44, [0.4, 6]), C.leather, { ...N, map: lt, rough: 0.6 }));
  const cv = new THREE.CatmullRomCurve3(sash.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
  for (let i = 0; i < 4; i++) {
    const p = cv.getPoint(0.1 + i * 0.072);
    const g = new THREE.Group();
    g.add(part(plate('umThrow', [[-0.011, 0.02], [0.011, 0.02], [0.016, -0.02], [0.011, -0.06], [0, -0.088], [-0.011, -0.06], [-0.016, -0.02]], 0.01, 0.0045), 0xc4ccdc, { ...IRON }));
    g.add(part(G.cyl(0.0075, 0.0085, 0.05, 7), 0x2c2633, { pos: [0, 0.045, 0], ...N }));
    g.add(part(G.torus(0.0125, 0.004, PI2, 5, 12), 0xaab2c4, { pos: [0, 0.08, 0], ...IRON }));
    g.add(part(G.box(0.042, 0.022, 0.02), C.leather, { pos: [0, 0.0, 0.002], ...N, map: lt }));
    base(seat(g, B, p.x, p.y, 0.072, 0.18));
  }
  const bk = buckle(0.055, 0.06, 0xb9a06a, IRON);
  base(seat(bk, B, 0.62, 0.22, 0.088, 0.9));

  // ---------------------------------------------------------------- На поясе: верёвка с крюком, подсумок, связка отмычек
  const coil = new THREE.Group();
  coil.add(part(cached('umCoil', () => {
    const pts: V3[] = [];
    for (let i = 0; i <= 54; i++) { const t = i / 54, a = t * PI2 * 3.2; const r = 0.075 + 0.008 * Math.sin(a * 0.7); pts.push([Math.cos(a) * r, -0.07 + Math.sin(a) * r * 1.18, (t - 0.5) * 0.05]); }
    return rope('umCoilR', pts, 0.0105, 50);
  }), 0xa98f62, { ...N, rough: 0.95 }));
  for (const a of [-0.6, 0.6, 2.54]) coil.add(part(tube(`umHook${a}`, [[0, 0, 0], [0.01, -0.05, 0], [0.034, -0.072, 0], [0.052, -0.045, 0]], 0.0075, 0.003, 6, 12), 0x8f97a8, { pos: [0, -0.13, 0.03], rot: [0, a * 2, 0], ...IRON }));
  base(k.hang(coil, 1.5, 0.1, 0.07, 0.2));
  base(k.hang(pouch(0.1, 0.11, 0.06, C.leather, 0xb9a06a), -1.5, 0.1, 0.075, 0.2));
  if (fine()) {
    base(k.hang(sheathKnife(0.2, C.leather, 0xaab2c4, 0x2c2633), -2.1, 0.11, 0.08, 0.15, 0.35));
    const picks = new THREE.Group();
    picks.add(part(G.torus(0.026, 0.0045, PI2, 5, 16), 0xaab2c4, { pos: [0, -0.026, 0], ...IRON }));
    for (const [i, a] of [-0.3, -0.08, 0.14, 0.36].entries()) {
      const q = new THREE.Group();
      q.add(part(tube(`umPick${i}`, [[0, 0, 0], [0, -0.06, 0], [0.004, -0.085, 0], [0.014 * (i % 2 ? 1 : -1), -0.094, 0]], 0.0038, 0.0025, 5, 8), 0xaab2c4, IRON));
      q.position.y = -0.05;
      q.rotation.z = a;
      picks.add(q);
    }
    base(k.hang(picks, 0.66, 0.09, 0.05, 0.1));
  }

  // ---------------------------------------------------------------- Пелерина капюшона: острые зубцы двумя ярусами
  const man = new THREE.Group();
  man.add(part(leafMantle(0.19, 0.455, 0.27, 9, 0.115, 0.5), C.coatDark, { ...N, ...WOOL }));
  man.add(part(leafMantle(0.185, 0.43, 0.2, 9, 0.1, 0), C.hood, { ...N, ...WOOL, pos: [0, 0.012, 0] }));
  man.position.set(0, 0.85, -0.03);
  man.scale.set(1, 1, 0.95);
  base(man);
  k.neck(man);

  // ---------------------------------------------------------------- Шарф: два витка, узел сбоку сзади, длинные концы
  const sc = new THREE.Group();
  const SC = { ...N, map: cl, rough: 0.98 };
  const ring = (name: string, R: number, y: number, tilt: number, r: number, ph: number) => {
    const pts: V3[] = Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * PI2 + ph; return [Math.sin(a) * R * 1.07, y + tilt * Math.cos(a) + 0.008 * Math.sin(a * 3 + ph), Math.cos(a) * R - 0.012]; });
    return part(crumpled(name, tube(name, pts, r, r, 14, fine() ? 84 : 32, 0.9), 0.009, [7, 30, 7]), C.scarf, SC);
  };
  sc.add(ring('umScarf0', 0.245, 0.765, -0.03, 0.058, 0), ring('umScarf1', 0.256, 0.824, -0.04, 0.052, 1.1));
  // Полоски поперёк шарфа
  if (fine()) for (const a of [0.35, 0.52, 2.6, 2.77, 4.3, 4.47]) {
    const R = 0.256, r = 0.0545;
    sc.add(part(G.torus(r, 0.0075, PI2, 5, 20), C.scarf2, { ...SC, pos: [Math.sin(a) * R * 1.07, 0.824 - 0.04 * Math.cos(a - 1.1) + 0.006, Math.cos(a) * R - 0.012], rot: [0, a + Math.PI / 2, 0], scale: [1, 0.92, 1.6] }));
  }
  sc.add(part(crumpled('umKnot', G.sphere(0.064, 14, 10), 0.014, [20, 20, 20]), C.scarf, { ...SC, pos: [-0.14, 0.8, -0.272], scale: [0.95, 1.05, 0.8] }));
  base(sc);
  k.neck(sc);
  for (const [i, x, len, w] of [[0, -0.16, 0.98, 0.105], [1, -0.08, 0.78, 0.095]] as const) {
    const strip = (name: string, v0: number, v1: number, lift: number, rep: [number, number]) =>
      sheet(`umEnd${name}${i}`, 6, Math.max(2, Math.round((v1 - v0) * 22)), (u, v) => {
        const t = v0 + (v1 - v0) * v;
        const q = (u - 0.5) * w * (0.62 + 0.5 * Math.min(1, t * 3));
        return [x + q, 0.815 - t * len, -0.3 - 0.15 * Math.min(1, t * 6) ** 0.7 + 0.04 * t - lift - 0.016 * Math.cos(u * 9 + t * 3) * (0.4 + t) + 0.012 * Math.sin(t * 8 + i)];
      }, rep);
    const list = [part(strip('a', 0, 1, 0, [1, 7]), C.scarf, { ...TWO, map: cl, rough: 0.97 })];
    for (const q of [0.7, 0.78, 0.86]) list.push(part(strip(`s${q}`, q, q + 0.035, 0.0035, [1, 0.4]), C.scarf2, { ...TWO, map: cl, rough: 0.97 }));
    for (const e of [-0.4, 0, 0.4]) {
      const t = tassel(0.055, C.scarf, C.scarf2);
      t.position.set(x + e * w, 0.815 - len, -0.415);
      list.push(...flat(t));
    }
    for (const o of list) {
      base(o);
      k.neck(o);
    }
    k.chain([x, 0.8, -0.32], list, len);
  }

  // ---------------------------------------------------------------- Рукава закатаны; предплечья в бинтах, перчатки без пальцев
  for (const [i, el] of k.elbows.entries()) {
    base(part(lathe(`umCuff${L}`, [[0.064 * L, -0.11], [0.082 * L, -0.115], [0.094 * L, -0.1], [0.096 * L, -0.07], [0.09 * L, -0.03], [0.078 * L, -0.012], [0.07 * L, -0.02]], 20), C.lining, { ...TWO, ...WOOL, rot: [0.06, 0, i ? 0.05 : -0.05] }), el);
    base(part(G.torus(0.094 * L, 0.006, PI2, 5, 22), C.coatDark, { pos: [0, -0.072, 0], rot: [Math.PI / 2, 0, 0], ...N }), el);
    base(part(wrapStrip(`umFore${i}`, (y) => (0.062 + 0.05 * (y + k.fore)) * L, -k.fore + 0.02, -0.1, 4.5, 0.045, 0.006, i ? 1 : -1), C.wrap, { ...N, map: cl, rough: 0.95 }), el);
    base(part(lathe(`umGlove${L}`, [[0.052 * L, 0.05], [0.058 * L, 0.03], [0.056 * L, 0], [0.06 * L, -0.028], [0.055 * L, -0.045], [0.045 * L, -0.045]], 16), 0x2f2836, { ...TWO, map: lt, rough: 0.6, pos: [0, -k.fore, 0.002], scale: [1, 1, 0.86] }), el);
  }
  // ---------------------------------------------------------------- Ноги: мягкие сапоги в обмотках, заплата на колене
  for (const [i, kn] of k.knees.entries()) {
    base(part(wrapStrip(`umShin${i}`, (y) => (0.064 + 0.07 * (1 + y / k.shin)) * L, -k.shin + 0.03, -k.shin * 0.36, 5, 0.05, 0.008, i ? -1 : 1), C.wrap, { ...N, map: cl, rough: 0.95 }), kn);
    for (const y of [-k.shin * 0.42, -k.shin * 0.78]) base(part(G.torus((0.07 + 0.07 * (1 + y / k.shin)) * L, 0.0075, PI2, 5, 20), C.leather, { pos: [0, y, 0], rot: [Math.PI / 2 + 0.12, 0, 0], ...N, map: lt }), kn);
    if (!i) base(part(plate('umKnee', [[-0.05, 0.045], [0.045, 0.05], [0.05, -0.045], [-0.045, -0.05]], 0.012, 0.004), C.patch[0], { ...N, ...WOOL, pos: [0.0, -0.005, 0.088 * L], rot: [0.1, 0, 0.12] }), kn);
  }
}

/** Меши группы по одному: цепочке пружин нужны сами детали, а не группа. */
function flat(g: THREE.Group): THREE.Mesh[] {
  g.updateMatrixWorld(true);
  const out: THREE.Mesh[] = [];
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); });
  for (const o of out) { o.matrixWorld.decompose(o.position, o.quaternion, o.scale); o.removeFromParent(); }
  return out;
}

const HOOD: HoodSpec = { r: [0.452, 0.52, 0.5], w: 0.322, top: 0.35, bot: 0.45, peak: 0.07, folds: 0.03, back: 0.1 };

/** Капюшон с ушками и хвостом-змейкой; tail получает хвост и бубенец — они качаются на пружинах. */
export function umbraHood(H: THREE.Group, tail: (parts: THREE.Mesh[], pivot: V3, len: number) => THREE.Group[]) {
  const cl = clothTex();
  const WOOL = { map: cl, rough: 0.94 };
  H.add(part(crumpled('umHood', hoodGeo('umHood', HOOD), 0.022, [6, 2.6, 7], (_x, _y, z) => (z > 0.3 ? 0.2 : 1)), C.hood, { ...TWO, ...WOOL }));
  H.add(part(crumpled('umHoodRimC', tube('umHoodRim', hoodRim(HOOD), 0.025, 0.025, 8, 96), 0.006, [26, 26, 26]), C.lining, { ...N, ...WOOL }));
  if (fine()) {
    // Строчка вдоль края — отдельными стежками
    H.add(part(cached('umHoodSt', () => {
      const cv = new THREE.CatmullRomCurve3(hoodLine(HOOD, 0.07, 0.007).map((q) => new THREE.Vector3(...q)));
      const list: THREE.BufferGeometry[] = [];
      const n = 46;
      for (let i = 0; i < n; i++) {
        const a = cv.getPointAt((i + 0.2) / n), b = cv.getPointAt((i + 0.78) / n), m = cv.getPointAt((i + 0.5) / n);
        list.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m.multiplyScalar(1.006), b), 3, 0.0058, 4));
      }
      return merge(list);
    }), C.moon, N));
    // Шов от лба к макушке — через край
    for (let i = 0; i < 9; i++) {
      const th = 0.25 + i * 0.13;
      H.add(part(G.box(0.05, 0.008, 0.008), C.moon, { pos: [0, Math.cos(th) * 0.545, Math.sin(-th) * 0.5 + 0.12 * Math.cos(th)], rot: [-th, 0.35, 0], ...N }));
    }
  }
  // Ушки: мягкие уголки ткани с подкладкой; левое заломлено и зашито
  for (const s of [-1, 1]) {
    const e = new THREE.Group();
    const bent = s < 0 ? 0.1 : 0;
    e.add(part(ear('umEar', 0.15, 0.27, 0.06, bent), C.hood, { ...TWO, ...WOOL }));
    e.add(part(ear('umEarIn', 0.1, 0.2, 0.012, bent), C.lining, { ...TWO, ...WOOL, pos: [0, 0.015, 0.052] }));
    if (s < 0 && fine()) for (let i = 0; i < 3; i++) e.add(part(G.box(0.045, 0.008, 0.008), C.moon, { pos: [0.055 - i * 0.012, 0.07 + i * 0.045, 0.064], rot: [0, 0, 0.5], ...N }));
    e.position.set(s * 0.245, 0.36, -0.02);
    e.rotation.set(-0.16, s * 0.3, -s * 0.42);
    H.add(e);
  }
  // Заплата на капюшоне
  const p = part(plate('umHPatch', [[-0.08, -0.07], [0.085, -0.08], [0.09, 0.07], [-0.07, 0.08]], 0.01, 0.003), C.patch[0], { ...N, ...WOOL });
  p.position.set(0.33, 0.22, -0.3);
  p.lookAt(0.99, 0.72, -0.95);
  H.add(p);
  // Хвост: от макушки назад и вниз до пояса
  const pts: V3[] = [[0, 0.36, -0.2], [0, 0.42, -0.42], [0.01, 0.24, -0.66], [0.02, -0.12, -0.78], [0.04, -0.52, -0.8], [0.05, -0.92, -0.76], [0.06, -1.22, -0.72]];
  const t = part(crumpled('umHTail', tube('umHTail', pts, 0.2, 0.034, 16, fine() ? 52 : 20, 0.85), 0.018, [5, 7, 5]), C.hood, { outline: 0.012, ...WOOL });
  const parts = [t];
  for (const [i, y] of [-0.72, -0.86, -1.0].entries()) parts.push(part(G.torus(0.072 - i * 0.012, 0.014, PI2, 6, 18), C.scarf, { pos: [0.045 + i * 0.006, y, -0.785 + i * 0.012], rot: [Math.PI / 2, 0, 0], ...N, ...WOOL }));
  for (const o of parts) H.add(o);
  const links = tail(parts, [0, 0.3, -0.46], 1.5);
  const b = bell(0.062);
  b.position.set(0.06, -1.33, -0.72);
  // Бубенец — на последнем звене
  const last = links[links.length - 1];
  let at: THREE.Object3D | null = last;
  while (at && at !== H) { b.position.sub(at.position); at = at.parent; }
  last.add(b);
}

/** Кошачье ушко из ткани: уголок с толщиной, кончик слегка завален назад; bent — заломлен вперёд. */
function ear(key: string, w: number, h: number, d: number, bent: number): THREE.BufferGeometry {
  return cached(`${key}|${w}|${h}|${bent}`, () =>
    sheet(`${key}|${w}|${h}|${bent}`, 20, 8, (u, v) => {
      const a = u * PI2;
      const q = 1 - v;
      const r = q ** 0.8;
      const y = h * (1 - q ** 1.25);
      const fold = bent * Math.max(0, v - 0.45) ** 1.3 * 4;
      return [Math.cos(a) * w * r + 0.02 * v, y * (1 - fold * 0.9), Math.sin(a) * d * (r + 0.1) - 0.05 * v * v + fold * 0.55];
    }, [1, 1], true));
}

/** Цвет ткани Тени под редкость — для зубцов и хвоста на шлемах. */
export const duskCloth = (c: number) => mix(c, C.hood, 0.35);
