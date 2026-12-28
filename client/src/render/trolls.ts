/**
 * Тролли волны 19 и огр открытого мира: тело вылеплено целиком (sculpt.ts) и гнётся в суставах без стыков, голова — отдельной мелкой лепкой с подвижной
 * челюстью. Двое братьев: рогатый с длинной гривой и лысый с гребнем и обломанным рогом.
 */
import * as THREE from 'three';
import type { Rig } from './mobs';
import { EDGE_TURN } from './edge';
import { fine, finest } from './details';
import { lathe, tube } from './forge';
import { sheet } from './bodywork';
import { furRing, lockBundle, plait, type LockSpec } from './garments';
import { beastEye, boneWeights, both, fbm3, horn, noise3, sculpt, Sculpture, warts, type Clay, type V3 } from './sculpt';
import { barkTex, furTex, hairTex, leatherTex, metalTex, rockTex, thickHideTex } from './textures';
import { G, part, toon } from './toon';

const HIP = 0.7;
const SX = 0.46, SY = 1.44;
/** Руки слеплены разведёнными: плечо и бок не слипаются. */
const SPREAD = 0.78;
const UP = 0.38, FORE = 0.36;
/** От колена до лодыжки. */
const SHIN = 0.27;
/** Насколько наплечник идёт за рукой. */
export const PAD_K = 0.4;
const DX = Math.sin(SPREAD), DY = -Math.cos(SPREAD);
/** Точка у руки: t — вдоль от плеча, u — наружу (к внешней стороне), z — вперёд. */
const arm = (t: number, u: number, z: number): V3 => [SX + DX * t - DY * u, SY + DY * t + DX * u, z];
const ss = THREE.MathUtils.smoothstep;
/** Направление рукояти в кулаке (как у молота в кости кисти). */
const TILT = Math.PI / 2 - 0.5;

const TORSO: Clay[] = both([
  { a: [0, 0.73, -0.01], s: [0.27, 0.15, 0.215] },
  { a: [0, 0.9, 0.1], s: [0.305, 0.215, 0.255], k: 0.1 },
  { a: [0, 1.17, -0.01], s: [0.345, 0.27, 0.25], k: 0.12 },
  // Грудь: две плиты мышц, под ними складка над брюхом
  { a: [0.165, 1.28, 0.155], s: [0.17, 0.115, 0.1], rot: [-0.25, 0.3, -0.12], k: 0.028 },
  { a: [0.02, 1.165, 0.262], b: [0.26, 1.2, 0.2], r: 0.008, k: 0.035, cut: true },
  // Ключицы, рёберная дуга, складки брюха
  { a: [0.05, 1.4, 0.13], b: [0.3, 1.45, 0.07], r: 0.022, r2: 0.018, k: 0.035 },
  { a: [0.24, 1.1, 0.13], b: [0.31, 1.0, 0.02], r: 0.03, k: 0.045 },
  { a: [0.27, 1.17, 0.1], b: [0.335, 1.08, 0.0], r: 0.026, k: 0.04 },
  { a: [0, 0.995, 0.35], b: [0.24, 1.02, 0.235], r: 0.008, k: 0.045, cut: true },
  { a: [0, 0.775, 0.31], b: [0.25, 0.8, 0.19], r: 0.01, k: 0.04, cut: true },
  { a: [0.2, 0.8, 0.05], s: [0.11, 0.06, 0.17], k: 0.05 },
  // Широчайшие, лопатки, загривок
  { a: [0.27, 1.12, -0.08], s: [0.12, 0.23, 0.13], rot: [0, 0, -0.2], k: 0.08 },
  { a: [0.19, 1.27, -0.19], s: [0.13, 0.15, 0.065], rot: [0.15, 0, 0.35], k: 0.032 },
  { a: [0, 1.44, -0.1], s: [0.23, 0.15, 0.16], k: 0.1 },
  { a: [0.08, 1.49, -0.03], b: [0.4, 1.47, -0.02], r: 0.115, r2: 0.09, k: 0.08 },
  { a: [0, 0.8, -0.27], b: [0, 1.36, -0.3], r: 0.025, k: 0.06, cut: true },
  { a: [0, 1.05, 0.36], b: [0, 1.32, 0.31], r: 0.012, k: 0.05, cut: true },
  { a: [0, 0.9, 0.365], r: 0.012, k: 0.04, cut: true },
]);

const LIMBS: Clay[] = both([
  // Дельта, бицепс, трицепс, предплечье
  { a: arm(0.04, 0.03, 0.045), s: [0.115, 0.165, 0.1], rot: [0, 0, SPREAD], k: 0.045 },
  { a: arm(0.03, 0.045, -0.04), s: [0.12, 0.16, 0.11], rot: [0, 0, SPREAD], k: 0.022 },
  { a: arm(0.0, 0, 0), b: arm(UP, 0, 0), r: 0.12, r2: 0.088, k: 0.05 },
  { a: arm(0.2, -0.015, 0.055), s: [0.077, 0.115, 0.075], rot: [0, 0, SPREAD], k: 0.02 },
  { a: arm(0.18, 0.02, -0.06), s: [0.082, 0.135, 0.075], rot: [0, 0, SPREAD], k: 0.02 },
  { a: arm(UP, 0.01, -0.055), r: 0.052, k: 0.05 },
  { a: arm(UP + 0.02, 0, 0), b: arm(UP + FORE, 0, 0.005), r: 0.098, r2: 0.068, k: 0.05 },
  { a: arm(UP + 0.11, 0.035, 0.025), s: [0.08, 0.145, 0.085], rot: [0, 0, SPREAD], k: 0.022 },
  { a: arm(UP + 0.13, -0.025, -0.02), s: [0.07, 0.13, 0.078], rot: [0, 0, SPREAD], k: 0.022 },
  // Бедро: квадрицепс двумя валиками, задняя; колено; икра; лодыжка
  { a: [0.175, 0.68, 0], b: [0.19, 0.43, 0.01], r: 0.158, r2: 0.112, k: 0.07 },
  { a: [0.235, 0.57, 0.055], s: [0.085, 0.14, 0.092], k: 0.022 },
  { a: [0.145, 0.55, 0.075], s: [0.075, 0.13, 0.084], k: 0.022 },
  { a: [0.18, 0.55, -0.07], s: [0.1, 0.14, 0.085], k: 0.05 },
  { a: [0.19, 0.415, 0.075], s: [0.065, 0.06, 0.05], k: 0.035 },
  { a: [0.19, 0.41, 0.01], b: [0.195, 0.12, 0], r: 0.1, r2: 0.078, k: 0.04 },
  { a: [0.215, 0.29, -0.045], s: [0.075, 0.12, 0.075], k: 0.04 },
  { a: [0.155, 0.28, -0.04], s: [0.06, 0.11, 0.065], k: 0.035 },
  { a: [0.255, 0.115, -0.005], r: 0.035, k: 0.04 },
  // Стопа: пятка, подъём, четыре пальца
  { a: [0.19, 0.055, -0.08], s: [0.085, 0.07, 0.075], k: 0.05 },
  { a: [0.2, 0.105, 0.03], b: [0.215, 0.05, 0.16], r: 0.085, r2: 0.06, k: 0.05 },
  { a: [0.165, 0.045, 0.12], s: [0.06, 0.05, 0.1], k: 0.04 },
  { a: [0.265, 0.04, 0.1], s: [0.055, 0.045, 0.1], k: 0.04 },
  ...[0, 1, 2, 3].map((i): Clay => ({ a: [0.135 + i * 0.052, 0.048, 0.15 - i * i * 0.006], b: [0.13 + i * 0.062, 0.033, 0.25 - i * i * 0.012], r: 0.034 - i * 0.002, r2: 0.036 - i * 0.003, k: 0.018 })),
]);

