import * as THREE from 'three';
import { smoothNormals } from './anatomy';
import type { HeroClass } from '@game/shared';
import { DETAIL } from './detail';
import { fine } from './details';
import type { Rig } from './equipment';
import { memo } from './pace';

/**
 * Крой по телу: всё, что надето на торс, строится от настоящей поверхности героя (у гнома живот, у оборотня широкая
 * грудь), а не от прямоугольников и колец. Точка задаётся углом вокруг тела a (0 — грудь, ±π — спина) и высотой y.
 * skin — лист-панель (пластина, полотнище), strap — ремень, pipe — кант, studs — заклёпки, tail — полы и юбки.
 */

export type V3 = [number, number, number];
export type AY = [number, number];
export type Surf = (a: number, y: number) => number;

const cache = new Map<string, THREE.BufferGeometry>();
export function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  return memo(cache, `${DETAIL.level}|${key}`, () => {
    const g = make();
    g.userData.shared = true;
    return g;
  });
}

const NA = 32;
const NY = 18;
const Y0 = 0.02;
const Y1 = 0.78;

/** Радиус поверхности торса по углу и высоте (снят лучами один раз на форму). */
export function torsoSurf(geo: THREE.BufferGeometry): Surf {
  let t = geo.userData.surf as Float32Array | undefined;
  if (!t) {
    t = new Float32Array(NA * (NY + 1));
    // Каждый треугольник режем горизонтальными плоскостями и смотрим, какие лучи из оси его пересекают (лучи по всем треугольникам — секунды)
    const p = geo.attributes.position, idx = geo.index;
    const n = idx ? idx.count : p.count;
    const step = (Math.PI * 2) / NA, dy = (Y1 - Y0) / NY;
    const vx = [0, 0, 0], vy = [0, 0, 0], vz = [0, 0, 0];
    for (let k = 0; k < n; k += 3) {
      for (let e = 0; e < 3; e++) {
        const v = idx ? idx.getX(k + e) : k + e;
        vx[e] = p.getX(v);
        vy[e] = p.getY(v);
        vz[e] = p.getZ(v);
      }
      const j0 = Math.max(0, Math.ceil((Math.min(vy[0], vy[1], vy[2]) - Y0) / dy)), j1 = Math.min(NY, Math.floor((Math.max(vy[0], vy[1], vy[2]) - Y0) / dy));
      for (let j = j0; j <= j1; j++) {
        const y = Y0 + j * dy;
        let m = 0, ax = 0, az = 0, bx = 0, bz = 0;
        for (let e = 0; e < 3 && m < 2; e++) {
          const f = (e + 1) % 3;
          if (vy[e] > y === vy[f] > y) continue;
          const q = (y - vy[e]) / (vy[f] - vy[e]);
          const x = vx[e] + (vx[f] - vx[e]) * q, z = vz[e] + (vz[f] - vz[e]) * q;
          if (m++) (bx = x), (bz = z);
          else (ax = x), (az = z);
        }
        if (m < 2) continue;
        let a0 = Math.atan2(ax, az), a1 = Math.atan2(bx, bz);
        if (a0 > a1) [a0, a1] = [a1, a0];
        if (a1 - a0 > Math.PI) [a0, a1] = [a1, a0 + Math.PI * 2];
        for (let i = Math.ceil(a0 / step - 1e-6); i <= a1 / step + 1e-6; i++) {
          const sn = Math.sin(i * step), cs = Math.cos(i * step), ex = bx - ax, ez = bz - az;
          const den = sn * ez - cs * ex;
          const r = Math.abs(den) < 1e-9 ? Math.max(Math.hypot(ax, az), Math.hypot(bx, bz)) : (ax * ez - az * ex) / den;
          const c = j * NA + (((i % NA) + NA) % NA);
          if (r > t[c]) t[c] = r;
        }
      }
    }
    for (let c = 0; c < t.length; c++) if (!t[c]) t[c] = c >= NA ? t[c - NA] : 0.28;
    geo.userData.surf = t;
  }
  const T = t;
  return (a, y) => {
    const u = ((((a / (Math.PI * 2)) % 1) + 1) % 1) * NA;
    const v = Math.min(NY, Math.max(0, ((y - Y0) / (Y1 - Y0)) * NY));
    const i = Math.floor(u) % NA;
    const j = Math.min(NY - 1, Math.floor(v));
    const fu = u - Math.floor(u);
    const fv = v - j;
    const i2 = (i + 1) % NA;
    const r = (T[j * NA + i] * (1 - fu) + T[j * NA + i2] * fu) * (1 - fv) + (T[(j + 1) * NA + i] * (1 - fu) + T[(j + 1) * NA + i2] * fu) * fv;
    // Ниже пояса ткань и чешуя расходятся колоколом
    return y < Y0 ? r * (1 + (Y0 - y) * 0.75) : r;
  };
}

