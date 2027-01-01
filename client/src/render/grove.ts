/**
 * «Сердце леса»: древо, которое призыватель вытягивает из земли, и его корни.
 *
 * Дерево — три меша (древесина, листва, поляна под кроной) с общим «ростом» в шейдере: у каждой вершины записана точка
 * на оси её ветки и миг, когда эта ветка дорастает (атрибут gv). Пока миг не настал, вершины сжаты в ось и не видны,
 * поэтому ствол сначала тянется вверх и толстеет, из него выходят ветви, на ветвях распускается листва.
 * Корни-плети (`lash`), хватка (`grip`) и взрыв корней (`eruption`) — трубки, которые каждый кадр гнутся по ключевым кадрам.
 */
import * as THREE from 'three';
import { Rng } from '@game/shared';
import type { Effects } from './effects';
import { DETAIL } from './detail';
import { TIME, leafy, natural, toon } from './toon';
import { barkTex, leafCardTex } from './textures';
import { fbm3, noise3, sculpt, sculptAhead, sketching, type Clay, type V3 } from './sculpt';
import { flowerGeo, grassBlades, mushroomGeo } from './plants';

const TAU = Math.PI * 2;
const R = Math.random;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lin = (hex: number) => natural(new THREE.Color(hex));

// ------------------------------------------------------------------ материал, который растёт

export interface Growth {
  /** 0 — ничего нет, 1 — выросло целиком. */
  grow: { value: number };
  /** Дрожь от удара. */
  shake: { value: number };
  /** Где сейчас бежит сок по корням (−1 — не бежит). */
  pulse: { value: number };
  /** Сила свечения жил и сердца. */
  heart: { value: number };
}

function growing<T extends THREE.MeshStandardMaterial>(m: T, u: Growth, key: string): T {
  const prev = m.onBeforeCompile;
  m.userData.noAO = true;
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.uniforms.time = TIME;
    sh.uniforms.uGrow = u.grow;
    sh.uniforms.uShake = u.shake;
    sh.uniforms.uPulse = u.pulse;
    sh.uniforms.uHeart = u.heart;
    sh.vertexShader =
      'attribute vec4 gv;\nattribute vec2 gs;\nuniform float time;\nuniform float uGrow;\nuniform float uShake;\nuniform float uPulse;\nvarying float vSap;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float gk = smoothstep(gv.w, gv.w + 0.2, uGrow * 1.2);
          // Молодая ветка толще, чем станет: налилась соком и подобралась
          gk *= 1.0 + 0.22 * sin(gk * 3.1416);
          float sapD = (gv.w - uPulse) * 9.0;
          float sap = exp(-sapD * sapD);
          transformed = mix(gv.xyz, transformed, gk * (1.0 + 0.2 * sap * step(gs.x, 0.02)));
          float ph = time * 1.5 + gv.x * 0.9 + gv.z * 0.7;
          vec2 wind = vec2(sin(ph) + 0.45 * sin(ph * 2.7 + position.y), cos(ph * 0.83) + 0.4 * sin(ph * 2.3)) * 0.055;
          vec2 jolt = vec2(sin(time * 31.0 + gv.x * 3.0), cos(time * 27.0 + gv.z * 3.0)) * 0.1 * uShake;
          transformed.xz += (wind + jolt) * gs.x;
          transformed.y += sin(ph * 1.7) * 0.02 * gs.x;
          // Знак говорит, где светиться: + сплошь (почки, дупло), − только в бороздах коры
          vSap = gs.y - sap * 0.34 * step(gs.x, 0.02) * step(0.0, 0.001 - gs.y);
        }`,
      );
    sh.fragmentShader =
      'uniform float uHeart;\nvarying float vSap;\n' +
      sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    // Сок светится в глубине борозд, гребни коры остаются тёмными
    float groove = 1.0 - smoothstep(0.03, 0.2, dot(vColor.rgb, vec3(0.3, 0.6, 0.1)));
    totalEmissiveRadiance += vec3(0.42, 1.0, 0.16) * (max(vSap, 0.0) + max(-vSap, 0.0) * groove) * uHeart;
  }`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

// ------------------------------------------------------------------ сборщик форм

/** Ось роста точки, миг дорастания, размах качания, свечение. */
type Life = (x: number, y: number, z: number) => [ax: V3, gt: number, sway: number, sap: number];

class Buf {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  gv: number[] = [];
  gs: number[] = [];
  idx: number[] = [];
  at(p: V3, n: V3, u: number, v: number, c: V3, ax: V3, gt: number, sway: number, sap: number): number {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0] / l, n[1] / l, n[2] / l);
    this.uv.push(u, v);
    this.col.push(c[0], c[1], c[2]);
    this.gv.push(ax[0], ax[1], ax[2], gt);
    this.gs.push(sway, sap);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }
  /** Готовая форма: со своими цветами (если есть), подкрашенная tint. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, life: Life, tint?: THREE.Color, only?: THREE.Color) {
    const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, U = g.attributes.uv, T = g.attributes.tint;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    const base = this.pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(m);
      n.fromBufferAttribute(N, i).applyMatrix3(nm);
      const c: V3 = C ? [C.getX(i), C.getY(i), C.getZ(i)] : [1, 1, 1];
      if (tint) (c[0] *= tint.r), (c[1] *= tint.g), (c[2] *= tint.b);
      if (only && T && T.getX(i) > 0.5) (c[0] *= only.r), (c[1] *= only.g), (c[2] *= only.b);
      const [ax, gt, sway, sap] = life(p.x, p.y, p.z);
      this.at([p.x, p.y, p.z], [n.x, n.y, n.z], U ? U.getX(i) : 0, U ? U.getY(i) : 0, c, ax, gt, sway, sap);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.pos, 3));
    g.setAttribute('normal', f(this.nor, 3));
    g.setAttribute('uv', f(this.uv, 2));
    g.setAttribute('color', f(this.col, 3));
    g.setAttribute('gv', f(this.gv, 4));
    g.setAttribute('gs', f(this.gs, 2));
    g.setIndex(this.idx);
    // Ветки шире, чем сжатая форма, — охват считаем один раз с запасом на качание
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 0.6;
    return g;
  }
}

/** Ветка, корень, лоза: опорные точки, толщина и отрезок роста. */
interface Limb {
  p: V3[];
  r0: number;
  r1: number;
  t0: number;
  t1: number;
  sway?: number;
}

const curveOf = (p: V3[]) => new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q)), false, 'centripetal');
const mixV = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

const BARK = lin(0x6b4a2e), BARK_HI = lin(0xa27a4e), BARK_LO = lin(0x24160c), MOSS = lin(0x6f9a34), MOSS_LO = lin(0x3d5f1e), LICHEN = lin(0xb9c08a);

/** Узловатая труба с бороздами коры, мохом поверху и налётом жил. */
function bough(b: Buf, L: Limb, seed: number, o: { rings: number; sides: number; moss?: number; sap?: (t: number) => number; ridges?: number; blunt?: boolean }) {
  const c = curveOf(L.p);
  const N = o.rings, M = o.sides;
  const fr = c.computeFrenetFrames(N, false);
  const P = new THREE.Vector3(), len = c.getLength();
  const base = b.pos.length / 3;
  const col = new THREE.Color();
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    c.getPointAt(t, P);
    const knot = 1 + 0.13 * Math.sin(t * len * 5.2 + seed * 3) * Math.sin(t * len * 2.3 + seed);
    const r = (L.r1 + (L.r0 - L.r1) * Math.pow(1 - t, 0.85)) * knot * (o.blunt ? 1 : t > 0.985 ? 0.15 : 1);
    const gt = L.t0 + (L.t1 - L.t0) * t;
    const n = fr.normals[i], q = fr.binormals[i];
    for (let j = 0; j <= M; j++) {
      const a = (j / M) * TAU + t * len * 0.55;
      const rid = Math.pow(Math.abs(Math.sin(a * (o.ridges ?? 2.5) + seed + Math.sin(t * len * 3 + seed) * 0.4)), 0.7);
      const rr = r * (0.86 + 0.22 * rid);
      const nx = n.x * Math.cos(a) + q.x * Math.sin(a), ny = n.y * Math.cos(a) + q.y * Math.sin(a), nz = n.z * Math.cos(a) + q.z * Math.sin(a);
      col.copy(BARK_LO).lerp(BARK, smooth(0.05, 0.6, rid)).lerp(BARK_HI, smooth(0.75, 1, rid) * 0.6);
      const up = smooth(0.35, 0.9, ny * 0.75 + 0.75 * noise3(P.x * 2.6, P.y * 2.6, P.z * 2.6)) * (o.moss ?? 0.8);
      col.lerp(rid > 0.5 ? MOSS : MOSS_LO, up);
      const sway = (L.sway ?? 0) * t;
      b.at([P.x + nx * rr, P.y + ny * rr, P.z + nz * rr], [nx, ny, nz], (j / M) * 1.6, t * len * 0.9, [col.r, col.g, col.b], [P.x, P.y, P.z], gt, sway, -(o.sap?.(t) ?? 0) * (1 - rid) * 1.6);
      if (i < N && j < M) {
        const k = base + i * (M + 1) + j;
        b.tri(k, k + 1, k + M + 1);
        b.tri(k + 1, k + M + 2, k + M + 1);
      }
    }
  }
}

