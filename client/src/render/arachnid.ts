/**
 * Лепка паучихи: карапакс с бороздами, голова с глазницами, членистые лапы с перехватами в суставах, мохнатое брюшко с узором.
 * Щетина красится в цвет узора под корнем, поэтому рисунок читается сквозь мех. mini — паучок: та же форма, сетка грубее, без щетины.
 */
import * as THREE from 'three';
import { DETAIL } from './detail';
import { fbm3, noise3, sculpt, both, Sculpture, sketching, __cache, type Clay, type V3 } from './sculpt';
import { natural } from './toon';

const ss = THREE.MathUtils.smoothstep;
const col = (h: number) => natural(new THREE.Color(h));
const SHELL = col(0x3a2c4a), SHELL_HI = col(0x7d5f94), DARK = col(0x17101f), RUST = col(0xc8641f), AMBER = col(0xf0a040), FLAME = col(0xe85a18), PLUM = col(0x4a3560), LILAC = col(0x93709f);

/** Углы лап вокруг груди (0 — вперёд) — общие для карапакса и сборки. */
export const LEG_ANG = [0.55, 1.18, 1.86, 2.58];

/** Борозды карапакса: лучами от ямки, между лапами. 0 — ровно, 1 — дно борозды. */
function groove(x: number, y: number, z: number): number {
  if (y < -0.02) return 0;
  const a = Math.abs(Math.atan2(x, z + 0.2)), r = Math.hypot(x, z + 0.2);
  let g = 0;
  for (const b of [0.72, 1.32, 1.98, 2.62]) g = Math.max(g, Math.exp(-((((a - b) * r) / 0.035) ** 2)));
  return g * ss(r, 0.1, 0.25) * (1 - ss(r, 0.55, 0.8));
}

/** Головогрудь: щит, приподнятая головная часть, грудь, основания лап. */
export const spiderCarapace = (mini: boolean) =>
  sculpt(`arachnid|carapace|${mini}`, () => {
    const c: Clay[] = [
      { a: [0, 0, -0.1], s: [0.69, 0.4, 0.7] },
      { a: [0, 0.13, 0.36], s: [0.4, 0.33, 0.44], k: 0.16 },
      { a: [0, -0.2, 0], s: [0.5, 0.26, 0.62], k: 0.12 },
    ];
    for (const a of LEG_ANG) {
      const q: Clay = { a: [Math.sin(a) * 0.4, -0.07, Math.cos(a) * 0.42], b: [Math.sin(a) * 0.67, -0.04, Math.cos(a) * 0.71], r: 0.19, r2: 0.165, k: 0.05 };
      c.push(...both([q]));
    }
    c.push({ a: [0, 0.42, -0.24], s: [0.05, 0.09, 0.13], k: 0.08, cut: true });
    return c;
  }, {
    cell: mini ? 0.13 : 0.04, col: 0xffffff, uv: 1.3, ao: 0.75, reach: 0.1,
    bump: (x, y, z) => fbm3(x * 9, y * 9, z * 9) * 0.012 - groove(x, y, z) * 0.035,
    paint: (c, x, y, z, n, open) => {
      const up = ss(n.y, -0.1, 0.7), m = fbm3(x * 6, y * 6, z * 6);
      c.copy(DARK).lerp(SHELL, 0.35 + up * 0.65);
      const a = Math.abs(Math.atan2(x, z + 0.2)), r = Math.hypot(x, z + 0.2);
      // Светлые лучи между бороздами и рыжая кайма по краю щита
      const ray = 0.5 + 0.5 * Math.cos((a - 1.02) * 10.4);
      c.lerp(SHELL_HI, up * ray * ss(r, 0.15, 0.4) * (0.55 + m * 0.5));
      c.lerp(RUST, ss(r + m * 0.08, 0.6, 0.72) * ss(y, -0.02, 0.1) * (1 - ss(y, 0.16, 0.26)) * 0.75);
      c.lerp(DARK, groove(x, y, z) * 0.75);
      c.lerp(DARK, (1 - ss(open, 0.2, 0.85)) * 0.7);
    },
  });

