/**
 * Лепка обычных мобов: головы гоблина, орка и разбойника, мускулистый торс орка и плечи, которые гнутся вместе с рукой
 * (раньше руки были просто приставлены к телу). Координаты голов — в осях кости головы, лицо смотрит на +z.
 */
import * as THREE from 'three';
import { fine } from './details';
import { tube } from './forge';
import { FACE, browPiece, buildEye, faceZ, headGeo, hoodGeo, hoodRim, type HoodSpec } from './face';
import { clipTris, lockBundle, type LockSpec } from './garments';
import { TORSO_CLAY } from './physique';
import { beastEye, both, fbm3, horn, noise3, sculpt, warts, type Clay, type V3 } from './sculpt';
import { skinTex } from './skin';
import { barkTex, clothTex, hairTex, hideTex, leatherTex } from './textures';
import { part } from './toon';

const ss = THREE.MathUtils.smoothstep;
const ivory = { base: 0x7a5a34, tip: 0xf0e4c4 };

/** Кожа зеленокожих: пятна, тёмная спина, тёплые нос, губы и уши, грязь; extra — своя раскраска вида. */
function hide(o: { nose?: V3; ear?: number; extra?: (c: THREE.Color, x: number, y: number, z: number) => void }) {
  return (c: THREE.Color, x: number, y: number, z: number, n: THREE.Vector3, open: number) => {
    const m = fbm3(x * 7 + 3, y * 7, z * 7), q = noise3(x * 3.1, y * 3.1 + 9, z * 3.1);
    c.multiplyScalar(0.98 + m * 0.24);
    c.r *= 1 + q * 0.12;
    c.b *= 1 - q * 0.12;
    c.multiplyScalar(1 - 0.22 * ss(-n.z, 0.1, 0.9));
    const speck = ss(noise3(x * 21, y * 21, z * 21), 0.4, 0.62) * ss(n.y - n.z * 0.3, 0.1, 0.7);
    c.multiplyScalar(1 - 0.28 * speck);
    let warm = 0;
    if (o.nose) warm = 0.55 * (1 - ss(Math.hypot(x - o.nose[0], y - o.nose[1], z - o.nose[2]), 0.03, 0.12));
    if (o.ear) warm = Math.max(warm, 0.4 * ss(Math.abs(x), o.ear, o.ear + 0.16));
    c.r *= 1 + 0.3 * warm;
    c.g *= 1 - 0.1 * warm;
    o.extra?.(c, x, y, z);
    c.multiplyScalar(0.88 + 0.18 * open);
  };
}

const skinOf = () => ({ map: fine() ? hideTex() : undefined, rough: 0.62, outline: false as const });

/** Веко, прищур: пара валиков вокруг глазницы. */
const lids = (x: number, y: number, z: number, w: number, slant: number): Clay[] => [
  { a: [x - w, y - 0.004, z + 0.004], b: [x + w * 0.1, y + w * 0.62 + slant * 0.4, z + 0.012], r: 0.0135, k: 0.012 },
  { a: [x + w * 0.1, y + w * 0.62 + slant * 0.4, z + 0.012], b: [x + w, y + slant, z - w * 0.55], r: 0.0145, r2: 0.011, k: 0.012 },
  { a: [x - w, y - 0.008, z + 0.004], b: [x, y - w * 0.52, z + 0.008], r: 0.012, k: 0.012 },
  { a: [x, y - w * 0.52, z + 0.008], b: [x + w, y + slant * 0.6 - 0.006, z - w * 0.55], r: 0.012, k: 0.012 },
];

