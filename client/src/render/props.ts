import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '@game/shared';
import { DETAIL } from './detail';
import { boulderGeo } from './rocks';
import { tube } from './forge';
import { fbm3, noise3 } from './sculpt';
import { ashlarTex, barkTex, clothTex, endGrainTex, rockTex, staveTex, thatchTex, woodTex } from './textures';
import { G, flagMat, part, toon } from './toon';

/**
 * Простые вещи мира: брёвна, пни, бочки, ящики, кострище. Общие для острова, лагерей и поселения.
 * Все детали — обычные меши: их склеивает `bakeStatic`.
 */

const cache = new Map<string, THREE.BufferGeometry>();
function kept(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const k = `${DETAIL.level}|${key}`;
  let g = cache.get(k);
  if (!g) cache.set(k, (g = make()));
  return g;
}
const lush = () => DETAIL.level >= 2;

/** Кора по кругу: неровный обхват, продольные борозды, наплывы; `flare` — расширение у корней. */
function barkGeo(r0: number, r1: number, h: number, seed: number, flare = 0): THREE.BufferGeometry {
  return kept(`bark|${r0}|${r1}|${h}|${seed}|${flare}`, () => {
    const n = lush() ? 22 : 10, rows = lush() ? 8 : 2;
    const g = new THREE.CylinderGeometry(r1, r0, h, n, rows, true);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(z, x), t = y / h + 0.5;
      const lobes = 0.5 + 0.5 * Math.sin(a * 5 + seed);
      const rough = lush() ? 0.07 * noise3(Math.cos(a) * 3 + seed, y * 1.4, Math.sin(a) * 3) + 0.05 * Math.sin(a * 11 + noise3(y * 3, a, seed) * 2) : 0;
      const k = 1 + rough + flare * Math.max(0, 1 - t / 0.55) ** 2 * (0.35 + lobes);
      p.setXYZ(i, x * k, y, z * k);
      const s = 0.82 + 0.18 * t + rough * 1.8;
      col.set([s, s, s], i * 3);
    }
    g.computeVertexNormals();
    // Шов цилиндра: одинаковая нормаль у первой и последней вершины ряда
    const nn = g.attributes.normal;
    for (let j = 0; j <= rows; j++) {
      const a = j * (n + 1), b = a + n;
      const v = new THREE.Vector3().fromBufferAttribute(nn, a).add(new THREE.Vector3().fromBufferAttribute(nn, b)).normalize();
      nn.setXYZ(a, v.x, v.y, v.z);
      nn.setXYZ(b, v.x, v.y, v.z);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
}

/** Спил с годовыми кольцами. */
const cutGeo = (r: number) =>
  kept(`cut|${r}`, () => {
    const g = new THREE.CircleGeometry(r, lush() ? 22 : 10).rotateX(-Math.PI / 2);
    return g;
  });

const BARK = 0x7a5234, CUT = 0xdcb27a;

/** Бревно вдоль оси y с двумя спилами, обломком сучка и моховым боком. */
export function logProp(r: number, len: number, seed = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(part(barkGeo(r, r * 0.96, len, seed), BARK, { map: barkTex(), vertexColors: true, outline: false }));
  g.add(part(cutGeo(r * 0.99), CUT, { pos: [0, len / 2 + 0.002, 0], map: endGrainTex(), outline: false }));
  g.add(part(cutGeo(r * 1.02), CUT, { pos: [0, -len / 2 - 0.002, 0], rot: [Math.PI, 0, 0], map: endGrainTex(), outline: false }));
  if (lush()) {
    const rr = new Rng(seed * 71 + 3);
    for (let i = 0; i < 2; i++) {
      const a = rr.range(0, 6.28), y = rr.range(-0.3, 0.3) * len;
      const twig = part(G.cyl(r * 0.16, r * 0.24, r * 0.7, 7), BARK, { pos: [Math.cos(a) * r * 1.15, y, Math.sin(a) * r * 1.15], rot: [0, -a, -Math.PI / 2 + 0.35], map: barkTex(), outline: false });
      twig.rotation.order = 'YXZ';
      g.add(twig);
    }
  }
  return g;
}

/** Пень: корни, кора, спил с кольцами, пара опят сбоку. */
export function stumpProp(seed: number, shrooms: boolean): THREE.Group {
  const g = new THREE.Group();
  g.add(part(barkGeo(0.44, 0.41, 0.52, 3 + (seed % 3), 0.55), BARK, { pos: [0, 0.26, 0], map: barkTex(), vertexColors: true, outline: false }));
  g.add(part(cutGeo(0.415), CUT, { pos: [0, 0.522, 0], rot: [0.03, 0, 0.02], map: endGrainTex(), outline: false }));
  if (shrooms) {
    // Опята гроздью на боку
    for (const [a, y, k] of [[0.4, 0.16, 1], [0.62, 0.24, 0.8], [0.5, 0.33, 0.65], [0.85, 0.13, 0.7]]) {
      const x = Math.cos(a) * 0.52, z = Math.sin(a) * 0.52;
      g.add(part(G.cyl(0.016 * k, 0.022 * k, 0.12 * k, 6), 0xf0dfc0, { pos: [x, y, z], rot: [0, -a, -0.4], outline: false }));
      g.add(part(G.halfSphere(0.075), 0xd8944a, { pos: [x + Math.cos(a) * 0.025, y + 0.05 * k, z + Math.sin(a) * 0.025], scale: [k, k * 0.62, k], outline: false }));
      g.add(part(G.halfSphere(0.04), 0xf0c078, { pos: [x + Math.cos(a) * 0.025, y + 0.05 * k + 0.026 * k, z + Math.sin(a) * 0.025], scale: [k, k * 0.6, k], outline: false }));
    }
  }
  return g;
}

/** Бочка: выпуклые клёпки, утопленное дно, четыре обруча с заклёпками, затычка. */
export function barrelProp(s = 1): THREE.Group {
  const g = new THREE.Group();
  const H = 0.82, R = 0.36;
  const rad = (t: number) => R * (0.82 + 0.18 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))));
  const n = lush() ? 24 : 12;
  const body = kept('barrelBody', () => {
    const pr: THREE.Vector2[] = [];
    const rows = lush() ? 9 : 3;
    for (let i = 0; i <= rows; i++) pr.push(new THREE.Vector2(rad(i / rows), (i / rows) * H));
    return new THREE.LatheGeometry(pr, n);
  });
  g.add(part(body, 0xa87440, { map: staveTex(), outline: false }));
  for (const [y, up] of [[H - 0.045, 1], [0.045, -1]]) {
    g.add(part(cutGeo(0.29), 0x8a5c30, { pos: [0, y, 0], rot: [up > 0 ? 0 : Math.PI, 0, 0], map: woodTex(), outline: false }));
    if (lush() && up > 0) {
      // Торец клёпок кольцом вокруг утопленного дна
      const lip = kept('barrelLip', () => new THREE.LatheGeometry([[rad(1), H - 0.01], [rad(1), H], [0.285, H], [0.285, H - 0.05]].map(([a, b]) => new THREE.Vector2(a, b)), n));
      g.add(part(lip, 0xb8864e, { map: woodTex(), outline: false }));
    }
  }
  for (const t of [0.06, 0.27, 0.73, 0.94]) {
    const r0 = rad(t - 0.035) + 0.007, r1 = rad(t + 0.035) + 0.007;
    const hoop = kept(`hoop|${t}`, () => new THREE.LatheGeometry([[r0 - 0.01, -0.03], [r0 + 0.006, -0.03], [r1 + 0.006, 0.03], [r1 - 0.01, 0.03]].map(([a, b]) => new THREE.Vector2(a, b)), n));
    g.add(part(hoop, 0x6a6c70, { pos: [0, t * H, 0], metal: 0.75, rough: 0.5, outline: false }));
    if (lush()) for (let k = 0; k < 2; k++) g.add(part(G.sphere(0.013, 6, 4), 0x8a8c90, { pos: [Math.cos(0.7 + k * 0.12) * (r1 + 0.008), t * H, Math.sin(0.7 + k * 0.12) * (r1 + 0.008)], metal: 0.75, rough: 0.45, outline: false }));
  }
  if (lush()) g.add(part(G.cyl(0.035, 0.03, 0.05, 8), 0x5c3a1e, { pos: [0, H * 0.5, rad(0.5) + 0.008], rot: [Math.PI / 2, 0, 0], outline: false }));
  g.scale.setScalar(s);
  return g;
}

