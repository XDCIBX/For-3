import * as THREE from 'three';
import { Rng } from '@game/shared';
import { shadeHex, wbox } from './architecture';
import { skullProp } from './camps';
import { fine } from './details';
import { lathe, plate, tube, type Pt } from './forge';
import { cabbageGeo, fallenLeaf, pumpkinGeo } from './plants';
import { noise3, sculpt, type Clay } from './sculpt';
import { basketTex, boardTex, clothTex, endGrainTex, furTex, leatherTex, metalTex, nightTex, staveTex, woodTex } from './textures';
import { G, haloGlow, part, toon } from './toon';

/** Утварь таверны: посуда, бутыли, еда, бочки с кранами, окно, дверь, трофеи, спящий кот. Всё — обычные меши под склейку. */

const IRON = 0x3c3c44, BRASS = 0xc99a3c, COPPER = 0xb8663a, PEWTER = 0x9aa0a8;
export const OAK = 0x7a4c28, DARK = 0x54341e, PALE = 0xb07c44;
const put = (g: THREE.Object3D, x: number, y: number, z: number, ry = 0) => {
  g.position.set(x, y, z);
  g.rotation.y = ry;
  return g;
};
const group = (...m: THREE.Object3D[]) => new THREE.Group().add(...m);

/** Восьмиконечная звезда для накладок и эмблем. */
export const STAR8 = (r: number, k: number): Pt[] => Array.from({ length: 16 }, (_, i): Pt => { const q = i % 2 ? k : i % 4 ? r * 0.72 : r, a = (i / 16) * Math.PI * 2; return [Math.sin(a) * q, Math.cos(a) * q]; });

/** Деревянная кружка: клёпки, два обруча, пена шапкой, ручка. */
export function mug(foam = true): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe('mugBody', [[0, 0], [0.118, 0], [0.125, 0.02], [0.115, 0.14], [0.122, 0.27], [0.126, 0.29], [0.108, 0.29], [0.1, 0.25]], 16), 0xa06a38, { map: staveTex(), outline: false }));
  for (const y of [0.05, 0.225]) g.add(part(G.torus(0.121, 0.0095, Math.PI * 2, 5, 18), PEWTER, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], metal: 0.75, rough: 0.4, outline: false }));
  g.add(part(tube('mugEar', [[0.11, 0.23, 0], [0.2, 0.24, 0], [0.225, 0.14, 0], [0.19, 0.05, 0], [0.115, 0.06, 0]], 0.02, 0.018, 7, 14), 0x8a5a2e, { map: woodTex(), outline: false }));
  if (foam) {
    g.add(part(G.sphere(0.11, 14, 8), 0xfff4dc, { pos: [0, 0.285, 0], scale: [1, 0.42, 1], outline: false }));
    if (fine()) for (const [x, z, r] of [[0.05, 0.04, 0.05], [-0.06, 0.02, 0.045], [0.01, -0.06, 0.05], [0.1, -0.03, 0.03]]) g.add(part(G.sphere(r, 9, 6), 0xfffaec, { pos: [x, 0.315, z], scale: [1, 0.7, 1], outline: false }));
  }
  return g;
}

const BOTTLES: Pt[][] = [
  [[0, 0], [0.105, 0], [0.115, 0.02], [0.115, 0.27], [0.1, 0.33], [0.045, 0.4], [0.038, 0.5], [0.05, 0.505], [0.05, 0.53], [0.03, 0.53]],
  [[0, 0], [0.09, 0], [0.15, 0.06], [0.165, 0.14], [0.13, 0.24], [0.06, 0.3], [0.04, 0.38], [0.055, 0.385], [0.055, 0.41], [0.03, 0.41]],
  [[0, 0], [0.085, 0], [0.09, 0.02], [0.105, 0.28], [0.1, 0.31], [0.038, 0.36], [0.034, 0.56], [0.045, 0.565], [0.045, 0.59], [0.028, 0.59]],
  [[0, 0], [0.12, 0], [0.125, 0.015], [0.125, 0.2], [0.115, 0.23], [0.05, 0.26], [0.045, 0.33], [0.06, 0.335], [0.06, 0.36], [0.03, 0.36]],
];
/** Бутыль: четыре формы, стекло с бликом, сургуч или пробка, этикетка. */
export function bottle(kind: number, col: number, seed = 0): THREE.Group {
  const g = new THREE.Group();
  const p = BOTTLES[kind % 4], top = p[p.length - 1][1];
  g.add(part(lathe(`btl${kind % 4}`, p, 16), col, { rough: 0.12, metal: 0.1, outline: false }));
  g.add(part(G.cyl(0.032, 0.03, 0.06, 9), 0xc09a68, { pos: [0, top + 0.015, 0], outline: false }));
  if (seed % 3 === 0) g.add(part(G.cyl(0.052, 0.056, 0.05, 10), 0xa82a24, { pos: [0, top - 0.02, 0], rough: 0.35, outline: false }));
  if (seed % 4 !== 1 && fine()) {
    const r = [0.117, 0.166, 0.099, 0.127][kind % 4], y = [0.15, 0.14, 0.15, 0.11][kind % 4];
    g.add(part(lathe(`lbl${kind % 4}`, [[r, y - 0.055], [r + 0.001, y + 0.055]], 10, -0.75, 1.5), 0xe8d8b0, { map: clothTex(), outline: false }));
    g.add(part(G.box(0.05, 0.022, 0.004), [0x8a2a24, 0x2a4a7a, 0x3a6a34][seed % 3], { pos: [0, y + 0.012, r + 0.003], outline: false }));
  }
  return g;
}

/** Глиняный кувшин с поливой. */
export function jug(col = 0x9a5a34): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe('jug', [[0, 0], [0.11, 0], [0.16, 0.08], [0.17, 0.17], [0.13, 0.27], [0.085, 0.33], [0.1, 0.4], [0.085, 0.4], [0.07, 0.34]], 18), col, { rough: 0.45, outline: false }));
  g.add(part(lathe('jugGlaze', [[0.172, 0.17], [0.134, 0.272], [0.089, 0.333], [0.104, 0.402]], 18), shadeHex(col, 1.45), { rough: 0.2, outline: false }));
  g.add(part(tube('jugEar', [[0.09, 0.36, 0], [0.2, 0.35, 0], [0.215, 0.24, 0], [0.16, 0.15, 0]], 0.022, 0.018, 7, 12), col, { rough: 0.45, outline: false }));
  return g;
}

