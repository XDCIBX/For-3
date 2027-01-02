import * as THREE from 'three';
import { hatFur } from './trader';
import type { HeroClass } from '@game/shared';
import { DETAIL } from './detail';
import { tileU, type Tile } from './hairmat';
import { memo } from './pace';
import { HEADS, type RealHead } from './realhead';

/**
 * Причёски, бороды и усы настоящих голов. Каждая прядь вырастает из кожи и идёт по черепу: её ведёт поле направлений
 * (зачёс назад, вниз по вискам…), тяжесть тянет к плечам, а сквозь голову и шею она пройти не может. Прядь — карточка с
 * нарисованными волосками (hairmat.ts); слои: плотный у кожи, поверх него — отдельные пряди, сверху — выбившиеся волоски.
 *
 * Всё в осях головы: лицо в +z, глаза ≈ 0,03, макушка 0,45, подбородок −0,45, низ шеи ≈ −0,6.
 */
type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

/** Череп как поверхность вокруг своей середины: расстояние до неё и нормаль в любой точке. */
class Skull {
  private static N = 30;
  private static M = 48;
  private R = new Float32Array((Skull.N + 1) * Skull.M);
  readonly c = v3(0, 0.06, -0.03);
  constructor(readonly head: RealHead) {
    const q = v3();
    const inside = (x: number, y: number, z: number) => y < 0.452 && y > -0.62 && Math.hypot(x, z + 0.01) < Math.hypot(head.point(Math.atan2(x, z + 0.01), y, q).x, q.z + 0.01);
    for (let i = 0; i <= Skull.N; i++)
      for (let j = 0; j < Skull.M; j++) {
        const th = (i / Skull.N) * Math.PI;
        const ph = (j / Skull.M) * Math.PI * 2 - Math.PI;
        const d = v3(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
        const hit = (r: number) => inside(this.c.x + d.x * r, this.c.y + d.y * r, this.c.z + d.z * r);
        let b = 0.72;
        while (b > 0.2 && !hit(b)) b -= 0.03;
        let t = b + 0.03;
        for (let k = 0; k < 6; k++) hit((b + t) / 2) ? (b = (b + t) / 2) : (t = (b + t) / 2);
        this.R[i * Skull.M + j] = b;
      }
  }
  private rho(x: number, y: number, z: number, r: number): number {
    const M = Skull.M;
    const fi = Math.min(Skull.N - 0.001, (Math.acos(clamp(y / r, -1, 1)) / Math.PI) * Skull.N);
    const fj = ((Math.atan2(x, z) + Math.PI) / (Math.PI * 2)) * M;
    const [i, j] = [Math.floor(fi), Math.floor(fj)];
    const [u, v] = [fi - i, fj - j];
    const g = (a: number, b: number) => this.R[a * M + (b % M)];
    return (g(i, j) * (1 - v) + g(i, j + 1) * v) * (1 - u) + (g(i + 1, j) * (1 - v) + g(i + 1, j + 1) * v) * u;
  }
  dist(p: V3): number {
    const [x, y, z] = [p.x - this.c.x, p.y - this.c.y, p.z - this.c.z];
    const r = Math.max(1e-4, Math.hypot(x, y, z));
    return r - this.rho(x, y, z, r);
  }
  normal(p: V3, out = v3()): V3 {
    const e = 0.02;
    const q = v3();
    out.set(
      this.dist(q.set(p.x + e, p.y, p.z)) - this.dist(q.set(p.x - e, p.y, p.z)),
      this.dist(q.set(p.x, p.y + e, p.z)) - this.dist(q.set(p.x, p.y - e, p.z)),
      this.dist(q.set(p.x, p.y, p.z + e)) - this.dist(q.set(p.x, p.y, p.z - e)),
    );
    return out.normalize();
  }
  /** Точка кожи по долготе (0 — лицо, ±π — затылок) и высоте. */
  at(phi: number, y: number): V3 {
    return this.head.point(phi, Math.min(0.449, y), v3());
  }
}
const skulls = new Map<string, Skull>();
/** Готовые куски причёски, которая ещё собирается. */
const pieces = new Map<string, Groom>();

/** Ход одной пряди: точки и нормали причёски в них. */
interface Path {
  p: V3[];
  n: V3[];
}
type Field = (p: V3, t: number, n: V3, out: V3) => V3;
interface Card {
  w: number;
  tile: Tile;
  /** Цвет корня и кончика. */
  c: [THREE.Color, THREE.Color];
  /** Темнее у корня и в глубине: 0…1. */
  ao?: number;
  /** Ширина по ходу: у корня и у кончика (доли). */
  root?: number;
  tip?: number;
  /** Выпуклость поперёк. */
  bow?: number;
  /** Насколько прядь качается: рычаг у кончика (доля длины ниже точки отрыва); меньше нуля — борода. */
  hang?: (p: V3) => number;
  /** Где на рисунке начинается корень и чем кончается прядь. */
  v?: [number, number];
  /** Повернуть карточку вокруг хода волоса. */
  roll?: number;
}

/** Сборщик причёски. */
class Groom {
  pos: number[] = [];
  nrm: number[] = [];
  tan: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  readonly k = DETAIL.level;
  /** Насколько темнее корни: у белых волос свет проходит вглубь. */
  shade = 1;
  private s: number;
  private i = 0;
  constructor(readonly skull: Skull, private seed: number, private key: string) {
    this.s = seed;
  }
  /** Кусок причёски — отдельная порция сборки (pace.ts): большая причёска не занимает кадр целиком. */
  step(make: (g: Groom) => void) {
    const i = ++this.i;
    const g = memo(pieces, `${this.key}|${i}`, () => {
      const q = new Groom(this.skull, this.seed + i * 977, '');
      q.shade = this.shade;
      make(q);
      return q;
    });
    const base = this.pos.length / 3;
    for (const k of ['pos', 'nrm', 'tan', 'col', 'uv'] as const) for (const x of g[k]) this[k].push(x);
    for (const x of g.idx) this.idx.push(x + base);
  }
  r = () => {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** Случайно вокруг нуля: −1…1, чаще у середины. */
  g = () => this.r() + this.r() - 1;
  /** Сколько прядей: на низком качестве — реже (и шире, см. card). */
  n = (q: number) => Math.round(q * (this.k === 1 ? 0.45 : this.k === 2 ? 0.8 : 1));

  /** Прядь по черепу: от корня, dir0 — куда растёт сначала, field — куда её зачесали, h — высота над кожей по ходу. */
  grow(root: V3, dir0: V3, len: number, field: Field, h: (t: number) => number, o: { stiff?: number; steps?: number; guard?: boolean; hug?: number } = {}): Path {
    const N = o.steps ?? Math.max(4, Math.min(this.k === 1 ? 7 : 12, Math.round((len / 0.075) * (this.k === 1 ? 0.6 : 1))));
    const ds = len / N;
    const p = root.clone();
    const n = this.skull.normal(p);
    const d = dir0.clone().normalize();
    const want = v3();
    const P: V3[] = [p.clone().addScaledVector(n, -0.004)];
    const NN: V3[] = [n.clone()];
    const k = 1 - Math.exp(-ds * (o.stiff ?? 14));
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      field(p, t, n, want).normalize();
      d.lerp(want, k).normalize();
      p.addScaledVector(d, ds);
      const dd = this.skull.dist(p);
      const hh = h(t);
      this.skull.normal(p, n);
      // Не глубже своего слоя; лежащая на голове прядь и не отходит от неё
      if (dd < hh) p.addScaledVector(n, hh - dd);
      else if (o.hug && p.y > -0.1) p.addScaledVector(n, (hh - dd) * o.hug);
      if (o.guard !== false && p.y < -0.12 && p.z < 0.14) {
        // Плечи, ворот и спина: волосы ложатся поверх
        // (стоячий ворот любого доспеха — внутри: волосы ложатся на него, а не проходят насквозь)
        const g = sm(-0.12, -0.34, p.y);
        const wide = sm(-0.14, -0.4, p.y);
        const [rx, rz] = [0.3 + 0.14 * wide, 0.33 + 0.1 * wide];
        const e = Math.hypot(p.x / (rx + hh), (p.z + 0.04) / (rz + hh));
        if (e < 1) {
          const q = lerp(1, 1 / Math.max(0.2, e), g);
          p.x *= q;
          p.z = (p.z + 0.04) * q - 0.04;
        }
      }
      P.push(p.clone());
      const out = n.clone();
      if (p.y < 0) out.y *= 1 - 0.8 * sm(0, -0.3, p.y);
      NN.push(out.normalize());
    }
    return { p: P, n: NN };
  }

