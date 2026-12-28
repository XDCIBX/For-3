import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DETAIL, seg } from './detail';
import { Rng } from '@game/shared';

/**
 * Заготовки мелких деталей для персонажей: складки ткани, плащи, пряди и клочки шерсти, швы.
 * Всё — обычная геометрия: при склейке моделей (bake.ts) детали сливаются в меш группы, поэтому
 * число отрисовок не растёт, только треугольники. Детали включаются на «высоком» и «ультра».
 */

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  key = `${DETAIL.level}|${key}`;
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
}

/** Нужны ли мелкие детали (на «низком» — нет: слабые телефоны). */
export const fine = () => DETAIL.level >= 2;
/** Самые мелкие детали — только «ультра». */
export const finest = () => DETAIL.level >= 3;

/**
 * Волна складок по кругу: округлые гребни и узкие глубокие долины, складки разной ширины и глубины. −1…1, период — полный круг.
 */
export function skirtWave(a: number, folds: number): number {
  const p = (a + (0.9 / folds) * Math.sin(a * 2 + 0.7) + (0.5 / folds) * Math.sin(a * 3 + 2.1)) * folds;
  const main = 2 * Math.sqrt(Math.cos(p / 2) ** 2 + 0.015) - 1;
  return main * (0.78 + 0.22 * Math.sin(a * 2 + 0.4)) + 0.16 * Math.sin(p * 2 + 1.3);
}

/** Точка юбки foldedSkirt: a — угол (0 — спереди), t — доля высоты сверху вниз, lift — отступ наружу. */
/** Верх юбки: круг (число) или овал талии — радиус по углу; книзу овал плавно переходит в круг радиуса rr. */
export interface Waist {
  key: string;
  rr: number;
  at(a: number): number;
}
export type SkirtTop = number | Waist;
const HUG = 0.5;

/** Радиус юбки без складок по углу и доле высоты. */
export function skirtR(top: SkirtTop, rBot: number, a: number, t: number): number {
  if (typeof top === 'number') return top + (rBot - top) * t;
  const u = Math.max(0, 1 - t / HUG);
  return top.rr + (rBot - top.rr) * t + (top.at(a) - top.rr) * u * u;
}
const topKey = (top: SkirtTop) => (typeof top === 'number' ? `${top}` : top.key);

export function skirtAt(rTop: SkirtTop, rBot: number, h: number, folds: number, amp: number, a: number, t: number, lift = 0): [number, number, number] {
  const w = skirtWave(a, folds);
  // Складки начинаются почти от пояса и книзу раскрываются
  const r = skirtR(rTop, rBot, a, t) + w * amp * Math.pow(t, 1.3) + lift;
  return [Math.sin(a) * r, h / 2 - t * h - (w * 0.5 + 0.5) * amp * 0.5 * t * t * t, Math.cos(a) * r];
}

/** Юбка/подол мантии: волнистые складки, усиливающиеся к низу; тень в глубине складок — в цвете вершин. */
export function foldedSkirt(rTop: SkirtTop, rBot: number, h: number, folds = 10, amp = 0.03): THREE.BufferGeometry {
  return cached(`skirt|${topKey(rTop)}|${rBot}|${h}|${folds}|${amp}`, () => {
    const nu = Math.max(folds * (DETAIL.level >= 2 ? 10 : 6), seg(24));
    const nv = DETAIL.level >= 2 ? 9 : 5;
    const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const a = (i / nu) * Math.PI * 2;
        const t = j / nv;
        pos.push(...skirtAt(rTop, rBot, h, folds, amp, a, t));
        uv.push(i / nu, 1 - t);
        const k = 1 - 0.42 * Math.min(1, t * 1.6) * Math.max(0, 0.35 - skirtWave(a, folds)) / 1.35;
        col.push(k, k * 0.985, k * 0.99);
      }
    const w = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const q = j * w + i;
      idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const n = g.attributes.normal;
    for (let j = 0; j <= nv; j++) {
      const p = j * w, q = p + nu;
      const v = new THREE.Vector3(n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)).normalize();
      n.setXYZ(p, v.x, v.y, v.z);
      n.setXYZ(q, v.x, v.y, v.z);
    }
    // Двусторонность без DoubleSide (склейка её не поддерживает): внутренняя сторона — копия с обратными гранями
    const out = withBackFaces(g, 0.006);
    out.userData.tinted = true;
    return out;
  });
}