/** Ящик: доски со щелями, рама, раскосы и шляпки гвоздей. */
export function crateProp(s = 1): THREE.Group {
  const g = new THREE.Group();
  if (!lush()) {
    g.add(part(G.box(0.62, 0.62, 0.62), 0xb07a3a, { map: woodTex(), pos: [0, 0.31, 0], outline: false }));
    g.scale.setScalar(s);
    return g;
  }
  const W = 0.62, h = W / 2, F = 0.075;
  g.add(part(G.box(W - 0.05, W - 0.05, W - 0.05), 0x4a3018, { pos: [0, h, 0], outline: false }));
  const side = new THREE.Group();
  const plank = (w: number, hh: number, d: number, x: number, y: number, z: number, c: number, rz = 0) => part(kept(`plk|${w.toFixed(3)}|${hh.toFixed(3)}|${d}|${((x + y * 3) * 100) | 0}`, () => {
    const b = new THREE.BoxGeometry(w, hh, d);
    // Волокно вдоль доски: свой кусок фактуры у каждой
    const uv = b.attributes.uv, o = Math.abs(Math.sin(x * 9 + y * 17));
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      if (hh > w) uv.setXY(i, 0.02 + u * 0.21 + Math.floor(o * 4) / 4, v * 0.6 + o);
      else uv.setXY(i, 0.02 + v * 0.21 + Math.floor(o * 4) / 4, u * 0.6 + o);
    }
    return b;
  }), c, { pos: [x, y, z], rot: [0, 0, rz], map: woodTex(), outline: false });
  for (let i = 0; i < 4; i++) side.add(plank(W - F, (W - F) / 4 - 0.012, 0.022, 0, -h + F / 2 + ((i + 0.5) * (W - F)) / 4, h - 0.028, [0xb98446, 0xa8763c, 0xc08c4e, 0xb07c40][i]));
  for (const x of [-1, 1]) side.add(plank(F, W, 0.03, x * (h - F / 2), 0, h - 0.008, 0x96642f));
  for (const y of [-1, 1]) side.add(plank(W - F * 2, F, 0.03, 0, y * (h - F / 2), h - 0.008, 0x9c6a34));
  side.add(plank(Math.hypot(W - F * 2, W - F * 2) * 0.98, F * 0.85, 0.018, 0.001, 0.002, h - 0.012, 0x9a6832, Math.PI / 4));
  for (const x of [-1, 1]) for (const y of [-1, 1]) side.add(part(G.sphere(0.012, 5, 4), 0x54565a, { pos: [x * (h - F / 2), y * (h - F / 2), h + 0.008], metal: 0.7, rough: 0.5, outline: false }));
  for (const [rx, ry] of [[0, 0], [0, Math.PI / 2], [0, Math.PI], [0, -Math.PI / 2], [-Math.PI / 2, 0]]) {
    const c = side.clone();
    c.position.y = h;
    c.rotation.set(rx, ry, 0);
    g.add(c);
  }
  g.scale.setScalar(s);
  return g;
}