/** Кулак правой руки вокруг рукояти: пальцы обходят её снизу, большой ложится сверху. */
function fist(): Clay[] {
  // Кисть: рука идёт по −y кости; рукоять — вдоль H, U — от запястья
  const H = [0, Math.cos(TILT), Math.sin(TILT)], U = [0, -Math.sin(TILT), Math.cos(TILT)];
  const c0 = UP + FORE + 0.075;
  // Кость кисти повёрнута вместе с рукой на SPREAD вокруг z
  const at = (x: number, h: number, u: number): V3 => {
    const y = H[1] * h + U[1] * u, z = H[2] * h + U[2] * u;
    return arm(c0 - 0.0 - y, x, z);
  };
  const out: Clay[] = [
    { a: arm(UP + FORE - 0.02, 0, 0), b: at(0.055, 0, -0.01), r: 0.07, r2: 0.066, k: 0.05 },
    { a: at(0.075, 0, 0.0), s: [0.045, 0.085, 0.095], rot: [0, 0, SPREAD], k: 0.04 },
  ];
  for (let i = 0; i < 4; i++) {
    const h = -0.082 + i * 0.054, r = 0.033 - Math.abs(i - 1.6) * 0.002;
    out.push(
      { a: at(0.085, h, 0.03), b: at(0.045, h, 0.095), r: r + 0.004, r2: r, k: 0.02 },
      { a: at(0.045, h, 0.095), b: at(-0.045, h, 0.092), r, k: 0.012 },
      { a: at(-0.045, h, 0.092), b: at(-0.088, h, 0.025), r, r2: r * 0.85, k: 0.012 },
    );
  }
  out.push({ a: at(0.05, 0.1, -0.03), b: at(-0.03, 0.115, -0.075), r: 0.04, r2: 0.036, k: 0.03 }, { a: at(-0.03, 0.115, -0.075), b: at(-0.095, 0.075, -0.03), r: 0.034, r2: 0.028, k: 0.014 });
  return out;
}

/** Левая рука: тяжёлая лапа с полусогнутыми пальцами. Возвращает глину и места когтей. */
const PALM = UP + FORE;
const FINGERS = [0, 1, 2, 3].map((i) => {
  const z = 0.07 - i * 0.047;
  const L = [0.95, 1.05, 1, 0.82][i];
  return { a: arm(PALM + 0.11, 0.012, z), b: arm(PALM + 0.11 + 0.075 * L, 0.012, z * 1.12), c: arm(PALM + 0.11 + 0.13 * L, -0.03, z * 1.15), r: 0.033 - i * 0.0015 };
});
const flip = (p: V3): V3 => [-p[0], p[1], p[2]];
function paw(): Clay[] {
  const out: Clay[] = [
    { a: flip(arm(PALM - 0.03, 0, 0)), b: flip(arm(PALM + 0.03, 0.005, 0)), r: 0.066, r2: 0.066, k: 0.05 },
    { a: flip(arm(PALM + 0.075, 0.005, 0)), s: [0.05, 0.075, 0.095], rot: [0, 0, -SPREAD], k: 0.04 },
    { a: flip(arm(PALM + 0.04, -0.02, 0.075)), b: flip(arm(PALM + 0.1, -0.045, 0.115)), r: 0.04, r2: 0.034, k: 0.03 },
    { a: flip(arm(PALM + 0.1, -0.045, 0.115)), b: flip(arm(PALM + 0.155, -0.065, 0.105)), r: 0.033, r2: 0.028, k: 0.014 },
  ];
  for (const f of FINGERS) out.push({ a: flip(f.a), b: flip(f.b), r: f.r + 0.002, r2: f.r, k: 0.016 }, { a: flip(f.b), b: flip(f.c), r: f.r, r2: f.r * 0.85, k: 0.012 });
  return out;
}

const HEAD_AT: V3 = [0, 1.5, 0.12];
/** Голова: начало координат — сустав шеи, лицо к +z. */
const HEAD: Clay[] = both([
  { a: [0, -0.1, -0.07], b: [0, 0.09, -0.01], r: 0.155, r2: 0.125 },
  { a: [0.125, 0.06, -0.02], b: [0.05, -0.11, 0.085], r: 0.026, r2: 0.022, k: 0.035 },
  { a: [0, 0.2, 0.03], s: [0.145, 0.125, 0.17], k: 0.06 },
  { a: [0.09, 0.12, 0.05], s: [0.07, 0.09, 0.1], k: 0.06 },
  // Надбровье нависает, переносица вдавлена
  { a: [0.022, 0.216, 0.185], b: [0.118, 0.232, 0.125], r: 0.03, r2: 0.03, k: 0.028 },
  { a: [0.03, 0.262, 0.165], b: [0.1, 0.27, 0.12], r: 0.016, k: 0.03 },
  { a: [0.108, 0.128, 0.128], s: [0.05, 0.036, 0.052], rot: [0, 0.5, 0.25], k: 0.03 },
  { a: [0, 0.088, 0.15], s: [0.098, 0.055, 0.088], k: 0.04 },
  // Нос: горбинка, тяжёлый кончик, ноздри
  { a: [0, 0.205, 0.192], b: [0, 0.15, 0.258], r: 0.024, r2: 0.034, k: 0.03 },
  { a: [0, 0.122, 0.268], s: [0.042, 0.038, 0.042], k: 0.022 },
  { a: [0.038, 0.115, 0.238], s: [0.028, 0.025, 0.032], k: 0.018 },
  { a: [0.022, 0.096, 0.268], r: 0.0125, k: 0.012, cut: true, col: 0x3a2424 },
  { a: [0.012, 0.232, 0.225], b: [0.022, 0.2, 0.225], r: 0.006, k: 0.018, cut: true },
  { a: [0.104, 0.262, 0.05], r: 0.056, k: 0.03 },
  // Глазницы
  { a: [0.066, 0.183, 0.192], s: [0.036, 0.026, 0.034], k: 0.02, cut: true, col: 0x4a3434 },
  { a: [0.036, 0.187, 0.196], b: [0.068, 0.201, 0.196], r: 0.0105, k: 0.01 },
  { a: [0.068, 0.201, 0.196], b: [0.1, 0.189, 0.169], r: 0.0115, r2: 0.009, k: 0.01 },
  { a: [0.04, 0.175, 0.194], b: [0.069, 0.164, 0.192], r: 0.009, k: 0.01 },
  { a: [0.069, 0.164, 0.192], b: [0.1, 0.176, 0.166], r: 0.009, k: 0.01 },
  { a: [0.05, 0.145, 0.193], b: [0.098, 0.153, 0.157], r: 0.013, r2: 0.009, k: 0.018 },
  // Складка от носа к углу рта, верхняя губа
  { a: [0.052, 0.125, 0.232], b: [0.1, 0.07, 0.185], r: 0.007, k: 0.026, cut: true },
  { a: [0, 0.066, 0.226], b: [0.082, 0.056, 0.17], r: 0.021, r2: 0.016, k: 0.02 },
  // Уши: длинные, рваные, оттянуты назад
  { a: [0.15, 0.16, 0.0], b: [0.2, 0.18, -0.015], r: 0.035, r2: 0.04, k: 0.04 },
  { a: [0.25, 0.205, -0.045], s: [0.12, 0.052, 0.02], rot: [0.25, 0.35, 0.32], k: 0.03 },
  { a: [0.33, 0.24, -0.078], s: [0.08, 0.022, 0.014], rot: [0.25, 0.35, 0.4], k: 0.03 },
  { a: [0.245, 0.2, -0.02], s: [0.085, 0.03, 0.016], rot: [0.25, 0.35, 0.32], k: 0.016, cut: true, col: 0x9a6a5a },
  { a: [0.3, 0.185, -0.05], r: 0.014, k: 0.01, cut: true },
]);
const JAW: Clay[] = both([
  { a: [0.118, 0.055, 0.03], b: [0.062, -0.012, 0.165], r: 0.046, r2: 0.04, k: 0.03 },
  { a: [0, -0.012, 0.165], s: [0.085, 0.045, 0.065], k: 0.04 },
  { a: [0, -0.03, 0.19], s: [0.045, 0.034, 0.042], k: 0.03 },
  { a: [0, 0.03, 0.232], b: [0.078, 0.034, 0.178], r: 0.019, r2: 0.014, k: 0.018 },
  { a: [0, -0.055, 0.06], s: [0.085, 0.05, 0.1], k: 0.05 },
]);
/** Рот: полость, а челюсть — своя кость. */
const mouth: Clay = { a: [0, 0.045, 0.185], s: [0.075, 0.011, 0.075], rot: [0.02, 0, 0], k: 0.012, cut: true, col: 0x40181a };

