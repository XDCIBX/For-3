import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '@game/shared';
import { DETAIL } from './detail';
import { swayToon } from './toon';

/**
 * Живые формы растений (high/ultra): лапы ели, травинки, цветы с лепестками, мухоморы.
 * Здесь только геометрия и материалы, расстановка — в flora.ts и island.ts.
 */

type V3 = [number, number, number];

/** Сборщик треугольников: точки с нормалью, UV и цветом. */
class Mesher {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  tint: number[] = [];
  idx: number[] = [];
  at(p: V3, n: V3, u: number, v: number, c: V3, tint = 0): number {
    this.pos.push(...p);
    const l = Math.hypot(...n) || 1;
    this.nor.push(n[0] / l, n[1] / l, n[2] / l);
    this.uv.push(u, v);
    this.col.push(...c);
    this.tint.push(tint);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }
  build(withTint = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (withTint) g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 1));
    g.setIndex(this.idx);
    return g;
  }
}

/**
 * Лапы ели: мутовками от земли к макушке, каждая провисает и чуть задирает кончик. Лапа — полоска с хвоей
 * по альфе (`firBoughTex`), сложенная домиком: сверху и сбоку одинаково пушистая.
 */
export function firBoughs(seed = 5): THREE.BufferGeometry {
  const rr = new Rng(seed);
  const m = new Mesher();
  const rows = DETAIL.level >= 3 ? 10 : 8;
  const y0 = 0.85, y1 = 4.35;
  for (let w = 0; w < rows; w++) {
    const f = w / (rows - 1);
    const y = y0 + (y1 - y0) * Math.pow(f, 0.92);
    const R = 1.78 * Math.pow(1 - (y - y0) / (y1 - y0 + 0.42), 0.9) + 0.06;
    const n = Math.round(10 - f * 5);
    const turn = rr.range(0, 6.28);
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + rr.range(-0.22, 0.22)) / n) * Math.PI * 2;
      const L = R * rr.range(0.86, 1.12);
      const W = L * rr.range(0.42, 0.5) + 0.06;
      const ca = Math.cos(a), sa = Math.sin(a);
      const lift = 0.1 + f * 0.42; // верхние лапы молодые — торчат вверх, нижние тяжёлые
      const sag = (0.62 - f * 0.4) * rr.range(0.85, 1.15);
      const dy = rr.range(-0.09, 0.09);
      const tone = rr.range(0.9, 1.08);
      const T = [0, 0.34, 0.68, 1];
      const ids: number[][] = [];
      for (const t of T) {
        const d = 0.05 + t * L;
        const yy = y + dy + L * (lift * t - sag * t * t + 0.13 * t * t * t * t);
        const hw = W * (t === 0 ? 0.75 : 1);
        const row: number[] = [];
        for (const s of [-1, 0, 1]) {
          const p: V3 = [ca * d - sa * hw * s, yy - Math.abs(s) * hw * 0.34, sa * d + ca * hw * s];
          // Свет ложится по кроне целиком: наружу и вверх, с лёгким домиком
          const nn: V3 = [ca * 0.75 - sa * s * 0.35, 0.85, sa * 0.75 + ca * s * 0.35];
          const k = (0.42 + 0.62 * t) * (0.86 + 0.2 * f) * tone;
          row.push(m.at(p, nn, t, 0.5 + s * 0.5, [k * (1 + 0.12 * t), k * (1 + 0.1 * t), k * (1 - 0.12 * t)]));
        }
        ids.push(row);
      }
      for (let j = 0; j < T.length - 1; j++)
        for (const s of [0, 1]) {
          const [A, B, C, D] = [ids[j][s], ids[j][s + 1], ids[j + 1][s + 1], ids[j + 1][s]];
          m.tri(A, B, C);
          m.tri(A, C, D);
        }
    }
  }
  // Макушка: молодой побег двумя перекрёстными карточками
  for (const a of [0, Math.PI / 2, Math.PI / 4]) {
    const ca = Math.cos(a), sa = Math.sin(a);
    const [A, B, C, D] = ([[-1, 0], [1, 0], [1, 1], [-1, 1]] as const).map(([s, t]) =>
      m.at([ca * s * 0.3, 4.18 + t * 0.78, sa * s * 0.3], [ca * s * 0.4, 1, sa * s * 0.4], t, 0.5 + s * 0.5, [1.12, 1.12, 0.9]),
    );
    m.tri(A, B, C);
    m.tri(A, C, D);
  }
  return m.build();
}