  /** Положить прядь. */
  card(path: Path, o: Card) {
    const { p, n } = path;
    const N = p.length - 1;
    const base = this.pos.length / 3;
    const low = this.k === 1;
    const ao = (o.ao ?? 0.5) * this.shade;
    const w = o.w * (low ? 1.5 : 1);
    const [u0, u1] = tileU(o.tile);
    const flip = this.r() < 0.5;
    const [v0, v1] = o.v ?? [0.01, 0.985];
    const across = low ? 1 : 2;
    const tg = v3(), sd = v3(), nn = v3(), c = new THREE.Color();
    const tone = 0.86 + 0.28 * this.r();
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      tg.subVectors(p[Math.min(N, i + 1)], p[Math.max(0, i - 1)]).normalize();
      sd.crossVectors(tg, n[i]);
      if (sd.lengthSq() < 1e-6) sd.set(1, 0, 0);
      sd.normalize();
      nn.crossVectors(sd, tg).normalize();
      if (o.roll) {
        const [cs, sn] = [Math.cos(o.roll), Math.sin(o.roll)];
        const a = sd.clone().multiplyScalar(cs).addScaledVector(nn, sn);
        nn.multiplyScalar(cs).addScaledVector(sd, -sn);
        sd.copy(a);
      }
      const half = (w / 2) * lerp(lerp(o.root ?? 0.7, 1, sm(0, 0.25, t)), o.tip ?? 0.8, sm(0.45, 1, t));
      c.copy(o.c[0]).lerp(o.c[1], sm(0.05, 0.9, t)).multiplyScalar(tone * lerp(1 - ao, 1, sm(0, 0.45, t)));
      const hang = o.hang ? clamp(o.hang(p[i]) / 2, -1, 1) : 0;
      for (let j = 0; j <= across; j++) {
        const q = (j / across) * 2 - 1;
        const up = (1 - q * q) * half * (o.bow ?? 0.35);
        this.pos.push(p[i].x + sd.x * q * half + nn.x * up, p[i].y + sd.y * q * half + nn.y * up, p[i].z + sd.z * q * half + nn.z * up);
        // Нормаль — у всей причёски, карточка лишь чуть её отклоняет: волосы светятся как единая масса
        this.nrm.push(n[i].x + sd.x * q * 0.45, n[i].y + sd.y * q * 0.45, n[i].z + sd.z * q * 0.45);
        this.tan.push(tg.x, tg.y, tg.z, hang);
        this.col.push(c.r, c.g, c.b);
        const u = (q + 1) / 2;
        this.uv.push(lerp(u0, u1, flip ? 1 - u : u), lerp(v0, v1, t));
      }
    }
    const R = across + 1;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < across; j++) {
        const a = base + i * R + j;
        this.idx.push(a, a + 1, a + R, a + 1, a + R + 1, a + R);
      }
  }

  /** Жгут волос по кривой (прядь косы): сплошные волосы вдоль него. */
  rope(at: (t: number) => { c: V3; a: V3; b: V3; ra: number; rb: number }, N: number, len: number, o: { c: [THREE.Color, THREE.Color]; shade?: (t: number, a: number) => number; hang?: (p: V3) => number; ring?: number }) {
    const ring = o.ring ?? (this.k === 1 ? 5 : 8);
    const base = this.pos.length / 3;
    const [u0, u1] = tileU('solid');
    const F = Array.from({ length: N + 1 }, (_, i) => at(i / N));
    const tg = v3(), c = new THREE.Color(), q = v3(), nn = v3();
    const du = this.r() * 0.5;
    for (let i = 0; i <= N; i++) {
      const { c: C, a, b, ra, rb } = F[i];
      tg.subVectors(F[Math.min(N, i + 1)].c, F[Math.max(0, i - 1)].c).normalize();
      for (let j = 0; j <= ring; j++) {
        const an = (j / ring) * Math.PI * 2;
        const [cs, sn] = [Math.cos(an), Math.sin(an)];
        q.copy(C).addScaledVector(a, cs * ra).addScaledVector(b, sn * rb);
        nn.copy(a).multiplyScalar(cs / ra).addScaledVector(b, sn / rb).normalize();
        this.pos.push(q.x, q.y, q.z);
        this.nrm.push(nn.x, nn.y, nn.z);
        this.tan.push(tg.x, tg.y, tg.z, o.hang ? clamp(o.hang(q) / 2, -1, 1) : 0);
        c.copy(o.c[0]).lerp(o.c[1], 0.5 + 0.5 * Math.sin(i * 0.9 + du * 9)).multiplyScalar(o.shade ? o.shade(i / N, an) : 1);
        this.col.push(c.r, c.g, c.b);
        const u = Math.abs(((j / ring) * 2 + du) % 2 - 1);
        this.uv.push(lerp(u0, u1, 0.05 + 0.9 * u), (i / N) * len * 1.6 + du);
      }
    }
    const R = ring + 1;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < ring; j++) {
        const a = base + i * R + j;
        this.idx.push(a, a + 1, a + R, a + 1, a + R + 1, a + R);
      }
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.pos.length / 3;
    const nrm = new Int8Array(n * 4);
    const tan = new Int8Array(n * 4);
    const col = new Uint8Array(n * 4);
    const q = v3();
    for (let i = 0; i < n; i++) {
      q.fromArray(this.nrm, i * 3).normalize();
      nrm.set([q.x * 127, q.y * 127, q.z * 127], i * 4);
      tan.set([this.tan[i * 4] * 127, this.tan[i * 4 + 1] * 127, this.tan[i * 4 + 2] * 127, this.tan[i * 4 + 3] * 127], i * 4);
      // Цвет — корнем: тёмным волосам хватает восьми бит
      for (let d = 0; d < 3; d++) col[i * 4 + d] = Math.round(Math.min(1, Math.sqrt(Math.max(0, this.col[i * 3 + d]))) * 255);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true));
    g.setAttribute('tang', new THREE.BufferAttribute(tan, 4, true));
    g.setAttribute('tint', new THREE.BufferAttribute(col, 4, true));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    return g;
  }
}

// ============================================================ Заготовки причёсок

type Pair = [THREE.Color, THREE.Color];
/** Цвет корня и кончика. */
const pair = (root: string | number, tip: string | number): Pair => [new THREE.Color(root), new THREE.Color(tip)];
/** Разные пряди — чуть разного тона: между двумя парами. */
const blend = (a: Pair, b: Pair, t: number): Pair => [a[0].clone().lerp(b[0], t), a[1].clone().lerp(b[1], t)];

/** Высота линии роста волос на долготе phi — та же, что нарисована на коже (tools/art/heads/bake.py). */
const lineAt = (phi: number, low: number, front = 0.3) => front + (low - front) * sm(0.75, 1.5, Math.abs(phi)) - 0.1 * sm(1.9, 2.8, Math.abs(phi));

/** Корни по всей коже головы выше линии роста — равномерно, без сетки. */
function scalpRoots(G: Groom, n: number, low: number, front: number, over = 0): V3[] {
  const out: V3[] = [];
  const total = Math.round(n * 1.9);
  const turn = G.r() * 6.28;
  for (let i = 0; i < total; i++) {
    const y = 1 - ((i + G.r() * 0.8) / total) * 1.72;
    const a = i * 2.39996 + turn + G.g() * 0.25;
    const q = Math.sqrt(Math.max(0, 1 - y * y));
    const d = v3(Math.sin(a) * q, y, Math.cos(a) * q);
    const c = G.skull.c;
    // По лучу от середины головы
    let r = 0.45;
    for (let k = 0; k < 4; k++) r -= G.skull.dist(v3(c.x + d.x * r, c.y + d.y * r, c.z + d.z * r));
    const p = v3(c.x + d.x * r, c.y + d.y * r, c.z + d.z * r);
    if (p.y > lineAt(Math.atan2(p.x, p.z + 0.01), low, front) + over) out.push(p);
  }
  return out;
}

/** Волна: прядь изгибается вбок, соседние — почти в лад. */
function wave(path: Path, amp: number, turns: number, ph: number) {
  const N = path.p.length - 1;
  const tg = v3(), sd = v3();
  const at = path.p.map((q) => q.clone());
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    tg.subVectors(at[Math.min(N, i + 1)], at[i - 1]).normalize();
    sd.crossVectors(tg, path.n[i]).normalize();
    path.p[i].addScaledVector(sd, amp * Math.sin(turns * 6.28 * t + ph) * sm(0.08, 0.5, t)).addScaledVector(path.n[i], amp * 0.35 * Math.cos(turns * 6.28 * t + ph) * sm(0.1, 0.5, t));
  }
  return path;
}

/** Рычаг качания волос, свисающих ниже y0. */
const hangs = (y0: number, k = 1) => (p: V3) => Math.max(0, y0 - p.y) * k;

interface Swept {
  low: number;
  front?: number;
  /** Основные цвета и цвет отдельных прядей, доля вторых. */
  c: Pair;
  c2: Pair;
  mix?: number;
  /** До какой высоты доходят концы сзади. */
  end: number;
  /** Пышность. */
  vol?: number;
  /** Сколько прядей. */
  n: number;
  wave?: number;
  /** Собраны в хвост у точки. */
  tie?: V3;
  /** Пробор: волосы от него в стороны. */
  part?: boolean;
  flyaway?: number;
}

