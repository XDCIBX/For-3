/** Останки и камни логова: череп предка, рёбра с позвонками, друзы обсидиана. Лепка из sculpt.ts, геометрия общая на все копии. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DETAIL } from './detail';
import { both, fbm3, horn, noise3, sculpt, type Clay, type V3 } from './sculpt';
import { rockTex } from './textures';
import { TIME, natural, part } from './toon';
import { fang } from './wyrm';

const ss = THREE.MathUtils.smoothstep;
const BONE = natural(new THREE.Color(0xd2c4a0)), STAIN = natural(new THREE.Color(0x5a4630)), DARK = natural(new THREE.Color(0x1a110c));

/** Старая кость: желтизна, тёмные трещины и копоть снизу. */
const bonePaint = (floor: number) => (c: THREE.Color, x: number, y: number, z: number, _n: THREE.Vector3, open: number) => {
  const hole = c.r < 0.5;
  const m = fbm3(x * 2.4, y * 2.4, z * 2.4), f = Math.abs(noise3(x * 9, y * 9, z * 3.5));
  c.copy(BONE).lerp(STAIN, ss(m, 0.0, 0.5) * 0.5 + (1 - ss(f, 0.0, 0.09)) * 0.4 + (1 - ss(y, floor, floor + 0.5)) * 0.5);
  c.lerp(DARK, (1 - ss(open, 0.1, 0.75)) * 0.85);
  if (hole) c.lerp(DARK, 0.9);
};

/** Череп дракона: глазницы, окна в морде, скуловые дуги, зубы и рога — настоящая кость, а не шар с шапкой. Длина ≈ 3,5, нос к +z. */
export function dragonSkull(): THREE.Group {
  const g = new THREE.Group();
  const clay: Clay[] = both([
    { a: [0, 0.32, -0.55], s: [0.5, 0.42, 0.62] },
    { a: [0, 0.2, 0.9], s: [0.42, 0.3, 1.0], k: 0.2 },
    { a: [0, 0.12, 1.85], s: [0.36, 0.22, 0.5], k: 0.12 },
    { a: [0.1, 0.42, 0.6], b: [0.07, 0.3, 1.9], r: 0.1, r2: 0.07, k: 0.08 },
    // Надбровья и скуловая дуга, затылочный гребень
    { a: [0.4, 0.62, -0.25], b: [0.44, 0.5, 0.42], r: 0.15, r2: 0.09, k: 0.1 },
    { a: [0.44, 0.5, 0.42], b: [0.3, 0.32, 0.95], r: 0.09, r2: 0.08, k: 0.08 },
    { a: [0.62, -0.02, -0.5], b: [0.6, 0.02, 0.35], r: 0.1, r2: 0.09, k: 0.08 },
    { a: [0.6, 0.02, 0.35], b: [0.34, -0.02, 1.3], r: 0.09, r2: 0.09, k: 0.08 },
    { a: [0.5, 0.25, -0.75], b: [0.64, -0.05, -0.5], r: 0.15, r2: 0.11, k: 0.1 },
    { a: [0.34, -0.03, 1.3], b: [0.24, -0.02, 2.2], r: 0.09, r2: 0.08, k: 0.06 },
    { a: [0, 0.72, -0.9], b: [0, 0.62, -0.1], r: 0.08, r2: 0.06, k: 0.1 },
    // Пустоты: глазница, височное и предглазничное окна, ноздря, нёбо
    { a: [0.52, 0.27, 0.2], s: [0.3, 0.2, 0.27], rot: [0, 0.3, 0.1], k: 0.05, cut: true, col: 0x000000 },
    { a: [0.5, 0.32, -0.45], s: [0.24, 0.16, 0.24], k: 0.05, cut: true, col: 0x000000 },
    { a: [0.4, 0.14, 0.95], s: [0.2, 0.09, 0.26], rot: [0.12, 0.25, 0], k: 0.04, cut: true, col: 0x000000 },
    { a: [0.2, 0.24, 2.1], s: [0.09, 0.07, 0.16], rot: [0.2, 0.4, 0], k: 0.03, cut: true, col: 0x000000 },
    { a: [0, -0.2, 1.0], s: [0.26, 0.2, 1.3], k: 0.06, cut: true, col: 0x000000 },
    // Основания рогов
    { a: [0.36, 0.55, -0.62], r: 0.22, k: 0.1 },
  ]);
  const jaw: Clay[] = both([
    { a: [0.62, -0.12, -0.6], b: [0.58, -0.44, -0.2], r: 0.12, r2: 0.12, k: 0.08 },
    { a: [0.58, -0.44, -0.2], b: [0.34, -0.52, 1.1], r: 0.12, r2: 0.1, k: 0.08 },
    { a: [0.34, -0.52, 1.1], b: [0.08, -0.44, 2.1], r: 0.1, r2: 0.1, k: 0.08 },
  ]);
  const bone = (geo: THREE.BufferGeometry, o: Parameters<typeof part>[2] = {}) => g.add(part(geo, 0xffffff, { map: rockTex(), rough: 0.78, outline: false, ...o }));
  const o = { cell: 0.062, col: 0xffffff, uv: 0.7, ao: 0.9, reach: 0.22, bump: (x: number, y: number, z: number) => fbm3(x * 3, y * 3, z * 3) * 0.05 - (1 - ss(Math.abs(noise3(x * 5, y * 5, z * 2)), 0, 0.06)) * 0.02 };
  bone(sculpt('relic|skull', clay, { ...o, paint: bonePaint(-0.4) }));
  bone(sculpt('relic|jaw', jaw, { ...o, paint: bonePaint(-0.7) }));
  for (const s of [-1, 1]) {
    bone(horn(`relic|horn|${s}`, [[s * 0.36, 0.52, -0.6], [s * 0.78, 0.95, -1.1], [s * 1.06, 1.05, -1.75], [s * 1.16, 0.85, -2.35], [s * 1.08, 0.62, -2.8]], 0.2, 0.015, { rings: 17, seg: 32, round: 14, ridge: 0.13, base: 0x3a2c20, tip: 0xa8957a }), { rough: 0.55, map: undefined });
    bone(horn(`relic|horn2|${s}`, [[s * 0.6, 0.0, -0.62], [s * 0.88, 0.02, -1.0], [s * 1.0, 0.1, -1.42]], 0.11, 0.01, { rings: 8, seg: 14, ridge: 0.12, base: 0x4a3a2a, tip: 0xa8957a }), { rough: 0.55, map: undefined });
    const n = DETAIL.level > 1 ? 10 : 6;
    for (let i = 0; i < n; i++) {
      if ((i * 7 + (s > 0 ? 3 : 0)) % 9 === 4) continue;
      const t = i / (n - 1), z = 0.75 + t * 1.45, x = THREE.MathUtils.lerp(0.42, 0.17, t);
      const h = [0.2, 0.3, 0.22, 0.34][i % 4] * (t > 0.5 ? 1.15 : 0.85);
      bone(fang(), { pos: [s * x, -0.06, z], rot: [0.05, 0, s * 0.12], scale: h, rough: 0.4, map: undefined });
      if (i % 2) bone(fang(), { pos: [s * (x - 0.05), -0.42, z - 0.07], rot: [Math.PI, 0, -s * 0.1], scale: h * 0.8, rough: 0.4, map: undefined });
    }
  }
  return g;
}

