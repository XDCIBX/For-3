import * as THREE from 'three';
import { armhole, type AY, type Body, type V3 } from './bodywork';
import { bead, flask, pouch, rope, scroll, tassel, tome } from './attire';
import { buckle, seat } from './classArmor';
import { fine, finest, rivetRing } from './details';
import { block, lathe, plate, tube } from './forge';
import { featherGeo, lockBundle, type LockSpec } from './garments';
import { furTrim, type FurLine } from './hair';
import { hairDepth, hairMat } from './hairmat';
import { memo } from './pace';
import { braidTex, brocadeTex, clothTex, engraveTex, furTex, leatherTex, metalTex, rugTex, woodTex } from './textures';
import { G, part } from './toon';
import { DETAIL } from './detail';

/**
 * Купец: свой образ без вещей из лавки. Малиновый кафтан с соболиной оторочкой распахнут на круглом животе, под ним —
 * бирюзовый парчовый жилет, у которого еле держатся пуговицы; полосатый кушак, часы на цепочке, связка ключей, а за
 * спиной — товар: свёрнутый ковёр, фонарь и учётная книга. Всё кроится по настоящей поверхности торса (bodywork.ts).
 */

export const TRADER_COL = {
  coat: 0xa8304c,
  coatDark: 0x7c2038,
  vest: 0x1f7a78,
  sash: 0xe0a83a,
  sash2: 0x1f6a72,
  gold: 0xe6b84a,
  fur: 0x5c3a24,
  furLight: 0x8a5f3c,
  cuff: 0x1f6a72,
  pants: 0x2f4468,
};
const C = TRADER_COL;
const N = { outline: false as const };
const GOLD = { metal: 0.92, rough: 0.26, outline: false as const };
const TWO = { outline: false as const, side: THREE.DoubleSide };

const cache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => memo(cache, `${DETAIL.level}|${key}`, make);
const hash = (i: number) => (((Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1) + 1) % 1;

// ============================================================ Монеты — общий мотив героя

/** Монета лицом к +z: гурт, ободок, зерно по кругу и знак торгового дома — весы. detail — чеканка (для крупных). */
export function coin(r: number, col = 0xffc93c, detail = true): THREE.Group {
  const g = new THREE.Group();
  const k = r.toFixed(3);
  const body = part(lathe(`coin|${k}`, [[0, -0.07 * r], [0.84 * r, -0.07 * r], [0.9 * r, -0.13 * r], [0.98 * r, -0.12 * r], [r, -0.05 * r], [r, 0.05 * r], [0.98 * r, 0.12 * r], [0.9 * r, 0.13 * r], [0.84 * r, 0.07 * r], [0, 0.07 * r]], fine() ? 26 : 14), col, { rot: [Math.PI / 2, 0, 0], ...GOLD });
  g.add(body);
  if (detail) g.add(part(coinMark(r), new THREE.Color(col).multiplyScalar(0.78).getHex(), { ...GOLD, rough: 0.34 }));
  return g;
}

/** Знак весов с обеих сторон монеты: стойка, коромысло, две чаши. */
function coinMark(r: number): THREE.BufferGeometry {
  return cached(`coinmark|${r.toFixed(3)}`, () => {
    const list: THREE.BufferGeometry[] = [];
    const bar = (x0: number, y0: number, x1: number, y1: number, w: number) => {
      const b = new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) * r + w * r * 0.5, w * r, 0.05 * r);
      b.rotateZ(Math.atan2(y1 - y0, x1 - x0));
      b.translate(((x0 + x1) / 2) * r, ((y0 + y1) / 2) * r, 0.085 * r);
      list.push(b);
    };
    bar(0, -0.5, 0, 0.5, 0.1);
    bar(-0.24, -0.52, 0.24, -0.52, 0.11);
    bar(-0.5, 0.3, 0.5, 0.3, 0.09);
    for (const s of [-1, 1]) {
      bar(s * 0.5, 0.3, s * 0.64, -0.06, 0.05);
      bar(s * 0.5, 0.3, s * 0.36, -0.06, 0.05);
      const p = new THREE.CylinderGeometry(0.19 * r, 0.1 * r, 0.05 * r, 10, 1, false, 0, Math.PI * 2);
      p.scale(1, 2.2, 0.3);
      p.translate(s * 0.5 * r, -0.12 * r, 0.085 * r);
      list.push(p);
    }
    const back = list.map((g) => g.clone().rotateY(Math.PI));
    return merge([...list, ...back]);
  });
}

