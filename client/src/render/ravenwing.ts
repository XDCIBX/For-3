import * as THREE from 'three';
import { count } from './detail';
import { fine } from './details';
import { featherGeo } from './garments';
import { part } from './toon';
import { tube } from './forge';

/** Крылья Вороньего клинка: маховые, второстепенные и кроющие перья на кости крыла. Смотрят вправо, левое зеркалит группа. */

type P2 = [number, number];
const INKS = [0x171b2c, 0x20273f, 0x1b2136];
const SHEEN = 0x35467c;

const lerp2 = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function quill(g: THREE.Object3D, at: P2, dir: P2, z: number, len: number, w: number, col: number, curl = 0.08) {
  const f = part(featherGeo(len, w, curl, 4), col, { pos: [at[0], at[1], z], rot: [0, 0, Math.atan2(-dir[0], dir[1])], outline: false, side: THREE.DoubleSide, rough: 0.42, metal: 0.25 });
  g.add(f);
}

/** Раскрытое крыло (облик ворона): размах около 1,6 м от плеча. */
export function openWing(g: THREE.Object3D) {
  const a: P2 = [0, 0.05];
  const wrist: P2 = [0.42, 0.42];
  const tip: P2 = [0.72, 0.46];
  const n = count(9);
  // Маховые веером от кисти: крайнее смотрит вбок и вверх, ближнее — вниз
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const an = -1.35 + t * 1.75;
    quill(g, lerp2(wrist, tip, t), [Math.cos(an), Math.sin(an)], -0.02 + t * 0.018, 0.58 + 0.16 * Math.sin(t * 2.4), 0.062, INKS[i % 3], 0.1);
  }
  for (let i = 0; i < n - 1; i++) {
    const t = i / (n - 2);
    quill(g, lerp2(a, wrist, t), [0.12 + t * 0.12, -1], -0.022 + t * 0.006, 0.36 + t * 0.2, 0.06, INKS[(i + 1) % 3], 0.08);
  }
  // Кроющие — короче, с синим отливом
  if (fine())
    for (let i = 0; i < n + 3; i++) {
      const t = i / (n + 2);
      const k = t < 0.55;
      const p = k ? lerp2(a, wrist, t / 0.55) : lerp2(wrist, tip, (t - 0.55) / 0.45);
      const an = k ? -1.45 + t * 0.3 : -1.2 + (t - 0.55) * 3;
      quill(g, p, [Math.cos(an), Math.sin(an)], 0.012 + t * 0.006, 0.26, 0.046, i % 2 ? SHEEN : 0x2a355c, 0.05);
    }
  g.add(part(tube('rvArm', [[0, 0.05, 0.014], [0.2, 0.3, 0.02], [0.42, 0.43, 0.02], [0.74, 0.47, 0.01]], 0.045, 0.014, 7, 16), 0x20273f, { outline: 0.01, rough: 0.6 }));
}

/** Сложенное крыло за спиной: перья черепицей спускаются до бедра. */
export function foldedWing(g: THREE.Object3D) {
  const n = count(6);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    quill(g, [0.11 - t * 0.1, 0.06 + t * 0.06], [0.06 - t * 0.2, -1], -0.014 + t * 0.012, 0.74 - t * 0.24, 0.05, INKS[i % 3], 0.04);
  }
  if (fine()) {
    for (let i = 0; i < 5; i++) quill(g, [0.12 - i * 0.03, 0.15], [0.05 - i * 0.05, -1], 0.006 + i * 0.002, 0.36 - i * 0.02, 0.044, i % 2 ? 0x2a355c : INKS[1], 0.03);
    for (let i = 0; i < 4; i++) quill(g, [0.12 - i * 0.033, 0.21], [0.05 - i * 0.05, -1], 0.016 + i * 0.002, 0.2, 0.04, i % 2 ? 0x2a355c : SHEEN, 0.03);
  }
  g.add(part(tube('rvFold', [[-0.02, 0.13, 0], [0.05, 0.23, 0.004], [0.11, 0.19, 0.004], [0.13, 0.05, 0]], 0.028, 0.012, 6, 12), 0x20273f, { outline: 0.008, rough: 0.6 }));
}

/** Перья в волосах: пара за каждым виском, прижаты и смотрят назад. big — облик ворона: гребень ото лба к затылку. */
export function featherCrest(g: THREE.Object3D, big = false) {
  const put = (pos: [number, number, number], rot: [number, number, number], len: number, w: number, col: number) =>
    g.add(part(featherGeo(len, w, -0.22, 4), col, { pos, rot, outline: false, side: THREE.DoubleSide, rough: 0.42, metal: 0.25 }));
  if (!big) {
    for (const s of [-1, 1])
      for (let i = 0; i < 2; i++) put([s * (0.38 + i * 0.015), 0.2 - i * 0.1, -0.02 - i * 0.03], [-1.75 - i * 0.28, 0, -s * (0.2 - i * 0.06)], 0.46 - i * 0.08, 0.042, i ? SHEEN : INKS[1]);
    return;
  }
  const n = fine() ? 7 : 4;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const th = -0.45 + t * 1.5;
    for (const s of [-1, 1]) put([s * 0.05, 0.06 + Math.cos(th) * 0.4, -Math.sin(th) * 0.4], [-0.75 - th * 0.8, 0, -s * 0.22], 0.44 - Math.abs(t - 0.4) * 0.14, 0.055, (i + (s > 0 ? 1 : 0)) % 2 ? SHEEN : INKS[i % 3]);
  }
}
