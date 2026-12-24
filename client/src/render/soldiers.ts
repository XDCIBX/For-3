import * as THREE from 'three';
import { WALL_C, type MinionKind } from '@game/shared';
import { G, blobShadow, part, haloGlow } from './toon';
import { barkTex, boardTex, chainTex, clothTex, hairTex, hideTex, leatherTex, metalTex, quiltTex, shingleTex, stoneTex, woodTex } from './textures';
import { bake, bakePiece, bakeStatic, releaseBaked } from './bake';
import { blade, block, lathe, plate, tube } from './forge';
import { earShape, footShape, gait, gripShape, handShape, headShape, legHeight, limb, noseShape, palmStub, torsoFrontZ, torsoShape, type LegPose } from './anatomy';
import { sheet } from './bodywork';
import { beardGeo } from './garments';
import { DETAIL, seg } from './detail';
import { fine, foldedSkirt, skirtBand, strands } from './details';
import { IRON, doorPart, roundTower, wbox } from './architecture';
import { Flame } from './fire';

/**
 * Войска поселения и осадные сооружения: копейщики, лучники, рыцари на конях, катапульты;
 * башни лучников, ворота и требушеты. Одни и те же модели стоят строем в поселении и сражаются при осаде.
 * Цвет тканей — цвет класса героя-хозяина.
 */

export const WOOD = 0x8a5a2b;
export const DARK_WOOD = 0x5a3a22;
export const STONE = 0x9a9088;
export const GOLD = 0xffc93c;
export const ROOF_RED = 0x9a3a2a;
const STEEL = 0xb4bcc6;

/** Анимируемые детали зданий и сооружений. */
export interface Anim {
  spin: THREE.Object3D[];
  bob: THREE.Object3D[];
  flags: THREE.Object3D[];
  archers: THREE.Object3D[];
  arms: THREE.Object3D[];
  smoke: THREE.Vector3[];
  sparks: THREE.Vector3[];
  flames: Flame[];
}
export const newAnim = (): Anim => ({ spin: [], bob: [], flags: [], archers: [], arms: [], smoke: [], sparks: [], flames: [] });

/** Тёмный оттенок цвета ткани (подкладка, кайма). */
function shade(hex: number, k: number): number {
  return new THREE.Color(hex).multiplyScalar(k).getHex();
}

const SKINS = [0xd9a27a, 0xc88e64, 0xe0ac84, 0xb07a52];
const HAIRS = [0x5a3a20, 0x7a5028, 0x3a2a1c, 0xa0703a];
const CHAIN = 0x8e9aa6;
const BEAM = 0x6a4428;

// ------------------------------------------------------------------ башни, требушеты, ворота

/** Лучник на башне: та же фигура, что в отряде, склеенная в один меш; группа поворачивается целиком. */
export function archer(color = 0x3f8f3a): THREE.Group {
  const g = new THREE.Group();
  const b = new THREE.Group();
  buildBowman(b, color, 0.3);
  b.scale.setScalar(INF_K);
  g.add(b);
  bake(g);
  return g;
}

/** Деревянный брус с фаской вдоль оси z. */
function beam(w: number, h: number, len: number, color = BEAM, o: { pos?: [number, number, number]; rot?: [number, number, number] } = {}): THREE.Mesh {
  return part(block(w, h, len, Math.min(w, h) * 0.12), color, { ...o, map: woodTex(), outline: false });
}

/** Башня лучников уровня lvl в начале координат; ang — куда смотрит лучник (наружу от стен). */
export function towerModel(lvl: number, color: number, ang: number, a: Anim): THREE.Group {
  const wood = woodTex();
  const t = new THREE.Group();
  const hgt = 4.2 + lvl * 0.2;
  let top: number;
  let flagY: number;
  if (lvl >= 3) {
    const tw = roundTower({ r: 1.15, h: hgt, color: 0x9a948c, roof: lvl >= 4 ? 'posts' : 'none', roofColor: ROOF_RED, slits: 4 });
    t.add(tw.g);
    top = tw.top;
    flagY = tw.roofTop;
    // Дверь у подножия
    const d = doorPart({ w: 0.6, h: 1.1, leaf: 0x5a3418, frame: DARK_WOOD, stone: 0x8a847c, arch: true });
    d.position.set(-Math.cos(ang) * 1.2, 0.1, -Math.sin(ang) * 1.2);
    d.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
    t.add(d);
  } else {
    // Деревянная вышка: четыре столба с раскосами, настил с перилами; на втором уровне — крыша
    const P = 0.75;
    for (const [px, pz] of [[-P, -P], [P, -P], [-P, P], [P, P]]) t.add(part(G.cyl(0.12, 0.15, hgt + 0.9, 7), DARK_WOOD, { pos: [px, (hgt + 0.9) / 2, pz], rot: [pz * -0.03, 0, px * 0.03], map: barkTex(), outline: false }));
    for (const [y0, y1] of [[0.4, hgt * 0.5], [hgt * 0.5, hgt - 0.1]]) {
      const dy = y1 - y0;
      const len = Math.hypot(P * 2, dy);
      const tilt = Math.atan2(P * 2, dy);
      for (const s of [-1, 1]) {
        t.add(beam(0.08, 0.1, len, WOOD, { pos: [0, (y0 + y1) / 2, s * P], rot: [Math.PI / 2, tilt, 0] }));
        t.add(beam(0.08, 0.1, len, WOOD, { pos: [s * P, (y0 + y1) / 2, 0], rot: [Math.PI / 2, tilt, Math.PI / 2] }));
      }
      for (const s of [-1, 1]) {
        t.add(beam(0.08, 0.1, len, WOOD, { pos: [0, (y0 + y1) / 2, s * P], rot: [Math.PI / 2, -tilt, 0] }));
        t.add(beam(0.08, 0.1, len, WOOD, { pos: [s * P, (y0 + y1) / 2, 0], rot: [Math.PI / 2, -tilt, Math.PI / 2] }));
      }
    }
    t.add(part(wbox(2.1, 0.14, 2.1, 1.2), 0xa8743f, { pos: [0, hgt, 0], map: wood }));
    // Перила
    for (const s of [-1, 1]) {
      t.add(beam(0.06, 0.08, 2.0, WOOD, { pos: [s * 0.98, hgt + 0.75, 0] }));
      t.add(beam(0.06, 0.08, 2.0, WOOD, { pos: [0, hgt + 0.75, s * 0.98], rot: [0, Math.PI / 2, 0] }));
      t.add(part(wbox(0.04, 0.45, 1.9, 0.8), 0x9a6a3a, { pos: [s * 0.99, hgt + 0.35, 0], map: boardTex(), outline: false }));
      t.add(part(wbox(1.9, 0.45, 0.04, 0.8), 0x9a6a3a, { pos: [0, hgt + 0.35, s * 0.99], map: boardTex(), outline: false }));
    }
    top = hgt + 0.07;
    flagY = hgt + 1.0;
    if (lvl >= 2) {
      const r = part(G.cone(1.55, 1.0, 4), 0x7a4a2a, { pos: [0, hgt + 1.95, 0], rot: [0, Math.PI / 4, 0], map: shingleTex(), outline: false });
      t.add(r);
      flagY = hgt + 2.45;
    }
    // Лестница
    const lad = new THREE.Group();
    for (const s of [-1, 1]) lad.add(part(G.box(0.06, hgt + 0.3, 0.06), DARK_WOOD, { pos: [s * 0.2, (hgt + 0.3) / 2, 0], outline: false }));
    for (let k = 0; k < Math.floor(hgt / 0.35); k++) lad.add(part(G.box(0.4, 0.04, 0.05), WOOD, { pos: [0, 0.3 + k * 0.35, 0], outline: false }));
    lad.position.set(-Math.cos(ang) * 0.95, 0, -Math.sin(ang) * 0.95);
    lad.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang)) + Math.PI / 2;
    t.add(lad);
  }
  if (lvl >= 5) {
    t.add(part(G.cyl(0.035, 0.035, 1.0, 5), DARK_WOOD, { pos: [0, flagY + 0.4, 0], outline: false }));
    const fl = new THREE.Group();
    fl.add(part(G.box(0.62, 0.4, 0.03), color, { pos: [0.33, 0, 0], map: clothTex() }));
    fl.position.set(0, flagY + 0.7, 0);
    t.add(fl);
    a.flags.push(fl);
  }
  // Лучник: смотрит наружу, с луком
  const ar = archer(color);
  ar.position.set(Math.cos(ang) * 0.45, top, Math.sin(ang) * 0.45);
  ar.rotation.y = Math.atan2(Math.cos(ang), Math.sin(ang));
  t.add(ar);
  a.archers.push(ar);
  return t;
}

/** Требушет (на первом уровне — лёгкий): рама на салазках, А-образные стойки с раскосами, рычаг с противовесом и пращой; метает в сторону +z. */
export function trebModel(lvl: number, a: Anim): THREE.Group {
  const k = 0.75 + lvl * 0.1;
  const t = new THREE.Group();
  const iron = metalTex();
  // Основание: два продольных бруса и поперечины, колёса-катки
  for (const s of [-1, 1]) t.add(beam(0.2, 0.22, 2.9, BEAM, { pos: [s * 0.72, 0.32, 0] }));
  for (const z of [-1.2, 0, 1.2]) t.add(beam(0.16, 0.16, 1.7, BEAM, { pos: [0, 0.4, z], rot: [0, Math.PI / 2, 0] }));
  for (const s of [-1, 1]) for (const z of [-1.0, 1.0]) {
    t.add(part(G.cyl(0.3, 0.3, 0.12, 14), WOOD, { pos: [s * 0.88, 0.3, z], rot: [0, 0, Math.PI / 2], map: woodTex(), outline: false }));
    t.add(part(G.torus(0.29, 0.03, Math.PI * 2, 4, 16), IRON, { pos: [s * 0.95, 0.3, z], rot: [0, Math.PI / 2, 0], metal: 0.7, outline: false }));
    if (fine()) for (const r of [0, Math.PI / 2]) t.add(part(G.box(0.04, 0.5, 0.06), DARK_WOOD, { pos: [s * 0.95, 0.3, z], rot: [r, 0, 0], outline: false }));
  }
  // А-образные стойки с раскосами
  const H = 2.55;
  for (const s of [-1, 1]) {
    for (const zz of [-1, 1]) t.add(beam(0.15, 0.15, 2.5, WOOD, { pos: [s * 0.62, 1.48, zz * 0.48], rot: [Math.PI / 2 + zz * 0.38, 0, 0] }));
    t.add(beam(0.1, 0.1, 1.2, WOOD, { pos: [s * 0.62, 1.0, 0], rot: [0, 0, 0] }));
    t.add(beam(0.1, 0.12, 0.6, WOOD, { pos: [s * 0.62, H - 0.05, 0], rot: [0, 0, 0] }));
    if (fine()) t.add(part(G.box(0.18, 0.18, 0.18), IRON, { pos: [s * 0.62, H, 0], metal: 0.7, outline: false }));
  }
  t.add(part(G.cyl(0.07, 0.07, 1.55, 8), IRON, { pos: [0, H, 0], rot: [0, 0, Math.PI / 2], metal: 0.8, map: iron, outline: false }));
  // Ворот для взвода сзади
  t.add(part(G.cyl(0.12, 0.12, 1.2, 10), WOOD, { pos: [0, 0.62, -1.15], rot: [0, 0, Math.PI / 2], map: woodTex(), outline: false }));
  if (fine()) for (const s of [-1, 1]) for (const r of [0, Math.PI / 2]) t.add(part(G.box(0.04, 0.6, 0.05), DARK_WOOD, { pos: [s * 0.62, 0.62, -1.15], rot: [r, 0, 0], outline: false }));
  t.add(part(G.cyl(0.13, 0.13, 0.6, 10), 0xc8b088, { pos: [0, 0.62, -1.15], rot: [0, 0, Math.PI / 2], outline: false }));
  // Рычаг с противовесом и пращой
  const arm = new THREE.Group();
  const long = lvl >= 2;
  const L = long ? 3.9 : 2.7;
  arm.add(part(block(0.15, 0.17, L, 0.02), 0x9a6a3a, { pos: [0, 0, 0.4], map: woodTex(), outline: false }));
  if (fine()) for (const z of [-0.6, 0.4, 1.4]) arm.add(part(G.box(0.18, 0.2, 0.05), IRON, { pos: [0, 0, z], metal: 0.7, outline: false }));
  if (long) {
    // Противовес: окованный ящик с камнями на шарнире
    const cw = new THREE.Group();
    cw.add(part(G.box(0.05, 0.4, 0.05), IRON, { pos: [0, -0.2, 0], metal: 0.7, outline: false }));
    cw.add(part(block(0.62, 0.55, 0.62, 0.03), 0x7a5230, { pos: [0, -0.62, 0], map: boardTex(), outline: false }));
    for (const y of [-0.45, -0.8]) cw.add(part(G.box(0.66, 0.05, 0.66), IRON, { pos: [0, y, 0], metal: 0.7, outline: false }));
    for (let i = 0; i < 4; i++) cw.add(part(G.dodeca(0.13), 0x8a847c, { pos: [-0.15 + (i % 2) * 0.3, -0.3, -0.15 + Math.floor(i / 2) * 0.3], map: stoneTex(), outline: false }));
    cw.position.set(0, 0, -1.4);
    arm.add(cw);
    // Праща с камнем
    arm.add(part(tube('sling', [[0, 0, 2.34], [0, -0.35, 2.3], [0, -0.75, 2.15]], 0.012, 0.012, 4, 8), 0xd8c8a0, { outline: false }));
    arm.add(part(G.sphere(0.12, 8, 6), 0x6a4a2a, { pos: [0, -0.8, 2.15], scale: [1, 0.6, 1], map: leatherTex(), outline: false }));
    arm.add(part(G.dodeca(0.1), 0x8a847c, { pos: [0, -0.74, 2.15], map: stoneTex(), outline: false }));
  } else {
    arm.add(part(G.cyl(0.24, 0.16, 0.18, 12), 0x6a4024, { pos: [0, 0.1, 1.65], map: woodTex(), outline: false }));
    arm.add(part(G.dodeca(0.15), 0x8a847c, { pos: [0, 0.22, 1.65], map: stoneTex(), outline: false }));
    // Скрученные жгуты у оси
    for (const s of [-1, 1]) arm.add(part(G.cyl(0.13, 0.13, 0.25, 10), 0xc8b088, { pos: [s * 0.22, 0, 0], rot: [0, 0, Math.PI / 2], outline: false }));
  }
  arm.position.y = H;
  arm.rotation.x = long ? -0.5 : 0.3;
  arm.userData.base = arm.rotation.x;
  t.add(arm);
  a.arms.push(arm);
  if (lvl >= 4) for (let r = 0; r < 5; r++) t.add(part(G.dodeca(0.2), 0x7a7068, { pos: [1.15 + (r % 2) * 0.38, 0.2 + Math.floor(r / 3) * 0.3, 1.3 - (r % 3) * 0.3], rot: [r, r * 2, 0], map: stoneTex(), outline: false }));
  t.scale.setScalar(k);
  return t;
}

