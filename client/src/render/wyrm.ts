/**
 * Тела драконов: всё — от хвоста до затылка — одна лепка (sculpt.ts) по позвоночнику из костей, поэтому шея, хвост и лапы гнутся без
 * стыков. Здесь же головы с подвижной челюстью, гребни, когти, зубы и крылья.
 */
import * as THREE from 'three';
import { own } from './bake';
import { fine, finest } from './details';
import { beastEye, boneWeights, fbm3, horn, noise3, sculpt, Sculpture, type BoneLine, type Clay, type V3 } from './sculpt';
import { dragonHideTex, membraneTex } from './textures';
import { part, toon } from './toon';

const ss = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;

/** Точка у позвоночника: s — путь от кончика хвоста, dorsal — куда смотрит: 1 — на спину, −1 — на брюхо; r — расстояние до оси. */
export interface Along {
  s: number;
  dorsal: number;
  side: number;
  r: number;
}
/** Позвоночник: ломаная от кончика хвоста к затылку, у каждой точки — куда смотрит спина. */
export class Spine {
  private acc: number[] = [0];
  constructor(readonly p: THREE.Vector3[], readonly up: THREE.Vector3[]) {
    for (let i = 1; i < p.length; i++) this.acc.push(this.acc[i - 1] + p[i].distanceTo(p[i - 1]));
  }
  get length() {
    return this.acc[this.acc.length - 1];
  }
  at(x: number, y: number, z: number, out: Along): Along {
    const P = this.p;
    let best = 1e9, bi = 1, bt = 0;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / (dx * dx + dy * dy + dz * dz)));
      const d = (x - a.x - dx * t) ** 2 + (y - a.y - dy * t) ** 2 + (z - a.z - dz * t) ** 2;
      if (d < best) {
        best = d;
        bi = i;
        bt = t;
      }
    }
    const a = P[bi - 1], b = P[bi], ua = this.up[bi - 1], ub = this.up[bi];
    const cx = x - lerp(a.x, b.x, bt), cy = y - lerp(a.y, b.y, bt), cz = z - lerp(a.z, b.z, bt);
    const l = Math.hypot(cx, cy, cz) || 1;
    out.s = lerp(this.acc[bi - 1], this.acc[bi], bt);
    out.dorsal = (cx * lerp(ua.x, ub.x, bt) + cy * lerp(ua.y, ub.y, bt) + cz * lerp(ua.z, ub.z, bt)) / l;
    out.side = cx / l;
    out.r = l;
    return out;
  }
  /** Место и направления в точке s: ось (к голове) и спина. */
  point(s: number): { p: THREE.Vector3; t: THREE.Vector3; up: THREE.Vector3 } {
    let i = 1;
    while (i < this.p.length - 1 && this.acc[i] < s) i++;
    const k = Math.max(0, Math.min(1, (s - this.acc[i - 1]) / (this.acc[i] - this.acc[i - 1])));
    const t = this.p[i].clone().sub(this.p[i - 1]).normalize();
    // Направление сглаживаем к соседнему звену
    if (i < this.p.length - 1) t.lerp(this.p[i + 1].clone().sub(this.p[i]).normalize(), k * 0.5).normalize();
    const up = this.up[i - 1].clone().lerp(this.up[i], k);
    up.addScaledVector(t, -up.dot(t)).normalize();
    return { p: this.p[i - 1].clone().lerp(this.p[i], k), t, up };
  }
}

/** Окрас: спина, бока, низ боков, брюхо, концы лап и морды. */
export interface Coat {
  back: number;
  side: number;
  low: number;
  belly: number;
  tip: number;
}
const C = (h: number) => new THREE.Color(h);