/** Склейка простых форм (без фактуры). */
export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const g of list) {
    const b = pos.length / 3;
    const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(b + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) idx.push(b + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// ============================================================ Мех

const SABLE_IN = 0x3a2416;
let sable: THREE.Material | null = null;
/** Мех из карточек с волосками (hair.ts): своя отрисовка, материал один на всех. */
function furMesh(g: THREE.BufferGeometry): THREE.Mesh {
  const m = new THREE.Mesh(g, (sable ??= hairMat()));
  m.customDepthMaterial = hairDepth();
  m.castShadow = m.receiveShadow = true;
  m.userData.noBake = m.userData.fur = true;
  return m;
}
/** Валик воротника с одной стороны: по краю распаха вверх и вокруг шеи к затылку. */
function collarLine(B: Body, s: number): FurLine {
  const pts: THREE.Vector3[] = [], out: THREE.Vector3[] = [];
  for (const y of [0.07, 0.18, 0.3, 0.42, 0.53, 0.62, 0.69]) {
    const a = s * (gap(y) + 0.02);
    pts.push(new THREE.Vector3(...B.P(a, y, 0.03)));
    out.push(B.N(a, y).clone());
  }
  for (const [a, R, y] of [[0.75, 0.185, 0.755], [1.25, 0.212, 0.775], [1.9, 0.222, 0.785], [2.55, 0.218, 0.79], [Math.PI * 1.03, 0.215, 0.792]] as const) {
    pts.push(new THREE.Vector3(Math.sin(s * a) * R, y, Math.cos(a) * R - 0.03));
    out.push(new THREE.Vector3(Math.sin(s * a), 0.55, Math.cos(a)).normalize());
  }
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const dirs = new THREE.CatmullRomCurve3(out, false, 'centripetal');
  return { curve, out: (q) => dirs.getPoint(curve.getUtoTmapping(q, 0)), r: 0.042, n: 300, span: 1.75, len: 1.35 };
}

/** Мех ворота по редкости: лисий, соболий, горностаевый, чернобурый с алым отливом. */
const NECK: [number, [[string, string], [string, string]]][] = [
  [0x4a2c18, [['#4a2c18', '#8a5c34'], ['#5a3820', '#a87a48']]],
  [0x5a2c12, [['#5a2c12', '#b0642a'], ['#74401c', '#e0a060']]],
  [0x3a2416, [['#3b2517', '#6a452a'], ['#4a2f1c', '#8a5f3a']]],
  [0xb8aa94, [['#b0a28c', '#f6f0e2'], ['#d2c6b0', '#fffaf0']]],
  [0x1a0e10, [['#180c10', '#4a1c20'], ['#2a1216', '#a03a30']]],
];
/** Меховой воротник-валик поверх доспеха: кольцо вокруг шеи, спереди чуть ниже. */
export function neckFur(rank: number, R = 0.222, y = 0.765, drop = 0.055): THREE.Group {
  const g = new THREE.Group();
  const ring = (i: number, n: number): [THREE.Vector3, THREE.Vector3] => {
    const a = (i / n) * Math.PI * 2;
    return [new THREE.Vector3(Math.sin(a) * R * 1.06, y - drop * Math.exp(-((Math.atan2(Math.sin(a), Math.cos(a)) / 0.7) ** 2)), Math.cos(a) * R - 0.012), new THREE.Vector3(Math.sin(a), 0.5, Math.cos(a)).normalize()];
  };
  const pts = Array.from({ length: 18 }, (_, i) => ring(i, 18));
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => p[0]), true, 'centripetal');
  const dirs = new THREE.CatmullRomCurve3(pts.map((p) => p[1]), true, 'centripetal');
  const [inn, col] = NECK[rank];
  const id = `${R}|${y}|${drop}`;
  g.add(part(cached(`trNeckIn|${id}`, () => new THREE.TubeGeometry(curve, fine() ? 48 : 24, 0.044, fine() ? 10 : 7, true)), inn, { ...N, rough: 0.95, map: furTex() }));
  g.add(furMesh(furTrim(`trNeck${rank}|${id}`, () => [{ curve, out: (q) => dirs.getPoint(curve.getUtoTmapping(q, 0)), r: 0.046, n: 380, span: 1.75, len: 1.35 }], col)));
  g.userData.collar = true;
  return g;
}

/** Меховое кольцо (манжеты, околыш): валик из прядей вокруг оси y, наружу и вниз-вверх. */
export function furBand(key: string, R: number, h: number, n: number, o: { zk?: number; puff?: number } = {}): THREE.BufferGeometry {
  return cached(`furband|${key}|${R}|${h}|${n}`, () => {
    const { zk = 1, puff = 1 } = o;
    const specs: LockSpec[] = [];
    const m = fine() ? Math.round(n * 1.5) : Math.ceil(n * 0.7);
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < m; i++) {
        const a = ((i + row * 0.33 + 0.5 * (hash(i * 3 + row * 17) - 0.5)) / m) * Math.PI * 2;
        const [sx, sz] = [Math.sin(a), Math.cos(a) * zk];
        const e = h * puff;
        const y0 = (0.42 - row * 0.3) * h;
        const sw = (hash(i * 11 + row) - 0.5) * 0.35;
        const P = (d: number, y: number, t: number): V3 => [sx * (R + d) + Math.cos(a) * t, y, sz * (R + d) - Math.sin(a) * t];
        specs.push({ pts: [P(0, y0 + 0.16 * h, 0), P(e * 0.46, y0 - 0.04 * h, sw * h * 0.5), P(e * 0.5, y0 - 0.4 * h - 0.22 * h * hash(i + row * 5), sw * h * 1.4)], facing: [sx, 0.25 - row * 0.15, sz], w: h * 0.3, root: 0.6 });
      }
    return lockBundle(`furband|${key}|${R}|${h}|${m}`, specs);
  });
}

// ============================================================ Кафтан и жилет

/** Полуугол распаха кафтана на высоте y: у шеи узкий, на животе полы не сходятся. */
export const gap = (y: number) => 0.3 + 0.42 * Math.exp(-(((y - 0.14) / 0.26) ** 2));

export interface TraderKit {
  B: Body;
  elbows: [THREE.Group, THREE.Group];
  knees: [THREE.Group, THREE.Group];
  limb: number;
  shin: number;
  /** Добавить деталь образа (прячется под доспехом из лавки): по умолчанию — на торс. */
  base<O extends THREE.Object3D>(o: O, to?: THREE.Object3D): O;
  /** Мягкий подол: ляжет на ноги. */
  cloth<O extends THREE.Object3D>(o: O): O;
  hang(o: THREE.Object3D, a: number, y: number, off: number, tilt?: number, roll?: number): THREE.Object3D;
  /** Мех у шеи: под капюшоном и глухим шлемом спрятан. */
  neck(o: THREE.Object3D): void;
}

