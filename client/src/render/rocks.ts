import * as THREE from 'three';
import { own } from './bake';
import { Rng } from '@game/shared';
import { DETAIL } from './detail';

/**
 * Валун: сфера с шумом, срезанная несколькими плоскостями сколов (плоские грани на силуэте), плоское дно.
 * В вершинах — цвет: мох на верхних гранях, лишайник пятнами, низ темнее (земля и тень).
 */
const boulderCache = new Map<string, THREE.BufferGeometry>();
export function boulderGeo(seed: number, mossy: boolean): THREE.BufferGeometry {
  const key = `${DETAIL.level}|${seed}|${mossy}`;
  const hit = boulderCache.get(key);
  if (hit) return hit;
  const rr = new Rng(seed * 977 + 13);
  const g = new THREE.IcosahedronGeometry(1, DETAIL.level >= 2 ? 3 : 1);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const ph = [rr.range(0, 9), rr.range(0, 9), rr.range(0, 9)];
  const cuts: [THREE.Vector3, number][] = [];
  for (let i = 0; i < 5; i++) {
    const n = new THREE.Vector3(rr.range(-1, 1), rr.range(-0.2, 1), rr.range(-1, 1)).normalize();
    cuts.push([n, rr.range(0.6, 0.85)]);
  }
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1 + 0.13 * Math.sin(v.x * 2.3 + ph[0]) * Math.sin(v.y * 2.1 + ph[1]) + 0.08 * Math.sin(v.z * 3.7 + v.x * 1.3 + ph[2]) + 0.04 * Math.sin(v.y * 7.1 + v.z * 5.3);
    v.multiplyScalar(n);
    // Сколы: всё, что за плоскостью, ложится на неё
    for (const [cn, d] of cuts) {
      const k = v.dot(cn);
      if (k > d) v.addScaledVector(cn, d - k);
    }
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.15;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  // Мох ложится по сглаженному наклону: грани камня острые, а край мха — мягкий и рваный
  const soft = new Map<string, THREE.Vector3>();
  const at = (i: number) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  if (mossy) {
    for (let i = 0; i < p.count; i++) {
      const k = at(i);
      let q = soft.get(k);
      if (!q) soft.set(k, (q = new THREE.Vector3()));
      q.add(v.fromBufferAttribute(nrm, i));
    }
    for (const q of soft.values()) q.normalize();
  }
  const col = new Float32Array(p.count * 3);
  const rock = new THREE.Color(), moss = new THREE.Color().setRGB(0.5, 0.92, 0.2), moss2 = new THREE.Color().setRGB(0.82, 1.05, 0.3), mc = new THREE.Color(), lichen = new THREE.Color(0xb8b48a), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const x = p.getX(i), z = p.getZ(i);
    const tone = 0.86 + 0.14 * Math.sin(x * 4.1 + z * 3.3 + y * 2.7);
    rock.setRGB(tone, tone * 0.985, tone * 0.96);
    c.copy(rock).multiplyScalar(0.62 + 0.38 * THREE.MathUtils.smoothstep(y, -0.4, 0.5));
    if (mossy) {
      const up = soft.get(at(i))!.y;
      const patch = 0.24 * Math.sin(x * 5.3 + z * 4.1 + ph[0]) + 0.17 * Math.sin(z * 9.7 - x * 7.1 + ph[1]);
      const m = THREE.MathUtils.smoothstep(up + patch, 0.55, 1.0);
      mc.copy(moss).lerp(moss2, 0.5 + 0.5 * Math.sin(x * 11.3 + z * 8.7 + ph[2]));
      c.lerp(mc, m * 0.85);
    }
    const l = Math.max(0, Math.sin(x * 9.1 + 1.3) * Math.sin(z * 8.3 + y * 6.1) - 0.72) * 3;
    c.lerp(lichen, Math.min(0.5, l));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  boulderCache.set(key, g);
  return g;
}

