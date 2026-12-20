import * as THREE from 'three';
import type { Rarity } from '@game/shared';
import { G, RARITY_HEX, addOutline, faceted, glow, part, toon } from './toon';
import { footShape, torsoFrontZ } from './anatomy';
import { chainTex, clothTex, leatherTex, metalTex, woodTex } from './textures';
import { block, lathe, plate, tube, wrap } from './forge';
import { DETAIL } from './detail';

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
  const m = new THREE.Mesh(faceted(new THREE.OctahedronGeometry(size, 0)), toon(color, { emissive: color, emissiveIntensity: 0.75 }));
  m.position.set(...pos);
  addOutline(m, 0.012);
  if (out) out.glow.push(m);
  return m;
}

export function halo(color: number, size: number, pos: V3, out: Built, opacity = 0.3): THREE.Mesh {
  const m = new THREE.Mesh(G.sphere(size, 12, 8), glow(color, opacity));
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

/** Шлем или капюшон вместо классового головного убора (координаты головы радиуса 0.4). */
/** color — свой цвет капюшона (капюшон лучника без вещи из лавки). */
export function buildHelmet(g: THREE.Group, tpl: string, r: Rarity, out: Built, color?: number, pal?: GearPal) {
  const rank = RANK[r];
  if (tpl === 'helm') {
    if (rank === 0) {
      // Кожаная шапка: сшита из клиньев, с отворотом и наушами
      const lt = leatherTex();
      add(g, out, part(G.halfSphere(0.44), 0x8a5a33, { pos: [0, 0.03, 0], outline: false, map: lt }));
      for (let i = 0; i < 4; i++) add(g, out, part(G.torus(0.44, 0.008, Math.PI, 4, 16), 0x4a2e1a, { pos: [0, 0.03, 0], rot: [0, (i * Math.PI) / 4, 0], outline: false }));
      add(g, out, part(G.torus(0.43, 0.045, Math.PI * 2, 6, 24), 0x6a4428, { pos: [0, 0.03, 0], rot: [Math.PI / 2, 0, 0], outline: false, map: lt }));
      for (const s of [-1, 1]) add(g, out, part(G.box(0.08, 0.24, 0.18), 0x6a4428, { pos: [s * 0.4, -0.12, -0.02], rot: [0, 0, s * 0.15], outline: false, map: lt }));
      add(g, out, part(G.sphere(0.05, 8, 6), 0x4a2e1a, { pos: [0, 0.47, 0], outline: false }));
      return;
    }
    const metal = pal?.steel ?? STEEL[r];
    const htr = pal?.trim ?? PTRIM[r];
    const M = { metal: 0.78, rough: rank >= 3 ? 0.24 : 0.3, map: metalTex() };
    // Сфероконический шлем из сегментов с рёбрами и заклёпками
    add(g, out, part(lathe('helmdome', [[0.455, 0.0], [0.45, 0.12], [0.41, 0.28], [0.3, 0.42], [0.14, 0.5], [0, 0.53]], 24), metal, { pos: [0, 0.02, 0], outline: false, ...M }));
    for (let i = 0; i < 4; i++) add(g, out, part(tube(`helmrib`, [[0, 0.02, 0.458], [0, 0.16, 0.44], [0, 0.32, 0.36], [0, 0.46, 0.2], [0, 0.55, 0]], 0.016, 0.012, 5, 16), htr, { rot: [0, (i * Math.PI) / 2, 0], outline: false, metal: 0.95, rough: 0.3 }));
    add(g, out, part(G.torus(0.455, 0.035, Math.PI * 2, 6, 32), htr, { pos: [0, 0.03, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.95, rough: 0.3 }));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      add(g, out, part(G.sphere(0.018, 6, 4), htr, { pos: [Math.sin(a) * 0.475, 0.03, Math.cos(a) * 0.475], outline: false, metal: 0.95 }));
    }
    // Наносник и бармица из кольчуги
    add(g, out, part(plate('nasal', [[-0.035, 0.05], [0.035, 0.05], [0.03, -0.2], [0, -0.24], [-0.03, -0.2]], 0.03, 0.008), metal, { pos: [0, 0.0, 0.45], rot: [0.12, 0, 0], outline: false, ...M }));
    // Бармица закрывает затылок и бока, спереди — проём для лица (угол 0 — вперёд)
    const av = 0.95;
    add(g, out, part(lathe('aventail', [[0.46, 0], [0.47, -0.12], [0.44, -0.3], [0.4, -0.36]], 24, av, Math.PI * 2 - av * 2), 0xa8b0b8, { pos: [0, 0.03, -0.02], outline: false, map: chainTex(), metal: 0.85, rough: 0.45, side: THREE.DoubleSide }));
    // Налобная полоса: эмаль цвета редкости в золотой оправе
    add(g, out, part(G.torus(0.462, 0.03, Math.PI * 2, 6, 32), rank >= 2 ? pal?.cloth ?? TABARD[r] : metal, { pos: [0, 0.1, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1.6], outline: false, ...(rank >= 2 ? { metal: 0.45, rough: 0.3 } : M) }));
    for (const y of [0.075, 0.125]) add(g, out, part(G.torus(0.468, 0.008, Math.PI * 2, 4, 32), htr, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.95, rough: 0.28 }));
    if (rank >= 2) {
      // Нащёчники, гребень и плюмаж
      // Нащёчники: изогнутые пластины продолжают купол вниз по бокам лица, спереди — проём для глаз и рта
      // Висят по бокам над ушами (угол 0 и π сферы — бока), лицо спереди остаётся открытым
      for (const [p0, k] of [[-Math.PI * 0.13, 0], [Math.PI * 0.87, 1]] as const) {
        add(g, out, part(new THREE.SphereGeometry(0.475, 10, 6, p0, Math.PI * 0.26, Math.PI * 0.5, Math.PI * 0.25), metal, { pos: [0, 0.03, 0], outline: false, side: THREE.DoubleSide, ...M }));
        // Окантовка нижнего края нащёчника
        const a = p0 + Math.PI * 0.13;
        add(g, out, part(G.sphere(0.02, 6, 4), htr, { pos: [-Math.cos(a) * 0.43, -0.32, Math.sin(a) * 0.43], outline: false, metal: 0.95 }));
        void k;
      }
      add(g, out, part(plate('crest', [[-0.32, 0], [0.3, 0], [0.24, 0.1], [0, 0.14], [-0.28, 0.09]], 0.04, 0.012), htr, { pos: [0, 0.49, 0], rot: [0, Math.PI / 2, 0], outline: false, metal: 0.95 }));
      const plume = new THREE.Group();
      for (let i = 0; i < 6; i++) plume.add(part(plate('plume', [[0, 0], [0.04, 0.05], [0.03, 0.22], [0, 0.26], [-0.03, 0.22], [-0.04, 0.05]], 0.03, 0.008), RARITY_HEX[r], { pos: [0, 0, -i * 0.07], rot: [-0.9 - i * 0.18, 0, 0], outline: false }));
      plume.position.set(0, 0.56, -0.05);
      add(g, out, plume);
    }
    if (rank >= 3) {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        add(g, out, part(G.cone(0.05, 0.2, 6), LUX[r], { pos: [Math.sin(a) * 0.36, 0.32, Math.cos(a) * 0.36], rot: [Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3], outline: false, metal: 0.95, rough: 0.3 }));
      }
      add(g, out, gem(0xff3a5a, 0.06, [0, 0.2, 0.44], out));
      add(g, out, halo(LUX[r], 0.18, [0, 0.4, 0], out, 0.15));
    }
    if (rank >= 4) for (const s of [-1, 1]) add(g, out, part(tube(`helmhorn${s}`, [[s * 0.4, 0.2, 0], [s * 0.58, 0.32, -0.04], [s * 0.66, 0.55, -0.1], [s * 0.6, 0.75, -0.12]], 0.07, 0.01, 8, 16), 0x2a0a0a, { outline: false, rough: 0.4 }));
    return;
  }
  // Капюшон: ткань с напуском на лоб, складками и пелериной на плечи
  const col = color ?? pal?.cloth ?? { common: 0x7a6a55, rare: 0x2f6aa8, epic: 0x2a2238, legendary: 0xf2ecd8, relic: 0x5a0f14 }[r];
  const cl = clothTex();
  // Купол капюшона с вырезом для лица (спереди), внутри — тень
  const open = 0.75;
  for (const geo of [new THREE.SphereGeometry(0.47, 24, 6, 0, Math.PI * 2, 0, Math.PI * 0.3), new THREE.SphereGeometry(0.47, 24, 12, Math.PI / 2 + open, Math.PI * 2 - open * 2, Math.PI * 0.3, Math.PI * 0.4)]) {
    const hood = part(geo, col, { pos: [0, 0.04, -0.03], outline: false, map: cl, rough: 0.92, side: THREE.DoubleSide });
    hood.scale.set(1.02, 1.05, 1.06);
    add(g, out, hood);
  }
  if (DETAIL.level >= 2) {
    // Шов по середине капюшона ото лба к затылку и мягкие складки на затылке: купол перестаёт быть шаром
    const on = (th: number, az: number, r = 0.474): [number, number, number] => [Math.sin(th) * Math.sin(az) * r * 1.02, Math.cos(th) * r * 1.05 + 0.04, Math.sin(th) * Math.cos(az) * r * 1.06 - 0.03];
    const seam: [number, number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const t = -0.75 + i * 0.27;
      seam.push(on(Math.abs(t), t < 0 ? 0 : Math.PI));
    }
    add(g, out, part(tube('hoodseam', seam, 0.009, 0.009, 5, 30), new THREE.Color(col).multiplyScalar(0.72).getHex(), { outline: false, map: cl }));
    for (const sd of [-1, 1])
      for (const [a0, a1, t0, t1] of [[0.55, 0.3, 1.95, 1.05], [0.95, 0.7, 1.85, 1.15]] as const)
        add(g, out, part(tube(`hoodfold${sd}${a0}`, [on(t0, Math.PI + sd * a0, 0.47), on((t0 + t1) / 2, Math.PI + sd * (a0 + a1) / 2, 0.476), on(t1, Math.PI + sd * a1, 0.47)], 0.012, 0.002, 5, 10), col, { outline: false, map: cl }));
  }
  // Мягкий отворот по краю выреза
  // Дуга обрамляет лицо сверху: от одной скулы через лоб к другой (центр дуги — вверху)
  add(g, out, part(G.torus(0.33, 0.055, Math.PI * 1.05, 8, 24), col, { pos: [0, 0.03, 0.27], rot: [-0.25, 0, Math.PI / 2 - Math.PI * 0.525], scale: [1.1, 1.2, 0.7], outline: false, map: cl }));
  add(g, out, part(G.cone(0.22, 0.55, 12), col, { pos: [0, 0.03, -0.52], rot: [-2.0, 0, 0], outline: false, map: cl }));
  // Пелерина ложится на плечи и спину; спереди расходится (под ней лицо, борода, ворот)
  const pc = 0.55;
  add(g, out, part(lathe('hoodcape', [[0.3, -0.28], [0.4, -0.4], [0.5, -0.54], [0.53, -0.62]], 22, pc, Math.PI * 2 - pc * 2), col, { pos: [0, 0, -0.06], outline: false, map: cl, side: THREE.DoubleSide }));
  if (rank >= 1) {
    add(g, out, part(G.torus(0.35, 0.018, Math.PI * 1.05, 5, 24), rank >= 3 ? GOLD : 0xd8c8a0, { pos: [0, 0.03, 0.29], rot: [-0.25, 0, Math.PI / 2 - Math.PI * 0.525], scale: [1.1, 1.2, 0.7], outline: false, metal: rank >= 3 ? 0.9 : 0 }));
    add(g, out, part(plate('hoodfeather', [[0, 0], [0.035, 0.06], [0.03, 0.26], [0, 0.32], [-0.03, 0.26], [-0.035, 0.06]], 0.008, 0.002), RARITY_HEX[r], { pos: [0.34, 0.3, -0.22], rot: [-0.5, 0, -0.6], outline: false }));
  }
  if (rank >= 3) {
    add(g, out, part(G.torus(0.4, 0.025, Math.PI * 2, 6, 28), LUX[r], { pos: [0, 0.2, 0.04], rot: [Math.PI / 2 - 0.25, 0, 0], outline: false, metal: 0.95 }));
    add(g, out, gem(0x5ac8ff, 0.065, [0, 0.27, 0.41], out));
    add(g, out, halo(0x8ad8ff, 0.14, [0, 0.27, 0.41], out, 0.2));
  }
}