/**
 * Полоса по поверхности foldedSkirt (те же параметры): кайма подола или полоса распаха. t0..t1 — доли высоты
 * сверху вниз, a0..a1 — угол (0 — спереди, +z), lift — отступ наружу. Повторяет складки, не висит в воздухе.
 */
export function skirtBand(rTop: SkirtTop, rBot: number, h: number, folds: number, amp: number, t0: number, t1: number, a0: number, a1: number, lift = 0.006): THREE.BufferGeometry {
  return cached(`skband|${topKey(rTop)}|${rBot}|${h}|${folds}|${amp}|${t0}|${t1}|${a0}|${a1}|${lift}`, () => {
    const na = Math.max(4, Math.ceil((Math.abs(a1 - a0) / (Math.PI * 2)) * Math.max(folds * (DETAIL.level >= 2 ? 10 : 6), seg(24))));
    const nt = Math.max(1, Math.ceil((t1 - t0) * 12));
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= nt; j++) {
      const t = t0 + ((t1 - t0) * j) / nt;
      for (let i = 0; i <= na; i++) {
        const a = a0 + ((a1 - a0) * i) / na;
        pos.push(...skirtAt(rTop, rBot, h, folds, amp, a, t, lift));
        uv.push((a - a0) * 2, (t - t0) * h * 4);
      }
    }
    const w = na + 1;
    for (let j = 0; j < nt; j++)
      for (let i = 0; i < na; i++) {
        const q = j * w + i;
        if (a1 > a0) idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
        else idx.push(q, q + 1, q + w, q + 1, q + w + 1, q + w);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/**
 * Плащ: лист, повторяющий спину (края загибаются вперёд), со складками, расширяется к низу.
 * Начало координат — середина верхнего края; лист висит вниз (−y), спиной к −z.
 * v0..v1 — какую часть по высоте строить (для каймы по низу).
 */
export function cape(w: number, h: number, o: { wrap?: number; folds?: number; amp?: number; flare?: number; v0?: number; v1?: number; lift?: number } = {}): THREE.BufferGeometry {
  const { wrap = 0.12, folds = 5, amp = 0.035, flare = 0.25, v0 = 0, v1 = 1, lift = 0.1 } = o;
  return cached(`cape|${w}|${h}|${wrap}|${folds}|${amp}|${flare}|${v0}|${v1}|${lift}`, () => {
    const hi = DETAIL.level >= 2;
    const nx = Math.max(folds * (hi ? 9 : 4), seg(16));
    const ny = Math.max(hi ? 3 : 2, Math.round((hi ? 14 : 8) * (v1 - v0)));
    const g = new THREE.PlaneGeometry(1, 1, nx, ny);
    const p = g.attributes.position;
    const col: number[] = [];
    // Гребни круглые, долины узкие; складки разной ширины, книзу чуть сбегают вбок, у плеч — мелкая сборка
    const wave = (u: number, v: number) => {
      const q = (u + 0.05 * Math.sin(u * 7 + 1.3) + 0.022 * Math.sin(v * 3.4 + u * 9)) * folds * Math.PI;
      const main = 2 * Math.sqrt(Math.cos(q) ** 2 + 0.02) - 1;
      return main * (0.8 + 0.2 * Math.sin(u * 11 + 2)) + 0.22 * Math.sin(q * 3 + v * 2) * (1 - 0.6 * v);
    };
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i); // −0.5..0.5
      const v = v0 + (0.5 - p.getY(i)) * (v1 - v0); // 0 — верх, 1 — низ
      const x = u * w * (1 + flare * v);
      const f = wave(u, v);
      // Края загибаются к телу, низ слегка отходит назад (плащ не прилипает к ногам)
      const z = -(wrap * (1 - 4 * u * u)) - f * amp * (0.25 + 0.9 * v) - lift * v * v;
      p.setXYZ(i, x, -v * h - (0.5 - f * 0.5) * amp * 0.7 * v * v, z);
      const k = 1 - 0.36 * Math.max(0, 0.35 - f) * (0.35 + 0.65 * v);
      col.push(k, k * 0.985, k * 0.99);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    // Лицевая сторона смотрит наружу (назад, −z) — переворачиваем, затем добавляем изнанку
    flip(g);
    const out = withBackFaces(g, 0.012);
    out.userData.tinted = true;
    return out;
  });
}

/** Точка пелерины leafMantle без зубцов: a — угол, t — доля от ворота к краю. */
export function mantleAt(rTop: number, rBot: number, h: number, a: number, t: number, lift = 0): [number, number, number] {
  const r = rTop + (rBot - rTop) * Math.sin((t ** 0.82 * Math.PI) / 2) ** 1.1 + 0.012 * t + 0.006 * Math.sin(a * 5 + 1) * t + lift;
  return [Math.sin(a) * r, -(t ** 1.25) * h + lift * 0.4, Math.cos(a) * r];
}

/**
 * Пелерина с краем из листьев (или перьев-фестонов): от ворота rTop до плеч rBot, n зубцов глубиной dep; у каждого листа —
 * жилка-ребро и тень у стыка с соседом. roll — сдвиг по кругу (второй слой ложится в промежутки первого), gap — разрез спереди (радианы в каждую сторону).
 */
export function leafMantle(rTop: number, rBot: number, h: number, n: number, dep: number, roll = 0, round = 0, gap = 0): THREE.BufferGeometry {
  return cached(`leafmantle|${rTop}|${rBot}|${h}|${n}|${dep}|${roll}|${round}|${gap}`, () => {
    const hi = DETAIL.level >= 2;
    const per = hi ? 10 : 4;
    const nu = n * per;
    const nv = hi ? 9 : 5;
    const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const t = j / nv;
        const a = gap ? gap + (i / nu) * (Math.PI * 2 - gap * 2) : ((i / per + roll) / n) * Math.PI * 2;
        const f = (i % per) / per;
        const e = Math.abs(f * 2 - 1);
        // Край листа: круглые бока и острый кончик (round — просто фестон)
        const tip = round ? Math.sqrt(1 - e * e * 0.96) : (1 - e) ** 0.62 * 0.72 + (1 - e * e) * 0.28;
        const k = t * t;
        const len = h + dep * (tip - 0.4) * k;
        // Плечо: сначала полого, потом круче — ткань ложится на дельты и свисает
        const s = t ** 0.82;
        const r = rTop + (rBot - rTop) * Math.sin((s * Math.PI) / 2) ** 1.1 + 0.012 * (1 - e) * t + (e < 0.12 ? 0.006 * t : 0) + 0.006 * Math.sin(a * 5 + 1) * t;
        pos.push(Math.sin(a) * r, -(t ** 1.25) * len, Math.cos(a) * r);
        uv.push((a / (Math.PI * 2)) * 4, 1 - t);
        const c = (1 - 0.4 * e ** 3 * t) * (e < 0.12 ? 1.1 : 1) * (0.86 + 0.18 * t);
        col.push(c, c, c * 0.98);
      }
    const w = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const q = j * w + i;
      idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const out = withBackFaces(g, 0.008);
    out.userData.tinted = true;
    return out;
  });
}

/**
 * Пучок прядей (борода, волосы, шерсть, перья): узкие конусы из одной точки, расходятся веером вниз (−y).
 * spread — разброс по ширине, fan — наклон крайних прядей.
 */
export function strands(key: string, n: number, len: number, r: number, spread: number, o: { fan?: number; depth?: number; curl?: number; jitter?: number } = {}): THREE.BufferGeometry {
  const { fan = 0.35, depth = 0.4, curl = 0.25, jitter = 0.25 } = o;
  return cached(`str|${key}|${n}|${len}|${r}|${spread}|${fan}|${depth}|${curl}`, () => {
    const rng = new Rng(key.length * 131 + n * 7);
    const parts: THREE.BufferGeometry[] = [];
    const count = Math.max(3, Math.round(n * (DETAIL.level >= 3 ? 1 : 0.65)));
    for (let i = 0; i < count; i++) {
      const u = count === 1 ? 0 : i / (count - 1) - 0.5;
      const l = len * (1 - Math.abs(u) * 0.5) * rng.range(1 - jitter, 1 + jitter * 0.4);
      const c = lock(r * rng.range(0.8, 1.15), l);
      // Лёгкий изгиб: кончики уходят вперёд
      const pp = c.attributes.position;
      for (let k = 0; k < pp.count; k++) {
        const y = pp.getY(k);
        const t = Math.min(1, Math.max(0, -y / l));
        pp.setZ(k, pp.getZ(k) + curl * l * t * t);
      }
      c.rotateZ(u * fan * 2 + rng.range(-0.08, 0.08));
      c.rotateX(rng.range(-0.15, 0.15));
      c.translate(u * spread, rng.range(-0.02, 0.02), (1 - Math.abs(u) * 2) * depth * r * 2 + rng.range(-r, r));
      parts.push(c.index ? c.toNonIndexed() : c);
    }
    return mergeGeometries(parts) ?? new THREE.BufferGeometry();
  });
}

/**
 * Клочки шерсти по поверхности сферы-основы: короткие конусы, торчащие наружу и чуть вниз.
 * Используется для меха (плечи оборотня, накидки, тролль). Возвращает одну геометрию.
 */
export function furPatch(key: string, n: number, radius: number, len: number, r: number, o: { arc?: number; down?: number; yMin?: number; yMax?: number } = {}): THREE.BufferGeometry {
  const { arc = Math.PI * 2, down = 0.6, yMin = -0.3, yMax = 0.8 } = o;
  return cached(`fur|${key}|${n}|${radius}|${len}|${r}|${arc}|${down}|${yMin}|${yMax}`, () => {
    const rng = new Rng(key.length * 977 + n);
    const parts: THREE.BufferGeometry[] = [];
    const count = Math.max(4, Math.round(n * (DETAIL.level >= 3 ? 1 : 0.6)));
    for (let i = 0; i < count; i++) {
      const a = -arc / 2 + rng.next() * arc;
      const yy = rng.range(yMin, yMax);
      const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
      const dir = new THREE.Vector3(Math.sin(a) * rr, yy, Math.cos(a) * rr).normalize();
      const l = len * rng.range(0.6, 1.2);
      const c = lock(r * rng.range(0.8, 1.2), l);
      c.rotateX(Math.PI);
      c.translate(0, -l * 0.15, 0);
      // Направление: наружу и вниз (шерсть лежит)
      const out = dir.clone().add(new THREE.Vector3(0, -down, 0)).normalize();
      c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), out));
      c.translate(dir.x * radius, dir.y * radius, dir.z * radius);
      parts.push(c.index ? c.toNonIndexed() : c);
    }
    return mergeGeometries(parts) ?? new THREE.BufferGeometry();
  });
}

