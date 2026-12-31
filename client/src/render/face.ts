import * as THREE from 'three';
import { smoothNormals } from './anatomy';
import type { HeroClass } from '@game/shared';
import { DETAIL } from './detail';
import { surfRibbon } from './garments';
import { natural, part } from './toon';
import { memo } from './pace';
import { HEADS, type RealHead } from './realhead';

/**
 * Лица героев. Голова — одна лепка (`headGeo`): силуэт задаётся шириной и глубиной по высоте (скулы, челюсть,
 * подбородок), поверх — глазницы, надбровные дуги, нос с крыльями, губной валик, складки. Цвет — в вершинах:
 * румянец, тени в глазницах, щетина, ноздри. У каждого героя свой набор чисел `FACE[cls]` — свой характер.
 *
 * Глаз — настоящий шар в глазнице: белок, радужка с ободком, зрачок и блик; веки — оболочки вокруг шара. Верхнее
 * веко — своя кость: моргает, щурится в бою, распахивается от испуга.
 *
 * Всё в осях головы (радиус ≈ 0,4): x — вбок, y — вверх, z — вперёд. Детали на лице (губы, брови, шрамы, краска)
 * ложатся на поверхность по карте высот `faceZ`.
 */
export interface FaceSpec {
  skin: number;
  /** Множители ширины: виски, скулы, угол челюсти, подбородок. */
  temple: number;
  cheek: number;
  jaw: number;
  chin: number;
  /** Подбородок вперёд; выпуклость скул; впалость щёк. */
  chinOut: number;
  bone: number;
  hollow: number;
  brow: number;
  /** Нос: длина, выступ, ширина спинки, ширина крыльев, горбинка, кончик вверх (+) или вниз (−), «картошка». */
  nose: { len: number; out: number; w: number; ala: number; hump: number; up: number; ball?: number };
  /** Рот: полуширина, полнота губ, уголки вверх, цвет. */
  mouth: { w: number; full: number; smile: number; col: number; y: number };
  /** Глаза: место, размер, раскрытие (градусы вверх и вниз), наклон внешнего уголка, радужка, ресницы. */
  eye: { x: number; y: number; r: number; up: number; low: number; tilt: number; iris: number; iris2: number; lash: number; glow?: number; pupil?: number; white?: number };
  /** Брови: длина, толщина, изгиб, наклон к переносице, высота над глазом. */
  brows: { col: number; len: number; thick: number; arch: number; angle: number; lift: number };
  blush: number;
  noseRed: number;
  shadow: number;
  shadowCol: number;
  /** Щетина: сила и цвет. */
  stubble?: [number, number];
  /** Носогубные складки и мешки под глазами (возраст). */
  age: number;
  /** Ямка на подбородке. */
  cleft?: number;
}

export const FACE: Record<Exclude<HeroClass, 'werewolf'> | 'bandit', FaceSpec> = {
  // Рыцарь: открытое мужественное лицо, крепкая челюсть, лёгкая щетина, серо-голубые глаза
  warrior: {
    skin: 0xe0a880, temple: 1, cheek: 1.0, jaw: 1.06, chin: 1.16, chinOut: 0.02, bone: 0.016, hollow: 0.012, brow: 0.02,
    nose: { len: 0.2, out: 0.092, w: 0.026, ala: 0.021, hump: 0.006, up: 0 },
    mouth: { w: 0.098, full: 0.95, smile: 0.01, col: 0xb56a58, y: -0.252 },
    eye: { x: 0.137, y: 0.012, r: 0.079, up: 22, low: 17, tilt: 0.05, iris: 0x3d6f95, iris2: 0x9cc6de, lash: 0.8 },
    brows: { col: 0x4a2f1c, len: 0.17, thick: 0.03, arch: 0.014, angle: 0.13, lift: 0.082 },
    blush: 0.4, noseRed: 0.35, shadow: 0.24, shadowCol: 0x9a6650, stubble: [0.3, 0x6a5244], age: 0.12, cleft: 1,
  },
  // Маг: благородное старческое лицо, прямой нос с горбинкой, добрые голубые глаза
  mage: {
    skin: 0xe9ba9a, temple: 0.99, cheek: 0.97, jaw: 0.93, chin: 0.96, chinOut: 0.01, bone: 0.014, hollow: 0.006, brow: 0.02,
    nose: { len: 0.215, out: 0.104, w: 0.025, ala: 0.022, hump: 0.014, up: -0.006 },
    mouth: { w: 0.09, full: 0.8, smile: 0.012, col: 0xb8735f, y: -0.262 },
    eye: { x: 0.136, y: 0.012, r: 0.077, up: 20, low: 16, tilt: -0.06, iris: 0x2f78b4, iris2: 0x9cdcf4, lash: 0.35 },
    brows: { col: 0xf0ece4, len: 0.19, thick: 0.042, arch: 0.026, angle: 0.14, lift: 0.086 },
    blush: 0.6, noseRed: 0.6, shadow: 0.28, shadowCol: 0xa87462, age: 0.6,
  },
  // Лучник: юное красивое лицо, мягкий овал, большие зелёные глаза, веснушки
  archer: {
    skin: 0xf0be98, temple: 0.99, cheek: 0.985, jaw: 0.93, chin: 0.92, chinOut: 0.014, bone: 0.013, hollow: 0.004, brow: 0.008,
    nose: { len: 0.18, out: 0.076, w: 0.021, ala: 0.016, hump: -0.004, up: 0.008 },
    mouth: { w: 0.086, full: 1.12, smile: 0.018, col: 0xc46a5e, y: -0.246 },
    eye: { x: 0.137, y: 0.004, r: 0.086, up: 25, low: 18, tilt: 0.1, iris: 0x3c7c40, iris2: 0xa6d47a, lash: 1.05 },
    brows: { col: 0x6a3a1e, len: 0.165, thick: 0.022, arch: 0.02, angle: 0.14, lift: 0.09 },
    blush: 0.75, noseRed: 0.4, shadow: 0.16, shadowCol: 0xba7c62, age: 0,
  },
  // Вороний клинок: точёное лицо, высокие скулы, холодные синие глаза под прямыми бровями
  hunter: {
    skin: 0xdcb094, temple: 0.98, cheek: 0.95, jaw: 0.94, chin: 1.0, chinOut: 0.022, bone: 0.016, hollow: 0.012, brow: 0.018,
    nose: { len: 0.198, out: 0.086, w: 0.021, ala: 0.016, hump: 0.004, up: 0 },
    mouth: { w: 0.088, full: 0.92, smile: 0.002, col: 0x9a6258, y: -0.25 },
    eye: { x: 0.136, y: 0.01, r: 0.08, up: 19, low: 15, tilt: 0.15, iris: 0x2c62d8, iris2: 0xa8d0ff, lash: 1.1, glow: 1.25 },
    brows: { col: 0x17131a, len: 0.176, thick: 0.026, arch: 0.01, angle: 0.24, lift: 0.076 },
    blush: 0.12, noseRed: 0.15, shadow: 0.3, shadowCol: 0x7a5650, age: 0.1,
  },
  // Призыватель: смуглое лицо старого шамана, лиловый огонь в глазах
  summoner: {
    skin: 0xa87d62, temple: 0.98, cheek: 1.0, jaw: 0.9, chin: 0.93, chinOut: 0.014, bone: 0.018, hollow: 0.012, brow: 0.022,
    nose: { len: 0.212, out: 0.1, w: 0.027, ala: 0.027, hump: 0.01, up: -0.008 },
    mouth: { w: 0.092, full: 0.9, smile: 0.0, col: 0x7e4c42, y: -0.258 },
    eye: { x: 0.136, y: 0.01, r: 0.078, up: 20, low: 16, tilt: 0.06, iris: 0x8f3cf0, iris2: 0xe8b8ff, lash: 0.8, glow: 1.5 },
    brows: { col: 0x9a968f, len: 0.178, thick: 0.034, arch: 0.014, angle: 0.16, lift: 0.082 },
    blush: 0.2, noseRed: 0.2, shadow: 0.4, shadowCol: 0x5a3834, age: 0.55,
  },
  // Гном: широкое румяное лицо, нос картошкой, живые карие глаза
  dwarf: {
    skin: 0xe2a07a, temple: 1.04, cheek: 1.12, jaw: 1.18, chin: 1.3, chinOut: 0.012, bone: 0.026, hollow: 0, brow: 0.03,
    nose: { len: 0.185, out: 0.108, w: 0.034, ala: 0.036, hump: 0, up: 0.006, ball: 1.75 },
    mouth: { w: 0.105, full: 1.05, smile: 0.016, col: 0xb2645a, y: -0.268 },
    eye: { x: 0.148, y: 0.016, r: 0.077, up: 20, low: 16, tilt: -0.02, iris: 0x74481f, iris2: 0xd69a55, lash: 0.5 },
    brows: { col: 0xa8481e, len: 0.196, thick: 0.05, arch: 0.014, angle: 0.1, lift: 0.084 },
    blush: 0.8, noseRed: 0.8, shadow: 0.26, shadowCol: 0xa05c46, age: 0.35,
  },
  // Разбойник (brutes.ts): прежнее лицо воина
  bandit: null!,
};
FACE.bandit = structuredClone(FACE.warrior);