/** Ель на дальнем островке: пять ярусов рваных лап со стволом, цвет в вершинах — одна дешёвая форма на все островки. Высота ≈ 3,6. */
export function farFir(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const put = (x: number, y: number, z: number, r: number, g: number, b: number) => (pos.push(x, y, z), col.push(r, g, b), pos.length / 3 - 1);
  const N = DETAIL.level > 1 ? 11 : 7, T = DETAIL.level > 1 ? 6 : 4;
  for (let t = 0; t < T; t++) {
    const f = t / (T - 1), R = 1.08 - 0.82 * f, y0 = 0.62 + 2.3 * f, h = 1.0 - 0.18 * f;
    const top = put(0, y0 + h, 0, 0.07, 0.19, 0.08);
    const ring: number[] = [];
    for (let i = 0; i < N * 2; i++) {
      const a = (i / (N * 2)) * Math.PI * 2 + t * 1.3, tip = i % 2 === 0;
      const r = R * (tip ? 1 + 0.14 * Math.sin(i * 4.7 + t * 3) : 0.62), y = y0 + (tip ? -0.1 + 0.07 * Math.sin(i * 2.9 + t) : 0.16);
      ring.push(tip ? put(Math.cos(a) * r, y, Math.sin(a) * r, 0.13, 0.31, 0.1) : put(Math.cos(a) * r, y, Math.sin(a) * r, 0.02, 0.075, 0.04));
    }
    const mid = put(0, y0 + 0.24, 0, 0.01, 0.03, 0.02);
    for (let i = 0; i < N * 2; i++) {
      const p = ring[i], q = ring[(i + 1) % (N * 2)];
      idx.push(top, q, p, mid, p, q);
    }
  }
  // Ствол
  const k = 6, lo: number[] = [], up: number[] = [];
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2;
    lo.push(put(Math.cos(a) * 0.17, -0.2, Math.sin(a) * 0.17, 0.11, 0.05, 0.025));
    up.push(put(Math.cos(a) * 0.1, 1.0, Math.sin(a) * 0.1, 0.06, 0.03, 0.015));
  }
  for (let i = 0; i < k; i++) { const e = (i + 1) % k; idx.push(lo[i], up[i], lo[e], lo[e], up[i], up[e]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Ствол и тёмная хвойная глубина под лапами: просветов до ствола снаружи не видно. */
export function firCore(): THREE.BufferGeometry {
  const parts = [0, 1, 2, 3].map((i) => new THREE.ConeGeometry(1.0 - i * 0.22, 1.5, 9, 1).translate(0, 1.45 + i * 0.82, 0).rotateY(i * 0.7));
  const g = mergeGeometries(parts)!;
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 0.3 + 0.2 * Math.min(1, Math.hypot(p.getX(i), p.getZ(i)));
    col.set([k, k, k * 0.95], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function firTrunk(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.05, 0.27, 3.6, 9, 6).translate(0, 1.8, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i));
    const f = 1 + 0.75 * Math.max(0, 1 - y / 0.55) ** 2 * (0.75 + 0.25 * Math.sin(a * 4));
    p.setXYZ(i, p.getX(i) * f, y, p.getZ(i) * f);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Пучок травы: плоские изогнутые травинки. Нормали смотрят вверх — трава освещена как луг под ней,
 * а не чернеет сбоку; у корня цвет земли, кончики светлые.
 */
export function grassBlades(seed = 3): THREE.BufferGeometry {
  const rr = new Rng(seed);
  const m = new Mesher();
  const n = DETAIL.level >= 3 ? 14 : 9;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rr.range(-0.3, 0.3);
    const r = 0.03 + 0.1 * Math.sqrt(i / n);
    const h = rr.range(0.24, 0.5) * (1 - (i / n) * 0.25);
    const lean = rr.range(0.05, 0.2) + (i / n) * 0.18;
    const w = rr.range(0.015, 0.024);
    const ca = Math.cos(a), sa = Math.sin(a);
    const face = a + rr.range(-0.9, 0.9);
    const fx = -Math.sin(face) * w, fz = Math.cos(face) * w;
    const tone = rr.range(0.88, 1.12);
    const pt = (t: number): V3 => [ca * (r + lean * t * t), h * (t - 0.12 * t * t * (lean / 0.3)), sa * (r + lean * t * t)];
    const c = (t: number): V3 => {
      const k = (0.62 + 0.62 * t) * tone;
      return [k * (1 + 0.14 * t), k * (1 + 0.04 * t), k * (0.92 - 0.1 * t)];
    };
    const N: V3 = [ca * 0.25, 1, sa * 0.25];
    const [p0, p1, p2] = [pt(0), pt(0.55), pt(1)];
    const A = m.at([p0[0] - fx, 0, p0[2] - fz], N, 0, 0, c(0)), B = m.at([p0[0] + fx, 0, p0[2] + fz], N, 0, 0, c(0));
    const C = m.at([p1[0] + fx * 0.85, p1[1], p1[2] + fz * 0.85], N, 0, 0, c(0.55)), D = m.at([p1[0] - fx * 0.85, p1[1], p1[2] - fz * 0.85], N, 0, 0, c(0.55));
    const E = m.at(p2, N, 0, 0, c(1));
    m.tri(A, B, C);
    m.tri(A, C, D);
    m.tri(D, C, E);
  }
  return m.build();
}

// ------------------------------------------------------------------ цветы

const STEM: V3 = [0.2, 0.42, 0.12];
const STEM2: V3 = [0.32, 0.56, 0.16];

/** Стебель с лёгким изгибом и парой листьев; возвращает точку головки. */
function stalk(m: Mesher, h: number, bend: number, leaves: number, rr: Rng): V3 {
  const pt = (t: number): V3 => [bend * t * t, h * t, 0];
  const ring = (t: number, r: number, c: V3) => [0, 1, 2].map((k) => {
    const a = (k / 3) * Math.PI * 2, p = pt(t);
    return m.at([p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r], [Math.cos(a), 0.6, Math.sin(a)], 0, 0, c);
  });
  const R = [ring(0, 0.013, STEM), ring(0.5, 0.011, STEM), ring(1, 0.009, STEM2)];
  for (let j = 0; j < 2; j++)
    for (let k = 0; k < 3; k++) {
      const k1 = (k + 1) % 3;
      m.tri(R[j][k], R[j + 1][k], R[j + 1][k1]);
      m.tri(R[j][k], R[j + 1][k1], R[j][k1]);
    }
  for (let i = 0; i < leaves; i++) {
    const a = i * 2.3 + rr.range(0, 1), y = h * rr.range(0.12, 0.4), l = rr.range(0.1, 0.15), w = 0.026;
    const ca = Math.cos(a), sa = Math.sin(a);
    const A = m.at([0, y, 0], [0, 1, 0], 0, 0, STEM);
    const B = m.at([ca * l * 0.5 - sa * w, y + l * 0.42, sa * l * 0.5 + ca * w], [0, 1, 0], 0, 0, STEM2);
    const C = m.at([ca * l * 0.5 + sa * w, y + l * 0.42, sa * l * 0.5 - ca * w], [0, 1, 0], 0, 0, STEM2);
    const D = m.at([ca * l, y + l * 0.5, sa * l], [0, 1, 0], 0, 0, [0.42, 0.66, 0.2]);
    m.tri(A, B, C);
    m.tri(C, B, D);
  }
  return pt(1);
}

/** Лепестки кругом: каждый — ромбик с прогибом; `up` — насколько чашечка закрыта. */
function petals(m: Mesher, c: V3, n: number, L: number, W: number, up: number, turn: number, dark: number, light: number) {
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const P = (d: number, s: number, y: number): V3 => [c[0] + ca * d - sa * s, c[1] + y, c[2] + sa * d + ca * s];
    const N: V3 = [ca * (0.3 + up * 0.3), 1, sa * (0.3 + up * 0.3)];
    const A = m.at(P(0.008, 0, 0), N, 0, 0, [dark, dark, dark], 1);
    const B = m.at(P(L * 0.62, W, L * up * 0.45), N, 0, 0, [light * 0.94, light * 0.94, light * 0.94], 1);
    const C = m.at(P(L * 0.62, -W, L * up * 0.45), N, 0, 0, [light * 0.88, light * 0.88, light * 0.88], 1);
    const D = m.at(P(L, 0, L * up * 0.85 - L * 0.06), N, 0, 0, [light, light, light], 1);
    m.tri(A, B, C);
    m.tri(C, B, D);
  }
}

/** Серединка цветка — приплюснутый купол. */
function eye(m: Mesher, c: V3, r: number, h: number, lo: V3, hi: V3) {
  const top = m.at([c[0], c[1] + h, c[2]], [0, 1, 0], 0, 0, hi);
  const ring = [0, 1, 2, 3, 4, 5].map((k) => {
    const a = (k / 6) * Math.PI * 2;
    return m.at([c[0] + Math.cos(a) * r, c[1] + h * 0.2, c[2] + Math.sin(a) * r], [Math.cos(a), 0.8, Math.sin(a)], 0, 0, lo);
  });
  ring.forEach((q, k) => m.tri(top, ring[(k + 1) % 6], q));
}

/** Ромашка, мак и люпин: стебель, листья и головка — одна форма; цветом экземпляра красятся только лепестки (`tint`). */
export function flowerGeo(kind: 0 | 1 | 2): THREE.BufferGeometry {
  const rr = new Rng(kind * 31 + 5);
  const m = new Mesher();
  if (kind === 0) {
    const c = stalk(m, 0.36, 0.04, 2, rr);
    petals(m, c, 11, 0.105, 0.021, 0.16, 0, 0.72, 1.08);
    eye(m, [c[0], c[1] + 0.004, c[2]], 0.034, 0.024, [0.86, 0.5, 0.06], [1.0, 0.8, 0.16]);
  } else if (kind === 1) {
    const c = stalk(m, 0.34, -0.05, 2, rr);
    petals(m, c, 4, 0.1, 0.062, 0.75, 0.4, 0.55, 1.0);
    petals(m, [c[0], c[1] + 0.006, c[2]], 4, 0.088, 0.054, 1.05, 0.4 + Math.PI / 4, 0.4, 1.12);
    eye(m, [c[0], c[1] + 0.01, c[2]], 0.02, 0.03, [0.1, 0.09, 0.07], [0.32, 0.36, 0.14]);
  } else {
    const h = 0.46;
    stalk(m, h, 0.02, 3, rr);
    // Колос: мелкие цветки по спирали, к верхушке — мельче и светлее
    const n = 17;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const a = i * 2.4, y = 0.17 + t * 0.31, r = 0.043 * (1 - t * 0.72), s = 0.034 * (1 - t * 0.55);
      const ca = Math.cos(a), sa = Math.sin(a), k = 0.7 + 0.42 * t;
      const N: V3 = [ca, 0.7, sa];
      const A = m.at([ca * 0.008, y - s * 0.4, sa * 0.008], N, 0, 0, [k * 0.7, k * 0.7, k * 0.7], 1);
      const B = m.at([ca * r - sa * s, y + s * 0.3, sa * r + ca * s], N, 0, 0, [k, k, k], 1);
      const C = m.at([ca * r + sa * s, y + s * 0.3, sa * r - ca * s], N, 0, 0, [k * 0.92, k * 0.92, k * 0.92], 1);
      const D = m.at([ca * (r + s * 0.5), y + s * 1.05, sa * (r + s * 0.5)], N, 0, 0, [k * 1.12, k * 1.12, k * 1.12], 1);
      m.tri(A, B, C);
      m.tri(C, B, D);
    }
  }
  return m.build(true);
}

