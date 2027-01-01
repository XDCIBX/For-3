/**
 * Живое тело под одеждой: оборотень вылеплен целиком (плечи переходят в грудь, бёдра — в таз, суставы гнутся без стыков),
 * а у остальных героев такая же лепная ткань закрывает стык рукава с туловищем. Всё лепится в «позе склейки» (REST): руки
 * разведены, чтобы не слипаться с боками.
 */
import * as THREE from 'three';
import { boneWeights, both, fbm3, noise3, sculpt, type Clay, type V3 } from './sculpt';

/** Насколько разведены руки и ноги в позе склейки. */
export const REST_ARM = 0.5;
export const REST_LEG = 0.12;

const SX = 0.34, SY = 0.6;
const HX = 0.13;
const ss = THREE.MathUtils.smoothstep;
/** Точка у правой руки: t — вдоль от плеча, u — к наружной стороне, z — вперёд. */
const armAt = (t: number, u: number, z: number): V3 => [SX + Math.sin(REST_ARM) * t + Math.cos(REST_ARM) * u, SY - Math.cos(REST_ARM) * t + Math.sin(REST_ARM) * u, z];
/** Точка у правой ноги. */
const legAt = (t: number, u: number, z: number): V3 => [HX + Math.sin(REST_LEG) * t + Math.cos(REST_LEG) * u, -Math.cos(REST_LEG) * t + Math.sin(REST_LEG) * u, z];
const flip = (p: V3): V3 => [-p[0], p[1], p[2]];

export interface Limbs { upper: number; fore: number; thigh: number; shin: number }

/** Мускулистый торс в мерках torsoShape: общий у оборотня и орка. */
export const TORSO_CLAY: Clay[] = both([
  { a: [0, 0.0, -0.015], s: [0.235, 0.15, 0.19] },
  { a: [0, 0.23, 0.0], s: [0.222, 0.2, 0.178], k: 0.1 },
  { a: [0, 0.47, 0.0], s: [0.292, 0.25, 0.21], k: 0.1 },
  // Грудь и складка под ней
  { a: [0.135, 0.545, 0.135], s: [0.145, 0.095, 0.088], rot: [-0.25, 0.28, -0.1], k: 0.028 },
  { a: [0.02, 0.45, 0.238], b: [0.23, 0.485, 0.17], r: 0.006, k: 0.035, cut: true },
  { a: [0, 0.4, 0.24], b: [0, 0.6, 0.25], r: 0.008, k: 0.04, cut: true },
  // Пресс и косые
  ...[0, 1, 2].map((i): Clay => ({ a: [0.052, 0.385 - i * 0.088, 0.17 - i * 0.004], s: [0.05, 0.04, 0.032], k: 0.022 })),
  { a: [0.19, 0.24, 0.07], s: [0.05, 0.13, 0.09], rot: [0, 0, 0.12], k: 0.05 },
  { a: [0.21, 0.36, 0.1], b: [0.27, 0.3, 0.0], r: 0.022, k: 0.035 },
  // Широчайшие, лопатки, загривок
  { a: [0.225, 0.42, -0.06], s: [0.095, 0.2, 0.105], rot: [0, 0, -0.16], k: 0.07 },
  { a: [0.145, 0.56, -0.15], s: [0.11, 0.12, 0.055], rot: [0.15, 0, 0.3], k: 0.032 },
  { a: [0.05, 0.75, -0.05], b: [0.29, 0.665, -0.02], r: 0.1, r2: 0.085, k: 0.07 },
  { a: [0, 0.12, -0.21], b: [0, 0.6, -0.225], r: 0.016, k: 0.05, cut: true },
  { a: [0, 0.68, -0.03], b: [0, 0.95, 0.015], r: 0.155, r2: 0.135, k: 0.08 },
]);