export function buildTrader(k: TraderKit) {
  const { B, base, cloth } = k;
  const cl = clothTex();
  const coatM = { map: cl, rough: 0.78 };
  const PI2 = Math.PI * 2;

  // ---------------------------------------------------------------- Жилет: парча, бирюза с золотом
  const vTop = (a: number) => 0.53 - 0.2 * Math.max(0, 1 - Math.abs(a) / 0.34);
  base(part(B.skin('trVest', { a0: -0.95, a1: 0.95, top: vTop, low: 0.03, off: 0.011, nu: 36, nv: 16, rep: [3, 3] }), C.vest, { ...N, map: brocadeTex(), rough: 0.5, metal: 0.12 }));
  // Кант горловины и планка с пуговицами
  const vee: AY[] = [];
  for (let i = -8; i <= 8; i++) vee.push([(i / 8) * 0.6, vTop((i / 8) * 0.6)]);
  base(part(B.pipe('trVestV', vee, 0.0075, 0.014, 40), C.gold, GOLD));
  base(part(B.strap('trPlacket', [[0, 0.335], [0, 0.17], [0, 0.03]], 0.05, 0.0165, 16, [0.6, 5]), C.gold, { ...N, map: braidTex(), metal: 0.5, rough: 0.45 }));
  for (const [i, y] of [0.3, 0.235, 0.17, 0.105].entries()) {
    const b = new THREE.Group();
    b.add(part(lathe('trButton', [[0, 0.02], [0.013, 0.017], [0.021, 0.008], [0.023, 0], [0.018, -0.005]], 14), 0xffd25a, { rot: [Math.PI / 2, 0, 0], ...GOLD }));
    b.add(part(G.sphere(0.008, 8, 6), i === 2 ? 0xd8384a : 0xe8a83a, { pos: [0, 0, 0.018], outline: false, rough: 0.15, metal: 0.1 }));
    base(seat(b, B, 0, y, 0.02));
    // Складки: ткань натянута от каждой пуговицы
    if (fine() && i) for (const s of [-1, 1]) for (const q of [-1, 1])
      base(part(B.pipe(`trPull${i}${s}${q}`, [[s * 0.07, y + q * 0.004], [s * 0.19, y + q * 0.014], [s * 0.34, y + q * 0.03]], 0.0042, 0.0095, 8), new THREE.Color(C.vest).multiplyScalar(0.72).getHex(), { ...N, map: brocadeTex(), rough: 0.6 }));
  }
  // Кармашек и часы на цепочке поперёк живота
  base(part(B.strap('trPocket', [[0.32, 0.2], [0.52, 0.212]], 0.022, 0.017, 8, [0.4, 2]), C.gold, { ...N, map: braidTex(), metal: 0.5, rough: 0.45 }));
  const chain: AY[] = Array.from({ length: 13 }, (_, i) => { const q = i / 12; return [0.02 + 0.42 * q, 0.235 - 0.028 * q - 0.05 * Math.sin(q * Math.PI)] as AY; });
  base(part(links(B, 'trWatch', chain, fine() ? 26 : 12, 0.0085, 0.027), 0xffd25a, GOLD));
  if (fine()) {
    const w = new THREE.Group();
    w.add(part(lathe('trWatchC', [[0, 0.011], [0.026, 0.01], [0.031, 0.004], [0.031, -0.004], [0.026, -0.008]], 20), C.gold, { rot: [Math.PI / 2, 0, 0], ...GOLD }));
    w.add(part(G.cyl(0.023, 0.023, 0.004, 18), 0xf6efdc, { pos: [0, 0, 0.0115], rot: [Math.PI / 2, 0, 0], outline: false, rough: 0.35 }));
    w.add(part(G.box(0.002, 0.016, 0.002), 0x2a1a14, { pos: [0, 0.006, 0.0145], outline: false }), part(G.box(0.012, 0.002, 0.002), 0x2a1a14, { pos: [0.005, 0, 0.0145], outline: false }));
    base(seat(w, B, 0.43, 0.236, 0.024, -0.25));
  }

  // ---------------------------------------------------------------- Кафтан
  const top = 0.735, low = 0.04;
  const ya = (v: number) => top + (low - top) * v;
  const edge = (s: number): AY[] => Array.from({ length: 12 }, (_, i) => { const y = ya(i / 11); return [s * gap(y), y] as AY; });
  base(part(B.skin('trCoat', { a0: (v) => gap(ya(v)), a1: (v) => PI2 - gap(ya(v)), top, low, off: (_a, y) => 0.024 + 0.006 * Math.exp(-(((y - 0.2) / 0.15) ** 2)), nu: 60, nv: 18, rep: [5, 3] }), C.coat, { ...TWO, ...coatM }));
  // Швы спинки и проймы
  if (fine()) {
    const dark = C.coatDark;
    for (const s of [-1, 1]) {
      base(part(B.pipe(`trBackSeam${s}`, [[Math.PI + s * 0.5, 0.66], [Math.PI + s * 0.34, 0.45], [Math.PI + s * 0.26, 0.2], [Math.PI + s * 0.3, 0.06]], 0.0045, 0.029, 24), C.gold, { ...N, metal: 0.5, rough: 0.5 }));
      base(part(B.pipe(`trArm${s}`, armhole(s, 0.45, 0.13), 0.007, 0.026, 32), dark, N));
    }
    // Вышивка на спине: монета дома с лучами
    const em = new THREE.Group();
    em.add(part(lathe('trEmb', [[0, 0.004], [0.062, 0.004], [0.07, 0.009], [0.078, 0.004], [0.08, 0]], 30), C.gold, { rot: [Math.PI / 2, 0, 0], ...N, metal: 0.55, rough: 0.42, map: braidTex() }));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI2;
      em.add(part(plate('trRay', [[-0.008, 0], [0.008, 0], [0, 0.04]], 0.006, 0.0015), C.gold, { pos: [Math.sin(a) * 0.086, Math.cos(a) * 0.086, 0.001], rot: [0, 0, -a], ...N, metal: 0.5, rough: 0.45 }));
    }
    const m = coin(0.058, 0xf4c65a);
    m.position.z = 0.006;
    em.add(m);
    base(seat(em, B, Math.PI, 0.53, 0.03));
  }
  // Полы кафтана: расходятся колоколом, спереди открывают ноги; по краю — тесьма
  const tail = { a0: 0.66, a1: PI2 - 0.66, y0: 0.075, y1: (a: number) => -0.36 - 0.05 * Math.cos(a) * -1, flare: 0.1, folds: 11, amp: 0.018, off: 0.028 };
  base(cloth(part(B.tail('trTail', { ...tail, nu: 88, nv: 9, rep: [8, 2] }), C.coat, { ...TWO, ...coatM })));
  base(cloth(part(B.tail('trTailIn', { ...tail, nu: 60, nv: 5, off: 0.018, v0: 0.3, v1: 0.985, rep: [6, 1] }), C.sash2, { ...TWO, map: brocadeTex(), rough: 0.6 })));
  for (const [v0, v1, lift] of [[0.87, 0.985, 0.005], [0.815, 0.835, 0.005]] as const)
    base(cloth(part(B.tail(`trHem${v0}`, { ...tail, nu: 88, nv: 2, v0, v1, off: 0.028 + lift, rep: [26, 1] }), C.gold, { ...TWO, map: braidTex(), metal: 0.5, rough: 0.44 })));
  for (const s of [-1, 1]) {
    const e = s > 0 ? [0.655, 0.735] : [PI2 - 0.735, PI2 - 0.655];
    base(cloth(part(B.tail(`trFront${s}`, { ...tail, a0: e[0], a1: e[1], nu: 3, nv: 9, off: 0.033, v1: 0.985, rep: [1, 9] }), C.gold, { ...TWO, map: braidTex(), metal: 0.5, rough: 0.44 })));
  }
  // Соболья шаль: от пояса вверх по краю распаха и валиком вокруг шеи
  const rolls = ([-1, 1] as const).map((s) => collarLine(B, s));
  for (const [i, L] of rolls.entries()) base(part(cached(`trFurIn${i}`, () => new THREE.TubeGeometry(L.curve, fine() ? 54 : 26, L.r * 0.92, fine() ? 10 : 7)), SABLE_IN, { ...N, rough: 0.95, map: furTex() }));
  k.neck(base(furMesh(furTrim('trCollar', () => rolls))));
  // Золотая тесьма рядом с мехом
  for (const s of [-1, 1]) base(part(B.strap(`trEdge${s}`, edge(s).map(([a, y]) => [a + s * 0.15, y] as AY), 0.034, 0.033, 22, [0.6, 9]), C.gold, { ...N, map: braidTex(), metal: 0.5, rough: 0.44 }));

  // Под кушаком — верх штанов: живот нависает, рубахи не видно
  base(part(B.skin('trBreech', { top: 0.06, low: -0.15, off: (_a, _y, v) => 0.008 - 0.13 * Math.max(0, (v - 0.35) / 0.65) ** 2.2, nu: 44, nv: 12, rep: [6, 1.5] }), C.pants, { ...N, map: cl, rough: 0.85 }));

  // ---------------------------------------------------------------- Кушак: лежит под животом, спереди ниже
  const line = (a: number) => 0.085 - 0.03 * Math.cos(a);
  const w = 0.052;
  const fold = (a: number, v: number) => 0.034 + 0.012 * Math.sin(v * Math.PI) + 0.004 * Math.sin(v * 15 + a * 3);
  base(part(B.skin('trSash', { top: (a) => line(a) + w, low: (a) => line(a) - w, off: (a, _y, v) => fold(a, v), nv: 12, nu: 72, rep: [10, 1] }), C.sash, { ...N, map: clothTex(), rough: 0.8 }));
  for (const [q, h, c] of [[0.3, 0.0085, C.sash2], [0, 0.013, C.coat], [-0.3, 0.0085, C.sash2]] as const)
    base(part(B.skin(`trSashS${q}`, { top: (a) => line(a) + w * 2 * q * 0.9 + h, low: (a) => line(a) + w * 2 * q * 0.9 - h, off: (a) => fold(a, 0.5 - q) + 0.0035, nv: 2, nu: 72, rep: [12, 0.3] }), c, { ...N, map: cl, rough: 0.8 }));
  // Узел и концы с кистями на левом бедре
  const kn = new THREE.Group();
  kn.add(part(lathe('trKnot', [[0, 0.046], [0.03, 0.04], [0.045, 0.018], [0.046, -0.012], [0.03, -0.034], [0, -0.04]], 16), C.sash, { rot: [Math.PI / 2, 0, 0], scale: [1, 1.15, 0.8], ...N, map: clothTex(), rough: 0.8 }));
  kn.add(part(G.torus(0.032, 0.011, PI2, 7, 18), C.coat, { pos: [0, 0, 0.012], ...N, map: cl }));
  base(seat(kn, B, -0.86, line(-0.86), 0.055));
  for (const [a, h, roll] of [[-0.8, 0.27, 0.1], [-0.98, 0.34, -0.06]] as const) {
    const g = new THREE.Group();
    g.add(part(sashEnd(h), C.sash, { ...TWO, map: clothTex(), rough: 0.8 }));
    for (const [y, c] of [[-h + 0.05, C.coat], [-h + 0.085, C.sash2], [-h + 0.02, C.sash2]] as const) g.add(part(G.box(0.078, 0.012, 0.01), c, { pos: [0, y, 0.006], ...N, map: cl }));
    for (const x of [-0.027, 0, 0.027]) {
      const t = tassel(0.05, C.gold, C.coat);
      t.position.set(x, -h, 0);
      g.add(t);
    }
    base(k.hang(g, a, line(a) - 0.02, 0.058, 0.16, roll));
  }

  // ---------------------------------------------------------------- Рукава: меховые манжеты, отворот с пуговицами
  const L = k.limb;
  for (const el of k.elbows) {
    base(part(lathe(`trCuff${L}`, [[0.056 * L, -0.2], [0.078 * L, -0.205], [0.088 * L, -0.19], [0.083 * L, -0.11], [0.072 * L, -0.085], [0.064 * L, -0.09]], 22), C.cuff, { ...TWO, map: brocadeTex(), rough: 0.55 }), el);
    base(part(G.torus(0.084 * L, 0.006, PI2, 6, 24), C.gold, { pos: [0, -0.108, 0], rot: [Math.PI / 2, 0, 0], ...GOLD }), el);
    base(part(G.cyl(0.07 * L, 0.066 * L, 0.05, 16), C.fur, { pos: [0, -0.213, 0], ...N, rough: 0.95, map: furTex() }), el);
    base(part(furBand('trCuffF', 0.06 * L, 0.066, 22), C.furLight, { pos: [0, -0.21, 0], ...N, rough: 0.95, map: furTex() }), el);
    if (fine()) for (let i = 0; i < 3; i++) base(part(G.sphere(0.0105, 8, 6), 0xffd25a, { pos: [(el === k.elbows[0] ? -1 : 1) * 0.088 * L, -0.125 - i * 0.027, 0], ...GOLD }), el);
  }

  // ---------------------------------------------------------------- На поясе: ключи, кошели, свитки
  if (fine()) {
    base(k.hang(keys(), 1.16, 0.06, 0.09, 0.2));
    base(k.hang(coinPurse(0.062, 0xb0703a), 1.52, 0.085, 0.085, 0.2));
    base(k.hang(pouch(0.13, 0.14, 0.08, 0x8a5226, 0xffd25a), 1.98, 0.09, 0.07, 0.22));
    base(k.hang(scroll(0.16, 0.022, 0xb8324a), -1.5, 0.05, 0.1, 0.22, 0.1));
    base(k.hang(tome(0.13, 0.17, 0.05, 0x7a2a1e, 0xffd25a), -1.98, 0.085, 0.085, 0.22, -0.05));
  }
  pack(k);

  // ---------------------------------------------------------------- Сапоги: мягкая кожа, загнутый носок, меховой отворот
  for (const kn2 of k.knees) {
    base(part(G.cyl(0.095 * L, 0.088 * L, 0.05, 18), C.fur, { pos: [0, -k.shin * 0.3, 0], ...N, rough: 0.95, map: furTex() }), kn2);
    base(part(furBand('trBootF', 0.086 * L, 0.07, 24), C.furLight, { pos: [0, -k.shin * 0.3, 0], ...N, rough: 0.95, map: furTex() }), kn2);
  }
}