// ------------------------------------------------------------------ план дерева

const TRUNK: V3[] = [[0, -0.3, 0], [0.03, 0.5, 0.02], [0.1, 1.25, 0.0], [0.05, 2.0, -0.04], [-0.05, 2.75, -0.02]];
/** Дупло с сердцем леса: смотрит на игрока. */
const HOLLOW: V3 = [0.08, 1.32, 0.52];
const REACH = 6;

interface Plan {
  limbs: Limb[];
  twigs: Limb[];
  roots: Limb[];
  /** Комки листвы: центр, радиус, миг роста, точка на ветке. */
  clumps: { c: V3; r: number; gt: number; ax: V3 }[];
}

function plan(): Plan {
  const rr = new Rng(4127);
  const limbs: Limb[] = [], twigs: Limb[] = [], roots: Limb[] = [], clumps: Plan['clumps'] = [];
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rr.range(-0.14, 0.14);
    // Спереди крона выше и короче: из-под неё виден ствол с дуплом
    const front = Math.max(0, Math.sin(a));
    const L = (1.8 + (i % 2) * 0.35 + rr.range(-0.1, 0.1)) * (1 - 0.3 * front), H = 3.65 + ((i * 2) % 3) * 0.26 + front * 0.35;
    const ca = Math.cos(a), sa = Math.sin(a);
    const w = 0.24 - (i % 3) * 0.025;
    const mid = L * 0.52, bow = rr.range(-0.22, 0.22);
    const P: V3[] = [
      [ca * 0.12 - 0.04, 2.25, sa * 0.12],
      [ca * 0.42 - 0.03, 2.72, sa * 0.42],
      [ca * mid - sa * bow, 3.0 + (H - 3.65) * 0.4, sa * mid + ca * bow],
      [ca * L * 0.82 - sa * bow * 0.4, H - 0.2, sa * L * 0.82 + ca * bow * 0.4],
      [ca * L, H + 0.22, sa * L],
    ];
    limbs.push({ p: P, r0: w, r1: 0.06, t0: 0.3, t1: 0.62, sway: 0.25 });
    clumps.push({ c: [ca * L * 1.02, H + 0.42, sa * L * 1.02], r: 0.88 + (i % 2) * 0.1, gt: 0.68, ax: P[4] });
    // По два сука с каждой ветви — со своей листвой
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1, b = a + s * rr.range(0.45, 0.7), l = rr.range(0.65, 0.95);
      const o = curveOf(P).getPointAt(k ? 0.72 : 0.52);
      const e: V3 = [o.x + Math.cos(b) * l, o.y + rr.range(0.3, 0.62), o.z + Math.sin(b) * l];
      const m: V3 = [o.x + Math.cos(b) * l * 0.5, o.y + 0.08, o.z + Math.sin(b) * l * 0.5];
      twigs.push({ p: [[o.x, o.y, o.z], m, e], r0: 0.085, r1: 0.022, t0: 0.5, t1: 0.68, sway: 0.4 });
      if (k || i % 2) clumps.push({ c: [e[0], e[1] + 0.12, e[2]], r: rr.range(0.5, 0.64), gt: 0.72, ax: e });
    }
  }
  // Вершина
  const top: V3[] = [[-0.05, 2.5, 0], [0.02, 3.3, -0.1], [-0.12, 4.0, -0.02], [0.04, 4.75, 0.05]];
  limbs.push({ p: top, r0: 0.26, r1: 0.06, t0: 0.32, t1: 0.66, sway: 0.3 });
  clumps.push({ c: [0.04, 4.95, 0.05], r: 1.0, gt: 0.74, ax: top[3] }, { c: [-0.55, 4.5, 0.45], r: 0.62, gt: 0.72, ax: [-0.1, 4.1, 0.02] }, { c: [0.6, 4.4, -0.45], r: 0.66, gt: 0.72, ax: [-0.05, 4.0, 0] });
  for (const [e, k] of [[[-0.55, 4.45, 0.45], 0.62], [[0.6, 4.35, -0.45], 0.55]] as [V3, number][]) twigs.push({ p: [mixV(top[1], top[2], k), mixV(top[2], e, 0.45), e], r0: 0.09, r1: 0.03, t0: 0.54, t1: 0.7, sway: 0.4 });
  // Корни поверху: ползут от ствола, ныряют в землю и выходят снова
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.22 + rr.range(-0.12, 0.12);
    const L = 2.5 + (i % 3) * 0.75 + rr.range(-0.2, 0.2);
    const p: V3[] = [];
    const w1 = rr.range(1.1, 1.7), w2 = rr.range(0, 6);
    for (let k = 0; k <= 8; k++) {
      const t = k / 8, d = 0.42 + t * L;
      const b = a + Math.sin(t * 5 * w1 + w2) * 0.16 * Math.min(1, t * 3);
      const h = k === 0 ? 0.62 : k === 1 ? 0.24 : 0.045 + 0.075 * Math.sin(k * 2.1 + i * 1.7) - (k === 8 ? 0.16 : 0) - (k === 6 && i % 3 === 0 ? 0.1 : 0);
      p.push([Math.cos(b) * d, h, Math.sin(b) * d]);
    }
    roots.push({ p, r0: 0.2 - (i % 3) * 0.022, r1: 0.035, t0: 0.08, t1: 0.72 });
    // Корешок в сторону
    const o = curveOf(p).getPointAt(0.42), s = i % 2 ? 1 : -1, b = a + s * 0.95, l = rr.range(0.6, 0.95);
    roots.push({ p: [[o.x, o.y, o.z], [o.x + Math.cos(b) * l * 0.5, 0.06, o.z + Math.sin(b) * l * 0.5], [o.x + Math.cos(b + s * 0.35) * l, -0.05, o.z + Math.sin(b + s * 0.35) * l]], r0: 0.085, r1: 0.015, t0: 0.38, t1: 0.7 });
  }
  return { limbs, twigs, roots, clumps };
}

// ------------------------------------------------------------------ ствол (лепка)

function trunkClay(pl: Plan): Clay[] {
  const c: Clay[] = [];
  const T = curveOf(TRUNK);
  const P = new THREE.Vector3();
  // Сросшиеся витые пряди вокруг середины
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * TAU + 0.2;
    let last: V3 | null = null, lr = 0;
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      T.getPoint(t, P);
      const a = a0 + t * 1.9;
      const d = 0.34 - 0.1 * Math.sin(t * Math.PI) + Math.pow(1 - t, 5) * 0.3 + Math.max(0, t - 0.82) * 0.5;
      const r = 0.235 - 0.05 * Math.sin(t * Math.PI) + (i % 2) * 0.03;
      const q: V3 = [P.x + Math.cos(a) * d, P.y, P.z + Math.sin(a) * d];
      if (last) c.push({ a: last, b: q, r: lr, r2: r, k: 0.07 });
      last = q;
      lr = r;
    }
  }
  for (let k = 0; k < 4; k++) c.push({ a: TRUNK[k], b: TRUNK[k + 1], r: [0.5, 0.42, 0.36, 0.36][k], r2: [0.42, 0.36, 0.36, 0.3][k], k: 0.06 });
  // Корни-контрфорсы и начала ветвей вырастают из ствола без шва
  for (let i = 0; i < pl.roots.length; i += 2) {
    const L = pl.roots[i], g = curveOf(L.p);
    const [p0, p1, p2] = [0, 0.12, 0.26].map((t) => g.getPointAt(t));
    c.push({ a: [p0.x * 0.75, p0.y + 0.42, p0.z * 0.75], b: [p0.x, p0.y, p0.z], r: 0.13, r2: 0.2, k: 0.16 });
    c.push({ a: [p0.x, p0.y, p0.z], b: [p1.x, p1.y, p1.z], r: 0.21, r2: L.r0 * 1.02, k: 0.13 });
    c.push({ a: [p1.x, p1.y, p1.z], b: [p2.x, p2.y, p2.z], r: L.r0 * 1.02, r2: L.r0 * 0.86, k: 0.08 });
  }
  for (const L of pl.limbs) {
    const g = curveOf(L.p);
    const [p0, p1, p2] = [0, 0.16, 0.3].map((t) => g.getPointAt(t));
    c.push({ a: [p0.x, p0.y, p0.z], b: [p1.x, p1.y, p1.z], r: L.r0 * 1.2, r2: L.r0 * 0.98, k: 0.14 });
    c.push({ a: [p1.x, p1.y, p1.z], b: [p2.x, p2.y, p2.z], r: L.r0 * 0.98, r2: L.r0 * 0.8, k: 0.06 });
  }
  // Дупло: наплыв вокруг и глубокая щель с сердцем внутри
  const [hx, hy, hz] = HOLLOW;
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TAU, b = ((k + 1) / 9) * TAU;
    const on = (q: number): V3 => [hx + Math.sin(q) * 0.225, hy + Math.cos(q) * 0.39, hz - 0.06 - Math.abs(Math.sin(q)) * 0.06];
    c.push({ a: on(a), b: on(b), r: 0.085 + 0.02 * Math.sin(k * 2.7), r2: 0.085 + 0.02 * Math.sin((k + 1) * 2.7), k: 0.07 });
  }
  c.push({ a: [hx, hy, hz + 0.02], s: [0.17, 0.33, 0.36], cut: true, k: 0.03 });
  // Капы и обломанный сук
  for (const [a, y, r] of [[2.3, 0.95, 0.17], [-0.85, 1.95, 0.13], [3.9, 1.7, 0.15], [0.75, 0.72, 0.12]] as const) {
    T.getPoint((y + 0.3) / 3.05, P);
    c.push({ a: [P.x + Math.cos(a) * 0.5, y, P.z + Math.sin(a) * 0.5], s: [r, r * 0.8, r], k: 0.09 });
  }
  T.getPoint(0.62, P);
  c.push({ a: [P.x - 0.38, P.y, P.z + 0.18], b: [P.x - 0.82, P.y + 0.24, P.z + 0.34], r: 0.11, r2: 0.075, k: 0.08 });
  return c;
}

