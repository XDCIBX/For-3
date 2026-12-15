import * as THREE from 'three';
import { WALL_C, type MinionKind } from '@game/shared';
import { G, blobShadow, part } from './toon';
import { clothTex, leatherTex, metalTex, stoneTex, woodTex } from './textures';
import { bake, bakeStatic, releaseBaked } from './bake';
import { Flame } from './env';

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
const SKIN = 0xe8b890;
const STEEL = 0xb4bcc6;
const IRON = 0x5a5a62;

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
  const c = new THREE.Color(hex).multiplyScalar(k);
  return c.getHex();
}

/** Лучник на башне — простая фигурка с луком. */
export function archer(color = 0x3f8f3a): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.capsule(0.16, 0.36), color, { pos: [0, 0.55, 0], map: clothTex() }));
  g.add(part(G.sphere(0.14, 10, 8), SKIN, { pos: [0, 1.0, 0] }));
  g.add(part(G.cone(0.17, 0.26, 8), shade(color, 0.7), { pos: [0, 1.13, -0.02], map: clothTex() }));
  for (const s of [-1, 1]) g.add(part(G.capsule(0.06, 0.3), color, { pos: [s * 0.2, 0.62, 0.08], rot: [-0.9, 0, s * 0.25] }));
  g.add(part(G.torus(0.38, 0.025, Math.PI * 0.9, 4, 14), 0x6a4024, { pos: [0.05, 0.7, 0.4], rot: [0, Math.PI / 2, Math.PI / 2 + 0.15], outline: false }));
  g.add(part(G.cyl(0.08, 0.08, 0.45, 6), 0x7a4a26, { pos: [-0.12, 0.65, -0.17], rot: [0.3, 0, 0], outline: false }));
  return g;
}

