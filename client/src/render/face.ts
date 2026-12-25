import * as THREE from 'three';
import { smoothNormals } from './anatomy';
import type { HeroClass } from '@game/shared';
import { DETAIL } from './detail';
import { surfRibbon } from './garments';
import { natural, part } from './toon';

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
}

export const FACE: Record<Exclude<HeroClass, 'werewolf'>, FaceSpec> = {
  // Рыцарь: открытое мужественное лицо, квадратная челюсть, щетина, серо-голубые глаза
  warrior: {
    skin: 0xdda27a, temple: 1, cheek: 1.02, jaw: 1.1, chin: 1.2, chinOut: 0.024, bone: 0.016, hollow: 0.014, brow: 0.024,
    nose: { len: 0.2, out: 0.098, w: 0.027, ala: 0.024, hump: 0.008, up: 0 },
    mouth: { w: 0.105, full: 0.95, smile: 0.004, col: 0xb8685a, y: -0.232 },
    eye: { x: 0.138, y: 0.035, r: 0.084, up: 27, low: 21, tilt: 0.03, iris: 0x4f86b8, iris2: 0x9cc8e8, lash: 0.8 },
    brows: { col: 0x4a2f1c, len: 0.185, thick: 0.03, arch: 0.02, angle: 0.1, lift: 0.105 },
    blush: 0.35, noseRed: 0.3, shadow: 0.3, shadowCol: 0x8a5a48, stubble: [0.42, 0x5a4236], age: 0.3,
  },
  // Маг: худое старческое лицо, горбатый нос, добрые ярко-голубые глаза
  mage: {
    skin: 0xe8b597, temple: 1.0, cheek: 0.97, jaw: 0.88, chin: 0.9, chinOut: 0.01, bone: 0.024, hollow: 0.026, brow: 0.026,
    nose: { len: 0.235, out: 0.118, w: 0.026, ala: 0.026, hump: 0.024, up: -0.016 },
    mouth: { w: 0.085, full: 0.7, smile: 0.004, col: 0xb8705f, y: -0.25 },
    eye: { x: 0.136, y: 0.035, r: 0.08, up: 23, low: 20, tilt: -0.1, iris: 0x2f8ad8, iris2: 0x8fdcff, lash: 0.35 },
    brows: { col: 0xf3f0ea, len: 0.21, thick: 0.046, arch: 0.038, angle: 0.2, lift: 0.11 },
    blush: 0.6, noseRed: 0.7, shadow: 0.35, shadowCol: 0xa06a58, age: 1,
  },
  // Лучник: юное лицо, узкий подбородок, большие зелёные глаза, вздёрнутый нос, веснушки
  archer: {
    skin: 0xecb68e, temple: 1.0, cheek: 1.0, jaw: 0.9, chin: 0.86, chinOut: 0.012, bone: 0.014, hollow: 0.0, brow: 0.01,
    nose: { len: 0.165, out: 0.075, w: 0.021, ala: 0.017, hump: -0.008, up: 0.016 },
    mouth: { w: 0.088, full: 1.1, smile: 0.016, col: 0xc8685e, y: -0.222 },
    eye: { x: 0.14, y: 0.025, r: 0.094, up: 32, low: 23, tilt: 0.12, iris: 0x2f8a3c, iris2: 0x9be06a, lash: 1.15 },
    brows: { col: 0x6a3a1e, len: 0.17, thick: 0.022, arch: 0.03, angle: 0.12, lift: 0.125 },
    blush: 0.75, noseRed: 0.45, shadow: 0.2, shadowCol: 0xb0705a, age: 0,
  },
  // Вороний клинок: резкое лицо, высокие скулы, раскосые глаза с холодным синим огнём
  hunter: {
    skin: 0xd3a78a, temple: 0.98, cheek: 1.0, jaw: 0.92, chin: 0.95, chinOut: 0.026, bone: 0.03, hollow: 0.034, brow: 0.028,
    nose: { len: 0.2, out: 0.088, w: 0.021, ala: 0.017, hump: 0.006, up: 0 },
    mouth: { w: 0.09, full: 0.8, smile: -0.01, col: 0x7e5558, y: -0.232 },
    eye: { x: 0.14, y: 0.032, r: 0.084, up: 19, low: 17, tilt: 0.24, iris: 0x3f78f0, iris2: 0xbcd8ff, lash: 1.2, glow: 1.7, pupil: 0x08163a, white: 0x2c3448 },
    brows: { col: 0x17131a, len: 0.185, thick: 0.026, arch: 0.006, angle: -0.26, lift: 0.092 },
    blush: 0.05, noseRed: 0.05, shadow: 0.55, shadowCol: 0x4a3a44, age: 0.35,
  },
  // Призыватель: измождённое смуглое лицо шамана, запавшие щёки, лиловый огонь в глазах
  summoner: {
    skin: 0x9c7560, temple: 0.98, cheek: 1.0, jaw: 0.82, chin: 0.86, chinOut: 0.018, bone: 0.034, hollow: 0.044, brow: 0.034,
    nose: { len: 0.225, out: 0.108, w: 0.025, ala: 0.028, hump: 0.018, up: -0.02 },
    mouth: { w: 0.09, full: 0.75, smile: -0.012, col: 0x6e4440, y: -0.24 },
    eye: { x: 0.136, y: 0.03, r: 0.082, up: 21, low: 19, tilt: 0.06, iris: 0xa848ff, iris2: 0xf0c8ff, lash: 0.7, glow: 2.0, pupil: 0x2a0a40, white: 0x3a2a48 },
    brows: { col: 0x8d8a88, len: 0.18, thick: 0.032, arch: 0.014, angle: -0.06, lift: 0.1 },
    blush: 0.1, noseRed: 0.15, shadow: 0.7, shadowCol: 0x3a2430, age: 0.9,
  },
  // Гном: широкое румяное лицо, нос картошкой, глубоко посаженные карие глаза
  dwarf: {
    skin: 0xe0976e, temple: 1.05, cheek: 1.14, jaw: 1.24, chin: 1.35, chinOut: 0.012, bone: 0.03, hollow: 0, brow: 0.042,
    nose: { len: 0.19, out: 0.125, w: 0.036, ala: 0.05, hump: 0, up: 0.004, ball: 2.3 },
    mouth: { w: 0.105, full: 1.1, smile: 0.012, col: 0xb05f50, y: -0.262 },
    eye: { x: 0.15, y: 0.035, r: 0.078, up: 23, low: 19, tilt: -0.05, iris: 0x7a4a1e, iris2: 0xd8964a, lash: 0.5 },
    brows: { col: 0xa8481e, len: 0.21, thick: 0.056, arch: 0.016, angle: -0.04, lift: 0.098 },
    blush: 0.9, noseRed: 1, shadow: 0.35, shadowCol: 0x9a5240, age: 0.55,
  },
};

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const k = `${DETAIL.level}|${key}`;
  let g = cache.get(k);
  if (!g) cache.set(k, (g = make()));
  return g;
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
const noseTip = (f: FaceSpec) => f.eye.y + 0.035 - f.nose.len + 0.028;