/** Ворота в проёме стены: две створки из досок; у деревянных — раскосы, с третьего уровня — кованые петли и заклёпки, с пятого — гербы. */
export function gateModel(lvl: number, color: number): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex();
  const hgt = lvl <= 1 ? 1.7 : lvl === 2 ? 2.3 : 2.6 + (lvl - 3) * 0.4;
  const w = lvl >= 4 ? 1.5 : 2.3;
  const ironM = metalTex();
  for (const s of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.userData.leaf = s;
    leaf.position.x = s * w;
    // Полотно и доски обвязки
    leaf.add(part(wbox(w, hgt, 0.14, 1.4), s < 0 ? 0x7a4e26 : 0x84552a, { pos: [-s * w * 0.5, hgt / 2, 0], map: wood, outline: false }));
    if (lvl <= 2) {
      // Поперечины и раскос буквой Z изнутри и снаружи
      for (const y of [0.35, hgt - 0.35]) leaf.add(beam(w - 0.06, 0.18, 0.08, DARK_WOOD, { pos: [-s * w * 0.5, y, 0.1], rot: [0, 0, 0] }));
      const dh = hgt - 0.7;
      const len = Math.hypot(w - 0.2, dh);
      leaf.add(beam(0.16, len, 0.07, DARK_WOOD, { pos: [-s * w * 0.5, hgt / 2, 0.1], rot: [0, 0, s * Math.atan2(w - 0.2, dh)] }));
      leaf.add(part(G.cone(0.05, 0.25, 5), 0x9a6a3a, { pos: [-s * w * 0.5, hgt + 0.1, 0], outline: false }));
    } else {
      for (const y of [0.4, hgt * 0.5, hgt - 0.4]) {
        // Кованая петля: полоса с завитком на конце
        leaf.add(part(G.box(w * 0.85, 0.12, 0.04), IRON, { pos: [-s * w * 0.42, y, 0.09], metal: 0.75, map: ironM, outline: false }));
        if (fine()) leaf.add(part(G.torus(0.09, 0.025, Math.PI * 1.5, 4, 10), IRON, { pos: [-s * w * 0.84, y + 0.04, 0.09], rot: [0, 0, s > 0 ? Math.PI : 0], metal: 0.75, outline: false }));
        const n = fine() ? 5 : 3;
        for (let i = 0; i < n; i++) leaf.add(part(G.sphere(0.035, 6, 4), 0x2a2a30, { pos: [-s * (0.12 + (i * w * 0.72) / (n - 1)), y, 0.12], metal: 0.8, outline: false }));
      }
      // Заклёпки по полю
      if (fine() && lvl >= 4) for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) leaf.add(part(G.sphere(0.03, 6, 4), 0x2a2a30, { pos: [-s * (0.3 + c * w * 0.28), 0.75 + r * (hgt - 1.3) / 3 + (hgt - 1.3) / 6, 0.09], metal: 0.8, outline: false }));
    }
    leaf.add(part(G.torus(0.1, 0.022, Math.PI * 2, 4, 12), IRON, { pos: [-s * w * 0.15, hgt * 0.45, 0.13], metal: 0.8, outline: false }));
    leaf.add(part(G.sphere(0.05, 6, 4), IRON, { pos: [-s * w * 0.15, hgt * 0.45 + 0.1, 0.11], metal: 0.8, outline: false }));
    if (lvl >= 5) {
      // Герб хозяина — на каждой створке
      const at = (z: number): [number, number, number] => [-s * w * 0.5, hgt * 0.64, z];
      const crest = plate('heater', [[-0.42, 0.45], [0.42, 0.45], [0.42, 0.05], [0, -0.55], [-0.42, 0.05]], 0.05, 0.015);
      leaf.add(part(crest, GOLD, { pos: at(0.14), scale: 0.98, metal: 0.85, outline: false }));
      leaf.add(part(crest, color, { pos: at(0.17), scale: 0.9, map: clothTex(), outline: false }));
      leaf.add(part(G.box(0.09, 0.55, 0.02), GOLD, { pos: at(0.2), metal: 0.85, outline: false }));
      leaf.add(part(G.box(0.46, 0.09, 0.02), GOLD, { pos: [-s * w * 0.5, hgt * 0.64 + 0.11, 0.2], metal: 0.85, outline: false }));
    }
    if (s > 0) {
      // Засов изнутри — на правой створке, в скобах: закрытый заходит за левую
      const bolt = new THREE.Group();
      bolt.userData.bolt = true;
      bolt.position.set(-w * 0.72, hgt * 0.5, -0.17);
      bolt.add(beam(w * 0.95, 0.17, 0.13, DARK_WOOD, {}));
      bolt.add(part(G.box(0.05, 0.2, 0.08), IRON, { pos: [w * 0.12, 0, -0.09], metal: 0.7, outline: false }));
      leaf.add(bolt);
      for (const x of [0.32, 0.86]) leaf.add(part(G.box(0.08, 0.28, 0.2), IRON, { pos: [-w * x, hgt * 0.5, -0.13], metal: 0.7, outline: false }));
    }
    g.add(leaf);
  }
  return g;
}

// ------------------------------------------------------------------ фигуры солдат

/** Пешие солдаты строятся в пропорциях героя и уменьшаются этим множителем. */
export const INF_K = 0.78;

export interface Rig {
  body: THREE.Group;
  legs: THREE.Group[];
  armL: THREE.Group;
  armR: THREE.Group;
  head: THREE.Group;
  torso: THREE.Group;
  /** Точки хвата в кистях (оружие, щит). */
  handL: THREE.Group;
  handR: THREE.Group;
  foreL: THREE.Group;
  /** Цвет кожи (для кулаков на древке). */
  skin: number;
  /** Колени (голени — дочерние кости бёдер) и локти. */
  knees: THREE.Group[];
  /** Лодыжки (стопы — дочерние кости голеней): стопа ставится на землю плашмя. */
  ankles: THREE.Group[];
  elbowL: THREE.Group;
  elbowR: THREE.Group;
}

export interface InfOpts {
  tunic: number;
  tunicMap?: THREE.Texture;
  sleeve: number;
  sleeveMap?: THREE.Texture;
  legs: number;
  boots: number;
  /** Сгиб локтей (левый, правый). */
  bend: [number, number];
  /** Разнообразие лиц: 0..1. */
  v: number;
  /** Подол туники или сюрко. */
  skirt?: number;
  /** Без лица (закрытый шлем). */
  helm?: boolean;
  /** Без волос на затылке (закрыты капюшоном или кольчугой). */
  bald?: boolean;
  /** Толщина древка в кулаке (левом, правом); 0 — раскрытая ладонь. */
  hold?: [number, number];
}

/** Радиус головы пехотинца на высоте y (под углом a от лица) — по нему ложатся края капюшона, кольчуги и волос. */
function headR(y: number, a: number): number {
  const c = Math.sqrt(Math.max(0, 1 - (y / 0.44) ** 2));
  const jaw = y < 0 ? Math.min(1, -y / 0.44) : 0;
  const x = 0.36 * c * (1 - 0.3 * jaw), z = (Math.abs(a) > Math.PI / 2 && Math.abs(a) < Math.PI * 1.5 ? 0.435 : 0.4) * c;
  return Math.max(0.17, (x * z) / Math.max(1e-4, Math.hypot(z * Math.sin(a), x * Math.cos(a))));
}

/**
 * Капюшон, кольчуга или волосы вокруг лица: оболочка по профилю [радиус, высота], края выреза загнуты к щекам —
 * иначе между тканью и лицом видно небо. open — половина выреза, cap — с этой высоты вырез смыкается надо лбом,
 * head — масштаб головы.
 */
export function cowl(key: string, prof: [number, number][], open: number, cap = 9, head = 1): THREE.BufferGeometry {
  const nu = seg(22);
  const nv = seg(10);
  const at = (t: number): [number, number] => {
    const k = Math.min(prof.length - 1.001, t * (prof.length - 1));
    const i = Math.floor(k);
    const f = k - i;
    return [prof[i][0] + (prof[i + 1][0] - prof[i][0]) * f, prof[i][1] + (prof[i + 1][1] - prof[i][1]) * f];
  };
  return sheet(`cowl|${key}|${nu}`, nu, nv, (u, v) => {
    const [r, y] = at(1 - v);
    const c = Math.min(1, Math.max(0, (y - cap) / 0.14));
    const op = open * (1 - c * c * (3 - 2 * c));
    // Колонки гуще у краёв выреза
    const w = u - Math.sin(u * Math.PI * 2) * 0.13;
    const a = op + (Math.PI * 2 - op * 2) * w;
    const e = Math.min(1, Math.min(w, 1 - w) / 0.05);
    const hug = (1 - Math.sqrt(e * (2 - e))) * (op / open);
    const hr = headR(y / head, a) * head;
    const R0 = y > -0.1 ? Math.max(r, hr + 0.02) : r;
    const R = R0 + (Math.min(R0, hr * 0.97) - R0) * hug;
    return [Math.sin(a) * R, y, Math.cos(a) * R];
  }, [4, 1.4], false);
}

/** Фартук: полотнище по груди, ремню и подолу, а не плоская доска перед телом. hw — полуширина. */
export function apron(key: string, hw: number, top: number, low: number): THREE.BufferGeometry {
  return sheet(`apron|${key}|${DETAIL.level}`, 8, 10, (u, v) => {
    const y = top + (low - top) * v;
    const x = (u * 2 - 1) * hw * (0.88 + 0.12 * v);
    const t = Math.min(1, Math.max(0, (0.12 - y) / 0.38));
    const rs = 0.29 + 0.075 * t;
    const skirt = 0.86 * Math.sqrt(Math.max(0, rs * rs - x * x)) + 0.02;
    const chest = Math.max(torsoFrontZ(x, y, 1, 1.08, 0), y < 0.2 ? 0.24 * Math.sqrt(Math.max(0, 1 - (x / 0.29) ** 2)) : 0) + 0.02;
    const k = Math.min(1, Math.max(0, (y - 0.06) / 0.1));
    return [x, y, skirt + (chest - skirt) * k + Math.sin(u * 14) * 0.004 * t];
  }, [2, 2.4]);
}

/** Кулак на древке предмета (ось древка — y кулака); у раскрытой ладони копьё «прилипало» бы к пальцам. */
export const fistOn = (ro: number, color: number, left: boolean, rot: [number, number, number], pos: [number, number, number] = [0, 0, 0]) =>
  part(gripShape(ro, 1.05), color, { pos, rot, scale: [left ? -1 : 1, 1, 1], rough: 0.6, outline: false });

/**
 * Пеший воин в пропорциях героя: бёдра, голени, сапоги; торс с ремнём и подолом; руки с локтями и кистями;
 * голова с лицом (глаза, нос, брови, иногда борода). Кости: ноги, торс, руки, голова.
 */