/** Волосы, зачёсанные назад (или от пробора в стороны), падают на шею и плечи. */
function swept(G: Groom, o: Swept) {
  const front = o.front ?? 0.3;
  const vol = o.vol ?? 1;
  const tip = v3();
  const field: Field = (p, t, n, out) => {
    const fore = sm(-0.26, 0.1, p.z);
    const side = sm(0.2, 0.35, Math.abs(p.x));
    if (o.part) out.set(Math.sign(p.x) * 0.9 * sm(0.34, 0.1, Math.abs(p.x)) * sm(-0.34, -0.12, p.z), -0.55 - 0.7 * Math.max(side, 1 - fore), -0.75 * fore - 0.15); // за макушкой пробор кончается: волосы падают прямо
    else out.set(p.x * 0.5 * (1 - fore), -(1 - fore) * 1.1 - 0.16 - 0.5 * side * (0.35 + 0.65 * sm(0.1, -0.2, p.z)), -0.95 * fore - 0.05);
    if (o.tie) out.lerp(tip.subVectors(o.tie, p).normalize(), 0.55 + 0.45 * sm(0.4, 0.15, p.distanceTo(o.tie)));
    // Вдоль кожи, пока прядь лежит на голове
    if (p.y > -0.12) out.addScaledVector(n, -out.dot(n));
    return out;
  };
  const layer = (roots: V3[], h: number, w: number, tile: Tile, ao: number, q: { stray?: number; len?: number } = {}) => G.step((G) => {
    for (const r of roots) {
      const phi = Math.atan2(r.x, r.z + 0.01);
      // Длина: от корня по дуге назад и вниз до конца
      const arc = o.tie ? r.distanceTo(o.tie) * 1.12 : Math.max(0.12, (r.y - o.end) * 0.96 + Math.max(0, r.z + 0.34) * 0.95);
      const len = arc * (q.len ?? 1) * (0.9 + 0.16 * G.r());
      const n = G.skull.normal(r);
      const d0 = field(r, 0, n, v3()).normalize().addScaledVector(n, 0.35 + 0.4 * vol * sm(1.3, 0.3, Math.abs(phi)));
      const lift = h * vol;
      const st = (q.stray ?? 0) * G.g();
      const path = G.grow(r, d0, len, (p, t, nn, out) => {
        field(p, t, nn, out);
        if (st) out.addScaledVector(v3().crossVectors(out, nn), st);
        return out;
      }, (t) => 0.004 + lift * sm(0, 0.16, t) * (1 - 0.35 * sm(0.5, 1, t) * +!o.tie) + 0.006 * G.r(), { hug: 0.85 });
      if (o.wave) wave(path, o.wave * len, 1.6, phi * 3.2 + G.g() * 0.7);
      G.card(path, { w: w * (0.8 + 0.4 * G.r()), tile, c: blend(o.c, o.c2, G.r() < (o.mix ?? 0.3) ? 0.5 + 0.5 * G.r() : 0.25 * G.r()), ao, root: 0.75, tip: o.tie ? 0.6 : 0.85, hang: o.tie ? undefined : hangs(-0.08), bow: 0.3 });
    }
  });
  layer(scalpRoots(G, G.n(o.n), o.low, front, 0.012), 0.012, 0.125, 'lock', 0.62);
  layer(scalpRoots(G, G.n(o.n * 0.85), o.low, front, 0.01), 0.028, 0.095, 'lock', 0.5, { stray: 0.12 });
  layer(scalpRoots(G, G.n(o.n * 0.5), o.low, front, 0.015), 0.04, 0.075, 'wisp', 0.35, { stray: 0.25, len: 0.96 });
  // Линия роста: узкие редкие прядки — край волос мягкий
  const edge: V3[] = [];
  const ne = Math.max(80, G.n(104));
  for (let i = 0; i < ne; i++) {
    const phi = ((i + 0.5 + G.g() * 0.4) / ne - 0.5) * 2 * 1.52;
    edge.push(G.skull.at(phi, lineAt(phi, o.low, front) + (i % 2 ? 0.006 : -0.006) + 0.01 * G.r()));
  }
  layer(edge.filter((_, i) => i % 2), 0.014, 0.075, 'lock', 0.45, { stray: 0.1, len: 0.9 });
  layer(edge.filter((_, i) => !(i % 2)), 0.02, 0.045, 'wisp', 0.3, { stray: 0.14, len: 0.8 });
  // Выбившиеся пряди: чуть выше остальных, не ореолом вокруг головы
  if (o.flyaway !== 0) layer(scalpRoots(G, G.n(14 * (o.flyaway ?? 1)), o.low, front, 0.03), 0.042, 0.04, 'wisp', 0.25, { stray: 0.4, len: 0.8 });
}

interface Fall {
  /** Долгота от уха до затылка: от phi0 до π с обеих сторон; высота корней и концов. */
  phi0: number;
  y0: number;
  end: number;
  c: Pair;
  c2: Pair;
  mix?: number;
  n: number;
  h?: number;
  wave?: number;
  w?: number;
  /** Насколько длиннее сзади, чем у висков. */
  back?: number;
  /** Концы завиваются наружу и вверх. */
  flip?: number;
}
/** Волосы, свисающие из-под шляпы или шлема: виски и затылок. */
function falling(G: Groom, o: Fall) {
  const h0 = o.h ?? 0.02;
  for (const [L, k, tile, w, ao] of [[0, 1, 'lock', 0.13, 0.55], [1, 0.9, 'lock', 0.1, 0.4], [2, 0.6, 'wisp', 0.075, 0.25]] as [number, number, Tile, number, number][]) G.step((G) => {
    const cnt = G.n(o.n * k);
    for (let i = 0; i < cnt; i++) {
      const a = lerp(o.phi0, Math.PI * 2 - o.phi0, (i + 0.5 + G.g() * 0.35) / cnt);
      const phi = a > Math.PI ? a - Math.PI * 2 : a;
      const rear = sm(o.phi0, 2.4, Math.abs(phi));
      const r = G.skull.at(phi, o.y0 + 0.03 * G.g());
      const end = o.end + (1 - rear) * (o.back ?? 0.1) + 0.06 * G.g() + L * 0.02;
      const len = Math.max(0.1, r.y - end) * 1.03;
      const h = h0 + L * 0.016;
      const st = 0.1 * G.g();
      const path = G.grow(r, v3(Math.sin(phi) * 0.3, -1, Math.cos(phi) * 0.3), len, (p, t, n, out) => out.set(n.x * 0.05 + st * n.z, -1, n.z * 0.05 - st * n.x), (t) => 0.004 + h * sm(0, 0.15, t), { hug: 0.5 });
      if (o.wave) wave(path, o.wave * len, 1.5 * len * 1.6, a * 4 + G.g() * 0.8);
      if (o.flip) for (const [j, q] of path.p.entries()) {
        const t = sm(0.55, 1, j / (path.p.length - 1)) * o.flip * (0.6 + 0.8 * ((i * 0.618) % 1));
        q.x += path.n[j].x * t;
        q.z += path.n[j].z * t;
        q.y += t * 0.75 * t / o.flip;
      }
      G.card(path, { w: (o.w ?? 1) * w * (0.8 + 0.4 * G.r()), tile, c: blend(o.c, o.c2, G.r() < (o.mix ?? 0.35) ? 0.5 + 0.5 * G.r() : 0.2 * G.r()), ao, root: 0.85, tip: 0.75, hang: hangs(0), bow: 0.35 });
    }
  });
}

/** Борода: поверхность, вокруг которой она растёт. u — от щеки (−1) до щеки (1), t — сверху вниз. */
interface Beard {
  /** Полуширина и толщина по ходу, длина, наклон вперёд. */
  wide: (t: number) => number;
  len: number;
  deep?: number;
  tilt?: number;
  /** Верх бороды (y) и место оси по z. */
  top?: number;
  z?: number;
  c: Pair;
  c2: Pair;
  mix?: number;
  n: number;
  w?: number;
  wave?: number;
  /** Насколько высоко поднимается на щёки (0…1) и докуда по долготе. */
  cheek?: number;
  reach?: number;
  /** Разброс длины. */
  ragged?: number;
  hang?: boolean;
}
function beard(G: Groom, o: Beard) {
  const H = G.skull.head;
  const top = o.top ?? H.my + 0.03;
  const zc = o.z ?? 0.3;
  const reach = o.reach ?? 1.25;
  const cheek = (phi: number) => H.my + (o.cheek ?? 1) * (0.005 + 0.06 * sm(0.3, 0.8, phi) + 0.24 * sm(0.8, 1.3, phi)) - 0.03 * sm(0.34, 0.1, phi) - 0.05 * sm(0.26, 0.2, phi);
  const jaw = (phi: number) => H.chin[1] - 0.005 + 0.2 * sm(0.35, 1.3, phi);
  const axis = v3(0, top, zc);
  // Край на щеках: короткие редкие волоски поверх длинных прядей — борода не начинается ровной чертой
  G.step((G) => {
    const cnt = G.n(o.n * 2.6);
    for (let i = 0; i < cnt; i++) {
      const phi = lerp(-1, 1, (i + 0.5 + G.g() * 0.4) / cnt) * Math.min(1.34, reach + 0.06);
      const ap = Math.abs(phi);
      if (ap < 0.42) continue;
      const root = G.skull.at(phi, cheek(ap) + 0.012 - 0.07 * G.r());
      const n0 = G.skull.normal(root);
      const s = Math.sign(phi);
      const len = (0.1 + 0.1 * G.r()) * (o.w ?? 1);
      G.card(G.grow(root, v3(-s * 0.15, -1, 0.35).addScaledVector(n0, 0.25), len, (_p, _t, _n, out) => out.set(-s * (0.12 + 0.25 * G.r()), -1, 0.3), (t) => 0.003 + 0.016 * t, { guard: false, hug: 0.5, steps: 4 }), { w: 0.05 * (0.7 + 0.6 * G.r()), tile: 'wisp', c: blend(o.c, o.c2, 0.6 * G.r()), ao: 0.3, root: 0.9, tip: 0.6, bow: 0.3 });
    }
  });
  const X = v3(1, 0, 0);
  const surf = (u: number, t: number, k: number): [V3, V3] => {
    const w = o.wide(t) * k;
    const a = u * 1.35;
    const q = v3(Math.sin(a) * w, -t * o.len, Math.cos(a) * w * (o.deep ?? 0.55)).applyAxisAngle(X, -(o.tilt ?? 0.1));
    const n = v3(Math.sin(a) * (o.deep ?? 0.55), 0.06, Math.cos(a)).applyAxisAngle(X, -(o.tilt ?? 0.1)).normalize();
    return [q.add(axis), n];
  };
  for (const [L, q, tile, w, ao, depth] of [[0, 1, 'lock', 0.12, 0.6, 0.78], [1, 0.9, 'lock', 0.1, 0.45, 0.93], [2, 0.55, 'wisp', 0.08, 0.3, 1.02]] as [number, number, Tile, number, number, number][]) G.step((G) => {
    const cnt = G.n(o.n * q);
    for (let i = 0; i < cnt; i++) {
      const u = ((i + 0.5) / cnt) * 2 - 1;
      const phi = clamp((u + 0.06 * G.g()) * reach, -reach, reach);
      const ap = Math.abs(phi);
      // Корни: верхний слой — от верхнего края бороды, нижние — ближе к челюсти
      const hi = cheek(ap), lo = jaw(ap);
      const y = lerp(hi, lo, clamp([0.7, 0.35, 0.08][L] + 0.3 * G.g(), 0, 1));
      const root = G.skull.at(phi, y);
      const n0 = G.skull.normal(root);
      const t0 = clamp((top - y) / o.len, 0, 0.9);
      const t1 = clamp(t0 + (1 - t0) * (1 - 0.34 * Math.abs(u) ** 1.6 - (o.ragged ?? 0.16) * G.r()) * [1, 0.94, 0.9][L], 0.1, 1);
      const long = (t1 - t0) * o.len;
      const N = Math.max(4, Math.min(G.k === 1 ? 8 : 14, Math.round(long / (G.k === 1 ? 0.16 : 0.085))));
      const path: Path = { p: [], n: [] };
      const lane = clamp(phi / reach + 0.05 * G.g(), -1, 1);
      for (let j = 0; j <= N; j++) {
        const s = j / N;
        const [c, n] = surf(lane, lerp(t0, t1, s), depth);
        const k = sm(0, Math.min(0.9, 0.2 / Math.max(0.1, long)), s);
        const at = root.clone().addScaledVector(n0, 0.012 * sm(0, 0.05, s)).lerp(c, k);
        const d = G.skull.dist(at);
        if (d < 0.006 && j) at.addScaledVector(G.skull.normal(at), 0.006 + 0.006 * L - d);
        path.p.push(j ? at : root.clone().addScaledVector(n0, -0.004));
        path.n.push(n0.clone().lerp(n, k).normalize());
      }
      if (o.wave) wave(path, o.wave, 1.9 * long + 0.5, u * 5 + G.g() * 0.8 + L);
      G.card(path, { w: (o.w ?? 1) * w * (0.8 + 0.4 * G.r()), tile, c: blend(o.c, o.c2, G.r() < (o.mix ?? 0.4) ? 0.5 + 0.5 * G.r() : 0.2 * G.r()), ao, root: 0.6, tip: 0.55, hang: o.hang === false ? undefined : (p) => -Math.max(0, top - 0.16 - p.y), bow: 0.4 });
    }
  });
}

