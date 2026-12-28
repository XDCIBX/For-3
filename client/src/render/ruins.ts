/**
 * Руины на острове: колонны с каннелюрами, базой и капителью — целые и обломанные, упавшие барабаны, расколотый круглый пол.
 * Каждая деталь — одна сетка с рельефом: швы между барабанами, сколы на рёбрах, мох и лишайник там, где задерживается вода.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '@game/shared';
import { DETAIL } from './detail';
import { fbm3, noise3 } from './sculpt';

const cache = new Map<string, THREE.BufferGeometry>();
const ss = THREE.MathUtils.smoothstep;
const TAU = Math.PI * 2;

const MOSS = new THREE.Color().setRGB(0.2, 0.4, 0.07), MOSS2 = new THREE.Color().setRGB(0.42, 0.62, 0.14);
const LICHEN = new THREE.Color(0xd8c98a), DAMP = new THREE.Color(0x8a9070);
const mc = new THREE.Color();

/** Ряд сетки: высота, радиус, квадратность (0 — круг, 1 — плита), глубина каннелюр, ломкость кромки, шов. */
interface Row { y: number; r: number; sq?: number; fl?: number; chip?: number; seam?: number; }

/** Тело вращения с рельефом: ряды снизу вверх, дно открыто (стоит на земле) или закрыто (cap0). */
function stoneBody(rows: Row[], N: number, flutes: number, seed: number, top: ((a: number, f: number) => number) | null, closeLow = false): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], dark: number[] = [], fresh: number[] = [], idx: number[] = [];
  const hi = DETAIL.level >= 2;
  const list: (Row & { f: number; cap?: number })[] = [];
  const first = rows[0], last = rows[rows.length - 1];
  if (closeLow) for (const f of [0.02, 0.35, 0.7, 0.95]) list.push({ ...first, f, cap: -1 });
  for (const r of rows) list.push({ ...r, f: 1 });
  for (const f of hi ? [0.94, 0.8, 0.62, 0.42, 0.22, 0.02] : [0.9, 0.5, 0.02]) list.push({ ...last, f, cap: 1 });
  list.forEach((R, j) => {
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * TAU, c = Math.cos(a), s = Math.sin(a);
      const box = 1 / Math.pow(Math.abs(c) ** 9 + Math.abs(s) ** 9, 1 / 9);
      let r = R.r * (1 + (box - 1) * (R.sq ?? 0));
      let y = R.y;
      const X = c * r, Z = s * r;
      let d = 0;
      if (R.fl && flutes) {
        const g = Math.sin(((a * flutes) / TAU % 1) * Math.PI);
        r -= 0.044 * R.fl * g;
        d += 0.42 * R.fl * g;
      }
      // Сколы: у рёбер плит и на гранях каннелюр камень выкрошился
      const bite = ss(fbm3(X * 2.1 + seed * 3.7, y * 2.6, Z * 2.1 + seed), 0.16, 0.42) * (R.chip ?? 0.25);
      r -= bite * 0.13;
      r += hi ? fbm3(X * 5 + seed, y * 5, Z * 5) * 0.022 + noise3(X * 17, y * 17, Z * 17 + seed) * 0.006 : 0;
      if (R.seam) { r -= 0.02 * R.seam; d += 0.75 * R.seam; }
      r *= R.f;
      let raw = bite * 0.5;
      if (top && !(R.cap && R.cap < 0)) {
        const t = top(a, R.f);
        if (R.cap || y > t - 0.02) {
          y = R.cap ? t + (hi ? fbm3(c * r * 6 + seed, seed, s * r * 6) * 0.13 : 0) - (R.f > 0.9 ? 0.015 : 0) : Math.min(y, t - 0.02);
          raw = Math.max(raw, R.cap ? 0.8 : 0.3);
        }
      } else if (R.cap === 1 && hi) y += fbm3(c * r * 3 + seed, 2, s * r * 3) * 0.02 + 0.012;
      pos.push(c * r, y, s * r);
      uv.push((i / N) * 3, R.cap ? y * 1.1 + R.f * R.r : y * 1.1);
      dark.push(d);
      fresh.push(raw);
      if (i < N && j) { const p = (j - 1) * (N + 1) + i, q = p + N + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Нормали на шве развёртки — общие
  const nm = g.attributes.normal as THREE.BufferAttribute, v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let j = 0; j < list.length; j++) {
    const p = j * (N + 1), q = p + N;
    v.fromBufferAttribute(nm, p).add(w.fromBufferAttribute(nm, q)).normalize();
    nm.setXYZ(p, v.x, v.y, v.z);
    nm.setXYZ(q, v.x, v.y, v.z);
  }
  g.userData.dark = dark;
  g.userData.fresh = fresh;
  return g;
}

/** Окраска камня: швы и желобки темнее, у земли сырость, на сколе светлее, сверху мох, на солнце лишайник. up — куда смотрит верх. */
export function weather(g: THREE.BufferGeometry, seed: number, moss: number, up = new THREE.Vector3(0, 1, 0), low = 0): THREE.BufferGeometry {
  const p = g.attributes.position, nm = g.attributes.normal, n = p.count;
  const none = new Array<number>(n).fill(0);
  const dark = (g.userData.dark as number[] | undefined) ?? none, fresh = (g.userData.fresh as number[] | undefined) ?? none;
  const col = new Float32Array(n * 3), c = new THREE.Color(), v = new THREE.Vector3(), N = new THREE.Vector3();
  const hi = DETAIL.level >= 2;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p, i);
    N.fromBufferAttribute(nm, i);
    const { x, y, z } = v, h = v.dot(up) - low, lift = N.dot(up);
    const spot = fbm3(x * 2.3 + seed, y * 2.3, z * 2.3);
    c.setRGB(1, 1, 1).multiplyScalar(0.84 + 0.34 * spot + 0.14 * fresh[i]);
    // Потёки сверху вниз
    c.multiplyScalar(1 - 0.34 * Math.max(0, noise3(x * 6 + seed, y * 0.6, z * 6)));
    c.lerp(DAMP, 0.55 * (1 - ss(h + spot * 0.25, 0.0, 0.5)));
    c.multiplyScalar(1 - Math.min(0.78, dark[i] * 1.05));
    c.multiplyScalar(0.72 + 0.28 * ss(h, -0.05, 0.3));
    if (hi) c.lerp(LICHEN, 0.42 * ss(fbm3(x * 4.1, y * 4.1 + seed, z * 4.1) + 0.2 * noise3(x * 19, y * 19, z * 19), 0.34, 0.5));
    const m = ss(lift * 0.85 + (0.5 * spot + 0.2 * noise3(x * 12, y * 12, z * 12 + seed)) + (h < 0.35 ? 0.3 * (1 - h / 0.35) : 0) + dark[i] * 0.12, 1.22 - moss * 0.6, 1.42 - moss * 0.6);
    mc.copy(MOSS).lerp(MOSS2, 0.5 + 0.8 * noise3(x * 8 + 4, y * 8, z * 8));
    c.lerp(mc, m * 0.94);
    if (m > 0.3 && hi) p.setXYZ(i, x + N.x * 0.014 * m, y + N.y * 0.018 * m, z + N.z * 0.014 * m);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.userData = {};
  return g;
}