/** Рёбра и позвонки, наполовину ушедшие в пепел: у каждого остова часть рёбер обломана. Вдоль x, длина ≈ 3. */
export function ribcage(seed: number): THREE.Group {
  const g = new THREE.Group();
  const kind = seed % 3;
  const N = 9;
  const vert: Clay[] = [];
  for (let i = 0; i < N; i++) {
    const x = -1.5 + i * 0.37 + Math.sin(i * 5 + kind) * 0.02, y = 0.1 + Math.sin((i / (N - 1)) * Math.PI) * 0.1, z = Math.sin(i * 0.7 + kind) * 0.05;
    vert.push({ a: [x - 0.07, y, z], b: [x + 0.07, y, z], r: 0.105, k: 0.01 }, { a: [x, y + 0.08, z], b: [x - 0.09, y + 0.3, z], r: 0.05, r2: 0.028, k: 0.05 }, { a: [x, y, z - 0.12], b: [x, y + 0.03, z + 0.12], r: 0.05, k: 0.04 });
  }
  const put = (geo: THREE.BufferGeometry, o: Parameters<typeof part>[2] = {}) => g.add(part(geo, 0xffffff, { map: rockTex(), rough: 0.8, outline: false, ...o }));
  put(sculpt(`relic|spine|${kind}`, vert, { cell: 0.04, col: 0xffffff, uv: 1.2, ao: 0.9, reach: 0.12, paint: bonePaint(-0.1) }));
  for (let i = 1; i < N - 1; i++) for (const s of [-1, 1]) {
    const x = -1.5 + i * 0.37, k = Math.sin(((i + 0.6) / N) * Math.PI);
    const cut = (i * 5 + kind * 3 + (s > 0 ? 2 : 0)) % 7;
    if (cut === 0) continue;
    const H = 0.62 + k * 0.45, W = 0.42 + k * 0.4;
    const all: V3[] = [[x, 0.16, s * 0.06], [x - 0.05, H * 0.72, s * W * 0.62], [x - 0.02, H, s * W * 1.02], [x + 0.08, H * 0.72, s * W * 1.32], [x + 0.2, 0.02, s * W * 1.3]];
    // Рёбра растут от позвонков вверх и наружу и загибаются к земле; у обломанных нет конца
    const p = cut < 3 ? all.slice(0, 3) : all;
    put(horn(`relic|rib|${kind}|${i}|${s}`, p, 0.052, cut < 3 ? 0.03 : 0.016, { base: 0xb8a684, tip: 0x9a8662, ridge: 0.05, rings: 5, flat: 1.5, seg: 18, round: 8 }));
  }
  return g;
}

