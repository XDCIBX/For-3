import * as THREE from 'three';
import type { Rarity } from '@game/shared';
import { G, RARITY_HEX, addOutline, faceted, part, toon } from './toon';
import { torsoFrontZ } from './anatomy';
import { clothTex, leatherTex, metalTex, softTex, woodTex } from './textures';
import { lathe, plate, tube, wrap } from './forge';
import { fine } from './details';

/**
 * Детальные модели экипировки, видимые на герое. Каждый шаблон предмета
 * выглядит по-своему, а с ростом редкости добавляются детали:
 * обычный → редкий (отделка) → эпический (украшения, свечение) → легендарный (золото, сияние).
 */

export const RANK: Record<Rarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3, relic: 4 };

export const METAL: Record<Rarity, number> = { common: 0xd6dde3, rare: 0x9fd4ff, epic: 0xd4a6ff, legendary: 0xffe07a, relic: 0xff7a6a };
/** Цвет «драгоценных» деталей: золото у легендарных, алое пламя у реликвий. */
export const LUX: Record<Rarity, number> = { common: 0xffd54a, rare: 0xffd54a, epic: 0xffd54a, legendary: 0xffd54a, relic: 0xff3b2f };
/** Сталь лат по редкости: простые — железо, редкие — светлая сталь, эпические — воронёная,
 *  легендарные — полированная, реликвии — чернёная. Цвет редкости несут ткань, эмаль и отделка. */
export const STEEL: Record<Rarity, number> = { common: 0xa9b4bf, rare: 0xbac3cc, epic: 0x7c879e, legendary: 0xd6d8da, relic: 0x3e3436 };
/** Отделка лат: железо, латунь, золото, червонное золото. */
export const PTRIM: Record<Rarity, number> = { common: 0x8a9098, rare: 0xc9a24a, epic: 0xe2b23e, legendary: 0xffcf4a, relic: 0xff6a3a };
/** Ткань табарда, плаща и эмаль — цвет редкости. */
export const TABARD: Record<Rarity, number> = { common: 0x6a5440, rare: 0x2f5c9a, epic: 0x5a2f94, legendary: 0xa82030, relic: 0x2a0a0e };
export const GOLD = 0xffc93c;
export const LEATHER = 0x5a3a22;
export const WOOD = 0x8a5a2b;

type V3 = [number, number, number];

const gemCache = new Map<number, THREE.BufferGeometry>();
/** Огранка камня — общая для всех камней одного размера: светящиеся камни не склеиваются, и своя геометрия у каждого копилась бы. */
export function gemGeo(size: number): THREE.BufferGeometry {
  let g = gemCache.get(size);
  if (!g) gemCache.set(size, (g = faceted(new THREE.OctahedronGeometry(size, 0))));
  return g;
}

/** Части героя, к которым крепится экипировка. */
export interface Rig {
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  /** Предплечья (от локтя), голени (от колена), стопы (от лодыжки). */
  foreL: THREE.Group;
  foreR: THREE.Group;
  shinL: THREE.Group;
  shinR: THREE.Group;
  footL: THREE.Group;
  footR: THREE.Group;
  shinLen: number;
  foreLen: number;
  /** Толщина конечностей класса (гном — плотнее): по ней подгоняются поножи и сапоги. */
  limb?: number;
  /** Торс героя: по его форме подгоняются кираса, кольчуга, куртка. */
  torsoMesh: THREE.Mesh;
}

/** Что построено — чтобы при смене экипировки всё убрать. */
export interface Built {
  parts: THREE.Object3D[];
  glow: THREE.Object3D[];
  spin: THREE.Object3D[];
}

export function add(parent: THREE.Object3D, out: Built, o: THREE.Object3D) {
  parent.add(o);
  out.parts.push(o);
  return o;
}

export function gem(color: number, size: number, pos: V3, out?: Built): THREE.Mesh {
  const m = new THREE.Mesh(gemGeo(size), toon(color, { emissive: color, emissiveIntensity: 0.75 }));
  m.position.set(...pos);
  addOutline(m, 0.012);
  if (out) out.glow.push(m);
  return m;
}

const haloMats = new Map<string, THREE.SpriteMaterial>();
/** Мягкое сияние (спрайт с плавным краем); спрайт — внутри группы: пульсация меняет масштаб самой группы. */
export function halo(color: number, size: number, pos: V3, out: Built, opacity = 0.3): THREE.Group {
  const key = `${color}|${opacity}`;
  let mat = haloMats.get(key);
  if (!mat) haloMats.set(key, (mat = new THREE.SpriteMaterial({ map: softTex(), color, transparent: true, opacity: Math.min(0.75, opacity * 2.6), depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })));
  const m = new THREE.Group();
  const sp = new THREE.Sprite(mat);
  sp.scale.setScalar(size * 4);
  m.add(sp);
  m.position.set(...pos);
  out.glow.push(m);
  return m;
}

