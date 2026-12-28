import * as THREE from 'three';
import { STAR8 } from './innprops';
import { cached, sheet } from './bodywork';
import { DETAIL } from './detail';
import { fine } from './details';
import { plate, tube } from './forge';
import { lockBundle, type LockSpec } from './garments';
import { Sculpture, beastEye, boneWeights, both, fbm3, noise3, sculpt, type BoneLine, type Clay, type V3 } from './sculpt';
import { clothTex, hairTex, hideTex, leatherTex, metalTex } from './textures';
import { G, part } from './toon';

/**
 * Боевой конь рыцаря: одна лепка от холки до копыт — гнётся по костям без стыков (шея, хвост, у каждой ноги бедро и пясть), голова
 * отдельной лепкой на своей кости. Попона обтягивает круп и плечи и свисает складками, низ её ходит вместе с ногами. Грива и хвост —
 * пряди. Начало координат — земля под серединой, морда к +z; места костей — те же, что ждёт походка в `soldiers.ts`.
 */

const ss = THREE.MathUtils.smoothstep;
const GOLD = 0xe8b440, STEEL = 0xb4bec8, LEATHER = 0x4a2c1a;
export const NECK_AT: V3 = [0, 1.3, 0.6];
export const POLL_AT: V3 = [0, 0.55, 0.36];
export const HEAD_TILT = -0.72;
const TAIL_AT: V3 = [0, 1.3, -0.82];
const HIPS: [number, number][] = [[-0.19, 0.46], [0.19, 0.46], [-0.19, -0.5], [0.19, -0.5]];

/** Туловище без шеи и ног — по нему ложится попона. */
const trunk = (): Clay[] => both([
  { a: [0, 1.16, 0.08], s: [0.28, 0.32, 0.5] },
  { a: [0, 1.13, -0.28], s: [0.27, 0.28, 0.42], k: 0.1 },
  { a: [0.09, 1.23, -0.55], s: [0.2, 0.26, 0.3], k: 0.1 },
  { a: [0, 1.36, -0.52], s: [0.12, 0.13, 0.28], k: 0.1 },
  { a: [0, 1.38, 0.32], s: [0.1, 0.13, 0.26], k: 0.1 },
  { a: [0.08, 1.1, 0.55], s: [0.18, 0.26, 0.25], k: 0.1 },
  { a: [0.085, 0.99, 0.68], s: [0.1, 0.14, 0.12], k: 0.06 },
]);

