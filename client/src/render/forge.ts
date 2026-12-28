import * as THREE from 'three';
import { smoothNormals } from './anatomy';
import { DETAIL, seg } from './detail';

/**
 * «Кузница»: заготовки для детализированного оружия и доспехов — клинки и
 * лезвия из выдавленных профилей с фаской (заточенная кромка ловит свет),
 * сужающиеся трубки по кривой (луки, когти, рога, обмотки), токарные профили.
 * Геометрии кэшируются: одинаковые детали у разных героев не дублируются.
 */

const cache = new Map<string, THREE.BufferGeometry>();
export function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  key = `${DETAIL.level}|${key}`;
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
}

export type Pt = [number, number];

/**
 * Плоская деталь по контуру (в плоскости XY) толщиной thick с фаской bevel по краю —
 * лезвия, гарды, накладки. Центр по толщине — z = 0.
 */
export function plate(key: string, pts: Pt[], thick: number, bevel: number, holes: Pt[][] = []): THREE.BufferGeometry {
  return cached(`plate|${key}|${thick}|${bevel}`, () => {
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    const depth = Math.max(0.002, thick - bevel * 2);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
    g.translate(0, 0, -depth / 2);
    g.computeVertexNormals();
    return g;
  });
}

/**
 * Клинок: от основания (y = 0) до острия (y = len). width — ширина у основания,
 * taper — доля ширины у острия перед сходом, leaf — «листовидное» расширение,
 * curve — изгиб обуха (сабля), tip — длина острия.
 * Фаска шире толщины — получается ромбическое сечение с острыми кромками.
 */
export function blade(len: number, width: number, thick: number, o: { taper?: number; leaf?: number; curve?: number; tip?: number } = {}): THREE.BufferGeometry {
  const taper = o.taper ?? 0.75;
  const leaf = o.leaf ?? 0;
  const curve = o.curve ?? 0;
  const tip = o.tip ?? width * 1.4;
  const n = 10;
  const right: Pt[] = [];
  const left: Pt[] = [];
  const body = len - tip;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = t * body;
    const hw = (width / 2) * (1 - (1 - taper) * t) * (1 + leaf * Math.sin(t * Math.PI));
    const cx = curve * Math.pow(y / len, 2);
    right.push([cx + hw, y]);
    left.push([cx - hw, y]);
  }
  const tipX = curve;
  const pts: Pt[] = [...right, [tipX + (right[n][0] - tipX) * 0.4, body + tip * 0.55], [tipX, len], [tipX + (left[n][0] - tipX) * 0.4, body + tip * 0.55], ...left.reverse()];
  // Чуть сдвигаем острие к обуху у изогнутых клинков
  return plate(`blade|${len}|${width}|${taper}|${leaf}|${curve}|${tip}`, pts, thick, Math.min(thick * 0.45, width * 0.18));
}

/** Сужающаяся трубка по гладкой кривой: луки, когти, рога, ветви, шнуры. */
export function tube(key: string, points: [number, number, number][], r0: number, r1: number, radial = 8, segs = 24, flat = 1): THREE.BufferGeometry {
  radial = radial < 5 ? radial : seg(radial);
  segs = seg(segs);
  return cached(`tube|${key}|${r0}|${r1}|${radial}|${segs}|${flat}`, () => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const frames = curve.computeFrenetFrames(segs, false);
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const c = curve.getPointAt(t);
      const r = r0 + (r1 - r0) * t;
      const N = frames.normals[i];
      const B = frames.binormals[i];
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const cx = Math.cos(a) * r;
        const cy = Math.sin(a) * r * flat;
        pos.push(c.x + N.x * cx + B.x * cy, c.y + N.y * cx + B.y * cy, c.z + N.z * cx + B.z * cy);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Спиральная обмотка вокруг оси y: рукояти, древки. */
export function wrap(r: number, y0: number, y1: number, turns: number, thick = 0.011): THREE.BufferGeometry {
  return cached(`wrap|${r}|${y0}|${y1}|${turns}|${thick}`, () => {
    const pts: [number, number, number][] = [];
    const n = Math.max(8, Math.round(turns * 10));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = t * turns * Math.PI * 2;
      pts.push([Math.cos(a) * r, y0 + (y1 - y0) * t, Math.sin(a) * r]);
    }
    return tube(`wrapc|${r}|${y0}|${y1}|${turns}`, pts, thick, thick, 5, n * 2);
  });
}

/** Тело вращения по профилю [радиус, высота]. */
export function lathe(key: string, prof: Pt[], n = 16, phiStart = 0, phiLen = Math.PI * 2): THREE.BufferGeometry {
  const sg = seg(n);
  return cached(`lathe|${key}|${sg}|${phiStart.toFixed(3)}|${phiLen.toFixed(3)}`, () => {
    // Профиль сверху вниз дал бы грани, смотрящие внутрь (снаружи невидимы) — разворачиваем
    const pts = prof.length > 1 && prof[0][1] > prof[prof.length - 1][1] ? [...prof].reverse() : prof;
    const g = new THREE.LatheGeometry(
      pts.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)),
      sg,
      phiStart,
      phiLen,
    );
    smoothNormals(g);
    return g;
  });
}

