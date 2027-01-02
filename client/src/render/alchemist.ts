import * as THREE from 'three';
import { smoothNormals, torsoShape } from './anatomy';
import { flask, pouch, softBox, tome } from './attire';
import { armhole, mul, ringLine, type Body, type V3 } from './bodywork';
import { buckle, seat } from './classArmor';
import { DETAIL } from './detail';
import { fine, finest } from './details';
import { block, lathe, tube } from './forge';
import { crumpled } from './garments';
import { memo } from './pace';
import { HEADS } from './realhead';
import { braidTex, clothTex, damaskTex, grainTex, leatherTex, metalTex } from './textures';
import { G, part } from './toon';
import { merge } from './trader';

const N = { outline: false as const };
const TWO = { outline: false as const, side: THREE.DoubleSide };
const PI = Math.PI;
const PI2 = Math.PI * 2;
const BRASS = { metal: 0.86, rough: 0.3, outline: false as const };
const COPPER = { metal: 0.82, rough: 0.34, outline: false as const };

const cache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => memo(cache, `${DETAIL.level}|${key}`, make);
const gs = (x: number, s: number) => Math.exp(-((x / s) ** 2));
const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface AlchKit {
  B: Body;
  arms: [THREE.Group, THREE.Group];
  elbows: [THREE.Group, THREE.Group];
  knees: [THREE.Group, THREE.Group];
  limb: number;
  shin: number;
  upper: number;
  fore: number;
  /** Деталь образа (прячется под доспехом из лавки): по умолчанию — на торс. */
  base<O extends THREE.Object3D>(o: O, to?: THREE.Object3D): O;
  /** Мягкий подол: ляжет на ноги. */
  cloth<O extends THREE.Object3D>(o: O): O;
  hang(o: THREE.Object3D, a: number, y: number, off: number, tilt?: number, roll?: number): THREE.Object3D;
  /** Деталь у шеи: под шлемом из лавки прячется. */
  neck(o: THREE.Object3D): void;
}

// ============================================================ Тело

/** Женский торс: талия и плечи уже, под одеждой — мягкая округлость груди. Доспехи из лавки ложатся по нему же. */
export function alchTorso(): THREE.BufferGeometry {
  return cached('alTorso', () => {
    const g = torsoShape(1, 1.1, 0, 0.6).clone();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const waist = gs(y - 0.235, 0.13);
      const x = p.getX(i) * (1 - 0.14 * waist + 0.05 * gs(y + 0.02, 0.1)) * (1 - 0.1 * sm(0.42, 0.6, y));
      let z = p.getZ(i) * (1 - 0.084 * waist);
      if (z > 0) {
        const ax = Math.abs(x);
        z += 0.036 * gs(ax - 0.1, 0.078) * gs(y - 0.45, y > 0.45 ? 0.1 : 0.062) + 0.0126 * gs(ax, 0.07) * gs(y - 0.46, 0.08);
      }
      p.setXYZ(i, x, y, z);
    }
    smoothNormals(g);
    return g;
  });
}

// ============================================================ Общие заготовки

/** Жидкость эликсира: светится изнутри. */
const brew = (geo: THREE.BufferGeometry, col: number, o: Parameters<typeof part>[2] = {}, k = 0.55) => part(geo, mul(col, 0.62), { emissive: col, emissiveIntensity: k * 0.5, rough: 0.12, metal: 0.05, ...N, ...o });
/** Лямки ноши: от спины через плечи под мышки. */
function straps(k: AlchKit, name: string, col: number, w = 0.042, y0 = 0.3, metal = 0xc8a24a) {
  const { B, base } = k;
  for (const s of [-1, 1]) {
    const back = PI * s;
    base(part(B.strap(`${name}${s}`, [[back - s * 0.55, y0], [back - s * 1.05, y0 + 0.03], [s * 1.5, 0.36], [s * 1.18, 0.42], [s * 0.95, 0.52], [s * 0.86, 0.66], [s * 1.45, 0.748], [back - s * 0.72, 0.69], [back - s * 0.5, 0.5], [back - s * 0.42, 0.36]], w, () => 0.03, 44, [0.5, 14]), col, { ...N, map: leatherTex(), rough: 0.6 }));
    if (fine()) base(seat(buckle(0.05, 0.044, metal, BRASS), B, s * 0.89, 0.58, 0.036, s * 0.14));
  }
}