/** Свеча в медном блюдце: оплывший воск, фитиль, ореол. Огонёк рисует общий FireField (flameAt). */
export function candle(h = 0.22, dish = true): THREE.Group {
  const g = new THREE.Group();
  if (dish) {
    g.add(part(lathe('cdish', [[0, 0], [0.11, 0], [0.14, 0.035], [0.13, 0.04], [0.1, 0.015], [0.055, 0.02], [0.055, 0.06], [0.045, 0.06]], 16), BRASS, { metal: 0.8, rough: 0.35, outline: false }));
    g.add(part(G.torus(0.035, 0.008, Math.PI * 2, 5, 12), BRASS, { pos: [0.165, 0.03, 0], metal: 0.8, outline: false }));
  }
  g.add(part(lathe(`cwax${h}`, [[0, 0], [0.052, 0], [0.047, h * 0.4], [0.05, h * 0.8], [0.056, h - 0.02], [0.05, h], [0.03, h - 0.018], [0, h - 0.022]], 12), 0xfff0cc, { pos: [0, 0.02, 0], rough: 0.4, emissive: 0xffb060, emissiveIntensity: 0.16, outline: false }));
  if (fine()) for (const [a, l] of [[0.4, 0.5], [2.4, 0.32], [4.3, 0.62]]) g.add(part(G.capsule(0.011, h * l), 0xfff4d8, { pos: [Math.cos(a) * 0.052, 0.02 + h * (1 - l / 2) - 0.02, Math.sin(a) * 0.052], rough: 0.4, outline: false }));
  g.add(part(G.cyl(0.004, 0.004, 0.03, 4), 0x2a1a10, { pos: [0, h + 0.015, 0], outline: false }));
  const halo = new THREE.Mesh(G.sphere(0.2, 14, 10), haloGlow(0xff9a38, 0.42));
  halo.position.y = h + 0.09;
  g.add(halo);
  g.userData.wick = h + 0.03;
  return g;
}

/** Тарелка и что на ней: 0 — жареная птица, 1 — хлеб и сыр, 2 — пирог. */
export function dinner(kind: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe('plate', [[0, 0], [0.2, 0], [0.31, 0.035], [0.315, 0.045], [0.2, 0.016], [0, 0.014]], 24), kind === 1 ? 0xb58a58 : 0xdad4c4, { rough: 0.35, map: kind === 1 ? woodTex() : undefined, outline: false }));
  if (kind === 0) {
    const glaze = 0xb8682a;
    g.add(part(sculpt('inn|bird', () => {
      const C: Clay[] = [{ a: [0, 0.11, 0], s: [0.135, 0.105, 0.18] }, { a: [0, 0.14, 0.05], s: [0.11, 0.09, 0.11], k: 0.05 }];
      for (const s of [-1, 1]) C.push({ a: [s * 0.1, 0.1, -0.08], b: [s * 0.14, 0.16, 0.06], r: 0.055, r2: 0.03, k: 0.03 }, { a: [s * 0.12, 0.14, 0.08], b: [s * 0.16, 0.06, 0.1], r: 0.028, r2: 0.02, k: 0.02 });
      return C;
    }, { cell: 0.02, col: glaze, ao: 0.6, reach: 0.05, bump: (x, y, z) => 0.003 * noise3(x * 40, y * 40, z * 40), paint: (c, x, y, z) => c.multiplyScalar(0.82 + 0.3 * noise3(x * 14, y * 14, z * 14) + y) }), 0xffffff, { rough: 0.28, outline: false }));
    for (const s of [-1, 1]) {
      g.add(part(G.capsule(0.013, 0.09), 0xf0e4c8, { pos: [s * 0.085, 0.13, -0.2], rot: [1.1, 0, s * 0.25], outline: false }));
      g.add(part(G.sphere(0.019, 7, 5), 0xf0e4c8, { pos: [s * 0.095, 0.155, -0.25], outline: false }));
    }
    if (fine()) for (let i = 0; i < 9; i++) g.add(part(fallenLeaf(), 0x6a9a3a, { pos: [Math.cos(i * 0.7) * 0.22, 0.03, Math.sin(i * 0.7) * 0.22], rot: [0.3, i, 0.2], scale: 0.9, vertexColors: true, side: THREE.DoubleSide, outline: false }));
    for (const [x, z] of [[0.2, 0.1], [-0.2, 0.08], [0.16, 0.18]]) g.add(part(G.sphere(0.042, 10, 8), 0xd89a4a, { pos: [x, 0.05, z], scale: [1.2, 0.85, 1], outline: false }));
  } else if (kind === 1) {
    g.add(part(sculpt('inn|loaf', () => {
      const C: Clay[] = [{ a: [-0.09, 0.075, 0], b: [0.09, 0.075, 0], r: 0.085, r2: 0.085 }];
      for (const x of [-0.09, 0, 0.09]) C.push({ a: [x - 0.03, 0.165, -0.05], b: [x + 0.03, 0.165, 0.05], r: 0.013, k: 0.012, cut: true, col: 0xeed09a });
      return C;
    }, { cell: 0.014, col: 0xc07c38, ao: 0.4, reach: 0.04, paint: (c, x, y, z) => c.multiplyScalar(0.86 + 0.25 * noise3(x * 18, y * 18, z * 18)) }), 0xffffff, { pos: [-0.08, 0.01, -0.08], rot: [0, 0.4, 0], rough: 0.75, outline: false }));
    const cheese = lathe('cheese', [[0, 0], [0.13, 0], [0.135, 0.01], [0.135, 0.09], [0.13, 0.1], [0, 0.1]], 22, 0.9, Math.PI * 2 - 1.0);
    g.add(part(cheese, 0xe8b440, { pos: [0.1, 0.015, 0.1], rough: 0.5, side: THREE.DoubleSide, outline: false }));
    g.add(part(plate('chCut', [[0, 0], [0.133, 0], [0.133, 0.1], [0, 0.1]], 0.004, 0), 0xf6dc8a, { pos: [0.1, 0.015, 0.1], rot: [0, 0.9 - Math.PI / 2, 0], outline: false }));
    g.add(part(plate('chCut', [[0, 0], [0.133, 0], [0.133, 0.1], [0, 0.1]], 0.004, 0), 0xf6dc8a, { pos: [0.1, 0.015, 0.1], rot: [0, -0.1 - Math.PI / 2, 0], outline: false }));
    // Нож
    g.add(part(plate('knife', [[0, 0], [0.16, 0.005], [0.18, 0.02], [0, 0.03]], 0.006, 0.002), 0xd0d6dc, { pos: [-0.12, 0.03, 0.16], rot: [-Math.PI / 2, 0, 0.3], metal: 0.85, rough: 0.25, outline: false }));
    g.add(part(G.capsule(0.014, 0.08), 0x5a3420, { pos: [-0.18, 0.035, 0.18], rot: [Math.PI / 2, 0, -1.27], outline: false }));
  } else {
    g.add(part(lathe('pie', [[0, 0.02], [0.15, 0.02], [0.19, 0.09], [0.2, 0.1], [0.185, 0.115], [0.16, 0.1], [0.1, 0.13], [0, 0.14]], 24), 0xd0924a, { rough: 0.7, outline: false }));
    for (let i = 0; i < 14; i++) g.add(part(G.sphere(0.024, 7, 5), 0xe0a85c, { pos: [Math.cos(i * 0.449) * 0.185, 0.108, Math.sin(i * 0.449) * 0.185], outline: false }));
    for (const a of [0.3, 1.35, 2.4]) g.add(part(G.capsule(0.008, 0.09), 0x7a2a1a, { pos: [Math.cos(a) * 0.05, 0.136, Math.sin(a) * 0.05], rot: [Math.PI / 2, 0, a], outline: false }));
  }
  return g;
}