/** Мухомор: выпуклая шляпка с белыми хлопьями, пластинки снизу, юбочка на ножке (`tint` — только шляпка). */
export function mushroomGeo(): THREE.BufferGeometry {
  const m = new Mesher();
  const n = DETAIL.level >= 3 ? 14 : 10;
  const lathe = (pr: [number, number, V3, number][], flip = false) => {
    const rows = pr.map(([r, y, c, t], j) => {
      const [r0, h0] = pr[Math.max(0, j - 1)], [r1, h1] = pr[Math.min(pr.length - 1, j + 1)];
      const nr = h1 - h0, ny = r0 - r1;
      return Array.from({ length: n }, (_, k) => {
        const a = (k / n) * Math.PI * 2;
        return m.at([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a) * nr, ny, Math.sin(a) * nr], 0, 0, c, t);
      });
    });
    for (let j = 0; j < rows.length - 1; j++)
      for (let k = 0; k < n; k++) {
        const k1 = (k + 1) % n;
        const [A, B, C, D] = [rows[j][k], rows[j][k1], rows[j + 1][k1], rows[j + 1][k]];
        if (flip) m.tri(A, B, C), m.tri(A, C, D);
        else m.tri(A, C, B), m.tri(A, D, C);
      }
  };
  const W: V3 = [0.95, 0.9, 0.78], G: V3 = [0.8, 0.72, 0.56];
  lathe([[0.075, 0, G, 0], [0.058, 0.03, W, 0], [0.045, 0.1, W, 0], [0.043, 0.17, W, 0]]);
  lathe([[0.082, 0.115, W, 0], [0.047, 0.14, W, 0]]); // юбочка
  lathe([[0.158, 0.16, [0.62, 0.52, 0.38], 0], [0.03, 0.178, [0.42, 0.34, 0.24], 0]]); // пластинки
  const cap: [number, number][] = [[0.158, 0.16], [0.17, 0.178], [0.16, 0.215], [0.125, 0.258], [0.07, 0.288], [0.001, 0.298]];
  lathe(cap.map(([r, y], j) => [r, y, [0.82 + j * 0.05, 0.82 + j * 0.05, 0.82 + j * 0.05] as V3, 1]));
  // Хлопья — низкие шестигранные бляшки по поверхности шляпки
  const rr = new Rng(9);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4 + rr.range(-0.2, 0.2), t = i === 0 ? 0.04 : Math.sqrt(i / 11);
    const r = 0.15 * t, y = 0.298 - 0.012 * t - 0.085 * t * t * t * t - 0.05 * t * t;
    const N: V3 = [Math.cos(a) * t, 1.15 - t * 0.55, Math.sin(a) * t];
    const nv = new THREE.Vector3(...N).normalize();
    const u = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), v = new THREE.Vector3().crossVectors(nv, u);
    const s = rr.range(0.013, 0.024);
    const o = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const mid = o.clone().addScaledVector(nv, 0.012);
    const c = m.at([mid.x, mid.y, mid.z], N, 0, 0, [1, 0.97, 0.88]);
    const ring = [0, 1, 2, 3, 4].map((k) => {
      const b = (k / 5) * Math.PI * 2, q = o.clone().addScaledVector(u, Math.cos(b) * s).addScaledVector(v, Math.sin(b) * s * 1.1).addScaledVector(nv, 0.002);
      return m.at([q.x, q.y, q.z], N, 0, 0, [0.86, 0.82, 0.7]);
    });
    ring.forEach((q, k) => m.tri(c, q, ring[(k + 1) % 5]));
  }
  return m.build(true);
}

