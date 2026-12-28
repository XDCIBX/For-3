import * as THREE from 'three';
import { fine } from './details';
import { bump, cached, sheet, type V3 } from './bodywork';

/**
 * Формы наплечников. Всё строится для правого плеча (наружу — +x), левое — та же форма, повёрнутая на пол-оборота:
 * зеркалить нельзя, иначе грани вывернутся. Купол — не полушар, а чаша по плечу: к шее коротка, наружу длиннее,
 * с ребром и отогнутым краем; ламы, листья и перья ложатся на ту же поверхность.
 */

export interface Bowl {
  /** Радиус и растяжение по осям. */
  r: number;
  sx: number;
  sy: number;
  sz: number;
  /** До какого угла от макушки идёт чаша: наружу, вперёд-назад, к шее. */
  out: number;
  side: number;
  neck: number;
  /** Острый мысок посередине края, ребро, число и глубина каннелюр, отгиб края. */
  point?: number;
  keel?: number;
  flutes?: number;
  flute?: number;
  flare?: number;
}

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Угол края чаши в направлении a (0 — наружу, π — к шее). */
const edgeOf = (b: Bowl, a: number) => {
  const c = Math.cos(a);
  const e = c > 0 ? b.side + (b.out - b.side) * smooth(c) : b.side + (b.neck - b.side) * smooth(-c);
  return e + (b.point ?? 0) * bump(Math.atan2(Math.sin(a), c), 0.42);
};

/** Точка чаши: a — вокруг, t — от макушки (0) до края (1), lift — над поверхностью. */
export function bowlAt(b: Bowl, a: number, t: number, lift = 0): V3 {
  const th = edgeOf(b, a) * t;
  const w = Math.atan2(Math.sin(a), Math.cos(a));
  const s = Math.sin(th);
  const keel = (b.keel ?? 0) * (bump(w, 0.11) + 0.35 * bump(w, 0.4)) * smooth(s * 1.6);
  const fl = b.flutes ? (b.flute ?? 0.006) * Math.pow(Math.abs(Math.cos(w * b.flutes)), 6) * smooth(t * 2 - 0.5) * smooth(Math.cos(w) + 0.6) : 0;
  const r = b.r + keel + fl + (b.flare ?? 0.012) * Math.pow(smooth((t - 0.86) / 0.14), 1.5) + lift;
  return [r * s * Math.cos(a) * b.sx, r * Math.cos(th) * b.sy, r * s * Math.sin(a) * b.sz];
}

/** Нормаль чаши (наружу). */
export function bowlN(b: Bowl, a: number, t: number): THREE.Vector3 {
  const u = new THREE.Vector3(...bowlAt(b, a + 0.04, t)).sub(new THREE.Vector3(...bowlAt(b, a - 0.04, t)));
  const v = new THREE.Vector3(...bowlAt(b, a, t + 0.03)).sub(new THREE.Vector3(...bowlAt(b, a, t - 0.03)));
  const n = v.cross(u).normalize();
  const p = new THREE.Vector3(...bowlAt(b, a, t));
  return n.dot(p) < 0 ? n.negate() : n;
}

/** Сама чаша: t0…t1 — пояс по высоте (кайма у края — t0 = 0.8), a0…a1 — сектор. */
export function bowlGeo(key: string, b: Bowl, o: { t0?: number; t1?: number; a0?: number; a1?: number; lift?: number; nu?: number; nv?: number; rep?: [number, number] } = {}): THREE.BufferGeometry {
  const { t0 = 0.02, t1 = 1, a0 = -Math.PI, a1 = Math.PI, lift = 0, rep = [3, 1] } = o;
  const full = a1 - a0 > 6.28;
  const nu = Math.round((o.nu ?? 44) * (fine() ? 1 : 0.55));
  const nv = Math.max(1, Math.round((o.nv ?? 12) * (fine() ? 1 : 0.6)));
  return sheet(`bowl|${key}`, nu, nv, (u, v) => bowlAt(b, a1 + (a0 - a1) * u, t0 + (t1 - t0) * v, lift), rep, full);
}

/** Валик вдоль кривой f(0…1): круглое сечение, концы скруглены сходом на нет не требуются — их прячут соседние детали. */
export function pipeAlong(key: string, n: number, f: (k: number) => V3, r: number | ((k: number) => number)): THREE.BufferGeometry {
  return cached(`along|${key}`, () => {
    const N = fine() ? n : Math.ceil(n / 2);
    const c = new THREE.CatmullRomCurve3(Array.from({ length: N + 1 }, (_, i) => new THREE.Vector3(...f(i / N))));
    const m = fine() ? 7 : 5;
    const g = new THREE.TubeGeometry(c, N, 1, m, false);
    const p = g.attributes.position;
    const q = new THREE.Vector3();
    const o = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      c.getPointAt(i / N, o);
      const rr = typeof r === 'number' ? r : r(i / N);
      for (let j = 0; j <= m; j++) {
        const k = i * (m + 1) + j;
        q.fromBufferAttribute(p, k).sub(o).multiplyScalar(rr).add(o);
        p.setXYZ(k, q.x, q.y, q.z);
      }
    }
    return g;
  });
}

