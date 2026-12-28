import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rarity } from '@game/shared';
import { G, RARITY_HEX, part, toon } from './toon';
import { leatherTex, metalTex, woodTex } from './textures';
import { cached, lathe, plate, tube, type Pt } from './forge';
import { RANK, add, gem, halo, type Built } from './equipment';
import { fine } from './details';
import { seg } from './detail';

/**
 * Щиты воина — у каждого оружия свой: меч — рыцарский геральдический, топор — круглый с умбоном, молот — тяжёлая павеза,
 * копьё — вытянутый миндалевидный с выемками под древко, кистень — звёздчатый с шипами. Редкость оружия — отделка:
 * доски и железо → крашеное поле и латунь → воронёная сталь с рунами → золото и эмаль → чернёная сталь и жар.
 * Все щиты выпуклые: поле, кант, полосы и накладки ложатся на одну поверхность f(x, y) (ось z — наружу, хват — у начала).
 */

type Fn = (x: number, y: number) => number;
interface Form {
  key: string;
  out: Pt[];
  f: Fn;
}

/** Расстояние от середины щита до края в направлении a (контур «звёздный» относительно начала координат). */
function reach(out: Pt[], a: number): number {
  const c = Math.cos(a);
  const s = Math.sin(a);
  let best = Infinity;
  for (let i = 0; i < out.length; i++) {
    const [x1, y1] = out[i];
    const [x2, y2] = out[(i + 1) % out.length];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const den = c * dy - s * dx;
    if (Math.abs(den) < 1e-9) continue;
    const t = (x1 * dy - y1 * dx) / den;
    const u = (x1 * s - y1 * c) / den;
    if (t > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
  }
  return Number.isFinite(best) ? best : 0.3;
}

const TAU = Math.PI * 2;
/** Углы обхода: равномерно и точно через вершины контура (углы щита остаются острыми). */
function angles(F: Form, a0: number, a1: number, n: number): number[] {
  const as: number[] = [];
  for (let i = 0; i <= n; i++) as.push(a0 + ((a1 - a0) * i) / n);
  const eps = ((a1 - a0) / n) * 0.3;
  for (const [x, y] of F.out) {
    let a = Math.atan2(y, x);
    while (a < a0) a += TAU;
    while (a > a1) a -= TAU;
    if (a <= a0 + 1e-6 || a >= a1 - 1e-6) continue;
    const near = as.findIndex((q, i) => i > 0 && i < as.length - 1 && Math.abs(q - a) < eps);
    if (near >= 0) as[near] = a;
    else as.push(a);
  }
  return as.sort((p, q) => p - q);
}

interface SkinOpts {
  /** Доли радиуса и углы участка. */
  r0?: number;
  r1?: number;
  a0?: number;
  a1?: number;
  /** Закрутка: край сдвинут на столько радиан относительно середины. */
  tw?: number;
  lift?: number;
  /** Изнанка (смотрит назад). */
  back?: boolean;
  /** Повторов фактуры на единицу длины. */
  uv?: number;
}
/** Участок поверхности щита: поле, сектор, кольцо или изнанка. */
function skin(F: Form, o: SkinOpts = {}): THREE.BufferGeometry {
  const { r0 = 0, r1 = 1, a0 = -Math.PI / 2, a1 = a0 + TAU, tw = 0, lift = 0, back = false, uv = 1.4 } = o;
  return cached(`shskin|${F.key}|${r0}|${r1}|${a0}|${a1}|${tw}|${lift}|${back}|${uv}`, () => {
    const as = tw ? Array.from({ length: 9 }, (_, i) => a0 + ((a1 - a0) * i) / 8) : angles(F, a0, a1, Math.max(4, Math.round((seg(34) * (a1 - a0)) / TAU)));
    const nr = Math.max(tw ? 5 : 2, Math.round(4 * (r1 - r0)));
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= nr; j++) {
      const u = r0 + ((r1 - r0) * j) / nr;
      for (const a of as) {
        const b = a + tw * u;
        const R = reach(F.out, b) * u;
        const x = Math.cos(b) * R;
        const y = Math.sin(b) * R;
        pos.push(x, y, F.f(x, y) + lift);
        uvs.push(x * uv + 0.5, y * uv + 0.5);
      }
    }
    const w = as.length;
    for (let j = 0; j < nr; j++)
      for (let i = 0; i < w - 1; i++) {
        const p = j * w + i;
        if (back) idx.push(p, p + 1, p + w, p + 1, p + w + 1, p + w);
        else idx.push(p, p + w, p + 1, p + 1, p + w, p + w + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Кант: профиль [вбок от края, вглубь] обходит щит по контуру (u — на какой доле радиуса лежит). */
function rim(F: Form, id: string, prof: Pt[], u = 1): THREE.BufferGeometry {
  return cached(`shrim|${F.key}|${id}|${u}`, () => {
    const as = angles(F, -Math.PI / 2, -Math.PI / 2 + TAU, seg(38));
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const n = prof.length;
    let len = 0;
    let px = 0;
    let py = 0;
    as.forEach((a, i) => {
      const R = reach(F.out, a) * u;
      const x = Math.cos(a) * R;
      const y = Math.sin(a) * R;
      if (i) len += Math.hypot(x - px, y - py);
      px = x;
      py = y;
      const z = F.f(x, y);
      // Грани профиля — со своими нормалями (кант кованый, а не резиновый)
      for (let k = 0; k < n; k++) {
        const [d, dz] = prof[k];
        const [e, ez] = prof[(k + 1) % n];
        for (const [q, qz] of [[d, dz], [e, ez]]) {
          pos.push(Math.cos(a) * (R + q), Math.sin(a) * (R + q), z + qz);
          uvs.push(len * 2, k / n);
        }
      }
    });
    const w = n * 2;
    for (let i = 0; i < as.length - 1; i++)
      for (let k = 0; k < n; k++) {
        const p = i * w + k * 2;
        idx.push(p, p + 1, p + w, p + 1, p + w + 1, p + w);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}
/** Профиль канта: ширина, выступ вперёд, толщина назад. Обход — против часовой, если смотреть вдоль края. */
const band = (w: number, up: number, down = 0.034): Pt[] => [[-w, 0.001], [-w * 0.82, up * 0.8], [-w * 0.35, up], [w * 0.25, up * 0.72], [w * 0.42, -down * 0.3], [w * 0.25, -down], [-w * 0.8, -down]];

/** Полоса по поверхности вдоль ломаной: кресты, шевроны, лучи, молнии, трещины. */
function strip(F: Form, id: string, pts: Pt[], w: number | ((u: number) => number), th = 0.01, lift = 0): THREE.BufferGeometry {
  return cached(`shstrip|${F.key}|${id}|${th}|${lift}`, () => {
    const P: Pt[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.075));
      for (let k = 0; k < n; k++) P.push([x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n]);
    }
    P.push(pts[pts.length - 1]);
    const pos: number[] = [];
    const idx: number[] = [];
    const prof: Pt[] = [[-1, -0.004], [-0.78, th], [0.78, th], [1, -0.004]];
    const edge = (i: number, j: number): Pt => {
      const l = Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]) || 1;
      return [-(P[j][1] - P[i][1]) / l, (P[j][0] - P[i][0]) / l];
    };
    P.forEach(([x, y], i) => {
      const a = edge(Math.max(0, i - 1), Math.max(1, i));
      const b = edge(Math.min(P.length - 2, i), Math.min(P.length - 1, i + 1));
      let nx = a[0] + b[0];
      let ny = a[1] + b[1];
      const l = Math.hypot(nx, ny) || 1;
      // Стык под углом: полоса не сужается на изломе
      const k = Math.min(1.6, 2 / l);
      nx = (nx / l) * k;
      ny = (ny / l) * k;
      const hw = (typeof w === 'number' ? w : w(i / (P.length - 1))) / 2;
      for (let q = 0; q < 3; q++)
        for (const [s, z] of [prof[q], prof[q + 1]]) {
          const vx = x + nx * s * hw;
          const vy = y + ny * s * hw;
          pos.push(vx, vy, F.f(vx, vy) + lift + z);
        }
    });
    for (let i = 0; i < P.length - 1; i++)
      for (let q = 0; q < 3; q++) {
        const p = i * 6 + q * 2;
        idx.push(p, p + 6, p + 1, p + 1, p + 6, p + 7);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 === 2 ? [] : [pos[i] * 2])), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // Обход зависит от направления полосы — лицом всегда наружу
    const nz = g.getAttribute('normal');
    let sum = 0;
    for (let i = 0; i < nz.count; i++) sum += nz.getZ(i);
    if (sum < 0) {
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      g.setIndex(idx);
      g.computeVertexNormals();
    }
    return g;
  });
}

/** Накладка (эмблема) из плоской детали: сдвинута, повёрнута и облегает поверхность щита. */
function lay(F: Form, id: string, src: THREE.BufferGeometry, x: number, y: number, dz: number, k = 1, rot = 0, flip = false): THREE.BufferGeometry {
  return cached(`shlay|${F.key}|${id}|${x}|${y}|${dz}|${k}|${rot}|${flip}`, () => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (rot) g.rotateZ(rot);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i) * k * (flip ? -1 : 1) + x;
      const vy = p.getY(i) * k + y;
      p.setXYZ(i, vx, vy, p.getZ(i) + F.f(vx, vy) + dz);
    }
    if (flip) {
      for (const at of Object.values(g.attributes) as THREE.BufferAttribute[]) {
        const s = at.itemSize;
        for (let i = 0; i < at.count; i += 3) for (let c = 0; c < s; c++) {
          const a = at.array as Float32Array;
          const t = a[(i + 1) * s + c];
          a[(i + 1) * s + c] = a[(i + 2) * s + c];
          a[(i + 2) * s + c] = t;
        }
      }
    }
    g.computeVertexNormals();
    return g;
  });
}