/** Веточка куста с соцветиями или ягодами: по поверхности комков (`bl` — шары куста). */
export function bushBeads(bl: [number, number, number, number][], berry: boolean, seed = 4): THREE.BufferGeometry {
  const rr = new Rng(seed);
  const m = new Mesher();
  const N = berry ? 16 : 13;
  for (let i = 0, tries = 0; i < N && tries < 400; tries++) {
    const [bx, by, bz, br] = bl[i % bl.length];
    const d = new THREE.Vector3(rr.range(-1, 1), rr.range(-0.1, 1), rr.range(-1, 1)).normalize();
    const p = new THREE.Vector3(bx, by, bz).addScaledVector(d, br * 1.1);
    if (p.y < 0.2 || bl.some(([x, y, z, r], j) => j !== i % bl.length && Math.hypot(p.x - x, p.y - y, p.z - z) < r * 1.02)) continue;
    i++;
    const u = new THREE.Vector3(0, 1, 0).cross(d).normalize(), v = new THREE.Vector3().crossVectors(d, u);
    const P = (a: number, b: number, c: number): V3 => [p.x + u.x * a + v.x * b + d.x * c, p.y + u.y * a + v.y * b + d.y * c, p.z + u.z * a + v.z * b + d.z * c];
    if (berry) {
      // Гроздь из трёх ягод — восьмигранники со сглаженными нормалями
      for (let q = 0; q < 3; q++) {
        const a = q * 2.1 + i, o = [Math.cos(a) * 0.034, Math.sin(a) * 0.034], r = rr.range(0.026, 0.034);
        const c = new THREE.Vector3(...P(o[0], o[1], 0.02));
        const vs = ([[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]] as V3[]).map((n) => m.at([c.x + n[0] * r, c.y + n[1] * r, c.z + n[2] * r], n, 0, 0, n[1] > 0 ? [1.25, 1.25, 1.25] : [0.75, 0.75, 0.75], 1));
        for (const [x, y, z] of [[0, 1, 2], [1, 3, 2], [3, 4, 2], [4, 0, 2], [1, 0, 5], [3, 1, 5], [4, 3, 5], [0, 4, 5]]) m.tri(vs[x], vs[y], vs[z]);
      }
    } else {
      // Соцветие: пять широких лепестков и жёлтая серединка
      const L = rr.range(0.06, 0.085), W = L * 0.42, t0 = rr.range(0, 6);
      for (let k = 0; k < 5; k++) {
        const a = t0 + (k / 5) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const nn: V3 = [d.x + 0.2 * u.x * ca, d.y + 0.35, d.z + 0.2 * u.z * ca];
        const A = m.at(P(0, 0, 0.012), nn, 0, 0, [0.7, 0.7, 0.7], 1);
        const B = m.at(P(ca * L * 0.65 - sa * W, sa * L * 0.65 + ca * W, 0.03), nn, 0, 0, [1, 1, 1], 1);
        const C = m.at(P(ca * L * 0.65 + sa * W, sa * L * 0.65 - ca * W, 0.03), nn, 0, 0, [0.94, 0.94, 0.94], 1);
        const D = m.at(P(ca * L, sa * L, 0.024), nn, 0, 0, [1.1, 1.1, 1.1], 1);
        m.tri(A, B, C);
        m.tri(C, B, D);
      }
      const q = [0, 1, 2, 3].map((k) => m.at(P(Math.cos(k * 1.571) * 0.014, Math.sin(k * 1.571) * 0.014, 0.034), [d.x, d.y, d.z], 0, 0, [0.95, 0.7, 0.14]));
      m.tri(q[0], q[1], q[2]);
      m.tri(q[0], q[2], q[3]);
    }
  }
  return m.build(true);
}

