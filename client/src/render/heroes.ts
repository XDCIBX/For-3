import * as THREE from 'three';
import type { Equip, HeroClass, Item, Rarity } from '@game/shared';
import { G, RARITY_HEX, blobShadow, glow, part, toon } from './toon';
import { chainTex, clothTex, hairTex, leatherTex, membraneTex, metalTex, texturize, woodTex } from './textures';
import { bake, releaseBaked, unbake } from './bake';
import { earShape, footShape, gait, handShape, headShape, legHeight, limb, noseShape, torsoFrontZ, torsoShape, type LegPose } from './anatomy';
import { braid, cape, fine, finest, foldedSkirt, furPatch, rivetRing, stitchRing, strands } from './details';
import { buildClassArmor, gearPal } from './classArmor';
import { buildAmulet, buildBoots, buildHelmet, buildRing, buildShield, RANK, torsoCross, torsoPatch, type Built, type Rig } from './equipment';
import { buildWeapon, makeBowDraw, poseBowDraw, type BowDraw } from './weapons';
import { block, lathe, plate, tube } from './forge';

const SKIN = 0xdfa983;
/**
 * Анатомия класса: длины бедра/голени/плеча/предплечья, размер головы (доля от
 * базовой), общий масштаб, коренастость торса и толщина конечностей.
 */
const BUILD: Record<HeroClass, { thigh: number; shin: number; upper: number; fore: number; head: number; k: number; stout: number; limb: number }> = {
  warrior: { thigh: 0.42, shin: 0.4, upper: 0.3, fore: 0.27, head: 0.56, k: 0.9, stout: 0.3, limb: 1.1 },
  mage: { thigh: 0.42, shin: 0.4, upper: 0.3, fore: 0.27, head: 0.56, k: 0.9, stout: 0, limb: 0.9 },
  archer: { thigh: 0.43, shin: 0.41, upper: 0.3, fore: 0.28, head: 0.55, k: 0.9, stout: 0, limb: 0.92 },
  hunter: { thigh: 0.43, shin: 0.41, upper: 0.3, fore: 0.28, head: 0.55, k: 0.9, stout: 0.1, limb: 0.97 },
  summoner: { thigh: 0.42, shin: 0.4, upper: 0.3, fore: 0.27, head: 0.56, k: 0.9, stout: 0, limb: 0.9 },
  werewolf: { thigh: 0.44, shin: 0.44, upper: 0.33, fore: 0.32, head: 0.66, k: 0.92, stout: 0.5, limb: 1.25 },
  dwarf: { thigh: 0.3, shin: 0.27, upper: 0.25, fore: 0.22, head: 0.7, k: 1, stout: 0.8, limb: 1.3 },
};
/** Высота лодыжки над землёй (стопа с подошвой). */
const ANKLE_H = 0.11;
const DARK = 0x24160f;

export interface HeroAnimInput {
  speed: number;
  dead: boolean;
  stun: boolean;
  frozen: boolean;
  whirl: boolean;
  dash: boolean;
  invuln: boolean;
  buff: boolean;
  demon?: boolean;
  beast?: boolean;
}

// Палитры классов — по образам из присланного набора моделей (лучник — шалфейно-зелёный, маг — лавандовый,
// охотник — сланцево-серый с красным, призыватель — фиолетовый с золотом, оборотень — серый мех, гном — сталь и кожа)
const LEG_COL: Record<HeroClass, number> = { warrior: 0x6a7078, mage: 0x4a3e6e, archer: 0x5f7564, hunter: 0x464b58, summoner: 0x4e3f63, werewolf: 0x7e8486, dwarf: 0x7a5636 };
const TORSO_COL: Record<HeroClass, number> = { warrior: 0xebe2cc, mage: 0x8571bd, archer: 0x6e9277, hunter: 0x5b6070, summoner: 0x7a5f97, werewolf: 0x7e8486, dwarf: 0xa3adb5 };
const SLEEVE_COL: Record<HeroClass, number> = { warrior: 0xa7b1bb, mage: 0x8571bd, archer: 0x6e9277, hunter: 0x6a7080, summoner: 0x7a5f97, werewolf: 0x7e8486, dwarf: 0x8a5e3e };
/** Сапоги без вещи из лавки, пояс и его пряжка. */
const BOOT_COL: Record<HeroClass, number> = { warrior: 0x6a4428, mage: 0x4a3a2e, archer: 0x5c6a5e, hunter: 0x34363f, summoner: 0x5a3e2e, werewolf: 0x4a4f52, dwarf: 0x5a3a22 };
const BELT_COL: Record<HeroClass, number> = { warrior: 0x5a3a22, mage: 0x4a3a6a, archer: 0x6a4428, hunter: 0x9a2a26, summoner: 0x5a3a22, werewolf: 0x4a3020, dwarf: 0x4a2e1a };
const BUCKLE_COL: Record<HeroClass, number> = { warrior: 0xc9d0d6, mage: 0xe0b84a, archer: 0xd8b048, hunter: 0x8a909a, summoner: 0xe0b84a, werewolf: 0xd8b048, dwarf: 0xe0b84a };
/** Торс-металл у класса без доспеха из лавки (кираса гнома), рукава-металл (сталь рыцаря). */
const METAL_TORSO: Partial<Record<HeroClass, boolean>> = { dwarf: true };
const METAL_SLEEVE: Partial<Record<HeroClass, boolean>> = { warrior: true };
const DEFAULT_WEAPON: Record<HeroClass, string> = { warrior: 'sword', mage: 'staff', archer: 'bow', hunter: 'glaives', summoner: 'totemstaff', werewolf: 'claws', dwarf: 'blunderbuss' };
const HAND_COL: Partial<Record<HeroClass, number>> = { warrior: 0x7d8894, hunter: 0x3a3d48, werewolf: 0x4a4f52, dwarf: 0x6a4428 };
/** Насколько крупнее рисуется оружие в руках — чтобы его было видно сверху. */
const WEAPON_SCALE: Record<HeroClass, number> = { warrior: 1.3, mage: 1.15, archer: 1.2, hunter: 1.25, summoner: 1.15, werewolf: 1.35, dwarf: 1.3 };
const FUR = 0x7e8486;
const FUR_DARK = 0x50565a;
const FUR_LIGHT = 0xd2c6b4;
const BEARD = 0xd9a64a;
const FEL = 0x5dff8a;
const SPIRIT = 0xc08cff;

/** Забрало: сектор купола выдвигается вперёд заострённым «клювом» (snout) и слегка выпуклым лбом (crown). */
const visorCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function visorGeo(base: THREE.BufferGeometry, snout: number, crown: number): THREE.BufferGeometry {
  const hit = visorCache.get(base);
  if (hit) return hit;
  const g = base.clone();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    if (z <= 0) continue;
    const dz = snout * Math.exp(-Math.abs(x) / 0.12) * Math.exp(-(((y + 0.1) / 0.12) ** 2)) + crown * Math.exp(-((x / 0.2) ** 2));
    p.setZ(i, z + dz);
  }
  g.computeVertexNormals();
  visorCache.set(base, g);
  return g;
}

/** Шапка лучника: купол с вытянутым вперёд носом и полями, загнутыми вверх по бокам и сзади. */
let capCache: { lvl: number; g: THREE.BufferGeometry } | null = null;
function capGeo(): THREE.BufferGeometry {
  const lvl = fine() ? 2 : 1;
  if (capCache?.lvl === lvl) return capCache.g;
  const g = lathe('archcap', [[0.0, 0.3], [0.14, 0.28], [0.3, 0.2], [0.4, 0.08], [0.43, 0.02], [0.52, 0.04], [0.56, 0.12]], 26).clone();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    const r = Math.hypot(x, z);
    const a = Math.atan2(x, z); // 0 — вперёд
    // Спереди нос шапки вытянут и опущен, поля спереди не загнуты
    const front = Math.max(0, Math.cos(a));
    if (r > 0.42) y -= (y - 0.02) * front * 0.9;
    z += front ** 3 * (r > 0.3 ? 0.14 : 0.04);
    y += (1 - front) * (r > 0.42 ? 0.03 : 0);
    // Сплюснута с боков
    p.setXYZ(i, x * 0.9, y, z * 1.08);
  }
  g.computeVertexNormals();
  capCache = { lvl, g };
  return g;
}

const HELM_COLORS: Record<string, Record<Rarity, number>> = {
  helm: { common: 0x9aa6b2, rare: 0x5b8fd0, epic: 0x8a5ac7, legendary: 0xf0c04a, relic: 0x6a1c22 },
  hood: { common: 0x7a6a55, rare: 0x2f6aa8, epic: 0x4a2f78, legendary: 0xc9343a, relic: 0x5a0f14 },
};
function eye(x: number, iris = 0x5a3a22, lid = SKIN): THREE.Group {
  const g = new THREE.Group();
  if (fine()) {
    // Верхнее веко: глаз не «кукольный», взгляд живее
    const l = new THREE.Mesh(G.halfSphere(0.082), toon(lid, { rough: 0.55 }));
    l.scale.set(1.04, 0.42, 0.52);
    l.position.set(0, 0.014, 0.002);
    l.rotation.x = -0.25;
    g.add(l);
  }
  const white = new THREE.Mesh(G.sphere(0.075, 12, 8), toon(0xece6dc, { rough: 0.25 }));
  white.scale.set(1, 0.55, 0.45);
  const pupil = new THREE.Mesh(G.sphere(0.04, 10, 8), toon(iris, { rough: 0.2 }));
  pupil.position.set(0, 0, 0.022);
  pupil.scale.set(1, 1, 0.55);
  const dot = new THREE.Mesh(G.sphere(0.018, 8, 6), toon(0x0a0806, { rough: 0.15 }));
  dot.position.set(0, 0, 0.042);
  g.add(white, pupil, dot);
  g.position.set(x, 0.03, 0.345);
  g.rotation.y = x * 0.9;
  return g;
}

/** Модель героя: реалистичные пропорции, процедурная анимация, видимая экипировка. */
export class HeroModel {
  readonly cls: HeroClass;
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  private hips = new THREE.Group();
  private torsoG = new THREE.Group();
  private torso!: THREE.Mesh;
  private head = new THREE.Group();
  private eyes: THREE.Group[] = [];
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private handL = new THREE.Group();
  private handR = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  /** Колени, лодыжки и локти — вторые звенья конечностей. */
  private kneeL = new THREE.Group();
  private kneeR = new THREE.Group();
  private ankleL = new THREE.Group();
  private ankleR = new THREE.Group();
  private elbowL = new THREE.Group();
  private elbowR = new THREE.Group();
  /** Детали сапог (стопа и голенище) — перекрашиваются обувью. */
  private bootParts: THREE.Mesh[] = [];
  /** Брови, уши, макушка: прячутся под шлемом и капюшоном (иначе прорастают сквозь них). */
  private brows: THREE.Mesh[] = [];
  private ears: THREE.Mesh[] = [];
  private readonly B: (typeof BUILD)[HeroClass];
  private poseL: LegPose = { thigh: 0, knee: 0, ankle: 0 };
  private poseR: LegPose = { thigh: 0, knee: 0, ankle: 0 };
  private headgear = new THREE.Group();
  private weapon = new THREE.Group();
  private weapon2: THREE.Group | null = null;
  /** Натянутая тетива лука: две половины к руке и стрела на ней. */
  private bowDraw: BowDraw | null = null;
  private demonG = new THREE.Group();
  private wings: THREE.Group[] = [];
  private spiritOrbs: THREE.Group | null = null;
  /** Оборотень: хвост и облик зверя (грива, горящие глаза). */
  private tail: THREE.Group | null = null;
  private beastG = new THREE.Group();
  private beastTorso = new THREE.Group();
  private beastHead = new THREE.Group();
  private demonTorso = new THREE.Group();
  /** Сложенные крылья охотника за спиной: в демонической форме сжимаются (их место занимают раскрытые). */
  private foldWings: THREE.Group | null = null;
  private demonHead = new THREE.Group();
  private beastK = 0;
  /** Базовые пропорции тела (гном — коренастый). */
  private bodyScale = new THREE.Vector3(1, 1, 1);
  private built: Built = { parts: [], glow: [], spin: [] };
  private sleeves: THREE.Mesh[] = [];
  private baseSleeveColor = 0;
  private spinParts: THREE.Object3D[] = [];
  /** Светящиеся и вращающиеся детали самого класса (не экипировки). */
  private classGlow: THREE.Object3D[] = [];
  private classSpin: THREE.Object3D[] = [];
  private beastRing: THREE.Object3D | null = null;
  private stunStars = new THREE.Group();
  private ice: THREE.Mesh;
  private aura: THREE.Mesh;
  private buffRing: THREE.Mesh;
  private shieldBubble: THREE.Mesh;
  /** Щит воина: перестраивается по редкости лат. */
  private shield: THREE.Group | null = null;
  private trimMeshes: THREE.Object3D[] = [];
  /** Детали образа класса, которые прячутся под любым доспехом из лавки (у мага trimMeshes перекрашиваются, а не прячутся). */
  private baseParts: THREE.Object3D[] = [];
  private glowParts: THREE.Object3D[] = [];
  private t = Math.random() * 10;
  private walkPhase = 0;
  private castT = 99;
  private castS = 0;
  /** Оборотень бьёт поочерёдно правой и левой лапой. */
  private clawSide = 1;
  private castDur = 0.3;
  private blinkT = 2 + Math.random() * 3;
  /** Взгляд: глаза изредка переводят взгляд в сторону и обратно (быстрый поворот — саккада). */
  private gazeT = 1 + Math.random() * 2;
  private gaze = [0, 0];
  private gazeCur = [0, 0];
  private popT = 0;
  private deadT = 0;
  /** Время с начала гибели (замирает, пока герой встаёт), как падает: −1 навзничь, 1 ничком; крен. */
  private dieT = 0;
  private dieDir = -1;
  private dieSide = 0;
  private dieHit = false;
  /** Тело ударилось о землю (движок поднимает пыль и сбрасывает). */
  impact = 0;
  private cheerT = 99;
  private whirlA = 0;
  private equipKey = '';
  private baseTorsoColor: number;
  weaponTpl = '';
  /** Насколько ярко «искрит» оружие: 0 — нет, больше — чаще (эпические и выше, посохи). */
  weaponSparkle = 0;
  weaponSparkleColor = 0xffffff;