/** Конец кушака: лоскут с мягкой складкой, верх в y = 0, свисает вниз. */
function sashEnd(h: number): THREE.BufferGeometry {
  return cached(`sashend|${h}`, () => {
    const g = new THREE.PlaneGeometry(1, 1, 8, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2;
      const t = 0.5 - p.getY(i);
      const wd = 0.022 + 0.017 * Math.min(1, t * 2.4);
      p.setXYZ(i, u * wd, -t * h, 0.008 * Math.cos(u * 4.2) * (1 - t * 0.4) + 0.01 * Math.sin(t * 5));
    }
    g.computeVertexNormals();
    return g;
  });
}

/** Цепочка из звеньев по линии на теле. */
export function links(B: Body, name: string, pts: AY[], n: number, r: number, off: number): THREE.BufferGeometry {
  return cached(`links|${name}|${n}|${r}`, () => {
    const cv = new THREE.CatmullRomCurve3(pts.map(([a, y]) => new THREE.Vector3(...B.P(a, y, off))));
    return linkChain(cv, n, r);
  });
}
/** Звенья вдоль кривой: через одно повёрнуты на четверть. */
export function linkChain(cv: THREE.Curve<THREE.Vector3>, n: number, r: number): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  const t = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const g = new THREE.TorusGeometry(r, r * 0.3, 5, 9);
    g.scale(1.5, 1, 1);
    cv.getTangentAt((i + 0.5) / n, t);
    q.setFromUnitVectors(X, t);
    if (i % 2) q.multiply(q2.setFromAxisAngle(X, Math.PI / 2));
    g.applyMatrix4(m.makeRotationFromQuaternion(q));
    const c = cv.getPointAt((i + 0.5) / n);
    g.translate(c.x, c.y, c.z);
    list.push(g);
  }
  return merge(list);
}