/** Материал цветов и грибов: цвет экземпляра ложится только туда, где `tint` = 1. */
export function tintToon(sway: number): THREE.MeshStandardMaterial {
  const m = swayToon(0xffffff, sway, { vertexColors: true, side: THREE.DoubleSide, roughness: 0.75 });
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.vertexShader = 'attribute float tint;\n' + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n  vColor.xyz = mix(color.xyz, vColor.xyz, tint);\n#endif');
  };
  m.customProgramCacheKey = () => `tint${sway}`;
  return m;
}

/** Опавший лист: овал с острым концом, черешком и сгибом по жилке. */
export function fallenLeaf(): THREE.BufferGeometry {
  const m = new Mesher();
  const P: [number, number][] = [[-0.075, 0.004], [-0.035, 0.036], [0.02, 0.042], [0.085, 0]];
  const mid = [-0.075, -0.035, 0.02, 0.085].map((x, i) => m.at([x, 0.004, 0], [0, 1, 0], 0, 0, [0.72 + i * 0.05, 0.72 + i * 0.05, 0.7]));
  for (const s of [1, -1]) {
    const e = P.map(([x, z]) => m.at([x, 0.004 + Math.abs(z) * 0.45, z * s], [0, 1, -s * 0.35], 0, 0, [1, 1, 0.95]));
    for (let i = 0; i < 3; i++) {
      m.tri(mid[i], e[i], e[i + 1]);
      m.tri(mid[i], e[i + 1], mid[i + 1]);
    }
  }
  const [a, b, c] = [m.at([-0.072, 0.004, 0.003], [0, 1, 0], 0, 0, [0.6, 0.5, 0.4]), m.at([-0.072, 0.004, -0.003], [0, 1, 0], 0, 0, [0.6, 0.5, 0.4]), m.at([-0.115, 0.012, 0.004], [0, 1, 0], 0, 0, [0.6, 0.5, 0.4])];
  m.tri(a, b, c);
  return m.build();
}