  constructor(cls: HeroClass) {
    this.cls = cls;
    // Группы с собственной анимацией (остальные склеиваются с родителем)
    this.B = BUILD[cls];
    for (const g of [this.torsoG, this.head, this.armL, this.armR, this.legL, this.legR, this.kneeL, this.kneeR, this.ankleL, this.ankleR, this.elbowL, this.elbowR, this.handL, this.handR]) g.userData.anim = true;
    this.root.add(blobShadow(1.4));
    this.root.add(this.body);
    this.body.add(this.hips, this.torsoG);
    this.hips.position.y = 0.55;
    this.torsoG.position.y = 0.55;

    const B = this.B;
    const L = B.limb;
    const hipH = B.thigh + B.shin + ANKLE_H;
    this.hips.position.y = this.torsoG.position.y = hipH;
    const skin = cls === 'werewolf' ? FUR : SKIN;

    // Ноги: бедро → колено → голень → лодыжка → стопа
    for (const [leg, knee, ankle, x] of [
      [this.legL, this.kneeL, this.ankleL, -0.13],
      [this.legR, this.kneeR, this.ankleR, 0.13],
    ] as const) {
      leg.position.x = x;
      this.hips.add(leg);
      leg.add(part(limb(0.115 * L, 0.078 * L, B.thigh, 0.1), LEG_COL[cls], { pos: [0, 0, 0], ...(cls === 'warrior' ? { map: chainTex(), metal: 0.55, rough: 0.5 } : {}) }));
      knee.position.y = -B.thigh;
      leg.add(knee);
      knee.add(part(limb(0.078 * L, 0.055 * L, B.shin, 0.2), LEG_COL[cls], {}));
      // Голенище сапога
      const shaft = part(G.cyl(0.072 * L, 0.066 * L, B.shin * 0.55, 12), BOOT_COL[cls], { pos: [0, -B.shin * 0.72, 0] });
      knee.add(shaft);
      ankle.position.y = -B.shin;
      knee.add(ankle);
      const foot = part(footShape(L), BOOT_COL[cls], {});
      ankle.add(foot);
      this.bootParts.push(shaft, foot);
      if (fine()) {
        const strap = part(G.torus(0.071 * L, 0.011, Math.PI * 2, 4, 14), 0x3a2414, { pos: [0, -B.shin * 0.82, 0], rot: [Math.PI / 2, 0, 0], outline: false });
        const bk = part(G.box(0.035, 0.03, 0.012), 0xc8a24a, { pos: [x > 0 ? 0.05 : -0.05, -B.shin * 0.82, 0.05], rot: [0, x > 0 ? 0.8 : -0.8, 0], outline: false });
        knee.add(strap, bk);
        this.bootParts.push(strap);
        if (finest()) knee.add(part(stitchRing(0.07 * L, 22, 0.012, 0.004), 0xc9a36a, { pos: [0, -B.shin * 0.5, 0], outline: false }));
      }
    }

    // Торс: таз, талия, грудная клетка
    this.baseTorsoColor = TORSO_COL[cls];
    this.torso = part(torsoShape(1, 1.12, B.stout), this.baseTorsoColor, {});
    this.torsoG.add(this.torso);
    const belt = part(G.cyl(0.272, 0.272, 0.09, 20), BELT_COL[cls], { pos: [0, 0.12, 0], scale: [1.02, 1, 0.82] });
    // У воина пряжка стальная, у остальных — латунная
    const buckleCol = BUCKLE_COL[cls];
    const buckle = part(G.box(0.11, 0.08, 0.03), buckleCol, { pos: [0, 0.12, 0.225], rot: [0, 0, 0], metal: 0.85, rough: 0.3 });
    this.torsoG.add(belt, buckle);
    if (fine()) {
      for (const y of [0.155, 0.085]) this.torsoG.add(part(stitchRing(0.278, 34), 0xc9a36a, { pos: [0, y, 0], scale: [1.02, 1, 0.82], outline: false }));
      this.torsoG.add(part(G.box(0.07, 0.05, 0.035), BELT_COL[cls], { pos: [0, 0.12, 0.222], outline: false }));
      this.torsoG.add(part(G.box(0.012, 0.06, 0.012), cls === 'warrior' ? 0xdde2e7 : BUCKLE_COL[cls], { pos: [0, 0.12, 0.242], outline: false }));
    }

    // Руки: плечо → локоть → предплечье → кисть
    for (const [arm, elbow, hand, x] of [
      [this.armL, this.elbowL, this.handL, -0.34],
      [this.armR, this.elbowR, this.handR, 0.34],
    ] as const) {
      arm.position.set(x, 0.6, 0);
      this.torsoG.add(arm);
      const sleeve = SLEEVE_COL[cls];
      this.baseSleeveColor = sleeve;
      const up = part(limb(0.088 * L, 0.066 * L, B.upper, 0.16), sleeve, {});
      elbow.position.y = -B.upper;
      arm.add(up, elbow);
      const fore = part(limb(0.066 * L, 0.048 * L, B.fore, 0.14), sleeve, {});
      elbow.add(fore);
      this.sleeves.push(up, fore);
      elbow.add(part(handShape(cls === 'werewolf' ? 1.3 : cls === 'dwarf' ? 1.15 : 1, cls === 'werewolf'), HAND_COL[cls] ?? SKIN, { pos: [0, -B.fore - 0.01, 0], rot: [0, x < 0 ? Math.PI : 0, 0] }));
      hand.position.set(0, -B.fore - 0.07, 0.01);
      elbow.add(hand);
      arm.rotation.z = x < 0 ? -0.08 : 0.08;
    }

    // Голова: череп с челюстью, скулами и глазницами
    this.head.scale.setScalar(B.head);
    this.head.position.y = 0.83 + 0.4 * B.head;
    this.torsoG.add(this.head);
    const headM = part(headShape(cls === 'werewolf' || cls === 'dwarf' ? 'brute' : 'human'), skin, { rough: 0.6 });
    this.head.add(headM);
    if (cls !== 'werewolf')
      for (const s of [-1, 1]) {
        const ear = part(earShape(), skin, { pos: [s * 0.355, 0.0, -0.03], rot: [0, s * 0.35, 0] });
        this.head.add(ear);
        this.ears.push(ear);
      }
    // Шея с кадыком и трапециями
    const neckCol = cls === 'werewolf' ? FUR : cls === 'warrior' ? 0x7d8894 : SKIN;
    const nk = cls === 'werewolf' ? 1.6 : cls === 'dwarf' ? 1.35 : 1;
    this.torsoG.add(part(G.cyl(0.075 * nk, 0.1 * nk, 0.2, 12), neckCol, { pos: [0, 0.8, 0.0] }));
    this.torsoG.add(part(G.sphere(0.16 * nk, 12, 8), neckCol, { pos: [0, 0.72, -0.02], scale: [1.5, 0.45, 0.9] }));
    // У охотника глаза скрыты повязкой
    const iris = cls === 'werewolf' ? 0xd8a020 : cls === 'mage' ? 0x4a6a8a : cls === 'summoner' ? 0x3a6a5a : 0x5a3a22;
    const lidCol = cls === 'werewolf' ? FUR : SKIN;
    this.eyes = cls === 'hunter' ? [] : [eye(-0.14, iris, lidCol), eye(0.14, iris, lidCol)];
    for (const e of this.eyes) e.userData.anim = true;
    if (this.eyes.length) this.head.add(...this.eyes);
    if (cls !== 'werewolf') {
      // У гнома нос картошкой
      const nose = part(noseShape(cls === 'dwarf' ? 1.5 : 1), 0xd59a76, { pos: [0, -0.01, 0.385], rot: [0.15, 0, 0], rough: 0.6 });
      this.head.add(nose);
    }
    this.head.add(this.headgear);

    // Рот: у каждого свой характер (у мага и гнома его прячет борода, у оборотня — морда)
    if (cls === 'archer' || cls === 'summoner') {
      this.head.add(part(G.torus(0.055, 0.014, Math.PI, 4, 10), 0x7a2a1a, { pos: [0, -0.17, 0.37], rot: [0, 0, Math.PI], outline: false }));
    } else if (cls === 'warrior' || cls === 'hunter') {
      this.head.add(part(G.box(0.1, 0.022, 0.02), 0x5a2a1a, { pos: [0, -0.18, 0.375], rot: [0, 0, cls === 'warrior' ? 0.12 : 0], outline: false }));
    }
    // Отвороты сапог и манжеты на запястьях
    for (const knee of [this.kneeL, this.kneeR]) {
      const cuff = part(G.torus(0.074 * L, 0.018, Math.PI * 2, 5, 14), cls === 'warrior' ? 0x6d7680 : 0x7a5434, { pos: [0, -B.shin * 0.45, 0], rot: [Math.PI / 2, 0, 0] });
      knee.add(cuff);
    }
    for (const elbow of [this.elbowL, this.elbowR]) {
      elbow.add(part(G.torus(0.052 * L, 0.016, Math.PI * 2, 4, 12), cls === 'warrior' ? 0xc7ced6 : cls === 'mage' ? 0xffc93c : 0x4a2e1a, { pos: [0, -B.fore + 0.02, 0], rot: [Math.PI / 2, 0, 0] }));
    }
    // Поясная сумка с клапаном и пряжкой
    if (cls !== 'dwarf' && cls !== 'werewolf') {
      this.torsoG.add(part(G.box(0.12, 0.13, 0.09), 0x6a4428, { pos: [-0.27, 0.06, 0.14], rot: [0, -0.7, 0], outline: 0.012 }));
      this.torsoG.add(part(G.box(0.13, 0.05, 0.1), 0x5a3a22, { pos: [-0.275, 0.12, 0.145], rot: [0, -0.7, 0], outline: false }));
      this.torsoG.add(part(G.sphere(0.018, 6, 4), 0xffc93c, { pos: [-0.31, 0.1, 0.2], outline: false }));
    }

    this.buildClassParts();
    // Брови — плоские брусочки над глазами: находим по месту на голове
    for (const c of this.head.children) {
      const m = c as THREE.Mesh;
      if (m.isMesh && (m.geometry as THREE.BufferGeometry & { type: string }).type === 'BoxGeometry' && m.position.y > 0.12 && m.position.y < 0.22 && m.position.z > 0.3) this.brows.push(m);
    }
    this.applyProportions();

    // Эффекты состояния
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(G.ico(0.07, 0), glow(0xffe14a, 1, false));
      s.position.set(Math.cos((i / 3) * Math.PI * 2) * 0.45, 0, Math.sin((i / 3) * Math.PI * 2) * 0.45);
      this.stunStars.add(s);
    }
    this.stunStars.position.y = 2.15;
    this.stunStars.visible = false;
    this.root.add(this.stunStars);

    this.ice = new THREE.Mesh(G.box(1.2, 2.1, 1.2), toon(0x9fe8ff, { transparent: true, opacity: 0.55, emissive: 0x2a88aa, emissiveIntensity: 0.4 }));
    this.ice.position.y = 1.0;
    this.ice.visible = false;
    this.root.add(this.ice);

