import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sculpt, type Clay, type V3 } from './sculpt';
import { DETAIL, seg } from './detail';
import { memo } from './pace';

/**
 * Анатомические формы и походка для героев и мобов: сужающиеся конечности с
 * мышечным рельефом, торс с талией и грудной клеткой, голова с челюстью,
 * скулами и глазницами, кисти с пальцами, стопы. Плюс кинематика шага:
 * колени, лодыжки, локти и «прилипание» стоп к земле.
 */

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  return memo(cache, `${DETAIL.level}|${key}`, make);
}

/** Разворачивает обход граней (вывернутая внутрь форма → лицом наружу) и пересчитывает нормали. */
/**
 * Нормали без шва: у тел вращения и шаров первая и последняя колонки вершин — разные вершины в одних и тех же точках,
 * и computeVertexNormals оставляет между ними резкую вертикальную границу света (спереди, вдоль +z). Нормали
 * совпадающих вершин усредняются, если это не острое ребро (больше ~60°).
 */
export function smoothNormals(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeVertexNormals();
  if (!g.index) return g;
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const at = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 5000)},${Math.round(p.getY(i) * 5000)},${Math.round(p.getZ(i) * 5000)}`;
    const a = at.get(k);
    if (a) a.push(i);
    else at.set(k, [i]);
  }
  const src = (n.array as Float32Array).slice();
  for (const a of at.values()) {
    if (a.length < 2) continue;
    for (const i of a) {
      let x = 0, y = 0, z = 0;
      for (const j of a) {
        const d = src[i * 3] * src[j * 3] + src[i * 3 + 1] * src[j * 3 + 1] + src[i * 3 + 2] * src[j * 3 + 2];
        if (j !== i && d < 0.5) continue;
        x += src[j * 3];
        y += src[j * 3 + 1];
        z += src[j * 3 + 2];
      }
      const l = Math.hypot(x, y, z) || 1;
      n.setXYZ(i, x / l, y / l, z / l);
    }
  }
  return g;
}

export function faceOut(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const idx = g.index!.array as Uint16Array | Uint32Array;
  for (let i = 0; i < idx.length; i += 3) {
    const t = idx[i + 1];
    idx[i + 1] = idx[i + 2];
    idx[i + 2] = t;
  }
  smoothNormals(g);
  return g;
}

/**
 * Сегмент конечности от сустава (y = 0) вниз до y = -len: скруглённые концы,
 * сужение и «мышца» в верхней трети. bulge — насколько выражен рельеф.
 */
export function limb(rTop: number, rBot: number, len: number, bulge = 0.12, n = 10): THREE.BufferGeometry {
  const sg = seg(n);
  return cached(`limb${rTop}|${rBot}|${len}|${bulge}|${sg}`, () => {
    const pts: THREE.Vector2[] = [];
    // Верхний купол
    for (let i = 0; i <= 4; i++) {
      const a = (i / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.sin(a) * rTop, Math.cos(a) * rTop * 0.7));
    }
    // Тело сегмента
    const n = 8;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const r = THREE.MathUtils.lerp(rTop, rBot, t) * (1 + bulge * Math.sin(Math.min(1, t * 1.5) * Math.PI));
      pts.push(new THREE.Vector2(r, -len * t));
    }
    // Нижний купол
    for (let i = 0; i <= 4; i++) {
      const a = (i / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.cos(a) * rBot, -len - Math.sin(a) * rBot * 0.7));
    }
    pts[pts.length - 1].x = 0;
    // Профиль идёт сверху вниз — без разворота грани смотрели бы внутрь
    return faceOut(new THREE.LatheGeometry(pts, sg));
  });
}

/** Торс: таз, талия, грудная клетка, покатые плечи; спина плоская, грудь вперёд. */
/** Профиль торса (радиус, высота) — общий для формы и для деталей, ложащихся на грудь. */
/** stout ≥ 2 — «груша» (купец): узкие плечи, большой круглый живот, нависающий над поясом. */
const PEAR = 2;
function torsoProfile(stout: number): [number, number][] {
  if (stout >= PEAR)
    return [
      [0.0, -0.2],
      [0.2, -0.185],
      [0.322, -0.12],
      [0.395, -0.03],
      [0.434, 0.07],
      [0.449, 0.17],
      [0.438, 0.26],
      [0.376, 0.35],
      [0.322, 0.44],
      [0.268, 0.53],
      [0.234, 0.61],
      [0.2, 0.69],
      [0.135, 0.765],
      [0.0, 0.785],
    ];
  return [
    [0.0, -0.16],
    [0.17, -0.14],
    [0.245, -0.05],
    [0.255, 0.06],
    [0.243 + stout * 0.045, 0.15],
    [0.226 + stout * 0.066, 0.23],
    [0.238 + stout * 0.062, 0.32],
    [0.275 + stout * 0.035, 0.43],
    [0.3, 0.54],
    [0.298, 0.62],
    [0.252, 0.7],
    [0.15, 0.765],
    [0.0, 0.785],
  ];
}

/** Точки профиля чаще (между соседними — ещё одна): грудь и талия выходят плавными, а не гранёными. */
function dense(p: [number, number][]): [number, number][] {
  if (DETAIL.level < 2) return p;
  return p.flatMap((q, i): [number, number][] => (i ? [[(p[i - 1][0] + q[0]) / 2, (p[i - 1][1] + q[1]) / 2], q] : [q]));
}

/** Насколько корпус шире круга: плечи шире груди, грудь шире талии. */
const wideAt = (y: number, stout = 0) => (stout >= PEAR ? 1.02 + 0.07 * Math.exp(-(((y - 0.62) / 0.09) ** 2)) : 1.05 + 0.1 * Math.exp(-(((y - 0.63) / 0.1) ** 2)));
/** Глубина корпуса к ширине и насколько живот выдаётся вперёд. */
const deepAt = (stout: number) => (stout >= PEAR ? 0.86 : 0.74);
const bellyAt = (y: number, stout: number) => (stout >= PEAR ? 0.105 * Math.exp(-(((y - 0.17) / 0.2) ** 2)) : 0.02 * Math.exp(-(((y - 0.2) / 0.12) ** 2)) * stout);
/** Грудные мышцы: плотный валик с чёткой нижней границей и ложбинкой посередине. */
const chestAt = (x: number, y: number) => 0.043 * Math.exp(-(((y - 0.53) / (y < 0.53 ? 0.085 : 0.14)) ** 2)) * Math.exp(-(((Math.abs(x) - 0.13) / 0.115) ** 2));
/** Спина: лопатки и ложбинка вдоль позвоночника (отрицательное — наружу). */
const backAt = (x: number, y: number) => -0.02 * Math.exp(-(((y - 0.55) / 0.12) ** 2)) * Math.exp(-(((Math.abs(x) - 0.13) / 0.1) ** 2)) + 0.012 * Math.exp(-((x / 0.035) ** 2)) * Math.exp(-(((y - 0.38) / 0.24) ** 4));

/** Передняя поверхность торса torsoShape(w, d, stout): z в точке (x, y) — чтобы герб или крест облегал грудь. */
export function torsoFrontZ(x: number, y: number, w = 1, d = 1, stout = 0): number {
  const prof = torsoProfile(stout);
  let r = 0;
  for (let i = 1; i < prof.length; i++) {
    const [r0, y0] = prof[i - 1];
    const [r1, y1] = prof[i];
    if (y >= y0 && y <= y1) {
      r = r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
      break;
    }
  }
  const xr = x / w / wideAt(y, stout);
  const sn = Math.min(1, Math.abs(xr) / Math.max(1e-4, r));
  let z = r * Math.sqrt(1 - sn * sn) * deepAt(stout);
  z += (stout >= PEAR ? 0.5 : 1) * chestAt(xr, y) + bellyAt(y, stout) * (stout >= PEAR ? 1 - sn * sn : 1);
  return z * d;
}

/** Глубина спины торса torsoShape(w, d, stout) в точке (x, y): отрицательная z, с выпуклостью лопаток. */
export function torsoBackZ(x: number, y: number, w = 1, d = 1, stout = 0): number {
  const prof = torsoProfile(stout);
  let r = 0;
  for (let i = 1; i < prof.length; i++) {
    const [r0, y0] = prof[i - 1];
    const [r1, y1] = prof[i];
    if (y >= y0 && y <= y1) {
      r = r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
      break;
    }
  }
  const xr = x / w / wideAt(y, stout);
  const sn = Math.min(1, Math.abs(xr) / Math.max(1e-4, r));
  let z = -r * Math.sqrt(1 - sn * sn) * deepAt(stout) * 0.92;
  z += backAt(xr, y);
  return z * d;
}

/**
 * cloth — торс одет в ткань: над поясом ткань собирается вертикальными складками (рубаха «напуском»), от подмышек
 * к поясу тянутся косые складки натяжения, ниже пояса — складки подола. 0 — гладкий (латы, шерсть).
 */
export function torsoShape(w = 1, d = 1, stout = 0, cloth = 0): THREE.BufferGeometry {
  return cached(`torso${w}|${d}|${stout}|${cloth}`, () => {
    const prof = dense(torsoProfile(stout));
    const g = new THREE.LatheGeometry(
      prof.map(([r, y]) => new THREE.Vector2(r, y)),
      seg(24),
    );
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      const y = p.getY(i);
      let z = p.getZ(i) * deepAt(stout);
      // Грудные мышцы и лопатки
      if (z > 0) {
        const bare = Math.hypot(p.getX(i), p.getZ(i));
        z += (stout >= PEAR ? 0.5 : 1) * chestAt(x, y) + bellyAt(y, stout) * (stout >= PEAR ? (p.getZ(i) / (bare || 1)) ** 2 : 1);
      } else {
        z *= 0.92;
        z += backAt(x, y);
      }
      // Плечи шире груди
      x *= wideAt(y, stout);
      if (cloth && DETAIL.level >= 2) {
        const a = Math.atan2(x, z);
        const r = Math.hypot(x, z);
        // Напуск над поясом: вертикальные складки, сходящиеся к ремню
        const blouse = Math.exp(-(((y - 0.21) / 0.07) ** 2));
        let dr = blouse * (0.006 + 0.009 * Math.max(0, Math.sin(a * 11 + Math.sin(a * 3) * 0.8)));
        // Складки подола ниже пояса
        dr += Math.exp(-(((y + 0.05) / 0.08) ** 2)) * 0.008 * Math.sin(a * 9 + 1.3);
        // Косые складки натяжения от подмышек к поясу (спереди и сзади)
        const ax = Math.abs(x);
        const diag = ax - (0.04 + (y - 0.18) * 0.55);
        if (y > 0.2 && y < 0.58) dr += 0.006 * Math.exp(-((diag / 0.018) ** 2)) * Math.sin(((y - 0.2) / 0.38) * Math.PI);
        const k = (r + dr * cloth) / Math.max(1e-4, r);
        x *= k;
        z *= k;
      }
      p.setXYZ(i, x * w, y, z * d);
    }
    smoothNormals(g);
    return g;
  });
}

/**
 * Голова радиуса ~0.4 (масштабируется группой головы): вытянутый череп,
 * сужающаяся челюсть и подбородок, надбровные дуги, скулы, глазницы.
 */
export function headShape(kind: 'human' | 'brute' | 'skull' = 'human'): THREE.BufferGeometry {
  return cached(`head${kind}`, () => {
    const g = new THREE.SphereGeometry(0.4, seg(24), seg(18));
    const p = g.attributes.position;
    const brute = kind === 'brute';
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      let y = p.getY(i);
      let z = p.getZ(i);
      const front = Math.max(0, z / 0.4);
      // Череп: выше и уже, затылок назад
      y *= 1.1;
      x *= 0.9;
      if (z < 0 && y > -0.05) z *= 1.08;
      // Челюсть сужается книзу, подбородок вперёд
      if (y < 0) {
        const k = Math.min(1, -y / 0.44);
        x *= 1 - (brute ? 0.08 : 0.3) * k;
        z *= 1 - 0.12 * k * (1 - front);
        if (front > 0.4) z += (brute ? 0.06 : 0.035) * k * front;
      }
      // Лицо площе с боков
      if (front > 0.6) z -= 0.03 * (front - 0.6);
      // Надбровные дуги и скулы
      const ax = Math.abs(x);
      z += (brute ? 0.07 : 0.03) * front * Math.exp(-(((y - 0.13) / 0.05) ** 2)) * Math.exp(-(((ax - 0.13) / 0.12) ** 2));
      x += Math.sign(x) * 0.022 * front * Math.exp(-(((y + 0.03) / 0.07) ** 2)) * Math.exp(-(((ax - 0.27) / 0.08) ** 2));
      // Глазницы
      if (kind !== 'brute') z -= (kind === 'skull' ? 0.09 : 0.035) * front * Math.exp(-(((y - 0.04) / 0.06) ** 2)) * Math.exp(-(((ax - 0.14) / 0.07) ** 2));
      // Виски чуть впалые
      x -= Math.sign(x) * 0.015 * Math.exp(-(((y - 0.12) / 0.08) ** 2)) * Math.exp(-((z / 0.15) ** 2));
      p.setXYZ(i, x, y, z);
    }
    smoothNormals(g);
    return g;
  });
}

/** Ухо: плоская раковина, крепится сбоку головы. */
export function earShape(): THREE.BufferGeometry {
  return cached('ear', () => {
    const g = new THREE.SphereGeometry(0.075, seg(10), seg(8));
    g.scale(0.45, 1, 0.75);
    return g;
  });
}

/** Нос: клин с крыльями. */
export function noseShape(size = 1): THREE.BufferGeometry {
  return cached(`nose${size}`, () => {
    const bridge = new THREE.CylinderGeometry(0.025 * size, 0.05 * size, 0.17 * size, 6).rotateX(-0.25).translate(0, 0.0, 0);
    const tip = new THREE.SphereGeometry(0.045 * size, 8, 6).translate(0, -0.08 * size, 0.03 * size);
    const g = mergeGeometries([bridge.toNonIndexed(), tip.toNonIndexed()])!;
    smoothNormals(g);
    return g;
  });
}

export type NoseKind = 'straight' | 'hook' | 'button' | 'potato';

/**
 * Лепной нос из одной сферы: узкая спинка, кончик, крылья ноздрей, плоская сторона к лицу. Ноль — у переносицы
 * сверху вниз (как у простого носа). Горбатый — у старцев, курносый — у лучника, картошкой — у гнома.
 */
export function sculptNose(kind: NoseKind, size = 1): THREE.BufferGeometry {
  return cached(`snose${kind}${size}`, () => {
    const g = new THREE.SphereGeometry(1, seg(14), seg(12));
    const p = g.attributes.position;
    const len = (kind === 'button' ? 0.14 : kind === 'hook' ? 0.19 : 0.17) * size;
    const tipH = kind === 'button' ? 0.24 : kind === 'hook' ? 0.14 : 0.2;
    const bulb = kind === 'potato' ? 1.45 : kind === 'button' ? 1.05 : 1;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const h = (y + 1) / 2;
      // Ширина: узкая спинка, кончик и широкие крылья внизу
      const tip = Math.exp(-(((h - tipH) / 0.16) ** 2));
      const w = (0.017 + 0.012 * (1 - h) + 0.016 * tip * bulb) * size;
      // Выступ вперёд растёт от переносицы к кончику
      let d = (0.012 + 0.045 * Math.min(1, (1 - h) / (1 - tipH)) * (h > tipH ? 1 : 0.55 + 0.45 * (h / tipH))) * size;
      d += 0.012 * tip * (bulb - 1) * 3 * size;
      if (kind === 'hook') d += 0.014 * Math.exp(-(((h - 0.62) / 0.12) ** 2)) * size;
      let nx = x * w;
      // Крылья ноздрей по бокам внизу
      const ala = Math.exp(-(((h - 0.12) / 0.1) ** 2)) * Math.max(0, Math.abs(x) - 0.3);
      nx += Math.sign(x) * ala * 0.022 * size * bulb;
      let ny = (h - 0.62) * len;
      // Курносый: кончик чуть вверх; горбатый: кончик свисает
      if (kind === 'button') ny += 0.012 * tip * size;
      if (kind === 'hook') ny -= 0.012 * tip * size;
      const nz = z > 0 ? z * d * 1.55 : z * 0.012 * size;
      p.setXYZ(i, nx, ny, nz);
    }
    smoothNormals(g);
    return g;
  });
}

/**
 * Кулак, сжимающий древко вдоль оси y (центр — на оси): тыльная сторона снаружи (+x), четыре пальца обхватывают
 * древко спереди, большой палец лежит поверх указательного.
 */
export function gripShape(ro = 0.03, size = 1, claws = false): THREE.BufferGeometry {
  if (DETAIL.level < 2) return gripLow(ro, size, claws);
  const s = size;
  return sculpt(`fist|${ro}|${size}|${claws}`, () => {
    // Пясть: от запястья к костяшкам, тыл выпуклый
    const c: Clay[] = [
      { a: [ro + 0.017 * s, -0.002 * s, -0.012 * s], s: [0.02 * s, 0.047 * s, 0.043 * s], k: 0.01 },
      { a: [ro + 0.006 * s, -0.004 * s, -0.036 * s], s: [0.021 * s, 0.04 * s, 0.024 * s], k: 0.014 * s },
    ];
    // Пальцы: по три фаланги вокруг древка; средний длиннее, мизинец короче и тоньше, каждый чуть по-своему
    const F: [number, number, number, number][] = [[0.0345, 0.0126, 3.35, 0.05], [0.0112, 0.0132, 3.7, 0.0], [-0.0125, 0.0127, 3.6, 0.03], [-0.0345, 0.011, 3.2, 0.1]];
    for (const [y0, r0, end, lag] of F) {
      const r = r0 * s;
      const at = (th: number, q: number, up: number): V3 => [Math.cos(th) * (ro + q), y0 * s + up * s, Math.sin(th) * (ro + q)];
      const p0 = at(0.12 + lag, r * 1.15, 0.002), p1 = at(1.02 + lag, r * 1.02, 0.001), p2 = at(2.1 + lag, r * 0.85, -0.001), p3 = at(end, r * 0.7, -0.002);
      const mid = (th: number, k: number) => at(th, r * k, 0);
      c.push({ a: p0, r: r * 1.12, k: 0.004 * s });
      c.push({ a: p0, b: mid(0.6 + lag, 1.12), r: r * 1.0, r2: r * 0.95, k: 0.0035 * s });
      c.push({ a: mid(0.6 + lag, 1.12), b: p1, r: r * 0.95, r2: r * 1.02, k: 0.0035 * s });
      c.push({ a: p1, b: mid(1.6 + lag, 0.98), r: r * 1.0, r2: r * 0.9, k: 0.0035 * s });
      c.push({ a: mid(1.6 + lag, 0.98), b: p2, r: r * 0.9, r2: r * 0.94, k: 0.0035 * s });
      c.push({ a: p2, b: p3, r: r * 0.92, r2: r * 0.72, k: 0.0035 * s });
      if (claws) c.push({ a: p3, b: [p3[0] * 0.86 + 0.012 * s, p3[1], p3[2] - 0.034 * s], r: r * 0.6, r2: 0.002, k: 0.002, col: 0x2a2422 });
    }
    // Большой палец ложится поверх указательного
    const t0: V3 = [ro + 0.012 * s, 0.034 * s, -0.03 * s], t1: V3 = [ro * 0.95 + 0.012 * s, 0.052 * s, ro * 0.55 + 0.004 * s], t2: V3 = [ro * 0.2, 0.05 * s, ro + 0.021 * s], t3: V3 = [-ro * 0.55, 0.043 * s, ro + 0.017 * s];
    c.push({ a: t0, b: t1, r: 0.0165 * s, r2: 0.0145 * s, k: 0.009 * s });
    c.push({ a: t1, b: t2, r: 0.0145 * s, r2: 0.0138 * s, k: 0.004 * s });
    c.push({ a: t2, b: t3, r: 0.0138 * s, r2: 0.0105 * s, k: 0.004 * s });
    if (claws) c.push({ a: t3, b: [t3[0] - 0.036 * s, t3[1], t3[2] - 0.012 * s], r: 0.008 * s, r2: 0.002, k: 0.002, col: 0x2a2422 });
    return c;
  }, { cell: 0.0062 * s, col: 0xffffff, uv: 6, ao: 0.75, reach: 0.016 * s });
}

function gripLow(ro: number, size: number, claws: boolean): THREE.BufferGeometry {
  return cached(`grip${ro}|${size}|${claws}`, () => {
    const s = size;
    const parts: THREE.BufferGeometry[] = [];
    parts.push(new THREE.SphereGeometry(1, 10, 8).scale(0.024 * s, 0.056 * s, 0.046 * s).translate(ro + 0.016 * s, -0.002 * s, 0));
    for (let i = 0; i < 4; i++) {
      const r = 0.0115 * s * (i === 3 ? 0.85 : 1);
      const y = (0.034 - i * 0.022) * s;
      const R = ro + r * 0.85;
      parts.push(new THREE.TorusGeometry(R, r, 6, 12, Math.PI * 1.25).rotateX(Math.PI / 2).translate(0, y, 0));
      // Кончик пальца скруглён, у зверя — коготь; костяшка — бугорок
      const e = Math.PI * 1.25;
      parts.push(new THREE.SphereGeometry(r, 6, 5).translate(Math.cos(e) * R, y, Math.sin(e) * R));
      parts.push(new THREE.SphereGeometry(r * 1.25, 6, 5).translate(Math.cos(0.35) * (R + r * 0.35), y, Math.sin(0.35) * (R + r * 0.35)));
      if (claws) parts.push(new THREE.ConeGeometry(r * 0.95, 0.045 * s, 5).rotateX(Math.PI / 2).rotateY(-e).translate(Math.cos(e) * R - Math.sin(e) * 0.022 * s, y, Math.sin(e) * R + Math.cos(e) * 0.022 * s));
    }
    parts.push(new THREE.CapsuleGeometry(0.012 * s, 0.035 * s, 2, 6).rotateZ(Math.PI / 2).rotateY(0.5).translate(-0.004 * s, 0.05 * s, ro * 0.7 + 0.004 * s));
    const g = mergeGeometries(parts.map((x) => (x.index ? x.toNonIndexed() : x)))!;
    smoothNormals(g);
    return g;
  });
}

/** Пясть: от запястья (y = 0) вниз к кулаку на рукояти (y = −0,06) — без неё между рукавом и кулаком виден зазор. */
export function palmStub(size = 1): THREE.BufferGeometry {
  return cached(`palm${size}`, () => {
    const g = new THREE.SphereGeometry(1, 12, 9).scale(0.036 * size, 0.056 * size, 0.043 * size).translate(0.012 * size, -0.036 * size, 0.004);
    smoothNormals(g);
    return g;
  });
}

/** Кисть от запястья (y = 0) вниз: ладонь, слегка согнутые пальцы, большой палец. */
export function handShape(size = 1, claws = false, curl = 1): THREE.BufferGeometry {
  if (DETAIL.level < 2) return handLow(size, claws, curl);
  const s = size;
  return sculpt(`hand|${size}|${claws}|${curl}`, () => {
    const c: Clay[] = [
      { a: [0, 0.012 * s, 0], b: [0, -0.03 * s, 0], r: 0.031 * s, r2: 0.034 * s, k: 0.01 },
      { a: [0, -0.066 * s, 0.001 * s], s: [0.047 * s, 0.05 * s, 0.0195 * s], k: 0.016 * s },
      // Подушечки ладони
      { a: [0.026 * s, -0.052 * s, -0.012 * s], s: [0.019 * s, 0.032 * s, 0.014 * s], k: 0.012 * s },
      { a: [-0.028 * s, -0.058 * s, -0.01 * s], s: [0.014 * s, 0.032 * s, 0.013 * s], k: 0.012 * s },
    ];
    const L = [0.03, 0.036, 0.035, 0.027], R = [0.0112, 0.0118, 0.0114, 0.0098];
    for (let i = 0; i < 4; i++) {
      // Пальцы на стороне +x — указательный; сгибаются к ладони (−z), крайние чуть расходятся
      const x = (0.034 - i * 0.0228) * s, r = R[i] * s, l = L[i] * s, sp = (1.5 - i) * 0.055;
      let p: V3 = [x, -0.108 * s + (i === 3 ? 0.006 * s : i === 0 ? 0.002 * s : 0), 0.002 * s];
      let a = (0.2 + i * 0.05) * curl;
      c.push({ a: [p[0], p[1] + 0.004 * s, p[2] + 0.004 * s], r: r * 1.14, k: 0.006 * s });
      for (const [k, da, q] of [[1, 0.42, 1], [0.74, 0.5, 0.94], [0.56, 0, 0.86]] as const) {
        const n: V3 = [p[0] + Math.sin(sp) * l * k, p[1] - Math.cos(a) * l * k, p[2] - Math.sin(a) * l * k];
        c.push({ a: p, b: n, r: r * q, r2: r * (q - 0.08), k: 0.0035 * s });
        p = n;
        a += da * curl;
      }
      if (claws) c.push({ a: p, b: [p[0], p[1] - Math.cos(a) * 0.04 * s, p[2] - Math.sin(a) * 0.04 * s - 0.004 * s], r: r * 0.72, r2: 0.002, k: 0.002, col: 0x2a2422 });
    }
    // Большой палец: от основания ладони вбок и вперёд ладони
    const t0: V3 = [0.03 * s, -0.036 * s, -0.008 * s], t1: V3 = [0.054 * s, -0.066 * s, -0.018 * s], t2: V3 = [0.056 * s, -0.094 * s, (-0.024 - 0.008 * curl) * s], t3: V3 = [0.05 * s, -0.114 * s, (-0.03 - 0.014 * curl) * s];
    c.push({ a: t0, b: t1, r: 0.0185 * s, r2: 0.0145 * s, k: 0.011 * s }, { a: t1, b: t2, r: 0.0138 * s, r2: 0.0126 * s, k: 0.004 * s }, { a: t2, b: t3, r: 0.0128 * s, r2: 0.0095 * s, k: 0.004 * s });
    if (claws) c.push({ a: t3, b: [t3[0] - 0.006 * s, t3[1] - 0.034 * s, t3[2] - 0.016 * s], r: 0.008 * s, r2: 0.002, k: 0.002, col: 0x2a2422 });
    return c;
  }, { cell: 0.0062 * s, col: 0xffffff, uv: 6, ao: 0.7, reach: 0.016 * s });
}

function handLow(size: number, claws: boolean, curl: number): THREE.BufferGeometry {
  return cached(`hand${size}|${claws}|${curl}`, () => {
    const s = size;
    const parts: THREE.BufferGeometry[] = [];
    if (DETAIL.level < 2) {
      parts.push(new THREE.BoxGeometry(0.1 * s, 0.11 * s, 0.045 * s, 1, 1, 1).translate(0, -0.06 * s, 0));
      for (let i = 0; i < 4; i++) {
        const x = (-0.036 + i * 0.024) * s;
        const len = (i === 1 || i === 2 ? 0.075 : 0.062) * s;
        parts.push(new THREE.CapsuleGeometry(0.011 * s, len, 2, 6).translate(0, -len / 2, 0).rotateX(0.55 * curl).translate(x, -0.115 * s, 0.004 * s));
        if (claws) parts.push(new THREE.ConeGeometry(0.012 * s, 0.05 * s, 5).rotateX(Math.PI + 0.7).translate(x, -0.19 * s, -0.05 * s));
      }
      parts.push(new THREE.CapsuleGeometry(0.013 * s, 0.05 * s, 2, 6).rotateZ(0.7).rotateX(0.5).translate(0.05 * s, -0.06 * s, 0.02 * s));
    } else {
      // Ладонь: скруглённая, к пальцам шире, тыльная сторона чуть выпуклая; костяшки — бугорки по краю
      const palm = new THREE.SphereGeometry(0.05 * s, 12, 8);
      const pp = palm.attributes.position;
      for (let i = 0; i < pp.count; i++) {
        const y = pp.getY(i);
        const k = 1 + Math.max(0, -y / (0.05 * s)) * 0.12;
        pp.setXYZ(i, pp.getX(i) * k, y * 1.12, pp.getZ(i) * 0.46);
      }
      smoothNormals(palm);
      parts.push(palm.translate(0, -0.066 * s, 0));
      // Пальцы: две фаланги, каждая сгибается к ладони (−z); средние длиннее, мизинец короче и тоньше
      const LEN = [0.034, 0.042, 0.04, 0.03];
      for (let i = 0; i < 4; i++) {
        const x = (-0.036 + i * 0.024) * s;
        const r = (i === 3 ? 0.0095 : 0.011) * s;
        const l1 = LEN[i] * s;
        const l2 = LEN[i] * 0.8 * s;
        const b1 = (0.3 + i * 0.03) * curl;
        const b2 = 0.55 * curl;
        const spread = (i - 1.5) * 0.05;
        const place = (g: THREE.BufferGeometry) => g.rotateX(b2).translate(0, -l1, 0).rotateX(b1).rotateZ(spread).translate(x, -0.112 * s, 0.002 * s);
        parts.push(new THREE.CapsuleGeometry(r, l1, 3, 8).translate(0, -l1 / 2, 0).rotateX(b1).rotateZ(spread).translate(x, -0.112 * s, 0.002 * s));
        parts.push(place(new THREE.CapsuleGeometry(r * 0.92, l2, 3, 8).translate(0, -l2 / 2, 0)));
        parts.push(new THREE.SphereGeometry(r * 1.15, 6, 4).translate(x, -0.108 * s, 0.008 * s));
        if (claws) parts.push(place(new THREE.ConeGeometry(0.012 * s, 0.05 * s, 5).rotateX(Math.PI).translate(0, -l2 - 0.022 * s, 0)));
      }
      // Большой палец: от основания ладони вбок и к ладони, две фаланги
      const t1 = 0.03 * s;
      const t2 = 0.028 * s;
      const tc = 0.35 * curl;
      parts.push(new THREE.CapsuleGeometry(0.014 * s, t1, 2, 6).translate(0, -t1 / 2, 0).rotateZ(0.75).rotateX(0.35).translate(0.04 * s, -0.04 * s, -0.006 * s));
      parts.push(new THREE.CapsuleGeometry(0.012 * s, t2, 2, 6).translate(0, -t2 / 2, 0).rotateZ(0.25 - tc * 0.5).rotateX(0.35 + tc).translate(0, -t1, 0).rotateZ(0.75).rotateX(0.35).translate(0.04 * s, -0.04 * s, -0.006 * s));
    }
    const g = mergeGeometries(parts.map((x) => (x.index ? x.toNonIndexed() : x)).map((x) => {
      // Склейка требует одинаковых атрибутов
      for (const n of Object.keys(x.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') x.deleteAttribute(n);
      return x;
    }))!;
    smoothNormals(g);
    return g;
  });
}

/** Звериная лапа от лодыжки (y = 0): подушка стопы, четыре пальца дугой спереди, пятка. Когти — отдельно. */
export function pawShape(size = 1): THREE.BufferGeometry {
  return cached(`paw${size}`, () => {
    const s = size;
    const parts: THREE.BufferGeometry[] = [];
    parts.push(new THREE.CylinderGeometry(0.068 * s, 0.075 * s, 0.1 * s, 12).translate(0, -0.02 * s, -0.005 * s));
    // Плюсна: вытянутая вперёд, к пальцам ниже
    parts.push(new THREE.SphereGeometry(0.075 * s, 14, 10).scale(1, 0.62, 1.55).rotateX(0.12).translate(0, -0.06 * s, 0.07 * s));
    // Пятка
    parts.push(new THREE.SphereGeometry(0.05 * s, 10, 8).scale(1.1, 0.8, 1).translate(0, -0.075 * s, -0.04 * s));
    for (const x of PAW_TOES) {
      const z = (0.2 - Math.abs(x) * 0.7) * s;
      parts.push(new THREE.SphereGeometry(0.034 * s, 10, 8).scale(0.95, 0.78, 1.3).translate(x * s, -0.078 * s, z));
    }
    const g = mergeGeometries(parts.map((x) => (x.index ? x.toNonIndexed() : x)))!;
    smoothNormals(g);
    return g;
  });
}
/** Пальцы лапы по x (в долях размера); кончик пальца — z = 0.2 − |x|·0.7. */
export const PAW_TOES = [-0.066, -0.023, 0.023, 0.066];

/** Стопа/сапог от лодыжки (y = 0): носок вперёд, пятка, подошва. */
export function footShape(size = 1, boot = true): THREE.BufferGeometry {
  return cached(`foot${size}|${boot}`, () => {
    const s = size;
    const parts: THREE.BufferGeometry[] = [];
    const main = new THREE.CapsuleGeometry(0.065 * s, 0.17 * s, DETAIL.level > 1 ? 7 : 4, DETAIL.level > 1 ? 18 : 10).rotateX(Math.PI / 2).scale(1, 0.72, 1).translate(0, -0.055 * s, 0.05 * s);
    parts.push(main.toNonIndexed());
    if (boot) parts.push(new THREE.CylinderGeometry(0.07 * s, 0.075 * s, 0.12 * s, DETAIL.level > 1 ? 18 : 10).translate(0, -0.01 * s, -0.005 * s).toNonIndexed());
    // Подошва повторяет очертание стопы (прямоугольная доска торчала из-под носка и пятки, как ласта)
    parts.push(new THREE.CapsuleGeometry(0.069 * s, 0.17 * s, 3, 10).rotateX(Math.PI / 2).scale(1, 0.19, 1).translate(0, -0.1 * s, 0.05 * s).toNonIndexed());
    const g = mergeGeometries(parts)!;
    smoothNormals(g);
    return g;
  });
}

/** Поза одной ноги в шаге: угол бедра, сгиб колена, угол стопы. */
export interface LegPose {
  thigh: number;
  knee: number;
  ankle: number;
}

/**
 * Цикл шага. phase — фаза этой ноги; mv — 0..1 насколько идёт; run — 0..1 бег.
 * Колено сгибается в фазе переноса ноги, слегка пружинит в опоре; стопа
 * держится параллельно земле и отталкивается носком.
 */
export function gait(phase: number, mv: number, run: number, out: LegPose): LegPose {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const A = (0.42 + 0.3 * run) * mv;
  // На бегу колено выносится вперёд выше, чем нога уходит назад
  out.thigh = s * A - run * 0.13 * mv;
  // Пятка захлёстывает к тазу сразу после толчка, к постановке ступни голень распрямляется
  const swingK = (0.85 + 0.95 * run) * Math.max(0, -c) * (1 + 0.28 * run * s);
  const stanceK = 0.18 * Math.max(0, c) * (1 - Math.abs(s));
  out.knee = mv * (swingK + stanceK) + 0.04;
  // Толчок носком, когда нога позади
  const push = Math.max(0, s) * Math.max(0, c + 0.3) * 0.5 * mv;
  out.ankle = -(out.thigh + out.knee) * 0.9 - push * (0.6 + run * 0.5);
  return out;
}

/** Высота бедра над стопой при данной позе. */
export function legHeight(thigh: number, knee: number, tl: number, sl: number): number {
  return tl * Math.cos(thigh) + sl * Math.cos(thigh + knee);
}

/** Точка [y, z] в продольной плоскости тела. */
export type YZ = [number, number];

/** Где ступня в шаге: phase 0..1 (0 — касание впереди), duty — доля опоры, S — путь за опору. */
export function footfall(phase: number, duty: number, S: number, lift: number): YZ {
  const p = phase - Math.floor(phase);
  if (p < duty) return [0, S * (0.5 - p / duty)];
  const q = (p - duty) / (1 - duty);
  const e = q * q * (3 - 2 * q);
  return [Math.sin(Math.PI * Math.pow(q, 0.85)) * lift, S * (e - 0.5)];
}

/**
 * Нога «по следу»: ступня стоит на земле, а бедро и колено подстраиваются (плоская обратная кинематика, повороты вокруг x).
 * Без этого согнутая на переносе лапа уходила под землю, а опорная скользила.
 */
export class StepLeg {
  private a1: number;
  private a2: number;
  private L1: number;
  private L2: number;
  private side: number;
  /** Наклон голени в стойке: подошва в ней лежит ровно. */
  private flat: number;
  /** foot — середина подошвы в осях колена; toe и heel — вынос носка и пятки от неё; bend — куда гнётся колено (0 — как в стойке). */
  constructor(private hip: THREE.Object3D, private knee: THREE.Object3D, foot: YZ, private toe: number, private heel: number, bend = 0) {
    const k = knee.position;
    this.flat = hip.rotation.x + knee.rotation.x;
    this.a1 = Math.atan2(k.z, k.y);
    this.a2 = Math.atan2(foot[1], foot[0]);
    this.L1 = Math.hypot(k.y, k.z);
    this.L2 = Math.hypot(foot[0], foot[1]);
    this.side = Math.sign(bend || -Math.sin(knee.rotation.x + this.a2 - this.a1)) || 1;
  }

  /** Поставить подошву в точку (в осях родителя бедра); pitch — наклон родителя. */
  reach(y: number, z: number, pitch = 0) {
    let up = 0;
    for (let i = 0; i < 3; i++) {
      const dy = y + up - this.hip.position.y;
      const dz = z - this.hip.position.z;
      const D = THREE.MathUtils.clamp(Math.hypot(dy, dz), Math.abs(this.L1 - this.L2) + 0.02, (this.L1 + this.L2) * 0.997);
      const at = Math.atan2(dz, dy);
      const A = Math.acos(THREE.MathUtils.clamp((this.L1 ** 2 + D * D - this.L2 ** 2) / (2 * this.L1 * D), -1, 1));
      const k = at + this.side * A;
      const kx = this.L1 * Math.cos(k), kz = this.L1 * Math.sin(k);
      const f = Math.atan2(D * Math.sin(at) - kz, D * Math.cos(at) - kx);
      const wrap = (q: number) => Math.atan2(Math.sin(q), Math.cos(q));
      this.hip.rotation.x = wrap(k - this.a1);
      this.knee.rotation.x = wrap(f - this.hip.rotation.x - this.a2);
      // Подошва наклонилась вместе с голенью: приподнять, чтобы носок или пятка не ушли в землю
      const tilt = this.hip.rotation.x + this.knee.rotation.x - this.flat + pitch;
      up = Math.max(0, this.toe * Math.sin(tilt), -this.heel * Math.sin(tilt));
    }
  }
}