/** Настоящая голова героя (realhead.ts), если она загружена. */
const real = (cls: string): RealHead | undefined => HEADS[cls as keyof typeof HEADS];
/** Подставить в описание лица места глаз и рта настоящей головы: по ним ставят брови, бороды, знаки путей. */
export function fitFace(cls: Exclude<HeroClass, 'werewolf'>, h: RealHead) {
  const f = FACE[cls];
  const e = h.eyes[0];
  f.skin = parseInt(h.skin.slice(1), 16);
  Object.assign(f.eye, { x: Math.abs(e[0]), y: e[1], r: e[3] });
  Object.assign(f.mouth, { w: h.mw, y: h.my });
  f.cheek = 1;
}
/** Поверхность черепа героя: своя лепка или настоящая голова. */
const pointer = (cls: keyof typeof FACE) => {
  const h = real(cls);
  return h ? h.point : (phi: number, y: number, out: THREE.Vector3) => headPoint(FACE[cls], phi, y, out);
};
export const idOf = (cls: keyof typeof FACE) => real(cls)?.id ?? cls;

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  return memo(cache, `${DETAIL.level}|${key}`, make);
}
/** Число сегментов по уровню качества. */
const lod = (a: number, b: number, c: number) => (DETAIL.level === 1 ? a : DETAIL.level === 2 ? b : c);

const gs = (x: number, s: number) => Math.exp(-((x / s) ** 2));
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Плавная кривая по точкам [y, значение] (y по убыванию): кубический сплайн без «ступенек» у опорных точек. */
export function curve(keys: [number, number][], y: number): number {
  const n = keys.length;
  if (y >= keys[0][0]) return keys[0][1];
  if (y <= keys[n - 1][0]) return keys[n - 1][1];
  let i = 1;
  while (y < keys[i][0]) i++;
  const [ya, va] = keys[i - 1];
  const [yb, vb] = keys[i];
  const h = yb - ya;
  const slope = (k: number) => (k <= 0 || k >= n - 1 ? 0 : (keys[k + 1][1] - keys[k - 1][1]) / (keys[k + 1][0] - keys[k - 1][0]));
  const t = (y - ya) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * va + (t3 - 2 * t2 + t) * h * slope(i - 1) + (-2 * t3 + 3 * t2) * vb + (t3 - t2) * h * slope(i);
}

const H = 0.455;
/** Нос: место кончика по высоте. */
const noseTip = (f: FaceSpec) => f.eye.y + 0.045 - f.nose.len + f.nose.up;

/** Выступ носа вперёд над лицом в точке (x, y): спинка от переносицы, круглый кончик, крылья, перегородка. */
function noseBump(f: FaceSpec, x: number, y: number): number {
  const n = f.nose;
  const top = f.eye.y + 0.05;
  const tip = noseTip(f);
  const ax = Math.abs(x);
  const ball = n.ball ?? 1;
  const t = Math.min(1, Math.max(0, (top - y) / (top - tip)));
  // Под кончиком нос быстро уходит к губе
  const under = smooth(tip - 0.05, tip + 0.002, y);
  const a = (0.012 + (n.out - 0.012) * Math.pow(t, 1.15) + n.hump * gs(t - 0.4, 0.22)) * under * smooth(top + 0.075, top - 0.035, y);
  // Спинка с плоской гранью: у переносицы уже, к кончику шире, скаты плавно сходят на щёки
  const w = n.w * (0.86 + 0.34 * t);
  const side = Math.max(0, ax - w * 0.42);
  let d = a * (0.8 * gs(side, w * 0.92) + 0.2 * gs(side, w * 2.3));
  // Кончик
  const tk = gs(y - tip - 0.002, 0.028 * (0.55 + 0.45 * ball));
  d += n.out * 0.17 * ball * tk * gs(ax, n.w * (0.75 + 0.35 * ball));
  // Крылья ноздрей и бороздка за ними
  const ay = tip - 0.012;
  const xa = n.w * 0.9 + n.ala * 0.62;
  d += n.out * 0.4 * gs(y - ay, 0.021) * gs(ax - xa, n.ala * 0.66);
  d -= 0.008 * gs(y - ay - 0.004, 0.024) * gs(ax - xa - n.ala * 1.15, 0.011);
  // Ноздри: ямки снизу
  d -= n.out * 0.16 * gs(y - (tip - 0.031), 0.009) * gs(ax - n.w * 0.78, 0.012);
  return d;
}

/** Контур губ в точке u (−1…1): [линия рта, верх, низ]. */
export function lipLine(f: FaceSpec, u: number): [number, number, number] {
  const m = f.mouth;
  const au = Math.abs(u);
  const end = Math.pow(Math.max(0, 1 - au ** 2.2), 0.7);
  const mid = m.y + m.smile * au ** 2 * 1.2 - 0.0035 * gs(u, 0.2) + 0.002 * gs(au - 0.35, 0.2);
  // «Лук» верхней губы: ямка посередине, два бугорка, к уголкам сходит плавно
  const up = 0.022 * m.full * end * (1 - 0.26 * gs(u, 0.15)) * (1 - 0.18 * au);
  const lo = 0.0275 * m.full * Math.pow(Math.max(0, 1 - au ** 2), 0.62) * (0.9 + 0.1 * gs(u, 0.5));
  return [mid, up, lo];
}