/** Валун в прибое: у воды мокрый и тёмный, ниже — водоросли, над полосой прилива — светлый налёт соли. */
export function seaRockGeo(seed: number): THREE.BufferGeometry {
  const key = `sea|${DETAIL.level}|${seed}`;
  const hit = boulderCache.get(key);
  if (hit) return hit;
  const g = boulderGeo(seed, false).clone();
  const p = g.attributes.position, col = g.attributes.color as THREE.BufferAttribute;
  const c = new THREE.Color(), weed = new THREE.Color(0x3a4a24), salt = new THREE.Color(0xe6e2d2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const y = p.getY(i) + 0.05 * Math.sin(x * 6.3 + z * 4.7) + 0.03 * Math.sin(z * 11.1);
    c.fromBufferAttribute(col, i);
    c.multiplyScalar(0.42 + 0.58 * THREE.MathUtils.smoothstep(y, 0.3, 0.46));
    c.lerp(weed, 0.8 * (1 - THREE.MathUtils.smoothstep(y, 0.14, 0.3)));
    c.lerp(salt, 0.4 * Math.exp(-(((y - 0.54) / 0.07) ** 2)));
    col.setXYZ(i, c.r, c.g, c.b);
  }
  boulderCache.set(key, g);
  return g;
}

/**
 * Листовые карточки поверх комков кроны (high/ultra): веточки с листьями торчат из поверхности и рвут
 * силуэт — крона читается листвой, а не гладким шаром. Нормали — от центра кроны (мягкий свет облаком).
 */
export function leafCards(bl: [number, number, number, number][], n: number, size: number, seed: number): THREE.BufferGeometry {
  const rr = new Rng(seed);
  const cx = bl[0][0], cy = bl[0][1], cz = bl[0][2];
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const idx: number[] = [];
  const d = new THREE.Vector3(), nn = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const tot = bl.reduce((a, b) => a + b[3] * b[3], 0);
  let made = 0;
  for (let tries = 0; made < n && tries < n * 6; tries++) {
    let pick = rr.range(0, tot), bi = 0;
    while (bi < bl.length - 1 && pick > bl[bi][3] ** 2) {
      pick -= bl[bi][3] ** 2;
      bi++;
    }
    const [bx, by, bz, br] = bl[bi];
    d.set(rr.range(-1, 1), rr.range(-0.6, 1), rr.range(-1, 1)).normalize();
    p.set(bx, by, bz).addScaledVector(d, br * rr.range(0.85, 1.05));
    // Точка должна быть снаружи соседних комков (иначе карточка спрятана внутри)
    if (bl.some(([x, y, z, r2], j) => j !== bi && (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < r2 * r2 * 0.8)) continue;
    made++;
    nn.set(p.x - cx, (p.y - cy) * 0.8 + 0.25, p.z - cz).normalize();
    // Плоскость карточки — между «наружу» и случайным наклоном
    const fn = d.clone().lerp(new THREE.Vector3(rr.range(-1, 1), rr.range(-1, 1), rr.range(-1, 1)), 0.45).normalize();
    t1.crossVectors(fn, Math.abs(fn.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
    t2.crossVectors(fn, t1).normalize();
    const a = rr.range(0, Math.PI * 2);
    const ca = Math.cos(a), sa = Math.sin(a);
    const e1 = t1.clone().multiplyScalar(ca).addScaledVector(t2, sa);
    const e2 = t1.clone().multiplyScalar(-sa).addScaledVector(t2, ca);
    const sz = size * rr.range(0.75, 1.25);
    const base = pos.length / 3;
    const shade = THREE.MathUtils.clamp(0.72 + (p.y - cy) * 0.18 + rr.range(-0.06, 0.06), 0.55, 1.15);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const q = p.clone().addScaledVector(e1, (u - 0.5) * sz).addScaledVector(e2, (v - 0.5) * sz);
      pos.push(q.x, q.y, q.z);
      nor.push(nn.x, nn.y, nn.z);
      uv.push(u, v);
      col.push(shade, shade, shade);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return own(g);
}