/** Связка ключей на кольце. */
export function keys(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.torus(0.034, 0.0055, Math.PI * 2, 6, 20), 0xc8ced4, { pos: [0, -0.034, 0], outline: false, metal: 0.9, rough: 0.3 }));
  for (const [i, [a, l, c]] of ([[-0.42, 0.12, 0xe2b54a], [-0.06, 0.145, 0xaab2ba], [0.34, 0.11, 0xc87a3a]] as const).entries()) {
    const k = new THREE.Group();
    k.add(part(G.torus(0.015, 0.0048, Math.PI * 2, 6, 14), c, { pos: [0, -0.012, 0], outline: false, metal: 0.9, rough: 0.32 }));
    k.add(part(G.cyl(0.005, 0.005, l, 7), c, { pos: [0, -0.024 - l / 2, 0], outline: false, metal: 0.9, rough: 0.32 }));
    k.add(part(plate(`trKey${i}`, [[0, 0], [0.026, 0], [0.026, 0.01], [0.016, 0.01], [0.016, 0.017], [0.026, 0.017], [0.026, 0.03], [0, 0.03]], 0.007, 0.001), c, { pos: [0.002, -0.024 - l, 0], outline: false, metal: 0.9, rough: 0.32 }));
    k.position.set(Math.sin(a) * 0.034, -0.034 - Math.cos(a) * 0.034, 0.004 * (i - 1));
    k.rotation.z = a * 0.55;
    g.add(k);
  }
  return g;
}