/** Кожа: пятна, светлое брюхо, тёмная спина, грязные ступни; цвет детали умножается на это. */
function hidePaint(head: boolean) {
  return (c: THREE.Color, x: number, y: number, z: number, n: THREE.Vector3, open: number) => {
    const oy = head ? y + HEAD_AT[1] : y, oz = head ? z + HEAD_AT[2] : z;
    const m = fbm3(x * 5 + 3, oy * 5, oz * 5), q = noise3(x * 2.3, oy * 2.3 + 9, oz * 2.3);
    c.multiplyScalar(1.02 + m * 0.2);
    // Холодные и охристые пятна
    c.r *= 1 + q * 0.09;
    c.b *= 1 - q * 0.1;
    const back = ss(-n.z, 0.1, 0.9);
    c.multiplyScalar(1 - 0.24 * back);
    // Крап по спине и плечам
    const speck = ss(noise3(x * 17, oy * 17, oz * 17), 0.42, 0.62) * Math.max(back, ss(n.y, 0.3, 0.8));
    c.multiplyScalar(1 - 0.3 * speck);
    if (!head) {
      const belly = ss(n.z, 0.25, 0.85) * ss(oy, 0.62, 0.78) * (1 - ss(oy, 1.24, 1.42)) * (1 - ss(Math.abs(x), 0.24, 0.36));
      c.r *= 1 + 0.2 * belly;
      c.g *= 1 + 0.13 * belly;
      c.b *= 1 + 0.04 * belly;
      const dirt = 1 - ss(oy + m * 0.05, 0.03, 0.22);
      c.lerp(new THREE.Color(0.42, 0.32, 0.24), dirt * 0.6);
      // Старые шрамы: светлые рубцы
      for (const [ax, ay, bx, by, w] of SCARS) {
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (oy - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
        const d = Math.hypot(x - ax - (bx - ax) * t, oy - ay - (by - ay) * t);
        if (n.z > 0.2 && d < w * 2) c.lerp(new THREE.Color(1.2, 0.86, 0.78), 0.65 * (1 - ss(d, w * 0.6, w * 2)));
      }
    } else {
      // Нос, губы и уши — тёплые
      const nose = 1 - ss(Math.hypot(x, y - 0.12, z - 0.27), 0.03, 0.085);
      const ear = ss(Math.abs(x), 0.17, 0.3);
      const lip = (1 - ss(Math.abs(y - 0.046), 0.01, 0.032)) * ss(z, 0.16, 0.2);
      const k = Math.min(1, nose * 0.55 + ear * 0.45 + lip * 0.6);
      c.r *= 1 + 0.22 * k;
      c.g *= 1 - 0.14 * k;
      c.b *= 1 - 0.12 * k;
      // Тень вокруг глаз
      const eye = 1 - ss(Math.hypot(Math.abs(x) - 0.066, y - 0.183, z - 0.19), 0.025, 0.07);
      c.multiplyScalar(1 - 0.35 * eye);
    }
    c.multiplyScalar(0.9 + 0.16 * open);
  };
}
const SCARS: [number, number, number, number, number][] = [[0.08, 1.33, 0.26, 1.16, 0.007], [0.13, 1.35, 0.29, 1.21, 0.006], [-0.22, 0.98, -0.1, 0.82, 0.007], [-0.26, 1.28, -0.12, 1.24, 0.005]];

const BODY_BONES = (() => {
  const L = (p: V3) => flip(p);
  const S = arm(0, 0, 0), E = arm(UP, 0, 0), W = arm(UP + FORE + 0.01, 0, 0), F = arm(UP + FORE + 0.2, 0, 0.02);
  return [
    { p: [[0, HIP + 0.02, 0], [0, 1.15, 0]], r: 0.34 },
    { p: [[-0.3, 1.46, -0.03], [0.3, 1.46, -0.03]], r: 0.17 },
    { p: [L(S), L(E)], r: 0.13 }, { p: [S, E], r: 0.13 },
    { p: [L(E), L(W)], r: 0.105 }, { p: [E, W], r: 0.105 },
    { p: [L(W), L(F)], r: 0.09 }, { p: [W, F], r: 0.09 },
    { p: [[-0.18, HIP - 0.04, 0], [-0.19, 0.41, 0]], r: 0.15 }, { p: [[0.18, HIP - 0.04, 0], [0.19, 0.41, 0]], r: 0.15 },
    { p: [[-0.19, 0.41, 0], [-0.19, 0.15, 0]], r: 0.1 }, { p: [[0.19, 0.41, 0], [0.19, 0.15, 0]], r: 0.1 },
    { p: [[-0.19, 0.06, -0.06], [-0.2, 0.05, 0.2]], r: 0.085 }, { p: [[0.19, 0.06, -0.06], [0.2, 0.05, 0.2]], r: 0.085 },
  ] as { p: V3[]; r: number }[];
})();
const headLine = boneWeights(BODY_BONES, 7);

const bodyGeo = () =>
  sculpt('troll|body', () => [...TORSO, ...LIMBS, ...fist(), ...paw()], {
    cell: 0.0175, col: 0xffffff, uv: 2.6, ao: 0.62, reach: 0.085, floor: 0,
    bump: (x, y, z) => {
      const up = ss(y, 1.0, 1.4) * (z < 0.12 ? 1 : 0.25);
      return fbm3(x * 11, y * 11, z * 11) * 0.0045 + warts(x * 13, y * 13, z * 13, 0.22) * 0.013 * up - Math.pow(Math.abs(Math.sin((y + x * x * 0.8) * 34)), 10) * 0.004 * ss(z, 0.2, 0.3) * (1 - ss(y, 0.95, 1.08));
    },
    paint: hidePaint(false), weights: headLine,
  });
const headGeo = () =>
  sculpt('troll|head', () => [...HEAD, ...JAW, mouth], {
    cell: 0.0105, col: 0xffffff, uv: 3.4, ao: 0.7, reach: 0.045,
    bump: (x, y, z) => {
      const face = ss(z, 0.06, 0.16);
      // Морщины лба и переносицы, поры, бородавки
      const brow = Math.pow(Math.abs(Math.sin((y - Math.abs(x) * 0.25) * 120)), 6) * 0.0035 * ss(y, 0.24, 0.27) * face;
      return fbm3(x * 24, y * 24, z * 24) * 0.0028 + warts(x * 24 + 5, y * 24, z * 24, 0.13) * 0.008 - brow;
    },
    paint: hidePaint(true),
    weights: (x, y, z) => {
      // Челюсть: ниже линии рта и впереди сустава
      const j = (1 - ss(y - (0.2 - z) * 0.12, 0.036, 0.05)) * ss(z + y * 0.3, 0.0, 0.09) * ss(y, -0.13, -0.06);
      return [[0, 1 - j], [1, j]];
    },
  });

const BONE = 0xb09c74;
/** Череп-трофей: человекоподобный (зверь = false) или клыкастый звериный. Смотрит по +z, высота около 0.2. */
export function skullGeo(beast: boolean): THREE.BufferGeometry {
  const cl: Clay[] = beast
    ? both([
        { a: [0, 0.1, -0.02], s: [0.09, 0.075, 0.105] },
        { a: [0, 0.085, 0.07], b: [0, 0.055, 0.22], r: 0.055, r2: 0.034, k: 0.05 },
        { a: [0.055, 0.125, 0.05], b: [0.075, 0.09, -0.01], r: 0.016, k: 0.02 },
        { a: [0.05, 0.1, 0.075], s: [0.026, 0.024, 0.03], k: 0.012, cut: true, col: 0x241a14 },
        { a: [0.014, 0.07, 0.25], s: [0.011, 0.013, 0.03], k: 0.008, cut: true, col: 0x241a14 },
        { a: [0.04, 0.03, 0.05], b: [0.026, 0.02, 0.22], r: 0.016, r2: 0.012, k: 0.015 },
        { a: [0.09, 0.06, 0.02], s: [0.022, 0.03, 0.05], k: 0.015, cut: true, col: 0x3a2c20 },
      ])
    : both([
        { a: [0, 0.12, -0.01], s: [0.078, 0.076, 0.092] },
        { a: [0, 0.055, 0.045], s: [0.048, 0.05, 0.04], k: 0.03 },
        { a: [0.045, 0.073, 0.05], s: [0.02, 0.014, 0.024], k: 0.02 },
        { a: [0.014, 0.112, 0.082], b: [0.052, 0.114, 0.06], r: 0.01, k: 0.014 },
        { a: [0.03, 0.09, 0.08], s: [0.019, 0.018, 0.026], k: 0.01, cut: true, col: 0x1e1610 },
        { a: [0, 0.06, 0.09], s: [0.009, 0.014, 0.02], k: 0.006, cut: true, col: 0x1e1610 },
        { a: [0.045, 0.045, 0.0], b: [0.028, 0.008, 0.055], r: 0.013, k: 0.014 },
        { a: [0, 0.006, 0.062], s: [0.03, 0.014, 0.014], k: 0.014 },
        { a: [0, 0.028, 0.085], s: [0.036, 0.0035, 0.02], k: 0.004, cut: true, col: 0x3a2c20 },
      ]);
  return sculpt(`skull|${beast}`, cl, {
    cell: beast ? 0.0105 : 0.0088, col: BONE, uv: 4, ao: 0.75, reach: 0.03,
    bump: (x, y, z) => fbm3(x * 30, y * 30, z * 30) * 0.0025,
    paint: (c, x, y, z) => {
      // Пожелтевшая кость с бурыми разводами
      const m = fbm3(x * 14, y * 14, z * 14);
      c.multiplyScalar(0.95 + 0.25 * m).lerp(new THREE.Color(0.16, 0.1, 0.05), 0.55 * ss(m, 0.1, 0.55));
    },
  });
}

/** Боевой молот: колотая глыба в кованых полосах на узловатом древке. Ось рукояти — +y, хват в начале координат. */
export function buildTrollHammer(): THREE.Group {
  const g = new THREE.Group();
  const Y = 0.98;
  g.add(part(tube('trHaft', [[0, -0.36, 0], [0.006, -0.1, 0.004], [-0.006, 0.25, -0.004], [0.004, 0.6, 0.003], [0, 1.2, 0]], 0.05, 0.062, 10, 22), 0x6a4a30, { map: barkTex(), outline: false }));
  // Обмотка: кожаная лента виток к витку, свободный хвост
  const wrap: [number, number, number][] = [];
  for (let i = 0; i <= 60; i++) wrap.push([Math.cos(i * 0.785) * 0.057, -0.2 + i * 0.0072, Math.sin(i * 0.785) * 0.057]);
  g.add(part(tube('trWrap', wrap, 0.017, 0.017, 5, 150), 0x4a3020, { map: leatherTex(), outline: false }));
  const iron = 0x6e757c;
  const steel = { map: metalTex(), metal: 0.8, rough: 0.5, outline: false as const };
  g.add(part(lathe('trPommel', [[0.03, -0.46], [0.062, -0.43], [0.074, -0.39], [0.056, -0.35], [0.066, -0.33], [0.06, -0.31]], 12), iron, steel));
  g.add(part(horn('trSpike', [[0, -0.44, 0], [0, -0.5, 0], [0, -0.56, 0]], 0.034, 0.002, { base: 0x3a3e44, tip: 0xb8c0c8 }), 0xffffff, { metal: 0.8, rough: 0.4, outline: false }));
  // Глыба: брусок со сколами и трещинами
  const rnd = (i: number) => (Math.sin(i * 91.7 + 3.1) * 43758.5) % 1;
  const chips: Clay[] = [];
  for (let i = 0; i < 16; i++) {
    const s1 = i & 1 ? 1 : -1, s2 = i & 2 ? 1 : -1, s3 = i & 4 ? 1 : -1;
    chips.push({ a: [s1 * (0.36 + 0.03 * rnd(i)), Y + s2 * (0.22 + 0.04 * rnd(i + 20)), (i & 8 ? s3 * 0.24 : s3 * 0.12 * Math.abs(rnd(i + 7)))], r: 0.085 + 0.045 * Math.abs(rnd(i + 40)), k: 0.012, cut: true });
  }
  g.add(part(sculpt('trRock', [{ a: [0, Y, 0], box: [0.32, 0.165, 0.17], r: 0.02, rot: [0.02, 0, 0.015] }, ...chips, { a: [0.24, Y + 0.2, 0.1], b: [0.17, Y - 0.12, 0.21], r: 0.007, k: 0.014, cut: true }, { a: [-0.2, Y - 0.2, 0.15], b: [-0.27, Y + 0.1, 0.2], r: 0.007, k: 0.014, cut: true }], {
    cell: 0.0165, col: 0x8a857a, uv: 2.4, ao: 0.6, reach: 0.05,
    bump: (x, y, z) => fbm3(x * 9, y * 9, z * 9) * 0.014 + noise3(x * 34, y * 34, z * 34) * 0.003,
    paint: (c, x, y, z, n) => {
      const m = fbm3(x * 7, y * 7, z * 7);
      c.multiplyScalar(0.95 + m * 0.3);
      // Мох сверху, старая кровь на бойках
      const moss = ss(n.y + m * 0.7, 0.55, 0.95);
      c.lerp(new THREE.Color(0.1, 0.115, 0.05), moss * 0.6);
      const gore = ss(Math.abs(x) + noise3(x * 12, y * 12, z * 12) * 0.05, 0.3, 0.36);
      c.lerp(new THREE.Color(0.14, 0.035, 0.025), gore * 0.55);
    },
  }), 0xffffff, { map: rockTex(), rough: 0.92, outline: false }));
  // Кованые полосы с заклёпками и хомут вокруг древка
  const strap = (x: number, w: number) => {
    const pts = 20;
    g.add(part(sheet(`trStrap|${x}|${w}`, pts, 4, (u, v) => {
      const a = u * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const q = Math.pow(Math.abs(c) ** 7 + Math.abs(s) ** 7, -1 / 7);
      const t = 0.012 * Math.min(1, Math.sin(v * Math.PI) * 2.4);
      return [x + (v - 0.5) * w, Y + s * q * (0.187 + t), c * q * (0.194 + t)];
    }, [8, 1], true), iron, { ...steel, side: THREE.DoubleSide }));
    for (const sd of [-1, 1]) for (const [y, z] of [[0.12, 0.204], [-0.12, 0.204]]) g.add(part(G.sphere(0.018, 8, 6), 0x7a8088, { ...steel, pos: [x, Y + y, sd * z], scale: [1, 1, 0.6] }));
  };
  strap(-0.13, 0.07);
  strap(0.13, 0.07);
  g.add(part(lathe('trCollar', [[0.062, 0.7], [0.09, 0.72], [0.1, 0.77], [0.088, 0.8], [0.11, 0.83]], 14), iron, steel));
  g.add(part(lathe('trCap', [[0.095, 1.165], [0.088, 1.19], [0.062, 1.2], [0.056, 1.225], [0.001, 1.24]], 14), iron, steel));
  // Клёпаные шипы на бойках
  for (const sx of [-1, 1]) for (const [y, z] of [[0.085, 0.085], [-0.09, 0.08], [0.08, -0.09], [-0.085, -0.085], [0, 0]])
    g.add(part(horn('trNail', [[0, 0, 0], [0.05, 0, 0], [0.105, 0, 0]], 0.032, 0.002, { base: 0x3a3e44, tip: 0xc4ccd4, seg: 8 }), 0xffffff, { pos: [sx * 0.325, Y + y, z], rot: [0, sx > 0 ? 0 : Math.PI, 0], metal: 0.85, rough: 0.35, outline: false }));
  // Руна, выбитая в камне, тлеет изнутри
  const rune = new THREE.Mesh(tube('trRune', [[-0.03, Y + 0.09, 0], [-0.03, Y - 0.09, 0], [0.035, Y - 0.02, 0], [-0.03, Y + 0.02, 0], [0.04, Y + 0.08, 0]], 0.009, 0.007, 5, 26), toon(0xffb030, { emissive: 0xff7a10, emissiveIntensity: 1.2 }));
  rune.position.z = 0.198;
  g.add(rune);
  return g;
}

/** Дубина огра: комель с корнями, сучки, вбитые гвозди и железный обод. */
function buildClub(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(sculpt('ogClub', () => {
    const cl: Clay[] = [
      { a: [0, -0.32, 0], b: [0.01, 0.35, 0], r: 0.05, r2: 0.062 },
      { a: [0.01, 0.3, 0], b: [-0.01, 1.0, 0.01], r: 0.075, r2: 0.15, k: 0.06 },
      { a: [-0.01, 1.05, 0.01], s: [0.17, 0.2, 0.165], k: 0.05 },
    ];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, y = 0.62 + i * 0.085, r = 0.11 + i * 0.008;
      cl.push({ a: [Math.sin(a) * r, y, Math.cos(a) * r], b: [Math.sin(a) * (r + 0.07), y + 0.035, Math.cos(a) * (r + 0.07)], r: 0.04, r2: 0.024, k: 0.04 });
    }
    return cl;
  }, {
    cell: 0.0155, col: 0x6e5036, uv: 2.2, ao: 0.6, reach: 0.05,
    bump: (x, y, z) => { const a = Math.atan2(x, z); return (Math.pow(Math.abs(Math.sin(a * 5 + Math.sin(y * 9) * 0.6)), 0.6) - 0.6) * 0.014 * ss(y, 0.2, 0.5) + noise3(x * 30, y * 12, z * 30) * 0.004; },
    paint: (c, x, y, z) => c.multiplyScalar(0.9 + 0.35 * noise3(x * 16, y * 5, z * 16) * ss(y, -0.1, 0.4)),
  }), 0xffffff, { map: barkTex(), rough: 0.9, outline: false }));
  const iron = { map: metalTex(), metal: 0.8, rough: 0.5, outline: false as const };
  g.add(part(lathe('ogClubBand', [[0.15, 0.79], [0.17, 0.8], [0.178, 0.86], [0.166, 0.87]], 16), 0x6e757c, iron));
  for (let i = 0; i < 9; i++) {
    const a = i * 2.1, y = 0.92 + (i % 3) * 0.09;
    g.add(part(horn('ogNail', [[0, 0, 0], [0, 0, 0.05], [0, 0.008, 0.1]], 0.02, 0.002, { base: 0x4a4038, tip: 0xc4ccd4, seg: 6 }), 0xffffff, { pos: [Math.sin(a) * 0.145, y, Math.cos(a) * 0.145], rot: [0, a, 0], metal: 0.8, rough: 0.45, outline: false }));
  }
  g.add(part(tube('ogWrap', Array.from({ length: 41 }, (_, i): V3 => [Math.cos(i * 0.785) * 0.059, -0.18 + i * 0.0095, Math.sin(i * 0.785) * 0.059]), 0.018, 0.018, 5, 110), 0x4a3020, { map: leatherTex(), outline: false }));
  return g;
}