/** Друза обсидиана: гранёные столбы со скошенной вершиной, у корня тлеет жар. variant 0…3. */
const shardGeo = new Map<string, THREE.BufferGeometry>();
export function shards(variant: number): THREE.BufferGeometry {
  const key = `${DETAIL.level}|${variant}`;
  let g = shardGeo.get(key);
  if (g) return g;
  let s = variant * 97 + 13;
  const rnd = (a = 0, b = 1) => ((s = (s * 16807) % 2147483647), a + ((s % 10000) / 10000) * (b - a));
  const list: THREE.BufferGeometry[] = [];
  const n = [4, 7, 9][DETAIL.level - 1];
  for (let i = 0; i < n; i++) {
    const main = i === 0;
    const h = main ? rnd(1.25, 1.7) : rnd(0.35, 1.0), r = main ? 0.19 : rnd(0.07, 0.15);
    const M = 6, pos: number[] = [], heat: number[] = [];
    const ring = (y: number, k: number, tilt: number) => Array.from({ length: M }, (_, j): V3 => {
      const a = (j / M) * Math.PI * 2 + (j % 2) * 0.22;
      return [Math.cos(a) * r * k, y + Math.cos(a) * r * tilt, Math.sin(a) * r * k * 0.82];
    });
    const A = ring(-0.12, 0.8, 0), B = ring(h * 0.42, 1.05, 0.1), C2 = ring(h * 0.8, 0.86, 1.1);
    const tip: V3 = [-r * 0.25, h, r * 0.1];
    const tri = (...q: V3[]) => q.forEach((p) => {
      pos.push(...p);
      heat.push(p[1] / 1.5);
    });
    for (let j = 0; j < M; j++) {
      const k = (j + 1) % M;
      tri(A[j], B[j], A[k]);
      tri(A[k], B[j], B[k]);
      tri(B[j], C2[j], B[k]);
      tri(B[k], C2[j], C2[k]);
      tri(C2[j], tip, C2[k]);
    }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    q.setAttribute('heat', new THREE.Float32BufferAttribute(heat, 1));
    const a = rnd(0, 6.28), d = main ? 0 : rnd(0.12, 0.34), lean = main ? 0.08 : rnd(0.25, 0.75);
    q.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(a) * lean, rnd(0, 6), -Math.cos(a) * lean)), new THREE.Vector3(1, 1, 1)));
    q.computeVertexNormals();
    list.push(q);
  }
  g = mergeGeometries(list)!;
  shardGeo.set(key, g);
  return g;
}
let shardMat: THREE.MeshStandardMaterial | null = null;
export function shardMaterial(): THREE.MeshStandardMaterial {
  if (shardMat) return shardMat;
  const m = (shardMat = new THREE.MeshStandardMaterial({ color: 0x120a0e, roughness: 0.16, metalness: 0.25, envMapIntensity: 1.5 }));
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = TIME;
    sh.vertexShader = 'attribute float heat;\nvarying float vHeat;\nvarying vec3 vSP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = heat;\nvSP = position;');
    sh.fragmentShader = 'uniform float time;\nvarying float vHeat;\nvarying vec3 vSP;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        // Жар поднимается от корня; внутри камня — мутные прослойки
        float k = clamp(1.0 - vHeat * 1.25, 0.0, 1.0);
        float veil = 0.6 + 0.4 * sin(vSP.y * 13.0 + vSP.x * 21.0 + sin(vSP.z * 17.0) * 2.0);
        float f = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0);
        totalEmissiveRadiance += vec3(1.5, 0.16, 0.05) * k * k * k * veil * (0.85 + 0.15 * sin(time * 1.4 + vSP.x * 3.0)) + vec3(0.5, 0.05, 0.06) * f * (0.35 + k * 0.5);
      }`);
  };
  m.customProgramCacheKey = () => 'obsidian';
  return m;
}