export const SPIDER_EYES: [number, number, number, number][] = [
  [0.135, 0.13, 0.385, 0.1], [0.315, 0.17, 0.26, 0.066], [0.105, 0.3, 0.265, 0.054], [0.25, 0.31, 0.14, 0.048],
];

/** Голова: глазной бугор, глазницы с валиками, надбровный гребень, щиток над хелицерами. */
export const spiderHead = (mini: boolean) =>
  sculpt(`arachnid|head|${mini}`, () => {
    const h: Clay[] = [
      { a: [0, 0.04, 0.04], s: [0.39, 0.33, 0.36] },
      { a: [0, 0.2, 0.17], s: [0.31, 0.17, 0.2], k: 0.1 },
      { a: [0, -0.03, 0.3], s: [0.27, 0.12, 0.11], k: 0.07 },
    ];
    for (const [x, y, z, r] of SPIDER_EYES) {
      const l = Math.hypot(x, y - 0.05, z) || 1, d: V3 = [x / l, (y - 0.05) / l, z / l];
      h.push(...both([{ a: [x - d[0] * r * 0.55, y - d[1] * r * 0.55, z - d[2] * r * 0.55], r: r * 1.36, k: 0.035 }]));
    }
    for (const [x, y, z, r] of SPIDER_EYES) h.push(...both([{ a: [x, y, z], r: r * 1.04, k: 0.012, cut: true, col: 0x000000 }]));
    h.push(...both([
      { a: [0.02, 0.215, 0.44], b: [0.2, 0.275, 0.4], r: 0.03, r2: 0.034, k: 0.03 },
      { a: [0.2, 0.275, 0.4], b: [0.41, 0.34, 0.16], r: 0.034, r2: 0.012, k: 0.03 },
    ]));
    return h;
  }, {
    cell: mini ? 0.075 : 0.0225, col: 0xffffff, uv: 1.8, ao: 0.75, reach: 0.06,
    bump: (x, y, z) => fbm3(x * 14, y * 14, z * 14) * 0.008,
    paint: (c, x, y, z, n, open) => {
      const hole = c.r < 0.4;
      const m = fbm3(x * 9, y * 9, z * 9);
      c.copy(SHELL).lerp(SHELL_HI, ss(n.y + m * 0.6, 0.1, 0.9) * 0.6);
      // Рыжая «маска» между глаз
      c.lerp(RUST, Math.exp(-((x / 0.05) ** 2)) * ss(y, 0.1, 0.3) * 0.7);
      c.lerp(DARK, (1 - ss(open, 0.25, 0.9)) * 0.8);
      if (hole) c.copy(DARK).multiplyScalar(0.4);
    },
  });

/** Хелицера: толстый вздутый членик с зубчиками у желобка (коготь — отдельно). s — сторона. */
export const spiderJaw = (s: number, mini: boolean) =>
  sculpt(`arachnid|jaw|${s}|${mini}`, () => [
    { a: [0, 0.02, -0.02], b: [0.012 * s, -0.12, 0.07], r: 0.115, r2: 0.152 },
    { a: [0.012 * s, -0.12, 0.07], b: [0.0, -0.28, 0.12], r: 0.15, r2: 0.098, k: 0.05 },
    ...[0, 1, 2].map((i): Clay => ({ a: [-0.055 * s + i * 0.012 * s, -0.33, 0.1 + i * 0.032], b: [-0.066 * s + i * 0.012 * s, -0.4 + i * 0.012, 0.09 + i * 0.034], r: 0.022, r2: 0.007, k: 0.012, col: 0x000000 })),
  ], {
    cell: mini ? 0.08 : 0.023, col: 0xffffff, uv: 2, ao: 0.6, reach: 0.05,
    bump: (x, y, z) => noise3(x * 40, y * 11, z * 40) * 0.006,
    paint: (c, x, y, z, n, open) => {
      const tooth = c.r < 0.4;
      c.copy(PLUM).lerp(LILAC, ss(n.z + noise3(x * 30, y * 8, z * 30) * 0.7, 0.2, 1.1) * 0.65);
      c.lerp(RUST, ss(-y, 0.2, 0.3) * 0.65);
      if (tooth) c.copy(DARK);
      c.lerp(DARK, (1 - ss(open, 0.25, 0.9)) * 0.7);
    },
  });