/** Круглый стол: столешница из досок в железном ободе, точёная нога, лапы. */
export function roundTable(r = 1.1): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe(`ttop${r}`, [[0, 0.94], [r - 0.05, 0.94], [r, 0.97], [r, 1.04], [r - 0.03, 1.065], [0, 1.068]], 34), OAK, { outline: false }));
  const top = new THREE.CircleGeometry(r - 0.03, fine() ? 40 : 18).rotateX(-Math.PI / 2);
  const uv = top.attributes.uv, p = top.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * 0.62, p.getZ(i) * 0.62);
  g.add(part(top, PALE, { pos: [0, 1.07, 0], map: boardTex(), rough: 0.55, outline: false }));
  g.add(part(G.torus(r, 0.022, Math.PI * 2, 6, 40), IRON, { pos: [0, 1.0, 0], rot: [Math.PI / 2, 0, 0], metal: 0.6, rough: 0.5, outline: false }));
  g.add(part(lathe('tleg', [[0.0, 0.05], [0.22, 0.06], [0.24, 0.12], [0.13, 0.2], [0.1, 0.3], [0.15, 0.42], [0.16, 0.5], [0.1, 0.6], [0.09, 0.72], [0.16, 0.86], [0.3, 0.94]], 18), DARK, { map: woodTex(), outline: false }));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    g.add(part(tube('tfoot', [[0.08, 0.2, 0], [0.3, 0.15, 0], [0.52, 0.06, 0], [0.62, 0.05, 0]], 0.075, 0.055, 8, 12), DARK, { rot: [0, -a, 0], map: woodTex(), outline: false }));
  }
  return g;
}

/** Табурет на трёх ногах враскоряку. */
export function stool(seed = 0): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe('stoolTop', [[0, 0.55], [0.3, 0.55], [0.34, 0.575], [0.34, 0.62], [0.31, 0.64], [0, 0.628]], 22), 0x8a5a30, { outline: false }));
  g.add(part(G.cyl(0.318, 0.318, 0.012, 22), PALE, { pos: [0, 0.634, 0], map: endGrainTex(), outline: false }));
  for (let i = 0; i < 3; i++) {
    const a = seed + (i / 3) * Math.PI * 2;
    g.add(part(tube('stoolLeg', [[0.16, 0.56, 0], [0.22, 0.28, 0], [0.29, 0, 0]], 0.036, 0.028, 7, 6), DARK, { rot: [0, a, 0], map: woodTex(), outline: false }));
  }
  g.add(part(G.torus(0.225, 0.014, Math.PI * 2, 5, 18), DARK, { pos: [0, 0.24, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  return g;
}

/** Бочонок на боку с краном: клёпки, обручи, донце. Ось — вдоль z, кран спереди. */
export function keg(r = 0.5, len = 1.0): THREE.Group {
  const g = new THREE.Group();
  const b = new THREE.Group();
  b.add(part(lathe(`keg${r}|${len}`, [[r * 0.8, -len / 2], [r * 0.86, -len / 2], [r * 0.97, -len * 0.25], [r, 0], [r * 0.97, len * 0.25], [r * 0.86, len / 2], [r * 0.8, len / 2]], 26), 0x9a6634, { map: staveTex(), outline: false }));
  for (const [y, k] of [[-0.44, 0.885], [-0.24, 0.98], [0.24, 0.98], [0.44, 0.885]]) b.add(part(lathe(`khoop${r}|${k}`, [[r * k, -0.032], [r * k + 0.016, -0.03], [r * k + 0.018, 0.03], [r * k, 0.032]], 28), IRON, { pos: [0, y * len, 0], metal: 0.65, rough: 0.5, map: metalTex(), outline: false }));
  b.rotation.x = Math.PI / 2;
  g.add(b);
  g.add(part(G.cyl(r * 0.82, r * 0.82, 0.03, 24), PALE, { pos: [0, 0, len / 2 - 0.05], rot: [Math.PI / 2, 0, 0], map: boardTex(), outline: false }));
  // Кран
  g.add(part(G.cyl(0.03, 0.036, 0.16, 10), BRASS, { pos: [0, -r * 0.45, len / 2 + 0.03], rot: [Math.PI / 2, 0, 0], metal: 0.8, rough: 0.3, outline: false }));
  g.add(part(G.cyl(0.022, 0.026, 0.08, 9), BRASS, { pos: [0, -r * 0.45 - 0.04, len / 2 + 0.09], metal: 0.8, rough: 0.3, outline: false }));
  g.add(part(G.box(0.11, 0.022, 0.022), BRASS, { pos: [0, -r * 0.45 + 0.07, len / 2 + 0.05], metal: 0.8, rough: 0.3, outline: false }));
  g.add(part(G.cyl(0.01, 0.01, 0.06, 6), BRASS, { pos: [0, -r * 0.45 + 0.04, len / 2 + 0.05], metal: 0.8, outline: false }));
  return g;
}

/** Окно в свинцовом переплёте: за стеклом ночь, занавески на карнизе, горшок на подоконнике. */
export function leadedWindow(w = 2.1, h = 1.9): THREE.Group {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: nightTex() }));
  glass.position.z = 0.03;
  g.add(glass);
  const wood = woodTex();
  const F = 0x5e3a20;
  for (const s of [-1, 1]) g.add(part(wbox(0.16, h + 0.3, 0.24, 0.9), F, { pos: [s * (w / 2 + 0.07), 0, 0.08], map: wood, outline: false }));
  g.add(part(wbox(w + 0.5, 0.18, 0.28, 0.9), F, { pos: [0, h / 2 + 0.09, 0.08], map: wood, outline: false }));
  g.add(part(wbox(w + 0.6, 0.12, 0.46, 0.9), F, { pos: [0, -h / 2 - 0.06, 0.16], map: wood, outline: false }));
  g.add(part(wbox(0.09, h, 0.12, 0.9), F, { pos: [0, 0, 0.08], map: wood, outline: false }));
  g.add(part(wbox(w, 0.08, 0.12, 0.9), F, { pos: [0, h * 0.12, 0.08], map: wood, outline: false }));
  // Свинцовый ромбический переплёт
  if (fine()) {
    const L = [-1, 1].flatMap((s) => [-3, -2, -1, 0, 1, 2, 3].map((i) => [s, i] as const));
    for (const [s, i] of L) {
      // Линия x·s + y = i·step, обрезанная рамой
      const step = 0.44, c = i * step;
      const pts: [number, number][] = [];
      for (const x of [-w / 2, w / 2]) { const y = c - s * x; if (Math.abs(y) <= h / 2) pts.push([x, y]); }
      for (const y of [-h / 2, h / 2]) { const x = (c - y) * s; if (Math.abs(x) < w / 2) pts.push([x, y]); }
      if (pts.length < 2) continue;
      const [a, b] = pts, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      g.add(part(G.box(1, 0.016, 0.02), 0x4a4e58, { pos: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.045], rot: [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])], scale: [len, 1, 1], metal: 0.6, outline: false }));
    }
  }
  // Занавески: складки волной, подхвачены шнуром
  const rod = part(G.cyl(0.03, 0.03, w + 1.3, 10), BRASS, { pos: [0, h / 2 + 0.36, 0.28], rot: [0, 0, Math.PI / 2], metal: 0.75, rough: 0.35, outline: false });
  g.add(rod);
  for (const s of [-1, 1]) {
    g.add(part(G.sphere(0.065, 12, 8), BRASS, { pos: [s * (w / 2 + 0.68), h / 2 + 0.36, 0.28], metal: 0.75, rough: 0.35, outline: false }));
    g.add(part(drape(s), 0x9a2f2a, { pos: [s * (w / 2 + 0.3), h / 2 + 0.36, 0.28], map: clothTex(), side: THREE.DoubleSide, outline: false }));
    g.add(part(G.torus(0.2, 0.024, Math.PI * 2, 6, 18), 0xd8ac4c, { pos: [s * (w / 2 + 0.42), -h * 0.12, 0.28], rot: [Math.PI / 2, 0, 0], scale: [0.82, 0.55, 1], outline: false }));
  }
  // Горшок с геранью
  const pot = group(part(lathe('fpot', [[0, 0], [0.1, 0], [0.14, 0.18], [0.16, 0.18], [0.16, 0.22], [0.13, 0.22], [0.12, 0.19]], 16), 0xb0623a, { outline: false }));
  const rr = new Rng(5);
  for (let i = 0; i < (fine() ? 34 : 8); i++) {
    const a = rr.range(0, 6.28), d = rr.range(0.02, 0.17), y = 0.24 + rr.range(0, 0.2);
    pot.add(part(fallenLeaf(), i % 3 ? 0x4f8a3a : 0x6aa848, { pos: [Math.cos(a) * d, y, Math.sin(a) * d], rot: [rr.range(-0.6, 0.6), a, rr.range(-0.6, 0.3)], scale: 1.2, side: THREE.DoubleSide, vertexColors: true, outline: false }));
  }
  for (let i = 0; i < 9; i++) pot.add(part(G.sphere(0.032, 7, 5), i % 2 ? 0xe84a5a : 0xff7a80, { pos: [rr.range(-0.13, 0.13), rr.range(0.42, 0.52), rr.range(-0.1, 0.12)], outline: false }));
  g.add(put(pot, 0.55, -h / 2, 0.24));
  return g;
}