/** Мешочек с монетами: складки у горловины, шнур с кистью, из-под шнура — блеск золота. */
export function coinPurse(r: number, col: number, cord = C.gold): THREE.Group {
  const g = new THREE.Group();
  g.add(part(sackGeo(r), col, { pos: [0, -r * 1.5, 0], outline: false, map: leatherTex(), rough: 0.7 }));
  g.add(part(G.torus(r * 0.42, r * 0.09, Math.PI * 2, 6, 16), cord, { pos: [0, -r * 0.44, 0], rot: [Math.PI / 2, 0, 0], ...GOLD }));
  if (fine()) {
    const t = tassel(r * 0.7, cord, C.coat);
    t.position.set(r * 0.3, -r * 0.5, r * 0.42);
    g.add(t);
  }
  return g;
}
/** Туго набитый мешок вокруг нуля: низ отвис, у горла — сборки, над шнуром — раструб. */
export function sackGeo(r: number): THREE.BufferGeometry {
  return cached(`sack|${r}`, () => {
    const g = new THREE.LatheGeometry(
      ([[0, -1], [0.45, -0.96], [0.82, -0.72], [1, -0.3], [0.97, 0.08], [0.78, 0.48], [0.5, 0.82], [0.38, 1.02], [0.42, 1.16], [0.6, 1.36], [0.52, 1.37], [0.3, 1.14]] as const).map(([x, y]) => new THREE.Vector2(x * r, y * r)),
      fine() ? 30 : 16,
    );
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i) / r, p.getZ(i)];
      const a = Math.atan2(x, z);
      const neck = Math.max(0, Math.min(1, (y - 0.05) / 0.8));
      const lump = (1 - neck) * 0.05 * (Math.sin(a * 5 + y * 7) * Math.sin(y * 9 + 1) + 0.6 * Math.sin(a * 9 - y * 5));
      const k = 1 + neck * 0.13 * Math.cos(a * 9) + lump;
      p.setXYZ(i, x * k, p.getY(i), z * k);
    }
    g.computeVertexNormals();
    return g;
  });
}

/** Товар за спиной: свёрнутый ковёр на ремнях, под ним фонарь. */
function pack(k: TraderKit) {
  const { B, base } = k;
  const R = 0.088, W = 0.62;
  const y = 0.33;
  const z = -(B.S(Math.PI, y) + R + 0.03);
  const g = new THREE.Group();
  g.add(part(carpetRoll(R, W), 0xffffff, { ...N, map: rugTex(), rough: 0.95 }));
  for (const s of [-1, 1]) {
    g.add(part(spiralEnd(R), 0x9a2f3a, { pos: [s * W * 0.5, 0, 0], rot: [0, (s * Math.PI) / 2, 0], ...N, map: clothTex(), rough: 0.95 }));
    // Ремни вокруг свёртка
    g.add(part(G.torus(R + 0.006, 0.011, Math.PI * 2, 6, 26), 0x5a3420, { pos: [s * 0.17, 0, 0], rot: [0, Math.PI / 2, 0], scale: [1, 1, 2], ...N, map: leatherTex() }));
    const b = buckle(0.05, 0.05, C.gold, GOLD);
    b.position.set(s * 0.17, 0.03, -(R + 0.014));
    b.rotation.set(0.32, Math.PI, 0);
    g.add(b);
  }
  if (fine()) g.add(part(fringe(R, W), 0xf0e0bc, { ...N, rough: 0.95 }));
  g.position.set(0, y, z);
  g.rotation.z = -0.1;
  base(g);
  // Лямки через плечи
  for (const s of [-1, 1])
    base(part(B.strap(`trPack${s}`, [[Math.PI * s - s * 0.55, 0.3], [Math.PI * s - s * 1.05, 0.33], [s * 1.5, 0.37], [s * 1.18, 0.43], [s * 0.98, 0.53], [s * 0.9, 0.66], [s * 1.5, 0.745], [Math.PI * s - s * 0.72, 0.69], [Math.PI * s - s * 0.5, 0.5], [Math.PI * s - s * 0.42, 0.36]], 0.042, () => 0.038, 44, [0.5, 14]), 0x6a3c22, { ...N, map: leatherTex() }));
  if (fine()) {
    const l = lantern();
    l.position.set(-0.2, y - 0.1, z - 0.02);
    base(l);
  }
}