/** Кострище: закопчённые камни кольцом, зола с углями и обгорелые поленья шалашом. Пламя ставит вызывающий. */
export function firePit(R = 0.66, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const rr = new Rng(seed * 17 + 5);
  const n = Math.round(R * 17);
  for (let i = 0; i < n; i++) {
    const a = ((i + rr.range(-0.12, 0.12)) / n) * Math.PI * 2, k = R * rr.range(0.24, 0.34);
    // Изнутри камни в саже — тон темнее
    g.add(part(boulderGeo(1 + (i % 9), false, true), rr.pick([0x8f8a84, 0x7e7a76, 0x9a938a]), { pos: [Math.cos(a) * R, k * 0.34, Math.sin(a) * R], scale: [k, k * 0.78, k * 1.05], rot: [0, rr.range(0, 6), 0], map: rockTex(), vertexColors: true, outline: false }));
  }
  g.add(part(kept(`ash|${R}`, () => {
    const d = new THREE.CircleGeometry(R * 0.94, 24, 0, Math.PI * 2);
    d.rotateX(-Math.PI / 2);
    const rings = new THREE.RingGeometry(0.02, R * 0.94, 24, 5).rotateX(-Math.PI / 2);
    const p = rings.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), q = Math.hypot(x, z) / R;
      p.setY(i, 0.05 * (1 - q * q) + 0.02 * fbm3(x * 9, 0, z * 9));
      const t = 0.5 + 0.35 * fbm3(x * 7 + 3, 1, z * 7);
      const v = 0.12 + 0.5 * t * (1 - q * 0.7);
      col.set([v * 1.04, v, v * 0.97], i * 3);
    }
    rings.setAttribute('color', new THREE.BufferAttribute(col, 3));
    rings.computeVertexNormals();
    return rings;
  }), 0xffffff, { pos: [0, 0.03, 0], vertexColors: true, outline: false }));
  const N = 5;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + 0.3;
    const L = R * 1.05;
    const log = part(kept('charlog', () => {
      const b = barkGeo(0.055, 0.045, 1, 5).clone();
      const p = b.attributes.position, c = b.attributes.color as THREE.BufferAttribute;
      for (let j = 0; j < p.count; j++) {
        // Верхний конец обуглен до черноты, у самого огня тлеет
        const t = p.getY(j) + 0.5, ch = 1 - Math.min(1, Math.max(0, (t - 0.3) / 0.35)) * 0.86;
        c.setXYZ(j, c.getX(j) * ch, c.getY(j) * ch, c.getZ(j) * ch);
      }
      return mergeGeometries([b, blackCap(0.045)])!;
    }), 0x7a5234, { map: barkTex(), vertexColors: true, scale: [R / 0.66, L, R / 0.66], outline: false });
    const lean = 0.95;
    log.position.set(Math.cos(a) * Math.sin(lean) * L * 0.46, 0.06 + Math.cos(lean) * L * 0.46, Math.sin(a) * Math.sin(lean) * L * 0.46);
    log.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.cos(a) * Math.sin(lean), Math.cos(lean), -Math.sin(a) * Math.sin(lean)));
    g.add(log);
  }
  // Угли под поленьями
  for (let i = 0; i < (lush() ? 14 : 5); i++) {
    const a = rr.range(0, 6.28), d = Math.sqrt(rr.next()) * R * 0.5, k = rr.range(0.022, 0.05);
    g.add(new THREE.Mesh(G.ico(1), toon(0x3a1408, { emissive: i % 3 ? 0xff5a14 : 0xffa030, emissiveIntensity: i % 3 ? 1.1 : 1.5 })).translateX(Math.cos(a) * d).translateY(0.07).translateZ(Math.sin(a) * d));
    g.children[g.children.length - 1].scale.set(k * 1.3, k * 0.8, k);
  }
  return g;
}