/** Голова гоблина: длинный крючковатый нос, огромные уши, ухмылка до ушей. */
export function goblinHead(skin: number): THREE.Group {
  const g = new THREE.Group();
  const head = part(sculpt('goblin|head', () => both([
    { a: [0, 0.08, -0.03], s: [0.215, 0.195, 0.235] },
    { a: [0, -0.16, -0.06], b: [0, -0.3, -0.05], r: 0.11, r2: 0.11, k: 0.06 },
    { a: [0, -0.1, 0.09], s: [0.155, 0.12, 0.14], k: 0.07 },
    { a: [0, -0.215, 0.165], b: [0, -0.235, 0.205], r: 0.05, r2: 0.036, k: 0.05 },
    // Скулы, надбровье, виски
    { a: [0.15, -0.015, 0.135], s: [0.062, 0.042, 0.066], rot: [0, 0.5, 0.35], k: 0.035 },
    { a: [0.025, 0.115, 0.232], b: [0.17, 0.17, 0.145], r: 0.03, r2: 0.03, k: 0.03 },
    { a: [0.19, 0.07, 0.07], r: 0.05, k: 0.05, cut: true },
    // Нос крючком
    { a: [0, 0.1, 0.225], b: [0, 0.055, 0.31], r: 0.027, r2: 0.036, k: 0.03 },
    { a: [0, 0.055, 0.31], b: [0, -0.045, 0.378], r: 0.037, r2: 0.043, k: 0.02 },
    { a: [0, -0.045, 0.378], b: [0, -0.115, 0.368], r: 0.04, r2: 0.022, k: 0.02 },
    { a: [0.034, -0.045, 0.325], s: [0.026, 0.024, 0.036], k: 0.018 },
    { a: [0.028, -0.07, 0.34], s: [0.012, 0.012, 0.016], k: 0.01, cut: true, col: 0x4a2a20 },
    // Глазницы и веки
    { a: [0.098, 0.05, 0.222], s: [0.05, 0.036, 0.045], k: 0.02, cut: true, col: 0x5a4a34 },
    ...lids(0.1, 0.05, 0.205, 0.054, 0.018),
    // Ухмылка: щель рта, губы, складки щёк
    { a: [0, -0.135, 0.235], b: [0.075, -0.13, 0.205], r: 0.0125, k: 0.01, cut: true, col: 0x35100e },
    { a: [0.075, -0.13, 0.205], b: [0.135, -0.095, 0.145], r: 0.0125, r2: 0.006, k: 0.01, cut: true, col: 0x35100e },
    { a: [0, -0.11, 0.238], b: [0.12, -0.082, 0.165], r: 0.0135, r2: 0.01, k: 0.016 },
    { a: [0, -0.162, 0.225], b: [0.115, -0.125, 0.16], r: 0.0145, r2: 0.01, k: 0.016 },
    { a: [0.045, -0.03, 0.262], b: [0.142, -0.085, 0.17], r: 0.009, k: 0.028, cut: true },
    // Уши
    { a: [0.19, 0.04, 0.0], b: [0.26, 0.055, -0.01], r: 0.045, r2: 0.05, k: 0.04 },
    { a: [0.34, 0.085, -0.035], s: [0.15, 0.072, 0.024], rot: [0.15, 0.25, 0.28], k: 0.035 },
    { a: [0.47, 0.14, -0.07], s: [0.12, 0.03, 0.015], rot: [0.15, 0.25, 0.38], k: 0.035 },
    { a: [0.335, 0.083, -0.008], s: [0.115, 0.045, 0.018], rot: [0.15, 0.25, 0.28], k: 0.014, cut: true, col: 0xb07a5c },
    { a: [0.39, 0.035, -0.045], r: 0.018, k: 0.012, cut: true },
  ]), {
    cell: 0.0175, col: 0xffffff, uv: 2.6, ao: 0.68, reach: 0.05,
    bump: (x, y, z) => {
      const face = ss(z, 0.08, 0.2);
      return fbm3(x * 20, y * 20, z * 20) * 0.0034 + warts(x * 17 + 2, y * 17, z * 17, 0.16) * 0.012 - Math.pow(Math.abs(Math.sin((y - Math.abs(x) * 0.3) * 78)), 6) * 0.004 * ss(y, 0.15, 0.19) * face;
    },
    paint: hide({ nose: [0, -0.06, 0.37], ear: 0.24 }),
  }), skin, skinOf());
  head.userData.face = true;
  g.add(head);
  for (const s of [-1, 1]) {
    g.add(part(beastEye(0.047, 0xe0a818, 0xffe25a, { glow: 1.25, white: 0xd8cfa0 }), 0xffffff, { pos: [s * 0.099, 0.05, 0.193], rot: [0.05, s * 0.22, 0], rough: 0.1, outline: false }));
    // Клыки вразнобой
    for (const [x, y, z, l, up] of [[0.03, -0.128, 0.24, 0.032, -1], [0.07, -0.124, 0.215, 0.045, -1], [0.05, -0.145, 0.224, 0.05, 1], [0.1, -0.128, 0.182, 0.034, 1]] as const)
      g.add(part(horn(`gobT|${s}|${x}`, [[s * x, y - up * 0.008, z], [s * x, y + up * l * 0.45, z + 0.006], [s * x * 0.98, y + up * l, z + 0.002]], 0.0105, 0.002, { ...ivory, seg: 6 }), 0xffffff, { rough: 0.4, outline: false }));
  }
  // Жидкие космы за ушами и хохолок
  const hair: LockSpec[] = [];
  for (let i = 0; i < (fine() ? 22 : 10); i++) {
    const h = Math.abs(Math.sin(i * 91.7) * 437.5) % 1, u = (i / (fine() ? 21 : 9)) * 2 - 1;
    const x = u * 0.13, y0 = 0.262 - u * u * 0.05, z0 = -0.02 - h * 0.12;
    hair.push({ pts: [[x, y0, z0], [x * 1.3, y0 + 0.05 + h * 0.03, z0 - 0.07], [x * 1.7, y0 - 0.02 - h * 0.05, z0 - 0.17 - h * 0.06]], facing: [x * 3, 1, -0.3], w: 0.022, thick: 0.8 });
  }
  g.add(part(lockBundle('gobHair2', hair), 0x2e2416, { map: hairTex(), outline: false }));
  return g;
}