/** Край чаши по кругу: валик с заходом. */
export const bowlRim = (key: string, b: Bowl, r: number, t = 1, n = 56) =>
  pipeAlong(`rim|${key}`, n, (k) => bowlAt(b, k * Math.PI * 2, t, 0.001), r);

/**
 * Лама: пластина-дуга под чашей. y0 — верх, h — высота, r — радиус вверху, arc — охват, dip — мысок посередине.
 * part: 'plate' — сама пластина, 'rim' — валик по нижнему краю.
 */
export function lameGeo(what: 'plate' | 'rim', r: number, y0: number, h: number, arc: number, dip = 0.02, tube = 0.0055): THREE.BufferGeometry {
  const at = (a: number, v: number): V3 => {
    const R = r * (0.95 + 0.1 * v + 0.03 * Math.sin(v * Math.PI)) + 0.006 * bump(a, 0.12) + 0.006 * Math.pow(v, 5);
    return [Math.cos(a) * R * 1.08, y0 - v * (h + dip * bump(a, 0.45)), Math.sin(a) * R * 1.05];
  };
  const id = [r, y0, h, arc, dip].map((x) => x.toFixed(3)).join('|');
  if (what === 'rim') return pipeAlong(`lame|${id}`, 26, (k) => at((k - 0.5) * arc, 1), tube);
  return sheet(`lame|${id}`, fine() ? 26 : 12, fine() ? 5 : 3, (u, v) => at((0.5 - u) * arc, v), [2, 0.5]);
}

export interface Blade {
  /** Место корня на чаше, поворот в плоскости (0 — кончиком к краю), длина и ширина. */
  a: number;
  t: number;
  roll: number;
  l: number;
  w: number;
  /** Насколько кончик отстаёт от чаши. */
  up?: number;
  lift?: number;
}

export type BladeKind = 'leaf' | 'quill';

/** Полуширина листа (0…1 по длине): лист — с зубчиками, перо — узкое, со скошенным концом. */
const halfW = (kind: BladeKind, v: number) =>
  kind === 'leaf'
    ? Math.pow(Math.sin(Math.PI * Math.pow(v, 0.62)), 0.8) * (0.9 + 0.1 * Math.abs(Math.cos(v * 17)))
    : Math.min(1, Math.pow(v * 5 + 0.12, 0.6)) * Math.pow(1 - Math.pow(v, 5), 0.8) * (0.92 + 0.05 * Math.sin(v * 23));

/**
 * Листья и перья, что лежат на чаше черепицей: выпуклые, с жилкой, кончики чуть отогнуты.
 * what: 'body' — сами пластины, 'rim' — тонкий кант по краю, 'vein' — жилки.
 */
