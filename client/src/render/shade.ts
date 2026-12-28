/**
 * Запечённое затенение собранного персонажа. Модель раскладывается по мелким кубикам (где есть поверхность), кубики размываются
 * двумя радиусами — и каждая вершина узнаёт, насколько тесно вокруг неё: под шлемом, за ремнём, между ног и под полами плаща
 * темнее, на плечах и гребнях светлее. Одна проверка на вершину вместо тысяч лучей: пара миллисекунд на героя.
 */
import { noise3 } from './sculpt';

/** Сколько кубиков по самой длинной стороне модели. */
const CELLS = 72;

let grid = new Float32Array(0);
let tmp = new Float32Array(0);
let far = new Float32Array(0);

/** Среднее по окну ±r вдоль одной оси (бегущая сумма). */
function blur(src: Float32Array, dst: Float32Array, nx: number, ny: number, nz: number, axis: 0 | 1 | 2, r: number) {
  const n = [nx, ny, nz][axis];
  const st = [1, nx, nx * ny][axis];
  const [u, v] = axis === 0 ? [ny, nz] : axis === 1 ? [nx, nz] : [nx, ny];
  const [su, sv] = axis === 0 ? [nx, nx * ny] : axis === 1 ? [1, nx * ny] : [1, nx];
  const k = 1 / (2 * r + 1);
  for (let b = 0; b < v; b++)
    for (let a = 0; a < u; a++) {
      const o = a * su + b * sv;
      let s = 0;
      for (let i = 0; i < r && i < n; i++) s += src[o + i * st];
      for (let i = 0; i < n; i++) {
        if (i + r < n) s += src[o + (i + r) * st];
        dst[o + i * st] = s * k;
        if (i - r >= 0) s -= src[o + (i - r) * st];
      }
    }
}

/**
 * Открытость каждой вершины: 1 — ничто не заслоняет, 0 — глубокая щель. index — треугольники; skip(вершина) — деталь не
 * заслоняет других (тонкие волоски, перья).
 */
export function openness(pos: Float32Array, nrm: Float32Array, index: ArrayLike<number>): Float32Array {
  const V = pos.length / 3;
  const out = new Float32Array(V).fill(1);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < V; i++) for (let c = 0; c < 3; c++) {
    const v = pos[i * 3 + c];
    if (v < lo[c]) lo[c] = v;
    if (v > hi[c]) hi[c] = v;
  }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  if (!(size > 0.05 && size < 60)) return out;
  const h = size / CELLS, inv = 1 / h, pad = 5;
  const nx = Math.ceil((hi[0] - lo[0]) * inv) + pad * 2, ny = Math.ceil((hi[1] - lo[1]) * inv) + pad * 2, nz = Math.ceil((hi[2] - lo[2]) * inv) + pad * 2;
  const N = nx * ny * nz;
  if (grid.length < N) {
    grid = new Float32Array(N);
    tmp = new Float32Array(N);
    far = new Float32Array(N);
  }
  grid.fill(0, 0, N);
  const ox = lo[0] - pad * h, oy = lo[1] - pad * h, oz = lo[2] - pad * h;
  const put = (x: number, y: number, z: number) => {
    grid[((x - ox) * inv | 0) + nx * (((y - oy) * inv | 0) + ny * ((z - oz) * inv | 0))] = 1;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az;
    const vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
    const l = Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz), Math.abs(vx), Math.abs(vy), Math.abs(vz), Math.abs(ux - vx), Math.abs(uy - vy), Math.abs(uz - vz));
    const n = Math.min(40, Math.ceil(l * inv));
    if (n <= 1) {
      put(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3);
      continue;
    }
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const p = i / n, q = j / n;
      put(ax + ux * p + vx * q, ay + uy * p + vy * q, az + uz * p + vz * q);
    }
  }
  // Близкое окружение (щели, складки) и дальнее (между рукой и телом, под юбкой)
  blur(grid, tmp, nx, ny, nz, 0, 3);
  blur(tmp, far, nx, ny, nz, 1, 3);
  blur(far, tmp, nx, ny, nz, 2, 3);
  far.set(tmp.subarray(0, N));
  blur(grid, tmp, nx, ny, nz, 0, 1);
  blur(tmp, grid, nx, ny, nz, 1, 1);
  blur(grid, tmp, nx, ny, nz, 2, 1);
  const at = (f: Float32Array, x: number, y: number, z: number): number => {
    const fx = (x - ox) * inv - 0.5, fy = (y - oy) * inv - 0.5, fz = (z - oz) * inv - 0.5;
    const i = Math.max(0, Math.min(nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(ny - 2, Math.floor(fy))), k = Math.max(0, Math.min(nz - 2, Math.floor(fz)));
    const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fy - j)), w = Math.max(0, Math.min(1, fz - k));
    const o = i + nx * (j + ny * k), sz = nx * ny;
    const a = f[o] + (f[o + 1] - f[o]) * u, b = f[o + nx] + (f[o + nx + 1] - f[o + nx]) * u;
    const c = f[o + sz] + (f[o + sz + 1] - f[o + sz]) * u, d = f[o + sz + nx] + (f[o + sz + nx + 1] - f[o + sz + nx]) * u;
    const e = a + (b - a) * v, g = c + (d - c) * v;
    return e + (g - e) * w;
  };
  for (let i = 0; i < V; i++) {
    const o = i * 3;
    const x = pos[o], y = pos[o + 1], z = pos[o + 2], a = nrm[o], b = nrm[o + 1], c = nrm[o + 2];
    const s = h * 2.1, l = h * 4.4;
    const d = at(tmp, x + a * s, y + b * s, z + c * s) * 1.5 + at(far, x + a * l, y + b * l, z + c * l) * 2.6;
    out[i] = 1 / (1 + Math.max(0, d - 0.06) * 2.1);
  }
  return out;
}

/** Живая неровность цвета: крупные разводы и мелкие потёртости, чтобы деталь не выглядела залитой одной краской. */
export function weather(x: number, y: number, z: number): number {
  return 1 + noise3(x * 5.5 + 3.1, y * 5.5, z * 5.5) * 0.055 + noise3(x * 17, y * 17 + 9.2, z * 17) * 0.045;
}

/**
 * Изгиб поверхности в каждой вершине: больше нуля — ребро, кромка, гребень складки, меньше нуля — ложбина. Единица —
 * заметная кромка. Считается по нормалям соседних вершин: насколько они расходятся на единицу пути.
 */
export function creases(pos: Float32Array, nrm: Float32Array, index: ArrayLike<number>): Float32Array {
  const V = pos.length / 3;
  const sum = new Float32Array(V);
  const cnt = new Float32Array(V);
  for (let t = 0; t < index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const i = index[t + e], j = index[t + ((e + 1) % 3)];
      const a = i * 3, b = j * 3;
      const x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2];
      const l = x * x + y * y + z * z;
      if (l < 1e-9) continue;
      const k = ((nrm[b] - nrm[a]) * x + (nrm[b + 1] - nrm[a + 1]) * y + (nrm[b + 2] - nrm[a + 2]) * z) / l;
      sum[i] += k;
      sum[j] += k;
      cnt[i]++;
      cnt[j]++;
    }
  for (let i = 0; i < V; i++) {
    const k = cnt[i] ? sum[i] / cnt[i] : 0;
    // Пологий изгиб самого тела (радиус от 10 см) кромкой не считается
    const m = Math.max(0, Math.abs(k) - 9);
    sum[i] = (Math.sign(k) * m) / (m + 34);
  }
  return sum;
}