/** Присборенный рукав-фонарик у плеча. */
function puff(k: AlchKit, name: string, col: number, r: number, h: number, cuff: number) {
  for (const [i, arm] of k.arms.entries()) {
    const g = lathe(`alPuff|${name}`, [[0.062, -h], [0.085, -h - 0.004], [r * 0.9, -h * 0.72], [r, -h * 0.4], [r * 0.9, -0.01], [r * 0.62, 0.03], [0.04, 0.045]], 28);
    k.base(part(crumpled(`alPuff|${name}|${i}`, g, 0.012, [9, 5, 9 + i]), col, { ...N, map: clothTex(), rough: 0.95 }), arm);
    k.base(part(G.torus(0.074, 0.011, PI2, 6, 20), cuff, { pos: [0, -h - 0.002, 0], rot: [PI / 2, 0, 0], ...N, map: braidTex() }), arm);
  }
}

/** Бант: две петли, узел и два конца. */
function bow(w: number, len: number, col: number): THREE.Group {
  const g = new THREE.Group();
  const O = { ...TWO, map: clothTex(), rough: 0.9 };
  for (const s of [-1, 1]) {
    g.add(part(tube(`alBow${s}|${w}`, [[0, 0, 0.004], [s * w * 0.55, w * 0.34, 0.014], [s * w, w * 0.12, 0.016], [s * w * 0.9, -w * 0.2, 0.01], [s * w * 0.4, -w * 0.12, 0.008], [0, 0, 0.006]], w * 0.16, w * 0.13, 8, 22, 0.45), col, O));
    g.add(part(tube(`alBowT${s}|${w}|${len}`, [[0, -0.004, 0.006], [s * w * 0.3, -len * 0.42, 0.016], [s * w * 0.42, -len, 0.008]], w * 0.12, w * 0.19, 8, 14, 0.25), mul(col, 0.92), O));
  }
  g.add(part(softBox(w * 0.36, w * 0.36, w * 0.28, 0.7, 0), mul(col, 0.9), { ...N, map: clothTex() }));
  return g;
}
// ============================================================ Образ