/** Ковёр, свёрнутый рулоном, вдоль x: с рисунком, чуть примятый ремнями, с язычком края. */
function carpetRoll(R: number, W: number): THREE.BufferGeometry {
  return cached(`carpet|${R}|${W}`, () => {
    const nu = fine() ? 30 : 16, nv = fine() ? 18 : 8;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= nv; i++)
      for (let j = 0; j <= nu; j++) {
        const x = (i / nv - 0.5) * W;
        const a = (j / nu) * Math.PI * 2.16;
        const pinch = 0.012 * (Math.exp(-(((Math.abs(x) - 0.17) / 0.03) ** 2)));
        const r = R * (1 + 0.1 * (j / nu)) - pinch + 0.003 * Math.sin(x * 40 + a * 3);
        pos.push(x, Math.sin(a) * r, Math.cos(a) * r);
        uv.push(0.06 + 0.88 * (i / nv), (j / nu) * 0.9 + 0.05);
      }
    for (let i = 0; i < nv; i++)
      for (let j = 0; j < nu; j++) {
        const a = i * (nu + 1) + j, b = a + nu + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // Наружу
    if (new THREE.Vector3().fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, 0).z < 0) {
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      g.setIndex(idx);
      g.computeVertexNormals();
    }
    return g;
  });
}
/** Торец рулона: видна спираль слоёв. Лицом к +z. */
function spiralEnd(R: number): THREE.BufferGeometry {
  return cached(`spiral|${R}`, () => {
    const list: THREE.BufferGeometry[] = [new THREE.CircleGeometry(R * 0.99, 24)];
    const pts = Array.from({ length: fine() ? 60 : 24 }, (_, i, l = fine() ? 59 : 23) => { const q = i / l; const a = q * Math.PI * 2 * 4.2; const r = R * (0.12 + 0.86 * q); return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.002); });
    list.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), fine() ? 110 : 40, R * 0.05, 4));
    return merge(list);
  });
}
/** Свободный край ковра с бахромой: лежит вдоль рулона снизу. */
function fringe(R: number, W: number): THREE.BufferGeometry {
  return cached(`fringe|${R}|${W}`, () => {
    const list: THREE.BufferGeometry[] = [];
    const n = finest() ? 46 : 30;
    const a = 3.95, r = R * 1.09;
    const e = new THREE.BoxGeometry(W * 0.985, 0.012, 0.007, 12, 1, 1);
    e.rotateX(-0.75);
    e.translate(0, Math.sin(a) * r, Math.cos(a) * r);
    list.push(e);
    for (let i = 0; i < n; i++) {
      const L = 0.05 + 0.014 * hash(i);
      const g = new THREE.CylinderGeometry(0.0052, 0.0034, L, 4);
      g.translate(0, -L / 2, 0);
      g.rotateZ(0.22 * (hash(i + 9) - 0.5));
      g.rotateX(-0.25 - 0.2 * hash(i + 31));
      g.translate(((i + 0.5) / n - 0.5) * W * 0.97, Math.sin(a) * r, Math.cos(a) * r);
      list.push(g);
    }
    return merge(list);
  });
}
/** Походный фонарь: медный каркас, стекло с огоньком. */
function lantern(): THREE.Group {
  const g = new THREE.Group();
  const M = { outline: false as const, metal: 0.8, rough: 0.35 };
  g.add(part(G.torus(0.028, 0.004, Math.PI * 2, 5, 14), 0xb07a3a, { pos: [0, -0.02, 0], ...M }));
  g.add(part(lathe('trLanTop', [[0, 0], [0.012, -0.004], [0.046, -0.034], [0.05, -0.042], [0.036, -0.044]], 12), 0xb07a3a, { pos: [0, -0.046, 0], ...M }));
  g.add(part(G.cyl(0.03, 0.03, 0.062, 10), 0xffc860, { pos: [0, -0.12, 0], outline: false, emissive: 0xff9a2a, emissiveIntensity: 0.9, rough: 0.2 }));
  for (let i = 0; i < 4; i++) g.add(part(G.cyl(0.0042, 0.0042, 0.07, 5), 0xb07a3a, { pos: [Math.cos((i / 4) * 6.283) * 0.036, -0.12, Math.sin((i / 4) * 6.283) * 0.036], ...M }));
  g.add(part(G.cyl(0.044, 0.05, 0.016, 12), 0xb07a3a, { pos: [0, -0.16, 0], ...M }));
  return g;
}

// ============================================================ Шапка

/**
 * Своя шапка: мягкий бархатный верх набок, соболий околыш, брошь-монета и фазанье перо. flap — кость для качающегося:
 * перо пружинит от шага.
 */