/** Голова орка: тяжёлая челюсть, нависшие брови, плоский нос, нижние клыки. */
export function orcHead(skin: number): THREE.Group {
  const g = new THREE.Group();
  const stripe = (c: THREE.Color, x: number, y: number, z: number) => {
    // Боевая раскраска: рваные полосы на скулах и через глаз
    if (z < 0.08) return;
    const ax = Math.abs(x), u = y - 0.0 + (ax - 0.12) * 0.35;
    const w = 0.0075 + 0.003 * noise3(x * 40, y * 40, z * 40);
    const on = Math.max(1 - ss(Math.abs(u + 0.012), w * 0.6, w), 1 - ss(Math.abs(u + 0.052), w * 0.6, w)) * ss(ax, 0.085, 0.1) * (1 - ss(ax, 0.175, 0.2));
    c.lerp(new THREE.Color(0.75, 0.1, 0.06), on * 0.85);
    // Шрам
    const d = Math.abs(x - 0.085 - (y - 0.08) * 0.3);
    if (x > 0 && y > -0.08 && y < 0.24) c.lerp(new THREE.Color(1.25, 0.82, 0.72), 0.7 * (1 - ss(d, 0.004, 0.011)));
  };
  const head = part(sculpt('orc|head', () => both([
    { a: [0, 0.09, -0.04], s: [0.19, 0.19, 0.225] },
    { a: [0, -0.12, -0.08], b: [0, -0.34, -0.08], r: 0.17, r2: 0.2, k: 0.07 },
    { a: [0, -0.12, 0.08], s: [0.185, 0.115, 0.165], k: 0.07 },
    { a: [0.15, -0.1, 0.02], s: [0.055, 0.1, 0.09], k: 0.05 },
    { a: [0, -0.195, 0.2], s: [0.105, 0.052, 0.06], k: 0.045 },
    // Гребень черепа, надбровье, скулы
    { a: [0, 0.255, 0.06], b: [0, 0.24, -0.18], r: 0.03, k: 0.05 },
    { a: [0.02, 0.105, 0.215], b: [0.165, 0.12, 0.13], r: 0.042, r2: 0.036, k: 0.032 },
    { a: [0.145, -0.01, 0.15], s: [0.06, 0.042, 0.062], rot: [0, 0.5, 0.2], k: 0.035 },
    { a: [0.205, 0.05, 0.05], r: 0.045, k: 0.05, cut: true },
    // Нос: вдавленная переносица, широкие ноздри
    { a: [0, 0.075, 0.225], b: [0, 0.01, 0.272], r: 0.032, r2: 0.045, k: 0.03 },
    { a: [0, -0.022, 0.285], s: [0.048, 0.034, 0.038], k: 0.02 },
    { a: [0.05, -0.022, 0.258], s: [0.034, 0.027, 0.036], k: 0.018 },
    { a: [0.034, -0.036, 0.288], s: [0.017, 0.012, 0.016], k: 0.01, cut: true, col: 0x3a2018 },
    // Глаза-щёлки
    { a: [0.086, 0.052, 0.212], s: [0.044, 0.027, 0.045], k: 0.018, cut: true, col: 0x4a3a28 },
    ...lids(0.088, 0.052, 0.196, 0.047, 0.012),
    // Рот, губы, складки
    { a: [0, -0.108, 0.262], b: [0.12, -0.12, 0.185], r: 0.0115, r2: 0.007, k: 0.01, cut: true, col: 0x30100e },
    { a: [0, -0.082, 0.262], b: [0.115, -0.096, 0.19], r: 0.018, r2: 0.013, k: 0.018 },
    { a: [0, -0.138, 0.255], b: [0.12, -0.143, 0.185], r: 0.022, r2: 0.015, k: 0.018 },
    { a: [0.066, -0.02, 0.262], b: [0.15, -0.115, 0.17], r: 0.009, k: 0.028, cut: true },
    { a: [0.012, 0.13, 0.245], b: [0.022, 0.085, 0.245], r: 0.007, k: 0.02, cut: true },
    // Уши: рваные, прижаты назад
    { a: [0.185, 0.045, -0.03], b: [0.225, 0.055, -0.045], r: 0.038, r2: 0.04, k: 0.035 },
    { a: [0.28, 0.09, -0.08], s: [0.11, 0.05, 0.022], rot: [0.2, 0.4, 0.4], k: 0.03 },
    { a: [0.275, 0.087, -0.055], s: [0.075, 0.028, 0.016], rot: [0.2, 0.4, 0.4], k: 0.012, cut: true, col: 0xa8785a },
    { a: [0.33, 0.075, -0.095], r: 0.016, k: 0.01, cut: true },
  ]), {
    cell: 0.0165, col: 0xffffff, uv: 2.4, ao: 0.7, reach: 0.05,
    bump: (x, y, z) => {
      const face = ss(z, 0.08, 0.18);
      return fbm3(x * 18, y * 18, z * 18) * 0.0038 + warts(x * 15 + 5, y * 15, z * 15, 0.14) * 0.01 - Math.pow(Math.abs(Math.sin((y - Math.abs(x) * 0.22) * 70)), 6) * 0.0045 * ss(y, 0.145, 0.18) * face;
    },
    paint: hide({ nose: [0, -0.02, 0.3], ear: 0.23, extra: stripe }),
  }), skin, skinOf());
  head.userData.face = true;
  g.add(head);
  for (const s of [-1, 1]) {
    g.add(part(beastEye(0.04, 0xd84a10, 0xffb040, { slit: false, glow: 1.2, white: 0xc0a880, pupil: 0.42 }), 0xffffff, { pos: [s * 0.087, 0.05, 0.186], rot: [0.05, s * 0.25, 0], rough: 0.1, outline: false }));
    g.add(part(horn(`orcTusk|${s}`, [[s * 0.088, -0.145, 0.225], [s * 0.112, -0.085, 0.262], [s * 0.12, -0.015, 0.258], [s * 0.108, 0.045, 0.235]], 0.03, 0.003, { ...ivory, rings: 3 }), 0xffffff, { rough: 0.35, outline: false }));
    if (fine()) for (let i = 0; i < 3; i++) g.add(part(horn(`orcT|${s}|${i}`, [[s * (0.014 + i * 0.022), -0.128, 0.258 - i * 0.006], [s * (0.014 + i * 0.022), -0.108, 0.268 - i * 0.006], [s * (0.015 + i * 0.022), -0.092, 0.264 - i * 0.006]], 0.0115, 0.004, { ...ivory, seg: 6 }), 0xffffff, { rough: 0.4, outline: false }));
  }
  return g;
}