const TILES = () => (DETAIL.level >= 3 ? 1 : DETAIL.level === 2 ? 0.8 : 0.45);

interface GroveGeo {
  key: number;
  wood: THREE.BufferGeometry;
  leaf: THREE.BufferGeometry;
  floor: THREE.BufferGeometry;
  drops: V3[];
}
let cache: GroveGeo | null = null;

/** Формы дерева: собираются один раз, дальше общие для всех призывов. */
export function groveGeo(): GroveGeo {
  if (cache?.key === DETAIL.level) return cache;
  const job = grow();
  let r = job.next();
  while (!r.done) r = job.next();
  return r.value;
}
/** То же порциями между кадрами — до боя (rehearse.ts). */
export function* groveAhead(): Generator<void> {
  if (cache?.key === DETAIL.level) return;
  yield* sculptAhead(() => void trunkGeo(plan()));
  yield* grow();
}

/** Бутон-фонарик на лозе: чашелистики сверху, пять рёбер-лепестков, острый носик книзу. */
function budGeo(): THREE.BufferGeometry {
  const b = new Buf();
  const prof: [number, number][] = [[0.12, 0.35], [0.5, 0.16], [0.82, -0.25], [0.95, -0.75], [0.8, -1.25], [0.45, -1.65], [0.02, -1.95]];
  const n = 15, CUP = lin(0x6f9a34), LO = lin(0xe89ac0), HI = lin(0xfff0c8);
  const c = new THREE.Color();
  prof.forEach(([r, y], j) => {
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU, rib = 0.86 + 0.16 * Math.abs(Math.cos(a * 2.5));
      if (j < 2) c.copy(CUP);
      else c.copy(LO).lerp(HI, smooth(1, 6, j) * 0.8).multiplyScalar(0.7 + 0.35 * Math.abs(Math.cos(a * 2.5)));
      b.at([Math.cos(a) * r * rib, y, Math.sin(a) * r * rib], [Math.cos(a), 0.4 - j * 0.16, Math.sin(a)], 0, 0, [c.r, c.g, c.b], [0, 0, 0], 0, 0, 0);
      if (j && i < n) {
        const q = j * (n + 1) + i;
        b.tri(q, q - n - 1, q - n);
        b.tri(q, q - n, q + 1);
      }
    }
  });
  return b.build();
}

function trunkGeo(pl: Plan): THREE.BufferGeometry {
  const T = curveOf(TRUNK);
  const P = new THREE.Vector3();
  const ridge = (x: number, y: number, z: number) => {
    T.getPoint(clamp01((y + 0.3) / 3.05), P);
    return Math.pow(Math.abs(Math.sin(Math.atan2(z - P.z, x - P.x) * 7 - y * 2.4 + noise3(x * 1.6, y * 1.1, z * 1.6) * 1.6)), 0.65);
  };
  return sculpt('groveTrunk', () => trunkClay(pl), {
    cell: 0.05,
    col: 0x6b4a2e,
    ao: 0.55,
    uv: 0.9,
    floor: -0.28,
    bump: (x, y, z) => (ridge(x, y, z) - 0.6) * 0.06 + noise3(x * 5, y * 3, z * 5) * 0.014,
    paint: (c, x, y, z, n, open) => {
      const rid = ridge(x, y, z);
      c.copy(BARK_LO).lerp(BARK, smooth(0.1, 0.62, rid)).lerp(BARK_HI, smooth(0.72, 1, rid) * 0.7);
      const wet = fbm3(x * 2.4, y * 1.7, z * 2.4);
      const moss = smooth(0.3, 0.8, n.y * 0.8 + wet * 1.1 + smooth(0.8, 0, y) * 0.22);
      c.lerp(rid > 0.45 ? MOSS : MOSS_LO, moss * 0.9);
      if (wet > 0.24 && moss < 0.3) c.lerp(LICHEN, smooth(0.24, 0.4, wet) * 0.55);
      c.multiplyScalar(0.72 + 0.28 * open);
    },
  });
}