/** Выступ носа вперёд над лицом в точке (x, y). */
function noseBump(f: FaceSpec, x: number, y: number): number {
  const n = f.nose;
  const top = f.eye.y + 0.075;
  const tip = noseTip(f) + n.up * 0.8;
  const ax = Math.abs(x);
  // Спинка: от переносицы растёт к кончику
  const t = Math.min(1, Math.max(0, (top - y) / (top - tip)));
  const under = smooth(tip - 0.052, tip - 0.004, y);
  let a = (0.014 + (n.out - 0.014) * Math.pow(t, 1.25)) * under * smooth(top + 0.06, top - 0.03, y);
  a += n.hump * gs(t - 0.45, 0.2);
  const ball = n.ball ?? 1;
  const tk = gs(y - tip, 0.036 * (0.6 + 0.4 * ball));
  const w = n.w * (0.95 + 0.25 * t) + 0.009 * tk;
  let d = a * Math.pow(gs(ax, w * 1.25), 0.9);
  // Круглый кончик и крылья ноздрей
  d += n.out * 0.16 * ball * tk * gs(ax, n.w * 1.15 * (0.7 + 0.3 * ball));
  const alaY = tip - 0.012;
  d += n.out * 0.42 * gs(y - alaY, 0.024) * gs(ax - n.w - n.ala * 0.55, n.ala * 0.62);
  // Скат от носа к щеке — нос не «приклеен»
  d += 0.012 * gs(y - tip - 0.03, 0.07) * gs(ax, 0.085);
  return d;
}