/**
 * Локон: гладкая вытянутая капля от y=0 вниз до y=−len, толстая у корня, заострённая к кончику,
 * сплющенная спереди назад. Стилизованные пряди без «осколков».
 */
function lock(r: number, len: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg(7), seg(7));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (1 - y) / 2; // 0 — корень, 1 — кончик
    const k = t < 0.25 ? 0.55 + t * 1.8 : 1 - (t - 0.25) * 1.15;
    p.setXYZ(i, x * r * 1.3 * Math.max(0.08, k), -t * len, z * r * 0.8 * Math.max(0.08, k));
  }
  g.computeVertexNormals();
  return g.index ? g.toNonIndexed() : g;
}

/** Коса: цепочка сплюснутых сфер, сужается к концу. */
export function braid(len: number, r: number, links = 7): THREE.BufferGeometry {
  return cached(`braid|${len}|${r}|${links}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < links; i++) {
      const k = 1 - (i / links) * 0.45;
      const s = new THREE.SphereGeometry(r * k, seg(6), seg(5));
      s.scale(1, 1.35, 0.85);
      s.rotateZ((i % 2 ? 1 : -1) * 0.35);
      s.translate((i % 2 ? 1 : -1) * r * 0.18, -i * (len / links), 0);
      parts.push(s.toNonIndexed());
    }
    return mergeGeometries(parts) ?? new THREE.BufferGeometry();
  });
}

/** Ряд стежков по окружности (шов на ремне, манжете, подоле): маленькие вытянутые коробочки. */
export function stitchRing(r: number, n: number, len = 0.018, w = 0.005): THREE.BufferGeometry {
  return cached(`stitch|${r}|${n}|${len}|${w}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = new THREE.BoxGeometry(len, w, w);
      b.rotateY(-a + Math.PI / 2);
      b.translate(Math.sin(a) * r, 0, Math.cos(a) * r);
      parts.push(b);
    }
    return mergeGeometries(parts) ?? new THREE.BufferGeometry();
  });
}