/** Усы: волоски растут вдоль всей верхней губы и стекают общим потоком — от носа в стороны и вниз. */
function moustache(G: Groom, o: { flow: [number, number, number][]; c: Pair; c2: Pair; mix?: number; n: number; w: number; thick?: number; spread?: number; tip?: number; hang?: boolean; high?: number }) {
  const H = G.skull.head;
  const base = H.tip[1] - 0.05;
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3(o.flow.map(([x, y, z]) => v3(x * s, y, z)));
    const cnt = G.n(o.n);
    for (let i = 0; i < cnt; i++) {
      // a — откуда по губе начинается прядка, k — слой: снизу вверх и наружу
      const a = (((i * 0.618) % 1) ** 1.25) * 0.5;
      const k = G.r();
      const lane = G.g();
      const x = s * (0.004 + a * 2 * H.mw * 1.05);
      const y = lerp(base - 0.008 * (a * 2), H.lip[0] + 0.006, 0.12 + 0.75 * G.r() * (1 - k * 0.6)) + (o.high ?? 0);
      const root = G.skull.at(Math.atan2(x, Math.sqrt(Math.max(0.02, H.tip[2] ** 2 * 0.62 - x * x))), y);
      root.z = Math.max(root.z, 0.02 + faceFront(G, x, y));
      const n0 = v3(s * 0.25, 0.1, 1).normalize();
      const end = 0.86 + 0.14 * G.r();
      const N = G.k === 1 ? 5 : 8;
      const path: Path = { p: [], n: [] };
      const th = (o.thick ?? 0.03) * (0.25 + k);
      for (let j = 0; j <= N; j++) {
        const q = j / N;
        const at01 = lerp(a * 0.55, end, q);
        const c = curve.getPointAt(at01);
        const body = Math.sin(Math.PI * clamp(0.16 + at01 * 0.84, 0, 1)) ** 0.7;
        c.y += lane * (o.spread ?? 0.024) * body * (1 - 0.3 * q);
        c.x += s * lane * 0.012 * q;
        c.z += th * body;
        const m = sm(0, 0.34, q);
        const at = root.clone().lerp(c, m);
        path.p.push(j ? at : root.clone());
        path.n.push(n0.clone().set(s * (0.15 + 0.9 * at01), 0.3 + lane * 0.5, 1).normalize());
      }
      G.card(path, { w: o.w * (0.8 + 0.4 * G.r()), tile: k > 0.7 ? 'wisp' : 'lock', c: blend(o.c, o.c2, G.r() < (o.mix ?? 0.35) ? 0.4 + 0.6 * G.r() : 0.15 * G.r()), ao: 0.55 - 0.35 * k, root: 0.5, tip: o.tip ?? 0.5, hang: o.hang ? (p) => -Math.max(0, H.my - 0.12 - p.y) : undefined, bow: 0.5 });
    }
  }
}
/** Глубина лица спереди в точке (x, y): усы растут из настоящей верхней губы. */
function faceFront(G: Groom, x: number, y: number): number {
  let [a, b] = [0.2, 0.55];
  const q = v3();
  for (let i = 0; i < 9; i++) G.skull.dist(q.set(x, y, (a + b) / 2)) < 0 ? (a = (a + b) / 2) : (b = (a + b) / 2);
  return a - 0.02;
}

/** Коса из трёх прядей по кривой, с выбившимися волосками. out — наружу в точке. */
function braid(G: Groom, pts: [number, number, number][], r: number, loops: number, o: { c: Pair; c2: Pair; taper?: number; hang?: (p: V3) => number; fuzz?: number }) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => v3(...p)));
  const len = curve.getLength();
  const N = Math.round(loops * (G.k === 1 ? 7 : G.k === 2 ? 11 : 14));
  const taper = o.taper ?? 0.6;
  const frame = (t: number) => {
    const c = curve.getPointAt(t);
    const tg = curve.getTangentAt(t);
    const nr = v3(c.x, c.y * 0.15, c.z);
    nr.addScaledVector(tg, -nr.dot(tg)).normalize();
    return { c, tg, nr, sd: v3().crossVectors(tg, nr) };
  };
  const fr = Array.from({ length: N + 1 }, (_, i) => frame(i / N));
  const mid = (k: number, i: number) => {
    const q = clamp(i, 0, N);
    const a = (q / N) * loops * Math.PI * 2 + (k * Math.PI * 2) / 3;
    const R = r * lerp(1, taper, q / N);
    return fr[q].c.clone().addScaledVector(fr[q].sd, Math.sin(a) * R * 0.56).addScaledVector(fr[q].nr, Math.sin(a * 2) * R * 0.3);
  };
  for (let k = 0; k < 3; k++) {
    const c = blend(o.c, o.c2, [0.1, 0.5, 0.9][k]);
    G.rope((t) => {
      const i = Math.round(t * N);
      const tg = mid(k, i + 1).sub(mid(k, i - 1)).normalize();
      const b = fr[i].nr.clone().addScaledVector(tg, -fr[i].nr.dot(tg)).normalize();
      const R = r * lerp(1, taper, t) * (i === 0 || i === N ? 0.35 : 1);
      // Прядь в косе сплющена и шире там, где выходит наружу
      const a = (t * loops * Math.PI * 2 + (k * Math.PI * 2) / 3) * 2;
      return { c: mid(k, i), a: v3().crossVectors(tg, b), b, ra: R * (0.5 + 0.08 * Math.sin(a)), rb: R * 0.4 };
    }, N, len * 1.35, { c, hang: o.hang, shade: (t, an) => (0.72 + 0.3 * Math.sin((t * loops * Math.PI * 2 + (k * Math.PI * 2) / 3) * 2)) * (0.62 + 0.38 * sm(-1, 0.6, Math.sin(an))) });
  }
  // Выбившиеся волоски вдоль косы
  const f = G.n((o.fuzz ?? 1) * loops * 7);
  for (let i = 0; i < f; i++) {
    const t0 = G.r() * 0.86;
    const an = (G.r() - 0.5) * 2.6;
    const path: Path = { p: [], n: [] };
    const long = (0.1 + 0.08 * G.r()) / len;
    for (let j = 0; j <= 4; j++) {
      const t = Math.min(1, t0 + long * (j / 4));
      const { c, nr, sd } = frame(t);
      const R = r * lerp(1, taper, t) * (0.78 + 0.34 * Math.sin((j / 4) * Math.PI) + 0.12 * (j / 4) * G.r());
      const n = nr.clone().multiplyScalar(Math.cos(an)).addScaledVector(sd, Math.sin(an + j * 0.12));
      path.p.push(c.addScaledVector(n, R * 0.82));
      path.n.push(n.normalize());
    }
    G.card(path, { w: r * 0.5, tile: 'wisp', c: blend(o.c, o.c2, 0.4 + 0.6 * G.r()), ao: 0.1, root: 0.6, tip: 0.7, hang: o.hang });
  }
}

// ============================================================ Герои

/**
 * Что видно из волос: bare — голова открыта (или венец), hat — из-под своей шляпы или шлема, under — из-под шлема с
 * открытыми висками, fringe — чёлка под капюшоном, none — ничего.
 */
export type HairStyle = 'bare' | 'hat' | 'under' | 'fringe' | 'none';
/** Борода и усы: вся; только то, что выходит из-под глухого шлема; ничего. */
export type BeardStyle = 'full' | 'low' | 'none';

const BLACK = [pair('#100e13', '#26222c'), pair('#1a171f', '#3a3544')] as const;
const WHITE = [pair('#bdb7ac', '#f0ece3'), pair('#9a948b', '#d6d0c6')] as const;
const BROWN = [pair('#3a2a1a', '#6d5338'), pair('#4c3826', '#86694a')] as const;
// Те же волосы, убранные в хвост: лежат плотно, в складках темнее — поэтому сам цвет светлее
const BROWN_UP = [pair('#6e5235', '#9d7c55'), pair('#7e6040', '#b08f66')] as const;
const GREY = [pair('#4b4852', '#8f8b96'), pair('#6e6a75', '#c2bec8')] as const;
const RED = [pair('#5e220c', '#a84a1f'), pair('#7c3414', '#cf7236')] as const;
const AUBURN = [pair('#451c0b', '#86401c'), pair('#642a11', '#b45e2b')] as const;
const CHESTNUT = [pair('#45240f', '#7c4822'), pair('#563017', '#94592a')] as const;
const COAL = [pair('#0b0807', '#1e1612'), pair('#120d0b', '#33261f')] as const;

const SOOT = [pair('#1a100d', '#3d2a22'), pair('#2a1b15', '#5f4232')] as const;

const curveY = (keys: [number, number][]) => (t: number) => {
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], sm(keys[i - 1][0], keys[i][0], t));
  return keys[keys.length - 1][1];
};

