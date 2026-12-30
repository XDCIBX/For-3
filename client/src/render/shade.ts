/**
 * Запечённое затенение собранного персонажа. Модель раскладывается по мелким кубикам (где есть поверхность), кубики размываются
 * двумя радиусами — и каждая вершина узнаёт, насколько тесно вокруг неё: под шлемом, за ремнём, между ног и под полами плаща
 * темнее, на плечах и гребнях светлее. Одна проверка на вершину вместо тысяч лучей: пара миллисекунд на героя.
 */
import { noise3 } from './sculpt';

/** Сколько кубиков по самой длинной стороне модели. */
const CELLS = 72;

/** Рабочие массивы: у каждой незаконченной работы свои (склейка бывает порциями между кадрами). */
interface Buf { grid: Float32Array; tmp: Float32Array; far: Float32Array }
const bufs: Buf[] = [];

/** Среднее по окну ±r вдоль оси x (бегущая сумма). */
function blurX(src: Float32Array, dst: Float32Array, nx: number, rows: number, r: number) {
  const k = 1 / (2 * r + 1);
  for (let b = 0, o = 0; b < rows; b++, o += nx) {
    let s = 0;
    for (let i = 0; i < r && i < nx; i++) s += src[o + i];
    for (let i = 0; i < nx; i++) {
      if (i + r < nx) s += src[o + i + r];
      dst[o + i] = s * k;
      if (i - r >= 0) s -= src[o + i - r];
    }
  }
}

let line = new Float64Array(0);
/**
 * То же вдоль y или z, но целыми строками подряд: память читается по порядку, поэтому в несколько раз быстрее
 * прыжков через всю сетку. w — чисел в строке, n — строк вдоль оси, blocks — сколько раз повторить.
 */
function blurRows(src: Float32Array, dst: Float32Array, w: number, n: number, blocks: number, r: number) {
  const k = 1 / (2 * r + 1);
  if (line.length < w) line = new Float64Array(w);
  const sum = line;
  for (let b = 0; b < blocks; b++) {
    const o = b * w * n;
    sum.fill(0, 0, w);
    for (let i = 0; i < r && i < n; i++) for (let a = 0, q = o + i * w; a < w; a++, q++) sum[a] += src[q];
    for (let i = 0; i < n; i++) {
      if (i + r < n) for (let a = 0, q = o + (i + r) * w; a < w; a++, q++) sum[a] += src[q];
      for (let a = 0, q = o + i * w; a < w; a++, q++) dst[q] = sum[a] * k;
      if (i - r >= 0) for (let a = 0, q = o + (i - r) * w; a < w; a++, q++) sum[a] -= src[q];
    }
  }
}

/**
 * Открытость каждой вершины: 1 — ничто не заслоняет, 0 — глубокая щель. index — треугольники. Работает порциями:
 * отдаёт управление между частями (кто спешит — проходит до конца сразу).
 */