/** Мускулистый торс орка в мерках обычного торса (torsoShape): ремни и юбка ложатся по нему. */
export const orcTorso = () =>
  sculpt('orc|torso', () => TORSO_CLAY, {
    cell: 0.0195, col: 0xffffff, uv: 2.2, ao: 0.6, reach: 0.06,
    bump: (x, y, z) => fbm3(x * 13, y * 13, z * 13) * 0.004 + warts(x * 13, y * 13, z * 13, 0.16) * 0.01 * ss(y - z, 0.3, 0.6),
    paint: hide({ extra: (c, x, y, z) => {
      const belly = ss(z, 0.1, 0.2) * (1 - ss(Math.abs(x), 0.12, 0.26)) * (1 - ss(y, 0.4, 0.62));
      c.r *= 1 + 0.16 * belly;
      c.g *= 1 + 0.1 * belly;
    } }),
  });

/**
 * Рука моба целиком: трапеция, дельта, бицепс, локоть, предплечье до запястья — гнётся в плече и локте без стыков.
 * s — сторона, R — радиус тела, r — рука, up и fore — длины, y — высота плечевого сустава (координаты торса), sleeve — рукав
 * со складками вместо кожи. Кости: торс, плечо, предплечье.
 */
export function mobArm(s: number, R: number, r: number, up: number, fore: number, y: number, sleeve = false): THREE.BufferGeometry {
  const x0 = R * 1.02 + r * 0.5, a = 0.12;
  const at = (t: number, u: number, z: number): V3 => [s * (x0 + Math.sin(a) * t + Math.cos(a) * u), y - Math.cos(a) * t + Math.sin(a) * u, z];
  const L = up + fore;
  return sculpt(`mobarm|${s}|${R}|${r}|${up}|${fore}|${sleeve}`, () => {
    const cl: Clay[] = [
      { a: [s * R * 0.4, y + r * 0.5, -r * 0.15], b: at(0, 0, 0), r: r * 1.0, r2: r * 1.2 },
      { a: at(r * 0.35, r * 0.2, 0), s: [r * 1.28, r * 1.75, r * 1.42], rot: [0, 0, s * a], k: r * 0.4 },
      { a: at(0, 0, 0), b: at(up, 0, 0), r: r * 1.12, r2: r * 0.86, k: r * 0.4 },
      { a: [s * (R * 0.86), y - r * 1.5, 0], s: [r * 0.85, r * 1.5, r * 1.25], k: r * 0.7 },
    ];
    if (sleeve) cl.push({ a: at(up, 0, 0), b: at(L * 0.97, 0, 0), r: r * 0.92, r2: r * 0.72, k: r * 0.3 });
    else cl.push(
      { a: at(up * 0.55, -r * 0.05, r * 0.42), s: [r * 0.74, r * 1.6, r * 0.72], rot: [0, 0, s * a], k: r * 0.3 },
      { a: at(up * 0.6, r * 0.1, -r * 0.4), s: [r * 0.74, r * 1.7, r * 0.66], rot: [0, 0, s * a], k: r * 0.3 },
      { a: at(up * 1.0, 0, -r * 0.45), r: r * 0.58, k: r * 0.4 },
      { a: at(up, 0, 0), b: at(L, 0, 0), r: r * 0.84, r2: r * 0.6, k: r * 0.3 },
      { a: at(up + fore * 0.28, r * 0.28, r * 0.12), s: [r * 0.68, fore * 0.3, r * 0.78], rot: [0, 0, s * a], k: r * 0.35 },
      { a: at(up + fore * 0.3, -r * 0.25, 0), s: [r * 0.6, fore * 0.28, r * 0.7], rot: [0, 0, s * a], k: r * 0.35 },
    );
    return cl;
  }, {
    cell: Math.max(0.0145, r * 0.19), col: 0xffffff, uv: 3, ao: 0.5, reach: r * 0.6,
    bump: sleeve
      ? (x, yy, z) => {
          const t = (y - yy) / Math.cos(a), q = Math.atan2(z, Math.abs(x) - x0 - Math.sin(a) * t);
          // Складки: у подмышки, гармошкой у локтя и запястья
          const elbow = Math.exp(-(((t - up) / (up * 0.38)) ** 2)), cuff = ss(t, L * 0.72, L * 0.95);
          return (Math.sin(t * 95 + q * 1.4 + noise3(x * 9, yy * 9, z * 9) * 2.5) * (0.35 + elbow) * (1 - cuff * 0.85) * 0.075 + Math.sin(q * 3 + t * 22) * 0.045) * r;
        }
      : (x, yy, z) => (fbm3(x * 16, yy * 16, z * 16) * 0.04 + Math.max(0, Math.sin(x * 60 + yy * 34 + z * 40)) ** 8 * 0.02) * r,
    paint: sleeve ? undefined : hide({}),
    weights: (x, yy) => {
      const t = (y - yy) / Math.cos(a);
      const k = ss(Math.abs(x) + Math.max(0, y - yy) * 0.4, x0 - r * 0.9, x0 + r * 0.7);
      const e = ss(t, up - r * 0.7, up + r * 0.7);
      return [[0, 1 - k], [1, k * (1 - e)], [2, k * e]];
    },
  });
}