const HAIR: Partial<Record<HeroClass, (G: Groom, s: HairStyle) => void>> = {
  // Короткие тугие завитки
  warrior(G, s) {
    if (s !== 'bare') return;
    for (const [k, h] of [[1, 0.0], [0.7, 0.01]] as const)
      for (const r of scalpRoots(G, Math.max(300, G.n(400)) * k, -0.1, 0.3, 0.004)) {
        const n = G.skull.normal(r);
        const edge = sm(0, 0.12, r.y - lineAt(Math.atan2(r.x, r.z + 0.01), -0.1));
        const d = v3(G.g(), G.g() + 0.2, G.g()).addScaledVector(n, 0.9).normalize();
        const turn = v3(G.g(), G.g(), G.g());
        G.card(G.grow(r, d, (0.045 + 0.05 * edge) * (0.8 + 0.5 * G.r()), (p, t, nn, out) => out.copy(turn).addScaledVector(nn, 0.25), () => 0.004 + h, { steps: 4, guard: false }), { w: 0.075, tile: 'curl', c: blend(COAL[0], COAL[1], G.r()), ao: 0.45, v: [0.02, 0.5], bow: 0.5 });
      }
  },
  // Седые волны до плеч, пробор посередине
  mage(G, s) {
    if (s === 'bare') {
      swept(G, { low: -0.15, c: WHITE[0], c2: WHITE[1], end: -0.58, n: 70, part: true, wave: 0.03, vol: 1.1 });
      // За макушкой, где пробор кончается, пряди падают прямо и закрывают кожу
      for (let i = 0; i < G.n(34); i++) {
        const r = G.skull.at(Math.PI + 0.3 * G.g(), lerp(0.3, 0.1, G.r()));
        const n = G.skull.normal(r);
        G.card(G.grow(r, v3(0.15 * G.g(), -0.6, -0.3).addScaledVector(n, 0.3), 0.5 + 0.2 * G.r(), (_p, _t, nn, out) => out.set(nn.x * 0.1, -1, 0), (t) => 0.006 + 0.02 * sm(0, 0.2, t), { hug: 0.7 }), { w: 0.1, tile: i % 3 ? 'lock' : 'wisp', c: blend(WHITE[0], WHITE[1], 0.5 * G.r()), ao: 0.35, root: 0.85, tip: 0.8, hang: hangs(-0.08), bow: 0.3 });
      }
      // Пробор: пряди растут от самой линии в обе стороны, кожа видна только тонкой полоской
      for (let i = 0; i < G.n(124); i++) {
        const sd = i % 2 ? 1 : -1;
        const r = v3();
        const th = lerp(1.25, -1.2, (i + G.r()) / G.n(124));
        const d = v3(0.02 * sd, Math.cos(th), Math.sin(th)).normalize();
        const cc = G.skull.c;
        let q = 0.45;
        for (let k = 0; k < 4; k++) q -= G.skull.dist(v3(cc.x + d.x * q, cc.y + d.y * q, cc.z + d.z * q));
        r.set(cc.x + d.x * q + sd * 0.004, cc.y + d.y * q, cc.z + d.z * q);
        if (r.y < 0.3) continue;
        const n = G.skull.normal(r);
        const back = 0.35 + 0.25 * G.r();
        G.card(G.grow(r, v3(sd, 0.25, -back).addScaledVector(n, 0.35), 0.3 + 0.16 * G.r(), (p, t, nn, out) => out.set(sd * (1 - 0.6 * t), -0.5 * t, -back - 0.3 * t).addScaledVector(nn, -out.dot(nn)), (t) => 0.004 + (i % 4 < 2 ? 0.026 : 0.04) * sm(0, 0.3, t), { hug: 0.9, guard: false }), { w: 0.1, tile: i % 3 ? 'lock' : 'wisp', c: blend(WHITE[0], WHITE[1], 0.5 * G.r()), ao: 0.3, root: 0.85, tip: 0.8, bow: 0.3 });
      }
    }
    else if (s !== 'none') falling(G, { phi0: 1.0, y0: 0.3, end: -0.56, c: WHITE[0], c2: WHITE[1], n: 36, wave: 0.045, h: 0.02 });
  },
  // Русые волосы: чёлка набок, сзади — хвост
  archer(G, s) {
    const [c, c2] = s === 'bare' ? BROWN_UP : BROWN;
    if (s === 'bare') {
      const tie = v3(0, 0.06, -0.47);
      swept(G, { low: -0.12, c, c2, end: -0.2, n: 74, tie, vol: 0.8, flyaway: 1.4 });
      for (let i = 0; i < G.n(26); i++) {
        const a = i * 2.4, q = Math.sqrt(G.r()) * 0.05;
        const r = v3(Math.cos(a) * q, tie.y + Math.sin(a) * q, tie.z - 0.02);
        const path: Path = { p: [], n: [] };
        const L = 0.34 + 0.12 * G.r();
        for (let j = 0; j <= 8; j++) {
          const t = j / 8;
          const w = 0.9 + 1.5 * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.1)) * (1 - 0.5 * t);
          path.p.push(v3(r.x * w + 0.015 * Math.sin(t * 5 + 1) + 0.02 * t * G.g(), lerp(r.y, r.y - L, t ** 1.25) + 0.05 * Math.sin(Math.PI * Math.min(1, t * 2)) * (1 - t), -0.49 - 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.3)) ** 0.8 + (r.y - tie.y) * -0.7 * w));
          path.n.push(v3(Math.cos(a) * 0.9, 0.25 - 0.1 * t, -0.8 + Math.sin(a) * 0.3).normalize());
        }
        G.card(path, { w: 0.07, tile: i % 4 ? 'lock' : 'wisp', c: blend(c, c2, G.r() * 0.8), ao: 0.35, root: 0.6, tip: 0.5, hang: hangs(0.02, 1.2), bow: 0.4 });
      }
    } else if (s === 'under') falling(G, { phi0: 1.25, y0: 0.1, end: -0.32, c, c2, n: 30, h: 0.014 });
    else if (s === 'fringe') {
      // Чёлка из-под капюшона: от макушки вперёд и набок, редкие прядки у глаз и висков
      for (const [L, k, tile, w, ao] of [[0, 1, 'lock', 0.1, 0.5], [1, 0.8, 'lock', 0.075, 0.35], [2, 0.7, 'wisp', 0.055, 0.2]] as [number, number, Tile, number, number][]) {
        const cnt = G.n(22 * k);
        for (let i = 0; i < cnt; i++) {
          const phi = lerp(-1.25, 1.2, (i + 0.5 + G.g() * 0.4) / cnt);
          const side = sm(0.55, 1.1, Math.abs(phi));
          const r = G.skull.at(phi, lineAt(phi, -0.12) + 0.05 + 0.035 * G.r() - 0.02 * side);
          const len = lerp(0.19 + 0.09 * sm(-0.7, 0.8, phi), 0.34, side) * (0.8 + 0.35 * G.r()) * [1, 0.94, 1.02][L];
          const st = G.g() * 0.3;
          G.card(G.grow(r, v3(0.35, 0.25, 1), len, (p, t, n, out) => out.set((0.62 + st) * (1 - side) + Math.sign(phi) * 0.05, -1, 0.1), (t) => 0.006 + (0.012 + L * 0.011) * sm(0, 0.2, t) + 0.012 * Math.sin(Math.PI * t), { guard: false, hug: 0.6, stiff: 11, steps: G.k === 1 ? 5 : 8 }), { w: w * (0.8 + 0.4 * G.r()), tile, c: blend(c, c2, G.r() * 0.9), ao, root: 0.9, tip: 0.55, bow: 0.3 });
        }
      }
    }
  },
  // Чёрные волосы назад, до плеч; несколько прядей упали на лицо
  hunter(G, s) {
    const [c, c2] = BLACK;
    if (s === 'bare') {
      swept(G, { low: -0.13, c, c2, end: -0.56, n: 96, vol: 1, wave: 0.014, mix: 0.35, flyaway: 1.6 });
      for (const [phi, dx, len, w] of [[-0.36, -0.3, 0.33, 0.05], [-0.22, -0.16, 0.22, 0.035], [0.3, 0.3, 0.29, 0.045], [0.45, 0.28, 0.4, 0.05], [-0.6, -0.2, 0.44, 0.045], [1.12, 0.03, 0.5, 0.06], [-1.14, -0.03, 0.47, 0.06], [1.28, 0, 0.56, 0.07], [-1.3, 0, 0.55, 0.07]] as const)
        for (let q = 0; q < 3; q++) {
          const r = G.skull.at(phi + 0.05 * G.g(), lineAt(phi, -0.13) + 0.018 + 0.06 * sm(0.7, 1.1, Math.abs(phi)));
          const side = sm(0.7, 1.1, Math.abs(phi));
          const d0 = G.skull.normal(r).multiplyScalar(lerp(0.9, 0.35, side)).add(v3(dx, lerp(0.75, -0.5, side), 0));
          G.card(G.grow(r, d0, len * (0.85 + 0.3 * G.r()), (p, t, n, out) => out.set(dx * (1 - t) + 0.08 * G.g(), -1, 0.2 * (1 - t) * (1 - side)), (t) => 0.008 + lerp(0.035, 0.016, side) * Math.sin(Math.PI * Math.min(1, t * 1.1)) + 0.006 * q, { guard: false, hug: 0.3 + 0.5 * side, stiff: 9, steps: G.k === 1 ? 6 : 10 }), { w: w * [1.1, 0.8, 0.7][q], tile: q ? 'wisp' : 'lock', c: blend(c, c2, 0.3 * q + 0.2 * G.r()), ao: 0.3, root: 0.6, tip: 0.35, hang: hangs(0.1, 0.5), bow: 0.4 });
        }
    } else if (s === 'under') falling(G, { phi0: 1.25, y0: 0.1, end: -0.5, c, c2, n: 32, h: 0.014 });
  },
  // Седеющие длинные волосы отшельника
  summoner(G, s) {
    const [c, c2] = GREY;
    if (s === 'bare') swept(G, { low: -0.12, c, c2, end: -0.6, n: 80, wave: 0.022, mix: 0.45, flyaway: 1.6 });
    else if (s === 'under') falling(G, { phi0: 1.25, y0: 0.1, end: -0.46, c, c2, n: 30, h: 0.014, wave: 0.03 });
    else if (s === 'fringe') {
      // Под капюшоном видны только волосы надо лбом и у висков: зачёсаны назад
      const front = scalpRoots(G, G.n(120), -0.12, 0.3, 0.004).filter((p) => p.z > 0.02);
      for (const r of front) {
        const phi = Math.atan2(r.x, r.z + 0.01);
        const n = G.skull.normal(r);
        G.card(G.grow(r, v3(r.x, 0.5, -0.4).addScaledVector(n, 0.5), 0.26 * (0.8 + 0.4 * G.r()), (p, t, nn, out) => out.set(p.x * 0.5, -0.35 * sm(0.7, 1.2, Math.abs(phi)), -1), (t) => 0.004 + 0.016 * sm(0, 0.3, t), { hug: 0.9, guard: false, steps: 5 }), { w: 0.085, tile: G.r() < 0.6 ? 'lock' : 'wisp', c: blend(c, c2, G.r()), ao: 0.45, root: 0.8, tip: 0.8 });
      }
    }
  },
  // Грива: густая шерсть ото лба назад, с затылка — на плечи; уши торчат из неё
  werewolf(G, s) {
    const C = (G.skull.head.coat ?? ['#26272b', '#5e5c5a', '#b9b1a2', '#75604c']).map((q) => new THREE.Color(q));
    const dark: Pair = [C[0].clone().multiplyScalar(0.6), C[0].clone().lerp(C[1], 0.5)];
    const light: Pair = [C[0].clone().lerp(C[1], 0.3), C[1].clone().lerp(C[2], 0.55)];
    if (s === 'none') return;
    const under = s !== 'bare';
    for (const [L, n, h, w, len] of [[0, 220, 0.01, 0.1, 0.28], [1, 250, 0.022, 0.08, 0.32], [2, 230, 0.034, 0.065, 0.34]] as const) G.step((G) => {
      const roots = scalpRoots(G, G.n(n), -0.16, 0.235, 0.0).filter((p) => (under ? p.y < 0.12 && p.z < 0.05 : true));
      for (const r of roots) {
        const phi = Math.atan2(r.x, r.z + 0.01);
        const a = Math.abs(phi);
        // Место уха
        if (a > 1.02 && a < 1.9 && r.y < 0.27 && r.y > -0.16) continue;
        const nn0 = G.skull.normal(r);
        const fore = sm(0.02, 0.32, r.z);
        const edge = sm(0, 0.1, r.y - lineAt(phi, -0.16, 0.235));
        const st = G.g() * 0.3 + 0.5 * Math.sin(r.x * 23 + r.y * 17);
        const long = len * (0.7 + 0.55 * G.r()) * (1 - 0.45 * fore) * (0.45 + 0.55 * edge) * (1 + 0.45 * sm(0.1, -0.2, r.y) * sm(0, -0.2, r.z));
        const lift = (under ? 0.4 : 1) * h * (0.35 + 0.65 * edge);
        const d0 = v3(r.x * 0.5 + st * 0.5, 0.25 * fore, -0.6).addScaledVector(nn0, under ? 0.2 : 0.25 + 0.4 * edge);
        const path = G.grow(r, d0, long, (p, t, nn, out) => out.set(p.x * 0.7 + st * nn.z, -1.1 * sm(-0.02, -0.36, p.z) - 0.18 * sm(0.3, 0.1, p.y), -sm(-0.47, 0.0, p.z) * 1.1 - 0.12 - st * nn.x), (t) => 0.004 + lift * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.05) * 0.72), { hug: under ? 0.9 : 0.6, stiff: 12, steps: G.k === 1 ? 4 : 7 });
        const crest = Math.max(fore, sm(0.22, 0.36, r.y) * sm(-0.3, -0.05, r.z));
        const spine = Math.exp(-((r.x / 0.11) ** 2)) * sm(0.15, -0.2, r.z);
        const k = clamp(0.1 + 0.24 * L + 0.4 * G.g() + 0.25 * Math.sin(r.x * 31 + r.y * 9) + 0.2 * sm(0.1, -0.3, r.y) - 0.5 * spine + 0.4 * crest, 0.45 * crest, 1);
        G.card(path, { w: w * (0.8 + 0.4 * G.r()) * (0.6 + 0.4 * edge) * (1 - 0.35 * fore), tile: L === 1 && fore < 0.3 ? 'fur' : L || fore > 0.35 ? 'wisp' : 'lock', c: blend(dark, light, k), ao: 0.5 - 0.35 * crest, root: 0.7, tip: 1, hang: hangs(-0.1, 0.8), bow: 0.35 });
      }
    });
    // Бакенбарды: светлый мех от скул назад и вниз, за челюсть и под ухо
    const fair: Pair = [C[1].clone().lerp(C[2], 0.25), C[2].clone()];
    for (const [L, n, w, len] of [[0, 84, 0.085, 0.2], [1, 84, 0.07, 0.24], [2, 64, 0.055, 0.25]] as const) G.step((G) => {
      const cnt = G.n(n);
      for (let i = 0; i < cnt; i++) {
        const s = i % 2 ? 1 : -1;
        const q = ((i * 0.618) % 1) ** 0.9;
        const phi = s * lerp(0.98, 2.25, q);
        const y = lerp(lerp(-0.02, -0.2, sm(0.1, 0.4, q)), -0.5, G.r()) + 0.02 * G.g();
        const r = G.skull.at(phi, y);
        const nn0 = G.skull.normal(r);
        const st = 0.25 * G.g();
        const path = G.grow(r, v3(s * 0.2, -0.75 + st, -0.55).addScaledVector(nn0, 0.35), len * (0.7 + 0.5 * G.r()) * lerp(0.6, 1, sm(-0.5, -0.25, y)), (_p, t, nn, out) => out.set(nn.x * 0.18, -0.85 - 0.5 * t + st, -0.62 + 0.3 * t + nn.z * 0.1), (t) => 0.005 + (0.014 + 0.012 * L) * sm(0, 0.5, t), { guard: false, hug: 0.25, stiff: 9, steps: G.k === 1 ? 4 : 6 });
        G.card(path, { w: w * (0.8 + 0.4 * G.r()), tile: L ? 'wisp' : 'lock', c: blend(fair, light, clamp(sm(0.05, 0.75, q) + 0.4 * G.g(), 0, 1)), ao: 0.45, root: 0.8, tip: 0.8, hang: hangs(-0.25, 0.6), bow: 0.35 });
      }
    });
  },
  // Рыжая грива до плеч и косы за ушами
  dwarf(G, s) {
    const [c, c2] = RED;
    if (s === 'none') return;
    if (s === 'bare') {
      swept(G, { low: -0.12, c, c2, end: -0.56, n: 92, vol: 1.15, wave: 0.026, mix: 0.4, flyaway: 1.4 });
    } else falling(G, { phi0: 1.4, y0: s === 'hat' ? 0.24 : 0.13, end: -0.6, c, c2, n: 40, h: s === 'hat' ? 0.026 : 0.018, wave: 0.03 });
    for (const sd of [-1, 1]) braid(G, [[sd * 0.33, -0.16, -0.12], [sd * 0.37, -0.34, -0.15], [sd * 0.4, -0.52, -0.14], [sd * 0.4, -0.7, -0.1]], 0.078, 4, { c, c2, taper: 0.62 });
  },
  // Взъерошенные тёмные вихры: стрижены кое-как, торчат во все стороны
  umbra(G, s) {
    const [c, c2] = SOOT;
    const tuft = (r: THREE.Vector3, len: number, drop: number, side: number, h: number, i: number) => {
      const n = G.skull.normal(r);
      const st = 0.35 * G.g();
      G.card(G.grow(r, v3(side * 0.5 + 0.35 * G.g(), 0.55, 0.3 * G.g()).addScaledVector(n, 1.0), len * (0.75 + 0.5 * G.r()), (p, t, nn, out) => out.set(side * 0.35 + st + p.x * 0.5, lerp(0.35, -1, t * drop), p.z * 0.6).addScaledVector(nn, 0.35 * (1 - t)), (t) => h + 0.03 * Math.sin(Math.PI * Math.min(1, t * 1.1)), { hug: 0.5 }), { w: 0.07, tile: i % 3 ? 'lock' : 'wisp', c: blend(c, c2, G.r() * 0.8), ao: 0.42, root: 0.5, tip: 0.4, hang: hangs(0.02, 0.5) });
    };
    if (s === 'bare') {
      swept(G, { low: -0.1, c, c2, end: -0.2, n: 60, vol: 0.9, flyaway: 2.4 });
      // Вихры на макушке и затылке; надо лбом — только чёлка
      for (let i = 0; i < G.n(90); i++) {
        const a = 1.15 + G.r() * (Math.PI * 2 - 2.3);
        tuft(G.skull.at(a, lerp(0.16, 0.38, G.r())), 0.15, 1.1, Math.sin(a) * 0.8, 0.014, i);
      }
    } else if (s === 'under') falling(G, { phi0: 1.25, y0: 0.1, end: -0.1, c, c2, n: 26, h: 0.012, flip: 0.04 });
    if (s === 'bare' || s === 'fringe') {
      // Чёлка клочьями: одни пряди падают на брови, другие торчат вбок
      for (const [L, k, tile, w, ao] of [[0, 1, 'lock', 0.095, 0.5], [1, 0.9, 'lock', 0.075, 0.35], [2, 0.9, 'wisp', 0.055, 0.2]] as [number, number, Tile, number, number][]) {
        const cnt = G.n(26 * k);
        for (let i = 0; i < cnt; i++) {
          const phi = lerp(-1.02, 1.02, (i + 0.5 + G.g() * 0.5) / cnt);
          const side = sm(0.6, 1.1, Math.abs(phi));
          const r = G.skull.at(phi, lineAt(phi, -0.1) + 0.045 + 0.04 * G.r() - 0.02 * side);
          const len = lerp(0.21 + 0.08 * Math.abs(Math.sin(phi * 4.3 + 1)), 0.28, side) * (0.7 + 0.6 * G.r());
          const st = G.g() * 0.75 * (1 - 0.7 * side) - 0.15;
          G.card(G.grow(r, v3(st * 0.6, 0.35, 1), len, (_p, t, _n, out) => out.set(st * (1 - side) + Math.sign(phi) * 0.16 * (0.4 + t) * (1 - side), -1, 0.14 + 0.22 * t), (t) => 0.006 + (0.014 + L * 0.012) * sm(0, 0.2, t) + 0.018 * Math.sin(Math.PI * t), { guard: false, hug: 0.55 }), { w, tile, c: blend(c, c2, G.r() * 0.9), ao, root: 0.5, tip: 0.35, hang: hangs(0.02, 0.6) });
        }
      }
    }
  },
  // Каштановые волны за ушами, концы завиваются наружу; виски зачёсаны назад, пышные бакенбарды
  trader(G, s) {
    const [c, c2] = CHESTNUT;
    if (s === 'none') return;
    if (s === 'bare') swept(G, { low: -0.12, c, c2, end: -0.27, n: 84, vol: 1.15, wave: 0.03, mix: 0.45, flyaway: 1.2 });
    else {
      falling(G, { phi0: 1.78, y0: s === 'hat' ? 0.24 : 0.12, end: -0.27, c, c2, n: 40, h: s === 'hat' ? 0.03 : 0.018, wave: 0.03, mix: 0.45, flip: 0.085 });
      // Виски: от лба назад, над ухом
      if (s === 'hat') for (const sd of [-1, 1])
        for (let i = 0; i < G.n(20); i++) {
          const q = G.r();
          const r = G.skull.at(sd * lerp(0.98, 1.36, q), lerp(0.25, 0.13, G.r() * (0.4 + 0.6 * q)));
          const n = G.skull.normal(r);
          G.card(G.grow(r, v3(0, -0.5, -1).addScaledVector(n, 0.5), 0.15 + 0.08 * G.r(), (p, t, nn, out) => out.set(0, -0.5 - 0.7 * t, -1).addScaledVector(nn, 0.15), (t) => 0.004 + 0.022 * Math.sin(Math.PI * Math.min(1, t * 0.9))), { w: 0.055 + 0.03 * G.r(), tile: q < 0.7 ? 'lock' : 'wisp', c: blend(c, c2, G.r() < 0.4 ? 0.7 : 0.1), ao: 0.45, root: 0.6, tip: 0.45, bow: 0.4 });
        }
    }
    // Бакенбарды: от виска вниз по щеке, к углу челюсти шире и пышнее; лежат на коже
    for (const sd of [-1, 1]) G.step((G) => {
      const n = G.n(190);
      for (let i = 0; i < n; i++) {
        // Сверху вниз: нижние ряды ложатся первыми
        const q = 1 - (i + 0.8 * G.r()) / n;
        const r = G.skull.at(sd * (lerp(1.36, 1.12, q) + lerp(0.045, 0.15, q) * G.g()), lerp(0.13, -0.21, q));
        const nn0 = G.skull.normal(r);
        G.card(G.grow(r, v3(-sd * 0.1, -1, 0.35).addScaledVector(nn0, 0.7), 0.05 + 0.035 * q + 0.02 * G.r(), (_p, t, nn, out) => out.set(-sd * 0.1, -1, 0.6 * t + 0.2).addScaledVector(nn, 0.1), (t) => 0.002 + (0.006 + 0.014 * q) * Math.sin(Math.PI * Math.min(1, t * 0.95)), { steps: 3 }), { w: 0.02 + 0.014 * G.r(), tile: 'wisp', c: blend(c, c2, G.r() * 0.8), ao: 0.2, root: 0.6, tip: 0.6, bow: 0.2 });
      }
    });
    if (s === 'hat') {
      furLine(G, hatFur(), SABLE);
      G.step(plume);
    }
  },
};

