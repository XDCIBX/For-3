/** Лепка лат братьев-рыцарей: шлемы с прорезями и дыхалками, сабатоны из внахлёст лежащих пластин, латные кулаки. */
import * as THREE from 'three';
import { fbm3, noise3, sculpt, both, chips, Sculpture, type Clay, type V3 } from './sculpt';

const ss = THREE.MathUtils.smoothstep;
type Side = 'dawn' | 'dusk';
interface Tint { steel: number; steel2: number; trim: number }

/** Кованая сталь: разводы, грязь в стыках, вытертые светлые кромки. */
const forgedPaint = (dark: number) => (c: THREE.Color, x: number, y: number, z: number, _n: THREE.Vector3, open: number) => {
  const m = fbm3(x * 9, y * 9, z * 9);
  c.multiplyScalar(0.9 + m * 0.22);
  c.multiplyScalar(1 - dark * (1 - ss(open, 0.25, 0.9)));
  c.multiplyScalar(1 + 0.35 * ss(open, 1.0, 1.25));
};
const dents = (x: number, y: number, z: number) => fbm3(x * 12, y * 12, z * 12) * 0.0035 + chips(x, y, z, 7) * 0.0012;

// ------------------------------------------------------------------------------------------------------------------- шлем

function helmClay(side: Side, t: Tint, slits: boolean): Clay[] {
  const dawn = side === 'dawn';
  const c: Clay[] = [
    { a: [0, 0.27, -0.005], s: [0.232, 0.245, 0.262] },
    { a: [0, 0.07, -0.015], s: [0.218, 0.17, 0.236], k: 0.05 },
    // Назатыльник в две пластины
    { a: [0, -0.02, -0.12], s: [0.226, 0.07, 0.17], k: 0.03 },
    { a: [0, -0.075, -0.15], s: [0.238, 0.05, 0.18], k: 0.008 },
  ];
  // Забрало: выступает «клювом», по середине — ребро
  if (dawn) c.push({ a: [0, 0.1, 0.09], s: [0.212, 0.165, 0.185], k: 0.02 }, { a: [0, 0.12, 0.16], b: [0, 0.065, 0.31], r: 0.12, r2: 0.03, k: 0.08 });
  else c.push({ a: [0, 0.09, 0.08], s: [0.206, 0.19, 0.18], k: 0.02 }, { a: [0, 0.15, 0.17], b: [0, -0.045, 0.265], r: 0.105, r2: 0.034, k: 0.08 }, { a: [0, -0.03, 0.24], b: [0, -0.105, 0.225], r: 0.05, r2: 0.012, k: 0.05 });
  c.push({ a: [0, 0.2, 0.275], b: dawn ? [0, 0.075, 0.352] : [0, 0.02, 0.325], r: 0.014, r2: 0.012, k: 0.018, col: t.trim });
  // Гребень купола
  const ridge: V3[] = [[0, 0.3, 0.268], [0, 0.42, 0.2], [0, 0.505, 0.05], [0, 0.5, -0.1], [0, 0.4, -0.21], [0, 0.24, -0.262]];
  for (let i = 0; i < ridge.length - 1; i++) c.push({ a: ridge[i], b: ridge[i + 1], r: 0.02, k: 0.022, ...(dawn ? { col: t.trim } : {}) });
  // Надбровье: золотая дуга, у брата — злой излом
  const brow: V3[] = dawn ? [[0, 0.268, 0.285], [0.11, 0.285, 0.248], [0.2, 0.275, 0.135], [0.232, 0.24, 0.02]] : [[0, 0.238, 0.29], [0.1, 0.278, 0.252], [0.198, 0.318, 0.14], [0.24, 0.33, 0.0]];
  for (let i = 0; i < 3; i++) c.push(...both([{ a: brow[i], b: brow[i + 1], r: 0.021 - i * 0.002, r2: 0.019 - i * 0.002, k: 0.01, col: t.trim }]));
  // Петли забрала
  c.push(...both([{ a: [0.232, 0.215, 0.0], s: [0.022, 0.058, 0.058], k: 0.004, col: t.trim }, { a: [0.25, 0.215, 0.0], s: [0.016, 0.034, 0.034], k: 0.003, col: t.steel2 }, { a: [0.262, 0.215, 0.0], r: 0.015, k: 0.004, col: t.trim }]));
  // Вырез снизу под шею
  c.push({ a: [0, -0.17, 0], s: [0.17, 0.15, 0.17], k: 0.02, cut: true });
  if (slits) {
    c.push(...both([{ a: [0.092, dawn ? 0.236 : 0.238, 0.262], box: [0.062, 0.0125, 0.06], r: 0.005, rot: [0, 0.42, dawn ? 0.1 : 0.3], k: 0.005, cut: true, col: 0x000000 }]));
  }
  return c;
}

/** Насколько точка внутри пластины забрала (м): > 0 — на забрале, 0 — кромка. */
function visorEdge(side: Side, x: number, y: number, z: number): number {
  const a = Math.abs(Math.atan2(x, z));
  const top = side === 'dawn' ? 0.262 - a * 0.03 : 0.225 + a * 0.075;
  return Math.min(top - y, (1.3 - a - Math.max(0, 0.05 - y) * 1.6) * 0.23, y + 0.2);
}
export const twinHelm = (side: Side, t: Tint) => {
  const P = forgedPaint(0.75);
  return sculpt(`twin|helm|${side}`, () => helmClay(side, t, true), {
    cell: 0.0108, col: t.steel, uv: 2.2, ao: 0.6, reach: 0.045,
    // Забрало — отдельная пластина: ступенька по кромке
    bump: (x, y, z) => dents(x, y, z) + 0.011 * ss(visorEdge(side, x, y, z), -0.003, 0.006),
    paint: (c, x, y, z, n, open) => {
      P(c, x, y, z, n, open);
      const e = visorEdge(side, x, y, z);
      c.multiplyScalar(1 - 0.72 * Math.exp(-(((e + 0.004) / 0.0055) ** 2)) + 0.28 * Math.exp(-(((e - 0.012) / 0.006) ** 2)));
    },
  });
};