const flesh = (): Clay[] => [
  ...trunk(),
  ...both([
    // Шея: мощная у груди, гребень дугой, горло
    { a: [0, 1.32, 0.56], s: [0.17, 0.27, 0.27], rot: [0.5, 0, 0], k: 0.12 },
    { a: [0, 1.5, 0.66], b: [0, 1.76, 0.84], r: 0.165, r2: 0.115, k: 0.1 },
    { a: [0, 1.46, 0.42], b: [0, 1.84, 0.78], r: 0.085, r2: 0.075, k: 0.1 },
    { a: [0, 1.24, 0.74], b: [0, 1.64, 0.95], r: 0.115, r2: 0.09, k: 0.08 },
    // Передняя нога: лопатка, плечо, предплечье, запястье, пясть с сухожилием, путо, копыто
    { a: [0.17, 1.08, 0.46], s: [0.095, 0.25, 0.15], rot: [0.3, 0, -0.08], k: 0.07 },
    { a: [0.18, 0.92, 0.48], b: [0.19, 0.53, 0.46], r: 0.1, r2: 0.052, k: 0.05 },
    { a: [0.205, 0.78, 0.49], s: [0.06, 0.13, 0.075], k: 0.04 },
    { a: [0.19, 0.485, 0.47], s: [0.053, 0.066, 0.056], k: 0.03 },
    { a: [0.19, 0.44, 0.465], b: [0.19, 0.16, 0.46], r: 0.038, r2: 0.034, k: 0.02 },
    { a: [0.19, 0.42, 0.43], b: [0.19, 0.17, 0.428], r: 0.02, k: 0.016 },
    { a: [0.19, 0.15, 0.455], s: [0.045, 0.045, 0.05], k: 0.02 },
    { a: [0.19, 0.14, 0.46], b: [0.19, 0.075, 0.49], r: 0.038, r2: 0.045, k: 0.02 },
    { a: [0.19, 0.04, 0.495], s: [0.064, 0.055, 0.076], k: 0.008, col: 0x2c2622 },
    // Задняя: бедро, голень, скакательный сустав, плюсна, путо, копыто
    { a: [0.15, 1.08, -0.52], s: [0.13, 0.28, 0.23], rot: [-0.15, 0, 0], k: 0.08 },
    { a: [0.175, 0.9, -0.47], b: [0.19, 0.56, -0.565], r: 0.125, r2: 0.05, k: 0.06 },
    { a: [0.19, 0.5, -0.565], s: [0.044, 0.078, 0.058], rot: [-0.25, 0, 0], k: 0.03 },
    { a: [0.19, 0.565, -0.62], r: 0.024, k: 0.03 },
    { a: [0.19, 0.46, -0.55], b: [0.19, 0.16, -0.505], r: 0.043, r2: 0.037, k: 0.02 },
    { a: [0.19, 0.44, -0.59], b: [0.19, 0.17, -0.538], r: 0.02, k: 0.016 },
    { a: [0.19, 0.15, -0.505], s: [0.046, 0.045, 0.05], k: 0.02 },
    { a: [0.19, 0.14, -0.5], b: [0.19, 0.075, -0.47], r: 0.038, r2: 0.045, k: 0.02 },
    { a: [0.19, 0.04, -0.465], s: [0.062, 0.055, 0.074], k: 0.008, col: 0x2c2622 },
  ]),
  // Щётки над копытами
  ...HIPS.flatMap(([x, z]) => Array.from({ length: fine() ? 7 : 0 }, (_, i): Clay => {
    const a = Math.PI + (i - 3) * 0.42, zz = z < 0 ? -0.505 : 0.455;
    return { a: [x + Math.sin(a) * 0.036, 0.165, zz + Math.cos(a) * 0.036], b: [x + Math.sin(a) * 0.07, 0.055 + (i % 2) * 0.015, zz + Math.cos(a) * 0.075 + 0.01], r: 0.02, r2: 0.006, k: 0.014 };
  })),
];

/** Голова в своих осях: морда вдоль −y, лоб к +z. */
const headClay = (): Clay[] => both([
  { a: [0, -0.02, -0.02], s: [0.098, 0.12, 0.13] },
  { a: [0, -0.08, 0.035], b: [0, -0.46, 0.03], r: 0.078, r2: 0.056, k: 0.05 },
  // Ганаш — широкая плоская щека
  { a: [0.055, -0.16, -0.075], s: [0.036, 0.13, 0.095], k: 0.05 },
  { a: [0, -0.3, -0.05], b: [0, -0.52, -0.035], r: 0.06, r2: 0.045, k: 0.05 },
  // Храп, ноздри, губы
  { a: [0, -0.535, 0.02], s: [0.066, 0.075, 0.068], k: 0.04 },
  { a: [0.04, -0.56, 0.045], s: [0.03, 0.036, 0.028], k: 0.02 },
  { a: [0.052, -0.568, 0.066], s: [0.012, 0.022, 0.014], rot: [0, 0.6, 0.3], k: 0.01, cut: true, col: 0x140c0a },
  { a: [0, -0.575, -0.03], s: [0.042, 0.04, 0.034], k: 0.02 },
  { a: [0.02, -0.605, -0.006], b: [0.062, -0.5, -0.02], r: 0.007, r2: 0.005, k: 0.008, cut: true, col: 0x140c0a },
  // Скуловой гребень, надбровье, глазница
  { a: [0.075, -0.16, 0.02], b: [0.055, -0.34, 0.012], r: 0.02, r2: 0.012, k: 0.03 },
  { a: [0.07, -0.085, 0.045], b: [0.092, -0.15, 0.035], r: 0.026, r2: 0.02, k: 0.024 },
  { a: [0.104, -0.135, 0.022], s: [0.028, 0.03, 0.03], k: 0.012, cut: true, col: 0x1a100a },
  // Уши
  { a: [0.052, 0.06, -0.03], b: [0.068, 0.2, -0.012], r: 0.034, r2: 0.007, k: 0.02 },
  { a: [0.058, 0.09, 0.004], b: [0.068, 0.165, 0.008], r: 0.018, r2: 0.006, k: 0.008, cut: true, col: 0x3a2018 },
]);