/** Щупик: три членика с перехватами, на конце — мохнатая «перчатка». */
export const spiderPalp = (s: number, mini: boolean) =>
  sculpt(`arachnid|palp|${s}|${mini}`, () => [
    { a: [0, 0, 0], b: [0.13 * s, 0.11, 0.28], r: 0.068, r2: 0.074 },
    { a: [0.14 * s, 0.1, 0.33], b: [0.12 * s, -0.08, 0.5], r: 0.078, r2: 0.06, k: 0.02 },
    { a: [0.115 * s, -0.13, 0.535], b: [0.08 * s, -0.3, 0.55], r: 0.066, r2: 0.074, k: 0.018 },
    { a: [0.08 * s, -0.3, 0.55], b: [0.05 * s, -0.44, 0.52], r: 0.074, r2: 0.025, k: 0.03 },
  ], {
    cell: mini ? 0.075 : 0.023, col: 0xffffff, uv: 2, ao: 0.6, reach: 0.05,
    bump: (x, y, z) => noise3(x * 40, y * 14, z * 40) * 0.006,
    paint: (c, x, y, z, _n, open) => {
      c.copy(PLUM).lerp(LILAC, ss(noise3(x * 26, y * 9, z * 26), -0.1, 0.6) * 0.4);
      const j = Math.min(Math.hypot(y - 0.1, z - 0.32), Math.hypot(y + 0.11, z - 0.52));
      c.lerp(RUST, 1 - ss(j, 0.05, 0.095));
      c.lerp(DARK, (1 - ss(open, 0.25, 0.9)) * 0.7);
    },
  });

// ---------------------------------------------------------------------------------------------------------------- лапы

/** Дуга голени: насколько ось отходит наружу на глубине y (вниз от колена). */
export const shinZ = (y: number, L: number) => -Math.sin((y / L) * Math.PI) * 0.108;
const FEM_R = (t: number) => 0.1 + 0.105 * Math.sin(Math.pow(t, 0.75) * Math.PI) + 0.02 * t;

/** Цвет лапы: хитин, у суставов — рыжие мохнатые перевязи с рваным краем, вдоль спинки — светлая полоса. */
function legTint(c: THREE.Color, bands: number[], w: number, x: number, y: number, z: number) {
  const m = noise3(x * 17, y * 11, z * 17), a = Math.atan2(x, -z);
  c.copy(SHELL).lerp(PLUM, 0.5 + m * 0.4);
  c.lerp(LILAC, Math.exp(-((a / 0.5) ** 2)) * 0.55);
  let b = 0;
  for (const q of bands) b = Math.max(b, 1 - ss(Math.abs(-y - q) + m * 0.05, w * 0.6, w));
  c.lerp(RUST, b * 0.92);
  c.lerp(AMBER, b * Math.exp(-((a / 0.6) ** 2)) * 0.35);
}
const FEM_BANDS = [0.5, 1.25], SHIN_BANDS = [0.42, 1.0, 1.62];

