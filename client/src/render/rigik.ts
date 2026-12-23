import * as THREE from 'three';

/**
 * Обратная кинематика для боссов: рука, держащая оружие, и лапа, стоящая на земле, находятся по точке, где должна
 * быть кисть или ступня, — а не подбором углов. Конечность в покое тянется вдоль −y, второй сегмент сгибается к +z.
 */

const _s = new THREE.Vector3();
const _u = new THREE.Vector3();
const _e = new THREE.Vector3();
const _n = new THREE.Vector3();
const _ul = new THREE.Vector3();
const _el = new THREE.Vector3();
const _nl = new THREE.Vector3();
const _A = new THREE.Matrix4();
const _B = new THREE.Matrix4();

/**
 * Два сегмента длиной a и b: ставит конец в точку t (в осях родителя upper), локоть или колено — в сторону pole.
 * Не достаёт — вытягивается к цели. blend < 1 — подмешать к текущей позе.
 */
export function solve2(upper: THREE.Object3D, lower: THREE.Object3D, a: number, b: number, t: THREE.Vector3, pole: THREE.Vector3) {
  _s.copy(t).sub(upper.position);
  const d = THREE.MathUtils.clamp(_s.length(), Math.abs(a - b) + 0.02, a + b - 0.004);
  const bend = Math.PI - Math.acos(THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  // Свои оси: направление на кисть, сторона локтя, нормаль
  _ul.set(0, -a - b * Math.cos(bend), b * Math.sin(bend)).normalize();
  _el.set(0, -a, 0);
  _el.addScaledVector(_ul, -_el.dot(_ul));
  if (_el.lengthSq() < 1e-6) _el.set(0, 0, -1);
  _el.normalize();
  _nl.crossVectors(_ul, _el);
  _u.copy(_s).normalize();
  _e.copy(pole).addScaledVector(_u, -pole.dot(_u));
  if (_e.lengthSq() < 1e-6) _e.set(0, 0, -1).addScaledVector(_u, _u.z);
  _e.normalize();
  _n.crossVectors(_u, _e);
  _A.makeBasis(_u, _e, _n);
  _B.makeBasis(_ul, _el, _nl).transpose();
  upper.quaternion.setFromRotationMatrix(_A.multiply(_B));
  lower.rotation.set(-bend, 0, 0);
}

/** Плавная ступень 0..1. */
export const ss = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** Доля пути от a к b в момент t. */
export const span = (t: number, a: number, b: number) => (t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a));
/** Сгладить к цели: rate — «скорость» 1/с. */
export const ease = (cur: number, to: number, rate: number, dt: number) => cur + (to - cur) * (1 - Math.exp(-rate * dt));

/** Поза как набор чисел: ключевые кадры с плавным переходом. Чего нет в кадре — берётся из base. */
export type Keys<T> = [number, Partial<T>][];
export function sample<T extends Record<string, number>>(keys: Keys<T>, base: T, t: number, out: T): T {
  let i = 0;
  while (i < keys.length - 1 && t >= keys[i + 1][0]) i++;
  const [t0, A] = keys[i];
  const [t1, B] = keys[Math.min(i + 1, keys.length - 1)];
  const k = t1 > t0 ? ss((t - t0) / (t1 - t0)) : 1;
  for (const p in base) {
    const a = (A as Record<string, number>)[p] ?? base[p];
    const b = (B as Record<string, number>)[p] ?? base[p];
    (out as Record<string, number>)[p] = a + (b - a) * k;
  }
  return out;
}

/** Гибкая цепочка костей (плащ, лохмотья, цепи): каждая следующая отстаёт от предыдущей. */
export class Sway {
  private a: number[];
  private v: number[];
  private b: number[];
  private w: number[];
  constructor(readonly bones: THREE.Object3D[], private rest: number[], private k = 60, private d = 9) {
    this.a = bones.map((_, i) => rest[i] ?? 0);
    this.v = bones.map(() => 0);
    this.b = bones.map(() => 0);
    this.w = bones.map(() => 0);
  }
  /** x — отвести назад (рад на всю цепочку), z — вбок. */
  update(dt: number, x: number, z: number, wind = 0) {
    const n = this.bones.length;
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.016) {
      const h = Math.min(0.016, left);
      for (let i = 0; i < n; i++) {
        const lag = 1 / (1 + i * 0.45);
        const tx = (this.rest[i] ?? 0) + (x / n) * (0.7 + i * 0.35) + wind * Math.sin(performance.now() * 0.0021 + i * 0.9);
        const tz = (z / n) * (0.7 + i * 0.35);
        this.v[i] += ((tx - this.a[i]) * this.k * lag - this.v[i] * this.d) * h;
        this.a[i] += this.v[i] * h;
        this.w[i] += ((tz - this.b[i]) * this.k * lag - this.w[i] * this.d) * h;
        this.b[i] += this.w[i] * h;
      }
    }
    this.bones.forEach((o, i) => o.rotation.set(this.a[i], 0, this.b[i]));
  }
}