/** Алхимик-перегонщица: жилет, кожаный фартук со склянками, краги, за спиной — медный перегонный куб. */
export function buildAlchemist(k: AlchKit) {
  const { B, base, cloth } = k;
  const AP = 0x87552f, VEST = 0x2d5a5c, SHIRT = 0xe7dcc4, GL = 0x6a4024;
  const LT = { map: grainTex(), rough: 0.55 };
  // Жилет под фартуком
  const vt = (a: number) => 0.7 - 0.2 * gs(a, 0.34);
  base(part(B.skin('alvest', { top: vt, low: 0.05, off: (_a, y) => 0.012 + 0.014 * sm(0.58, 0.68, y), nu: 72, nv: 14, rep: [8, 4] }), VEST, { ...N, map: damaskTex(), rough: 0.75 }));
  for (const s of [-1, 1]) base(part(B.pipe(`alarm${s}`, armhole(s), 0.0075, 0.014, 32), 0x1d3e40, N));
  base(part(B.pipe('alvestE', ringLine(vt), 0.0075, 0.015, 90), 0xc8a24a, { ...N, map: braidTex() }));
  puff(k, 'al', SHIRT, 0.122, 0.155, VEST);
  // Шейный платок
  const ck = part(crumpled('alsc', lathe('alsc0', [[0.13, 0.7], [0.215, 0.705], [0.226, 0.735], [0.2, 0.765], [0.16, 0.795], [0.138, 0.8], [0.125, 0.79]], 32), 0.011, [9, 14, 9]), 0xb8432e, { ...N, map: clothTex(), rough: 0.95 });
  base(ck);
  k.neck(ck);
  const kn = bow(0.085, 0.15, 0xa83a28);
  kn.position.set(0.0, 0.722, 0.235);
  kn.rotation.x = -0.12;
  base(kn);
  k.neck(kn);
  // Кожаный фартук: нагрудник и длинный подол с разрезом, карманы, заклёпки, пятна
  const bt = (a: number) => 0.56 - 0.12 * sm(0.34, 0.75, Math.abs(a));
  base(part(B.skin('albib', { top: bt, low: 0.12, a0: -0.82, a1: 0.82, off: 0.027, nu: 26, nv: 12, rep: [2, 2] }), AP, { ...TWO, ...LT }));
  base(part(B.pipe('albibE', [[-0.82, 0.13], [-0.82, 0.44], [-0.6, 0.49], [-0.34, 0.557], [0, 0.56], [0.34, 0.557], [0.6, 0.49], [0.82, 0.44], [0.82, 0.13]], 0.0075, 0.03, 60), mul(AP, 0.62), N));
  const ap = { y0: 0.14, y1: -0.6, flare: 0.085, off: 0.036, folds: 5, amp: 0.02 };
  for (const s of [-1, 1]) {
    const tl = { a0: s < 0 ? -PI - 0.05 : 1.0, a1: s < 0 ? -1.0 : PI + 0.05, y0: 0.11, y1: -0.19, flare: 0.095, off: 0.012, folds: 6, amp: 0.014 };
    base(cloth(part(B.tail(`alvt${s}`, { ...tl, rep: [4, 2] }), VEST, { ...TWO, map: damaskTex(), rough: 0.75 })));
    base(cloth(part(B.tail(`alvtE${s}`, { ...tl, off: 0.021, v0: 0.93, v1: 1, nv: 1, rep: [10, 1] }), 0xc8a24a, { ...TWO, map: braidTex() })));
  }
  for (const s of [-1, 1]) {
    const [a0, a1] = s < 0 ? [-1.3, 0.02] : [-0.02, 1.3];
    base(cloth(part(B.tail(`alap${s}`, { ...ap, a0, a1, rep: [2, 3] }), AP, { ...TWO, ...LT })));
    base(cloth(part(B.tail(`alapE${s}`, { ...ap, off: 0.04, a0, a1, v0: 0.93, v1: 1, nv: 2, rep: [6, 1] }), mul(AP, 0.62), { ...TWO, map: leatherTex(), rough: 0.6 })));
  }
  // Ремень поверх фартука, сзади — по жилету
  const beltOff = (a: number) => 0.046 - 0.024 * sm(1.25, 1.75, Math.abs(a));
  base(part(B.skin('albelt', { top: 0.166, low: 0.078, off: (a, _y, v) => beltOff(a) + 0.006 * Math.sin(v * PI), nu: 72, nv: 5, rep: [6, 0.6] }), 0x5a3822, { ...N, map: leatherTex(), rough: 0.6 }));
  for (const y of [0.164, 0.08]) base(part(tube(`albeltE${y}`, Array.from({ length: 61 }, (_, i): V3 => { const a = (i / 60) * PI2 - PI, r = B.S(a, y) + beltOff(a) + 0.003; return [Math.sin(a) * r, y, Math.cos(a) * r]; }), 0.0055, 0.0055, 5, 90), 0x3c2414, N));
  base(seat(buckle(0.105, 0.1, 0xd6a848, BRASS), B, 0, 0.122, 0.056));
  // Карманы нагрудника: мензурки и щипцы
  base(part(B.skin('alpk', { top: 0.345, low: 0.23, a0: -0.5, a1: 0.5, off: (a) => 0.034 + 0.016 * Math.abs(Math.cos(a * 6.3)), nu: 30, nv: 5, rep: [1.5, 0.6] }), mul(AP, 0.86), { ...TWO, ...LT }));
  base(part(B.pipe('alpkE', ringLine(() => 0.345, 20, -0.5, 0.5), 0.006, 0.045, 24), mul(AP, 0.6), N));
  for (const [i, [a, c, kind]] of ([[-0.37, 0x54e0c8, 'tall'], [-0.12, 0xffb03a, 'tall'], [0.13, 0xff6a5a, 'tall']] as [number, number, 'tall'][]).entries()) {
    const f = flask(1.15, c, kind);
    seat(f, B, a, 0.415 + 0.012 * (i % 2), 0.052);
    base(f);
  }
  const sp = part(merge([tube('alspoon', [[0, -0.12, 0], [0, 0, 0], [0.004, 0.09, 0.004]], 0.0055, 0.005, 6, 12), lathe('alspoonB', [[0, 0.088], [0.016, 0.094], [0.021, 0.112], [0.014, 0.13], [0, 0.134]], 10)]), 0xc2c8cc, { ...BRASS });
  seat(sp, B, 0.37, 0.345, 0.055);
  base(sp);
  if (fine()) base(part(B.studs('alst', [[-0.74, 0.43], [0.74, 0.43], [-0.3, 0.53], [0.3, 0.53], [-0.56, 0.235], [0.56, 0.235], [0, 0.235]], 0.0115, 0.034), 0xd0a24a, BRASS));
  // Закатанные рукава и толстые рукавицы до локтя
  for (const [i, el] of k.elbows.entries()) {
    base(part(crumpled(`alroll${i}`, lathe('alroll', [[0.06, -0.075], [0.086, -0.07], [0.094, -0.03], [0.092, 0.02], [0.08, 0.05], [0.06, 0.055]], 24), 0.008, [10, 16, 10]), SHIRT, { ...N, map: clothTex(), rough: 0.95 }), el);
    base(part(crumpled(`alglove${i}`, lathe('alglove', [[0.05, -k.fore - 0.03], [0.056, -k.fore + 0.02], [0.062, -k.fore + 0.07], [0.078, -k.fore + 0.14], [0.092, -k.fore + 0.165], [0.086, -k.fore + 0.168]], 26), 0.005, [8, 22, 8]), GL, { ...TWO, ...LT }), el);
    base(part(G.torus(0.0895, 0.0085, PI2, 6, 24), 0xa9743e, { pos: [0, -k.fore + 0.163, 0], rot: [PI / 2, 0, 0], ...N }), el);
    base(part(G.torus(0.059, 0.008, PI2, 6, 20), 0x3a2414, { pos: [0, -k.fore + 0.035, 0], rot: [PI / 2, 0, 0], ...N, map: leatherTex() }), el);
  }
  base(k.hang(pouch(0.13, 0.14, 0.08, 0x5a3822), 1.5, 0.12, 0.06, 0.16));
  base(k.hang(tome(0.13, 0.165, 0.05, 0x23474a, 0xffc860), -1.55, 0.11, 0.08, 0.16, 0.06));
  still(B, (o) => base(o));
  straps(k, 'alstr', 0x4f3018);
}