/** Сглаживание половины контура (x ≥ 0, сверху вниз) кривой и зеркало. */
function mirror(right: Pt[], n = 26): Pt[] {
  const c = new THREE.CatmullRomCurve3(right.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  const R = c.getPoints(n).map((v) => [v.x, v.y] as Pt);
  const L = R.slice().reverse().map(([x, y]) => [-x, y] as Pt);
  return [...R, ...L.filter(([x]) => x < -1e-4)];
}

// ------------------------------------------------------------------ формы

const C0 = -0.012;
const star = (n: number, r1: number, r2: number, a0 = Math.PI / 2): Pt[] => Array.from({ length: n * 2 }, (_, i) => { const a = a0 + (i * Math.PI) / n; const r = i % 2 ? r2 : r1; return [Math.cos(a) * r, Math.sin(a) * r] as Pt; });
/** Рыцарский: прямой верх с «ушками», бока сходятся к острию. */
const HEATER: Form = {
  key: 'heater',
  out: [[0, 0.345], [0.16, 0.352], [0.3, 0.385], ...mirror([[0.302, 0.3], [0.3, 0.08], [0.262, -0.12], [0.16, -0.3], [0, -0.445]]).filter(([x], i, a) => i < a.length / 2 || x < 0), [-0.3, 0.385], [-0.16, 0.352]],
  f: (x, y) => C0 - 0.62 * x * x - 0.1 * y * y,
};
const ROUND: Form = {
  key: 'round',
  out: Array.from({ length: 40 }, (_, i) => [Math.cos((i / 40) * TAU) * 0.375, Math.sin((i / 40) * TAU) * 0.375] as Pt),
  f: (x, y) => C0 - 0.42 * (x * x + y * y),
};
/** Павеза: высокая плита со срезанными плечами и продольным ребром. */
const PAVISE: Form = {
  key: 'pavise',
  out: mirror([[0, 0.5], [0.15, 0.478], [0.255, 0.4], [0.292, 0.3], [0.302, 0], [0.298, -0.33], [0.268, -0.46], [0.16, -0.52], [0, -0.535]], 30),
  f: (x) => C0 + 0.004 - 0.72 * x * x + 0.022 * Math.exp(-(x * x) / 0.0045),
};
/** Миндалевидный: круглый верх, длинное остриё и по выемке с боков — опереть древко копья. */
const KITE: Form = {
  key: 'kite',
  out: mirror([[0, 0.47], [0.13, 0.452], [0.232, 0.395], [0.28, 0.32], [0.284, 0.283], [0.232, 0.255], [0.208, 0.215], [0.232, 0.175], [0.292, 0.142], [0.296, 0.04], [0.272, -0.09], [0.205, -0.29], [0.11, -0.5], [0, -0.7]], 44),
  f: (x, y) => C0 - 0.66 * x * x - 0.07 * y * y,
};
const STAR: Form = { key: 'star8', out: star(8, 0.4, 0.315), f: (x, y) => C0 + 0.004 - 0.5 * (x * x + y * y) };

// ------------------------------------------------------------------ сборка

const at = (F: Form, a: number, u: number): Pt => {
  const R = reach(F.out, a) * u;
  return [Math.cos(a) * R, Math.sin(a) * R];
};

/** Рыцарский щит воина без оружия из лавки: выпуклый, поле в четверть (золотое и красное), крест-паттэ с кантом, стальной обод на заклёпках. */
export function buildShield(g: THREE.Group, out?: Built) {
  const F = HEATER;
  const put = (o: THREE.Object3D) => (out ? add(g, out, o) : g.add(o));
  const STEEL = { outline: false as const, metal: 0.82, rough: 0.28, map: metalTex() };
  const PAINT = { outline: false as const, rough: 0.5, metal: 0.08 };
  const LT = { outline: false as const, map: leatherTex(), rough: 0.8 };
  put(part(skin(F, { back: true, lift: -0.03 }), 0x8a5a34, { outline: false, map: woodTex(), rough: 0.85 }));
  put(part(tube('wsgrip', [[-0.062, 0.175, -0.045], [-0.062, 0.155, -0.088], [-0.062, 0.05, -0.097], [-0.062, -0.055, -0.088], [-0.062, -0.075, -0.045]], 0.02, 0.02, 7, 14), 0x4a2a18, LT));
  put(part(tube('wsstrap', [[-0.2, 0.17, -0.04], [-0.2, 0.165, -0.13], [-0.2, 0.115, -0.2], [-0.2, 0.05, -0.215], [-0.2, -0.015, -0.2], [-0.2, -0.065, -0.13], [-0.2, -0.07, -0.04]], 0.012, 0.012, 6, 18, 2.4), 0x4a2a18, { ...LT, pos: [0, 0, -0.03] }));
  put(part(rim(F, 'kband', band(0.034, 0.022)), 0xb9c2ca, { ...STEEL, outline: 0.02 }));
  // Четверти: золото и киноварь, между ними тонкий стальной крест-шов
  for (let q = 0; q < 4; q++) put(part(skin(F, { a0: (q * Math.PI) / 2, a1: ((q + 1) * Math.PI) / 2 }), q % 2 ? 0xe3b545 : 0xb93424, PAINT));
  const z = F.f;
  // Крест: кремовый кант и тёмно-красное поле, выпуклый
  const arms: [number, number, number][] = [[0, 1, 0.245], [0, -1, 0.3], [1, 0, 0.215], [-1, 0, 0.215]];
  for (const [i, [dx, dy, l]] of arms.entries()) {
    const c: Pt = [0, 0.03];
    const e = (k: number): Pt => [c[0] + dx * (l + k), c[1] + dy * (l + k)];
    put(part(strip(F, `kcrb${i}`, [c, e(0.012)], (u) => 0.104 + 0.128 * u ** 1.7, 0.009, 0.002), 0xf0e2bd, PAINT));
    put(part(strip(F, `kcr${i}`, [c, e(0)], (u) => 0.074 + 0.128 * u ** 1.7, 0.013, 0.006), 0x8f2118, PAINT));
  }
  if (!fine()) return;
  put(part(rim(F, 'kinner', [[-0.006, 0], [-0.003, 0.008], [0.003, 0.008], [0.006, 0]], 0.885), 0xd8b050, { outline: false, metal: 0.85, rough: 0.3 }));
  // Умбон-розетка в середине креста
  put(part(lathe('kboss', [[0, 0.036], [0.02, 0.034], [0.036, 0.022], [0.044, 0.01], [0.062, 0.008], [0.068, 0]], 20), 0xd8b050, { pos: [0, 0.03, z(0, 0.03) + 0.014], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.88, rough: 0.27 }));
  for (let i = 0; i < 18; i++) {
    const a = -Math.PI / 2 + ((i + 0.5) / 18) * TAU;
    const [x, y] = at(F, a, 0.958);
    put(part(G.sphere(0.0115, 7, 5), 0xe6ebef, { pos: [x, y, z(x, y) + 0.02], scale: [1, 1, 0.7], outline: false, metal: 0.85, rough: 0.25 }));
  }
  // Зарубки боёв: светлые сколы краски
  for (const [i, pts] of ([[[0.1, 0.25], [0.19, 0.17]], [[-0.2, -0.02], [-0.13, -0.09]], [[0.12, -0.17], [0.17, -0.13]]] as Pt[][]).entries()) put(part(strip(F, `kscar${i}`, pts, (u) => 0.012 * Math.sin(Math.PI * (0.1 + u * 0.85)), 0.0015, 0.003), 0xd9c39a, { outline: false, rough: 0.8 }));
  for (const y of [0.24, -0.16]) put(part(G.box(0.44, 0.042, 0.014), 0x6a6e74, { pos: [0, y, z(0.12, y) - 0.036], outline: false, metal: 0.75, rough: 0.4 }));
  for (const [x, y] of [[-0.062, 0.19], [-0.062, -0.09], [-0.2, 0.185], [-0.2, -0.085]]) put(part(G.sphere(0.013, 7, 5), 0xc9a24a, { pos: [x, y, z(x, y) - 0.036], outline: false, metal: 0.9, rough: 0.3 }));
}

/** Щит под оружие tpl его редкости. false — для такого оружия своего щита нет. */
export function buildWarShield(g: THREE.Group, tpl: string, r: Rarity, out: Built): boolean {
  const F = { sword: HEATER, axe: ROUND, hammer: PAVISE, spear: KITE, flail: STAR }[tpl];
  if (!F) return false;
  const k = RANK[r];
  const steel = [0x8c939b, 0xc2cbd4, 0x6d7690, 0xdfe3e6, 0x3a3033][k];
  const trim = [0x7c8189, 0xd0a648, 0xe2b23e, 0xffcf4a, 0xc85a2c][k];
  const paint = [0x8a5a30, 0x2f62a8, 0x55309a, 0xf2ead6, 0x5a1218][k];
  const second = [0x6f4524, 0xe9e2d0, 0x2a2438, 0xb32436, 0x1c1416][k];
  const lit = k >= 4 ? 0xff5a2a : RARITY_HEX[r];
  const put = (o: THREE.Object3D) => add(g, out, o);
  const M = (geo: THREE.BufferGeometry, col: number, o: { pos?: [number, number, number]; rot?: [number, number, number]; scale?: [number, number, number]; outline?: number } = {}) =>
    put(part(geo, col, { ...o, outline: o.outline ?? false, metal: k ? 0.8 : 0.7, rough: k ? 0.3 : 0.42, map: metalTex() }));
  const T = (geo: THREE.BufferGeometry, pos?: [number, number, number], rot?: [number, number, number]) => put(part(geo, trim, { pos, rot, outline: false, metal: k ? 0.88 : 0.7, rough: k ? 0.27 : 0.42 }));
  /** Крашеное поле: у простых — доски, дальше — эмаль с мягким блеском. */
  const P = (geo: THREE.BufferGeometry, col: number, wood = k === 0) => put(part(geo, col, { outline: false, rough: wood ? 0.85 : 0.48, metal: wood ? 0 : 0.12, map: wood ? woodTex() : undefined }));
  const hot: THREE.BufferGeometry[] = [];
  /** Светящееся — одним мешем на щит. */
  const E = (geo: THREE.BufferGeometry) => hot.push(geo);
  const stud = (x: number, y: number, s = 0.014, col = trim) => put(part(G.sphere(s, 8, 5), col, { pos: [x, y, F.f(x, y) + 0.004], scale: [1, 1, 0.7], outline: false, metal: 0.85, rough: 0.3 }));
  const boss = (s: number, y = 0, col = steel) => {
    const z = F.f(0, y);
    M(lathe('wsboss', [[0, 0.088], [0.04, 0.082], [0.072, 0.056], [0.088, 0.024], [0.112, 0.014], [0.12, 0]], 20), col, { rot: [Math.PI / 2, 0, 0], pos: [0, y, z - 0.004], scale: [s, s, s] });
    T(G.torus(0.09 * s, 0.009, TAU, 6, 26), [0, y, z + 0.018 * s]);
    if (fine()) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; put(part(G.sphere(0.009, 6, 4), trim, { pos: [Math.cos(a) * 0.106 * s, y + Math.sin(a) * 0.106 * s, z + 0.012], outline: false, metal: 0.85, rough: 0.3 })); }
  };
  const spike = (x: number, y: number, z: number, len: number, rad: number, dir: [number, number, number], col = steel) => {
    const m = part(G.cone(rad, len, 8), col, { outline: false, metal: 0.8, rough: 0.28 });
    const n = new THREE.Vector3(...dir).normalize();
    m.position.set(x + n.x * len * 0.45, y + n.y * len * 0.45, z + n.z * len * 0.45);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    put(m);
  };

  // Основа: изнанка из досок, поле и кованый кант — у всех; хват под кулаком и ремень на предплечье
  put(part(skin(F, { back: true, lift: -0.03 }), 0x8a5a34, { outline: false, map: woodTex(), rough: 0.85 }));
  const LT = { outline: false as const, map: leatherTex(), rough: 0.8 };
  put(part(tube('wsgrip', [[-0.062, 0.175, -0.045], [-0.062, 0.155, -0.088], [-0.062, 0.05, -0.097], [-0.062, -0.055, -0.088], [-0.062, -0.075, -0.045]], 0.02, 0.02, 7, 14), 0x4a2a18, LT));
  put(part(tube('wsstrap', [[-0.2, 0.17, -0.04], [-0.2, 0.165, -0.13], [-0.2, 0.115, -0.2], [-0.2, 0.05, -0.215], [-0.2, -0.015, -0.2], [-0.2, -0.065, -0.13], [-0.2, -0.07, -0.04]], 0.012, 0.012, 6, 18, 2.4), 0x4a2a18, { ...LT, pos: [0, 0, -0.03] }));
  if (fine()) {
    for (const y of [0.24, -0.16]) put(part(G.box(0.44, 0.042, 0.014), k >= 3 ? trim : 0x6a6e74, { pos: [0, y, F.f(0.12, y) - 0.036], outline: false, metal: 0.75, rough: 0.4 }));
    for (const [x, y] of [[-0.062, 0.19], [-0.062, -0.09], [-0.2, 0.185], [-0.2, -0.085]]) put(part(G.sphere(0.013, 7, 5), 0xc9a24a, { pos: [x, y, F.f(x, y) - 0.036], outline: false, metal: 0.9, rough: 0.3 }));
  }
  const wide = [0.03, 0.036, 0.042, 0.046, 0.044][k] * (tpl === 'hammer' ? 1.2 : 1);
  M(rim(F, `band${k}${tpl}`, band(wide, k ? 0.024 : 0.018)), k === 3 ? trim : steel, { outline: 0.02 });
  // Второй, тонкий кант внутри: у редких и выше
  if (k >= 1) (k === 3 ? (q: THREE.BufferGeometry) => M(q, steel) : T)(rim(F, 'inner', [[-0.009, 0], [-0.004, 0.011], [0.004, 0.011], [0.009, 0]], tpl === 'hammer' ? 0.84 : 0.86));
  const seams = (xs: number[]) => {
    for (const x of xs) {
      const up = reach(F.out, Math.PI / 2) ;
      const ys = Array.from({ length: 41 }, (_, i) => up - (i / 40) * (up + reach(F.out, -Math.PI / 2))).filter((y) => Math.hypot(x, y) < reach(F.out, Math.atan2(y, x)) * 0.96);
      if (ys.length > 1) P(strip(F, `seam${x}`, [[x, ys[0]], [x, ys[ys.length - 1]]], 0.011, 0.0015, 0.004), 0x3a2414, false);
    }
  };

  switch (tpl) {
    case 'sword': {
      P(skin(F), paint);
      if (k === 0) {
        // Учебный: доски, выгоревший красный крест, вмятины-заплаты
        seams([-0.18, -0.06, 0.06, 0.18]);
        P(strip(F, 'crv', [[0, 0.31], [0, -0.38]], 0.085, 0.004, 0.005), 0xa8412c);
        P(strip(F, 'crh', [[-0.26, 0.1], [0.26, 0.1]], 0.085, 0.0045, 0.005), 0xa8412c);
        boss(0.62, 0.1);
        for (const [x, y] of [[-0.24, 0.29], [0.24, 0.29], [-0.25, -0.06], [0.25, -0.06], [-0.13, -0.28], [0.13, -0.28], [0, -0.4]] as Pt[]) stud(x, y);
        const pz: Pt[] = [[-0.05, 0.035], [0.05, 0.03], [0.045, -0.035], [-0.045, -0.03]];
        M(lay(F, 'patch', plate('wspatch', pz, 0.01, 0.003), 0.15, -0.09, 0.008, 1, 0.3), 0x7a8088);
      } else if (k === 1) {
        // Геральдика: синее и белое поле в четверть, латунный шеврон и лилии
        for (const a of [0, Math.PI]) P(skin(F, { a0: a, a1: a + Math.PI / 2, r1: 0.86, lift: 0.004 }), second, false);
        T(strip(F, 'chev', [[-0.25, -0.13], [0, 0.09], [0.25, -0.13]], 0.066, 0.012, 0.003));
        const lily = fleur();
        for (const [x, y] of [[-0.135, 0.2], [0.135, 0.2], [0, -0.23]] as Pt[]) T(lay(F, 'lily', lily, x, y, 0.012, x ? 0.86 : 1));
        for (const [x, y] of [[-0.265, 0.34], [0.265, 0.34], [0, 0.325], [-0.283, 0.05], [0.283, 0.05], [-0.2, -0.22], [0.2, -0.22], [0, -0.42]] as Pt[]) stud(x, y, 0.012, steel);
      } else if (k === 2) {
        // Рунный: меч остриём вниз в кольце рун, крылья гарды
        P(skin(F, { a0: -Math.PI / 2, a1: Math.PI / 2, r1: 0.86, lift: 0.003 }), 0x6a3cb4, false);
        const blade = plate('wsblade', [[-0.028, 0.16], [0.028, 0.16], [0.026, -0.2], [0, -0.29], [-0.026, -0.2]], 0.018, 0.007);
        M(lay(F, 'blade', blade, 0, -0.02, 0.016), 0xc8d0de);
        for (const s of [false, true]) T(lay(F, 'wing', wing(), s ? -0.02 : 0.02, 0.1, 0.018, 0.78, 0, s));
        T(strip(F, 'hilt', [[0, 0.15], [0, 0.26]], 0.026, 0.02));
        T(G.torus(0.024, 0.009, TAU, 6, 14), [0, 0.28, F.f(0, 0.28) + 0.012]);
        put(gem(lit, 0.034, [0, 0.145, F.f(0, 0.145) + 0.04], out));
        E(runeArc(F, 9, 0.71, 0.036));
        corners(F, T, [[0.255, 0.335], [-0.255, 0.335]]);
      } else if (k === 3) {
        // Рассвет: солнце встаёт над алым полем, лучи золотые
        P(skin(F, { a0: Math.PI + 0.26, a1: TAU - 0.26, r1: 0.86, lift: 0.003 }), second, false);
        for (let i = 0; i < 9; i++) {
          const a = 0.12 + (i / 8) * (Math.PI - 0.24);
          const [x, y] = at(F, a, i % 2 ? 0.62 : 0.8);
          T(strip(F, `ray${i}`, [[Math.cos(a) * 0.1, Math.sin(a) * 0.1 - 0.05], [x, y - 0.05 * (1 - Math.sin(a))]], (u) => 0.042 * (1 - u * 0.86), 0.011, 0.002));
        }
        T(lay(F, 'sun', plate('wssun', arcPts(0.118, 0.02, Math.PI - 0.02), 0.03, 0.01), 0, -0.055, 0.012));
        T(strip(F, 'horizon', [[-0.25, -0.065], [0.25, -0.065]], 0.026, 0.014, 0.003));
        T(lay(F, 'lily3', fleur(), 0, -0.24, 0.012, 1.15));
        put(gem(0xffb321, 0.04, [0, 0.0, F.f(0, 0) + 0.036], out));
        put(halo(0xffc860, 0.16, [0, 0, 0.05], out, 0.13));
        corners(F, T, [[0.255, 0.335], [-0.255, 0.335], [0, -0.38]]);
        T(lay(F, 'crown', crest(), 0, 0.352, 0.004));
      } else {
        // Багровая Заря: чёрная сталь, пылающее солнце и рваные лучи
        P(skin(F, { r1: 0.86, lift: 0.003 }), second, false);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU + Math.PI / 12;
          const L = (i % 2 ? 0.145 : 0.215) * (a > Math.PI ? 1.2 : 1);
          M(strip(F, `flame${i}`, [[Math.cos(a) * 0.08, Math.sin(a) * 0.08 + 0.03], [Math.cos(a + 0.12) * L * 0.75, Math.sin(a + 0.12) * L * 0.75 + 0.03], [Math.cos(a) * L * 1.15, Math.sin(a) * L * 1.15 + 0.03]], (u) => 0.05 * (1 - u * 0.94), 0.012, 0.004), 0x9a2018);
        }
        E(skin(F, { r0: 0.855, r1: 0.885, lift: 0.012 }));
        E(crack(F, 'a', [[0.02, -0.1], [-0.03, -0.18], [0.02, -0.25], [-0.01, -0.35]]));
        M(lathe('wsorb', [[0, 0.05], [0.05, 0.043], [0.085, 0.018], [0.095, 0]], 20), 0x2a1c1e, { rot: [Math.PI / 2, 0, 0], pos: [0, 0.03, F.f(0, 0.03) + 0.004] });
        put(gem(lit, 0.058, [0, 0.03, F.f(0, 0) + 0.05], out));
        put(halo(0xff4a20, 0.17, [0, 0.03, 0.06], out, 0.14));
        for (const s of [-1, 1]) {
          spike(s * 0.3, 0.38, F.f(0.3, 0.38), 0.13, 0.026, [s * 0.75, 1, 0.1], trim);
          spike(s * 0.29, 0.02, F.f(0.29, 0), 0.07, 0.02, [s, -0.15, 0], trim);
        }
        spike(0, -0.44, F.f(0, -0.44), 0.11, 0.026, [0, -1, 0.05], trim);
      }
      break;
    }
    case 'axe': {
      if (k === 0) {
        // Щит дровосека: доски, обод из сыромятной кожи, железный умбон
        P(skin(F), paint);
        seams([-0.24, -0.12, 0, 0.12, 0.24]);
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * TAU;
          put(part(strip(F, `lace${i}`, [at(F, a, 0.93), at(F, a + 0.05, 1.0)], 0.014, 0.022, 0.002), 0x5a3a22, { outline: false, rough: 0.85 }));
        }
        for (const y of [0.17, -0.17]) M(strip(F, `iron${y}`, [[-0.31, y], [0.31, y]], 0.04, 0.008, 0.002), 0x6a6e74);
        for (const y of [0.17, -0.17]) for (const x of [-0.26, -0.13, 0.13, 0.26]) stud(x, y, 0.012, 0x9aa0a8);
        boss(1);
      } else {
        // Крашеные лопасти, закрученные от умбона
        P(skin(F), k === 3 ? second : paint, false);
        const n = k === 1 ? 4 : k === 2 ? 5 : 6;
        for (let i = 0; i < n; i++) P(skin(F, { a0: (i / n) * TAU, a1: ((i + 0.5) / n) * TAU, tw: 0.85, r0: 0.2, r1: 0.87, lift: 0.004 }), k === 3 ? paint : second, false);
        for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * TAU; const [x, y] = at(F, a, 0.965); stud(x, y, 0.013, k === 3 ? steel : trim); }
        if (k === 1) {
          boss(1.05);
          for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + Math.PI / 4; T(lay(F, 'trefoil', trefoil(), Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.009, 0.9, a - Math.PI / 2)); }
        } else if (k === 2) {
          // Берсерк: скрещённые секиры, руны по кольцу, шип на умбоне
          for (const s of [false, true]) {
            const a = s ? Math.PI / 4 : -Math.PI / 4;
            T(strip(F, `haft${s}`, [[Math.sin(a) * -0.25, Math.cos(a) * -0.25], [Math.sin(a) * 0.27, Math.cos(a) * 0.27]], 0.026, 0.016, 0.004));
            M(lay(F, `head${s}`, axeBlade(), Math.sin(a) * 0.2, Math.cos(a) * 0.2, 0.018, 0.92, -Math.PI / 4, !s), 0xb8c2d6);
          }
          boss(0.95);
          spike(0, 0, F.f(0, 0) + 0.07, 0.11, 0.032, [0, 0, 1]);
          E(runeArc(F, 12, 0.77, 0.03));
        } else if (k === 3) {
          // Погибель Титанов: золотое кольцо, лучи и львиная гривa лепестков у умбона
          T(rim(F, 'mid3', band(0.022, 0.018, 0.004), 0.56));
          for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; T(strip(F, `petal${i}`, [[Math.cos(a) * 0.09, Math.sin(a) * 0.09], [Math.cos(a) * 0.195, Math.sin(a) * 0.195]], (u) => 0.055 * Math.sin(Math.PI * (0.2 + u * 0.78)), 0.016, 0.004)); }
          boss(0.98, 0, trim);
          put(gem(0xff3a4a, 0.046, [0, 0, F.f(0, 0) + 0.094], out));
          for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + Math.PI / 4; const [x, y] = at(F, a, 0.72); T(lay(F, 'lilyr', fleur(), x, y, 0.012, 0.85, a - Math.PI / 2)); }
          put(halo(0xffc860, 0.18, [0, 0, 0.09], out, 0.12));
        } else {
          // Кровавая Луна: полумесяц, шипы по ободу и раскалённая кромка
          M(lay(F, 'moon', plate('wsmoon', moonPts(0.225, 0.19, 0.075), 0.024, 0.008), -0.012, 0, 0.012), 0xa32018);
          E(strip(F, 'moonhot', arcPts(0.222, Math.PI * 0.62, Math.PI * 1.38), (u) => 0.016 * Math.sin(Math.PI * u) + 0.002, 0.004, 0.024));
          E(skin(F, { r0: 0.855, r1: 0.88, lift: 0.012 }));
          boss(0.8, 0, 0x2a1c1e);
          put(gem(lit, 0.048, [0, 0, F.f(0, 0) + 0.075], out));
          for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; const [x, y] = at(F, a, 1); spike(x, y, F.f(x, y), 0.085, 0.024, [Math.cos(a), Math.sin(a), 0.12], trim); }
          put(halo(0xff4a20, 0.18, [0, 0, 0.07], out, 0.12));
        }
      }
      break;
    }
    case 'hammer': {
      P(skin(F), k === 0 ? 0x7c5230 : k === 3 ? paint : k === 4 ? second : steel, k === 0);
      if (k === 0) {
        // Створка сарая: толстые доски, полосы с коваными гвоздями, скоба вместо умбона
        seams([-0.2, -0.1, 0, 0.1, 0.2]);
        for (const y of [0.29, -0.02, -0.33]) {
          M(strip(F, `bar${y}`, [[-0.28, y], [0.28, y]], 0.062, 0.012, 0.002), 0x5f646b);
          for (const x of [-0.24, -0.12, 0, 0.12, 0.24]) spike(x, y, F.f(x, y) + 0.008, 0.026, 0.017, [0, 0, 1], 0x9aa0a8);
        }
        P(strip(F, 'brace', [[-0.2, -0.27], [0.2, 0.23]], 0.06, 0.012, 0.003), 0x6a4424);
        break;
      }
      // Боковые панели эмали и заклёпки по раме
      if (k !== 3) for (const s of [0, Math.PI]) P(skin(F, { a0: s - 1.02, a1: s + 1.02, r1: 0.84, lift: 0.003 }), paint, false);
      for (const [x, y] of [[-0.245, 0.36], [0.245, 0.36], [-0.275, 0.12], [0.275, 0.12], [-0.275, -0.12], [0.275, -0.12], [-0.265, -0.36], [0.265, -0.36], [-0.1, 0.455], [0.1, 0.455], [-0.12, -0.49], [0.12, -0.49]] as Pt[]) stud(x, y, 0.016, k === 3 ? steel : trim);
      if (k === 1) {
        // Кузнечный: латунный молот на стальной плите, полосы-рёбра
        T(strip(F, 'hh', [[0, -0.27], [0, 0.17]], 0.05, 0.022, 0.002));
        T(lay(F, 'hhd', plate('wsham', [[-0.13, -0.06], [-0.13, 0.06], [-0.105, 0.075], [0.105, 0.075], [0.13, 0.06], [0.13, -0.06], [0.105, -0.075], [-0.105, -0.075]], 0.036, 0.012), 0, 0.2, 0.024));
        T(lay(F, 'hcap', plate('wscap', [[-0.04, -0.03], [0.04, -0.03], [0.05, 0.02], [0, 0.035], [-0.05, 0.02]], 0.026, 0.008), 0, -0.3, 0.018));
        for (const y of [0.36, -0.4]) M(strip(F, `rb${y}`, [[-0.24, y], [0.24, y]], 0.03, 0.012, 0.003), steel);
      } else if (k === 2) {
        // Громовой: молния через всю плиту, стальные накладки углов
        const bolt: Pt[] = [[0.045, 0.37], [-0.105, 0.02], [-0.012, 0.035], [-0.07, -0.36], [0.115, 0.115], [0.014, 0.095], [0.118, 0.37]];
        M(lay(F, 'boltb', plate('wsbolt', bolt, 0.022, 0.007), 0, 0, 0.012, 1.14), 0x3a3f58);
        E(lay(F, 'bolt', plate('wsbolt2', bolt, 0.014, 0.003), 0, 0, 0.027, 0.94));
        for (const s of [-1, 1]) for (const y of [0.3, -0.38]) T(lay(F, `cr${s}${y}`, plate('wscorner', [[0, 0], [0.105, 0], [0.09, 0.03], [0.045, 0.045], [0.03, 0.09], [0, 0.105]], 0.016, 0.005), s * 0.255, y + (y > 0 ? 0.03 : -0.02), 0.01, 1, y > 0 ? Math.PI : Math.PI / 2, s < 0));
        put(halo(0xd8a8ff, 0.17, [0, 0.03, 0.06], out, 0.12));
      } else if (k === 3) {
        // Молот Небес: крылья, солнечный диск с самоцветом, венец сверху
        P(skin(F, { a0: Math.PI + 0.62, a1: TAU - 0.62, r1: 0.84, lift: 0.003 }), 0x2f6ab8, false);
        for (const s of [false, true]) for (let i = 0; i < 3; i++) T(lay(F, `w${i}`, wing(), s ? -0.035 : 0.035, 0.16 - i * 0.095, 0.014 - i * 0.002, 1.02 - i * 0.16, -0.1 - i * 0.2, s));
        T(strip(F, 'spine', [[0, 0.43], [0, -0.45]], 0.042, 0.014, 0.002));
        T(lathe('wsdisc', [[0, 0.04], [0.05, 0.036], [0.075, 0.02], [0.095, 0.02], [0.1, 0]], 24), [0, 0.12, F.f(0, 0) + 0.006], [Math.PI / 2, 0, 0]);
        put(gem(0x7ae0ff, 0.052, [0, 0.12, F.f(0, 0) + 0.055], out));
        put(halo(0x9ae8ff, 0.18, [0, 0.12, 0.07], out, 0.13));
        T(lay(F, 'lilyh', fleur(), 0, -0.3, 0.03, 1.3));
        T(lay(F, 'crownh', crest(), 0, 0.5, 0.008, 1.25));
      } else {
        // Павший Бог: расколотый нимб, око и трещины с жаром
        for (const [i, a0, a1] of [[0, 0.35, 2.5], [1, 2.75, 4.15], [2, 4.4, 6.2]] as const) M(strip(F, `nimb${i}`, arcPts(0.17, a0, a1).map(([x, y]) => [x, y + 0.13] as Pt), 0.036, 0.022, 0.003), trim);
        for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.2; if (i === 6) continue; M(strip(F, `nr${i}`, [[Math.cos(a) * 0.19, Math.sin(a) * 0.19 + 0.13], [Math.cos(a) * 0.255, Math.sin(a) * 0.255 + 0.13]], (u) => 0.03 * (1 - u * 0.9), 0.014, 0.003), trim); }
        M(lay(F, 'lid', plate('wseye', [[-0.115, 0], [-0.06, 0.052], [0, 0.068], [0.06, 0.052], [0.115, 0], [0.06, -0.052], [0, -0.068], [-0.06, -0.052]], 0.03, 0.011), 0, 0.13, 0.014), 0x2a1c1e);
        put(gem(lit, 0.055, [0, 0.13, F.f(0, 0) + 0.05], out));
        E(crack(F, 'h1', [[0.01, 0.0], [-0.05, -0.1], [0.02, -0.18], [-0.04, -0.3], [0.0, -0.45]]));
        E(crack(F, 'h2', [[-0.03, -0.12], [-0.13, -0.17], [-0.16, -0.27], [-0.24, -0.32]]));
        E(crack(F, 'h3', [[0.01, -0.18], [0.1, -0.21], [0.13, -0.32], [0.22, -0.36]]));
        E(crack(F, 'h4', [[0.19, 0.2], [0.23, 0.28], [0.2, 0.36]]));
        E(skin(F, { r0: 0.83, r1: 0.852, lift: 0.012 }));
        for (const s of [-1, 1]) { spike(s * 0.29, 0.36, F.f(0.29, 0), 0.15, 0.034, [s * 0.65, 1, 0.12], trim); spike(s * 0.3, -0.38, F.f(0.3, 0), 0.08, 0.026, [s, -0.4, 0], trim); }
        put(halo(0xff4a20, 0.2, [0, 0.13, 0.07], out, 0.13));
      }
      break;
    }
    case 'spear': {
      if (k === 0) {
        // Сырая шкура на раме: стежки, перекрестье из жердей, лоскут меха
        put(part(skin(F), 0xb08a5c, { outline: false, map: leatherTex(), rough: 0.9 }));
        P(strip(F, 'pole', [[0, 0.44], [0, -0.66]], 0.05, 0.02, 0.002), 0x6f4524);
        P(strip(F, 'poleh', [[-0.22, 0.27], [0.22, 0.27]], 0.042, 0.018, 0.002), 0x6f4524);
        P(strip(F, 'polel', [[-0.2, -0.13], [0.2, -0.13]], 0.042, 0.018, 0.002), 0x6f4524);
        for (const y of [0.27, -0.13]) for (const q of [-1, 1]) put(part(strip(F, `tie${y}${q}`, [[-0.034, y - 0.034 * q], [0.034, y + 0.034 * q]], 0.016, 0.028, 0.002), 0x3f2818, { outline: false, rough: 0.9 }));
        for (let i = 0; i < 22; i++) { const a = ((i + 0.5) / 22) * TAU; put(part(strip(F, `st${i}`, [at(F, a - 0.02, 0.88), at(F, a + 0.02, 0.985)], 0.012, 0.022, 0.001), 0x3f2818, { outline: false, rough: 0.9 })); }
        break;
      }
      P(skin(F), k === 4 ? second : paint, false);
      if (k === 3) for (let i = 0; i < 16; i += 2) P(skin(F, { a0: Math.PI / 2 + ((i - 0.5) / 16) * TAU, a1: Math.PI / 2 + ((i + 0.5) / 16) * TAU, r0: 0.16, r1: 0.86, lift: 0.004 }), i % 4 ? 0xe8b84a : second, false);
      if (k === 1) P(skin(F, { a0: -Math.PI / 2, a1: Math.PI / 2, r1: 0.86, lift: 0.003 }), second, false);
      if (k === 2) for (let i = 0; i < 3; i++) P(skin(F, { a0: (i / 3) * TAU + 0.5, a1: ((i + 0.5) / 3) * TAU + 0.5, tw: 1.5, r1: 0.86, lift: 0.004 }), 0x7a48c8, false);
      if (k === 4) for (let i = 0; i < 7; i++) { const a = Math.PI * 1.08 + (i / 6) * Math.PI * 0.84; P(skin(F, { a0: a - 0.075, a1: a + 0.075, r0: 0.14, r1: 0.86, lift: 0.004 }), 0x8a1a18, false); }
      // Карбункул: кованые лучи от умбона с лилиями на концах
      const n = 8;
      if (k !== 3) for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + Math.PI / 2;
        const u = i % 4 === 0 ? 0.66 : i % 2 ? 0.7 : 0.62;
        const [x, y] = at(F, a, u);
        if (k === 4 && Math.sin(a) < -0.1) continue;
        T(strip(F, `cb${i}`, [[Math.cos(a) * 0.06, Math.sin(a) * 0.06], [x, y]], (q) => 0.024 - q * 0.008, 0.013, 0.004));
        T(lay(F, `cbt${i}`, trefoil(), x, y, 0.012, 0.62, a - Math.PI / 2));
      }
      boss(k === 3 ? 0.9 : 0.78, 0, k === 3 ? trim : k === 4 ? 0x2a1c1e : steel);
      if (k >= 2) put(gem(lit, 0.04, [0, 0, F.f(0, 0) + 0.075], out));
      for (const [x, y] of [[0.24, 0.35], [-0.24, 0.35], [0.13, 0.435], [-0.13, 0.435], [0.268, 0.06], [-0.268, 0.06], [0.19, -0.29], [-0.19, -0.29], [0.1, -0.49], [-0.1, -0.49]] as Pt[]) stud(x, y, 0.012, k === 3 ? steel : trim);
      if (k === 2) {
        E(runeCol(F, 5, 0.18, 0.38, 0.03));
        E(crack(F, 'st1', [[0, -0.2], [0.05, -0.3], [-0.03, -0.35], [0.015, -0.5]]));
      } else if (k === 3) {
        T(lay(F, 'lilyk', fleur(), 0, 0.33, 0.014, 1.15));
        T(lay(F, 'crownk', crest(), 0, 0.465, 0.004, 0.95));
        put(halo(0xffc860, 0.18, [0, 0, 0.08], out, 0.12));
      } else if (k === 4) {
        E(skin(F, { r0: 0.855, r1: 0.885, lift: 0.012 }));
        for (const s of [-1, 1]) {
          spike(s * 0.275, 0.3, F.f(0.28, 0.3), 0.1, 0.026, [s, 0.55, 0.08], trim);
          spike(s * 0.27, -0.09, F.f(0.27, 0), 0.075, 0.022, [s, -0.5, 0.05], trim);
          spike(s * 0.15, -0.42, F.f(0.15, -0.4), 0.065, 0.02, [s, -0.7, 0.05], trim);
        }
        spike(0, -0.69, F.f(0, -0.69), 0.12, 0.024, [0, -1, 0.05], trim);
        put(halo(0xff4a20, 0.18, [0, 0, 0.08], out, 0.13));
      }
      break;
    }
    default: {
      // Кистень: восьмилучевой
      P(skin(F), paint);
      if (k === 0) {
        seams([-0.24, -0.12, 0, 0.12, 0.24]);
        put(part(rim(F, 'hoop', band(0.022, 0.014, 0.002), 0.6), 0x5a3a22, { outline: false, map: leatherTex(), rough: 0.85 }));
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; const [x, y] = at(F, a, 0.6); spike(x, y, F.f(x, y) + 0.008, 0.035, 0.018, [0, 0, 1], 0x9aa0a8); }
        boss(0.85);
        break;
      }
      // Грани звезды — через одну тёмные: огранка читается издали
      for (let i = 0; i < 8; i++) { const a = Math.PI / 2 + (i / 8) * TAU; P(skin(F, { a0: a, a1: a + Math.PI / 8, r0: 0.36, r1: 0.86, lift: 0.003 }), k === 3 ? 0xe2c98a : second, false); }
      const inner: Form = { key: 'star8in', out: star(8, 0.205, 0.125), f: F.f };
      M(skin(inner, { lift: 0.012 }), k === 3 ? trim : steel);
      M(rim(inner, 'starrim', [[-0.012, 0.012], [-0.004, 0.022], [0.006, 0.014], [0.01, 0]]), k === 3 ? steel : trim);
      boss(0.8, 0, k === 4 ? 0x2a1c1e : k === 3 ? trim : steel);
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 2 + (i / 8) * TAU;
        const [x, y] = at(F, a, 0.68);
        // Шипы на поле и на концах лучей
        spike(x, y, F.f(x, y), 0.05 + k * 0.006, 0.024, [Math.cos(a) * 0.25, Math.sin(a) * 0.25, 1], k === 3 ? trim : k === 4 ? 0xc85a2c : steel);
        if (k >= 2) { const [ex, ey] = at(F, a, 0.98); spike(ex, ey, F.f(ex, ey), 0.07 + (k - 2) * 0.012, 0.024, [Math.cos(a), Math.sin(a), 0.1], trim); }
      }
      if (k === 1) spike(0, 0, F.f(0, 0) + 0.06, 0.09, 0.03, [0, 0, 1], steel);
      else put(gem(lit, 0.05, [0, 0, F.f(0, 0) + 0.075], out));
      if (k === 2) E(runeArc(F, 8, 0.52, 0.034, Math.PI / 2 + Math.PI / 8));
      if (k === 3) put(halo(0xffc860, 0.2, [0, 0, 0.08], out, 0.14));
      if (k === 4) {
        E(skin(F, { r0: 0.855, r1: 0.88, lift: 0.012 }));
        for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i / 4) * TAU + Math.PI / 8; const [x1, y1] = at(F, a, 0.4); const [x2, y2] = at(F, a + 0.1, 0.6); const [x3, y3] = at(F, a - 0.04, 0.84); E(crack(F, `s${i}`, [[x1, y1], [x2, y2], [x3, y3]])); }
        put(halo(0xff4a20, 0.2, [0, 0, 0.08], out, 0.14));
      }
    }
  }
  if (hot.length) {
    const geo = hot.length === 1 ? hot[0] : cached(`wshot|${tpl}|${k}`, () => mergeGeometries(hot.map((h) => (h.index ? h.toNonIndexed() : h)).map((h) => { const q = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv']) q.setAttribute(n, h.getAttribute(n)); return q; })));
    put(new THREE.Mesh(geo, toon(lit, { emissive: lit, emissiveIntensity: k >= 4 ? 1.35 : 1.15 })));
  }
  return true;
}

// ------------------------------------------------------------------ узоры

/** Дуга точек радиуса r от a0 до a1 (для полос и полудисков). */
const arcPts = (r: number, a0: number, a1: number, n = 18): Pt[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [Math.cos(a) * r, Math.sin(a) * r] as Pt; });
/** Полумесяц: внешний радиус, внутренний и сдвиг внутреннего круга. */
function moonPts(R: number, r: number, d: number): Pt[] {
  // Где окружности пересекаются
  const x = (R * R - r * r + d * d) / (2 * d);
  const a = Math.acos(Math.max(-1, Math.min(1, x / R)));
  const b = Math.atan2(Math.sin(a) * R, Math.cos(a) * R - d);
  return [...arcPts(R, a, TAU - a, 24), ...arcPts(r, TAU - b, b, 20).slice(1, -1).map(([p, q]) => [p + d, q] as Pt)];
}
/** Лилия: средний лепесток, два завитка и перехват — одним контуром. */
const fleur = () => {
  const R: Pt[] = [[0, 0.092], [0.022, 0.05], [0.026, 0.018], [0.018, 0.0], [0.034, 0.022], [0.058, 0.034], [0.078, 0.018], [0.074, -0.012], [0.056, -0.018], [0.058, -0.002], [0.044, -0.004], [0.032, -0.022], [0.03, -0.034], [0.02, -0.036], [0.034, -0.066], [0.012, -0.056], [0, -0.078]];
  return plate('wsfleur', [...R, ...R.slice(1, -1).reverse().map(([x, y]) => [-x, y] as Pt)], 0.018, 0.005);
};
const trefoil = () => {
  const p: Pt[] = [];
  for (const [cx, cy, a0, a1] of [[0.034, 0.012, -2.2, 1.35], [0, 0.056, -0.55, Math.PI + 0.55], [-0.034, 0.012, 1.8, 5.35]] as const) for (let i = 0; i <= 7; i++) { const a = a0 + ((a1 - a0) * i) / 7; p.push([cx + Math.cos(a) * 0.03, cy + Math.sin(a) * 0.03]); }
  p.push([-0.012, -0.045], [0.012, -0.045]);
  return plate('wstrefoil', p, 0.016, 0.004);
};
/** Крыло вправо: пять маховых перьев ступеньками. */
const wing = () => plate('wswing', [[0, 0.03], [0.07, 0.075], [0.15, 0.1], [0.235, 0.105], [0.215, 0.07], [0.205, 0.062], [0.215, 0.055], [0.185, 0.03], [0.172, 0.024], [0.18, 0.014], [0.145, -0.006], [0.13, -0.008], [0.134, -0.02], [0.095, -0.036], [0.08, -0.034], [0.076, -0.05], [0.03, -0.05], [0, -0.035]], 0.02, 0.006);
/** Венец над верхним краем щита. */
const crest = () => plate('wscrest', [[-0.115, -0.03], [-0.13, 0.05], [-0.085, 0.02], [-0.06, 0.075], [-0.028, 0.03], [0, 0.1], [0.028, 0.03], [0.06, 0.075], [0.085, 0.02], [0.13, 0.05], [0.115, -0.03]], 0.03, 0.007);
const axeBlade = () => plate('wsaxe', [[-0.014, 0.05], [0.04, 0.052], [0.1, 0.09], [0.122, 0.04], [0.126, 0], [0.118, -0.045], [0.092, -0.094], [0.045, -0.04], [-0.014, -0.038]], 0.022, 0.008);
function corners(F: Form, T: (g: THREE.BufferGeometry) => void, pts: Pt[]) {
  for (const [x, y] of pts) T(lay(F, 'cdia', plate('wsdia', [[0, 0.042], [0.03, 0], [0, -0.042], [-0.03, 0]], 0.016, 0.006), x, y, 0.014));
}
/** Трещина с жаром: ломаная, к концам сходит на нет. */
const crack = (F: Form, id: string, pts: Pt[]) => strip(F, `crack${id}`, pts, (u) => 0.016 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.88)) + 0.002, 0.006, 0.006);

