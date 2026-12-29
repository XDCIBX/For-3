/**
 * Лепка живых тел: форма задаётся «глиной» — шарами, каплями и капсулами (мышцы, кости, складки), которые плавно сливаются, и
 * вырезами. Поверхность снимается с поля расстояний сеткой, поэтому плечо переходит в грудь, а бровь — в глазницу без стыков, как у
 * настоящей скульптуры. Заодно из поля берутся точные нормали, рельеф кожи и затенение впадин (в цвет вершин).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DETAIL } from './detail';
import { draft, memo, paced } from './pace';
import { natural } from './toon';

export type V3 = [number, number, number];

/** Кусок глины. Шар (a, r), капсула (a → b, r → r2) или эллипсоид (a, s — полуоси, rot — поворот). */
export interface Clay {
  a: V3;
  b?: V3;
  r?: number;
  r2?: number;
  /** Полуоси эллипсоида. */
  s?: V3;
  rot?: V3;
  /** Брусок: полуразмеры; r — скругление рёбер. */
  box?: V3;
  /** Плавность слияния с тем, что уже вылеплено. */
  k?: number;
  /** Вырезать, а не добавить (глазницы, рот, складки). */
  cut?: boolean;
  /** Цвет куска; без него — основной цвет. */
  col?: number;
}

export interface SculptOpts {
  /** Шаг сетки на «ультра»; на «высоком» крупнее в 1,3 раза, на «низком» — в 2,2. */
  cell: number;
  col: number;
  /** Рельеф: добавка к поверхности в точке (+ наружу). */
  bump?: (x: number, y: number, z: number) => number;
  /** Своя раскраска: получает цвет вершины, точку, нормаль и открытость (0 — впадина, 1 — открыто). */
  paint?: (c: THREE.Color, x: number, y: number, z: number, n: THREE.Vector3, open: number) => void;
  /** Повторов фактуры на единицу длины. */
  uv?: number;
  /** Насколько темнеют впадины (0..1) и как далеко «видит» затенение. */
  ao?: number;
  reach?: number;
  /** Плоская подошва: ниже этой высоты ничего нет. */
  floor?: number;
  /** Веса костей в точке: [номер кости, вес] — тело гнётся в суставах без стыков (кости — mesh.userData.bones). */
  weights?: (x: number, y: number, z: number) => [number, number][];
  /** Симметрия: глина задана для правой половины (x ≥ 0) и отражается. */
  mirror?: boolean;
}

interface Prep {
  cx: number; cy: number; cz: number; rad: number;
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  len2: number;
  r: number; dr: number;
  s: V3 | null;
  box: V3 | null;
  m: number[] | null;
  k: number;
  cut: boolean;
  col: THREE.Color | null;
}

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();

function prep(list: Clay[], mirror: boolean): Prep[] {
  const all: Clay[] = [];
  for (const c of list) {
    all.push(c);
    if (mirror && (Math.abs(c.a[0]) > 1e-6 || (c.b && Math.abs(c.b[0]) > 1e-6)))
      all.push({ ...c, a: [-c.a[0], c.a[1], c.a[2]], b: c.b && [-c.b[0], c.b[1], c.b[2]], rot: c.rot && [c.rot[0], -c.rot[1], -c.rot[2]] });
  }
  return all.map((c) => {
    const b = c.b ?? c.a;
    const r = c.r ?? 0.1;
    const r2 = c.r2 ?? r;
    let m: number[] | null = null;
    if (c.rot) {
      _m.makeRotationFromQuaternion(_q.setFromEuler(_e.set(...c.rot)).invert());
      m = [..._m.elements];
    }
    const d: V3 = [b[0] - c.a[0], b[1] - c.a[1], b[2] - c.a[2]];
    const L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    return {
      cx: (c.a[0] + b[0]) / 2, cy: (c.a[1] + b[1]) / 2, cz: (c.a[2] + b[2]) / 2,
      rad: c.box ? Math.hypot(...c.box) + r : c.s ? Math.max(...c.s) : Math.sqrt(L2) / 2 + Math.max(r, r2),
      ax: c.a[0], ay: c.a[1], az: c.a[2], bx: d[0], by: d[1], bz: d[2],
      len2: L2, r, dr: r2 - r, s: c.s ?? null, box: c.box ?? null, m, k: c.k ?? 0.05, cut: !!c.cut,
      col: c.col !== undefined ? natural(new THREE.Color(c.col)) : null,
    };
  });
}