// ================================================================== Доспехи

/** Что доспех меняет у самого героя: цвет и фактура торса и рукавов. */
export interface ArmorLook {
  torso: number;
  sleeve: number;
  metal: boolean;
  /** Фактура рукавов (кольчуга, кожа, ткань). */
  sleeveMap?: THREE.Texture;
  /** Торс и рукава остаются своими (оборотень: доспех — ремни и пластины поверх меха). */
  keep?: boolean;
}

/** Палитра снаряжения класса: сталь, отделка, ткань (шлем, капюшон, поножи — в тон доспеху класса). */
export interface GearPal {
  steel: number;
  trim: number;
  cloth: number;
  leather: number;
  glow: number;
}

/** Оболочка по форме торса героя: кираса, кольчуга, куртка. */
export function shell(rig: Rig, out: Built, col: number, o: { s?: [number, number, number]; y?: number; map?: THREE.Texture; metal?: number; rough?: number }) {
  const m = new THREE.Mesh(rig.torsoMesh.geometry, toon(col, { map: o.map, metal: o.metal, rough: o.rough }));
  const [sx, sy, sz] = o.s ?? [1.06, 1.02, 1.08];
  m.scale.set(sx, sy, sz);
  m.position.y = o.y ?? 0;
  return add(rig.torso, out, m);
}

/** Кольцо-обод по торсу (пояс, край лат): эллипс под форму торса. */
export function band(rig: Rig, out: Built, col: number, y: number, rx: number, rz: number, t: number, o: { metal?: number; rough?: number; map?: THREE.Texture } = {}) {
  return add(rig.torso, out, part(G.torus(1, t, Math.PI * 2, 6, 32), col, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], scale: [rx, rz, 1], outline: false, ...o }));
}

export function rivets(parent: THREE.Object3D, out: Built, col: number, pts: V3[], r = 0.016) {
  for (const p of pts) add(parent, out, part(G.sphere(r, 6, 4), col, { pos: p, outline: false, metal: 0.9, rough: 0.35 }));
}

// Сам доспех (латы, мантия, кожа) строится в classArmor.ts — в стиле каждого класса.

/** Юбка мантии: конус с мягкими складками по подолу. */
export function robeSkirt(): THREE.BufferGeometry {
  const g = lathe('robeskirt', [[0.3, 0], [0.34, -0.25], [0.44, -0.55], [0.55, -0.77], [0.55, -0.79]], 40);
  if (!g.userData.folded) {
    g.userData.folded = true;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 + Math.sin(a * 9) * 0.05 * Math.min(1, -y / 0.6);
      p.setXYZ(i, x * k, y, z * k * 0.88);
    }
    g.computeVertexNormals();
  }
  return g;
}

// ================================================================== Голова

// ================================================================== Обувь

const mulHex = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();

// ================================================================== Амулет и кольцо

/** Цепочка из звеньев по кривой (звенья чередуются плашмя и ребром). */
function chainLinks(T: THREE.Group, out: Built, pts: V3[], col: number, n: number, size = 0.013) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const tw = new THREE.Quaternion();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPointAt(t);
    const d = curve.getTangentAt(t);
    // Звено — тор в плоскости XY; поворачиваем его ось X вдоль цепочки
    q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d);
    tw.setFromAxisAngle(d, i % 2 ? Math.PI / 2 : 0);
    const m = part(G.torus(size, size * 0.3, Math.PI * 2, 4, 8), col, { outline: false, metal: 0.95, rough: 0.25 });
    m.position.copy(p);
    m.quaternion.copy(tw).multiply(q);
    m.scale.set(1.5, 1, 1);
    add(T, out, m);
  }
  void up;
}