export interface TrollRig extends Rig {
  jaw: THREE.Group;
  /** Молот или дубина. */
  weapon: THREE.Group;
}

/** Рогатый старший, лысый младший и огр открытого мира: одно тело, разные голова, снаряжение и цвет. */
export function buildTroll(who: 'elder' | 'younger' | 'ogre'): TrollRig {
  const A = who === 'elder';
  const ogre = who === 'ogre';
  const skin = A ? 0x8f9a8c : ogre ? 0xb8926a : 0x8a8f68;
  const grp = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.userData.anim = true;
    parent.add(g);
    return g;
  };
  const body = new THREE.Group();
  body.userData.anim = true;
  const torso = grp(body, 0, HIP, 0);
  const head = grp(torso, 0, HEAD_AT[1] - HIP, HEAD_AT[2]);
  const jaw = grp(head, 0, 0.06, 0.03);
  const armL = grp(torso, -SX, SY - HIP, 0), armR = grp(torso, SX, SY - HIP, 0);
  armL.rotation.z = -SPREAD;
  armR.rotation.z = SPREAD;
  const elbowL = grp(armL, 0, -UP, 0), elbowR = grp(armR, 0, -UP, 0);
  const handL = grp(elbowL, 0, -FORE - 0.075, 0), handR = grp(elbowR, 0, -FORE - 0.075, 0);
  const legL = grp(body, -0.18, HIP, 0), legR = grp(body, 0.18, HIP, 0);
  const kneeL = grp(legL, 0, -0.29, 0), kneeR = grp(legR, 0, -0.29, 0);
  const ankleL = grp(kneeL, 0, -SHIN, 0), ankleR = grp(kneeR, 0, -SHIN, 0);

  const hide = { map: fine() ? thickHideTex() : undefined, rough: 0.68, outline: false as const };
  const flesh = part(bodyGeo(), skin, hide);
  flesh.userData.bones = [torso, torso, armL, armR, elbowL, elbowR, handL, handR, legL, legR, kneeL, kneeR, ankleL, ankleR];
  body.add(flesh);
  const face = part(headGeo(), skin, hide);
  face.userData.bones = [head, jaw];
  head.add(face);

  const core = new Sculpture(TORSO);
  /** Обхват тела в координатах торса. */
  const gut = (a: number, y: number) => core.girth(a, y + HIP, 0.8);
  const at = (a: number, y: number, off: number): V3 => {
    const d = gut(a, y) + off;
    return [Math.sin(a) * d, y, Math.cos(a) * d];
  };
  const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, col: number, o: Parameters<typeof part>[2] = {}) => {
    const m = part(geo, col, { outline: false, ...o });
    g.add(m);
    return m;
  };

  // Глаза под надбровьем, зубы и клыки
  for (const s of [-1, 1]) add(head, beastEye(0.0235, A ? 0xd8860c : 0xc8400c, 0xffc850, { slit: false, glow: 1, white: 0xb89a78, pupil: 0.44 }), 0xffffff, { pos: [s * 0.068, 0.182, 0.169], rot: [0.1, s * 0.25, 0], rough: 0.12 });
  const ivory = { base: 0x7a5a34, tip: 0xf0e4c4 };
  for (const s of [-1, 1]) {
    const broken = who === 'younger' && s > 0;
    const j = (p: V3): V3 => [s * p[0], p[1] - 0.06, p[2] - 0.03];
    add(jaw, horn(`trTusk|${s}|${broken}`, broken ? [j([0.062, 0.02, 0.2]), j([0.074, 0.055, 0.225]), j([0.079, 0.085, 0.23])] : [j([0.062, 0.02, 0.2]), j([0.083, 0.055, 0.23]), j([0.094, 0.098, 0.228]), j([0.09, 0.134, 0.21])], 0.022, broken ? 0.014 : 0.002, { ...ivory, rings: 3 }), 0xffffff, { rough: 0.35 });
    if (fine()) {
      for (let i = 0; i < 3; i++) add(jaw, horn(`trTooth|${s}|${i}`, [j([0.012 + i * 0.016, 0.028, 0.226 - i * 0.005]), j([0.012 + i * 0.017, 0.045, 0.232 - i * 0.005]), j([0.012 + i * 0.017, 0.058 + (i % 2) * 0.006, 0.23 - i * 0.005])], 0.0085, 0.003, { ...ivory, seg: 6 }), 0xffffff, { rough: 0.4 });
      for (let i = 0; i < 2; i++) add(head, horn(`trFang|${s}|${i}`, [[s * (0.036 + i * 0.03), 0.062, 0.212 - i * 0.014], [s * (0.036 + i * 0.03), 0.045, 0.218 - i * 0.014], [s * (0.037 + i * 0.03), 0.026, 0.214 - i * 0.014]], 0.009, 0.002, { ...ivory, seg: 6 }), 0xffffff, { rough: 0.4 });
    }
  }
  // Рога: у старшего — бараньи, закрученные; у младшего один обломан
  if (!ogre) for (const s of [-1, 1]) {
    const cut = !A && s < 0;
    const pts: V3[] = A
      ? [[0.1, 0.27, 0.05], [0.19, 0.36, 0.03], [0.29, 0.35, -0.04], [0.33, 0.25, -0.06], [0.31, 0.17, 0.02], [0.3, 0.17, 0.1]]
      : cut ? [[0.1, 0.27, 0.06], [0.16, 0.34, 0.07], [0.19, 0.38, 0.08]] : [[0.1, 0.27, 0.06], [0.18, 0.35, 0.08], [0.24, 0.45, 0.07], [0.22, 0.56, 0.02]];
    add(head, horn(`trHorn|${A}|${cut}|${s}`, pts.map(([x, y, z]): V3 => [s * x, y, z]), 0.05, cut ? 0.034 : 0.004, { rings: cut ? 4 : 11, ridge: 0.16, base: 0x3a3028, tip: A ? 0xb09a78 : 0x8a7a60, flat: 0.85 }), 0xffffff, { map: hairTex(), rough: 0.55 });
    if (A) {
      // Золотое кольцо надето по ходу рога
      const cv = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(s * x, y, z)));
      const m = add(head, lathe('trHornBand', [[0.046, -0.02], [0.054, -0.016], [0.054, 0.016], [0.045, 0.02]], 16), 0xb08a3a, { metal: 0.85, rough: 0.35 });
      m.position.copy(cv.getPointAt(0.24));
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), cv.getTangentAt(0.24));
    }
  }

  // ---------------------------------------------------------------- волосы
  const hc = A ? 0x6a5a4a : ogre ? 0x3e3028 : 0x8a3a1c;
  const hi = A ? 0x9a8872 : ogre ? 0x5e4a3a : 0xb85a2a;
  // Гриву и бороду не пускаем внутрь тела
  const hull = new Sculpture([...TORSO, ...LIMBS.slice(0, 6)]);
  const lay = (p: V3, off: number): V3 => {
    const q = hull.out([p[0] + HEAD_AT[0], p[1] + HEAD_AT[1], p[2] + HEAD_AT[2]], off);
    return [q[0] - HEAD_AT[0], q[1] - HEAD_AT[1], q[2] - HEAD_AT[2]];
  };
  const rnd = (i: number) => {
    const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const locks = (key: string, n: number, f: (i: number, k: number) => LockSpec) => lockBundle(key, Array.from({ length: Math.max(4, Math.round(n * (finest() ? 1 : fine() ? 0.7 : 0.4))) }, (_, i, ) => f(i, rnd(i))));
  const mane = (key: string, n: number, wide: number, seed: number) => locks(key, n, (i) => {
    const u = rnd(i + seed) * 2 - 1, v = rnd(i * 3 + seed + 1);
    // От темени по загривку вниз, на спину
    const x = u * wide * (0.6 + v * 0.6), y0 = 0.315 - v * 0.16 - Math.abs(u) * 0.03, z0 = 0.06 - v * 0.22;
    const L = 0.3 + 0.22 * rnd(i + 50 + seed);
    const o = 0.012 + 0.05 * (1 - v) + 0.012 * rnd(i + 77);
    return { pts: [[x, y0, z0], [x * 1.2, y0 + 0.03 - v * 0.05, z0 - 0.09], lay([x * 1.5, y0 - L * 0.42, z0 - 0.17 - L * 0.12], o), lay([x * 1.55 + (rnd(i + 9) - 0.5) * 0.1, y0 - L, z0 - 0.17 - L * 0.12], o * 0.8)], facing: [x * 1.5, 0.5, -1], w: 0.026 + 0.014 * rnd(i + 5), thick: 0.9 };
  });
  if (A) {
    add(head, mane('trMane1', 78, 0.125, 1), hc, { map: hairTex() });
    add(head, mane('trMane2', 34, 0.12, 71), hi, { map: hairTex() });
  } else if (ogre) {
    // Хвост на макушке, перехваченный костью
    add(head, locks('ogTail', 30, (i) => {
      const a = rnd(i) * Math.PI * 2, r = 0.02 + 0.03 * rnd(i + 9), L = 0.2 + 0.1 * rnd(i + 4);
      const x = Math.sin(a) * r, z = Math.cos(a) * r - 0.02;
      return { pts: [[x * 0.6, 0.325, z], [x * 1.2, 0.41, z - 0.03], [x * 1.7, 0.45, z - 0.06 - L * 0.35], [x * 2.1, 0.33 - L * 0.5, z - 0.1 - L * 0.7]], facing: [x * 4, 1, z * 4], w: 0.032, thick: 0.8 };
    }), hc, { map: hairTex() });
    add(head, tube('ogBone', [[-0.1, 0.365, -0.03], [-0.085, 0.37, -0.03], [0, 0.372, -0.03], [0.085, 0.37, -0.03], [0.1, 0.365, -0.03]], 0.014, 0.014, 7, 16), BONE, { rough: 0.6 });
    for (const s of [-1, 1]) for (const k of [-1, 1]) add(head, G.sphere(0.02, 8, 6), BONE, { pos: [s * 0.102, 0.366 + k * 0.012, -0.03], rough: 0.6 });
  } else {
    // Гребень
    const crest = (key: string, n: number, seed: number) => locks(key, n, (i) => {
      const v = (i + rnd(i + seed)) / n, a = -0.5 + v * 2.5;
      const y0 = 0.2 + Math.cos(a) * 0.115, z0 = 0.03 - Math.sin(a) * 0.16, x = (rnd(i + 3 + seed) - 0.5) * 0.045;
      const L = 0.17 + 0.05 * rnd(i + seed + 7) - 0.05 * Math.abs(v - 0.4);
      const oy = Math.cos(a * 0.75), oz = -Math.sin(a * 0.75);
      return { pts: [[x, y0, z0], [x * 1.6, y0 + oy * L * 0.55, z0 + oz * L * 0.55 - 0.01], [x * 2.4, y0 + oy * L, z0 + oz * L - 0.05]], facing: [Math.sign(x || 1), 0.1, 0], w: 0.05, thick: 0.7 };
    });
    add(head, crest('trCrest1', 30, 1), hc, { map: hairTex() });
    add(head, crest('trCrest2', 14, 31), hi, { map: hairTex() });
  }
  // Борода: пряди от челюсти, у младшего — косы с кольцами
  const beard = (key: string, seed: number, n: number) => locks(key, n, (i) => {
    const u = rnd(i + 200 + seed) * 2 - 1, v = rnd(i + 230 + seed);
    const x = u * 0.1, z = 0.185 - u * u * 0.09 - v * 0.05, y = -0.03 + u * u * 0.035 - v * 0.02;
    const L = (A ? 0.24 : 0.13) * (1 - Math.abs(u) * 0.45) * (0.75 + 0.4 * rnd(i + 260));
    return { pts: [[x, y - 0.06, z - 0.03], [x * 1.15, y - 0.06 - L * 0.4, z + 0.012], [x * 0.9 + (rnd(i) - 0.5) * 0.03, y - 0.06 - L, z - 0.01]], facing: [x * 4, -0.1, 1], w: 0.02 + 0.012 * v, thick: 0.6 };
  });
  add(jaw, beard(`trBeard1|${A}`, 0, 38), hc, { map: hairTex() });
  add(jaw, beard(`trBeard2|${A}`, 400, 18), hi, { map: hairTex() });
  if (who === 'younger') for (const s of [-1, 1]) {
    add(jaw, plait(`trPlait|${s}`, [[s * 0.05, -0.085, 0.16], [s * 0.065, -0.16, 0.185], [s * 0.06, -0.24, 0.18], [s * 0.055, -0.31, 0.17]], 0.021, 5, 0.6), hi, { map: hairTex() });
    add(jaw, lathe('trBead', [[0.012, -0.014], [0.022, -0.009], [0.022, 0.009], [0.012, 0.014]], 10), 0xb08a3a, { pos: [s * 0.056, -0.285, 0.172], metal: 0.85, rough: 0.35 });
  }
  if (who === 'younger') add(head, G.torus(0.03, 0.0055, Math.PI * 2, 6, 18), 0xb08a3a, { pos: [0, 0.083, 0.283], rot: [0.35, 0, 0], metal: 0.9, rough: 0.3 });
  for (const s of [-1, 1]) if (A || (!ogre && s > 0)) for (const k of [0, 1]) add(head, G.torus(0.02, 0.004, Math.PI * 2, 5, 14), 0xb08a3a, { pos: [s * (0.27 + k * 0.045), 0.165 + k * 0.03, -0.05 - k * 0.018], rot: [0, 0.6, 0], metal: 0.9, rough: 0.3 });

  // ---------------------------------------------------------------- одежда
  const leather = { map: leatherTex(), rough: 0.7 };
  const fur = { map: fine() ? furTex() : hairTex(), rough: 0.95 };
  const iron = { map: metalTex(), metal: 0.8, rough: 0.48 };
  // Повязка из шкуры: полотнище по бёдрам, спереди и сзади — длинные полы с бахромой прядей
  const y0 = 0.1;
  const hang = (key: string, y1: number, len: number, rx: number, rz: number, folds: number, amp: number) => sheet(key, 56, 7, (u, v) => {
    const a = (u - 0.5) * Math.PI * 2;
    const w = Math.sin(a * folds) * 0.7 + Math.sin(a * folds * 2 + 1.3) * 0.3;
    const low = 1 / Math.hypot(Math.sin(a) / rx, Math.cos(a) / rz);
    const L = len * (0.78 + 0.3 * Math.pow(Math.abs(Math.cos(a)), 1.5));
    const d = THREE.MathUtils.lerp(gut(a, y1) + 0.014, low, Math.pow(v, 0.65)) + w * amp * v;
    return [Math.sin(a) * d, y1 - v * L - (w * 0.5 + 0.5) * amp * v * v, Math.cos(a) * d];
  }, [6, 1.4], true);
  add(torso, hang('trKilt', y0, 0.3, 0.385, 0.355, 7, 0.016), A || ogre ? 0x5a4632 : 0x4a4038, { ...fur, side: THREE.DoubleSide });
  const fringe = (key: string, seed: number, n: number) => locks(key, n, (i) => {
    const a = (i + rnd(i + seed)) / n * Math.PI * 2;
    const low = 1 / Math.hypot(Math.sin(a) / 0.39, Math.cos(a) / 0.36);
    const len = 0.3 * (0.78 + 0.3 * Math.pow(Math.abs(Math.cos(a)), 1.5));
    const v = 0.35 + 0.6 * rnd(i * 5 + seed);
    const d = THREE.MathUtils.lerp(gut(0, 0.05) * 0.95, low, Math.pow(v, 0.65)) + 0.004, dd = low + 0.02;
    const y = y0 - v * len, L = 0.1 + 0.05 * rnd(i + seed + 3);
    return { pts: [[Math.sin(a) * d, y, Math.cos(a) * d], [Math.sin(a) * (dd + 0.012), y - L * 0.5, Math.cos(a) * (dd + 0.012)], [Math.sin(a) * dd, y - L, Math.cos(a) * dd]], facing: [Math.sin(a), 0.1, Math.cos(a)], w: 0.05, thick: 0.5 };
  });
  if (fine()) {
    add(torso, fringe('trFringe1', 3, 46), A || ogre ? 0x6a5238 : 0x584a40, fur);
    add(torso, fringe('trFringe2', 47, 24), A || ogre ? 0x8a7050 : 0x74645a, fur);
  }
  // Пояс, кованая пряжка, связки черепов
  const band = (key: string, y: number, h: number, t: number, tilt = 0) => sheet(key, 48, 8, (u, v) => {
    const a = (u - 0.5) * Math.PI * 2;
    const yy = y + tilt * Math.cos(a) + (0.5 - v) * h;
    const d = gut(a, yy) - 0.02 + (t + 0.02) * Math.min(1, Math.sin(v * Math.PI) * 3.4);
    return [Math.sin(a) * d, yy, Math.cos(a) * d];
  }, [10, 1], true);
  add(torso, band('trBelt', 0.1, 0.095, 0.022, -0.012), 0x3a2618, leather);
  const [, by, bz] = at(0, 0.09, 0.03);
  add(torso, lathe('trBuckle', [[0.105, 0], [0.108, 0.016], [0.092, 0.026], [0.082, 0.017], [0.001, 0.026]], 20), 0x5a6066, { ...iron, pos: [0, by, bz], rot: [Math.PI / 2 - 0.1, 0, 0] });
  add(torso, skullGeo(false), 0xffffff, { pos: [0, by - 0.085, bz + 0.0], scale: 0.86, rough: 0.6 });
  if (fine()) {
    for (const [a, sc, dy] of [[0.72, 0.8, -0.1], [-0.72, 0.8, -0.12], [-1.15, 0.72, -0.07]] as const) {
      const p = at(a, 0.1, 0.055);
      add(torso, skullGeo(false), 0xffffff, { pos: [p[0], 0.0 + dy, p[2]], rot: [0.15, a, 0.12 * Math.sign(a)], scale: sc, rough: 0.6 });
      add(torso, tube(`trCord|${a}`, [[p[0], 0.1, p[2]], [p[0] * 1.02, 0.07 + dy * 0.3, p[2] * 1.03], [p[0], dy + 0.12, p[2]]], 0.007, 0.007, 5, 6), 0xa08858);
    }
  }
  // Перевязь через грудь
  const strap = (key: string, dir: number, w: number, off: number) => sheet(key, 56, 8, (u, v) => {
    const a = (u - 0.5) * Math.PI * 2;
    const y = 0.42 + 0.27 * dir * Math.sin(a) + (0.5 - v) * w;
    return at(a, y, off - 0.02 + 0.03 * Math.min(1, Math.sin(v * Math.PI) * 3.4));
  }, [10, 1], true);
  add(torso, strap('trStrap1', -1, 0.085, 0.006), 0x4a3020, { ...leather, side: THREE.DoubleSide });
  if (who === 'younger') add(torso, strap('trStrap2', 1, 0.07, 0.01), 0x3e2a1c, { ...leather, side: THREE.DoubleSide });
  if (fine()) {
    for (let i = 0; i < 9; i++) {
      const a = -1.15 + i * 0.29;
      const p = at(a, 0.42 - 0.27 * Math.sin(a), 0.02);
      add(torso, G.sphere(0.0135, 8, 6), 0x8a9098, { ...iron, pos: p, scale: [1, 1, 0.7], rot: [0, a, 0] });
    }
    // Ожерелье: клыки и костяшки на шнуре
    const neck = (a: number): V3 => {
      const y = 0.72 - 0.17 * Math.max(0, Math.cos(a)) ** 1.3;
      return at(a, y, 0.018);
    };
    add(torso, tube('trNeck', Array.from({ length: 15 }, (_, i): V3 => neck(-1.35 + i * 0.193)), 0.008, 0.008, 5, 40), 0x3a2618);
    for (let i = 0; i < 9; i++) {
      const a = -0.95 + i * 0.2375, p = neck(a), big = 1 - Math.abs(i - 4) * 0.12;
      add(torso, horn(`trClaw`, [[0, 0.01, 0], [0, -0.05, 0.022], [0, -0.1, 0.008]], 0.018, 0.002, { ...ivory, seg: 9 }), 0xffffff, { pos: [p[0] * 1.02, p[1], p[2] * 1.02], rot: [0, a, 0], scale: big, rough: 0.4 });
      add(torso, G.sphere(0.013, 8, 6), i % 2 ? 0xb08a3a : 0x8a3a2a, { pos: [p[0] * 1.03, p[1] + 0.006, p[2] * 1.03] });
    }
  }
  // Плечо: у старшего — звериный череп с рогами на меху, у младшего — кованый наплечник с шипами
  // (своя кость: за рукой идёт лишь отчасти, поэтому не сползает под мышку на замахе)
  const pad = grp(torso, -SX, SY - HIP, 0);
  pad.rotation.z = -SPREAD * PAD_K;
  if (A || ogre) {
    const pelt = new THREE.Group();
    pelt.position.set(-0.03, 0.11, 0);
    pelt.rotation.set(0, 0, 0.18);
    pad.add(pelt);
    add(pelt, G.halfSphere(0.15), 0x6a5238, { ...fur, pos: [0, 0.0, 0], scale: [1, 0.72, 1] });
    if (fine()) {
      add(pelt, furRing('trPelt1', 0.15, 34, 0.17, 0.04, { flare: 0.32, jitter: 0.8, seed: 5 }), 0x6a5238, fur);
      add(pelt, furRing('trPelt2', 0.12, 30, 0.17, 0.038, { flare: 0.5, jitter: 0.8, seed: 8, offset: 0.5 }), 0x86694a, { ...fur, pos: [0, 0.045, 0] });
      add(pelt, furRing('trPelt3', 0.07, 22, 0.16, 0.036, { flare: 0.75, jitter: 0.8, seed: 9, offset: 0.2 }), 0x6a5238, { ...fur, pos: [0, 0.075, 0] });
    }
    if (A) add(pelt, skullGeo(true), 0xffffff, { pos: [-0.035, 0.0, 0.0], rot: [0.5, -0.75, 0.1], scale: 1.32, rough: 0.6 });
    const sk = new THREE.Group();
    sk.position.set(-0.035, 0, 0);
    sk.rotation.set(0.5, -0.75, 0.1);
    sk.scale.setScalar(1.32);
    if (A) pelt.add(sk);
    if (A) for (const s of [-1, 1]) {
      add(sk, horn(`trSkHorn|${s}`, [[s * 0.06, 0.14, -0.03], [s * 0.12, 0.17, -0.05], [s * 0.165, 0.24, -0.04], [s * 0.15, 0.3, 0.0]], 0.024, 0.002, { rings: 7, ridge: 0.15, base: 0x4a3a2c, tip: 0xc8b894 }), 0xffffff, { rough: 0.5 });
      for (const [x, z, l] of [[0.03, 0.2, 0.05], [0.036, 0.155, 0.028], [0.04, 0.12, 0.028]]) add(sk, horn(`trSkT|${s}|${z}`, [[s * x, 0.03, z], [s * x, 0.03 - l * 0.5, z + 0.004], [s * x * 0.95, 0.03 - l, z]], 0.009, 0.001, { ...ivory, seg: 6 }), 0xffffff, { rough: 0.4 });
    }
  } else {
    const plateAt = (k: number, r: number, y1: number, y2: number) => {
      add(pad, sheet(`trPad|${k}`, 22, 6, (u, v) => {
        const a = (u - 0.5) * Math.PI * 1.25 - Math.PI / 2;
        const el = THREE.MathUtils.lerp(y1, y2, v);
        const R = r + 0.012 * Math.sin(v * Math.PI) + (v > 0.85 ? 0.008 : 0);
        return [Math.sin(a) * Math.cos(el) * R, Math.sin(el) * R * 1.02, Math.cos(a) * Math.cos(el) * R];
      }, [3, 1]), 0x6e757c, { ...iron, side: THREE.DoubleSide });
      // Кованая кромка и заклёпки по нижнему краю
      const rim = (a: number, off: number): V3 => [Math.sin(a) * Math.cos(y2) * (r + off), Math.sin(y2) * (r + off) * 1.02, Math.cos(a) * Math.cos(y2) * (r + off)];
      const A0 = -Math.PI / 2 - Math.PI * 0.625;
      add(pad, tube(`trPadR|${k}`, Array.from({ length: 13 }, (_, i): V3 => rim(A0 + (i / 12) * Math.PI * 1.25, 0.006)), 0.0095, 0.0095, 6, 30), 0x9a7a3a, { metal: 0.85, rough: 0.4 });
      if (fine()) for (let i = 0; i < 7; i++) {
        const a = A0 + ((i + 0.5) / 7) * Math.PI * 1.25, e = y2 + 0.16;
        add(pad, G.sphere(0.0125, 8, 6), 0xa8b0b8, { ...iron, pos: [Math.sin(a) * Math.cos(e) * (r + 0.011), Math.sin(e) * (r + 0.011) * 1.02, Math.cos(a) * Math.cos(e) * (r + 0.011)] });
      }
    };
    plateAt(0, 0.2, 1.5, 0.35);
    plateAt(1, 0.19, 0.5, 0.0);
    plateAt(2, 0.18, 0.15, -0.38);
    for (const [az, el, l] of [[-1.57, 1.0, 0.16], [-1.0, 0.75, 0.12], [-2.14, 0.75, 0.12], [-1.57, 0.5, 0.13]]) {
      const d: V3 = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
      add(pad, horn(`trPadS|${az}|${el}`, [[d[0] * 0.19, d[1] * 0.19, d[2] * 0.19], [d[0] * (0.2 + l * 0.5), d[1] * (0.2 + l * 0.5) + 0.01, d[2] * (0.2 + l * 0.5)], [d[0] * (0.2 + l), d[1] * (0.2 + l) + 0.035, d[2] * (0.2 + l)]], 0.032, 0.002, { base: 0x3a3e44, tip: 0xc4ccd4, seg: 10 }), 0xffffff, { metal: 0.85, rough: 0.35 });
    }
    if (fine()) add(pad, furRing('trPadFur', 0.165, 34, 0.13, 0.036, { flare: 0.3, jitter: 0.8, seed: 15 }), 0x74645a, { ...fur, pos: [0, -0.03, 0] });
  }
  // Наручи: кожа, железные обручи с шипами; обмотка голеней
  for (const [el, s] of [[elbowL, -1], [elbowR, 1]] as const) {
    add(el, lathe('trBracer', [[0.104, -0.12], [0.115, -0.13], [0.112, -0.2], [0.098, -0.28], [0.09, -0.315], [0.079, -0.32]], 18), 0x4a3020, { ...leather, pos: [s * 0.006, 0, 0.004], side: THREE.DoubleSide });
    for (const [y, r] of [[-0.15, 0.114], [-0.285, 0.098]]) {
      add(el, lathe(`trRing|${r}`, [[r, -0.018], [r + 0.012, -0.013], [r + 0.012, 0.013], [r, 0.018]], 18), 0x6e757c, { ...iron, pos: [s * 0.006, y, 0.004] });
      if (fine() && r > 0.1) for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        add(el, horn('trStud', [[0, 0, 0], [0, 0, 0.022], [0, 0, 0.048]], 0.015, 0.001, { base: 0x3a3e44, tip: 0xc4ccd4, seg: 6 }), 0xffffff, { pos: [s * 0.006 + Math.sin(a) * (r + 0.008), y, 0.004 + Math.cos(a) * (r + 0.008)], rot: [0, a, 0], metal: 0.85, rough: 0.35 });
      }
    }
  }
  for (const [kn, s] of [[kneeL, -1], [kneeR, 1]] as const) {
    const pts: V3[] = [];
    for (let i = 0; i <= 44; i++) {
      const t = i / 44, a = t * Math.PI * 2 * 5.5;
      const r = 0.112 - 0.012 * t + 0.016 * Math.max(0, -Math.cos(a)) * (1 - t);
      pts.push([s * 0.012 + Math.sin(a) * r, -0.07 - t * 0.16, Math.cos(a) * r - 0.005]);
    }
    add(kn, tube(`trWrapL|${s}`, pts, 0.0105, 0.0105, 5, 90), 0x9a8258);
  }
  // Когти на ногах и на левой лапе
  const claw = { base: 0x2e2620, tip: 0x8a7a64, seg: 8 };
  for (const [kn, s] of [[ankleL, -1], [ankleR, 1]] as const) for (let i = 0; i < 4; i++) {
    const x = s * (0.13 + i * 0.062 - 0.18), y = 0.045 - 0.41 + SHIN, z = 0.262 - i * i * 0.012;
    add(kn, horn(`trToe|${s}|${i}`, [[x, y, z], [x, y + 0.004, z + 0.035], [x, y - 0.022, z + 0.062]], 0.019, 0.002, claw), 0xffffff, { rough: 0.4 });
  }
  const un = (p: V3): V3 => {
    // Из координат тела (рука разведена) в координаты кости кисти
    const x = p[0] - SX, y = p[1] - SY, c = Math.cos(SPREAD), s = Math.sin(SPREAD);
    return [x * c + y * s, -x * s + y * c + UP + FORE + 0.075, p[2]];
  };
  FINGERS.forEach((f, i) => {
    const b = un(f.b), c = un(f.c), d = new THREE.Vector3(...c).sub(new THREE.Vector3(...b)).normalize();
    const p = (k: number, dx = 0): V3 => [-(c[0] + d.x * k + dx), c[1] + d.y * k, c[2] + d.z * k];
    add(handL, horn(`trFing|${i}`, [p(0.012), p(0.045, -0.006), p(0.072, -0.02)], 0.017, 0.002, claw), 0xffffff, { rough: 0.4 });
  });

  const weapon = ogre ? buildClub() : buildTrollHammer();
  weapon.rotation.set(TILT, EDGE_TURN, 0);
  weapon.userData.anim = true;
  // Молот прячется, пока летит, — склеивается отдельно
  if (!ogre) weapon.userData.ownMesh = true;
  handR.add(weapon);
  return {
    body, torso, head, jaw, armL, armR, legL, legR, handL, handR, kneeL, kneeR, ankleL, ankleR, elbowL, elbowR, thigh: 0.29, shin: SHIN, chestY: SY - HIP, weapon, pad,
    skinAt: (a, y, off = 0.01) => at(a, y * 0.9, off),
  };
}