export interface SteedRig {
  legs: THREE.Group[];
  lows: THREE.Group[];
  neck: THREE.Group;
  hhead: THREE.Group;
  tail: THREE.Group;
}

const TINT = [0xffffff, 0xb09a90, 0xffdfc4];
/** Веса попоны: низ увлекают ноги своей стороны. */
type Skin = { i: number[]; w: number[] };

/** Собрать коня в группу B; color — цвет хозяина (попона), v — масть. */
export function buildSteed(B: THREE.Group, color: number, v: number): SteedRig {
  const bone = (at: V3, parent: THREE.Object3D) => {
    const g = new THREE.Group();
    g.userData.anim = true;
    g.position.set(...at);
    parent.add(g);
    return g;
  };
  const neck = bone(NECK_AT, B), hhead = bone(POLL_AT, neck), tail = bone(TAIL_AT, B);
  hhead.rotation.x = HEAD_TILT;
  const legs: THREE.Group[] = [], lows: THREE.Group[] = [];
  for (const [x, z] of HIPS) {
    legs.push(bone([x, 0.92, z], B));
    lows.push(bone([0, -0.44, z < 0 ? -0.03 : 0], legs[legs.length - 1]));
  }
  const bones: THREE.Object3D[] = [B, neck, ...legs, ...lows];
  const lines: BoneLine[] = [
    { p: [[0, 1.2, 0.36], [0, 1.18, -0.62]], r: 0.34 },
    { p: [[0, 1.5, 0.72], [0, 1.82, 0.9]], r: 0.19 },
    ...HIPS.map(([x, z]): BoneLine => ({ p: [[x, 0.84, z], [x, 0.52, z < 0 ? z - 0.05 : z]], r: 0.1 })),
    ...HIPS.map(([x, z]): BoneLine => ({ p: [[x, 0.44, z < 0 ? z - 0.04 : z], [x, 0.04, z]], r: 0.055 })),
  ];
  const BAY = new THREE.Color(0x7c4a28), BACK = new THREE.Color(0x5a3018), DARK = new THREE.Color(0x24170f), SOCK = new THREE.Color(0xe6ddcc);
  const coat = (c: THREE.Color, x: number, y: number, z: number, n: THREE.Vector3, up: number, dark: number) => {
    c.copy(BAY).lerp(BACK, up).lerp(DARK, dark);
    c.multiplyScalar(1 + noise3(x * 40, y * 26, z * 14) * 0.07 + fbm3(x * 5, y * 5, z * 5) * 0.12 + Math.max(0, n.y) * 0.05);
  };
  const O = { map: fine() ? hideTex() : undefined, rough: 0.55, outline: false as const };
  const tint = TINT[Math.floor(v * 31) % 3];
  const body = part(sculpt('steed', flesh, {
    cell: DETAIL.level >= 3 ? 0.019 : 0.0245, col: 0xffffff, uv: 1.6, ao: 0.6, reach: 0.07, floor: 0,
    bump: (x, y, z) => fbm3(x * 7, y * 7, z * 5) * 0.004,
    paint: (c, x, y, z, n) => {
      const hoof = 1 - ss(y, 0.075, 0.09);
      const points = (1 - ss(y, 0.42, 0.66)) * 0.85;
      coat(c, x, y, z, n, ss(y + n.y * 0.06, 1.25, 1.5) * 0.7, points);
      // Белые чулки на трёх ногах, тёмные копыта
      if (!(x < 0 && z > 0)) c.lerp(SOCK, 1 - ss(y + noise3(x * 30, 0, z * 30) * 0.03, 0.2, 0.25));
      c.lerp(DARK, hoof * 0.92);
    },
    weights: boneWeights(lines, 7),
  }), tint, O);
  body.userData.bones = bones;
  B.add(body);

  hhead.add(part(sculpt('steedHead', headClay, {
    cell: DETAIL.level >= 3 ? 0.0092 : 0.0115, col: 0xffffff, uv: 2.6, ao: 0.65, reach: 0.03,
    paint: (c, x, y, z, n) => {
      const muzzle = ss(-y, 0.42, 0.56);
      coat(c, x, y, z, n, 0.25, Math.max(muzzle * 0.75, (1 - ss(Math.hypot(Math.abs(x) - 0.095, y + 0.135, z - 0.025), 0.032, 0.05)) * 0.7));
      // Проточина
      c.lerp(SOCK, ss(n.z, 0.35, 0.75) * (1 - ss(Math.abs(x) + noise3(1, y * 14, 3) * 0.008, 0.02, 0.032)) * (1 - ss(-y, 0.5, 0.54)) * ss(-y, 0.05, 0.1));
      if (y > 0.07 && n.z > 0.3) c.lerp(DARK, 0.35);
    },
  }), tint, O));
  for (const s of [-1, 1]) hhead.add(part(beastEye(0.027, 0x3a1c0c, 0x5a3018, { slit: false, white: 0x2a1810, pupil: 0.62 }), 0xffffff, { rough: 0.06, pos: [s * 0.08, -0.136, 0.022], rot: [0, s * 1.15, 0], outline: false }));

  bridle(hhead, neck);
  hair(neck, hhead, tail);
  caparison(B, bones, color);
  saddle(B);
  return { legs, lows, neck, hhead, tail };
}