/** Полотнище занавески: верх собран на карнизе, к середине перехвачено, внизу расходится. */
function drape(s: number): THREE.BufferGeometry {
  const nx = fine() ? 34 : 8, ny = fine() ? 20 : 5, H = 2.45;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= ny; j++) {
    const t = j / ny;
    const pinch = Math.exp(-(((t - 0.52) / 0.2) ** 2));
    const w = 0.78 * (1 - 0.62 * pinch) * (t > 0.52 ? 0.86 : 1);
    for (let i = 0; i <= nx; i++) {
      const u = i / nx - 0.5;
      const fold = Math.sin(u * 30 + t * 1.5) * (0.06 - 0.025 * pinch) + Math.sin(u * 13 + 1) * 0.02;
      pos.push(u * w + s * 0.12 * pinch, -t * H, fold + 0.02);
      uv.push(u * 2, t * 4);
    }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + nx + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Дверь: толстые доски, кованые петли-стрелы, кольцо, глазок с тёплым светом, порог. Наружу — +z. */
export function innDoor(): THREE.Group {
  const g = new THREE.Group();
  const W = 1.5, H = 2.9;
  for (let i = 0; i < 5; i++) g.add(part(wbox(W / 5 - 0.012, H - (i % 2) * 0.01, 0.1, 0.7), i % 2 ? 0x6e4424 : 0x7c4e2a, { pos: [-W / 2 + (i + 0.5) * (W / 5), H / 2, 0.02 + (i % 3) * 0.006], map: woodTex(), outline: false }));
  for (const s of [-1, 1]) g.add(part(wbox(0.2, H + 0.25, 0.26, 0.9), DARK, { pos: [s * (W / 2 + 0.1), H / 2 + 0.1, 0.05], map: woodTex(), outline: false }));
  g.add(part(wbox(W + 0.7, 0.24, 0.3, 0.9), DARK, { pos: [0, H + 0.14, 0.06], map: woodTex(), outline: false }));
  g.add(part(wbox(W + 0.5, 0.1, 0.5, 0.9), 0x8a8278, { pos: [0, 0.05, 0.12], outline: false }));
  for (const y of [0.55, 2.3]) {
    g.add(part(plate('hinge', [[0, 0.055], [0.85, 0.035], [0.95, 0.1], [1.16, 0], [0.95, -0.1], [0.85, -0.035], [0, -0.055]], 0.025, 0.006), IRON, { pos: [-W / 2 + 0.02, y, 0.1], metal: 0.65, rough: 0.5, outline: false }));
    for (let i = 0; i < 4; i++) g.add(part(G.sphere(0.022, 7, 5), 0x5c5c66, { pos: [-W / 2 + 0.12 + i * 0.24, y, 0.118], metal: 0.7, outline: false }));
  }
  g.add(part(G.torus(0.085, 0.017, Math.PI * 2, 6, 18), IRON, { pos: [W / 2 - 0.2, 1.35, 0.13], metal: 0.7, outline: false }));
  g.add(part(G.cyl(0.05, 0.05, 0.03, 12), IRON, { pos: [W / 2 - 0.2, 1.44, 0.1], rot: [Math.PI / 2, 0, 0], metal: 0.7, outline: false }));
  g.add(new THREE.Mesh(G.cyl(0.13, 0.13, 0.02, 16), toon(0xffc870, { emissive: 0xff9a38, emissiveIntensity: 0.7 })).rotateX(Math.PI / 2).translateY(0.09).translateZ(-1.95));
  g.add(part(G.torus(0.14, 0.022, Math.PI * 2, 6, 20), IRON, { pos: [0, 1.95, 0.1], metal: 0.7, outline: false }));
  for (const r of [0, Math.PI / 2]) g.add(part(G.box(0.27, 0.018, 0.018), IRON, { pos: [0, 1.95, 0.115], rot: [0, 0, r], metal: 0.7, outline: false }));
  return g;
}

/** Трофей: рогатый череп на резном щите, под ним — скрещённые топоры. */
export function trophy(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(plate('tshield', [[-0.42, 0.45], [0, 0.55], [0.42, 0.45], [0.46, 0.05], [0.3, -0.38], [0, -0.62], [-0.3, -0.38], [-0.46, 0.05]], 0.09, 0.03), 0x6a3f22, { map: woodTex(), outline: false }));
  g.add(part(plate('tshield2', [[-0.33, 0.35], [0, 0.43], [0.33, 0.35], [0.36, 0.04], [0.23, -0.3], [0, -0.49], [-0.23, -0.3], [-0.36, 0.04]], 0.05, 0.015), 0x8a2f28, { pos: [0, 0, 0.045], map: leatherTex(), outline: false }));
  for (const s of [-1, 1]) {
    const ax = new THREE.Group();
    ax.add(part(tube('tAxe', [[0, -0.75, 0], [0.012, 0, 0], [0, 0.72, 0]], 0.024, 0.02, 7, 8), 0x8a5c32, { map: woodTex(), outline: false }));
    ax.add(part(plate('tAxeH', [[0, 0.1], [0.12, 0.13], [0.3, 0.24], [0.34, 0], [0.28, -0.2], [0.12, -0.08], [0, -0.08], [-0.07, 0]], 0.045, 0.016), 0xb8c0c8, { pos: [0, 0.6, 0], metal: 0.85, rough: 0.3, map: metalTex(), scale: [s, 1, 1], outline: false }));
    ax.rotation.z = -s * 0.85;
    ax.position.z = 0.02 + (s > 0 ? 0.03 : 0);
    g.add(ax);
  }
  const sk = skullProp('ram', 1.75);
  sk.rotation.x = 0.5;
  sk.position.set(0, 0.06, 0.24);
  g.add(sk);
  return g;
}