    this.aura = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 40).rotateX(-Math.PI / 2), glow(0xffb321, 0.7));
    this.aura.position.y = 0.05;
    this.aura.visible = false;
    this.root.add(this.aura);

    this.buffRing = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.8, 32).rotateX(-Math.PI / 2), glow(0xff5a2a, 0.8));
    this.buffRing.position.y = 0.06;
    this.buffRing.visible = false;
    this.root.add(this.buffRing);

    this.shieldBubble = new THREE.Mesh(G.sphere(1.05, 20, 14), glow(0x9b7bff, 0.16));
    this.shieldBubble.position.y = 1.0;
    this.shieldBubble.visible = false;
    this.root.add(this.shieldBubble);

    this.setEquip(null);
  }

  /** Общий масштаб класса — рост остаётся примерно прежним. */
  private applyProportions() {
    this.bodyScale.multiplyScalar(this.B.k);
  }

  private buildClassParts() {
    const cls = this.cls;
    if (cls === 'warrior') {
      // Рыцарь: светлое сюрко с красным крестом поверх кольчуги, многослойные наплечники, щит в четверть.
      // Всё это прячется под доспехом из лавки (trimMeshes).
      const T = this.torsoG;
      const L = this.B.limb;
      const keep = (o: THREE.Object3D, to: THREE.Object3D = T) => {
        to.add(o);
        this.trimMeshes.push(o);
        return o;
      };
      const STL = 0xb4bdc6;
      const M = { metal: 0.8, rough: 0.3, map: metalTex() };
      // Крест-паттэ облегает грудь сюрко
      keep(part(torsoCross(1, 1.12, this.B.stout, 0, 0.44, 1.3), 0xb5342a, { outline: false, rough: 0.7 }));
      // Подол сюрко с разрезом спереди, под ним кольчужная юбка (видна в разрезе)
      const gap = 0.34;
      keep(part(lathe('surcoatskirt', [[0.272, 0.1], [0.285, 0.0], [0.31, -0.11], [0.342, -0.22], [0.366, -0.3]], 24, gap, Math.PI * 2 - gap * 2), TORSO_COL.warrior, { scale: [1.02, 1, 0.86], map: clothTex(), side: THREE.DoubleSide, outline: 0.02 }));
      keep(part(lathe('mailskirt', [[0.262, 0.08], [0.28, -0.05], [0.3, -0.16], [0.322, -0.26]], 20), 0x8f979f, { scale: [1.02, 1, 0.84], map: chainTex(), metal: 0.6, rough: 0.45, outline: 0.015 }));
      // Наплечники: купол и две пластины-ламы, заклёпки по краю
      for (const s of [-1, 1]) {
        const x = s * 0.36;
        const ph = s > 0 ? Math.PI / 2 : -Math.PI / 2;
        keep(part(G.halfSphere(0.175), STL, { pos: [x, 0.615, 0], scale: [1.15, 0.85, 1.08], outline: 0.025, ...M }));
        for (let i = 0; i < 2; i++)
          keep(part(lathe(`pldlame${i}`, [[0.198 - i * 0.004, 0.0], [0.21 - i * 0.006, -0.075]], 16, ph - 1.5, 3.0), STL, { pos: [x + s * 0.012 * i, 0.62 - i * 0.062, 0], scale: [1.1, 1, 1.05], side: THREE.DoubleSide, outline: 0.015, ...M }));
        if (fine()) {
          keep(part(G.torus(0.2, 0.014, Math.PI * 2, 4, 22), 0xc7ced6, { pos: [x, 0.616, 0], rot: [Math.PI / 2, 0, 0], scale: [1.1, 1.05, 1], outline: false, metal: 0.85, rough: 0.25 }));
          keep(part(rivetRing(0.168, 7, 0.013, Math.PI * 1.2, ph - Math.PI * 0.6), 0xd6dde3, { pos: [x, 0.655, 0], scale: [1.1, 1, 1], outline: false }));
        }
      }
      // Налокотники и раструбы латных перчаток
      for (const [el, s] of [
        [this.elbowL, -1],
        [this.elbowR, 1],
      ] as const) {
        keep(part(G.sphere(0.072, 12, 10), STL, { pos: [0, -0.005, -0.022], scale: [1, 0.85, 1], outline: 0.015, ...M }), el);
        keep(part(G.cyl(0.07, 0.07, 0.016, 14), STL, { pos: [s * 0.062, -0.01, 0], rot: [0, 0, Math.PI / 2], outline: 0.012, ...M }), el);
        keep(part(lathe('wgcuff', [[0.055 * L, 0], [0.062 * L, 0.05], [0.078 * L, 0.1]], 12), STL, { pos: [0, -this.B.fore - 0.012, 0], side: THREE.DoubleSide, outline: 0.012, ...M }), el);
      }
      if (fine()) T.add(part(rivetRing(0.277, 14, 0.013), 0xd6dde3, { pos: [0, 0.12, 0], scale: [1.02, 1, 0.82], outline: false }));
      // Красный кант по подолу и по проймам сюрко, крест и на спине
      keep(part(lathe('surcoathem', [[0.36, -0.275], [0.367, -0.3]], 24, gap, Math.PI * 2 - gap * 2), 0xb5342a, { scale: [1.025, 1, 0.865], side: THREE.DoubleSide, outline: false }));
      const back = new THREE.Group();
      back.add(part(torsoCross(1, 1.12, this.B.stout, 0, 0.44, 1.1), 0xb5342a, { outline: false, rough: 0.7 }));
      back.rotation.y = Math.PI;
      back.scale.z = 0.92;
      T.add(back);
      this.trimMeshes.push(back);
      if (fine()) {
        // Ножны на левом бедре: кожа, стальные устье и наконечник, перевязь к поясу
        const sc = new THREE.Group();
        sc.add(part(lathe('wscab', [[0.0, -0.62], [0.03, -0.58], [0.038, -0.3], [0.042, 0], [0.044, 0.04]], 10), 0x4a2e1a, { scale: [1, 1, 0.45], outline: 0.01, map: leatherTex() }));
        sc.add(part(lathe('wscabtip', [[0.0, -0.64], [0.034, -0.58], [0.034, -0.52]], 10), 0xc7ced6, { scale: [1, 1, 0.5], outline: false, metal: 0.85, rough: 0.25 }));
        sc.add(part(G.cyl(0.048, 0.048, 0.05, 10), 0xc7ced6, { pos: [0, 0.02, 0], scale: [1, 1, 0.5], outline: false, metal: 0.85, rough: 0.25 }));
        for (const y of [-0.2, -0.38]) sc.add(part(G.cyl(0.044, 0.044, 0.018, 10), 0xa8783e, { pos: [0, y, 0], scale: [1, 1, 0.5], outline: false, metal: 0.7 }));
        sc.position.set(-0.3, 0.08, 0.06);
        sc.rotation.set(0.35, 0.3, -0.12);
        keep(sc);
        // Латные пальцы: накладки на костяшки
        for (const hd of [this.handL, this.handR]) keep(part(block(0.09, 0.035, 0.05, 0.008), 0xb4bdc6, { pos: [0, 0.035, 0.03], outline: 0.006, metal: 0.8, rough: 0.3 }), hd);
      }
      // Щит
      const shield = (this.shield = new THREE.Group());
      buildShield(shield, null);
      shield.position.set(-0.08, -0.05, 0.08);
      shield.rotation.y = -Math.PI / 2 + 0.2;
      this.handL.add(shield);
    } else if (cls === 'mage') {
      // Мантия до земли
      const robe = part(fine() ? foldedSkirt(0.3, 0.52, 0.62, 9, 0.04) : G.cyl(0.3, 0.52, 0.62, 18), TORSO_COL.mage, { pos: [0, -0.18, 0], outline: 0.035, map: fine() ? clothTex() : undefined });
      this.torsoG.add(robe);
      this.trimMeshes.push(robe);
      const trim = part(G.torus(0.51, 0.04, Math.PI * 2, 6, 28), 0xffc93c, { pos: [0, -0.48, 0], rot: [Math.PI / 2, 0, 0], outline: false });
      this.torsoG.add(trim);
      // Звёзды на мантии и стоячий воротник
      for (const [a, y] of [[0.4, -0.3], [-0.7, -0.15], [1.6, -0.38], [2.6, -0.25], [-1.8, -0.35]] as const) {
        this.torsoG.add(part(G.ico(0.035, 0), 0xffe14a, { pos: [Math.sin(a) * (0.38 + (-y) * 0.25), y, Math.cos(a) * (0.38 + (-y) * 0.25)], outline: false }));
      }
      this.torsoG.add(part(G.cyl(0.24, 0.2, 0.12, 14, ), 0x5e4e94, { pos: [0, 0.74, -0.02], outline: 0.015 }));
      this.buildMageExtras();
      // Борода
      const beard = part(G.cone(fine() ? 0.2 : 0.24, fine() ? 0.42 : 0.5, 14), 0xf3f1ec, { pos: [0, -0.33, 0.24], rot: [Math.PI + 0.35, 0, 0], outline: 0.025 });
      this.head.add(beard);
      if (fine()) {
        // Борода из прядей: внешний слой длиннее, внутренний гуще
        this.head.add(part(strands('mageBeard', 13, 0.46, 0.065, 0.32, { fan: 0.2, depth: 0.6, curl: 0.3, jitter: 0.15 }), 0xf3f1ec, { pos: [0, -0.1, 0.31], rot: [0.32, 0, 0], outline: false }));
        this.head.add(part(strands('mageBeard2', 9, 0.36, 0.06, 0.24, { fan: 0.16, depth: 0.5, curl: 0.25, jitter: 0.15 }), 0xe4e0d8, { pos: [0, -0.12, 0.34], rot: [0.28, 0, 0], outline: false }));
      }
      // Седые волосы на затылке и висках из-под шляпы (сзади была голая голова)
      this.head.add(part(lathe('mageHair', [[0.36, 0.2], [0.385, 0.08], [0.38, -0.04], [0.35, -0.16], [0.31, -0.26], [0.26, -0.33]], 18, Math.PI * 0.32, Math.PI * 1.36), 0xe8e4dc, { pos: [0, 0.02, -0.06], scale: [1.03, 1, 1.2], map: hairTex(), outline: false }));
      const mous = part(G.capsule(0.05, 0.22), 0xf3f1ec, { pos: [0, -0.13, 0.35], rot: [0, 0, Math.PI / 2], outline: 0.015 });
      this.head.add(mous);
      // Брови
      for (const x of [-0.14, 0.14]) this.head.add(part(G.box(0.14, 0.035, 0.04), 0xf3f1ec, { pos: [x, 0.16, 0.36], rot: [0, 0, x * -1.2], outline: false }));
    } else if (cls === 'hunter') {
      this.buildHunter();
    } else if (cls === 'summoner') {
      this.buildSummoner();
    } else if (cls === 'werewolf') {
      this.buildWerewolf();
    } else if (cls === 'dwarf') {
      this.buildDwarf();
    } else {
      this.buildArcher();
    }
    if (cls === 'warrior') {
      for (const x of [-0.14, 0.14]) this.head.add(part(G.box(0.15, 0.04, 0.04), 0x4a3020, { pos: [x, 0.16, 0.36], rot: [0, 0, x * 2], outline: false }));
    }
  }

  /** Деталь образа, которая прячется под доспехом из лавки. */
  private baseAdd(to: THREE.Object3D, o: THREE.Object3D) {
    to.add(o);
    this.baseParts.push(o);
    return o;
  }

  /** Маг: голубые камни в золотых оправах, наплечники-мантия с каймой, золотые полосы по поле, широкие рукава. */
  private buildMageExtras() {
    const T = this.torsoG;
    const L = this.B.limb;
    const GOLDC = 0xe0b84a;
    const keep = (o: THREE.Object3D, to: THREE.Object3D = T) => {
      to.add(o);
      this.baseParts.push(o);
      return o;
    };
    // Застёжки-камни на груди
    for (const y of [0.6, 0.48, 0.36]) {
      const z = torsoFrontZ(0, y, 1, 1.12, this.B.stout);
      keep(part(G.torus(0.034, 0.011, Math.PI * 2, 5, 14), GOLDC, { pos: [0, y, z + 0.008], outline: false, metal: 0.9, rough: 0.3 }));
      const g = new THREE.Mesh(G.ico(0.03, 0), toon(0x7ee6ff, { emissive: 0x3ac8f0, emissiveIntensity: 0.7 }));
      g.position.set(0, y, z + 0.02);
      keep(g);
    }
    keep(part(torsoPatch(1, 1.12, this.B.stout, -0.06, 0.06, 0.2, 0.68, 0.005), 0x5e4e94, { outline: false, map: clothTex() }));
    // Золотые полосы по передней поле мантии
    for (const x of [-0.07, 0.07]) keep(part(G.box(0.03, 0.62, 0.012), GOLDC, { pos: [x, -0.17, 0.43], rot: [-0.34, 0, 0], outline: false, metal: 0.8, rough: 0.35 }));
    // Наплечники-мантия: мягкий купол с золотой каймой и кисточкой
    for (const sd of [-1, 1]) {
      const x = sd * 0.355;
      keep(part(G.halfSphere(0.165), 0xa697c7, { pos: [x, 0.625, 0], scale: [1.12, 0.78, 1.06], map: clothTex(), outline: 0.02 }));
      keep(part(G.torus(0.182, 0.016, Math.PI * 2, 4, 22), GOLDC, { pos: [x, 0.627, 0], rot: [Math.PI / 2, 0, 0], scale: [1.12, 1.06, 1], outline: false, metal: 0.85, rough: 0.3 }));
      if (fine()) {
        keep(part(G.sphere(0.022, 8, 6), GOLDC, { pos: [x + sd * 0.19, 0.6, 0], outline: false, metal: 0.85 }));
        keep(part(G.cone(0.025, 0.08, 6), GOLDC, { pos: [x + sd * 0.19, 0.55, 0], rot: [Math.PI, 0, 0], outline: false }));
      }
    }
    // Широкие рукава-колокола с золотой каймой
    for (const el of [this.elbowL, this.elbowR]) {
      keep(part(lathe('magesleeve', [[0.068 * L, 0], [0.09 * L, -0.08], [0.125 * L, -0.17], [0.14 * L, -0.2]], 14), TORSO_COL.mage, { pos: [0, -this.B.fore * 0.3, 0], map: clothTex(), side: THREE.DoubleSide, outline: 0.012 }), el);
      keep(part(G.torus(0.14 * L, 0.012, Math.PI * 2, 4, 18), GOLDC, { pos: [0, -this.B.fore * 0.3 - 0.2, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.85 }), el);
    }
  }

  /** Лучник: шалфейная туника с планкой и золотыми пуговицами, кожаные наплечники-листья, колчан, наручи. */
  private buildArcher() {
    const T = this.torsoG;
    const H = this.head;
    const L = this.B.limb;
        const DK = 0x4a5e4f;
    const keep = (o: THREE.Object3D, to: THREE.Object3D = T) => {
      to.add(o);
      this.trimMeshes.push(o);
      return o;
    };
    const lt = leatherTex();
    // Планка туники с пуговицами и воротник-стойка
    keep(part(torsoPatch(1, 1.12, this.B.stout, -0.045, 0.045, 0.17, 0.7), DK, { outline: false }));
    for (const y of [0.62, 0.5, 0.38, 0.26]) {
      const z = torsoFrontZ(0, y, 1, 1.12, this.B.stout);
      keep(part(G.box(0.07, 0.11, 0.012), DK, { pos: [0, y, z + 0.004], outline: false, map: clothTex() }));
      keep(part(G.sphere(0.022, 8, 6), 0xd8b048, { pos: [0, y, z + 0.018], outline: false, metal: 0.9, rough: 0.3 }));
    }
    keep(part(lathe('archcollar', [[0.15, 0.72], [0.17, 0.78], [0.16, 0.84]], 18, 0.5, Math.PI * 2 - 1.0), DK, { side: THREE.DoubleSide, map: clothTex(), outline: 0.012 }));
    // Подол туники до середины бедра с разрезами по бокам
    for (const ph of [0, Math.PI]) keep(part(lathe('archskirt', [[0.272, 0.08], [0.29, -0.02], [0.32, -0.14], [0.345, -0.24]], 14, ph - 1.25, 2.5), TORSO_COL.archer, { scale: [1.02, 1, 0.86], map: clothTex(), side: THREE.DoubleSide, outline: 0.015 }));
    if (fine()) for (const ph of [0, Math.PI]) keep(part(lathe('archhem', [[0.345, -0.235], [0.348, -0.25]], 14, ph - 1.25, 2.5), 0xd8b048, { scale: [1.02, 1, 0.86], side: THREE.DoubleSide, outline: false }));
    // Наплечники из трёх кожаных пластин-«листьев» внахлёст, по краю — строчка
    for (const [arm, sd] of [
      [this.armL, -1],
      [this.armR, 1],
    ] as const) {
      for (let i = 0; i < 2; i++) keep(part(G.halfSphere(0.145 - i * 0.01), i === 0 ? 0x77866f : 0x66745f, { pos: [sd * 0.01, 0.05 - i * 0.06, 0], scale: [1.12, 0.78, 1.08], rot: [0, 0, sd * 0.15], map: lt, outline: 0.015 }), arm);
      if (fine()) keep(part(stitchRing(0.152, 22, 0.012, 0.004), 0xd8c08a, { pos: [sd * 0.01, 0.056, 0], scale: [1.15, 1, 1.1], rot: [0, 0, sd * 0.12], outline: false }), arm);
    }
    // Колчан: кожаный тубус с кантом, ремешками и стрелами с оперением
    const quiver = new THREE.Group();
    quiver.add(part(lathe('quiver', [[0.085, -0.28], [0.1, -0.24], [0.105, 0.2], [0.115, 0.27], [0.112, 0.29]], 14), 0x7a4a26, { outline: 0.02, map: lt, side: THREE.DoubleSide }));
    for (const y of [-0.2, 0.0, 0.22]) quiver.add(part(G.torus(0.106, 0.012, Math.PI * 2, 4, 16), 0x4a2e1a, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
    quiver.add(part(G.torus(0.113, 0.01, Math.PI * 2, 4, 16), 0xd8b048, { pos: [0, 0.285, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.9 }));
    const fl = [0xe94b3c, 0xf2ece0, 0xe94b3c, 0xd8b048, 0xf2ece0, 0xe94b3c];
    for (let i = 0; i < (fine() ? 6 : 4); i++) {
      const a = new THREE.Group();
      a.add(part(G.cyl(0.009, 0.009, 0.34, 4), 0xc9a36a, { outline: false }));
      for (const r of [0, Math.PI * 0.66, Math.PI * 1.33]) a.add(part(plate('fletch', [[0, 0], [0.032, 0.02], [0.03, 0.1], [0, 0.12]], 0.004, 0.001), fl[i], { pos: [0, 0.07, 0], rot: [0, r, 0], outline: false }));
      a.add(part(G.cyl(0.012, 0.012, 0.02, 5), 0x3a2414, { pos: [0, 0.18, 0], outline: false }));
      const ang = (i / 6) * Math.PI * 2;
      a.position.set(Math.cos(ang) * 0.045, 0.3, Math.sin(ang) * 0.045);
      a.rotation.set(Math.sin(ang) * 0.12, 0, -Math.cos(ang) * 0.12);
      quiver.add(a);
    }
    quiver.position.set(0.12, 0.42, -0.34);
    quiver.rotation.set(-0.25, 0, -0.5);
    T.add(quiver);
    // Ремень колчана через грудь с пряжкой и наконечниками
    T.add(part(G.box(0.055, 0.74, 0.03), 0x6a4428, { pos: [-0.02, 0.4, 0.3], rot: [0, 0, -0.75], outline: 0.008, map: lt }));
    T.add(part(block(0.07, 0.06, 0.025, 0.006), 0xd8b048, { pos: [-0.04, 0.42, 0.325], rot: [0, 0, -0.75], outline: false, metal: 0.9, rough: 0.3 }));
    // Наручи на обеих руках: шнуровка и кант
    for (const el of [this.elbowL, this.elbowR]) {
      el.add(part(lathe('archbracer', [[0.06 * L, -0.24], [0.066 * L, -0.2], [0.072 * L, -0.06], [0.07 * L, -0.03]], 12), 0x7a4a26, { outline: 0.01, map: lt }));
      for (const y of [-0.08, -0.13, -0.18]) el.add(part(G.box(0.05, 0.006, 0.008), 0x3a2414, { pos: [0, y, 0.07 * L], rot: [0, 0, y * 6], outline: false }));
      if (fine()) el.add(part(stitchRing(0.071 * L, 18, 0.012, 0.004), 0xd8c08a, { pos: [0, -0.06, 0], outline: false }));
    }
    // Охотничий нож на поясе
    const knife = new THREE.Group();
    knife.add(part(G.box(0.05, 0.16, 0.03), 0x4a2e1a, { outline: 0.008, map: lt }));
    knife.add(part(G.cyl(0.014, 0.014, 0.08, 6), 0x6a4428, { pos: [0, 0.12, 0], outline: false }));
    knife.add(part(G.box(0.06, 0.012, 0.024), 0xd8b048, { pos: [0, 0.08, 0], outline: false, metal: 0.9 }));
    knife.position.set(0.25, 0.02, 0.17);
    knife.rotation.set(0.1, 0.7, 0.25);
    T.add(knife);
    // Решительные брови
    for (const x of [-0.14, 0.14]) H.add(part(G.box(0.13, 0.03, 0.04), 0x5a3a22, { pos: [x, 0.17, 0.36], rot: [0, 0, x * 1.4], outline: false }));
  }

  /** Охотник на демонов: повязка на глазах, рожки, татуировки скверны, демонические крылья. */
  private buildHunter() {
    const T = this.torsoG;
    const H = this.head;
    // Повязка на глазах со светящимися прорезями
    // Повязка плотно облегает голову: не толще шлема и капюшона, иначе прорастает сквозь них
    H.add(part(G.torus(0.385, 0.055, Math.PI * 2, 6, 28), 0x1c1820, { pos: [0, 0.02, 0], rot: [Math.PI / 2 - 0.08, 0, 0], scale: [1.02, 1, 1], outline: 0.02 }));
    for (const x of [-0.14, 0.14]) {
      const slit = new THREE.Mesh(G.box(0.13, 0.03, 0.03), toon(FEL, { emissive: FEL, emissiveIntensity: 1 }));
      slit.position.set(x, 0.02, 0.4);
      slit.rotation.y = x * 0.9;
      H.add(slit);
      this.classGlow.push(slit);
    }
    // Концы повязки развеваются сзади
    for (const s of [-1, 1]) H.add(part(G.box(0.07, 0.3, 0.02), 0x1c1820, { pos: [s * 0.06, -0.12, -0.42], rot: [0.4, 0, s * 0.25], outline: 0.012 }));
    // Брови хмурые
    for (const x of [-0.14, 0.14]) H.add(part(G.box(0.15, 0.035, 0.04), 0x1a1210, { pos: [x, 0.15, 0.37], rot: [0, 0, x * 2], outline: false }));
    // Красный знак на груди: овальная пластина с тёмным «оком» и светящимся зрачком скверны
    const z0 = torsoFrontZ(0, 0.44, 1, 1.12, this.B.stout);
    this.baseAdd(T, part(G.sphere(0.1, 16, 10), 0xc0453c, { pos: [0, 0.44, z0 - 0.004], scale: [0.82, 1.15, 0.22], outline: 0.012, rough: 0.5 }));
    this.baseAdd(T, part(G.torus(0.098, 0.012, Math.PI * 2, 4, 20), 0x2a2c34, { pos: [0, 0.44, z0 + 0.012], scale: [0.82, 1.15, 1], outline: false, metal: 0.7 }));
    this.baseAdd(T, part(plate('dhEye', [[-0.06, 0], [0, 0.03], [0.06, 0], [0, -0.03]], 0.01, 0.002), 0x1a1214, { pos: [0, 0.44, z0 + 0.018], outline: false }));
    const pupil = new THREE.Mesh(G.sphere(0.014, 8, 6), toon(FEL, { emissive: FEL, emissiveIntensity: 1 }));
    pupil.position.set(0, 0.44, z0 + 0.028);
    this.baseAdd(T, pupil);
    this.classGlow.push(pupil);
    // Ремни-портупея крест-накрест с заклёпками
    for (const a of [-0.55, 0.55]) this.baseAdd(T, part(G.box(0.055, 0.62, 0.03), 0x24262e, { pos: [0, 0.4, z0 - 0.02], rot: [0, 0, a], outline: 0.01, map: leatherTex() }));
    if (fine())
      for (const a of [-0.55, 0.55])
        for (const t of [-0.22, -0.11, 0.11, 0.22]) this.baseAdd(T, part(G.sphere(0.012, 5, 4), 0xb8bec8, { pos: [Math.sin(-a) * t, 0.4 + Math.cos(a) * t, z0 + 0.0], outline: false, metal: 0.9 }));
    // Наплечники: тёмная сталь с красным кантом, костяные шипы
    for (const x of [-0.37, 0.37]) {
      const pad = part(G.halfSphere(0.165), 0x484d5a, { pos: [x, 0.62, 0], scale: [1.12, 0.78, 1.05], outline: 0.022, metal: 0.7, rough: 0.35, map: metalTex() });
      T.add(pad);
      this.trimMeshes.push(pad);
      const rim = part(G.torus(0.18, 0.014, Math.PI * 2, 4, 22), 0xc0453c, { pos: [x, 0.62, 0], rot: [Math.PI / 2, 0, 0], scale: [1.12, 1.05, 1], outline: false });
      T.add(rim);
      this.trimMeshes.push(rim);
      for (const z of [-0.08, 0, 0.08]) {
        const spike = part(G.cone(0.035, z === 0 ? 0.2 : 0.14, 6), 0xd8d2c8, { pos: [x * 1.12, 0.73, z], rot: [z * -2, 0, -Math.sign(x) * 0.6], outline: 0.012 });
        T.add(spike);
        this.trimMeshes.push(spike);
      }
    }
    // Рваная набедренная повязка с красной каймой
    for (const a of [-0.5, 0, 0.5]) {
      if (fine()) {
        T.add(part(cape(0.15, 0.34, { wrap: -0.02, folds: 1, amp: 0.015, flare: 0.15, lift: -0.04 }), 0x3c404c, { pos: [Math.sin(a) * 0.3, 0.08, Math.cos(a) * 0.27], rot: [-0.12, a + Math.PI, 0], outline: 0.01, map: clothTex() }));
        T.add(part(cape(0.15, 0.34, { wrap: -0.02, folds: 1, amp: 0.015, flare: 0.15, lift: -0.04, v0: 0.9, v1: 1 }), 0x9a2a26, { pos: [Math.sin(a) * 0.302, 0.08, Math.cos(a) * 0.272], rot: [-0.12, a + Math.PI, 0], outline: false }));
      } else T.add(part(G.box(0.15, 0.3, 0.03), 0x3c404c, { pos: [Math.sin(a) * 0.3, -0.08, Math.cos(a) * 0.27], rot: [0.12, a, 0], outline: 0.012 }));
    }
    // Светящиеся полосы скверны на наручах
    for (const arm of [this.armL, this.armR]) {
      for (const y of [-0.12, -0.22]) {
        const band = new THREE.Mesh(G.torus(0.09, 0.01, Math.PI * 2, 4, 14), toon(FEL, { emissive: FEL, emissiveIntensity: 0.8 }));
        band.position.y = y;
        band.rotation.x = Math.PI / 2;
        arm.add(band);
      }
    }
    for (const elbow of [this.elbowL, this.elbowR]) {
      elbow.add(part(lathe('dhbracer', [[0.06, -0.24], [0.068, -0.2], [0.074, -0.06], [0.07, -0.04]], 12), 0x2a2c34, { outline: 0.012, map: leatherTex() }));
      // Костяные шипы-лезвия на наруче
      for (let i = 0; i < 3; i++) elbow.add(part(G.cone(0.016, 0.07, 5), 0xd8d2c8, { pos: [0, -0.08 - i * 0.055, -0.07], rot: [-1.9, 0, 0], outline: 0.006 }));
    }
    // Сложенные крылья за спиной: кожистая перепонка между костями, красные когти на сгибе
    const fw = (this.foldWings = new THREE.Group());
    fw.userData.anim = true;
    for (const sd of [-1, 1]) {
      const w = new THREE.Group();
      w.add(part(plate('dhFold', [[0, 0.12], [0.06, 0.2], [0.1, 0.05], [0.12, -0.25], [0.09, -0.6], [0.05, -0.45], [0.03, -0.62], [-0.01, -0.4], [-0.03, -0.1]], 0.02, 0.006), 0x3a3d48, { outline: 0.015, map: membraneTex(), side: THREE.DoubleSide }));
      w.add(part(tube('dhFoldBone', [[0.06, 0.2, 0.012], [0.1, 0.05, 0.012], [0.12, -0.25, 0.012], [0.09, -0.6, 0.012]], 0.016, 0.008, 5, 10), 0x24262e, { outline: false }));
      w.add(part(G.cone(0.025, 0.09, 5), 0xc0453c, { pos: [0.07, 0.25, 0], rot: [0, 0, -0.3], outline: 0.006 }));
      w.scale.set(sd * 1.05, 0.95, 1.05);
      w.position.set(sd * 0.1, 0.66, -0.27);
      w.rotation.set(0.18, sd * -0.25, sd * -0.08);
      fw.add(w);
    }
    T.add(fw);
    // Демонические крылья и пламя скверны — видны в демонической форме
    this.demonG.userData.anim = true;
    // Крыло летучей мыши: перепонка-силуэт и костяные пальцы
    const shape = new THREE.Shape();
    const pts: [number, number][] = [[0, 0.05], [0.35, 0.32], [0.75, 0.52], [1.05, 0.42], [0.92, 0.1], [0.98, -0.25], [0.72, -0.08], [0.6, -0.42], [0.42, -0.14], [0.22, -0.38], [0.12, -0.08]];
    shape.moveTo(...pts[0]);
    for (const p of pts.slice(1)) shape.lineTo(...p);
    const membGeo = new THREE.ShapeGeometry(shape);
    const membMat = toon(0x4a1a5a, { emissive: 0x13602e, emissiveIntensity: 0.35, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const wing = new THREE.Group();
      wing.userData.anim = true;
      const wm = new THREE.Group();
      const memb = new THREE.Mesh(membGeo, membMat);
      memb.userData.noBake = true;
      wm.add(memb);
      for (const [x, y] of [[1.05, 0.42], [0.98, -0.25], [0.6, -0.42], [0.22, -0.38]] as const) {
        const len = Math.hypot(x, y);
        const bone = part(G.cyl(0.018, 0.03, len, 5), 0x1a1220, { outline: 0.01 });
        bone.position.set(x / 2, y / 2, 0.01);
        bone.rotation.z = Math.atan2(y, x) - Math.PI / 2;
        wm.add(bone);
      }
      wm.add(part(G.cone(0.035, 0.12, 5), 0xd8d2c8, { pos: [0.78, 0.55, 0.01], rot: [0, 0, -0.3], outline: 0.008 }));
      wm.scale.set(s * 1.25, 1.25, 1);
      wing.add(wm);
      wing.position.set(s * 0.12, 0.55, -0.22);
      this.wings.push(wing);
      this.demonTorso.add(wing);
    }
    const flame = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.95, 32).rotateX(-Math.PI / 2), glow(FEL, 0.55));
    flame.position.y = 0.06;
    this.demonG.add(flame);
    for (const s of [-1, 1]) {
      const horn = part(G.cone(0.13, 0.7, 8), 0x1a1210, { pos: [s * 0.3, 0.42, 0.05], rot: [-0.5, 0, -s * 0.35], outline: 0.015 });
      this.demonHead.add(horn);
    }
    this.demonG.visible = false;
    this.body.add(this.demonG);
    for (const g of [this.demonTorso, this.demonHead]) {
      g.userData.anim = true;
      g.visible = false;
    }
    this.torsoG.add(this.demonTorso);
    this.head.add(this.demonHead);
  }

  /** Призыватель: перья, раскраска, меховая накидка, бусы из клыков, парящие огоньки духов. */
  private buildSummoner() {
    const T = this.torsoG;
    const H = this.head;
    // Юбка-тотем с узором
    const skirt = part(fine() ? foldedSkirt(0.31, 0.47, 0.5, 8, 0.032) : G.cyl(0.31, 0.47, 0.5, 16), TORSO_COL.summoner, { pos: [0, -0.13, 0], outline: 0.03, map: fine() ? clothTex() : undefined });
    T.add(skirt);
    this.trimMeshes.push(skirt);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const orn = part(G.box(0.08, 0.08, 0.02), i % 2 ? 0xe0b84a : 0x5a3e86, { pos: [Math.sin(a) * 0.45, -0.3, Math.cos(a) * 0.45], rot: [0.25, a, Math.PI / 4], outline: false });
      T.add(orn);
      this.trimMeshes.push(orn);
    }
    // Узор и кайма юбки прячутся вместе с ней под доспехом
    const hem = part(G.torus(0.46, 0.03, Math.PI * 2, 5, 28), 0xd9a441, { pos: [0, -0.37, 0], rot: [Math.PI / 2, 0, 0], outline: false });
    T.add(hem);
    this.trimMeshes.push(hem);
    // Золотой ворот-оплечье с камнями и золотые наплечники
    const GOLDC = 0xe0b84a;
    const GM = { metal: 0.9, rough: 0.3 };
    const keep = (o: THREE.Object3D) => {
      T.add(o);
      this.baseParts.push(o);
      return o;
    };
    keep(part(lathe('sumCollar', [[0.13, 0.82], [0.17, 0.79], [0.25, 0.72], [0.31, 0.66], [0.32, 0.64]], 22), GOLDC, { scale: [1.05, 1, 0.9], outline: 0.015, side: THREE.DoubleSide, ...GM }));
    keep(part(G.torus(0.32, 0.014, Math.PI * 2, 4, 28), 0x8a6a2a, { pos: [0, 0.64, 0], rot: [Math.PI / 2, 0, 0], scale: [1.05, 0.9, 1], outline: false, ...GM }));
    for (let i = 0; i < 5; i++) {
      const a = -0.8 + i * 0.4;
      const g = new THREE.Mesh(G.ico(0.024, 0), toon(SPIRIT, { emissive: SPIRIT, emissiveIntensity: 0.6 }));
      g.position.set(Math.sin(a) * 0.29, 0.68, Math.cos(a) * 0.26 + 0.01);
      keep(g);
    }
    for (const x of [-0.36, 0.36]) {
      keep(part(G.halfSphere(0.15), GOLDC, { pos: [x, 0.625, 0], scale: [1.12, 0.8, 1.05], outline: 0.02, map: metalTex(), ...GM }));
      for (let i = 0; i < 2; i++) keep(part(lathe(`sumpld${i}`, [[0.17 - i * 0.01, 0.0], [0.18 - i * 0.012, -0.05]], 14, (x > 0 ? Math.PI / 2 : -Math.PI / 2) - 1.4, 2.8), i ? 0x5a3e86 : GOLDC, { pos: [x, 0.62 - i * 0.045, 0], scale: [1.08, 1, 1.02], outline: 0.012, side: THREE.DoubleSide, ...(i ? { map: clothTex() } : GM) }));
      const g = new THREE.Mesh(G.ico(0.03, 0), toon(SPIRIT, { emissive: SPIRIT, emissiveIntensity: 0.7 }));
      g.position.set(x * 1.1, 0.72, 0.02);
      keep(g);
    }
    // Золотая полоса по груди с ромбами
    keep(part(torsoPatch(1, 1.12, this.B.stout, -0.05, 0.05, 0.18, 0.62, 0.006), 0x5a3e86, { outline: false, map: clothTex() }));
    for (const y of [0.52, 0.4, 0.28]) {
      const z = torsoFrontZ(0, y, 1, 1.12, this.B.stout);
      keep(part(G.box(0.04, 0.04, 0.012), GOLDC, { pos: [0, y, z + 0.014], rot: [0, 0, Math.PI / 4], outline: false, ...GM }));
    }
    const amulet = new THREE.Mesh(G.ico(0.06, 0), toon(SPIRIT, { emissive: SPIRIT, emissiveIntensity: 0.9 }));
    amulet.position.set(0, 0.6, torsoFrontZ(0, 0.6, 1, 1.12, this.B.stout) + 0.03);
    keep(amulet);
    this.classGlow.push(amulet);
    // Раскраска на щеках и брови
    for (const x of [-0.24, 0.24]) {
      for (const y of [-0.06, -0.12]) H.add(part(G.box(0.1, 0.022, 0.02), SPIRIT, { pos: [x, y, 0.3], rot: [0, x * 1.6, 0], outline: false }));
      H.add(part(G.box(0.13, 0.032, 0.04), 0x2a1a10, { pos: [x * 0.6, 0.16, 0.36], rot: [0, 0, -x * 0.8], outline: false }));
    }
    // Тёмные волосы с косичками
    H.add(part(G.sphere(0.41, 18, 12), 0x2a1a10, { pos: [0, 0.07, -0.06], scale: [1.03, 0.95, 1], outline: 0.025 }));
    if (fine()) {
      // Длинные волосы прядями по спине и плетёные косы
      for (const s of [-1, 1]) {
        H.add(part(braid(0.42, 0.055, 7), 0x2a1a10, { pos: [s * 0.3, -0.14, 0.12], outline: false }));
        H.add(part(G.sphere(0.04, 6, 4), SPIRIT, { pos: [s * 0.3, -0.57, 0.12], outline: false }));
        H.add(part(G.torus(0.04, 0.014, Math.PI * 2, 4, 10), 0xe0b84a, { pos: [s * 0.3, -0.52, 0.12], rot: [Math.PI / 2, 0, 0], outline: false }));
      }
    } else {
      for (const s of [-1, 1]) {
        H.add(part(G.capsule(0.05, 0.32), 0x2a1a10, { pos: [s * 0.36, -0.3, -0.02], outline: 0.015 }));
        H.add(part(G.sphere(0.04, 6, 4), SPIRIT, { pos: [s * 0.36, -0.52, -0.02], outline: false }));
      }
    }
    // Огоньки-духи, кружащие вокруг призывателя
    const orbs = new THREE.Group();
    orbs.userData.anim = true;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const o = new THREE.Mesh(G.sphere(0.07, 10, 8), toon(SPIRIT, { emissive: SPIRIT, emissiveIntensity: 1 }));
      o.position.set(Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75);
      const h = new THREE.Mesh(G.sphere(0.15, 10, 8), glow(SPIRIT, 0.3));
      o.add(h);
      orbs.add(o);
    }
    orbs.position.y = 1.25;
    this.spiritOrbs = orbs;
    this.root.add(orbs);
  }

  /** Оборотень: волчья морда, уши, мех, хвост; в звериной форме — грива и горящие глаза. */
  private buildWerewolf() {
    const T = this.torsoG;
    const H = this.head;
    // Вытянутая волчья морда: нос на кончике, клыки торчат из-под губы
    H.add(part(G.capsule(0.13, 0.2), FUR_LIGHT, { pos: [0, -0.1, 0.42], rot: [Math.PI / 2 - 0.12, 0, 0], scale: [1.05, 1, 0.85], outline: 0.02 }));
    H.add(part(G.sphere(0.075, 10, 8), 0x1a1210, { pos: [0, -0.05, 0.66], scale: [1.25, 0.85, 1], outline: 0.01 }));
    H.add(part(G.box(0.16, 0.025, 0.12), 0x3a2414, { pos: [0, -0.2, 0.53], outline: false }));
    for (const s of [-1, 1]) H.add(part(G.cone(0.028, 0.1, 5), 0xfff6e0, { pos: [s * 0.08, -0.25, 0.55], rot: [Math.PI, 0, 0], outline: 0.006 }));
    // Высокие острые уши
    for (const s of [-1, 1]) {
      const outer = part(G.cone(0.14, 0.46, 4), FUR_DARK, { pos: [s * 0.22, 0.46, -0.06], rot: [-0.12, s * 0.25, -s * 0.22], scale: [1, 1, 0.5], outline: 0.02 });
      const inner = part(G.cone(0.08, 0.3, 4), 0xe8a0a0, { pos: [s * 0.22, 0.43, -0.02], rot: [-0.12, s * 0.25, -s * 0.22], scale: [1, 1, 0.35], outline: false });
      H.add(outer, inner);
      this.ears.push(outer, inner);
    }
    // Бакенбарды и косматая макушка
    for (const s of [-1, 1]) H.add(part(G.cone(0.1, 0.24, 5), FUR_LIGHT, { pos: [s * 0.36, -0.12, 0.08], rot: [0, 0, s * 1.9], outline: 0.012 }));
    for (let i = 0; i < 4; i++) {
      const tuft = part(G.cone(0.09, 0.22, 5), FUR_DARK, { pos: [(i - 1.5) * 0.1, 0.36, 0.12 - Math.abs(i - 1.5) * 0.06], rot: [-0.5, 0, (i - 1.5) * 0.3], outline: 0.012 });
      H.add(tuft);
      this.ears.push(tuft);
    }
    // Хмурые брови
    for (const x of [-0.14, 0.14]) H.add(part(G.box(0.15, 0.04, 0.05), 0x34383c, { pos: [x, 0.16, 0.36], rot: [0, 0, x * 2], outline: false }));
    // Светлая шерсть на груди и рваная жилетка
    T.add(part(G.sphere(0.24, 14, 10), FUR_LIGHT, { pos: [0, 0.42, 0.14], scale: [1, 1.1, 0.7], outline: 0.015 }));
    // Кожаная перевязь через грудь с золотыми клёпками и наплечный ремень с пряжкой
    T.add(part(G.box(0.07, 0.78, 0.035), 0x4a3020, { pos: [0.02, 0.4, 0.27], rot: [0, 0, 0.7], outline: 0.01, map: leatherTex() }));
    for (let i = 0; i < 5; i++) T.add(part(G.sphere(0.018, 6, 4), 0xd8b048, { pos: [0.02 - (i - 2) * 0.1 * Math.sin(0.7), 0.4 + (i - 2) * 0.1 * Math.cos(0.7), 0.295], outline: false, metal: 0.9 }));
    T.add(part(block(0.08, 0.07, 0.025, 0.006), 0xd8b048, { pos: [0.2, 0.62, 0.2], rot: [0, 0.6, 0.7], outline: false, metal: 0.9, rough: 0.3 }));
    // Клыки-амулеты на шнурке
    for (let i = 0; i < 3; i++) T.add(part(G.cone(0.022, 0.08, 5), 0xf2ead8, { pos: [-0.06 + i * 0.06, 0.6 - Math.abs(i - 1) * 0.02, torsoFrontZ(0, 0.6, 1, 1.12, this.B.stout) + 0.07], rot: [Math.PI, 0, (i - 1) * 0.3], outline: 0.006 }));
    if (fine()) {
      // Густая шерсть: плечи, грудь, загривок, предплечья, щёки
      for (const x of [-0.36, 0.36]) T.add(part(furPatch('wwShoulder', 40, 0.165, 0.085, 0.034, { yMin: 0, yMax: 0.95, down: 1.6 }), FUR, { pos: [x, 0.6, 0], outline: false }));
      T.add(part(furPatch('wwChest', 44, 0.235, 0.07, 0.03, { arc: Math.PI * 0.8, yMin: -0.6, yMax: 0.6, down: 1.8 }), FUR_LIGHT, { pos: [0, 0.42, 0.1], scale: [1, 1.1, 0.7], outline: false }));
      T.add(part(furPatch('wwNape', 34, 0.2, 0.11, 0.036, { arc: Math.PI * 0.9, yMin: 0.1, yMax: 0.9, down: 1.2 }), FUR_DARK, { pos: [0, 0.68, -0.12], rot: [0, Math.PI, 0], outline: false }));
      for (const el of [this.elbowL, this.elbowR]) el.add(part(furPatch('wwArm', 20, 0.068, 0.06, 0.022, { yMin: -0.4, yMax: 0.5, down: 2 }), FUR, { pos: [0, -0.1, 0], outline: false }));
      // Усы-вибриссы
      for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) H.add(part(G.cyl(0.003, 0.002, 0.18, 3), 0xe8dcc8, { pos: [sd * 0.13, -0.1 - i * 0.025, 0.6], rot: [0, 0, sd * (1.35 + i * 0.12)], outline: false }));
    }
    // Клочья шерсти на плечах и рваные штанины
    for (const x of [-0.37, 0.37]) for (let i = 0; i < 3; i++) T.add(part(G.cone(0.07, 0.18, 5), FUR, { pos: [x * (1 + i * 0.05), 0.68 - i * 0.04, -0.06 + i * 0.07], rot: [0, 0, -Math.sign(x) * (0.8 + i * 0.2)], outline: 0.01 }));
    for (const knee of [this.kneeL, this.kneeR]) for (let i = 0; i < 3; i++) knee.add(part(G.cone(0.05, 0.12, 4), FUR, { pos: [(i - 1) * 0.06, -0.12, 0.05], rot: [Math.PI, 0, 0], outline: false }));
    // Пушистый хвост
    const tail = new THREE.Group();
    tail.userData.anim = true;
    tail.add(part(G.capsule(0.11, 0.38), FUR, { pos: [0, 0, -0.2], rot: [-1.0, 0, 0], outline: 0.02 }));
    if (fine()) tail.add(part(furPatch('wwTail', 40, 0.11, 0.07, 0.03, { yMin: -0.9, yMax: 0.9, down: -1.2 }), FUR, { pos: [0, 0.02, -0.22], rot: [-1.0, 0, 0], scale: [1, 2.2, 1], outline: false }));
    tail.add(part(G.sphere(0.11, 10, 8), FUR_LIGHT, { pos: [0, 0.16, -0.38], outline: 0.015 }));
    tail.position.set(0, 0.04, -0.2);
    this.tail = tail;
    this.hips.add(tail);
    // Облик зверя: грива вдоль спины, горящие глаза
    this.beastG.userData.anim = true;
    // Грива по плечам и хребту — в координатах торса
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.32;
      this.beastTorso.add(part(G.cone(0.1, 0.34, 5), 0x3a3e42, { pos: [Math.sin(a) * 0.3, 0.78 - Math.abs(i - 3) * 0.05, -0.12 - Math.cos(a) * 0.1], rot: [-0.9, 0, -a * 0.8], outline: 0.012 }));
    }
    for (let i = 0; i < 5; i++) this.beastTorso.add(part(G.cone(0.09, 0.3, 5), 0x3a3e42, { pos: [0, 0.6 - i * 0.14, -0.28], rot: [-1.4, 0, 0], outline: 0.012 }));
    // Горящие глаза — в координатах головы
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(G.sphere(0.07, 8, 6), toon(0xff3a1a, { emissive: 0xff2a10, emissiveIntensity: 1 }));
      e.position.set(s * 0.14, 0.04, 0.35);
      this.beastHead.add(e);
      this.beastHead.add(new THREE.Mesh(G.sphere(0.15, 8, 6), glow(0xff4a1a, 0.35)).translateX(s * 0.14).translateY(0.04).translateZ(0.36));
    }
    for (const g of [this.beastTorso, this.beastHead]) {
      g.userData.anim = true;
      g.visible = false;
    }
    this.torsoG.add(this.beastTorso);
    this.head.add(this.beastHead);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.0, 32).rotateX(-Math.PI / 2), glow(0xffa040, 0.45));
    ring.position.y = 0.05;
    this.beastG.add(ring);
    this.beastRing = ring;
    this.beastG.visible = false;
    this.body.add(this.beastG);
  }

  /** Гном: коренастый, рыжая борода с косами, фартук, ранец с пороховым бочонком. */
  private buildDwarf() {
    const T = this.torsoG;
    const H = this.head;
    this.bodyScale.set(1.12, 0.86, 1.1);
    // Борода: широкая, с двумя косами и кольцами
    H.add(part(G.sphere(0.3, 14, 10), BEARD, { pos: [0, -0.24, 0.2], scale: [1.2, 1.1, 0.8], outline: 0.025 }));
    H.add(part(G.cone(0.26, 0.42, 12), BEARD, { pos: [0, -0.52, 0.22], rot: [Math.PI + 0.2, 0, 0], outline: 0.025 }));
    for (const s of [-1, 1]) {
      if (fine()) H.add(part(braid(0.36, 0.06, 7), BEARD, { pos: [s * 0.14, -0.58, 0.3], rot: [0.2, 0, s * 0.15], outline: false }));
      else H.add(part(G.capsule(0.055, 0.3), BEARD, { pos: [s * 0.14, -0.72, 0.28], rot: [0.2, 0, s * 0.15], outline: 0.012 }));
      H.add(part(G.torus(0.06, 0.02, Math.PI * 2, 4, 10), 0xffc93c, { pos: [s * 0.15, -0.86, 0.3], rot: [Math.PI / 2, 0, 0], outline: false }));
    }
    if (fine()) {
      // Борода прядями поверх основы, рыжие с проседью; заклёпки и швы фартука
      H.add(part(strands('dwBeard', 16, 0.44, 0.085, 0.46, { fan: 0.26, depth: 0.5, curl: 0.3, jitter: 0.15 }), BEARD, { pos: [0, -0.1, 0.34], rot: [0.25, 0, 0], outline: false }));
      H.add(part(strands('dwBeard2', 10, 0.32, 0.07, 0.3, { fan: 0.22, depth: 0.4, curl: 0.2, jitter: 0.15 }), 0xb8873a, { pos: [0, -0.14, 0.37], rot: [0.2, 0, 0], outline: false }));
    }
    // Волосы на затылке из-под шлема
    H.add(part(lathe('dwHair', [[0.4, 0.1], [0.41, 0.0], [0.39, -0.14], [0.34, -0.26], [0.28, -0.32]], 18, Math.PI * 0.3, Math.PI * 1.4), BEARD, { pos: [0, 0.0, -0.03], scale: [1.04, 1, 1.12], map: hairTex(), outline: false }));
    // Усы
    for (const s of [-1, 1]) H.add(part(G.capsule(0.05, 0.18), BEARD, { pos: [s * 0.12, -0.12, 0.36], rot: [0, 0, s * 1.1], outline: 0.012 }));
    // Кустистые брови
    for (const x of [-0.15, 0.15]) H.add(part(G.box(0.17, 0.06, 0.06), BEARD, { pos: [x, 0.17, 0.36], rot: [0, 0, -x * 1.2], outline: 0.008 }));
    // Кираса: рёбро, золотой узорный пояс по груди, заклёпки; горжет и наплечники-купола с золотым кантом
    const GOLDC = 0xe0b84a;
    const STL = 0xa3adb5;
    const M = { metal: 0.8, rough: 0.3, map: metalTex() };
    const GM = { metal: 0.9, rough: 0.28 };
    const keep = (o: THREE.Object3D, to: THREE.Object3D = T) => {
      to.add(o);
      this.baseParts.push(o);
      return o;
    };
    keep(part(torsoPatch(1, 1.12, this.B.stout, -0.018, 0.018, 0.2, 0.66, 0.012), 0xc4ccd3, { outline: false, ...M }));
    for (const y of [0.56, 0.3]) keep(part(G.torus(1, 0.016, Math.PI * 2, 4, 32), GOLDC, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], scale: [y > 0.5 ? 0.31 : 0.275, y > 0.5 ? 0.255 : 0.235, 1], outline: false, ...GM }));
    if (fine()) {
      // Узор-плетёнка: ромбы между золотыми поясами
      for (let i = -3; i <= 3; i++) {
        const x = i * 0.065;
        const y = 0.43;
        keep(part(G.box(0.035, 0.035, 0.01), GOLDC, { pos: [x, y, torsoFrontZ(x, y, 1, 1.12, this.B.stout) + 0.008], rot: [0, x * 1.6, Math.PI / 4], outline: false, ...GM }));
      }
      for (const [x, y] of [[-0.18, 0.62], [0.18, 0.62], [-0.2, 0.22], [0.2, 0.22]] as const) keep(part(G.sphere(0.016, 6, 4), GOLDC, { pos: [x, y, torsoFrontZ(x, y, 1, 1.12, this.B.stout) + 0.006], outline: false, ...GM }));
    }
    keep(part(lathe('dwGorget', [[0.16, 0.8], [0.2, 0.76], [0.27, 0.7], [0.29, 0.68]], 20), STL, { scale: [1.05, 1, 0.92], outline: 0.015, side: THREE.DoubleSide, ...M }));
    keep(part(G.torus(0.29, 0.012, Math.PI * 2, 4, 26), GOLDC, { pos: [0, 0.68, 0], rot: [Math.PI / 2, 0, 0], scale: [1.05, 0.92, 1], outline: false, ...GM }));
    for (const x of [-0.37, 0.37]) {
      keep(part(G.halfSphere(0.18), STL, { pos: [x, 0.61, 0], scale: [1.12, 0.92, 1.08], outline: 0.025, ...M }));
      keep(part(G.torus(0.198, 0.02, Math.PI * 2, 5, 24), GOLDC, { pos: [x, 0.612, 0], rot: [Math.PI / 2, 0, 0], scale: [1.12, 1.08, 1], outline: false, ...GM }));
      keep(part(lathe('dwpld', [[0.2, 0.0], [0.21, -0.07]], 16, (x > 0 ? Math.PI / 2 : -Math.PI / 2) - 1.5, 3.0), STL, { pos: [x, 0.6, 0], scale: [1.1, 1, 1.05], outline: 0.015, side: THREE.DoubleSide, ...M }));
      if (fine()) keep(part(rivetRing(0.165, 7, 0.014, Math.PI * 1.2, (x > 0 ? Math.PI / 2 : -Math.PI / 2) - Math.PI * 0.6), GOLDC, { pos: [x, 0.66, 0], scale: [1.12, 1, 1.08], outline: false }));
    }
    // Стальные наручи с золотым кантом и наколенники
    const L = this.B.limb;
    for (const el of [this.elbowL, this.elbowR]) {
      keep(part(lathe('dwbracer', [[0.062 * L, -0.25], [0.07 * L, -0.21], [0.076 * L, -0.07], [0.073 * L, -0.04]], 12), STL, { outline: 0.012, ...M }), el);
      for (const y of [-0.07, -0.22]) keep(part(G.torus(0.075 * L, 0.009, Math.PI * 2, 4, 14), GOLDC, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GM }), el);
    }
    for (const kn of [this.kneeL, this.kneeR]) keep(part(G.sphere(0.075 * L, 12, 8), STL, { pos: [0, 0.0, 0.03], scale: [1, 0.9, 0.8], outline: 0.012, ...M }), kn);
    // Патронташ через плечо
    T.add(part(G.box(0.08, 0.75, 0.04), 0x4a2e1a, { pos: [0.02, 0.4, 0.3], rot: [0, 0, 0.75], outline: 0.01 }));
    for (let i = 0; i < 5; i++) T.add(part(G.cyl(0.025, 0.025, 0.08, 6), 0xd8a441, { pos: [-0.2 + i * 0.1, 0.18 + i * 0.1, 0.33], rot: [0, 0, 0.75], outline: 0.006 }));
    // Ранец: пороховой бочонок, шестерня и труба
    const pack = new THREE.Group();
    pack.add(part(G.box(0.46, 0.5, 0.22), 0x6a4428, { outline: 0.02 }));
    pack.add(part(G.cyl(0.14, 0.14, 0.4, 12), 0x8a5a2b, { pos: [0, 0.1, -0.2], rot: [0, 0, Math.PI / 2], outline: 0.015 }));
    for (const x of [-0.13, 0.13]) pack.add(part(G.torus(0.145, 0.018, Math.PI * 2, 4, 14), 0x4a4a52, { pos: [x, 0.1, -0.2], rot: [0, Math.PI / 2, 0], outline: false }));
    pack.add(part(G.cyl(0.04, 0.05, 0.36, 8), 0x8a8a92, { pos: [0.16, 0.42, 0], outline: 0.012 }));
    pack.add(part(G.cone(0.07, 0.08, 8), 0x4a4a52, { pos: [0.16, 0.62, 0], rot: [Math.PI, 0, 0], outline: 0.01 }));
    const gear = new THREE.Group();
    gear.add(part(G.cyl(0.12, 0.12, 0.04, 10), 0xc8a24a, { rot: [Math.PI / 2, 0, 0], outline: 0.012 }));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      gear.add(part(G.box(0.05, 0.05, 0.04), 0xc8a24a, { pos: [Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0], rot: [0, 0, a], outline: false }));
    }
    gear.position.set(-0.12, -0.08, -0.12);
    gear.userData.anim = true;
    gear.userData.spinAxis = 'z';
    this.classSpin.push(gear);
    pack.add(gear);
    pack.position.set(0, 0.42, -0.34);
    T.add(pack);
    // Пояс с массивной круглой пряжкой и руной
    T.add(part(lathe('dwBuckle', [[0, 0.03], [0.07, 0.028], [0.1, 0.012], [0.105, 0]], 18), 0xe0b84a, { pos: [0, 0.12, 0.235], rot: [Math.PI / 2, 0, 0], outline: 0.012, metal: 0.9, rough: 0.28 }));
    T.add(part(G.torus(0.085, 0.01, Math.PI * 2, 4, 18), 0x8a6a2a, { pos: [0, 0.12, 0.262], outline: false, metal: 0.9 }));
    T.add(part(plate('dwRune', [[-0.012, 0.04], [0.012, 0.04], [0.012, 0.0], [0.035, -0.03], [0.02, -0.04], [0, -0.015], [-0.02, -0.04], [-0.035, -0.03], [-0.012, 0.0]], 0.008, 0.002), 0x6a4a1a, { pos: [0, 0.12, 0.266], outline: false }));
  }

  private buildHeadgear(it: Item | null) {
    this.headgear.clear();
    const r = it?.rarity ?? 'common';
    const glowing = r === 'relic' || r === 'legendary' || r === 'epic';
    if (this.cls === 'warrior') {
      // Бацинет: купол до щёк, забрало с прорезью для глаз и заострённым «клювом», горжет, красный плюмаж
      const H = this.headgear;
      const STL = 0xaeb7c0;
      const M = { metal: 0.8, rough: 0.28, map: metalTex() };
      const dome: [number, number][] = [[0, 0.55], [0.1, 0.535], [0.22, 0.48], [0.33, 0.38], [0.41, 0.24], [0.45, 0.08], [0.455, -0.06], [0.445, -0.2], [0.425, -0.32]];
      const R = (y: number) => {
        for (let i = 1; i < dome.length; i++) if (y >= dome[i][1]) return dome[i][0] + ((dome[i - 1][0] - dome[i][0]) * (y - dome[i][1])) / (dome[i - 1][1] - dome[i][1]);
        return dome[dome.length - 1][0];
      };
      const prof = (ys: number[], dr: number) => ys.map((y) => [R(y) + dr, y] as [number, number]);
      H.add(part(lathe('bascinet', dome, 22), STL, { outline: 0.03, ...M }));
      const a = 1.15;
      H.add(part(visorGeo(lathe('visorup', prof([0.21, 0.16, 0.115, 0.075], 0.022), 16, -a, a * 2), 0, 0.03), STL, { side: THREE.DoubleSide, outline: 0.02, ...M }));
      H.add(part(visorGeo(lathe('visorlo', prof([0.03, -0.03, -0.1, -0.18, -0.27, -0.36], 0.022), 16, -a, a * 2), 0.13, 0), STL, { side: THREE.DoubleSide, outline: 0.02, ...M }));
      // Тёмная глубина прорези
      H.add(part(lathe('visorslit', prof([0.085, 0.02], 0.01), 12, -1.0, 2.0), 0x101215, { outline: false, rough: 0.9 }));
      // Шарниры забрала и гребень купола
      for (const s of [-1, 1]) {
        H.add(part(G.sphere(0.042, 10, 8), 0xc7ced6, { pos: [s * 0.468, 0.075, 0.03], scale: [0.6, 1, 1], outline: 0.01, metal: 0.85, rough: 0.25 }));
      }
      H.add(part(tube('bascridge', [[0, 0.2, R(0.2) + 0.008], [0, 0.38, 0.335], [0, 0.48, 0.225], [0, 0.537, 0.1], [0, 0.553, 0], [0, 0.537, -0.1], [0, 0.48, -0.225], [0, 0.38, -0.335], [0, 0.24, -0.413]], 0.018, 0.018, 6, 24), 0xc7ced6, { outline: false, metal: 0.85, rough: 0.25 }));
      // Горжет из двух расходящихся пластин
      H.add(part(lathe('bgorget1', [[0.405, -0.29], [0.45, -0.4]], 22), STL, { side: THREE.DoubleSide, outline: 0.02, ...M }));
      H.add(part(lathe('bgorget2', [[0.44, -0.385], [0.53, -0.49]], 22), STL, { side: THREE.DoubleSide, outline: 0.02, ...M }));
      if (fine()) H.add(part(rivetRing(0.448, 12, 0.015), 0xd6dde3, { pos: [0, -0.39, 0], outline: false }));
      // Плюмаж: держатель на макушке и пышный завиток красных перьев назад
      H.add(part(G.cyl(0.045, 0.06, 0.08, 10), 0xc7ced6, { pos: [0, 0.56, -0.01], outline: 0.01, metal: 0.85, rough: 0.25 }));
      const curl = (dx: number, k: number): [number, number, number][] => [
        [dx * 0.3, 0.57, 0.0],
        [dx, 0.7, -0.04 * k],
        [dx * 1.2, 0.79, -0.18 * k],
        [dx * 1.25, 0.76, -0.36 * k],
        [dx * 1.1, 0.62, -0.5 * k],
        [dx * 0.9, 0.44, -0.55 * k],
        [dx * 0.7, 0.3, -0.5 * k],
      ];
      // Перо утолщается от держателя к гребню завитка и снова сходит на нет к концу
      const c0 = curl(0, 1);
      H.add(part(tube('plumeup', c0.slice(0, 3), 0.06, 0.17, 10, 10, 0.8), 0xc8392b, { outline: 0.02, map: clothTex(), rough: 0.85 }));
      H.add(part(tube('plumedn', c0.slice(2), 0.17, 0.04, 10, 24, 0.8), 0xc8392b, { outline: 0.02, map: clothTex(), rough: 0.85 }));
      if (fine())
        for (const s of [-1, 1]) {
          const c = curl(s * 0.07, 0.92);
          H.add(part(tube(`plumeup${s}`, c.slice(0, 3), 0.04, 0.12, 8, 10, 0.75), 0xa82a20, { outline: 0.015, map: clothTex(), rough: 0.85 }));
          H.add(part(tube(`plumedn${s}`, c.slice(2), 0.12, 0.03, 8, 20, 0.75), 0xa82a20, { outline: 0.015, map: clothTex(), rough: 0.85 }));
        }
    } else if (this.cls === 'hunter') {
      // Тёмные волосы, изогнутые рога и ирокез
      this.headgear.add(part(G.sphere(0.415, 18, 12), 0x1a1612, { pos: [0, 0.08, -0.07], scale: [1.03, 0.92, 1], outline: 0.025 }));
      // Красные изогнутые рога с тёмными кольцами у основания
      for (const s of [-1, 1]) {
        this.headgear.add(part(tube(`dhHorn${s}`, [[s * 0.24, 0.3, 0.06], [s * 0.36, 0.44, 0.04], [s * 0.42, 0.58, -0.04], [s * 0.38, 0.72, -0.16]], 0.075, 0.012, 8, 16), 0xc0453c, { outline: 0.016, rough: 0.45 }));
        this.headgear.add(part(G.torus(0.07, 0.016, Math.PI * 2, 4, 12), 0x2a2c34, { pos: [s * 0.27, 0.33, 0.06], rot: [Math.PI / 2 - 0.3, 0, -s * 0.7], outline: false }));
        if (fine()) for (let i = 1; i < 4; i++) this.headgear.add(part(G.torus(0.062 - i * 0.012, 0.007, Math.PI * 2, 3, 10), 0x9a2a26, { pos: [s * (0.27 + i * 0.045), 0.36 + i * 0.07, 0.06 - i * 0.025], rot: [Math.PI / 2 - 0.4, 0, -s * 0.6], outline: false }));
      }
      for (let i = 0; i < 5; i++) this.headgear.add(part(G.cone(0.08, 0.24, 5), 0x1a1612, { pos: [0, 0.42 - i * 0.03, 0.18 - i * 0.13], rot: [-0.4 - i * 0.3, 0, 0], outline: 0.012 }));
    } else if (this.cls === 'werewolf') {
      // Своя шерсть вместо головного убора
    } else if (this.cls === 'dwarf') {
      // Стальной шлем-шапель: купол, широкие поля, золотые крылья, гребень и наносник
      const STL = 0xa3adb5;
      const M = { metal: 0.8, rough: 0.28, map: metalTex() };
      const GM = { metal: 0.9, rough: 0.28 };
      this.headgear.add(part(lathe('dwHelm', [[0, 0.5], [0.16, 0.48], [0.3, 0.4], [0.41, 0.26], [0.45, 0.12], [0.46, 0.04]], 22), STL, { pos: [0, 0.02, -0.01], outline: 0.03, ...M }));
      this.headgear.add(part(lathe('dwBrim', [[0.44, 0.05], [0.56, 0.03], [0.6, 0.0], [0.58, -0.02], [0.44, 0.02]], 24), STL, { pos: [0, 0.03, -0.01], scale: [1, 1, 0.95], outline: 0.02, ...M }));
      this.headgear.add(part(G.torus(0.59, 0.016, Math.PI * 2, 4, 30), 0xe0b84a, { pos: [0, 0.03, -0.01], rot: [Math.PI / 2, 0, 0], scale: [1, 0.95, 1], outline: false, ...GM }));
      this.headgear.add(part(G.torus(0.455, 0.022, Math.PI * 2, 4, 28), 0xe0b84a, { pos: [0, 0.1, -0.01], rot: [Math.PI / 2, 0, 0], outline: false, ...GM }));
      this.headgear.add(part(tube('dwCrest', [[0, 0.12, 0.45], [0, 0.32, 0.36], [0, 0.48, 0.18], [0, 0.53, 0], [0, 0.49, -0.18], [0, 0.36, -0.34]], 0.024, 0.018, 6, 20), 0xe0b84a, { outline: false, ...GM }));
      this.headgear.add(part(plate('dwNasal', [[-0.03, 0.06], [0.03, 0.06], [0.026, -0.16], [0, -0.2], [-0.026, -0.16]], 0.025, 0.006), STL, { pos: [0, 0.04, 0.47], rot: [0.12, 0, 0], outline: 0.01, ...M }));
      // Золотые крылья по бокам: три пера
      for (const sd of [-1, 1]) {
        const wing = new THREE.Group();
        for (let i = 0; i < 3; i++) wing.add(part(plate('dwWing', [[0, 0], [0.08, 0.02], [0.2, 0.1], [0.28, 0.2], [0.18, 0.16], [0.06, 0.08]], 0.02, 0.006), 0xe0b84a, { pos: [0, i * 0.055, -i * 0.02], rot: [0, 0, i * 0.18], outline: 0.008, ...GM }));
        wing.position.set(sd * 0.42, 0.18, -0.04);
        wing.rotation.set(0, sd > 0 ? -0.35 : Math.PI + 0.35, 0.25);
        this.headgear.add(wing);
      }
    } else if (this.cls === 'summoner') {
      // Тёмный фиолетовый капюшон с золотой каймой и камнем-духом на лбу
      buildHelmet(this.headgear, 'hood', 'common', this.built, 0x47385f);
      this.headgear.add(part(G.torus(0.35, 0.02, Math.PI * 1.05, 5, 24), 0xe0b84a, { pos: [0, 0.03, 0.29], rot: [-0.25, 0, Math.PI / 2 - Math.PI * 0.525], scale: [1.1, 1.2, 0.7], outline: false, metal: 0.9, rough: 0.3 }));
      this.headgear.add(part(G.torus(0.05, 0.012, Math.PI * 2, 4, 12), 0xe0b84a, { pos: [0, 0.3, 0.405], rot: [-0.3, 0, 0], outline: false, metal: 0.9 }));
      const sg = new THREE.Mesh(G.ico(0.04, 0), toon(SPIRIT, { emissive: SPIRIT, emissiveIntensity: 0.9 }));
      sg.position.set(0, 0.3, 0.415);
      this.headgear.add(sg);
    } else if (this.cls === 'mage') {
      const col = it ? (it.tpl === 'helm' ? HELM_COLORS.helm[r] : HELM_COLORS.hood[r]) : 0x6a58a6;
      const brim = part(G.cyl(0.62, 0.62, 0.05, 24), col, { pos: [0, 0.22, 0], outline: 0.025 });
      const hat = new THREE.Group();
      hat.add(part(G.cone(0.38, 0.55, 18), col, { pos: [0, 0.27, 0], outline: 0.03 }));
      const tip = part(G.cone(0.17, 0.4, 12), col, { pos: [0, 0.65, -0.08], rot: [-0.6, 0, 0], outline: 0.02 });
      hat.add(tip);
      hat.position.y = 0.22;
      const band = part(G.torus(0.36, 0.04, Math.PI * 2, 6, 24), 0xffc93c, { pos: [0, 0.27, 0], rot: [Math.PI / 2, 0, 0], outline: false });
      const star = new THREE.Mesh(G.ico(0.07, 0), toon(0xffe14a, { emissive: 0xffc93c, emissiveIntensity: 0.6 }));
      star.position.set(0, 0.42, 0.3);
      this.headgear.add(brim, hat, band, star);
    } else {
      const col = it ? (it.tpl === 'helm' ? HELM_COLORS.helm[r] : HELM_COLORS.hood[r]) : 0x5e7f66;
      // Капюшон лучника: тот же крой, что у капюшона из лавки (вырез для лица, складки, пелерина)
      buildHelmet(this.headgear, 'hood', 'common', this.built, col);
      if (it?.tpl === 'helm') {
        this.headgear.add(part(G.torus(0.42, 0.05, Math.PI * 2, 6, 24), 0xc7ced6, { pos: [0, 0.18, 0], rot: [Math.PI / 2 - 0.2, 0, 0], outline: false }));
      }
      // Фетровая шапка поверх капюшона: острый нос вперёд, загнутые поля, лента и длинное перо
      const cap = new THREE.Group();
      cap.add(part(capGeo(), 0xb08458, { outline: 0.02, map: clothTex(), side: THREE.DoubleSide }));
      cap.add(part(lathe('capband', [[0.405, 0.06], [0.39, 0.12]], 22), 0x6a4428, { outline: false, scale: [1, 1, 1.12] }));
      const feather = new THREE.Group();
      feather.add(part(tube('capquill', [[0, 0, 0], [0.04, 0.16, -0.12], [0.06, 0.3, -0.34], [0.05, 0.36, -0.52]], 0.008, 0.004, 4, 12), 0xf2ece0, { outline: false }));
      feather.add(part(plate('capvane', [[0, 0], [0.05, 0.08], [0.06, 0.3], [0.03, 0.56], [-0.01, 0.6], [-0.03, 0.4], [-0.025, 0.1]], 0.006, 0.002), 0xd8402e, { rot: [-0.9, 0.2, 0], outline: false }));
      feather.position.set(0.3, 0.12, -0.05);
      feather.rotation.z = -0.35;
      cap.add(feather);
      cap.position.set(0, 0.24, -0.02);
      cap.rotation.x = -0.08;
      this.headgear.add(cap);
    }
    if (it?.rarity === 'legendary' || it?.rarity === 'relic') {
      const crown = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        crown.add(part(G.cone(0.05, 0.14, 6), 0xffd54a, { pos: [Math.cos(a) * 0.17, 0.07, Math.sin(a) * 0.17], outline: false }));
      }
      crown.add(part(G.torus(0.17, 0.03, Math.PI * 2, 6, 16), 0xffd54a, { rot: [Math.PI / 2, 0, 0], outline: false }));
      crown.position.y = this.cls === 'mage' ? 0.6 : 0.47;
      this.headgear.add(crown);
    }
    if (glowing && it) {
      const gem = new THREE.Mesh(G.ico(0.07, 0), toon(RARITY_HEX[r], { emissive: RARITY_HEX[r], emissiveIntensity: 0.8 }));
      gem.position.set(0, this.cls === 'mage' ? 0.32 : 0.22, 0.4);
      this.headgear.add(gem);
    }
  }

  setEquip(eq: Equip | null) {
    const key = eq ? Object.values(eq).map((i) => (i ? i.id : '-')).join('|') : 'none';
    if (key === this.equipKey) return;
    this.equipKey = key;
    unbake(this.body);
    // Снимаем всё, что было надето
    for (const o of this.built.parts) o.removeFromParent();
    this.weapon.removeFromParent();
    this.weapon2?.removeFromParent();
    this.weapon2 = null;
    this.built = { parts: [], glow: [], spin: [] };
    const rig: Rig = { torso: this.torsoG, head: this.head, armL: this.armL, armR: this.armR, legL: this.legL, legR: this.legR, foreL: this.elbowL, foreR: this.elbowR, shinL: this.kneeL, shinR: this.kneeR, footL: this.ankleL, footR: this.ankleR, shinLen: this.B.shin, foreLen: this.B.fore, limb: this.B.limb, torsoMesh: this.torso };

    // Доспех: своя модель для лат, мантии и кожаного доспеха
    const armor = eq?.armor ?? null;
    let torsoCol = this.baseTorsoColor;
    let sleeveCol = this.baseSleeveColor;
    let metal = !!METAL_TORSO[this.cls] || !!METAL_SLEEVE[this.cls];
    let sleeveMap: THREE.Texture | undefined;
    let keepOwn = false;
    if (armor) ({ torso: torsoCol, sleeve: sleeveCol, metal, sleeveMap, keep: keepOwn = false } = buildClassArmor(rig, armor.tpl, armor.rarity, this.cls, this.built, !!eq?.amulet));
    if (keepOwn) {
      torsoCol = this.baseTorsoColor;
      sleeveCol = this.baseSleeveColor;
    }
    // У воина без доспеха из лавки торс — сюрко из ткани, рукава — сталь
    // Без доспеха — свой крой класса: кираса гнома, стальные рукава рыцаря, кожаные рукава гнома, мех оборотня
    const base = !armor || keepOwn;
    const steel = { map: metalTex(), metal: 0.78, rough: 0.3 };
    const ownTorso = this.cls === 'werewolf' ? { map: hairTex() } : METAL_TORSO[this.cls] ? steel : { map: clothTex() };
    const ownSleeve = this.cls === 'werewolf' ? { map: hairTex() } : METAL_SLEEVE[this.cls] ? steel : this.cls === 'dwarf' ? { map: leatherTex() } : { map: clothTex() };
    this.torso.material = toon(torsoCol, base ? ownTorso : metal ? {} : { map: clothTex() });
    for (const sl of this.sleeves) sl.material = toon(sleeveCol, base ? ownSleeve : sleeveMap ? { map: sleeveMap, metal: metal ? 0.85 : 0 } : metal ? {} : { map: clothTex() });
    for (const m of this.trimMeshes) {
      if (this.cls === 'mage') (m as THREE.Mesh).material = toon(armor?.tpl === 'robe' ? torsoCol : this.baseTorsoColor, { map: clothTex() });
      else m.visible = !armor; // классовые наплечники воина заменяет доспех
    }
    for (const m of this.baseParts) {
      m.visible = !armor;
    }

    // Обувь
    const boots = eq?.boots ?? null;
    // Воин и без вещи из лавки — в латных поножах с сабатонами
    const bc = boots ? buildBoots(rig, boots.tpl, boots.rarity, this.built, false, gearPal(this.cls, boots.rarity)) : this.cls === 'warrior' ? buildBoots(rig, 'greaves', 'rare', this.built, true) : BOOT_COL[this.cls];
    const bm = toon(bc, !boots && this.cls === 'warrior' ? { metal: 0.7, rough: 0.35, map: metalTex() } : { rough: 0.55 });
    for (const b of this.bootParts) b.material = bm;

    if (this.shield) {
      this.shield.clear();
      buildShield(this.shield, armor?.tpl === 'plate' ? armor.rarity : null, this.built);
    }
    if (eq?.amulet) buildAmulet(this.torsoG, eq.amulet.tpl, eq.amulet.rarity, this.built, armor ? (armor.tpl === 'plate' && RANK[armor.rarity] >= 2 ? 0.045 : 0.03) : 0);
    if (eq?.ring) buildRing(this.handR, eq.ring.rarity, this.built, eq.ring.tpl);

    // Голова: шлем/капюшон заменяет классовый головной убор
    this.headgear.clear();
    const helm = eq?.helmet?.tpl ?? null;
    // Купол шлема закрывает лоб — брови под ним не видны (иначе торчат сквозь металл); у воина и гнома
    // такой купол и без вещи из лавки. Капюшон и шлем закрывают уши и макушку.
    const domed = helm === 'helm' || (!helm && (this.cls === 'warrior' || this.cls === 'dwarf'));
    for (const b of this.brows) b.visible = !domed && !(helm === 'hood' && this.cls === 'dwarf');
    for (const e of this.ears) e.visible = !helm && this.cls !== 'warrior'; // бацинет воина закрывает уши
    // Шлем из лавки чуть выше: обод проходит над бровями, глаза не прячутся под ним
    this.headgear.position.y = helm === 'helm' ? 0.07 : 0;
    if (eq?.helmet) buildHelmet(this.headgear, eq.helmet.tpl, eq.helmet.rarity, this.built, undefined, gearPal(this.cls, eq.helmet.rarity));
    else this.buildHeadgear(null);

    // Оружие
    const wIt = eq?.weapon ?? null;
    const tpl = wIt?.tpl ?? DEFAULT_WEAPON[this.cls];
    this.weaponTpl = tpl;
    this.bowDraw = null;
    this.weapon = buildWeapon(tpl, wIt?.rarity ?? 'common', this.built);
    if (this.cls === 'hunter' || this.cls === 'werewolf') {
      // Парное оружие: по клинку (когтю) в каждой руке
      this.weapon2 = buildWeapon(tpl, wIt?.rarity ?? 'common', this.built);
      for (const [w, hand, s] of [
        [this.weapon, this.handR, 1],
        [this.weapon2, this.handL, -1],
      ] as const) {
        hand.add(w);
        const worn = tpl === 'claws' || tpl === 'knuckles';
        // Когти и кастет надеты на кисть: остриём вдоль пальцев, наруч — на запястье
        if (worn) w.rotation.set(0, 0, Math.PI);
        else w.rotation.set(this.cls === 'werewolf' ? Math.PI / 2 : Math.PI / 2 - 0.35, 0, 0);
        w.scale.set(s, 1, 1);
        w.position.set(0, worn ? 0.02 : 0, worn ? 0 : 0.02);
      }
    } else if (this.cls === 'summoner' && tpl === 'tome') {
      this.handR.add(this.weapon);
      this.weapon.rotation.set(0.3, 0, 0);
      this.weapon.position.set(0, -0.05, 0.08);
    } else if (this.cls === 'dwarf') {
      // Мушкетон: ствол вперёд, приклад под мышкой
      this.handR.add(this.weapon);
      this.weapon.rotation.set(Math.PI / 2, 0, 0);
      this.weapon.position.set(0, 0.02, -0.05);
    } else if (this.cls === 'archer') {
      this.handL.add(this.weapon);
      this.setupBowDraw();
      // Арбалет держат за шейку ложи ровно, болтом вперёд
      this.weapon.rotation.set(tpl === 'crossbow' ? 0 : Math.PI / 2, 0, 0);
    } else if (tpl === 'staff' || tpl === 'totemstaff') {
      // Посох держит вертикально, как настоящий посох, чуть впереди руки
      this.handR.add(this.weapon);
      this.weapon.rotation.set(0.3, 0, 0);
      this.weapon.position.set(0, -0.32, 0.02);
    } else {
      this.handR.add(this.weapon);
      this.weapon.rotation.set(this.cls === 'warrior' ? Math.PI / 2 - 0.45 : Math.PI / 2, 0, 0);
      this.weapon.position.set(0, 0, 0.02);
    }

    // Крупнее в руках; мирорное отражение у второго клинка сохраняется
    const wRank = ['common', 'rare', 'epic', 'legendary', 'relic'].indexOf(wIt?.rarity ?? 'common');
    const magic = ['staff', 'wand', 'orb', 'tome', 'totemstaff', 'bell', 'runerifle'].includes(tpl);
    this.weaponSparkle = (wRank >= 2 ? wRank - 1 : 0) + (magic ? 1 : 0);
    this.weaponSparkleColor = wRank >= 1 ? RARITY_HEX[wIt!.rarity] : this.cls === 'summoner' ? SPIRIT : 0x9ad8ff;
    const ws = WEAPON_SCALE[this.cls];
    this.weapon.scale.multiplyScalar(ws);
    this.weapon2?.scale.multiplyScalar(ws);
    this.glowParts = [...this.classGlow, ...this.built.glow];
    this.spinParts = [...this.classSpin, ...this.built.spin];

    // Фактура ткани на плащах, мантиях и шляпах, дерево на щите
    const cloth = clothTex();
    const table: Record<number, THREE.Texture> = { 0x5f7564: cloth, 0x4a3e6e: cloth, 0x464b58: cloth, 0x4e3f63: cloth, 0x5e7f66: cloth, 0x6a58a6: cloth, 0x5e4e94: cloth, 0x3c404c: cloth, 0x47385f: cloth, 0x34405a: cloth, 0x3f6a8a: cloth, 0x7a4a2a: cloth, 0x2a8f9a: cloth, 0x3b2f2a: cloth, 0x2c2733: cloth, 0x3b5552: cloth, 0xc8412f: cloth, 0x2f6b2c: cloth, 0x6b3fc4: cloth, 0x3f8f3a: cloth, 0x4e2a9a: cloth, 0x5a4636: cloth, 0x3a2a5a: cloth, 0xb5452f: woodTex() };
    if (fine()) {
      // Высокое и ультра: пряди на волосах, бородах и шерсти, выделанная кожа на сапогах и ремнях, шлифовка на латах
      const hair = hairTex();
      const leather = leatherTex();
      const metal = metalTex();
      for (const hx of [FUR_DARK, 0xb8873a, 0x34383c, 0x3a3e42, FUR, FUR_LIGHT, 0x5a4436, 0x6a4024, 0x4a2a1a, BEARD, 0xb85e20, 0xf3f1ec, 0xe4e0d8, 0x2a1a10, 0x1a1612, 0xe8dcc8, 0xf0e6d4]) table[hx] = hair;
      for (const hx of [0x5c6a5e, 0x4a3a2e, 0x34363f, 0x5a3e2e, 0x4a4f52, 0x4a3020, 0x7a5636, 0x9a2a26, 0x6a4428, 0x5a3a22, 0x7a4a26, 0x4a2e1a, 0x3a2414, 0x6a3e22, 0x7a5434]) table[hx] = leather;
      for (const hx of [0xa9b4bf, 0x8e9aa6, 0x8a96a0, 0x9aa6b2, 0x7d8894]) table[hx] = metal;
    }
    texturize(this.root, table, (hex, map) => toon(hex, { map }));
    bake(this.body);

    const relicCount = eq ? Object.values(eq).filter((i) => i?.rarity === 'relic').length : 0;
    const legendaryCount = eq ? Object.values(eq).filter((i) => i?.rarity === 'legendary').length : 0;
    const epicCount = eq ? Object.values(eq).filter((i) => i?.rarity === 'epic').length : 0;
    this.aura.visible = relicCount > 0 || legendaryCount > 0 || epicCount >= 2;
    (this.aura.material as THREE.MeshBasicMaterial) = relicCount > 0 ? glow(0xff2a2a, 0.7, false) : glow(legendaryCount > 0 ? 0xffb321 : 0xbe6bff, 0.6);
  }

  playCast(s: number) {
    this.castS = s;
    this.castT = 0;
    if (this.cls === 'werewolf' && s === 0) this.clawSide = -this.clawSide;
    const durs: Record<HeroClass, number[]> = {
      warrior: [0.32, 0.4, 0.3, 0.7],
      mage: [0.3, 0.4, 0.45, 0.8],
      archer: [0.28, 0.35, 0.35, 0.6],
      hunter: [0.22, 0.25, 0.32, 0.7],
      summoner: [0.3, 0.55, 0.6, 0.45],
      werewolf: [0.34, 0.4, 0.8, 0.9],
      dwarf: [0.3, 0.45, 0.55, 0.65],
    };
    this.castDur = durs[this.cls][s];
  }

  pop() {
    this.popT = 0.18;
  }

  cheer() {
    this.cheerT = 0;
  }

  /** Половины тетивы и стрела для натяжения лука (видны только во время выстрела). */
  private setupBowDraw() {
    this.bowDraw = makeBowDraw(this.weapon);
  }

  /** Тетива к правой руке, стрела — от руки через рукоять лука. */
  private updateBowDraw(drawn: boolean) {
    if (this.bowDraw) poseBowDraw(this.bowDraw, drawn, this.root, this.handR);
  }


  update(dt: number, st: HeroAnimInput) {
    this.t += dt;
    this.castT += dt;
    this.cheerT += dt;
    const t = this.t;

    // Моргание
    this.blinkT -= dt;
    const blink = this.blinkT < 0.1 && this.blinkT > 0;
    if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3.5;
    this.gazeT -= dt;
    if (this.gazeT < 0) {
      // Чаще смотрит прямо, иногда — в сторону или чуть вниз
      const away = Math.random() < 0.55;
      this.gaze[0] = away ? (Math.random() - 0.5) * 0.7 : 0;
      this.gaze[1] = away ? (Math.random() - 0.6) * 0.3 : 0;
      this.gazeT = 0.8 + Math.random() * 2.6;
    }
    const gk = Math.min(1, dt * 18);
    this.gazeCur[0] += (this.gaze[0] - this.gazeCur[0]) * gk;
    this.gazeCur[1] += (this.gaze[1] - this.gazeCur[1]) * gk;
    for (const e of this.eyes) {
      e.scale.y = blink || st.dead ? 0.15 : 1;
      e.rotation.y = e.position.x * 0.9 + this.gazeCur[0];
      e.rotation.x = -this.gazeCur[1];
    }

    // Смерть
    if (st.dead) {
      if (this.deadT === 0) {
        this.dieT = 0;
        this.dieDir = Math.random() < 0.62 ? -1 : 1;
        this.dieSide = (Math.random() - 0.5) * 0.7;
        this.dieHit = false;
      }
      this.dieT += dt;
      this.deadT = Math.min(1, this.deadT + dt * 14);
    } else this.deadT = Math.max(0, this.deadT - dt * 3);

    const sp = st.frozen || st.stun ? 0 : Math.min(1.2, st.speed);
    this.walkPhase += dt * (4 + sp * 9) * (sp > 0.05 ? 1 : 0);
    const swing = Math.sin(this.walkPhase) * 0.75 * Math.min(1, sp * 1.5);

    // База. Вертикаль тела теперь даёт сгиб ног (см. «прилипание» стоп ниже),
    // bodyY < 0 означает присед, > 0 — прыжок
    let bodyY = 0;
    const mvK = Math.min(1, sp * 1.5);
    const runK = Math.min(1, Math.max(0, (sp - 0.35) / 0.45));
    let elbL = NaN;
    let elbR = NaN;
    /** Держит ли рука оружие, которое должно оставаться ровным при сгибе локтя. */
    let keepL = false;
    let keepR = false;
    /** Поворот кисти (вдоль оси x): клинок ведётся запястьем, когти опускаются вниз. */
    let wristL = 0;
    let wristR = 0;
    const breathe = 1 + Math.sin(t * 2.2) * 0.018;
    let armLx = -swing * 0.9;
    let armRx = swing * 0.9;
    let armLz = -0.12;
    let armRz = 0.12;
    let torsoYaw = 0;
    let lean = sp * 0.12;
    let headTilt = 0;
    let bodyRoll = 0;
    let legAmp = 1;

    // Оружие в руке в покое
    if (this.cls === 'warrior') {
      // Меч у бедра остриём вперёд, щит прикрывает корпус
      armRx = Math.min(armRx, 0) * 0.6 - 0.1;
      armLx = -0.35 + armLx * 0.3;
      elbR = 0.3 + runK * 0.5;
      elbL = 1.25;
      keepL = true;
    } else if (this.cls === 'mage' || this.cls === 'summoner') {
      armRx = -0.2 + swing * 0.25;
      elbR = 0.85;
      keepR = this.weaponTpl !== 'tome';
    } else if (this.cls === 'hunter') {
      // Клинки наготове
      armRx = -0.1 + swing * 0.5;
      armLx = -0.1 - swing * 0.5;
      armLz = -0.25;
      armRz = 0.25;
      elbL = elbR = 0.55 + runK * 0.5;
    } else if (this.cls === 'werewolf') {
      // Звериная стойка: сутулится, когти растопырены
      armRx = -0.35 + swing * 0.5;
      armLx = -0.35 - swing * 0.5;
      armLz = -0.42;
      armRz = 0.42;
      elbL = elbR = 0.5;
      wristL = wristR = 0.45;
      lean += 0.18 + this.beastK * 0.2;
      headTilt = -0.1 - this.beastK * 0.15;
      const run = Math.min(1, sp * 1.4);
      if (run > 0.05) {
        // Волчий бег: низко, длинными прыжками, когти отведены назад
        const ph = this.walkPhase;
        legAmp = 1 + run * 0.45;
        bodyY = Math.abs(Math.sin(ph)) * 0.2 * run;
        lean += run * (0.06 + Math.sin(ph * 2) * 0.03);
        armRx = -0.35 * (1 - run) + Math.sin(ph) * 1.15 * run + 0.35 * run;
        armLx = -0.35 * (1 - run) - Math.sin(ph) * 1.15 * run + 0.35 * run;
        armLz = -0.45 - run * 0.2;
        armRz = 0.45 + run * 0.2;
        elbL = elbR = 0.6 + run * 0.6;
        torsoYaw = Math.sin(ph) * 0.18 * run;
        bodyRoll = Math.sin(ph) * 0.05 * run;
        headTilt = -0.28 * run - this.beastK * 0.15;
      }
    } else if (this.cls === 'dwarf') {
      // Мушкетон у бедра, обеими руками
      armRx = -0.35 + swing * 0.15;
      armLx = -0.55 + swing * 0.15;
      armLz = 0.3;
      armRz = 0.05;
      elbR = 0.45;
      elbL = 0.75;
      keepR = true;
    } else {
      // Лук в опущенной левой руке
      armLx = -0.25 + armLx * 0.5;
      elbL = 0.35;
      keepL = true;
    }

    // Атаки и умения
    const k = this.castT / this.castDur;
    if (k < 1) {
      const e = Math.sin(k * Math.PI);
      const ease = 1 - Math.pow(1 - k, 3);
      if (this.cls === 'warrior') {
        if (this.castS === 0) {
          // Косой рубящий удар: замах за правое плечо, рывок корпусом наискось
          // через себя с доворотом кисти — клинок ведёт остриём вперёд, затем возврат
          const [ax, az, eb, wr, yaw, ln, sh] = keyPose(k, [
            [0, -0.15, 0.15, 0.35, 0, 0, 0, 0],
            [0.3, -2.35, 0.8, 1.45, 0.35, 0.55, -0.06, 0.4],
            [0.44, -1.75, 0.3, 0.55, 1.45, 0.05, 0.1, 1],
            [0.6, -0.95, -0.55, 0.15, 1.95, -0.6, 0.2, 1],
            [1, -0.15, 0.15, 0.35, 0, 0, 0, 0],
          ]);
          armRx = ax;
          armRz = az;
          elbR = eb;
          wristR = wr;
          torsoYaw = yaw;
          lean += ln;
          // Щит прижат к груди
          armLx = -0.35 - 0.3 * sh;
          elbL = 1.25 + 0.2 * sh;
          bodyY -= 0.05 * Math.max(0, ln) * 4;
        } else if (this.castS === 1) {
          armLx = -1.5;
          lean = 0.5 * e;
        } else if (this.castS === 3) {
          armLx = armRx = -2.8 * e;
          armLz = -0.5 * e;
          armRz = 0.5 * e;
          headTilt = -0.4 * e;
        }
      } else if (this.cls === 'mage') {
        if (this.castS === 0) {
          armRx = -1.6 * e - 0.2;
          lean = -0.1 * e;
        } else if (this.castS === 1) {
          armRx = armLx = -1.5 * e;
          lean = 0.15 * e;
        } else if (this.castS === 2) {
          armLz = -1.4 * e;
          armRz = 1.4 * e;
          bodyY += 0.25 * e;
        } else {
          armRx = armLx = -2.9 * e;
          headTilt = -0.5 * e;
        }
      } else if (this.cls === 'hunter') {
        if (this.castS === 0) {
          // Удар правым, затем левым клинком
          const k1 = Math.min(1, k * 2);
          const k2 = Math.max(0, k * 2 - 1);
          armRx = -2.3 + (1 - Math.pow(1 - k1, 3)) * 2.5;
          armRz = 0.6 - k1 * 0.9;
          armLx = k < 0.5 ? -1.2 : -2.3 + (1 - Math.pow(1 - k2, 3)) * 2.5;
          armLz = k < 0.5 ? -0.6 : -0.6 + k2 * 0.9;
          elbR = 1.4 * (1 - k1) + 0.15;
          elbL = k < 0.5 ? 1.3 : 1.4 * (1 - k2) + 0.15;
          torsoYaw = k < 0.5 ? 0.5 - k1 : -0.5 + k2;
        } else if (this.castS === 1) {
          armLx = armRx = 0.9;
          armLz = -0.4;
          armRz = 0.4;
          lean = 0.6 * e;
        } else if (this.castS === 2) {
          armRx = -1.4;
          armRz = 1.4 - ease * 2.2;
          torsoYaw = 0.8 - ease * 1.4;
        } else {
          armLz = -1.8 * e;
          armRz = 1.8 * e;
          armLx = armRx = -0.4 * e;
          headTilt = -0.5 * e;
          bodyY += 0.2 * e;
        }
      } else if (this.cls === 'werewolf') {
        if (this.castS === 0) {
          // Царапающий удар сбоку, поочерёдно лапами: лапа отведена в сторону на уровне
          // плеча, рывок наискось поперёк корпуса когтями вперёд, доводка и возврат
          const sd = this.clawSide;
          const [ax, az, eb, yaw, lunge, wr] = keyPose(k, [
            [0, -0.35, 0.42, 0.5, 0, 0, 0.45],
            [0.28, -0.3, 1.45, 1.1, 0.55, -0.2, 0],
            [0.42, -1.2, 0.9, 0.5, 0.1, 0.6, -0.1],
            [0.55, -1.45, 0.1, 0.25, -0.3, 1, -0.1],
            [0.7, -1.15, -0.55, 0.35, -0.6, 0.6, 0.2],
            [1, -0.35, 0.42, 0.5, 0, 0, 0.45],
          ]);
          // Вторая лапа плавно подтягивается к груди
          const g = Math.min(1, e * 1.6);
          const gx = -0.35 - 0.5 * g;
          const gz = 0.42 - 0.12 * g;
          const ge = 0.5 + 0.6 * g;
          if (sd > 0) {
            armRx = ax;
            armRz = az;
            elbR = eb;
            wristR = wr;
            armLx = gx;
            armLz = -gz;
            elbL = ge;
          } else {
            armLx = ax;
            armLz = -az;
            elbL = eb;
            wristL = wr;
            armRx = gx;
            armRz = gz;
            elbR = ge;
          }
          torsoYaw = sd * yaw;
          lean += 0.25 * Math.max(0, lunge);
          bodyY += 0.06 * Math.max(0, lunge);
          bodyRoll = -sd * 0.08 * lunge;
          headTilt = 0.1 * Math.max(0, lunge);
        } else if (this.castS === 1) {
          // Присед перед прыжком
          bodyY -= 0.2 * e;
          armLx = armRx = 0.8 * e;
          lean += 0.35 * e;
        } else if (this.castS === 2) {
          // Вой: голова запрокинута, лапы разведены
          headTilt = -0.9 * e;
          armLz = -1.3 * e;
          armRz = 1.3 * e;
          armLx = armRx = 0.4 * e;
          lean = -0.35 * e;
        } else {
          // Превращение: тело сотрясает, лапы вверх
          armLx = armRx = -2.6 * e;
          armLz = -0.6 * e;
          armRz = 0.6 * e;
          bodyRoll = Math.sin(k * 40) * 0.06 * e;
          headTilt = -0.6 * e;
        }
      } else if (this.cls === 'dwarf') {
        if (this.castS === 0) {
          // Отдача мушкетона
          armRx = -1.55 + e * 0.5;
          armLx = -1.45 + e * 0.5;
          armLz = 0.3;
          lean = -0.25 * e;
        } else if (this.castS === 1) {
          // Бросок бочки левой рукой из-за головы
          armLx = -2.9 + ease * 3.2;
          armLz = -0.3;
          torsoYaw = 0.5 - ease * 0.9;
        } else if (this.castS === 2) {
          // Ставит турель: присел, руки вперёд
          bodyY -= 0.18 * e;
          armLx = armRx = -1.2 * e;
          lean = 0.35 * e;
        } else {
          // Прыжок и удар прикладом о землю
          const up = k < 0.5 ? Math.sin(k * 2 * Math.PI * 0.5) : 1 - (k - 0.5) * 2;
          bodyY += 0.5 * Math.max(0, up);
          armLx = armRx = k < 0.5 ? -2.8 : -2.8 + (k - 0.5) * 2 * 3.2;
          lean = k < 0.5 ? -0.2 : 0.35 * e;
        }
      } else if (this.cls === 'summoner') {
        if (this.castS === 0) {
          armRx = -1.7 * e - 0.2;
          lean = -0.08 * e;
        } else if (this.castS === 1 || this.castS === 2) {
          armLx = armRx = -2.6 * e;
          armLz = -0.4 * e;
          armRz = 0.4 * e;
          headTilt = -0.35 * e;
          bodyY += 0.15 * e;
        } else {
          armRx = -1.5 * e;
          armLx = -0.8 * e;
          lean = 0.15 * e;
        }
      } else {
        if ((this.castS === 0 || this.castS === 1) && this.weaponTpl === 'crossbow') {
          // Арбалет вскинут к плечу: ложа ровно, правая рука поддерживает цевьё, отдача в конце
          const kick = k > 0.45 ? Math.sin(((k - 0.45) / 0.55) * Math.PI) : 0;
          armLx = -0.95 + kick * 0.15;
          elbL = 0.7 - kick * 0.1;
          armRx = -1.25;
          armRz = -0.3;
          elbR = 0.35;
          torsoYaw = -0.25;
          headTilt = 0.12;
          lean -= kick * 0.06;
        } else if (this.castS === 0 || this.castS === 1) {
          // Лучная рука вытянута к цели, лук стоит вертикально; правая рука на уровне
          // плеча локтем назад натягивает тетиву к щеке, затем отпускает
          const draw = k < 0.7 ? k / 0.7 : 1 - (k - 0.7) / 0.3;
          armLx = -1.5;
          armLz = -0.05;
          elbL = 0.05;
          // Плечо отведено в сторону на уровне плеча, предплечье горизонтально к щеке
          armRx = 0.05 + draw * 0.45;
          armRz = 1.3;
          elbR = 2.0 + draw * 0.45;
          torsoYaw = -0.45;
          headTilt = 0.05;
        } else if (this.castS === 3) {
          armLx = -2.4;
          armRx = -2.2;
          headTilt = -0.4;
        }
      }
    }
    if (st.whirl) {
      this.whirlA += dt * 18;
      armLz = -1.4;
      armRz = 1.4;
      armRx = -0.2;
    } else this.whirlA = 0;
    if (st.dash) lean = this.cls === 'warrior' ? 0.55 : this.cls === 'hunter' ? 0.7 : 0;
    if (this.cls === 'hunter' && st.dash) {
      armLx = armRx = 1.0;
      armLz = -0.5;
      armRz = 0.5;
    }
    if (this.cls === 'werewolf' && st.dash) {
      // Прыжок по дуге, лапы вперёд
      const pk = Math.min(1, this.castT / 0.4);
      bodyY = Math.sin(pk * Math.PI) * 1.3;
      armLx = armRx = -2.2;
      lean = 0.5 - pk * 0.6;
    }
    if (this.cls === 'archer' && st.dash) {
      // Кувырок
      bodyRoll = (this.castT / 0.3) * Math.PI * 2;
      bodyY = 0.2;
    }

    // Ликование (покупка в таверне)
    if (this.cheerT < 0.9) {
      const e = Math.sin((this.cheerT / 0.9) * Math.PI);
      bodyY += Math.abs(Math.sin(this.cheerT * 14)) * 0.25 * e;
      armLx = armRx = -2.8 * e;
    }

    // Ноги: шаг с коленями и стопами; присед — сгибом ног, а не опусканием тела
    const crouch = Math.max(0, -bodyY) + (this.cls === 'werewolf' ? 0.05 + this.beastK * 0.05 : 0);
    if (bodyY < 0) bodyY = 0;
    const B = this.B;
    for (const [pose, ph] of [
      [this.poseL, this.walkPhase],
      [this.poseR, this.walkPhase + Math.PI],
    ] as const) {
      gait(ph, mvK, runK, pose);
      pose.thigh *= legAmp;
      if (mvK < 0.05) pose.thigh += Math.sin(t * 0.8 + (pose === this.poseL ? 0 : Math.PI)) * 0.025;
      if (crouch > 0) {
        pose.thigh -= crouch * 1.7;
        pose.knee += crouch * 3.3;
        pose.ankle = -(pose.thigh + pose.knee);
      }
    }
    this.legL.rotation.set(this.poseL.thigh, 0, -0.03);
    this.legR.rotation.set(this.poseR.thigh, 0, 0.03);
    this.kneeL.rotation.x = this.poseL.knee;
    this.kneeR.rotation.x = this.poseR.knee;
    this.ankleL.rotation.x = this.poseL.ankle;
    this.ankleR.rotation.x = this.poseR.ankle;
    // Стопы на земле: тело опускается ровно настолько, насколько согнута опорная нога
    const drop = B.thigh + B.shin - Math.max(legHeight(this.poseL.thigh, this.poseL.knee, B.thigh, B.shin), legHeight(this.poseR.thigh, this.poseR.knee, B.thigh, B.shin));

    // Руки: плечо и локоть; по умолчанию локоть расслабленно согнут, на бегу — сильнее
    const relaxed = (ax: number) => 0.2 + Math.max(0, Math.min(1.6, -ax)) * 0.22 + runK * mvK * 0.95;
    if (Number.isNaN(elbL)) elbL = relaxed(armLx);
    if (Number.isNaN(elbR)) elbR = relaxed(armRx);
    if (st.whirl) elbL = elbR = 0.15;
    if (this.cheerT < 0.9) elbL = elbR = 0.3;
    this.armL.rotation.set(armLx, 0, armLz);
    this.armR.rotation.set(armRx, 0, armRz);
    this.elbowL.rotation.x = -elbL;
    this.elbowR.rotation.x = -elbR;
    // Посох, лук, мушкетон остаются ровными, когда сгибается локоть
    this.handL.rotation.x = (keepL ? elbL : 0) + wristL;
    // Лук стоит вертикально, а арбалет лежит ровно при любом взмахе плеча; на «Дожде стрел» — вверх
    if (this.cls === 'archer') this.handL.rotation.x = elbL - armLx - (k < 1 && this.castS === 3 ? 1.0 : 0);
    this.handR.rotation.x = (keepR ? elbR : 0) + wristR;

    // Таз и плечи вращаются навстречу друг другу, таз покачивается
    const ps = Math.sin(this.walkPhase);
    this.hips.rotation.set(0, -ps * 0.14 * mvK, Math.cos(this.walkPhase) * 0.035 * mvK);
    this.torsoG.rotation.set(0, torsoYaw + ps * 0.12 * mvK, -Math.cos(this.walkPhase) * 0.02 * mvK);
    // Голова держит горизонт, слегка гасит наклон корпуса
    this.head.rotation.set(headTilt - lean * 0.45 + Math.sin(t * 1.3) * 0.02, -ps * 0.06 * mvK, 0);
    this.body.rotation.set(lean + bodyRoll, this.whirlA, 0);
    this.torsoG.scale.set(1, breathe, 1);

    // Гибель: отшатнулся, колени подогнулись, рухнул навзничь или ничком, подскочил от удара, руки раскинуты.
    // Воскрешение — плавный переход из позы лежащего в обычную (deadT убывает)
    let deadY = 0;
    if (this.deadT > 0) {
      const d = this.dieT;
      const dir = this.dieDir;
      const w = this.deadT;
      const ss = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
      const mix = (a: number, b: number) => a + (b - a) * w;
      const recoil = d < 0.14 ? ss(d / 0.14) : 1 - ss((d - 0.14) / 0.3);
      const buckle = ss((d - 0.08) / 0.42);
      const fall = Math.min(1, Math.pow(Math.max(0, d - 0.3) / 0.44, 2));
      const lk = Math.min(1, Math.max(0, (d - 0.74) / 0.22));
      const land = d > 0.74 ? Math.sin(lk * Math.PI) * (1 - lk) : 0;
      const lie = ss((d - 0.74) / 0.4);
      if (fall >= 1 && !this.dieHit && st.dead) {
        this.dieHit = true;
        this.impact = 1;
      }
      const thL = -buckle * 0.85 * (1 - lie * 0.65) - lie * 0.1;
      const thR = -buckle * 0.55 * (1 - lie * 0.65) + lie * 0.2;
      const knL = buckle * 1.6 * (1 - lie * 0.6);
      const knR = buckle * 1.2 * (1 - lie * 0.5);
      this.legL.rotation.set(mix(this.legL.rotation.x, thL), 0, mix(this.legL.rotation.z, -lie * 0.12));
      this.legR.rotation.set(mix(this.legR.rotation.x, thR), 0, mix(this.legR.rotation.z, lie * 0.18));
      this.kneeL.rotation.x = mix(this.kneeL.rotation.x, knL);
      this.kneeR.rotation.x = mix(this.kneeR.rotation.x, knR);
      this.ankleL.rotation.x = mix(this.ankleL.rotation.x, -(thL + knL) * (1 - fall) + lie * 0.5);
      this.ankleR.rotation.x = mix(this.ankleR.rotation.x, -(thR + knR) * (1 - fall) + lie * 0.5);
      // Корпус и голова: откидываются при ударе, на земле голова повёрнута набок
      this.torsoG.rotation.set(mix(this.torsoG.rotation.x, -recoil * 0.4 + dir * buckle * 0.3 * (1 - fall)), mix(this.torsoG.rotation.y, recoil * this.dieSide), mix(this.torsoG.rotation.z, 0));
      this.hips.rotation.set(0, mix(this.hips.rotation.y, 0), mix(this.hips.rotation.z, 0));
      this.head.rotation.set(mix(this.head.rotation.x, -recoil * 0.55 + lie * dir * 0.3), mix(this.head.rotation.y, lie * (this.dieSide >= 0 ? 1.1 : -1.1)), 0);
      // Руки взлетают и раскидываются по земле
      const back = dir < 0;
      // Лежащий: руки вдоль земли, раскинуты в стороны (не торчат вверх)
      this.armL.rotation.set(mix(this.armL.rotation.x, (-0.4 - recoil * 1.2) * (1 - lie) + lie * (back ? 0.2 : -0.2)), 0, mix(this.armL.rotation.z, -recoil * 0.4 * (1 - lie) - lie * 1.15));
      this.armR.rotation.set(mix(this.armR.rotation.x, (-0.5 - recoil * 0.9) * (1 - lie) + lie * (back ? 0.15 : -0.15)), 0, mix(this.armR.rotation.z, recoil * 0.4 * (1 - lie) + lie * 1.0));
      this.elbowL.rotation.x = mix(this.elbowL.rotation.x, -0.7 * (1 - lie) - 0.25);
      this.elbowR.rotation.x = mix(this.elbowR.rotation.x, -0.5 * (1 - lie) - 0.35);
      this.body.rotation.set(mix(this.body.rotation.x, dir * ((Math.PI / 2) * fall - land * 0.14)), mix(this.body.rotation.y, this.body.rotation.y), mix(this.body.rotation.z, this.dieSide * fall));
      const legDrop = B.thigh + B.shin - Math.max(legHeight(thL, knL, B.thigh, B.shin), legHeight(thR, knR, B.thigh, B.shin));
      deadY = -legDrop * (1 - fall) + 0.28 * fall;
    }

    // Отскок при ударе
    if (this.popT > 0) {
      this.popT -= dt;
      const p = Math.max(0, this.popT / 0.18);
      this.body.scale.set(1 + p * 0.12, 1 - p * 0.12, 1 + p * 0.12);
    } else this.body.scale.setScalar(1);
    // Пропорции класса и рост в звериной форме
    const beastOn = !!st.beast && !st.dead;
    this.beastK += ((beastOn ? 1 : 0) - this.beastK) * Math.min(1, dt * 5);
    const grow = 1 + this.beastK * 0.3;
    this.body.scale.multiply(this.bodyScale).multiplyScalar(grow);
    const liveY = bodyY - drop * this.body.scale.y;
    this.body.position.y = this.deadT > 0 ? liveY + (deadY * this.body.scale.y - liveY) * this.deadT : liveY;
    this.beastG.visible = this.beastTorso.visible = this.beastHead.visible = this.beastK > 0.05;
    if (this.beastG.visible) this.beastRing?.scale.setScalar(1 + Math.sin(t * 8) * 0.1);
    if (this.tail) {
      this.tail.rotation.y = Math.sin(t * (sp > 0.1 ? 10 : 4)) * 0.35;
      this.tail.rotation.x = -0.2 + Math.sin(t * 2) * 0.08;
    }

    this.stunStars.visible = st.stun && !st.dead;
    if (this.stunStars.visible) this.stunStars.rotation.y += dt * 5;
    this.ice.visible = st.frozen && !st.dead;
    this.buffRing.visible = st.buff && !st.dead;
    if (this.buffRing.visible) this.buffRing.scale.setScalar(1 + Math.sin(t * 6) * 0.08);
    this.shieldBubble.visible = st.invuln && !st.dead;
    if (this.aura.visible) {
      this.aura.rotation.y += dt;
      this.aura.scale.setScalar(1 + Math.sin(t * 3) * 0.06);
    }
    for (const g of this.glowParts) g.scale.setScalar(1 + Math.sin(t * 4 + g.id) * 0.15);
    // Демоническая форма охотника
    const demon = !!st.demon && !st.dead;
    this.demonG.visible = this.demonTorso.visible = this.demonHead.visible = demon;
    if (this.foldWings) this.foldWings.scale.setScalar(demon ? 0.001 : 1);
    if (demon) {
      const flap = Math.sin(t * 7) * 0.35;
      if (this.wings[0]) this.wings[0].rotation.y = 0.4 + flap;
      if (this.wings[1]) this.wings[1].rotation.y = -0.4 - flap;
      this.demonG.children[0]?.scale.setScalar(1 + Math.sin(t * 9) * 0.08);
    }
    if (this.spiritOrbs) {
      this.spiritOrbs.visible = !st.dead;
      this.spiritOrbs.rotation.y += dt * 1.6;
      this.spiritOrbs.children.forEach((o, i) => (o.position.y = Math.sin(t * 2.5 + i * 2.1) * 0.15));
    }
    for (const sp of this.spinParts) {
      if (sp.userData.spinAxis === 'z') sp.rotation.z += dt * 2.5;
      else sp.rotation.y += dt * 1.8;
    }
    // Лучник натягивает тетиву до выстрела, затем отпускает
    const kk = this.castT / this.castDur;
    this.updateBowDraw(!!this.bowDraw && kk < 0.7 && (this.castS === 0 || this.castS === 1) && !st.dead);
  }

  /** Позиция наконечника оружия/руки в мировых координатах — для эффектов. */
  handWorld(target: THREE.Vector3): THREE.Vector3 {
    return (this.cls === 'archer' ? this.handL : this.handR).getWorldPosition(target);
  }

  /** Кончик оружия в мировых координатах (для искр). */
  weaponTip(target: THREE.Vector3): THREE.Vector3 | null {
    const tip = this.weapon.userData.tip as THREE.Object3D | undefined;
    return tip ? tip.getWorldPosition(target) : null;
  }

  /** Вторая рука — для эффектов парного оружия. */
  offHandWorld(target: THREE.Vector3): THREE.Vector3 {
    return this.handL.getWorldPosition(target);
  }

  dispose() {
    releaseBaked(this.root);
    this.root.removeFromParent();
  }
}

/**
 * Поза из ключевых кадров: frames — [доля удара, ...значения], между кадрами
 * сглаженная интерполяция. Удары выглядят живыми: замах, резкий рывок, доводка.
 */
function keyPose(k: number, frames: number[][]): number[] {
  let i = 0;
  while (i < frames.length - 2 && k > frames[i + 1][0]) i++;
  const a = frames[i];
  const b = frames[i + 1];
  const t = Math.min(1, Math.max(0, (k - a[0]) / (b[0] - a[0] || 1)));
  const st = t * t * (3 - 2 * t);
  return a.map((v, j) => v + (b[j] - v) * st).slice(1);
}

export const HERO_COLORS: Record<HeroClass, number> = { warrior: 0xe0533d, mage: 0x8a5cff, archer: 0x3dbb5a, hunter: 0x2fd07a, summoner: 0x2ab8c8, werewolf: 0xc27a3a, dwarf: 0xd08a2a };
export { DARK };