/** Кольцо заклёпок (полусферы) по окружности, смотрят наружу. */
export function rivetRing(r: number, n: number, size = 0.016, arc = Math.PI * 2, a0 = 0): THREE.BufferGeometry {
  return cached(`rivets|${r}|${n}|${size}|${arc}|${a0}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + (arc >= Math.PI * 2 - 0.01 ? (i / n) * arc : (i / Math.max(1, n - 1) - 0.5) * arc);
      const s = new THREE.SphereGeometry(size, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
      s.rotateX(Math.PI / 2);
      s.rotateY(a);
      s.translate(Math.sin(a) * r, 0, Math.cos(a) * r);
      parts.push(s.toNonIndexed());
    }
    return mergeGeometries(parts) ?? new THREE.BufferGeometry();
  });
}

/** Грудная клетка скелета: изогнутые рёбра (торы), грудина и позвоночник. */
export function ribcage(w: number, h: number, ribs = 5): THREE.BufferGeometry {
  return cached(`ribs|${w}|${h}|${ribs}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < ribs; i++) {
      const k = 1 - Math.abs(i - ribs * 0.35) / ribs;
      const t = new THREE.TorusGeometry(w * (0.75 + 0.3 * k), w * 0.1, 5, seg(14), Math.PI * 1.55);
      t.rotateX(Math.PI / 2);
      t.rotateY(Math.PI / 2 - Math.PI * 0.775 + Math.PI);
      t.scale(1, 1, 0.8);
      t.rotateX(0.25);
      t.translate(0, h * 0.5 - (i / (ribs - 1)) * h, 0);
      parts.push(t.toNonIndexed());
    }
    const st = new THREE.BoxGeometry(w * 0.16, h * 0.9, w * 0.1);
    st.translate(0, 0, w * 0.82);
    parts.push(st.toNonIndexed());
    for (let i = 0; i < ribs + 2; i++) {
      const v = new THREE.CylinderGeometry(w * 0.1, w * 0.12, h / (ribs + 2) * 0.7, 6);
      v.translate(0, h * 0.6 - i * (h * 1.2) / (ribs + 2), -w * 0.75);
      parts.push(v.toNonIndexed());
    }
    return mergeGeometries(parts) ?? new THREE.BufferGeometry();
  });
}