/** Рельеф и окрас по позвоночнику: щитки поперёк брюха, рёбра, тёмная спина с полосами. */
export function wyrmSkin(sp: Spine, coat: Coat, o: { scute: number; depth: number; bellyFrom: number; belly?: (x: number, y: number, z: number) => number; unit: number; ribs?: [number, number]; feet?: (x: number, y: number, z: number) => number }) {
  const A: Along = { s: 0, dorsal: 0, side: 0, r: 0 };
  const cb = C(coat.back), cs = C(coat.side), cl = C(coat.low), cg = C(coat.belly), ct = C(coat.tip);
  const U = o.unit;
  const bellyK = (x: number, y: number, z: number) => ss(-A.dorsal, o.bellyFrom, o.bellyFrom + 0.16) * (o.belly ? o.belly(x, y, z) : 1);
  return {
    bump: (x: number, y: number, z: number) => {
      sp.at(x, y, z, A);
      const k = bellyK(x, y, z);
      let h = fbm3((x * 3) / U, (y * 3) / U, (z * 3) / U) * 0.018 * U;
      if (k > 0) {
        // Щиток перекрывает следующий: плавный подъём и резкий обрыв
        const f = (A.s / o.scute) % 1;
        h += k * o.depth * (f < 0.82 ? 1 - f * 0.75 : ((1 - f) / 0.18) * 0.385 + ((f - 0.82) / 0.18) * 1);
      }
      if (o.ribs && z > o.ribs[0] && z < o.ribs[1]) {
        const q = (z - o.ribs[0]) / (o.ribs[1] - o.ribs[0]);
        h += Math.max(0, Math.sin(q * Math.PI * 7)) * 0.04 * U * Math.sin(q * Math.PI) * ss(Math.abs(A.side), 0.6, 0.9) * (1 - ss(A.dorsal, 0.3, 0.6));
      }
      return h;
    },
    paint: (c: THREE.Color, x: number, y: number, z: number, _n: THREE.Vector3, open: number) => {
      sp.at(x, y, z, A);
      const m = fbm3((x * 1.7) / U, (y * 1.7) / U, (z * 1.7) / U);
      const f = fbm3((x * 6) / U + 7, (y * 6) / U, (z * 6) / U);
      const d = A.dorsal + m * 0.35;
      c.copy(cs).lerp(cl, ss(-d, 0.0, 0.62)).lerp(cb, ss(d, 0.12, 0.78));
      // Поперечные тёмные полосы сходят со спины на бока
      const bar = ss(Math.sin((A.s / U) * 4.6 + m * 3) + f * 0.5, 0.35, 0.95) * ss(d, -0.25, 0.4);
      c.lerp(cb, bar * 0.6);
      c.multiplyScalar(1 + f * 0.35);
      const k = bellyK(x, y, z);
      if (k > 0) {
        const g = (A.s / o.scute) % 1;
        const q = cg.clone().multiplyScalar((0.62 + 0.42 * Math.min(1, g * 1.3)) * (1 + m * 0.25));
        if (g > 0.86) q.multiplyScalar(0.55);
        c.lerp(q, k);
      }
      if (o.feet) c.lerp(ct, Math.min(1, o.feet(x, y, z)) * 0.8);
      c.multiplyScalar(0.8 + 0.3 * open);
    },
  };
}

/** Добавить деталь в координатах тела к нужной кости (кость может быть повёрнута). */
export function onBone(body: THREE.Object3D, bone: THREE.Object3D, m: THREE.Object3D) {
  body.add(m);
  if (bone !== body) {
    m.updateWorldMatrix(true, false);
    bone.attach(m);
  }
  return m;
}
const _z = new THREE.Vector3();
/** Поставить деталь: её y — вдоль up, z — вперёд (к голове). */
export function frame(m: THREE.Object3D, p: THREE.Vector3, up: THREE.Vector3, fwd: THREE.Vector3) {
  const x = new THREE.Vector3().crossVectors(up, fwd).normalize();
  _z.crossVectors(x, up).normalize();
  m.position.copy(p);
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, _z));
}