/** Бедро: узкое у тела, мясистое в середине, к колену — раструб сустава. */
export const spiderFemur = (L: number, k: number, mini: boolean) =>
  sculpt(`arachnid|femur|${k}|${mini}`, () => {
    const c: Clay[] = [{ a: [0, 0, 0], r: 0.17 * k }];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [i / n, (i + 1) / n];
      c.push({ a: [0, -0.1 - (L - 0.16) * t0, -0.02 * Math.sin(t0 * 3.1)], b: [0, -0.1 - (L - 0.16) * t1, -0.02 * Math.sin(t1 * 3.1)], r: FEM_R(t0) * k, r2: FEM_R(t1) * k, k: 0.03 });
    }
    c.push({ a: [0, -L + 0.07, 0], s: [0.142 * k, 0.07, 0.142 * k], k: 0.03 });
    return c;
  }, {
    cell: mini ? 0.105 : 0.038, col: 0xffffff, uv: 1.8, ao: 0.55, reach: 0.06,
    bump: (x, y, z) => noise3(x * 34, y * 8, z * 34) * 0.009 + fbm3(x * 9, y * 9, z * 9) * 0.006,
    paint: (c, x, y, z, _n, open) => {
      legTint(c, FEM_BANDS, 0.12, x, y, z);
      c.lerp(DARK, (1 - ss(open, 0.2, 0.85)) * 0.7);
    },
  });

/** Колено, голень, плюсна и лапка: членики с перехватами вдоль одной дуги. */
export const spiderShin = (L: number, mini: boolean) =>
  sculpt(`arachnid|shin|${mini}`, () => {
    const c: Clay[] = [];
    const seg = (y0: number, y1: number, r0: number, rm: number, r1: number, k: number) => {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const R = (t: number) => (1 - t) * r0 + t * r1 + (rm - (r0 + r1) / 2) * Math.sin(t * Math.PI);
        const [t0, t1] = [i / n, (i + 1) / n], [a, b] = [y0 + (y1 - y0) * t0, y0 + (y1 - y0) * t1];
        c.push({ a: [0, -a, shinZ(a, L)], b: [0, -b, shinZ(b, L)], r: R(t0), r2: R(t1), k: i ? 0.03 : k });
      }
    };
    c.push({ a: [0, 0, -0.012], s: [0.136, 0.15, 0.15] });
    seg(0.1, 0.36, 0.115, 0.13, 0.112, 0.03);
    seg(0.42, 1.06, 0.092, 0.122, 0.1, 0.012);
    seg(1.12, 1.68, 0.066, 0.083, 0.066, 0.01);
    seg(1.73, L - 0.03, 0.044, 0.056, 0.03, 0.008);
    return c;
  }, {
    cell: mini ? 0.095 : 0.033, col: 0xffffff, uv: 1.8, ao: 0.6, reach: 0.05,
    bump: (x, y, z) => noise3(x * 40, y * 9, z * 40) * 0.006,
    paint: (c, x, y, z, _n, open) => {
      legTint(c, SHIN_BANDS, 0.12, x, y, z - shinZ(-y, L));
      c.lerp(DARK, ss(-y, L * 0.78, L) * 0.75);
      c.lerp(DARK, (1 - ss(open, 0.2, 0.85)) * 0.75);
    },
  });

// ---------------------------------------------------------------------------------------------------------------- брюшко

const abdClay = (): Clay[] => [
  { a: [0, -0.02, -0.66], s: [0.62, 0.58, 0.62] },
  { a: [0, 0, -1.08], s: [0.93, 0.83, 0.98], k: 0.2 },
  { a: [0, 0.05, -1.5], s: [0.97, 0.86, 0.8], k: 0.25 },
  { a: [0, 0, -2.2], s: [0.26, 0.24, 0.2], k: 0.18 },
  // Паутинные бородавки
  { a: [0, 0.1, -2.28], b: [0, 0.15, -2.52], r: 0.075, r2: 0.032, k: 0.03 },
  ...both([{ a: [0.11, -0.03, -2.26], b: [0.15, -0.06, -2.5], r: 0.078, r2: 0.03, k: 0.03 }]),
];