/** Крыло бабочки: верхняя и нижняя доля одним листом; тёмный край и светлое пятно — в вершинах. */
export function butterflyWing(side: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.02);
  s.bezierCurveTo(0.04, -0.15, 0.19, -0.2, 0.2, -0.13);
  s.bezierCurveTo(0.21, -0.06, 0.15, -0.02, 0.1, 0.0);
  s.bezierCurveTo(0.17, 0.02, 0.15, 0.13, 0.08, 0.13);
  s.bezierCurveTo(0.03, 0.12, 0.01, 0.05, 0, 0.02);
  const outline = s.getPoints(7);
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c0 = [0.055, -0.015];
  pos.push(c0[0] * side, 0, c0[1]);
  col.push(1, 1, 1);
  for (const k of [0.72, 1]) for (const p of outline) {
    pos.push((c0[0] + (p.x - c0[0]) * k) * side, 0, c0[1] + (p.y - c0[1]) * k);
    const v = k < 1 ? 0.92 : 0.12;
    col.push(v, v, v);
  }
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(0, 1 + i, 1 + j, 1 + i, 1 + n + i, 1 + n + j, 1 + i, 1 + n + j, 1 + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Цвета посадок заданы «на глаз» (sRGB) — в вершинах они нужны линейными. */
function painted(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const c = g.attributes.color as THREE.BufferAttribute, q = new THREE.Color();
  for (let i = 0; i < c.count; i++) {
    q.setRGB(c.getX(i), c.getY(i), c.getZ(i), THREE.SRGBColorSpace);
    c.setXYZ(i, q.r, q.g, q.b);
  }
  return g;
}

/** Куст пшеницы: наклонённые в одну сторону стебли, зернистые колосья с остями, пара сухих листьев. */
export function wheatGeo(seed: number): THREE.BufferGeometry {
  const rr = new Rng(seed * 17 + 3);
  const m = new Mesher();
  const rich = DETAIL.level >= 2;
  const n = [4, 5, 8][DETAIL.level - 1];
  for (let i = 0; i < n; i++) {
    const a = rr.range(0, 6.28), d = Math.sqrt(rr.next()) * 0.15, h = rr.range(0.55, 0.78);
    const x0 = Math.cos(a) * d, z0 = Math.sin(a) * d;
    const lx = 0.1 + rr.range(-0.06, 0.08), lz = rr.range(-0.07, 0.07);
    const P = (t: number): V3 => [x0 + lx * t * t, h * t, z0 + lz * t * t];
    const tube = (t0: number, t1: number, r0: number, r1: number, c0: V3, c1: V3) => {
      const A = P(t0), B = P(t1), ids: number[] = [];
      for (const [q, r, c] of [[A, r0, c0], [B, r1, c1]] as [V3, number, V3][])
        for (let k = 0; k < 3; k++) {
          const b = (k / 3) * 6.283 + i, s: V3 = [Math.cos(b), 0.25, Math.sin(b)];
          ids.push(m.at([q[0] + s[0] * r, q[1], q[2] + s[2] * r], s, 0, 0, c));
        }
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3;
        m.tri(ids[k], ids[k + 3], ids[j]);
        m.tri(ids[j], ids[k + 3], ids[j + 3]);
      }
    };
    const straw: V3 = [0.72, 0.52, 0.2], gold: V3 = [0.95, 0.7, 0.26], pale: V3 = [1, 0.84, 0.42];
    tube(0, 0.62, 0.011, 0.009, [0.5, 0.42, 0.16], straw);
    // Колос: два-три вздутия зёрен
    const g = DETAIL.level;
    for (let k = 0; k < g; k++) {
      const t0 = 0.6 + (k * 0.4) / g, t1 = 0.6 + ((k + 1) * 0.4) / g;
      tube(t0, (t0 + t1) / 2, 0.012, (k ? 0.031 : 0.029) - k * 0.005, straw, gold);
      tube((t0 + t1) / 2, t1, (k ? 0.031 : 0.029) - k * 0.005, k === g - 1 ? 0.002 : 0.012, gold, pale);
    }
    if (rich) for (let k = 0; k < DETAIL.level - 1; k++) {
      const b = P(0.92), q = k * 2.1 + i;
      const v = [m.at([b[0] - 0.005, b[1], b[2]], [0, 0.5, 1], 0, 0, pale), m.at([b[0] + 0.005, b[1], b[2]], [0, 0.5, 1], 0, 0, pale), m.at([b[0] + Math.cos(q) * 0.05 + 0.03, b[1] + 0.13, b[2] + Math.sin(q) * 0.05], [0, 0.5, 1], 0, 0, pale)];
      m.tri(v[0], v[1], v[2]);
    }
  }
  return painted(m.build());
}

/** Кочан: светлая сердцевина и отогнутые листья с жилкой. */
export function cabbageGeo(seed: number): THREE.BufferGeometry {
  const rr = new Rng(seed * 11 + 5);
  const m = new Mesher();
  const leaves = [6, 7, 10][DETAIL.level - 1];
  // Сердцевина — купол
  const R = DETAIL.level >= 3 ? 5 : 3, S = DETAIL.level >= 3 ? 10 : 8;
  const us = DETAIL.level >= 3 ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];
  const ids: number[][] = [];
  for (let j = 0; j <= R; j++) {
    const row: number[] = [], t = (j / R) * Math.PI * 0.55;
    for (let i = 0; i < S; i++) {
      const a = (i / S) * 6.283, k = 0.125 * (1 + 0.06 * Math.sin(a * 3 + j));
      const nn: V3 = [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)];
      const v = 0.75 + 0.25 * Math.sin(a * 5 + j * 2);
      row.push(m.at([nn[0] * k, 0.13 + nn[1] * k * 0.95, nn[2] * k], nn, 0, 0, [0.52 * v, 0.76 * v, 0.36 * v]));
    }
    ids.push(row);
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) {
    const q = (i + 1) % S;
    m.tri(ids[j][i], ids[j][q], ids[j + 1][i]);
    m.tri(ids[j][q], ids[j + 1][q], ids[j + 1][i]);
  }
  for (let l = 0; l < leaves; l++) {
    const outer = l >= leaves / 2, a = l * 2.4 + rr.range(-0.2, 0.2);
    const len = outer ? 0.27 : 0.17, w = outer ? 0.12 : 0.1, up = outer ? 0.12 : 0.24;
    const c = Math.cos(a), s = Math.sin(a);
    const at = (t: number, u: number): V3 => {
      const r = 0.05 + len * t, y = 0.05 + up * Math.sin(t * Math.PI * (outer ? 0.78 : 0.62)) + Math.abs(u) * 0.05 + 0.018 * Math.sin(u * 9 + t * 7);
      const side = u * w * Math.sin(Math.min(1, 0.18 + t * 1.05) * Math.PI * 0.86 + 0.25);
      return [c * r - s * side, y, s * r + c * side];
    };
    const grid: number[][] = [];
    for (let j = 0; j <= 3; j++) grid.push(us.map((u) => {
      const rib = u === 0 ? 1.5 : 1, k = (outer ? 0.72 : 0.95) * (0.8 + 0.2 * (j / 3));
      return m.at(at(j / 3, u), [c * 0.3, 1, s * 0.3], 0, 0, [0.4 * k * rib, 0.68 * k * (rib > 1 ? 1.2 : 1), 0.34 * k * rib]);
    }));
    for (let j = 0; j < 3; j++) for (let i = 0; i < us.length - 1; i++) {
      const [p, q, x, y] = [grid[j][i], grid[j][i + 1], grid[j + 1][i], grid[j + 1][i + 1]];
      m.tri(p, q, x);
      m.tri(q, y, x);
      m.tri(p, x, q);
      m.tri(q, x, y);
    }
  }
  return painted(m.build());
}