function dist1(p: Prep, x: number, y: number, z: number): number {
  let qx = x - p.ax, qy = y - p.ay, qz = z - p.az;
  if (p.m) {
    const e = p.m;
    const tx = e[0] * qx + e[4] * qy + e[8] * qz, ty = e[1] * qx + e[5] * qy + e[9] * qz;
    qz = e[2] * qx + e[6] * qy + e[10] * qz;
    qx = tx;
    qy = ty;
  }
  if (p.box) {
    const x1 = Math.abs(qx) - p.box[0], y1 = Math.abs(qy) - p.box[1], z1 = Math.abs(qz) - p.box[2];
    return Math.hypot(Math.max(0, x1), Math.max(0, y1), Math.max(0, z1)) + Math.min(0, Math.max(x1, y1, z1)) - p.r;
  }
  if (p.s) {
    const [sx, sy, sz] = p.s;
    const ux = qx / sx, uy = qy / sy, uz = qz / sz;
    const k0 = Math.sqrt(ux * ux + uy * uy + uz * uz);
    if (k0 < 1e-4) return -Math.min(sx, sy, sz);
    const vx = ux / sx, vy = uy / sy, vz = uz / sz;
    return (k0 * (k0 - 1)) / Math.sqrt(vx * vx + vy * vy + vz * vz);
  }
  if (p.len2 > 0) {
    const t = Math.max(0, Math.min(1, (qx * p.bx + qy * p.by + qz * p.bz) / p.len2));
    qx -= p.bx * t;
    qy -= p.by * t;
    qz -= p.bz * t;
    return Math.sqrt(qx * qx + qy * qy + qz * qz) - p.r - p.dr * t;
  }
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - p.r;
}

/** Поле расстояний: можно спросить, где поверхность, — для одежды, ремней и посадки деталей. */
export class Sculpture {
  private ps: Prep[];
  readonly mirror: boolean;
  constructor(list: Clay[], mirror = false) {
    this.mirror = mirror;
    this.ps = prep(list, mirror);
  }

  d(x: number, y: number, z: number, near: Prep[] = this.ps): number {
    let d = 1e3;
    for (const p of near) {
      const di = dist1(p, x, y, z);
      const k = p.k;
      if (p.cut) {
        const h = Math.max(0, k - Math.abs(d + di)) / k;
        d = Math.max(d, -di) + h * h * k * 0.25;
      } else {
        const h = Math.max(0, k - Math.abs(d - di)) / k;
        d = Math.min(d, di) - h * h * k * 0.25;
      }
    }
    return d;
  }

  /** Куски, которые могут влиять на поверхность в шаре вокруг точки. */
  near(x: number, y: number, z: number, r: number): Prep[] {
    return this.ps.filter((p) => Math.hypot(p.cx - x, p.cy - y, p.cz - z) < p.rad + p.k + r);
  }

  color(x: number, y: number, z: number, base: THREE.Color, out: THREE.Color, near: Prep[]) {
    let d = 1e3;
    out.copy(base);
    for (const p of near) {
      const di = dist1(p, x, y, z);
      const k = p.k;
      if (p.cut) {
        const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (d + di)) / k));
        if (p.col) out.lerp(p.col, 1 - h);
        const g = Math.max(0, k - Math.abs(d + di)) / k;
        d = Math.max(d, -di) + g * g * k * 0.25;
      } else {
        const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (d - di)) / k));
        out.lerp(p.col ?? base, h);
        const g = Math.max(0, k - Math.abs(d - di)) / k;
        d = Math.min(d, di) - g * g * k * 0.25;
      }
    }
  }

  /** Где поверхность на луче от точки (ox, oy, oz) в сторону (dx, dy, dz): идём снаружи внутрь. */
  hit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far = 1.2): number {
    let t = far;
    for (let i = 0; i < 40 && t > 0; i++) {
      const v = this.d(ox + dx * t, oy + dy * t, oz + dz * t);
      if (v < 0.002) break;
      t -= Math.max(0.002, v * 0.9);
    }
    return Math.max(0, t);
  }

  /** Обхват тела: расстояние от оси y до поверхности под углом a (0 — вперёд) на высоте y. */
  girth(a: number, y: number, far = 1.2): number {
    return this.hit(0, y, 0, Math.sin(a), 0, Math.cos(a), far);
  }

  /** Точка не глубже поверхности: если внутри или ближе off — выталкивается наружу (волосы и ремни не тонут в теле). */
  out(p: V3, off: number): V3 {
    let [x, y, z] = p;
    for (let i = 0; i < 4; i++) {
      const v = this.d(x, y, z);
      if (v >= off) break;
      const e = 0.01;
      const gx = this.d(x + e, y, z) - this.d(x - e, y, z), gy = this.d(x, y + e, z) - this.d(x, y - e, z), gz = this.d(x, y, z + e) - this.d(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1;
      x += (gx / l) * (off - v);
      y += (gy / l) * (off - v);
      z += (gz / l) * (off - v);
    }
    return [x, y, z];
  }

  bounds(): [V3, V3] {
    const lo: V3 = [1e3, 1e3, 1e3], hi: V3 = [-1e3, -1e3, -1e3];
    for (const p of this.ps) {
      if (p.cut) continue;
      const c = [p.cx, p.cy, p.cz];
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], c[i] - p.rad - 0.02);
        hi[i] = Math.max(hi[i], c[i] + p.rad + 0.02);
      }
    }
    return [lo, hi];
  }
}