/** Алхимик: волосы цвета меди, у висков — выбившиеся прядки, толстая коса через левое плечо на грудь. */
HAIR.alchemist = (G, s) => {
  if (s === 'none') return;
  const c = pair('#4f1c0c', '#a8481e'), c2 = pair('#7a3012', '#d07a3a');
  if (s === 'hat' || s === 'bare') {
    swept(G, { low: -0.12, c, c2, end: -0.24, n: 92, vol: 1.1, tie: v3(-0.16, -0.16, -0.4), mix: 0.45, flyaway: 1.6 });
    for (const sd of [-1, 1]) for (let i = 0; i < G.n(9); i++) {
      const r = G.skull.at(sd * lerp(0.82, 1.12, G.r()), lineAt(0.95, -0.12) + 0.02 + 0.03 * G.r());
      const path = G.grow(r, v3(sd * 0.6, 0.1, 0.6), 0.3 + 0.16 * G.r(), (p, t, n, out) => out.set(sd * (0.25 - 0.4 * t), -1, 0.12), (t) => 0.008 + 0.03 * Math.sin(Math.PI * Math.min(1, t * 1.1)), { guard: false, hug: 0.4 });
      G.card(wave(path, 0.014, 1.4, i), { w: 0.045, tile: i % 2 ? 'lock' : 'wisp', c: blend(c, c2, G.r()), ao: 0.3, root: 0.8, tip: 0.6, hang: hangs(-0.05), bow: 0.3 });
    }
  } else falling(G, { phi0: 1.3, y0: 0.1, end: -0.4, c, c2, n: 34, h: 0.016, wave: 0.025 });
  braid(G, [[-0.13, -0.18, -0.43], [-0.3, -0.34, -0.38], [-0.5, -0.5, -0.16], [-0.53, -0.62, 0.12], [-0.46, -0.84, 0.34], [-0.42, -1.1, 0.42], [-0.41, -1.34, 0.42]], 0.105, 6.5, { c, c2, taper: 0.55, fuzz: 1.4 });
};
const BEARD: Partial<Record<HeroClass, (G: Groom, s: BeardStyle) => void>> = {
  mage(G, s) {
    const [c, c2] = WHITE;
    const wide = curveY([[0, 0.24], [0.14, 0.29], [0.35, 0.3], [0.6, 0.255], [0.8, 0.18], [0.93, 0.1], [1, 0.05]]);
    beard(G, { wide, len: 1.72, tilt: 0.24, top: -0.2, z: 0.28, deep: 0.5, c, c2, n: 32, w: 1.0, wave: 0.032, cheek: 1, ragged: 0.24 });
    if (s === 'full') moustache(G, { flow: [[0.0, -0.205, 0.43], [0.085, -0.222, 0.432], [0.16, -0.285, 0.405], [0.2, -0.4, 0.395], [0.19, -0.53, 0.42]], c, c2, n: 30, w: 0.05, thick: 0.04, spread: 0.034, hang: true });
  },
  summoner(G, s) {
    if (s !== 'full') return;
    const [c, c2] = GREY;
    beard(G, { wide: curveY([[0, 0.25], [0.3, 0.23], [0.65, 0.15], [0.9, 0.07], [1, 0.03]]), len: 0.52, tilt: 0.16, top: -0.2, z: 0.27, deep: 0.62, c, c2, n: 26, wave: 0.01, cheek: 0.9, ragged: 0.3, mix: 0.5 });
    moustache(G, { flow: [[0.0, -0.205, 0.4], [0.07, -0.218, 0.4], [0.13, -0.265, 0.375], [0.16, -0.345, 0.35], [0.155, -0.43, 0.34]], c, c2, n: 24, w: 0.042, thick: 0.03, spread: 0.024, mix: 0.5 });
  },
  dwarf(G, s) {
    const [c, c2] = RED;
    if (s === 'low') {
      // Из-под глухого шлема — концы бороды, заплетённые в косы
      for (const [x, L] of [[-0.17, 0.3], [0, 0.4], [0.17, 0.3]] as const)
        braid(G, Array.from({ length: 7 }, (_, i) => [x * (1 + 0.1 * (i / 6)), -0.4 - (L * i) / 6, lerp(0.33 - Math.abs(x) * 0.6, 0.52 - Math.abs(x) * 0.35, sm(0, 0.55, i / 6))] as [number, number, number]), 0.062, 3.5, { c, c2, taper: 0.55 });
      return;
    }
    if (s !== 'full') return;
    // Борода до косы, которая лежит под ней дугой
    beard(G, { wide: curveY([[0, 0.3], [0.5, 0.31], [1, 0.26]]), len: 0.34, tilt: 0.1, top: -0.2, z: 0.16, deep: 0.85, c, c2, n: 30, cheek: 1, ragged: 0.25, reach: 1.3, hang: false });
    const path = new THREE.CatmullRomCurve3([[-0.4, 0.14, 0.06], [-0.42, -0.12, 0.16], [-0.32, -0.36, 0.28], [0, -0.5, 0.36], [0.32, -0.36, 0.28], [0.42, -0.12, 0.16], [0.4, 0.14, 0.06]].map(([x, y, z]) => v3(x, y, z)));
    const bp = (t0: number, t1: number) => Array.from({ length: 9 }, (_, i) => path.getPointAt(t0 + ((t1 - t0) * i) / 8).toArray() as [number, number, number]);
    braid(G, bp(0, 0.5), 0.085, 5.5, { c, c2, taper: 0.95 });
    braid(G, bp(1, 0.5), 0.085, 5.5, { c, c2, taper: 0.95 });
    moustache(G, { flow: [[0.0, -0.17, 0.43], [0.12, -0.186, 0.436], [0.22, -0.25, 0.4], [0.27, -0.36, 0.36], [0.25, -0.49, 0.345]], c: AUBURN[0], c2: AUBURN[1], n: 34, w: 0.055, thick: 0.05, spread: 0.036, tip: 0.4 });
  },
};