/** Лютня на стене. */
export function lute(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.sphere(0.26, 20, 14), 0xa8642e, { scale: [0.95, 1.25, 0.5], map: staveTex(), rough: 0.4, outline: false }));
  g.add(part(plate('luteTop', Array.from({ length: 22 }, (_, i): Pt => { const a = (i / 22) * Math.PI * 2; return [Math.cos(a) * 0.235, Math.sin(a) * 0.31]; }), 0.02, 0.006), 0xe0b878, { pos: [0, 0, 0.055], map: woodTex(), rough: 0.45, outline: false }));
  g.add(part(G.cyl(0.07, 0.07, 0.012, 20), 0x3a2012, { pos: [0, 0.08, 0.068], rot: [Math.PI / 2, 0, 0], outline: false }));
  g.add(part(G.torus(0.082, 0.009, Math.PI * 2, 5, 22), 0x7a3a1e, { pos: [0, 0.08, 0.07], outline: false }));
  g.add(part(wbox(0.07, 0.62, 0.045, 0.6), 0x5a3018, { pos: [0, 0.58, 0.05], map: woodTex(), outline: false }));
  g.add(part(wbox(0.1, 0.24, 0.035, 0.6), 0x5a3018, { pos: [0, 0.95, -0.02], rot: [-0.6, 0, 0], map: woodTex(), outline: false }));
  g.add(part(G.box(0.15, 0.025, 0.03), 0x4a2814, { pos: [0, -0.16, 0.075], outline: false }));
  for (let i = 0; i < 4; i++) {
    g.add(part(G.cyl(0.003, 0.003, 1.02, 3), 0xf0e8d0, { pos: [-0.024 + i * 0.016, 0.36, 0.082], outline: false }));
    g.add(part(G.capsule(0.01, 0.04), 0xe8dcc0, { pos: [(i % 2 ? 1 : -1) * 0.07, 0.9 + (i >> 1) * 0.08, 0.0], rot: [0, 0, Math.PI / 2], outline: false }));
  }
  return g;
}

/** Доска объявлений: листки на гвоздях, печать, рисунок дракона угольком. */
export function noticeBoard(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(wbox(1.9, 1.25, 0.06, 1), 0x8a5e34, { map: boardTex(), outline: false }));
  for (const s of [-1, 1]) {
    g.add(part(wbox(0.1, 1.42, 0.1, 0.8), DARK, { pos: [s * 0.97, 0, 0.02], map: woodTex(), outline: false }));
    g.add(part(wbox(2.04, 0.1, 0.1, 0.8), DARK, { pos: [0, s * 0.66, 0.02], map: woodTex(), outline: false }));
  }
  const L: [number, number, number, number, number, number][] = [[-0.6, 0.2, 0.42, 0.56, 0.06, 0xf0e0b8], [-0.08, 0.26, 0.38, 0.46, -0.05, 0xe6d2a0], [0.5, 0.18, 0.5, 0.62, 0.03, 0xf4e8c8], [-0.32, -0.34, 0.4, 0.34, -0.08, 0xeadaae], [0.18, -0.36, 0.3, 0.38, 0.1, 0xf0e2bc], [0.66, -0.4, 0.34, 0.26, -0.04, 0xe0cc98]];
  L.forEach(([x, y, w, h, r, c], i) => {
    const s = new THREE.Group();
    s.add(part(plate(`sheet${i}`, [[-w / 2, h / 2], [w / 2, h / 2 - 0.01], [w / 2 - 0.01, -h / 2 + 0.05], [w / 2 - 0.07, -h / 2], [-w / 2 + 0.01, -h / 2 + 0.01]], 0.008, 0), c, { map: clothTex(), outline: false }));
    for (let k = 0; k < Math.floor(h / 0.085) - 2; k++) s.add(part(G.box(1, 0.013, 0.003), 0x5a4630, { pos: [k % 3 === 2 ? -w * 0.1 : 0, h / 2 - 0.13 - k * 0.075, 0.007], scale: [w * (k % 3 === 2 ? 0.52 : 0.72), 1, 1], outline: false }));
    if (i % 3 === 2) s.add(part(G.cyl(0.036, 0.036, 0.014, 12), 0xb02a24, { pos: [w * 0.26, -h * 0.34, 0.01], rot: [Math.PI / 2, 0, 0], rough: 0.35, outline: false }));
    s.add(part(G.sphere(0.018, 7, 5), 0x6a6e78, { pos: [0, h / 2 - 0.045, 0.014], metal: 0.7, outline: false }));
    s.position.set(x, y, 0.036 + i * 0.003);
    s.rotation.z = r;
    g.add(s);
  });
  return g;
}