/** Лист: сетка nu×nv по функции точки (u, v ∈ 0…1). UV — в долях листа × rep. closed — края u = 0 и 1 сходятся в шов. */
export function sheet(key: string, nu: number, nv: number, f: (u: number, v: number) => V3, rep: [number, number] = [2, 2], closed = false): THREE.BufferGeometry {
  return cached(`sheet|${key}`, () => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        pos.push(...f(i / nu, j / nv));
        uv.push((i / nu) * rep[0], (1 - j / nv) * rep[1]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    smoothNormals(g);
    if (closed) {
      // Шов: нормали крайних столбцов усредняются — иначе по спине видна грань
      const n = g.attributes.normal;
      const p = new THREE.Vector3();
      const q = new THREE.Vector3();
      for (let j = 0; j <= nv; j++) {
        const a = j * (nu + 1);
        const b = a + nu;
        p.fromBufferAttribute(n, a).add(q.fromBufferAttribute(n, b)).normalize();
        n.setXYZ(a, p.x, p.y, p.z);
        n.setXYZ(b, p.x, p.y, p.z);
      }
    }
    return g;
  });
}

export interface SkinOpts {
  /** Верх и низ панели (от угла). */
  top: number | ((a: number) => number);
  low: number | ((a: number) => number);
  /** Отступ от тела; v — доля высоты сверху вниз. */
  off: number | ((a: number, y: number, v: number) => number);
  /** Углы краёв; без них панель идёт вокруг всего тела (шов на спине). Могут зависеть от доли высоты. */
  a0?: number | ((v: number) => number);
  a1?: number | ((v: number) => number);
  nu?: number;
  nv?: number;
  rep?: [number, number];
}

export interface TailOpts {
  a0: number;
  a1: number;
  y0: number;
  y1: number | ((a: number) => number);
  /** Насколько подол дальше от тела, чем пояс. */
  flare: number;
  off?: number;
  folds?: number;
  amp?: number;
  v0?: number;
  v1?: number;
  rep?: [number, number];
  nu?: number;
  nv?: number;
}

export interface Body {
  S: Surf;
  P(a: number, y: number, o: number): V3;
  /** Нормаль поверхности в точке: куда смотрят бляхи, знаки, пряжки. */
  N(a: number, y: number): THREE.Vector3;
  skin(name: string, o: SkinOpts): THREE.BufferGeometry;
  strap(name: string, pts: AY[], w: number, off: number | ((v: number) => number), n?: number, rep?: [number, number]): THREE.BufferGeometry;
  pipe(name: string, pts: AY[], r: number, off: number, n?: number): THREE.BufferGeometry;
  studs(name: string, pts: AY[], r: number, off: number): THREE.BufferGeometry;
  tail(name: string, o: TailOpts): THREE.BufferGeometry;
  /** Своя сетка по телу: f(u, v) — точка (см. sheet). */
  sheet(name: string, nu: number, nv: number, f: (u: number, v: number) => V3, rep?: [number, number]): THREE.BufferGeometry;
}

const num = (f: number | ((x: number) => number) | undefined, x: number, d: number) => (f === undefined ? d : typeof f === 'number' ? f : f(x));

