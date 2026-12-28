/**
 * Портал врагов: кольцо из тёсаных клиньев свода с рунами, осевшие опорные камни в мху, порог и друзы кристаллов.
 * Камень склеивается со сценой, руны и кристаллы — по одной отрисовке на портал.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DETAIL } from './detail';
import { portalMaterial } from './env';
import { runeLine } from './forge';
import { boulderGeo } from './rocks';
import { blockGeo, weather } from './ruins';
import { rockTex } from './textures';
import { toon } from './toon';
import { crystalGeo } from './yardprops';

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const K = `${DETAIL.level}|${key}`;
  let g = cache.get(K);
  if (!g) cache.set(K, (g = make()));
  return g;
}

/** Середина кольца, его внутренний радиус и ширина камней. */
const CY = 1.75, IN = 1.27, WIDE = 0.52, DEEP = 0.56;
const N = 13;
const VIOLET = new THREE.Color().setRGB(0.62, 0.34, 1);

/** Чуть разные клинья: один выдвинут, один просел, верхний — замковый, крупнее. */
const wedge = (i: number, seed: number) => {
  const j = Math.sin(i * 12.9 + seed * 4.7);
  const key = i === 3;
  return { w: key ? 1.18 : 1 + 0.05 * j, out: key ? 0.16 : 0.05 * Math.sin(i * 5.1 + seed), deep: key ? 0.1 : 0.05 * j, tilt: key ? 0 : 0.03 * Math.sin(i * 7.7 + seed * 2) };
};

function ringGeo(seed: number): THREE.BufferGeometry {
  return cached(`ring${seed}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const step = (Math.PI * 2) / N;
    for (let i = 0; i < N; i++) {
      const q = wedge(i, seed), at = Math.PI / 2 + (i - 3) * step, h = WIDE + q.out, mid = IN + h / 2;
      const w = step * mid * 0.965 * (q.w > 1.1 ? 1.06 : 1);
      parts.push(blockGeo(w, h, DEEP + q.deep, seed * 13 + i, {
        bevel: 0.045,
        bend: (v) => {
          const a = at - v.x / mid + q.tilt * v.y, r = mid + v.y;
          v.set(Math.cos(a) * r, CY + Math.sin(a) * r, v.z);
        },
      }));
    }
    const dark = parts.flatMap((g) => g.userData.dark as number[]), fresh = parts.flatMap((g) => g.userData.fresh as number[]);
    const g = mergeGeometries(parts)!;
    g.userData = { dark, fresh };
    weather(g, seed, 0.75);
    // Отсвет воронки на внутренней стороне камней
    const p = g.attributes.position, col = g.attributes.color as THREE.BufferAttribute, c = new THREE.Color(), lit = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getY(i) - CY), k = 1 - THREE.MathUtils.smoothstep(r, IN - 0.02, IN + 0.3);
      c.fromBufferAttribute(col, i);
      lit.copy(VIOLET).multiplyScalar(0.7 + 0.6 * c.g);
      c.lerp(lit, k * 0.8);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    return g;
  });
}

function runesGeo(seed: number): THREE.BufferGeometry {
  return cached(`runes${seed}`, () => {
    const step = (Math.PI * 2) / N, parts: THREE.BufferGeometry[] = [], m = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      const q = wedge(i, seed), a = Math.PI / 2 + (i - 3) * step, r = IN + (WIDE + q.out) / 2 + 0.02;
      // Клинья за опорными камнями — без рун: иначе торчит половина знака
      if (Math.sin(a) < -0.5 && Math.abs(Math.cos(a)) > 0.5) continue;
      const g = runeLine(`gate${i}`, 1, -0.13, 0.13, q.w > 1.1 ? 0.15 : 0.115, (DEEP + q.deep) / 2 + 0.028, undefined, i * 5 + seed).clone();
      parts.push(g.applyMatrix4(m.makeRotationZ(a - Math.PI / 2).setPosition(Math.cos(a) * r, CY + Math.sin(a) * r, 0)));
    }
    return mergeGeometries(parts)!;
  });
}

/** Опорные камни, порог и осколки: всё, что стоит на земле. */
function footGeo(seed: number): THREE.BufferGeometry {
  return cached(`foot${seed}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const e = new THREE.Euler(), m = new THREE.Matrix4(), q = new THREE.Quaternion();
    const put = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
      const g = blockGeo(w, h, d, seed * 7 + parts.length + 40, { bevel: 0.06 });
      g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
      parts.push(g);
    };
    const j = Math.sin(seed * 3.3) * 0.06;
    for (const s of [-1, 1]) {
      put(1.05, 0.62, 0.98, s * 1.42, 0.24, 0, 0, s * 0.05 + j, s * 0.03);
      put(0.62, 0.42, 0.72, s * 1.52, 0.72, -0.02, 0, j - s * 0.1, -s * 0.05);
      put(0.72, 0.36, 0.5, s * 1.62, 0.1, 0.72, 0, s * (0.35 + j), s * 0.06);
      put(0.6, 0.34, 0.46, s * 1.5, 0.08, -0.7, 0, -s * 0.3, 0);
    }
    // Порог вровень с землёй
    for (const [x, w] of [[-0.62, 0.66], [0.04, 0.6], [0.66, 0.6]]) put(w, 0.2, 0.62, x, -0.055, 0.46 + 0.04 * Math.sin(x * 9), 0, x * 0.12 + j, 0);
    const dark = parts.flatMap((g) => g.userData.dark as number[]), fresh = parts.flatMap((g) => g.userData.fresh as number[]);
    const g = mergeGeometries(parts)!;
    g.userData = { dark, fresh };
    return weather(g, seed + 3, 1);
  });
}