/** Оголовье, удила, поводья и стальной налобник с золотым гребнем — всё ложится по лепке головы. */
function bridle(hhead: THREE.Group, neck: THREE.Group) {
  const key = `steedH|${DETAIL.level}`;
  let H: Sculpture | null = null;
  const on = (a: number, y: number, off: number): V3 => {
    H ??= new Sculpture(headClay());
    const R = H.hit(0, y, -0.01, Math.sin(a), 0, Math.cos(a), 0.3) + off;
    return [Math.sin(a) * R, y, -0.01 + Math.cos(a) * R];
  };
  const strap = (k: string, y: (a: number) => number, w: number, a0: number, a1: number) =>
    sheet(`${key}|${k}`, 26, 1, (u, q) => { const a = a0 + (a1 - a0) * u; return on(a, y(a) + (0.5 - q) * w, 0.006); }, [6, 0.4]);
  const lt = { map: leatherTex(), side: THREE.DoubleSide, outline: false } as const;
  hhead.add(part(strap('nose', () => -0.43, 0.024, -Math.PI, Math.PI), LEATHER, lt));
  hhead.add(part(strap('brow', (a) => -0.02 + Math.abs(a) * 0.01, 0.022, -2.2, 2.2), LEATHER, lt));
  for (const s of [-1, 1]) {
    hhead.add(part(sheet(`${key}|cheek${s}`, 1, 12, (u, q) => { const p = on(s * (1.62 + 0.08 * q), 0.0 - 0.52 * q, 0.007); return [p[0], p[1], p[2] + (u - 0.5) * 0.022 * s]; }, [0.4, 5]), LEATHER, lt));
    hhead.add(part(G.torus(0.028, 0.006, Math.PI * 2, 6, 16), GOLD, { pos: [s * 0.068, -0.525, -0.02], rot: [0, Math.PI / 2, 0], metal: 0.85, rough: 0.3, outline: false }));
    if (fine()) hhead.add(part(G.sphere(0.016, 10, 8), GOLD, { pos: on(s * 1.55, -0.02, 0.008), scale: [0.6, 1, 1], metal: 0.85, outline: false }));
    // Поводья: от удил к руке всадника
    neck.add(part(tube(`steedRein${s}`, [[s * 0.07, 0.13, 0.7], [s * 0.15, 0.02, 0.5], [s * 0.19, 0.12, 0.2], [s * 0.12, 0.42, -0.18], [s * 0.05, 0.5, -0.3]], 0.0085, 0.0085, 5, 18), LEATHER, { outline: false }));
  }
  // Налобник: стальной лист по лбу и храпу, края отогнуты, ребро посередине
  const wide = (q: number) => 0.92 - 0.5 * ss(q, 0.25, 0.9) - 0.35 * Math.exp(-(((q - 0.3) / 0.1) ** 2));
  const chan = (off: number, k: number, nm: string) => sheet(`${key}|chan${nm}`, 14, 16, (u, q) => {
    const a = (u * 2 - 1) * wide(q) * k;
    const p = on(a, 0.05 - q * 0.44, off + 0.012 * Math.exp(-((a / 0.16) ** 2)));
    return p;
  }, [1.4, 2]);
  hhead.add(part(chan(0.012, 1.1, 'g'), GOLD, { metal: 0.85, rough: 0.32, side: THREE.DoubleSide, outline: false }));
  hhead.add(part(chan(0.018, 0.95, 's'), STEEL, { metal: 0.85, rough: 0.28, map: metalTex(), side: THREE.DoubleSide, outline: false }));
  hhead.add(part(plate('steedStar', STAR8(0.042, 0.018), 0.012, 0.003), GOLD, { pos: on(0, -0.045, 0.034), rot: [-0.05, 0, 0], metal: 0.85, rough: 0.3, outline: false }));
}