export function traderHat(H: THREE.Group, sway: (at: THREE.Object3D, pivot: V3, parts: THREE.Object3D[]) => void) {
  const g = new THREE.Group();
  const velvet = { ...N, map: clothTex(), rough: 0.88 };
  g.add(part(hatTop(), C.coat, velvet));
  // Околыш: плотная основа; сам мех растёт вместе с волосами (hatFur)
  g.add(part(lathe('trHatBand', [[0.39, -0.075], [0.44, -0.074], [0.474, -0.02], [0.46, 0.05], [0.42, 0.066]], 36), SABLE_IN, { scale: [1, 1, 1.1], ...N, rough: 0.95, map: furTex() }));
  // Кнопка на макушке и золотые шнуры по швам
  if (fine()) {
    g.add(part(G.sphere(0.03, 12, 9), C.gold, { pos: [-0.075, 0.262, -0.045], ...GOLD }));
    for (let i = 0; i < 6; i++) g.add(part(hatSeam(i), C.gold, { ...N, metal: 0.55, rough: 0.45 }));
  }
  // Брошь: монета в оправе, под ней — рубин
  const b = new THREE.Group();
  b.add(part(rivetRing(0.071, 14, 0.008), 0xfff0c0, { rot: [Math.PI / 2, 0, 0], ...GOLD }));
  b.add(coin(0.066, 0xffca40));
  b.add(part(G.sphere(0.02, 12, 9), 0xe0283e, { pos: [0, -0.088, 0.004], scale: [1, 1.35, 0.8], outline: false, rough: 0.12, metal: 0.1 }));
  b.position.set(0.25, 0.07, 0.475);
  b.rotation.set(-0.12, 0.46, 0);
  g.add(b);
  // Короткие перья у броши; большое страусовое растёт вместе с волосами (hair.ts, plume)
  const F = new THREE.Group();
  for (const [c, l, w, rz, rx, curl] of [[0xf3e8cf, 0.26, 0.042, -0.62, -0.5, 0.35], [0xe0a83a, 0.22, 0.036, -0.95, -0.42, 0.3]] as const) {
    const q = new THREE.Group();
    q.add(part(featherGeo(l, w, curl, 0), c, { ...TWO, rough: 0.75 }));
    q.rotation.set(rx, 0.5, rz, 'YXZ');
    F.add(q);
  }
  F.position.set(0.285, 0.08, 0.42);
  g.add(F);
  g.position.set(...HAT_AT);
  g.rotation.set(...HAT_ROT);
  H.add(g);
  sway(g, [0.285, 0.08, 0.42], [F]);
}

const HAT_AT: V3 = [0, 0.245, -0.035];
const HAT_ROT: V3 = [-0.13, 0, -0.06];
/** Соболий околыш шапки в осях головы: эти волоски идут в одну форму с причёской. */
export function hatFur(): FurLine[] {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...HAT_AT), new THREE.Quaternion().setFromEuler(new THREE.Euler(...HAT_ROT)), new THREE.Vector3(1, 1, 1));
  const ring = (y: number, R: number) => new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return new THREE.Vector3(Math.sin(a) * R, y, Math.cos(a) * R * 1.1).applyMatrix4(m); }), true);
  return [[-0.036, 0.438, 0.9], [-0.008, 0.434, 0.1], [0.034, 0.43, -0.3]].map(([y, R, turn]) => {
    const curve = ring(y, R);
    return { curve, out: (q: number) => { const p = curve.getPointAt(q); return new THREE.Vector3(p.x - HAT_AT[0], 0, p.z - HAT_AT[2]); }, r: 0.048, n: 190, span: 1.3, turn, len: 1.3 };
  });
}

/** Бархатный верх: шесть клиньев, сборки у околыша, завален набок и назад. */
function hatTop(): THREE.BufferGeometry {
  return cached('trHatTop', () => {
    const nu = fine() ? 60 : 28, nv = fine() ? 16 : 8;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const [x, y, z] = hatAt((i / nu) * Math.PI * 2, j / nv);
        pos.push(x, y, z);
        uv.push((i / nu) * 6, (j / nv) * 2);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}
/** Точка верха шапки: a — вокруг, t — от околыша (0) к макушке (1). */
function hatAt(a: number, t: number, lift = 0): V3 {
  // Мешок раздувается над околышем и собирается к кнопке
  const r = 0.44 * (t < 0.3 ? 1 + 0.2 * Math.sin((t / 0.3) * Math.PI * 0.5) : 1.2 * Math.cos(((t - 0.3) / 0.7) * Math.PI * 0.5) ** 0.8) + lift;
  const y = 0.03 + 0.26 * Math.sin(Math.min(1, t * 1.06) * Math.PI * 0.5) ** 1.15 - 0.03 * Math.max(0, t - 0.8) * 5 + lift * t;
  const seam = -0.02 * Math.exp(-((Math.sin(a * 3) / 0.22) ** 2)) * Math.sin(Math.min(1, t * 1.2) * Math.PI);
  const gather = 0.012 * Math.cos(a * 22) * Math.exp(-((t / 0.16) ** 2));
  const R = Math.max(0, r + (seam + gather) * (t < 0.97 ? 1 : 0));
  const sag = Math.sin(a + 1.9) * 0.05 * t * (1 - t) * 2;
  return [Math.sin(a) * R - 0.085 * t * t, y + sag, Math.cos(a) * R * 1.08 - 0.05 * t * t];
}
function hatSeam(i: number): THREE.BufferGeometry {
  return cached(`trHatSeam${i}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 10 }, (_, j) => new THREE.Vector3(...hatAt((i / 6) * Math.PI * 2, 0.08 + (j / 9) * 0.88, 0.003)))), 22, 0.0052, 5));
}

// Заготовки, нужные и оружию, и облику путей
export { bead, flask, rope, tassel, block, tube, engraveTex, metalTex, woodTex };