function* grow(): Generator<void, GroveGeo> {
  const pl = plan();
  const k = TILES();
  const rr = new Rng(88);
  const T = curveOf(TRUNK);
  const P = new THREE.Vector3(), Q = new THREE.Vector3();
  const wood = new Buf();
  // Ось и миг роста точки лепного ствола: ближайшая из ветвей, корней и самого ствола
  const lines = [
    { c: T, r: 0.62, t0: -0.05, t1: 0.36 },
    ...pl.limbs.map((L) => ({ c: curveOf(L.p), r: L.r0, t0: L.t0, t1: L.t1 })),
    ...pl.roots.filter((_, i) => i % 2 === 0).map((L) => ({ c: curveOf(L.p), r: L.r0, t0: L.t0, t1: L.t1 })),
  ].map((l) => ({ ...l, pts: l.c.getSpacedPoints(24) }));
  const trunkLife: Life = (x, y, z) => {
    let best = 1e9, ax: V3 = [0, 0, 0], gt = 0;
    for (const l of lines) l.pts.forEach((q, i) => {
      const d = Math.hypot(x - q.x, y - q.y, z - q.z) / l.r;
      if (d < best) {
        best = d;
        ax = [q.x, q.y, q.z];
        gt = l.t0 + (l.t1 - l.t0) * (i / 24);
      }
    });
    // Жилы света тянутся от дупла по бороздам и гаснут к корням и ветвям
    const a = Math.atan2(z - ax[2], x - ax[0]);
    const vein = Math.pow(1 - Math.min(1, Math.abs(Math.sin(a * 2.5 + y * 1.5 + noise3(x * 2.2, y * 1.4, z * 2.2) * 1.1)) * 3.4), 2);
    const far = Math.hypot(x - HOLLOW[0], (y - HOLLOW[1]) * 0.62, z - HOLLOW[2] + 0.2);
    const pit = smooth(0.2, 0.05, Math.hypot((x - HOLLOW[0]) / 1.0, (y - HOLLOW[1]) / 2, (z - HOLLOW[2] + 0.22) / 1.6));
    return [ax, gt, 0, pit > 0.3 ? pit * 0.45 : -vein * smooth(1.7, 0.35, far) * 1.3];
  };
  const trunk = trunkGeo(pl);
  yield;
  wood.add(trunk, new THREE.Matrix4(), trunkLife);
  yield;
  const lod = DETAIL.level >= 3 ? 1 : DETAIL.level === 2 ? 0.8 : 0.5;
  const S = (n: number, min = 3) => Math.max(min, Math.round(n * lod));
  pl.limbs.forEach((L, i) => bough(wood, L, i * 1.7 + 1, { rings: S(18), sides: S(11, 5), ridges: 2.5, sap: (t) => 0.55 * smooth(0.75, 0.2, t) }));
  pl.twigs.forEach((L, i) => bough(wood, L, i * 2.3 + 9, { rings: S(8), sides: S(7, 4), ridges: 1.5 }));
  // Тонкие корешки обхватывают сердце в дупле
  {
    const [hx, hy, hz] = HOLLOW;
    const w = 0.21, z = hz + 0.02;
    for (const [i, [a, b, c, r]] of ([[0.3, 0.02, -0.2, 0.03], [-0.08, 0.13, 0.24, 0.024], [0.12, -0.14, -0.31, 0.022]] as const).entries())
      bough(wood, { p: [[hx - w - 0.04, hy + a, z - 0.12], [hx - w * 0.45, hy + (a + b) / 2, z + 0.02], [hx + 0.02, hy + b, z + 0.05], [hx + w * 0.55, hy + (b + c) / 2, z + 0.02], [hx + w + 0.04, hy + c, z - 0.12]], r0: r, r1: r * 0.7, t0: 0.32, t1: 0.44 }, i * 3.1 + 2, { rings: S(12, 6), sides: S(6, 4), ridges: 1.2, moss: 0.2 });
  }
  pl.roots.forEach((L, i) => bough(wood, L, i * 1.3 + 4, { rings: S(i % 2 ? 10 : 30), sides: S(i % 2 ? 6 : 10, 4), ridges: i % 2 ? 1.5 : 2.5, moss: 0.5, sap: (t) => (i % 2 ? 0 : 0.5 * smooth(0.95, 0.1, t)) }));
  yield;
  // Мелкие веточки внутри листвы
  for (const [i, q] of pl.clumps.entries())
    for (let j = 0; j < S(5, 2); j++) {
      const a = j * 2.4 + i, u = rr.range(-0.1, 0.8), e: V3 = [q.c[0] + Math.cos(a) * q.r * 0.85, q.c[1] + u * q.r * 0.5, q.c[2] + Math.sin(a) * q.r * 0.85];
      bough(wood, { p: [q.ax, mixV(q.ax, e, 0.5).map((v, d) => v + (d === 1 ? 0.08 : 0)) as V3, e], r0: 0.035, r1: 0.008, t0: q.gt - 0.06, t1: q.gt + 0.02, sway: 0.7 }, j + i, { rings: 4, sides: 4, ridges: 1, moss: 0.3 });
    }
  // Трутовики лесенкой на стволе
  const shelf = new THREE.SphereGeometry(1, S(12, 7), S(6, 4), 0, TAU, 0, Math.PI / 2);
  const M = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler();
  for (const [i, [a, y, s]] of ([[0.35, 0.95, 0.2], [0.5, 1.22, 0.15], [0.25, 1.46, 0.11], [2.65, 1.5, 0.19], [2.5, 1.78, 0.13], [4.4, 1.1, 0.2]] as const).entries()) {
    T.getPoint((y + 0.3) / 3.05, P);
    const d = 0.5 - 0.06 * Math.sin(((y + 0.3) / 3.05) * Math.PI);
    M.compose(new THREE.Vector3(P.x + Math.cos(a) * d, y, P.z + Math.sin(a) * d), q4.setFromEuler(e3.set(0.12, -a, -0.1)), new THREE.Vector3(s * 1.05, s * 0.42, s * 1.25));
    const at: V3 = [P.x + Math.cos(a) * 0.4, y, P.z + Math.sin(a) * 0.4];
    wood.add(shelf, M, (x, yy) => [at, 0.5 + i * 0.02, 0, 0.1 * smooth(0, s * 0.4, yy - y)], lin([0xd98a3a, 0xe8b060, 0xc87838][i % 3]));
  }
  // Лозы с почками-огоньками: свисают с краёв кроны
  const drops: V3[] = [];
  const outer = pl.clumps.slice().sort((a, b) => Math.hypot(b.c[0], b.c[2]) - Math.hypot(a.c[0], a.c[2])).slice(0, 9);
  const bud = budGeo();
  outer.forEach((q, i) => {
    const n = i % 3 === 0 ? 2 : 1;
    for (let j = 0; j < n; j++) {
      const a = Math.atan2(q.c[2], q.c[0]) + (j ? 0.55 : -0.2) + rr.range(-0.2, 0.2), l = rr.range(0.7, 1.35);
      const o: V3 = [q.c[0] + Math.cos(a) * q.r * 0.6, q.c[1] - q.r * 0.3, q.c[2] + Math.sin(a) * q.r * 0.6];
      const e: V3 = [o[0] + rr.range(-0.12, 0.12), o[1] - l, o[2] + rr.range(-0.12, 0.12)];
      const L: Limb = { p: [q.ax, o, [o[0] + 0.05, o[1] - l * 0.5, o[2]], e], r0: 0.02, r1: 0.009, t0: 0.72, t1: 0.86, sway: 1.5 };
      bough(wood, L, i + j, { rings: S(10, 5), sides: 3, ridges: 1, moss: 1 });
      // Листики вдоль лозы
      const c = curveOf(L.p);
      for (let m = 0; m < S(11, 4); m++) {
        const t = 0.36 + (m / 11) * 0.6;
        c.getPointAt(Math.min(1, t), Q);
        const b = m * 2.4, w = 0.075 + 0.03 * Math.sin(m), cx = Math.cos(b), cz = Math.sin(b);
        const g = lin(m % 3 ? 0x6fae3c : 0x9ad052), C: V3 = [g.r, g.g, g.b], N: V3 = [cx * 0.4, 0.9, cz * 0.4], ax: V3 = [Q.x, Q.y, Q.z], sw = 1.5 * t;
        const p0 = wood.at([Q.x, Q.y, Q.z], N, 0, 0, C, ax, 0.8, sw, 0.05);
        const p1 = wood.at([Q.x + cx * w - cz * w * 0.5, Q.y - w * 0.3, Q.z + cz * w + cx * w * 0.5], N, 0, 0, C, ax, 0.8, sw, 0.05);
        const p2 = wood.at([Q.x + cx * w + cz * w * 0.5, Q.y - w * 0.3, Q.z + cz * w - cx * w * 0.5], N, 0, 0, C, ax, 0.8, sw, 0.05);
        const p3 = wood.at([Q.x + cx * w * 2.1, Q.y - w * 1.1, Q.z + cz * w * 2.1], N, 0, 0, C, ax, 0.8, sw, 0.05);
        wood.tri(p0, p1, p2), wood.tri(p1, p3, p2), wood.tri(p0, p2, p1), wood.tri(p1, p2, p3);
      }
      M.compose(new THREE.Vector3(...e), q4.identity(), new THREE.Vector3(0.075, 0.085, 0.075));
      wood.add(bud, M, (_x, y) => [e, 0.9, 1.5, 0.1 + 0.42 * smooth(0.05, -0.13, y - e[1])]);
      drops.push(e);
    }
  });

  yield;
  // ---- листва: комок — тёмная сердцевина и карточки вокруг неё
  const leaf = new Buf();
  const GREEN = [lin(0x4f8c22), lin(0x74aa2a), lin(0x9cc038), lin(0xc8d64e)];
  const col = new THREE.Color();
  const size = 0.8;
  const topY = 5.6, lowY = 3.2;
  const d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), f = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), nn = new THREE.Vector3();
  for (const q of pl.clumps) {
    const n = Math.round(q.r * q.r * 84 * k);
    const hue = rr.range(-0.12, 0.12);
    for (let i = 0; i < n; i++) {
      // Ровно по приплюснутому комку (спираль), чуть чаще сверху
      const y = 1 - 1.86 * ((i + 0.5) / n), h = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + q.r * 9;
      d.set(Math.cos(a) * h, y, Math.sin(a) * h);
      const dist = q.r * rr.range(0.72, 1.06);
      const p: V3 = [q.c[0] + d.x * dist, q.c[1] + d.y * dist * 0.66, q.c[2] + d.z * dist];
      if (pl.clumps.some((o) => o !== q && Math.hypot(p[0] - o.c[0], (p[1] - o.c[1]) / 0.66, p[2] - o.c[2]) < o.r * 0.72)) continue;
      nn.copy(d).multiplyScalar(0.8).add(f.set(p[0] * 0.25, 0.45, p[2] * 0.25)).normalize();
      f.copy(d).lerp(v.set(rr.range(-1, 1), rr.range(-0.4, 1), rr.range(-1, 1)), 0.42).normalize();
      u.crossVectors(f, Math.abs(f.y) > 0.9 ? v.set(1, 0, 0) : up).normalize();
      v.crossVectors(f, u).normalize();
      const s = size * rr.range(0.72, 1.2) * (0.72 + q.r * 0.3), b = rr.range(0, TAU), cb = Math.cos(b) * s * 0.5, sb = Math.sin(b) * s * 0.5;
      const lit = clamp01((p[1] - lowY) / (topY - lowY)) * 0.55 + clamp01(d.y * 0.5 + 0.5) * 0.45 + hue + rr.range(-0.12, 0.12);
      const g = clamp01(lit) * 2.999;
      col.copy(GREEN[Math.floor(g)]).lerp(GREEN[Math.floor(g) + 1], g % 1).multiplyScalar(0.78 + 0.5 * clamp01(lit + 0.1));
      const C: V3 = [col.r, col.g, col.b];
      const ids = ([[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]] as const).map(([x, z, tu, tv]) => {
        const e = x * cb - z * sb, w = x * sb + z * cb;
        return leaf.at([p[0] + u.x * e + v.x * w, p[1] + u.y * e + v.y * w, p[2] + u.z * e + v.z * w], [nn.x, nn.y, nn.z], tu, tv, C, q.ax, q.gt + 0.1 * rr.next(), 1, 0.03);
      });
      leaf.tri(ids[0], ids[1], ids[2]);
      leaf.tri(ids[0], ids[2], ids[3]);
    }
    // Сердцевина комка: тёмная, рваная — сквозь листву не видно неба
    const core = new THREE.SphereGeometry(1, S(18, 9), S(12, 6));
    const X = core.attributes.position;
    for (let i = 0; i < X.count; i++) {
      const w = 0.6 + 0.2 * noise3(X.getX(i) * 2.6 + q.r * 20, X.getY(i) * 2.6, X.getZ(i) * 2.6);
      X.setXYZ(i, X.getX(i) * w, X.getY(i) * w * 0.66, X.getZ(i) * w);
    }
    core.computeVertexNormals();
    M.compose(new THREE.Vector3(...q.c), q4.identity(), new THREE.Vector3(q.r, q.r, q.r));
    wood.add(core, M, () => [q.ax, q.gt + 0.02, 0.9, 0], lin(0x5a8c2c));
    core.dispose();
  }

  yield;
  // ---- поляна: трава, цветы, грибы и папоротники волной расходятся от ствола
  const floor = new Buf();
  const F = Math.round(120 * k);
  const tufts = [grassBlades(3), grassBlades(8), grassBlades(21)];
  const blooms = [flowerGeo(0), flowerGeo(1), flowerGeo(2)];
  const cap = mushroomGeo();
  const HUE = [0xffffff, 0xffd9f0, 0xffe58a, 0xc9b2ff, 0xffb0c8].map(lin);
  const CAPS = [0xd8452e, 0xe88a3a, 0x9a6ae0].map(lin);
  const GR = [0x5f9634, 0x74ac40, 0x8cc04c, 0x4e8230].map(lin);
  const put = (g: THREE.BufferGeometry, x: number, z: number, s: number, dist: number, tint?: THREE.Color, only?: THREE.Color, sway = 0.5) => {
    M.compose(new THREE.Vector3(x, 0, z), q4.setFromEuler(e3.set(rr.range(-0.12, 0.12), rr.range(0, TAU), rr.range(-0.12, 0.12))), new THREE.Vector3(s, s * rr.range(0.85, 1.2), s));
    const gt = 0.12 + 0.72 * (dist / REACH) + rr.range(0, 0.06);
    floor.add(g, M, (_x, y) => [[x, -0.02, z], gt, clamp01(y * 1.6) * sway, 0.02], tint, only);
  };
  for (let i = 0; i < F; i++) {
    const a = i * 2.39996, t = Math.sqrt((i + 0.5) / F), dd = 0.75 + (REACH - 0.9) * t + rr.range(-0.2, 0.2);
    const patch = noise3(Math.cos(a) * dd * 0.5, 3, Math.sin(a) * dd * 0.5);
    if (t > 0.55 && patch < -0.15) continue;
    put(tufts[i % 3], Math.cos(a) * dd, Math.sin(a) * dd, rr.range(0.75, 1.25) * (1.1 - t * 0.35), dd, GR[i % 4]);
  }
  for (let i = 0; i < Math.round(30 * k); i++) {
    const a = i * 2.39996 + 1, dd = 1.3 + (REACH - 1.7) * Math.sqrt((i + 0.5) / (30 * k));
    put(blooms[i % 3], Math.cos(a) * dd, Math.sin(a) * dd, rr.range(0.95, 1.4), dd, undefined, HUE[i % 5]);
  }
  for (let i = 0; i < Math.round(12 * k); i++) {
    const a = i * 0.55 + (i % 3) * 2.09, dd = 1.0 + (i % 4) * 0.22 + (i % 3) * 0.2;
    put(cap, Math.cos(a) * dd, Math.sin(a) * dd, rr.range(0.4, 0.85), dd, undefined, CAPS[i % 3], 0);
  }
  yield;
  // Папоротники: дуга с перьями, которые к концу мельчают
  for (let i = 0; i < Math.round(9 * k); i++) {
    const a = i * 2.39996 + 0.5, dd = 1.35 + (i % 3) * 0.5, x = Math.cos(a) * dd, z = Math.sin(a) * dd;
    for (let j = 0; j < 7; j++) {
      const b = (j / 7) * TAU + rr.range(-0.2, 0.2), l = rr.range(0.5, 0.75), cx = Math.cos(b), cz = Math.sin(b), gt = 0.12 + 0.72 * (dd / REACH);
      const pt = (t: number): V3 => [x + cx * l * t, l * (0.95 * t - 0.75 * t * t), z + cz * l * t];
      const seg = S(9, 5);
      for (let m = 1; m < seg; m++) {
        const t = m / seg, w = 0.17 * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.08)) * (1 - t * 0.35), o = pt(t), o2 = pt(Math.min(1, t + 0.1));
        const c0 = GR[(i + j) % 4], C: V3 = [c0.r * (0.6 + t * 0.6), c0.g * (0.6 + t * 0.6), c0.b * (0.6 + t * 0.5)];
        for (const s of [-1, 1]) {
          const N: V3 = [cx * 0.2, 1, cz * 0.2], ax: V3 = [x, 0, z], sw = t * 0.6;
          const A = floor.at(o, N, 0, 0, [C[0] * 0.7, C[1] * 0.7, C[2] * 0.7], ax, gt, sw, 0);
          const B = floor.at(o2, N, 0, 0, C, ax, gt, sw, 0);
          const D = floor.at([o2[0] - cz * w * s, o2[1] - w * 0.25, o2[2] + cx * w * s], N, 0, 0, [C[0] * 1.15, C[1] * 1.15, C[2]], ax, gt, sw, 0);
          floor.tri(A, B, D);
        }
      }
    }
  }
  yield;
  const out = { key: DETAIL.level, wood: wood.build(), leaf: leaf.build(), floor: floor.build(), drops };
  // На примерке (sculptAhead) ствол — заглушка: такую сборку не запоминаем
  if (!sketching()) cache = out;
  return out;
}