/** Обугленный торец полена (верхний конец единичного бревна). */
function blackCap(r: number): THREE.BufferGeometry {
  const c = new THREE.CircleGeometry(r, 22).rotateX(-Math.PI / 2).translate(0, 0.5, 0);
  c.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 3).fill(0.1), 3));
  return c;
}

/** Дорожный фонарь: столб с подкосом, кованый крюк, фонарь с крышкой, переплётом и огоньком за стеклом. */
export function lanternPost(): THREE.Group {
  const g = new THREE.Group();
  const WOOD = 0x6a4628, IRON = 0x3a3a40;
  g.add(part(kept('lpost', () => {
    const b = new THREE.BoxGeometry(0.12, 1.75, 0.12, 1, 6, 1);
    const p = b.attributes.position;
    // Тёсаный столб: чуть кривой, книзу толще
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), k = 1.18 - (y / 1.75 + 0.5) * 0.28;
      p.setXYZ(i, p.getX(i) * k + Math.sin(y * 2.4) * 0.012, y, p.getZ(i) * k + Math.cos(y * 3.1) * 0.012);
    }
    b.computeVertexNormals();
    return b;
  }), WOOD, { pos: [0, 0.87, 0], map: woodTex(), outline: false }));
  g.add(part(G.cone(0.1, 0.1, 4), 0x54381f, { pos: [0, 1.79, 0], rot: [0, Math.PI / 4, 0], outline: false }));
  g.add(part(G.box(0.56, 0.07, 0.07), WOOD, { pos: [0.24, 1.6, 0], map: woodTex(), outline: false }));
  g.add(part(G.box(0.34, 0.05, 0.05), WOOD, { pos: [0.15, 1.45, 0], rot: [0, 0, 0.85], map: woodTex(), outline: false }));
  for (const a of [0.4, 2.5, 4.4]) g.add(part(boulderGeo(2 + Math.round(a), false, true), 0x8a867e, { pos: [Math.cos(a) * 0.13, 0.03, Math.sin(a) * 0.13], scale: [0.11, 0.08, 0.1], map: rockTex(), vertexColors: true, outline: false }));
  const L = new THREE.Group();
  L.position.set(0.44, 1.3, 0);
  L.add(part(G.torus(0.035, 0.008, Math.PI * 2, 5, 12), IRON, { pos: [0, 0.24, 0], metal: 0.7, outline: false }));
  L.add(part(G.cone(0.15, 0.1, 4), IRON, { pos: [0, 0.17, 0], rot: [0, Math.PI / 4, 0], metal: 0.7, rough: 0.5, outline: false }));
  for (const y of [0.115, -0.125]) L.add(part(G.box(0.21, 0.025, 0.21), IRON, { pos: [0, y, 0], metal: 0.7, rough: 0.5, outline: false }));
  for (const x of [-1, 1]) for (const z of [-1, 1]) L.add(part(G.box(0.018, 0.24, 0.018), IRON, { pos: [x * 0.09, 0, z * 0.09], metal: 0.7, rough: 0.5, outline: false }));
  L.add(new THREE.Mesh(G.box(0.165, 0.22, 0.165), toon(0xffd080, { emissive: 0xffa83a, emissiveIntensity: 0.85 })));
  L.name = 'lamp';
  g.add(L);
  return g;
}