/** Плащ на крючке: складки от петли вниз. */
export function hangingCloak(col: number, len = 1.25): THREE.Group {
  const g = new THREE.Group();
  const nx = fine() ? 26 : 8, ny = 12, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const t = j / ny, u = i / nx - 0.5;
    const w = 0.12 + 0.62 * Math.pow(t, 0.55);
    pos.push(u * w, -t * len - 0.03 * Math.cos(u * 6), 0.1 + 0.1 * t * Math.cos(u * Math.PI) + Math.sin(u * 24 + t) * 0.05 * t);
    uv.push(u * 2, t * 3);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + nx + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const c = new THREE.BufferGeometry();
  c.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  c.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  c.setIndex(idx);
  c.computeVertexNormals();
  g.add(part(c, col, { map: clothTex(), side: THREE.DoubleSide, outline: false }));
  g.add(part(tube('peg', [[0, 0.0, 0], [0, 0.02, 0.1], [0, 0.08, 0.15]], 0.022, 0.018, 7, 8), IRON, { metal: 0.6, outline: false }));
  return g;
}

/** Припасы под балкой: 0 — окорок, 1 — коса чеснока, 2 — пучок трав, 3 — колбасы. */
export function hanging(kind: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.cyl(0.01, 0.01, 0.3, 5), 0xc8b088, { pos: [0, -0.15, 0], outline: false }));
  if (kind === 0) {
    g.add(part(sculpt('inn|ham', () => [
      { a: [0, -0.42, 0], b: [0, -0.62, 0.02], r: 0.075, r2: 0.15 },
      { a: [0, -0.74, 0.02], s: [0.175, 0.2, 0.15], k: 0.08 },
      { a: [0, -0.3, 0], b: [0, -0.4, 0], r: 0.032, r2: 0.04, k: 0.03, col: 0xf0e4c8 },
    ] as Clay[], { cell: 0.026, col: 0xa8503a, ao: 0.4, paint: (c, x, y, z) => c.lerp(new THREE.Color(0xe8c49a), Math.max(0, noise3(x * 6, y * 5, z * 6 + 3)) * 0.5) }), 0xffffff, { rough: 0.4, outline: false }));
    for (const y of [-0.55, -0.7, -0.84]) g.add(part(G.torus(0.17, 0.008, Math.PI * 2, 4, 20), 0xe8dcc0, { pos: [0, y, 0.02], rot: [Math.PI / 2, 0, 0], scale: y < -0.6 ? 1.04 : 0.78, outline: false }));
  } else if (kind === 1) {
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4;
      g.add(part(lathe('garlic', [[0, -0.055], [0.045, -0.045], [0.062, 0], [0.04, 0.04], [0.012, 0.07], [0.008, 0.11]], 10), i % 4 ? 0xf0e6d4 : 0xdcc0c4, { pos: [Math.cos(a) * 0.06, -0.3 - i * 0.055, Math.sin(a) * 0.06], rot: [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7], outline: false }));
    }
  } else if (kind === 2) {
    const rr = new Rng(9);
    for (let i = 0; i < (fine() ? 46 : 12); i++) {
      const a = rr.range(0, 6.28), t = rr.next(), r = 0.03 + 0.13 * t;
      g.add(part(fallenLeaf(), [0x5a7e3e, 0x7a9450, 0x8a8a48][i % 3], { pos: [Math.cos(a) * r, -0.32 - t * 0.4, Math.sin(a) * r], rot: [rr.range(-0.4, 0.4), -a, -1.2 + rr.range(-0.4, 0.4)], scale: 1.5, vertexColors: true, side: THREE.DoubleSide, outline: false }));
    }
    g.add(part(G.torus(0.045, 0.014, Math.PI * 2, 5, 12), 0xc8b088, { pos: [0, -0.33, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  } else {
    for (let i = 0; i < 4; i++) g.add(part(tube(`saus${i}`, [[-0.13 + i * 0.09, -0.27, 0], [-0.17 + i * 0.11, -0.45, 0.03], [-0.14 + i * 0.1, -0.6 - (i % 2) * 0.05, 0]], 0.036, 0.034, 8, 12), i % 2 ? 0x9a3f2c : 0x8a3226, { rough: 0.35, outline: false }));
  }
  return g;
}

/** Медная сковорода или котелок на крюке. */
export function pan(kind: number): THREE.Group {
  const g = new THREE.Group();
  if (kind) {
    g.add(part(lathe('panB', [[0, -0.02], [0.16, -0.02], [0.2, 0.05], [0.215, 0.05], [0.17, -0.035], [0, -0.035]], 22), COPPER, { pos: [0, -0.52, 0], rot: [Math.PI / 2, 0, 0], metal: 0.85, rough: 0.28, outline: false }));
    g.add(part(wbox(0.035, 0.34, 0.014, 0.5), IRON, { pos: [0, -0.18, 0], metal: 0.6, outline: false }));
  } else {
    g.add(part(lathe('potB', [[0, -0.6], [0.12, -0.59], [0.165, -0.5], [0.16, -0.4], [0.175, -0.38], [0.15, -0.38], [0.14, -0.48]], 20), COPPER, { metal: 0.85, rough: 0.28, outline: false }));
    g.add(part(G.torus(0.16, 0.012, Math.PI, 5, 18), IRON, { pos: [0, -0.39, 0], scale: [1, 2.1, 1], metal: 0.6, outline: false }));
  }
  return g;
}

/** Рыжий кот спит клубком: полоски, белая грудка, хвост вокруг лап. */
export function sleepingCat(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(sculpt('inn|cat', () => {
    const C: Clay[] = [
      { a: [-0.12, 0.13, -0.05], s: [0.2, 0.14, 0.17] },
      { a: [0.08, 0.14, -0.08], s: [0.18, 0.135, 0.15], k: 0.09 },
      { a: [0.2, 0.12, 0.05], s: [0.12, 0.1, 0.11], k: 0.07 },
      // Голова лежит на лапах
      { a: [0.13, 0.15, 0.18], s: [0.118, 0.098, 0.1], k: 0.03 },
      { a: [0.13, 0.115, 0.265], s: [0.055, 0.042, 0.045], k: 0.03, col: 0xfffaf2 },
      { a: [0.0, 0.045, 0.2], b: [0.24, 0.045, 0.27], r: 0.042, r2: 0.045, k: 0.025, col: 0xfffaf2 },
      { a: [-0.26, 0.1, 0.06], s: [0.1, 0.09, 0.12], k: 0.05 },
      // Хвост
      { a: [-0.32, 0.06, 0.02], b: [-0.25, 0.05, 0.2], r: 0.042, r2: 0.04, k: 0.04 },
      { a: [-0.25, 0.05, 0.2], b: [-0.08, 0.045, 0.29], r: 0.04, r2: 0.034, k: 0.03 },
      { a: [-0.08, 0.045, 0.29], b: [0.02, 0.045, 0.3], r: 0.034, r2: 0.022, k: 0.03, col: 0xfffaf2 },
    ];
    for (const s of [-1, 1]) C.push({ a: [0.13 + s * 0.062, 0.215, 0.155], b: [0.13 + s * 0.088, 0.285, 0.145], r: 0.04, r2: 0.008, k: 0.016 });
    return C;
  }, { cell: 0.019, col: 0xe08a3c, uv: 3.5, ao: 0.6, reach: 0.08, bump: (x, y, z) => 0.004 * noise3(x * 26, y * 26, z * 26), paint: (c, x, y, z) => {
    if (c.g > 0.7) return;
    const st = Math.sin(x * 34 + noise3(x * 5, y * 5, z * 5) * 2.2 + z * 9);
    if (st > 0.35 && y > 0.07) c.multiplyScalar(0.66);
  } }), 0xffffff, { map: furTex(), rough: 0.9, outline: false }));
  for (const s of [-1, 1]) g.add(part(tube(`catEye${s}`, [[0.13 + s * 0.028, 0.168, 0.272], [0.13 + s * 0.05, 0.16, 0.268], [0.13 + s * 0.072, 0.168, 0.25]], 0.006, 0.005, 5, 8), 0x3a2010, { outline: false }));
  g.add(part(G.sphere(0.013, 7, 5), 0xd8707a, { pos: [0.13, 0.135, 0.308], outline: false }));
  return g;
}

/** Мешочек и рассыпанные монеты. */
export function purse(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe('purse', [[0, 0], [0.09, 0.005], [0.12, 0.06], [0.1, 0.13], [0.045, 0.18], [0.07, 0.23], [0.05, 0.22]], 16), 0x7a4a2a, { map: leatherTex(), outline: false }));
  g.add(part(G.torus(0.048, 0.01, Math.PI * 2, 5, 14), 0xd8b050, { pos: [0, 0.18, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  const rr = new Rng(3);
  for (let i = 0; i < 11; i++) g.add(part(G.cyl(0.036, 0.036, 0.009, 14), 0xffc840, { pos: [0.14 + rr.range(-0.02, 0.2), 0.006 + (i > 7 ? 0.01 : 0), rr.range(-0.12, 0.12)], rot: [i % 4 === 3 ? 0.25 : 0, 0, 0], metal: 0.85, rough: 0.25, outline: false }));
  return g;
}

/** Люстра из тележного колеса на цепях; свечи ставит сцена. */
export function wheelLamp(r = 1.1): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.torus(r, 0.075, Math.PI * 2, 8, 44), 0x5c3a20, { rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.85], map: woodTex(), outline: false }));
  g.add(part(G.torus(r + 0.07, 0.022, Math.PI * 2, 5, 44), IRON, { rot: [Math.PI / 2, 0, 0], scale: [1, 1, 2.6], metal: 0.65, rough: 0.5, outline: false }));
  g.add(part(lathe('hub', [[0, -0.12], [0.1, -0.11], [0.17, -0.05], [0.17, 0.06], [0.1, 0.12], [0, 0.13]], 16), DARK, { map: woodTex(), outline: false }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.add(part(lathe('spoke', [[0.034, 0.12], [0.05, 0.4], [0.036, 0.75], [0.044, 1.06]], 9), OAK, { rot: [0, -a, -Math.PI / 2], map: woodTex(), outline: false }));
  }
  // Цепи: звенья поочерёдно развёрнуты
  const N = fine() ? 15 : 6;
  for (let c = 0; c < 3; c++) {
    const a = (c / 3) * Math.PI * 2 + 0.5;
    const from = new THREE.Vector3(Math.cos(a) * r, 0.05, Math.sin(a) * r), to = new THREE.Vector3(0, 1.75, 0);
    const dir = to.clone().sub(from), len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    for (let i = 0; i < N; i++) {
      const m = part(G.torus(0.042, 0.011, Math.PI * 2, 5, 12), IRON, { metal: 0.65, rough: 0.5, outline: false });
      m.position.copy(from).addScaledVector(dir, ((i + 0.5) / N) * len);
      m.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i % 2) * Math.PI / 2));
      m.scale.set(0.8, len / N / 0.075, 0.8);
      g.add(m);
    }
  }
  return g;
}