/** Дерево целиком: рост, дрожь и ток сока — через u. */
export function groveTree() {
  const g = new THREE.Group();
  const u: Growth = { grow: { value: 0 }, shake: { value: 0 }, pulse: { value: -1 }, heart: { value: 1 } };
  const geo = groveGeo();
  const wood = new THREE.Mesh(geo.wood, growing(new THREE.MeshStandardMaterial({ map: barkTex(), vertexColors: true, roughness: 0.88, envMapIntensity: 0.55 }), u, 'grove-wood'));
  const leaf = new THREE.Mesh(geo.leaf, growing(leafy(new THREE.MeshStandardMaterial({ map: leafCardTex(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.78, envMapIntensity: 0.7 })), u, 'grove-leaf'));
  const floor = new THREE.Mesh(geo.floor, growing(leafy(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 0.82, envMapIntensity: 0.6 })), u, 'grove-floor'));
  (leaf.material as THREE.Material).alphaToCoverage = true;
  const tree = new THREE.Group();
  tree.add(wood, leaf);
  g.add(tree, floor);
  return { g, tree, floor, u, drops: geo.drops, heart: HOLLOW };
}
export const GROVE_REACH = REACH;

// ------------------------------------------------------------------ живые корни

const ROOT_LO = lin(0x2c1a0e), ROOT = lin(0x74512f), ROOT_HI = lin(0xb48a58), ROOT_TIP = lin(0xd8c48a);