/** Тыква: дольки, ямка у хвостика, хвостик крючком. */
export function pumpkinGeo(): THREE.BufferGeometry {
  const m = new Mesher();
  const N = DETAIL.level >= 2 ? 32 : 14, R = DETAIL.level >= 2 ? 10 : 6;
  const P = (a: number, t: number): V3 => {
    const lobe = 1 - 0.13 * Math.pow(Math.abs(Math.sin(a * 4)), 3) * Math.sin(t);
    const r = 0.2 * Math.sin(t) * lobe, dip = 0.05 * Math.exp(-((t / 0.42) ** 2));
    return [Math.cos(a) * r, 0.14 + 0.135 * Math.cos(t) - dip, Math.sin(a) * r];
  };
  const ids: number[][] = [];
  for (let j = 0; j <= R; j++) {
    const t = 0.02 + (j / R) * 3.08;
    ids.push(Array.from({ length: N }, (_, i) => {
      const a = (i / N) * 6.283, e = 0.03, [p, q, s] = [P(a, t), P(a + e, t), P(a, Math.min(3.13, t + e))];
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [s[0] - p[0], s[1] - p[1], s[2] - p[2]];
      const n: V3 = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
      const g = Math.pow(Math.abs(Math.sin(a * 4)), 3), k = 1 - 0.28 * g;
      const o = n[0] * p[0] + n[1] * (p[1] - 0.14) + n[2] * p[2] < 0 ? -1 : 1;
      return m.at(p, [n[0] * o, n[1] * o, n[2] * o], 0, 0, [0.95 * k, 0.45 * k * (1 - 0.15 * g), 0.09]);
    }));
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) {
    const q = (i + 1) % N;
    m.tri(ids[j][i], ids[j][q], ids[j + 1][i]);
    m.tri(ids[j][q], ids[j + 1][q], ids[j + 1][i]);
  }
  const st: [number, number, number][] = [[0, 0.21, 0.026], [0.005, 0.28, 0.018], [0.045, 0.32, 0.014]];
  const rows = st.map(([x, y, r]) => Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * 6.283;
    return m.at([x + Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a), 0.2, Math.sin(a)], 0, 0, [0.34, 0.4, 0.14]);
  }));
  for (let j = 0; j < 2; j++) for (let i = 0; i < 5; i++) {
    const q = (i + 1) % 5;
    m.tri(rows[j][i], rows[j + 1][i], rows[j][q]);
    m.tri(rows[j][q], rows[j + 1][i], rows[j + 1][q]);
  }
  return painted(m.build());
}

/** Ботва: пучок узких листьев (морковь — перистые, лук — трубки); над землёй виден корнеплод. */
export function topsGeo(kind: 'carrot' | 'onion', seed: number): THREE.BufferGeometry {
  const rr = new Rng(seed * 7 + 2);
  const m = new Mesher();
  const n = DETAIL.level >= 2 ? (kind === 'carrot' ? 9 : 7) : 4;
  const blade = (p0: V3, p1: V3, w: number, c0: V3, c1: V3) => {
    const dx = p1[0] - p0[0], dz = p1[2] - p0[2], l = Math.hypot(dx, dz) || 1;
    const sx = (-dz / l) * w, sz = (dx / l) * w, mid: V3 = [(p0[0] + p1[0]) / 2 - dx * 0.12, (p0[1] + p1[1]) / 2 + 0.03, (p0[2] + p1[2]) / 2 - dz * 0.12];
    const N: V3 = [dx * 0.4, 1, dz * 0.4];
    const v = [m.at([p0[0] - sx * 0.5, p0[1], p0[2] - sz * 0.5], N, 0, 0, c0), m.at([p0[0] + sx * 0.5, p0[1], p0[2] + sz * 0.5], N, 0, 0, c0), m.at([mid[0] - sx, mid[1], mid[2] - sz], N, 0, 0, c1), m.at([mid[0] + sx, mid[1], mid[2] + sz], N, 0, 0, c1), m.at(p1, N, 0, 0, c1)];
    for (const [a, b, c] of [[0, 1, 2], [1, 3, 2], [2, 3, 4]]) {
      m.tri(v[a], v[b], v[c]);
      m.tri(v[a], v[c], v[b]);
    }
  };
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rr.range(-0.2, 0.2), r = kind === 'carrot' ? rr.range(0.1, 0.17) : rr.range(0.04, 0.09), h = kind === 'carrot' ? rr.range(0.2, 0.32) : rr.range(0.3, 0.42);
    const tip: V3 = [Math.cos(a) * r, 0.14 + h, Math.sin(a) * r];
    blade([0, 0.14, 0], tip, kind === 'carrot' ? 0.012 : 0.017, [0.2, 0.42, 0.14], kind === 'carrot' ? [0.32, 0.62, 0.2] : [0.36, 0.66, 0.34]);
    if (kind === 'carrot') for (let k = 1; k <= 4; k++) for (const s of [-1, 1]) {
      const t = 0.35 + k * 0.15, q: V3 = [tip[0] * t, 0.14 + h * t + 0.02, tip[2] * t];
      const b = a + s * 1.0, e = 0.055 * (1.2 - t * 0.6);
      blade(q, [q[0] + Math.cos(b) * e, q[1] + 0.03, q[2] + Math.sin(b) * e], 0.015, [0.26, 0.54, 0.18], [0.42, 0.74, 0.28]);
    }
  }
  const c: V3 = kind === 'carrot' ? [0.92, 0.42, 0.1] : [0.86, 0.7, 0.5], S = 9;
  const rows = ([[0.04, 0.12], [0.046, 0.145], [0.03, 0.17], [0, 0.175]] as const).map(([r, y]) => Array.from({ length: S }, (_, i) => {
    const a = (i / S) * 6.283;
    return m.at([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a), 0.7, Math.sin(a)], 0, 0, c);
  }));
  for (let j = 0; j < 3; j++) for (let i = 0; i < S; i++) {
    const q = (i + 1) % S;
    m.tri(rows[j][i], rows[j + 1][i], rows[j][q]);
    m.tri(rows[j][q], rows[j + 1][i], rows[j + 1][q]);
  }
  return painted(m.build());
}