export function infantry(B: THREE.Group, o: InfOpts): Rig {
  const cloth = clothTex();
  const leather = leatherTex();
  const HIP = 0.97;
  const skin = SKINS[Math.floor(o.v * 97) % SKINS.length];
  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  const ankles: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.userData.anim = true;
    leg.position.set(s * 0.13, HIP, 0);
    leg.add(part(limb(0.11, 0.076, 0.45, 0.1), o.legs, { map: cloth, outline: false }));
    // Голень с сапогом сгибается в колене
    const knee = new THREE.Group();
    knee.userData.anim = true;
    knee.position.y = -0.45;
    leg.add(knee);
    knee.add(part(G.sphere(0.075, 8, 6), o.legs, { pos: [0, 0.01, 0.01], map: cloth, outline: false }));
    knee.add(part(limb(0.076, 0.056, 0.42, 0.2), o.legs, { map: cloth, outline: false }));
    knee.add(part(G.cyl(0.078, 0.07, 0.3, 10), o.boots, { pos: [0, -0.28, 0], map: leather, outline: false }));
    // Отворот голенища и ремешок с пряжкой
    knee.add(part(lathe('infcuff', [[0.078, 0], [0.092, 0.015], [0.096, 0.06], [0.09, 0.075]], 12), shade(o.boots, 0.8), { pos: [0, -0.15, 0], map: leather, outline: false }));
    knee.add(part(G.torus(0.074, 0.011, Math.PI * 2, 4, 12), shade(o.boots, 0.6), { pos: [0, -0.32, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
    if (fine()) knee.add(part(G.box(0.03, 0.026, 0.012), 0xc8a24a, { pos: [s * 0.055, -0.32, 0.05], rot: [0, s * 0.8, 0], metal: 0.8, outline: false }));
    // Стопа — своя кость в лодыжке: в шаге держится параллельно земле и отталкивается носком
    const ankle = new THREE.Group();
    ankle.userData.anim = true;
    ankle.position.y = -0.42;
    knee.add(ankle);
    ankle.add(part(footShape(1), o.boots, { map: leather, outline: false }));
    B.add(leg);
    legs.push(leg);
    knees.push(knee);
    ankles.push(ankle);
  }
  const torso = new THREE.Group();
  torso.userData.anim = true;
  torso.position.y = HIP;
  B.add(torso);
  torso.add(part(torsoShape(1, 1.08), o.tunic, { map: o.tunicMap ?? cloth, outline: false }));
  torso.add(part(G.cyl(0.272, 0.272, 0.09, 18), 0x4a3020, { pos: [0, 0.12, 0], scale: [1.03, 1, 0.84], map: leather, outline: false }));
  torso.add(part(G.box(0.1, 0.08, 0.03), GOLD, { pos: [0, 0.12, 0.235], metal: 0.85, outline: false }));
  torso.add(part(foldedSkirt(0.27, 0.34, 0.38, 9, 0.03), o.skirt ?? shade(o.tunic, 0.9), { pos: [0, -0.07, 0], scale: [1, 1, 0.86], map: cloth, outline: false }));
  // Кайма по подолу
  torso.add(part(skirtBand(0.27, 0.34, 0.38, 9, 0.03, 0.91, 1, 0, Math.PI * 2, 0.007), shade(o.skirt ?? shade(o.tunic, 0.9), 0.6), { pos: [0, -0.07, 0], scale: [1, 1, 0.86], outline: false }));
  // Поясная сумка
  torso.add(part(G.box(0.12, 0.13, 0.08), 0x6a4428, { pos: [-0.27, 0.04, 0.12], rot: [0, -0.8, 0], map: leather, outline: false }));
  // Шея, трапеции
  torso.add(part(G.cyl(0.075, 0.1, 0.2, 10), skin, { pos: [0, 0.8, 0], outline: false }));
  torso.add(part(G.sphere(0.16, 12, 8), o.tunic, { pos: [0, 0.72, -0.02], scale: [1.5, 0.45, 0.9], map: o.tunicMap ?? cloth, outline: false }));
  // Голова
  const head = new THREE.Group();
  head.userData.anim = true;
  head.position.y = 1.03;
  head.scale.setScalar(0.5);
  torso.add(head);
  if (!o.helm) {
    head.add(part(headShape('human'), skin, { rough: 0.6, outline: false }));
    for (const s of [-1, 1]) {
      head.add(part(earShape(), skin, { pos: [s * 0.355, 0, -0.03], rot: [0, s * 0.35, 0], outline: false }));
      head.add(part(G.sphere(0.055, 8, 6), 0xece6dc, { pos: [s * 0.14, 0.03, 0.34], scale: [1, 0.55, 0.45], outline: false }));
      head.add(part(G.sphere(0.03, 6, 5), 0x2a1a10, { pos: [s * 0.14, 0.03, 0.36], outline: false }));
      head.add(part(G.box(0.13, 0.03, 0.03), HAIRS[Math.floor(o.v * 13) % HAIRS.length], { pos: [s * 0.14, 0.12, 0.36], rot: [0, 0, s * -0.12], outline: false }));
    }
    head.add(part(noseShape(1), shade(skin, 0.92), { pos: [0, -0.01, 0.385], rot: [0.15, 0, 0], outline: false }));
    head.add(part(G.box(0.1, 0.022, 0.02), 0x6a2a1a, { pos: [0, -0.18, 0.37], outline: false }));
    const hair = HAIRS[Math.floor(o.v * 13) % HAIRS.length];
    if (o.v > 0.55) {
      // Окладистая борода и усы: сплошные, по форме подбородка
      const long = o.v > 0.8 ? 0.12 : 0;
      // Борода по нижней челюсти — от висков к подбородку, рот и щёки открыты
      head.add(part(lathe(`beard2${long}`, [[0.375, -0.12], [0.385, -0.24], [0.33, -0.37 - long * 0.5], [0.18, -0.49 - long], [0, -0.53 - long]], 14, -Math.PI * 0.5, Math.PI), hair, { pos: [0, 0, 0.015], map: hairTex(), outline: false }));
      head.add(part(G.capsule(0.035, 0.16), hair, { pos: [0, -0.11, 0.38], rot: [0, 0, Math.PI / 2], map: hairTex(), outline: false }));
    } else if (o.v > 0.3) head.add(part(G.capsule(0.03, 0.15), hair, { pos: [0, -0.12, 0.385], rot: [0, 0, Math.PI / 2], outline: false }));
    // Волосы из-под шлема на висках и затылке
    if (!o.bald) head.add(part(cowl('hair', [[0.36, -0.28], [0.405, -0.14], [0.425, 0.0], [0.415, 0.14], [0.36, 0.28], [0.2, 0.41], [0.001, 0.45]], Math.PI * 0.32, 0.1), hair, { map: hairTex(), outline: false }));
  }
  const arms: THREE.Group[] = [];
  const hands: THREE.Group[] = [];
  let foreL = new THREE.Group();
  let foreR = new THREE.Group();
  for (const [i, s] of [[0, -1], [1, 1]] as const) {
    const arm = new THREE.Group();
    arm.userData.anim = true;
    arm.position.set(s * 0.34, 0.6, 0);
    arm.rotation.z = s * 0.06;
    arm.add(part(limb(0.088, 0.066, 0.32, 0.16), o.sleeve, { map: o.sleeveMap ?? cloth, outline: false }));
    const elbow = new THREE.Group();
    elbow.userData.anim = true;
    elbow.position.y = -0.32;
    elbow.rotation.x = o.bend[i];
    arm.add(elbow);
    elbow.add(part(limb(0.066, 0.05, 0.3, 0.14), o.sleeve, { map: o.sleeveMap ?? cloth, outline: false }));
    elbow.add(part(G.torus(0.055, 0.016, Math.PI * 2, 4, 12), 0x5a3a22, { pos: [0, -0.27, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
    const held = fine() ? (o.hold?.[i] ?? 0) : 0;
    elbow.add(part(held ? palmStub(1) : handShape(1), skin, { pos: [0, -0.31, 0], rot: [0, s < 0 ? Math.PI : 0, 0], outline: false }));
    const hand = new THREE.Group();
    hand.userData.anim = true;
    hand.position.set(0, -0.38, 0.01);
    elbow.add(hand);
    torso.add(arm);
    arms.push(arm);
    hands.push(hand);
    if (s < 0) foreL = elbow;
    else foreR = elbow;
  }
  return { body: B, legs, armL: arms[0], armR: arms[1], head, torso, handL: hands[0], handR: hands[1], foreL, skin, knees, ankles, elbowL: foreL, elbowR: foreR };
}

/** Круглый щит: доски в цвет хозяина, железный обод, умбон, полоса-узор. */
function roundShield(color: number, r = 0.42): THREE.Group {
  const sh = new THREE.Group();
  sh.add(part(G.cyl(r, r, 0.05, 20), color, { rot: [Math.PI / 2, 0, 0], map: woodTex(), outline: false }));
  sh.add(part(G.torus(r - 0.01, 0.03, Math.PI * 2, 4, 22), IRON, { metal: 0.7, outline: false }));
  sh.add(part(G.halfSphere(0.1), 0xc7ced6, { pos: [0, 0, 0.025], rot: [Math.PI / 2, 0, 0], metal: 0.9, outline: false }));
  // Расписан шевроном светлой краской, по ободу — заклёпки
  const k = r / 0.42;
  sh.add(part(plate('shchev', [[-0.36, -0.12], [0, 0.2], [0.36, -0.12], [0.36, 0.02], [0, 0.32], [-0.36, 0.02]], 0.012, 0.003), 0xf0e8d8, { pos: [0, -0.08 * k, 0.03], scale: [k, k, 1], outline: false }));
  sh.add(part(G.torus(0.13, 0.012, Math.PI * 2, 4, 16), shade(color, 0.55), { pos: [0, 0, 0.03], outline: false }));
  if (fine()) for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    sh.add(part(G.sphere(0.016, 5, 4), 0xc7ced6, { pos: [Math.cos(a) * (r - 0.07), Math.sin(a) * (r - 0.07), 0.03], metal: 0.85, outline: false }));
  }
  return sh;
}

/** Меч в ножнах на поясе: ножны с оковкой, гарда, рукоять в обмотке, навершие. */
function scabbard(len = 0.55): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.cyl(0.036, 0.026, len, 8), 0x3a2414, { pos: [0, -len / 2, 0], scale: [1, 1, 0.55], map: leatherTex(), outline: false }));
  g.add(part(G.cone(0.03, 0.07, 8), IRON, { pos: [0, -len - 0.03, 0], rot: [Math.PI, 0, 0], scale: [1, 1, 0.55], metal: 0.8, outline: false }));
  g.add(part(G.cyl(0.04, 0.04, 0.04, 8), IRON, { pos: [0, -0.02, 0], scale: [1, 1, 0.6], metal: 0.8, outline: false }));
  g.add(part(block(0.2, 0.03, 0.04, 0.008), IRON, { pos: [0, 0.015, 0], metal: 0.85, outline: false }));
  g.add(part(G.cyl(0.022, 0.024, 0.13, 6), 0x2a1a10, { pos: [0, 0.095, 0], map: leatherTex(), outline: false }));
  g.add(part(G.sphere(0.036, 8, 6), IRON, { pos: [0, 0.175, 0], scale: [1, 0.8, 0.8], metal: 0.85, outline: false }));
  return g;
}

/** Копейщик: стёганка, сюрко в цвет хозяина с гербом, кольчужный капюшон и шлем-шапель, круглый щит, копьё. */
function buildSpearman(B: THREE.Group, color: number, v = Math.random()): Rig {
  const r = infantry(B, { tunic: color, sleeve: 0xc8b48a, sleeveMap: quiltTex(), legs: 0x5a4a3a, boots: 0x3a2a1e, bend: [-0.35, -0.3], v, bald: true, hold: [0, 0.03], skirt: shade(color, 0.85) });
  // Герб на груди
  r.torso.add(part(plate('emb', [[0, 0.14], [0.11, 0], [0, -0.14], [-0.11, 0]], 0.02, 0.005), GOLD, { pos: [0, 0.48, 0.255], metal: 0.8, outline: false }));
  // Наплечники
  for (const s of [-1, 1]) r.torso.add(part(G.halfSphere(0.12), STEEL, { pos: [s * 0.34, 0.66, 0], scale: [1.1, 0.7, 1.1], rot: [0, 0, s * -0.3], metal: 0.8, map: metalTex(), outline: false }));
  // Кольчужный капюшон и шапель
  r.head.add(part(cowl('coif', [[0.33, -0.5], [0.4, -0.34], [0.435, -0.15], [0.44, 0.02], [0.425, 0.17], [0.33, 0.32], [0.14, 0.43], [0.001, 0.46]], Math.PI * 0.27, 0.12), CHAIN, { map: chainTex(), metal: 0.7, outline: false }));
  const hv = Math.floor(v * 7) % 3;
  if (hv === 0) {
    // Шапель с широкими полями
    r.head.add(part(lathe('kettle', [[0.62, 0.04], [0.6, 0.08], [0.46, 0.14], [0.44, 0.3], [0.36, 0.45], [0.18, 0.54], [0, 0.56]], 18), STEEL, { pos: [0, 0.06, 0], metal: 0.85, map: metalTex(), outline: false }));
    r.head.add(part(G.torus(0.45, 0.02, Math.PI * 2, 4, 20), shade(STEEL, 0.8), { pos: [0, 0.22, 0], rot: [Math.PI / 2, 0, 0], metal: 0.8, outline: false }));
  } else if (hv === 1) {
    // Остроконечный шлем с наносником и клёпаными полосами
    r.head.add(part(lathe('nasal', [[0.47, 0.06], [0.47, 0.14], [0.44, 0.32], [0.32, 0.5], [0.14, 0.64], [0, 0.7]], 16), STEEL, { metal: 0.85, map: metalTex(), outline: false }));
    r.head.add(part(G.torus(0.47, 0.025, Math.PI * 2, 4, 20), shade(STEEL, 0.75), { pos: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0], metal: 0.8, outline: false }));
    r.head.add(part(G.box(0.07, 0.3, 0.05), shade(STEEL, 0.85), { pos: [0, -0.04, 0.46], metal: 0.85, outline: false }));
    if (fine()) for (let i = 0; i < 4; i++) r.head.add(part(G.box(0.04, 0.5, 0.03), shade(STEEL, 0.7), { pos: [Math.sin((i * Math.PI) / 2) * 0.36, 0.36, Math.cos((i * Math.PI) / 2) * 0.36], rot: [Math.cos((i * Math.PI) / 2) * -0.62, 0, Math.sin((i * Math.PI) / 2) * 0.62], metal: 0.8, outline: false }));
  } else {
    // Круглый шлем-цервельер с назатыльником и плюмажем-кисточкой в цвет хозяина
    r.head.add(part(lathe('cerv', [[0.475, 0.1], [0.47, 0.16], [0.44, 0.3], [0.33, 0.46], [0.16, 0.55], [0, 0.57]], 16), STEEL, { metal: 0.88, map: metalTex(), outline: false }));
    r.head.add(part(lathe('cervNeck', [[0.475, 0.12], [0.465, -0.08], [0.5, -0.3], [0.49, -0.34]], 14, Math.PI * 0.6, Math.PI * 0.8), STEEL, { side: THREE.DoubleSide, metal: 0.85, map: metalTex(), outline: false }));
    r.head.add(part(G.cyl(0.035, 0.05, 0.12, 8), GOLD, { pos: [0, 0.6, 0], metal: 0.85, outline: false }));
    r.head.add(part(strands('cervPlume', 6, 0.3, 0.04, 0.15, { fan: 0.3, curl: 0.3 }), color, { pos: [0, 0.66, -0.02], rot: [-2.6, 0, 0], map: clothTex(), outline: false }));
  }
  // Меч в ножнах у левого бедра
  const sc = scabbard();
  sc.position.set(-0.3, 0.1, 0.06);
  sc.rotation.set(0.45, 0, -0.12);
  r.torso.add(sc);
  // Щит на левом предплечье — лицом вперёд
  const sh = roundShield(color);
  sh.position.set(-0.13, -0.3, 0.2);
  sh.rotation.set(0.95, -0.25, 0);
  r.foreL.add(sh);
  // Копьё
  const sp = new THREE.Group();
  sp.add(part(G.cyl(0.026, 0.03, 2.7, 6), 0x8a6a3a, { pos: [0, 0, 0.45], rot: [Math.PI / 2, 0, 0], map: woodTex(), outline: false }));
  sp.add(part(G.cyl(0.035, 0.028, 0.16, 6), IRON, { pos: [0, 0, 1.82], rot: [Math.PI / 2, 0, 0], metal: 0.8, outline: false }));
  sp.add(part(blade(0.42, 0.11, 0.025, { leaf: 0.45, taper: 0.5, tip: 0.14 }), 0xd6dde3, { pos: [0, 0, 1.88], rot: [Math.PI / 2, -Math.PI / 2, 0], metal: 0.95, outline: false }));
  if (fine()) sp.add(part(strands('tassel', 6, 0.14, 0.012, 0.05), color, { pos: [0, 0, 1.78], outline: false }));
  if (fine()) sp.add(fistOn(0.03, r.skin, false, [Math.PI / 2, 0, 0]));
  sp.rotation.x = 0.62;
  r.handR.add(sp);
  // Стоит «вольно»: копьё стоймя, щит у бедра (боевую стойку задаёт UnitModel)
  r.armR.rotation.x = -0.25;
  r.elbowR.rotation.x = -1.2;
  r.handR.rotation.x = -0.74;
  r.armL.rotation.x = -0.45;
  r.elbowL.rotation.x = -0.5;
  return r;
}

/** Лучник: кожаная куртка, капюшон и короткая накидка в цвет хозяина, наручь, колчан со стрелами, длинный лук. */
function buildBowman(B: THREE.Group, color: number, v = Math.random()): Rig {
  const r = infantry(B, { tunic: 0x7a5230, tunicMap: leatherTex(), sleeve: 0x5a6a3a, legs: 0x4a4a32, boots: 0x4a3222, bend: [-0.05, -1.25], v, bald: true, hold: [0.034, 0], skirt: 0x5a6a3a });
  // Шнуровка куртки
  if (fine()) for (let i = 0; i < 4; i++) r.torso.add(part(G.box(0.1, 0.012, 0.012), 0xd8c8a0, { pos: [0, 0.25 + i * 0.1, 0.25], rot: [0, 0, (i % 2 ? 1 : -1) * 0.4], outline: false }));
  // Капюшон с длинным хвостом и накидка на плечи
  r.head.add(part(cowl('hood', [[0.35, -0.48], [0.43, -0.27], [0.455, 0.0], [0.45, 0.16]], Math.PI * 0.29), color, { map: clothTex(), outline: false }));
  r.head.add(part(lathe('hoodTop', [[0.45, 0.1], [0.45, 0.2], [0.35, 0.38], [0.16, 0.49], [0, 0.51]], 16), color, { map: clothTex(), outline: false }));
  r.head.add(part(tube('liripipe', [[0, 0.4, -0.3], [0, 0.2, -0.55], [0, -0.2, -0.62], [0, -0.6, -0.55]], 0.09, 0.03, 6, 10), color, { map: clothTex(), outline: false }));
  // Короткая оплечье-пелерина с фестонами по краю (ложится на плечи, а не торчит конусом)
  r.torso.add(part(foldedSkirt(0.2, 0.39, 0.24, 12, 0.03), color, { pos: [0, 0.69, -0.01], scale: [1, 1, 0.86], map: clothTex(), outline: false }));
  r.torso.add(part(skirtBand(0.2, 0.39, 0.24, 12, 0.03, 0.88, 1, 0, Math.PI * 2, 0.007), shade(color, 0.7), { pos: [0, 0.69, -0.01], scale: [1, 1, 0.86], outline: false }));
  if (fine()) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    r.torso.add(part(G.cone(0.045, 0.07, 4), color, { pos: [Math.sin(a) * 0.385, 0.535, Math.cos(a) * 0.385 * 0.86 - 0.01], rot: [Math.PI, a, 0], map: clothTex(), outline: false }));
  }
  // Колчан со стрелами за спиной
  const q = new THREE.Group();
  q.add(part(G.cyl(0.09, 0.075, 0.62, 10), 0x6a4428, { map: leatherTex(), outline: false }));
  q.add(part(G.torus(0.09, 0.015, Math.PI * 2, 4, 12), 0xc8a24a, { pos: [0, 0.3, 0], rot: [Math.PI / 2, 0, 0], metal: 0.8, outline: false }));
  for (let i = 0; i < 5; i++) {
    const x = ((i % 3) - 1) * 0.04;
    const z = (Math.floor(i / 3) - 0.5) * 0.04;
    q.add(part(G.cyl(0.008, 0.008, 0.2, 4), 0xc8a070, { pos: [x, 0.4, z], outline: false }));
    q.add(part(G.box(0.05, 0.1, 0.005), i % 2 ? 0xeeeeee : color, { pos: [x, 0.47, z], outline: false }));
  }
  q.position.set(0.12, 0.45, -0.26);
  q.rotation.set(0.15, 0, -0.35);
  r.torso.add(q);
  // Наручь на левой руке с ремешками
  r.foreL.add(part(G.cyl(0.07, 0.06, 0.16, 10), 0x6a4428, { pos: [0, -0.18, 0], map: leatherTex(), outline: false }));
  for (const y of [-0.13, -0.23]) r.foreL.add(part(G.torus(0.068, 0.008, Math.PI * 2, 4, 12), 0x3a2414, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  // Нож в ножнах на правом бедре
  const kn = scabbard(0.28);
  kn.position.set(0.3, 0.06, 0.04);
  kn.rotation.set(0.25, 0, 0.18);
  kn.scale.setScalar(0.8);
  r.torso.add(kn);
  // Длинный лук в левой руке, тетива к лучнику
  const bow = new THREE.Group();
  bow.add(part(tube('longbow', [[0, -0.78, -0.22], [0, -0.45, -0.04], [0, 0, 0.03], [0, 0.45, -0.04], [0, 0.78, -0.22]], 0.024, 0.024, 6, 16), 0x6a4024, { outline: false }));
  bow.add(part(G.cyl(0.032, 0.032, 0.14, 8), 0x3a2414, { map: leatherTex(), outline: false }));
  for (const sy of [-1, 1]) bow.add(part(tube(`string${sy}`, [[0, sy * 0.78, -0.22], [0, 0, -0.4]], 0.005, 0.005, 3, 2), 0xeeeeee, { outline: false }));
  if (fine()) bow.add(fistOn(0.034, r.skin, true, [0, 0, 0]));
  bow.rotation.x = 1.4;
  r.handL.add(bow);
  // Стрела на тетиве — кость у лука: после выстрела «исчезает» (кость сжимается), к новому выстрелу появляется
  const arrow = new THREE.Group();
  arrow.userData.anim = true;
  arrow.add(part(G.cyl(0.009, 0.009, 0.72, 4), 0xc8a070, { pos: [0, 0, -0.04], rot: [Math.PI / 2, 0, 0], outline: false }));
  arrow.add(part(G.cone(0.022, 0.07, 4), 0x8a8e96, { pos: [0, 0, 0.35], rot: [Math.PI / 2, 0, 0], metal: 0.8, outline: false }));
  for (let i = 0; i < 3; i++) arrow.add(part(G.box(0.004, 0.035, 0.1), i ? 0xeeeeee : color, { pos: [Math.sin((i * Math.PI * 2) / 3) * 0.015, Math.cos((i * Math.PI * 2) / 3) * 0.015, -0.34], rot: [0, 0, (-i * Math.PI * 2) / 3], outline: false }));
  arrow.position.set(0.03, 0, 0);
  arrow.rotation.x = 1.4;
  arrow.name = 'arrow';
  r.handL.add(arrow);
  // Стоит «вольно»: лук опущен
  r.armL.rotation.x = -0.45;
  r.elbowL.rotation.x = -0.35;
  r.armR.rotation.x = -0.15;
  r.elbowR.rotation.x = -0.5;
  return r;
}

/** Рыцарь на коне: боевой конь с попоной и налобником, всадник в латах и сюрко, топфхельм с плюмажем, каплевидный щит и меч. */
function buildKnight(B: THREE.Group, color: number, legs: THREE.Group[], lows: THREE.Group[] = []): { armR: THREE.Group; armL: THREE.Group; head: THREE.Group; neck: THREE.Group; hhead: THREE.Group; rider: THREE.Group; tail: THREE.Group } {
  const horse = 0x6a4a32;
  const mane = 0x2a1a10;
  const hide = hideTex();
  const cloth = clothTex();
  // Туловище коня: бочка, круп и грудь
  B.add(part(lathe('horse', [[0, -0.84], [0.2, -0.8], [0.33, -0.64], [0.37, -0.42], [0.35, -0.12], [0.33, 0.12], [0.36, 0.4], [0.33, 0.62], [0.2, 0.78], [0, 0.82]], 18), horse, { pos: [0, 1.15, 0], rot: [Math.PI / 2, 0, 0], scale: [0.82, 1, 1], map: hide, outline: false }));
  B.add(part(G.sphere(0.34, 14, 10), horse, { pos: [0, 1.2, -0.5], scale: [0.86, 0.95, 1.05], map: hide, outline: false }));
  B.add(part(G.sphere(0.32, 14, 10), horse, { pos: [0, 1.17, 0.48], scale: [0.8, 0.95, 1], map: hide, outline: false }));
  // Попона с золотой каймой
  B.add(part(foldedSkirt(0.43, 0.5, 0.55, 16, 0.035), color, { pos: [0, 1.0, -0.02], scale: [0.92, 1, 1.72], map: cloth, outline: false }));
  B.add(part(G.torus(0.5, 0.025, Math.PI * 2, 4, 28), GOLD, { pos: [0, 0.73, -0.02], rot: [Math.PI / 2, 0, 0], scale: [0.92, 1.72, 1], metal: 0.8, outline: false }));
  if (fine()) for (const s of [-1, 1]) {
    B.add(part(plate('kiteSmall', [[0, 0.16], [0.12, 0.12], [0.12, 0], [0, -0.18], [-0.12, 0], [-0.12, 0.12]], 0.02, 0.006), GOLD, { pos: [s * 0.44, 1.02, -0.1], rot: [0, s * Math.PI / 2, 0], metal: 0.8, outline: false }));
  }
  // Седло, стремена
  B.add(part(block(0.4, 0.08, 0.55, 0.02), 0x5a3a22, { pos: [0, 1.53, -0.05], map: leatherTex(), outline: false }));
  B.add(part(G.box(0.34, 0.16, 0.06), 0x5a3a22, { pos: [0, 1.57, -0.3], rot: [-0.3, 0, 0], map: leatherTex(), outline: false }));
  B.add(part(G.box(0.22, 0.12, 0.06), 0x5a3a22, { pos: [0, 1.58, 0.2], rot: [0.3, 0, 0], map: leatherTex(), outline: false }));
  // Шея и голова коня
  const neck = new THREE.Group();
  neck.userData.anim = true;
  neck.position.set(0, 1.3, 0.6);
  neck.add(part(limb(0.21, 0.13, 0.66, 0.08), horse, { rot: [Math.PI + 0.6, 0, 0], scale: [0.75, 1, 1], map: hide, outline: false }));
  // Голова коня — своя кость на макушке шеи: череп вдоль −y, морда, ноздри, глаза, уши, налобник и уздечка
  const hhead = new THREE.Group();
  hhead.userData.anim = true;
  hhead.position.set(0, 0.55, 0.36);
  hhead.rotation.x = -0.72;
  neck.add(hhead);
  hhead.add(part(limb(0.15, 0.09, 0.56, 0.05), horse, { scale: [0.7, 1, 0.95], map: hide, outline: false }));
  hhead.add(part(G.sphere(0.13, 12, 8), horse, { pos: [0, -0.06, -0.02], scale: [0.78, 1, 1.05], map: hide, outline: false }));
  hhead.add(part(G.sphere(0.1, 10, 8), shade(horse, 0.82), { pos: [0, -0.56, -0.01], scale: [0.8, 0.85, 1.1], outline: false }));
  // Нижняя челюсть и щёки
  hhead.add(part(G.sphere(0.1, 10, 8), horse, { pos: [0, -0.2, -0.07], scale: [0.95, 1.3, 0.8], map: hide, outline: false }));
  for (const s of [-1, 1]) {
    hhead.add(part(G.sphere(0.034, 8, 6), 0x0a0806, { pos: [s * 0.1, -0.14, 0.05], outline: false }));
    hhead.add(part(G.sphere(0.012, 5, 4), 0xffffff, { pos: [s * 0.122, -0.13, 0.07], outline: false }));
    hhead.add(part(G.cone(0.045, 0.18, 6), horse, { pos: [s * 0.065, 0.1, -0.02], rot: [-0.25, 0, s * -0.3], map: hide, outline: false }));
    hhead.add(part(G.cone(0.025, 0.12, 5), 0x3a2416, { pos: [s * 0.065, 0.09, 0.0], rot: [-0.25, 0, s * -0.3], outline: false }));
    hhead.add(part(G.sphere(0.022, 6, 4), 0x0a0806, { pos: [s * 0.045, -0.64, 0.04], outline: false }));
    // Кольца удил
    hhead.add(part(G.torus(0.035, 0.008, Math.PI * 2, 4, 10), IRON, { pos: [s * 0.075, -0.52, -0.05], rot: [0, Math.PI / 2, 0], metal: 0.8, outline: false }));
  }
  // Налобник (шанфрон) на лицевой стороне, оголовье
  hhead.add(part(plate('chanfron', [[-0.09, 0.08], [0.09, 0.08], [0.07, -0.3], [0.035, -0.44], [-0.035, -0.44], [-0.07, -0.3]], 0.02, 0.006), STEEL, { pos: [0, -0.04, 0.085], rot: [0.06, 0, 0], metal: 0.88, map: metalTex(), outline: false }));
  hhead.add(part(G.cone(0.025, 0.1, 6), GOLD, { pos: [0, -0.02, 0.11], rot: [Math.PI / 2, 0, 0], metal: 0.85, outline: false }));
  hhead.add(part(G.torus(0.1, 0.012, Math.PI * 2, 4, 14), 0x3a2414, { pos: [0, -0.02, 0], rot: [Math.PI / 2, 0, 0], scale: [0.85, 1.1, 1], outline: false }));
  hhead.add(part(G.torus(0.085, 0.011, Math.PI * 2, 4, 14), 0x3a2414, { pos: [0, -0.47, 0.0], rot: [Math.PI / 2, 0, 0], scale: [0.95, 1.15, 1], outline: false }));
  for (const s of [-1, 1]) neck.add(part(tube(`rein${s}`, [[s * 0.08, 0.14, 0.72], [s * 0.15, 0.15, 0.35], [s * 0.16, 0.3, -0.05]], 0.008, 0.008, 3, 6), 0x3a2414, { outline: false }));
  // Грива
  if (fine()) for (let i = 0; i < 5; i++) {
    const t = i / 4;
    neck.add(part(strands('mane', 7, 0.2, 0.025, 0.1, { fan: 0.15, curl: 0.1 }), mane, { pos: [-0.05, 0.08 + t * 0.48, -0.08 + t * 0.32], rot: [0, 0, -0.5], outline: false }));
  } else neck.add(part(G.box(0.05, 0.5, 0.18), mane, { pos: [-0.02, 0.32, 0.06], rot: [0.6, 0, 0], outline: false }));
  hhead.add(part(strands('forelock', 5, 0.14, 0.02, 0.08), mane, { pos: [0, 0.07, 0.07], rot: [0.5, 0, 0], outline: false }));
  B.add(neck);
  // Хвост — своя кость у репицы: на ходу приподнимается и покачивается, на месте помахивает
  const tail = new THREE.Group();
  tail.userData.anim = true;
  tail.position.set(0, 1.3, -0.82);
  tail.add(part(tube('tail', [[0, 0, 0], [0, -0.08, -0.18], [0, -0.35, -0.28], [0, -0.68, -0.24]], 0.085, 0.03, 6, 10), mane, { outline: false }));
  if (fine()) tail.add(part(strands('tailEnd', 8, 0.3, 0.025, 0.12, { fan: 0.15 }), mane, { pos: [0, -0.6, -0.24], outline: false }));
  B.add(tail);
  // Нагрудник коня (пейтраль) с золотым кантом и умбоном
  B.add(part(lathe('peytral', [[0.35, 0.16], [0.375, 0.02], [0.37, -0.12], [0.34, -0.24]], 12, -1.05, 2.1), STEEL, { pos: [0, 1.04, 0.47], scale: [0.86, 1, 1], metal: 0.85, map: metalTex(), outline: false, side: THREE.DoubleSide }));
  B.add(part(G.torus(0.35, 0.014, 2.1, 4, 14), GOLD, { pos: [0, 0.8, 0.47], rot: [Math.PI / 2, 0, Math.PI / 2 - 1.05], scale: [0.86, 1, 1], metal: 0.85, outline: false }));
  B.add(part(G.sphere(0.045, 8, 6), GOLD, { pos: [0, 1.06, 0.85], scale: [1, 1, 0.6], metal: 0.85, outline: false }));
  // Ноги: бедро, пясть, щётка над копытом, копыто
  for (const [x, z] of [[-0.19, 0.46], [0.19, 0.46], [-0.19, -0.5], [0.19, -0.5]]) {
    const hind = z < 0;
    const leg = new THREE.Group();
    leg.userData.anim = true;
    leg.position.set(x, 0.92, z);
    leg.add(part(limb(hind ? 0.14 : 0.12, 0.068, 0.44, 0.18), horse, { map: hide, outline: false }));
    // Пясть с копытом — своя кость: нога сгибается в запястье (скакательном суставе)
    const low = new THREE.Group();
    low.userData.anim = true;
    low.position.set(0, -0.44, hind ? -0.03 : 0);
    leg.add(low);
    low.add(part(G.sphere(0.066, 8, 6), horse, { map: hide, outline: false }));
    low.add(part(limb(0.058, 0.05, 0.34, 0.05), horse, { map: hide, outline: false }));
    low.add(part(G.sphere(0.065, 8, 6), shade(horse, 0.9), { pos: [0, -0.34, 0], outline: false }));
    if (fine()) low.add(part(G.cone(0.08, 0.1, 8), 0xe8dcc8, { pos: [0, -0.38, 0], rot: [Math.PI, 0, 0], outline: false }));
    low.add(part(G.cyl(0.065, 0.085, 0.1, 10), 0x2a2420, { pos: [0, -0.43, 0.01], outline: false }));
    B.add(leg);
    legs.push(leg);
    lows.push(low);
  }
  // Всадник в пропорциях героя
  const rider = new THREE.Group();
  rider.userData.anim = true;
  rider.position.set(0, 1.66, -0.05);
  rider.scale.setScalar(0.8);
  B.add(rider);
  const steel = metalTex();
  rider.add(part(torsoShape(1, 1.08), STEEL, { map: steel, metal: 0.8, outline: false }));
  rider.add(part(torsoShape(1.04, 1.14), color, { pos: [0, -0.02, 0], scale: [1, 0.86, 1], map: cloth, outline: false }));
  rider.add(part(foldedSkirt(0.3, 0.44, 0.42, 12, 0.03), color, { pos: [0, -0.12, 0], scale: [1, 1, 0.9], map: cloth, outline: false }));
  rider.add(part(G.cyl(0.272, 0.272, 0.08, 18), 0x3a2414, { pos: [0, 0.1, 0], scale: [1.07, 1, 0.9], map: leatherTex(), outline: false }));
  // Крест на сюрко
  rider.add(part(G.box(0.08, 0.34, 0.02), GOLD, { pos: [0, 0.44, 0.27], metal: 0.8, outline: false }));
  rider.add(part(G.box(0.26, 0.08, 0.02), GOLD, { pos: [0, 0.5, 0.27], metal: 0.8, outline: false }));
  for (const s of [-1, 1]) rider.add(part(G.halfSphere(0.13), STEEL, { pos: [s * 0.34, 0.66, 0], scale: [1.1, 0.7, 1.1], rot: [0, 0, s * -0.35], metal: 0.85, map: steel, outline: false }));
  rider.add(part(G.cyl(0.13, 0.16, 0.14, 12), STEEL, { pos: [0, 0.8, 0], metal: 0.85, map: steel, outline: false }));
  // Ноги в латах вдоль боков коня
  for (const s of [-1, 1]) {
    rider.add(part(tube(`kthigh2${s}`, [[s * 0.17, 0, 0.02], [s * 0.42, -0.12, 0.3], [s * 0.55, -0.2, 0.42]], 0.11, 0.08, 8, 6), STEEL, { map: steel, metal: 0.8, outline: false }));
    rider.add(part(G.sphere(0.09, 8, 6), STEEL, { pos: [s * 0.55, -0.2, 0.44], metal: 0.85, outline: false }));
    rider.add(part(tube(`kshin2${s}`, [[s * 0.55, -0.2, 0.42], [s * 0.58, -0.48, 0.3], [s * 0.6, -0.72, 0.2]], 0.075, 0.06, 8, 6), STEEL, { map: steel, metal: 0.8, outline: false }));
    rider.add(part(footShape(0.95), STEEL, { pos: [s * 0.6, -0.74, 0.18], metal: 0.8, outline: false }));
    // Стремя на путлище от седла
    rider.add(part(tube(`stirstrap${s}`, [[s * 0.33, -0.16, -0.02], [s * 0.5, -0.5, 0.1], [s * 0.6, -0.8, 0.16]], 0.014, 0.014, 3, 4), 0x3a2414, { outline: false }));
    rider.add(part(G.torus(0.075, 0.014, Math.PI * 2, 4, 10), IRON, { pos: [s * 0.6, -0.83, 0.18], rot: [0, Math.PI / 2, 0], scale: [1, 0.7, 1], metal: 0.85, outline: false }));
  }
  // Топфхельм с прорезью и плюмажем
  const head = new THREE.Group();
  head.userData.anim = true;
  head.position.y = 1.0;
  head.scale.setScalar(0.43);
  head.add(part(lathe('greathelm', [[0.4, -0.5], [0.44, -0.3], [0.45, 0.0], [0.44, 0.22], [0.4, 0.38], [0.22, 0.46], [0, 0.47]], 18), STEEL, { metal: 0.9, map: steel, outline: false }));
  head.add(part(G.box(0.62, 0.05, 0.06), 0x101014, { pos: [0, 0.06, 0.42], outline: false }));
  head.add(part(G.box(0.07, 0.6, 0.04), shade(STEEL, 0.85), { pos: [0, -0.1, 0.44], metal: 0.85, outline: false }));
  if (fine()) for (let i = 0; i < 6; i++) head.add(part(G.sphere(0.018, 5, 4), 0x101014, { pos: [0.12 + (i % 3) * 0.06, -0.12 - Math.floor(i / 3) * 0.07, 0.42], outline: false }));
  head.add(part(G.torus(0.45, 0.025, Math.PI * 2, 4, 20), GOLD, { pos: [0, 0.3, 0], rot: [Math.PI / 2, 0, 0], metal: 0.85, outline: false }));
  head.add(part(G.cyl(0.05, 0.07, 0.14, 8), GOLD, { pos: [0, 0.5, 0], metal: 0.85, outline: false }));
  head.add(part(strands('plume', 9, 0.55, 0.05, 0.3, { fan: 0.3, curl: 0.4 }), color, { pos: [0, 0.56, 0], rot: [-2.5, 0, 0], map: cloth, outline: false }));
  rider.add(head);
  // Левая рука держит поводья, щит на предплечье
  const armL = new THREE.Group();
  armL.userData.anim = true;
  armL.position.set(-0.34, 0.6, 0);
  armL.rotation.x = -0.7;
  armL.add(part(limb(0.09, 0.068, 0.32, 0.16), STEEL, { map: steel, metal: 0.8, outline: false }));
  const elL = new THREE.Group();
  elL.position.y = -0.32;
  elL.rotation.x = -0.6;
  elL.add(part(limb(0.068, 0.052, 0.3, 0.12), STEEL, { map: steel, metal: 0.8, outline: false }));
  elL.add(part(handShape(1.1), 0x5a5a62, { pos: [0, -0.31, 0], rot: [0, Math.PI, 0], metal: 0.7, outline: false }));
  const kite = plate('kite', [[0, 0.48], [0.26, 0.4], [0.28, 0.05], [0, -0.58], [-0.28, 0.05], [-0.26, 0.4]], 0.05, 0.012);
  const sh = new THREE.Group();
  sh.add(part(kite, GOLD, { scale: [1.07, 1.05, 1], metal: 0.85, outline: false }));
  sh.add(part(kite, color, { pos: [0, 0, 0.02], map: woodTex(), outline: false }));
  sh.add(part(G.box(0.08, 0.7, 0.02), 0xf0e8d8, { pos: [0, -0.04, 0.05], outline: false }));
  sh.add(part(G.box(0.4, 0.08, 0.02), 0xf0e8d8, { pos: [0, 0.18, 0.05], outline: false }));
  sh.position.set(-0.14, -0.1, 0.02);
  sh.rotation.set(1.3, -1.0, 0);
  elL.add(sh);
  armL.add(elL);
  rider.add(armL);
  // Правая рука с мечом
  const armR = new THREE.Group();
  armR.userData.anim = true;
  armR.position.set(0.34, 0.6, 0);
  armR.add(part(limb(0.09, 0.068, 0.32, 0.16), STEEL, { map: steel, metal: 0.8, outline: false }));
  const elR = new THREE.Group();
  elR.position.y = -0.32;
  elR.rotation.x = -0.6;
  elR.add(part(limb(0.068, 0.052, 0.3, 0.12), STEEL, { map: steel, metal: 0.8, outline: false }));
  elR.add(part(handShape(1.1), 0x5a5a62, { pos: [0, -0.31, 0], metal: 0.7, outline: false }));
  const sword = new THREE.Group();
  sword.add(part(blade(1.05, 0.085, 0.024, { taper: 0.6, tip: 0.16 }), 0xdde4ec, { pos: [0, 0.12, 0], metal: 0.95, outline: false }));
  sword.add(part(block(0.36, 0.05, 0.06, 0.012), GOLD, { pos: [0, 0.1, 0], metal: 0.85, outline: false }));
  sword.add(part(G.cyl(0.026, 0.026, 0.2, 6), 0x3a2414, { pos: [0, -0.02, 0], map: leatherTex(), outline: false }));
  sword.add(part(G.sphere(0.045, 8, 6), GOLD, { pos: [0, -0.14, 0], metal: 0.85, outline: false }));
  sword.position.set(0, -0.38, 0.02);
  // Кромкой вперёд, а не плашмя
  sword.rotation.set(1.4, -Math.PI / 2, 0);
  elR.add(sword);
  armR.add(elR);
  armR.rotation.x = -0.3;
  rider.add(armR);
  return { armR, armL, head, neck, hhead, rider, tail };
}

/** Катапульта на колёсах: рама на брусьях с фаской, колёса со спицами и ободом, жгут у оси, ложка с камнем, ворот, вымпел. */
function buildCatapult(B: THREE.Group, color: number, wheels: THREE.Group[]): THREE.Group {
  const wood = woodTex();
  for (const s of [-1, 1]) B.add(beam(0.16, 0.22, 2.3, BEAM, { pos: [s * 0.55, 0.55, 0] }));
  for (const z of [-0.95, 0, 0.95]) B.add(beam(0.14, 0.14, 1.26, BEAM, { pos: [0, 0.6, z], rot: [0, Math.PI / 2, 0] }));
  for (const s of [-1, 1]) for (const z of [-0.78, 0.78]) {
    const w = new THREE.Group();
    w.userData.anim = true;
    w.position.set(s * 0.74, 0.42, z);
    w.add(part(G.cyl(0.42, 0.42, 0.1, 16), WOOD, { rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
    w.add(part(G.torus(0.41, 0.035, Math.PI * 2, 4, 18), IRON, { rot: [0, Math.PI / 2, 0], metal: 0.7, outline: false }));
    w.add(part(G.cyl(0.1, 0.1, 0.18, 10), DARK_WOOD, { rot: [0, 0, Math.PI / 2], outline: false }));
    for (let k = 0; k < (fine() ? 4 : 2); k++) w.add(part(G.box(0.05, 0.74, 0.06), DARK_WOOD, { pos: [s * 0.03, 0, 0], rot: [(k * Math.PI) / (fine() ? 4 : 2), 0, 0], outline: false }));
    B.add(w);
    wheels.push(w);
  }
  // Стойки с раскосами и перекладина-упор с подушкой
  for (const s of [-1, 1]) {
    B.add(beam(0.13, 0.13, 1.1, WOOD, { pos: [s * 0.45, 1.15, 0.38], rot: [Math.PI / 2, 0, 0] }));
    B.add(beam(0.1, 0.1, 1.0, WOOD, { pos: [s * 0.45, 1.0, 0.0], rot: [Math.PI / 2 - 0.75, 0, 0] }));
  }
  B.add(beam(1.04, 0.16, 0.18, WOOD, { pos: [0, 1.68, 0.38] }));
  B.add(part(G.cyl(0.1, 0.1, 0.7, 8), 0x8a3a2a, { pos: [0, 1.68, 0.5], rot: [0, 0, Math.PI / 2], map: leatherTex(), outline: false }));
  // Скрученный жгут у оси
  B.add(part(G.cyl(0.18, 0.18, 0.9, 12), 0xb8a888, { pos: [0, 0.8, -0.45], rot: [0, 0, Math.PI / 2], outline: false }));
  if (fine()) for (let i = 0; i < 5; i++) B.add(part(G.torus(0.18, 0.02, Math.PI * 2, 4, 12), 0x9a8a6a, { pos: [-0.36 + i * 0.18, 0.8, -0.45], rot: [0, Math.PI / 2, 0], outline: false }));
  // Ворот сзади
  B.add(part(G.cyl(0.09, 0.09, 1.0, 10), WOOD, { pos: [0, 0.7, -1.05], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  for (const s of [-1, 1]) B.add(part(G.box(0.04, 0.4, 0.04), DARK_WOOD, { pos: [s * 0.55, 0.7, -1.05], outline: false }));
  const arm = new THREE.Group();
  arm.userData.anim = true;
  arm.position.set(0, 0.8, -0.45);
  arm.add(part(block(0.13, 0.15, 1.8, 0.02), 0x9a6a3a, { pos: [0, 0, -0.8], map: wood, outline: false }));
  arm.add(part(lathe('cup', [[0.0, -0.06], [0.22, -0.04], [0.27, 0.06], [0.24, 0.1]], 12), 0x6a4024, { pos: [0, 0.06, -1.7], map: wood, outline: false }));
  arm.add(part(G.dodeca(0.17), 0x8a8478, { pos: [0, 0.22, -1.7], map: stoneTex(), outline: false }));
  arm.rotation.x = 0.1;
  B.add(arm);
  // Вымпел и ящик со снарядами
  B.add(part(G.cyl(0.03, 0.03, 1.4, 5), DARK_WOOD, { pos: [-0.55, 1.3, -1.0], outline: false }));
  B.add(part(G.box(0.03, 0.32, 0.55), color, { pos: [-0.55, 1.82, -1.29], map: clothTex(), outline: false }));
  B.add(part(wbox(0.4, 0.25, 0.35, 0.8), 0x8a5a2b, { pos: [0.3, 0.8, 0.85], map: boardTex(), outline: false }));
  for (let i = 0; i < 3; i++) B.add(part(G.dodeca(0.09), 0x8a8478, { pos: [0.22 + i * 0.09, 0.97, 0.85], outline: false }));
  return arm;
}

/** Статичная фигура для строя в поселении (без склейки — её склеит сцена). */
export function soldierFigure(kind: 'spearman' | 'bowman' | 'knight' | 'catapult', color: number, v = Math.random()): THREE.Group {
  const B = new THREE.Group();
  if (kind === 'spearman') buildSpearman(B, color, v);
  else if (kind === 'bowman') buildBowman(B, color, v);
  else if (kind === 'knight') buildKnight(B, color, []);
  else buildCatapult(B, color, []);
  B.scale.setScalar(kind === 'catapult' ? 1 : kind === 'knight' ? 0.9 : 0.9 * INF_K);
  return B;
}

// ------------------------------------------------------------------ отряд или сооружение на поле боя

const STRUCT = new Set<MinionKind>(['tower', 'gate', 'treb']);
export const isUnitKind = (k: MinionKind) => k === 'spearman' || k === 'bowman' || k === 'knight' || k === 'catapult' || STRUCT.has(k);

/** Поза руки: поворот плеча (x, y, z) и сгиб локтя. */
type ArmPose = [number, number, number, number];
const sstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const mixPose = (a: ArmPose, b: ArmPose, k: number): ArmPose => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
// Лучник: правая рука по ходу выстрела — у колчана, у лука (накладывает стрелу), у щеки (натянул)
// (подобраны решением обратной кинематики: кисть у колчана за плечом, у тетивы, у подбородка, локоть в сторону)
const BOW_QUIVER: ArmPose = [-1.9, -0.9, 1.9, -1.7];
const BOW_NOCK: ArmPose = [-1.6, -0.9, -0.6, -1.1];
const BOW_DRAW: ArmPose = [-1.3, -1.1, 1.8, -2.1];
const BOW_LOOSE: ArmPose = [-1.3, -1.3, 2.0, -1.5];
const BOW_REST: ArmPose = [-0.15, 0, 0, -0.5];
/** Порядок ног коня (доли цикла) [перед-лев, перед-прав, зад-лев, зад-прав]: шаг — четыре такта,
 *  рысь — диагональные пары, галоп — зад-лев, зад-прав, перед-лев, перед-прав и фаза полёта. */
const KN_WALK = [0.25, 0.75, 0, 0.5];
const KN_TROT = [0, 0.5, 0.5, 0];
const KN_GAL = [0.3, 0.4, 0, 0.1];
const _lp: LegPose = { thigh: 0, knee: 0, ankle: 0 };

/**
 * Модель отряда или сооружения осады (тот же интерфейс, что у помощников призывателя).
 * Пехота шагает с коленями, в бою встаёт в стойку (копьё наперевес, щит перед собой; лучник — боком, лук поднят),
 * бьёт с замахом; вздрагивает от попаданий; гибнет по-настоящему: отшатывается, подгибает колени, падает навзничь
 * или ничком, подскакивает от удара о землю, лежит и уходит в землю. Конь рыцаря скачет с подгибанием ног и
 * заваливается на бок. Сооружения рушатся: створки ворот срываются и падают, башня трескается, оседает и
 * разваливается, требушет заваливается (обломки и пыль — engine/effects).
 */
export class UnitModel {
  readonly kind: MinionKind;
  readonly root = new THREE.Group();
  readonly height: number;
  /** Сооружение не поворачивается целиком — целится только стрелок или рычаг. */
  readonly fixed: boolean;
  private body = new THREE.Group();
  private legs: THREE.Group[] = [];
  private knees: THREE.Group[] = [];
  private wheels: THREE.Group[] = [];
  private armR: THREE.Group | null = null;
  private armL: THREE.Group | null = null;
  private elbowR: THREE.Group | null = null;
  private elbowL: THREE.Group | null = null;
  private handR: THREE.Group | null = null;
  private arrow: THREE.Object3D | null = null;
  private head: THREE.Group | null = null;
  private neck: THREE.Group | null = null;
  private hhead: THREE.Group | null = null;
  private tail: THREE.Group | null = null;
  private ankles: THREE.Group[] = [];
  /** Сглаженный бег (0 — шаг, 1 — бег) и скорость для частоты шага. */
  private run = 0;
  private spd = 0;
  private torso: THREE.Group | null = null;
  private lever: THREE.Group | null = null;
  private anim = newAnim();
  private leaves: THREE.Object3D[] = [];
  private t = Math.random() * 10;
  private walk = Math.random() * 6;
  private gait = 0;
  private fight = 0;
  private atkT = 9;
  private popT = 0;
  private appearT = 0;
  private aimRot = 0;
  private baseScale = 1;
  /** Как падает: −1 — навзничь, 1 — ничком; крен вбок. */
  private dieDir = Math.random() < 0.6 ? -1 : 1;
  private dieSide = (Math.random() - 0.5) * 0.6;
  private impactDone = false;
  /** Удар о землю при гибели (движок поднимает пыль и обломки и сбрасывает флаг). */
  impact = 0;
  dying = 0;

  /** x, z — где стоит сооружение (по нему башня понимает, куда «наружу»); lvl — уровень постройки хозяина. */
  constructor(kind: MinionKind, color: number, lvl: number, x = 0, z = 0) {
    this.kind = kind;
    this.fixed = STRUCT.has(kind);
    this.root.add(this.body);
    if (kind === 'tower') {
      const ang = Math.atan2(z - WALL_C.z, x - WALL_C.x);
      this.body.add(towerModel(Math.max(1, lvl), color, ang, this.anim));
      this.height = 5.6 + lvl * 0.2;
    } else if (kind === 'treb') {
      this.body.add(trebModel(Math.max(1, lvl), this.anim));
      this.lever = this.anim.arms[0] as THREE.Group;
      this.height = 3.4;
    } else if (kind === 'gate') {
      const g = gateModel(Math.max(1, lvl), color);
      g.position.z = -0.2;
      this.body.add(g);
      for (const o of g.children) if (o.userData.leaf !== undefined) this.leaves.push(o);
      this.height = lvl <= 1 ? 2.2 : 3.4;
    } else {
      this.root.add(blobShadow(kind === 'knight' ? 1.6 : kind === 'catapult' ? 2.2 : 0.9));
      if (kind === 'spearman') this.rig(buildSpearman(this.body, color));
      else if (kind === 'bowman') this.rig(buildBowman(this.body, color));
      else if (kind === 'knight') {
        const k = buildKnight(this.body, color, this.legs, this.knees);
        this.armR = k.armR;
        this.armL = k.armL;
        this.head = k.head;
        this.neck = k.neck;
        this.hhead = k.hhead;
        this.torso = k.rider;
        this.tail = k.tail;
        this.torso.userData.y = this.torso.position.y;
      } else this.lever = buildCatapult(this.body, color, this.wheels);
      this.baseScale = kind === 'catapult' ? 1 : kind === 'knight' ? 0.9 : 0.9 * INF_K;
      this.body.scale.setScalar(this.baseScale);
      this.height = kind === 'knight' ? 2.75 : kind === 'catapult' ? 1.9 : 1.75;
    }
    if (this.fixed) {
      for (const o of [...this.anim.archers, ...this.anim.flags, ...this.anim.arms, ...this.leaves]) o.userData.dynamic = true;
      this.body.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
      for (const o of this.leaves) bakePiece(o);
      bakeStatic(this.body, 100, true);
    } else bake(this.body);
  }

  private rig(r: Rig) {
    this.legs = r.legs;
    this.knees = r.knees;
    this.ankles = r.ankles;
    this.armL = r.armL;
    this.armR = r.armR;
    this.elbowL = r.elbowL;
    this.elbowR = r.elbowR;
    this.handR = r.handR;
    this.head = r.head;
    this.torso = r.torso;
    this.arrow = r.handL.getObjectByName('arrow') ?? null;
  }

  dispose() {
    this.root.removeFromParent();
    releaseBaked(this.root);
    for (const f of this.anim.flames) f.group.removeFromParent();
  }

  playAttack() {
    this.atkT = 0;
  }

  pop() {
    this.popT = 0.28;
  }

  /** Куда целится сооружение (поворот в мире). */
  aim(rot: number) {
    this.aimRot = rot;
  }

  private setArm(arm: THREE.Group, el: THREE.Group, p: ArmPose) {
    arm.rotation.set(p[0], p[1], p[2]);
    el.rotation.x = p[3];
  }

  /** speed — скорость в мире (ед./с): по ней частота шага и переход коня в галоп. */
  update(dt: number, moving: boolean, speed = moving ? 3.5 : 0) {
    this.t += dt;
    this.atkT += dt;
    this.appearT = Math.min(1, this.appearT + dt * 3);
    const t = this.t;
    const k = this.kind;
    this.gait += ((moving && !this.dying ? 1 : 0) - this.gait) * Math.min(1, dt * 8);
    this.fight += ((this.atkT < 2.6 ? 1 : 0) - this.fight) * Math.min(1, dt * 4);
    // Частота шага — по длине шага и скорости, чтобы ступни и копыта не скользили по земле
    this.spd += ((moving ? speed : 0) - this.spd) * Math.min(1, dt * 5);
    if (k === 'spearman' || k === 'bowman') {
      this.run += (Math.min(1, Math.max(0, (this.spd - 1.6) / 1.6)) - this.run) * Math.min(1, dt * 4);
      const A = 0.42 + 0.3 * this.run;
      const stride = 2 * 0.87 * Math.sin(A) * this.baseScale * (1 + 0.45 * this.run);
      if (moving) this.walk += dt * Math.min(18, (Math.PI * Math.max(0.8, this.spd)) / stride);
    } else if (k === 'knight') {
      const trot = Math.min(1, Math.max(0, (this.spd - 1.8) / 0.8));
      const gal = Math.min(1, Math.max(0, (this.spd - 4.4) / 0.6));
      const amp = 0.3 + 0.18 * trot + 0.22 * gal;
      const stride = 2 * 0.92 * Math.sin(amp) * this.baseScale * (1 + 0.3 * trot + 0.6 * gal);
      if (moving) this.walk += dt * Math.min(16, (Math.PI * Math.max(0.8, this.spd)) / stride);
    } else if (moving) this.walk += dt * (1.2 + this.spd * 0.9);
    if (this.popT > 0) this.popT = Math.max(0, this.popT - dt);
    const fl = this.popT > 0 ? Math.sin((this.popT / 0.28) * Math.PI) : 0;
    if (!this.dying) {
      if (k === 'spearman' || k === 'bowman') this.animFoot(t, fl);
      else if (k === 'knight') this.animKnight(t, fl);
      else if (k === 'catapult') {
        this.wheels.forEach((w) => (w.rotation.x = this.walk * 0.9));
        // Ложка взмывает вперёд и медленно опускается
        const a = this.atkT;
        const sw2 = a < 0.25 ? a / 0.25 : a < 2.2 ? 1 - (a - 0.25) / 1.95 : 0;
        this.lever!.rotation.x = 0.1 + sw2 * 1.7;
        this.body.rotation.z = fl * 0.04;
      } else if (k === 'tower') {
        for (const ar of this.anim.archers) ar.rotation.y = lerpAng(ar.rotation.y, this.aimRot, Math.min(1, dt * 6));
        this.anim.flags.forEach((o, i) => (o.rotation.y = (o.userData.ry ??= o.rotation.y) + Math.sin(t * 2.6 + i) * 0.18));
        this.body.rotation.z = fl * 0.012;
      } else if (k === 'treb') {
        // Требушет разворачивается к цели и мечет
        this.body.rotation.y = lerpAng(this.body.rotation.y, this.aimRot, Math.min(1, dt * 1.5));
        const a = this.atkT;
        const base = this.lever!.userData.base as number;
        const sw2 = a < 0.45 ? a / 0.45 : a < 3.5 ? 1 - (a - 0.45) / 3.05 : 0;
        this.lever!.rotation.x = base + sw2 * 2.2;
      } else if (k === 'gate') {
        // Удар тарана или камня: створки вздрагивают внутрь
        for (const l of this.leaves) l.rotation.y = fl * 0.06 * (l.userData.leaf as number);
      }
    }
    let s = this.appearT < 1 ? 0.3 + 0.7 * (1 - Math.pow(1 - this.appearT, 3)) : 1;
    if (this.dying > 0) {
      this.dying += dt;
      const d = this.dying;
      if (k === 'spearman' || k === 'bowman') this.dieFoot(d);
      else if (k === 'knight') this.dieKnight(d);
      else if (k === 'catapult') this.dieCatapult(d);
      else if (k === 'gate') this.dieGate(d);
      else if (k === 'tower') this.dieTower(d);
      else this.dieTreb(d);
      if (d > this.deathTime - 0.25) s *= Math.max(0, (this.deathTime - d) / 0.25);
    } else if (this.popT > 0 && this.fixed) s *= 1 + fl * 0.015;
    this.root.scale.setScalar(Math.max(0.001, s));
  }

  /** Пехота: шаг с коленями, стойка, удары, вздрагивание. */
  private animFoot(t: number, fl: number) {
    const g = this.gait;
    const f = this.fight;
    const w = this.walk;
    const a = this.atkT;
    const spear = this.kind === 'spearman';
    // Шаг: цикл ноги как у героя (колено сгибается на выносе, в опоре пружинит, стопа плашмя и отталкивается
    // носком); в бою — стойка: ноги врозь, присел
    const run = this.run;
    const hg = [0, 0];
    for (let i = 0; i < 2; i++) {
      gait(w + i * Math.PI, g, run, _lp);
      const stance = (i === 0 ? -0.22 : 0.26) * f * (1 - g);
      const th = _lp.thigh + stance;
      const kn = _lp.knee + f * (1 - g) * 0.3;
      this.legs[i].rotation.x = th;
      this.knees[i].rotation.x = kn;
      if (this.ankles[i]) this.ankles[i].rotation.x = _lp.ankle - stance * 0.9 - f * (1 - g) * 0.27;
      hg[i] = legHeight(th, kn, 0.45, 0.42);
    }
    // Таз опускается на опорную ногу (нижняя стопа стоит на земле), в беге — короткая фаза полёта;
    // вес переносится с ноги на ногу — корпус смещается к опорной ноге
    const flight = run * g * Math.max(0, Math.sin(2 * w + 0.6)) * 0.05;
    this.body.position.y = -(0.87 - Math.max(hg[0], hg[1])) + flight;
    this.body.position.x = -Math.cos(w) * 0.035 * g * (1 - run * 0.5);
    const T = this.torso!;
    // Наклон вперёд растёт с бегом; плечи закручиваются навстречу ногам; лёгкий крен на опорную сторону
    T.rotation.set(f * 0.1 + g * (0.05 + 0.12 * run) + Math.sin(t * 1.7) * 0.015 - fl * 0.3, g * Math.sin(w) * (0.1 + 0.06 * run), Math.cos(w) * 0.035 * g + Math.sin(t * 0.8) * 0.015 * (1 - g));
    T.position.z = 0;
    const H = this.head!;
    H.rotation.set(-fl * 0.25 - T.rotation.x * 0.6, f > 0.5 || g > 0.5 ? -T.rotation.y * 0.8 : Math.sin(t * 0.6) * 0.25, -T.rotation.z * 0.7);
    if (spear) {
      // Копьё: вольно — стоймя, в бою — наперевес; выпад — замах назад и укол с шагом вперёд
      const rest: ArmPose = [-0.25 + g * Math.sin(w) * 0.12, 0, 0, -1.2];
      const guard: ArmPose = [-0.75, 0, 0, -0.9];
      let pr = mixPose(rest, guard, f);
      let hand = -0.74 + (0.91 + 0.74) * f;
      let push = 0;
      if (a < 0.62) {
        const wind = sstep(a / 0.16);
        const thrust = a < 0.16 ? 0 : a < 0.28 ? sstep((a - 0.16) / 0.12) : 1 - sstep((a - 0.28) / 0.34);
        const back = a < 0.16 ? wind : a < 0.28 ? 1 - thrust : 0;
        push = -0.14 * back + 0.4 * thrust;
        pr = [pr[0] - 0.3 * thrust + 0.15 * back, pr[1], pr[2], pr[3] + 0.35 * thrust];
        hand -= 0.15 * thrust;
        T.rotation.x += 0.22 * thrust - 0.05 * back;
        T.rotation.y += 0.28 * back - 0.25 * thrust;
        this.legs[0].rotation.x -= 0.35 * thrust;
        this.knees[0].rotation.x += 0.3 * thrust;
        this.body.position.z = 0.12 * thrust;
      } else this.body.position.z = 0;
      this.setArm(this.armR!, this.elbowR!, pr);
      this.armR!.position.z = push;
      this.handR!.rotation.x = hand;
      // Щит: вольно — у бедра, в бою — перед собой; при попадании прикрывается выше
      this.setArm(this.armL!, this.elbowL!, mixPose([-0.45 - g * Math.sin(w) * (0.2 + 0.15 * run), 0, 0, -0.5 - run * 0.3], [-0.95 - fl * 0.3, 0, 0.1, -1.05], f));
    } else {
      // Лучник: вольно — лук опущен; в бою — боком к цели, лук поднят, правая рука ходит по кругу выстрела
      T.rotation.y += f * 0.3;
      H.rotation.y = -T.rotation.y * 0.9;
      this.setArm(this.armL!, this.elbowL!, mixPose([-0.45 - g * Math.sin(w) * (0.15 + 0.15 * run), 0, 0, -0.35 - run * 0.25], [-1.42, 0, -0.08, -0.08], f));
      let pr: ArmPose;
      let show = 1;
      if (a < 0.12) {
        pr = mixPose(BOW_DRAW, BOW_LOOSE, sstep(a / 0.12));
        show = 0;
      } else if (a < 0.55) {
        pr = mixPose(BOW_LOOSE, BOW_QUIVER, sstep((a - 0.12) / 0.43));
        show = 0;
      } else if (a < 0.8) {
        pr = mixPose(BOW_QUIVER, BOW_NOCK, sstep((a - 0.55) / 0.25));
        show = a > 0.68 ? 1 : 0;
      } else pr = mixPose(BOW_NOCK, BOW_DRAW, sstep((a - 0.8) / 0.45));
      this.setArm(this.armR!, this.elbowR!, mixPose(mixPose(BOW_REST, [-0.15 + Math.sin(w) * (0.35 + 0.25 * run), 0, 0.04, -0.5 - run * 0.7], g), pr, f));
      if (this.arrow) this.arrow.scale.setScalar(f > 0.5 ? Math.max(0.001, show) : 1);
    }
  }

  /** Рыцарь: конь идёт шагом, рысью или галопом (свой порядок ног), запястья и скакательные суставы
   *  сгибаются на выносе, копыто в опоре стоит ровно; кивок головы, хвост; всадник облегчается на рыси,
   *  на галопе привстаёт в стременах и подаётся вперёд, рубит сверху. */
  private animKnight(t: number, fl: number) {
    const g = this.gait;
    const w = this.walk;
    const trot = Math.min(1, Math.max(0, (this.spd - 1.8) / 0.8));
    const gallop = Math.min(1, Math.max(0, (this.spd - 4.4) / 0.6));
    // Фазы ног [перед-лев, перед-прав, зад-лев, зад-прав] в долях шага
    const amp = 0.3 + 0.18 * trot + 0.22 * gallop;
    for (let i = 0; i < 4; i++) {
      const ph = KN_WALK[i] + (KN_TROT[i] - KN_WALK[i]) * trot;
      const p = w + (ph + (KN_GAL[i] - ph) * gallop) * Math.PI * 2;
      const th = -Math.sin(p) * amp * g;
      this.legs[i].rotation.x = th;
      // Вынос ноги: перед сгибается в запястье назад, зад — в скакательном суставе вперёд; в опоре пясть вертикальна
      const sw = Math.pow(Math.max(0, Math.cos(p)), 1.3) * g;
      const flex = i < 2 ? sw * (0.9 + 0.5 * trot + 0.5 * gallop) : -sw * (0.55 + 0.35 * trot + 0.4 * gallop);
      this.knees[i].rotation.x = flex - th * 0.75;
    }
    const bob = g * ((1 - gallop) * (0.012 + 0.04 * trot) * Math.abs(Math.sin(w)) + gallop * 0.085 * (0.5 + 0.5 * Math.sin(w - 0.6)));
    this.body.position.y = bob + Math.sin(t * 1.4) * 0.01 * (1 - g);
    this.body.rotation.x = g * gallop * Math.sin(w + 0.9) * 0.07;
    this.body.rotation.z = g * (1 - gallop) * Math.sin(w) * 0.015;
    // Голова: на шагу кивает дважды за шаг, на рыси почти неподвижна, на галопе — раз за темп
    const nod = g * ((1 - trot) * Math.sin(2 * w) * 0.09 + trot * (1 - gallop) * Math.sin(2 * w) * 0.025 + gallop * Math.sin(w + 1.4) * 0.15);
    this.neck!.rotation.x = nod + Math.sin(t * 0.9) * 0.05 * (1 - g) - fl * 0.2;
    this.hhead!.rotation.x = -0.72 + Math.max(0, Math.sin(t * 0.37)) * Math.sin(t * 3.1) * 0.12 * (1 - g) - gallop * g * 0.12;
    this.neck!.rotation.y = Math.sin(t * 0.31) * 0.12 * (1 - g);
    // Хвост: на ходу приподнят и покачивается, на месте иногда отмахивается
    if (this.tail) {
      const swish = Math.max(0, Math.sin(t * 0.43)) ** 4;
      this.tail.rotation.x = g * (0.2 + 0.4 * gallop + 0.1 * trot * Math.sin(2 * w)) + 0.05 * Math.sin(t * 0.7);
      this.tail.rotation.z = (1 - g) * swish * Math.sin(t * 6) * 0.35 + g * Math.sin(w) * 0.1;
    }
    const R = this.torso!;
    // Всадник: на скаку приподнимается в стременах и подаётся вперёд
    // На рыси облегчается (привстаёт через такт), на галопе гасит качку ногами
    R.position.y = (R.userData.y as number) + g * trot * (1 - gallop) * Math.max(0, Math.sin(w)) * 0.07 - bob * 0.55 * gallop;
    R.position.z = -0.05 + g * gallop * 0.06;
    let rx = gallop * 0.28 * g + trot * (1 - gallop) * 0.06 * g - this.body.rotation.x * 0.7 - fl * 0.22;
    let ry = 0;
    const a = this.atkT;
    let arm = -0.3 - this.fight * 0.25;
    if (a < 0.7) {
      // Замах над головой и рубящий удар наискось вниз
      const up = a < 0.2 ? sstep(a / 0.2) : 0;
      const cut = a < 0.2 ? 0 : a < 0.36 ? sstep((a - 0.2) / 0.16) : 1 - sstep((a - 0.36) / 0.34);
      arm = arm - 2.4 * up + (a >= 0.2 ? -2.4 * (1 - cut) * (a < 0.36 ? 1 : 0) + 0.3 * cut : 0);
      ry = 0.35 * up - 0.4 * cut;
      rx += 0.25 * cut - 0.1 * up;
    }
    this.armR!.rotation.set(arm, 0, a < 0.7 && a > 0.2 ? -0.3 : 0);
    this.armL!.rotation.x = -0.7 - this.fight * 0.25 - fl * 0.3;
    R.rotation.set(rx, ry, 0);
    this.head!.rotation.y = Math.sin(t * 0.6) * 0.1 * (1 - this.fight);
  }

  /** Земля: один раз за гибель отмечаем удар (сила — для пыли). */
  private hit(power: number) {
    if (this.impactDone) return;
    this.impactDone = true;
    this.impact = power;
  }

  /** Пехотинец: отшатнулся, колени подогнулись, падает (навзничь или ничком), подскок, лежит, уходит в землю. */
  private dieFoot(d: number) {
    for (const a of this.ankles) a.rotation.x *= 0.9;
    const dir = this.dieDir;
    const B = this.body;
    const T = this.torso!;
    const recoil = d < 0.14 ? sstep(d / 0.14) : 1 - sstep((d - 0.14) / 0.3);
    const buckle = sstep((d - 0.08) / 0.4);
    const fall = Math.min(1, Math.pow(Math.max(0, d - 0.28) / 0.42, 2));
    const land = d > 0.7 ? Math.sin(Math.min(1, (d - 0.7) / 0.22) * Math.PI) * (1 - Math.min(1, (d - 0.7) / 0.22)) : 0;
    if (fall >= 1) this.hit(1);
    const lie = sstep((d - 0.7) / 0.35);
    // Колени: подгибаются, у лежащего — расслаблены
    for (let i = 0; i < 2; i++) {
      this.knees[i].rotation.x = buckle * (1.25 + i * 0.2) * (1 - lie) + lie * (dir < 0 ? 0.35 + i * 0.25 : 0.1 + i * 0.1);
      this.legs[i].rotation.x = -buckle * (0.55 + i * 0.25) * (1 - lie * 0.7) + (i ? lie * 0.25 : -lie * 0.1);
    }
    const sink = d > 1.9 ? (d - 1.9) * 0.45 : 0;
    B.position.set(0, -buckle * 0.22 * (1 - fall) + fall * 0.1 - sink, dir * fall * 0.2);
    B.rotation.set(dir * (fall * 1.5 - land * 0.12), 0, this.dieSide * fall);
    T.rotation.set(-recoil * 0.35 * (dir < 0 ? 1 : 0.5) + dir * buckle * 0.25 * (1 - fall), recoil * 0.2 * this.dieSide * 3, 0);
    T.position.z = 0;
    this.head!.rotation.set(-recoil * 0.5 + lie * dir * 0.3, lie * this.dieSide * 1.2, 0);
    // Руки взлетают при отшатывании и раскидываются по земле
    const up = recoil * 0.9;
    const splay = lie;
    // Лежащий: руки вдоль земли, раскинуты в стороны (не торчат вверх)
    this.armR!.rotation.set((-0.4 - up) * (1 - splay) + splay * -dir * 0.2, 0, splay * 0.9);
    this.armL!.rotation.set((-0.5 - up * 0.7) * (1 - splay) + splay * -dir * 0.15, 0, -splay * 1.0);
    this.elbowR!.rotation.x = -0.6 * (1 - splay) - 0.2;
    this.elbowL!.rotation.x = -0.5 * (1 - splay) - 0.15;
    if (this.handR && this.kind === 'spearman') this.handR.rotation.x = 0.4 + splay * 0.6;
  }

  /** Конь рыцаря: вскидывается, ноги подгибаются, заваливается на бок вместе с всадником. */
  private dieKnight(d: number) {
    const side = this.dieSide >= 0 ? 1 : -1;
    const B = this.body;
    const rear = d < 0.25 ? sstep(d / 0.25) : 1 - sstep((d - 0.25) / 0.3);
    const fold = sstep((d - 0.15) / 0.5);
    const roll = Math.min(1, Math.pow(Math.max(0, d - 0.35) / 0.5, 2));
    if (roll >= 1) this.hit(1.8);
    const land = d > 0.85 ? Math.sin(Math.min(1, (d - 0.85) / 0.22) * Math.PI) * (1 - Math.min(1, (d - 0.85) / 0.22)) : 0;
    for (let i = 0; i < 4; i++) {
      this.legs[i].rotation.x = (i < 2 ? -1 : 1) * fold * 0.9 * (1 - roll * 0.5) - rear * (i < 2 ? 0.5 : 0);
      this.knees[i].rotation.x = fold * (i < 2 ? 1.6 : -1.3) * (1 - roll * 0.4);
    }
    const sink = d > 2.0 ? (d - 2.0) * 0.5 : 0;
    B.position.y = -fold * 0.42 * (1 - roll * 0.4) + roll * 0.15 - sink;
    B.rotation.set(-rear * 0.25, 0, side * (roll * 1.4 - land * 0.1));
    this.neck!.rotation.x = -rear * 0.5 + fold * 0.6 * (1 - roll) + roll * 0.2;
    this.hhead!.rotation.x = -0.72 + roll * 0.5;
    const R = this.torso!;
    R.rotation.set(-rear * 0.4 + roll * 0.2, 0, side * roll * 0.5);
    this.armR!.rotation.set(-0.3 - rear * 1.5, 0, roll * 1.0);
    this.armL!.rotation.x = -0.7 - rear * 1.0;
  }

  /** Катапульта: ось ломается, рама кренится, ложка падает. */
  private dieCatapult(d: number) {
    const k = Math.min(1, Math.pow(d / 0.45, 2));
    if (k >= 1) this.hit(1.4);
    const sink = d > 1.6 ? (d - 1.6) * 0.4 : 0;
    this.body.rotation.set(-k * 0.12, 0, this.dieSide * 0.8 + k * 0.28 * (this.dieSide >= 0 ? 1 : -1));
    this.body.position.y = -k * 0.25 - sink;
    this.lever!.rotation.x = 0.1 + Math.max(0, 1.2 - d * 3) + k * -0.2;
    this.wheels.forEach((w, i) => (w.rotation.z = (i % 2 ? 1 : -1) * k * 0.5));
  }

  /** Ворота: створки вздрагивают, срываются с петель и падают плашмя внутрь. */
  private dieGate(d: number) {
    const shake = d < 0.35 ? Math.sin(d * 60) * 0.05 * (1 - d / 0.35) : 0;
    const fall = Math.min(1, Math.pow(Math.max(0, d - 0.25) / 0.55, 2));
    if (fall >= 1) this.hit(2.4);
    const land = d > 0.8 ? Math.sin(Math.min(1, (d - 0.8) / 0.2) * Math.PI) * (1 - Math.min(1, (d - 0.8) / 0.2)) * 0.08 : 0;
    this.leaves.forEach((l, i) => {
      const s = l.userData.leaf as number;
      // Каждая створка — со своей задержкой: проворачивается на петле и валится на землю
      const f = Math.min(1, Math.pow(Math.max(0, d - 0.25 - i * 0.08) / 0.55, 2));
      l.rotation.set(-f * 1.5 + land, s * (shake * 4 + f * 0.5), s * f * 0.15);
      l.position.z = -f * 0.25;
    });
    this.body.position.y = d > 2.2 ? -(d - 2.2) * 0.5 : 0;
    this.body.rotation.z = shake * 0.2;
    void fall;
  }

  /** Башня: трясётся, кренится наружу и обрушивается, оседая в облако пыли. */
  private dieTower(d: number) {
    const shake = Math.sin(d * 47) * 0.03 * Math.max(0, 1 - d / 1.0);
    const tilt = Math.min(1, Math.pow(Math.max(0, d - 0.35) / 1.1, 2));
    if (d > 1.0) this.hit(3);
    this.body.rotation.set(tilt * 0.45 + shake, 0, shake + tilt * 0.15 * (this.dieSide >= 0 ? 1 : -1));
    // Оседает не сразу: сначала кренится, потом проваливается в облако пыли
    this.body.position.y = -Math.pow(sstep((d - 0.5) / 2.0), 1.4) * this.height * 0.9;
    const squash = 1 - sstep((d - 0.8) / 1.4) * 0.35;
    this.body.scale.set(1 + (1 - squash) * 0.3, squash, 1 + (1 - squash) * 0.3);
  }

  /** Требушет: рычаг срывается, рама валится набок. */
  private dieTreb(d: number) {
    const k = Math.min(1, Math.pow(Math.max(0, d - 0.15) / 0.65, 2));
    if (k >= 1) this.hit(2);
    const base = this.lever!.userData.base as number;
    this.lever!.rotation.x = base + Math.min(2.4, d * 6) * (1 - k * 0.6);
    this.body.rotation.z = (this.dieSide >= 0 ? 1 : -1) * k * 1.25;
    this.body.position.y = k * 0.3 - (d > 2.0 ? (d - 2.0) * 0.6 : 0);
  }

  /** Сколько длится гибель: тело лежит, потом уходит в землю; сооружение рушится дольше. */
  get deathTime(): number {
    const k = this.kind;
    return k === 'tower' ? 3.0 : k === 'gate' ? 3.0 : k === 'treb' ? 2.8 : k === 'knight' ? 2.9 : k === 'catapult' ? 2.4 : 2.6;
  }
}

function lerpAng(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

// ------------------------------------------------------------------ торговец в городе (открытый мир)

/** Хозяин таверны: коренастый рыжебородый корчмарь в фартуке, протирает кружку полотенцем. Ступни на y = 0. */
export class KeeperModel {
  readonly root = new THREE.Group();
  private rig: Rig;
  private t = Math.random() * 10;

  constructor() {
    const B = new THREE.Group();
    const r = infantry(B, { tunic: 0x3a5a8c, sleeve: 0xe8ddc4, legs: 0x4a3a2a, boots: 0x3a2a1e, bend: [-1.5, -1.35], v: 0.2, hold: [0.02, 0.02], skirt: 0x34507c, bald: true });
    const linen = 0xe8e0cc;
    r.torso.add(part(apron('keeper', 0.23, 0.5, -0.3), linen, { map: clothTex(), side: THREE.DoubleSide, outline: false }));
    for (const k of [-1, 1]) r.torso.add(part(tube(`kpstrap${k}`, [[k * 0.17, 0.49, torsoFrontZ(0.17, 0.49, 1, 1.08, 0) + 0.02], [k * 0.17, 0.62, torsoFrontZ(0.17, 0.62, 1, 1.08, 0) + 0.035], [k * 0.17, 0.71, torsoFrontZ(0.17, 0.7, 1, 1.08, 0) + 0.02], [k * 0.17, 0.76, 0.02]], 0.02, 0.018, 5, 14), linen, { map: clothTex(), outline: false }));
    // Борода, усы, вязаная шапка с отворотом
    const red = 0xa8501e;
    const hair = hairTex();
    r.head.add(part(beardGeo('keeper', { w: 0.31, len: 0.34, n: 16, taper: 0.72, jut: 0.05, y0: -0.2, rise: 0.2, z0: 0.34, back: 0.2, seed: 5 }), red, { map: hair, outline: false }));
    for (const k of [-1, 1]) r.head.add(part(tube(`kpmst${k}`, [[k * 0.015, -0.1, 0.42], [k * 0.12, -0.13, 0.41], [k * 0.22, -0.2, 0.33]], 0.045, 0.012, 6, 8), red, { map: hair, outline: false }));
    r.head.add(part(cowl('kphair', [[0.36, -0.28], [0.405, -0.14], [0.425, 0], [0.415, 0.14], [0.36, 0.28], [0.2, 0.41], [0.001, 0.45]], Math.PI * 0.34, 0.1), red, { map: hair, outline: false }));
    r.head.add(part(lathe('kpcap', [[0.4, 0.14], [0.45, 0.16], [0.455, 0.25], [0.42, 0.27], [0.4, 0.38], [0.28, 0.5], [0, 0.55]], 20), 0x6a4a2a, { map: clothTex(), outline: false }));
    // Кружка в левой руке, полотенце в правой
    const mug = new THREE.Group();
    mug.add(part(G.cyl(0.075, 0.07, 0.17, 12), 0x9a6a3a, { pos: [0, 0.02, 0.09], map: woodTex(), outline: false }));
    for (const y of [-0.04, 0.08]) mug.add(part(G.torus(0.076, 0.008, Math.PI * 2, 4, 16), 0xb0b0b8, { pos: [0, y, 0.09], rot: [Math.PI / 2, 0, 0], metal: 0.7, outline: false }));
    if (fine()) mug.add(fistOn(0.02, r.skin, true, [0, 0, 0]));
    r.handL.add(mug);
    const rag = new THREE.Group();
    rag.add(part(G.sphere(0.09, 10, 8), 0xf2efe6, { scale: [1, 0.55, 1.15], map: clothTex(), outline: false }));
    rag.add(part(G.sphere(0.06, 9, 7), 0xe6e2d6, { pos: [0.05, -0.05, 0.05], scale: [0.9, 1.5, 0.5], rot: [0.2, 0.3, 0.2], map: clothTex(), outline: false }));
    r.handR.add(rag);
    this.rig = r;
    B.scale.set(1.12, 1, 1.1);
    this.root.add(B);
    bake(B);
    this.update(0);
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    const r = this.rig;
    // Протирает кружку, время от времени поднимает взгляд на гостей и кивает
    const w = t % 9;
    const look = w < 2.4 ? Math.sin((w / 2.4) * Math.PI) : 0;
    const rub = 1 - look * 0.85;
    r.armL.rotation.set(-0.45, 0, 0.36);
    r.armR.rotation.set(-0.5 + Math.sin(t * 7) * 0.05 * rub, 0, -0.42 + Math.cos(t * 7) * 0.06 * rub);
    r.head.rotation.set(0.24 - look * 0.28 + Math.max(0, Math.sin(w * 5)) * look * 0.1, Math.sin(t * 0.35) * 0.35, 0);
    r.torso.rotation.y = Math.sin(t * 0.35) * 0.1;
  }

  dispose() {
    releaseBaked(this.root);
  }
}

/**
 * Торговец за рыночной лавкой: купец в пропорциях отрядов — длинная туника, кожаный фартук, широкополая шляпа
 * с пером, кошель на поясе. Стоит за прилавком, оглядывается и время от времени машет покупателям.
 * Над головой — вращающаяся золотая монета: торговца видно издалека.
 */
export class MerchantModel {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private rig: Rig;
  private coin = new THREE.Group();
  private t = Math.random() * 10;

  constructor() {
    const B = this.body;
    const r = infantry(B, { tunic: 0x6a3a86, sleeve: 0x7e4c9c, legs: 0x4a3a2a, boots: 0x3a2a1e, bend: [-1.1, -0.35], v: 0.8, hold: [0.014, 0], skirt: 0x58306f });
    const leather = leatherTex();
    // Кожаный фартук и кошель с монетами
    r.torso.add(part(apron('shop', 0.2, 0.44, -0.24), 0x8a5a32, { map: leather, side: THREE.DoubleSide, outline: false }));
    for (const k of [-1, 1]) r.torso.add(part(tube(`apstrap${k}`, [[k * 0.16, 0.43, torsoFrontZ(0.16, 0.43, 1, 1.08, 0) + 0.02], [k * 0.15, 0.6, torsoFrontZ(0.15, 0.6, 1, 1.08, 0) + 0.015], [k * 0.11, 0.74, 0.1]], 0.016, 0.016, 4, 6), 0x5a3a22, { map: leather, outline: false }));
    r.torso.add(part(G.sphere(0.09, 10, 8), 0x9a6a2a, { pos: [0.27, -0.02, 0.1], scale: [1, 1.2, 0.9], map: leather, outline: false }));
    r.torso.add(part(G.cyl(0.03, 0.05, 0.05, 8), 0x7a4a22, { pos: [0.27, 0.09, 0.1], outline: false }));
    // Золотая цепь на груди
    const chain: [number, number, number][] = [];
    for (let k = -4; k <= 4; k++) {
      const x = k * 0.035;
      const y = 0.52 + 0.2 * (k / 4) ** 2;
      chain.push([x, y, torsoFrontZ(x, y, 1, 1.08, 0) + 0.022]);
    }
    r.torso.add(part(tube('goldchain', chain, 0.012, 0.012, 5, 20), GOLD, { metal: 0.85, outline: false }));
    r.torso.add(part(G.cyl(0.042, 0.042, 0.015, 12), GOLD, { pos: [0, 0.49, torsoFrontZ(0, 0.49, 1, 1.08, 0) + 0.026], rot: [Math.PI / 2, 0, 0], metal: 0.9, outline: false }));
    // Широкополая шляпа с лентой и пером (голова в масштабе 0,5)
    const hat = new THREE.Group();
    hat.position.y = 0.3;
    hat.rotation.x = -0.08;
    hat.add(part(G.cyl(0.66, 0.68, 0.05, 22), 0x3a2a4a, { map: clothTex(), outline: false }));
    hat.add(part(G.cyl(0.34, 0.4, 0.42, 18), 0x3a2a4a, { pos: [0, 0.22, 0], map: clothTex(), outline: false }));
    hat.add(part(G.cyl(0.405, 0.405, 0.09, 18), 0xc8a040, { pos: [0, 0.07, 0], outline: false }));
    hat.add(part(G.capsule(0.05, 0.6), 0xe84a3a, { pos: [0.34, 0.36, -0.12], rot: [0.5, 0, -0.9], outline: false }));
    r.head.add(hat);
    // Весы в левой руке
    const sc = new THREE.Group();
    sc.add(part(G.cyl(0.012, 0.012, 0.36, 5), 0x8a6a3a, { pos: [0, 0, 0], rot: [0, 0, Math.PI / 2], outline: false }));
    for (const s of [-1, 1]) {
      sc.add(part(G.cyl(0.004, 0.004, 0.14, 3), 0x5a4a3a, { pos: [s * 0.17, -0.07, 0], outline: false }));
      sc.add(part(G.cyl(0.06, 0.04, 0.02, 10), GOLD, { pos: [s * 0.17, -0.15, 0], metal: 0.8, outline: false }));
    }
    if (fine()) sc.add(fistOn(0.014, r.skin, true, [0, 0, Math.PI / 2]));
    sc.position.set(0, 0, 0);
    r.handL.add(sc);
    this.rig = r;
    r.armR.userData.base = r.armR.rotation.x;
    // Ростом с героя — торговца видно среди отрядов
    B.scale.setScalar(0.96);
    this.root.add(B);
    bake(B);
    this.root.add(blobShadow(0.9));
    // Монета над головой
    this.coin.add(part(G.cyl(0.34, 0.34, 0.07, 24), GOLD, { rot: [Math.PI / 2, 0, 0], metal: 0.9, emissive: 0x9a6a00, emissiveIntensity: 0.7, outline: 0.025 }));
    this.coin.add(part(G.box(0.1, 0.3, 0.085), 0xd8a020, { metal: 0.9, outline: false }));
    const halo = new THREE.Mesh(G.sphere(0.72, 18, 14), haloGlow(0xffd25a, 0.22));
    this.coin.add(halo);
    this.coin.position.y = 3.05;
    this.root.add(this.coin);
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    const r = this.rig;
    // Оглядывается; каждые ~6 с машет рукой покупателям
    r.head.rotation.y = Math.sin(t * 0.6) * 0.45;
    r.torso.rotation.y = Math.sin(t * 0.6) * 0.1;
    const w = t % 6.5;
    const wave = w < 1.6 ? Math.sin((w / 1.6) * Math.PI) : 0;
    r.armR.rotation.x = r.armR.userData.base - wave * 2.3;
    r.armR.rotation.z = 0.06 + wave * (0.35 + Math.sin(t * 14) * 0.25);
    this.body.position.y = Math.sin(t * 1.7) * 0.008;
    this.coin.rotation.y = t * 2.2;
    this.coin.position.y = 3.05 + Math.sin(t * 2) * 0.08;
  }

  dispose() {
    this.root.removeFromParent();
    releaseBaked(this.root);
  }
}