/** Башня лучников уровня lvl в начале координат; ang — куда смотрит лучник (наружу от стен). */
export function towerModel(lvl: number, color: number, ang: number, a: Anim): THREE.Group {
  const wood = woodTex();
  const stone = stoneTex();
  const t = new THREE.Group();
  const hgt = 4.2 + lvl * 0.2;
  const stoneT = lvl >= 3;
  if (stoneT) t.add(part(G.cyl(1.05, 1.25, hgt, 12), 0x9a948c, { pos: [0, hgt / 2, 0], map: stone }));
  else {
    // Деревянная вышка на четырёх столбах
    for (const [px, pz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) t.add(part(G.cyl(0.13, 0.15, hgt, 7), DARK_WOOD, { pos: [px, hgt / 2, pz], map: wood }));
    for (const y of [hgt * 0.35, hgt * 0.7]) t.add(part(G.box(1.6, 0.1, 0.1), WOOD, { pos: [0, y, 0.7], rot: [0, 0, 0.5], outline: false }));
  }
  t.add(part(G.cyl(1.35, 1.35, 0.25, 12), stoneT ? 0x8a847c : 0xa8743f, { pos: [0, hgt, 0], map: stoneT ? stone : wood }));
  for (let k = 0; k < 8; k++) {
    const ak = (k / 8) * Math.PI * 2;
    t.add(part(G.box(0.38, 0.5, 0.25), stoneT ? 0x9a948c : 0x8a5a2b, { pos: [Math.cos(ak) * 1.2, hgt + 0.37, Math.sin(ak) * 1.2], rot: [0, -ak, 0], map: stoneT ? stone : wood }));
  }
  if (lvl >= 4) {
    // Крыша на столбиках
    for (const k of [0, 2, 4, 6]) {
      const ak = (k / 8) * Math.PI * 2 + 0.4;
      t.add(part(G.cyl(0.06, 0.06, 1.6, 6), DARK_WOOD, { pos: [Math.cos(ak) * 1.15, hgt + 0.9, Math.sin(ak) * 1.15], outline: false }));
    }
    t.add(part(G.cone(1.6, 1.3, 12), ROOF_RED, { pos: [0, hgt + 2.3, 0], map: wood }));
  }
  if (lvl >= 5) {
    const fl = new THREE.Group();
    fl.add(part(G.box(0.6, 0.38, 0.03), color, { pos: [0.32, 0, 0], map: clothTex() }));
    t.add(part(G.cyl(0.04, 0.04, 1.0, 5), DARK_WOOD, { pos: [0, hgt + 3.3, 0], outline: false }));
    fl.position.set(0, hgt + 3.6, 0);
    t.add(fl);
    a.flags.push(fl);
  }
  // Лучник: смотрит наружу, с луком
  const ar = archer();
  ar.position.set(Math.cos(ang) * 0.5, hgt + 0.12, Math.sin(ang) * 0.5);
  ar.rotation.y = Math.atan2(Math.cos(ang), Math.sin(ang));
  t.add(ar);
  a.archers.push(ar);
  return t;
}

/** Требушет (на первом уровне — простая катапульта); метает в сторону +z. */
export function trebModel(lvl: number, a: Anim): THREE.Group {
  const wood = woodTex();
  const k = 0.75 + lvl * 0.1;
  const t = new THREE.Group();
  // Основание на колёсах
  for (const s of [-1, 1]) t.add(part(G.box(0.18, 0.18, 2.6), DARK_WOOD, { pos: [s * 0.7, 0.35, 0], map: wood }));
  for (const z of [-1.0, 1.0]) t.add(part(G.box(1.6, 0.16, 0.16), DARK_WOOD, { pos: [0, 0.35, z], map: wood }));
  for (const s of [-1, 1]) for (const z of [-0.9, 0.9]) t.add(part(G.cyl(0.32, 0.32, 0.12, 12), WOOD, { pos: [s * 0.82, 0.32, z], rot: [0, 0, Math.PI / 2], map: wood }));
  // Стойки буквой А
  for (const s of [-1, 1]) {
    t.add(part(G.box(0.14, 2.4, 0.14), WOOD, { pos: [s * 0.62, 1.5, -0.5], rot: [0.35, 0, 0], map: wood }));
    t.add(part(G.box(0.14, 2.4, 0.14), WOOD, { pos: [s * 0.62, 1.5, 0.5], rot: [-0.35, 0, 0], map: wood }));
  }
  t.add(part(G.cyl(0.07, 0.07, 1.5, 8), 0x4a4a52, { pos: [0, 2.55, 0], rot: [0, 0, Math.PI / 2], metal: 0.8, outline: false }));
  // Рычаг с противовесом
  const arm = new THREE.Group();
  arm.add(part(G.box(0.14, 0.14, lvl >= 2 ? 3.8 : 2.6), 0x9a6a3a, { pos: [0, 0, 0.4], map: wood }));
  if (lvl >= 2) arm.add(part(G.box(0.6, 0.6, 0.6), 0x6a6058, { pos: [0, -0.35, -1.35], map: stoneTex() }));
  else arm.add(part(G.cyl(0.22, 0.18, 0.2, 10), 0x6a4024, { pos: [0, 0.08, 1.65], map: wood }));
  if (lvl >= 2) arm.add(part(G.cyl(0.01, 0.01, 1.0, 4), 0xd8c8a0, { pos: [0, -0.5, 2.3], outline: false }));
  arm.position.y = 2.55;
  arm.rotation.x = lvl >= 2 ? -0.5 : 0.3;
  arm.userData.base = arm.rotation.x;
  t.add(arm);
  a.arms.push(arm);
  if (lvl >= 4) for (let r = 0; r < 4; r++) t.add(part(G.sphere(0.22, 8, 6), 0x7a7068, { pos: [1.0 + (r % 2) * 0.4, 0.22 + Math.floor(r / 2) * 0.35, 1.3 - (r % 2) * 0.2], map: stoneTex() }));
  t.scale.setScalar(k);
  return t;
}

/** Ворота в проёме стены: две створки из досок с железными полосами; с третьего уровня — окованные, с пятого — с гербом. */
export function gateModel(lvl: number, color: number): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex();
  const hgt = lvl <= 1 ? 1.7 : lvl === 2 ? 2.3 : 2.6 + (lvl - 3) * 0.4;
  const w = lvl >= 4 ? 1.5 : 2.3;
  for (const s of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.userData.leaf = s;
    leaf.position.x = s * w;
    const planks = Math.round(w / 0.36);
    for (let i = 0; i < planks; i++) leaf.add(part(G.box(0.34, hgt, 0.16), i % 2 ? 0x7a4e26 : 0x8a5a2b, { pos: [-s * (0.18 + i * 0.36), hgt / 2, 0], map: wood, outline: 0.015 }));
    for (const y of [0.35, hgt * 0.5, hgt - 0.35]) leaf.add(part(G.box(w, 0.12, 0.2), lvl >= 3 ? IRON : DARK_WOOD, { pos: [-s * w * 0.5, y, 0.02], metal: lvl >= 3 ? 0.7 : 0, map: lvl >= 3 ? metalTex() : wood, outline: false }));
    if (lvl >= 3) for (let i = 0; i < 6; i++) leaf.add(part(G.sphere(0.05, 6, 4), 0x3a3a40, { pos: [-s * (0.2 + (i % 3) * w * 0.33), 0.35 + Math.floor(i / 3) * (hgt - 0.7), 0.13], metal: 0.8, outline: false }));
    leaf.add(part(G.torus(0.1, 0.025, Math.PI * 2, 4, 10), IRON, { pos: [-s * w * 0.18, hgt * 0.45, 0.12], metal: 0.8, outline: false }));
    g.add(leaf);
  }
  if (lvl >= 5) {
    // Герб хозяина над воротами
    g.add(part(G.box(0.9, 1.1, 0.05), color, { pos: [0, hgt * 0.62, 0.14], map: clothTex() }));
    g.add(part(G.cone(0.45, 0.4, 3), color, { pos: [0, hgt * 0.62 - 0.72, 0.14], rot: [Math.PI, 0, 0], outline: false }));
  }
  // Брус-засов
  g.add(part(G.box(w * 1.6, 0.16, 0.14), DARK_WOOD, { pos: [0, hgt * 0.5, -0.16], map: wood }));
  return g;
}