/** Босая ступня от лодыжки (y = 0): пальцы с когтями, свод, пятка. */
export const mobFoot = (s: number) =>
  sculpt(`mobfoot|${s}`, () => {
    const c: Clay[] = [
      { a: [0, 0.05 * s, -0.01 * s], b: [0, -0.05 * s, -0.015 * s], r: 0.042 * s, r2: 0.05 * s },
      { a: [0, -0.068 * s, -0.05 * s], s: [0.044 * s, 0.036 * s, 0.045 * s], k: 0.03 * s },
      { a: [0, -0.055 * s, 0.01 * s], b: [0, -0.078 * s, 0.11 * s], r: 0.045 * s, r2: 0.032 * s, k: 0.03 * s },
      { a: [0, -0.082 * s, 0.11 * s], s: [0.066 * s, 0.024 * s, 0.045 * s], k: 0.02 * s },
    ];
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.036 * s, z = (0.165 - Math.abs(i - 1.2) * 0.014) * s;
      c.push({ a: [x * 0.85, -0.075 * s, 0.12 * s], b: [x, -0.084 * s, z], r: 0.0185 * s, r2: 0.0165 * s, k: 0.012 * s });
      c.push({ a: [x, -0.08 * s, z + 0.012 * s], b: [x, -0.092 * s, z + 0.036 * s], r: 0.0095 * s, r2: 0.003 * s, k: 0.003, col: 0x3a3020 });
    }
    return c;
  }, { cell: 0.0125 * s, col: 0xffffff, uv: 3, ao: 0.6, reach: 0.03 * s, floor: -0.104 * s, bump: (x, y, z) => fbm3(x * 24, y * 24, z * 24) * 0.003 * s, paint: hide({}) });