/** Точка поверхности головы: phi — долгота (0 — лицо), y — высота. */
function headPoint(f: FaceSpec, phi: number, y: number, out: THREE.Vector3): THREE.Vector3 {
  const e = Math.sqrt(Math.max(0, 1 - (y / H) ** 2));
  const jw = (f.cheek + f.jaw) / 2;
  const jc = (f.jaw + f.chin) / 2;
  const mw = curve([[0.42, 1.0], [0.3, 1.02], [0.2, 0.99 * f.temple], [0.09, 0.955 * f.temple], [0, 0.94 * (f.temple + f.cheek) * 0.5], [-0.08, 0.94 * f.cheek], [-0.16, 0.925 * jw], [-0.24, 0.92 * f.jaw], [-0.31, 0.875 * f.jaw], [-0.37, 0.8 * jc], [-0.42, 0.74 * f.chin], [-0.445, 0.72 * f.chin]], y);
  const mf = curve([[0.42, 1.02], [0.3, 1.05], [0.2, 1.045], [0.12, 1.005], [0.03, 0.93], [-0.08, 0.925], [-0.16, 0.985], [-0.25, 1.12], [-0.31, 1.24], [-0.37, 1.52], [-0.42, 2.0], [-0.445, 2.5]], y);
  const mb = curve([[0.42, 1.0], [0.1, 1.03], [-0.1, 0.96], [-0.24, 0.82], [-0.36, 0.72], [-0.43, 0.7]], y);
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  // Спереди лицо площе (лоб, скулы), к подбородку — круглее
  const p = 0.86 + 0.1 * smooth(-0.2, -0.38, y);
  let x = 0.362 * e * mw * Math.sign(s) * Math.pow(Math.abs(s), p);
  let z = c > 0 ? 0.4 * e * mf * Math.pow(c, p + 0.06) : -0.425 * e * mb * Math.pow(-c, p + 0.04);
  if (c > 0) {
    const ax = Math.abs(x);
    const front = smooth(0, 0.4, c);
    const E = f.eye;
    const ey = E.y;
    // Глазница: мягкая чаша, глубже у переносицы и под бровью; за внешним уголком — височная впадина
    z -= front * (0.034 * gs(ax - E.x, 0.078) * gs(y - ey - 0.004, 0.052) + 0.02 * gs(ax - 0.066, 0.03) * gs(y - ey - 0.022, 0.034));
    z -= 0.01 * front * gs(ax - 0.27, 0.05) * gs(y - ey - 0.075, 0.06);
    // Надбровная дуга: от переносицы к виску, внешний конец чуть выше и слабее
    const by = ey + f.brows.lift - 0.006 + 0.1 * Math.max(0, ax - 0.06);
    z += f.brow * front * gs(y - by, 0.027) * smooth(0.012, 0.06, ax) * gs(Math.max(0, ax - 0.13), 0.075);
    z += f.brow * 0.35 * front * gs(ax, 0.045) * gs(y - ey - 0.085, 0.035);
    // Лобные бугры — едва заметные
    z += 0.006 * front * gs(ax - 0.1, 0.075) * gs(y - 0.215, 0.05);
    // Скулы, «яблочки» щёк, впалость под скулой
    const cb = gs(y - ey + 0.092, 0.042) * gs(ax - 0.235, 0.07);
    z += f.bone * 1.1 * front * cb;
    x += Math.sign(x) * f.bone * 0.35 * cb;
    z += 0.013 * front * gs(ax - 0.148, 0.062) * gs(y - ey + 0.125, 0.05);
    const hl = gs(y - ey + 0.215, 0.062) * gs(ax - 0.222, 0.06);
    z -= f.hollow * hl;
    x -= Math.sign(x) * f.hollow * 0.3 * hl;
    // Рот: выпуклость зубной дуги, ложбинка с гребешками, губы, ямка под нижней губой
    const my = f.mouth.y;
    const tip = noseTip(f);
    z += 0.018 * gs(ax, 0.105) * gs(y - my - 0.006, 0.055);
    const pm = (my + tip - 0.03) / 2 + 0.006;
    z += (0.0055 * gs(ax - 0.017, 0.009) - 0.0055 * gs(ax, 0.009)) * gs(y - pm, 0.024);
    const u = x / f.mouth.w;
    if (Math.abs(u) < 1.15) {
      const [mid, up, lo] = lipLine(f, Math.max(-1, Math.min(1, u)));
      const end = smooth(1.12, 0.55, Math.abs(u));
      const du = y - mid;
      if (up > 0.001) z += 0.0115 * f.mouth.full * end * gs(du - up * 0.55, 0.0135);
      if (lo > 0.001) z += 0.0165 * f.mouth.full * end * gs(du + lo * 0.52, 0.0165);
      z -= 0.0085 * end * gs(du, 0.0055);
    }
    // Ямочки уголков рта
    z -= 0.006 * gs(ax - f.mouth.w * 1.06, 0.014) * gs(y - my - f.mouth.smile, 0.016);
    z -= 0.013 * gs(ax, 0.075) * gs(y - my + 0.058, 0.019);
    // Подбородок
    z += (0.012 + f.chinOut) * gs(ax, 0.078 * f.chin) * gs(y - my + 0.122, 0.046);
    if (f.cleft) z -= 0.006 * f.cleft * gs(ax, 0.009) * gs(y - my + 0.128, 0.026);
    // Возраст: носогубная складка и мешок под глазом
    const ny = tip;
    const k = Math.min(1, Math.max(0, (ny - y + 0.01) / (ny - my + 0.02)));
    const nx = f.nose.w + f.nose.ala + 0.022 + k * 0.058;
    const fold = 0.25 + f.age;
    z -= 0.0065 * fold * gs(ax - nx, 0.011) * smooth(ny + 0.028, ny, y) * smooth(my - 0.035, my + 0.012, y);
    z += 0.004 * fold * gs(ax - nx - 0.022, 0.02) * smooth(ny + 0.03, ny, y) * smooth(my - 0.04, my + 0.01, y);
    if (f.age > 0) z += 0.005 * f.age * gs(ax - E.x, 0.06) * gs(y - ey + 0.07, 0.013);
    z += noseBump(f, x, y) * front;
  }
  // Нижний край челюсти поднимается от подбородка к уху — в профиль у головы есть настоящая челюсть
  const lift = 0.155 * smooth(-0.13, -0.42, y) * smooth(0.27, -0.06, z);
  return out.set(x, y + lift, z);
}

/** Долгота по доле u (−1…1): сетка гуще спереди. */
const phiAt = (u: number) => Math.PI * Math.sign(u) * (0.4 * Math.abs(u) + 0.6 * Math.abs(u) ** 2.3);
/** Высота по доле t (0 — низ, 1 — макушка): сетка гуще на уровне глаз–рта. */
const LA = 0.56;
const LT = 0.4;
const latAt = (t: number) => H * Math.sin(-Math.PI / 2 + Math.PI * (t - (LA * (Math.sin(2 * Math.PI * (t - LT)) + Math.sin(2 * Math.PI * LT))) / (2 * Math.PI)));

/** Место точки лица (x, y) в развёртке головы (u, v от 0 до 1) — чтобы рисовать на коже по координатам лица. */
export function faceUV(cls: keyof typeof FACE): (x: number, y: number) => [number, number] {
  const f = FACE[cls];
  const p = new THREE.Vector3();
  return (x, y) => {
    let a = 0;
    let b = 1;
    for (let i = 0; i < 18; i++) {
      const m = (a + b) / 2;
      if (latAt(m) < y) a = m;
      else b = m;
    }
    const v = (a + b) / 2;
    const ax = Math.abs(x);
    a = 0;
    b = 0.72;
    for (let i = 0; i < 16; i++) {
      const m = (a + b) / 2;
      headPoint(f, phiAt(m), y, p);
      if (p.x < ax) a = m;
      else b = m;
    }
    return [((Math.sign(x) || 1) * ((a + b) / 2) + 1) / 2, v];
  };
}

/** Точка кожи и нормаль по долготе и высоте (0 — лицо, ±π — затылок): для линии роста волос. */
export function skinAt(cls: keyof typeof FACE, phi: number, y: number): { p: THREE.Vector3; n: THREE.Vector3 } {
  const at = pointer(cls);
  const p = at(phi, y, new THREE.Vector3());
  const a = at(phi + 0.02, y, new THREE.Vector3()).sub(p);
  const b = at(phi, Math.min(0.45, y + 0.01), new THREE.Vector3()).sub(p);
  const n = a.cross(b).normalize();
  return { p, n };
}