/** Скруглённый брусок (блок молота, накладки) с фаской. */
export function block(w: number, h: number, d: number, bevel: number): THREE.BufferGeometry {
  const hw = w / 2 - bevel;
  const hh = h / 2 - bevel;
  return plate(`block|${w}|${h}`, [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], d, bevel);
}

/** Собирает полосы граней: у каждой полосы свои вершины — рёбра между полосами острые, вдоль полосы — гладко. */
class Strips {
  pos: number[] = [];
  col: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  /** rows — ряды одинаковой длины [x, y, z, r, g, b]; flip — вывернуть обход. */
  add(rows: number[][][], flip = false) {
    const base = this.pos.length / 3;
    const n = rows[0].length;
    const p: number[] = [];
    for (const row of rows) for (const v of row) {
      p.push(v[0], v[1], v[2]);
      this.col.push(v[3], v[4], v[5]);
      this.uv.push(v[0] * 1.9, v[1] * 1.9);
    }
    const ix: number[] = [];
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < n - 1; j++) {
        const a = i * n + j;
        const b = a + n;
        if (flip) ix.push(a, b, a + 1, a + 1, b, b + 1);
        else ix.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    this.pos.push(...p);
    this.nor.push(...(g.attributes.normal.array as Float32Array));
    for (const i of ix) this.idx.push(base + i);
  }
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

export interface BladeSpec {
  /** Осевая линия клинка: u от 0 (гарда) до 1 (остриё). */
  c: (u: number) => Pt;
  /** Полуширины влево и вправо от оси (вправо — по часовой от направления к острию). */
  wl: (u: number) => number;
  wr: (u: number) => number;
  /** Полная толщина. */
  th: number;
  /** Дол: [начало, конец, ширина]. */
  fuller?: [number, number, number];
  /** Левая сторона — тупой обух (сабля, тесак). */
  back?: boolean;
  /** Правая сторона тоже тупая (внутренняя сторона серпа и т. п.). */
  blunt?: boolean;
  /** Доля ширины до начала спуска. */
  bevel?: number;
  segs?: number;
  /** Множитель цвета дола (позолота, чернь). */
  tint?: [number, number, number];
  /** Замкнутый контур (кольцо чакрама). */
  closed?: boolean;
}

/**
 * Кованый клинок с настоящим сечением: дол → полотно → спуск → острая кромка. Цвет вершин: дол тёмный, кромка
 * светится полировкой, у гарды сталь темнее. Рёбра острые, вдоль клинка — гладко.
 */
export function forged(key: string, o: BladeSpec): THREE.BufferGeometry {
  const N = seg(o.segs ?? 22);
  return cached(`forged|${key}|${N}`, () => {
    const st = new Strips();
    const bv = o.bevel ?? 0.6;
    const T = o.tint ?? [0.45, 0.47, 0.52];
    const w0 = Math.max(o.wl(0.3) + o.wr(0.3), 1e-4);
    type Row = { L: number[]; Lb: number[]; Ll: number[]; M: number[]; Rl: number[]; Rb: number[]; R: number[]; Lb2: number[]; Rb2: number[] };
    const rows: Row[] = [];
    for (let i = 0; i <= N; i++) {
      const u = o.closed ? i / N : 1 - Math.pow(1 - i / N, 1.45);
      const e = 1e-3;
      const c = o.c(u);
      const a = o.c(Math.max(0, u - e));
      const b = o.c(Math.min(1, u + e));
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = (b[1] - a[1]) / l;
      const ny = -(b[0] - a[0]) / l;
      const wl = o.wl(u);
      const wr = o.wr(u);
      const thin = o.closed ? 1 : Math.min(1, ((wl + wr) / w0) * 1.9);
      const h = (o.th / 2) * thin;
      let f = 0;
      if (o.fuller) {
        const [f0, f1] = o.fuller;
        f = Math.min(1, Math.max(0, (u - f0) / 0.04)) * Math.min(1, Math.max(0, (f1 - u) / 0.1));
      }
      const fw = o.fuller ? Math.min(o.fuller[2] / 2, 0.34 * Math.min(wl, wr)) * Math.max(0.05, f) : 0.001;
      const k = o.closed ? 1 : 0.86 + 0.18 * u;
      const P = (d: number, z: number, r: number, g = r, bl = r) => [c[0] + nx * d, c[1] + ny * d, z, r * k, g * k, bl * k];
      const q = f;
      const lbk = o.back ? 0.9 : bv;
      const rbk = o.blunt ? 0.9 : bv;
      rows.push({
        L: P(-wl, o.back ? h * 0.5 : 0, o.back ? 0.66 : 1.32),
        Lb: P(-wl * lbk, h * (o.back ? 0.95 : 0.8), 0.92),
        Lb2: P(-wl * lbk, h * (o.back ? 0.95 : 0.8), 0.8),
        Ll: P(-fw, h, 0.78),
        M: P(0, h * (1 - 0.62 * q), 0.86 + (T[0] - 0.86) * q, 0.86 + (T[1] - 0.86) * q, 0.86 + (T[2] - 0.86) * q),
        Rl: P(fw, h, 0.78),
        Rb: P(wr * rbk, h * (o.blunt ? 0.95 : 0.8), 0.92),
        Rb2: P(wr * rbk, h * (o.blunt ? 0.95 : 0.8), 0.8),
        R: P(wr, o.blunt ? h * 0.5 : 0, o.blunt ? 0.66 : 1.32),
      });
    }
    const pairs: [keyof Row, keyof Row][] = [['L', 'Lb'], ['Lb2', 'Ll'], ['Ll', 'M'], ['M', 'Rl'], ['Rl', 'Rb2'], ['Rb', 'R']];
    for (const s of [1, -1]) for (const [a, b] of pairs) st.add(rows.map((r) => [r[a], r[b]].map((v) => [v[0], v[1], v[2] * s, v[3], v[4], v[5]])), s < 0);
    // Обух: торцевая полоса между сторонами
    for (const [on, k, flip] of [[o.back, 'L', true], [o.blunt, 'R', false]] as const)
      if (on) st.add(rows.map((r) => [1, -1].map((s) => [r[k][0], r[k][1], r[k][2] * s, 0.6, 0.6, 0.62])), flip);
    if (!o.closed) {
      // Торец у гарды
      const r = rows[0];
      const line = (s: number) => [r.L, r.Lb, r.Ll, r.M, r.Rl, r.Rb, r.R].map((v) => [v[0], v[1], v[2] * s, 0.5, 0.5, 0.5]);
      st.add([line(1), line(-1)], false);
    }
    return st.geo();
  });
}

/** Точёное ложе: сечения-скруглённые прямоугольники вдоль оси y. [y, центр z, ширина x, высота z]. */
export function loft(key: string, secs: [number, number, number, number][], n = 16, e = 2.8): THREE.BufferGeometry {
  const sg = seg(n);
  const M = seg(26);
  return cached(`loft|${key}|${sg}|${M}`, () => {
    const cv = new THREE.CatmullRomCurve3(secs.map(([, z, w, h]) => new THREE.Vector3(z, w, h)), false, 'centripetal');
    const cy = new THREE.CatmullRomCurve3(secs.map(([y], i) => new THREE.Vector3(i, y, 0)), false, 'centripetal');
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const v = new THREE.Vector3();
    for (let i = 0; i <= M; i++) {
      const u = i / M;
      const y = cy.getPoint(u, v).y;
      cv.getPoint(u, v);
      for (let j = 0; j <= sg; j++) {
        const a = (j / sg) * Math.PI * 2;
        const [c, s0] = [Math.cos(a), Math.sin(a)];
        pos.push((v.y / 2) * Math.sign(c) * Math.pow(Math.abs(c), 2 / e), y, v.x + (v.z / 2) * Math.sign(s0) * Math.pow(Math.abs(s0), 2 / e));
        uv.push((j / sg) * 0.5, y * 1.4);
      }
    }
    const w = sg + 1;
    for (let i = 0; i < M; i++) for (let j = 0; j < sg; j++) { const a = i * w + j; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
    // Торцы
    for (const [row, flip] of [[0, false], [M, true]] as const) {
      const c0 = pos.length / 3;
      pos.push(0, pos[row * w * 3 + 1], 0);
      let zc = 0;
      for (let j = 0; j < sg; j++) zc += pos[(row * w + j) * 3 + 2] / sg;
      pos[c0 * 3 + 2] = zc;
      uv.push(0.25, 0.5);
      for (let j = 0; j < sg; j++) { const a = row * w + j; if (flip) idx.push(c0, a + 1, a); else idx.push(c0, a, a + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Светящаяся нить по кромке клинка (раскалённая сталь, синее пламя): обе кромки или одна — один меш. */
export function edgeWire(key: string, o: BladeSpec, sides: 'L' | 'R' | 'LR', r = 0.006, u0 = 0.04, u1 = 1): THREE.BufferGeometry {
  const N = seg(20);
  return cached(`edgewire|${key}|${sides}|${r}|${u0}|${u1}|${N}`, () => {
    const st = new Strips();
    for (const sd of sides === 'LR' ? [-1, 1] : [sides === 'L' ? -1 : 1]) {
      const rows: number[][][] = [];
      for (let i = 0; i <= N; i++) {
        const u = u0 + ((u1 - u0) * i) / N;
        const c = o.c(u);
        const a = o.c(Math.max(0, u - 1e-3));
        const b = o.c(Math.min(1, u + 1e-3));
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const [nx, ny] = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
        const d = sd < 0 ? -o.wl(u) : o.wr(u);
        const q = r * (0.35 + 0.65 * Math.sin(Math.min(1, (1 - (u - u0) / (u1 - u0)) * 3 + 0.05) * Math.PI * 0.5));
        rows.push([[1.4, 0], [0, 1], [-2.2, 0], [0, -1], [1.4, 0]].map(([k, z]) => [c[0] + nx * (d + k * q * sd), c[1] + ny * (d + k * q * sd), z * q, 1, 1, 1]));
      }
      st.add(rows, sd < 0);
    }
    return st.geo();
  });
}

/**
 * Голова топора: от проушины (u = 0) расходится к дуге лезвия (u = 1). y0/y1 — нижний и верхний контур,
 * x(v) — дуга лезвия (v от −1 внизу до 1 наверху), t0 — толщина у проушины.
 */
export function axeHead(key: string, x0: number, x: (v: number) => number, y0: (u: number) => number, y1: (u: number) => number, t0: number): THREE.BufferGeometry {
  const M = seg(12);
  const U = seg(9);
  return cached(`axehead|${key}|${M}`, () => {
    const st = new Strips();
    const B = 0.8;
    const at = (u: number, v: number, s: number, c: number, rim = 0) => {
      const X = x0 + (x(v) - x0) * u;
      const m = (y0(u) + y1(u)) / 2;
      const Y = m + ((y1(u) - y0(u)) / 2) * v * (1 - rim * 0.0);
      const th = u <= B ? t0 * (1 - 0.62 * (u / B)) : t0 * 0.38 * (1 - (u - B) / (1 - B));
      return [X, Y, (th / 2) * s, c, c, c * 1.02];
    };
    const vs = Array.from({ length: M + 1 }, (_, j) => -1 + (2 * j) / M);
    for (const s of [1, -1]) {
      const body: number[][][] = [];
      for (let i = 0; i <= U; i++) body.push(vs.map((v) => at((i / U) * B, v, s, 0.6 + 0.26 * (i / U))));
      st.add(body, s > 0);
      const bev: number[][][] = [];
      for (let i = 0; i <= 2; i++) bev.push(vs.map((v) => at(B + (i / 2) * (1 - B), v, s, 0.98 + 0.36 * (i / 2))));
      st.add(bev, s > 0);
    }
    // Торцы сверху, снизу и у проушины
    const us = Array.from({ length: U + 3 }, (_, i) => Math.min(1, (i / (U + 2))));
    for (const v of [1, -1]) st.add(us.map((u) => [at(u, v, 1, 0.75), at(u, v, -1, 0.75)]), v < 0);
    return st.geo();
  });
}

/** Знаки старшей рунической азбуки: каждая черта — отрезок в клетке 1×2. */
const RUNES: [number, number, number, number][][] = [
  [[-0.3, -1, -0.3, 1], [-0.3, 1, 0.45, 0.5], [-0.3, 0.45, 0.45, -0.05]],
  [[-0.3, -1, -0.3, 1], [-0.3, 0.9, 0.4, 0.45], [0.4, 0.45, -0.3, 0], [-0.3, 0, 0.45, -1]],
  [[0, -1, 0, 1], [-0.45, 0.35, 0, 1], [0.45, 0.35, 0, 1]],
  [[-0.4, -1, 0.4, 1], [-0.4, 1, 0.4, -1]],
  [[0, -1, 0, 1], [-0.42, -0.3, 0.42, 0.3]],
  [[-0.35, -1, -0.35, 1], [0.35, -1, 0.35, 1], [-0.35, 0.4, 0.35, -0.4]],
  [[0, 1, 0.42, 0.45], [0.42, 0.45, 0, -0.1], [0, -0.1, -0.42, 0.45], [-0.42, 0.45, 0, 1], [0, -0.1, -0.45, -1], [0, -0.1, 0.45, -1]],
  [[-0.35, 1, 0.3, 0.33], [0.3, 0.33, -0.3, -0.33], [-0.3, -0.33, 0.35, -1]],
];
/** Строка рун вдоль оси y с обеих сторон плоскости z = ±z: один меш на весь клинок. x — смещение оси (сабля). */
export function runeLine(key: string, n: number, y0: number, y1: number, size: number, z: number | ((y: number) => number), x: (y: number) => number = () => 0, first = 0): THREE.BufferGeometry {
  return cached(`runes|${key}|${first}|${n}|${y0}|${y1}|${size}`, () => {
    const pos: number[] = [];
    const nor: number[] = [];
    const w = size * 0.19;
    for (let i = 0; i < n; i++) {
      const cy = y0 + ((y1 - y0) * (i + 0.5)) / n;
      const zz = typeof z === 'number' ? z : z(cy);
      const cx = x(cy);
      for (const [ax, ay, bx, by] of RUNES[(i * 3 + n + first) % RUNES.length])
        for (const s of [1, -1]) {
          const [x1, y1b, x2, y2] = [cx + ax * size * s, cy + ay * size, cx + bx * size * s, cy + by * size];
          const l = Math.hypot(x2 - x1, y2 - y1b);
          const [px, py] = [(-(y2 - y1b) / l) * w, ((x2 - x1) / l) * w];
          const q = [[x1 - px, y1b - py], [x2 - px, y2 - py], [x2 + px, y2 + py], [x1 + px, y1b + py]];
          for (const j of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
            pos.push(q[j][0], q[j][1], zz * s);
            nor.push(0, 0, s);
          }
        }
    }
    // Обход по часовой у части черт — рисуем обе стороны одинаково: правим по знаку площади
    for (let i = 0; i < pos.length; i += 9) {
      const area = (pos[i + 3] - pos[i]) * (pos[i + 7] - pos[i + 1]) - (pos[i + 6] - pos[i]) * (pos[i + 4] - pos[i + 1]);
      if (area * nor[i + 2] < 0) for (let c = 0; c < 3; c++) [pos[i + 3 + c], pos[i + 6 + c]] = [pos[i + 6 + c], pos[i + 3 + c]];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    return g;
  });
}