/** Череп зверя (рога, длинная морда) или человечий: трофеи орка. Лицо к +z, ширина ≈ 0,3. */
export function trophy(beast: boolean): THREE.Group {
  const g = new THREE.Group();
  const paint = (c: THREE.Color, x: number, y: number, z: number, _n: THREE.Vector3, open: number) => {
    const m = fbm3(x * 9, y * 9, z * 9);
    c.multiplyScalar((0.62 + 0.42 * open) * (1 + m * 0.18));
    c.b *= 0.9 - 0.12 * ss(m, 0, 0.4);
    // Трещины в кости
    if (Math.abs(noise3(x * 11 + 4, y * 11, z * 6)) < 0.03) c.multiplyScalar(0.55);
  };
  const DARK = 0x140d08;
  g.add(part(sculpt(`trophy|${beast}`, () => both(beast ? [
    { a: [0, 0.02, -0.03], s: [0.125, 0.115, 0.14] },
    { a: [0, -0.02, 0.09], b: [0, -0.085, 0.27], r: 0.075, r2: 0.05, k: 0.06 },
    { a: [0.1, 0.055, 0.06], b: [0.12, 0.0, 0.1], r: 0.03, r2: 0.024, k: 0.03 },
    { a: [0.12, -0.03, 0.06], b: [0.055, -0.07, 0.17], r: 0.024, r2: 0.02, k: 0.025 },
    { a: [0.07, 0.015, 0.105], s: [0.042, 0.038, 0.05], rot: [0, 0.5, 0], k: 0.015, cut: true, col: DARK },
    { a: [0.02, -0.055, 0.292], s: [0.014, 0.022, 0.035], rot: [0.4, 0.15, 0.2], k: 0.01, cut: true, col: DARK },
    { a: [0.1, -0.055, 0.0], s: [0.03, 0.035, 0.05], k: 0.02, cut: true, col: DARK },
    { a: [0.115, 0.09, -0.02], r: 0.035, k: 0.03 },
  ] : [
    { a: [0, 0.035, -0.02], s: [0.115, 0.115, 0.13] },
    { a: [0, -0.05, 0.05], s: [0.075, 0.06, 0.07], k: 0.05 },
    { a: [0.078, -0.03, 0.055], s: [0.035, 0.022, 0.04], k: 0.02 },
    { a: [0.045, 0.012, 0.098], s: [0.032, 0.029, 0.04], k: 0.012, cut: true, col: DARK },
    { a: [0.008, -0.035, 0.125], s: [0.012, 0.018, 0.03], rot: [0, 0, 0.3], k: 0.008, cut: true, col: DARK },
    { a: [0, -0.12, 0.045], s: [0.058, 0.03, 0.05], k: 0.02 },
    { a: [0, -0.089, 0.1], s: [0.05, 0.004, 0.03], k: 0.004, cut: true, col: DARK },
    ...[0, 1, 2].map((i): Clay => ({ a: [0.008 + i * 0.016, -0.074, 0.112 - i * 0.007], b: [0.008 + i * 0.016, -0.104, 0.1 - i * 0.007], r: 0.0075, k: 0.002 })),
  ]), { cell: beast ? 0.0115 : 0.0125, col: 0xe2d6b6, uv: 2.5, ao: 0.85, reach: 0.045, bump: (x, y, z) => fbm3(x * 16, y * 16, z * 16) * 0.004, paint }), 0xffffff, { rough: 0.72, outline: false }));
  if (beast) for (const s of [-1, 1]) {
    g.add(part(horn(`trophyH|${s}`, [[s * 0.11, 0.085, -0.02], [s * 0.2, 0.13, -0.05], [s * 0.265, 0.22, -0.04], [s * 0.255, 0.32, 0.01]], 0.036, 0.003, { rings: 9, ridge: 0.14, base: 0x4a3a2a, tip: 0xc4b48c }), 0xffffff, { rough: 0.5, outline: false }));
    for (let i = 0; i < 4; i++) g.add(part(horn(`trophyT|${s}|${i}`, [[s * (0.05 - i * 0.008), -0.1 - i * 0.005, 0.15 + i * 0.034], [s * (0.052 - i * 0.008), -0.125 - i * 0.006, 0.156 + i * 0.034], [s * (0.05 - i * 0.008), -(i === 3 ? 0.175 : 0.148) - i * 0.005, 0.154 + i * 0.034]], 0.011, 0.002, { ...ivory, seg: 6 }), 0xffffff, { rough: 0.45, outline: false }));
  }
  return g;
}