export const HORN = { base: 0x2a1c16, tip: 0xb8a284 };
/** Шип гребня: плоский, загнутый к хвосту; высота 1, растёт по +y. */
export const blade = (dark: number, tip: number) => horn(`blade|${dark}|${tip}`, [[0, -0.12, 0.05], [0, 0.25, 0.04], [0, 0.62, -0.1], [0, 1, -0.42]], 0.085, 0.004, { base: dark, tip, ridge: 0.1, rings: 5, flat: 3.4, seg: 8, round: 10 });
export const spike = (dark: number, tip: number) => horn(`spike|${dark}|${tip}`, [[0, -0.1, 0], [0, 0.4, 0.02], [0, 0.75, -0.04], [0, 1, -0.16]], 0.2, 0.004, { base: dark, tip, ridge: 0.1, rings: 5, seg: 8, round: 7 });
/** Коготь: растёт по +z, загнут вниз; длина 1. */
export const talon = () => horn('talon', [[0, 0, -0.15], [0, 0.1, 0.3], [0, 0.02, 0.7], [0, -0.26, 1]], 0.24, 0.006, { base: 0x1a1412, tip: 0x7a6a56, seg: 8, round: 7, ridge: 0.05 });
/** Клык: растёт вниз по −y, длина 1. */
export const fang = () => horn('fang', [[0, 0.15, 0], [0, -0.3, 0.05], [0, -0.7, 0.04], [0, -1, -0.06]], 0.19, 0.004, { base: 0x9a7a4a, tip: 0xf2e8cc, seg: 5, round: 6 });

/** Гребень вдоль хребта от s0 до s1: n шипов, высота h(k), растут из поверхности. */
export function crest(body: THREE.Object3D, sp: Spine, hull: Sculpture, bones: { bone: THREE.Object3D; line: BoneLine }[], o: { s0: number; s1: number; n: number; h: (k: number) => number; geo: THREE.BufferGeometry; rough?: number; lean?: number; side?: number; far: number; sink?: number }) {
  const w = boneWeights(bones.map((b) => b.line), 6);
  for (let i = 0; i < o.n; i++) {
    const k = o.n === 1 ? 0 : i / (o.n - 1);
    const { p, t, up } = sp.point(lerp(o.s0, o.s1, k));
    for (const sd of o.side ? [-1, 1] : [0]) {
      const u = up.clone();
      if (sd) u.applyAxisAngle(t, sd * -o.side!);
      const R = hull.hit(p.x, p.y, p.z, u.x, u.y, u.z, o.far);
      const h = o.h(k);
      const q = p.clone().addScaledVector(u, R - (o.sink ?? 0.05) * h);
      const m = part(o.geo, 0xffffff, { rough: o.rough ?? 0.42, outline: false });
      frame(m, q, u.clone().addScaledVector(t, -(o.lean ?? 0.35)).normalize(), t);
      m.scale.setScalar(h);
      const best = w(p.x, p.y, p.z).reduce((a, b) => (b[1] > a[1] ? b : a));
      onBone(body, bones[best[0]].bone, m);
    }
  }
}

// ------------------------------------------------------------------ головы