/** Грива на обе стороны (гуще справа), чёлка и хвост — пряди одной геометрией. */
function hair(neck: THREE.Group, hhead: THREE.Group, tail: THREE.Group) {
  const lv = DETAIL.level, HAIR = 0x2e1c12;
  const O = { map: hairTex(), rough: 0.6, outline: false } as const;
  const mane = (): LockSpec[] => {
    const N = new Sculpture(flesh());
    const crest: V3[] = [[0, 1.95, 0.87], [0, 1.915, 0.78], [0, 1.8, 0.665], [0, 1.67, 0.54], [0, 1.55, 0.42], [0, 1.5, 0.33]];
    const cv = new THREE.CatmullRomCurve3(crest.map((p) => new THREE.Vector3(...p)));
    const out: LockSpec[] = [];
    const n = lv >= 3 ? 17 : lv === 2 ? 13 : 7;
    for (const s of [1, -1]) for (let i = 0; i < (s > 0 ? n : Math.round(n * 0.7)); i++) {
      const t = (i + 0.5) / (s > 0 ? n : Math.round(n * 0.7)), p = cv.getPoint(t);
      const L = (s > 0 ? 0.36 : 0.2) * (0.8 + 0.3 * Math.abs(Math.sin(i * 2.3))) * (1 - 0.25 * t);
      const pts = ([[0, 0.012, 0], [0.055, 0.0, 0.008], [0.11, -L * 0.38, 0.03], [0.13, -L * 0.72, 0.035], [0.125, -L, 0.02 + 0.03 * Math.sin(i * 1.9)]] as V3[])
        .map(([a, b, c], k): V3 => {
          const q = N.out([s * a, p.y + b, p.z + c], k ? 0.012 + 0.004 * (i % 3) : 0.004);
          return [q[0] - NECK_AT[0], q[1] - NECK_AT[1], q[2] - NECK_AT[2]];
        });
      out.push({ pts, facing: [s, 0.35, 0], w: 0.1 + 0.02 * Math.sin(i * 3.7), thick: 0.55 });
    }
    return out;
  };
  neck.add(part(lockBundle(`steedMane${lv}`, lazy(`steedMane${lv}`, mane)), HAIR, O));
  hhead.add(part(lockBundle(`steedLock${lv}`, Array.from({ length: lv >= 2 ? 5 : 3 }, (_, i): LockSpec => {
    const x = (i - (lv >= 2 ? 2 : 1)) * 0.02;
    return { pts: [[x * 0.6, 0.11, -0.02], [x, 0.12, 0.06], [x * 1.6, 0.05, 0.115], [x * 2.2, -0.05 - 0.02 * (i % 2), 0.118]], facing: [0, 0.3, 1], w: 0.05, thick: 0.6 };
  })), HAIR, O));
  tail.add(part(lockBundle(`steedTail${lv}`, Array.from({ length: lv >= 3 ? 16 : lv === 2 ? 12 : 6 }, (_, i): LockSpec => {
    const n = lv >= 3 ? 16 : lv === 2 ? 12 : 6, a = (i / n) * Math.PI * 2, r = 0.035 + 0.03 * (i % 2), L = 0.8 - 0.12 * (i % 3);
    const dx = Math.sin(a), dz = Math.cos(a);
    return { pts: [[dx * 0.02, 0.0, 0.02 + dz * 0.015], [dx * 0.05, 0.0, -0.1 + dz * 0.03], [dx * (r + 0.05), -0.2, -0.2 + dz * (r + 0.02)], [dx * (r + 0.075), -0.5, -0.2 + dz * (r + 0.04)], [dx * r * 0.7, -L, -0.13 + dz * r]], facing: [dx, 0.1, dz - 0.4], w: 0.1, thick: 0.6 };
  })), HAIR, O));
}