/** Лепка головы: сетка гуще спереди и на уровне глаз–рта. Цвет — в вершинах, рисунок кожи — `skinTex`. */
export function headGeo(cls: keyof typeof FACE): THREE.BufferGeometry {
  return cached(`head|${idOf(cls)}`, () => {
    const f = FACE[cls];
    const at = pointer(cls);
    const nu = lod(34, 76, 100);
    const nv = lod(28, 62, 84);
    const pos: number[] = [];
    const uv: number[] = [];
    const v = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) {
      const y = latAt(j / nv);
      for (let i = 0; i <= nu; i++) {
        at(phiAt((i / nu) * 2 - 1), y, v);
        pos.push(v.x, v.y, v.z);
        uv.push(i / nu, j / nv);
      }
    }
    const idx: number[] = [];
    const W = nu + 1;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const p = j * W + i;
        idx.push(p, p + 1, p + W, p + 1, p + W + 1, p + W);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    smoothNormals(g);
    // Шов на затылке: нормали краёв — общие
    const nr = g.attributes.normal;
    for (let j = 0; j <= nv; j++) {
      const p = j * W;
      const q = p + nu;
      v.set(nr.getX(p) + nr.getX(q), nr.getY(p) + nr.getY(q), nr.getZ(p) + nr.getZ(q)).normalize();
      nr.setXYZ(p, v.x, v.y, v.z);
      nr.setXYZ(q, v.x, v.y, v.z);
    }
    paint(g, f, W);
    return g;
  });
}

const C = (hex: number) => natural(new THREE.Color(hex));
/** Кожа чуть теплее, чем в палитре: дневной свет холодит. */
const CS = (hex: number) => C(hex).multiply(new THREE.Color(1.03, 0.965, 0.91));

/**
 * Цвет кожи: лоб теплее и светлее, щёки, нос и подбородок румяные, челюсть холоднее. Впадины (крылья носа, складки,
 * под губой, глазницы) сами темнеют и краснеют — по кривизне лепки, выпуклости чуть светлее.
 */
function paint(g: THREE.BufferGeometry, f: FaceSpec, W: number) {
  const p = g.attributes.position;
  const nr = g.attributes.normal;
  const col = new Float32Array(p.count * 3);
  const base = CS(f.skin);
  const red = CS(f.skin).multiply(new THREE.Color(1.05, 0.66, 0.58));
  const warm = CS(f.skin).multiply(new THREE.Color(1.04, 1.0, 0.92));
  const cool = CS(f.skin).multiply(new THREE.Color(0.93, 0.95, 0.97));
  const deep = CS(f.skin).multiply(new THREE.Color(0.74, 0.5, 0.42));
  const dark = C(f.shadowCol);
  const stub = f.stubble ? C(f.stubble[1]) : base;
  const c = new THREE.Color();
  const tip = noseTip(f);
  const my = f.mouth.y;
  const E = f.eye;
  // Кривизна: насколько соседи выше (+) или ниже (−) касательной плоскости; окно в 2 ячейки
  const cur = new Float32Array(p.count);
  const rows = p.count / W;
  const st = DETAIL.level === 1 ? 1 : 2;
  for (let j = st; j < rows - st; j++)
    for (let i = st; i < W - st; i++) {
      const o = j * W + i;
      let sum = 0;
      let len = 0;
      for (const q of [o - st, o + st, o - st * W, o + st * W]) {
        const dx = p.getX(q) - p.getX(o);
        const dy = p.getY(q) - p.getY(o);
        const dz = p.getZ(q) - p.getZ(o);
        const l = Math.hypot(dx, dy, dz) || 1;
        sum += (dx * nr.getX(o) + dy * nr.getY(o) + dz * nr.getZ(o)) / l;
        len++;
      }
      cur[o] = sum / len;
    }
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const ax = Math.abs(x);
    c.copy(base);
    const fr = smooth(-0.05, 0.12, z);
    if (fr > 0) {
      c.lerp(warm, 0.7 * fr * smooth(0.08, 0.2, y));
      c.lerp(cool, 0.6 * fr * smooth(-0.18, -0.3, y));
      c.lerp(red, 0.55 * f.blush * fr * gs(ax - 0.19, 0.085) * gs(y - E.y + 0.13, 0.05));
      c.lerp(red, 0.6 * f.noseRed * fr * gs(ax, 0.05) * gs(y - tip, 0.045));
      c.lerp(red, 0.3 * f.blush * fr * gs(ax, 0.07) * gs(y - my + 0.13, 0.045));
      // Тень глазницы: гуще у переносицы и под бровью; под глазом — тонкая
      c.lerp(dark, f.shadow * fr * gs(ax - E.x + 0.012, 0.085) * gs(y - E.y - 0.036, 0.034));
      c.lerp(dark, f.shadow * 0.3 * fr * gs(ax - E.x + 0.02, 0.06) * gs(y - E.y + 0.062, 0.02));
      if (f.stubble) {
        const line = -0.16 - 0.1 * smooth(0.3, 0.12, ax);
        const jawM = smooth(line + 0.04, line - 0.06, y) * (1 - gs(ax, f.mouth.w * 1.05) * gs(y - my, 0.03));
        const must = gs(ax, 0.09) * gs(y - (tip - 0.04 + my) / 2 - 0.004, 0.018);
        c.lerp(stub, f.stubble[0] * fr * Math.max(jawM, must * 0.9));
      }
    }
    const k = cur[i];
    if (k > 0) c.lerp(deep, Math.min(0.62, k * 2.1 * Math.max(0.25, fr)));
    else c.multiplyScalar(1 + Math.min(0.07, -k * 0.22) * fr);
    // Под челюстью и на шее — тень
    c.lerp(deep, 0.4 * smooth(-0.25, -0.85, nr.getY(i)) * smooth(-0.18, -0.34, y));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

const maps = new Map<string, Float32Array>();
const MN = 112;
const MX = 0.42;
const MY = 0.47;
/** Высота лица z в точке (x, y): карта, снятая с самой лепки, — чтобы детали ложились точно на неё. */
export function faceZ(cls: keyof typeof FACE): (x: number, y: number) => number {
  const key = `${DETAIL.level}|${idOf(cls)}`;
  let m = maps.get(key);
  if (!m) {
    m = new Float32Array(MN * MN).fill(-1);
    const g = real(cls)?.geo() ?? headGeo(cls);
    const p = g.attributes.position;
    const ix = g.index!;
    const tx = (x: number) => ((x + MX) / (2 * MX)) * (MN - 1);
    const ty = (y: number) => ((y + MY) / (2 * MY)) * (MN - 1);
    for (let t = 0; t < ix.count; t += 3) {
      const [a, b, c] = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)];
      if (Math.max(p.getZ(a), p.getZ(b), p.getZ(c)) < 0) continue;
      const [x0, y0, z0, x1, y1, z1, x2, y2, z2] = [tx(p.getX(a)), ty(p.getY(a)), p.getZ(a), tx(p.getX(b)), ty(p.getY(b)), p.getZ(b), tx(p.getX(c)), ty(p.getY(c)), p.getZ(c)];
      const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(den) < 1e-9) continue;
      for (let j = Math.max(0, Math.ceil(Math.min(y0, y1, y2))); j <= Math.min(MN - 1, Math.floor(Math.max(y0, y1, y2))); j++)
        for (let i = Math.max(0, Math.ceil(Math.min(x0, x1, x2))); i <= Math.min(MN - 1, Math.floor(Math.max(x0, x1, x2))); i++) {
          const l0 = ((y1 - y2) * (i - x2) + (x2 - x1) * (j - y2)) / den;
          const l1 = ((y2 - y0) * (i - x2) + (x0 - x2) * (j - y2)) / den;
          const l2 = 1 - l0 - l1;
          if (l0 < -0.001 || l1 < -0.001 || l2 < -0.001) continue;
          const z = l0 * z0 + l1 * z1 + l2 * z2;
          if (z > m[j * MN + i]) m[j * MN + i] = z;
        }
    }
    maps.set(key, m);
  }
  const map = m;
  return (x, y) => {
    const fx = Math.min(MN - 1.001, Math.max(0, ((x + MX) / (2 * MX)) * (MN - 1)));
    const fy = Math.min(MN - 1.001, Math.max(0, ((y + MY) / (2 * MY)) * (MN - 1)));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const at = (a: number, b: number) => Math.max(0, map[b * MN + a]);
    const u = fx - i;
    const w = fy - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w;
  };
}