/** Дубина гоблина: корневище с наплывами и вбитыми гвоздями. Рукоять вдоль +y. */
export function goblinClub(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(sculpt('gob|club', () => {
    const c: Clay[] = [
      { a: [0, -0.07, 0], b: [0.012, 0.28, 0.004], r: 0.028, r2: 0.036 },
      { a: [0.012, 0.28, 0.004], b: [-0.008, 0.6, 0], r: 0.04, r2: 0.088, k: 0.05 },
      { a: [0, -0.075, 0], r: 0.036, k: 0.02 },
      { a: [-0.005, 0.61, 0.005], s: [0.098, 0.09, 0.092], k: 0.04 },
    ];
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4, y = 0.4 + i * 0.045, q = 0.06 + i * 0.007;
      c.push({ a: [Math.sin(a) * q, y, Math.cos(a) * q], b: [Math.sin(a) * (q + 0.032), y + 0.02, Math.cos(a) * (q + 0.032)], r: 0.026, r2: 0.016, k: 0.025 });
    }
    return c;
  }, {
    cell: 0.0155, col: 0x7a5636, uv: 3, ao: 0.65, reach: 0.035,
    bump: (x, y, z) => { const a = Math.atan2(x, z); return (Math.abs(Math.sin(a * 4 + Math.sin(y * 14) * 0.7)) ** 0.6 - 0.6) * 0.01 * ss(y, 0.12, 0.3); },
    paint: (c, x, y, z) => { c.multiplyScalar(0.9 + 0.4 * noise3(x * 26, y * 8, z * 26) * ss(y, -0.1, 0.25)); if (y > 0.655) c.multiplyScalar(1.25 + 0.3 * Math.sin(Math.hypot(x, z) * 190)); },
  }), 0xffffff, { map: barkTex(), rough: 0.9, outline: false }));
  for (let i = 0; i < 6; i++) {
    const a = i * 1.9 + 0.5, y = 0.47 + (i % 3) * 0.06;
    g.add(part(horn('gobNail', [[0, 0, 0], [0, 0, 0.035], [0, 0.006, 0.075]], 0.012, 0.002, { base: 0x4a4038, tip: 0xc4ccd4, seg: 6 }), 0xffffff, { pos: [Math.sin(a) * 0.082, y, Math.cos(a) * 0.082], rot: [0, a, 0], metal: 0.8, rough: 0.4, outline: false }));
  }
  g.add(part(tube('gobGrip', Array.from({ length: 33 }, (_, i): V3 => [Math.cos(i * 0.785) * 0.034, -0.03 + i * 0.0052, Math.sin(i * 0.785) * 0.034]), 0.0095, 0.0095, 5, 90), 0x4a3020, { map: leatherTex(), outline: false }));
  return g;
}