/** Городской фонарь: кованый столб на каменной тумбе, завиток-кронштейн, шестигранный фонарь с крышечкой. */
export function streetLamp(): THREE.Group {
  const g = new THREE.Group();
  const IRON = 0x34363e, k = lush();
  const iron = { metal: 0.7, rough: 0.5, outline: false } as const;
  g.add(part(kept('slFoot', () => new THREE.LatheGeometry([[0.2, 0], [0.2, 0.09], [0.15, 0.13], [0.13, 0.24], [0.16, 0.27], [0.001, 0.27]].map(([a, b]) => new THREE.Vector2(a, b)), k ? 16 : 8)), 0x8a8478, { map: rockTex(), outline: false }));
  g.add(part(kept('slPole', () => new THREE.LatheGeometry([[0.085, 0.24], [0.09, 0.32], [0.05, 0.42], [0.042, 0.9], [0.062, 0.95], [0.062, 1.0], [0.04, 1.05], [0.034, 2.2], [0.055, 2.25], [0.055, 2.3], [0.02, 2.36], [0.032, 2.41], [0.001, 2.46]].map(([a, b]) => new THREE.Vector2(a, b)), k ? 12 : 6)), IRON, iron));
  // Кронштейн с завитком
  const curl: [number, number, number][] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, a = -0.5 + t * 5.6, r = 0.11 * (1 - t * 0.72);
    curl.push([0.17 - Math.cos(a) * r, 2.06 + Math.sin(a) * r, 0]);
  }
  g.add(part(tube('slArm', [[0, 2.24, 0], [0.16, 2.3, 0], [0.32, 2.28, 0], [0.4, 2.2, 0]], 0.02, 0.016, 6, k ? 12 : 5), IRON, iron));
  if (k) g.add(part(tube('slCurl', curl, 0.013, 0.009, 5, 18), IRON, iron));
  const L = lanternHead();
  L.position.set(0.4, 1.96, 0);
  g.add(L);
  return g;
}