/** Ломаная по поверхности, сглаженная сплайном. */
function curve(pts: AY[]) {
  return new THREE.CatmullRomCurve3(pts.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
}

/**
 * Крой по телу героя cls. raise — насколько тело толще торса (мех оборотня): общий добавочный отступ.
 * over — рельеф поверх торса (мышцы): ремни и раскраска лягут по нему; name — его имя для кэша форм.
 */
export function bodyOf(rig: Rig, cls: HeroClass, raise = 0, over?: { name: string; f: Surf }): Body {
  const S0 = torsoSurf(rig.torsoMesh.geometry);
  const S: Surf = over ? (a, y) => S0(a, y) + over.f(a, y) : S0;
  const id = `${cls}|${raise}${over ? `|${over.name}` : ''}`;
  const P = (a: number, y: number, o: number): V3 => {
    const R = S(a, y) + o + raise;
    return [Math.sin(a) * R, y, Math.cos(a) * R];
  };
  const N = (a: number, y: number) => {
    const e = 0.05;
    const h = 0.02;
    const u = new THREE.Vector3(...P(a + e, y, 0)).sub(new THREE.Vector3(...P(a - e, y, 0)));
    const v = new THREE.Vector3(...P(a, y + h, 0)).sub(new THREE.Vector3(...P(a, y - h, 0)));
    return u.cross(v).normalize();
  };
  return {
    S,
    P,
    N,
    sheet: (name, nu, nv, f, rep = [2, 2]) => sheet(`own|${id}|${name}`, fine() ? nu : Math.ceil(nu / 2), nv, f, rep),
    skin(name, o) {
      const full = o.a0 === undefined && o.a1 === undefined;
      const nu = Math.round((o.nu ?? (full ? 64 : 24)) * (fine() ? 1 : 0.5));
      const nv = Math.max(1, Math.round((o.nv ?? 12) * (fine() ? 1 : 0.5)));
      return sheet(`skin|${id}|${name}`, nu, nv, (u, v) => {
        const a0 = num(o.a0, v, -Math.PI);
        const a1 = num(o.a1, v, Math.PI);
        const a = a0 + (a1 - a0) * u;
        const top = num(o.top, a, 0.75);
        const low = num(o.low, a, 0.1);
        const y = top + (low - top) * v;
        return P(a, y, typeof o.off === 'number' ? o.off : o.off(a, y, v));
      }, o.rep ?? [full ? 4 : 2, 2], full);
    },
    strap(name, pts, w, off, n = 18, rep = [0.5, 4]) {
      const cv = curve(pts);
      return sheet(`strap|${id}|${name}`, 4, fine() ? n : Math.ceil(n / 2), (u, v) => {
        const p = cv.getPoint(v);
        const q = cv.getPoint(Math.min(1, v + 0.02));
        const q0 = cv.getPoint(Math.max(0, v - 0.02));
        const R = S(p.x, p.y);
        const dx = (q.x - q0.x) * R;
        const dy = q.y - q0.y;
        const l = Math.hypot(dx, dy) || 1;
        const k = (u - 0.5) * w;
        const edge = Math.abs(u - 0.5) * 2;
        return P(p.x + ((-dy / l) * k) / R, p.y + (dx / l) * k, (typeof off === 'number' ? off : off(v)) * (edge > 0.9 ? 0.4 : 1));
      }, rep);
    },
    pipe(name, pts, r, off, n = 32) {
      return cached(`pipe|${id}|${name}`, () => {
        const cv = curve(pts);
        const nn = fine() ? n : Math.ceil(n / 2);
        const m = fine() ? 6 : 4;
        const C: THREE.Vector3[] = [];
        const U: THREE.Vector3[] = [];
        for (let i = 0; i <= nn; i++) {
          const p = cv.getPoint(i / nn);
          C.push(new THREE.Vector3(...P(p.x, p.y, off)));
          U.push(N(p.x, p.y));
        }
        const pos: number[] = [];
        const idx: number[] = [];
        const t = new THREE.Vector3();
        const b = new THREE.Vector3();
        for (let i = 0; i <= nn; i++) {
          t.subVectors(C[Math.min(nn, i + 1)], C[Math.max(0, i - 1)]).normalize();
          b.crossVectors(t, U[i]).normalize();
          for (let j = 0; j < m; j++) {
            const w = (j / m) * Math.PI * 2;
            const c = Math.cos(w) * r;
            const s = Math.sin(w) * r;
            pos.push(C[i].x + U[i].x * c + b.x * s, C[i].y + U[i].y * c + b.y * s, C[i].z + U[i].z * c + b.z * s);
          }
        }
        for (let i = 0; i < nn; i++)
          for (let j = 0; j < m; j++) {
            const p = i * m + j;
            const q = i * m + ((j + 1) % m);
            idx.push(p, p + m, q, q, p + m, q + m);
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        smoothNormals(g);
        // Лицом наружу: вершина на внешней стороне должна смотреть от оси кольца
        const nx = g.attributes.normal;
        if (new THREE.Vector3().fromBufferAttribute(nx, 0).dot(U[0]) < 0) {
          for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
          g.setIndex(idx);
          smoothNormals(g);
        }
        return g;
      });
    },
    studs(name, pts, r, off) {
      return cached(`studs|${id}|${name}`, () => {
        // Шляпка — пологий купол из двух колец
        const m = fine() ? 8 : 5;
        const pos: number[] = [];
        const idx: number[] = [];
        const x = new THREE.Vector3();
        const z = new THREE.Vector3();
        for (const [a, y] of pts) {
          const c = new THREE.Vector3(...P(a, y, off));
          const n = N(a, y);
          x.set(0, 1, 0).cross(n).normalize();
          z.crossVectors(n, x).normalize();
          const b = pos.length / 3;
          pos.push(c.x + n.x * r * 0.75, c.y + n.y * r * 0.75, c.z + n.z * r * 0.75);
          for (const [k, h] of [[0.7, 0.55], [1, -0.05]] as const)
            for (let i = 0; i < m; i++) {
              const w = (i / m) * Math.PI * 2;
              const cx = Math.cos(w) * r * k;
              const cz = Math.sin(w) * r * k;
              pos.push(c.x + n.x * h * r + x.x * cx + z.x * cz, c.y + n.y * h * r + x.y * cx + z.y * cz, c.z + n.z * h * r + x.z * cx + z.z * cz);
            }
          for (let i = 0; i < m; i++) {
            const i1 = (i + 1) % m;
            idx.push(b, b + 1 + i, b + 1 + i1, b + 1 + i, b + 1 + m + i, b + 1 + i1, b + 1 + i1, b + 1 + m + i, b + 1 + m + i1);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        smoothNormals(g);
        return g;
      });
    },
    tail(name, o) {
      const { a0, a1, y0, flare, off = 0.03, folds = 9, amp = 0.014, v0 = 0, v1 = 1 } = o;
      const k = fine() ? 1 : 0.6;
      const nu = o.nu ?? Math.max(8, Math.round((Math.abs(a1 - a0) / (Math.PI * 2)) * folds * 6 * k));
      const nv = o.nv ?? Math.max(1, Math.round(9 * (v1 - v0) * k));
      return sheet(`tail|${id}|${name}`, nu, nv, (u, w) => {
        const a = a0 + (a1 - a0) * u;
        const v = v0 + (v1 - v0) * w;
        const yb = num(o.y1, a, -0.3);
        const y = y0 + (yb - y0) * v;
        const f = (Math.cos(a * folds) * 0.7 + Math.cos(a * folds * 2.3 + 1.1) * 0.3) * amp * v;
        // От плеч полотно лежит на самой выпуклой точке спины выше себя, ниже пояса — висит от него
        let top = S(a, y0);
        if (y0 > 0.4) for (let q = y0; q > Math.max(y, 0.1); q -= 0.03) top = Math.max(top, S(a, q));
        const R = top + raise + off + flare * (v * 0.85 + v * v * 0.15) + f;
        return [Math.sin(a) * R, y, Math.cos(a) * R];
      }, o.rep ?? [Math.max(1, Math.round(Math.abs(a1 - a0))), 2], Math.abs(a1 - a0) > Math.PI * 2 - 0.01);
    },
  };
}

/** Кольцо вокруг проймы (плеча) s = ±1 на поверхности торса. */
export function armhole(s: number, ra = 0.5, ry = 0.17, y = 0.585): AY[] {
  const pts: AY[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = (i / 16) * Math.PI * 2;
    pts.push([s * (Math.PI / 2 + Math.cos(t) * ra), Math.min(0.755, y + Math.sin(t) * ry)]);
  }
  return pts;
}

/** Линия вокруг тела по функции высоты: кромка пластины, край кирасы. */
export function ringLine(f: (a: number) => number, n = 48, a0 = -Math.PI, a1 = Math.PI): AY[] {
  return Array.from({ length: n + 1 }, (_, i): AY => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [a, f(a)];
  });
}

/** Зубцы-листья по кругу: 0 между листьями, 1 на кончике; n листьев, ph — сдвиг. */
export const leafEdge = (a: number, n: number, ph = 0) => {
  const t = ((((a / (Math.PI * 2)) * n + ph) % 1) + 1) % 1;
  const k = 1 - Math.abs(t - 0.5) * 2;
  return Math.pow(k, 0.72);
};
/** Округлые фестоны по кругу (0…1). */
export const scallop = (a: number, n: number, ph = 0) => Math.sqrt(Math.abs(Math.sin((a * n) / 2 + ph)));
export const bump = (x: number, w: number) => Math.exp(-((x / w) ** 2));
export const mul = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
export const mix = (a: number, b: number, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k).getHex();