function limbsClay(B: Limbs): Clay[] {
  const U = B.upper, F = B.fore, T = B.thigh, S = B.shin;
  const ra: V3 = [0, 0, REST_ARM], rl: V3 = [0, 0, REST_LEG];
  return both([
    { a: armAt(0.03, 0.012, 0), s: [0.105, 0.14, 0.115], rot: ra, k: 0.045 },
    { a: armAt(0, 0, 0), b: armAt(U, 0, 0), r: 0.1, r2: 0.072, k: 0.05 },
    { a: armAt(0.19, -0.012, 0.045), s: [0.06, 0.1, 0.058], rot: ra, k: 0.022 },
    { a: armAt(0.17, 0.012, -0.05), s: [0.064, 0.115, 0.056], rot: ra, k: 0.022 },
    { a: armAt(U, 0.004, -0.045), r: 0.038, k: 0.04 },
    { a: armAt(U + 0.01, 0, 0), b: armAt(U + F, 0, 0), r: 0.078, r2: 0.05, k: 0.045 },
    { a: armAt(U + 0.1, 0.022, 0.018), s: [0.06, 0.115, 0.064], rot: ra, k: 0.022 },
    { a: armAt(U + 0.11, -0.018, -0.012), s: [0.052, 0.105, 0.058], rot: ra, k: 0.022 },
    // Бедро, колено, икра, скакательный сустав
    { a: legAt(0.0, 0, 0), b: legAt(T, 0, 0.005), r: 0.137, r2: 0.088, k: 0.05 },
    { a: legAt(0.16, 0.05, 0.045), s: [0.07, 0.15, 0.075], rot: rl, k: 0.024 },
    { a: legAt(0.19, -0.035, 0.055), s: [0.062, 0.14, 0.068], rot: rl, k: 0.024 },
    { a: legAt(0.17, 0.0, -0.06), s: [0.085, 0.16, 0.07], rot: rl, k: 0.04 },
    { a: legAt(T, 0, 0.062), s: [0.05, 0.05, 0.038], k: 0.03 },
    { a: legAt(T, 0, 0.005), b: legAt(T + S, 0, 0), r: 0.082, r2: 0.056, k: 0.04 },
    { a: legAt(T + 0.12, 0.016, -0.036), s: [0.058, 0.11, 0.055], rot: rl, k: 0.028 },
    { a: legAt(T + 0.11, -0.024, -0.03), s: [0.048, 0.1, 0.05], rot: rl, k: 0.028 },
    { a: legAt(T + S - 0.06, 0, -0.04), b: legAt(T + S - 0.17, 0, -0.045), r: 0.026, r2: 0.018, k: 0.03 },
  ]);
}

/**
 * Тело оборотня в осях торса (0 — таз). Кости по порядку: торс, руки Л/П, предплечья Л/П, бёдра Л/П, голени Л/П.
 * dark, mid, light — цвета шерсти: спина, бока, грудь с животом.
 */