// ================================================================== Обувь

/** plain — отделка в тон стали (латные ноги воина без вещи из лавки). */
export function buildBoots(rig: Rig, tpl: string, r: Rarity, out: Built, plain = false, pal?: GearPal): number {
  const rank = RANK[r];
  const greaves = tpl === 'greaves';
  const color = greaves ? (plain ? 0x8d97a1 : rank >= 1 ? 0x4a3020 : 0x8a6a4a) : { common: 0xc8a46a, rare: 0x6a4428, epic: 0x34557f, legendary: 0x7a2a1a, relic: 0x8a1020 }[r];
  const SL = rig.shinLen;
  const K = rig.limb ?? 1;
  const st = pal?.steel ?? STEEL[r];
  const tr = plain ? 0x8e98a2 : pal?.trim ?? PTRIM[r];
  const M = { metal: 0.78, rough: rank >= 3 ? 0.24 : 0.3, map: metalTex() };
  const GT = { metal: 0.95, rough: 0.26 };
  const lt = leatherTex();
  const q = (v: number) => Math.round(v * 200) / 200;
  for (const [shin, foot, s] of [
    [rig.shinL, rig.footL, -1],
    [rig.shinR, rig.footR, 1],
  ] as const) {
    if (greaves) {
      if (rank >= 1) {
        // Поножи: щиток по форме икры с рёбром, ремни сзади, наколенник с раковиной, сабатоны из лам
        const k = q(K);
        add(shin, out, part(lathe(`greave2|${k}`, [[0.074 * k, 0], [0.09 * k, -0.1], [0.088 * k, -0.3], [0.074 * k, -0.6], [0.078 * k, -0.68], [0.086 * k, -0.72]], 14, -1.8, 3.6), st, { pos: [0, -SL * 0.08, 0.004], scale: [1, SL / 0.78, 1], outline: false, side: THREE.DoubleSide, ...M }));
        add(shin, out, part(tube(`greaveridge|${k}|${q(SL)}`, [[0, -SL * 0.12, 0.088 * k], [0, -SL * 0.4, 0.09 * k], [0, -SL * 0.78, 0.078 * k]], 0.008, 0.006, 4, 8), st, { outline: false, ...M }));
        for (const f of [0.3, 0.62]) add(shin, out, part(G.torus(0.078 * k, 0.012, Math.PI * 2, 4, 16), LEATHER, { pos: [0, -SL * f, -0.004], rot: [Math.PI / 2, 0, 0], outline: false, map: lt }));
        add(shin, out, part(G.torus(0.086 * k, 0.008, Math.PI, 4, 14), tr, { pos: [0, -SL * 0.09, 0.004], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
        add(shin, out, part(G.torus(0.084 * k, 0.008, Math.PI, 4, 14), tr, { pos: [0, -SL * 0.95, 0.004], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
        // Наколенник: купол вперёд, лама над и под ним, раковина снаружи
        add(shin, out, part(lathe('poleyn', [[0.075, 0], [0.072, 0.025], [0.055, 0.05], [0.03, 0.062], [0, 0.066]], 14), st, { pos: [0, 0.005, 0.02 * k], rot: [Math.PI / 2, 0, 0], scale: [k, k, k], outline: false, ...M }));
        for (const y of [0.075, -0.07]) add(shin, out, part(G.torus(0.082 * k, 0.014, Math.PI, 4, 14), st, { pos: [0, y, 0.004], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1.4], outline: false, ...M }));
        add(shin, out, part(plate('poleynwing', [[0, 0.05], [0.05, 0.035], [0.07, 0], [0.05, -0.035], [0, -0.05], [0.015, 0]], 0.012, 0.004), st, { pos: [s * 0.075 * k, 0, 0], rot: [0, s * Math.PI / 2, 0], outline: false, ...M }));
        add(shin, out, part(G.sphere(0.016, 8, 6), tr, { pos: [0, 0.005, 0.085 * k], outline: false, ...GT }));
        // Сабатон: стальной башмак по форме стопы, поперечные ламы с кантом и острый носок
        add(foot, out, part(footShape(K, false), st, { pos: [0, 0.004, 0], scale: [1.12, 1.12, 1.04], outline: false, ...M }));
        for (let i = 0; i < 4; i++) {
          const z = (0.02 + i * 0.045) * K;
          add(foot, out, part(G.torus(0.07 * K, 0.007, Math.PI, 4, 12), i === 0 ? tr : st, { pos: [0, -0.055 * K, z], scale: [1.05 - i * 0.04, 0.82 - i * 0.05, 1], outline: false, ...(i === 0 ? GT : M) }));
        }
        add(foot, out, part(G.cone(0.04 * K, 0.07 * K, 8), st, { pos: [0, -0.07 * K, 0.225 * K], rot: [Math.PI / 2, 0, 0], scale: [1.2, 1, 0.6], outline: false, ...M }));
        if (rank >= 2) add(shin, out, part(G.cone(0.032, 0.11, 6), tr, { pos: [s * 0.075 * k, 0.0, 0.01], rot: [0, 0, -s * Math.PI / 2], outline: false, ...GT }));
      } else {
        // Деревянные башмаки на кожаных ремешках
        add(foot, out, part(G.box(0.16, 0.06, 0.34), WOOD, { pos: [0, -0.09, 0.05], outline: false, map: lt }));
        for (const z of [0, 0.12]) add(foot, out, part(G.torus(0.075, 0.012, Math.PI, 4, 10), LEATHER, { pos: [0, -0.06, z], rot: [0, Math.PI / 2, 0], outline: false }));
      }
      if (rank >= 3) add(shin, out, part(G.cone(0.035, 0.13, 6), tr, { pos: [0, 0.05, 0.1], rot: [1.2, 0, 0], outline: false, ...GT }));
    } else if (rank === 0) {
      // Лапти: плетёные ремешки крест-накрест до колена
      for (let i = 0; i < 5; i++) add(shin, out, part(G.torus(0.068, 0.008, Math.PI * 2, 4, 14), 0x8a6a3a, { pos: [0, -SL + 0.03 + i * 0.07, 0], rot: [Math.PI / 2 + (i % 2 ? 0.2 : -0.2), 0, 0], outline: false }));
    } else {
      // Сапоги: голенище с отворотом и шнуровкой, рант, каблук и накладной носок
      const dark = rank >= 3 ? 0x2a1208 : 0x2a1a10;
      add(shin, out, part(G.cyl(0.074, 0.07, SL * 0.6, 14), color, { pos: [0, -SL * 0.68, 0], outline: false, map: lt, rough: 0.6 }));
      add(shin, out, part(lathe('bootcuff', [[0.074, 0], [0.09, 0.02], [0.095, 0.07], [0.09, 0.09]], 14), rank >= 3 ? 0xf4ecd8 : 0x3a2414, { pos: [0, -SL * 0.42, 0], outline: false, map: lt }));
      if (rank >= 2) add(shin, out, part(G.torus(0.093, 0.007, Math.PI * 2, 4, 16), tr, { pos: [0, -SL * 0.42 + 0.085, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
      for (let i = 0; i < 4; i++) {
        add(shin, out, part(G.box(0.05, 0.006, 0.008), dark, { pos: [0, -SL * (0.5 + i * 0.08), 0.074], rot: [0, 0, i % 2 ? 0.5 : -0.5], outline: false }));
        for (const x of [-0.022, 0.022]) add(shin, out, part(G.sphere(0.007, 5, 4), tr, { pos: [x, -SL * (0.5 + i * 0.08), 0.072], outline: false, ...GT }));
      }
      add(shin, out, part(G.torus(0.074, 0.012, Math.PI * 2, 4, 14), LEATHER, { pos: [0, -SL * 0.85, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
      add(shin, out, part(block(0.04, 0.035, 0.015, 0.004), tr, { pos: [s * 0.06, -SL * 0.85, 0.045], rot: [0, s * 0.9, 0], outline: false, ...GT }));
      // Рант-подошва, каблук и носок
      add(foot, out, part(block(0.15 * K, 0.028 * K, 0.33 * K, 0.008), dark, { pos: [0, -0.104 * K, 0.052 * K], outline: false, rough: 0.8 }));
      add(foot, out, part(block(0.12 * K, 0.04 * K, 0.08 * K, 0.008), dark, { pos: [0, -0.112 * K, -0.075 * K], outline: false, rough: 0.8 }));
      add(foot, out, part(G.sphere(0.062 * K, 12, 8), new THREE.Color(color).multiplyScalar(0.62).getHex(), { pos: [0, -0.06 * K, 0.155 * K], scale: [1.08, 0.78, 0.95], outline: false, map: lt, rough: 0.5 }));
      if (rank >= 2) {
        // Крылышки на пятке
        const wing = new THREE.Group();
        for (let i = 0; i < 4; i++) wing.add(part(plate('bootwing', [[0, 0], [0.02, 0.03], [0.015, 0.12], [0, 0.14], [-0.015, 0.12], [-0.02, 0.03]], 0.008, 0.002), 0xf4f0e8, { pos: [0, i * 0.025, -i * 0.04], rot: [0.6 + i * 0.25, 0, 0], outline: false }));
        wing.position.set(s * 0.08, 0.0, -0.03);
        wing.scale.setScalar(rank >= 3 ? 1.4 : 1);
        add(foot, out, wing);
      }
    }
  }
  return color;
}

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
export function buildAmulet(T0: THREE.Group, tpl: string, r: Rarity, out: Built, dz = 0) {
  const rank = RANK[r];
  // Всё ожерелье — в своей группе, сдвинутой вперёд на толщину доспеха (шнур у шеи — меньше)
  const T = new THREE.Group();
  T.position.z = dz;
  T.scale.set(1 + dz * 1.5, 1, 1);
  add(T0, out, T);
  const cord: V3[] = [[-0.2, 0.68, 0.1 - dz * 0.6], [-0.14, 0.58, 0.22 - dz * 0.3], [0, 0.5, 0.29], [0.14, 0.58, 0.22 - dz * 0.3], [0.2, 0.68, 0.1 - dz * 0.6]];
  if (tpl === 'talisman') {
    // Кожаный шнурок с бусинами и клык в обмотке
    add(T, out, part(tube(`amuletcord|${dz}`, cord, 0.009, 0.009, 5, 20), LEATHER, { outline: false }));
    const beads = rank >= 2 ? [0xd8c8a0, RARITY_HEX[r], 0xd8c8a0] : [0xb88a4a, 0xd8c8a0, 0xb88a4a];
    for (let i = 0; i < 6; i++) {
      const s = i < 3 ? -1 : 1;
      const k = i % 3;
      add(T, out, part(G.sphere(k === 1 ? 0.016 : 0.012, 8, 6), beads[k], { pos: [s * (0.05 + k * 0.035), 0.515 + k * 0.022, 0.282 - k * 0.018], outline: false, rough: 0.35 }));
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