/** Узор брюшка: «песочные часы», цепочка огненных шевронов с рваным краем, янтарные пятна по бокам, кольцо у бородавок. */
function abdTint(c: THREE.Color, x: number, y: number, z: number) {
  const m = fbm3(x * 5, y * 5, z * 5), f = noise3(x * 16, y * 16, z * 16);
  const a = Math.atan2(x / 0.96, y / 0.85), aa = Math.abs(a), v = (-z - 0.1) / 2.25;
  c.copy(PLUM).lerp(DARK, ss(-Math.cos(a) + m * 0.5, 0, 0.9) * 0.6 + ss(m, 0.1, 0.5) * 0.25);
  c.lerp(LILAC, ss(m, 0.12, 0.5) * 0.28);
  let k = 0, core = 0;
  const q = (v0: number, w: number, a0: number) => {
    const t = Math.abs(v - v0 - aa * 0.075) - w * Math.max(0, 1 - (aa / a0) * 0.8), e = 1 - ss(t + (f * 0.6 + m) * 0.022, -0.006, 0.01);
    const l = 1 - ss(aa + f * 0.06, a0 - 0.08, a0);
    k = Math.max(k, e * l);
    core = Math.max(core, (1 - ss(t, -w * 0.9, -w * 0.2)) * l);
  };
  for (let i = 0; i < 4; i++) q(0.36 + i * 0.132, 0.038 - i * 0.003, 0.8 - i * 0.11);
  // Тёмная кайма вокруг узора — он читается издалека
  c.lerp(DARK, (1 - ss(aa, 0.75, 1.05)) * 0.75);
  const hg = Math.abs(v - 0.21) - 0.028 - Math.min(0.05, aa * 0.1);
  const h = (1 - ss(hg + m * 0.02, -0.008, 0.012)) * (1 - ss(aa + f * 0.05, 0.34, 0.44));
  c.lerp(FLAME, Math.max(k, h));
  c.lerp(AMBER, Math.max(core, h * (1 - ss(aa, 0.05, 0.3))) * 0.75);
  for (let i = 0; i < 4; i++) {
    const d = Math.hypot((aa - 1.28) * 0.9, (v - 0.34 - i * 0.13) * 2.1) + f * 0.02;
    c.lerp(AMBER, (1 - ss(d, 0.075 - i * 0.01, 0.12 - i * 0.01)) * 0.85);
  }
  c.lerp(RUST, ss(v, 0.93, 0.97) * 0.6);
}

export const spiderAbdomen = (mini: boolean) =>
  sculpt(`arachnid|abdomen|${mini}`, abdClay, {
    cell: mini ? 0.17 : 0.06, col: 0xffffff, uv: 1.2, ao: 0.5, reach: 0.1,
    bump: (x, y, z) => fbm3(x * 7, y * 7, z * 7) * 0.02 + noise3(x * 26, y * 26, z * 9) * 0.008,
    paint: (c, x, y, z, _n, open) => {
      abdTint(c, x, y, z);
      c.lerp(DARK, (1 - ss(open, 0.2, 0.85)) * 0.6);
    },
  });

/** Кокон с яйцами, подвязанный к брюшку: шарики под слоем шёлка. */
export const spiderClutch = () =>
  sculpt('arachnid|clutch', () => {
    const c: Clay[] = [{ a: [0, 0, 0], s: [0.3, 0.13, 0.38] }];
    for (let i = 0; i < 9; i++) c.push({ a: [Math.sin(i * 2.4) * 0.25, -0.06 - (i % 3) * 0.035, Math.cos(i * 2.4) * 0.32], r: 0.125 + (i % 3) * 0.018, k: 0.035 });
    return c;
  }, {
    cell: 0.03, col: 0xd8d2c0, uv: 2, ao: 0.7, reach: 0.06,
    bump: (x, y, z) => Math.abs(noise3(x * 9 + y * 7, y * 22, z * 9)) * 0.012,
    paint: (c, x, y, z, _n, open) => {
      c.multiplyScalar(0.62 + 0.42 * ss(open, 0.2, 0.95) + noise3(x * 14, y * 14, z * 14) * 0.1);
      c.lerp(LILAC, (1 - ss(open, 0.2, 0.8)) * 0.5);
    },
  });