export const __cache = new Map<string, THREE.BufferGeometry>();
const cache = __cache;
const LOD = [2.2, 2.2, 1.3, 1];
/** Затенение впадин: на каких долях reach щупаем поле и с каким весом. */
const AO_R = [0.35, 1, 2.2], AO_W = [0.45, 0.4, 0.3];

/** Геометрия по глине: сетка по полю расстояний (surface nets), вершины дотянуты до точной поверхности с рельефом. */
export function sculpt(key: string, clay: Clay[] | (() => Clay[]), o: SculptOpts): THREE.BufferGeometry {
  const K = `${DETAIL.level}|${key}`;
  let geo = cache.get(K);
  if (geo) return geo;
  if (plan) {
    // Примерка: модель собирают вхолостую, чтобы узнать, что лепить (см. sculptAhead)
    if (!plan.has(K)) plan.set(K, () => build(new Sculpture(typeof clay === 'function' ? clay() : clay, o.mirror), o));
    draft();
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(9, 3));
    return geo;
  }
  return memo(cache, K, () => {
    const job = build(new Sculpture(typeof clay === 'function' ? clay() : clay, o.mirror), o);
    let r = job.next();
    while (!r.done) r = job.next();
    return r.value;
  });
}

let plan: Map<string, () => Generator<void, THREE.BufferGeometry>> | null = null;
/** Идёт примерка (sculptAhead): вместо лепки — заглушки, склеивать модель нельзя. */
export const sketching = () => plan !== null;
/**
 * Лепка заранее, порциями между кадрами: make собирает модель вхолостую (вместо лепки — заглушки), потом каждая форма лепится
 * понемногу и ложится в общий запас. После этого настоящая сборка модели почти мгновенна.
 */
export function* sculptAhead(make: () => void): Generator<void> {
  const jobs = yield* paced(() => {
    const mine: NonNullable<typeof plan> = (plan = new Map());
    try {
      make();
    } finally {
      plan = null;
    }
    return mine;
  });
  yield;
  for (const [K, start] of jobs) {
    if (cache.has(K)) continue;
    const geo = yield* start();
    if (!cache.has(K)) cache.set(K, geo);
    yield;
  }
}