/** Цветы в ящике под окном: шапка листвы, соцветия с пятью лепестками, пара плетей свисает через край. Ящик вдоль x, верх в нуле. */
export function boxFlowers(w: number, seed: number): THREE.BufferGeometry {
  const rr = new Rng(seed * 13 + 1);
  const m = new Mesher();
  const rich = DETAIL.level >= 2;
  const pals: [V3, V3][] = [[[0.86, 0.12, 0.16], [0.98, 0.5, 0.55]], [[0.95, 0.42, 0.62], [1, 0.82, 0.9]], [[0.98, 0.96, 0.92], [1, 0.86, 0.4]], [[0.98, 0.72, 0.16], [0.9, 0.36, 0.1]], [[0.55, 0.34, 0.85], [0.86, 0.74, 1]]];
  const two = [pals[seed % 5], pals[(seed * 3 + 2) % 5]];
  const face = (c: V3, dir: V3, up: V3, L: number, W: number, c0: V3, c1: V3) => {
    // Лист-ромб: от c вдоль dir, изогнут по up
    const s: V3 = [dir[1] * up[2] - dir[2] * up[1], dir[2] * up[0] - dir[0] * up[2], dir[0] * up[1] - dir[1] * up[0]];
    const p = (t: number, q: number, u: number): V3 => [c[0] + dir[0] * L * t + s[0] * W * q + up[0] * u, c[1] + dir[1] * L * t + s[1] * W * q + up[1] * u, c[2] + dir[2] * L * t + s[2] * W * q + up[2] * u];
    const a = m.at(c, up, 0, 0, c0), b = m.at(p(0.55, 0.5, L * 0.12), up, 0, 0, c1), d = m.at(p(0.55, -0.5, L * 0.12), up, 0, 0, c1), e = m.at(p(1, 0, 0), up, 0, 0, c1);
    m.tri(a, b, d);
    m.tri(b, e, d);
    m.tri(a, d, b);
    m.tri(b, d, e);
  };
  const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const leaves = rich ? Math.round(w * 44) : 8;
  for (let i = 0; i < leaves; i++) {
    const x = rr.range(-w / 2, w / 2), z = rr.range(-0.05, 0.08), hang = i % 5 === 0;
    const dir = unit([rr.range(-1, 1), hang ? -0.9 : rr.range(0.3, 1.1), hang ? 0.7 : rr.range(-0.2, 1)]);
    const k = rr.range(0.75, 1.15);
    face([x, hang ? 0.02 : 0, hang ? 0.09 : z], dir, unit([-dir[0] * 0.3, 0.5, 1]), rr.range(0.07, 0.12), 0.055, [0.12 * k, 0.3 * k, 0.09 * k], [0.28 * k, 0.55 * k, 0.17 * k]);
  }
  const n = rich ? Math.round(w * 17) : Math.round(w * 6);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + ((i + 0.5) / n) * w + rr.range(-0.02, 0.02), low = i % 4 === 3;
    const c: V3 = [x, low ? rr.range(-0.06, 0) : rr.range(0.05, 0.13), low ? 0.13 : rr.range(0.03, 0.1)];
    const up = unit([rr.range(-0.35, 0.35), rr.range(0.3, 0.9), 1]);
    const t1 = unit([1, 0, -up[0]]), t2: V3 = [up[1] * t1[2] - up[2] * t1[1], up[2] * t1[0] - up[0] * t1[2], up[0] * t1[1] - up[1] * t1[0]];
    const [p0, p1] = two[i % 3 === 1 ? 1 : 0], R = rr.range(0.034, 0.046), np = rich ? 5 : 4;
    for (let k = 0; k < np; k++) {
      const a = (k / np) * 6.283 + i;
      const q = (ang: number, r: number, h: number): V3 => [0, 1, 2].map((d) => c[d] + (t1[d] * Math.cos(ang) + t2[d] * Math.sin(ang)) * r + up[d] * h) as V3;
      const o = m.at(c, up, 0, 0, [p1[0] * 0.9, p1[1] * 0.75, p1[2] * 0.5]);
      const b = m.at(q(a - 0.52, R * 0.85, 0.008), up, 0, 0, p0), e = m.at(q(a, R * 1.12, 0.004), up, 0, 0, p0), d = m.at(q(a + 0.52, R * 0.85, 0.008), up, 0, 0, p0);
      m.tri(o, b, e);
      m.tri(o, e, d);
    }
  }
  return painted(m.build());
}