export function bladesOn(key: string, b: Bowl, kind: BladeKind, list: Blade[], what: 'body' | 'rim' | 'vein'): THREE.BufferGeometry {
  return cached(`blades|${key}|${kind}|${what}`, () => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const nv = fine() ? 12 : 7;
    const nu = 6;
    for (const o of list) {
      const O = new THREE.Vector3(...bowlAt(b, o.a, o.t, o.lift ?? 0.004));
      const N = bowlN(b, o.a, o.t);
      // Вниз по чаше и поперёк
      const D = new THREE.Vector3(...bowlAt(b, o.a, o.t + 0.05)).sub(new THREE.Vector3(...bowlAt(b, o.a, o.t - 0.05)));
      D.addScaledVector(N, -D.dot(N)).normalize().applyAxisAngle(N, o.roll);
      const X = new THREE.Vector3().crossVectors(N, D).normalize();
      // Лист гнётся по чаше: кривизна — 1/r, кончик отстаёт
      const at = (x: number, v: number, h: number): V3 => {
        const y = v * o.l;
        const drop = (y * y) / (2 * b.r) + (x * x) / (2.4 * b.r);
        const rise = (o.up ?? 0.02) * Math.pow(v, 2.2);
        const p = O.clone().addScaledVector(D, y).addScaledVector(X, x).addScaledVector(N, h + rise - drop);
        return [p.x, p.y, p.z];
      };
      const hump = (x: number, w: number) => 0.012 * (1 - (x / Math.max(w, 1e-4)) ** 2) + 0.004 * bump(x, 0.006);
      const base = pos.length / 3;
      if (what === 'body') {
        for (let j = 0; j <= nv; j++) {
          const v = j / nv;
          const w = Math.max(0.0015, halfW(kind, v) * o.w * 0.5);
          for (let i = 0; i <= nu; i++) {
            const x = (i / nu - 0.5) * 2 * w;
            const vein = kind === 'leaf' ? 0.0022 * Math.cos((v * 5 - (Math.abs(x) / o.w) * 2.4) * Math.PI * 2) * (Math.abs(x) > 0.004 ? 1 : 0) : 0.0014 * Math.cos((v * 16 - (Math.abs(x) / o.w) * 6) * Math.PI * 2);
            pos.push(...at(x, v, hump(x, w) + vein));
            uv.push(i / nu, 1 - v);
          }
        }
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; i++) {
            const q = base + j * (nu + 1) + i;
            idx.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2);
          }
        continue;
      }
      // Кант и жилка — полоски ромбом: гребень и два склона
      const strip = (pts: { x: number; v: number; h: number; nx: number }[], r: number) => {
        const b0 = pos.length / 3;
        for (const p of pts) {
          pos.push(...at(p.x + p.nx * r, p.v, p.h - r * 0.6), ...at(p.x, p.v, p.h + r), ...at(p.x - p.nx * r, p.v, p.h - r * 0.4));
          uv.push(0, p.v, 0.5, p.v, 1, p.v);
        }
        for (let i = 0; i + 1 < pts.length; i++)
          for (let j = 0; j < 2; j++) {
            const q = b0 + i * 3 + j;
            if (pts[0].nx < 0) idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4);
            else idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3);
          }
      };
      if (what === 'vein') strip(Array.from({ length: nv }, (_, i) => ({ x: 0, v: 0.03 + (i / (nv - 1)) * (kind === 'leaf' ? 0.9 : 0.86), h: 0.0155, nx: 1 })), kind === 'leaf' ? 0.0034 : 0.0024);
      else {
        const side = (s: number, i: number) => {
          const v = i / nv;
          return { x: s * Math.max(0.001, halfW(kind, v) * o.w * 0.5), v, h: 0.002, nx: s };
        };
        strip(Array.from({ length: nv + 1 }, (_, i) => side(1, i)), 0.0036);
        strip(Array.from({ length: nv + 1 }, (_, i) => side(-1, i)), 0.0036);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/**
 * Крыло-гребень над чашей: пластина, что вырастает из неё вдоль дуги a0…a1 на высоте t и сходит на нет к концам.
 * h — высота посередине, lean — наклон наружу (доля нормали). what: 'plate' | 'rim'.
 */
export function crestGeo(key: string, b: Bowl, o: { a0: number; a1: number; t: number; h: number; lean: number; sharp?: number }, what: 'plate' | 'rim', tube = 0.006): THREE.BufferGeometry {
  const { a0, a1, t, h, lean, sharp = 0.6 } = o;
  const at = (u: number, v: number): V3 => {
    const a = a0 + (a1 - a0) * u;
    const p = new THREE.Vector3(...bowlAt(b, a, t, -0.004));
    const d = new THREE.Vector3(0, 1, 0).addScaledVector(bowlN(b, a, t), lean).normalize();
    const H = h * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), sharp);
    // Лёгкий прогиб: низ идёт из чаши, верх отгибается
    p.addScaledVector(d, H * v).addScaledVector(bowlN(b, a, t), H * 0.18 * v * v);
    return [p.x, p.y, p.z];
  };
  if (what === 'rim') return pipeAlong(`crest|${key}`, 26, (k) => at(k, 1), (k) => tube * (0.45 + 0.55 * Math.sin(Math.PI * k)));
  return sheet(`crest|${key}`, fine() ? 22 : 10, fine() ? 5 : 3, (u, v) => at(1 - u, 1 - v), [2, 0.6]);
}

/** Розетка: литой цветок с восемью лепестками, лицом к +z. */
export function rosetteGeo(r: number): THREE.BufferGeometry {
  return sheet(`rosette|${r}`, fine() ? 48 : 24, fine() ? 7 : 4, (u, v) => {
    const a = u * Math.PI * 2;
    const k = Math.pow(Math.abs(Math.cos(a * 4)), 0.6);
    const R = r * v * (0.8 + 0.2 * k * v);
    const z = r * (0.34 * bump(v, 0.3) + 0.26 * Math.sin(Math.PI * Math.min(1, v * 1.02)) * (0.45 + 0.55 * k));
    return [Math.cos(a) * R, Math.sin(a) * R, z];
  }, [2, 1], true);
}

/** Раковина налокотника: веер рёбер, лицом к +z, корень в начале координат, раскрыт вдоль +x. */
export function fanGeo(r: number, spread = 2.5): THREE.BufferGeometry {
  return sheet(`fan|${r}|${spread}`, fine() ? 36 : 16, fine() ? 6 : 3, (u, v) => {
    const a = (u - 0.5) * spread;
    const rib = Math.abs(Math.cos(a * 3.6));
    const R = r * (0.12 + 0.88 * v) * (1 - 0.13 * (1 - rib) * v);
    return [Math.cos(a) * R, Math.sin(a) * R, r * (0.2 * Math.sin(Math.PI * Math.min(1, v + 0.12)) + 0.1 * rib * v)];
  }, [1, 1]);
}