/** Вид головы дракона в единицах большого дракона (череп ≈ 0,45, нос на z ≈ 1,35). */
export interface HeadLook {
  key: string;
  coat: Coat;
  /** Ширина морды и длина (1 — большой дракон). */
  wide: number;
  long: number;
  cell: number;
  uv: number;
  iris: number;
  iris2: number;
  glow: number;
  teeth: number;
  /** Плотоядная узкая морда или тупая с крупной челюстью. */
  heavy?: boolean;
}
const MOUTH_Y = -0.19;
export function wyrmHead(H: THREE.Group, jaw: THREE.Group, neck: THREE.Object3D, L: HeadLook) {
  const W = L.wide;
  const Z = (z: number) => (z > 0.2 ? 0.2 + (z - 0.2) * L.long : z);
  const cl: Clay[] = [];
  const add = (c: Clay) => {
    const f = (p: V3): V3 => [p[0] * W, p[1], Z(p[2])];
    const q: Clay = { ...c, a: f(c.a), b: c.b && f(c.b), s: c.s && ([c.s[0] * W, c.s[1], c.s[2] * (c.a[2] > 0.3 ? L.long : 1)] as V3) };
    cl.push(q);
    if (Math.abs(c.a[0]) > 1e-6 || (c.b && Math.abs(c.b[0]) > 1e-6)) cl.push({ ...q, a: [-q.a[0], q.a[1], q.a[2]], b: q.b && [-q.b[0], q.b[1], q.b[2]], rot: q.rot && [q.rot[0], -q.rot[1], -q.rot[2]] });
  };
  const hv = L.heavy ? 1 : 0;
  // Затылок и мозговая коробка, жевательные мышцы
  add({ a: [0, -0.42, -0.4], b: [0, 0.0, -0.1], r: 0.36, r2: 0.34 });
  add({ a: [0, 0.1, -0.22], s: [0.27, 0.22, 0.2], k: 0.1 });
  add({ a: [0, 0.09, 0.02], s: [0.35, 0.28, 0.42], k: 0.12 });
  add({ a: [0.27, -0.1, -0.02], s: [0.17, 0.25 + hv * 0.04, 0.3], rot: [0.25, 0, -0.1], k: 0.09 });
  // Морда: спинка, скулы, губы, кончик носа
  add({ a: [0, 0.05, 0.62], s: [0.225, 0.19, 0.55], k: 0.12 });
  add({ a: [0, 0.03, 1.12], s: [0.185 + hv * 0.03, 0.15, 0.24], k: 0.09 });
  add({ a: [0.055, 0.2, 0.42], b: [0.04, 0.15, 1.12], r: 0.05, r2: 0.04, k: 0.05 });
  add({ a: [0.3, -0.03, 0.12], b: [0.2, -0.06, 0.62], r: 0.085, r2: 0.06, k: 0.06 });
  add({ a: [0.215, -0.12, 0.3], b: [0.165, -0.125, 0.95], r: 0.055, r2: 0.055, k: 0.045 });
  add({ a: [0.165, -0.125, 0.95], b: [0.05, -0.13, 1.28], r: 0.055, r2: 0.055, k: 0.035 });
  // Клыковые бугры и нависающий кончик носа: линия рта волной, без улыбки
  add({ a: [0.165, -0.165, 0.86], s: [0.05, 0.075, 0.13], k: 0.04 });
  add({ a: [0.06, -0.15, 1.27], s: [0.075, 0.075, 0.07], k: 0.04 });
  // Ноздри
  add({ a: [0.1, 0.12, 1.2], s: [0.07, 0.055, 0.1], rot: [0.2, 0.3, 0], k: 0.04 });
  add({ a: [0.128, 0.125, 1.265], s: [0.028, 0.026, 0.05], rot: [0.2, 0.5, 0], k: 0.025, cut: true, col: 0x140605 });
  // Надбровные гребни нависают над глазами
  add({ a: [0.13, 0.27, 0.56], b: [0.265, 0.305, 0.26], r: 0.045, r2: 0.075, k: 0.05 });
  add({ a: [0.265, 0.305, 0.26], b: [0.29, 0.28, -0.06], r: 0.075, r2: 0.07, k: 0.05 });
  add({ a: [0.268, 0.15, 0.33], s: [0.085, 0.078, 0.125], rot: [0, 0.3, 0], k: 0.05, cut: true, col: 0x1c0a08 });
  // Веки: верхнее и нижнее — складками вокруг глаза
  add({ a: [0.215, 0.205, 0.45], b: [0.292, 0.225, 0.33], r: 0.026, k: 0.02 });
  add({ a: [0.292, 0.225, 0.33], b: [0.3, 0.17, 0.215], r: 0.026, k: 0.02 });
  add({ a: [0.215, 0.13, 0.46], b: [0.285, 0.075, 0.34], r: 0.026, k: 0.02 });
  add({ a: [0.285, 0.075, 0.34], b: [0.3, 0.12, 0.21], r: 0.026, k: 0.02 });
  // Впадина под глазом и складка в углу пасти
  add({ a: [0.245, 0.02, 0.5], b: [0.21, 0.01, 0.8], r: 0.03, k: 0.07, cut: true });
  // Основания рогов
  add({ a: [0.2, 0.29, -0.14], r: 0.115, k: 0.07 });
  // Челюсть
  add({ a: [0.25, -0.27, -0.02], b: [0.145, -0.29, 0.75], r: 0.1 + hv * 0.03, r2: 0.075 + hv * 0.02, k: 0.05 });
  add({ a: [0.145, -0.29, 0.75], b: [0.045, -0.285, 1.2], r: 0.075 + hv * 0.02, r2: 0.07 + hv * 0.02, k: 0.04 });
  add({ a: [0, -0.315, 0.5], s: [0.19, 0.065 + hv * 0.05, 0.6], k: 0.07 });
  add({ a: [0, -0.33, 1.12], s: [0.09, 0.07, 0.1], k: 0.05 });
  // Пасть
  cl.push({ a: [0, MOUTH_Y - 0.012, Z(0.8)], s: [0.25 * W, 0.03, 0.62 * L.long], k: 0.02, cut: true, col: 0x4a0e0c });
  for (const s of [-1, 1]) cl.push({ a: [s * 0.21 * W, MOUTH_Y - 0.01, Z(0.42)], b: [s * 0.27 * W, MOUTH_Y - 0.085, Z(0.2)], r: 0.022, k: 0.02, cut: true, col: 0x4a0e0c });
  const cb = C(L.coat.back), cs = C(L.coat.side), cl2 = C(L.coat.low), cg = C(L.coat.belly), ct = C(L.coat.tip);
  const geo = sculpt(`wyrmHead|${L.key}`, cl, {
    cell: L.cell, col: 0xffffff, uv: L.uv, ao: 0.75, reach: 0.12,
    bump: (x, y, z) => {
      // Мелкие щитки на морде и переносице, складки за челюстью
      const nose = ss(y, 0.08, 0.2) * ss(z, 0.45, 0.6) * (1 - ss(Math.abs(x), 0.1, 0.18));
      const plates = Math.abs(Math.sin((z / L.long) * 15)) ** 0.5;
      const cheek = ss(-z, -0.05, 0.25) * (1 - ss(y, 0.0, 0.15));
      return fbm3(x * 9, y * 9, z * 9) * 0.016 - nose * (1 - plates) * 0.024 - cheek * Math.abs(Math.sin(z * 26 + y * 9)) ** 6 * 0.014;
    },
    paint: (c, x, y, z, n, open) => {
      const red = c.r > 0.12 && c.r < 0.5 && c.g < 0.05;
      const inside = c.r < 0.9;
      const keep = c.clone();
      const m = fbm3(x * 5, y * 5, z * 5), f = fbm3(x * 14, y * 14, z * 14);
      const d = n.y + m * 0.6;
      c.copy(cs).lerp(cl2, ss(-d, 0.05, 0.6)).lerp(cb, ss(d, 0.15, 0.85) * 0.85);
      // Горло и подбородок светлые, нос и губы тёмные
      c.lerp(cg, ss(-y, 0.27, 0.36) * ss(-n.y, 0.1, 0.6) * 0.85);
      c.lerp(ct, ss(z / L.long, 0.95, 1.35) * 0.65);
      const lip = 1 - ss(Math.abs(y - MOUTH_Y), 0.02, 0.07);
      c.lerp(ct, lip * ss(z, 0.2, 0.4) * 0.6);
      const eye = 1 - ss(Math.hypot(Math.abs(x) - 0.27 * W, y - 0.15, (z - Z(0.33)) * 0.8), 0.07, 0.17);
      c.lerp(cb, eye * 0.6);
      c.multiplyScalar((1 + f * 0.4) * (0.78 + 0.32 * open));
      if (inside) c.lerp(keep, red || keep.r < 0.05 ? 0.92 : 0);
    },
    weights: (_x, y, z) => {
      const j = (1 - ss(y - Math.max(0, 0.25 - z) * 0.35, MOUTH_Y - 0.03, MOUTH_Y + 0.006)) * ss(z, -0.12, 0.12);
      // Затылок и горло держатся за шею: голова запрокидывается — кожа тянется, а не вылезает зобом
      const n = ss(-(z * 0.75 + y * 0.66), 0.12, 0.42) * (1 - j);
      return [[0, 1 - j - n], [1, j], [2, n]];
    },
  });
  const m = part(geo, 0xffffff, { map: fine() ? dragonHideTex() : undefined, rough: 0.46, outline: false });
  m.userData.bones = [H, jaw, neck];
  H.add(m);
  // Зубы: кривые клыки разной длины; у нижних — своя кость
  const put = (g: THREE.Object3D, geom: THREE.BufferGeometry, p: V3, rot: V3, k: number, rough = 0.32) => {
    const q = part(geom, 0xffffff, { pos: p, rot, scale: k, rough, outline: false });
    g.add(q);
    return q;
  };
  const J = jaw.position;
  const lipAt = (t: number, low: boolean): [number, number] => {
    // t: 0 — угол пасти, 1 — кончик носа
    const a: [number, number][] = low ? [[0.205, 0.36], [0.135, 0.76], [0.09, 1.02], [0.03, 1.2]] : [[0.21, 0.34], [0.168, 0.74], [0.135, 1.0], [0.045, 1.26]];
    // Равномерно по длине губы, а не по точкам
    const d = [0, 1, 2].map((i) => Math.hypot(a[i + 1][0] - a[i][0], a[i + 1][1] - a[i][1]));
    let q = t * (d[0] + d[1] + d[2]), i = 0;
    while (i < 2 && q > d[i]) q -= d[i++];
    q /= d[i];
    return [lerp(a[i][0], a[i + 1][0], q) * W, Z(lerp(a[i][1], a[i + 1][1], q))];
  };
  const nT = fine() ? L.teeth : Math.ceil(L.teeth / 2);
  for (const s of [-1, 1]) {
    for (let i = 0; i < nT; i++) {
      const t = (i + 0.4) / nT;
      const [x, z] = lipAt(t, false);
      const big = [0.55, 1, 0.65, 0.8][i % 4] * (t > 0.55 && t < 0.85 ? 1.35 : 0.85);
      put(H, fang(), [s * x, MOUTH_Y + 0.022, z], [0, s * 0.3, s * 0.1], 0.135 * big);
      const [x2, z2] = lipAt(Math.min(0.97, t + 0.5 / nT), true);
      put(jaw, fang(), [s * x2 - J.x, MOUTH_Y - 0.045 - J.y, z2 - J.z], [Math.PI, 0, -s * 0.12], 0.115 * [0.7, 0.9, 0.6, 1.1][i % 4] * (t > 0.7 ? 1.25 : 0.85));
    }
    const e = part(beastEye(0.088, L.iris, L.iris2, { slit: true, glow: L.glow, white: L.iris2, pupil: 0.42 }), 0xffffff, { pos: [s * 0.236 * W, 0.15, Z(0.325)], rot: [0.05, s * 1.02, 0], rough: 0.08, outline: false });
    H.add(e);
  }
  // Язык и нёбо
  const tongue = part(horn('wyrmTongue', [[0, 0, 0], [0, 0.05, 0.3], [0, 0.045, 0.6], [0, 0.0, 0.85]], 0.1, 0.02, { base: 0x4a1014, tip: 0x9a3038, flat: 0.35, ridge: 0, seg: 12 }), 0xffffff, { pos: [0, MOUTH_Y - 0.05 - J.y, 0.2 - J.z], scale: [W, 1, L.long], rough: 0.25, outline: false });
  jaw.add(tongue);
}

