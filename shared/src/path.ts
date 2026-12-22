import type { Obstacle, Vec2 } from './world';

/**
 * Поиск пути вокруг препятствий. Обычно мобы и помощники идут к цели прямо, огибая ближние камни; карман между
 * двумя деревьями такой обход не решает — моб упирался и стоял до конца волны. `Nav` замечает, что идущий не
 * продвигается, и тогда (и только тогда) строит путь по сетке: в обычном бою это ничего не стоит.
 */
interface Clear {
  x0: number;
  n: number;
  cell: number;
  /** Расстояние от центра клетки до края ближайшего препятствия (не больше CAP). */
  c: Float32Array;
}
const CAP = 3.2;
/** Больше клеток за один поиск не раскрываем: дальше идём к лучшей из найденных. */
const MAX_NODES = 7000;
const maps = new WeakMap<readonly Obstacle[], Clear>();

function clearance(obs: readonly Obstacle[], bound: number): Clear {
  let m = maps.get(obs);
  if (m) return m;
  const cell = bound > 50 ? 1 : 0.7;
  const n = Math.ceil((bound * 2) / cell) + 1;
  const x0 = -bound;
  const c = new Float32Array(n * n).fill(CAP);
  for (const o of obs) {
    const R = o.r + CAP;
    const ix0 = Math.max(0, Math.floor((o.x - R - x0) / cell)), ix1 = Math.min(n - 1, Math.ceil((o.x + R - x0) / cell));
    const iz0 = Math.max(0, Math.floor((o.z - R - x0) / cell)), iz1 = Math.min(n - 1, Math.ceil((o.z + R - x0) / cell));
    for (let iz = iz0; iz <= iz1; iz++)
      for (let ix = ix0; ix <= ix1; ix++) {
        const d = Math.hypot(x0 + ix * cell - o.x, x0 + iz * cell - o.z) - o.r;
        const i = iz * n + ix;
        if (d < c[i]) c[i] = d;
      }
  }
  for (let iz = 0; iz < n; iz++)
    for (let ix = 0; ix < n; ix++) {
      const d = bound - Math.hypot(x0 + ix * cell, x0 + iz * cell);
      const i = iz * n + ix;
      if (d < c[i]) c[i] = d;
    }
  m = { x0, n, cell, c };
  maps.set(obs, m);
  return m;
}

// Рабочие массивы поиска — общие, чтобы не выделять память; stamp отличает клетки текущего поиска от прошлых
let G = new Float32Array(0);
let FROM = new Int32Array(0);
let SEEN = new Uint32Array(0);
let DONE = new Uint32Array(0);
let stamp = 0;

/** Мешает ли что-нибудь пройти по прямой телу радиуса r. */
export function walkBlocked(x0: number, z0: number, x1: number, z1: number, r: number, obs: readonly Obstacle[]): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len2 = dx * dx + dz * dz || 1e-6;
  for (const o of obs) {
    const t = Math.max(0, Math.min(1, ((o.x - x0) * dx + (o.z - z0) * dz) / len2));
    const ex = x0 + dx * t - o.x;
    const ez = z0 + dz * t - o.z;
    const min = o.r + r;
    if (ex * ex + ez * ez < min * min) return true;
  }
  return false;
}

/** Точки пути из (x, z) к цели для тела радиуса r: [x, z, x, z, …]; недостижима — до ближайшего к ней места. */
export function findPath(x: number, z: number, gx: number, gz: number, r: number, obs: readonly Obstacle[], bound: number): number[] | null {
  const { x0, n, cell, c } = clearance(obs, bound);
  const clampI = (v: number) => Math.max(0, Math.min(n - 1, Math.round((v - x0) / cell)));
  // Стоим вплотную к камню — центр ближней клетки может быть «занят»: начинаем со свободной по соседству
  const free = (px: number, pz: number, reach: number): number => {
    const ix = clampI(px), iz = clampI(pz);
    let best = -1, bd = Infinity;
    for (let dz = -reach; dz <= reach; dz++)
      for (let dx = -reach; dx <= reach; dx++) {
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= n || jz >= n || c[jz * n + jx] < r) continue;
        const d = (x0 + jx * cell - px) ** 2 + (x0 + jz * cell - pz) ** 2;
        if (d < bd) {
          bd = d;
          best = jz * n + jx;
        }
      }
    return best;
  };
  const start = free(x, z, 3);
  if (start < 0) return null;
  const gix = clampI(gx), giz = clampI(gz);
  const h = (i: number) => {
    const a = Math.abs((i % n) - gix), b = Math.abs(((i / n) | 0) - giz);
    return Math.max(a, b) + 0.414 * Math.min(a, b);
  };
  if (G.length < n * n) {
    G = new Float32Array(n * n);
    FROM = new Int32Array(n * n);
    SEEN = new Uint32Array(n * n);
    DONE = new Uint32Array(n * n);
    stamp = 0;
  }
  stamp++;
  G[start] = 0;
  FROM[start] = -1;
  SEEN[start] = stamp;
  let opened = 0;
  // Двоичная куча: оценка и клетка
  const hf: number[] = [h(start)];
  const hi: number[] = [start];
  const push = (f: number, i: number) => {
    let k = hf.length;
    hf.push(f);
    hi.push(i);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (hf[p] <= f) break;
      hf[k] = hf[p];
      hi[k] = hi[p];
      k = p;
    }
    hf[k] = f;
    hi[k] = i;
  };
  const pop = (): number => {
    const top = hi[0];
    const f = hf.pop()!;
    const i = hi.pop()!;
    const len = hf.length;
    if (len) {
      let k = 0;
      for (;;) {
        let ch = 2 * k + 1;
        if (ch >= len) break;
        if (ch + 1 < len && hf[ch + 1] < hf[ch]) ch++;
        if (hf[ch] >= f) break;
        hf[k] = hf[ch];
        hi[k] = hi[ch];
        k = ch;
      }
      hf[k] = f;
      hi[k] = i;
    }
    return top;
  };
  let best = start, bh = h(start);
  while (hf.length && opened < MAX_NODES) {
    const i = pop();
    if (DONE[i] === stamp) continue;
    DONE[i] = stamp;
    opened++;
    const hh = h(i);
    if (hh < bh) {
      bh = hh;
      best = i;
      if (hh < 1.5) break;
    }
    const ix = i % n, iz = (i / n) | 0;
    const gi = G[i];
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue;
        const j = jz * n + jx;
        if (c[j] < r || DONE[j] === stamp) continue;
        // Вплотную к камням идти можно, но чуть дороже: путь держится середины прохода
        const ng = gi + (dx && dz ? 1.414 : 1) * (c[j] < r + 0.4 ? 1.35 : 1);
        if (SEEN[j] === stamp && ng >= G[j]) continue;
        SEEN[j] = stamp;
        G[j] = ng;
        FROM[j] = i;
        push(ng + h(j) * 1.15, j);
      }
  }
  if (best === start) return null;
  const cells: number[] = [];
  for (let i = best; i >= 0; i = FROM[i]) cells.push(i);
  cells.reverse();
  // Спрямляем: до самой дальней точки, к которой можно пройти напрямик
  const out: number[] = [];
  const px = (i: number) => x0 + (cells[i] % n) * cell;
  const pz = (i: number) => x0 + ((cells[i] / n) | 0) * cell;
  out.push(px(0), pz(0));
  let a = 0;
  while (a < cells.length - 1) {
    let b = a + 1;
    for (let step = 16; step >= 1; step >>= 1) while (b + step < cells.length && !walkBlocked(px(a), pz(a), px(b + step), pz(b + step), r * 0.97, obs)) b += step;
    out.push(px(b), pz(b));
    a = b;
  }
  return out;
}