/** Добавить изнанку (копия с обратным порядком вершин, чуть сдвинутая против нормалей). */
function withBackFaces(g: THREE.BufferGeometry, off: number): THREE.BufferGeometry {
  const a = g.index ? g.toNonIndexed() : g;
  const b = a.clone();
  const p = b.attributes.position, n = b.attributes.normal;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - n.getX(i) * off, p.getY(i) - n.getY(i) * off, p.getZ(i) - n.getZ(i) * off);
  flip(b);
  const m = mergeGeometries([a, b]) ?? a;
  return m;
}

/** Перевернуть грани (и нормали) неиндексированной или индексированной геометрии. */
function flip(g: THREE.BufferGeometry) {
  if (g.index) {
    const idx = g.index.array as Uint16Array | Uint32Array;
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
    g.index.needsUpdate = true;
  } else {
    for (const name of Object.keys(g.attributes)) {
      const at = g.attributes[name] as THREE.BufferAttribute;
      const sz = at.itemSize;
      const arr = at.array as Float32Array;
      for (let i = 0; i < at.count; i += 3) {
        for (let c = 0; c < sz; c++) {
          const t = arr[(i + 1) * sz + c];
          arr[(i + 1) * sz + c] = arr[(i + 2) * sz + c];
          arr[(i + 2) * sz + c] = t;
        }
      }
      at.needsUpdate = true;
    }
  }
  const n = g.attributes.normal;
  if (n) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
}