export function* openness(pos: Float32Array, nrm: Float32Array, index: ArrayLike<number>): Generator<void, Float32Array> {
  const V = pos.length / 3;
  const out = new Float32Array(V).fill(1);
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (let i = 0; i < V * 3; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const size = Math.max(x1 - x0, y1 - y0, z1 - z0);
  if (!(size > 0.05 && size < 60)) return out;
  const h = size / CELLS, inv = 1 / h, pad = 5;
  const nx = Math.ceil((x1 - x0) * inv) + pad * 2, ny = Math.ceil((y1 - y0) * inv) + pad * 2, nz = Math.ceil((z1 - z0) * inv) + pad * 2;
  const N = nx * ny * nz;
  let buf = bufs.pop();
  if (!buf || buf.grid.length < N) buf = { grid: new Float32Array(N), tmp: new Float32Array(N), far: new Float32Array(N) };
  const { grid, tmp, far } = buf;
  grid.fill(0, 0, N);
  const ox = x0 - pad * h, oy = y0 - pad * h, oz = z0 - pad * h;
  // Счёт — в обычных функциях, а не прямо в генераторе: тело генератора браузер почти не ускоряет
  const raster = (from: number, to: number) => {
    for (let t = from; t < to; t += 3) {
      const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
      const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
      const ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az;
      const vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
      const l = Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz), Math.abs(vx), Math.abs(vy), Math.abs(vz), Math.abs(ux - vx), Math.abs(uy - vy), Math.abs(uz - vz));
      const n = Math.min(40, Math.ceil(l * inv));
      if (n <= 1) {
        grid[((ax + (ux + vx) / 3 - ox) * inv | 0) + nx * (((ay + (uy + vy) / 3 - oy) * inv | 0) + ny * ((az + (uz + vz) / 3 - oz) * inv | 0))] = 1;
        continue;
      }
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const p = i / n, q = j / n;
        grid[((ax + ux * p + vx * q - ox) * inv | 0) + nx * (((ay + uy * p + vy * q - oy) * inv | 0) + ny * ((az + uz * p + vz * q - oz) * inv | 0))] = 1;
      }
    }
  };
  for (let t = 0; t < index.length; t += 18000) {
    if (t) yield;
    raster(t, Math.min(index.length, t + 18000));
  }
  yield;
  // Близкое окружение (щели, складки) и дальнее (между рукой и телом, под юбкой)
  blurX(grid, tmp, nx, ny * nz, 3);
  blurRows(tmp, far, nx, ny, nz, 3);
  yield;
  blurRows(far, tmp, nx * ny, nz, 1, 3);
  far.set(tmp.subarray(0, N));
  yield;
  blurX(grid, tmp, nx, ny * nz, 1);
  blurRows(tmp, grid, nx, ny, nz, 1);
  blurRows(grid, tmp, nx * ny, nz, 1, 1);
  yield;
  const sz = nx * ny;
  const s = h * 2.1, l = h * 4.4;
  const at = (f: Float32Array, x: number, y: number, z: number): number => {
    const fx = (x - ox) * inv - 0.5, fy = (y - oy) * inv - 0.5, fz = (z - oz) * inv - 0.5;
    const i = Math.max(0, Math.min(nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(ny - 2, Math.floor(fy))), k = Math.max(0, Math.min(nz - 2, Math.floor(fz)));
    const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fy - j)), w = Math.max(0, Math.min(1, fz - k));
    const o = i + nx * (j + ny * k);
    const a = f[o] + (f[o + 1] - f[o]) * u, b = f[o + nx] + (f[o + nx + 1] - f[o + nx]) * u;
    const c = f[o + sz] + (f[o + sz + 1] - f[o + sz]) * u, d = f[o + sz + nx] + (f[o + sz + nx + 1] - f[o + sz + nx]) * u;
    const e = a + (b - a) * v, g = c + (d - c) * v;
    return e + (g - e) * w;
  };
  const sample = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      const o = i * 3;
      const x = pos[o], y = pos[o + 1], z = pos[o + 2], a = nrm[o], b = nrm[o + 1], c = nrm[o + 2];
      const d = at(tmp, x + a * s, y + b * s, z + c * s) * 1.5 + at(far, x + a * l, y + b * l, z + c * l) * 2.6;
      out[i] = 1 / (1 + Math.max(0, d - 0.06) * 2.1);
    }
  };
  for (let i = 0; i < V; i += 7000) {
    if (i) yield;
    sample(i, Math.min(V, i + 7000));
  }
  // Больше двух наборов не копим: столько работ разом и бывает (сцена и картинки лавки)
  if (bufs.length < 2) bufs.push(buf);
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
export function* creases(pos: Float32Array, nrm: Float32Array, index: ArrayLike<number>): Generator<void, Float32Array> {
  const V = pos.length / 3;
  const sum = new Float32Array(V);
  const cnt = new Float32Array(V);
  const bend = (from: number, to: number) => {
    for (let t = from; t < to; t += 3) for (let e = 0; e < 3; e++) {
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
  };
  for (let t = 0; t < index.length; t += 60000) {
    if (t) yield;
    bend(t, Math.min(index.length, t + 60000));
  }
  yield;
  for (let i = 0; i < V; i++) {
    const k = cnt[i] ? sum[i] / cnt[i] : 0;
    // Пологий изгиб самого тела (радиус от 10 см) кромкой не считается
    const m = Math.max(0, Math.abs(k) - 9);
    sum[i] = (Math.sign(k) * m) / (m + 34);
  }
  return sum;
}