/** Пучок гнущихся корней одним мешем. Каждый кадр по осям (pts) пересчитываются кольца, шипы и отростки. */
class Strands {
  readonly mesh: THREE.Mesh;
  /** Оси корней: rings + 1 точек от основания к кончику. */
  readonly pts: THREE.Vector3[][];
  /** Толщина у основания каждого корня. */
  readonly r0: number[];
  private readonly pos: THREE.BufferAttribute;
  private readonly nor: THREE.BufferAttribute;
  private readonly knot: Float32Array;
  private readonly thorns: [ring: number, a: number, h: number][] = [];
  private readonly shoots: [ring: number, a: number, l: number][] = [];
  constructor(readonly n: number, readonly rings: number, readonly sides: number, thorns: number, shoots: number, seed: number) {
    const rr = new Rng(seed);
    this.pts = Array.from({ length: n }, () => Array.from({ length: rings + 1 }, () => new THREE.Vector3()));
    this.r0 = Array(n).fill(0.18);
    for (let i = 0; i < thorns; i++) this.thorns.push([1 + Math.round((0.18 + 0.68 * (i / Math.max(1, thorns - 1))) * (rings - 2)), i * 2.4 + rr.range(-0.3, 0.3), rr.range(0.75, 1.25)]);
    for (let i = 0; i < shoots; i++) this.shoots.push([2 + Math.round((0.14 + 0.6 * (i / Math.max(1, shoots - 1))) * (rings - 4)), i * 1.9 + 1 + rr.range(-0.4, 0.4), rr.range(0.7, 1.2)]);
    const per = (rings + 1) * (sides + 1) + thorns * 5 + shoots * 10;
    const uv: number[] = [], col: number[] = [], idx: number[] = [];
    this.knot = new Float32Array((rings + 1) * (sides + 1));
    const c = new THREE.Color();
    for (let i = 0; i <= rings; i++)
      for (let j = 0; j <= sides; j++) {
        const jj = j % sides, k = i * (sides + 1) + j;
        // Борозды идут вдоль и медленно закручиваются; наплывы — редкие
        const rid = Math.abs(Math.sin((jj / sides) * Math.PI * 3 + i * 0.32));
        this.knot[k] = 0.84 + 0.26 * rid + 0.12 * Math.sin(i * 1.7 + jj * 2.1);
      }
    for (let q = 0; q < n; q++) {
      const b = q * per;
      for (let i = 0; i <= rings; i++)
        for (let j = 0; j <= sides; j++) {
          const t = i / rings, w = this.knot[i * (sides + 1) + (j % sides)];
          uv.push((j / sides) * 1.4, t * 4.5);
          c.copy(ROOT_LO).lerp(ROOT, smooth(0.8, 1.02, w)).lerp(ROOT_HI, smooth(1.02, 1.2, w) * 0.7).lerp(ROOT_TIP, smooth(0.7, 1, t) * 0.75);
          // Мох у основания, земля на самом низу
          if (Math.sin(j * 1.9 + i * 0.6) > 0.35) c.lerp(MOSS, smooth(0.62, 0.12, t) * 0.7);
          col.push(c.r, c.g, c.b);
          if (i < rings && j < sides) {
            const k = b + i * (sides + 1) + j;
            idx.push(k, k + 1, k + sides + 1, k + 1, k + sides + 2, k + sides + 1);
          }
        }
      const tb = b + (rings + 1) * (sides + 1);
      for (let i = 0; i < thorns; i++) {
        for (let m = 0; m < 5; m++) {
          c.copy(m === 4 ? ROOT_TIP : ROOT_LO);
          col.push(c.r, c.g, c.b);
          uv.push(0, 0);
        }
        const k = tb + i * 5;
        for (let m = 0; m < 4; m++) idx.push(k + m, k + ((m + 1) % 4), k + 4);
      }
      const sb = tb + thorns * 5;
      for (let i = 0; i < shoots; i++) {
        for (let m = 0; m < 10; m++) {
          c.copy(ROOT).lerp(ROOT_TIP, m / 10);
          col.push(c.r, c.g, c.b);
          uv.push(m % 3, m * 0.2);
        }
        const k = sb + i * 10;
        for (let l = 0; l < 2; l++) for (let m = 0; m < 3; m++) {
          const m1 = (m + 1) % 3, o = k + l * 3;
          idx.push(o + m, o + m1, o + 3 + m, o + m1, o + 3 + m1, o + 3 + m);
        }
        for (let m = 0; m < 3; m++) idx.push(k + 6 + m, k + 6 + ((m + 1) % 3), k + 9);
      }
    }
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(per * n * 3), 3);
    this.nor = new THREE.BufferAttribute(new Float32Array(per * n * 3), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    this.nor.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, rootMat());
    // Форма меняется каждый кадр — охват считать незачем
    this.mesh.frustumCulled = false;
  }

  /** Пересчитать поверхность по осям; k — общая толщина (0 — корень ушёл). */
  commit(k = 1) {
    const { rings, sides, n } = this;
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array;
    let o = 0;
    const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
      P[o] = x;
      P[o + 1] = y;
      P[o + 2] = z;
      N[o] = nx;
      N[o + 1] = ny;
      N[o + 2] = nz;
      o += 3;
    };
    for (let q = 0; q < n; q++) {
      const p = this.pts[q], r0 = this.r0[q] * k;
      // Рамка едет вдоль оси без перекрутки
      tan.subVectors(p[1], p[0]).normalize();
      nrm.set(1, 0, 0);
      if (Math.abs(tan.x) > 0.9) nrm.set(0, 0, 1);
      for (let i = 0; i <= rings; i++) {
        tan.subVectors(p[Math.min(rings, i + 1)], p[Math.max(0, i - 1)]);
        if (tan.lengthSq() < 1e-10) tan.set(0, 1, 0);
        tan.normalize();
        nrm.addScaledVector(tan, -nrm.dot(tan));
        if (nrm.lengthSq() < 1e-6) nrm.set(tan.z, 0, -tan.x).addScaledVector(tan, 0.01);
        nrm.normalize();
        bin.crossVectors(tan, nrm);
        const t = i / rings, r = r0 * thick(t);
        for (let j = 0; j <= sides; j++) {
          const a = (j / sides) * TAU, ca = Math.cos(a), sa = Math.sin(a), w = r * this.knot[i * (sides + 1) + j];
          const x = nrm.x * ca + bin.x * sa, y = nrm.y * ca + bin.y * sa, z = nrm.z * ca + bin.z * sa;
          put(p[i].x + x * w, p[i].y + y * w, p[i].z + z * w, x, y, z);
        }
        FN[i * 9] = tan.x, FN[i * 9 + 1] = tan.y, FN[i * 9 + 2] = tan.z;
        FN[i * 9 + 3] = nrm.x, FN[i * 9 + 4] = nrm.y, FN[i * 9 + 5] = nrm.z;
        FN[i * 9 + 6] = bin.x, FN[i * 9 + 7] = bin.y, FN[i * 9 + 8] = bin.z;
      }
      for (const [i, a, h] of this.thorns) {
        frame(i);
        const r = r0 * thick(i / rings), ca = Math.cos(a), sa = Math.sin(a);
        dir.set(0, 0, 0).addScaledVector(nrm, ca).addScaledVector(bin, sa);
        sid.crossVectors(tan, dir);
        const c = p[i], w = r * 0.36, L = r * 0.95 * h + 0.035;
        for (const [u, v] of [[-1, 0], [0, -1], [1, 0], [0, 1]]) put(c.x + dir.x * r * 0.9 + (tan.x * u * 1.5 + sid.x * v) * w, c.y + dir.y * r * 0.9 + (tan.y * u * 1.5 + sid.y * v) * w, c.z + dir.z * r * 0.9 + (tan.z * u * 1.5 + sid.z * v) * w, tan.x * u + sid.x * v + dir.x * 0.5, tan.y * u + sid.y * v + dir.y * 0.5, tan.z * u + sid.z * v + dir.z * 0.5);
        put(c.x + dir.x * (r + L) + tan.x * L * 0.5, c.y + dir.y * (r + L) + tan.y * L * 0.5, c.z + dir.z * (r + L) + tan.z * L * 0.5, dir.x, dir.y, dir.z);
      }
      for (const [i, a, l] of this.shoots) {
        frame(i);
        const t = i / rings, r = r0 * thick(t), ca = Math.cos(a), sa = Math.sin(a);
        dir.set(0, 0, 0).addScaledVector(nrm, ca).addScaledVector(bin, sa);
        sid.crossVectors(tan, dir);
        const c = p[i], L = (0.42 - 0.26 * t) * l * Math.min(1, k * 1.2), w = r * 0.3;
        for (let m = 0; m < 3; m++) {
          const s = m / 3, rr = w * (1 - s * 0.7), out = r * 0.7 + L * s, along = L * s * s * 1.5, drop = -L * s * s * 0.55;
          for (let e = 0; e < 3; e++) {
            const b = (e / 3) * TAU, x = tan.x * Math.cos(b) + sid.x * Math.sin(b), y = tan.y * Math.cos(b) + sid.y * Math.sin(b), z = tan.z * Math.cos(b) + sid.z * Math.sin(b);
            put(c.x + dir.x * out + tan.x * along + x * rr, c.y + dir.y * out + tan.y * along + y * rr + drop, c.z + dir.z * out + tan.z * along + z * rr, x, y, z);
          }
        }
        put(c.x + dir.x * (r * 0.7 + L) + tan.x * L * 1.5, c.y + dir.y * (r * 0.7 + L) + tan.y * L * 1.5 - L * 0.55, c.z + dir.z * (r * 0.7 + L) + tan.z * L * 1.5, dir.x, dir.y, dir.z);
      }
    }
    this.pos.needsUpdate = true;
    this.nor.needsUpdate = true;
  }
}
/** Толщина корня вдоль длины: комель, долгое сужение, острый кончик. */
const thick = (t: number) => (1.15 - 0.95 * Math.pow(t, 0.8)) * (t > 0.94 ? Math.max(0.12, (1 - t) / 0.06) : 1);
const tan = new THREE.Vector3(), nrm = new THREE.Vector3(), bin = new THREE.Vector3(), dir = new THREE.Vector3(), sid = new THREE.Vector3();
/** Рамки колец последнего корня: касательная, нормаль, бинормаль. */
const FN = new Float32Array(9 * 64);
function frame(i: number) {
  tan.fromArray(FN, i * 9);
  nrm.fromArray(FN, i * 9 + 3);
  bin.fromArray(FN, i * 9 + 6);
}
const rootMat = () => toon(0xffffff, { vertexColors: true, map: barkTex(), rough: 0.86 });

/** Запас корней: занятые стоят в сцене, снятый берётся снова. */
const stock = new Map<string, Strands[]>();
function take(n: number, rings: number, sides: number, thorns: number, shoots: number): Strands {
  const lo = DETAIL.level < 2;
  if (lo) (rings = Math.max(8, Math.round(rings * 0.6))), (sides = Math.max(5, sides - 3)), (shoots = 0);
  const key = `${n}|${rings}|${sides}|${thorns}|${shoots}`;
  let list = stock.get(key);
  if (!list) stock.set(key, (list = []));
  let s = list.find((q) => !q.mesh.parent);
  if (!s) list.push((s = new Strands(n, rings, sides, thorns, shoots, list.length * 7 + n * 31 + 5)));
  s.mesh.visible = true;
  s.mesh.material = rootMat();
  return s;
}

/** Опорные точки корня в плоскости удара: [вперёд, вверх, вбок], от основания к кончику. */
type Pose = V3[];
const cp = Array.from({ length: 8 }, () => new THREE.Vector3());
/** Гладкая кривая через опорные точки (Катмулл — Ром) → точки оси. */
function spread(c: THREE.Vector3[], n: number, out: THREE.Vector3[]) {
  const last = out.length - 1;
  for (let i = 0; i <= last; i++) {
    const f = (i / last) * (n - 1), k = Math.min(n - 2, Math.floor(f)), t = f - k;
    const a = c[Math.max(0, k - 1)], b = c[k], d = c[k + 1], e = c[Math.min(n - 1, k + 2)];
    const t2 = t * t, t3 = t2 * t;
    const w0 = -0.5 * t3 + t2 - 0.5 * t, w1 = 1.5 * t3 - 2.5 * t2 + 1, w2 = -1.5 * t3 + 2 * t2 + 0.5 * t, w3 = 0.5 * t3 - 0.5 * t2;
    out[i].set(a.x * w0 + b.x * w1 + d.x * w2 + e.x * w3, a.y * w0 + b.y * w1 + d.y * w2 + e.y * w3, a.z * w0 + b.z * w1 + d.z * w2 + e.z * w3);
  }
}
/** Поза между ключами: у каждой точки своё запаздывание, поэтому по корню бежит волна. */
function pose(keys: [t: number, p: Pose][], t: number, lead: number, out: THREE.Vector3[]) {
  const n = keys[0][1].length;
  for (let j = 0; j < n; j++) {
    const tt = t + lead * (1 - j / (n - 1));
    let i = 0;
    while (i < keys.length - 2 && tt > keys[i + 1][0]) i++;
    const [t0, p0] = keys[i], [t1, p1] = keys[i + 1];
    const s = clamp01((tt - t0) / (t1 - t0)), dt = t1 - t0;
    const before = keys[Math.max(0, i - 1)], after = keys[Math.min(keys.length - 1, i + 2)];
    const s2 = s * s, s3 = s2 * s;
    const h1 = 2 * s3 - 3 * s2 + 1, h2 = -2 * s3 + 3 * s2, h3 = s3 - 2 * s2 + s, h4 = s3 - s2;
    const v = (d: 0 | 1 | 2) => {
      const m0 = i === 0 ? 0 : ((p1[j][d] - before[1][j][d]) / (t1 - before[0])) * dt * 0.8;
      const m1 = i === keys.length - 2 ? 0 : ((after[1][j][d] - p0[j][d]) / (after[0] - t0)) * dt * 0.8;
      return p0[j][d] * h1 + p1[j][d] * h2 + m0 * h3 + m1 * h4;
    };
    out[j].set(v(0), v(1), v(2));
  }
}