/** Точка поверхности головы: s — вбок (−1…1, синус долготы), c — вперёд/назад, y — высота. */
function headPoint(f: FaceSpec, phi: number, y: number, out: THREE.Vector3): THREE.Vector3 {
  const e = Math.sqrt(Math.max(0, 1 - (y / H) ** 2));
  const mw = curve([[0.42, 1.0], [0.2, 0.985 * f.temple], [0.04, 0.965 * f.temple], [-0.07, 0.965 * f.cheek], [-0.17, 0.95 * (f.cheek * 0.4 + f.jaw * 0.6)], [-0.27, 0.9 * f.jaw], [-0.36, 0.84 * (f.jaw * 0.4 + f.chin * 0.6)], [-0.43, 0.86 * f.chin]], y);
  const mf = curve([[0.42, 1.03], [0.3, 1.02], [0.17, 0.98], [0.04, 0.9], [-0.1, 0.885], [-0.2, 0.96], [-0.28, 1.07], [-0.36, 1.32], [-0.43, 1.75]], y);
  const mb = curve([[0.42, 1.0], [0.1, 1.03], [-0.1, 0.96], [-0.24, 0.8], [-0.36, 0.66], [-0.43, 0.6]], y);
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const p = 0.86;
  let x = 0.362 * e * mw * Math.sign(s) * Math.pow(Math.abs(s), p);
  let z = c > 0 ? 0.4 * e * mf * Math.pow(c, p + 0.06) : -0.425 * e * mb * Math.pow(-c, p + 0.04);
  if (c > 0) {
    const ax = Math.abs(x);
    const front = smooth(0, 0.45, c);
    const E = f.eye;
    // Глазницы и надбровные дуги, переносица остаётся выше
    z -= 0.05 * front * gs(ax - E.x, 0.088) * gs(y - E.y - 0.006, 0.066);
    z += f.brow * front * gs(y - E.y - 0.1, 0.04) * smooth(0.0, 0.05, ax) * gs(ax - 0.115, 0.13);
    // Скулы и впалые щёки
    const cb = gs(y - E.y + 0.105, 0.05) * gs(ax - 0.235, 0.085);
    z += f.bone * 1.1 * front * cb;
    x += Math.sign(x) * f.bone * 0.9 * cb;
    const hl = gs(y - E.y + 0.235, 0.07) * gs(ax - 0.235, 0.075);
    z -= f.hollow * hl;
    x -= Math.sign(x) * f.hollow * 0.5 * hl;
    // Губной валик, ложбинка под носом, ямка под нижней губой, подбородок
    const my = f.mouth.y;
    z += 0.02 * gs(ax, 0.12) * gs(y - my - 0.004, 0.06);
    z -= 0.007 * gs(ax, 0.012) * gs(y - (my + noseTip(f)) / 2 + 0.012, 0.028);
    z -= 0.016 * gs(ax, 0.09) * gs(y - my + 0.062, 0.022);
    z += (0.016 + f.chinOut) * gs(ax, 0.09 * f.chin) * gs(y - my + 0.13, 0.055);
    // Возрастные складки: носогубная и мешок под глазом
    if (f.age > 0) {
      const ny = noseTip(f);
      const k = Math.min(1, Math.max(0, (ny - y + 0.02) / (ny - my + 0.045)));
      const nx = f.nose.w + f.nose.ala + 0.016 + k * 0.075;
      z -= 0.011 * f.age * gs(ax - nx, 0.013) * smooth(ny + 0.03, ny, y) * smooth(my - 0.05, my - 0.005, y);
      z += 0.006 * f.age * gs(ax - E.x, 0.07) * gs(y - E.y + 0.092, 0.016);
    }
    z += noseBump(f, x, y) * front;
  }
  return out.set(x, y, z);
}