function* build(sc: Sculpture, o: SculptOpts): Generator<void, THREE.BufferGeometry> {
  const h = o.cell * LOD[DETAIL.level];
  const [lo, hi] = sc.bounds();
  const pad = h * 2 + (o.bump ? 0.03 : 0);
  if (o.floor !== undefined) lo[1] = Math.max(lo[1], o.floor);
  const nx = Math.ceil((hi[0] - lo[0] + pad * 2) / h) + 1, ny = Math.ceil((hi[1] - lo[1] + pad * 2) / h) + 1, nz = Math.ceil((hi[2] - lo[2] + pad * 2) / h) + 1;
  const ox = (lo[0] + hi[0]) / 2 - ((nx - 1) * h) / 2, oy = lo[1] - pad, oz = lo[2] - pad;
  const F = new Float32Array(nx * ny * nz).fill(1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const fl = o.floor;
  // Грубыми кубиками 4×4×4 отсекаем пустоту и толщу: точно считаем только у поверхности
  const B = 4;
  const near = new Map<number, Prep[]>();
  const bx = Math.ceil(nx / B), by = Math.ceil(ny / B), bz = Math.ceil(nz / B);
  const half = (B * h * Math.sqrt(3)) / 2;
  let work = 0;
  // Счёт — в обычных функциях, а не прямо в генераторе: тело генератора браузер почти не ускоряет
  const measure = (a: number, b: number, c: number): boolean => {
    const mx = ox + (a + 0.5) * B * h, my = oy + (b + 0.5) * B * h, mz = oz + (c + 0.5) * B * h;
    const list = sc.near(mx, my, mz, half + 0.03);
    const d = list.length ? sc.d(mx, my, mz, list) : 1;
    const skip = Math.abs(d) > half * 2.1 + 0.03 && (fl === undefined || my - half > fl || d > 0);
    if (!skip) near.set(a + bx * (b + by * c), list);
    const i1 = Math.min(nx, (a + 1) * B), j1 = Math.min(ny, (b + 1) * B), k1 = Math.min(nz, (c + 1) * B);
    for (let k = c * B; k < k1; k++)
      for (let j = b * B; j < j1; j++)
        for (let i = a * B; i < i1; i++) {
          let v = skip ? d : sc.d(ox + i * h, oy + j * h, oz + k * h, list);
          if (fl !== undefined) v = Math.max(v, fl - (oy + j * h));
          F[at(i, j, k)] = v;
        }
    return skip;
  };
  for (let c = 0; c < bz; c++)
    for (let b = 0; b < by; b++)
      for (let a = 0; a < bx; a++)
        if ((work += measure(a, b, c) ? 1 : 12) > 300) {
          work = 0;
          yield;
        }
  const bump = o.bump;
  const listAt = (x: number, y: number, z: number) => near.get(Math.floor((x - ox) / h / B) + bx * (Math.floor((y - oy) / h / B) + by * Math.floor((z - oz) / h / B)));
  const field = (x: number, y: number, z: number, l: Prep[]) => {
    const d = sc.d(x, y, z, l) - (bump ? bump(x, y, z) : 0);
    return fl !== undefined ? Math.max(d, fl - y) : d;
  };
  // Для дальнего затенения нужны соседи подальше: список на кубик, один раз
  const wide = new Map<number, Prep[]>();
  const wideAt = (x: number, y: number, z: number) => {
    const a = Math.floor((x - ox) / h / B), b = Math.floor((y - oy) / h / B), c = Math.floor((z - oz) / h / B);
    const q = a + bx * (b + by * c);
    let w = wide.get(q);
    if (!w) wide.set(q, (w = sc.near(ox + (a + 0.5) * B * h, oy + (b + 0.5) * B * h, oz + (c + 0.5) * B * h, half + (o.reach ?? h * 5) * 4.4)));
    return w;
  };
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const P: number[] = [];
  const N: number[] = [];
  const C: number[] = [];
  const W: number[] | null = o.weights ? [] : null;
  const n = new THREE.Vector3();
  const base = natural(new THREE.Color(o.col));
  const col = new THREE.Color();
  const reach = o.reach ?? h * 5;
  const aoK = o.ao ?? 0.6;
  const E = h * 0.45;
  const sy1 = nx, sz1 = nx * ny;
  // Рёбра ячейки: пары вершин (бит 0 — x, 1 — y, 2 — z)
  const EDGE = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  const f8 = new Float32Array(8);
  const surface = (q0: number) => {
    const c0 = Math.floor(q0 / (bx * by)), b0 = Math.floor(q0 / bx) % by, a0 = q0 % bx;
    const iE = Math.min(nx - 1, (a0 + 1) * B), jE = Math.min(ny - 1, (b0 + 1) * B), kE = Math.min(nz - 1, (c0 + 1) * B);
    for (let k = c0 * B; k < kE; k++) for (let j = b0 * B; j < jE; j++) {
      let I = nx * (j + ny * k) + a0 * B;
      for (let i = a0 * B; i < iE; i++, I++) {
        f8[0] = F[I];
        f8[1] = F[I + 1];
        f8[2] = F[I + sy1];
        f8[3] = F[I + sy1 + 1];
        f8[4] = F[I + sz1];
        f8[5] = F[I + sz1 + 1];
        f8[6] = F[I + sz1 + sy1];
        f8[7] = F[I + sz1 + sy1 + 1];
        let neg = 0;
        for (let c = 0; c < 8; c++) if (f8[c] < 0) neg++;
        if (neg === 0 || neg === 8) continue;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (let e = 0; e < 24; e += 2) {
          const p0 = EDGE[e], p1 = EDGE[e + 1], f0 = f8[p0], f1 = f8[p1];
          if (f0 < 0 === f1 < 0) continue;
          const t = f0 / (f0 - f1);
          sx += e < 8 ? t : p0 & 1;
          sy += e >= 8 && e < 16 ? t : (p0 >> 1) & 1;
          sz += e >= 16 ? t : p0 >> 2;
          cnt++;
        }
        let x = ox + (i + sx / cnt) * h, y = oy + (j + sy / cnt) * h, z = oz + (k + sz / cnt) * h;
        const l = listAt(x, y, z) ?? sc.near(x, y, z, h * 4);
        // Первый шаг к поверхности — по уклону самой сетки, второй — по точному полю с рельефом; там же берётся нормаль
        n.set(f8[1] + f8[3] + f8[5] + f8[7] - f8[0] - f8[2] - f8[4] - f8[6], f8[2] + f8[3] + f8[6] + f8[7] - f8[0] - f8[1] - f8[4] - f8[5], f8[4] + f8[5] + f8[6] + f8[7] - f8[0] - f8[1] - f8[2] - f8[3]);
        let g = n.length();
        if (g > 1e-9) {
          n.divideScalar(g);
          const s = Math.max(-h * 0.7, Math.min(h * 0.7, field(x, y, z, l) / Math.max(0.35, g / (4 * h))));
          x -= n.x * s;
          y -= n.y * s;
          z -= n.z * s;
        }
        const e0 = field(x + E, y - E, z - E, l), e1 = field(x - E, y - E, z + E, l), e2 = field(x - E, y + E, z - E, l), e3 = field(x + E, y + E, z + E, l);
        n.set(e0 - e1 - e2 + e3, -e0 - e1 + e2 + e3, -e0 + e1 - e2 + e3);
        g = n.length();
        if (g < 1e-9) n.set(0, 1, 0);
        else {
          n.divideScalar(g);
          const s = Math.max(-h * 0.5, Math.min(h * 0.5, field(x, y, z, l) / Math.max(0.35, g / (4 * E))));
          x -= n.x * s;
          y -= n.y * s;
          z -= n.z * s;
        }
        vid[I] = P.length / 3;
        P.push(x, y, z);
        N.push(n.x, n.y, n.z);
        // Затенение впадин: насколько близко поверхность подступает по нормали
        let occ = 0;
        if (aoK > 0) {
          const far = wideAt(x, y, z);
          for (let q = 0; q < 3; q++) {
            const e = reach * AO_R[q];
            occ += AO_W[q] * Math.max(0, Math.min(1, (e - sc.d(x + n.x * e, y + n.y * e, z + n.z * e, q > 1 ? far : l)) / e));
          }
        }
        const open = Math.max(0, 1 - occ);
        sc.color(x, y, z, base, col, l);
        o.paint?.(col, x, y, z, n, open);
        const sh = 1 - aoK * (1 - open);
        if (W) {
          const w = o.weights!(x, y, z).sort((p, q) => q[1] - p[1]).slice(0, 4);
          const sum = w.reduce((q, e) => q + e[1], 0) || 1;
          for (let c = 0; c < 4; c++) W.push(w[c]?.[0] ?? 0, (w[c]?.[1] ?? 0) / sum);
        }
        work++;
        // Впадины не просто темнее, а теплее: сквозь кожу просвечивает
        C.push(col.r * sh, col.g * sh * (0.95 + 0.05 * open), col.b * sh * (0.92 + 0.08 * open));
      }
    }
  };
  // Пустые кубики пропускаем целиком: поверхность проходит только через отмеченные
  for (const q0 of near.keys()) {
    surface(q0);
    if (work > 90) {
      work = 0;
      yield;
    }
  }
  yield;
  // Грани: у каждого ребра сетки, пересекающего поверхность, — четырёхугольник из соседних вершин
  const T: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // Делим по короткой диагонали
    const q = (i: number, j: number) => (P[i * 3] - P[j * 3]) ** 2 + (P[i * 3 + 1] - P[j * 3 + 1]) ** 2 + (P[i * 3 + 2] - P[j * 3 + 2]) ** 2;
    const tri = q(a, c) <= q(b, d) ? [a, b, c, a, c, d] : [b, c, d, b, d, a];
    if (flip) for (let i = 0; i < 6; i += 3) T.push(tri[i], tri[i + 2], tri[i + 1]);
    else T.push(...tri);
  };
  for (const q0 of near.keys()) {
    const c0 = Math.floor(q0 / (bx * by)), b0 = Math.floor(q0 / bx) % by, a0 = q0 % bx;
    const iE = Math.min(nx - 1, (a0 + 1) * B), jE = Math.min(ny - 1, (b0 + 1) * B), kE = Math.min(nz - 1, (c0 + 1) * B);
    for (let k = Math.max(1, c0 * B); k < kE; k++) for (let j = Math.max(1, b0 * B); j < jE; j++)
      for (let i = Math.max(1, a0 * B); i < iE; i++) {
        const I = i + sy1 * j + sz1 * k;
        const f = F[I] < 0;
        if (f !== F[I + 1] < 0) quad(vid[I - sy1 - sz1], vid[I - sz1], vid[I], vid[I - sy1], !f);
        if (f !== F[I + sy1] < 0) quad(vid[I - 1 - sz1], vid[I - 1], vid[I], vid[I - sz1], !f);
        if (f !== F[I + sz1] < 0) quad(vid[I - 1 - sy1], vid[I - sy1], vid[I], vid[I - 1], !f);
      }
  }
  yield;
  return finish(P, N, C, T, o.uv ?? 3, W);
}