export { put };

/** Плетёная корзина: пузатый бок, жгут по краю. */
function basket(r: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe(`basket${r}`, [[0, 0], [r * 0.72, 0], [r * 0.86, r * 0.32], [r, r * 0.78], [r * 0.9, r * 0.78], [r * 0.7, r * 0.3], [0, r * 0.26]], fine() ? 16 : 8), 0xc49a58, { map: basketTex(), outline: false }));
  g.add(part(G.torus(r * 0.95, r * 0.085, Math.PI * 2, 5, fine() ? 18 : 10), 0xa87c40, { pos: [0, r * 0.78, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  return g;
}

/** Каравай: приплюснутая корка с надрезами. */
function loaf(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.sphere(0.1, 14, 10), 0xc07a34, { scale: [1.45, 0.72, 0.95], pos: [0, 0.06, 0], outline: false }));
  if (fine()) for (const x of [-0.07, 0, 0.07]) g.add(part(G.capsule(0.009, 0.09), 0xeccb8c, { pos: [x, 0.13 - Math.abs(x) * 0.22, 0], rot: [Math.PI / 2, 0, 0.35], outline: false }));
  return g;
}

/**
 * Рыночная лавка: столбы с укосинами, провисший полосатый навес с фестонами, дощатый прилавок, товар в корзинах.
 * kind 0 — овощи и яблоки, 1 — хлеб, сыр и кувшины. Лицом к +z, высота навеса — как у прежней (2,3).
 */
export function marketStall(col: number, kind: 0 | 1): THREE.Group {
  const g = new THREE.Group();
  const rich = fine(), wood = woodTex();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(part(G.box(0.08, sz > 0 ? 1.9 : 2.0, 0.08), 0x5a3c22, { pos: [sx * 0.76, sz > 0 ? 0.95 : 1, sz * 0.5], map: wood, outline: false }));
    if (rich) g.add(part(G.box(0.05, 0.42, 0.05), 0x6a4a2c, { pos: [sx * 0.63, 1.72, sz * 0.5], rot: [0, 0, sx * -0.75], map: wood, outline: false }));
  }
  for (const sz of [-1, 1]) g.add(part(G.box(0.07, 1.7, 0.07), 0x6a4a2c, { pos: [0, sz > 0 ? 1.88 : 1.98, sz * 0.5], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  g.add(part(G.box(0.08, 1.8, 0.08), 0x5a3c22, { pos: [0, 2.27, 0], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  for (const sx of [-1, 1]) g.add(part(G.box(0.07, 0.42, 0.07), 0x5a3c22, { pos: [sx * 0.76, 2.09, 0], map: wood, outline: false }));
  // Навес: полосы ткани провисают между жердями, край — фестонами
  const N = 8, rows = rich ? 7 : 3, sub = rich ? 5 : 1;
  const pos: number[] = [], uv: number[] = [], cl: number[] = [], idx: number[] = [];
  const A = new THREE.Color(col), B = new THREE.Color(0xf2e8d2), q = new THREE.Color();
  for (const s of [-1, 1]) for (let k = 0; k < N; k++) for (let j = 0; j <= rows + 1; j++) for (let i = 0; i <= sub; i++) {
    const u = i / sub, x = -0.95 + ((k + u) / N) * 1.9, sag = 1 - (2 * u - 1) ** 2;
    const skirt = j > rows, t = Math.min(1, j / rows);
    const z = s * (0.02 + 0.72 * t + (skirt ? 0.015 : 0));
    const y = 2.33 - 0.45 * t - 0.05 * Math.sin(t * Math.PI) - 0.012 * sag * t - (skirt ? 0.09 + 0.06 * sag : 0);
    pos.push(x, y, z);
    uv.push(x * 1.6, t * 1.4 + (skirt ? 0.2 : 0));
    q.copy(k % 2 ? B : A).multiplyScalar((0.9 + 0.1 * t) * (skirt ? 0.92 : 1));
    cl.push(q.r, q.g, q.b);
    if (j <= rows && i < sub) {
      const a = pos.length / 3 - 1, b = a + sub + 1;
      if (s > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
      else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const aw = new THREE.BufferGeometry();
  aw.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  aw.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  aw.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  aw.setIndex(idx);
  aw.computeVertexNormals();
  g.add(part(aw, 0xffffff, { map: clothTex(), vertexColors: true, side: THREE.DoubleSide, outline: false }));
  // Прилавок: столешница, доски спереди, скатерть-дорожка
  for (let i = 0; i < 4; i++) g.add(part(G.box(0.185, 1.66, 0.06), i % 2 ? 0xa87844 : 0xb48450, { pos: [0, 0.81, -0.23 + i * 0.19], rot: [Math.PI / 2, 0, Math.PI / 2], map: wood, outline: false }));
  for (let i = 0; i < 8; i++) g.add(part(G.box(0.182, 0.76, 0.04), [0x7a5230, 0x6c482a, 0x845a36][i % 3], { pos: [-0.65 + i * 0.186, 0.4, 0.38], map: wood, outline: false }));
  for (const s of [-1, 1]) g.add(part(G.box(0.05, 0.76, 0.66), 0x6c482a, { pos: [s * 0.74, 0.4, 0.06], map: wood, outline: false }));
  const put3 = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o; };
  const fruit = (cx: number, cz: number, c: number, r: number) => {
    put3(basket(0.19), cx, 0.84, cz);
    const n = rich ? 8 : 3;
    for (let k = 0; k < n; k++) {
      const top = k >= 6 || (!rich && k === 2), a = (k / (rich ? 6 : 2)) * Math.PI * 2, d = top ? 0.045 : 0.1;
      const tone = shadeHex(c, 0.85 + ((k * 37) % 10) * 0.03);
      g.add(part(G.sphere(r, 9, 7), tone, { pos: [cx + Math.cos(a) * d, (top ? 1.06 : 1.0), cz + Math.sin(a) * d], scale: [1, 0.92, 1], rough: 0.45, outline: false }));
      if (rich) g.add(part(G.cyl(0.005, 0.005, 0.03, 4), 0x5a3a20, { pos: [cx + Math.cos(a) * d, (top ? 1.06 : 1.0) + r * 0.98, cz + Math.sin(a) * d], outline: false }));
    }
  };
  if (kind === 0) {
    fruit(-0.54, 0.12, 0xc8362a, 0.058);
    fruit(-0.08, 0.14, 0xe89a34, 0.056);
    for (const [x, z, s] of [[0.36, 0.2, 0.62], [0.6, 0.06, 0.7], [0.36, -0.08, 0.6]]) g.add(part(cabbageGeo(1), 0xffffff, { pos: [x, 0.82, z], scale: s, rot: [0, x * 9, 0], vertexColors: true, outline: false }));
    g.add(part(pumpkinGeo(), 0xffffff, { pos: [-0.95, 0.0, 0.5], scale: 1.1, vertexColors: true, outline: false }));
    if (rich) put3(hanging(1), 0.6, 1.9, -0.42).scale.setScalar(0.62);
  } else {
    put3(basket(0.21), -0.5, 0.84, 0.1);
    for (const [x, y, z, r] of [[-0.55, 0.96, 0.13, 0.4], [-0.44, 0.98, 0.04, 1.3], [-0.5, 1.07, 0.1, 0.8]]) put3(loaf(), x, y, z, r);
    // Головка сыра с вырезанным куском
    g.add(part(plate('cheese', Array.from({ length: 15 }, (_, i): [number, number] => { const a = 0.5 + (i / 13) * 5.5; return i === 14 ? [0, 0] : [Math.cos(a) * 0.17, Math.sin(a) * 0.17]; }), 0.13, 0.012), 0xf0bc48, { pos: [0.02, 0.91, 0.12], rot: [-Math.PI / 2, 0, 0], outline: false }));
    put3(loaf(), 0.02, 0.98, 0.1, 0.5);
    put3(jug(), 0.42, 0.84, 0.02).scale.setScalar(0.85);
    put3(jug(0x6a8a9a), 0.66, 0.84, 0.16).scale.setScalar(0.7);
    if (rich) put3(hanging(2), 0.6, 1.9, -0.42).scale.setScalar(0.7);
  }
  return g;
}