/** Друзы по сторонам: крупный кристалл и подросшие вокруг, корнями в земле. */
function crystalsGeo(seed: number): THREE.BufferGeometry {
  return cached(`druse${seed}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const e = new THREE.Euler(), m = new THREE.Matrix4(), q = new THREE.Quaternion();
    [[2.25, 0.55], [-2.3, 0.35], [2.05, -0.95], [-1.95, -1.05]].forEach(([x, z], k) => {
      const big = k < 2 ? 1 : 0.72, n = DETAIL.level > 1 ? 6 : 3;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + seed + k, d = i ? 0.17 + 0.05 * (i % 3) : 0, s = (i ? 0.075 + 0.035 * ((i * 7 + seed) % 3) : 0.17) * big;
        const g = crystalGeo((i + k + seed) % 5).clone();
        g.applyMatrix4(m.compose(new THREE.Vector3(x + Math.cos(a) * d, s * 1.05, z + Math.sin(a) * d), q.setFromEuler(e.set(Math.sin(a) * (i ? 0.55 : 0.12), a, -Math.cos(a) * (i ? 0.55 : 0.12))), new THREE.Vector3(s, s * (i ? 1.5 : 1.9), s)));
        parts.push(g);
      }
    });
    return mergeGeometries(parts)!;
  });
}

/** Портал: группа (лицом к +z) и диск воронки. */
export function portalGate(variant: number): { group: THREE.Group; disc: THREE.Mesh } {
  const seed = variant % 3;
  const g = new THREE.Group();
  const stone = (geo: THREE.BufferGeometry, tint: number) => {
    const m = new THREE.Mesh(geo, toon(tint, { map: rockTex(), vertexColors: true }));
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  stone(ringGeo(seed), 0x9a93a6);
  stone(footGeo(seed), 0x928c98);
  if (DETAIL.level > 1) for (let i = 0; i < 6; i++) {
    const a = i * 1.9 + seed, k = 0.09 + 0.05 * ((i * 5 + seed) % 3);
    const r = stone(boulderGeo((i * 3 + seed) % 12, i % 2 === 0, true), 0x86808e);
    r.position.set(Math.cos(a) * 2.2, k * 0.25, Math.sin(a) * 1.35);
    r.scale.set(k * 1.2, k * 0.8, k);
    r.rotation.y = a;
  }
  g.add(new THREE.Mesh(runesGeo(seed), toon(0xb070ff, { emissive: 0x8a30ff, emissiveIntensity: 1.5 })));
  const cr = new THREE.Mesh(crystalsGeo(seed), toon(0xb48cff, { vertexColors: true, rough: 0.18, emissive: 0x5a18c0, emissiveIntensity: 0.4 }));
  cr.castShadow = true;
  g.add(cr);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(IN + 0.06, 48), portalMaterial(0x5a20c8, 0xc85aff));
  disc.position.y = CY;
  g.add(disc);
  return { group: g, disc };
}