/** Рог на голове: зеркальная пара. */
export function hornPair(H: THREE.Object3D, key: string, pts: V3[], r0: number, r1: number, o: Parameters<typeof horn>[4] = {}) {
  for (const s of [-1, 1]) H.add(part(horn(`${key}|${s}`, pts.map(([x, y, z]): V3 => [s * x, y, z]), r0, r1, { base: HORN.base, tip: HORN.tip, ridge: 0.13, rings: 10, ...o }), 0xffffff, { rough: 0.45, outline: false }));
}

// ------------------------------------------------------------------ крылья

const FINGERS: [number, number][] = [[1.0, -0.02], [0.86, -0.32], [0.5, -0.52], [0.16, -0.5]];
const WRIST: [number, number] = [0.42, 0.2];
/**
 * Перепонка: полотнища между пальцами с провисанием, лучистыми складками от запястья и рваной кромкой; в вершинах — тон: у костей
 * темнее, к середине полотнища светлее (просвечивает).
 */
function membrane(side: number, sag: number, edge: number, mid: number, root: number): THREE.BufferGeometry {
  const rows = fine() ? 10 : 3, cols = finest() ? 22 : fine() ? 16 : 5;
  const S: [number, number] = [0, 0.06], B: [number, number] = [0.0, -0.16];
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const cE = C(edge), cM = C(mid), cR = C(root), c = new THREE.Color();
  const bez = (a: [number, number], q: [number, number], b: [number, number], t: number) => [0, 1].map((i) => (1 - t) * (1 - t) * a[i] + 2 * (1 - t) * t * q[i] + t * t * b[i]);
  const panel = (apex: [number, number], a: [number, number], q: [number, number], b: [number, number], sg: number, seed: number, torn: number) => {
    const base = pos.length / 3;
    for (let r = 0; r <= rows; r++)
      for (let k = 0; k <= cols; k++) {
        const u = k / cols;
        const e = bez(a, q, b, u);
        const mid1 = Math.sin(Math.PI * u);
        // Рваная кромка: редкие глубокие надрывы и мелкая бахрома, у самых костей кромка целая
        const n1 = noise3(u * 9 + seed * 7.3, seed, 0.5), n2 = noise3(u * 26 + seed, 3.1, seed);
        const tear = torn * mid1 * (Math.max(0, n1 - 0.35) * 0.34 + Math.max(0, n2) * 0.05);
        const t = (r / rows) * (1 - tear * ss(r / rows, 0.5, 1));
        const x = apex[0] + (e[0] - apex[0]) * t, z = apex[1] + (e[1] - apex[1]) * t;
        const len = Math.hypot(e[0] - apex[0], e[1] - apex[1]);
        const fold = Math.sin(u * Math.PI * 7 + seed * 2) * 0.012 * ss(t, 0.05, 0.5) * mid1;
        const y = -sg * mid1 * Math.sin(Math.PI * 0.5 * t) * len + fold * len * 1.6;
        pos.push(side * x, y, z);
        uv.push(x * 1.6, z * 1.6);
        c.copy(cE).lerp(cM, Math.pow(mid1, 0.8) * ss(t, 0.15, 0.6)).lerp(cE, ss(t, 0.86, 1) * 0.75).lerp(cR, (1 - ss(Math.hypot(x, z), 0.05, 0.42)) * 0.8);
        c.multiplyScalar(0.92 + 0.2 * noise3(x * 9, z * 9, seed));
        col.push(c.r, c.g, c.b);
      }
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < cols; k++) {
        const i0 = base + r * (cols + 1) + k, i1 = i0 + cols + 1;
        if (side > 0) idx.push(i0, i1, i0 + 1, i0 + 1, i1, i1 + 1);
        else idx.push(i0, i0 + 1, i1, i0 + 1, i1 + 1, i1);
      }
  };
  const inward = (a: [number, number], b: [number, number], k: number): [number, number] => [(a[0] + b[0]) / 2 * (1 - k) + WRIST[0] * k, (a[1] + b[1]) / 2 * (1 - k) + WRIST[1] * k];
  panel(WRIST, [0.72, 0.17], [0.88, 0.1], FINGERS[0], sag * 0.3, 1, 0);
  for (let i = 0; i < 3; i++) panel(WRIST, FINGERS[i], inward(FINGERS[i], FINGERS[i + 1], 0.42), FINGERS[i + 1], sag, i + 2, 1);
  panel(WRIST, FINGERS[3], inward(FINGERS[3], B, 0.3), B, sag * 0.8, 6, 0.6);
  panel(S, WRIST, [0.25, -0.02], B, sag * 0.5, 7, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return own(g);
}