/** dz — насколько доспех толще торса: амулет ложится поверх лат и мантии. */
export function buildAmulet(T0: THREE.Group, tpl: string, r: Rarity, out: Built, key: string, S: (a: number, y: number) => number, th: number) {
  const rank = RANK[r];
  // Глубина поверхности груди в точке (x, y)
  const surf = (x: number, y: number) => {
    let z = 0.25;
    for (let i = 0; i < 5; i++) {
      const R = S(Math.atan2(x, z), y);
      z = Math.sqrt(Math.max(0.004, R * R - x * x));
    }
    return z;
  };
  // Подвеска висит перед самой выпуклой точкой груди под ней
  const dz = Math.max(...[0.5, 0.45, 0.4, 0.36].map((y) => surf(0, y))) + th - (tpl === 'torc' ? 0.262 : 0.272);
  // Всё ожерелье — в своей группе, сдвинутой вперёд на толщину доспеха (шнур у шеи — меньше)
  const T = new THREE.Group();
  T.position.z = dz;
  add(T0, out, T);
  // Шнур лежит на самой одежде: от плеч у шеи к середине груди
  const cord: V3[] = [];
  for (let i = -6; i <= 6; i++) {
    const k = Math.abs(i) / 6;
    const x = (i / 6) * 0.185;
    const y = 0.5 + 0.215 * Math.pow(k, 1.35);
    cord.push([x, y, Math.max(surf(x, y) + th + 0.004, i === 0 ? 0.262 + dz : -1) - dz]);
  }
  const at = (x: number): V3 => {
    let i = 0;
    while (i < cord.length - 2 && cord[i + 1][0] < x) i++;
    const [a, b] = [cord[i], cord[i + 1]];
    const t = (x - a[0]) / (b[0] - a[0]);
    return [x, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  if (tpl === 'torc') {
    // Гривна: толстое витое полукольцо у шеи с навершиями; у старших — звериные головы и камни
    const col = [0x7a7e84, 0xb8c0c8, 0xd8b048, 0xffd45a, 0x4a1a1c][rank];
    const TM = { outline: false as const, metal: 0.92, rough: rank === 0 ? 0.45 : 0.24 };
    // Лежит на вороте, а не в нём: радиус — от поверхности одежды, к затылку поднимается
    const ring = (t: number, o: number): V3 => {
      const a = 0.32 + t * (Math.PI * 2 - 0.64);
      const tw = t * Math.PI * 34 + o;
      const y = 0.655 - Math.cos(a) * 0.05;
      const R = Math.max(0.215, S(a, y) + th * 0.9 + 0.01) + Math.cos(tw) * 0.011;
      return [Math.sin(a) * R, y + Math.sin(tw) * 0.011, Math.cos(a) * R - dz];
    };
    const [e0, zc] = [ring(0, 0), surf(0, 0.6) + th - dz];
    if (rank === 0) add(T, out, part(tube(`torcplain|${key}`, Array.from({ length: 25 }, (_, i) => { const p = ring(i / 24, 0); return p; }), 0.018, 0.018, 7, 48), col, TM));
    else for (const o of [0, Math.PI]) add(T, out, part(tube(`torc|${key}|${o > 0}`, Array.from({ length: 105 }, (_, i) => ring(i / 104, o)), 0.0155, 0.0155, 5, fine() ? 150 : 80), o ? mulHex(col, 0.82) : col, TM));
    for (const s of [-1, 1]) {
      const p: V3 = [s * (e0[0] - 0.012), e0[1] - 0.004, e0[2] + 0.004];
      if (rank < 2) add(T, out, part(G.sphere(0.034, 12, 9), col, { pos: p, ...TM }));
      else {
        // Голова зверя: череп, морда, уши
        add(T, out, part(G.sphere(0.038, 12, 9), col, { pos: p, ...TM }));
        add(T, out, part(G.cone(0.024, 0.05, 8), col, { pos: [p[0] - s * 0.032, p[1] - 0.006, p[2] + 0.012], rot: [0, 0, s * Math.PI / 2], ...TM }));
        for (const z of [-0.018, 0.018]) add(T, out, part(G.cone(0.011, 0.034, 5), col, { pos: [p[0] + s * 0.012, p[1] + 0.036, p[2] + z], ...TM }));
        add(T, out, gem(RARITY_HEX[r], 0.01, [p[0] - s * 0.01, p[1] + 0.012, p[2] + 0.034], out));
      }
    }
    if (rank >= 1) {
      add(T, out, part(G.torus(0.016, 0.004, Math.PI * 2, 4, 10), col, { pos: [0, 0.6, zc + 0.02], ...TM }));
      add(T, out, part(G.cyl(0.005, 0.005, 0.13, 4), col, { pos: [0, 0.612, zc + 0.012], rot: [0, 0, Math.PI / 2], ...TM }));
      add(T, out, gem(RARITY_HEX[r], 0.028 + rank * 0.005, [0, 0.55, zc + 0.03], out));
    }
    return;
  }
  if (tpl === 'vial') {
    // Фиал на шнуре: стеклянная склянка с настоем в проволочной оплётке
    add(T, out, part(tube(`amuletcord|${key}`, cord, 0.009, 0.009, 5, 30), rank >= 3 ? GOLD : LEATHER, { outline: false, ...(rank >= 3 ? { metal: 0.95, rough: 0.25 } : {}) }));
    const liq = [0x6a9a3a, 0x5ad0ff, 0xb87aff, 0xffe08a, 0xff2a1a][rank];
    const wire = rank >= 1 ? GOLD : 0x8a6a3a;
    const m = new THREE.Mesh(lathe('vialbody', [[0, -0.075], [0.03, -0.07], [0.048, -0.045], [0.048, -0.01], [0.026, 0.022], [0.018, 0.032], [0.018, 0.05]], 14), toon(liq, { emissive: liq, emissiveIntensity: rank >= 1 ? 0.55 : 0.15, rough: 0.08 }));
    m.position.set(0, 0.43, 0.31);
    add(T, out, m);
    add(T, out, part(G.cyl(0.02, 0.016, 0.03, 8), 0xa87a4a, { pos: [0, 0.492, 0.31], outline: false }));
    add(T, out, part(G.torus(0.021, 0.005, Math.PI * 2, 4, 12), wire, { pos: [0, 0.478, 0.31], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.95, rough: 0.25 }));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      add(T, out, part(tube(`vialwire${i}`, [[Math.sin(a) * 0.02, 0.045, Math.cos(a) * 0.02], [Math.sin(a) * 0.052, -0.01, Math.cos(a) * 0.052], [Math.sin(a) * 0.05, -0.048, Math.cos(a) * 0.05], [0, -0.082, 0]], 0.004, 0.004, 4, 14), wire, { pos: [0, 0.43, 0.31], outline: false, metal: 0.95, rough: 0.25 }));
    }
    // Блик на стекле и пузырьки
    add(T, out, part(G.sphere(0.009, 6, 5), 0xffffff, { pos: [-0.022, 0.432, 0.352], scale: [0.7, 1.6, 0.5], outline: false, rough: 0.1 }));
    if (rank >= 2) {
      add(T, out, part(G.cone(0.014, 0.05, 6), GOLD, { pos: [0, 0.325, 0.31], rot: [Math.PI, 0, 0], outline: false, metal: 0.95, rough: 0.25 }));
      for (const s of [-1, 1]) add(T, out, part(plate('vialwing', [[0, 0], [0.03, 0.03], [0.08, 0.035], [0.05, 0.0], [0.055, -0.02], [0.02, -0.02]], 0.008, 0.002), GOLD, { pos: [s * 0.046, 0.43, 0.305], rot: [0, s < 0 ? Math.PI : 0, 0], outline: false, metal: 0.95, rough: 0.25 }));
    }
    return;
  }
  if (tpl === 'talisman') {
    // Кожаный шнурок с бусинами и клык в обмотке
    add(T, out, part(tube(`amuletcord|${key}`, cord, 0.009, 0.009, 5, 30), LEATHER, { outline: false }));
    const beads = rank >= 2 ? [0xd8c8a0, RARITY_HEX[r], 0xd8c8a0] : [0xb88a4a, 0xd8c8a0, 0xb88a4a];
    for (let i = 0; i < 6; i++) {
      const s = i < 3 ? -1 : 1;
      const k = i % 3;
      add(T, out, part(G.sphere(k === 1 ? 0.016 : 0.012, 8, 6), beads[k], { pos: at(s * (0.05 + k * 0.035)), outline: false, rough: 0.35 }));
    }
    add(T, out, part(tube('fang', [[0, 0.47, 0.3], [0.01, 0.41, 0.315], [0.03, 0.36, 0.31]], 0.026, 0.004, 6, 10), rank >= 3 ? LUX[r] : 0xf4ecd8, { outline: false, rough: 0.4, metal: rank >= 3 ? 0.9 : 0 }));
    add(T, out, part(wrap(0.027, 0.455, 0.49, 3, 0.005), LEATHER, { pos: [0, 0, 0.3], outline: false }));
    if (rank >= 1) add(T, out, part(G.torus(0.028, 0.005, Math.PI * 2, 4, 12), GOLD, { pos: [0, 0.452, 0.3], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.95, rough: 0.25 }));
    if (rank >= 2) add(T, out, gem(RARITY_HEX[r], 0.03, [0, 0.49, 0.325], out));
    return;
  }
  // Цепочка из звеньев, ушко и медальон: оправа с зубчатым ободком, филигрань, камень и подвески
  chainLinks(T, out, cord, GOLD, 26);
  add(T, out, part(G.torus(0.018, 0.005, Math.PI * 2, 4, 10), GOLD, { pos: [0, 0.505, 0.3], outline: false, metal: 0.95, rough: 0.25 }));
  add(T, out, part(lathe('medal', [[0, -0.012], [0.07, -0.012], [0.078, 0], [0.07, 0.012], [0.05, 0.016], [0, 0.016]], 20), GOLD, { pos: [0, 0.45, 0.3], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.95, rough: 0.3 }));
  add(T, out, part(G.torus(0.058, 0.006, Math.PI * 2, 4, 20), rank >= 2 ? TABARD[r] : 0xb08a3a, { pos: [0, 0.45, 0.317], outline: false, metal: 0.6, rough: 0.3 }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    add(T, out, part(G.cone(0.012, 0.03, 4), GOLD, { pos: [Math.cos(a) * 0.085, 0.45 + Math.sin(a) * 0.085, 0.3], rot: [0, 0, a - Math.PI / 2], outline: false, metal: 0.95 }));
    if (i % 2 === 0) add(T, out, part(G.sphere(0.008, 6, 4), 0xfff0c0, { pos: [Math.cos(a + 0.39) * 0.07, 0.45 + Math.sin(a + 0.39) * 0.07, 0.316], outline: false, metal: 0.9, rough: 0.2 }));
  }
  add(T, out, gem(RARITY_HEX[r], 0.045 + rank * 0.007, [0, 0.45, 0.32], out));
  if (rank >= 1) {
    // Подвески-капли под медальоном
    for (const x of rank >= 3 ? [-0.035, 0, 0.035] : [0]) {
      const y = x === 0 ? 0.345 : 0.36;
      add(T, out, part(G.cyl(0.003, 0.003, 0.03, 3), GOLD, { pos: [x, y + 0.028, 0.3], outline: false, metal: 0.95 }));
      add(T, out, gem(x === 0 ? RARITY_HEX[r] : 0xfff0c0, 0.014, [x, y, 0.3], out));
    }
  }
  if (rank >= 3) add(T, out, halo(RARITY_HEX[r], 0.11, [0, 0.45, 0.33], out, 0.25));
}

export function buildRing(hand: THREE.Object3D, r: Rarity, out: Built, tpl = 'ring') {
  const rank = RANK[r];
  if (tpl === 'signet') {
    // Печатка: массивный обод и плоский щиток с оттиском-короной
    const col = [0x8f949a, 0xc0c8d0, 0xd8b048, 0xffd45a, 0x5a1a1c][rank];
    const TM = { outline: false as const, metal: 0.92, rough: 0.26 };
    add(hand, out, part(G.torus(0.057, 0.018, Math.PI * 2, 8, 20), col, { pos: [0, 0.04, 0], rot: [Math.PI / 2, 0, 0], ...TM }));
    add(hand, out, part(plate('sigface', [[-0.036, -0.036], [0.036, -0.036], [0.044, 0], [0.036, 0.036], [-0.036, 0.036], [-0.044, 0]], 0.026, 0.008), col, { pos: [0, 0.04, 0.074], ...TM }));
    add(hand, out, part(plate('sigcrown', [[-0.022, -0.018], [0.022, -0.018], [0.026, 0.018], [0.011, 0.002], [0, 0.022], [-0.011, 0.002], [-0.026, 0.018]], 0.008, 0.002), rank >= 2 ? RARITY_HEX[r] : 0x3a2a1a, { pos: [0, 0.04, 0.09], outline: false, metal: 0.5, rough: 0.3 }));
    if (rank >= 3) for (const s of [-1, 1]) add(hand, out, gem(RARITY_HEX[r], 0.012, [s * 0.052, 0.04, 0.052], out));
    return;
  }
  if (tpl === 'serpent') {
    // Змейка в два витка, голова приподнята, глаза-камни
    const col = [0x6a7a4a, 0xb8c4c8, 0x7a5ac0, 0xffc83a, 0x3a1214][rank];
    const TM = { outline: false as const, metal: rank === 0 ? 0.3 : 0.85, rough: 0.28 };
    const pts: V3[] = Array.from({ length: 30 }, (_, i) => { const t = i / 29; const a = t * Math.PI * 4 + 0.3; return [Math.sin(a) * 0.061, -0.005 + t * 0.075, Math.cos(a) * 0.061]; });
    pts.push([0.03, 0.082, 0.078], [0.012, 0.092, 0.1]);
    add(hand, out, part(tube('snake', pts, 0.007, 0.0145, 6, fine() ? 70 : 40), col, TM));
    add(hand, out, part(G.sphere(0.021, 10, 8), col, { pos: [0.004, 0.094, 0.11], scale: [0.9, 0.7, 1.35], ...TM }));
    for (const s of [-1, 1]) add(hand, out, gem(rank === 0 ? 0xffd040 : RARITY_HEX[r], 0.0065, [0.004 + s * 0.013, 0.102, 0.12], out));
    if (rank >= 2) add(hand, out, part(tube('snaketongue', [[0.002, 0.09, 0.135], [0, 0.088, 0.16]], 0.003, 0.002, 4, 4), 0xff3a3a, { outline: false }));
    return;
  }
  if (tpl === 'band') {
    // Перстень-обруч (вампирский): широкий тёмный обод с гравировкой и рядом мелких алых камней
    const col = rank >= 3 ? LUX[r] : 0x8a8f98;
    add(hand, out, part(lathe('ringband', [[0.05, -0.022], [0.064, -0.02], [0.07, 0], [0.064, 0.02], [0.05, 0.022]], 20), col, { pos: [0, 0.04, 0], outline: false, metal: 0.95, rough: 0.3 }));
    for (const y of [-0.012, 0.012]) add(hand, out, part(G.torus(0.069, 0.003, Math.PI * 2, 4, 24), 0x2a1a1a, { pos: [0, 0.04 + y, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
    for (let i = -1; i <= 1; i++) {
      const a = i * 0.45;
      add(hand, out, gem(i === 0 ? RARITY_HEX[r] : 0xb01a2a, i === 0 ? 0.018 + rank * 0.003 : 0.012, [Math.sin(a) * 0.072, 0.04, Math.cos(a) * 0.072], out));
    }
    return;
  }
  add(hand, out, part(G.torus(0.055, 0.016, Math.PI * 2, 8, 20), rank >= 3 ? LUX[r] : GOLD, { pos: [0, 0.04, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.95, rough: 0.25 }));
  add(hand, out, part(lathe('ringbezel', [[0, 0], [0.03, 0], [0.034, 0.015], [0.025, 0.025]], 10), GOLD, { pos: [0, 0.04, 0.06], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.95 }));
  add(hand, out, gem(RARITY_HEX[r], 0.028 + rank * 0.004, [0, 0.04, 0.085], out));
}

// ================================================================== Щит воина

/**
 * Щит воина зависит от лат: без лат и с простыми — круглый дощатый с железным умбоном;
 * с латами редких и выше — геральдический щит цвета табарда со стальной окантовкой,
 * шевроном, заклёпками и (с эпических) камнем в умбоне.
 */
export function buildShield(g: THREE.Group, r: Rarity | null, out?: Built) {
  const put = (o: THREE.Object3D) => (out ? add(g, out, o) : g.add(o));
  const rank = r ? RANK[r] : 0;
  {
    // Изнанка: доски с набитыми поперечинами, ручка под кулаком и ремень на предплечье
    const LT = { outline: false as const, map: leatherTex(), rough: 0.8 };
    if (!(r && rank === 0)) {
      put(part(plate('shieldback', [[-0.27, 0.33], [0.27, 0.33], [0.275, 0.08], [0.24, -0.1], [0.16, -0.25], [0, -0.4], [-0.16, -0.25], [-0.24, -0.1], [-0.275, 0.08]], 0.014, 0.003), 0x8a5a34, { pos: [0, 0, -0.043], outline: false, map: woodTex(), rough: 0.85 }));
      if (fine()) for (const x of [-0.14, 0, 0.14]) put(part(G.box(0.007, x === 0 ? 0.7 : 0.55, 0.004), 0x4a2c18, { pos: [x, x === 0 ? -0.03 : 0.05, -0.051], outline: false }));
      for (const y of [0.24, -0.08]) put(part(G.box(y > 0 ? 0.5 : 0.42, 0.04, 0.012), 0x6a6e74, { pos: [0, y, -0.054], outline: false, metal: 0.75, rough: 0.4 }));
    }
    // Щит висит вертикально, предплечье проходит за ним поперёк: ручка под кулаком стоймя, ремень — петлёй вокруг руки
    put(part(tube('shgrip2', [[-0.062, 0.175, -0.045], [-0.062, 0.155, -0.088], [-0.062, 0.05, -0.097], [-0.062, -0.055, -0.088], [-0.062, -0.075, -0.045]], 0.02, 0.02, 7, 18), 0x4a2a18, LT));
    put(part(tube('shstrap2', [[-0.2, 0.17, -0.04], [-0.2, 0.165, -0.13], [-0.2, 0.115, -0.2], [-0.2, 0.05, -0.215], [-0.2, -0.015, -0.2], [-0.2, -0.065, -0.13], [-0.2, -0.07, -0.04]], 0.012, 0.012, 6, 28, 2.4), 0x4a2a18, LT));
    if (fine()) for (const [x, y] of [[-0.062, 0.19], [-0.062, -0.09], [-0.2, 0.185], [-0.2, -0.085]]) put(part(G.sphere(0.013, 7, 5), 0xc9a24a, { pos: [x, y, -0.052], outline: false, metal: 0.9, rough: 0.3 }));
  }
  if (!r) {
    // Рыцарский щит (базовый воин): стальная окантовка, поле в четверти (жёлтое и красное), выпуклый крест-паттэ
    const heater: [number, number][] = [[-0.28, 0.34], [0.28, 0.34], [0.285, 0.08], [0.25, -0.1], [0.17, -0.26], [0, -0.42], [-0.17, -0.26], [-0.25, -0.1], [-0.285, 0.08]];
    const big = heater.map(([x, y]) => [x * 1.1, y * 1.08 - 0.004] as [number, number]);
    put(part(plate('kheaterrim', big, 0.05, 0.014), 0xa9b2bb, { pos: [0, 0, -0.012], outline: 0.025, metal: 0.78, rough: 0.3, map: metalTex() }));
    put(part(plate('kheater', heater, 0.05, 0.008), 0xe0b450, { outline: false, rough: 0.6 }));
    for (const [sx, sy] of [[1, 1], [-1, -1]] as const) {
      const q = clipQuadrant(heater, sx, sy);
      put(part(plate(`kquarter${sx}`, q, 0.012, 0.002), 0xc0412e, { pos: [0, 0, 0.022], outline: false, rough: 0.6 }));
    }
    put(part(plate('kcross', crossPattee(0.035, 0.085, 0.22, 0.3, 0.2), 0.022, 0.007), 0xa8321f, { pos: [0, -0.02, 0.03], outline: false, rough: 0.5 }));
    return;
  }
  if (rank === 0) {
    put(part(G.cyl(0.34, 0.34, 0.06, 22), 0x9a4a2c, { rot: [Math.PI / 2, 0, 0], outline: 0.03, map: woodTex(), rough: 0.8 }));
    for (const x of [-0.17, 0, 0.17]) put(part(G.box(0.008, x === 0 ? 0.66 : 0.6, 0.012), 0x4a2a18, { pos: [x + 0.085, 0, 0.031], outline: false }));
    put(part(G.box(0.62, 0.035, 0.014), 0x6a6e74, { pos: [0, 0.12, 0.032], outline: false, metal: 0.7, rough: 0.45 }));
    put(part(G.box(0.62, 0.035, 0.014), 0x6a6e74, { pos: [0, -0.12, 0.032], outline: false, metal: 0.7, rough: 0.45 }));
    put(part(G.torus(0.34, 0.03, Math.PI * 2, 6, 28), 0x7c8189, { outline: false, metal: 0.75, rough: 0.4 }));
    put(part(lathe('shboss', [[0, 0.075], [0.05, 0.065], [0.085, 0.03], [0.1, 0.005], [0.1, 0]], 14), 0x8a9098, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 0.03], outline: false, metal: 0.8, rough: 0.35 }));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      put(part(G.sphere(0.014, 6, 4), 0x9aa0a8, { pos: [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.032], outline: false, metal: 0.8 }));
    }
    return;
  }
  const st = STEEL[r];
  const tr = PTRIM[r];
  const cl = TABARD[r];
  const heater: [number, number][] = [[-0.28, 0.34], [0.28, 0.34], [0.285, 0.08], [0.25, -0.1], [0.17, -0.26], [0, -0.42], [-0.17, -0.26], [-0.25, -0.1], [-0.285, 0.08]];
  const big = heater.map(([x, y]) => [x * 1.09, y * 1.07 - 0.005] as [number, number]);
  put(part(plate('heaterrim', big, 0.05, 0.012), st, { pos: [0, 0, -0.012], outline: 0.025, metal: 0.78, rough: 0.28, map: metalTex() }));
  put(part(plate('heater', heater, 0.05, 0.008), cl, { outline: false, map: clothTex(), rough: 0.55, metal: 0.15 }));
  // Шеврон и окантовка шеврона
  const chev: [number, number][] = [[-0.25, -0.12], [0, 0.12], [0.25, -0.12], [0.25, -0.03], [0, 0.21], [-0.25, -0.03]];
  put(part(plate('heaterchev', chev, 0.012, 0.004), tr, { pos: [0, -0.02, 0.026], outline: false, metal: 0.95, rough: 0.26 }));
  // Умбон с камнем, заклёпки по краю
  put(part(lathe('shboss2', [[0, 0.06], [0.045, 0.05], [0.07, 0.02], [0.08, 0]], 14), tr, { rot: [Math.PI / 2, 0, 0], pos: [0, 0.16, 0.026], outline: false, metal: 0.95, rough: 0.26 }));
  if (rank >= 2) put(gem(RARITY_HEX[r], 0.035, [0, 0.16, 0.085], out));
  for (const [x, y] of [[-0.24, 0.3], [0, 0.3], [0.24, 0.3], [-0.26, 0.0], [0.26, 0.0], [-0.17, -0.22], [0.17, -0.22], [0, -0.36]] as const)
    put(part(G.sphere(0.014, 6, 4), tr, { pos: [x, y, 0.028], outline: false, metal: 0.95 }));
  if (rank >= 3) {
    // Золотые лилии по углам
    for (const x of [-0.16, 0.16]) put(part(plate('fleur', [[0, 0.05], [0.02, 0.01], [0.045, 0.02], [0.02, -0.02], [0, -0.05], [-0.02, -0.02], [-0.045, 0.02], [-0.02, 0.01]], 0.01, 0.003), tr, { pos: [x, 0.24, 0.027], outline: false, metal: 0.95, rough: 0.26 }));
  }
}

/** Четверть многоугольника (x·sx ≥ 0, y·sy ≥ 0) — отсечение двумя полуплоскостями. */
function clipQuadrant(poly: [number, number][], sx: number, sy: number): [number, number][] {
  const clip = (pts: [number, number][], f: (p: [number, number]) => number) => {
    const res: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const fa = f(a);
      const fb = f(b);
      if (fa >= 0) res.push(a);
      if (fa >= 0 !== fb >= 0) {
        const t = fa / (fa - fb);
        res.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return res;
  };
  return clip(clip(poly, (p) => p[0] * sx), (p) => p[1] * sy);
}

/** Контур креста-паттэ: a — полуширина у середины, b — у концов, длины лучей вверх, вниз и в стороны. */
export function crossPattee(a: number, b: number, up: number, down: number, side: number): [number, number][] {
  return [
    [-a, a], [-b, up], [b, up], [a, a],
    [side, b], [side, -b], [a, -a],
    [b, -down], [-b, -down], [-a, -a],
    [-side, -b], [-side, b],
  ];
}

const torsoCrossCache = new Map<string, THREE.BufferGeometry>();
/**
 * Крест-паттэ, облегающий грудь торса torsoShape(w, d, stout): каждый луч — сетка, вершины которой
 * положены на поверхность груди (плоский крест на выпуклой груди уходил бы краями внутрь).
 */
export function torsoCross(w: number, d: number, stout: number, cx: number, cy: number, k = 1): THREE.BufferGeometry {
  const key = `${w}|${d}|${stout}|${cx}|${cy}|${k}`;
  const hit = torsoCrossCache.get(key);
  if (hit) return hit;
  const pos: number[] = [];
  const idx: number[] = [];
  const a = 0.045 * k;
  const b = 0.1 * k;
  const arms: [number, number, number][] = [
    [0, 1, 0.17 * k],
    [0, -1, 0.21 * k],
    [1, 0, 0.15 * k],
    [-1, 0, 0.15 * k],
  ];
  const NU = 8;
  const NV = 4;
  for (const [dx, dy, len] of arms) {
    const base = pos.length / 3;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      // Луч расширяется к концу с вогнутыми краями
      const hw = a + (b - a) * Math.pow(u, 1.7);
      for (let j = 0; j <= NV; j++) {
        const v = (j / NV) * 2 - 1;
        const x = cx + dx * u * len - dy * v * hw;
        const y = cy + dy * u * len + dx * v * hw;
        pos.push(x, y, torsoFrontZ(x, y, w, d, stout) + 0.009);
      }
    }
    for (let i = 0; i < NU; i++)
      for (let j = 0; j < NV; j++) {
        const p0 = base + i * (NV + 1) + j;
        const p1 = p0 + NV + 1;
        // Обход против часовой стрелки при взгляде спереди (поперёк луча — нормаль (−dy, dx))
        idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  torsoCrossCache.set(key, g);
  return g;
}

const torsoPatchCache = new Map<string, THREE.BufferGeometry>();
/**
 * Прямоугольная накладка на грудь торса torsoShape(w, d, stout): планка, полоса, нашивка. Вершины лежат на
 * поверхности груди (+off); taper — сужение к низу (1 — без сужения).
 */
export function torsoPatch(w: number, d: number, stout: number, x0: number, x1: number, y0: number, y1: number, off = 0.008, taper = 1): THREE.BufferGeometry {
  const key = `${w}|${d}|${stout}|${x0}|${x1}|${y0}|${y1}|${off}|${taper}`;
  const hit = torsoPatchCache.get(key);
  if (hit) return hit;
  const NX = 6;
  const NY = 10;
  const pos: number[] = [];
  const idx: number[] = [];
  const cx = (x0 + x1) / 2;
  for (let j = 0; j <= NY; j++) {
    const v = j / NY;
    const y = y0 + (y1 - y0) * v;
    const k = taper + (1 - taper) * v;
    for (let i = 0; i <= NX; i++) {
      const x = cx + (x0 + ((x1 - x0) * i) / NX - cx) * k;
      pos.push(x, y, torsoFrontZ(x, y, w, d, stout) + off);
    }
  }
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i;
      const b = a + NX + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // UV в мировых единицах (×2): фактура ложится с той же плотностью, что на торсе
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] * 2 + 0.5, pos[i + 1] * 2);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  torsoPatchCache.set(key, g);
  return g;
}