/** Развёртка по трём плоскостям: каждая грань берёт фактуру с той стороны, куда смотрит; швы в мелкой коже не видны. */
function finish(P: number[], N: number[], C: number[], T: number[], uv: number, W: number[] | null): THREE.BufferGeometry {
  const si: number[] = [], sw: number[] = [];
  const pos: number[] = [], nor: number[] = [], col: number[] = [], tex: number[] = [], idx: number[] = [];
  const map = new Map<number, number>();
  for (let t = 0; t < T.length; t += 3) {
    let ax = 0, ay = 0, az = 0;
    for (let c = 0; c < 3; c++) {
      ax += Math.abs(N[T[t + c] * 3]);
      ay += Math.abs(N[T[t + c] * 3 + 1]);
      az += Math.abs(N[T[t + c] * 3 + 2]);
    }
    const axis = ay > ax && ay > az ? 1 : ax > az ? 0 : 2;
    for (let c = 0; c < 3; c++) {
      const v = T[t + c];
      const key = v * 3 + axis;
      let id = map.get(key);
      if (id === undefined) {
        id = pos.length / 3;
        map.set(key, id);
        const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
        pos.push(x, y, z);
        nor.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
        col.push(C[v * 3], C[v * 3 + 1], C[v * 3 + 2]);
        if (W) for (let q = 0; q < 4; q++) {
          si.push(W[v * 8 + q * 2]);
          sw.push(W[v * 8 + q * 2 + 1]);
        }
        if (axis === 0) tex.push(z * uv, y * uv);
        else if (axis === 1) tex.push(x * uv, z * uv);
        else tex.push(x * uv, y * uv);
      }
      idx.push(id);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (W) {
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  }
  g.setIndex(idx);
  g.userData.tinted = true;
  return g;
}

/** Кость для весов: ломаная и толщина мяса вокруг неё. */
export interface BoneLine {
  p: V3[];
  r: number;
}
/** Веса по близости к костям: чем ближе (в долях толщины), тем сильнее тянет; `sharp` — насколько узок переход в суставе. */
export function boneWeights(bones: BoneLine[], sharp = 7): (x: number, y: number, z: number) => [number, number][] {
  const segs = bones.map((b) => b.p.slice(1).map((c, j) => {
    const a = b.p[j], d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    return [a[0], a[1], a[2], d[0], d[1], d[2], d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1];
  }));
  return (x, y, z) =>
    bones.map((b, i) => {
      let best = 1e9;
      for (const q of segs[i]) {
        const px = x - q[0], py = y - q[1], pz = z - q[2];
        const t = Math.max(0, Math.min(1, (px * q[3] + py * q[4] + pz * q[5]) / q[6]));
        const ex = px - q[3] * t, ey = py - q[4] * t, ez = pz - q[5] * t;
        best = Math.min(best, ex * ex + ey * ey + ez * ez);
      }
      return [i, Math.pow(Math.max(0.02, Math.sqrt(best) / b.r), -sharp)] as [number, number];
    });
}
/** Глина для обеих половин тела: всё, что справа (x > 0), повторяется слева. */
export const both = (list: Clay[]): Clay[] => list.flatMap((c) => (Math.abs(c.a[0]) < 1e-6 && (!c.b || Math.abs(c.b[0]) < 1e-6) ? [c] : [c, { ...c, a: [-c.a[0], c.a[1], c.a[2]] as V3, b: c.b && ([-c.b[0], c.b[1], c.b[2]] as V3), rot: c.rot && ([c.rot[0], -c.rot[1], -c.rot[2]] as V3) }]));

// ------------------------------------------------------------------ шум для рельефа и пятен

const h3 = (x: number, y: number, z: number) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
/** Гладкий объёмный шум, −1..1. Развёрнут вручную: лепка зовёт его сотни тысяч раз. */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = h3(xi, yi, zi), b = h3(xi, yi + 1, zi), c = h3(xi, yi, zi + 1), d = h3(xi, yi + 1, zi + 1);
  const a1 = a + (h3(xi + 1, yi, zi) - a) * u, b1 = b + (h3(xi + 1, yi + 1, zi) - b) * u;
  const c1 = c + (h3(xi + 1, yi, zi + 1) - c) * u, d1 = d + (h3(xi + 1, yi + 1, zi + 1) - d) * u;
  const e = a1 + (b1 - a1) * v, f = c1 + (d1 - c1) * v;
  return (e + (f - e) * w) * 2 - 1;
}
export const fbm3 = (x: number, y: number, z: number) => noise3(x, y, z) * 0.6 + noise3(x * 2.1 + 5.2, y * 2.1, z * 2.1) * 0.3 + noise3(x * 4.3, y * 4.3 + 1.7, z * 4.3) * 0.1;
/** Бугры-бородавки: редкие полусферы в ячейках размера 1; 0..1. */
export function warts(x: number, y: number, z: number, chance = 0.35): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let m = 0;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (let c = -1; c <= 1; c++) {
        const X = xi + a, Y = yi + b, Z = zi + c;
        if (h3(X, Y, Z) > chance) continue;
        const r = 0.18 + 0.3 * h3(X + 31, Y, Z);
        const d = Math.hypot(X + 0.2 + 0.6 * h3(X, Y + 17, Z) - x, Y + 0.2 + 0.6 * h3(X, Y, Z + 13) - y, Z + 0.2 + 0.6 * h3(X + 7, Y + 3, Z) - z) / r;
        if (d < 1) m = Math.max(m, (1 - d * d) * (r / 0.48));
      }
  return m;
}