export interface WingLook {
  key: string;
  span: number;
  arm: number;
  bone: number;
  edge: number;
  mid: number;
  root: number;
  glow: number;
}
/** Крыло: плечо в начале координат, размах вдоль ±x, задняя кромка к −z; рука вылеплена с мышцами, пальцы — кости с суставами. */
export function wyrmWing(L: WingLook, side: number): THREE.Group {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  const memb = new THREE.Mesh(membrane(side, 0.1, L.edge, L.mid, L.root), toon(0xffffff, { side: THREE.DoubleSide, rough: 0.6, vertexColors: true, map: fine() ? membraneTex() : undefined, emissive: L.glow, emissiveIntensity: fine() ? 0.55 : 0.3 }));
  memb.userData.noBake = true;
  memb.castShadow = true;
  inner.add(memb);
  const X = (x: number, y: number, z: number): V3 => [side * x, y, z];
  const arm: Clay[] = [
    { a: X(-0.02, 0.0, 0.055), b: X(0.2, 0.012, 0.125), r: 0.062, r2: 0.04 },
    { a: X(0.09, 0.022, 0.1), s: [0.085, 0.035, 0.045], rot: [0, side * -0.35, 0], k: 0.02 },
    { a: X(0.08, 0.0, 0.055), s: [0.08, 0.034, 0.035], rot: [0, side * -0.35, 0], k: 0.02 },
    { a: X(0.2, 0.012, 0.125), r: 0.044, k: 0.02 },
    { a: X(0.2, 0.012, 0.125), b: X(0.42, 0.012, 0.2), r: 0.038, r2: 0.026, k: 0.015 },
    { a: X(0.28, 0.018, 0.16), s: [0.065, 0.028, 0.034], rot: [0, side * -0.33, 0], k: 0.018 },
    { a: X(0.42, 0.012, 0.2), s: [0.045, 0.036, 0.04], k: 0.02 },
    { a: X(0.42, 0.014, 0.2), b: X(0.45, 0.03, 0.25), r: 0.026, r2: 0.018, k: 0.015 },
  ];
  const ca = C(L.arm), cbn = C(L.bone);
  inner.add(part(sculpt(`wingArm|${L.key}|${side}`, arm, {
    cell: 0.0125, col: 0xffffff, uv: 2.4, ao: 0.5, reach: 0.03,
    paint: (c, x, y, z, n) => {
      const m = fbm3(x * 14, y * 14, z * 14);
      c.copy(ca).lerp(cbn, ss(Math.abs(x), 0.22, 0.44) * 0.8 + ss(n.y, 0.4, 0.95) * 0.3).multiplyScalar(1 + m * 0.4);
    },
  }), 0xffffff, { map: fine() ? dragonHideTex() : undefined, rough: 0.5, outline: false }));
  // Пальцы: по две-три фаланги с утолщёнными суставами, чуть выгнуты
  FINGERS.forEach(([fx, fz], i) => {
    const pts: V3[] = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const bow = Math.sin(Math.PI * t) * 0.022;
      const dx = fx - WRIST[0], dz = fz - WRIST[1], l = Math.hypot(dx, dz);
      pts.push(X(WRIST[0] + dx * t - (dz / l) * bow * -1, 0.012 + bow * 0.5, WRIST[1] + dz * t + (dx / l) * bow));
    }
    inner.add(part(horn(`wingF|${L.key}|${side}|${i}`, pts, 0.021 - i * 0.0015, 0.005, { base: L.bone, tip: L.bone, rings: i === 3 ? 2 : 3, ridge: -0.42, seg: 26 }), 0xffffff, { rough: 0.6, outline: false }));
    if (fine()) {
      const c = part(talon(), 0xffffff, { pos: X(fx - (fx - WRIST[0]) * 0.02, 0.013, fz - (fz - WRIST[1]) * 0.02), scale: 0.05, rough: 0.35, outline: false });
      c.rotation.y = Math.atan2(side * (fx - WRIST[0]), fz - WRIST[1]);
      inner.add(c);
    }
  });
  const th = part(talon(), 0xffffff, { pos: X(0.45, 0.03, 0.245), rot: [-0.2, side * 0.35, 0], scale: 0.085, rough: 0.35, outline: false });
  inner.add(th);
  inner.scale.setScalar(L.span);
  g.add(inner);
  return g;
}