const SOIL = [0x5a4028, 0x7a5a38, 0x3e2a18, 0x8a6a44];
/** Земля лопается: комья, пыль и сорванная трава. */
function burstSoil(E: Effects, x: number, z: number, k: number) {
  E.fx.burst(x, 0.08, z, { n: Math.round(9 * k), speed: 2.1 * k, up: 3.6, life: 0.7, size: 0.13, shape: 'shard', colors: SOIL, gravity: 13 }, false);
  E.fx.burst(x, 0.1, z, { n: Math.round(5 * k), speed: 1.3, up: 0.9, life: 0.6, size: 0.36, grow: 0.9, colors: [0xa89274, 0x8a765a], drag: 3, alpha: 0.32 }, false);
  E.fx.burst(x, 0.2, z, { n: Math.round(3 * k), speed: 1.6, up: 2.8, life: 0.8, size: 0.16, shape: 'leaf', colors: [0x7ac04a, 0x4e8a2c], gravity: 6 }, false);
}

let moundG: THREE.BufferGeometry | null = null;
/** Вывороченная земля вокруг дыры: вал комьев, тёмная середина. */
function moundGeo() {
  if (moundG) return moundG;
  const b = new Buf();
  const rr = new Rng(17);
  const clod = new THREE.IcosahedronGeometry(1, 1);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const C = SOIL.map(lin);
  for (let i = 0; i < 20; i++) {
    const a = i * 2.39996, ring = i < 12 ? 0.3 : 0.5, s = (i < 12 ? 0.15 : 0.09) * rr.range(0.7, 1.3), d = ring * rr.range(0.88, 1.18);
    m.compose(new THREE.Vector3(Math.cos(a) * d, s * 0.25, Math.sin(a) * d), q.setFromEuler(e.set(rr.range(0, 6), rr.range(0, 6), rr.range(0, 6))), new THREE.Vector3(s * 1.25, s * 0.85, s));
    b.add(clod, m, () => [[0, 0, 0], 0, 0, 0], C[i % 4]);
  }
  const c0 = b.at([0, 0.03, 0], [0, 1, 0], 0, 0, [0.012, 0.008, 0.005], [0, 0, 0], 0, 0, 0);
  const rim = Array.from({ length: 14 }, (_, i) => b.at([Math.cos((i / 14) * TAU) * 0.36, 0.06, Math.sin((i / 14) * TAU) * 0.36], [0, 1, 0], 0, 0, [0.05, 0.032, 0.02], [0, 0, 0], 0, 0, 0));
  rim.forEach((v, i) => b.tri(c0, rim[(i + 1) % 14], v));
  clod.dispose();
  moundG = b.build();
  return moundG;
}
function mound(s: number) {
  const m = new THREE.Mesh(moundGeo(), toon(0xffffff, { vertexColors: true, rough: 0.95 }));
  m.rotation.y = R() * TAU;
  m.scale.setScalar(s);
  return m;
}

export interface Prey {
  x: number;
  z: number;
  /** Радиус и рост цели. */
  r: number;
  h: number;
}
/** Сколько секунд корень замахивается: удар на сервере — ровно через столько после события (shared: LASH_WIND). */
const HIT = 0.3;

let lashN = 0;
/**
 * Плеть: земля вспучивается, корень вырывается из неё, отводится назад крюком и обрушивается на цель (миг удара — HIT);
 * дальше волочит её, обвивает или хлещет вбок и утягивается обратно в землю. prey — где цель сейчас.
 */
export function lash(E: Effects, a: { x: number; z: number }, x: number, z: number, r: number, prey?: () => Prey | null) {
  const v = lashN++ % 3;
  const s = take(1, 26, 8, 9, 5);
  s.r0[0] = 0.17 + Math.min(0.1, r * 0.06);
  // Выходит со стороны древа, но каждый раз под своим углом — плети не встают в один след
  const side = [0.55, -0.7, 0.1][v] + (R() - 0.5) * 0.5;
  const yaw = Math.atan2(x - a.x, z - a.z) + side;
  const D = 1.45 + r * 0.7 + R() * 0.35, H = 1.05 + Math.min(0.9, r * 0.5);
  const hx = x - Math.sin(yaw) * D, hz = z - Math.cos(yaw) * D;
  const g = new THREE.Group();
  const hole = mound(0.01);
  hole.position.set(hx, 0, hz);
  g.add(s.mesh, hole);
  const S = v === 1 ? 1 : -1, w = r + 0.16;
  const under: Pose = [0, 1, 2, 3, 4, 5, 6].map((i) => [0, -2.6 + i * 0.41, 0]);
  const rise: Pose = [[0, -1.3, 0], [0.02, -0.7, 0.02], [-0.03, -0.1, -0.05], [-0.1, 0.5 * H, 0.06 * S], [-0.12, 1.05 * H, 0.14 * S], [0.02, 1.5 * H, 0.1 * S], [0.2, 1.72 * H, 0.02 * S]];
  const rear: Pose = [[0, -0.45, 0], [-0.08, 0.2, 0], [-0.32, 0.85 * H, 0.1 * S], [-0.68, 1.5 * H, 0.22 * S], [-0.86, 2.1 * H, 0.3 * S], [-0.62, 2.55 * H, 0.26 * S], [-0.2, 2.5 * H, 0.14 * S]];
  const whip: Pose = [[0, -0.4, 0], [0.06, 0.35, 0], [0.12, 1.1 * H, 0.03 * S], [0.12, 1.75 * H, 0.1 * S], [0.08, 2.35 * H, 0.18 * S], [-0.05, 2.8 * H, 0.2 * S], [-0.3, 2.9 * H, 0.14 * S]];
  const slam: Pose = [[0, -0.4, 0], [0.1, 0.4, 0], [0.24, 0.98 * H, 0], [D * 0.4, 1.32 * H, 0], [D * 0.68, 1.12 * H, 0], [D * 0.92, 0.6 * H, 0], [D + 0.06, 0.1, 0]];
  const flat: Pose = [[0, -0.4, 0], [0.14, 0.3, 0], [0.38, 0.62 * H, 0.03 * S], [D * 0.5, 0.52 * H, 0.05 * S], [D * 0.78, 0.2, 0.02 * S], [D + 0.12, 0.09, -0.08 * S], [D + 0.5, 0.12, -0.24 * S]];
  // Обвил цель кольцом и тянет к себе
  const ringAt = (q: number, h: number): V3 => [D - Math.cos(q) * w, h, Math.sin(q) * w * S];
  const hug: Pose = [[0, -0.45, 0], [0.12, 0.22, 0], [D * 0.36, 0.42, 0.12 * S], [...ringAt(0.7, 0.3)], [...ringAt(2.4, 0.42)], [...ringAt(4.2, 0.58)], [...ringAt(5.9, 0.78)]];
  const tight: Pose = hug.map((p, i) => (i < 3 ? [p[0] - 0.08, p[1] * 0.8, p[2]] : [p[0] - 0.12, p[1] - 0.06, p[2] * 0.9])) as Pose;
  // Или хлещет вбок по земле
  const sweep: Pose = [[0, -0.4, 0], [0.1, 0.26, 0.04 * S], [0.34, 0.5, 0.22 * S], [D * 0.44, 0.52, 0.58 * S], [D * 0.66, 0.4, 1.0 * S], [D * 0.8, 0.3, 1.45 * S], [D * 0.74, 0.42, 1.9 * S]];
  const curl: Pose = [[0, -0.6, 0], [0.04, 0.05, 0], [0.1, 0.55, 0.05 * S], [0.36, 0.88, 0.12 * S], [0.62, 0.74, 0.18 * S], [0.62, 0.42, 0.14 * S], [0.42, 0.38, 0.06 * S]];
  const down: Pose = [[0, -3.0, 0], [0, -2.5, 0], [0.01, -2.0, 0], [0.02, -1.5, 0], [0.03, -1.05, 0], [0.04, -0.6, 0], [0.05, -0.22, 0]];
  const keys: [number, Pose][] = [[0, under], [0.1, rise], [0.2, rear], [0.25, whip], [HIT, slam], [0.37, flat], ...(v === 2 ? ([[0.52, sweep]] as [number, Pose][]) : ([[0.5, hug], [0.68, tight]] as [number, Pose][])), [v === 2 ? 0.72 : 0.86, curl], [v === 2 ? 0.95 : 1.08, down]];
  const T = keys[keys.length - 1][0] + 0.12;
  const sn = Math.sin(yaw), cs = Math.cos(yaw);
  let t = 0, hit = false, broke = false, gone = false, ox = 0, oz = 0;
  const step = (dt: number) => {
    t += dt;
    if (!broke) {
      broke = true;
      burstSoil(E, hx, hz, 1);
    }
    // До удара плеть ведёт цель; после — остаётся там, где попала (в хватке — идёт следом)
    const q = t < 0.7 ? prey?.() : null;
    if (q) {
      const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz), m = Math.min(1, 1.6 / Math.max(0.01, d));
      const f = 1 - Math.exp(-dt * 22);
      ox += (dx * m - ox) * f;
      oz += (dz * m - oz) * f;
    }
    pose(keys, t, 0.045, cp);
    for (let i = 0; i < 7; i++) {
      const p = cp[i], u = i / 6;
      // Дрожь живого дерева, сдвиг кончика за целью
      const wob = Math.sin(t * 23 + i * 1.3) * 0.022 * u, m = u * u * (t > 0.14 ? smooth(0.14, 0.26, t) : 0) * smooth(T - 0.1, T - 0.45, t);
      const f = p.x, l = p.z + wob;
      p.set(hx + sn * f + cs * l + ox * m, Math.max(p.y, i > 2 && t > HIT && t < T - 0.3 ? 0.07 : -9), hz + cs * f - sn * l + oz * m);
    }
    spread(cp, 7, s.pts[0]);
    s.commit(smooth(0, 0.06, t) * (0.35 + 0.65 * smooth(T, T - 0.16, t)));
    hole.scale.setScalar(Math.max(0.01, (0.75 + r * 0.12) * (1 - Math.pow(1 - clamp01(t / 0.09), 3)) * smooth(T, T - 0.18, t)));
    hole.position.y = -0.1 * smooth(T - 0.2, T, t);
    if (!hit && t >= HIT) {
      hit = true;
      const [px, pz] = [x + ox, z + oz];
      E.fx.burst(px, 0.35 + r * 0.4, pz, { n: 9, speed: 4.2, up: 3, life: 0.5, size: 0.12, shape: 'shard', colors: [0xc89a5a, 0x7a5230, 0xe8d09a], gravity: 11 });
      E.fx.burst(px, 0.5, pz, { n: 5, speed: 2.6, up: 2.4, life: 0.8, size: 0.2, shape: 'leaf', colors: [0xa8e05a, 0x6ab83a], gravity: 5, drag: 1 });
      E.fx.burst(px, 0.1, pz, { n: 5, speed: 2.6, up: 0.5, life: 0.5, size: 0.4, grow: 1.1, colors: [0xc0ae8c, 0xa08a6a], drag: 4, alpha: 0.38 }, false);
      E.ring(px, pz, 0.9 + r * 0.6, 'nature', 0.32, 0.09, 0.3, 0.7);
      E.rattle(0.1, px, pz);
    }
    if (!gone && t > T - 0.22) {
      gone = true;
      burstSoil(E, hx, hz, 0.45);
    }
  };
  E.add(g, T, (_k, dt) => step(dt));
}

