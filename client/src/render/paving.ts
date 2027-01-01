import * as THREE from 'three';
import { Rng } from '@game/shared';
import { part } from './toon';
import { rockTex } from './textures';
import { cached } from './forge';

/**
 * Край мощёной площади: бордюр из гнутых камней прерывается там, где на площадь выходит дорога, и вместо него лежит порог —
 * плоские истёртые плиты вровень с брусчаткой, за ними отдельные камни, утонувшие в земле тропинки.
 */

/** Вход на площадь: угол от оси x, половина ширины в метрах; stray — за плитами рассыпаны камни (земляная тропинка). */
export interface Mouth {
  a: number;
  half: number;
  stray?: boolean;
}

interface Out {
  pos: number[];
  col: number[];
  uv: number[];
  idx: number[];
}

/** Камень по контуру (x, z по кругу): бока, стёртая кромка, чуть выпуклый верх. Цвет — в вершинах, у земли темнее. */
function stone(o: Out, rim: [number, number][], h: number, bevel: number, tint: number, warm: number) {
  const n = rim.length;
  let [cx, cz] = [0, 0];
  for (const [x, z] of rim) {
    cx += x / n;
    cz += z / n;
  }
  const at = o.pos.length / 3;
  // [насколько внутрь, высота, светлота]
  const rings: [number, number, number][] = [[0, -0.02, 0.5], [0, h - bevel, 0.82], [bevel * 0.45, h - bevel * 0.25, 1.06], [bevel * 1.1, h, 1], [bevel * 2.4, h, 0.98]];
  const put = (x: number, y: number, z: number, l: number) => {
    const v = l * tint;
    o.pos.push(x, y, z);
    o.col.push(v * (1 + warm), v, v * (1 - warm));
    o.uv.push(x / 1.6 + tint * 3, z / 1.6 + y);
  };
  for (const [d, y, l] of rings)
    for (const [x, z] of rim) {
      const r = Math.hypot(x - cx, z - cz) || 1;
      const k = 1 - Math.min(0.9, d / r);
      put(cx + (x - cx) * k, y, cz + (z - cz) * k, l);
    }
  put(cx, h + 0.004, cz, 0.98);
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < n; i++) {
      const a = at + k * n + i, b = at + k * n + ((i + 1) % n);
      o.idx.push(a, a + n, b, b, a + n, b + n);
    }
  const top = at + (rings.length - 1) * n;
  for (let i = 0; i < n; i++) o.idx.push(top + i, at + rings.length * n, top + ((i + 1) % n));
}