// ------------------------------------------------------------------ рога, клыки, когти, глаза

/** Рог, клык, коготь: сужается по кривой, у основания темнее, поперёк — годовые кольца; кончик светлый (или тёмный). */
export function horn(key: string, pts: V3[], r0: number, r1: number, o: { rings?: number; ridge?: number; base?: number; tip?: number; flat?: number; twist?: number; seg?: number; round?: number } = {}): THREE.BufferGeometry {
  const K = `${DETAIL.level}|horn|${key}`;
  let g = cache.get(K);
  if (g) return g;
  const { rings = 0, ridge = 0.08, base = 0x5a4a38, tip = 0xe8dcc0, flat = 1, twist = 0 } = o;
  const N = Math.max(4, Math.round((o.seg ?? 22) / [1, 2.4, 1.3, 1][DETAIL.level])), M = Math.max(4, Math.round((o.round ?? 12) / [1, 2, 1.33, 1][DETAIL.level]));
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const fr = curve.computeFrenetFrames(N, false);
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const A = natural(new THREE.Color(base)), Z = natural(new THREE.Color(tip)), c = new THREE.Color(), P = new THREE.Vector3();
  const L = curve.getLength();
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    curve.getPointAt(t, P);
    const ring = rings ? Math.abs(Math.sin(t * rings * Math.PI)) : 1;
    const r = Math.max(0.0008, THREE.MathUtils.lerp(r0, r1, Math.pow(t, 1.15)) * (t > 0.93 ? Math.sqrt(Math.max(0, 1 - ((t - 0.93) / 0.07) ** 2)) : 1) * (1 - ridge * (1 - ring) * (1 - t * 0.8)));
    c.copy(A).lerp(Z, THREE.MathUtils.smoothstep(t, 0.05, 0.75)).multiplyScalar(0.72 + 0.28 * ring);
    for (let j = 0; j <= M; j++) {
      const a = (j / M) * Math.PI * 2 + twist * t;
      const cx = Math.cos(a) * r, cy = Math.sin(a) * r * flat;
      const n = fr.normals[i], b = fr.binormals[i];
      pos.push(P.x + n.x * cx + b.x * cy, P.y + n.y * cx + b.y * cy, P.z + n.z * cx + b.z * cy);
      uv.push((j / M) * 1.5, t * L * 3);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + M + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.tinted = true;
  cache.set(K, g);
  return g;
}

/** Скол камня: пространство разбито на ячейки, в каждой — своя наклонная грань; f — сколько ячеек на единицу длины. Примерно −1…1. */
export function chips(x: number, y: number, z: number, f: number): number {
  x *= f;
  y *= f;
  z *= f;
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let best = 9, out = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const X = xi + i, Y = yi + j, Z = zi + k;
    const dx = X + h3(X, Y, Z) - x, dy = Y + h3(X + 57, Y, Z) - y, dz = Z + h3(X, Y + 57, Z) - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < best) {
      best = d;
      out = (h3(X, Y, Z + 57) - 0.5) * 0.8 + dx * (h3(X + 91, Y, Z) - 0.5) * 1.6 + dy * (h3(X, Y + 91, Z) - 0.5) * 1.6 + dz * (h3(X, Y, Z + 91) - 0.5) * 1.6;
    }
  }
  return out;
}

