import * as THREE from 'three';
import type { PoseK, Variant } from './strikes';

/**
 * Как оружие развёрнуто вокруг собственной оси. Модели собраны так, что ширина клинка лежит вдоль локальной x,
 * а заточенная сторона — +x; в руке кромка должна смотреть вперёд (и вниз, когда клинок опущен), поэтому клинок
 * повёрнут в хвате на четверть оборота (`EDGE_TURN`). В боковых и косых ударах кисть доворачивает его дальше —
 * так, чтобы вперёд по ходу взмаха шла кромка, а не плоскость (`edgeRoll`).
 */
export const EDGE_TURN = -Math.PI / 2;

/** Клинки и боевые части, которые крутятся вокруг древка: наклон крепления в кисти; both — рабочие обе стороны. */
export const EDGED: Record<string, { both: boolean; keep?: boolean }> = {
  sword: { both: true }, axe: { both: false }, hammer: { both: true }, spear: { both: true }, spellblade: { both: true, keep: true },
  glaives: { both: false }, daggers: { both: true }, warblades: { both: false }, chakrams: { both: true }, sickles: { both: false },
  dirks: { both: true }, kukris: { both: false }, parriers: { both: true }, knitpins: { both: true }, shards: { both: true },
};
/** Надетое на кисть: доворачивается вся кисть вокруг предплечья (когти ведёт ладонь, у катара — любая кромка). */
export const WORN_EDGE: Record<string, { both: boolean }> = { claws: { both: false }, knuckles: { both: false }, gauntlets: { both: false }, katars: { both: true } };

const N = 60;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
/** Стойка — чем заполнить то, чего в кадре нет. */
const REST: Partial<PoseK> = { rx: -0.3, rz: 0.2, er: 0.6, wr: 0, lx: -0.3, lz: -0.2, el: 0.6, wl: 0, yaw: 0, lean: 0 };

function poseAt(f: Variant['f'], k: number, key: keyof PoseK): number {
  let i = 0;
  while (i < f.length - 2 && k > f[i + 1][0]) i++;
  const a = f[i];
  const b = f[i + 1];
  const t = Math.min(1, Math.max(0, (k - a[0]) / (b[0] - a[0] || 1)));
  const s = t * t * (3 - 2 * t);
  const va = a[1][key] ?? REST[key] ?? 0;
  return va + ((b[1][key] ?? REST[key] ?? 0) - va) * s;
}

/** Рука цепочкой поворотов, как в модели: корпус → плечо → локоть → кисть → крепление. Левая — зеркалом правой. */
function hand(f: Variant['f'], k: number, left: boolean, m: number, keep: boolean): { tip: THREE.Vector3; q: THREE.Quaternion } {
  const g = (n: keyof PoseK) => poseAt(f, k, n);
  const er = g(left ? 'el' : 'er');
  const wr = g(left ? 'wl' : 'wr') + (keep ? er : 0);
  const q = new THREE.Quaternion().setFromAxisAngle(X, g('lean'));
  const p = new THREE.Vector3();
  const r = new THREE.Quaternion();
  const turn = (ax: THREE.Vector3, a: number) => q.multiply(r.setFromAxisAngle(ax, a));
  const go = (x: number, y: number) => p.add(new THREE.Vector3(x, y, 0).applyQuaternion(q));
  go(0, 0.55);
  turn(Y, left ? -g('yaw') : g('yaw'));
  go(0.3, 0);
  turn(X, g(left ? 'lx' : 'rx'));
  turn(Z, left ? -g('lz') : g('rz'));
  go(0, -0.3);
  turn(X, -er);
  go(0, -0.35);
  turn(X, wr + m);
  go(0, 0.8);
  return { tip: p, q };
}

const cache = new WeakMap<Variant, Map<string, Float32Array>>();

/**
 * Доворот клинка вокруг своей оси в доле удара `k`: кромка смотрит туда, куда летит остриё. Считается один раз на
 * удар по его же ключевым кадрам, сглажен по времени и по скорости (на замахе и в покое — ноль).
 */
export function edgeRoll(v: Variant, k: number, left: boolean, m: number, both: boolean, keep = false): number {
  if (!v.f.length || !v.hand.includes(left ? 'L' : 'R')) return 0;
  let c = cache.get(v);
  if (!c) cache.set(v, (c = new Map()));
  const id = `${left}|${m.toFixed(2)}|${both}|${keep}`;
  let a = c.get(id);
  if (!a) {
    a = new Float32Array(N + 1);
    const s: { c: number; s: number }[] = [];
    let top = 0;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      if (t < v.t0 - 0.02 || t > v.t1) {
        s.push({ c: 0, s: 0 });
        continue;
      }
      const h = hand(v.f, t, left, m, keep);
      const d = hand(v.f, t + 0.008, left, m, keep).tip.sub(hand(v.f, t - 0.008, left, m, keep).tip);
      const e = d.dot(Z.clone().applyQuaternion(h.q));
      const x = d.dot(X.clone().applyQuaternion(h.q));
      const w = Math.hypot(e, x);
      let ang = Math.atan2(x, e);
      if (both && Math.abs(ang) > 2.35) ang -= Math.sign(ang) * Math.PI;
      s.push({ c: Math.cos(ang) * w, s: Math.sin(ang) * w });
      // В уколе остриё идёт вдоль клинка: доворачивать нечего
      top = Math.max(top, d.length());
    }
    for (let i = 0; i <= N; i++) {
      let [C, S, W] = [0, 0, 0];
      for (let j = 0; j <= N; j++) {
        const g = Math.exp(-(((i - j) / N / 0.055) ** 2));
        C += s[j].c * g;
        S += s[j].s * g;
        W += g;
      }
      const r = THREE.MathUtils.clamp(Math.atan2(S / W, C / W + top * 0.14), -1.9, 1.9);
      a[i] = left ? -r : r;
    }
    c.set(id, a);
  }
  const u = THREE.MathUtils.clamp(k, 0, 1) * N;
  const i = Math.min(N - 1, Math.floor(u));
  return a[i] + (a[i + 1] - a[i]) * (u - i);
}

/** Куда смотрят кулак и перекладина у оружия с поперечным хватом (чакрам, катар): большой палец — вперёд. */
export const CROSS_FIST = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)));