/** Пряди гривы ищут поверхность шеи — считаем один раз. */
const lazyCache = new Map<string, LockSpec[]>();
function lazy(key: string, make: () => LockSpec[]): LockSpec[] {
  let v = lazyCache.get(key);
  if (!v) lazyCache.set(key, (v = make()));
  return v;
}

/** Попона: обтягивает туловище, ниже бочки свисает складками; по краю — фестоны с золотой каймой, на крупе и плече — звезда. */
function caparison(B: THREE.Group, bones: THREE.Object3D[], color: number) {
  const lv = DETAIL.level, nu = lv >= 3 ? 120 : lv === 2 ? 72 : 40, NV = lv >= 3 ? 16 : lv === 2 ? 12 : 7;
  let T: Sculpture | null = null;
  const Y = 1.12, Z0 = -0.46, Z1 = 0.44, FOLDS = 22;
  // Обход по кругу: правый бок спереди назад, круп дугой, левый бок, грудь дугой
  const around = (u: number): { z: number; dx: number; dz: number } => {
    const side = 0.9, arc = Math.PI * 0.32, all = side * 2 + arc * 2;
    let s = (((u % 1) + 1) % 1) * all;
    if (s < side) return { z: Z1 + (Z0 - Z1) * (s / side), dx: 1, dz: 0 };
    if ((s -= side) < arc) { const a = (s / arc) * Math.PI; return { z: Z0, dx: Math.cos(a), dz: -Math.sin(a) }; }
    if ((s -= arc) < side) return { z: Z0 + (Z1 - Z0) * (s / side), dx: -1, dz: 0 };
    s -= side;
    const a = (s / arc) * Math.PI;
    return { z: Z1, dx: -Math.cos(a), dz: Math.sin(a) };
  };
  const rad = new Map<string, number>();
  const hit = (z: number, dx: number, dz: number, e: number) => {
    const k = `${z.toFixed(4)}|${dx.toFixed(4)}|${dz.toFixed(4)}|${e.toFixed(4)}`;
    let r = rad.get(k);
    if (r === undefined) {
      T ??= new Sculpture(trunk().concat(both([{ a: [0.17, 1.08, 0.46], s: [0.095, 0.25, 0.15], rot: [0.3, 0, -0.08], k: 0.07 }, { a: [0.15, 1.08, -0.52], s: [0.13, 0.28, 0.23], rot: [-0.15, 0, 0], k: 0.08 }]), { a: [0, 1.32, 0.56], s: [0.17, 0.27, 0.27], rot: [0.5, 0, 0], k: 0.12 }, { a: [0, 1.24, 0.74], b: [0, 1.38, 0.81], r: 0.115, r2: 0.1, k: 0.08 }));
      rad.set(k, (r = T.hit(0, Y, z, dx * Math.cos(e), Math.sin(e), dz * Math.cos(e), 0.8)));
    }
    return r;
  };
  /** Точка ткани: v 0 — хребет, 0,5 — самое широкое место, 1 — подол. */
  const at = (u: number, v: number, off: number): V3 => {
    const { z, dx, dz } = around(u);
    if (v <= 0.5) {
      const e = 1.5 * (1 - v / 0.5), R = hit(z, dx, dz, e) + 0.014 + off;
      return [dx * Math.cos(e) * R, Y + Math.sin(e) * R, z + dz * Math.cos(e) * R];
    }
    const t = (v - 0.5) / 0.5, w = Math.sin(u * Math.PI * 2 * FOLDS) * 0.6 + Math.sin(u * Math.PI * 2 * FOLDS * 0.5 + 1) * 0.4;
    const R = hit(z, dx, dz, 0) + 0.014 + off + t * 0.045 + w * 0.028 * Math.pow(t, 0.8);
    const hem = 0.56 + 0.045 * Math.abs(Math.sin(u * Math.PI * 24)) ** 0.7;
    return [dx * R, Y + (hem - Y) * t, z + dz * R];
  };
  const make = (key: string, v0: number, v1: number, nv: number, off: number, us: [number, number] = [0, 1], cols = nu) => cached(`caparison|${key}|${lv}`, () => {
    const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], sk: Skin = { i: [], w: [] };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= cols; i++) {
      const u = us[0] + (us[1] - us[0]) * (i / cols), v = v0 + (v1 - v0) * (j / nv), p = at(u, v, off);
      pos.push(...p);
      uv.push(u * 9, v * 2.4);
      const t = Math.max(0, v - 0.5) * 2, fold = Math.sin(u * Math.PI * 2 * FOLDS) * 0.6 + Math.sin(u * Math.PI * 2 * FOLDS * 0.5 + 1) * 0.4;
      const k = 0.94 + 0.12 * Math.min(1, v * 2) - 0.2 * t * Math.max(0, 0.25 - fold);
      col.push(k, k * 0.98, k * 0.98);
      // Низ ткани увлекают ноги: передние — перед, задние — круп; посередине груди и крупа обе поровну
      const pull = 0.5 * t * t, right = 0.5 + 0.5 * Math.max(-1, Math.min(1, p[0] / 0.2)), front = p[2] > 0 ? 0 : 2, reach = Math.min(1, Math.abs(p[2]) / 0.35);
      sk.i.push(0, 2 + front, 3 + front, 0);
      sk.w.push(1 - pull * reach, pull * reach * (1 - right), pull * reach * right, 0);
    }
    const w = cols + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < cols; i++) {
      const a = j * w + i;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sk.i, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sk.w, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.userData.tinted = true;
    return g;
  });
  const lay = (geo: THREE.BufferGeometry, c: number, o: Parameters<typeof part>[2]) => {
    const m = part(geo, c, { side: THREE.DoubleSide, outline: false, ...o });
    m.userData.bones = bones;
    B.add(m);
  };
  lay(make('cloth', 0, 1, NV, 0), color, { map: clothTex() });
  lay(make('hem', 0.93, 1.004, 2, 0.006), GOLD, { map: clothTex(), metal: 0.35, rough: 0.5 });
  lay(make('trim', 0.885, 0.9, 1, 0.006), GOLD, { metal: 0.35, rough: 0.5 });
  const star = plate('capeStar', STAR8(0.15, 0.066), 0.012, 0.003);
  for (const s of [-1, 1]) {
    const z = -0.5;
    const R = hit(z < Z0 ? Z0 : z, s, 0, 0.12) + 0.024;
    B.add(part(star, GOLD, { pos: [s * R * 0.99, Y + 0.05, z + 0.06], rot: [0, s * Math.PI / 2, 0], metal: 0.6, rough: 0.4, outline: false }));
  }
}