BEARD.trader = (G, s) => {
  if (s !== 'full') return;
  // Пышные усы торговца: расчёсаны в стороны, концы нафабрены и закручены вверх
  const [c, c2] = CHESTNUT;
  moustache(G, { flow: [[0.0, -0.185, 0.45], [0.09, -0.208, 0.462], [0.19, -0.238, 0.432], [0.285, -0.215, 0.385], [0.335, -0.145, 0.365], [0.318, -0.085, 0.375], [0.275, -0.085, 0.4]], c, c2, n: 46, w: 0.052, thick: 0.05, spread: 0.034, tip: 0.35, mix: 0.45 });
};

const made = new Map<string, THREE.BufferGeometry | null>();
/**
 * Волосы и борода героя одной формой; null — ничего не видно. Форма общая у всех героев класса с этим видом; вершины остаются
 * в памяти (около 0,4 МБ): портреты и иконки рисует второй рендерер, ему нужна та же форма.
 */
export function hairGeo(cls: HeroClass, hair: HairStyle, face: BeardStyle): THREE.BufferGeometry | null {
  const head = HEADS[cls];
  if (!head) return null;
  const key = `${head.id}|${hair}|${face}|${DETAIL.level}`;
  return memo(made, key, () => {
    const skull = memo(skulls, head.id, () => new Skull(head));
    const G = new Groom(skull, 7 + cls.length * 131, key);
    G.shade = { mage: 0.55, summoner: 0.75 }[cls as string] ?? 1;
    HAIR[cls]?.(G, hair);
    if (face !== 'none') {
      const from = G.pos.length;
      BEARD[cls]?.(G, face);
      // Из-под глухого шлема борода выходит ниже
      if (face === 'low' && cls === 'mage') for (let i = from + 1; i < G.pos.length; i += 3) G.pos[i] -= 0.18;
    }
    for (const k of pieces.keys()) if (k.startsWith(key)) pieces.delete(k);
    return G.idx.length ? G.done() : null;
  });
}