/** Хватка: корни вырываются вокруг цели, обвивают её снизу доверху и держат hold секунд. */
export function grip(E: Effects, x: number, z: number, r: number, h: number, hold: number, prey?: () => Prey | null) {
  const n = r > 0.75 ? 4 : 3;
  const s = take(n, 20, 6, 5, 2);
  const g = new THREE.Group();
  g.add(s.mesh);
  const holes: THREE.Mesh[] = [];
  const a0 = R() * TAU, top = Math.min(2.6, Math.max(0.7, h * 0.62)), T = hold + 0.75;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU, m = mound(0.01);
    m.position.set(x + Math.cos(a) * (r + 0.62), 0, z + Math.sin(a) * (r + 0.62));
    s.r0[i] = 0.105 + Math.min(0.09, r * 0.06);
    holes.push(m);
    g.add(m);
  }
  let t = 0, ox = 0, oz = 0, first = true;
  E.add(g, T, (_k, dt) => {
    t += dt;
    if (first) {
      first = false;
      for (const m of holes) burstSoil(E, m.position.x, m.position.z, 0.5);
    }
    const q = t < hold + 0.2 ? prey?.() : null;
    if (q) {
      const f = 1 - Math.exp(-dt * 18), dx = q.x - x, dz = q.z - z, m = Math.min(1, 1.1 / Math.max(0.01, Math.hypot(dx, dz)));
      ox += (dx * m - ox) * f;
      oz += (dz * m - oz) * f;
    }
    const out = smooth(T, hold + 0.12, t);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU, late = i * 0.045;
      // Сначала дугой вверх и наружу, потом захлёстывает виток за витком
      const up = 1 - Math.pow(1 - clamp01((t - late) / 0.2), 2), wrap = smooth(0.14 + late, 0.44 + late, t) * smooth(T - 0.12, hold, t);
      const squeeze = 1 + 0.05 * Math.sin(t * 9 + i) * wrap;
      const R0 = r + 0.62, Rw = (r * 0.82 + 0.1) * squeeze;
      for (let j = 0; j <= 7; j++) {
        const u = j / 7;
        // Свободный корень — рог, загнутый к цели; обвивший — винт по её телу
        const fx = R0 + Math.sin(u * 2.4) * 0.34 - u * u * 0.55, fh = -0.5 + u * (1.7 + top * 0.7), fa = a + u * 0.25;
        const wa = a + Math.max(0, u - 0.16) * 5.4, wr = u < 0.16 ? R0 : R0 + (Rw - R0) * smooth(0.12, 0.42, u), wh = -0.5 + smooth(0, 0.2, u) * 0.62 + Math.max(0, u - 0.2) * top * 1.12;
        const ang = fa + (wa - fa) * wrap, rad = fx + (wr - fx) * wrap, hh = fh + (wh - fh) * wrap;
        const sink = (1 - up * out) * (1.9 + top);
        const m = smooth(0.1, 0.5, u);
        cp[j].set(x + Math.cos(ang) * rad + ox * m, hh - sink + Math.sin(t * 17 + j * 1.9 + i) * 0.014 * u, z + Math.sin(ang) * rad + oz * m);
      }
      spread(cp, 8, s.pts[i]);
      holes[i].scale.setScalar(Math.max(0.01, 0.5 * up * out));
    }
    s.commit(smooth(0, 0.05, t) * (0.4 + 0.6 * out));
  });
}

/** Взрыв корней при рождении древа: кольцом выгибаются рёбра корней, волной от ствола к краю. */
export function eruption(E: Effects, x: number, z: number, r: number) {
  const N = DETAIL.level >= 2 ? 3 : 2;
  for (let k = 0; k < N; k++) {
    const n = 5 + k * 2, d = r * (0.36 + 0.26 * k), late = k * 0.08;
    const s = take(n, 14, 6, 4, 0);
    const g = new THREE.Group();
    g.add(s.mesh);
    const A = Array.from({ length: n }, (_, i) => ({ a: (i / n) * TAU + k * 0.4 + (R() - 0.5) * 0.35, d: d + (R() - 0.5) * 0.7, h: 1.25 + R() * 0.75 - k * 0.1, s: R() < 0.5 ? -1 : 1, l: late + R() * 0.06, w: R() * 6 }));
    A.forEach((_, i) => (s.r0[i] = 0.12 + R() * 0.06));
    const T = 1.35 + late;
    let t = 0;
    const open = A.map(() => false);
    E.add(g, T, (_k, dt) => {
      t += dt;
      A.forEach((q, i) => {
        const tt = t - q.l;
        if (tt > 0 && !open[i]) {
          open[i] = true;
          burstSoil(E, x + Math.cos(q.a) * q.d, z + Math.sin(q.a) * q.d, 0.55);
        }
        // Выстрелил вверх с перехлёстом, поник к земле и втянулся
        const up = tt <= 0 ? 0 : 1 - Math.exp(-tt * 13) * Math.cos(tt * 15), bow = smooth(0.06, 0.62, tt), out = smooth(T - 0.05, 0.85, t);
        for (let j = 0; j <= 6; j++) {
          const u = j / 6, arch = u * u * (0.35 + 1.15 * bow), sw = Math.sin(tt * 7 + q.w + u * 3) * 0.07 * u;
          const rad = q.d + arch, hh = -0.45 + (u * (q.h + 0.45) - bow * u * u * q.h * 0.72) * Math.max(0, up) - (1 - out * Math.min(1, up)) * 1.6;
          const b = q.a + (q.s * (u * u * 0.22) + sw) / Math.max(1, q.d * 0.45);
          cp[j].set(x + Math.cos(b) * rad, hh, z + Math.sin(b) * rad);
        }
        spread(cp, 7, s.pts[i]);
      });
      s.commit(smooth(0, 0.05, t) * (0.4 + 0.6 * smooth(T, 0.9, t)));
    });
  }
}