const RUNE: [number, number, number, number][][] = [
  [[0, -1, 0, 1], [0, 1, 0.7, 0.4], [0, 0.3, 0.7, -0.3]],
  [[-0.5, -1, -0.5, 1], [-0.5, 1, 0.5, 0], [0.5, 0, -0.5, -0.3]],
  [[-0.5, -1, 0, 1], [0, 1, 0.5, -1], [-0.3, -0.2, 0.3, -0.2]],
  [[0, -1, 0, 1], [-0.6, 0.4, 0, 1], [0, 1, 0.6, 0.4]],
  [[-0.5, -1, 0.5, 1], [0.5, -1, -0.5, 1]],
];
function runes(F: Form, id: string, list: { x: number; y: number; a: number }[], size: number): THREE.BufferGeometry {
  return cached(`wsrunes|${F.key}|${id}|${size}`, () => {
    const gs: THREE.BufferGeometry[] = [];
    list.forEach(({ x, y, a }, i) => {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const m = (p: number, q: number): Pt => [x + (p * c - q * s) * size, y + (p * s + q * c) * size];
      RUNE[(i * 3 + 1) % RUNE.length].forEach(([x1, y1, x2, y2], j) => gs.push(strip(F, `rn|${id}|${size}|${i}|${j}`, [m(x1 * 0.8, y1), m(x2 * 0.8, y2)], size * 0.26, 0.004, 0.008)));
    });
    return mergeGeometries(gs);
  });
}
/** Руны кольцом на доле радиуса u; колонкой — от y0 до y1. */
const runeArc = (F: Form, n: number, u: number, size: number, a0 = Math.PI / 2) => runes(F, `arc${n}|${u}|${a0}`, Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * TAU; const [x, y] = at(F, a, u); return { x, y, a: a - Math.PI / 2 }; }), size);
const runeCol = (F: Form, n: number, y0: number, y1: number, size: number) => runes(F, `col${n}|${y0}|${y1}`, Array.from({ length: n * 2 }, (_, i) => ({ x: i % 2 ? 0.065 : -0.065, y: y0 + ((y1 - y0) * Math.floor(i / 2)) / (n - 1), a: 0 })), size);