/** Перегонный куб за спиной: медный котёл со шлемом, лебединая шея и змеевик в стеклянный приёмник. Остаётся и поверх доспеха — в цветах его стали. */
export function still(B: Body, base: (o: THREE.Object3D) => void, pal: { body?: number; trim?: number; brew?: number; lift?: number; k?: number } = {}) {
  const { body: CU = 0xc06f3c, trim: BR = 0xd6a848, brew: EL = 0x45e6c4, lift = 0, k = 1 } = pal;
  const CUD = mul(CU, 0.78);
  const M = { ...COPPER, map: metalTex() };
  const g = new THREE.Group();
  g.add(part(lathe('alpot', [[0, -0.235], [0.1, -0.232], [0.158, -0.205], [0.188, -0.14], [0.196, -0.05], [0.184, 0.04], [0.15, 0.115], [0.112, 0.16], [0.1, 0.185]], 34), CU, { ...M, scale: [1, 1, 0.86] }));
  for (const [r, y, t] of [[0.198, -0.05, 0.011], [0.17, 0.083, 0.009], [0.167, -0.19, 0.01]] as const) g.add(part(G.torus(r, t, PI2, 7, 34), BR, { pos: [0, y, 0], rot: [PI / 2, 0, 0], scale: [1, 0.86, 1], ...BRASS }));
  g.add(part(lathe('alneck', [[0.1, 0.17], [0.124, 0.176], [0.124, 0.2], [0.1, 0.206]], 26), BR, { ...BRASS, scale: [1, 1, 0.9] }));
  g.add(part(lathe('aldome', [[0.088, 0.2], [0.128, 0.235], [0.142, 0.285], [0.126, 0.335], [0.082, 0.372], [0.046, 0.395], [0.034, 0.42]], 30), CU, { ...M, scale: [1, 1, 0.92] }));
  // Заклёпки по поясу
  if (fine()) for (let i = 0; i < 14; i++) { const a = (i / 14) * PI2; g.add(part(G.sphere(0.0085, 6, 4), 0xe8c878, { pos: [Math.sin(a) * 0.207, -0.05, Math.cos(a) * 0.178], ...BRASS })); }
  // Лебединая шея: вверх, дугой вправо и вниз, в змеевик
  const neck: V3[] = [[0, 0.41, 0], [0.005, 0.5, 0], [0.06, 0.575, -0.005], [0.145, 0.57, -0.01], [0.215, 0.49, -0.01], [0.24, 0.36, -0.005], [0.235, 0.25, 0]];
  g.add(part(tube('alswan', neck, 0.034, 0.018, 12, 46), CU, M));
  const coil: V3[] = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * PI2 * 4 + PI / 2; coil.push([0.235 + Math.cos(a) * 0.046, 0.25 - t * 0.27, Math.sin(a) * 0.046 - 0.046]); }
  g.add(part(tube('alcoil', coil, 0.0125, 0.0115, 8, finest() ? 120 : 70), CUD, M));
  // Приёмник: стеклянная колба с готовым эликсиром
  const jar = new THREE.Group();
  jar.add(brew(G.sphere(0.082, finest() ? 24 : 16, 12), EL, { pos: [0, -0.1, 0] }, 0.6));
  jar.add(part(lathe('aljar', [[0.03, -0.03], [0.026, -0.01], [0.026, 0.03], [0.036, 0.038], [0.03, 0.044]], 16), 0xd4f0f4, { ...TWO, rough: 0.1, metal: 0.2 }));
  jar.add(part(G.torus(0.03, 0.006, PI2, 6, 18), BR, { pos: [0, -0.022, 0], rot: [PI / 2, 0, 0], ...BRASS }));
  jar.position.set(0.235, 0.0, -0.046);
  g.add(jar);
  // Мерное стекло с уровнем, манометр, краник
  g.add(brew(G.cyl(0.0105, 0.0105, 0.17, 8), EL, { pos: [-0.09, -0.06, -0.158] }, 0.8));
  for (const y of [0.035, -0.155]) g.add(part(G.cyl(0.018, 0.018, 0.022, 10), BR, { pos: [-0.09, y, -0.157], ...BRASS }));
  const gauge = new THREE.Group();
  gauge.add(part(lathe('algz', [[0, 0], [0.046, 0.002], [0.05, 0.014], [0.044, 0.02]], 22), BR, { rot: [PI / 2, 0, 0], ...BRASS }));
  gauge.add(part(G.cyl(0.04, 0.04, 0.004, 20), 0xf4ecd6, { pos: [0, 0, 0.017], rot: [PI / 2, 0, 0], ...N, rough: 0.4 }));
  gauge.add(part(G.box(0.005, 0.034, 0.004), 0xb02a20, { pos: [0.008, 0.01, 0.021], rot: [0, 0, -0.7], ...N }));
  gauge.position.set(0.055, 0.02, -0.168);
  gauge.rotation.set(0.16, PI - 0.28, 0, 'YXZ');
  g.add(gauge);
  g.add(part(G.cyl(0.011, 0.011, 0.05, 8), BR, { pos: [0, -0.175, -0.17], rot: [PI / 2, 0, 0], ...BRASS }));
  g.add(part(block(0.05, 0.012, 0.012, 0.004), BR, { pos: [0, -0.15, -0.185], ...BRASS }));
  // Топка: угли светятся сквозь решётку
  g.add(part(lathe('alfire', [[0.07, -0.285], [0.112, -0.28], [0.125, -0.245], [0.13, -0.22], [0.11, -0.215]], 26), 0x3a3634, { ...TWO, metal: 0.7, rough: 0.5, scale: [1, 1, 0.88] }));
  for (let i = 0; i < 5; i++) { const a = PI + (i - 2) * 0.34; g.add(part(G.box(0.022, 0.03, 0.01), 0xff8a2a, { pos: [Math.sin(a) * 0.121, -0.248, Math.cos(a) * 0.107], rot: [0, a, 0], emissive: 0xff6a1a, emissiveIntensity: 1, ...N })); }
  g.scale.setScalar(k);
  const back = B.S(PI, 0.4) + lift;
  g.position.set(-0.03, 0.4, -(back + 0.19 * k));
  base(g);
  // Хомуты к лямкам
  for (const s of [-1, 1]) base(part(tube(`alhold${s}|${k}|${lift}`, [[s * 0.1, 0.55, -B.S(PI - 0.4, 0.55) - lift + 0.02], [s * 0.14 * k, 0.5, -(back + 0.1 * k)], [s * 0.15 * k, 0.44, -(back + 0.14 * k)]], 0.012, 0.012, 6, 12), 0x5a5f66, { metal: 0.8, rough: 0.4, ...N }));
}