/** Кованый шестигранный фонарь со стеклом; подвес — на 0.24 выше начала координат. */
export function lanternHead(): THREE.Group {
  const IRON = 0x34363e, iron = { metal: 0.7, rough: 0.5, outline: false } as const;
  const L = new THREE.Group();
  const col = (r0: number, r1: number, h: number, y: number) => part(G.cyl(r0, r1, h, 6), IRON, { pos: [0, y, 0], ...iron });
  L.add(col(0.02, 0.15, 0.1, 0.17), col(0.12, 0.13, 0.025, 0.115), col(0.1, 0.075, 0.03, -0.125), col(0.03, 0.012, 0.06, -0.165));
  L.add(part(G.torus(0.028, 0.008, Math.PI * 2, 5, 10), IRON, { pos: [0, 0.235, 0], ...iron }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    L.add(part(G.cyl(0.0075, 0.0075, 0.24, 4), IRON, { pos: [Math.cos(a) * 0.103, 0, Math.sin(a) * 0.103], rot: [Math.sin(a) * 0.09, 0, -Math.cos(a) * 0.09], ...iron }));
  }
  L.add(new THREE.Mesh(G.cyl(0.104, 0.082, 0.225, 6), toon(0xffd080, { emissive: 0xffa83a, emissiveIntensity: 0.9 })));
  L.name = 'lamp';
  return L;
}

/** Дорожный указатель: столб, две доски-стрелки с резаным концом и выжженными чёрточками. */
export function signPost(seed = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(part(barkGeo(0.075, 0.062, 1.95, 7), 0x7a5a3a, { pos: [0, 0.97, 0], map: barkTex(), vertexColors: true, outline: false }));
  g.add(part(G.cone(0.075, 0.12, 9), 0xc49a62, { pos: [0, 2.0, 0], map: woodTex(), outline: false }));
  const board = (w: number, h: number) => kept(`board|${w}|${h}`, () => {
    const s = new THREE.Shape();
    s.moveTo(-w * 0.32, -h / 2);
    s.lineTo(w * 0.55, -h / 2 + 0.01);
    s.lineTo(w * 0.72, 0.01);
    s.lineTo(w * 0.55, h / 2);
    s.lineTo(-w * 0.32, h / 2 - 0.012);
    s.lineTo(-w * 0.27, h * 0.12);
    s.lineTo(-w * 0.31, -h * 0.1);
    s.closePath();
    const b = new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 });
    b.translate(0, 0, -0.022);
    const uv = b.attributes.uv, p = b.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.03 + ((p.getY(i) + h / 2) / h) * 0.2, p.getX(i) * 0.9);
    return b;
  });
  for (const [w, h, y, ry, rz, c] of [[0.86, 0.23, 1.6, 0.12, 0.07, 0xc89a5c], [0.76, 0.21, 1.27, Math.PI - 0.35, 0.05, 0xb98a4e]] as const) {
    const b = new THREE.Group();
    b.add(part(board(w, h), c, { pos: [0, 0, 0.08], map: woodTex(), outline: false }));
    // Надпись — выжженные чёрточки, без букв: язык у каждого свой
    for (let i = 0; i < 5; i++) b.add(part(G.box(0.05 + ((i * 7 + seed) % 3) * 0.015, 0.022, 0.01), 0x4a2e18, { pos: [-w * 0.18 + i * 0.105, (i % 2) * 0.02 - 0.01, 0.112], outline: false }));
    for (const x of [-0.05, 0.05]) b.add(part(G.sphere(0.012, 5, 4), 0x4c4e54, { pos: [x, h * 0.3 * Math.sign(x), 0.113], metal: 0.7, outline: false }));
    b.position.y = y;
    b.rotation.set(0, ry, rz);
    g.add(b);
  }
  for (let i = 0; i < 4; i++) g.add(part(boulderGeo(3 + i, false, true), 0x8f8a84, { pos: [Math.cos(i * 1.7) * 0.17, 0.03, Math.sin(i * 1.7) * 0.17], scale: [0.15, 0.11, 0.13], map: rockTex(), vertexColors: true, outline: false }));
  return g;
}

/**
 * Полотнище флага: цвет, золотая кайма, звезда и раздвоенный хвост — одной сеткой, колышется в шейдере (`flagMat`).
 * 'pole' — от древка вдоль +x, середина высоты в нуле; 'hang' — свисает с перекладины вниз, середина ширины в нуле.
 */