/** Дыхалки забрала: щели, лежащие на самой поверхности. [нижний конец, верхний конец]. */
export function twinBreaths(side: Side, t: Tint): [V3, V3][] {
  const S = new Sculpture(helmClay(side, t, false)), out: [V3, V3][] = [];
  const at = (a: number, y: number): V3 => {
    const r = S.hit(0, y, 0, Math.sin(a), 0, Math.cos(a), 0.6) + 0.007;
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const a = 0.3 + i * 0.135, m = (side === 'dawn' ? 0.118 : 0.085 + i * 0.013), h = 0.034 - Math.abs(i - 1.5) * 0.006;
    const k = side === 'dawn' ? 0 : 0.06;
    out.push([at(s * (a - k), m - h), at(s * (a + k), m + h)]);
  }
  return out;
}

/** Где сидит светящийся глаз: на дне прорези. */
export function twinEye(side: Side, t: Tint, s: number): { p: V3; ry: number; rz: number } {
  const S = new Sculpture(helmClay(side, t, false)), a = 0.36, y = side === 'dawn' ? 0.236 : 0.238;
  const r = S.hit(0, y, 0, Math.sin(a), 0, Math.cos(a), 0.5) - 0.026;
  return { p: [Math.sin(a) * r * s, y, Math.cos(a) * r], ry: 0.42 * s, rz: (side === 'dawn' ? 0.1 : 0.3) * s };
}

// --------------------------------------------------------------------------------------------------------------- сабатон

/** Высота и ширина стопы вдоль носка: z от пятки (−0,14) до острия. */
const TOE = 0.43;
export const sabaton = (t: Tint, side: Side) =>
  sculpt(`twin|sabaton|${side}`, () => {
    const c: Clay[] = [
      // Голенище и пятка
      { a: [0, 0.07, -0.01], b: [0, -0.07, -0.015], r: 0.124, r2: 0.128 },
      { a: [0, -0.1, -0.07], s: [0.112, 0.08, 0.115], k: 0.04 },
    ];
    // Шесть пластин внахлёст от подъёма к носку: каждая следующая ниже и уходит под прежнюю
    for (let i = 6; i >= 0; i--) {
      const u = i / 6, z = 0.02 + u * 0.27, w = 0.124 * (1 - u * u * 0.42), h = 0.148 * (1 - u * 0.62);
      c.push({ a: [0, -0.168, z], s: [w, h, 0.075], k: 0.007, col: i % 2 ? t.steel2 : t.steel });
      c.push({ a: [0, -0.168 + h * 0.99, z + 0.004], r: 0.012, k: 0.012, col: t.trim });
    }
    // Острый носок с окантовкой
    c.push({ a: [0, -0.135, 0.3], b: [0, -0.132, TOE], r: 0.052, r2: 0.012, k: 0.03, col: t.trim });
    c.push({ a: [0, 0.045, -0.01], s: [0.142, 0.018, 0.144], k: 0.006, col: t.trim });
    // Подошва плоская
    c.push({ a: [0, -0.268, 0.1], box: [0.3, 0.1, 0.6], r: 0.004, k: 0.008, cut: true });
    return c;
  }, { cell: 0.0155, col: t.steel, uv: 2.2, ao: 0.65, reach: 0.04, bump: dents, paint: forgedPaint(0.8) });

// ----------------------------------------------------------------------------------------------------------------- кулак

/** Латная рукавица, сжатая на рукояти (вдоль оси x): тыльная пластина, костяшки-шипы, фаланги в пластинах, большой палец. */
export const twinFist = (t: Tint, side: Side, s: number) =>
  sculpt(`twin|fist|${side}|${s}`, () => {
    const c: Clay[] = [{ a: [0, 0.05, -0.005], b: [0, -0.03, 0.0], r: 0.074, r2: 0.082 }];
    c.push({ a: [0, -0.035, -0.052], s: [0.092, 0.07, 0.04], k: 0.012, col: t.steel });
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.046, l = i === 0 || i === 3 ? 0.93 : 1;
      c.push({ a: [x, -0.092 * l, -0.045], b: [x, -0.128 * l, 0.022], r: 0.027, r2: 0.025, k: 0.008, col: t.steel });
      c.push({ a: [x, -0.125 * l, 0.03], b: [x, -0.082 * l, 0.076], r: 0.025, r2: 0.022, k: 0.006, col: t.steel2 });
      c.push({ a: [x, -0.07 * l, 0.079], b: [x, -0.02, 0.066], r: 0.0225, r2: 0.018, k: 0.006, col: t.steel });
      // Костяшка-шип
      c.push({ a: [x, -0.088 * l, -0.062], b: [x, -0.1 * l, -0.098], r: 0.017, r2: 0.004, k: 0.008, col: t.trim });
    }
    c.push({ a: [-0.085 * s, -0.015, -0.01], b: [-0.092 * s, -0.062, 0.05], r: 0.027, r2: 0.025, k: 0.02, col: t.steel2 });
    c.push({ a: [-0.092 * s, -0.062, 0.05], b: [-0.045 * s, -0.052, 0.103], r: 0.025, r2: 0.019, k: 0.006, col: t.steel });
    return c;
  }, { cell: 0.0125, col: t.steel2, uv: 3, ao: 0.7, reach: 0.03, bump: (x, y, z) => noise3(x * 30, y * 30, z * 30) * 0.0012, paint: forgedPaint(0.85) });