/** Контур куска кольца: от угла a0 до a1, радиусы r0…r1, углы слегка срезаны, край дышит. */
function wedge(r0: number, r1: number, a0: number, a1: number, cut: number, rough: number, rng: Rng): [number, number][] {
  const P = (r: number, a: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
  const j = () => rng.range(-rough, rough);
  const rm = (r0 + r1) / 2, c = cut / rm, am = (a0 + a1) / 2;
  return [
    P(r0 + cut, a0), P(r1 - cut, a0), P(r1 + j(), a0 + c), P(r1 + j(), am), P(r1 + j(), a1 - c),
    P(r1 - cut, a1), P(r0 + cut, a1), P(r0 + j(), a1 - c), P(r0 + j(), am), P(r0 + j(), a0 + c),
  ];
}

/** Радиус линии бордюра относительно края площади и толщина камней. */
const CURB = 0.13;

/**
 * Бордюр площади радиуса r (центр — начало координат) с входами mouths: между входами — камни с закруглёнными концами,
 * в самих входах — пороги из плит.
 */
export function plazaEdge(r: number, mouths: readonly Mouth[]): THREE.Mesh {
  const key = `plaza|${r}|${mouths.map((m) => `${m.a.toFixed(3)},${m.half},${+!!m.stray}`).join('|')}`;
  const geo = cached(key, () => {
    const o: Out = { pos: [], col: [], uv: [], idx: [] };
    const rng = new Rng(31);
    const R = r + 0.02;
    const list = [...mouths].sort((a, b) => a.a - b.a);
    // Бордюр между соседними входами
    list.forEach((m, i) => {
      const next = list[(i + 1) % list.length];
      const from = m.a + m.half / R;
      let to = next.a - next.half / R;
      if (to <= from) to += Math.PI * 2;
      const len = (to - from) * R;
      const n = Math.max(2, Math.round(len / 0.62));
      // У входа камни стоят чуть выше и толще — как столбики у проёма
      const joint = 0.018 / R;
      for (let k = 0; k < n; k++) {
        const end = k === 0 || k === n - 1;
        const w = CURB + (end ? 0.035 : 0);
        const a0 = from + ((to - from) * k) / n + joint, a1 = from + ((to - from) * (k + 1)) / n - joint;
        stone(o, wedge(R - w, R + w, a0, a1, end ? 0.07 : 0.04, 0.012, rng), (end ? 0.19 : 0.13) + rng.range(-0.012, 0.012), end ? 0.045 : 0.035, rng.range(0.22, 0.31), 0.07);
      }
    });
    for (const m of list) {
      // Тёмный раствор под плитами — в щелях не видно травы
      const inner = R - CURB - 0.1, rows = m.stray ? 2 : 1, deep = 0.4, outer = inner + rows * deep - (m.stray ? 0.2 : 0.07);
      const at = o.pos.length / 3, S = 10;
      for (let i = 0; i <= S; i++) {
        const a = m.a + ((i / S) * 2 - 1) * ((m.half - 0.03) / R);
        for (const rr of [inner + 0.03, outer]) {
          o.pos.push(Math.cos(a) * rr, 0.034, Math.sin(a) * rr);
          o.col.push(0.1, 0.08, 0.055);
          o.uv.push(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        if (i < S) o.idx.push(at + i * 2, at + i * 2 + 2, at + i * 2 + 1, at + i * 2 + 1, at + i * 2 + 2, at + i * 2 + 3);
      }
      for (let row = 0; row < rows; row++) {
        const r0 = inner + row * deep, r1 = r0 + deep - 0.03;
        const wide = m.half - 0.02 - row * 0.05;
        const n = Math.max(2, Math.round((wide * 2) / 0.46) - (row % 2));
        // Плиты разной ширины, швы соседних рядов не совпадают
        const cuts = [-1, ...Array.from({ length: n - 1 }, (_, i) => ((i + 1) / n) * 2 - 1 + rng.range(-0.09, 0.09)), 1];
        for (let i = 0; i < n; i++) {
          const a0 = m.a + (cuts[i] * wide + 0.014) / r0, a1 = m.a + (cuts[i + 1] * wide - 0.014) / r0;
          const last = m.stray && row === rows - 1;
          stone(o, wedge(r0, r1 + (last ? rng.range(-0.1, 0.1) : 0), a0, a1, 0.05, last ? 0.03 : 0.012, rng), 0.056 + rng.range(-0.006, 0.006), 0.016, rng.range(0.34, 0.5), 0.05);
        }
      }
      // Дальше плиты редеют: камни, утонувшие в земле
      if (!m.stray) continue;
      const near = inner + rows * deep;
      const put: [number, number, number][] = [];
      for (let t = 0; t < 40 && put.length < 6; t++) {
        const k = put.length / 6;
        const d = near + 0.14 + k * 1.15 + rng.range(-0.06, 0.16), side = rng.range(-1, 1) * (m.half - 0.24), s = rng.range(0.17, 0.25) * (1 - k * 0.35);
        if (put.some(([d2, s2, q]) => Math.hypot(d - d2, side - s2) < s + q + 0.05)) continue;
        put.push([d, side, s]);
        const [ux, uz] = [Math.cos(m.a), Math.sin(m.a)];
        const [x, z] = [ux * d - uz * side, uz * d + ux * side];
        const turn = rng.range(0, 6.28), sides = 9;
        const rim = Array.from({ length: sides }, (_, i): [number, number] => {
          const a = turn + (i / sides) * Math.PI * 2, q = s * (1 + rng.range(-0.13, 0.13));
          return [x + Math.cos(a) * q * 1.15, z + Math.sin(a) * q * 0.9];
        });
        stone(o, rim, 0.046 - k * 0.008, 0.02, rng.range(0.32, 0.46), 0.06);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    g.setIndex(o.idx);
    g.computeVertexNormals();
    return g;
  });
  return part(geo, 0xffffff, { map: rockTex(), vertexColors: true, outline: false });
}