// ============================================================ Меховая оторочка

/** Соболь: тёмная подпушка, рыжеватая ость. */
const SABLE: [Pair, Pair] = [pair('#3b2517', '#6a452a'), pair('#4a2f1c', '#8a5f3a')];
export interface FurLine {
  curve: THREE.Curve<V3>;
  /** Куда валик смотрит наружу на доле q. */
  out: (q: number) => V3;
  r: number;
  n: number;
  /** Насколько далеко по валику вбок растёт мех (радианы от наружной стороны); сдвиг середины. */
  span: number;
  turn?: number;
  len?: number;
}
/** Мех по валику: ворс лежит от середины в обе стороны и немного вдоль. */
function furLine(G: Groom, lines: FurLine[], [c, c2]: [Pair, Pair]) {
  const T = v3(), S = v3(), N = v3(), D = v3();
  for (const [li, L] of lines.entries()) G.step((G) => {
    const cnt = G.n(L.n);
    for (let i = 0; i < cnt; i++) {
      const q = clamp((i + 0.5 + G.g() * 0.7) / cnt, 0.001, 0.999);
      const o = L.out(q).normalize();
      const at = L.curve.getPointAt(q);
      T.copy(L.curve.getTangentAt(q));
      S.crossVectors(T, o).normalize();
      const th = (((i * 0.618) % 1) * 2 - 1) * L.span;
      const a = th + (L.turn ?? 0);
      N.copy(o).multiplyScalar(Math.cos(a)).addScaledVector(S, Math.sin(a));
      D.copy(S).multiplyScalar(Math.cos(a) * (Math.sign(th) * 0.55 + th * 0.25)).addScaledVector(o, -Math.sin(a) * Math.sign(th) * 0.55).addScaledVector(T, 0.5 * G.g() + 0.3 * (li % 2 ? -1 : 1)).addScaledVector(N, 0.5).normalize();
      const len = L.r * (L.len ?? 1.5) * (i % 3 === 0 ? 1.25 : 0.95) * (0.8 + 0.4 * G.r());
      const p = at.clone().addScaledVector(N, L.r * 0.82);
      const P: V3[] = [], NN: V3[] = [];
      const steps = G.k === 1 ? 2 : 3;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        P.push(p.clone().addScaledVector(D, len * t).addScaledVector(N, len * (0.35 * t - 0.5 * t * t)).add(v3(0, -0.14 * len * t * t, 0)));
        NN.push(N.clone().addScaledVector(D, 0.35 * t).normalize());
      }
      const long = i % 3 === 0;
      G.card({ p: P, n: NN }, { w: L.r * (long ? 0.9 : 1.25) * (0.8 + 0.4 * G.r()), tile: long ? 'wisp' : 'lock', v: [long ? 0.1 : 0.42, 0.985], c: blend(c, c2, G.r() ** 1.5), ao: 0.42, root: 0.9, tip: 0.85, bow: 0.3 });
    }
  });
}
/** Страусовое перо шапки: стержень дугой назад, по бокам — пушистые бородки; качается вместе с волосами. */
function plume(G: Groom) {
  const spine = new THREE.CatmullRomCurve3([[0.3, 0.33, 0.4], [0.37, 0.5, 0.36], [0.4, 0.66, 0.2], [0.35, 0.74, -0.04], [0.25, 0.7, -0.28], [0.15, 0.57, -0.46], [0.11, 0.45, -0.52]].map(([x, y, z]) => v3(x, y, z)));
  const teal: Pair = pair('#0f4f52', '#2aa39a'), lit: Pair = pair('#1c6f6c', '#7fd6c4');
  const cream: Pair = pair('#8a6a2c', '#f2dfa6');
  const T = v3(), up = v3();
  const n = G.n(290);
  const V_UP = v3();
  for (let i = 0; i < n; i++) {
    const q = 0.03 + 0.97 * ((i + 0.5 * G.r()) / n);
    const at = spine.getPointAt(q);
    T.copy(spine.getTangentAt(q));
    // Плоскость пера слегка закручена: снаружи видна лицевая сторона
    up.set(0.55, 0.8, 0.15).addScaledVector(T, -up.set(0.55, 0.8, 0.15).dot(T)).normalize();
    const S = v3().crossVectors(T, up).normalize();
    const sd = i % 2 ? 1 : -1;
    // Бородки расходятся пучком, а не в одной плоскости: сбоку перо остаётся пушистым, а не ниткой
    const fan = i % 3 === 0 ? 0 : (i % 3 === 1 ? 1 : -1) * (0.55 + 0.5 * G.r());
    S.multiplyScalar(Math.cos(fan)).addScaledVector(up, sd * Math.sin(fan)).normalize();
    up.crossVectors(S, T).multiplyScalar(up.dot(V_UP.crossVectors(S, T)) < 0 ? -1 : 1).normalize();
    const wide = Math.sin(Math.PI * clamp(0.1 + q * 0.86, 0, 1)) ** 0.55;
    const len = (0.19 + 0.05 * G.g()) * wide + 0.03;
    const lean = 0.35 + 0.75 * q + 0.15 * G.g();
    const P: V3[] = [], N: V3[] = [];
    const K = G.k === 1 ? 3 : 5;
    for (let k = 0; k <= K; k++) {
      const t = k / K;
      P.push(at.clone().addScaledVector(S, sd * len * (t - 0.28 * t * t)).addScaledVector(T, len * lean * t * (0.5 + 0.5 * t)).addScaledVector(up, len * (0.3 * Math.sin(Math.PI * t * 0.7) - 0.45 * t * t) + 0.012 * G.g() * t));
      N.push(up.clone().addScaledVector(S, sd * 0.5 * t).normalize());
    }
    const tipK = sm(0.7, 1, q);
    G.card({ p: P, n: N }, { w: 0.05 + 0.03 * G.r(), tile: i % 3 ? 'lock' : 'wisp', v: [0.2, 0.985], c: tipK > G.r() ? cream : blend(teal, lit, G.r()), ao: 0.35, root: 0.5, tip: 0.8, bow: 0.25, hang: () => 0.25 + 0.9 * q });
  }
  const A = v3(), Bv = v3();
  G.rope((t) => { const q = t * 0.97; T.copy(spine.getTangentAt(q)); A.set(0.55, 0.8, 0.15).addScaledVector(T, -A.set(0.55, 0.8, 0.15).dot(T)).normalize(); Bv.crossVectors(T, A); const r = lerp(0.011, 0.003, t); return { c: spine.getPointAt(q), a: A.clone(), b: Bv.clone(), ra: r, rb: r }; }, 16, 1.1, { c: pair('#c9a865', '#efe0b0'), ring: 5, hang: () => 0.6 });
}
/** Меховая деталь одежды своей формой (материал — hairMat). */
export function furTrim(key: string, lines: () => FurLine[], col?: [[string, string], [string, string]]): THREE.BufferGeometry {
  return memo(made, `fur|${key}|${DETAIL.level}`, () => {
    const G = new Groom(null as never, 31, `fur|${key}|${DETAIL.level}`);
    furLine(G, lines(), col ? [pair(...col[0]), pair(...col[1])] : SABLE);
    for (const k of pieces.keys()) if (k.startsWith(`fur|${key}`)) pieces.delete(k);
    return G.done();
  })!;
}

/** Что видно из волос героя под этим головным убором (вид вещи и ранг редкости; null — свой убор). */
export function hairStyle(cls: HeroClass, helm: string | null, rank: number): [HairStyle, BeardStyle] {
  const face: BeardStyle = helm === 'greathelm' ? (cls === 'mage' || cls === 'dwarf' ? 'low' : 'none') : 'full';
  const own: Record<HeroClass, HairStyle> = { warrior: 'none', mage: 'hat', archer: 'fringe', hunter: 'bare', summoner: 'fringe', werewolf: 'bare', dwarf: 'hat', trader: 'hat', umbra: 'fringe', alchemist: 'hat' };
  if (!helm) return [own[cls], face];
  if (helm === 'circlet') return ['bare', face];
  if (helm === 'hornhelm' || (helm === 'helm' && (rank >= 3 || rank === 0))) return ['under', face];
  if (helm === 'hood') return [cls === 'archer' || cls === 'umbra' ? 'fringe' : 'none', face];
  if (helm === 'skullhelm') return [cls === 'mage' ? 'hat' : 'none', face];
  return ['none', face];
}