export function flagCloth(kind: 'pole' | 'hang', w: number, h: number, color: number): THREE.Mesh {
  const geo = kept(`flag|${kind}|${w}|${h}|${color}`, () => {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], fl: number[] = [], idx: number[] = [];
    const base = new THREE.Color(color), c = new THREE.Color();
    const len = kind === 'pole' ? w : h, wide = kind === 'pole' ? h : w;
    const nt = lush() ? 16 : 6, nq = lush() ? 8 : 4;
    for (let i = 0; i <= nt; i++) for (let k = 0; k <= nq; k++) {
      // Вдоль полотнища от крепления и поперёк (−1…1); хвост раздвоен
      const t = i / nt, q = (k / nq) * 2 - 1;
      const l = len * t * (1 - 0.24 * (Math.max(0, t - 0.55) / 0.45) * (1 - Math.abs(q)));
      pos.push(kind === 'pole' ? l : (q * wide) / 2, kind === 'pole' ? (q * wide) / 2 - 0.05 * w * t * t : -l, 0);
      nor.push(0, 0, 1);
      uv.push(kind === 'pole' ? l * 1.6 : q * wide * 0.8, kind === 'pole' ? q * wide * 0.8 : l * 1.6);
      c.copy(base).multiplyScalar(i === 0 ? 0.7 : 1);
      col.push(c.r, c.g, c.b);
      fl.push(t, q, len, wide);
      if (i < nt && k < nq) {
        const a = i * (nq + 1) + k, b = a + nq + 1;
        if (kind === 'pole') idx.push(a, b, a + 1, b, b + 1, a + 1);
        else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('fl', new THREE.Float32BufferAttribute(fl, 4));
    g.setIndex(idx);
    return g;
  });
  const m = new THREE.Mesh(geo, flagMat(clothTex()));
  m.castShadow = true;
  m.userData.noBake = true;
  return m;
}

/** Колодец: кольцо кладки со скруглённым краем, внутри темнеет шахта с водой. R — наружный радиус, h — высота сруба. */
export function wellRing(R: number, h: number, color: number): THREE.Group {
  const g = new THREE.Group();
  const n = lush() ? 26 : 14, r = R - 0.19;
  const ring = (key: string, pts: [number, number][]) => kept(`well|${key}|${R}|${h}`, () => {
    const q = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), n);
    const uv = q.attributes.uv, p = q.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(Math.PI * 2 * R / 1.2), (p.getY(i) + (R - Math.hypot(p.getX(i), p.getZ(i)))) / 1.2);
    return q;
  });
  g.add(part(ring('wall', [[R * 1.05, 0], [R, 0.14], [R * 0.97, h - 0.1]]), color, { map: ashlarTex(), outline: false }));
  g.add(part(ring('lip', [[R * 0.97, h - 0.1], [R + 0.05, h - 0.08], [R + 0.06, h], [R + 0.01, h + 0.05], [r + 0.03, h + 0.05], [r, h]]), color, { map: rockTex(), outline: false }));
  g.add(part(ring('shaft', [[r, h], [r - 0.02, h * 0.42]]), 0x5a564e, { map: ashlarTex(), outline: false }));
  g.add(part(G.cyl(r, r, 0.03, n), 0x1c4a66, { pos: [0, h * 0.44, 0], metal: 0.35, rough: 0.12, outline: false }));
  // Блики и пара кувшинок листьев на воде — видно, что внутри вода, а не крышка
  g.add(part(G.torus(r * 0.55, 0.008, Math.PI * 1.1, 4, 14), 0x9ad0e8, { pos: [0.04, h * 0.44 + 0.018, 0.02], rot: [Math.PI / 2, 0, 0.6], outline: false }));
  return g;
}

/** Тележное колесо: точёная ступица, спицы с утолщением, обод из косяков, железная шина. Ось — вдоль x, середина в нуле. */
export function spokedWheel(R: number, w = 0.09, n = 8): THREE.Group {
  const g = new THREE.Group(), side: [number, number, number] = [0, 0, Math.PI / 2];
  const ring = (key: string, pr: [number, number][], sg: number) => kept(`${key}|${R}|${w}`, () => new THREE.LatheGeometry(pr.map(([a, b]) => new THREE.Vector2(a, b)), lush() ? sg : Math.round(sg / 2)));
  const h = w / 2, r0 = R * 0.79, r1 = R * 0.955;
  // Обод: у каждой грани свои вершины — рёбра остаются острыми
  for (const [k, pr] of [['a', [[r0, -h], [r1, -h]]], ['b', [[r1, h], [r0, h]]], ['c', [[r0, h], [r0, -h]]]] as [string, [number, number][]][]) g.add(part(ring(`wheel${k}`, pr, 32), 0x8a5c34, { rot: side, map: staveTex(), outline: false }));
  const t = h * 1.08;
  g.add(part(ring('tyre', [[r1 - 0.004, -t], [R - 0.006, -t], [R, -t + 0.008], [R, t - 0.008], [R - 0.006, t], [r1 - 0.004, t]], 32), 0x54565c, { rot: side, metal: 0.75, rough: 0.45, outline: false }));
  const hub = R * 0.2;
  g.add(part(ring('hub', [[0, -h * 1.9], [hub * 0.72, -h * 1.9], [hub * 0.8, -h * 1.5], [hub, -h * 0.9], [hub * 1.06, 0], [hub, h * 0.9], [hub * 0.8, h * 1.5], [hub * 0.72, h * 1.9], [0, h * 1.9]], 18), 0x6c4426, { rot: side, map: woodTex(), outline: false }));
  for (const s of [-1, 1]) g.add(part(G.cyl(hub * 0.86, hub * 0.86, h * 0.36, 14), 0x54565c, { pos: [s * h * 1.5, 0, 0], rot: side, metal: 0.75, rough: 0.45, outline: false }));
  const spoke = kept(`spoke|${R}|${w}`, () => {
    const len = r0 - hub * 0.7, b = new THREE.CylinderGeometry(w * 0.2, w * 0.3, len, lush() ? 8 : 5, 3);
    const p = b.attributes.position;
    // К середине спица толще, в плоскости колеса — шире
    for (let i = 0; i < p.count; i++) {
      const u = p.getY(i) / len + 0.5, k = 1 + 0.28 * Math.sin(Math.PI * u);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) + (r0 + hub * 0.7) / 2, p.getZ(i) * k * 1.25);
    }
    b.computeVertexNormals();
    return b;
  });
  const m = lush() ? n : Math.max(4, n - 2);
  for (let i = 0; i < m; i++) g.add(part(spoke, i % 2 ? 0x9c6a3c : 0x8f6036, { rot: [(i / m) * Math.PI * 2, 0, 0], map: woodTex(), outline: false }));
  // Стыки косяков и гвозди шины
  if (lush()) for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * Math.PI * 2 + 0.2, r = (r0 + r1) / 2;
    for (const s of [-1, 1]) g.add(part(G.box(0.006, r1 - r0, 0.012), 0x3a2414, { pos: [s * h, Math.cos(a) * r, Math.sin(a) * r], rot: [a, 0, 0], outline: false }));
  }
  return g;
}