/** Седло рыцаря: высокие луки, окованные золотом, потник и подпруга. */
function saddle(B: THREE.Group) {
  const red = 0x6a3420;
  B.add(part(sculpt('steedSaddle', () => both([
    { a: [0, 1.475, -0.06], s: [0.19, 0.05, 0.36] },
    { a: [0.12, 1.43, -0.06], s: [0.1, 0.05, 0.33], rot: [0, 0, -0.6], k: 0.04 },
    { a: [0, 1.62, -0.46], b: [0.16, 1.55, -0.42], r: 0.034, r2: 0.03, k: 0.03 },
    { a: [0, 1.53, -0.44], b: [0.17, 1.46, -0.38], r: 0.045, r2: 0.036, k: 0.04 },
    { a: [0, 1.64, 0.33], b: [0.11, 1.54, 0.31], r: 0.03, r2: 0.028, k: 0.03 },
    { a: [0, 1.54, 0.3], b: [0.14, 1.45, 0.27], r: 0.04, r2: 0.034, k: 0.04 },
  ]), { cell: DETAIL.level >= 3 ? 0.0165 : 0.021, col: 0xffffff, uv: 3, ao: 0.5, reach: 0.04 }), red, { map: leatherTex(), rough: 0.5, outline: false }));
  if (fine()) {
    B.add(part(tube('cantleTrim', [[-0.17, 1.57, -0.422], [-0.09, 1.615, -0.445], [0, 1.648, -0.465], [0.09, 1.615, -0.445], [0.17, 1.57, -0.422]], 0.013, 0.013, 6, 18), GOLD, { metal: 0.85, rough: 0.3, outline: false }));
    B.add(part(tube('pommelTrim', [[-0.118, 1.555, 0.31], [-0.06, 1.612, 0.32], [0, 1.664, 0.33], [0.06, 1.612, 0.32], [0.118, 1.555, 0.31]], 0.012, 0.012, 6, 16), GOLD, { metal: 0.85, rough: 0.3, outline: false }));
  }
}