/** Лепка головы: сетка гуще спереди и на уровне глаз–рта. Цвет — в вершинах. */
export function headGeo(cls: keyof typeof FACE): THREE.BufferGeometry {
  return cached(`head|${cls}`, () => {
    const f = FACE[cls];
    const nu = lod(30, 60, 76);
    const nv = lod(24, 46, 58);
    const pos: number[] = [];
    const uv: number[] = [];
    const v = new THREE.Vector3();
    const a = 0.45;
    const t0 = 0.43;
    const sh = (t: number) => t - (a * (Math.sin(2 * Math.PI * (t - t0)) + Math.sin(2 * Math.PI * t0))) / (2 * Math.PI);
    for (let j = 0; j <= nv; j++) {
      const th = -Math.PI / 2 + Math.PI * sh(j / nv);
      const y = H * Math.sin(th);
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * 2 - 1;
        const phi = Math.PI * Math.sign(u) * (0.42 * Math.abs(u) + 0.58 * Math.abs(u) ** 2.2);
        headPoint(f, phi, y, v);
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
    paint(g, f);
    return g;
  });
}

const C = (hex: number) => natural(new THREE.Color(hex));

function paint(g: THREE.BufferGeometry, f: FaceSpec) {
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const base = C(f.skin);
  const red = C(f.skin).multiply(new THREE.Color(1.06, 0.62, 0.55));
  const dark = C(f.shadowCol);
  const stub = f.stubble ? C(f.stubble[1]) : base;
  const fold = C(f.skin).multiply(new THREE.Color(0.72, 0.52, 0.46));
  const c = new THREE.Color();
  const tip = noseTip(f) + f.nose.up * 0.8;
  const my = f.mouth.y;
  const E = f.eye;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const ax = Math.abs(x);
    c.copy(base);
    if (z > -0.05) {
      const fr = smooth(-0.05, 0.12, z);
      c.lerp(red, 0.5 * f.blush * fr * gs(ax - 0.215, 0.085) * gs(y - E.y + 0.13, 0.055));
      c.lerp(red, 0.55 * f.noseRed * fr * gs(ax, 0.055) * gs(y - tip, 0.05));
      c.lerp(red, 0.3 * f.blush * fr * gs(ax, 0.08) * gs(y - my + 0.13, 0.05));
      // Тень в глазнице: гуще у переносицы и над веком
      c.lerp(dark, f.shadow * fr * gs(ax - E.x + 0.012, 0.09) * gs(y - E.y - 0.03, 0.055));
      c.lerp(dark, f.shadow * 0.55 * fr * gs(ax - E.x, 0.07) * gs(y - E.y + 0.075, 0.03));
      // Ноздри
      c.lerp(fold, 0.95 * fr * gs(ax - f.nose.w * 0.75, 0.014) * gs(y - tip + 0.036, 0.011));
      if (f.age > 0) {
        const k = Math.min(1, Math.max(0, (tip - y + 0.02) / (tip - my + 0.045)));
        const nx = f.nose.w + f.nose.ala + 0.016 + k * 0.075;
        c.lerp(fold, 0.6 * f.age * gs(ax - nx, 0.013) * smooth(tip + 0.03, tip, y) * smooth(my - 0.05, my - 0.005, y));
      }
      if (f.stubble) {
        // Щетина: челюсть, подбородок, усы; щёки выше линии чистые
        const line = -0.13 - 0.12 * smooth(0.3, 0.12, ax);
        const jawM = smooth(line + 0.03, line - 0.05, y) * (1 - gs(ax, f.mouth.w * 0.95) * gs(y - my, 0.026));
        const must = gs(ax, 0.1) * gs(y - (tip - 0.052 + my) / 2, 0.022);
        c.lerp(stub, f.stubble[0] * fr * Math.max(jawM, must * 0.9));
      }
    }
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
  const key = `${DETAIL.level}|${cls}`;
  let m = maps.get(key);
  if (!m) {
    m = new Float32Array(MN * MN).fill(-1);
    const g = headGeo(cls);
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
  return surfRibbon(`face|${cls}|${key}`, pts, w, faceZ(cls), off, n);
}

/** Губы: верхняя с «луком», нижняя полнее; линия рта — тёмная бороздка между ними. */
export function lipGeo(cls: keyof typeof FACE): THREE.BufferGeometry {
  return cached(`lips|${cls}`, () => {
    const { mouth: m } = FACE[cls];
    const zf = faceZ(cls);
    const n = lod(8, 16, 22);
    const rows = 7;
    const pos: number[] = [];
    const col: number[] = [];
    const base = C(m.col);
    const c = new THREE.Color();
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1;
      const au = Math.abs(u);
      const x = u * m.w;
      const end = Math.pow(1 - au ** 2.4, 0.75);
      const mid = m.y + m.smile * au * au * 2 - 0.004 * gs(u, 0.25);
      // Верхняя губа: «лук» с ямкой посередине, нижняя: полная дуга
      const up = 0.023 * m.full * end * (1 - 0.28 * gs(u, 0.16));
      const lo = 0.03 * m.full * end * (0.9 + 0.1 * gs(u, 0.5));
      for (let r = 0; r <= rows; r++) {
        // 0…3 — верхняя губа сверху к линии рта, 4…7 — нижняя вниз
        const upper = r <= 3;
        const k = upper ? r / 3 : (r - 4) / 3;
        const y = upper ? mid + up * (1 - k) + 0.0012 : mid - 0.0012 - lo * k;
        const bump = (upper ? 0.011 * Math.sin((0.12 + 0.88 * k) * Math.PI * 0.8) : 0.015 * Math.sin((0.2 + 0.8 * k) * Math.PI)) * end * m.full;
        const inner = (upper && r === 3) || r === 4;
        pos.push(x, y, zf(x, y) + 0.0015 + bump - (inner ? 0.006 * end : 0));
        const edge = r === 0 || r === rows;
        c.copy(base).multiplyScalar(inner ? 0.34 : edge ? 1.02 : upper ? 0.88 : 1.12);
        if (edge) c.lerp(C(FACE[cls].skin), 0.55);
        col.push(c.r, c.g, c.b);
      }
    }
    const idx: number[] = [];
    const R = rows + 1;
    for (let i = 0; i < n; i++)
      for (let r = 0; r < rows; r++) {
        const p = i * R + r;
        idx.push(p, p + 1, p + R, p + 1, p + R + 1, p + R);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    smoothNormals(g);
    return g;
  });
}

/**
 * Бровь: волосяной валик по надбровной дуге, у переносицы гуще, к виску сходит на нет; на high/ultra край —
 * короткими волосками. Опора (0, 0, 0) — у переносицы, чтобы бровь хмурилась поворотом.
 */
export function browPiece(cls: keyof typeof FACE, side: number): { geo: THREE.BufferGeometry; at: [number, number, number] } {
  const f = FACE[cls];
  const b = f.brows;
  const zf = faceZ(cls);
  const x0 = f.eye.x - b.len * 0.52;
  const y0 = f.eye.y + b.lift;
  const at: [number, number, number] = [side * x0, y0, zf(side * x0, y0)];
  const geo = cached(`brow|${cls}|${side}`, () => {
    const n = lod(7, 12, 16);
    const ring = 6;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const base = C(b.col);
    const P = (t: number): [number, number] => {
      const x = x0 + b.len * t;
      const y = y0 + b.angle * b.len * t + b.arch * Math.sin(Math.min(1, t * 1.25) * Math.PI) - 0.03 * Math.max(0, t - 0.62) * (b.angle < 0 ? 0.2 : 1);
      return [x, y];
    };
    const thick = (t: number) => b.thick * (0.62 + 0.38 * smooth(0, 0.18, t)) * (1 - 0.82 * smooth(0.45, 1, t));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const [x, y] = P(t);
      const z = zf(side * x, y);
      const h = thick(t) * 0.5;
      const jag = 1 + (i % 2 ? 0.14 : -0.1);
      for (let r = 0; r <= ring; r++) {
        const a = (r / ring) * Math.PI;
        const dy = Math.cos(a) * h * jag;
        pos.push(side * x - at[0], y + dy - at[1], Math.max(z, zf(side * x, y + dy)) - 0.003 + Math.sin(a) * h * 0.62 - at[2]);
        const k = 0.8 + 0.35 * Math.sin(a) + (i % 2 ? 0.12 : -0.06);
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
    // Волоски: тонкие треугольники от нижнего края вверх и наружу
    if (DETAIL.level >= 2) {
      const m = lod(0, 13, 20);
      for (let i = 0; i < m; i++) {
        const t = (i + 0.5) / m;
        const [x, y] = P(t);
        const h = thick(t);
        const [x2, y2] = [x + 0.016 + t * 0.012, y + h * (0.82 - t * 0.5)];
        const z = zf(side * x, y) + h * 0.3;
        const z2 = zf(side * x2, y2) + h * 0.12;
        const w = 0.0055 + b.thick * 0.05;
        const s = pos.length / 3;
        pos.push(side * (x - w) - at[0], y - at[1], z - at[2], side * (x + w) - at[0], y - at[1], z - at[2], side * x2 - at[0], y2 - at[1], z2 - at[2]);
        for (let q = 0; q < 3; q++) col.push(base.r * 1.15, base.g * 1.15, base.b * 1.15);
        if (side > 0) idx.push(s, s + 1, s + 2);
        else idx.push(s, s + 2, s + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    smoothNormals(g);
    return g;
  });
  return { geo, at };
}

/** Ухо: раковина с завитком, козелком и мочкой; `point` — вытянутый острый кончик (эльф, охотник). */
export function earGeo(cls: keyof typeof FACE, point = 0): THREE.BufferGeometry {
  return cached(`ear|${cls}|${point}`, () => {
    const f = FACE[cls];
    const nr = lod(4, 7, 9);
    const na = lod(12, 22, 28);
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const base = C(f.skin);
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
  const vm = (g: THREE.BufferGeometry, rough: number) => part(g, 0xffffff, { vertexColors: true, rough, metal: 0, outline: false });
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
  const ia = (e.glow ? 27 : 30) * DEG;
  const pu = (e.glow ? 7 : 13.5) * DEG;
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
  const skin = C(e.skin);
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
      const r = v < 0.1 ? R * 1.01 : R * 1.07;
      const c = skin.clone().lerp(lidc, 0.45 * (1 - v));
      if (v < 0.25) c.lerp(new THREE.Color(0x9a5a50), 0.4);
      return { p: onBall(r, az, el), c };
    }, true),
  );
  root.add(vm(lower, 0.5));
  return { root, ball, lid, shut: up + low * 0.92 };
}

/** Пятно краски по лицу: полоса между кривыми верха и низа, сетка ложится на поверхность. */
export function facePatch(cls: keyof typeof FACE, key: string, x0: number, x1: number, band: (x: number) => [number, number], off = 0.004, nx = 16, ny = 6): THREE.BufferGeometry {
  return cached(`patch|${cls}|${key}`, () => {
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