/** Голова разбойника: живое человеческое лицо, капюшон со складками и платок до глаз. */
export function banditHead(cloth: number, scarf: number): THREE.Group {
  const g = new THREE.Group();
  const VC = { vertexColors: true, metal: 0, outline: false } as const;
  // Затылок и темя закрыты капюшоном
  const skull = part(clipTris('bandit|face', headGeo('warrior'), (_x, y, z) => z > 0.02 && y > -0.3), 0xffffff, { ...VC, rough: 0.56, map: skinTex('warrior') });
  skull.userData.face = true;
  g.add(skull);
  const F = FACE.warrior;
  for (const s of [-1, 1]) {
    g.add(buildEye('warrior', { ...F.eye, skin: F.skin, lidCol: F.shadowCol }, s, faceZ('warrior')(s * F.eye.x, F.eye.y) + 0.036 - F.eye.r * 1.1).root);
    const b = browPiece('warrior', s);
    // Брови сдвинуты к переносице
    const m = part(b.geo, 0xffffff, { ...VC, pos: b.at, rot: [0, 0, s * 0.16], rough: 0.8 });
    m.userData.face = true;
    g.add(m);
  }
  // Платок: лежит по щекам и носу, сзади уходит под капюшон, низ треугольником
  const fz = faceZ('warrior');
  g.add(part(sculpt('bandit|scarf', () => {
    const cl: Clay[] = [];
    for (let j = 0; j < 4; j++) {
      const y = -0.07 - j * 0.075;
      for (let i = 0; i < 6; i++) {
        const u0 = -1 + (i / 6) * 2, u1 = -1 + ((i + 1) / 6) * 2;
        const w = 0.35 - j * 0.03;
        const p = (u: number): V3 => {
          const x = Math.sin(u * 1.35) * w;
          const z = Math.max(Math.cos(u * 1.35) * (0.345 - j * 0.012), Math.abs(x) < 0.26 ? fz(x, Math.max(-0.3, y)) + 0.016 : 0);
          return [x, y - Math.abs(u) * -0.03, z];
        };
        cl.push({ a: p(u0), b: p(u1), r: 0.05, k: 0.03 });
      }
    }
    cl.push({ a: [0, -0.28, 0.32], b: [0.02, -0.47, 0.35], r: 0.09, r2: 0.012, k: 0.07 }, { a: [-0.16, -0.27, 0.24], b: [0.16, -0.27, 0.24], r: 0.075, k: 0.05 }, { a: [-0.1, -0.31, 0.27], b: [0.0, -0.42, 0.33], r: 0.05, r2: 0.02, k: 0.04 }, { a: [0.1, -0.31, 0.27], b: [0.02, -0.42, 0.33], r: 0.05, r2: 0.02, k: 0.04 });
    return cl;
  }, {
    cell: 0.021, col: 0xffffff, uv: 2.4, ao: 0.55, reach: 0.05,
    bump: (x, y, z) => Math.pow(Math.abs(Math.sin(y * 34 + Math.abs(x) * 9 + noise3(x * 4, y * 4, z * 4))), 2) * 0.013,
  }), scarf, { map: clothTex(), rough: 0.92, outline: false }));
  const spec: HoodSpec = { r: [0.47, 0.535, 0.51], w: 0.33, top: 0.33, bot: 0.47, peak: 0.06, folds: 0.024, back: 0.12 };
  g.add(part(hoodGeo('bandhood', spec), cloth, { outline: false, map: clothTex(), rough: 0.92, side: THREE.DoubleSide }));
  g.add(part(tube('bandhoodrim', hoodRim(spec), 0.026, 0.026, 8, 56), cloth, { outline: false, map: clothTex(), rough: 0.92 }));
  return g;
}