/** Лента точно по голове: y(phi) — высота середины, lift — слой волос под ней (на лбу тоньше), h — ширина, t — толщина. */
function bandOn(name: string, y: (a: number) => number, lift: (a: number) => number, h: number, t: number): THREE.BufferGeometry {
  const head = HEADS.alchemist;
  return cached(`alBand|${name}|${head?.id ?? 0}`, () => {
    const n = fine() ? 64 : 32;
    const sec = [[-t, -h * 0.5], [t * 0.5, -h * 0.5], [t, -h * 0.34], [t * 1.12, 0], [t, h * 0.34], [t * 0.5, h * 0.5], [-t, h * 0.5]];
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const q = new THREE.Vector3();
    const R = Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * PI2 - PI; head ? head.point(a, y(a), q) : q.set(Math.sin(a) * 0.36, y(a), Math.cos(a) * 0.42); return Math.hypot(q.x, q.z) + lift(a); });
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * PI2 - PI;
      const r = (R[(i + n - 1) % n] + R[i % n] * 2 + R[(i + 1) % n]) / 4;
      for (const [j, [o, dy]] of sec.entries()) {
        pos.push(Math.sin(a) * (r + o - dy * 0.18), y(a) + dy, Math.cos(a) * (r + o - dy * 0.18));
        uv.push((i / n) * 16, j / (sec.length - 1));
      }
      if (i) for (let j = 0; j < sec.length - 1; j++) { const m = sec.length, b = i * m + j, c = b - m; idx.push(c, b, c + 1, c + 1, b, b + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    smoothNormals(g);
    return g;
  });
}
const skullAt = (a: number, y: number, off: number): V3 => {
  const q = new THREE.Vector3();
  const head = HEADS.alchemist;
  head ? head.point(a, y, q) : q.set(Math.sin(a) * 0.36, y, Math.cos(a) * 0.42);
  const r = Math.hypot(q.x, q.z) + off;
  return [Math.sin(a) * r, y, Math.cos(a) * r];
};