export function wolfBody(B: Limbs, dark: number, mid: number, light: number): THREE.BufferGeometry {
  const S = armAt(-0.02, 0, 0), E = armAt(B.upper, 0, 0), W = armAt(B.upper + B.fore + 0.05, 0, 0);
  const H = legAt(0.03, 0, 0), K = legAt(B.thigh, 0, 0), A = legAt(B.thigh + B.shin + 0.03, 0, 0);
  const D = new THREE.Color(dark), M = new THREE.Color(mid), L = new THREE.Color(light);
  return sculpt(dark === 0x4e535b ? 'wolf|body' : `wolf|body|${dark}|${mid}`, () => [...TORSO_CLAY, ...limbsClay(B)], {
    cell: 0.0135, col: 0xffffff, uv: 2.4, ao: 0.62, reach: 0.06,
    // Шерсть лежит клочьями: вытянутый вдоль тела шум с острыми гребнями
    bump: (x, y, z) => {
      const n = noise3(x * 15, y * 5 + 2, z * 15);
      return (1 - Math.abs(n)) * 0.012 - 0.007 + noise3(x * 34, y * 11, z * 34) * 0.0035;
    },
    paint: (c, x, y, z, n, open) => {
      const m = fbm3(x * 6, y * 3.5, z * 6);
      const ax = Math.abs(x);
      const body = 1 - ss(ax, 0.26, 0.36);
      const back = ss(-z + n.z * -0.06 + m * 0.06, -0.02, 0.13);
      const belly = ss(z + n.z * 0.05 + m * 0.05, 0.1, 0.2) * body * (1 - ss(ax, 0.1, 0.24)) * ss(y, -0.14, 0.02);
      c.copy(M).lerp(D, Math.min(1, back * 0.85 + ss(y, 0.6, 0.8) * 0.25)).lerp(L, belly * 0.75);
      // Кисти и стопы темнее, внутренние стороны светлее
      const far = ax > 0.33 ? ss(Math.hypot(ax - SX, y - SY), 0.42, 0.62) : ss(-y, 0.62, 0.85);
      c.lerp(D, far * 0.6);
      const tuft = 1 - Math.abs(noise3(x * 15, y * 5 + 2, z * 15));
      c.multiplyScalar(0.72 + 0.3 * tuft + 0.12 * m + 0.05 * open);
    },
    weights: boneWeights([
      { p: [[0, 0.02, 0], [0, 0.62, 0]], r: 0.3 },
      { p: [flip(S), flip(E)], r: 0.105 }, { p: [S, E], r: 0.105 },
      { p: [flip(E), flip(W)], r: 0.08 }, { p: [E, W], r: 0.08 },
      { p: [flip(H), flip(K)], r: 0.13 }, { p: [H, K], r: 0.13 },
      { p: [flip(K), flip(A)], r: 0.085 }, { p: [K, A], r: 0.085 },
    ], 6),
  });
}

/**
 * Ткань на плече: закрывает стык рукава с туловищем и тянется за рукой; складки расходятся от подмышки. s — сторона (±1),
 * r — радиус рукава у плеча, slim — насколько плечо ближе к шее, чем у всех (купец). Кости: торс, рука.
 */
export function shoulderCloth(s: number, r: number, slim = 0): THREE.BufferGeometry {
  return sculpt(`shoulder|${s}|${r.toFixed(3)}${slim ? `|${slim.toFixed(3)}` : ''}`, () => {
    const list: Clay[] = [
      { a: [0.17, 0.615, -0.005], b: [0.3, 0.61, 0], r: slim ? 0.1 : 0.115, r2: r * 1.12 },
      { a: [0.3, 0.61, 0], b: armAt(0.05, 0.004, 0), r: r * 1.14, r2: r * 1.1, k: 0.05 },
      { a: armAt(0.05, 0.004, 0), b: armAt(0.2, 0, 0), r: r * 1.1, r2: r * 0.86, k: 0.04 },
      // Подмышка: ткань тянется от бока к рукаву
      { a: [0.27, 0.5, 0], s: [0.055, 0.08, 0.085], k: 0.06 },
    ];
    if (slim) for (const c of list) for (const q of [c.a, c.b]) if (q) q[0] -= slim;
    return s > 0 ? list : list.map((c) => ({ ...c, a: flip(c.a), b: c.b && flip(c.b) }));
  }, {
    cell: 0.0125, col: 0xffffff, uv: 3, ao: 0.5, reach: 0.04,
    bump: (x, y, z) => {
      const dx = Math.abs(x) + slim - 0.26, dy = y - 0.49;
      const d = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx) + z * 1.5;
      return Math.pow(Math.abs(Math.sin(a * 4.5 + 0.6)), 3) * 0.011 * ss(d, 0.03, 0.09) * (1 - ss(d, 0.15, 0.27)) - 0.002;
    },
    weights: (x, y) => {
      const k = ss(Math.abs(x) + slim + Math.max(0, 0.58 - y) * 0.5, 0.26, 0.42);
      return [[0, 1 - k], [1, k]];
    },
  });
}