/** Виток к витку: канат на вороте или скрученный жгут. Ось — вдоль x, len — длина намотки, r — радиус по канату. */
export function ropeCoil(r: number, len: number, rope = 0.03): THREE.Group {
  const g = new THREE.Group();
  const n = Math.max(3, Math.round(len / (rope * 1.9)));
  const geo = kept(`coil|${r}|${len}|${rope}`, () => {
    const pr: THREE.Vector2[] = [new THREE.Vector2(r - rope * 1.6, -len / 2)];
    const k = lush() ? 6 : 3;
    for (let i = 0; i < n * k; i++) pr.push(new THREE.Vector2(r - rope + rope * Math.sqrt(Math.sin(((i % k) / k) * Math.PI)), ((i + 0.5) / (n * k) - 0.5) * len));
    pr.push(new THREE.Vector2(r - rope * 1.6, len / 2));
    const l = new THREE.LatheGeometry(pr, lush() ? 18 : 10);
    // Лёгкий наклон витков: канат лежит спиралью, а не кольцами
    const p = l.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (p.getX(i) / r) * rope * 0.5);
    l.computeVertexNormals();
    return l;
  });
  g.add(part(geo, 0xcdb888, { rot: [0, 0, Math.PI / 2], outline: false }));
  return g;
}

/** Копна сена: лохматый ком соломы и торчащие пучки. Радиус ≈ 1 до масштаба. */
export function hayHeap(seed = 1): THREE.Group {
  const g = new THREE.Group();
  const geo = kept(`hay|${seed}`, () => {
    const s = new THREE.SphereGeometry(1, lush() ? 30 : 12, lush() ? 20 : 8);
    const p = s.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.16 * fbm3(x * 1.6 + seed, y * 1.6, z * 1.6) + (lush() ? 0.07 * noise3(x * 9 + y * 5, y * 3, z * 9 + seed) : 0);
      p.setXYZ(i, x * k, Math.max(-0.25, y * k), z * k);
      const c = Math.min(1.12, 0.62 + 0.36 * (y * 0.5 + 0.5) + (k - 1) * 1.5);
      col.set([c, c * 0.98, c * 0.9], i * 3);
    }
    s.setAttribute('color', new THREE.BufferAttribute(col, 3));
    s.computeVertexNormals();
    return s;
  });
  g.add(part(geo, 0xe0c068, { map: thatchTex(), vertexColors: true, outline: false }));
  if (lush()) for (let i = 0; i < 46; i++) {
    // Соломинки торчат из копны во все стороны, больше — по верху
    const a = i * 2.4, u = 0.15 + 0.85 * ((i * 0.618) % 1), r = Math.sqrt(1 - u * u);
    g.add(part(G.cone(0.014, 0.34 + (i % 4) * 0.05, 3), [0xe8cc78, 0xd8b85c, 0xf0d88c][i % 3], { pos: [Math.cos(a) * r * 1.02, u * 1.0, Math.sin(a) * r * 1.02], rot: [Math.sin(a) * (1.1 - u * 0.5) + Math.sin(i * 5) * 0.5, 0, -Math.cos(a) * (1.1 - u * 0.5) + Math.cos(i * 3) * 0.5], outline: false }));
  }
  return g;
}