// ============================================================ Сборка

/** Свой головной убор (под шлемом из лавки прячется): очки на лбу — латунные оправы, зелёные стёкла, кожаный ремень. */
export function alchemistHead(H: THREE.Group) {
  const g = new THREE.Group();
  const LT = 0x4a2e1a, BR = 0xd6a848;
  const y = (a: number) => 0.16 + 0.145 * Math.cos(a);
  H.add(part(bandOn('2', y, (a) => 0.008 + 0.03 * sm(0.5, 1.1, Math.abs(a)) + 0.03 * sm(1.6, 2.5, Math.abs(a)), 0.055, 0.011), LT, { ...N, map: leatherTex(), rough: 0.6 }));
  for (const s of [-1, 1]) {
    const e = new THREE.Group();
    e.add(part(lathe('algog', [[0.07, -0.03], [0.1, -0.024], [0.11, 0.0], [0.11, 0.045], [0.098, 0.058], [0.084, 0.058], [0.08, 0.04]], 26), BR, { rot: [PI / 2, 0, 0], ...TWO, ...BRASS }));
    e.add(part(lathe('allens', [[0, 0.05], [0.05, 0.046], [0.083, 0.034]], 22), 0x3fc8b0, { rot: [PI / 2, 0, 0], emissive: 0x1a8a7a, emissiveIntensity: 0.5, rough: 0.05, metal: 0.3, ...N }));
    e.add(part(G.torus(0.104, 0.008, PI2, 6, 26), mul(BR, 0.72), { pos: [0, 0, 0.018], ...BRASS }));
    if (fine()) for (let i = 0; i < 4; i++) e.add(part(G.sphere(0.0095, 7, 5), 0xf0d48a, { pos: [Math.cos((i / 4) * PI2 + 0.78) * 0.104, Math.sin((i / 4) * PI2 + 0.78) * 0.104, 0.052], ...BRASS }));
    e.position.set(s * 0.125, 0.0, 0.405);
    e.rotation.y = s * 0.28;
    g.add(e);
  }
  g.add(part(tube('albridge', [[-0.035, 0.005, 0.445], [0, 0.018, 0.458], [0.035, 0.005, 0.445]], 0.013, 0.013, 7, 10), BR, BRASS));
  const fr = skullAt(0, 0.305, 0);
  g.position.set(0, 0.305, fr[2] - 0.405);
  g.rotation.x = -0.42;
  g.position.y -= 0.405 * 0.41;
  g.position.z += 0.405 * 0.09;
  H.add(g);
}