/**
 * Тёсаный блок w × h × d со скруглёнными рёбрами, сколами и неровной поверхностью; bend — куда ложится точка (клин свода, наклон).
 * Швов между гранями нет: вершины общие, нормали сглажены по фаске.
 */
export function blockGeo(w: number, h: number, d: number, seed: number, o: { bevel?: number; rough?: number; bend?: (v: THREE.Vector3) => void } = {}): THREE.BufferGeometry {
  const hi = DETAIL.level >= 2, B = o.bevel ?? 0.05;
  const cells = (l: number) => (hi ? Math.max(4, Math.min(9, Math.round(l / (DETAIL.level > 2 ? 0.1 : 0.14)) + 2)) : 3);
  const n = [cells(w), cells(h), cells(d)], H = [w / 2, h / 2, d / 2];
  const box = new THREE.BoxGeometry(1, 1, 1, n[0], n[1], n[2]);
  box.deleteAttribute('uv');
  box.deleteAttribute('normal');
  const g = mergeVertices(box, 1e-4);
  const p = g.attributes.position, v = new THREE.Vector3(), inn = new THREE.Vector3(), dir = new THREE.Vector3();
  const dark: number[] = [], fresh: number[] = [], uv: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const c = [p.getX(i), p.getY(i), p.getZ(i)].map((t, k) => {
      const j = Math.round((t + 0.5) * n[k]);
      return j === 0 ? -H[k] : j === n[k] ? H[k] : -H[k] + B + ((j - 1) / (n[k] - 2)) * (2 * H[k] - 2 * B);
    });
    v.set(c[0], c[1], c[2]);
    inn.set(...(c.map((t, k) => THREE.MathUtils.clamp(t, -H[k] + B, H[k] - B)) as [number, number, number]));
    dir.subVectors(v, inn);
    const edge = dir.length() / B;
    v.copy(inn).addScaledVector(dir.normalize(), B);
    // Скол: угол или ребро крошится глубже, чем грань
    const bite = ss(fbm3(v.x * 2.4 + seed * 5.3, v.y * 2.4 + seed, v.z * 2.4), 0.1, 0.4) * ss(edge, 1.1, 1.6);
    v.addScaledVector(inn.clone().normalize(), -bite * 0.12);
    if (hi) v.addScaledVector(dir, (fbm3(v.x * 5 + seed * 3, v.y * 5, v.z * 5 + seed) * 0.05 + noise3(v.x * 16, v.y * 16 + seed, v.z * 16) * 0.008) * (o.rough ?? 1));
    uv.push((v.x + v.z) * 0.9 + seed * 0.3, (v.y + v.z * 0.5) * 0.9);
    dark.push(0);
    fresh.push(bite * 0.8);
    o.bend?.(v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.userData = { dark, fresh };
  return g;
}

const seg = () => [0, 16, 48, 80][DETAIL.level];
const flutesOf = () => (DETAIL.level >= 2 ? 16 : 0);

/** Ствол: ряды с шагом, швы барабанов каждые 0,62. */
function shaftRows(y0: number, y1: number, r0: number, r1: number): Row[] {
  const out: Row[] = [];
  const hi = DETAIL.level >= 2;
  const n = Math.max(2, Math.round((y1 - y0) / (hi ? 0.16 : 0.6)));
  const ys: [number, number][] = [];
  for (let i = 0; i <= n; i++) ys.push([y0 + ((y1 - y0) * i) / n, 0]);
  if (hi) for (let y = y0 + 0.62; y < y1 - 0.2; y += 0.62) ys.push([y - 0.022, 0.12], [y, 1], [y + 0.022, 0.12]);
  ys.sort((a, b) => a[0] - b[0]);
  for (const [y, seam] of ys) {
    const t = (y - y0) / (y1 - y0);
    // Энтазис: лёгкая припухлость ниже середины; каннелюры сходят на нет у концов
    out.push({ y, r: r0 + (r1 - r0) * t + 0.018 * Math.sin(Math.PI * Math.min(1, t * 1.15)), fl: ss(t, 0, 0.06) * (1 - ss(t, 0.95, 1)), chip: 0.3, seam });
  }
  return out;
}

const BASE: Row[] = [
  { y: -0.06, r: 0.56, sq: 1, chip: 0.7 }, { y: 0.03, r: 0.565, sq: 1, chip: 0.8 }, { y: 0.17, r: 0.565, sq: 1, chip: 0.9 }, { y: 0.21, r: 0.55, sq: 1, chip: 0.9 },
  { y: 0.222, r: 0.52, sq: 0.6, seam: 0.4 }, { y: 0.24, r: 0.52 }, { y: 0.28, r: 0.55, chip: 0.5 }, { y: 0.33, r: 0.55, chip: 0.5 }, { y: 0.37, r: 0.522 }, { y: 0.385, r: 0.495, seam: 0.5 }, { y: 0.41, r: 0.5 }, { y: 0.44, r: 0.48 },
];

/** Целая колонна высотой до верха капители h + 0,6. */
export function columnGeo(h: number, seed: number, moss: number): THREE.BufferGeometry {
  const key = `col|${DETAIL.level}|${h.toFixed(2)}|${seed}|${moss}`;
  let g = cache.get(key);
  if (g) return g;
  const e = h + 0.24;
  const rows: Row[] = [
    ...BASE, ...shaftRows(0.47, e, 0.455, 0.385),
    { y: e + 0.02, r: 0.385, seam: 0.5 }, { y: e + 0.04, r: 0.41 }, { y: e + 0.065, r: 0.405, seam: 0.2 }, { y: e + 0.09, r: 0.425 }, { y: e + 0.14, r: 0.49, chip: 0.5 }, { y: e + 0.175, r: 0.515, chip: 0.6 },
    { y: e + 0.185, r: 0.53, sq: 0.85, seam: 0.45 }, { y: e + 0.2, r: 0.55, sq: 1, chip: 1 }, { y: e + 0.27, r: 0.555, sq: 1, chip: 1 }, { y: e + 0.345, r: 0.55, sq: 1, chip: 1 }, { y: e + 0.37, r: 0.525, sq: 1, chip: 0.8 },
  ];
  g = weather(stoneBody(rows, seg(), flutesOf(), seed, null), seed, moss);
  cache.set(key, g);
  return g;
}

/** Обломанная колонна: ствол до неровного косого излома около высоты h. */
export function stumpColumnGeo(h: number, seed: number, moss: number): THREE.BufferGeometry {
  const key = `brk|${DETAIL.level}|${h.toFixed(2)}|${seed}|${moss}`;
  let g = cache.get(key);
  if (g) return g;
  const top = (a: number, f: number) => h + 0.24 * f * Math.cos(a - seed) + 0.09 * f * Math.sin(a * 3 + seed * 2) + 0.05 * f * Math.sin(a * 7 + seed);
  g = weather(stoneBody([...BASE, ...shaftRows(0.47, h + 0.4, 0.455, 0.415)], seg(), flutesOf(), seed, top), seed, moss);
  cache.set(key, g);
  return g;
}

/** Упавший барабан: лежит на боку вдоль x, центр в начале координат; один конец обломан. */
export function drumGeo(len: number, seed: number, moss: number): THREE.BufferGeometry {
  const key = `drum|${DETAIL.level}|${len.toFixed(2)}|${seed}|${moss}`;
  let g = cache.get(key);
  if (g) return g;
  const top = (a: number, f: number) => len + 0.13 * f * Math.cos(a - seed) + 0.05 * f * Math.sin(a * 4 + seed);
  const rows = shaftRows(0, len + 0.2, 0.42, 0.4);
  rows[0].r -= 0.02;
  const body = stoneBody(rows, seg(), flutesOf(), seed, top, true);
  body.translate(0, -len / 2, 0).rotateZ(-Math.PI / 2);
  g = weather(body, seed, moss, undefined, -0.42);
  cache.set(key, g);
  return g;
}

/** Пол ротонды: кольца плит вокруг круглого камня; часть плит раскрошилась и заросла. */
export function rotundaFloorGeo(seed: number): THREE.BufferGeometry {
  const key = `floor|${DETAIL.level}|${seed}`;
  let g = cache.get(key);
  if (g) return g;
  const rng = new Rng(seed * 31 + 7);
  const hi = DETAIL.level >= 2;
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color();
  const slab = (r0: number, r1: number, a0: number, a1: number) => {
    const y = rng.range(0.022, 0.05), tint = rng.range(0.82, 1.02), warm = rng.range(-0.03, 0.05), tx = rng.range(-0.012, 0.012), tz = rng.range(-0.012, 0.012);
    const nu = hi ? 8 : 3, nv = hi ? 6 : 3, base = pos.length / 3;
    const am = (a0 + a1) / 2, rm = (r0 + r1) / 2;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      // Крайний ряд уходит вниз, следующий — фаска
      const bev = (k: number, n: number) => (k === 0 || k === n ? 0 : k === 1 ? 0.06 : k === n - 1 ? 0.94 : (k - 1) / (n - 2));
      const u = i === nu ? 1 : bev(i, nu), v = j === nv ? 1 : bev(j, nv);
      let a = a0 + (a1 - a0) * u, r = r0 + (r1 - r0) * v;
      const edge = i === 0 || i === nu || j === 0 || j === nv;
      // Кромка неровная: углы обкрошены
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      const bite = Math.max(0, fbm3(cx * 1.9 + seed, 1, cz * 1.9)) * 0.22;
      a += (am - a) * bite; r += (rm - r) * bite;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const n = fbm3(x * 2.2, seed, z * 2.2);
      const top = y + tx * (r - rm) * 3 + tz * (a - am) * r * 3 + (hi ? n * 0.014 : 0);
      pos.push(x, edge ? -0.03 : top, z);
      uv.push(x * 0.7 + rm, z * 0.7);
      c.setRGB(tint + warm, tint, tint - warm).multiplyScalar((edge ? 0.4 : 0.86) + 0.34 * n);
      const rim = i <= 1 || i >= nu - 1 || j <= 1 || j >= nv - 1 ? 0.3 : 0;
      const m = ss(n + rim + 0.25 * noise3(x * 9, seed, z * 9), 0.3, 0.55);
      mc.copy(MOSS).lerp(MOSS2, 0.4 + 0.8 * noise3(x * 7, 3, z * 7));
      c.lerp(mc, m * 0.85);
      col.push(c.r, c.g, c.b);
      if (i < nu && j < nv) { const p = base + j * (nu + 1) + i, q = p + nu + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
    }
  };
  slab(0.02, 0.86, 0, TAU / 3 - 0.03); slab(0.02, 0.86, TAU / 3, (TAU * 2) / 3 - 0.03); slab(0.02, 0.86, (TAU * 2) / 3, TAU - 0.03);
  for (const [r0, r1, n, miss] of [[0.92, 1.82, 7, 0.1], [1.88, 2.82, 12, 0.18], [2.88, 4.05, 16, 0.24]]) {
    const off = rng.range(0, 1);
    for (let i = 0; i < n; i++) {
      if (rng.chance(miss)) continue;
      const a0 = ((i + off) / n) * TAU, w = TAU / n, gap = 0.035 / r0;
      if (rng.chance(0.22)) {
        // Плита треснула поперёк
        const k = rng.range(0.35, 0.65);
        slab(r0, r1, a0 + gap, a0 + w * k - gap * 0.4);
        if (!rng.chance(0.3)) slab(r0, r1, a0 + w * k + gap * 0.4, a0 + w - gap);
      } else slab(r0, r1, a0 + gap, a0 + w - gap);
    }
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  cache.set(key, g);
  return g;
}