/** Память идущего: где был, давно ли топчется и по какому пути обходит. */
export interface Nav {
  x: number;
  z: number;
  t: number;
  cool: number;
  path: number[] | null;
  i: number;
  ttl: number;
  gx: number;
  gz: number;
  look: number;
  /** Тело зажато так, что в полный рост не выбраться: протискивается — столкновения с этой долей радиуса. */
  tight: number;
}
/** Доля радиуса, с которой протискивается зажатый (см. Nav.tight). */
const TIGHT = 0.45;
export const newNav = (): Nav => ({ x: 1e9, z: 1e9, t: 0, cool: 0, path: null, i: 0, ttl: 0, gx: 0, gz: 0, look: 0, tight: 1 });

/**
 * Куда шагать к цели (gx, gz). null — идти прямо, как обычно (путь не нужен); иначе — точка обхода.
 * Вызывать каждый тик, пока объект хочет идти.
 */
export function navigate(v: Nav, x: number, z: number, r: number, speed: number, gx: number, gz: number, obs: readonly Obstacle[], bound: number, dt: number): Vec2 | null {
  v.cool -= dt;
  v.t += dt;
  if (v.path) {
    v.ttl -= dt;
    v.look -= dt;
    // Топчемся и на найденном пути (не пускает край камня) — протискиваемся
    if (v.t >= 0.8) {
      if (Math.hypot(x - v.x, z - v.z) < speed * v.t * 0.25) v.tight = TIGHT;
      v.x = x;
      v.z = z;
      v.t = 0;
    }
    while (v.i < v.path.length && Math.hypot(v.path[v.i] - x, v.path[v.i + 1] - z) < 0.45) v.i += 2;
    if (v.look <= 0) {
      v.look = 0.3;
      // Дальше дорога открыта — снова идём прямо к цели
      if (!walkBlocked(x, z, gx, gz, r + 0.1, obs)) {
        v.path = null;
        v.tight = 1;
      }
    }
    if (v.path && (v.i >= v.path.length || v.ttl <= 0 || Math.hypot(gx - v.gx, gz - v.gz) > 4)) {
      v.path = null;
      v.tight = 1;
      v.cool = 0;
      // Цель ушла, а мы ещё в обходе — строим путь заново сразу, не дожидаясь, пока снова упрёмся
      v.t = 1;
      v.x = x;
      v.z = z;
    }
  }
  if (!v.path && v.t >= 0.7) {
    const moved = Math.hypot(x - v.x, z - v.z);
    const slow = moved < speed * v.t * 0.3;
    v.x = x;
    v.z = z;
    v.t = 0;
    if (slow && v.cool <= 0 && walkBlocked(x, z, gx, gz, r, obs)) {
      v.path = findPath(x, z, gx, gz, r, obs, bound);
      // Из кармана в полный рост не выйти (или путь никуда не ведёт) — протискиваемся между деревьями
      if (!v.path || Math.hypot(v.path[v.path.length - 2] - x, v.path[v.path.length - 1] - z) < 1.2) {
        v.path = findPath(x, z, gx, gz, r * TIGHT, obs, bound);
        v.tight = v.path ? TIGHT : 1;
      }
      v.i = 0;
      v.ttl = 14;
      v.look = 0.6;
      v.gx = gx;
      v.gz = gz;
      v.cool = 1.5;
    }
  }
  return v.path ? { x: v.path[v.i], z: v.path[v.i + 1] } : null;
}