/** Лента по лицу: шрам, морщина, боевая раскраска. */
export function faceRibbon(cls: keyof typeof FACE, key: string, pts: [number, number][], w: number, off = 0.004, n = 14): THREE.BufferGeometry {
  return surfRibbon(`face|${idOf(cls)}|${key}`, pts, w, faceZ(cls), off, n);
}

/**
 * Бровь: тонкая подложка по надбровной дуге и волоски поверх — у переносицы растут вверх, к виску ложатся вдоль. Опора (0, 0, 0) — у переносицы, чтобы бровь хмурилась поворотом.
 */
export function browPiece(cls: keyof typeof FACE, side: number): { geo: THREE.BufferGeometry; at: [number, number, number] } {
  const f = FACE[cls];
  const b = f.brows;
  const zf = faceZ(cls);
  const x0 = f.eye.x - b.len * 0.52;
  const y0 = f.eye.y + b.lift;
  const at: [number, number, number] = [side * x0, y0, zf(side * x0, y0)];
  const geo = cached(`brow|${idOf(cls)}|${side}`, () => {
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const base = C(b.col);
    const P = (t: number): [number, number] => [x0 + b.len * t, y0 + b.angle * b.len * t + b.arch * Math.sin(Math.min(1, t * 1.2) * Math.PI) - 0.034 * Math.max(0, t - 0.6) ** 1.3];
    const thick = (t: number) => b.thick * (0.55 + 0.45 * smooth(0, 0.22, t)) * (1 - 0.86 * smooth(0.42, 1, t));
    // Подложка — тонкая тень волос, края сходят на нет
    const n = lod(7, 14, 18);
    const ring = 4;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const [x, y] = P(t);
      const h = thick(t) * 0.4;
      for (let r = 0; r <= ring; r++) {
        const q = (r / ring) * 2 - 1;
        const [px, py] = [x, y - q * h];
        pos.push(side * px - at[0], py - at[1], zf(side * px, py) - 0.001 + (1 - q * q) * b.thick * 0.16 - at[2]);
        const k = 0.8 + 0.12 * (1 - q * q);
        col.push(base.r * k, base.g * k, base.b * k);
      }
    }
    const R = ring + 1;
    for (let i = 0; i < n; i++)
      for (let r = 0; r < ring; r++) {
        const p = i * R + r;
        if (side > 0) idx.push(p, p + 1, p + R, p + 1, p + R + 1, p + R);
        else idx.push(p, p + R, p + 1, p + 1, p + R, p + R + 1);
      }
    // Волоски: у переносицы растут вверх, к виску ложатся вдоль брови; два ряда внахлёст, у каждого изгиб и свой тон
    const m = lod(12, 34, 54);
    let sd = 5 + cls.length;
    const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < m; i++) {
      const t = Math.min(0.99, (i + 0.5) / m);
      const [x, y] = P(t);
      const h = thick(t);
      const row = i % 3;
      // Корень — внизу, посередине или у верхнего края
      const rx = x + (rnd() - 0.5) * 0.008;
      const ry = y + h * [-0.42, -0.1, 0.24][row] + (rnd() - 0.5) * h * 0.2;
      const dir = (row === 2 ? 0.2 : 1.25) * (1 - smooth(0.02, 0.5, t)) + (row === 2 ? -0.35 : 0.42) * smooth(0.1, 0.6, t) + b.angle * 0.6 + (rnd() - 0.5) * 0.25;
      const L = (0.017 + b.thick * 0.42) * (0.8 + rnd() * 0.45) * (1 - 0.25 * t);
      const w = 0.0022 + b.thick * 0.055;
      const tone = 0.86 + rnd() * 0.5;
      const s0 = pos.length / 3;
      const steps = lod(1, 2, 3);
      for (let k = 0; k <= steps; k++) {
        const u = k / steps;
        const a = dir - 0.55 * u * u;
        const [cx, cy] = [rx + Math.cos(a) * L * u, ry + Math.sin(a) * L * u];
        const z = zf(side * cx, cy) + 0.0015 + b.thick * (0.1 + 0.2 * Math.sin(u * Math.PI)) - at[2];
        const hw = w * (1 - u) + 0.0004;
        const [nx, ny] = [-Math.sin(a) * hw, Math.cos(a) * hw];
        pos.push(side * (cx + nx) - at[0], cy + ny - at[1], z, side * (cx - nx) - at[0], cy - ny - at[1], z);
        const q = tone * (0.85 + 0.35 * u);
        for (let c2 = 0; c2 < 2; c2++) col.push(base.r * q, base.g * q, base.b * q);
        if (k) {
          const p = s0 + (k - 1) * 2;
          if (side > 0) idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
          else idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
  return { geo, at };
}

/** Ухо: раковина с завитком, козелком и мочкой; `point` — вытянутый острый кончик (эльф, охотник). */
export function earGeo(cls: keyof typeof FACE, point = 0): THREE.BufferGeometry {
  return cached(`ear|${idOf(cls)}|${point}`, () => {
    const f = FACE[cls];
    const nr = lod(4, 7, 9);
    const na = lod(12, 22, 28);
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const base = CS(f.skin);
    const red = C(f.skin).multiply(new THREE.Color(1.04, 0.66, 0.6));
    const c = new THREE.Color();
    // Плоская чаша: x — толщина (наружу), y — вверх, z — вперёд (−z — к затылку)
    const outline = (a: number): [number, number] => {
      const s = Math.sin(a);
      const cc = Math.cos(a);
      let y = s * (s > 0 ? 0.088 : 0.078);
      let z = -cc * (0.052 + 0.012 * Math.max(0, s));
      if (s < 0) z *= 1 + s * 0.35;
      const up = Math.max(0, s) ** 3;
      y += up * point * 0.2;
      z -= up * point * 0.09;
      return [y, z];
    };
    for (let j = 0; j <= nr; j++) {
      const r = j / nr;
      for (let i = 0; i <= na; i++) {
        const a = (i / na) * Math.PI * 2;
        const [oy, oz] = outline(a);
        // Завиток по краю выше, чаша впалая, козелок спереди
        const helix = gs(r - 0.86, 0.12);
        const bowl = gs(r - 0.42, 0.26);
        const anti = gs(r - 0.6, 0.1) * smooth(-0.3, 0.6, Math.cos(a));
        let x = 0.012 + 0.017 * helix - 0.012 * bowl + 0.007 * anti;
        if (r > 0.97) x = -0.006;
        pos.push(x, oy * r, oz * r);
        c.copy(base).lerp(red, 0.25 + 0.55 * bowl + 0.2 * helix * f.blush).multiplyScalar(1 - 0.32 * gs(r - 0.38, 0.2));
        col.push(c.r, c.g, c.b);
      }
    }
    const W = na + 1;
    for (let j = 0; j < nr; j++)
      for (let i = 0; i < na; i++) {
        const p = j * W + i;
        idx.push(p, p + 1, p + W, p + 1, p + W + 1, p + W);
      }
    // Задняя сторона — та же форма, вывернутая и чуть смещённая
    const n0 = pos.length / 3;
    for (let k = 0; k < n0; k++) {
      pos.push(Math.min(-0.006, pos[k * 3] * 0.3 - 0.012), pos[k * 3 + 1], pos[k * 3 + 2]);
      col.push(base.r, base.g, base.b);
    }
    const m = idx.length;
    for (let k = 0; k < m; k += 3) idx.push(idx[k] + n0, idx[k + 2] + n0, idx[k + 1] + n0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    smoothNormals(g);
    return g;
  });
}

export interface EyeRig {
  /** Неподвижная глазница; ball — глазное яблоко (взгляд), lid — верхнее веко (моргание). */
  root: THREE.Group;
  ball: THREE.Group;
  lid: THREE.Group;
  /** Поворот века, при котором глаз закрыт. */
  shut: number;
}

const DEG = Math.PI / 180;
const onBall = (r: number, az: number, el: number): [number, number, number] => [Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(az) * Math.cos(el) * r];

/** Сферический лоскут по сетке (n × m) с цветом в вершинах. */
function shellPatch(n: number, m: number, at: (u: number, v: number) => { p: [number, number, number]; c: THREE.Color }, flip = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const { p, c } = at(i / n, j / m);
      pos.push(...p);
      col.push(c.r, c.g, c.b);
    }
  const W = n + 1;
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const p = j * W + i;
      if (flip) idx.push(p, p + W, p + 1, p + 1, p + W, p + W + 1);
      else idx.push(p, p + 1, p + W, p + 1, p + W + 1, p + W);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  smoothNormals(g);
  return g;
}

export type EyeSpec = FaceSpec['eye'] & { skin: number; lidCol: number };

/**
 * Глаз в глазнице. `side` −1/+1; `z` — где центр глазного яблока. Свечение (`glow`) — просто яркость цвета больше
 * единицы: так радужка светится сама (и попадает в bloom), но не требует отдельной отрисовки.
 */
export function buildEye(key: string, e: EyeSpec, side: number, z: number): EyeRig {
  const vm = (g: THREE.BufferGeometry, rough: number) => {
    const m = part(g, 0xffffff, { vertexColors: true, rough, metal: 0, outline: false });
    m.userData.face = true;
    return m;
  };
  const root = new THREE.Group();
  root.position.set(side * e.x, e.y, z);
  root.rotation.set(0, side * 0.2, side * e.tilt);
  const ball = new THREE.Group();
  ball.userData.anim = true;
  const lid = new THREE.Group();
  lid.userData.anim = true;
  root.add(ball, lid);
  const R = e.r;
  const n = lod(10, 18, 24);
  const K = `eye|${key}|${side}`;
  const up = e.up * DEG;
  const low = e.low * DEG;
  const wide = 62 * DEG;
  /** Край века: дуга миндалевидного разреза; внешний уголок (o = 1) чуть острее. */
  const edge = (u: number, open: number) => {
    const o = (u * 2 - 1) * side;
    return open * Math.pow(Math.max(0, 1 - Math.abs(o) ** (o > 0 ? 2.1 : 2.6)), 0.7);
  };
  // Белок: к уголкам розоватый, сверху — тень от века
  const wc = new THREE.Color(e.white ?? 0xf1ece4);
  ball.add(
    vm(
      cached(`${K}|ball`, () =>
        shellPatch(lod(10, 14, 18), lod(8, 12, 14), (u, v) => {
          const az = (u * 2 - 1) * 80 * DEG;
          const el = (v * 2 - 1) * 62 * DEG;
          const c = wc.clone();
          if (!e.white) c.lerp(new THREE.Color(0xd89a8c), 0.6 * smooth(30 * DEG, 62 * DEG, Math.abs(az)));
          c.multiplyScalar(1 - 0.42 * smooth(up * 0.1, up * 1.05, el));
          return { p: onBall(R, az, el), c };
        }),
      ),
      0.22,
    ),
  );
  // Радужка: тёмный ободок, светлое кольцо ниже зрачка; зрачок; блик
  const cap = (k: string, r: number, ang: number, az0: number, el0: number, colAt: (t: number, a: number) => THREE.Color) =>
    cached(`${K}|${k}`, () => {
      const seg = lod(10, 18, 24);
      const g = shellPatch(seg, 4, (u, v) => {
        const a = u * Math.PI * 2;
        const q = v * ang;
        return { p: [Math.cos(a) * Math.sin(q) * r, Math.sin(a) * Math.sin(q) * r, Math.cos(q) * r], c: colAt(v, a) };
      }, true);
      g.rotateX(-el0).rotateY(az0);
      return g;
    });
  const ia = 26 * DEG;
  const pu = (e.glow ? 9 : 11.5) * DEG;
  const i1 = new THREE.Color(e.iris);
  const i2 = new THREE.Color(e.iris2);
  const gk = e.glow ?? 1;
  ball.add(
    vm(
      cap('iris', R * 1.012, ia, 0, 0, (t, a) => {
        const c = i1.clone().lerp(i2, (0.25 + 0.6 * smooth(0.5, -1, Math.sin(a))) * smooth(0.95, 0.45, t));
        if (!e.glow) c.multiplyScalar(t > 0.88 ? 0.28 : 1 - 0.35 * smooth(0.1, 1, Math.sin(a)));
        else c.multiplyScalar(t > 0.88 ? gk * 0.5 : gk);
        // Лучики радужки
        return c.multiplyScalar(1 + 0.14 * Math.sin(a * 9));
      }),
      0.12,
    ),
  );
  ball.add(vm(cap('pupil', R * 1.02, pu, 0, 0, () => new THREE.Color(e.pupil ?? 0x070505)), 0.1));
  ball.add(vm(cap('spark', R * 1.032, 5.2 * DEG, -13 * DEG, 14 * DEG, () => new THREE.Color(2.4, 2.4, 2.5)), 0.1));
  if (DETAIL.level >= 2) ball.add(vm(cap('spark2', R * 1.03, 2.6 * DEG, 14 * DEG, -13 * DEG, () => new THREE.Color(1.3, 1.35, 1.4)), 0.1));

  // Верхнее веко: оболочка от края разреза вверх, складка века темнее, край — с толщиной
  const skin = CS(e.skin);
  const lidc = C(e.lidCol);
  const upper = cached(`${K}|up`, () =>
    shellPatch(n, 7, (u, v) => {
      const az = (u * 2 - 1) * wide;
      const e0 = edge(u, up);
      const el = v < 0.15 ? e0 : e0 + (74 * DEG - e0) * ((v - 0.15) / 0.85);
      const r = v < 0.1 ? R * 1.015 : R * (1.085 + 0.03 * gs(v - 0.3, 0.2));
      const c = skin.clone().lerp(lidc, 0.75 * smooth(0.85, 0.2, v));
      c.multiplyScalar(v < 0.12 ? 0.55 : 1 - 0.22 * gs(v - 0.55, 0.12));
      return { p: onBall(r, az, el), c };
    }),
  );
  lid.add(vm(upper, 0.55));
  // Ресницы: тёмная лента по краю века, к внешнему уголку толще и со «стрелкой»
  const lashC = new THREE.Color(0x120b0a);
  const lash = cached(`${K}|lash`, () =>
    shellPatch(n, 2, (u, v) => {
      const o = (u * 2 - 1) * side;
      const az = (u * 2 - 1) * wide * (1 + 0.1 * smooth(0.6, 1, o) * e.lash);
      const th = (3.2 + 4.6 * smooth(-0.6, 0.85, o)) * e.lash * DEG * (o > 0.93 ? 0.5 : 1);
      const el = edge(u, up) + (v - 0.3) * th + smooth(0.75, 1, o) * 5 * DEG * e.lash;
      return { p: onBall(R * (1.1 + 0.05 * (1 - v) * e.lash), az, el), c: lashC };
    }),
  );
  lid.add(vm(lash, 0.6));
  // Нижнее веко: неподвижно, край светлее (влажная кромка)
  const lower = cached(`${K}|low`, () =>
    shellPatch(n, 5, (u, v) => {
      const az = (u * 2 - 1) * wide;
      const e0 = -edge(u, low);
      const el = v < 0.2 ? e0 : e0 - (60 * DEG + e0) * ((v - 0.2) / 0.8);
      const r = v < 0.1 ? R * 1.01 : R * (1.05 - 0.09 * v * v);
      const c = skin.clone().lerp(lidc, 0.22 * (1 - v));
      if (v < 0.25) c.lerp(new THREE.Color(0xb0705e), 0.35);
      return { p: onBall(r, az, el), c };
    }, true),
  );
  root.add(vm(lower, 0.5));
  return { root, ball, lid, shut: up + low * 0.92 };
}

/**
 * Глаз настоящей головы: только яблоко (веки — у самой головы). Радужка с волокнами, тёмным ободком и бликом; белок к
 * уголкам розовеет, сверху его затеняет веко. Размеры — человеческие: радужка — половина яблока.
 */
export function buildRealEye(h: RealHead, side: number): EyeRig {
  const e = h.eyes.find((q) => Math.sign(q[0]) === side)!;
  const root = new THREE.Group();
  root.position.set(e[0], e[1], e[2]);
  root.rotation.y = side * (h.yaw ?? 0);
  const ball = new THREE.Group();
  ball.userData.anim = true;
  root.add(ball);
  const R = e[3] * 0.985;
  const o = h.eye;
  const c1 = new THREE.Color(o.iris ?? '#5a7088');
  const c2 = new THREE.Color(o.iris2 ?? '#a8bccb').multiplyScalar(0.72);
  const wc = new THREE.Color(o.white ?? '#e6ddd3');
  const pc = new THREE.Color(o.pupil ?? '#050404');
  const gk = o.glow ?? 1;
  const key = `reye|${h.id}|${side}`;
  const geo = cached(key, () => {
    const rings = [0, 0.1, 0.17, 0.185, 0.23, 0.29, 0.35, 0.41, 0.455, 0.49, 0.515, 0.56, 0.72, 0.95, 1.2, 1.5].map((q) => (h.kind ? Math.min(1.55, q * 1.62) : q));
    const K = h.kind ? 1.62 : 1;
    const seg = lod(16, 28, 36);
    return shellPatch(seg, rings.length - 1, (u, v) => {
      const a = u * Math.PI * 2;
      const j = Math.round(v * (rings.length - 1));
      const q0 = rings[j];
      const q = Math.min(1.5, q0 / K);
      const rr = R * (1 + 0.035 * smooth(0.52, 0.2, q));
      // Кошачий зрачок — щель
      const pu = o.cat ? 0.17 * (0.3 + 0.7 * Math.abs(Math.sin(a)) ** 2) : 0.17;
      const c = new THREE.Color();
      if (q <= pu + 0.001) c.copy(pc);
      else if (q < 0.5) {
        const fib = 0.8 + 0.28 * Math.sin(a * 13 + Math.sin(a * 5) * 2) * Math.sin(q * 40) + 0.14 * Math.sin(a * 29);
        c.copy(c1).lerp(c2, (0.2 + 0.65 * smooth(0.5, -1, Math.sin(a))) * smooth(0.47, 0.2, q)).multiplyScalar(Math.max(0.3, fib) * gk);
        c.multiplyScalar(1 - 0.72 * smooth(0.4, 0.5, q));
      } else {
        c.copy(wc).multiplyScalar(0.35 + 0.65 * smooth(0.5, 0.57, q));
        const [x, y] = [Math.cos(a) * Math.sin(q), Math.sin(a) * Math.sin(q)];
        if (!o.white) c.lerp(new THREE.Color(0xc4705f), 0.5 * smooth(0.55, 1.0, Math.abs(x)) + 0.1 * Math.max(0, Math.sin(a * 17 + q * 9)) * smooth(0.6, 0.9, q));
        c.multiplyScalar(1 - 0.5 * smooth(0.12, 0.55, y));
      }
      if (q < 0.5) c.multiplyScalar(1 - 0.4 * smooth(0.05, 0.45, Math.sin(a) * Math.sin(q)));
      return { p: [Math.cos(a) * Math.sin(q0) * rr, Math.sin(a) * Math.sin(q0) * rr, Math.cos(q0) * rr], c };
    }, true);
  });
  const add = (g: THREE.BufferGeometry, rough: number) => {
    const m = part(g, 0xffffff, { vertexColors: true, rough, metal: 0, outline: false });
    m.userData.face = true;
    ball.add(m);
  };
  add(geo, 0.12);
  add(
    cached(`${key}|spark`, () => {
      const g = shellPatch(10, 2, (u, v) => {
        const a = u * Math.PI * 2;
        const q = v * 0.075;
        return { p: [Math.cos(a) * Math.sin(q) * R * 1.045, Math.sin(a) * Math.sin(q) * R * 1.045, Math.cos(q) * R * 1.045], c: new THREE.Color(1.9, 1.9, 1.95).multiplyScalar(1 - 0.35 * v) };
      }, true);
      return g.rotateX(-0.24).rotateY(-0.22);
    }),
    0.1,
  );
  return { root, ball, lid: new THREE.Group(), shut: 1 };
}

/** Пятно краски по лицу: полоса между кривыми верха и низа, сетка ложится на поверхность. */
export function facePatch(cls: keyof typeof FACE, key: string, x0: number, x1: number, band: (x: number) => [number, number], off = 0.004, nx = 16, ny = 6): THREE.BufferGeometry {
  return cached(`patch|${idOf(cls)}|${key}`, () => {
    const zf = faceZ(cls);
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      const [lo, hi] = band(x);
      for (let j = 0; j <= ny; j++) {
        const y = lo + ((hi - lo) * j) / ny;
        pos.push(x, y, zf(x, y) + off);
      }
    }
    const R = ny + 1;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const p = i * R + j;
        idx.push(p, p + R, p + 1, p + 1, p + R, p + R + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    smoothNormals(g);
    return g;
  });
}

/**
 * Капюшон: поверхность вокруг головы с овальным вырезом для лица. Сетка идёт кольцами от кромки выреза к
 * затылку, поэтому край ровный, а кромка (валик, кожаная кайма) строится по тем же точкам — `hoodRim`.
 */
export interface HoodSpec {
  /** Полуоси головы капюшона, вырез: полуширина, верх, низ; `peak` — острый козырёк надо лбом; `folds` — складки. */
  r: [number, number, number];
  w: number;
  top: number;
  bot: number;
  peak?: number;
  folds?: number;
  /** Насколько ткань сзади собрана в заострённый затылок. */
  back?: number;
}
export function hoodPoint(o: HoodSpec, a: number, k: number, out: THREE.Vector3): THREE.Vector3 {
  // a — угол вокруг лица (0 — макушка), k — от кромки (0) к затылку (1)
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const ex = o.w * Math.sign(sa) * Math.pow(Math.abs(sa), 0.85);
  const ey = ca > 0 ? o.top * Math.pow(ca, 0.9) : -o.bot * Math.pow(-ca, 0.9);
  const [rx, ry, rz] = o.r;
  const ez = rz * Math.sqrt(Math.max(0.02, 1 - Math.min(0.96, (ex / rx) ** 2 + (ey / ry) ** 2)));
  const e = new THREE.Vector3(ex / rx, ey / ry, ez / rz).normalize();
  const back = new THREE.Vector3(0, -0.18, -1).normalize();
  // Дуга по единичной сфере от кромки к затылку
  const ang = e.angleTo(back);
  const s = Math.sin(ang) || 1;
  e.multiplyScalar(Math.sin((1 - k) * ang) / s).addScaledVector(back, Math.sin(k * ang) / s);
  out.set(e.x * rx, e.y * ry, e.z * rz);
  const top = Math.max(0, ca);
  // Козырёк: кромка выдвинута вперёд и чуть приподнята посередине
  const lip = Math.exp(-((k / 0.16) ** 2));
  out.z += lip * (0.05 + (o.peak ?? 0) * top ** 3);
  out.y += lip * (o.peak ?? 0) * 0.35 * top ** 6;
  // Складки ткани расходятся от лба и висков
  const f = o.folds ?? 0.012;
  const w = 1 + f * Math.sin(a * 9 + k * 5) * Math.sin(Math.min(1, k * 1.4) * Math.PI) * (1.2 + Math.sin(a * 4));
  out.x *= w;
  out.y *= 1 + (w - 1) * 0.6;
  out.z -= (o.back ?? 0) * Math.exp(-(((k - 1) / 0.35) ** 2)) * (0.6 + 0.4 * ca * Math.min(1, (1 - k) * 3)); // у самого затылка — одинаково со всех сторон, иначе складка сходится клювом
  return out;
}
export function hoodGeo(key: string, o: HoodSpec): THREE.BufferGeometry {
  return cached(`hood|${key}`, () => {
    const na = lod(20, 36, 48);
    const nk = lod(8, 14, 18);
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const v = new THREE.Vector3();
    for (let j = 0; j <= nk; j++)
      for (let i = 0; i <= na; i++) {
        const a = (i / na) * Math.PI * 2 - Math.PI;
        hoodPoint(o, a, (j / nk) ** 1.15, v);
        pos.push(v.x, v.y, v.z);
        uv.push((i / na) * 3, (j / nk) * 1.5);
      }
    const W = na + 1;
    for (let j = 0; j < nk; j++)
      for (let i = 0; i < na; i++) {
        const p = j * W + i;
        idx.push(p, p + W, p + 1, p + 1, p + W, p + W + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    smoothNormals(g);
    return g;
  });
}
/** Точки кромки капюшона (замкнутая линия от подбородка через лоб к подбородку) — для валика и каймы. */
export function hoodRim(o: HoodSpec, grow = 0.004, k = 0): [number, number, number][] {
  const out: [number, number, number][] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= 32; i++) {
    hoodPoint(o, (i / 32) * Math.PI * 2 - Math.PI, k, v);
    out.push([v.x * (1 + grow * 2), v.y * (1 + grow * 2), v.z + grow]);
  }
  return out;
}

/**
 * Волчья голова: одна лепка вдоль оси «затылок → нос». Череп переходит в морду без шва, есть надбровья, впадина
 * переносицы, скулы. Цвет в вершинах: тёмная спинка, светлые щёки и низ морды, пятна над глазами.
 */
export function wolfHeadGeo(dark: number, mid: number, light: number): THREE.BufferGeometry {
  return cached(`wolf|${dark}|${mid}|${light}`, () => {
    // z, полуширина, верх, низ, центр по y
    const R: [number, number, number, number][] = [
      [-0.4, 0.002, 0.013, 0.007], [-0.39, 0.1, 0.13, -0.11], [-0.355, 0.21, 0.245, -0.225], [-0.24, 0.33, 0.355, -0.32], [-0.08, 0.385, 0.405, -0.33], [0.08, 0.385, 0.38, -0.3], [0.2, 0.33, 0.3, -0.255], [0.29, 0.25, 0.2, -0.215],
      [0.38, 0.185, 0.105, -0.195], [0.5, 0.15, 0.055, -0.185], [0.62, 0.122, 0.022, -0.175], [0.7, 0.1, -0.005, -0.165], [0.745, 0.055, -0.04, -0.14], [0.76, 0.008, -0.085, -0.1],
    ];
    const ks = (c: 1 | 2 | 3) => R.map((r) => [-r[0], r[c]] as [number, number]);
    const [kw, kt, kb] = [ks(1), ks(2), ks(3)];
    const nz = lod(18, 36, 48);
    const na = lod(18, 34, 44);
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const [D, M, L] = [C(dark), C(mid), C(light)];
    const c = new THREE.Color();
    for (let j = 0; j <= nz; j++) {
      const t = j / nz;
      const z = -0.4 + 1.16 * (0.5 - 0.5 * Math.cos(t * Math.PI)) * 0.55 + 1.16 * t * 0.45;
      const [w, tp, bt] = [curve(kw, -z), curve(kt, -z), curve(kb, -z)];
      const cy = (tp + bt) / 2;
      const h = (tp - bt) / 2;
      for (let i = 0; i <= na; i++) {
        const a = (i / na) * Math.PI * 2;
        const sa = Math.sin(a);
        const ca = Math.cos(a);
        let x = w * Math.sign(sa) * Math.pow(Math.abs(sa), 0.9);
        let y = cy + h * Math.sign(ca) * Math.pow(Math.abs(ca), 0.92);
        const ax = Math.abs(x);
        // Надбровья, глазницы, бороздка по лбу, щёки
        const dz = 0.06 * gs(y - 0.17, 0.05) * gs(ax - 0.15, 0.1) * smooth(0.0, 0.2, z) - 0.05 * gs(y - 0.05, 0.05) * gs(ax - 0.17, 0.07) * smooth(0.0, 0.2, z);
        y -= 0.022 * gs(ax, 0.035) * smooth(-0.1, 0.1, z) * smooth(0.45, 0.25, z) * (ca > 0 ? 1 : 0);
        x += Math.sign(x) * 0.03 * gs(y + 0.1, 0.09) * gs(z - 0.1, 0.12);
        pos.push(x, y, z + dz);
        uv.push(a * 0.65, z * 2.2);
        // Окрас
        const back = smooth(-0.02, 0.2, y - ax * 0.55);
        c.copy(M).lerp(D, 0.75 * back).lerp(L, smooth(0.0, -0.16, y + 0.0) * 0.85 * smooth(-0.2, 0.05, z));
        c.lerp(L, 0.55 * smooth(0.3, 0.42, z) * smooth(0.05, 0.11, ax + 0.03));
        c.lerp(D, 0.8 * smooth(0.25, 0.4, z) * gs(ax, 0.06) * (ca > 0.2 ? 1 : 0));
        c.lerp(L, 0.6 * gs(y - 0.2, 0.03) * gs(ax - 0.12, 0.045) * smooth(0.05, 0.2, z));
        c.lerp(D, 0.85 * gs(y - 0.055, 0.05) * gs(ax - 0.165, 0.07) * smooth(0.08, 0.2, z));
        col.push(c.r, c.g, c.b);
      }
    }
    const W = na + 1;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < na; i++) {
        const p = j * W + i;
        idx.push(p, p + W, p + 1, p + 1, p + W, p + W + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    smoothNormals(g);
    return g;
  });
}