/** Глаз зверя: влажный шар с радужкой в прожилках; slit — вертикальный зрачок; glow > 1 — радужка тлеет. Смотрит вдоль +z. */
export function beastEye(r: number, iris: number, iris2: number, o: { slit?: boolean; glow?: number; white?: number; pupil?: number } = {}): THREE.BufferGeometry {
  const { slit = true, glow = 1, white = 0xcfb890, pupil = 0.34 } = o;
  const K = `${DETAIL.level}|eye|${r}|${iris}|${iris2}|${slit}|${glow}|${white}|${pupil}`;
  let g = cache.get(K);
  if (g) return g;
  const n = [0, 10, 20, 28][DETAIL.level];
  g = new THREE.SphereGeometry(r, n, Math.round(n * 0.9)).rotateX(Math.PI / 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const A = new THREE.Color(iris), B = new THREE.Color(iris2), W = natural(new THREE.Color(white)), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r;
    const q = Math.acos(Math.max(-1, Math.min(1, z)));
    const a = Math.atan2(y, x);
    const I = 0.78;
    if (q < I) {
      const t = q / I;
      c.copy(B).lerp(A, THREE.MathUtils.smoothstep(t, 0.25, 0.85)).multiplyScalar((0.8 + 0.3 * Math.abs(Math.sin(a * 11 + Math.sin(a * 5) * 2))) * glow);
      if (t > 0.86) c.multiplyScalar(0.3);
      if (!slit && Math.hypot(x, y) < pupil * 0.75) c.setRGB(0.012, 0.01, 0.01);
    } else c.copy(W).multiplyScalar(1 - 0.55 * THREE.MathUtils.smoothstep(q, I, 1.5));
    // Тень от верхнего века
    c.multiplyScalar(1 - 0.35 * THREE.MathUtils.smoothstep(y, 0.15, 0.75));
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (slit) {
    // Щель зрачка — отдельный лепесток на поверхности глаза: край ровный при любой сетке шара
    const H = pupil * 1.7, W1 = pupil * 0.4, m = n;
    const P: number[] = [], U: number[] = [], D: number[] = [], I: number[] = [];
    for (let i = 0; i <= m; i++) {
      const y = -H + (2 * H * i) / m, w = W1 * (1 - (y / H) ** 2);
      for (const sx of [-1, 1]) {
        const x = sx * w;
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        P.push(x * r * 1.012, y * r * 1.012, z * r * 1.012 + 0.0015);
        U.push(0, 0);
        D.push(0.01, 0.008, 0.008);
      }
      if (i < m) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    s.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((v) => v / r), 3));
    s.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    s.setAttribute('color', new THREE.Float32BufferAttribute(D, 3));
    s.setIndex(I);
    g = mergeGeometries([g, s])!;
  }
  g.userData.tinted = true;
  cache.set(K, g);
  return g;
}