// ------------------------------------------------------------------ фигуры солдат

interface Rig {
  body: THREE.Group;
  legs: THREE.Group[];
  armL: THREE.Group;
  armR: THREE.Group;
  head: THREE.Group;
  torso: THREE.Group;
}

/** Пеший воин: ноги, туловище в цвете хозяина, руки и голова на отдельных «костях». */
function infantry(B: THREE.Group, tunic: number, armor: number | null): Rig {
  const cloth = clothTex();
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.userData.anim = true;
    leg.position.set(s * 0.12, 0.78, 0);
    leg.add(part(G.capsule(0.085, 0.5), 0x5a4a3a, { pos: [0, -0.38, 0], map: cloth, outline: 0.02 }));
    leg.add(part(G.box(0.16, 0.14, 0.26), 0x3a2a1e, { pos: [0, -0.72, 0.04], map: leatherTex(), outline: 0.02 }));
    B.add(leg);
    legs.push(leg);
  }
  const torso = new THREE.Group();
  torso.userData.anim = true;
  torso.position.y = 0.82;
  B.add(torso);
  torso.add(part(G.capsule(0.21, 0.32), tunic, { pos: [0, 0.3, 0], scale: [1, 1, 0.82], map: cloth, outline: 0.025 }));
  // Подол туники
  torso.add(part(G.cyl(0.22, 0.27, 0.26, 10), shade(tunic, 0.85), { pos: [0, 0.02, 0], map: cloth, outline: 0.02 }));
  torso.add(part(G.torus(0.215, 0.035, Math.PI * 2, 4, 14), 0x4a3020, { pos: [0, 0.14, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  if (armor !== null) torso.add(part(G.capsule(0.225, 0.18), armor, { pos: [0, 0.42, 0], scale: [1.02, 1, 0.86], metal: 0.7, map: metalTex(), outline: 0.02 }));
  const head = new THREE.Group();
  head.userData.anim = true;
  head.position.y = 0.78;
  head.add(part(G.sphere(0.155, 12, 10), SKIN, { outline: 0.02 }));
  for (const s of [-1, 1]) head.add(part(G.sphere(0.022, 6, 4), 0x2a1a10, { pos: [s * 0.055, 0.01, 0.14], outline: false }));
  torso.add(head);
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.userData.anim = true;
    arm.position.set(s * 0.29, 0.56, 0);
    arm.add(part(G.capsule(0.06, 0.38), armor ?? tunic, { pos: [0, -0.24, 0], map: armor !== null ? metalTex() : cloth, metal: armor !== null ? 0.6 : 0, outline: 0.02 }));
    arm.add(part(G.sphere(0.065, 8, 6), SKIN, { pos: [0, -0.5, 0], outline: 0.015 }));
    torso.add(arm);
    arms.push(arm);
  }
  return { body: B, legs, armL: arms[0], armR: arms[1], head, torso };
}

/** Копейщик: шлем-шапель, круглый щит в цвет хозяина, длинное копьё. */
function buildSpearman(B: THREE.Group, color: number): Rig {
  const r = infantry(B, color, STEEL);
  r.head.add(part(G.halfSphere(0.18), STEEL, { pos: [0, 0.03, 0], metal: 0.8, map: metalTex(), outline: 0.02 }));
  r.head.add(part(G.cyl(0.3, 0.3, 0.03, 16), STEEL, { pos: [0, 0.04, 0], metal: 0.8, outline: 0.015 }));
  // Щит
  const sh = new THREE.Group();
  sh.add(part(G.cyl(0.34, 0.34, 0.05, 18), color, { rot: [Math.PI / 2, 0, 0], map: woodTex(), outline: 0.02 }));
  sh.add(part(G.torus(0.33, 0.03, Math.PI * 2, 4, 20), IRON, { metal: 0.7, outline: false }));
  sh.add(part(G.sphere(0.08, 8, 6), STEEL, { pos: [0, 0, 0.04], metal: 0.9, outline: false }));
  sh.add(part(G.box(0.08, 0.5, 0.02), shade(color, 0.6), { pos: [0, 0, 0.03], outline: false }));
  sh.position.set(-0.08, -0.38, 0.18);
  sh.rotation.y = -0.3;
  r.armL.add(sh);
  // Копьё — вперёд, остриём к врагу
  const sp = new THREE.Group();
  sp.add(part(G.cyl(0.03, 0.035, 2.6, 6), 0x8a6a3a, { rot: [Math.PI / 2, 0, 0], map: woodTex(), outline: 0.012 }));
  sp.add(part(G.cone(0.07, 0.32, 6), STEEL, { pos: [0, 0, 1.45], rot: [Math.PI / 2, 0, 0], metal: 0.9, outline: 0.012 }));
  sp.position.set(0, -0.5, 0.45);
  r.armR.add(sp);
  r.armR.rotation.x = -0.55;
  r.armL.rotation.x = -0.6;
  return r;
}

/** Лучник: капюшон, кожаная куртка с перевязью цвета хозяина, лук и колчан. */
function buildBowman(B: THREE.Group, color: number): Rig {
  const r = infantry(B, 0x6a7a3a, null);
  r.torso.add(part(G.box(0.12, 0.62, 0.05), color, { pos: [0, 0.32, 0.17], rot: [0, 0, 0.6], map: clothTex(), outline: false }));
  r.head.add(part(G.cone(0.2, 0.34, 8), color, { pos: [0, 0.12, -0.03], map: clothTex(), outline: 0.02 }));
  r.head.add(part(G.cyl(0.2, 0.24, 0.12, 10), color, { pos: [0, -0.1, -0.02], map: clothTex(), outline: false }));
  // Колчан со стрелами
  const q = new THREE.Group();
  q.add(part(G.cyl(0.08, 0.07, 0.55, 8), 0x7a4a26, { map: leatherTex(), outline: 0.015 }));
  for (let i = 0; i < 4; i++) q.add(part(G.box(0.05, 0.08, 0.01), 0xeeeeee, { pos: [(i - 1.5) * 0.03, 0.32, 0], outline: false }));
  q.position.set(0.1, 0.4, -0.22);
  q.rotation.z = -0.4;
  r.torso.add(q);
  // Лук в левой руке
  const bow = new THREE.Group();
  bow.add(part(G.torus(0.48, 0.025, Math.PI * 0.85, 4, 16), 0x6a4024, { rot: [0, Math.PI / 2, Math.PI / 2 + Math.PI * 0.075], outline: 0.012 }));
  bow.add(part(G.cyl(0.006, 0.006, 0.86, 3), 0xeeeeee, { pos: [0, 0, -0.1], outline: false }));
  bow.position.set(0, -0.52, 0.12);
  r.armL.add(bow);
  r.armL.rotation.x = -1.2;
  r.armR.rotation.x = -1.0;
  return r;
}

/** Рыцарь на коне: попона цвета хозяина, латы, шлем с плюмажем, меч и щит. */
function buildKnight(B: THREE.Group, color: number, legs: THREE.Group[]): { armR: THREE.Group; head: THREE.Group; neck: THREE.Group; rider: THREE.Group } {
  const horse = 0x6a4a32;
  const hide = new THREE.Group();
  B.add(hide);
  hide.add(part(G.capsule(0.36, 0.95), horse, { pos: [0, 1.15, 0], rot: [Math.PI / 2, 0, 0], scale: [0.9, 1, 1], outline: 0.025 }));
  // Попона
  hide.add(part(G.cyl(0.46, 0.52, 0.55, 14, ), color, { pos: [0, 1.0, -0.05], scale: [0.95, 1, 1.6], map: clothTex(), outline: 0.02 }));
  hide.add(part(G.box(0.98, 0.08, 1.5), GOLD, { pos: [0, 0.74, -0.05], metal: 0.8, outline: false }));
  // Шея и голова коня
  const neck = new THREE.Group();
  neck.userData.anim = true;
  neck.position.set(0, 1.35, 0.6);
  neck.add(part(G.capsule(0.2, 0.5), horse, { pos: [0, 0.3, 0.12], rot: [0.55, 0, 0], outline: 0.02 }));
  neck.add(part(G.box(0.24, 0.26, 0.62), horse, { pos: [0, 0.6, 0.42], rot: [0.5, 0, 0], outline: 0.02 }));
  neck.add(part(G.box(0.26, 0.22, 0.5), STEEL, { pos: [0, 0.66, 0.4], rot: [0.5, 0, 0], metal: 0.8, map: metalTex(), outline: 0.015 }));
  for (const s of [-1, 1]) neck.add(part(G.cone(0.05, 0.16, 4), horse, { pos: [s * 0.08, 0.86, 0.22], outline: false }));
  neck.add(part(G.box(0.06, 0.5, 0.2), 0x2a1a10, { pos: [0, 0.5, 0.0], rot: [0.55, 0, 0], outline: false }));
  B.add(neck);
  // Хвост
  B.add(part(G.cone(0.1, 0.7, 6), 0x2a1a10, { pos: [0, 1.0, -0.82], rot: [-2.6, 0, 0], outline: false }));
  for (const [x, z] of [[-0.2, 0.45], [0.2, 0.45], [-0.2, -0.45], [0.2, -0.45]]) {
    const leg = new THREE.Group();
    leg.userData.anim = true;
    leg.position.set(x, 0.92, z);
    leg.add(part(G.capsule(0.08, 0.62), horse, { pos: [0, -0.42, 0], outline: 0.02 }));
    leg.add(part(G.cyl(0.08, 0.1, 0.1, 8), 0x2a2420, { pos: [0, -0.86, 0], outline: false }));
    B.add(leg);
    legs.push(leg);
  }
  // Всадник
  const rider = new THREE.Group();
  rider.userData.anim = true;
  rider.position.set(0, 1.5, -0.05);
  B.add(rider);
  rider.add(part(G.capsule(0.21, 0.32), STEEL, { pos: [0, 0.32, 0], scale: [1, 1, 0.85], metal: 0.8, map: metalTex(), outline: 0.025 }));
  rider.add(part(G.box(0.36, 0.42, 0.3), color, { pos: [0, 0.3, 0.02], map: clothTex(), outline: 0.015 }));
  for (const s of [-1, 1]) rider.add(part(G.capsule(0.08, 0.3), STEEL, { pos: [s * 0.3, -0.05, 0.12], rot: [-1.2, 0, s * 0.35], metal: 0.8, outline: 0.02 }));
  const head = new THREE.Group();
  head.userData.anim = true;
  head.position.y = 0.8;
  head.add(part(G.cyl(0.16, 0.17, 0.34, 12), STEEL, { metal: 0.85, map: metalTex(), outline: 0.02 }));
  head.add(part(G.box(0.22, 0.03, 0.02), 0x1a1a1a, { pos: [0, 0.03, 0.165], outline: false }));
  head.add(part(G.cone(0.16, 0.1, 12), STEEL, { pos: [0, 0.22, 0], metal: 0.85, outline: 0.015 }));
  head.add(part(G.capsule(0.07, 0.3), color, { pos: [0, 0.32, -0.1], rot: [-0.9, 0, 0], map: clothTex(), outline: 0.015 }));
  rider.add(head);
  // Щит
  const sh = new THREE.Group();
  sh.add(part(G.box(0.46, 0.6, 0.05), color, { map: woodTex(), outline: 0.02 }));
  sh.add(part(G.cone(0.23, 0.3, 4), color, { pos: [0, -0.44, 0], rot: [Math.PI, Math.PI / 4, 0], scale: [1, 1, 0.12], outline: false }));
  sh.add(part(G.box(0.08, 0.66, 0.02), GOLD, { pos: [0, -0.04, 0.03], metal: 0.8, outline: false }));
  sh.position.set(-0.34, 0.3, 0.12);
  sh.rotation.y = -0.4;
  rider.add(sh);
  // Рука с мечом
  const armR = new THREE.Group();
  armR.userData.anim = true;
  armR.position.set(0.3, 0.55, 0);
  armR.add(part(G.capsule(0.065, 0.36), STEEL, { pos: [0, -0.22, 0], metal: 0.8, outline: 0.02 }));
  const sword = new THREE.Group();
  sword.add(part(G.box(0.07, 0.95, 0.025), 0xdde4ec, { pos: [0, 0.5, 0], metal: 0.95, outline: 0.012 }));
  sword.add(part(G.box(0.3, 0.05, 0.06), GOLD, { metal: 0.8, outline: false }));
  sword.add(part(G.cyl(0.03, 0.03, 0.18, 6), 0x3a2a1e, { pos: [0, -0.1, 0], outline: false }));
  sword.position.set(0, -0.48, 0.06);
  sword.rotation.x = 1.1;
  armR.add(sword);
  armR.rotation.x = -0.3;
  rider.add(armR);
  return { armR, head, neck, rider };
}

/** Катапульта на колёсах: рама, ложка с камнем на рычаге, вымпел хозяина. */
function buildCatapult(B: THREE.Group, color: number, wheels: THREE.Group[]): THREE.Group {
  const wood = woodTex();
  for (const s of [-1, 1]) B.add(part(G.box(0.16, 0.2, 2.2), DARK_WOOD, { pos: [s * 0.55, 0.55, 0], map: wood }));
  for (const z of [-0.9, 0, 0.9]) B.add(part(G.box(1.26, 0.14, 0.16), DARK_WOOD, { pos: [0, 0.55, z], map: wood }));
  for (const s of [-1, 1]) for (const z of [-0.75, 0.75]) {
    const w = new THREE.Group();
    w.userData.anim = true;
    w.position.set(s * 0.72, 0.42, z);
    w.add(part(G.cyl(0.42, 0.42, 0.12, 12), WOOD, { rot: [0, 0, Math.PI / 2], map: wood, outline: 0.02 }));
    w.add(part(G.torus(0.4, 0.035, Math.PI * 2, 4, 16), IRON, { rot: [0, Math.PI / 2, 0], metal: 0.7, outline: false }));
    for (const k of [0, 1]) w.add(part(G.box(0.05, 0.76, 0.06), DARK_WOOD, { rot: [k * Math.PI / 2, 0, 0], outline: false }));
    B.add(w);
    wheels.push(w);
  }
  // Стойки и перекладина-упор
  for (const s of [-1, 1]) B.add(part(G.box(0.14, 1.1, 0.14), WOOD, { pos: [s * 0.45, 1.1, 0.35], map: wood }));
  B.add(part(G.box(1.04, 0.16, 0.18), WOOD, { pos: [0, 1.62, 0.35], map: wood }));
  B.add(part(G.cyl(0.18, 0.18, 0.9, 10), 0xb8a888, { pos: [0, 0.78, -0.45], rot: [0, 0, Math.PI / 2], outline: 0.015 }));
  const arm = new THREE.Group();
  arm.userData.anim = true;
  arm.position.set(0, 0.78, -0.45);
  arm.add(part(G.box(0.14, 0.14, 1.8), 0x9a6a3a, { pos: [0, 0, -0.8], map: wood }));
  arm.add(part(G.cyl(0.26, 0.18, 0.16, 10), 0x6a4024, { pos: [0, 0.08, -1.7], map: wood }));
  arm.add(part(G.dodeca(0.17), 0x8a8478, { pos: [0, 0.24, -1.7], map: stoneTex(), outline: 0.015 }));
  arm.rotation.x = 0.1;
  B.add(arm);
  // Вымпел
  B.add(part(G.cyl(0.03, 0.03, 1.3, 5), DARK_WOOD, { pos: [-0.55, 1.2, -1.0], outline: false }));
  B.add(part(G.box(0.03, 0.3, 0.5), color, { pos: [-0.55, 1.7, -1.27], map: clothTex(), outline: false }));
  return arm;
}

/** Статичная фигура для строя в поселении (без склейки — её склеит сцена). */
export function soldierFigure(kind: 'spearman' | 'bowman' | 'knight' | 'catapult', color: number): THREE.Group {
  const B = new THREE.Group();
  if (kind === 'spearman') buildSpearman(B, color);
  else if (kind === 'bowman') buildBowman(B, color);
  else if (kind === 'knight') buildKnight(B, color, []);
  else buildCatapult(B, color, []);
  B.scale.setScalar(kind === 'catapult' ? 1 : 0.9);
  return B;
}

// ------------------------------------------------------------------ отряд или сооружение на поле боя

const STRUCT = new Set<MinionKind>(['tower', 'gate', 'treb']);
export const isUnitKind = (k: MinionKind) => k === 'spearman' || k === 'bowman' || k === 'knight' || k === 'catapult' || STRUCT.has(k);

/** Модель отряда или сооружения осады (тот же интерфейс, что у помощников призывателя). */
export class UnitModel {
  readonly kind: MinionKind;
  readonly root = new THREE.Group();
  readonly height: number;
  /** Сооружение не поворачивается целиком — целится только стрелок или рычаг. */
  readonly fixed: boolean;
  private body = new THREE.Group();
  private legs: THREE.Group[] = [];
  private wheels: THREE.Group[] = [];
  private armR: THREE.Group | null = null;
  private armL: THREE.Group | null = null;
  private head: THREE.Group | null = null;
  private neck: THREE.Group | null = null;
  private torso: THREE.Group | null = null;
  private lever: THREE.Group | null = null;
  private anim = newAnim();
  private leaves: THREE.Object3D[] = [];
  private t = Math.random() * 10;
  private walk = 0;
  private atkT = 9;
  private popT = 0;
  private appearT = 0;
  private aimRot = 0;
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
      g.traverse((o) => o.userData.leaf !== undefined && this.leaves.push(o));
      this.height = lvl <= 1 ? 2.2 : 3.4;
    } else {
      this.root.add(blobShadow(kind === 'knight' ? 1.6 : kind === 'catapult' ? 2.2 : 0.9));
      if (kind === 'spearman') this.rig(buildSpearman(this.body, color));
      else if (kind === 'bowman') this.rig(buildBowman(this.body, color));
      else if (kind === 'knight') {
        const k = buildKnight(this.body, color, this.legs);
        this.armR = k.armR;
        this.head = k.head;
        this.neck = k.neck;
        this.torso = k.rider;
      } else this.lever = buildCatapult(this.body, color, this.wheels);
      this.body.scale.setScalar(kind === 'catapult' ? 1 : 0.9);
      this.height = kind === 'knight' ? 2.75 : kind === 'catapult' ? 1.9 : 1.75;
    }
    if (this.fixed) {
      for (const o of [...this.anim.archers, ...this.anim.flags, ...this.anim.arms, ...this.leaves]) o.userData.dynamic = true;
      this.body.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
      bakeStatic(this.body, 100);
    } else bake(this.body);
  }

  private rig(r: Rig) {
    this.legs = r.legs;
    this.armL = r.armL;
    this.armR = r.armR;
    this.head = r.head;
    this.torso = r.torso;
    this.armL.userData.base = this.armL.rotation.x;
    this.armR.userData.base = this.armR.rotation.x;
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
    this.popT = 0.15;
  }

  /** Куда целится сооружение (поворот в мире). */
  aim(rot: number) {
    this.aimRot = rot;
  }

  update(dt: number, moving: boolean) {
    this.t += dt;
    this.atkT += dt;
    this.appearT = Math.min(1, this.appearT + dt * 3);
    const t = this.t;
    const k = this.kind;
    if (moving) this.walk += dt * (k === 'knight' ? 11 : k === 'catapult' ? 3 : 9);
    const sw = moving ? Math.sin(this.walk) : 0;
    if (k === 'spearman' || k === 'bowman') {
      this.legs.forEach((l, i) => (l.rotation.x = sw * 0.7 * (i === 0 ? 1 : -1)));
      this.body.position.y = moving ? Math.abs(sw) * 0.04 : 0;
      const a = this.atkT;
      if (k === 'spearman') {
        // Выпад копьём
        const th = a < 0.4 ? Math.sin((a / 0.4) * Math.PI) : 0;
        this.armR!.rotation.x = this.armR!.userData.base - th * 0.5;
        this.armR!.position.z = th * 0.25;
        this.torso!.rotation.x = th * 0.18;
      } else {
        // Натянуть тетиву и отпустить
        const draw = a < 0.5 ? Math.min(1, a / 0.35) : a < 0.6 ? 1 - (a - 0.5) / 0.1 : 0;
        this.armR!.rotation.x = this.armR!.userData.base + draw * 0.4;
        this.armR!.position.z = -draw * 0.18;
      }
      this.armL!.rotation.x = this.armL!.userData.base + (k === 'spearman' ? sw * 0.15 : 0);
      this.head!.rotation.y = Math.sin(t * 0.7) * 0.12;
    } else if (k === 'knight') {
      // Конь идёт рысью: диагональные пары ног вместе
      this.legs.forEach((l, i) => (l.rotation.x = sw * 0.6 * (i === 0 || i === 3 ? 1 : -1)));
      this.body.position.y = moving ? Math.abs(Math.sin(this.walk)) * 0.07 : Math.sin(t * 1.4) * 0.01;
      this.neck!.rotation.x = (moving ? Math.sin(this.walk * 2) * 0.06 : Math.sin(t * 0.9) * 0.05) - 0.02;
      const a = this.atkT;
      const sl = a < 0.5 ? Math.sin((a / 0.5) * Math.PI) : 0;
      this.armR!.rotation.x = -0.3 - (a < 0.18 ? (a / 0.18) * 1.8 : a < 0.5 ? 1.8 - ((a - 0.18) / 0.32) * 2.4 : 0) * (a < 0.5 ? 1 : 0);
      this.torso!.rotation.y = -sl * 0.3;
      this.head!.rotation.y = Math.sin(t * 0.6) * 0.1;
    } else if (k === 'catapult') {
      this.wheels.forEach((w) => (w.rotation.x = this.walk * 0.9));
      // Ложка взмывает вперёд и медленно опускается
      const a = this.atkT;
      const sw2 = a < 0.25 ? a / 0.25 : a < 2.2 ? 1 - (a - 0.25) / 1.95 : 0;
      this.lever!.rotation.x = 0.1 + sw2 * 1.7;
    } else if (k === 'tower') {
      for (const ar of this.anim.archers) ar.rotation.y = lerpAng(ar.rotation.y, this.aimRot, Math.min(1, dt * 6));
      this.anim.flags.forEach((o, i) => (o.rotation.y = (o.userData.ry ??= o.rotation.y) + Math.sin(t * 2.6 + i) * 0.18));
    } else if (k === 'treb') {
      // Требушет разворачивается к цели и мечет
      this.body.rotation.y = lerpAng(this.body.rotation.y, this.aimRot, Math.min(1, dt * 1.5));
      const a = this.atkT;
      const base = this.lever!.userData.base as number;
      const sw2 = a < 0.45 ? a / 0.45 : a < 3.5 ? 1 - (a - 0.45) / 3.05 : 0;
      this.lever!.rotation.x = base + sw2 * 2.2;
    }
    // Появление; гибель: солдат падает, сооружение рушится и уходит в землю
    let s = this.appearT < 1 ? 0.3 + 0.7 * (1 - Math.pow(1 - this.appearT, 3)) : 1;
    if (this.dying > 0) {
      this.dying += dt;
      const d = this.dying;
      if (this.fixed) {
        this.body.position.y = -Math.min(1, d * 0.9) * this.height * 0.8;
        this.body.rotation.z = Math.sin(d * 9) * 0.05 * (1 - Math.min(1, d));
        for (const l of this.leaves) l.rotation.x = Math.min(1.5, d * 2.5);
        if (d > 1.0) s *= Math.max(0, 1 - (d - 1.0) * 3);
      } else {
        this.body.rotation.x = -Math.min(1.4, d * 4);
        this.body.position.y = -Math.max(0, d - 0.4) * 0.6;
        if (d > 0.6) s *= Math.max(0, 1 - (d - 0.6) * 3);
      }
    }
    if (this.popT > 0) {
      this.popT -= dt;
      s *= 1 + (this.popT / 0.15) * (this.fixed ? 0.03 : 0.1);
    }
    this.root.scale.setScalar(Math.max(0.001, s));
  }

  /** Сколько длится гибель (рушится сооружение дольше, чем падает солдат). */
  get deathTime(): number {
    return this.fixed ? 1.4 : 0.95;
  }
}

function lerpAng(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}