// ---------------------------------------------------------------------------------------------------------------- щетина

interface Hair { p: V3; d: V3; len: number; w: number; c: THREE.Color; bend?: V3 }

/** Пучок отдельных волосков-иголок: трёхгранные, сужаются, чуть согнуты; корень темнее. */
function hairs(key: string, make: () => Hair[]): THREE.BufferGeometry {
  const K = `${DETAIL.level}|${key}`;
  let g = __cache.get(K);
  if (g) return g;
  g = new THREE.BufferGeometry();
  if (sketching()) return g.setAttribute('position', new THREE.Float32BufferAttribute(9, 3));
  const pos: number[] = [], uv: number[] = [], tint: number[] = [], idx: number[] = [];
  const D = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3();
  for (const h of make()) {
    D.set(...h.d).normalize();
    A.set(Math.abs(D.y) > 0.9 ? 1 : 0, Math.abs(D.y) > 0.9 ? 0 : 1, 0).cross(D).normalize();
    B.crossVectors(D, A);
    const o = pos.length / 3, b = h.bend ?? [0, 0, 0];
    for (let r = 0; r < 2; r++) {
      const t = r * 0.5, w = h.w * (1 - t * 0.55);
      for (let j = 0; j < 3; j++) {
        const q = (j / 3) * Math.PI * 2;
        P.set(...h.p).addScaledVector(D, h.len * t).addScaledVector(A, Math.cos(q) * w).addScaledVector(B, Math.sin(q) * w);
        pos.push(P.x + b[0] * t * t, P.y + b[1] * t * t, P.z + b[2] * t * t);
        uv.push(j / 3, t);
        const l = 0.55 + t * 0.7;
        tint.push(h.c.r * l, h.c.g * l, h.c.b * l);
      }
    }
    pos.push(h.p[0] + D.x * h.len + b[0], h.p[1] + D.y * h.len + b[1], h.p[2] + D.z * h.len + b[2]);
    uv.push(0.5, 1);
    tint.push(h.c.r * 1.3, h.c.g * 1.3, h.c.b * 1.3);
    for (let j = 0; j < 3; j++) {
      const n = (j + 1) % 3;
      idx.push(o + j, o + n, o + 3 + j, o + n, o + 3 + n, o + 3 + j, o + 3 + j, o + 3 + n, o + 6);
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.tinted = true;
  __cache.set(K, g);
  return g;
}
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Шерсть брюшка: ложится к кончику, по бокам и снизу длиннее, цвет — от узора под корнем. */
export const abdomenFur = (n: number) =>
  hairs(`arachnid|abdfur|${n}`, () => {
    const S = new Sculpture(abdClay()), out: Hair[] = [];
    for (let i = 0; i < n; i++) {
      // Равномерно по сфере направлений из середины брюшка
      const y = Math.max(-1, Math.min(1, 1 - (2 * (i + 0.5)) / n + (rnd(i + 0.11) - 0.5) * 0.05)), r = Math.sqrt(1 - y * y), a = i * 2.39996 + (rnd(i + 0.21) - 0.5) * 0.16;
      const d: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
      const o: V3 = [0, 0.02, -1.22];
      const t = S.hit(o[0], o[1], o[2], d[0], d[1], d[2], 1.7);
      const p: V3 = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
      if (p[2] < -2.2 || p[2] > -0.22) continue;
      const c = new THREE.Color();
      abdTint(c, p[0], p[1], p[2]);
      const top = ss(d[1], 0.35, 0.8), j = rnd(i);
      const len = (0.13 + j * j * 0.2) * (1 - top * 0.35);
      out.push({ p: [p[0] - d[0] * 0.02, p[1] - d[1] * 0.02, p[2] - d[2] * 0.02], d: [d[0] * 0.55 + (rnd(i + 0.5) - 0.5) * 0.35, d[1] * 0.55 - 0.1 + (rnd(i + 0.6) - 0.5) * 0.3, d[2] * 0.5 - 0.72], len, w: 0.0085 + j * 0.0055, c: c.multiplyScalar(0.85 + rnd(i + 0.3) * 0.45), bend: [0, -0.035, -0.02] });
    }
    return out;
  });

/** Щетинки лапы вокруг оси; цвет — от перевязей. part: 0 — бедро, 1 — голень. */
export const legFur = (which: 0 | 1, L: number, n: number) =>
  hairs(`arachnid|legfur|${which}|${n}`, () => {
    const out: Hair[] = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, a = i * 2.39996, y = which ? 0.08 + t * (L - 0.28) : 0.12 + t * (L - 0.24);
      const r = which ? (y < 0.4 ? 0.118 : y < 1.08 ? 0.105 : y < 1.7 ? 0.07 : 0.045) : FEM_R(t) * 0.96;
      const zc = which ? shinZ(y, L) : 0;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const tint = new THREE.Color();
      legTint(tint, which ? SHIN_BANDS : FEM_BANDS, 0.12, s * r, -y, c * r);
      if (which) tint.lerp(DARK, ss(y, L * 0.78, L) * 0.6);
      // Каждая девятая — длинный тёмный шип
      const spike = i % 9 === 4, j = rnd(i + which * 77);
      if (spike) tint.copy(DARK);
      out.push({ p: [s * r * 0.9, -y, zc + c * r * 0.9], d: [s * 0.72, -0.75, c * 0.72], len: (spike ? 0.24 : 0.1 + j * 0.09) * (which && y > 1.1 ? 0.75 : 1), w: spike ? 0.0135 : 0.0095, c: tint.multiplyScalar(0.9 + j * 0.5) });
    }
    return out;
  });

/** Короткая щётка на голове, хелицере или щупике: точки снимаются с самой лепки. */
export const chinFur = () =>
  hairs('arachnid|chin', () => {
    const out: Hair[] = [];
    for (let i = 0; i < 64; i++) {
      const s = i % 2 ? 1 : -1, t = Math.floor(i / 2) / 32, a = i * 2.39996;
      const y = 0.0 - t * 0.27, r = 0.13 + Math.sin(t * 3) * 0.02;
      const z = 0.02 + t * 0.11;
      if (Math.cos(a) < -0.35) continue;
      out.push({ p: [s * 0.15 + Math.sin(a) * r * 0.92, -0.06 + y, 0.3 + z + Math.cos(a) * r * 0.92], d: [Math.sin(a) * 0.6, -0.7, Math.cos(a) * 0.6], len: 0.1 + rnd(i) * 0.07, w: 0.009, c: (t > 0.7 ? RUST : LILAC).clone().multiplyScalar(0.7 + rnd(i + 0.4) * 0.5) });
    }
    return out;
  });

/** Воротник щетины вокруг талии — прикрывает стык брюшка и груди. */
export const waistFur = (n: number) =>
  hairs(`arachnid|waist|${n}`, () => {
    const out: Hair[] = [];
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, r = 0.75 + rnd(i) * 0.25, [s, c] = [Math.sin(a), Math.cos(a)];
      out.push({ p: [s * 0.42 * r, c * 0.27 * r + 0.02, -0.56 - (1 - r) * 0.3], d: [s * 0.7, c * 0.7 + 0.1, -0.65], len: 0.22 + rnd(i + 0.7) * 0.16, w: 0.0145, c: (i % 5 === 0 ? RUST : i % 2 ? LILAC : PLUM).clone().multiplyScalar(0.7 + rnd(i + 0.2) * 0.5) });
    }
    return out;
  });
