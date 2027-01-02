import * as THREE from 'three';
import type { Equip, HeroClass, Item, PathId, Rarity } from '@game/shared';
import { Veil, type GloomKind } from './gloom';
import { G, RARITY_HEX, blobShadow, glow, part, toon, haloGlow } from './toon';
import { braidTex, chainTex, grainTex, ringTex, clothTex, furTex, hairTex, leatherTex, metalTex, plumeTex, scaleTex, texturize, woodTex } from './textures';
import { bake, releaseBaked, begin, discard, skins, unbake, type Soft } from './bake';
import { CompanionModel } from './companions';
import { footShape, pawShape, PAW_TOES, gait, gripShape, handShape, palmStub, legHeight, limb, torsoBackZ, torsoFrontZ, torsoShape, type LegPose } from './anatomy';
import { cape, fine, finest, foldedSkirt, leafMantle, mantleAt, rivetRing, skirtAt, skirtBand, skirtR, skirtWave, stitchRing, type Waist } from './details';
import { buckle, buildClassArmor, gearPal, seat, strapLoop } from './classArmor';
import { buildShield, buildWarShield } from './shields';
import { bead, flask, pouch, powderHorn, scroll, rope, sheathKnife, strapEnd, tassel, tome, wrapStrip } from './attire';
import type { V3 } from './bodywork';
import { DUMMY, add, buildAmulet, buildRing, RANK, torsoCross, torsoPatch, type Built, type Rig } from './equipment';
import { buildBoots } from './footwear';
import { armhole, bodyOf, ringLine, sheet, type Body } from './bodywork';
import { buildHair, buildHelmet, hunterHair } from './headwear';
import { featherCrest, foldedWing, openWing } from './ravenwing';
import { buildWeapon, makeBowDraw, poseBowDraw, type BowDraw } from './weapons';
import { block, lathe, plate, tube } from './forge';
import { CROSS_FIST, EDGE_TURN, EDGED, WORN_EDGE, edgeRoll } from './edge';
import { CHAKRAM_M, CROSSBOWS, HOLD_UP, STAFFS, STRIKES, WORN, type Frames, type PoseK, type Variant } from './strikes';
import { PATH_CAST, RITE, riteFrames, riteLift } from './pathPoses';
import { PathLook } from './pathLook';
import { buildTrader, traderHat } from './trader';
import { buildUmbra, umbraHood } from './umbra';
import type { Particles } from './particles';
import { BladeTrail } from './trail';
import { skinTex } from './skin';
import { SHAPE, flow } from './flow';
import { flatGeo } from './fxkit';
import { iceBlock } from './ice';
import { REST_ARM, REST_LEG, shoulderCloth, wolfBody } from './physique';
import { horn } from './sculpt';
import { alchTorso, alchemistHead, buildAlchemist } from './alchemist';
import { FACE, browPiece, buildEye, curve, earGeo, faceRibbon, faceZ, headGeo, hoodGeo, hoodLine, hoodRim, wolfHeadGeo, type HoodSpec, type EyeRig } from './face';
import { hairGeo, hairStyle } from './hair';
import { hairDepth, hairMat } from './hairmat';
import { HEADS, slimMorphs } from './realhead';
import { beardGeo, pauldronLame, crumpled, ostrich, vampBand, vampPoint, raggedSkirt, clipTris, shellDome, bootGeo, bootShaft, browGeo, clothLimb, featherGeo, furRing, lockBundle, plait, muzzleGeo, surfRibbon, uvTile, type LockSpec } from './garments';

/**
 * Анатомия класса: длины бедра/голени/плеча/предплечья, размер головы (доля от
 * базовой), общий масштаб, коренастость торса и толщина конечностей.
 */
const BUILD: Record<HeroClass, { thigh: number; shin: number; upper: number; fore: number; head: number; k: number; stout: number; limb: number }> = {
  warrior: { thigh: 0.42, shin: 0.4, upper: 0.3, fore: 0.27, head: 0.56, k: 0.92, stout: 0.3, limb: 1.14 },
  mage: { thigh: 0.42, shin: 0.4, upper: 0.3, fore: 0.27, head: 0.57, k: 0.92, stout: 0, limb: 0.92 },
  archer: { thigh: 0.43, shin: 0.41, upper: 0.3, fore: 0.28, head: 0.57, k: 0.92, stout: 0, limb: 0.95 },
  hunter: { thigh: 0.43, shin: 0.41, upper: 0.3, fore: 0.28, head: 0.555, k: 0.92, stout: 0.05, limb: 1.02 },
  summoner: { thigh: 0.42, shin: 0.4, upper: 0.3, fore: 0.27, head: 0.57, k: 0.92, stout: 0, limb: 0.93 },
  werewolf: { thigh: 0.44, shin: 0.44, upper: 0.33, fore: 0.32, head: 0.65, k: 0.94, stout: 0.5, limb: 1.25 },
  dwarf: { thigh: 0.3, shin: 0.27, upper: 0.25, fore: 0.22, head: 0.63, k: 0.95, stout: 0.8, limb: 1.3 },
  // Купец: большой живот «грушей», узкие плечи, короткие тонкие ноги и крупная голова
  trader: { thigh: 0.345, shin: 0.325, upper: 0.28, fore: 0.255, head: 0.64, k: 0.95, stout: 2, limb: 1.0 },
  // Тень: ребёнок — ниже гнома и тонкий, голова крупнее, чем у взрослых
  umbra: { thigh: 0.37, shin: 0.355, upper: 0.275, fore: 0.25, head: 0.58, k: 0.7, stout: 0, limb: 0.9 },
  alchemist: { thigh: 0.425, shin: 0.405, upper: 0.29, fore: 0.26, head: 0.565, k: 0.9, stout: 0, limb: 0.88 },
};
/** Телосложение: воин широк в плечах, лучник тонок и лёгок, охотник высок и поджар, оборотень громаден. */
const FRAME: Record<HeroClass, THREE.Vector3> = {
  warrior: new THREE.Vector3(1.1, 1.01, 1.08),
  mage: new THREE.Vector3(0.96, 1.05, 0.98),
  archer: new THREE.Vector3(0.92, 1, 0.93),
  hunter: new THREE.Vector3(0.99, 1.07, 0.98),
  summoner: new THREE.Vector3(1.02, 0.95, 1.04),
  werewolf: new THREE.Vector3(1.13, 1.05, 1.12),
  dwarf: new THREE.Vector3(1, 1, 1),
  trader: new THREE.Vector3(1.05, 1.01, 1.05),
  umbra: new THREE.Vector3(0.94, 1, 0.96),
  alchemist: new THREE.Vector3(0.95, 1, 0.96),
};
/** Осанка: наклон корпуса в покое и на ходу (призыватель сутулится, гном выпячивает живот). */
const POSTURE: Record<HeroClass, number> = { warrior: -0.02, mage: 0.045, archer: -0.02, hunter: 0.06, summoner: 0.12, werewolf: 0, dwarf: -0.05, trader: -0.055, umbra: 0.1, alchemist: 0.0 };
/** Поправка темпа шага: подобрана замером, чтобы опорная ступня не ехала по земле. */
const STEP_K: Record<HeroClass, number> = { warrior: 1.34, mage: 1.52, archer: 1.52, hunter: 1.52, summoner: 1.36, werewolf: 1.4, dwarf: 1.08, trader: 1.24, umbra: 1.5, alchemist: 1.52 };
/** Где крепятся руки и ноги, если не как у всех: у купца плечи узкие, а руки лежат на боках живота. */
const ARM_X: Partial<Record<HeroClass, number>> = { trader: 0.262, alchemist: 0.318 };
const LEG_X: Partial<Record<HeroClass, number>> = { trader: 0.15 };
/** Насколько руки отведены от тела во всех позах. */
const ARM_OUT: Partial<Record<HeroClass, number>> = { trader: 0.33 };
const AURA_GEO = new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2);
const BUFF_GEO = new THREE.RingGeometry(0.6, 0.8, 32).rotateX(-Math.PI / 2);
/** Кольцо живого пламени на земле под превращённым героем. */
const groundFire = (pal: 'fire' | 'raven') => flow(flatGeo, { shape: SHAPE.ring, pal, rep: [5, 0.7], flow: [0.12, -0.35], chan: [0.45, 0.55, 0, 0], soft: 0.32, add: 0.55, a: 0.62, b: 0.95, erode: 0.22, heat: 0.7, warp: 0.3, op: 0.85 });
/** Тяжёлое оружие доходит до цели в самом конце дуги. */
const HEAVY = ['hammer', 'flail', 'axe', 'boneclubs', 'gauntlets', 'purse', 'steelyard', 'stamp', 'abacus'];
/** Высота лодыжки над землёй (стопа с подошвой). */
const ANKLE_H = 0.11;
const DARK = 0x24160f;

export interface HeroAnimInput {
  speed: number;
  /** Настоящая скорость (м/с) и куда идёт относительно взгляда (0 — вперёд, + влево). Без них — по смещению корня. */
  v?: number;
  dir?: number;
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
const LEG_COL: Record<HeroClass, number> = { warrior: 0x6a7078, mage: 0x4a3566, archer: 0x4a3020, hunter: 0x464b58, summoner: 0x34303a, werewolf: 0x9a9ea2, dwarf: 0x2e3448, trader: 0x2f4468, umbra: 0x5f5450, alchemist: 0x4a4238 };
const TORSO_COL: Record<HeroClass, number> = { warrior: 0xebe2cc, mage: 0x7a4fb8, archer: 0x5a8a3e, hunter: 0x5b6070, summoner: 0x3e3a44, werewolf: 0x9a9ea2, dwarf: 0xb0b4b8, trader: 0xf1e3c4, umbra: 0xcfc5b4, alchemist: 0xe7dcc4 };
const SLEEVE_COL: Record<HeroClass, number> = { warrior: 0xa7b1bb, mage: 0x7a4fb8, archer: 0x5a8a3e, hunter: 0x6a7080, summoner: 0x3e3a44, werewolf: 0x9a9ea2, dwarf: 0xd4702e, trader: 0xa8304c, umbra: 0x44425a, alchemist: 0xe7dcc4 };
/** Сапоги без вещи из лавки, пояс и его пряжка. */
const BOOT_COL: Record<HeroClass, number> = { warrior: 0x6a4428, mage: 0x5a3a26, archer: 0x6a4024, hunter: 0x34363f, summoner: 0x4a3a30, werewolf: 0x9a9ea2, dwarf: 0x5a3a28, trader: 0xb0702c, umbra: 0x5a4330, alchemist: 0x4a2e1c };
const BELT_COL: Record<HeroClass, number> = { warrior: 0x5a3a22, mage: 0x8a5e34, archer: 0x5a321c, hunter: 0x2e4076, summoner: 0xc8b48a, werewolf: 0xa83228, dwarf: 0x6a2a20, trader: 0xe0a83a, umbra: 0x5f4028, alchemist: 0x5a3822 };
const BUCKLE_COL: Record<HeroClass, number> = { warrior: 0xc9d0d6, mage: 0xe0b84a, archer: 0xaab0b6, hunter: 0x8a909a, summoner: 0xc8b48a, werewolf: 0xa8844a, dwarf: 0xa8aeb4, trader: 0xe2b54a, umbra: 0xb9a06a, alchemist: 0xd6a848 };
/** Торс-металл у класса без доспеха из лавки (кираса гнома), рукава-металл (сталь рыцаря). */
const METAL_TORSO: Partial<Record<HeroClass, boolean>> = { dwarf: true };
const METAL_SLEEVE: Partial<Record<HeroClass, boolean>> = { warrior: true };
const DEFAULT_WEAPON: Record<HeroClass, string> = { warrior: 'sword', mage: 'staff', archer: 'bow', hunter: 'glaives', summoner: 'totemstaff', werewolf: 'claws', dwarf: 'blunderbuss', trader: 'purse', umbra: 'dirks', alchemist: 'retort' };
const HAND_COL: Partial<Record<HeroClass, number>> = { warrior: 0x7d8894, archer: 0x6a3e22, hunter: 0x3a3d48, werewolf: 0x8a8e92, alchemist: 0x6a4024 };
const HAND_SIZE: Partial<Record<HeroClass, number>> = { werewolf: 1.3, dwarf: 1.15, trader: 1.14, umbra: 0.98, alchemist: 0.96 };
/**
 * Где и как кулак держит оружие: r — толщина рукояти, ax — вдоль какой оси она идёт, at — точка хвата в осях оружия
 * (без at — там, где древко проходит через кисть).
 */
const GRIPS: Record<string, { r: number; ax?: 'x' | 'y' | 'z'; at?: [number, number, number] }> = {
  sword: { r: 0.042 }, axe: { r: 0.05 }, hammer: { r: 0.052 }, spear: { r: 0.045 }, flail: { r: 0.048 },
  staff: { r: 0.05 }, wand: { r: 0.037 }, orb: { r: 0.044 }, spellblade: { r: 0.035 }, astrolabe: { r: 0.039 },
  totemstaff: { r: 0.054 }, bell: { r: 0.04 }, lantern: { r: 0.049 }, drum: { r: 0.025, at: [0, 0.0, -0.035] }, drumstick: { r: 0.027 },
  bow: { r: 0.047, ax: 'z', at: [0, 0.12, 0] }, recurve: { r: 0.047, ax: 'z', at: [0, 0.12, 0] }, harpbow: { r: 0.047, ax: 'z', at: [0, 0.13, 0] },
  crossbow: { r: 0.044, ax: 'z', at: [0, 0, -0.03] }, repeater: { r: 0.05, ax: 'z', at: [0, 0, -0.03] },
  glaives: { r: 0.037 }, daggers: { r: 0.035 }, warblades: { r: 0.039 }, chakrams: { r: 0.037, ax: 'x', at: [0, 0.02, 0] }, katars: { r: 0.027, ax: 'x', at: [0, 0.02, 0] },
  sickles: { r: 0.034 }, boneclubs: { r: 0.044 },
  blunderbuss: { r: 0.05, at: [0, -0.1, -0.05] }, handcannon: { r: 0.05, at: [0, -0.1, -0.05] }, runerifle: { r: 0.05, at: [0, -0.1, -0.05] },
  dirks: { r: 0.033 }, kukris: { r: 0.035 }, parriers: { r: 0.033 }, knitpins: { r: 0.03 }, shards: { r: 0.035 },
  gourd: { r: 0.05 }, retort: { r: 0.036 }, ewer: { r: 0.017 }, mortar: { r: 0.034 }, atomizer: { r: 0.036 }, pestle: { r: 0.022 },
  purse: { r: 0.041 }, steelyard: { r: 0.04 }, cane: { r: 0.04 }, abacus: { r: 0.041 }, stamp: { r: 0.043 },
  multigun: { r: 0.055, at: [0, -0.1, -0.05] }, harpoon: { r: 0.055, at: [0, -0.1, -0.05] },
};
/** Где левая рука гнома держит цевьё (вдоль ствола, в осях оружия). */
const FORE_END: Record<string, number> = { blunderbuss: 0.36, handcannon: 0.27, runerifle: 0.4, multigun: 0.2, harpoon: 0.27 };
/** Насколько крупнее рисуется оружие в руках — чтобы его было видно сверху. */
/** На сколько рука купца поднимается по трости к набалдашнику, когда он просто гуляет. */
const CANE_GRIP = 0.5;
const WEAPON_SCALE: Record<HeroClass, number> = { warrior: 1.3, mage: 1.15, archer: 1.2, hunter: 1.25, summoner: 1.15, werewolf: 1.35, dwarf: 1.4, trader: 1.3, umbra: 1.3, alchemist: 1.25 };
const _ikA = new THREE.Vector3();
const _ikB = new THREE.Vector3();
const _ikC = new THREE.Vector3();
const _ikD = new THREE.Vector3();
const _ikE = new THREE.Vector3();
const _ikF = new THREE.Vector3();
const _ikQ = new THREE.Quaternion();
const _ikQ2 = new THREE.Quaternion();
const _ikP = new THREE.Vector3();
const _ikX = new THREE.Vector3();
/** Куда отставлены локти купца: живот не пускает их вперёд. */
const POLE_L = new THREE.Vector3(-1, 0.1, -0.5);
const POLE_R = new THREE.Vector3(1, 0.05, -0.6);
const _ikM = new THREE.Matrix4();
/** Шерсть оборотня: тело и хвост той же масти, что и голова (realhead.ts). */
let FUR = 0x9a9ea2;
let FUR_DARK = 0x4e535b;
let FUR_LIGHT = 0xdad5ca;
let FUR_SOFT = 0x8a8e92;
let FUR_BACK = 0x666b73;
function paintFur(coat?: readonly string[]) {
  if (!coat) return;
  const [d, m, l] = coat.map((h) => new THREE.Color(h));
  const hex = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k).getHex();
  [FUR_DARK, FUR, FUR_LIGHT] = [hex(d, 1.7), hex(m, 1.75), hex(l, 1.15)];
  FUR_SOFT = hex(m.clone().lerp(d, 0.25), 1.7);
  FUR_BACK = hex(m.clone().lerp(d, 0.6), 1.7);
}
const BEARD = 0xd9a64a;
const RAVEN = 0x5a92ff;
/** Перо — знак Вороньего клинка: на груди три таких веером над синим камнем. */
const QUILL_MARK: [number, number][] = [[0, -0.012], [0.012, 0.012], [0.019, 0.045], [0.012, 0.052], [0.014, 0.068], [0, 0.098], [-0.014, 0.075], [-0.019, 0.045], [-0.011, 0.012]];
const SPIRIT = 0xc08cff;

/** Горжет с вырезом спереди: рот и подбородок настоящего лица не закрыты. */
const openGorget = (g: THREE.BufferGeometry) =>
  visorCache.get(g) ??
  (() => {
    const o = g.clone();
    const p = o.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = THREE.MathUtils.smoothstep(z / Math.hypot(x, z), 0.35, 0.95) * THREE.MathUtils.clamp((y + 0.4) / 0.11, 0, 1);
      p.setXYZ(i, x * (1 + k * 0.09), y - k * 0.12, z * (1 + k * 0.09));
    }
    o.computeVertexNormals();
    visorCache.set(g, o);
    return o;
  })();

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

const HELM_COLORS: Record<string, Record<Rarity, number>> = {
  helm: { common: 0x9aa6b2, rare: 0x5b8fd0, epic: 0x8a5ac7, legendary: 0xf0c04a, relic: 0x6a1c22 },
  hood: { common: 0x7a6a55, rare: 0x2f6aa8, epic: 0x4a2f78, legendary: 0xc9343a, relic: 0x5a0f14 },
};
/** Модель героя: реалистичные пропорции, процедурная анимация, видимая экипировка. */
const _sq = new THREE.Quaternion();
const _sv = new THREE.Vector3();

const auraMats = new Map<number, THREE.MeshBasicMaterial>();
/** Мягкое кольцо-свечение под героем в цвет редкости снаряжения. */
function auraMat(hex: number) {
  let m = auraMats.get(hex);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: hex, map: ringTex(), transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    m.userData.noAO = true;
    auraMats.set(hex, m);
  }
  return m;
}

/** Мерка ткани у ног: опора (высота и вынос), длина, отступ от опоры и расхождение книзу. */
interface Fit {
  y: number;
  z: number;
  len: number;
  w0: number;
  k: number;
}
/** Точки ноги, что касаются ткани: доля бедра, доля голени, толщина (часто — край подола ложится между ними). */
const LEG_AT: readonly (readonly [number, number, number])[] = [
  [0.7, 0, 0.1], [0.85, 0, 0.1], [1, 0, 0.105], [1, 0.12, 0.105], [1, 0.24, 0.105], [1, 0.36, 0.11], [1, 0.48, 0.115], [1, 0.6, 0.12], [1, 0.72, 0.125],
  [1, 0.84, 0.14], [1, 0.95, 0.17], [1, 1.05, 0.19], [1, 1.16, 0.15],
];

export class HeroModel {
  readonly cls: HeroClass;
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  private hips = new THREE.Group();
  private torsoG = new THREE.Group();
  private torso!: THREE.Mesh;
  private head = new THREE.Group();
  private eyes: EyeRig[] = [];
  /** Настоящая голова (realhead.ts): одна отрисовка с мимикой; earFlag — видны ли уши. */
  private face: THREE.Mesh | null = null;
  private earFlag: THREE.Object3D | null = null;
  /** Волосы, борода и усы настоящей головы (hair.ts) и их качание: грива и борода — каждая на своей пружине. */
  private hair: THREE.Mesh | null = null;
  private hairSway: [THREE.Object3D, THREE.Object3D] | null = null;
  /** Забрало рыцаря: опущено в бою, поднято в покое. */
  private visor: THREE.Group | null = null;
  private visorK = 0;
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
  /** Колчан лучника: место и ремень зависят от толщины доспеха. */
  private quiver: THREE.Group | null = null;
  private bootParts: THREE.Mesh[] = [];
  /** Своё на голенях и базовый пояс — прячутся под вещами из лавки. */
  private baseBoot: THREE.Object3D[] = [];
  private beltParts: THREE.Object3D[] = [];
  /** Живот купца — мягкая кость: смещение и надутость на пружинах; сколько левая ладонь лежит на нём. */
  private belly: THREE.Group | null = null;
  private bellyQ = { y: 0, v: 0, p: 0, pv: 0, fall: 0 };
  private bellyHand = 0;
  private bellyPad = 0.02;
  private bellyQ2 = new THREE.Quaternion();
  /** Когти на лапах оборотня: прячутся под сапогами из лавки. */
  private pawParts: THREE.Object3D[] = [];
  /** Брови, уши, макушка: прячутся под шлемом и капюшоном (иначе прорастают сквозь них). */
  private brows: THREE.Mesh[] = [];
  /** Кости бровей и их выражение: гнев (удар, умение, бег), испуг (попадание, гибель), удивление (в покое). */
  private browBones: { g: THREE.Group; s: number; y: number }[] = [];
  private browAnger = 0;
  private browWorry = 0;
  private browRaise = 0;
  private browRaiseT = 4 + Math.random() * 5;
  private ears: THREE.Object3D[] = [];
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
  /** Спутник из лавки (питомец, дух или аура) — отдельная модель рядом с героем. */
  private companion: CompanionModel | null = null;
  /** Оборотень: хвост и облик зверя (грива, горящие глаза). */
  private tail: THREE.Group | null = null;
  private beastG = new THREE.Group();
  private beastTorso = new THREE.Group();
  private beastHead = new THREE.Group();
  private demonTorso = new THREE.Group();
  /** Сложенные крылья охотника за спиной: в облике ворона сжимаются (их место занимают раскрытые). */
  private foldWings: THREE.Group | null = null;
  private foldW: THREE.Group[] = [];
  private demonHead = new THREE.Group();
  private beastK = 0;
  /**
   * Вторичное движение: плащи, подолы, бороды — отдельные кости на пружине. Отстают от тела, раскачиваются
   * на бегу, по инерции догоняют при остановке и повороте.
   */
  private flaps: { o: THREE.Object3D; kind: 'cape' | 'skirt' | 'beard' | 'hair' | 'plume' | 'hat' | 'sleeve' | 'front' | 'back'; x: number; v: number; z: number; vz: number; rx: number; rz: number; share: number; km: number; link: number; amp?: number; fit?: Fit }[] = [];
  /** Подолы, лежащие на ногах: кости [левая сзади, правая сзади, левая спереди, правая спереди]. */
  private clings: { b: THREE.Group[]; at: THREE.Object3D; back: Fit; front: Fit }[] = [];
  private prevSp = 0;
  private mane: THREE.Object3D | null = null;
  private maneNape: THREE.Object3D | null = null;
  /** Плавная доля скорости (поза бега не включается за один кадр), скорость по миру и поворот таза по ходу. */
  private spS = 0;
  private velX = 0;
  private velZ = 0;
  private prevX = NaN;
  private prevZ = 0;
  private twist = 0;
  /** 1 — шагает вперёд, −1 — пятится. */
  private gaitDir = 1;
  private backing = false;
  private bank = 0;
  private legK = 1;
  /** Свой сдвиг фаз у каждого героя — стоящие рядом не качаются в такт. */
  private idleSeed = Math.random() * 100;
  private idleClock = 0;
  /** Нижняя челюсть оборотня и её раскрытие. */
  private jaw: THREE.Group | null = null;
  private jawA = 0;
  /** Раскрытая правая кисть — сжимается в ноль, когда кулак держит древко. */
  /** Раскрытые кисти и пястья под кулаки (справа, слева): видна либо кисть, либо кулак на рукояти. */
  private openHand: Record<'R' | 'L', THREE.Mesh | null> = { R: null, L: null };
  private palm: Record<'R' | 'L', THREE.Mesh | null> = { R: null, L: null };
  private fidgetT = -1;
  private fidgetI = 0;
  private fidgetNext = 4 + Math.random() * 6;
  /** Секунд с последнего удара или умения: несколько секунд после боя герой стоит в боевой стойке. */
  private combatT = 99;
  /** Остаток переступания ногами после разворота на месте. */
  private turnStep = 0;
  private accS = 0;
  private prevYaw = NaN;
  private yawRate = 0;
  private prevBodyY = 0;
  private bodyVy = 0;
  private bodyAy = 0;
  /** Сглаженный наклон корпуса — чтобы старт и остановка не дёргали тело. */
  private leanS = 0;
  /** В длинной мантии: шаг короче (маг — всегда, призыватель — без доспеха из лавки). */
  private robed = false;
  /** Длинные полы сзади: пятка на бегу захлёстывает ниже. */
  private tails = false;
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
  /** Плечи у шеи гнома: под доспехом прячутся, иначе над воротом видна полоса кожи. */
  private trap: THREE.Object3D | null = null;
  /** Детали образа класса, которые прячутся под любым доспехом из лавки (у мага trimMeshes перекрашиваются, а не прячутся). */
  private baseParts: THREE.Object3D[] = [];
  private glowParts: THREE.Object3D[] = [];
  private t = Math.random() * 10;
  private walkPhase = 0;
  private castT = 99;
  private castS = 0;
  /** Оборотень бьёт поочерёдно правой и левой лапой. */
  private clawSide = 1;
  /** Гном несёт ружьё поперёк груди двумя руками: 0 — ружьё у бедра, 1 — обе руки на ложе. */
  private carryK = 1;
  private carryG = -1;
  private foreFist: THREE.Group | null = null;
  private carryRest = false;
  private foreY = 0;
  private freeHandL: THREE.Group | null = null;
  /** Серия ударов: номер варианта, сам вариант, время с прошлого обычного удара. */
  private combo = 0;
  private strike: Variant | null = null;
  private sinceBasic = 9;
  /** Поза последнего кадра умения и поза, из которой начался новый удар (если прервали прошлый). */
  private lastPose: PoseK | null = null;
  private fromPose: PoseK | null = null;
  private trails: [BladeTrail, BladeTrail] | null = null;
  /** Маятник на оружии (шар кистеня, фонарь): точка груза и её скорость в мире. */
  private bob: { g: THREE.Object3D; len: number; p: THREE.Vector3; v: THREE.Vector3; on: boolean }[] = [];
  private barrelW = 0;
  private castDur = 0.3;
  private blinkT = 2 + Math.random() * 3;
  /** Взгляд: глаза изредка переводят взгляд в сторону и обратно (быстрый поворот — саккада). */
  private gazeT = 1 + Math.random() * 2;
  private gaze = [0, 0];
  private gazeCur = [0, 0];
  private popT = 0;
  private hitAge = 9;
  private hitSide = 1;
  private flinchNow = 0;
  private deadT = 0;
  /** Время с начала гибели (замирает, пока герой встаёт), как падает: −1 навзничь, 1 ничком; крен. */
  private dieT = 0;
  private dieDir = -1;
  private dieSide = 0;
  private dieHit = false;
  /** Тело ударилось о землю (движок поднимает пыль и сбрасывает). */
  impact = 0;
  /** Шаг на бегу: −1/+1 — какая ступня ударила о землю (движок поднимает пыль), 0 — нет. */
  step = 0;
  private lastFall = 0;
  /** Манекен лавки: без кистей рук. */
  private bare = false;
  private neck: THREE.Mesh | null = null;
  /** Туловище целиком: под голым торсом упряжи от него остаётся только низ. */
  private torsoFull: THREE.BufferGeometry;
  private cheerT = 99;
  private whirlA = 0;
  private equipKey = '';
  private baseTorsoColor: number;
  weaponTpl = '';
  weaponRarity: Rarity = 'common';
  /** Насколько ярко «искрит» оружие: 0 — нет, больше — чаще (эпические и выше, посохи). */
  weaponSparkle = 0;
  weaponSparkleColor = 0xffffff;

  /** dressed = false — без одежды и склейки: сразу следом её сделает setEquip или dress (незачем склеивать героя дважды). */
  constructor(cls: HeroClass, dressed = true) {
    this.cls = cls;
    // Группы с собственной анимацией (остальные склеиваются с родителем)
    this.B = BUILD[cls];
    for (const g of [this.torsoG, this.head, this.armL, this.armR, this.legL, this.legR, this.kneeL, this.kneeR, this.ankleL, this.ankleR, this.elbowL, this.elbowR, this.handL, this.handR]) g.userData.anim = true;
    this.root.add(blobShadow(cls === 'umbra' ? 1.0 : cls === 'dwarf' ? 1.2 : cls === 'trader' ? 1.5 : 1.4));
    this.root.add(this.body);
    this.body.add(this.hips, this.torsoG);
    this.hips.position.y = 0.55;
    this.torsoG.position.y = 0.55;

    const B = this.B;
    const L = B.limb;
    const hipH = B.thigh + B.shin + ANKLE_H;
    this.hips.position.y = this.torsoG.position.y = hipH;
    const skin = cls === 'werewolf' ? FUR : FACE[cls].skin;

    // Ноги: бедро → колено → голень → лодыжка → стопа
    for (const [leg, knee, ankle, x] of [
      [this.legL, this.kneeL, this.ankleL, -(LEG_X[cls] ?? 0.13)],
      [this.legR, this.kneeR, this.ankleR, LEG_X[cls] ?? 0.13],
    ] as const) {
      leg.position.x = x;
      this.hips.add(leg);
      const sd = x > 0 ? 2 : 1;
      // Штанины: у тканевых классов — складки у колена и на сгибе, у оборотня — шерсть клочьями
      const thighG = cls === 'werewolf' ? uvTile(limb(0.115 * L, 0.078 * L, B.thigh, 0.1), `wwth${L}`, 3, 2) : cls === 'warrior' ? clothLimb(0.115 * L, 0.078 * L, B.thigh, { amp: 0.035, folds: 3, bunch: 0.85, seed: sd, bulge: 0.1 }) : clothLimb(0.115 * L, 0.078 * L, B.thigh, { amp: 0.08, folds: 4, bunch: 0.2, seed: sd + 4, bulge: 0.1 });
      leg.add(part(thighG, LEG_COL[cls], { pos: [0, 0, 0], ...(cls === 'warrior' ? { map: chainTex(), metal: 0.55, rough: 0.5 } : {}) }));
      knee.position.y = -B.thigh;
      leg.add(knee);
      const shinG = cls === 'werewolf' ? uvTile(limb(0.078 * L, 0.055 * L, B.shin, 0.2), `wwsh${L}`, 3, 2) : clothLimb(0.078 * L, 0.055 * L, B.shin, { amp: cls === 'warrior' ? 0.03 : 0.09, folds: 3, bunch: 0.15, seed: sd + 8, bulge: 0.2 });
      knee.add(part(shinG, LEG_COL[cls], cls === 'warrior' ? { map: chainTex(), metal: 0.55, rough: 0.5 } : {}));
      // Голенище сапога: гармошка у щиколотки, раструб, у лучника и призывателя — отворот
      const fold = cls === 'archer' || cls === 'summoner' || cls === 'mage' ? 0.28 : 0;
      const shaft = part(cls === 'werewolf' ? G.cyl(0.072 * L, 0.066 * L, B.shin * 0.55, 12) : bootShaft(0.081 * L, B.shin * 0.66, fold), BOOT_COL[cls], cls === 'werewolf' ? { pos: [0, -B.shin * 0.72, 0] } : { pos: [0, -B.shin + 0.02, 0], map: leatherTex() });
      // Голень оборотня уже вылеплена вместе с телом
      if (cls !== 'werewolf') knee.add(shaft);
      ankle.position.y = -B.shin;
      knee.add(ankle);
      const foot = part(cls === 'werewolf' ? (fine() ? pawShape(L) : footShape(L)) : bootGeo(L, { pointy: cls === 'mage' || cls === 'summoner' ? 1 : cls === 'trader' ? 0.7 : 0, toe: cls === 'dwarf' ? 1.12 : 1, heel: true }), BOOT_COL[cls], cls === 'werewolf' ? {} : { map: leatherTex() });
      ankle.add(foot);
      this.bootParts.push(...(cls === 'werewolf' ? [foot] : [shaft, foot]));
      if (fine() && cls !== 'werewolf') {
        // Ремешок над подъёмом с рамочной пряжкой сбоку
        const y0 = -B.shin * 0.8;
        const sr = +(0.0815 * L).toFixed(4);
        const strap = part(lathe(`bootstrap${sr}`, [[sr - 0.006, -0.017], [sr + 0.004, -0.016], [sr + 0.0065, 0], [sr + 0.004, 0.016], [sr - 0.006, 0.017]], 24), 0x3a2414, { pos: [0, y0, 0], outline: false, map: leatherTex(), rough: 0.6 });
        const bk = buckle(0.038, 0.042, 0xc8a24a, { metal: 0.9, rough: 0.3 });
        const ba = x > 0 ? 0.85 : -0.85;
        bk.position.set(Math.sin(ba) * (sr + 0.009), y0, Math.cos(ba) * (sr + 0.009));
        bk.rotation.y = ba;
        knee.add(strap, bk);
        if (finest()) {
          const st = part(stitchRing(0.0802 * L, 22, 0.012, 0.004), 0xc9a36a, { pos: [0, -B.shin * 0.6, 0], outline: false });
          knee.add(st);
        }
      }
    }

    // Торс: таз, талия, грудная клетка
    this.baseTorsoColor = TORSO_COL[cls];
    const torsoGeo = cls === 'alchemist' ? alchTorso() : torsoShape(1, 1.12, B.stout, cls === 'mage' || cls === 'archer' || cls === 'summoner' || cls === 'hunter' || cls === 'umbra' ? 1 : 0);
    this.torso = part(cls === 'werewolf' ? uvTile(torsoGeo, 'wwTorso', 4, 2) : torsoGeo, this.baseTorsoColor, {});
    this.torsoFull = torsoGeo;
    this.torsoG.add(this.torso);
    // Пояс по телу: кожа с валиками-кромками и строчкой, рамка-пряжка с язычком, свободный конец ремня
    const TB = (this.skinB = bodyOf({ torsoMesh: this.torso } as unknown as Rig, cls, cls === 'werewolf' ? -0.026 : 0));
    // У призывателя — верёвка, у купца — кушак, у алхимика ремень лежит поверх фартука: общий пояс им не нужен
    const belted = cls !== 'summoner' && cls !== 'trader' && cls !== 'alchemist';
    const beltAt = this.torsoG.children.length;
    const BC = BELT_COL[cls];
    if (belted) this.torsoG.add(part(TB.skin('beltB', { top: 0.166, low: 0.076, off: (_a, _y, v) => 0.016 + 0.007 * Math.sin(v * Math.PI), nv: 5, rep: [6, 0.6] }), BC, { map: leatherTex(), outline: false }));
    if (fine() && belted) {
      const dark = new THREE.Color(BC).multiplyScalar(0.7).getHex();
      for (const [y, r, o] of [[0.164, 0.006, 0.018], [0.076, 0.0085, cls === 'werewolf' || cls === 'dwarf' ? 0.018 : 0.027]] as const) this.torsoG.add(part(TB.pipe(`beltE${y}`, ringLine(() => y), r, o, 56), dark, { outline: false, rough: 0.6 }));
    }
    const buckleCol = BUCKLE_COL[cls];
    const BM = { metal: 0.88, rough: 0.28 };
    if (belted) this.torsoG.add(seat(buckle(0.125, 0.115, buckleCol, BM), TB, 0, 0.121, 0.03));
    if (fine() && belted) {
      this.torsoG.add(seat(part(block(0.024, 0.105, 0.016, 0.004), BC, { outline: false, map: leatherTex() }), TB, 0.34, 0.121, 0.026));
      if (cls === 'warrior' || cls === 'archer' || cls === 'hunter' || cls === 'mage') {
        const e = strapEnd(cls === 'warrior' ? 0.2 : 0.16, 0.05, BC, buckleCol);
        seat(e, TB, 0.42, 0.1, 0.03);
        e.rotation.z -= 0.1;
        this.torsoG.add(e);
      }
    }
    this.beltParts = this.torsoG.children.slice(beltAt);

    // Руки: плечо → локоть → предплечье → кисть
    for (const [arm, elbow, hand, x] of [
      [this.armL, this.elbowL, this.handL, -(ARM_X[cls] ?? 0.34)],
      [this.armR, this.elbowR, this.handR, ARM_X[cls] ?? 0.34],
    ] as const) {
      arm.position.set(x, 0.6, 0);
      this.torsoG.add(arm);
      const sleeve = SLEEVE_COL[cls];
      this.baseSleeveColor = sleeve;
      const sd = x > 0 ? 12 : 11;
      // Рукава: ткань собирается у локтя и запястья, у оборотня — шерсть, у рыцаря — гладкая сталь
      const upG = cls === 'werewolf' ? uvTile(limb(0.088 * L, 0.066 * L, B.upper, 0.16), `wwup${L}`, 3, 1.5) : cls === 'warrior' ? limb(0.088 * L, 0.066 * L, B.upper, 0.16) : clothLimb(0.088 * L, 0.066 * L, B.upper, { amp: 0.09, folds: 4, bunch: 0.85, seed: sd, bulge: 0.14 });
      const up = part(upG, sleeve, {});
      elbow.position.y = -B.upper;
      arm.add(up, elbow);
      const foreG = cls === 'werewolf' ? uvTile(limb(0.066 * L, 0.048 * L, B.fore, 0.14), `wwfo${L}`, 3, 1.5) : cls === 'warrior' ? limb(0.066 * L, 0.048 * L, B.fore, 0.14) : clothLimb(0.066 * L, 0.048 * L, B.fore, { amp: 0.1, folds: 4, bunch: 0.25, seed: sd + 3, cuff: 0.6, bulge: 0.12 });
      const fore = part(foreG, sleeve, {});
      elbow.add(fore);
      this.sleeves.push(up, fore);
      // Сгиб пальцев: держащая рука (лук, клинки, ствол мушкетона, щит) сжата сильнее, свободная — расслаблена
      const curl = cls === 'hunter' || cls === 'umbra' || cls === 'dwarf' || (x < 0 && cls === 'archer') ? 1.9 : x < 0 && cls === 'warrior' ? 1.6 : cls === 'werewolf' ? 1.3 : 1;
      const openHand = part(handShape(HAND_SIZE[cls] ?? 1, cls === 'werewolf', curl), HAND_COL[cls] ?? skin, { pos: [0, -B.fore - 0.01, 0], rot: [0, x < 0 ? Math.PI : 0, 0] });
      if (cls === 'dwarf' && x < 0) {
        const hg = (this.freeHandL = new THREE.Group());
        hg.userData.anim = true;
        hg.add(openHand);
        elbow.add(hg);
      } else elbow.add(openHand);
      const sideK = x > 0 ? 'R' : 'L';
      this.openHand[sideK] = openHand;
      const stub = part(palmStub(HAND_SIZE[cls] ?? 1), HAND_COL[cls] ?? skin, { pos: [0, -B.fore - 0.006, 0.004], scale: [x > 0 ? 1 : -1, 1, 1], outline: false });
      this.palm[sideK] = stub;
      elbow.add(stub);
      hand.position.set(0, -B.fore - 0.07, 0.01);
      elbow.add(hand);
      arm.rotation.z = Math.sign(x) * (0.08 + (ARM_OUT[cls] ?? 0));
      if (cls !== 'werewolf' && cls !== 'warrior') {
        const cap = part(shoulderCloth(Math.sign(x), 0.088 * L, 0.34 - Math.abs(x)), sleeve, {});
        cap.userData.bones = [this.torsoG, arm];
        this.torsoG.add(cap);
        this.sleeves.push(cap);
      }
    }
    if (cls === 'werewolf') {
      paintFur(HEADS.werewolf?.coat);
      // Тело одной лепкой поверх простых форм (они остаются меркой для доспехов)
      const fur = part(wolfBody(B, FUR_DARK, FUR, FUR_LIGHT), 0xffffff, { vertexColors: true, metal: 0, rough: 0.9, map: furTex(), outline: false });
      fur.userData.bones = [this.torsoG, this.armL, this.armR, this.elbowL, this.elbowR, this.legL, this.legR, this.kneeL, this.kneeR];
      this.torsoG.add(fur);
      this.torso.visible = false;
      for (const m of this.sleeves) m.visible = false;
      for (const m of [this.legL.children[0], this.legR.children[0], this.kneeL.children[0], this.kneeR.children[0]]) m.visible = false;
    }

    // Голова: череп с челюстью, скулами и глазницами
    this.head.scale.setScalar(B.head);
    this.head.position.y = 0.83 + 0.4 * B.head;
    this.torsoG.add(this.head);
    if (cls === 'werewolf' && !HEADS.werewolf) {
      // У волка череп шире и ниже — морда вытягивается вперёд
      this.head.add(part(wolfHeadGeo(FUR_DARK, FUR, FUR_LIGHT), 0xffffff, { vertexColors: true, metal: 0, rough: 0.85, map: furTex(), outline: false }));
    } else {
      // Лицо — одна лепка со своим характером у каждого героя (см. face.ts)
      const VC = { vertexColors: true, metal: 0, outline: false } as const;
      const real = HEADS[cls];
      if (real) {
        // Настоящая голова: одна отрисовка со своим материалом кожи, веки и мимика — в самой форме
        this.face = new THREE.Mesh(real.geo(), real.mat());
        this.face.userData.noBake = this.face.userData.face = true;
        this.face.onAfterRender = slimMorphs;
        this.face.castShadow = true;
        this.face.receiveShadow = true;
        this.head.add(this.face);
        this.hair = new THREE.Mesh(new THREE.BufferGeometry(), hairMat());
        this.hair.userData.noBake = this.hair.userData.face = true;
        this.hair.customDepthMaterial = hairDepth();
        this.hair.castShadow = true;
        this.hair.receiveShadow = true;
        this.head.add(this.hair);
        this.hairSway = [new THREE.Object3D(), new THREE.Object3D()];
        for (const [i, o] of this.hairSway.entries()) this.flaps.push({ o, kind: i ? 'beard' : 'hair', x: 0, v: 0, z: 0, vz: 0, rx: 0, rz: 0, share: 1, km: 1, link: 0 });
        this.earFlag = new THREE.Object3D();
        this.ears.push(this.earFlag);
      } else {
        const skull = part(headGeo(cls as 'mage'), 0xffffff, { ...VC, rough: 0.56, map: skinTex(cls as 'mage') });
        skull.userData.face = true;
        this.head.add(skull);
      }
      const point = cls === 'hunter' ? 0.62 : cls === 'archer' ? 0.42 : 0;
      if (!real) for (const s of [-1, 1]) {
        const ear = part(earGeo(cls as 'mage', point), 0xffffff, { ...VC, rough: 0.6, pos: [s * 0.33 * FACE[cls as 'mage'].cheek, -0.02, -0.045], rot: [0, -s * 0.42, 0], scale: [s, 1, 1] });
        this.head.add(ear);
        this.ears.push(ear);
      }
    }
    // Шея с кадыком и трапециями
    const neckCol = cls === 'werewolf' ? FUR : cls === 'summoner' ? 0x46315e : cls === 'warrior' ? 0x7d8894 : cls === 'dwarf' ? 0x4a2c1c : skin;
    const nk = cls === 'werewolf' ? 1.6 : cls === 'dwarf' ? 1.35 : 1;
    // Шея: сзади от затылка вперёд к челюсти, книзу расходится к плечам
    // (у настоящей головы своя шея: эта — только стык под воротом, выше она попала бы в открытый рот)
    const top = HEADS[cls] ? 0.79 : 1;
    this.neck = part(lathe(`neck${nk}|${top}`, [...(top === 1 ? [[0.108 * nk, 1], [0.106 * nk, 0.92], [0.111 * nk, 0.84]] : [[0.12 * nk, top]]) as [number, number][], [0.126 * nk, 0.77], [0.16 * nk, 0.71]], 16), neckCol, { pos: [0, 0, HEADS[cls] && nk === 1 ? -0.045 : -0.012], scale: HEADS[cls] && nk === 1 ? [0.86, 1, 0.9] : [1, 1, 1.04], ...(cls === 'warrior' || cls === 'werewolf' ? {} : cls === 'dwarf' ? { map: leatherTex(), rough: 0.7 } : { rough: 0.6 }) });
    this.torsoG.add(this.neck);
    const trap = part(G.sphere(0.16 * nk, 12, 8), cls === 'summoner' || cls === 'hunter' || cls === 'archer' || cls === 'trader' || cls === 'alchemist' ? TORSO_COL[cls] : neckCol, { pos: [0, 0.72, -0.02], scale: [cls === 'trader' ? 1.1 : 1.5, 0.45, 0.9] });
    this.torsoG.add(trap);
    this.trap = trap;
    // Глаза: яблоко в глазнице, радужка, веки
    // (у настоящей головы глаза — часть лица: realhead.ts)
    if (!HEADS[cls]) for (const s of [-1, 1]) {
      const rig =
        cls === 'werewolf'
          ? buildEye('werewolf', { x: 0.15, y: 0.055, r: 0.08, up: 20, low: 16, tilt: 0.3, iris: 0xff5a10, iris2: 0xffd040, lash: 1.5, glow: 1.7, pupil: 0x1a0602, white: 0x3a2018, skin: FUR_DARK, lidCol: 0x3a3c40 }, s, 0.3)
          : buildEye(cls, { ...FACE[cls].eye, skin, lidCol: FACE[cls].shadowCol }, s, faceZ(cls)(s * FACE[cls].eye.x, FACE[cls].eye.y) + 0.036 - FACE[cls].eye.r * 1.1);
      this.eyes.push(rig);
      this.head.add(rig.root);
    }
    this.head.add(this.headgear);

    // Отвороты сапог и манжеты на запястьях
    if (cls !== 'werewolf') for (const knee of [this.kneeL, this.kneeR]) {
      const cuff = part(G.torus(0.074 * L, 0.018, Math.PI * 2, 5, 14), cls === 'warrior' ? 0x6d7680 : cls === 'hunter' ? 0x26304e : cls === 'summoner' ? 0x4a2f66 : cls === 'mage' ? 0xb8893a : 0x7a5434, { pos: [0, -B.shin * 0.45, 0], rot: [Math.PI / 2, 0, 0] });
      knee.add(cuff);
    }
    for (const elbow of [this.elbowL, this.elbowR]) {
      elbow.add(part(G.torus(0.052 * L, 0.016, Math.PI * 2, 4, 12), cls === 'warrior' ? 0xc7ced6 : cls === 'mage' ? 0xffc93c : cls === 'hunter' ? 0x26304e : 0x4a2e1a, { pos: [0, -B.fore + 0.02, 0], rot: [Math.PI / 2, 0, 0] }));
    }
    // Поясная сумка с клапаном и пряжкой
    if (cls !== 'dwarf' && cls !== 'werewolf' && cls !== 'trader' && cls !== 'umbra' && cls !== 'alchemist' && !(cls === 'mage' && fine())) {
      const pch = pouch(0.125, 0.14, 0.075, cls === 'hunter' ? 0x2e323e : cls === 'mage' ? 0x7a4e2c : 0x6a4428, BUCKLE_COL[cls]);
      seat(pch, this.skinB, -1.12, 0.12, 0.05);
      this.torsoG.add(pch);
    }

    this.buildClassParts();
    if (fine()) this.faceDetails();
    this.makeSkirtFlap();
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

    this.ice = iceBlock(1.25, 2.1);
    this.root.add(this.ice);

    // Аура редких вещей: мягкое свечение у ног (градиентное кольцо), а не неоновый обод
    this.aura = new THREE.Mesh(AURA_GEO, auraMat(0xffb321));
    this.aura.position.y = 0.05;
    this.aura.visible = false;
    this.root.add(this.aura);

    this.buffRing = new THREE.Mesh(BUFF_GEO, glow(0xff5a2a, 0.8));
    this.buffRing.position.y = 0.06;
    this.buffRing.visible = false;
    this.root.add(this.buffRing);

    this.shieldBubble = new THREE.Mesh(G.sphere(1.05, 20, 14), haloGlow(0x9b7bff, 0.3, true));
    this.shieldBubble.position.y = 1.0;
    this.shieldBubble.visible = false;
    this.root.add(this.shieldBubble);

    if (dressed) this.setEquip(null);
  }

  /** Общий масштаб класса — рост остаётся примерно прежним. */
  private applyProportions() {
    this.bodyScale.multiply(FRAME[this.cls]).multiplyScalar(this.B.k);
    // Телосложение растягивает корпус, а не лицо
    this.head.scale.x *= 1 / FRAME[this.cls].x;
    this.head.scale.z *= 1 / FRAME[this.cls].z;
  }

  /** Поверхность торса: по ней кроят пояса, ремни и нашивки. */
  private skinB!: Body;
  /** Глубина груди в точке (x, y) по настоящей поверхности торса. */
  private chestZ = (x: number, y: number): number => {
    let a = 0;
    for (let i = 0; i < 7; i++) a = Math.asin(THREE.MathUtils.clamp(x / this.skinB.S(a, y), -1, 1));
    return Math.cos(a) * this.skinB.S(a, y);
  };
  /** Мягкая ткань подола (ляжет на ноги, см. addCling). */
  private cloth<T extends THREE.Object3D>(o: T): T {
    o.userData.cloth = true;
    return o;
  }
  /** Подвес на пояс: вещь висит в точке (a, y) лицом наружу, низ отведён от тела на угол tilt (юбка расходится). */
  private hang(o: THREE.Object3D, a: number, y: number, off: number, tilt = 0.1, roll = 0) {
    o.position.set(...this.skinB.P(a, y, off));
    o.rotation.set(-tilt, a, roll, 'YXZ');
    return o;
  }
  /** Усы и волосы на затылке (прячутся под глухим шлемом), чёлка, борода-маятник и её высота. */
  private mous: THREE.Object3D[] = [];
  /** Кайма мантии мага: видна и под доспехом из лавки. */
  private robeHem: THREE.Mesh[] = [];
  private fringe: THREE.Object3D | null = null;
  private beardG: THREE.Object3D | null = null;
  /** Косы гнома: у висков и на затылке (под капюшоном не видны) и дуга под подбородком (не видна под глухим шлемом). */
  private braidsUp: THREE.Object3D[] = [];
  private braidsLow: THREE.Object3D[] = [];
  private beardY = 0;
  /** Свои волосы на затылке: под шлемом с бармицей не видны (иначе прорастают сквозь неё). */
  private napeHair: THREE.Object3D[] = [];
  /** Своё на шее (ворот из перьев, пелерина): уступает место шлему или пелерине капюшона из лавки. */
  private neckwear: THREE.Object3D[] = [];
  private mustache(...o: THREE.Object3D[]) {
    this.head.add(...o);
    this.mous.push(...o);
  }

  /** Брови по надбровной дуге; каждая — своя кость с опорой у переносицы: хмурится, взлетает «домиком». */
  private browPair(col = 0, thick = 0, arch = 0, angle = 0, y = 0.16) {
    if (this.face) return;
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.userData.anim = true;
      let b: THREE.Mesh;
      if (this.cls === 'werewolf') {
        g.position.set(s * 0.04, y, 0.375);
        b = part(browGeo(0.17, thick, arch, angle, s), col, { rot: [0, s * 0.45, 0], outline: false, rough: 0.8 });
      } else {
        const p = browPiece(this.cls, s);
        g.position.set(...p.at);
        b = part(p.geo, 0xffffff, { vertexColors: true, metal: 0, outline: false, rough: 0.8 });
      }
      b.userData.face = true;
      g.add(b);
      this.head.add(g);
      this.brows.push(b);
      this.browBones.push({ g, s, y: g.position.y });
    }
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
      keep(part(torsoCross('wfront', this.chestZ, 0, 0.44, 1.26, 0.011), 0xd8ab46, { outline: false, metal: 0.5, rough: 0.45 }));
      keep(part(torsoCross('wfront', this.chestZ, 0, 0.44, 1.26), 0xb5342a, { outline: false, rough: 0.72, map: clothTex() }));
      // Подол сюрко с разрезом спереди, под ним кольчужная юбка (видна в разрезе)
      const gap = 0.34;
      const SK = [0.246, 0.375, 0.42, 9, 0.034] as const;
      const skirt = new THREE.Group();
      const E0 = gap, E1 = Math.PI * 2 - gap;
      skirt.add(part(skirtBand(...SK, 0, 1, E0, E1, 0), TORSO_COL.warrior, { map: clothTex(), outline: false }));
      skirt.add(part(skirtBand(...SK, 0, 1, E1, E0, -0.006), 0xc9bfa6, { map: clothTex(), outline: false }));
      // Красная кайма с золотым шнуром по подолу и вдоль разреза
      skirt.add(part(skirtBand(...SK, 0.885, 1, E0, E1, 0.004), 0xb5342a, { map: clothTex(), outline: false }));
      if (fine()) {
        const cord = (key: string, pts: [number, number, number][]) => skirt.add(part(tube(key, pts, 0.0062, 0.0062, 5, pts.length * 2), 0xd8ab46, { outline: false, metal: 0.6, rough: 0.4 }));
        const row = (t: number, n: number) => Array.from({ length: n + 1 }, (_, i) => skirtAt(...SK, E0 + ((E1 - E0) * i) / n, t, 0.007));
        cord('wsurcord', row(0.875, 72));
        cord('wsurhem', row(1, 72));
        for (const e of [E0, E1]) cord(`wsurslit${e.toFixed(2)}`, Array.from({ length: 9 }, (_, i) => skirtAt(...SK, e, i / 8, 0.002)));
      }
      skirt.position.y = -0.1;
      skirt.scale.set(1.02, 1, 0.87);
      keep(this.cloth(skirt));
      keep(part(lathe('mailskirt', [[0.262, 0.08], [0.28, -0.05], [0.3, -0.16], [0.322, -0.26]], 20), 0x8f979f, { scale: [1.02, 1, 0.84], map: chainTex(), metal: 0.6, rough: 0.45, outline: 0.015 }));
      // Наплечники: купол и две пластины-ламы, заклёпки по краю
      for (const s of [-1, 1]) {
        const ph = s > 0 ? Math.PI / 2 : -Math.PI / 2;
        const cap = new THREE.Group();
        cap.position.set(s * 0.338, 0.6, 0);
        cap.rotation.z = -s * 0.32;
        cap.add(part(shellDome(0.178, 0.02, 0.02), STL, { scale: [1.12, 0.98, 1.08], outline: 0.02, ...M }));
        keep(cap);
        // Ламы облегают плечо и ходят вместе с рукой, верх уходит под купол
        for (let i = 0; i < 3; i++)
          keep(part(pauldronLame(0.178 - i * 0.017, 0.184 - i * 0.017, 0.088), i === 1 ? 0xa4adb6 : STL, { pos: [s * 0.012, 0.022 - i * 0.062, 0], rot: [0, s > 0 ? 0 : Math.PI, 0], outline: 0.012, ...M }), s > 0 ? this.armR : this.armL);
        if (fine()) {
          cap.add(part(G.torus(0.18, 0.011, Math.PI * 2, 6, 28), 0xcda34c, { pos: [0, 0.002, 0], rot: [Math.PI / 2, 0, 0], scale: [1.13, 1.09, 1], outline: false, metal: 0.88, rough: 0.28 }));
          // Ребро жёсткости от края к краю и круглая бляха с крестом-насечкой
          const rib: [number, number, number][] = Array.from({ length: 9 }, (_, i) => { const q = 0.12 + (i / 8) * (Math.PI - 0.24); return [0, Math.sin(q) * 0.1765, Math.cos(q) * 0.195]; });
          for (const x of [-0.045, 0.045]) cap.add(part(tube('wpdrib', rib, 0.006, 0.006, 5, 20), 0xc7ced6, { pos: [x + s * 0.03, -0.006, 0], outline: false, ...M }));
          cap.add(part(rivetRing(0.177, 9, 0.011, Math.PI * 1.3, ph - Math.PI * 0.65), 0xd6dde3, { pos: [0, 0.032, 0], scale: [1.12, 1, 1.08], outline: false }));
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
      // Крест и на спине
      const back = new THREE.Group();
      const backZ = (x: number, y: number) => {
        let q = Math.PI;
        for (let i = 0; i < 7; i++) q = Math.PI - Math.asin(THREE.MathUtils.clamp(-x / this.skinB.S(q, y), -1, 1));
        return -Math.cos(q) * this.skinB.S(q, y);
      };
      back.add(part(torsoCross('wback', backZ, 0, 0.44, 1.1, 0.011), 0xd8ab46, { outline: false, metal: 0.5, rough: 0.45 }));
      back.add(part(torsoCross('wback', backZ, 0, 0.44, 1.1), 0xb5342a, { outline: false, rough: 0.72, map: clothTex() }));
      back.rotation.y = Math.PI;
      keep(back);
      if (fine()) for (const s of [-1, 1]) keep(part(this.skinB.pipe(`wArmhole${s}`, armhole(s, 0.46, 0.165), 0.0085, 0.006, 40), 0xb5342a, { outline: false, rough: 0.7 }));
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
      buildShield(shield);
      shield.position.set(-0.08, -0.05, 0.08);
      shield.rotation.y = -Math.PI / 2 + 0.2;
      this.handL.add(shield);
    } else if (cls === 'mage') {
      this.buildMage();
    } else if (cls === 'hunter') {
      this.buildHunter();
    } else if (cls === 'summoner') {
      this.buildSummoner();
    } else if (cls === 'werewolf') {
      this.buildWerewolf();
    } else if (cls === 'dwarf') {
      this.buildDwarf();
    } else if (cls === 'trader') {
      this.buildTrader();
    } else if (cls === 'umbra') {
      this.buildUmbra();
    } else if (cls === 'alchemist') {
      this.buildAlchemist();
    } else {
      this.buildArcher();
    }
    if (cls === 'warrior') {
      this.browPair();
    }
  }

  /** Плечо и локоть так, чтобы кисть пришла в точку target (в осях торса); w — доля относительно текущей позы. */
  private reach(arm: THREE.Object3D, elbow: THREE.Object3D, target: THREE.Vector3, w: number, pole?: THREE.Vector3) {
    const U = this.B.upper;
    const F = this.B.fore + 0.07;
    const d = _ikA.copy(target).sub(arm.position);
    const L = Math.min(U + F - 0.005, Math.max(Math.abs(U - F) + 0.02, d.length()));
    const e = Math.PI - Math.acos(THREE.MathUtils.clamp((U * U + F * F - L * L) / (2 * U * F), -1, 1));
    _ikB.set(0, -U - F * Math.cos(e), F * Math.sin(e)).normalize();
    _ikQ.setFromUnitVectors(_ikB, d.normalize());
    if (pole) {
      // Локоть — в сторону pole: рука поворачивается вокруг линии «плечо — кисть»
      const el = _ikB.set(0, -1, 0).applyQuaternion(_ikQ);
      el.addScaledVector(d, -el.dot(d)).normalize();
      const po = _ikP.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
      const a = Math.atan2(_ikX.crossVectors(el, po).dot(d), el.dot(po));
      _ikQ.premultiply(_ikQ2.setFromAxisAngle(d, a));
    }
    arm.quaternion.slerp(_ikQ, w);
    elbow.rotation.x += (-e - elbow.rotation.x) * w;
  }

  /** Ружьё гнома: вне боя — наискось поперёк груди, правая рука на шейке ложи, левая на цевье. */
  private carryGun(dt: number, on: boolean, run: number) {
    this.carryK += ((on ? 1 : 0) - this.carryK) * Math.min(1, dt * (on ? 5 : 26));
    const w = this.carryK < 0.004 ? 0 : this.carryK > 0.996 ? 1 : this.carryK;
    const held = w > 0.75;
    if (this.foreFist && +held !== this.carryG) {
      this.carryG = +held;
      this.foreFist.scale.setScalar(held ? 1 : 0.001);
      this.freeHandL?.scale.setScalar(held ? 0.001 : 1);
    }
    if (!w || !this.weapon) return;
    const sc = this.weapon.scale.x;
    const D = (this.foreY + 0.1) * sc;
    const ph = this.walkPhase;
    // Направление ствола: влево-вверх; на бегу ружьё покачивается в такт шагам
    const dir = _ikC.set(-0.92, 0.34 + Math.sin(ph) * 0.09 * run, 0.1).normalize();
    const mid = _ikD.set(0.05 + Math.sin(ph) * 0.02 * run, 0.3 + Math.cos(ph * 2) * 0.018 * run, 0.42);
    const hr = _ikE.copy(mid).addScaledVector(dir, -D / 2);
    const hl = _ikF.copy(mid).addScaledVector(dir, D / 2);
    this.reach(this.armR, this.elbowR, hr, w);
    this.reach(this.armL, this.elbowL, hl, w);
    // Оружие: ось ствола — по dir, верх (сторона ствола) — вперёд-вверх от груди
    const up = _ikA.set(0, 0.75, 0.66);
    up.addScaledVector(dir, -up.dot(dir)).normalize();
    _ikM.makeBasis(_ikB.crossVectors(dir, up), dir, up);
    _ikQ.setFromRotationMatrix(_ikM);
    // Кисть = (плечо·локоть)⁻¹ · оружие · (крепление)⁻¹
    _ikQ2.copy(this.armR.quaternion).multiply(this.elbowR.quaternion).invert();
    _ikQ.premultiply(_ikQ2).multiply(_ikQ2.copy(this.weapon.quaternion).invert());
    this.handR.quaternion.slerp(_ikQ, w);
  }

  /**
   * Купец вне боя: трость — как на прогулке (рука у набалдашника, конец у земли, переставляется в такт шагам), тяжёлое — наперевес,
   * в сторону от лица.
   */
  private carryArm(dt: number, on: boolean, run: number) {
    const cane = this.weaponTpl === 'cane';
    this.carryK += ((on && this.weaponTpl !== 'purse' ? 1 : 0) - this.carryK) * Math.min(1, dt * (on ? 5 : 26));
    const w = this.carryK < 0.004 ? 0 : this.carryK > 0.996 ? 1 : this.carryK;
    if (!this.weapon) return;
    const sc = this.weapon.scale.x;
    if (cane && this.foreFist) {
      this.foreFist.position.y = CANE_GRIP * w;
      this.weapon.position.set(0, -CANE_GRIP * w * sc, 0).applyQuaternion(this.weapon.quaternion).add(_ikA.set(0, 0, 0.02));
    }
    if (!w) return;
    const ph = this.walkPhase;
    const dir = _ikC;
    const hand = _ikE;
    if (cane) {
      // Высота кисти над землёй и длина трости под ней дают наклон: конец всегда у земли, на ходу — взмах вперёд и опора
      const sw = Math.sin(ph) * run;
      hand.set(0.53, 0.2 + Math.max(0, Math.cos(ph)) * 0.05 * run, 0.3 + sw * 0.08);
      this.reach(this.armR, this.elbowR, hand, w, POLE_R);
      // Рука могла не дотянуться: наклон считается от того места, где кисть на самом деле
      _ikD.set(0, -this.B.fore - 0.07, 0).applyQuaternion(this.elbowR.quaternion);
      _ikD.y -= this.B.upper;
      _ikD.applyQuaternion(this.armR.quaternion).add(this.armR.position);
      const H = this.torsoG.position.y + _ikD.y - 0.03;
      const len = (CANE_GRIP + 0.43) * sc;
      const s = Math.sqrt(Math.max(0.04, len * len - H * H));
      dir.set(-s * 0.5, H, -s * (0.86 + sw * 0.5)).normalize();
    } else {
      hand.set(0.5, 0.14 + Math.cos(ph * 2) * 0.016 * run, 0.36);
      dir.set(0.36, 0.82 + Math.sin(ph) * 0.1 * run, 0.46).normalize();
      this.reach(this.armR, this.elbowR, hand, w, POLE_R);
    }
    const up = _ikA.set(0, 0, 1);
    up.addScaledVector(dir, -up.dot(dir)).normalize();
    _ikM.makeBasis(_ikB.crossVectors(dir, up), dir, up);
    _ikQ.setFromRotationMatrix(_ikM);
    _ikQ2.copy(this.armR.quaternion).multiply(this.elbowR.quaternion).invert();
    _ikQ.premultiply(_ikQ2).multiply(_ikQ2.copy(this.weapon.quaternion).invert());
    this.handR.quaternion.slerp(_ikQ, w);
  }

  /** Наплечники купца: следуют за рукой вполсилы и не проворачиваются вместе с ней. */
  private settleBowls() {
    for (const arm of [this.armL, this.armR])
      for (const o of arm.children) {
        const s = o.userData.bowl as number | undefined;
        if (!s) continue;
        const d = _ikA.set(0, -1, 0).applyQuaternion(arm.quaternion);
        _ikQ.setFromUnitVectors(_ikB.set(0, -1, 0), d);
        _ikQ2.identity().slerp(_ikQ, 0.4);
        o.quaternion.copy(arm.quaternion).invert().multiply(_ikQ2).multiply(_ikQ.setFromAxisAngle(_ikB.set(0, 0, 1), -s * 0.3));
      }
  }

  /** Мимика настоящей головы: моргание, ярость, крик, боль, улыбка; под шлемом уши прижаты. */
  private mimic(dt: number, shut: boolean) {
    const M = this.face!.morphTargetInfluences!;
    const ease = (i: number, to: number, k: number) => (M[i] += (to - M[i]) * Math.min(1, dt * k));
    const A = this.browAnger * (1 - this.browWorry);
    ease(0, shut ? 1 + (HEADS[this.cls]!.open ?? 0) : Math.max(0, 0.1 * A + Math.max(0, -this.gazeCur[1]) * 0.7 - 0.1 * this.browRaise), 34);
    // Волчий взгляд и в покое исподлобья
    ease(1, Math.max(A * 0.8, this.cls === 'werewolf' ? 0.5 * (1 - this.browWorry) : 0), 14);
    // Под бородой и у высокого ворота рот открывается меньше: челюсть не упирается в ткань
    if (this.cls !== 'werewolf') ease(2, this.castS > 0 && this.castT < 0.42 && !shut ? ({ dwarf: 0.45, summoner: 0.45, archer: 0.55 }[this.cls as string] ?? 0.8) : 0, 16);
    ease(3, this.browWorry * 0.85, 22);
    // Купец и в покое добродушно ухмыляется
    ease(4, this.cheerT < 1.6 ? 1 : this.cls === 'trader' ? 0.45 * (1 - A) * (1 - this.browWorry) : 0, 6);
    M[5] = this.earFlag!.visible ? 0 : 1;
  }

  /** Костяная краска призывателя (светлее кожи, поэтому не в рисунке кожи): полосы и точки на лбу. */
  private faceDetails() {
    const cls = this.cls;
    // У настоящей головы морщины, шрамы и краска — в рисунке кожи
    if (cls !== 'summoner' || this.face) return;
    const H = this.head;
    const BONE = 0xe6dcc4;
    const line = (key: string, pts: [number, number][], w: number) => H.add(part(faceRibbon(cls, key, pts, w, 0.0025), BONE, { outline: false, rough: 0.7 }));
    line('p0', [[0, 0.27], [0, 0.13]], 0.016);
    for (const s of [-1, 1]) {
      line(`p1${s}`, [[s * 0.033, 0.26], [s * 0.044, 0.155]], 0.011);
      for (let i = 0; i < 4; i++) {
        const x = s * (0.085 + i * 0.042);
        const y = 0.158 + i * 0.004 - i * i * 0.005;
        H.add(part(G.sphere(0.0075, 6, 4), BONE, { pos: [x, y, faceZ(cls)(x, y)], scale: [1, 1, 0.5], outline: false }));
      }
    }
  }

  /**
   * Мягкий конец головного убора (шляпа мага, кончик капюшона): цепочка костей вверх от головы с опорами в pts
   * (в осях головного убора); вершины меша раздаются костям по высоте (первая кость — голова).
   */
  private hatChain(parent: THREE.Object3D, mesh: THREE.Mesh, pts: [number, number, number][]) {
    const chain: THREE.Object3D[] = [this.head];
    let at: THREE.Object3D = parent;
    let prev = new THREE.Vector3();
    for (const [i, p] of pts.entries()) {
      const pt = new THREE.Vector3(...p);
      const g = new THREE.Group();
      g.userData.anim = true;
      g.position.copy(pt).sub(prev);
      prev = pt;
      at.add(g);
      at = g;
      chain.push(g);
      this.flaps.push({ o: g, kind: 'hat', x: 0, v: 0, z: 0, vz: 0, rx: 0, rz: 0, share: (i + 1) / pts.length, km: 1 - i * 0.2, link: i });
    }
    mesh.userData.chain = chain;
  }

  /** Кость на пружине: группа с опорой в pivot, детали переносятся в неё с сохранением места. */
  private addFlap(parent: THREE.Object3D, pivot: [number, number, number], parts: THREE.Object3D[], kind: 'cape' | 'skirt' | 'beard' | 'plume' | 'hat' | 'sleeve' | 'front' | 'back'): THREE.Group {
    const g = new THREE.Group();
    g.userData.anim = true;
    g.position.set(...pivot);
    parent.add(g);
    for (const o of parts) {
      o.removeFromParent();
      o.position.sub(g.position);
      g.add(o);
    }
    this.flaps.push({ o: g, kind, x: 0, v: 0, z: 0, vz: 0, rx: 0, rz: 0, share: 1, km: 1, link: 0 });
    return g;
  }

  /** Мерка ткани, висящей у ног: длина от опоры, где она в покое сзади или спереди и насколько расходится книзу. */
  private fitOf(at: THREE.Object3D, parts: THREE.Object3D[], front: boolean): Fit {
    this.torsoG.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(this.torsoG.matrixWorld).invert();
    const box = new THREE.Box3(), b = new THREE.Box3(), m = new THREE.Matrix4();
    for (const p of parts) p.traverse((c) => {
      const g = (c as THREE.Mesh).isMesh ? (c as THREE.Mesh).geometry : null;
      if (!g) return;
      if (!g.boundingBox) g.computeBoundingBox();
      box.union(b.copy(g.boundingBox!).applyMatrix4(m.multiplyMatrices(inv, c.matrixWorld)));
    });
    const y = at.position.y, z = front ? at.position.z : -at.position.z;
    const w0 = this.skinB.S(front ? 0 : Math.PI, 0.1) + 0.03 - z;
    const len = Math.max(0.1, y - box.min.y);
    return { y, z, len, w0, k: Math.max(0, (front ? box.max.z : -box.min.z) - z - w0) / len };
  }

  /** Подол ложится на ноги: шагнувшее колено приподнимает перед, отставшая пятка отводит зад — ноги не проходят сквозь ткань. */
  private addCling(g: THREE.Group, parts: THREE.Object3D[]) {
    const b = [0, 1, 2, 3].map(() => {
      const o = new THREE.Group();
      o.userData.anim = true;
      g.add(o);
      return o;
    });
    for (const p of parts) p.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) c.userData.cling = b;
    });
    this.clings.push({ b, at: g, back: this.fitOf(g, parts, false), front: this.fitOf(g, parts, true) });
  }

  /** На какой угол нога отводит ткань с меркой f, висящую на опоре, наклонённой на tilt. */
  private press(f: Fit, leg: THREE.Object3D, knee: THREE.Object3D, tilt: number, front: boolean): number {
    const { thigh, shin, limb } = this.B;
    const a = leg.rotation.x - tilt, b = a + knee.rotation.x;
    const hem = Math.hypot(f.w0 + f.k * f.len, f.len), q = 1 + f.k * f.k;
    let out = 0;
    for (const [t, s, r] of LEG_AT) {
      const z = Math.sin(a) * thigh * t + Math.sin(b) * shin * s;
      const d = Math.cos(a) * thigh * t + Math.cos(b) * shin * s + f.y;
      if (d < 0.04) continue;
      const h = (front ? -z : z) + r * limb - f.z;
      // Ниже подола нога ткани не касается
      const r2 = h * h + d * d;
      const k = Math.min(1, (hem * 1.16 - Math.sqrt(r2)) / (hem * 0.08));
      if (k <= 0 || h <= 0) continue;
      // Точка ткани на том же расстоянии от опоры: насколько её повернуть, чтобы она оказалась за ногой
      const e = f.w0 * f.k;
      const y = Math.max(0, (-e + Math.sqrt(Math.max(0, e * e - q * (f.w0 * f.w0 - r2)))) / q);
      out = Math.max(out, k * (Math.atan2(h, d) - Math.atan2(f.w0 + f.k * y, y)));
    }
    return Math.min(1.25, out);
  }

  /**
   * Гибкая деталь на цепочке из n костей (плащ, длинная борода): опоры через равные доли длины len вниз от
   * pivot. Каждое звено — своя пружина; нижние мягче и отстают — деталь идёт волной.
   */
  private addChain(parent: THREE.Object3D, pivot: [number, number, number], parts: THREE.Mesh[], kind: 'cape' | 'beard', len: number, n = 3, amp = 1) {
    const links: THREE.Group[] = [];
    let at: THREE.Object3D = parent;
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group();
      g.userData.anim = true;
      if (i === 0) g.position.set(...pivot);
      else g.position.set(0, -len / n, 0);
      at.add(g);
      at = g;
      links.push(g);
    }
    for (const o of parts) {
      o.removeFromParent();
      o.position.sub(links[0].position);
      links[0].add(o);
      o.userData.chain = links;
    }
    const shares = n === 2 ? [0.6, 0.4] : [0.42, 0.33, 0.25];
    links.forEach((g, i) => this.flaps.push({ o: g, kind, x: 0, v: 0, z: 0, vz: 0, rx: 0, rz: 0, share: shares[i] ?? 0.2, km: 1 - i * 0.22, link: i, amp }));
    return links;
  }

  /**
   * Всё, что висит ниже пояса на торсе (подол, юбка, кайма, перья, ножны, кисти пояса), качается вместе —
   * одной костью с опорой на поясе.
   */
  private makeSkirtFlap() {
    const T = this.torsoG;
    T.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(T.matrixWorld).invert();
    const box = new THREE.Box3();
    const parts: THREE.Object3D[] = [];
    for (const c of T.children) {
      if (c.userData.anim || c === this.torso || c === this.head || c === this.headgear) continue;
      box.setFromObject(c).applyMatrix4(inv);
      if (box.isEmpty()) continue;
      const cy = (box.min.y + box.max.y) / 2;
      if (cy < -0.03 && box.max.y < 0.16) parts.push(c);
    }
    if (!parts.length) return;
    const g = this.addFlap(T, [0, 0.12, 0], parts, 'skirt');
    // Ткань подола ложится на ноги; ножны, склянки и кисти остаются жёсткими
    const cloth = parts.filter((o) => o.userData.cloth);
    if (cloth.length) this.addCling(g, cloth);
  }

  /** Деталь образа, которая прячется под доспехом из лавки. */
  private baseAdd(to: THREE.Object3D, o: THREE.Object3D) {
    to.add(o);
    this.baseParts.push(o);
    return o;
  }

  /**
   * Маг (по картинке владельца): фиолетовая мантия до пят в золотых звёздах, золотая вышитая кайма по
   * полам, подолу и широким рукавам, длинная белая борода ниже пояса, пышные усы и брови, седые волосы.
   */
  private buildMage() {
    const T = this.torsoG;
    const H = this.head;
    const L = this.B.limb;
    const st = this.B.stout;
    const ROBE = TORSO_COL.mage;
    const GOLDC = 0xe2b54a;
    const GM = { metal: 0.75, rough: 0.35 };
    const cl = clothTex();
    const base = (o: THREE.Object3D, to: THREE.Object3D = T) => this.baseAdd(to, o);
    const star = (size: number) => {
      const k = Math.round(size * 10) / 10;
      return plate(`star5|${k}`, Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        const r = (i % 2 ? 0.4 : 1) * 0.05 * k;
        return [Math.sin(a) * r, Math.cos(a) * r] as [number, number];
      }), 0.006, 0.0015);
    };
    // Мантия до пят: складки, по подолу — широкая золотая кайма
    const rT = 0.3, rB = 0.58, h = 0.82, yc = -0.28;
    const amp = 0.058;
    // Верх юбки повторяет овал талии: круглый стоял вокруг пояса пустым кольцом
    const W: Waist = { key: 'waist|mage', rr: rT, at: (a) => this.skinB.S(a, 0.13) + 0.008 };
    const robe = part(foldedSkirt(W, rB, h, 9, amp), ROBE, { pos: [0, yc, 0], outline: 0.035, map: cl });
    T.add(this.cloth(robe));
    this.trimMeshes.push(robe);
    const top = yc + h / 2, bot = yc - h / 2;
    const BR = { metal: 0.55, rough: 0.42, map: braidTex(), outline: false as const };
    const band = (t0: number, t1: number, a0: number, a1: number, lift = 0.007) => skirtBand(W, rB, h, 9, amp, t0, t1, a0, a1, lift);
    // Кайма подола лежит по складкам; под доспехом из лавки остаётся и берёт его отделку
    for (const [t0, t1] of [[0.885, 0.99], [0.845, 0.86]] as const) {
      const hem = part(band(t0, t1, -Math.PI, Math.PI), GOLDC, { pos: [0, yc, 0], side: THREE.DoubleSide, ...BR });
      T.add(this.cloth(hem));
      this.robeHem.push(hem);
    }
    // Вышитые полосы вдоль распаха спереди
    for (const [p0, p1] of [[0.05, 0.22], [-0.22, -0.05]] as const) base(this.cloth(part(band(0, 0.885, p0, p1), GOLDC, { pos: [0, yc, 0], side: THREE.DoubleSide, ...BR })));
    // Те же полосы на груди
    for (const [x0, x1] of [[0.045, 0.105], [-0.105, -0.045]] as const) base(part(torsoPatch(1, 1.12, st, x0, x1, 0.1, 0.74, 0.013), GOLDC, { ...BR }));
    // Пелерина чародея на плечах: темнее мантии, край фестонами с золотым шнуром, звёзды и застёжка-звезда с камнем
    const GAP = 0.6;
    const man = new THREE.Group();
    man.add(part(leafMantle(0.17, 0.465, 0.24, 9, 0.05, 0, 1, GAP), 0x56329a, { outline: 0.012, map: cl, rough: 0.8 }));
    man.add(part(leafMantle(0.168, 0.452, 0.262, 9, 0.052, 0, 1, GAP), GOLDC, { outline: false, metal: 0.5, rough: 0.42 }));
    if (fine()) {
      for (let i = 0; i < 9; i++) {
        const a = GAP + ((i + 0.5) / 9) * (Math.PI * 2 - GAP * 2);
        for (const [t, k] of [[0.7, i % 2 ? 0.8 : 0.55], [0.42, i % 2 ? 0 : 0.45]] as const) {
          if (!k) continue;
          const p = mantleAt(0.17, 0.465, 0.24, a, t, 0.006), q = mantleAt(0.17, 0.465, 0.24, a, t + 0.08, 0.006);
          const m = part(star(k), GOLDC, { pos: p, rot: [Math.atan2(p[1] - q[1], Math.hypot(q[0], q[2]) - Math.hypot(p[0], p[2])) - Math.PI / 2, a, i * 0.7], outline: false, ...GM });
          m.rotation.order = 'YXZ';
          man.add(m);
        }
      }
      man.add(part(lathe('magemanneck', [[0.178, -0.03], [0.186, -0.012], [0.176, 0.012], [0.16, 0.016]], 26, GAP * 0.9, Math.PI * 2 - GAP * 1.8), GOLDC, { outline: false, ...GM }));
      // Края разреза в золотом шнуре
      for (const e of [GAP, -GAP]) man.add(part(tube(`magemanE${e}`, Array.from({ length: 8 }, (_, i) => mantleAt(0.17, 0.465, 0.24, e, 0.03 + (i / 7) * 0.9, 0.002)), 0.008, 0.008, 6, 20), GOLDC, { outline: false, ...GM }));
    }
    man.position.set(0, 0.835, -0.02);
    man.scale.set(1.02, 1, 0.94);
    base(man);
    this.neckwear.push(man);
    // На поясе — хозяйство чародея: склянки в петлях, свиток и книга заклинаний
    if (fine()) {
      base(this.hang(flask(1, 0x3fd0ff), 0.86, 0.1, 0.075, 0.3));
      base(this.hang(flask(0.95, 0xff5f8a, 'cone'), 1.16, 0.1, 0.075, 0.3));
      base(this.hang(flask(0.9, 0x7dff6a, 'tall'), 1.42, 0.1, 0.07, 0.3));
      for (const q of [0.86, 1.16, 1.42]) base(seat(part(G.torus(0.021, 0.005, Math.PI * 2, 5, 12), 0x5a321c, { rot: [Math.PI / 2, 0, 0], outline: false }), this.skinB, q, 0.118, 0.07));
      const bk = this.hang(tome(0.15, 0.19, 0.055, 0x2f4a9a), -1.72, 0.1, 0.085, 0.3, 0.06);
      base(bk);
      base(this.hang(scroll(0.17, 0.024, 0xb03a5a), -0.72, 0.06, 0.09, 0.3, -0.12));
    }
    // Звёзды по мантии: крупные и мелкие, разбросаны по кругу и высоте
    const rng = (i: number) => ((Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1 + 1) % 1;
    const nStars = fine() ? 60 : 20;
    const placed: THREE.Vector3[] = [];
    for (let i = 0; i < nStars; i++) {
      const a = (i / nStars) * Math.PI * 2 + rng(i) * 0.5;
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.3) continue; // распах спереди
      const y = bot + 0.16 + rng(i + 50) * (h - 0.26);
      // Звезда лежит на самой складке (та же волна, что в foldedSkirt), соседние не накладываются
      const v = (top - y) / h;
      const sp = skirtAt(W, rB, h, 9, amp, a, v, 0.012);
      const r = Math.hypot(sp[0], sp[2]);
      // Звезда на гребне складки, а не в её глубине
      if (skirtWave(a, 9) < 0.1) continue;
      const sz = 0.55 + rng(i + 99) * 0.9;
      const at = new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
      if (placed.some((q) => q.distanceTo(at) < 0.13)) continue;
      placed.push(at);
      const m = part(star(sz), GOLDC, { pos: [Math.sin(a) * r, y, Math.cos(a) * r], rot: [-Math.atan((rB - rT) / h), a, rng(i + 7) * 1.2], outline: false, ...GM });
      m.rotation.order = 'YXZ';
      base(this.cloth(m));
    }
    // Звёзды на спине и на плечах
    for (const [x, y] of [[-0.12, 0.5], [0.14, 0.38], [0.04, 0.27], [-0.15, 0.31], [0.1, 0.6]] as const) {
      const m = part(star(0.7), GOLDC, { pos: [x, y, -torsoFrontZ(x, y, 1, 1.12, st) * 0.9 - 0.01], rot: [0, Math.PI, 0], outline: false, ...GM });
      base(m);
    }
    // Широкие рукава-колокола с золотой каймой и звёздами
    for (const [el, sd] of [
      [this.elbowL, -1],
      [this.elbowR, 1],
    ] as const) {
      const sl: THREE.Object3D[] = [];
      const SL = [0.07 * L, 0.185 * L, 0.24, 5, 0.014] as const;
      const sy = -this.B.fore * 0.25 - 0.12;
      sl.push(base(part(foldedSkirt(...SL), ROBE, { pos: [0, sy, 0], map: cl, outline: 0.012 }), el));
      sl.push(base(part(skirtBand(...SL, 0.72, 0.99, -Math.PI, Math.PI, 0.004), GOLDC, { pos: [0, sy, 0], ...BR }), el));
      if (fine()) sl.push(base(part(skirtBand(...SL, 0.64, 0.67, -Math.PI, Math.PI, 0.004), GOLDC, { pos: [0, sy, 0], outline: false, ...GM }), el));
      for (const a of [0.6, 2.4, 4.2]) sl.push(base(part(star(0.6), GOLDC, { pos: [Math.sin(a * sd) * 0.13 * L, -this.B.fore * 0.25 - 0.09, Math.cos(a * sd) * 0.13 * L], rot: [-0.4, a * sd, 0], outline: false, ...GM }), el));
      // Рукав-колокол на пружине: свисает к земле, когда рука поднята, и отстаёт при взмахе
      this.addFlap(el, [0, -this.B.fore * 0.25, 0], sl, 'sleeve');
    }
    for (const arm of [this.armL, this.armR]) for (const y of [-0.06, -0.18]) base(part(star(0.55), GOLDC, { pos: [0, y, 0.085 * L], outline: false, ...GM }), arm);
    if (!this.face) {
      // Длинная белая борода ниже пояса: тонкая тёмная основа, поверх — волнистые пряди в три слоя внахлёст
      const bW = (t: number) => curve([[0, 0.2], [-0.14, 0.285], [-0.35, 0.3], [-0.6, 0.255], [-0.8, 0.17], [-0.93, 0.085], [-1, 0.03]], -t);
      const beard: THREE.Object3D[] = [part(lathe('mageBeardIn', [[0, 0.02], [0.16, -0.06], [0.235, -0.3], [0.24, -0.7], [0.19, -1.1], [0.11, -1.45], [0.02, -1.66]], 16), 0xb9b4ab, { pos: [0, -0.2, 0.31], rot: [-0.24, 0, 0], scale: [1, 1, 0.42], outline: false, map: hairTex() })];
      const bl: LockSpec[][] = [[], []];
      const rise = 0.2;
      for (const [layer, n0, t0, L] of (fine() ? [[0, 15, 0, 0.98], [1, 13, 0.0, 0.7], [2, 11, 0.26, 0.6], [3, 8, 0.0, 0.42]] : [[0, 9, 0, 1], [3, 6, 0, 0.55]]) as [number, number, number, number][])
        for (let i = 0; i < n0; i++) {
          const u = n0 === 1 ? 0 : (i / (n0 - 1)) * 2 - 1;
          const j = rng(i + layer * 31);
          const t1 = Math.min(1, t0 + L * (1 - 0.3 * Math.abs(u) ** 1.6) * (0.9 + 0.16 * j));
          const pts: [number, number, number][] = [];
          for (let k = 0; k <= 6; k++) {
            const q = k / 6;
            const t = t0 + (t1 - t0) * q;
            const w = bW(t) * (1 + layer * 0.02);
            const sway = 0.018 * Math.sin(q * 7 + i * 2.1 + layer) * Math.sin(q * Math.PI * 0.9);
            // Опоры лежат на передней поверхности бороды; у корня пряди выходят из-под усов и щёк
            const ang = u * (1.32 - 0.25 * q);
            pts.push([Math.sin(ang) * w + sway, -0.2 - t * 1.75 + rise * Math.abs(u) ** 2.2 * (1 - q), 0.31 + Math.cos(ang) * w * 0.5 + layer * 0.012 - 0.12 * Math.abs(u) ** 2 * (1 - q)]);
          }
          bl[(i + layer) % 3 === 0 ? 1 : 0].push({ pts, facing: [Math.sin(u * 1.2) * 0.9, 0.05, 1], w: 0.052 - layer * 0.004 + j * 0.012, thick: 0.85 });
        }
      const tilt = (g: THREE.Mesh) => {
        // Наклон бороды вперёд — вокруг подбородка
        g.position.set(0, 0, 0);
        const e = new THREE.Group();
        e.position.set(0, -0.2, 0.31);
        e.rotation.x = -0.24;
        g.position.set(0, 0.2, -0.31);
        e.add(g);
        return e;
      };
      beard.push(tilt(part(lockBundle(`mageBeardA${bl[0].length}`, bl[0]), 0xffffff, { outline: false, map: hairTex(), rough: 0.7 })));
      beard.push(tilt(part(lockBundle(`mageBeardB${bl[1].length}`, bl[1]), 0xeae5db, { outline: false, map: hairTex(), rough: 0.7 })));
      H.add(...beard);
      // Борода на пружине: на бегу отлетает назад и качается
      this.beardG = this.addFlap(H, [0, -0.18, 0.33], beard, 'beard');
      this.beardY = this.beardG.position.y;
      // Пышные усы: пряди от носа в стороны и вниз, поверх бороды
      const ms: LockSpec[] = [];
      for (const s of [-1, 1])
        for (let i = 0; i < (fine() ? 9 : 5); i++) {
          const o = (i - 4) * 0.011;
          const dz = (i % 2) * 0.012;
          ms.push({ pts: [[s * 0.008, -0.196 + o * 0.5, 0.438 + dz], [s * 0.085, -0.212 + o * 0.9, 0.442 + dz], [s * (0.165 + o * 0.6), -0.275 + o, 0.42 + dz], [s * (0.2 + o * 1.4), -0.4 - rng(i) * 0.05, 0.4 + dz], [s * (0.185 + o * 2), -0.5 - rng(i + 5) * 0.08, 0.41 + dz]], facing: [s * 0.35, 0.25, 1], w: 0.027, thick: 1.1 });
        }
      this.mustache(part(lockBundle(`mageMous${ms.length}`, ms), 0xffffff, { outline: false, map: hairTex(), rough: 0.7 }));
      // Седые волосы до плеч из-под шляпы: два слоя волнистых прядей по бокам и сзади
      const nh: LockSpec[][] = [[], []];
      for (const [layer, n0] of [[0, fine() ? 19 : 11], [1, fine() ? 16 : 8]] as const)
        for (let i = 0; i < n0; i++) {
          const a = Math.PI * (0.31 + (i / (n0 - 1)) * 1.38);
          const [x, z] = [Math.sin(a), Math.cos(a)];
          const j = rng(i + layer * 40);
          const L = (0.62 + 0.14 * j) * (layer ? 0.86 : 1);
          const wv = (q: number) => 0.018 * Math.sin(q * 6 + i * 1.7 + layer * 2);
          const R0 = 0.4 + layer * 0.016;
          const P = (q: number, r: number): [number, number, number] => [x * (R0 + r) * 0.97 + z * wv(q), 0.225 - q * (L * 1.12 - 0.015), z * (R0 + r) * 1.1 - 0.04 - x * wv(q)];
          nh[(i + layer) % 3 ? 0 : 1].push({ pts: [P(0, -0.05), P(0.2, 0.012), P(0.5, 0.012), P(0.75, 0.0), P(1, 0.03 + j * 0.02)], facing: [x, 0.05, z], w: 0.068, thick: 0.55 });
        }
      this.napeHair.push(part(lathe('mageHairIn3', [[0.32, 0.32], [0.362, 0.23], [0.396, 0.09], [0.395, -0.25], [0.37, -0.42], [0.33, -0.5]], 24, Math.PI * 0.33, Math.PI * 1.34), 0xc2bdb2, { pos: [0, 0, -0.04], scale: [0.95, 1, 1.06], outline: false, map: hairTex(), side: THREE.DoubleSide }));
      this.napeHair.push(part(lockBundle(`mageHairA3${nh[0].length}`, nh[0]), 0xfaf7f0, { outline: false, map: hairTex(), rough: 0.7 }));
      this.napeHair.push(part(lockBundle(`mageHairB3${nh[1].length}`, nh[1]), 0xdfd9ce, { outline: false, map: hairTex(), rough: 0.7 }));
      H.add(...this.napeHair);
    }
    // Кустистые белые брови
    this.browPair();
  }

  /**
   * Лучник (по картинке владельца): зелёная туника, кожаный нагрудник со шнуровкой и застёжками-палочками,
   * ремень через грудь и пояс со стальными пряжками, кожаные наплечники с заклёпками, наручи, длинный
   * зелёный плащ, колчан с зигзагом и пёстрым оперением, заплаты на тунике.
   */
  private buildArcher() {
    const T = this.torsoG;
    const H = this.head;
    const L = this.B.limb;
    const LEA = 0x7a4626;
    const LEA_D = 0x5a321c;
    const IRON = 0xaab0b6;
    const IM = { metal: 0.85, rough: 0.3 };
    const keep = (o: THREE.Object3D, to: THREE.Object3D = T) => {
      to.add(o);
      this.trimMeshes.push(o);
      return o;
    };
    const lt = leatherTex();
    // Кожаный нагрудник: от ключиц до пояса, по краю — строчка, посередине — шнуровка и застёжки
    const vest = (v: number) => 0.62 + 0.2 * v ** 2;
    keep(part(this.skinB.skin('archVest', { top: 0.7, low: 0.15, off: 0.016, a0: (v) => -vest(v), a1: (v) => vest(v), nu: 26, nv: 16, rep: [2, 2] }), LEA, { outline: false, map: lt, rough: 0.6 }));
    for (const sd of [-1, 1]) {
      const edge = (k: number) => Array.from({ length: 10 }, (_, i): [number, number] => [sd * (vest(i / 9) - k), 0.7 - (i / 9) * 0.55]);
      keep(part(this.skinB.pipe(`archVestE${sd}`, edge(0), 0.008, 0.018, 26), LEA_D, { outline: false, map: lt }));
      if (fine()) keep(part(this.skinB.pipe(`archVestS${sd}`, edge(0.06), 0.0032, 0.019, 26), 0xd8b478, { outline: false }));
      // Рельефная ветвь с листьями по полям жилета
      if (fine()) for (let i = 0; i < 4; i++) {
        const y = 0.6 - i * 0.115;
        for (const q of [-1, 1]) keep(seat(part(plate('archTool', [[0, 0.03], [0.012, 0.012], [0.012, -0.008], [0, -0.024], [-0.012, -0.008], [-0.012, 0.012]], 0.007, 0.003), 0x9a6236, { outline: false, map: lt }), this.skinB, sd * (0.36 + q * 0.045), y + q * 0.012, 0.018, q * 0.8 + Math.PI));
      }
    }
    for (const y of [0.6, 0.47, 0.34]) {
      const z = this.chestZ(0, y) + 0.024;
      // Застёжка-палочка на двух кожаных петлях
      keep(part(G.cyl(0.013, 0.013, 0.11, 6), 0x8a6a42, { pos: [0, y, z + 0.008], rot: [0, 0, Math.PI / 2], outline: 0.004 }));
      for (const x of [-0.035, 0.035]) keep(part(G.box(0.022, 0.04, 0.012), LEA_D, { pos: [x, y, z], outline: false }));
    }
    // Зелёный ворот-стойка
    keep(part(lathe('archcollar', [[0.15, 0.72], [0.17, 0.78], [0.165, 0.83]], 18, 0.5, Math.PI * 2 - 1.0), TORSO_COL.archer, { side: THREE.DoubleSide, map: clothTex(), outline: 0.012 }));
    // Подол туники до колена: складки, разрезы по бокам, по краю — тесьма и кожаный кант
    const SK = [0.258, 0.375, 0.44, 8, 0.03] as const;
    const gold = 0xd9c46a;
    for (const ph of [0, Math.PI]) {
      const sk = new THREE.Group();
      const [e0, e1] = [ph - 1.36, ph + 1.36];
      sk.add(part(skirtBand(...SK, 0, 1, e0, e1, 0), TORSO_COL.archer, { map: clothTex(), outline: false }));
      sk.add(part(skirtBand(...SK, 0, 1, e1, e0, -0.006), 0x3f6a2c, { map: clothTex(), outline: false }));
      sk.add(part(skirtBand(...SK, 0.955, 1, e0, e1, 0.005), LEA, { map: lt, outline: false }));
      if (fine()) {
        sk.add(part(skirtBand(...SK, 0.855, 0.935, e0, e1, 0.004), gold, { map: braidTex(), outline: false, metal: 0.35, rough: 0.5 }));
        for (const e of [e0, e1]) sk.add(part(tube(`archslit${e.toFixed(2)}`, Array.from({ length: 9 }, (_, i) => skirtAt(...SK, e, i / 8, 0.002)), 0.007, 0.007, 5, 16), LEA, { outline: false, map: lt }));
      }
      sk.position.y = -0.1;
      sk.scale.set(1.02, 1, 0.87);
      keep(this.cloth(sk));
    }
    keep(part(block(0.09, 0.08, 0.012, 0.003), 0x8a5a32, { pos: [0.12, -0.12, 0.288], rot: [-0.3, 0.35, 0.15], outline: false, map: lt }));
    if (fine()) for (let i = 0; i < 4; i++) keep(part(G.box(0.022, 0.005, 0.004), 0xd8c08a, { pos: [0.08 + i * 0.026, -0.08 - (i % 2) * 0.006, 0.299 + i * 0.006], rot: [-0.3, 0.35, 0.15 + 1.2], outline: false }));
    // Наплечники: два слоя кожи внахлёст с заклёпками по краю
    for (const [arm, sd] of [
      [this.armL, -1],
      [this.armR, 1],
    ] as const) {
      // Под листьями пелерины — две кожаные ламы с тиснёным краем
      for (let i = 0; i < 2; i++) keep(part(pauldronLame(0.142 - i * 0.02, 0.15 - i * 0.02, 0.1), i ? LEA_D : LEA, { pos: [sd * 0.008, -0.03 - i * 0.07, 0], rot: [0, sd > 0 ? 0 : Math.PI, 0], outline: 0.008, map: lt, rough: 0.6 }), arm);
      if (fine()) for (let i = -2; i <= 2; i++) keep(part(G.sphere(0.0095, 6, 4), IRON, { pos: [sd * Math.cos(i * 0.5) * 0.138, -0.185, Math.sin(i * 0.5) * 0.138], outline: false, ...IM }), arm);
    }
    // Длинный зелёный плащ от плеч почти до пят: плечи накрыты пелериной капюшона
    const CP = { wrap: 0.17, folds: 5, amp: 0.045, flare: 0.5, lift: 0.18 };
    const cloak = part(cape(0.62, 1.5, CP), 0x4f7a3a, { pos: [0, 0.74, -0.2], outline: 0.014, map: clothTex(), rough: 0.9 });
    const cloth = [keep(cloak) as THREE.Mesh];
    if (fine()) {
      // Вышитая кайма по подолу плаща и тонкий шнур над ней
      cloth.push(keep(part(cape(0.622, 1.5, { ...CP, v0: 0.905, v1: 0.965 }), gold, { pos: [0, 0.74, -0.206], outline: false, map: braidTex(), metal: 0.35, rough: 0.5 })) as THREE.Mesh);
      cloth.push(keep(part(cape(0.622, 1.5, { ...CP, v0: 0.975, v1: 1.002 }), LEA, { pos: [0, 0.74, -0.206], outline: false, map: lt })) as THREE.Mesh);
    }
    // Плащ — на цепочке пружин: развевается на бегу волной
    this.addChain(T, [0, 0.74, -0.2], cloth, 'cape', 1.5, 3);
    // Пелерина капюшона на плечах: два яруса листьев, нижний темнее; у горла — застёжка-листок
    if (fine()) {
      const man = new THREE.Group();
      man.add(part(leafMantle(0.19, 0.47, 0.27, 13, 0.1, 0.5), 0x3c6228, { outline: 0.008, map: clothTex(), rough: 0.9 }));
      man.add(part(leafMantle(0.185, 0.44, 0.19, 13, 0.085, 0), 0x57863f, { pos: [0, 0.012, 0], outline: 0.008, map: clothTex(), rough: 0.9 }));
      man.position.set(0, 0.85, -0.035);
      man.scale.set(1.02, 1, 0.96);
      keep(man);
      this.neckwear.push(man);
      const clasp = new THREE.Group();
      const leaf: [number, number][] = [[0, 0.062], [0.026, 0.034], [0.034, 0], [0.024, -0.034], [0, -0.05], [-0.024, -0.034], [-0.034, 0], [-0.026, 0.034]];
      for (const r of [-0.95, 0.95, 0]) {
        const lf = new THREE.Group();
        lf.add(part(plate('archclasp', leaf, 0.012, 0.005), r ? 0xb9923e : 0xe0bd5a, { pos: [0, r ? 0.02 : 0.0, r ? 0 : 0.008], outline: false, metal: 0.85, rough: 0.3 }));
        lf.rotation.z = r + Math.PI;
        clasp.add(lf);
      }
      clasp.add(bead(0.015, 0x7dff6a, [0, 0.012, 0.022], 0.6));
      clasp.position.set(0, 0.79, 0.325);
      clasp.rotation.x = -0.7;
      keep(clasp);
      this.neckwear.push(clasp);
    }
    // Колчан: кожаный тубус с зигзагом по устью и стрелами с оранжево-зелёным оперением
    const quiver = new THREE.Group();
    quiver.add(part(lathe('quiver', [[0, -0.292], [0.07, -0.292], [0.085, -0.28], [0.1, -0.24], [0.105, 0.2], [0.118, 0.27], [0.115, 0.29]], 14), LEA, { outline: 0.02, map: lt, side: THREE.DoubleSide }));
    quiver.add(part(lathe('quivertop', [[0.118, 0.12], [0.122, 0.27]], 14), LEA_D, { outline: false, map: lt, side: THREE.DoubleSide }));
    for (let i = 0; i < 7; i++) {
      const a = -1.2 + i * 0.4;
      quiver.add(part(G.box(0.012, 0.09, 0.008), 0xd8b070, { pos: [Math.sin(a) * 0.124, 0.195, Math.cos(a) * 0.124], rot: [0, a, i % 2 ? 0.6 : -0.6], outline: false }));
    }
    for (const y of [-0.2, 0.0]) quiver.add(part(G.torus(0.106, 0.012, Math.PI * 2, 4, 16), LEA_D, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
    const fl = [0xf07a28, 0x4aa838, 0xf07a28, 0x4aa838, 0xf2a040, 0x5ab848];
    for (let i = 0; i < (fine() ? 5 : 3); i++) {
      const a = new THREE.Group();
      a.add(part(G.cyl(0.01, 0.01, 0.4, 4), 0xb8885a, { outline: false }));
      for (const r of [0, Math.PI * 0.66, Math.PI * 1.33]) a.add(part(plate('fletch2', [[0, 0], [0.04, 0.03], [0.042, 0.12], [0.012, 0.16], [0, 0.17]], 0.004, 0.001), fl[i], { pos: [0, 0.07, 0], rot: [0, r, 0], outline: false }));
      a.add(part(G.cyl(0.013, 0.013, 0.02, 5), 0x3a2414, { pos: [0, 0.21, 0], outline: false }));
      const ang = (i / 5) * Math.PI * 2;
      a.position.set(Math.cos(ang) * 0.045, 0.33 + (i % 2) * 0.04, Math.sin(ang) * 0.045);
      a.rotation.set(Math.sin(ang) * 0.14, 0, -Math.cos(ang) * 0.14);
      quiver.add(a);
    }
    quiver.rotation.set(-0.12, 0, -0.55);
    T.add(quiver);
    this.quiver = quiver;
    // Наручи до локтя: кожа, заклёпки, шнуровка
    for (const el of [this.elbowL, this.elbowR]) {
      el.add(part(lathe('archbracer', [[0.062 * L, -0.25], [0.07 * L, -0.21], [0.078 * L, -0.06], [0.082 * L, -0.02]], 12), LEA, { outline: 0.01, map: lt }));
      for (const y of [-0.06, -0.2]) el.add(part(G.torus(0.075 * L, 0.008, Math.PI * 2, 4, 14), LEA_D, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
      for (const y of [-0.09, -0.17]) el.add(part(G.sphere(0.012, 6, 4), IRON, { pos: [0.074 * L, y, 0.012], outline: false, ...IM }));
      if (fine()) for (const y of [-0.1, -0.14, -0.18]) el.add(part(G.box(0.05, 0.006, 0.008), 0x3a2414, { pos: [0, y, 0.077 * L], rot: [0, 0, y * 6], outline: false }));
    }
    // Охотничий нож на поясе
    const knife = new THREE.Group();
    knife.add(part(G.box(0.05, 0.16, 0.03), LEA_D, { outline: 0.008, map: lt }));
    knife.add(part(G.cyl(0.014, 0.014, 0.08, 6), 0x6a4428, { pos: [0, 0.12, 0], outline: false }));
    knife.add(part(G.box(0.06, 0.012, 0.024), IRON, { pos: [0, 0.08, 0], outline: false, ...IM }));
    knife.position.set(0.25, 0.02, 0.17);
    knife.rotation.set(0.1, 0.7, 0.25);
    T.add(knife);
    // Чёлка из-под капюшона, хмурые брови, сжатые губы
    if (!this.face) {
      // Чёлка прядями, косо набок, и пряди у висков до скул
      const fr: LockSpec[] = [];
      for (let i = 0; i < 7; i++) {
        const t = i / 6 - 0.5;
        const x = t * 0.5;
        const z = 0.33 - t * t * 0.35;
        fr.push({ pts: [[x, 0.36, z - 0.06], [x + 0.03, 0.3, z + 0.03], [x + 0.07 + t * 0.04, 0.17 - (i % 2) * 0.03, z + 0.04]], facing: [t, 0.3, 1], w: 0.06, thick: 0.7 });
      }
      for (const sd of [-1, 1]) for (let i = 0; i < 2; i++) fr.push({ pts: [[sd * (0.3 - i * 0.03), 0.22, 0.2 + i * 0.04], [sd * (0.35 - i * 0.03), 0.05, 0.22 + i * 0.04], [sd * (0.33 - i * 0.04), -0.12 - i * 0.04, 0.22 + i * 0.03]], facing: [sd, 0, 0.6], w: 0.055, thick: 0.6 });
      this.fringe = part(fine() ? lockBundle('archFringe', fr) : G.box(0.4, 0.08, 0.05), 0x5a3420, { outline: 0.006, map: hairTex(), ...(fine() ? {} : { pos: [0, 0.26, 0.33] as [number, number, number] }) });
      H.add(this.fringe);
    }
    this.browPair(0x4a2a18, 0.028, 0.03, 0.05, 0.16);
  }

  /** Вороний клинок: тёмная кожа и сталь, перья в волосах, сложенные крылья, синее пламя на клинках. */
  private buildHunter() {
    const T = this.torsoG;
    // Брови хмурые
    this.browPair();
    // Кожаный жилет поверх серой рубахи: выкроен из формы торса — от пояса до плеч, V-вырез на груди
    const st = this.B.stout;
    const JK: [number, number, number] = [1.05, 1, 1.08];
    const vcut = (x: number, y: number) => y > 0.47 && Math.abs(x) < (y - 0.47) * 0.85 + 0.012;
    const Jz = (x: number, y: number) => torsoFrontZ(x, y, 1, 1.12, st) * JK[2];
    const lt = leatherTex();
    const JC = 0x363b4a;
    const BLUE = 0x35509a;
    if (fine()) {
      const jg = clipTris(`dhJerkin${st}`, torsoShape(1, 1.12, st, 0), (x, y, z) => y > 0.09 && y < 0.705 && !(z > 0 && vcut(x, y)));
      this.baseAdd(T, part(jg, JC, { scale: JK, outline: 0.014, map: lt, rough: 0.55, side: THREE.DoubleSide }));
      // Синий кант по вырезу и вертикальные швы по бокам груди
      for (const sd of [-1, 1]) {
        const vx = (y: number) => sd * ((y - 0.47) * 0.85 + 0.012);
        this.baseAdd(T, part(surfRibbon(`dhV${sd}${st}`, [[vx(0.475), 0.475], [vx(0.705), 0.705]], 0.022, Jz, 0.004, 10), BLUE, { outline: false, map: lt }));
        this.baseAdd(T, part(surfRibbon(`dhSeam${sd}${st}`, [[sd * 0.2, 0.12], [sd * 0.19, 0.4], [sd * 0.21, 0.62]], 0.008, Jz, 0.003, 12), 0x1c1d22, { outline: false }));
        if (finest())
          for (let i = 0; i < 9; i++) {
            const y = 0.14 + i * 0.055;
            const x = sd * (0.2 + (y > 0.4 ? (y - 0.4) * 0.09 : -0.0)) - sd * 0.016;
            this.baseAdd(T, part(G.box(0.004, 0.018, 0.003), 0x5a564e, { pos: [x, y, Jz(x, y) + 0.003], outline: false }));
          }
      }
      // Стёганый живот: горизонтальные простроченные валики
      for (const y of [0.16, 0.22, 0.28]) this.baseAdd(T, part(surfRibbon(`dhQ${y}${st}`, [[-0.2, y], [0.2, y]], 0.01, Jz, 0.006, 24), 0x22242e, { outline: false }));
      // Высокий ворот жилета сзади и по бокам (спереди — вырез)
      const col = (u: number, v: number, o = 0): [number, number, number] => {
        const a = 0.66 + u * (Math.PI * 2 - 1.32);
        const h = 0.03 + 0.12 * Math.min(1, Math.sin(u * Math.PI) * 2.6) ** 0.7;
        const r = 0.2 + 0.034 * v * v + o;
        return [Math.sin(a) * r * 1.06, 0.7 + v * h, Math.cos(a) * r];
      };
      this.baseAdd(T, part(sheet('dhJcollar2', fine() ? 36 : 18, 4, (u, v) => col(u, 1 - v), [3, 0.6]), JC, { side: THREE.DoubleSide, map: lt, outline: false }));
      this.baseAdd(T, part(tube('dhJcollarE', Array.from({ length: 25 }, (_, i) => col(i / 24, 1, 0.001)), 0.008, 0.008, 4, 40), 0x3350a0, { outline: false }));
    }
    // Знак на груди: овальная пластина с серебряным вороном и светящимся камнем
    const z0 = fine() ? Jz(0, 0.44) + 0.004 : torsoFrontZ(0, 0.44, 1, 1.12, st);
    this.baseAdd(T, part(G.sphere(0.1, 16, 10), 0x2c3f78, { pos: [0, 0.44, z0 - 0.004], scale: [0.82, 1.15, 0.22], outline: 0.012, rough: 0.5 }));
    this.baseAdd(T, part(G.torus(0.098, 0.012, Math.PI * 2, 4, 20), 0x2a2c34, { pos: [0, 0.44, z0 + 0.012], scale: [0.82, 1.15, 1], outline: false, metal: 0.7 }));
    for (const a of [-0.55, 0, 0.55]) this.baseAdd(T, part(plate('dhQuill', QUILL_MARK, 0.008, 0.002), a ? 0xb4c0d8 : 0xe0e6f2, { pos: [0, 0.402, z0 + (a ? 0.015 : 0.02)], rot: [0, 0, a], outline: false, metal: 0.8, rough: 0.3 }));
    const pupil = new THREE.Mesh(G.sphere(0.014, 8, 6), toon(RAVEN, { emissive: RAVEN, emissiveIntensity: 1 }));
    pupil.position.set(0, 0.375, z0 + 0.02);
    this.baseAdd(T, pupil);
    this.classGlow.push(pupil);
    // Ремни-портупея крест-накрест по поверхности жилета: заклёпки, пряжки у пояса
    if (fine()) {
      for (const sd of [-1, 1]) {
        const pts: [number, number][] = [[sd * 0.25, 0.7], [sd * 0.08, 0.5], [-sd * 0.1, 0.3], [-sd * 0.24, 0.13]];
        this.baseAdd(T, part(surfRibbon(`dhStrap${sd}${st}`, pts, 0.05, Jz, 0.01, 18), 0x24262e, { outline: 0.008, map: lt }));
        this.baseAdd(T, part(surfRibbon(`dhStrapE${sd}${st}`, pts, 0.056, Jz, 0.007, 18), 0x24346a, { outline: false }));
        for (const t of [0.12, 0.3, 0.7, 0.88]) {
          const i = Math.min(2, Math.floor(t * 3));
          const k = t * 3 - i;
          const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k;
          const y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k;
          this.baseAdd(T, part(G.sphere(0.012, 6, 4), 0xb8bec8, { pos: [x, y, Jz(x, y) + 0.016], outline: false, metal: 0.9 }));
        }
        // Пряжка: рамка и язычок
        const bx = -sd * 0.2;
        const by = 0.17;
        const bz = Jz(bx, by) + 0.018;
        this.baseAdd(T, part(G.torus(0.026, 0.006, Math.PI * 2, 4, 4), 0xb8bec8, { pos: [bx, by, bz], rot: [0, 0, Math.PI / 4], scale: [1, 1.3, 1], outline: false, metal: 0.9, rough: 0.3 }));
        this.baseAdd(T, part(G.box(0.006, 0.04, 0.006), 0xb8bec8, { pos: [bx, by, bz + 0.004], rot: [0, 0, sd * 0.6], outline: false, metal: 0.9 }));
      }
    } else for (const a of [-0.55, 0.55]) this.baseAdd(T, part(G.box(0.055, 0.62, 0.03), 0x24262e, { pos: [0, 0.4, z0 - 0.02], rot: [0, 0, a], outline: 0.01, map: leatherTex() }));
    // Наплечники: тёмная сталь с серебряным кантом и перьями
    for (const sd of [-1, 1]) {
      const cap = new THREE.Group();
      cap.position.set(sd * 0.335, 0.6, 0);
      cap.rotation.z = -sd * 0.34;
      cap.add(part(shellDome(0.168, 0.02, 0.02), 0x484d5a, { scale: [1.12, 0.95, 1.08], outline: 0.018, metal: 0.7, rough: 0.35, map: metalTex() }));
      cap.add(part(G.torus(0.17, 0.0095, Math.PI * 2, 6, 28), 0x9fb0d0, { metal: 0.85, rough: 0.28, rot: [Math.PI / 2, 0, 0], scale: [1.13, 1.09, 1], outline: false }));
      if (fine()) cap.add(part(rivetRing(0.168, 8, 0.01, Math.PI * 1.2, (sd > 0 ? Math.PI / 2 : -Math.PI / 2) - Math.PI * 0.6), 0xb8c4dc, { pos: [0, 0.034, 0], scale: [1.12, 1, 1.08], outline: false }));
      // Перья ложатся черепицей из-под стального канта вниз по плечу, над ними — ребро и чеканное перо
      for (const [row, n] of fine() ? [[0, 6], [1, 5]] as const : [[0, 3]] as const)
        for (let i = 0; i < n; i++) {
          const a = (i - (n - 1) / 2) * (row ? 0.5 : 0.46);
          const h = new THREE.Group();
          h.rotation.y = (sd * Math.PI) / 2 - sd * a;
          h.add(part(featherGeo(row ? 0.2 : 0.27, 0.046, -0.06, 4), row ? (i % 2 ? 0x3d5594 : 0x304474) : i % 2 ? 0x232b46 : 0x2c375a, { pos: [0, row ? 0.012 : 0.0, row ? 0.186 : 0.174], rot: [Math.PI - (row ? 0.34 : 0.26), 0, 0], outline: false, side: THREE.DoubleSide, map: plumeTex(), rough: 0.42, metal: 0.25 }));
          cap.add(h);
        }
      const rib: [number, number, number][] = Array.from({ length: 9 }, (_, i) => { const q = 0.1 + (i / 8) * (Math.PI - 0.2); return [0, Math.sin(q) * 0.162, Math.cos(q) * 0.184]; });
      if (fine()) for (const x of [-0.05, 0.05]) cap.add(part(tube('dhpdrib', rib, 0.0055, 0.0055, 5, 20), 0x7f8fb4, { pos: [x + sd * 0.03, -0.006, 0], outline: false, metal: 0.85, rough: 0.3 }));
      T.add(cap);
      this.trimMeshes.push(cap);
      for (let i = 0; i < 2; i++) {
        const lame = part(pauldronLame(0.165 - i * 0.02, 0.17 - i * 0.02, 0.085), i ? 0x3a3f4b : 0x444957, { pos: [sd * 0.01, 0.018 - i * 0.06, 0], rot: [0, sd > 0 ? 0 : Math.PI, 0], outline: 0.01, metal: 0.7, rough: 0.38, map: metalTex() });
        (sd > 0 ? this.armR : this.armL).add(lame);
        this.trimMeshes.push(lame);
      }
    }
    // Рваная набедренная повязка с синей каймой
    for (const a of [-0.5, 0, 0.5]) {
      if (fine()) {
        this.baseAdd(T, part(cape(0.15, 0.34, { wrap: -0.02, folds: 1, amp: 0.015, flare: 0.15, lift: -0.04 }), 0x3c404c, { pos: [Math.sin(a) * 0.3, 0.08, Math.cos(a) * 0.27], rot: [-0.12, a + Math.PI, 0], outline: 0.01, map: clothTex() }));
        this.baseAdd(T, part(cape(0.15, 0.34, { wrap: -0.02, folds: 1, amp: 0.015, flare: 0.15, lift: -0.04, v0: 0.9, v1: 1 }), 0x35509a, { pos: [Math.sin(a) * 0.302, 0.08, Math.cos(a) * 0.272], rot: [-0.12, a + Math.PI, 0], outline: false }));
      } else this.baseAdd(T, part(G.box(0.15, 0.3, 0.03), 0x3c404c, { pos: [Math.sin(a) * 0.3, -0.08, Math.cos(a) * 0.27], rot: [0.12, a, 0], outline: 0.012 }));
    }
    // Стальные браслеты на плечах с тлеющей синей бороздкой
    for (const arm of [this.armL, this.armR]) {
      arm.add(part(lathe('dharmcuff', [[0.086, -0.252], [0.096, -0.248], [0.098, -0.226], [0.092, -0.221], [0.092, -0.209], [0.098, -0.204], [0.1, -0.182], [0.09, -0.178]], 22), 0x474d5c, { outline: false, metal: 0.75, rough: 0.32, map: metalTex() }));
      const band = new THREE.Mesh(G.torus(0.093, 0.0045, Math.PI * 2, 5, 22), toon(RAVEN, { emissive: RAVEN, emissiveIntensity: 0.8 }));
      band.position.y = -0.215;
      band.rotation.x = Math.PI / 2;
      arm.add(band);
    }
    for (const elbow of [this.elbowL, this.elbowR]) {
      this.baseAdd(elbow, part(lathe('dhbracer', [[0.06, -0.24], [0.068, -0.2], [0.074, -0.06], [0.07, -0.04]], 12), 0x2a2c34, { outline: 0.012, map: leatherTex() }));
      // Костяные шипы-лезвия на наруче
      for (let i = 0; i < 3; i++) this.baseAdd(elbow, part(G.cone(0.016, 0.07, 5), 0xd8d2c8, { pos: [0, -0.08 - i * 0.055, -0.07], rot: [-1.9, 0, 0], outline: 0.006 }));
    }
    if (fine()) {
      // Полы из длинных перьев сзади и на бёдрах, поверх — кожаные набедренники с синим кантом и стальной накладкой
      for (const [row, n, len, w] of [[0, 9, 0.46, 0.062], [1, 8, 0.3, 0.056]] as const)
        for (let i = 0; i < n; i++) {
          const a = Math.PI + (i - (n - 1) / 2) * (row ? 0.34 : 0.33);
          const f = part(featherGeo(len, w, 0.05, 5), row ? (i % 2 ? 0x34497f : 0x2a3558) : i % 2 ? 0x1e2438 : 0x262f4c, { outline: false, side: THREE.DoubleSide, map: plumeTex(), rough: 0.42, metal: 0.25 });
          const h = new THREE.Group();
          h.add(f);
          f.rotation.x = Math.PI;
          f.rotation.z = (i - (n - 1) / 2) * -0.03;
          this.hang(h, a, 0.085 + row * 0.01, 0.02 + row * 0.014, 0.16 - row * 0.02);
          this.baseAdd(T, h);
        }
      for (const sd of [-1, 1]) {
        const ts = new THREE.Group();
        const o: [number, number][] = [[-0.075, 0], [0.075, 0], [0.088, -0.12], [0.06, -0.21], [0, -0.265], [-0.06, -0.21], [-0.088, -0.12]];
        ts.add(part(plate('dhTassetB', o.map(([x, y]) => [x * 1.13, y * 1.05 + 0.004] as [number, number]), 0.01, 0.003), BLUE, { pos: [0, 0, -0.006], outline: false, map: lt }));
        ts.add(part(plate('dhTasset', o, 0.018, 0.006), JC, { outline: false, map: lt, rough: 0.55 }));
        ts.add(part(plate('dhTassetM', [[0, -0.05], [0.028, -0.085], [0.034, -0.13], [0.022, -0.185], [0, -0.225], [-0.022, -0.185], [-0.034, -0.13], [-0.028, -0.085]], 0.012, 0.005), 0x5b6680, { pos: [0, 0, 0.012], outline: false, metal: 0.8, rough: 0.3, map: metalTex() }));
        ts.add(part(G.box(0.006, 0.16, 0.008), 0xaebad4, { pos: [0, -0.137, 0.02], outline: false, metal: 0.85, rough: 0.3 }));
        for (const [x, y] of [[-0.05, -0.03], [0.05, -0.03]] as const) ts.add(part(G.halfSphere(0.0115), 0xb8bec8, { pos: [x, y, 0.009], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.9, rough: 0.3 }));
        this.hang(ts, sd * 1.36, 0.09, 0.032, 0.14);
        this.baseAdd(T, ts);
      }
      // Метательные ножи на бедре
      const lx = 0.112 * this.B.limb;
      for (const y of [-0.1, -0.24]) this.baseAdd(this.legR, part(lathe(`dhThigh${y}`, [[0.101, -0.014], [0.108, -0.01], [0.108, 0.01], [0.101, 0.014]], 20), 0x24262e, { pos: [0, y, 0], scale: this.B.limb * (y < -0.2 ? 0.92 : 1.03), outline: false, map: lt }));
      for (const [i, a] of [1.25, 1.75].entries()) {
        const k = sheathKnife(0.16, 0x2a2d38, 0x8e9cba, 0x22252e);
        k.position.set(Math.sin(a) * (lx + 0.012), -0.1 - i * 0.005, Math.cos(a) * (lx + 0.012));
        k.rotation.set(0.04, a, 0, 'YXZ');
        this.baseAdd(this.legR, k);
      }
    }
    // Сложенные вороновы крылья за спиной
    const fw = (this.foldWings = new THREE.Group());
    fw.userData.anim = true;
    for (const sd of [-1, 1]) {
      const w = new THREE.Group();
      // Зеркалит внутренняя группа: у кости отрицательного масштаба быть не должно
      const m = new THREE.Group();
      w.add(m);
      foldedWing(m);
      m.scale.set(sd * 1.05, 0.95, 1.05);
      w.position.set(sd * 0.1, 0.66, -0.27);
      w.rotation.set(0.18, sd * -0.25, sd * -0.08);
      // Каждое крыло — своя кость: в покое чуть подрагивает, на бегу прижимается и подпрыгивает
      w.userData.anim = true;
      this.foldW.push(w);
      fw.add(w);
    }
    T.add(fw);
    // Облик ворона: раскрытые крылья, высокий хохолок и кольцо синего пламени (клюва нет — просьба владельца)
    this.demonG.userData.anim = true;
    for (const s of [-1, 1]) {
      const wing = new THREE.Group();
      wing.userData.anim = true;
      const wm = new THREE.Group();
      openWing(wm);
      wm.scale.set(s * 1.2, 1.2, 1.2);
      wing.add(wm);
      wing.position.set(s * 0.1, 0.5, -0.24);
      this.wings.push(wing);
      this.demonTorso.add(wing);
    }
    const flame = groundFire('raven');
    flame.position.y = 0.06;
    this.demonG.add(flame);
    featherCrest(this.demonHead, true);
    this.demonG.visible = false;
    // Кольцо лежит на земле: на корпусе оно наклонялось бы вместе с героем и уходило под землю
    this.root.add(this.demonG);
    for (const g of [this.demonTorso, this.demonHead]) {
      g.userData.anim = true;
      g.visible = false;
    }
    this.torsoG.add(this.demonTorso);
    this.head.add(this.demonHead);
  }

  /** Призыватель: перья, раскраска, меховая накидка, бусы из клыков, парящие огоньки духов. */
  /**
   * Призыватель (по картинке владельца): тёмная ряса до пят, остроконечный капюшон, пышная накидка из
   * фиолетовых перьев на плечах и перьевые полы поверх рясы, верёвочный пояс с узлом, светящиеся глаза,
   * короткая седая борода, фиолетовые обмотки на запястьях.
   */
  private buildSummoner() {
    const T = this.torsoG;
    const H = this.head;
    const L = this.B.limb;
    const ROBE = TORSO_COL.summoner;
    const FEATH = [0x8a4ccc, 0xa46ae0, 0x7440b4];
    const ROPE = 0xc8b48a;
    const cl = clothTex();
    // Ряса до пят со складками
    const rT = 0.3, rB = 0.56, h = 0.82, yc = -0.28;
    const amp = 0.058;
    const W: Waist = { key: 'waist|summoner', rr: rT, at: (a) => this.skinB.S(a, 0.13) + 0.008 };
    const robe = part(foldedSkirt(W, rB, h, 8, amp), ROBE, { pos: [0, yc, 0], outline: 0.035, map: cl });
    T.add(this.cloth(robe));
    this.trimMeshes.push(robe);
    const top = yc + h / 2;
    const R = (a: number, y: number) => skirtR(W, rB, a, (top - y) / h);
    const base = (o: THREE.Object3D, to: THREE.Object3D = T) => this.baseAdd(to, o);
    // Перо: вытянутый лист с острым концом и средней жилкой; растёт из основания (y = 0) вверх
    const feather = (len: number, w: number) => fine() ? featherGeo(len, w, 0.12, 4) : plate(`sumfeather|${len}|${w}`, [[0, 0], [w * 0.6, len * 0.12], [w, len * 0.45], [w * 0.75, len * 0.75], [w * 0.25, len * 0.95], [0, len], [-w * 0.2, len * 0.9], [-w * 0.7, len * 0.72], [-w, len * 0.45], [-w * 0.6, len * 0.12]], 0.014, 0.004);
    const ring = (n: number, r: number | ((a: number) => number), y: number, tilt: number | ((a: number) => number), len: number, w: number, a0 = 0, a1 = Math.PI * 2, skipFront = 0, sz = [1, 1, 1], skipBack = 0) => {
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * (i + 0.5)) / n;
        const aa = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
        if ((skipFront && aa < skipFront) || (skipBack && aa > Math.PI - skipBack)) continue;
        const g = new THREE.Group();
        g.rotation.y = a;
        const k = 0.85 + ((i * 37) % 7) * 0.05;
        const f = part(feather(Math.round(len * k * 100) / 100, w), FEATH[i % 3], { pos: [0, y, typeof r === 'number' ? r : r(a)], rot: [typeof tilt === 'number' ? tilt : tilt(a), 0, ((i % 3) - 1) * 0.12], scale: sz as [number, number, number], outline: fine() ? false : 0.008, rough: 0.7, ...(fine() ? { map: plumeTex() } : {}) });
        g.add(f);
        base(y < 0.1 ? this.cloth(g) : g);
      }
    };
    if (fine()) {
      // Кайма подола (широкая фиолетовая полоса и тонкая светлая строчка над ней) и полоса распаха спереди —
      // лентами по тем же складкам, что и ряса
      const P = { pos: [0, yc, 0] as [number, number, number], outline: false as const, map: cl };
      base(this.cloth(part(skirtBand(W, rB, h, 8, amp, 0.885, 1, -Math.PI, Math.PI), 0x55306f, P)));
      base(this.cloth(part(skirtBand(W, rB, h, 8, amp, 0.845, 0.862, -Math.PI, Math.PI), 0x9a6ac8, P)));
      base(this.cloth(part(skirtBand(W, rB, h, 8, amp, 0, 0.885, -0.07, 0.07), 0x55306f, P)));
      for (const a of [-0.075, 0.075]) base(this.cloth(part(skirtBand(W, rB, h, 8, amp, 0, 0.862, a - 0.008, a + 0.008, 0.008), 0x9a6ac8, P)));
      // Ожерелье шамана: шнур по груди, клыки и фиолетовый камень-подвеска
      const st = this.B.stout;
      const fz = (x: number, y: number) => torsoFrontZ(x, y, 1, 1.12, st);
      const pts: [number, number, number][] = [];
      for (let i = 0; i <= 10; i++) {
        const u = i / 10 - 0.5;
        const x = u * 0.3, y = 0.6 + Math.abs(u) * Math.abs(u) * 0.48;
        pts.push([x, y, fz(x, y) + 0.012]);
      }
      base(part(tube('sumNeck', pts, 0.008, 0.008, 5, 20), 0x3a2a1e, { outline: false }));
      for (const i of [2, 3, 4, 6, 7, 8]) {
        const [x, y, z] = pts[i];
        base(part(G.cone(0.014, 0.06, 6), 0xece2c8, { pos: [x, y - 0.03, z + 0.006], rot: [Math.PI, 0, x * 1.2], outline: 0.004 }));
      }
      const [gx, gy, gz] = pts[5];
      base(part(G.sphere(0.028, 10, 8), 0xa050e8, { pos: [gx, gy - 0.035, gz + 0.012], scale: [1, 1.25, 0.7], outline: 0.006, emissive: 0x7a30c0, emissiveIntensity: 0.6 }));
      base(part(G.torus(0.03, 0.006, Math.PI * 2, 4, 12), 0xc8b48a, { pos: [gx, gy - 0.035, gz + 0.01], scale: [1, 1.25, 1], outline: false, metal: 0.6 }));
    }
    // Накидка из перьев: стоячий ворот сзади, два яруса на плечах
    const neckAt = this.baseParts.length;
    ring(fine() ? 9 : 6, 0.2, 0.78, 0.55, 0.3, 0.06, Math.PI * 0.55, Math.PI * 1.45);
    this.neckwear = this.baseParts.slice(neckAt);
    // Мятый шарф закрывает шею между капюшоном и рясой
    const scarf = part(crumpled('sumscarf', lathe('sumscarf', [[0.15, 0.93], [0.2, 0.915], [0.235, 0.875], [0.24, 0.83], [0.225, 0.8], [0.25, 0.785], [0.285, 0.75], [0.3, 0.705], [0.29, 0.67]], 48), 0.016, [6, 11, 6]), 0x46315e, { rot: [0.34, 0, 0], pos: [0, 0.047, -0.277], scale: [1.06, 1, 0.92], outline: false, map: cl, rough: 0.92, side: THREE.DoubleSide });
    base(scarf);
    this.neckwear.push(scarf);
    ring(fine() ? 22 : 12, 0.325, 0.66, Math.PI - 0.5, 0.33, 0.07, 0, Math.PI * 2, 0.3);
    ring(fine() ? 20 : 10, 0.27, 0.755, Math.PI - 0.86, 0.32, 0.068, 0, Math.PI * 2, 0.34);
    if (fine()) ring(16, 0.225, 0.8, Math.PI - 1.1, 0.2, 0.05, 0.2, Math.PI * 2 + 0.2, 0.42);
    // Перьевые полы поверх рясы: спереди по бокам от распаха и сзади
    // Перья по поясу в два яруса, ниже — длинные дорожки по бокам распаха
    for (const [y, n, len, sb] of [[-0.3, 14, 0.36, 1.75], [-0.13, 18, 0.34, 0], [0.07, 20, 0.32, 0]] as const) {
      if (!fine() && y < -0.2) continue;
      const out = (a: number, q: number) => R(a, q) + amp * (0.35 + 0.65 * Math.min(1, (0.13 - q) * 2)) + 0.012;
      // Перо лежит по ткани: наклон — как у рясы под ним
      ring(n, (a) => out(a, y), y, (a) => Math.PI - Math.atan2(out(a, y - len * 0.55) - out(a, y), len * 0.55) - 0.04, len, 0.075, 0, Math.PI * 2, 0.34, [1, 1, 1], sb);
    }
    // Верёвочный пояс: витая верёвка в два витка, узел сбоку, свисающие концы с кистями
    const RP = { outline: false as const, rough: 0.92 };
    const turn = (y: number, o: number) => Array.from({ length: 41 }, (_, i) => this.skinB.P((i / 40) * Math.PI * 2, y + 0.006 * Math.sin((i / 40) * Math.PI * 4 + o), 0.02));
    for (const [y, o] of [[0.098, 0], [0.142, 2]] as const) base(part(rope(`sumrope${y}`, turn(y, o), 0.021, 34), ROPE, RP));
    const [kx, ky, kz] = this.skinB.P(-0.12, 0.12, 0.05);
    const kn = new THREE.Group();
    kn.add(part(rope('sumknot', [[-0.05, 0.02, -0.01], [-0.02, 0.045, 0.02], [0.03, 0.02, 0.035], [0.02, -0.03, 0.03], [-0.03, -0.025, 0.03], [-0.035, 0.02, 0.035], [0.01, 0.035, 0.03], [0.05, 0.0, 0.0]], 0.02, 9), ROPE, RP));
    for (const [dx, len, r] of [[-0.022, 0.34, 0.05], [0.025, 0.25, -0.08]] as const) {
      kn.add(part(rope(`sumend${len}`, [[dx, -0.02, 0.015], [dx * 1.6, -len * 0.4, 0.045], [dx * 1.2 + r, -len, 0.075]], 0.016, 12), ROPE, RP));
      const t = tassel(0.085, 0xb7a070, 0x7a3aa8);
      t.position.set(dx * 1.2 + r, -len - 0.005, 0.075);
      kn.add(t);
    }
    kn.position.set(kx, ky, kz);
    kn.rotation.y = -0.12;
    kn.scale.setScalar(1.2);
    base(kn);
    // Фиолетовые обмотки на запястьях
    for (const el of [this.elbowL, this.elbowR]) base(part(wrapStrip('sumwrist', (y) => (0.062 + (y + 0.27) * 0.06) * L, -0.255, -0.12, 4.5, 0.05, 0.012), 0x6a35a0, { outline: false, map: cl, rough: 0.85, side: THREE.DoubleSide }), el);
    // Короткая седая борода клином, усы и хмурые брови
    const GREY = 0x8a8690;
    if (!this.face) {
      // Борода прядями в два слоя: снизу темнее, сверху светлые пряди клином
      H.add(part(beardGeo('sum0', { w: 0.3, len: 0.34, n: 15, taper: 0.75, y0: -0.245, rise: 0.25, z0: 0.35, back: 0.22, seed: 3 }), 0x7a7680, { outline: 0.008, map: hairTex() }));
      H.add(part(beardGeo('sum1', { w: 0.2, len: 0.27, n: 12, taper: 0.8, jut: 0.06, y0: -0.29, rise: 0.2, z0: 0.385, back: 0.2, seed: 4 }), 0x9a96a0, { outline: false, map: hairTex() }));
      const sm: LockSpec[] = [];
      for (const s of [-1, 1])
        for (let i = 0; i < 6; i++) {
          const o = (i - 2.5) * 0.012;
          sm.push({ pts: [[s * 0.01, -0.2 + o * 0.6, 0.42 + (i % 2) * 0.01], [s * 0.075, -0.212 + o, 0.422 + (i % 2) * 0.01], [s * 0.135, -0.262 + o * 1.3, 0.392], [s * (0.165 + o), -0.345 - i * 0.008, 0.36]], facing: [s * 0.4, 0.2, 1], w: 0.022, thick: 1.0 });
        }
      H.add(part(lockBundle('sumMous', sm), GREY, { outline: false, map: hairTex() }));
    }
    this.browPair(0x5a5660, 0.038, 0.02, 0.22, 0.16);
    if (!this.face) {
      // Короткие седые волосы (видны без капюшона)
      this.napeHair.push(part(G.sphere(0.41, 18, 12), 0x5a5660, { pos: [0, 0.07, -0.06], scale: [1.03, 0.95, 1], outline: 0.025, map: hairTex() }));
      H.add(...this.napeHair);
    }
    // Огоньки-духи, кружащие вокруг призывателя
    const orbs = new THREE.Group();
    orbs.userData.anim = true;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const o = new THREE.Mesh(G.sphere(0.05, 12, 10), toon(SPIRIT, { emissive: SPIRIT, emissiveIntensity: 0.75 }));
      o.position.set(Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75);
      const h = new THREE.Mesh(G.sphere(0.15, 14, 10), haloGlow(SPIRIT, 0.32));
      o.add(h);
      orbs.add(o);
    }
    orbs.position.y = 1.25;
    this.spiritOrbs = orbs;
    this.root.add(orbs);
  }

  /** Прежняя волчья морда из простых форм: челюсть, клыки, уши, грива (без настоящей головы). */
  private wolfMuzzle(hi: boolean) {
    const H = this.head;
    // Волчья морда: широкая у черепа, сужается к мочке носа; спинка плоская, переносица переходит в лоб
    // Нижняя челюсть — своя кость: пасть раскрывается в вое, ударах, превращении и на бегу (дышит)
    const jaw = new THREE.Group();
    jaw.userData.anim = true;
    jaw.position.set(0, -0.17, 0.08);
    H.add(jaw);
    this.jaw = jaw;
    const J = (o: THREE.Object3D) => {
      o.position.sub(jaw.position);
      jaw.add(o);
    };
    J(part(muzzleGeo(0.42, 0.17, 0.065, 0.16), FUR_LIGHT, { pos: [0, -0.2, 0], scale: [0.95, 0.7, 1], outline: 0.014 }));
    // Тёмное нёбо остаётся сверху, язык и дно пасти — на челюсти
    H.add(part(muzzleGeo(0.42, 0.175, 0.075, 0.17), 0x2a1a1a, { pos: [0, -0.17, 0.01], scale: [0.98, 0.25, 1], outline: false }));
    J(part(muzzleGeo(0.38, 0.15, 0.06, 0.18), 0x3a1418, { pos: [0, -0.185, 0.02], scale: [0.9, 0.22, 1], outline: false }));
    if (hi) J(part(G.sphere(0.07, 10, 6), 0xc8566a, { pos: [0, -0.19, 0.42], scale: [0.9, 0.25, 2.2], outline: false, rough: 0.35 }));
    // Мочка носа с ноздрями и бликом
    H.add(part(G.sphere(0.068, 12, 8), 0x161012, { pos: [0, -0.065, 0.72], scale: [1.3, 0.8, 0.95], rough: 0.25, outline: 0.01 }));
    if (hi) for (const s of [-1, 1]) H.add(part(G.sphere(0.018, 6, 4), 0x050404, { pos: [s * 0.032, -0.08, 0.775], scale: [1.2, 0.7, 0.6], outline: false }));
    // Клыки сверху и снизу
    for (const s of [-1, 1]) {
      H.add(part(G.cone(0.022, 0.09, 6), 0xfff6e0, { pos: [s * 0.08, -0.21, 0.56], rot: [Math.PI + 0.1, 0, 0], outline: 0.005 }));
      J(part(G.cone(0.016, 0.06, 6), 0xfff6e0, { pos: [s * 0.065, -0.175, 0.5], rot: [0, 0, 0], outline: 0.005 }));
    }
    if (hi) for (let i = 0; i < 4; i++) for (const s of [-1, 1]) H.add(part(G.cone(0.009, 0.025, 4), 0xf4ead4, { pos: [s * (0.035 + i * 0.022), -0.19, 0.64 - i * 0.045], rot: [Math.PI, 0, 0], outline: false }));
    // Уши: плоский треугольник с выпуклой спинкой, розовая раковина и пучок светлой шерсти внутри
    for (const s of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(s * 0.21, 0.36, -0.06);
      ear.rotation.set(-0.15, s * 0.35, -s * 0.28);
      const outer = part(plate('wwEar', [[-0.13, 0], [-0.04, 0.24], [0, 0.4], [0.05, 0.24], [0.13, 0]], 0.06, 0.02), FUR_DARK, { outline: 0.016 });
      const inner = part(plate('wwEarIn', [[-0.085, 0.02], [-0.02, 0.2], [0, 0.31], [0.03, 0.2], [0.085, 0.02]], 0.02, 0.006), 0xd89a9a, { pos: [0, 0, 0.028], outline: false });
      ear.add(outer, inner);
      const tuft = hi && (part(lockBundle('wwEarTuft', [-0.05, -0.02, 0.02, 0.05].map((x, i) => ({ pts: [[x * 0.8, 0.0, 0.03], [x * 1.1, 0.1, 0.06], [x * 1.3 + (i % 2 ? 0.01 : -0.01), 0.2, 0.05]] as [number, number, number][], facing: [0, 0, 1] as [number, number, number], w: 0.03 }))), FUR_LIGHT, { outline: false, map: furTex() }));
      if (tuft) {
        ear.add(tuft);
        this.ears.push(tuft);
      }
      H.add(ear);
      this.ears.push(outer, inner);
    }
    // Щёки: пышные светлые бакенбарды, расходящиеся назад и вниз
    const cheek: LockSpec[] = [];
    for (const s of [-1, 1])
      for (let i = 0; i < 6; i++) {
        const y = -0.02 - i * 0.05;
        const z = 0.18 - i * 0.03;
        cheek.push({ pts: [[s * 0.28, y, z], [s * 0.37, y - 0.06, z - 0.05], [s * (0.43 + (i % 2) * 0.03), y - 0.14 - i * 0.01, z - 0.15]], facing: [s * 0.7, -0.15, 0.7], w: 0.08 - (i % 2) * 0.015 });
      }
    H.add(part(lockBundle('wwCheek', cheek), FUR_LIGHT, { outline: false, map: furTex() }));
    // Грива: ряды прядей черепицей ото лба по темени и бокам к загривку — затылок не голый шар
    const mane: LockSpec[] = [];
    const SK: [number, number, number, number][] = [[-0.4, 0.03, 0.03, -0.02], [-0.355, 0.21, 0.245, -0.225], [-0.24, 0.33, 0.355, -0.32], [-0.08, 0.385, 0.405, -0.33], [0.08, 0.385, 0.38, -0.3], [0.2, 0.35, 0.33, -0.28], [0.34, 0.22, 0.2, -0.21]];
    /** Точка черепа: z — вдоль головы, a — угол от темени (+x), lift — над поверхностью. */
    const sk = (z: number, a: number, lift: number): [number, number, number] => {
      let i = 0;
      while (i < SK.length - 2 && z > SK[i + 1][0]) i++;
      const f = Math.min(1, Math.max(0, (z - SK[i][0]) / (SK[i + 1][0] - SK[i][0])));
      const [w, t, b] = [1, 2, 3].map((c) => SK[i][c] + (SK[i + 1][c] - SK[i][c]) * f);
      return [Math.sin(a) * (w + lift), (t + b) / 2 + Math.cos(a) * ((t - b) / 2 + lift), z];
    };
    for (let row = 0; row < 5; row++) {
      const z0 = -0.3 + row * 0.115;
      const n = [15, 17, 17, 15, 9][row];
      const span = [2.7, 2.25, 1.75, 1.2, 0.62][row];
      for (let i = 0; i < n; i++) {
        const a = ((i + (row % 2 ? 0.5 : 0) - (n - 1) / 2) / (n / 2)) * span;
        if (Math.abs(a) > span) continue;
        const j = Math.sin(row * 17 + i * 7.3);
        const l = 0.3 + j * 0.05;
        const p0 = sk(z0, a, -0.012);
        const p1 = sk(Math.max(-0.37, z0 - l * 0.45), a * 1.04, 0.035 + row * 0.004);
        const back = z0 - l;
        // За затылком прядь отрывается от черепа и падает на загривок
        const p2: [number, number, number] = back > -0.34 ? sk(back, a * 1.1, 0.03 + (i % 2) * 0.012) : [p1[0] * 1.02, p1[1] - 0.1 - (-0.34 - back) * 0.9, Math.max(-0.5, back * 0.5 - 0.26)];
        mane.push({ pts: [p0, p1, p2], facing: [Math.sin(a), Math.cos(a) * 0.9, -0.45], w: 0.082 + (i % 3) * 0.01 });
      }
    }
    // Чёлка над бровями
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.07;
      mane.push({ pts: [[x, 0.31, 0.15], [x * 1.2, 0.285, 0.245], [x * 1.4, 0.2, 0.325]], facing: [0, 0.8, 0.6], w: 0.06 });
    }
    this.mane = part(lockBundle('wwMane', mane), FUR_DARK, { outline: false, map: furTex() });
    // Под открытыми шлемами остаётся только загривок ниже обода
    this.maneNape = part(lockBundle('wwNape2', mane.filter((m) => m.pts[0][1] < 0.24)), FUR_DARK, { outline: false, map: furTex() });
    this.maneNape.visible = false;
    H.add(this.mane, this.maneNape);
    // Хмурые брови
    this.browPair(0x34383c, 0.04, 0.0, -0.2, 0.16);
  }

  /** Оборотень: волчья морда, уши, мех, хвост; в звериной форме — грива и горящие глаза. */
  private buildWerewolf() {
    const T = this.torsoG;
    const L = this.B.limb;
    const hi = fine();
    if (!this.face) this.wolfMuzzle(hi);
    this.buildWerewolfGear();
    // Воротник шерсти на шее и загривке; спина лохматая в два слоя разных оттенков
    T.add(part(furRing('wwCollar', 0.2, 16, 0.2, 0.065, { flare: 0.55, zScale: 0.9, seed: 3 }), FUR_LIGHT, { pos: [0, 0.82, 0.0], outline: false, map: furTex() }));
    T.add(part(furRing('wwCollar2', 0.24, 12, 0.18, 0.07, { flare: 0.6, zScale: 0.85, seed: 4, offset: 0.5, arc0: Math.PI * 0.45, arcLen: Math.PI * 1.1 }), FUR, { pos: [0, 0.74, -0.02], outline: false, map: furTex() }));
    if (hi)
      for (const [y, r, col, sd] of [[0.62, 0.3, FUR_DARK, 5], [0.46, 0.3, FUR_BACK, 6], [0.3, 0.29, FUR_SOFT, 7]] as const)
        this.baseAdd(T, part(furRing(`wwBack${sd}`, r, 13, 0.2, 0.06, { flare: 0.12, zScale: 1.05, seed: sd, arc0: Math.PI * 0.6, arcLen: Math.PI * 0.8, offset: sd % 2 ? 0.5 : 0 }), col, { pos: [0, y, -0.02], outline: false, map: furTex() }));
    // Руки: пучки под наплечником, на локте и над запястьем; ноги: на бедре и под коленом
    for (const [arm, elbow] of [[this.armL, this.elbowL], [this.armR, this.elbowR]] as const) {
      arm.add(part(furRing('wwUpA', 0.085 * L, 9, 0.13, 0.05, { flare: 0.5, seed: 8 }), FUR, { pos: [0, -0.07, 0], outline: false, map: furTex() }));
      if (hi) arm.add(part(furRing('wwUpB', 0.078 * L, 8, 0.12, 0.045, { flare: 0.45, seed: 9, offset: 0.5 }), FUR_LIGHT, { pos: [0, -0.17, 0], outline: false, map: furTex() }));
      elbow.add(part(furRing('wwElb', 0.07 * L, 8, 0.12, 0.045, { flare: 0.5, seed: 10, arc0: Math.PI * 0.5, arcLen: Math.PI }), FUR_SOFT, { pos: [0, 0.02, 0], outline: false, map: furTex() }));
    }
    for (const [leg, knee] of [[this.legL, this.kneeL], [this.legR, this.kneeR]] as const) {
      leg.add(part(furRing('wwThA', 0.11 * L, 10, 0.17, 0.06, { flare: 0.45, seed: 11 }), FUR, { pos: [0, -0.04, 0], outline: false, map: furTex() }));
      if (hi) leg.add(part(furRing('wwThB', 0.1 * L, 9, 0.15, 0.055, { flare: 0.4, seed: 12, offset: 0.5 }), FUR_SOFT, { pos: [0, -0.18, 0], outline: false, map: furTex() }));
      const kn = part(furRing('wwKn', 0.08 * L, 9, 0.13, 0.045, { flare: 0.5, seed: 13 }), FUR_LIGHT, { pos: [0, 0.0, 0], outline: false, map: furTex() });
      kn.userData.keep = true;
      knee.add(kn);
    }
    // Пушистый хвост
    const tail = new THREE.Group();
    tail.userData.anim = true;
    // Пушистый хвост: изогнутый стержень и пряди вдоль него — у корня тёмные, к кончику светлые
    const tc = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.02, -0.22), new THREE.Vector3(0, -0.12, -0.46), new THREE.Vector3(0, -0.36, -0.6)]);
    tail.add(part(tube('wwTailCore', tc.points.map((v) => [v.x, v.y, v.z] as [number, number, number]), 0.075, 0.03, 10, 16), FUR, { outline: 0.014, map: furTex() }));
    for (const [col, k0, k1, n, sd] of [[FUR_DARK, 0.0, 0.5, 14, 30], [FUR, 0.25, 0.8, 16, 31], [FUR_LIGHT, 0.55, 1.0, 12, 32]] as const) {
      const specs: LockSpec[] = [];
      for (let i = 0; i < (hi ? n : Math.ceil(n / 2)); i++) {
        const u = k0 + ((i * 0.618) % 1) * (k1 - k0) * 0.6;
        const a = i * 2.4 + sd;
        const p0 = tc.getPointAt(Math.min(0.95, u));
        const p1 = tc.getPointAt(Math.min(1, u + 0.25));
        const tg = tc.getTangentAt(Math.min(0.95, u));
        const side = new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.6, 0);
        const r = 0.05 + 0.05 * Math.sin(Math.min(1, u) * Math.PI);
        const q0 = p0.clone().addScaledVector(side, r * 0.6);
        const q1 = p1.clone().addScaledVector(side, r * 1.4);
        const q2 = p1.clone().addScaledVector(tg, 0.08).addScaledVector(side, r * 0.8);
        specs.push({ pts: [[q0.x, q0.y, q0.z], [q1.x, q1.y, q1.z], [q2.x, q2.y, q2.z]], facing: [side.x, side.y, side.z], w: 0.06 });
      }
      tail.add(part(lockBundle(`wwTailFur${sd}|${hi}`, specs), col, { outline: false, map: furTex() }));
    }
    // Корень хвоста: пряди растут из поясницы и закрывают место, где хвост входит в тело
    tail.add(part(G.sphere(0.088, 12, 9), FUR, { pos: [0, 0, 0.0], scale: [1, 1, 1.2], outline: false, map: furTex() }));
    const root: LockSpec[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const [cx, cy] = [Math.cos(a), Math.sin(a)];
      root.push({ pts: [[cx * 0.075, cy * 0.075, 0.07], [cx * 0.115, 0.01 + cy * 0.115, -0.06], [cx * 0.1, 0.02 + cy * 0.1, -0.2 - (i % 3) * 0.03]], facing: [cx, cy, 0], w: 0.07 });
    }
    tail.add(part(lockBundle('wwTailRoot', root), FUR_SOFT, { outline: false, map: furTex() }));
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
      this.beastHead.add(new THREE.Mesh(G.sphere(0.17, 12, 9), haloGlow(0xff4a1a, 0.5)).translateX(s * 0.14).translateY(0.04).translateZ(0.36));
    }
    for (const g of [this.beastTorso, this.beastHead]) {
      g.userData.anim = true;
      g.visible = false;
    }
    this.torsoG.add(this.beastTorso);
    this.head.add(this.beastHead);
    const ring = groundFire('fire');
    ring.position.y = 0.05;
    this.beastG.add(ring);
    this.beastRing = ring;
    this.beastG.visible = false;
    this.root.add(this.beastG);
  }

  /**
   * Снаряжение оборотня (по картинке владельца): оранжевые кожаные наплечники с шипами, зелёный чешуйчатый
   * нагрудник, красные ремни крест-накрест, пояс и упряжь на бёдрах, набедренная повязка, ремни на бёдрах и
   * обмотки на голенях. Под доспехом из лавки прячется.
   */
  private buildWerewolfGear() {
    const T = this.torsoG;
    const st = this.B.stout;
    const L = this.B.limb;
    const RED = 0xa83228;
    const ORANGE = 0xad5c2a;
    const BRONZE = 0xa8844a;
    const SPIKE = 0x6a645c;
    const lt = leatherTex();
    const BM = { metal: 0.85, rough: 0.35 };
    const base = (o: THREE.Object3D, to: THREE.Object3D = T) => this.baseAdd(to, o);
    // Наплечники: толстая кожа, нижняя пластина, заклёпки и три стальных шипа
    for (const [arm, sd] of [
      [this.armL, -1],
      [this.armR, 1],
    ] as const) {
      // Наплечник — группа с наклоном купола: шипы, их основания и заклёпки сидят на самой поверхности
      const pg = new THREE.Group();
      pg.position.set(sd * 0.02, 0.04, 0);
      pg.rotation.z = sd * 0.28;
      arm.add(pg);
      base(part(shellDome(0.24, 0.03), ORANGE, { scale: [1.2, 0.85, 1.15], map: lt, outline: 0.022, rough: 0.62 }), pg);
      // Кованая кромка, рёбра жёсткости и две кожаные ламы под куполом
      base(part(G.torus(0.241, 0.014, Math.PI * 2, 6, 30), BRONZE, { rot: [Math.PI / 2, 0, 0], scale: [1.2, 1.15, 1], outline: false, map: metalTex(), ...BM }), pg);
      for (const a of [-0.42, 0.42]) {
        const rib: [number, number, number][] = [];
        for (let i = 0; i <= 8; i++) {
          const e = 0.06 + (i / 8) * 1.25;
          rib.push([sd * Math.cos(e) * Math.cos(a) * 0.292, Math.sin(e) * 0.208, Math.cos(e) * Math.sin(a) * 0.28]);
        }
        base(part(tube(`wwRib${sd}${a}`, rib, 0.013, 0.009, 6, 14), BRONZE, { outline: false, map: metalTex(), ...BM }), pg);
      }
      for (let i = 0; i < 2; i++) base(part(pauldronLame(0.236 - i * 0.03, 0.24 - i * 0.03, 0.1), i ? 0x7a4426 : 0x94522a, { pos: [0, -0.005 - i * 0.07, 0], rot: [0, sd > 0 ? 0 : Math.PI, 0], scale: [1.1, 1, 1.05], outline: 0.01, map: lt, rough: 0.6 }), pg);
      const R = new THREE.Vector3(0.24 * 1.2, 0.24 * 0.85, 0.24 * 1.15);
      for (const [a, e, len] of [[0, 0.55, 0.23], [0.8, 0.4, 0.17], [-0.8, 0.4, 0.17]] as const) {
        // Точка купола по широте e и долготе a (от бока плеча), нормаль эллипсоида — направление шипа
        const u = new THREE.Vector3(sd * Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
        const p = u.clone().multiply(R);
        const n = new THREE.Vector3(u.x / R.x, u.y / R.y, u.z / R.z).normalize();
        const sp = part(G.cone(0.045, len, 8), SPIKE, { outline: 0.008, metal: 0.8, rough: 0.35 });
        sp.position.copy(p).addScaledVector(n, len / 2);
        sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
        base(sp, pg);
        const bs = part(G.cyl(0.055, 0.06, 0.025, 10), SPIKE, { outline: false, metal: 0.8 });
        bs.position.copy(p).addScaledVector(n, 0.006);
        bs.quaternion.copy(sp.quaternion);
        base(bs, pg);
      }
      if (fine()) base(part(rivetRing(0.238, 11, 0.018, Math.PI * 1.3, (sd > 0 ? Math.PI / 2 : -Math.PI / 2) - Math.PI * 0.65), 0x8a8478, { pos: [0, 0.012, 0], scale: [1.2, 1, 1.15], outline: false }), pg);
    }
    // Чешуйчатый нагрудник на груди и кожаная окантовка снизу
    base(part(torsoPatch(1, 1.12, st, -0.26, 0.26, 0.44, 0.7, 0.012, 0.85), 0x4f8040, { outline: false, map: scaleTex(), metal: 0.35, rough: 0.35 }));
    base(part(torsoPatch(1, 1.12, st, -0.26, 0.26, 0.425, 0.45, 0.016), 0x3a2a1e, { outline: false, map: lt }));
    // Ремень через грудь с бронзовой пряжкой и ремень под грудью: ложатся по телу, края прошиты
    const TB = this.skinB;
    const cross: [number, number][] = [[1.25, 0.74], [0.86, 0.68], [0.42, 0.56], [-0.05, 0.42], [-0.55, 0.28], [-1.05, 0.17]];
    const ST = { outline: false as const, map: lt, rough: 0.62 };
    base(part(TB.strap('wwcross', cross, 0.078, 0.064, 34, [0.5, 5]), RED, ST));
    base(part(TB.skin('wwunder', { top: 0.432, low: 0.368, off: (_a, _y, v) => 0.044 + 0.008 * Math.sin(v * Math.PI), nv: 4, rep: [6, 0.5] }), RED, ST));
    if (fine()) {
      for (const y of [0.431, 0.369]) base(part(TB.pipe(`wwunderE${y}`, ringLine(() => y), 0.0065, 0.046, 56), 0x6e1f18, { outline: false }));
      for (const k of [-1, 1]) base(part(TB.pipe(`wwcrossE${k}`, cross.map(([a, y]): [number, number] => [a + k * 0.045, y + k * 0.033]), 0.0065, 0.058, 34), 0x6e1f18, { outline: false }));
      for (let i = 0; i < 4; i++) base(seat(part(G.halfSphere(0.015), BRONZE, { rot: [Math.PI / 2, 0, 0], outline: false, ...BM }), TB, 0.24 - i * 0.3, 0.51 - i * 0.085, 0.064));
    }
    base(seat(buckle(0.115, 0.1, BRONZE, BM), TB, 0.66, 0.632, 0.078, -0.95));
    base(seat(buckle(0.085, 0.085, BRONZE, BM), TB, -0.95, 0.4, 0.056));
    // Упряжь от пояса к паху и набедренная повязка
    for (const sd of [-1, 1]) base(part(tube(`wwgroin${sd}`, [TB.P(sd * 0.95, 0.09, 0.02), [sd * 0.2, 0.0, 0.225], [sd * 0.12, -0.09, 0.215], [sd * 0.04, -0.17, 0.15]], 0.032, 0.028, 8, 16, 0.4), RED, ST));
    base(part(plate('wwloin', [[-0.13, 0], [0.13, 0], [0.1, -0.24], [0.06, -0.38], [0, -0.42], [-0.07, -0.37], [-0.1, -0.24]], 0.025, 0.006), 0x4a3a2c, { pos: [0, 0.1, 0.235], rot: [0.12, 0, 0], outline: 0.012, map: lt }));
    base(part(plate('wwloinb', [[-0.15, 0], [0.15, 0], [0.12, -0.2], [0, -0.28], [-0.12, -0.2]], 0.025, 0.006), 0x4a3a2c, { pos: [0, 0.1, -0.21], rot: [-0.12, 0, 0], outline: 0.012, map: lt }));
    // Ремни на бёдрах с пряжками и красные обмотки голеней крест-накрест
    for (const [leg, knee, sd] of [
      [this.legL, this.kneeL, -1],
      [this.legR, this.kneeR, 1],
    ] as const) {
      base(part(lathe('wwthstrap', [[0.118 * L, -0.026], [0.128 * L, -0.022], [0.129 * L, 0.02], [0.12 * L, 0.026]], 22), RED, { pos: [0, -0.17, 0], ...ST }), leg);
      base(part(block(0.055, 0.05, 0.02, 0.005), BRONZE, { pos: [sd * 0.13 * L, -0.17, 0.02], rot: [0, sd * 1.2, 0], outline: false, ...BM }), leg);
      const sh = this.B.shin;
      // Обмотка голени: полоса красной кожи внахлёст виток за витком, сверху и снизу — ремешки с пряжками
      const shinR = (y: number) => (0.074 + 0.022 * Math.exp(-(((y + sh * 0.3) / (sh * 0.24)) ** 2)) - 0.012 * Math.max(0, -y / sh - 0.5) * 2) * L;
      base(part(wrapStrip(`ww${sd}`, shinR, -sh * 0.2, -sh * 0.84, fine() ? 6 : 4, fine() ? 0.078 : 0.1, 0.013, sd), 0x94291f, { ...ST, side: THREE.DoubleSide }), knee);
      for (const [y, k] of [[-sh * 0.2, 0.016], [-sh * 0.86, 0.014]] as const) {
        const r = shinR(y) + k;
        base(part(lathe(`wwshinB${y.toFixed(3)}`, [[r - 0.012, -0.02], [r, -0.016], [r, 0.016], [r - 0.012, 0.02]], 20), 0x5a3420, { pos: [0, y, 0], outline: false, map: lt }), knee);
        const bk = buckle(0.046, 0.044, BRONZE, BM);
        bk.position.set(sd * Math.sin(0.9) * r, y, Math.cos(0.9) * r);
        bk.rotation.y = sd * 0.9;
        base(bk, knee);
      }
    }
    // Чёрные когти на лапах (под сапогами из лавки прячутся)
    for (const ank of [this.ankleL, this.ankleR])
      for (const x of fine() ? PAW_TOES : [-0.05, 0, 0.05]) {
        const z = fine() ? (0.2 - Math.abs(x) * 0.7 + 0.05) * L : 0.25 * L;
        const c = part(G.cone(fine() ? 0.016 : 0.022, fine() ? 0.07 : 0.09, 6), 0x1a1614, { pos: [x * L * (fine() ? 1.05 : 1), fine() ? -0.085 * L : -0.1, z], rot: [Math.PI / 2 + 0.5, 0, x * 2], outline: 0.004 });
        ank.add(c);
        this.pawParts.push(c);
      }
  }

  /**
   * Гном (по картинке владельца): толстый, в стальном нагруднике с большой узорной пластиной на животе,
   * угловатые наплечники с завитками, оранжевая рваная юбка, тёмно-синие штаны, кольчуга на голенях,
   * рыжие косы вокруг лица, тёмные усы подковой, рогатый шлем с шипом.
   */
  private buildDwarf() {
    const T = this.torsoG;
    const H = this.head;
    const L = this.B.limb;
    const st = this.B.stout;
    this.bodyScale.set(0.94, 0.85, 0.94);
    const STL = 0xb0b4b8;
    const STL_D = 0x8e9398;
    const M = { metal: 0.8, rough: 0.3, map: metalTex() };
    const HAIR = 0xc85a2a;
    const MOUS = 0x5a3220;
    const ORANGE = 0xd4702e;
    const cl = clothTex();
    const base = (o: THREE.Object3D, to: THREE.Object3D = T) => this.baseAdd(to, o);
    if (fine()) {
      // Спина лат: хребтовый гребень, кожаные ремни крест-накрест с пряжками, ряд заклёпок по низу пластины
      const Bz = (x: number, y: number) => torsoBackZ(x, y, 1, 1.12, st);
      const spine: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const y = 0.2 + i * 0.06;
        spine.push([0, y, Bz(0, y) - 0.008]);
      }
      base(part(tube('dwSpine', spine, 0.016, 0.016, 6, 16), STL_D, { outline: false, ...M }));
      for (const sd of [-1, 1]) {
        const pts: [number, number][] = [[sd * 0.2, 0.74], [sd * 0.08, 0.5], [-sd * 0.12, 0.28], [-sd * 0.26, 0.14]];
        base(part(surfRibbon(`dwBackStrap${sd}${st}`, pts, 0.05, Bz, -0.012, 18), 0x5a3420, { outline: false, map: leatherTex(), side: THREE.DoubleSide }));
        const bx = sd * 0.15;
        const by = 0.58;
        const bk = buckle(0.075, 0.07, 0xc8a24a, { metal: 0.85, rough: 0.3 });
        bk.position.set(bx, by, Bz(bx, by) - 0.022);
        bk.rotation.set(0, Math.PI, sd * 0.55);
        base(bk);
      }
      for (let i = 0; i < 9; i++) {
        const x = -0.28 + i * 0.07;
        base(part(G.sphere(0.014, 6, 4), 0xd0d4d8, { pos: [x, 0.17, Bz(x, 0.17) - 0.006], outline: false, metal: 0.9, rough: 0.3 }));
      }
    }
    // Рыжие косы обрамляют лицо: от висков по щекам под подбородок — звенья косы вдоль кривой
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.4, 0.14, 0.06),
      new THREE.Vector3(-0.42, -0.12, 0.16),
      new THREE.Vector3(-0.32, -0.36, 0.28),
      new THREE.Vector3(0, -0.5, 0.36),
      new THREE.Vector3(0.32, -0.36, 0.28),
      new THREE.Vector3(0.42, -0.12, 0.16),
      new THREE.Vector3(0.4, 0.14, 0.06),
    ]);
    // Коса из трёх прядей; под открытым шлемом видна вся, под глухим прячется и верх, и дуга под подбородком
    const bp = (t0: number, t1: number, k: number) => Array.from({ length: k + 1 }, (_, i) => path.getPointAt(t0 + ((t1 - t0) * i) / k).toArray() as [number, number, number]);
    if (!this.face) for (const [key, t0, t1, up] of [['l', 0, 0.3, true], ['m', 0.27, 0.73, false], ['r', 1, 0.7, true]] as const) {
      const m = part(plait(`dwFace${key}`, bp(t0, t1, 7), 0.098, up ? 3 : 4.5, 1), HAIR, { outline: false, map: hairTex(), rough: 0.7 });
      H.add(m);
      (up ? this.braidsUp : this.braidsLow).push(m);
    }
    // Кольца, стягивающие косу у висков
    for (const s of [-1, 1]) {
      const r = part(G.torus(0.074, 0.02, Math.PI * 2, 6, 14), 0xc8a24a, { pos: [s * 0.345, -0.32, 0.262], rot: [Math.PI / 2 - 0.5, s * 0.75, 0], outline: false, metal: 0.85, rough: 0.3 });
      H.add(r);
      this.braidsLow.push(r);
    }
    if (!this.face) {
      // Волосы на затылке прядями и две косы за ушами вниз на плечи
      const nh: LockSpec[] = [];
      const cnt = fine() ? 20 : 11;
      for (const layer of [0, 1])
        for (let i = 0; i < cnt; i++) {
          const a = Math.PI * (0.36 + ((i + layer * 0.5) / (cnt - 1)) * 1.28);
          const [x, z] = [Math.sin(a), Math.cos(a)];
          const j = Math.abs(Math.sin(i * 7.3 + layer));
          const R = 0.4 + layer * 0.014;
          nh.push({ pts: [[x * (R - 0.04), 0.18, z * (R - 0.04) * 1.1 - 0.03], [x * (R + 0.03), 0.02, z * (R + 0.035) * 1.12 - 0.03], [x * (R + 0.015), -0.18, z * (R + 0.02) * 1.1 - 0.03], [x * (R - 0.06), -0.35 - j * 0.07, z * (R - 0.04) * 1.08 - 0.03]], facing: [x, 0, z], w: 0.075, thick: 0.6 });
        }
      this.napeHair.push(part(lockBundle(`dwNape3${cnt}`, nh), HAIR, { outline: false, map: hairTex(), rough: 0.7 }));
      H.add(...this.napeHair);
    }
    for (const sd of [-1, 1]) {
      if (!this.face) {
        const b = part(plait(`dwBack${sd}`, [[sd * 0.33, -0.16, -0.12], [sd * 0.37, -0.34, -0.15], [sd * 0.4, -0.52, -0.14], [sd * 0.4, -0.7, -0.1]], 0.085, 3.5, 0.7), HAIR, { outline: false, map: hairTex(), rough: 0.7 });
        H.add(b);
        this.braidsUp.push(b);
      }
      const tie = part(G.cyl(0.034, 0.034, 0.045, 10), 0xc8a24a, { pos: [sd * 0.4, -0.69, -0.1], outline: false, metal: 0.85, rough: 0.3 });
      H.add(tie);
      this.braidsUp.push(tie);
    }
    // Тёмные усы подковой и хмурые брови
    if (this.face) {
      // Усы — вместе с остальными волосами (hair.ts)
    } else if (fine()) {
      // Усы подковой — пучок прядей: от носа в стороны и вниз, кончики расходятся
      const ms: LockSpec[] = [];
      for (const sd of [-1, 1])
        for (let i = 0; i < 9; i++) {
          // Два слоя тонких прядей: объём без «гребёнки», кончики разной длины
          const o = (i - 4) * 0.012;
          const dz = (i % 2) * 0.014;
          const tl = ((i * 37) % 5) * 0.012;
          ms.push({ pts: [[sd * 0.02, -0.165 + o * 0.4, 0.44 + dz], [sd * 0.13, -0.18 + o * 0.8, 0.445 + dz], [sd * (0.23 + o * 0.5), -0.25 + o, 0.405 + dz], [sd * (0.28 + o), -0.36, 0.355 + dz], [sd * (0.25 + o * 1.5), -0.48 - Math.abs(o) - tl, 0.325 + dz]], facing: [sd * 0.3, 0.2, 1], w: 0.021, thick: 1.3 });
        }
      this.mustache(part(lockBundle('dwMous', ms), MOUS, { outline: 0.008, map: hairTex() }));
      // Плотная основа под прядями — без просветов между ними
      for (const sd of [-1, 1]) this.mustache(part(tube(`dwMousCore${sd}`, [[0, -0.17, 0.43], [sd * 0.12, -0.185, 0.432], [sd * 0.22, -0.245, 0.395], [sd * 0.265, -0.34, 0.345], [sd * 0.245, -0.44, 0.318]], 0.04, 0.012, 8, 16), 0x3a2016, { outline: false, map: hairTex() }));
    } else for (const sd of [-1, 1]) this.mustache(part(tube(`dwMous${sd}`, [[0, -0.165, 0.43], [sd * 0.12, -0.18, 0.43], [sd * 0.23, -0.24, 0.39], [sd * 0.28, -0.36, 0.34], [sd * 0.26, -0.5, 0.31]], 0.06, 0.02, 8, 16), MOUS, { outline: 0.012, map: hairTex() }));
    this.browPair();
    // Пузо в стальном нагруднике: выпуклая пластина, рёбра, заклёпки
    base(part(G.sphere(0.3, 18, 14), STL, { pos: [0, 0.24, 0.06], scale: [1.05, 0.95, 0.85], outline: 0.025, ...M }));
    base(part(G.torus(0.29, 0.016, Math.PI * 0.9, 5, 24), STL_D, { pos: [0, 0.42, 0.05], rot: [Math.PI / 2 - 0.35, 0, Math.PI * 0.05], scale: [1.05, 0.8, 1], outline: false, ...M }));
    if (fine()) for (let i = 0; i < 7; i++) {
      const a = -1.1 + i * 0.37;
      base(part(G.sphere(0.016, 6, 4), 0xd8dce0, { pos: [Math.sin(a) * 0.31, 0.44, 0.05 + Math.cos(a) * 0.25], outline: false, metal: 0.9 }));
    }
    // Большая щитовидная пластина на животе с выпуклым узором: ребро, завитки, шишки
    const fauld = new THREE.Group();
    fauld.add(part(plate('dwFauld', [[-0.17, 0.12], [0.17, 0.12], [0.2, 0.0], [0.16, -0.14], [0.07, -0.24], [0, -0.28], [-0.07, -0.24], [-0.16, -0.14], [-0.2, 0]], 0.035, 0.012), STL, { outline: 0.015, ...M }));
    fauld.add(part(plate('dwFauldIn', [[-0.14, 0.09], [0.14, 0.09], [0.165, 0.0], [0.13, -0.12], [0.055, -0.2], [0, -0.235], [-0.055, -0.2], [-0.13, -0.12], [-0.165, 0]], 0.02, 0.006), STL_D, { pos: [0, 0, 0.012], outline: false, ...M }));
    fauld.add(part(G.box(0.03, 0.3, 0.03), STL, { pos: [0, -0.07, 0.03], outline: false, ...M }));
    for (const sd of [-1, 1]) {
      fauld.add(part(tube(`dwSwirl${sd}`, [[sd * 0.02, 0.06, 0.03], [sd * 0.1, 0.05, 0.03], [sd * 0.12, -0.02, 0.03], [sd * 0.08, -0.07, 0.03], [sd * 0.05, -0.03, 0.03], [sd * 0.07, 0.0, 0.03]], 0.014, 0.008, 6, 20), STL, { outline: false, ...M }));
      fauld.add(part(G.sphere(0.026, 8, 6), STL, { pos: [sd * 0.08, -0.13, 0.03], scale: [1, 1.3, 0.7], outline: false, ...M }));
    }
    fauld.add(part(G.sphere(0.03, 8, 6), STL, { pos: [0, 0.05, 0.04], scale: [1, 1, 0.7], outline: false, ...M }));
    fauld.position.set(0, 0.2, 0.34);
    fauld.rotation.x = 0.18;
    base(fauld);
    // Горжет
    base(part(lathe('dwGorget', [[0.16, 0.8], [0.2, 0.76], [0.27, 0.7], [0.3, 0.67]], 20), STL, { scale: [1.05, 1, 0.92], outline: 0.015, side: THREE.DoubleSide, ...M }));
    // Стоячий кожаный ворот с бронзовым краем закрывает шею сзади, спереди опущен под бороду
    base(part(lathe('dwCollar', [[0.176, 0.885], [0.188, 0.88], [0.196, 0.82], [0.215, 0.77], [0.25, 0.73]], 24), 0x5a3420, { scale: [1.06, 1, 1.04], rot: [0.35, 0, 0], pos: [0, 0.052, -0.292], outline: 0.01, side: THREE.DoubleSide, map: leatherTex(), rough: 0.6 }));
    base(part(G.torus(0.182, 0.011, Math.PI * 2, 6, 26), 0xb08a48, { pos: [0, 0.882, 0.012], rot: [Math.PI / 2 + 0.35, 0, 0], scale: [1.06, 1.04, 1], outline: false, metal: 0.85, rough: 0.34 }));
    // Угловатые наплечники: купол, ламы, стоячий гребень у шеи и выпуклый завиток
    for (const sd of [-1, 1]) {
      const x = sd * 0.38;
      const cap = new THREE.Group();
      cap.position.set(x - sd * 0.02, 0.59, 0);
      cap.rotation.z = -sd * 0.26;
      cap.add(part(shellDome(0.2, 0.022, 0.02), STL, { scale: [1.12, 0.98, 1.1], outline: 0.022, ...M }));
      if (fine()) {
        cap.add(part(G.torus(0.202, 0.013, Math.PI * 2, 6, 28), 0xb08a48, { rot: [Math.PI / 2, 0, 0], scale: [1.13, 1.11, 1], outline: false, metal: 0.85, rough: 0.34, map: metalTex() }));
        cap.add(part(rivetRing(0.199, 10, 0.013, Math.PI * 1.3, (sd > 0 ? Math.PI / 2 : -Math.PI / 2) - Math.PI * 0.65), 0xd8dce0, { pos: [0, 0.036, 0], scale: [1.12, 1, 1.1], outline: false }));
      }
      base(cap);
      for (let i = 0; i < 3; i++) base(part(pauldronLame(0.176 - i * 0.022, 0.182 - i * 0.022, 0.09), i === 1 ? STL_D : STL, { pos: [sd * 0.005, -0.055 - i * 0.055, 0], rot: [0, sd > 0 ? 0 : Math.PI, 0], outline: 0.012, ...M }), sd > 0 ? this.armR : this.armL);
      // Стоячий борт у шеи: изогнутая пластина с латунным кантом
      const fin = new THREE.Group();
      const ph = (-sd * Math.PI) / 2 - 1.05;
      fin.add(part(lathe('dwPldFin2', [[0.158, 0.05], [0.17, 0.12], [0.186, 0.19], [0.192, 0.2], [0.18, 0.2], [0.158, 0.12], [0.146, 0.05]], 18, ph, 2.1), STL, { outline: false, side: THREE.DoubleSide, ...M }));
      fin.add(part(G.torus(0.187, 0.009, 2.1, 6, 22), 0xb08a48, { pos: [0, 0.2, 0], rot: [Math.PI / 2, 0, Math.PI / 2 - ph - 2.1], outline: false, metal: 0.85, rough: 0.34 }));
      fin.position.set(x - sd * 0.02, 0.6, 0);
      fin.scale.set(1, 1, 1.1);
      base(fin);
      this.neckwear.push(fin);
      if (fine()) {
        // Чеканный завиток на куполе
        const on = (a: number, e: number): [number, number, number] => [Math.cos(e) * Math.sin(a) * 0.2 * 1.12 * 1.02, Math.sin(e) * 0.2 * 0.98 * 1.02 + 0.004, Math.cos(e) * Math.cos(a) * 0.2 * 1.1 * 1.02];
        const f = (sd * Math.PI) / 2;
        for (const m of [-1, 1]) cap.add(part(tube(`dwCurl${sd}${m}`, Array.from({ length: 16 }, (_, i) => { const q = i / 15, w = q * 7.2, r = 0.34 * (1 - q * 0.82); return on(f + m * (0.42 - Math.cos(w) * r), 0.62 + Math.sin(w) * r * 0.8); }), 0.011, 0.006, 6, 40), 0xb08a48, { outline: false, metal: 0.85, rough: 0.34 }));
        cap.add(part(G.sphere(0.022, 10, 8), 0xb08a48, { pos: on(f, 0.62), outline: false, metal: 0.85, rough: 0.34 }));
      }
    }
    // Оранжевая рваная юбка из-под нагрудника
    // Два слоя: снизу длиннее и темнее, края изорваны
    base(this.cloth(part(raggedSkirt('dwUnder', 0.26, 0.4, 0.1, -0.34, 13, 4), 0x7a3f20, { scale: [1.04, 1, 0.94], outline: false, map: cl, side: THREE.DoubleSide, rough: 0.95 })));
    base(this.cloth(part(raggedSkirt('dwOver', 0.285, 0.43, 0.1, -0.27, 11, 1), ORANGE, { scale: [1.04, 1, 0.94], outline: false, map: cl, side: THREE.DoubleSide, rough: 0.92 })));
    // Стальные наручи, обмотанные серой тканью, обмотки на кистях
    for (const el of [this.elbowL, this.elbowR]) {
      base(part(lathe('dwbracer', [[0.068 * L, -0.23], [0.078 * L, -0.19], [0.086 * L, -0.05], [0.082 * L, -0.0]], 12), STL, { outline: 0.012, ...M }), el);
      for (const y of [-0.06, -0.12, -0.18]) base(part(G.torus(0.084 * L, 0.012, Math.PI * 2, 4, 14), 0x8a8a86, { pos: [0, y, 0], rot: [Math.PI / 2 + y, 0, 0], outline: false, map: cl }), el);
    }
    for (const hd of [this.handL, this.handR]) base(part(G.torus(0.06 * L, 0.014, Math.PI * 2, 4, 12), 0x9a9a96, { pos: [0, 0.06, 0], rot: [Math.PI / 2, 0, 0], outline: false, map: cl }), hd);
    // Кольчуга на голенях и наколенники
    for (const kn of [this.kneeL, this.kneeR]) {
      base(part(lathe('dwmail2', [[0.094 * L, 0.03], [0.099 * L, -0.02], [0.101 * L, -this.B.shin * 0.45], [0.096 * L, -this.B.shin * 0.8], [0.09 * L, -this.B.shin * 0.86]], 20), 0x9aa0a6, { outline: 0.01, map: chainTex(), metal: 0.6, rough: 0.45 }), kn);
      base(part(G.sphere(0.08 * L, 12, 8), STL, { pos: [0, 0.0, 0.03], scale: [1, 0.9, 0.8], outline: 0.012, ...M }), kn);
    }
    // Стальные носки и ранты на сапогах
    for (const an of [this.ankleL, this.ankleR]) {
      const g = new THREE.Group();
      // Стальной носок по форме башмака, кант с заклёпками, ремень через подъём с пряжкой
      const tip = 0.03 + 0.075 * 2.1 * 1.12 - 0.0008;
      g.add(part(vampBand(L, 0.112 * L, tip * L, 0.008, 0.008, { toe: 1.12, nv: 8, arc: 2.05 }), STL_D, { outline: false, ...M }));
      g.add(part(vampBand(L, 0.103 * L, 0.116 * L, 0.012, 0.012, { toe: 1.12, nv: 2, arc: 2.05 }), 0xb08a48, { outline: false, metal: 0.85, rough: 0.34 }));
      if (fine()) {
        for (let i = -2; i <= 2; i++) g.add(part(G.sphere(0.0085, 6, 4), 0xe0c890, { pos: vampPoint(L, i * 0.62, 0.1095 * L, 0.014, 1.12), outline: false, metal: 0.9, rough: 0.3 }));
        g.add(part(vampBand(L, 0.036 * L, 0.066 * L, 0.009, 0.009, { toe: 1.12, nv: 2, arc: 1.9 }), 0x3a2218, { outline: false, map: leatherTex() }));
        const bk = buckle(0.05, 0.046, 0xb08a48, { metal: 0.85, rough: 0.34 });
        bk.position.set(...vampPoint(L, 0.55, 0.051 * L, 0.012, 1.12));
        bk.rotation.set(-0.95, 0.35, -0.5);
        g.add(bk);
      }
      an.add(g);
      this.pawParts.push(g);
    }
    // На поясе: пороховница, сумка с пулями, кисет и молоточек механика
    if (fine()) {
      const ph = powderHorn(1.25);
      this.hang(ph, 1.72, 0.03, 0.12, 0.25, 0.12);
      base(ph);
      base(this.hang(pouch(0.15, 0.15, 0.08, 0x6a3f24, 0xc8a24a), 2.35, 0.13, 0.055, 0.12));
      base(this.hang(pouch(0.12, 0.13, 0.07, 0x4a2e1c, 0xc8a24a), -2.35, 0.13, 0.055, 0.12));
      const hm = new THREE.Group();
      hm.add(part(G.cyl(0.0115, 0.0135, 0.24, 8), 0x8a5a30, { pos: [0, -0.1, 0], outline: false, map: woodTex() }));
      hm.add(part(block(0.105, 0.05, 0.046, 0.008), STL_D, { pos: [0, 0.01, 0], outline: false, ...M }));
      hm.add(part(plate('dwPick', [[0, -0.02], [0, 0.02], [-0.075, -0.012]], 0.026, 0.004), STL_D, { pos: [-0.05, 0.01, 0], outline: false, ...M }));
      hm.add(part(G.torus(0.024, 0.006, Math.PI * 2, 5, 12), 0x4a2e1c, { pos: [0, -0.03, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
      base(this.hang(hm, -1.75, 0.11, 0.07, 0.16, 0.08));
    }
    void st;
  }

  /** Купец: одежда и поклажа — в trader.ts, здесь — живот на своей мягкой кости. */
  private buildTrader() {
    const g = (this.belly = new THREE.Group());
    g.userData.anim = true;
    g.position.set(0, 0.17, 0.02);
    this.torsoG.add(g);
    this.body.userData.soft = { from: this.torsoG, to: g, at: [0, 0.17, 0.16], r: [0.62, 0.42, 0.34] } satisfies Soft;
    buildTrader({
      B: this.skinB,
      elbows: [this.elbowL, this.elbowR],
      knees: [this.kneeL, this.kneeR],
      limb: this.B.limb,
      shin: this.B.shin,
      base: (o, to = this.torsoG) => (this.baseAdd(to, o), o),
      cloth: (o) => this.cloth(o),
      hang: (o, a, y, off, tilt, roll) => this.hang(o, a, y, off, tilt, roll),
      neck: (o) => void this.neckwear.push(o),
    });
    this.browPair();
  }

  private buildUmbra() {
    buildUmbra({
      B: this.skinB,
      elbows: [this.elbowL, this.elbowR],
      knees: [this.kneeL, this.kneeR],
      limb: this.B.limb,
      shin: this.B.shin,
      fore: this.B.fore,
      base: (o, to = this.torsoG) => (this.baseAdd(to, o), o),
      cloth: (o) => this.cloth(o),
      hang: (o, a, y, off, tilt, roll) => this.hang(o, a, y, off, tilt, roll),
      neck: (o) => void this.neckwear.push(o),
      chain: (pivot, parts, len) => void this.addChain(this.torsoG, pivot, parts, 'cape', len, 3, 1.15),
    });
    this.browPair();
  }

  private buildAlchemist() {
    buildAlchemist({
      B: this.skinB,
      arms: [this.armL, this.armR],
      elbows: [this.elbowL, this.elbowR],
      knees: [this.kneeL, this.kneeR],
      limb: this.B.limb,
      shin: this.B.shin,
      upper: this.B.upper,
      fore: this.B.fore,
      base: (o, to = this.torsoG) => (this.baseAdd(to, o), o),
      cloth: (o) => this.cloth(o),
      hang: (o, a, y, off, tilt, roll) => this.hang(o, a, y, off, tilt, roll),
      neck: (o) => void this.neckwear.push(o),
    });
    this.browPair();
  }

  /** Живот колышется: шаги и удары о землю толкают его вниз, дыхание раздувает, в рывке пузом вперёд он как бочка. */
  private moveBelly(dt: number, run: number, puff: number) {
    const b = this.belly;
    if (!b) return;
    const q = this.bellyQ;
    if (this.lastFall !== q.fall) {
      q.fall = this.lastFall;
      q.v -= 0.55 * run;
    }
    const d = Math.min(dt, 0.04);
    q.v += (-q.y * 260 - q.v * 9) * d;
    q.y = THREE.MathUtils.clamp(q.y + q.v * d, -0.05, 0.05);
    q.pv += ((puff - q.p) * 320 - q.pv * 15) * d;
    q.p += q.pv * d;
    const s = 1 + q.p * 0.24 + Math.sin(this.t * 2.2) * 0.012;
    b.position.y = 0.17 + q.y;
    b.scale.set(s + q.y * 0.9, s - q.y * 1.6, s + q.y * 1.2 + q.p * 0.1);
    b.rotation.set(0, 0, Math.cos(this.walkPhase) * 0.05 * run);
  }

  private buildHeadgear(it: Item | null) {
    this.headgear.clear();
    this.visor = null;
    // Качающиеся части старого шлема (плюмаж, кончик шляпы, хвост капюшона) уходят вместе с ним
    this.flaps = this.flaps.filter((f) => {
      for (let o: THREE.Object3D | null = f.o; o; o = o.parent) if (o === this.headgear) return false;
      return true;
    });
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
      // Купол с вырезом для лица; под ним кольчужный капюшон, обрамляющий щёки и подбородок
      const face = 0.86;
      const open = (x: number, y: number, z: number) => z > 0 && y < 0.205 && Math.abs(Math.atan2(x, z)) < face;
      H.add(part(clipTris('bascinetOpen', lathe('bascinetD', Array.from({ length: 29 }, (_, i) => { const y = 0.55 - i * 0.03107; return [i ? R(y) : 0, y] as [number, number]; }), 64), (x, y, z) => !open(x, y, z)), STL, { outline: 0.03, side: THREE.DoubleSide, ...M }));
      const rim: [number, number, number][] = [];
      for (let k = 0; k <= 22; k++) {
        const u = (k / 22) * 2 - 1;
        const au = Math.abs(u);
        const an = Math.sign(u) * Math.min(1, au * 1.9) * face;
        const y = au < 0.5 ? 0.215 : 0.215 - ((au - 0.5) / 0.5) * 0.52;
        rim.push([Math.sin(an) * (R(y) + 0.004), y, Math.cos(an) * (R(y) + 0.004)]);
      }
      H.add(part(tube('bascrim', rim, 0.017, 0.017, 6, 44), 0xcda34c, { outline: false, metal: 0.88, rough: 0.28 }));
      // У настоящего лица вырез ниже: рот и подбородок открыты
      const [CY, RY] = this.face ? [-0.1, 0.33] : [-0.06, 0.285];
      H.add(part(clipTris(`bascoif${CY}`, lathe('bascoifL', Array.from({ length: 23 }, (_, i) => { const y = 0.27 - i * 0.0314; return [curve([[0.27, 0.36], [0.18, 0.415], [0.02, 0.432], [-0.16, 0.425], [-0.32, 0.405], [-0.42, 0.41]], y), y] as [number, number]; }), 64), (x, y, z) => !(z > 0 && (x / 0.285) ** 2 + ((y - CY) / RY) ** 2 < 1)), 0x8f979f, { side: THREE.DoubleSide, outline: false, map: chainTex(), metal: 0.6, rough: 0.45 }));
      {
        // Валик по краю кольчужного капюшона: ровная рамка вокруг лица
        const cf: [number, number, number][] = [];
        for (let i = 0; i <= 28; i++) {
          const q = (i / 28) * Math.PI * 2;
          const x = Math.sin(q) * 0.287;
          const y = CY + Math.cos(q) * (RY + 0.002);
          const R0 = curve([[0.27, 0.36], [0.18, 0.415], [0.02, 0.432], [-0.16, 0.425], [-0.32, 0.405], [-0.42, 0.41]], Math.min(0.27, y));
          const low = THREE.MathUtils.smoothstep(-y, 0.18, 0.34);
          cf.push([x, y + low * 0.022, Math.sqrt(Math.max(0.01, R0 * R0 - x * x)) - 0.004 + low * 0.03]);
        }
        H.add(part(tube(`bascoifrim${CY}`, cf, 0.022, 0.022, 8, 60), 0x7a4a2c, { outline: false, map: leatherTex(), rough: 0.7 }));
      }
      // Забрало на шарнирах у висков: в бою опущено, в покое поднято на купол — лицо открыто
      const V = new THREE.Group();
      V.userData.anim = true;
      V.position.set(0, 0.075, 0.0);
      H.add(V);
      this.visor = V;
      const vadd = (o: THREE.Object3D) => {
        o.position.y -= 0.075;
        V.add(o);
      };
      const a = 1.15;
      vadd(part(visorGeo(lathe('visorup', prof([0.225, 0.16, 0.115, 0.075], 0.03), 16, -a, a * 2), 0, 0.03), STL, { side: THREE.DoubleSide, outline: 0.02, ...M }));
      vadd(part(visorGeo(lathe('visorlo', prof([0.03, -0.03, -0.1, -0.18, -0.27, -0.36], 0.03), 16, -a, a * 2), 0.13, 0), STL, { side: THREE.DoubleSide, outline: 0.02, ...M }));
      // Боковины забрала у шарниров и дыхательные отверстия
      for (const s of [-1, 1]) {
        vadd(part(lathe(`visorside${s}`, prof([0.13, 0.05, -0.04], 0.03), 6, s > 0 ? 1.1 : -1.62, 0.52), STL, { side: THREE.DoubleSide, outline: false, ...M }));
        vadd(part(G.sphere(0.046, 12, 8), 0xc7ced6, { pos: [s * 0.482, 0.075, 0.0], scale: [0.6, 1, 1], outline: 0.01, metal: 0.85, rough: 0.25 }));
        if (fine()) for (let k = 0; k < 6; k++) vadd(part(G.sphere(0.011, 6, 4), 0x15171a, { pos: [s * (0.17 + (k % 3) * 0.055), -0.12 - Math.floor(k / 3) * 0.06, 0.462 - (k % 3) * 0.036], outline: false, rough: 0.9 }));
      }
      vadd(part(lathe('visorslit', prof([0.085, 0.02], 0.018), 12, -1.0, 2.0), 0x101215, { outline: false, rough: 0.9 }));
      H.add(part(tube('bascridge', [[0, 0.2, R(0.2) + 0.008], [0, 0.38, 0.335], [0, 0.48, 0.225], [0, 0.537, 0.1], [0, 0.553, 0], [0, 0.537, -0.1], [0, 0.48, -0.225], [0, 0.38, -0.335], [0, 0.24, -0.413]], 0.018, 0.018, 6, 24), 0xcda34c, { outline: false, metal: 0.85, rough: 0.25 }));
      // Горжет из двух расходящихся пластин
      H.add(part(this.face ? openGorget(lathe('bgorget1r', [[0.405, -0.29], [0.42, -0.33], [0.45, -0.4]], 40)) : lathe('bgorget1', [[0.405, -0.29], [0.45, -0.4]], 22), STL, { side: THREE.DoubleSide, outline: 0.02, ...M }));
      H.add(part(lathe('bgorget2', [[0.44, -0.385], [0.53, -0.49]], 22), STL, { side: THREE.DoubleSide, outline: 0.02, ...M }));
      if (fine()) H.add(part(rivetRing(0.448, 12, 0.015), 0xd6dde3, { pos: [0, -0.39, 0], outline: false }));
      // Плюмаж: держатель на макушке и пышный завиток красных перьев назад (перья качаются — своя кость)
      H.add(part(G.cyl(0.045, 0.06, 0.08, 10), 0xc7ced6, { pos: [0, 0.56, -0.01], outline: 0.01, metal: 0.85, rough: 0.25 }));
      const plumeAt = H.children.length;
      const curl = (dx: number, k: number): [number, number, number][] => [
        [dx * 0.3, 0.57, 0.0],
        [dx, 0.7, -0.04 * k],
        [dx * 1.2, 0.79, -0.18 * k],
        [dx * 1.25, 0.76, -0.36 * k],
        [dx * 1.1, 0.62, -0.5 * k],
        [dx * 0.9, 0.44, -0.55 * k],
        [dx * 0.7, 0.3, -0.5 * k],
      ];
      // Три страусовых пера: среднее выше и светлее, боковые темнее, расходятся в стороны
      const PL = { outline: false as const, map: plumeTex(), rough: 0.85 };
      H.add(part(ostrich('knight0', curl(0, 1), 0.155, [0, 0.2, 1], 1), 0xdb3b2a, PL));
      for (const s of fine() ? [-1, 1] : []) {
        const c = curl(s * 0.085, 0.86).map(([x, y, z]) => [x * 1.25, y - 0.035, z] as [number, number, number]);
        H.add(part(ostrich(`knight${s}`, c, 0.125, [s * 0.75, 0.1, 0.7], 5 + s), 0xa3241b, PL));
      }
      this.addFlap(H, [0, 0.58, 0], H.children.slice(plumeAt), 'plume');
    } else if (this.cls === 'hunter') {
      if (!this.face) hunterHair(this.headgear);
      // Хохолок из вороньих перьев
      featherCrest(this.headgear);
    } else if (this.cls === 'werewolf') {
      // Своя шерсть вместо головного убора
    } else if (this.cls === 'umbra') {
      umbraHood(this.headgear, (parts, pivot, len) => this.addChain(this.headgear, pivot, parts, 'cape', len, 4, 0.5));
    } else if (this.cls === 'alchemist') {
      alchemistHead(this.headgear);
    } else if (this.cls === 'trader') {
      traderHat(this.headgear, (at, pivot, parts) => this.addFlap(at, pivot, parts, 'plume'));
    } else if (this.cls === 'dwarf') {
      // Рогатый шлем: стальной купол, налобный обод, гребень-клин на лбу, шип на макушке, загнутые рога
      const STL = 0xb0b4b8;
      const M = { metal: 0.8, rough: 0.28, map: metalTex() };
      const Hg = this.headgear;
      // Клёпаный купол: четыре стальные дольки, между ними накладные рёбра с заклёпками
      const DP: [number, number][] = [[0, 0.52], [0.09, 0.513], [0.18, 0.487], [0.27, 0.437], [0.35, 0.362], [0.41, 0.27], [0.446, 0.16], [0.46, 0.04]];
      const DR = (y: number) => curve(DP.map(([rr, yy]) => [yy, rr] as [number, number]), y);
      Hg.add(part(lathe('dwHelm3', DP, 28), STL, { pos: [0, 0.02, -0.01], outline: 0.03, ...M }));
      const BRZ = 0xb08a48;
      const BM = { metal: 0.85, rough: 0.34, map: metalTex() };
      for (let q = 0; q < 4; q++) {
        const a = Math.PI / 4 + (q * Math.PI) / 2;
        const pts: [number, number, number][] = [];
        for (let k = 0; k <= 8; k++) {
          const y = 0.05 + (0.47 * k) / 8;
          const rr = Math.max(0.0, y > 0.515 ? 0.02 : DR(y)) + 0.006;
          pts.push([Math.sin(a) * rr, y + 0.02, Math.cos(a) * rr - 0.01]);
        }
        Hg.add(part(tube(`dwRib${q}`, pts, 0.026, 0.022, 8, 22, 0.55), BRZ, { outline: false, ...BM }));
        if (fine()) for (let k = 1; k < 7; k += 2) Hg.add(part(G.sphere(0.014, 7, 5), 0xe0c890, { pos: pts[k].map((c, n) => (n === 1 ? c : c * 1.05)) as [number, number, number], outline: false, metal: 0.9, rough: 0.28 }));
      }
      // Обод двумя валиками с чеканной полосой между ними
      Hg.add(part(lathe('dwBand', [[0.462, -0.02], [0.486, -0.012], [0.488, 0.01], [0.476, 0.022], [0.476, 0.092], [0.486, 0.104], [0.482, 0.126], [0.452, 0.132]], 32), 0x8d949b, { pos: [0, 0.02, -0.01], outline: 0.008, ...M }));
      if (fine()) for (let k = 0; k < 18; k++) {
        const a = ((k + 0.5) / 18) * Math.PI * 2;
        Hg.add(part(plate('dwRhomb', [[0, 0.026], [0.03, 0], [0, -0.026], [-0.03, 0]], 0.01, 0.004), BRZ, { pos: [Math.sin(a) * 0.478, 0.077, Math.cos(a) * 0.478 - 0.01], rot: [0, a, 0], outline: false, ...BM }));
      }
      Hg.add(part(plate('dwBrowPlate', [[-0.13, 0.12], [0, 0.32], [0.13, 0.12], [0.09, -0.04], [0, -0.1], [-0.09, -0.04]], 0.04, 0.012), STL, { pos: [0, 0.14, 0.455], rot: [-0.25, 0, 0], outline: 0.012, ...M }));
      Hg.add(part(plate('dwBrowIn', [[-0.09, 0.115], [0, 0.255], [0.09, 0.115], [0.06, -0.02], [0, -0.062], [-0.06, -0.02]], 0.02, 0.008), BRZ, { pos: [0, 0.14, 0.478], rot: [-0.25, 0, 0], outline: false, ...BM }));
      Hg.add(part(lathe('dwCap', [[0, 0.24], [0.012, 0.2], [0.04, 0.08], [0.062, 0.03], [0.1, 0.012], [0.11, -0.012]], 14), BRZ, { pos: [0, 0.535, -0.01], outline: 0.01, ...BM }));
      Hg.add(part(G.cone(0.034, 0.12, 8), STL, { pos: [0, 0.3, 0.47], rot: [0.9, 0, 0], outline: 0.008, ...M }));
      for (const sd of [-1, 1]) {
        Hg.add(part(horn(`dwHorn${sd}`, [[sd * 0.4, 0.22, 0.02], [sd * 0.56, 0.3, 0.04], [sd * 0.68, 0.5, 0.06], [sd * 0.64, 0.74, 0.04], [sd * 0.54, 0.84, 0.02]], 0.088, 0.01, { base: 0x5a4632, tip: 0xe8dcc0, rings: 9 }), 0xffffff, { outline: false, rough: 0.5 }));
        Hg.add(part(G.torus(0.085, 0.02, Math.PI * 2, 5, 14), 0x9ca2a8, { pos: [sd * 0.41, 0.23, 0.02], rot: [0, Math.PI / 2, sd * 0.4], outline: false, ...M }));
      }
    } else if (this.cls === 'summoner') {
      // Тёмный остроконечный капюшон, глубоко надвинутый на лоб
      const spec: HoodSpec = { r: [0.465, 0.53, 0.51], w: 0.325, top: 0.345, bot: 0.44, peak: 0.07, folds: 0.022, back: 0.08 };
      this.headgear.add(part(crumpled('sumhood', hoodGeo('sumhood', spec), 0.012, [5, 3.2, 5], (_x, _y, z) => (z > 0.3 ? 0.2 : 1)), 0x34303a, { outline: false, map: clothTex(), rough: 0.92, side: THREE.DoubleSide }));
      this.headgear.add(part(tube('sumhoodrim', hoodRim(spec), 0.034, 0.034, 8, 64), 0x2c2830, { outline: false, map: clothTex() }));
      this.headgear.add(part(tube('sumhoodedge', hoodLine(spec, 0.07, 0.012), 0.01, 0.01, 5, 96), 0x8a5ac0, { outline: false, rough: 0.6 }));
      if (fine()) {
        // Вышитая тесьма вдоль лица
        const r0 = hoodLine(spec, 0.075, 0.014, 32), r1 = hoodLine(spec, 0.2, 0.014, 32);
        this.headgear.add(part(sheet('sumhoodbr', 64, 3, (u, v) => { const i = u * 32, k = Math.min(31, Math.floor(i)), f = i - k; const p = (l: V3[]): V3 => [0, 1, 2].map((j) => l[k][j] + (l[k + 1][j] - l[k][j]) * f) as V3; const a = p(r0), b = p(r1); return [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * v) as V3; }, [14, 1]), 0x9a6ad0, { outline: false, map: braidTex(), rough: 0.6, metal: 0.25, side: THREE.DoubleSide }));
        // Длинный мягкий кончик капюшона: поднимается и свисает назад, гнётся цепочкой и качается на бегу
        const tip = part(crumpled('sumHoodTip2', tube('sumHoodTip2', [[0, 0.36, -0.02], [0, 0.58, -0.1], [0, 0.76, -0.24], [0, 0.82, -0.42], [0, 0.74, -0.58], [0, 0.56, -0.66]], 0.3, 0.025, 20, 44), 0.022, [3.4, 8, 3.4]), 0x34303a, { outline: 0.02, map: clothTex() });
        this.headgear.add(tip);
        this.hatChain(this.headgear, tip, [[0, 0.5, -0.06], [0, 0.76, -0.24], [0, 0.8, -0.48]]);
      } else this.headgear.add(part(tube('sumHoodTip', [[0, 0.38, -0.02], [0, 0.56, -0.1], [0, 0.72, -0.2], [0, 0.84, -0.34]], 0.3, 0.02, 12, 16), 0x34303a, { outline: 0.02, map: clothTex() }));
    } else if (this.cls === 'mage') {
      // Шляпа с широкими полями и мягким загнутым концом, золотая лента
      const col = 0x6c44a8;
      const H = this.headgear;
      const cl = clothTex();
      const GM = { outline: false as const, metal: 0.78, rough: 0.32 };
      // Поля: волнистые, спереди приспущены, снизу темнее; по краю — золотой шнур
      const brim = (u: number, a: number, dy: number): [number, number, number] => {
        const r = 0.3 + 0.47 * u + 0.012 * u * Math.sin(a * 3 + 1);
        const y = 0.245 - 0.085 * u ** 1.5 + u * u * (0.036 * Math.sin(a * 2 + 0.5) + 0.017 * Math.sin(a * 5 + 2) - 0.02 * Math.cos(a)) + dy;
        return [Math.sin(a) * r, y, Math.cos(a) * r];
      };
      const nb = fine() ? 72 : 30;
      H.add(part(sheet('magebrimT', nb, 6, (u, v) => brim(v, u * Math.PI * 2, 0.008), [8, 1.5], true), col, { outline: false, map: cl }));
      H.add(part(sheet('magebrimB', nb, 6, (u, v) => brim(v, -u * Math.PI * 2, -0.012), [8, 1.5], true), 0x4c2d80, { outline: false, map: cl }));
      H.add(part(tube('magebrimE', Array.from({ length: 49 }, (_, i) => brim(1.005, (i / 48) * Math.PI * 2, -0.002)), 0.014, 0.014, 6, 96), 0xe2b54a, GM));
      const hat = part(crumpled('magehat2', tube('magehat', [[0, 0.22, 0], [0, 0.52, -0.02], [0.02, 0.78, -0.1], [0.1, 0.98, -0.22], [0.28, 1.04, -0.3], [0.42, 0.94, -0.32]], 0.37, 0.03, 22, 44), 0.026, [3.2, 9, 3.2], (_x, y) => THREE.MathUtils.smoothstep(y, 0.34, 0.6)), col, { outline: 0.02, map: cl });
      H.add(hat);
      // Мягкий конец шляпы гнётся цепочкой из трёх костей и покачивается на бегу
      if (fine()) this.hatChain(H, hat, [[0, 0.5, -0.02], [0.01, 0.72, -0.08], [0.07, 0.92, -0.18]]);
      H.add(part(G.halfSphere(0.36), col, { pos: [0, 0.22, 0], scale: [1, 0.75, 1], outline: false, map: cl }));
      // Лента с тиснением, пряжка-звезда с камнем и заткнутое за ленту перо
      H.add(part(lathe('mageband2', [[0.374, 0.245], [0.381, 0.262], [0.369, 0.335], [0.357, 0.345]], 40), 0x3c2168, { outline: false, map: cl }));
      for (const [y, r] of [[0.25, 0.379], [0.341, 0.361]] as const) H.add(part(G.torus(r, 0.0085, Math.PI * 2, 6, 40), 0xe2b54a, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], ...GM }));
      const st5 = (k: number) => plate(`star5|${k}`, Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; const r = (i % 2 ? 0.4 : 1) * 0.05 * k; return [Math.sin(a) * r, Math.cos(a) * r] as [number, number]; }), 0.006, 0.0015);
      if (fine()) {
        H.add(part(st5(1.6), 0xf0c860, { pos: [0, 0.296, 0.383], rot: [-0.14, 0, 0], ...GM }));
        H.add(bead(0.022, 0x59d8ff, [0, 0.296, 0.394], 0.9));
        for (let i = 1; i < 12; i++) { const a = (i / 12) * Math.PI * 2; H.add(part(st5(0.45), 0xe2b54a, { pos: [Math.sin(a) * 0.374, 0.296, Math.cos(a) * 0.374], rot: [0, a, 0], ...GM })); }
        const f = new THREE.Group();
        f.add(part(featherGeo(0.46, 0.055, 0.2, 5), 0xf2ecff, { outline: false, map: plumeTex(), side: THREE.DoubleSide, rough: 0.7 }));
        f.position.set(-0.375, 0.265, 0.05);
        f.rotation.set(-0.6, -1.4, 0.36, 'ZXY');
        H.add(f);
      }
    } else {
      const col = it ? (it.tpl === 'helm' ? HELM_COLORS.helm[r] : HELM_COLORS.hood[r]) : 0x4f7a3a;
      // Капюшон лучника: глубокий, с кожаной окантовкой вокруг лица, заплатой со стежками и острым концом
      const Hg = this.headgear;
      // Сдвинут чуть назад: открывает лицо и чёлку
      const spec: HoodSpec = { r: [0.46, 0.525, 0.5], w: 0.33, top: 0.375, bot: 0.45, peak: 0.05, folds: 0.018, back: 0.1 };
      Hg.add(part(crumpled('archhood', hoodGeo('archhood', spec), 0.012, [5, 3.2, 5], (_x, y, z) => (z > 0.3 ? 0.2 : 1) * (y < 0.4 ? 1 : 0.5)), col, { outline: false, map: clothTex(), rough: 0.92, side: THREE.DoubleSide }));
      Hg.add(part(tube('archhoodrim', hoodRim(spec), 0.03, 0.03, 8, 64), 0x7a4626, { outline: false, map: leatherTex() }));
      if (fine()) Hg.add(part(tube('archhoodst', hoodLine(spec, 0.06, 0.007), 0.006, 0.006, 4, 96), 0xd8b478, { outline: false }));
      if (!it && fine()) {
        // Длинный хвост капюшона по спине: гнётся цепочкой и вьётся на бегу
        const tail = part(crumpled('hoodtail', tube('hoodtail', [[0, 0.32, -0.28], [0, 0.16, -0.5], [0, -0.15, -0.72], [0.02, -0.5, -0.88], [0.04, -0.85, -0.92], [0.05, -1.25, -0.88]], 0.15, 0.03, 14, 44, 0.7), 0.016, [5, 7, 5]), col, { outline: 0.014, map: clothTex(), rough: 0.9 });
        Hg.add(tail);
        this.addChain(Hg, [0, 0.18, -0.48], [tail], 'cape', 1.2, 3, 0.45);
      }
      const lt = leatherTex();
      const patch = part(plate('hoodpatch', [[-0.09, -0.08], [0.1, -0.09], [0.11, 0.07], [-0.08, 0.09]], 0.012, 0.003), 0x8a5230, { outline: false, map: lt });
      patch.position.set(0.24, 0.36, 0.18);
      patch.lookAt(0.24 * 3, 0.36 * 3 + 0.1, 0.18 * 3);
      Hg.add(patch);
      if (fine())
        for (let i = 0; i < 6; i++) {
          const st = part(G.box(0.03, 0.006, 0.006), 0xe0c890, { outline: false });
          const u = (i % 3) / 2 - 0.5;
          const side = i < 3 ? 1 : -1;
          st.position.copy(patch.position).add(new THREE.Vector3(u * 0.14, side * 0.07, 0).applyQuaternion(patch.quaternion)).addScaledVector(patch.position.clone().normalize(), 0.008);
          st.quaternion.copy(patch.quaternion);
          st.rotateZ(Math.PI / 2);
          Hg.add(st);
        }
      if (it?.tpl === 'helm') {
        Hg.add(part(G.torus(0.42, 0.05, Math.PI * 2, 6, 24), 0xc7ced6, { pos: [0, 0.18, 0], rot: [Math.PI / 2 - 0.2, 0, 0], outline: false }));
      }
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

  /**
   * Манекен для иконки лавки: остаётся только место вещи — торс с рукавами или голени со ступнями. Вызывать до
   * setEquip: спрятанное в склейку не попадает, а поза склейки и есть поза снимка.
   */
  mannequin(slot: 'armor' | 'boots', tpl: string, rarity: Rarity) {
    // Подкладка: тёмное нутро ворота и голенища вместо шеи и ноги
    const linen = slot === 'boots' && rarity === 'common' && (tpl === 'boots' || tpl === 'greaves');
    const lining = linen ? toon(0xc8b48e, { map: clothTex(), rough: 0.95 }) : toon(0x1c1614, { rough: 0.95 });
    unbake(this.body);
    this.root.children[0].visible = false;
    this.hips.visible = false;
    if (this.spiritOrbs) this.spiritOrbs.visible = false;
    if (slot === 'armor') {
      for (const o of [this.head, this.handL, this.handR, this.quiver, this.foldWings, this.shield, this.freeHandL]) if (o) o.visible = false;
      this.bare = true;
      if (this.neck) {
        this.neck.material = lining;
        // Нутро ворота — от плеч до 0,84 (у героя с настоящей головой эта деталь короче)
        this.neck.scale.y = this.face ? 2.5 : 0.69;
        this.neck.position.y = this.face ? -1.135 : 0.15;
      }
      for (const [arm, elbow, s] of [[this.armL, this.elbowL, -1], [this.armR, this.elbowR, 1]] as const) {
        // У купца руки шире: иначе рукава тонут в животе
        arm.rotation.set(0.06, 0, s * (this.belly ? 0.8 : 0.3));
        elbow.rotation.set(-0.3, 0, -s * (this.belly ? 0.35 : 0.1));
      }
      return;
    }
    // Обувь: пара голеней сама по себе, без мантий и юбок
    this.loose = true;
    this.torsoG.visible = false;
    for (const [knee, s] of [[this.kneeL, -1], [this.kneeR, 1]] as const) {
      this.body.add(knee);
      knee.position.set(s * 0.13 * this.B.limb, this.B.shin + ANKLE_H, s * 0.05);
      knee.rotation.set(0, s * 0.18, 0);
      const shin = knee.children[0] as THREE.Mesh;
      const k = tpl === 'greaves' ? (rarity === 'common' ? 0.8 : 0.98) : tpl === 'furboots' ? 0.68 : 0.74;
      shin.material = lining;
      // Икра шире голенища — иначе подкладка вылезала бы наружу
      const w = tpl === 'greaves' || (tpl !== 'spurs' && rarity === 'common') ? 1 : 0.8;
      shin.scale.set(w, k, w);
      shin.position.y = -this.B.shin * (1 - k);
    }
  }

  /** Портновский манекен под доспехом: ни шерсти, ни своих вещей героя — только то, что продаётся. */
  private dressForm(tpl: string) {
    const own = new Set<THREE.Object3D>([this.torso, ...this.sleeves, ...this.built.parts]);
    if (this.neck) own.add(this.neck);
    // Живот купца — кость: без неё доспех некуда было бы привязать
    if (this.belly) own.add(this.belly);
    if (tpl !== 'harness' || this.cls === 'mage') for (const m of [...this.trimMeshes, ...this.robeHem]) own.add(m);
    const walk = (g: THREE.Object3D) => {
      for (const c of g.children) {
        if (own.has(c) || !c.visible) continue;
        let has = false;
        c.traverse((o) => { if (own.has(o)) has = true; });
        if (has) walk(c);
        else c.visible = false;
      }
    };
    for (const g of [this.torsoG, this.armL, this.armR]) walk(g);
    // Вместо шкуры оборотня — простые формы под ней
    if (this.cls === 'werewolf') for (const m of [this.torso, ...this.sleeves]) m.visible = true;
    if (this.neck && tpl === 'harness') this.neck.material = toon(DUMMY, { map: clothTex(), rough: 0.9 });
  }

  /** Надеть снаряжение; true — модель пришлось пересобрать (это самая долгая работа с героем). */
  setEquip(eq: Equip | null): boolean {
    const key = eq ? Object.values(eq).map((i) => (i ? i.id : '-')).join('|') : 'none';
    if (key === this.equipKey) return false;
    this.finishChange();
    this.equipKey = key;
    this.lastEquip = eq;
    unbake(this.body);
    this.torso.geometry = this.torsoFull;
    if ((this.look?.path ?? null) !== this.path) {
      this.look?.dispose();
      this.look = this.path ? new PathLook(this.path, this.cls, { torso: this.torsoG, head: this.head, armL: this.armL, armR: this.armR, root: this.root }) : null;
      if (this.look && this.riteNext) {
        this.look.birth();
        this.riteT = 0;
        this.riteBorn = true;
        this.castT = this.castDur;
        this.fidgetT = -1;
      }
      this.riteNext = false;
    }
    // Снимаем всё, что было надето
    for (const o of this.built.parts) o.removeFromParent();
    // Цепочки плащей прошлого доспеха уходят вместе с ним
    for (const f of this.flaps) if (f.o.userData.equip) f.o.removeFromParent();
    this.flaps = this.flaps.filter((f) => !f.o.userData.equip);
    this.clings = this.clings.filter((c) => !c.at.userData.equip);
    this.weapon.removeFromParent();
    this.weapon2?.removeFromParent();
    this.weapon2 = null;
    for (const s of ['R', 'L'] as const) this.turnG[s]?.removeFromParent();
    this.turnG = { R: null, L: null };
    this.built = { parts: [], glow: [], spin: [] };
    const rig: Rig = { torso: this.torsoG, head: this.head, armL: this.armL, armR: this.armR, legL: this.legL, legR: this.legR, foreL: this.elbowL, foreR: this.elbowR, shinL: this.kneeL, shinR: this.kneeR, footL: this.ankleL, footR: this.ankleR, shinLen: this.B.shin, foreLen: this.B.fore, limb: this.B.limb, torsoMesh: this.torso, dummy: this.bare };

    // Доспех: своя модель для лат, мантии и кожаного доспеха
    const armor = eq?.armor ?? null;
    let torsoCol = this.baseTorsoColor;
    let sleeveCol = this.baseSleeveColor;
    let metal = !!METAL_TORSO[this.cls] || !!METAL_SLEEVE[this.cls];
    let sleeveMap: THREE.Texture | undefined;
    let keepOwn = false;
    if (armor) ({ torso: torsoCol, sleeve: sleeveCol, metal, sleeveMap, keep: keepOwn = false } = buildClassArmor(rig, armor.tpl, armor.rarity, this.cls, this.built, !!eq?.amulet));
    // Под полами камзола и под поясом упряжи — штаны, а не жилет
    if (armor?.tpl === 'coat' || (armor?.tpl === 'harness' && (this.cls === 'warrior' || this.cls === 'hunter' || this.cls === 'dwarf'))) torsoCol = LEG_COL[this.cls];
    if (keepOwn) {
      torsoCol = this.baseTorsoColor;
      sleeveCol = this.baseSleeveColor;
    }
    // У воина без доспеха из лавки торс — сюрко из ткани, рукава — сталь
    // Без доспеха — свой крой класса: кираса гнома, стальные рукава рыцаря, кожаные рукава гнома, мех оборотня
    const base = !armor || keepOwn;
    const steel = { map: metalTex(), metal: 0.78, rough: 0.3 };
    const ownTorso = this.cls === 'werewolf' ? { map: furTex() } : METAL_TORSO[this.cls] ? steel : { map: clothTex() };
    const ownSleeve = this.cls === 'werewolf' ? { map: furTex() } : METAL_SLEEVE[this.cls] ? steel : { map: clothTex() };
    this.torso.material = toon(torsoCol, base ? ownTorso : metal ? {} : { map: clothTex() });
    if (this.bare) this.dressForm(armor?.tpl ?? '');
    const wolfForm = this.bare && this.cls === 'werewolf';
    if (wolfForm) this.torso.material = toon(DUMMY, { map: clothTex(), rough: 0.9 });
    for (const sl of this.sleeves) sl.material = wolfForm ? toon(DUMMY, { map: clothTex(), rough: 0.9 }) : toon(sleeveCol, base ? ownSleeve : sleeveMap ? { map: sleeveMap, ...(metal ? { metal: 0.85 } : { metal: 0, rough: sleeveMap === grainTex() ? 0.62 : 0.88 }) } : metal ? {} : { map: clothTex(), rough: 0.88 });
    for (const m of this.trimMeshes) {
      if (this.cls === 'mage') (m as THREE.Mesh).material = toon(armor?.tpl === 'robe' ? torsoCol : armor ? gearPal(this.cls, armor.rarity)?.cloth ?? this.baseTorsoColor : this.baseTorsoColor, { map: clothTex() });
      else m.visible = !armor; // классовые наплечники воина заменяет доспех
    }
    const hemCol = armor ? gearPal(this.cls, armor.rarity)?.trim ?? 0xe2b54a : 0xe2b54a;
    for (const m of this.robeHem) m.material = toon(hemCol, { metal: 0.55, rough: 0.42, map: braidTex(), side: THREE.DoubleSide });
    for (const m of this.baseParts) {
      m.visible = !armor;
    }
    for (const m of this.beltParts) m.visible = !armor;
    // Голая шея с трапецией — только без доспеха и под упряжью: ворота закрывают шею сами
    if (this.trap) this.trap.visible = this.cls !== 'werewolf' && (this.cls === 'dwarf' ? armor?.tpl === 'harness' : !armor || armor.tpl === 'harness');
    // Толстая шея гнома под доспехом тоньше — иначе протыкает ворот
    if (this.neck && this.cls === 'dwarf') {
      const k = armor && armor.tpl !== 'harness' ? 0.8 : 1;
      this.neck.scale.set(k, this.neck.scale.y, 1.04 * k);
    }
    if (this.trap && (this.cls === 'dwarf' || this.bare)) this.trap.traverse((o) => { if (o instanceof THREE.Mesh) o.material = this.bare ? toon(DUMMY, { map: clothTex(), rough: 0.9 }) : toon(FACE.dwarf.skin, { rough: 0.6 }); });
    // Под глухим шлемом трапеции тоже закрыты кольчугой
    if (this.trap && !this.bare && this.cls !== 'warrior' && this.cls !== 'summoner' && this.cls !== 'werewolf' && this.cls !== 'dwarf') this.trap.traverse((o) => { if (o instanceof THREE.Mesh) o.material = eq?.helmet?.tpl === 'greathelm' ? toon(0x6e767e, { map: chainTex(), metal: 0.6, rough: 0.45 }) : (this.cls === 'hunter' || this.cls === 'alchemist') && !armor ? toon(TORSO_COL[this.cls], { map: clothTex(), rough: 0.85 }) : toon(FACE[this.cls as 'mage'].skin, { rough: 0.6 }); });
    if (this.neck && this.cls === 'werewolf') this.neck.visible = this.bare;
    // Под глухим шлемом шея закрыта кольчугой
    else if (this.neck && this.cls !== 'warrior' && !this.bare) this.neck.material = eq?.helmet?.tpl === 'greathelm' ? toon(0x6e767e, { map: chainTex(), metal: 0.6, rough: 0.45 }) : this.cls === 'dwarf' && armor?.tpl !== 'harness' ? toon(0x3a2418, { map: leatherTex(), rough: 0.7 }) : this.cls === 'summoner' ? toon(0x46315e, { map: clothTex(), rough: 0.92 }) : toon(FACE[this.cls as 'mage'].skin, { rough: 0.6 });
    // Крылья охотника лежат поверх плаща
    const cloak = !!armor && RANK[armor.rarity] >= 3 && (armor.tpl === 'plate' || armor.tpl === 'scale');
    if (this.foldWings) this.foldWings.position.z = (this.foldWings.userData.z0 ??= this.foldWings.position.z) - (cloak ? 0.075 : armor ? 0.03 : 0);
    this.robed = this.cls === 'mage' || (this.cls === 'summoner' && (!armor || armor.tpl === 'robe'));
    this.tails = armor?.tpl === 'coat' || armor?.tpl === 'robe';

    // Обувь
    const boots = eq?.boots ?? null;
    // Воин и без вещи из лавки — в латных поножах с сабатонами
    const bc = boots ? buildBoots(rig, boots.tpl, boots.rarity, this.built, false, gearPal(this.cls, boots.rarity)) : this.cls === 'warrior' ? buildBoots(rig, 'greaves', 'rare', this.built, true) : BOOT_COL[this.cls];
    const bm = toon(bc, !boots && this.cls === 'warrior' ? { metal: 0.7, rough: 0.35, map: metalTex() } : { rough: 0.62, map: this.cls === 'werewolf' ? furTex() : leatherTex() });
    for (const b of this.bootParts) {
      b.material = bm;
      // Обувь из лавки — целиком своя
      b.visible = !boots;
    }
    // Всё своё на голенях (обмотки, кольчуга, отвороты) — тоже под обувью из лавки
    if (!this.baseBoot.length) for (const kn of [this.kneeL, this.kneeR]) this.baseBoot = this.baseBoot.concat(kn.children.slice(1).filter((c) => !c.userData.anim && !c.userData.keep && !this.bootParts.includes(c as THREE.Mesh) && !this.built.parts.includes(c)));
    for (const c of this.baseBoot) c.visible = !boots && !(armor && (this.baseParts.includes(c) || this.trimMeshes.includes(c)));
    for (const c of this.pawParts) c.visible = !boots;
    // На полке лавки — одна обувь: шерсть голеней остаётся на герое
    if (this.loose) for (const kn of [this.kneeL, this.kneeR]) for (const c of kn.children.slice(1)) if (!c.userData.anim && !this.built.parts.includes(c)) c.visible = false;

    if (this.quiver) {
      // Ремень колчана — петля вокруг тела поверх надетого, пряжка на груди; колчан прижат к спине
      const o = !armor ? 0.03 : { robe: 0.066, plate: RANK[armor.rarity] >= 2 ? 0.05 : 0.045, scale: 0.066, coat: 0.062, harness: 0.05 }[armor.tpl] ?? 0.05;
      const B = bodyOf(rig, this.cls);
      this.quiver.position.set(0.1, 0.45, -(B.S(Math.PI, 0.45) + o + 0.105));
      strapLoop(B, this.torsoG, this.built, `quiver${o}`, [[1.0, 0.735], [0.62, 0.62], [0.05, 0.45], [-0.6, 0.29], [-1.2, 0.2], [-2.0, 0.22], [-2.8, 0.33], [-3.6, 0.5], [-4.4, 0.66], [-5.28, 0.735]], 0.052, o, 0x5a321c, 0xaab0b6, { metal: 0.85, rough: 0.35 }, 0);
      const bk = buckle(0.062, 0.076, 0xaab0b6, { metal: 0.85, rough: 0.32 });
      add(this.torsoG, this.built, seat(bk, B, 0.4, 0.55, o + 0.012, 0.95));
    }

    const wIt = eq?.weapon ?? null;
    if (this.shield) {
      this.shield.clear();
      // Щит — под оружие (вид и редкость); без оружия из лавки — свой рыцарский
      if (!wIt || !buildWarShield(this.shield, wIt.tpl, wIt.rarity, this.built)) buildShield(this.shield, this.built);
    }
    if (eq?.amulet) {
      const { S } = bodyOf(rig, this.cls);
      // Толщина одежды под шнуром — своя у каждого доспеха
      const th = !armor ? 0.012 : { plate: 0.058, scale: 0.07, robe: 0.052, leather: 0.05, coat: 0.046, harness: 0.06 }[armor.tpl as 'plate'] ?? 0.05;
      buildAmulet(this.torsoG, eq.amulet.tpl, eq.amulet.rarity, this.built, `${this.cls}|${armor?.tpl ?? ''}`, S, th);
    }
    if (eq?.ring) buildRing(this.handR, eq.ring.rarity, this.built, eq.ring.tpl);

    // Голова: шлем/капюшон заменяет классовый головной убор
    this.headgear.clear();
    this.visor = null;
    const helm = eq?.helmet?.tpl ?? null;
    // Уши видны без шлема и под венцом; глухой топфхельм прячет и брови
    const openHead = helm === 'circlet' || (!helm && this.cls === 'hunter');
    for (const b of this.brows) b.visible = helm !== 'greathelm';
    if (this.mane) this.mane.visible = !helm || helm === 'circlet';
    if (this.maneNape) this.maneNape.visible = (helm === 'helm' && !['rare', 'epic'].includes(eq!.helmet!.rarity)) || helm === 'hornhelm';
    for (const e of this.ears) e.visible = openHead || (!helm && this.cls !== 'warrior' && this.cls !== 'archer' && this.cls !== 'summoner' && this.cls !== 'umbra');
    // Рогатый шлем гнома сидит выше: брови под ободом видны
    this.headgear.position.y = helm ? 0 : this.cls === 'dwarf' ? 0.12 : this.cls === 'mage' ? 0.055 : 0;
    // Под венцом — своя причёска героя (у оборотня — грива)
    const hr = eq?.helmet ? RANK[eq.helmet.rarity] : 0;
    if (this.hair) {
      const g = hairGeo(this.cls, ...hairStyle(this.cls, helm, hr));
      this.hair.visible = !!g && !this.bare;
      if (g) this.hair.geometry = g;
    } else if (helm === 'circlet') buildHair(this.cls, this.headgear);
    else if (helm === 'hornhelm' || (helm === 'helm' && (RANK[eq!.helmet!.rarity] >= 3 || RANK[eq!.helmet!.rarity] === 0))) buildHair(this.cls, this.headgear, true);
    // Глухой шлем закрывает усы, чёлку прячет ещё и череп; борода мага выходит из-под края
    for (const m of this.mous) m.visible = helm !== 'greathelm';
    if (this.face) this.face.visible = helm !== 'greathelm';
    // Лицо со своей шеей под глухим шлемом спрятано: стык под воротом вытягивается до самого шлема
    if (this.neck && this.face && !this.bare) {
      const k = helm === 'greathelm' ? 3.4 : 1;
      this.neck.scale.y = k;
      this.neck.position.y = 0.71 * (1 - k);
    }
    for (const m of this.napeHair) m.visible = !(helm === 'greathelm' || helm === 'hood' || (helm === 'helm' && (hr === 1 || hr === 2)) || (helm === 'skullhelm' && this.cls === 'dwarf'));
    // Когти сложенных крыльев охотника не протыкают пелерину капюшона
    if (this.foldWings) this.foldWings.position.y = (this.foldWings.userData.y0 ??= this.foldWings.position.y) - (helm === 'hood' ? 0.16 : helm === 'greathelm' ? 0.1 : 0);
    // Стоячий ворот под глухим шлемом и капюшоном (у воина, лучника и призывателя — и под своим) ниже и уже
    const tuck = helm ? helm !== 'circlet' : this.cls === 'umbra' || this.cls === 'warrior' || this.cls === 'archer' || this.cls === 'summoner';
    this.torsoG.traverse((o) => {
      if (!o.userData.collar) return;
      const k = tuck ? 0.55 : 1;
      o.scale.y = k;
      o.position.y = 0.71 * (1 - k);
    });
    if (this.cls === 'archer' || this.cls === 'umbra' ? helm === 'hood' : this.cls === 'dwarf' ? helm === 'hood' || helm === 'greathelm' : this.cls === 'mage' || this.cls === 'trader' ? helm === 'hood' : helm && helm !== 'circlet') for (const m of this.neckwear) m.visible = false;
    if (this.fringe) this.fringe.visible = helm !== 'greathelm' && helm !== 'skullhelm' && helm !== 'hornhelm' && helm !== 'helm';
    if (this.beardG) this.beardG.position.y = this.beardY - (helm === 'greathelm' ? 0.27 : 0);
    for (const m of this.braidsUp) m.visible = helm !== 'greathelm' && helm !== 'hood';
    for (const m of this.braidsLow) m.visible = helm !== 'greathelm';
    if (eq?.helmet) buildHelmet(this.headgear, eq.helmet.tpl, eq.helmet.rarity, this.built, undefined, gearPal(this.cls, eq.helmet.rarity), this.cls);
    else this.buildHeadgear(null);

    // Оружие
    const tpl = wIt?.tpl ?? DEFAULT_WEAPON[this.cls];
    this.weaponTpl = tpl;
    this.weaponRarity = wIt?.rarity ?? 'common';
    this.bowDraw = null;
    this.weapon = buildWeapon(tpl, wIt?.rarity ?? 'common', this.built);
    // Трость скользит в руке — ей нужна своя кость
    if (tpl === 'cane') this.weapon.userData.anim = true;
    if (this.cls === 'hunter' || this.cls === 'werewolf' || this.cls === 'umbra') {
      // Парное оружие: по клинку (когтю) в каждой руке
      this.weapon2 = buildWeapon(tpl, wIt?.rarity ?? 'common', this.built);
      for (const [w, hand, s] of [
        [this.weapon, this.handR, 1],
        [this.weapon2, this.handL, -1],
      ] as const) {
        hand.add(w);
        const worn = WORN.includes(tpl);
        // Когти и кастет надеты на кисть: остриём вдоль пальцев, наруч — на запястье; катар — кромкой вперёд
        if (worn) w.rotation.set(0, tpl === 'katars' ? s * EDGE_TURN : 0, Math.PI);
        // Чакрам — продолжение кулака (перекладина поперёк ладони), остальные клинки — вперёд от кулака
        else w.rotation.set(tpl === 'chakrams' ? CHAKRAM_M : this.cls === 'werewolf' ? Math.PI / 2 : Math.PI / 2 - 0.35, 0, 0);
        w.scale.set(s, 1, 1);
        w.position.set(0, worn ? 0.02 : 0, worn ? 0 : 0.02);
        if (EDGED[tpl]) this.gripTurn(w, hand, s);
      }
    } else if (this.cls === 'summoner' && tpl === 'tome') {
      this.handR.add(this.weapon);
      this.weapon.rotation.set(0.3, 0, 0);
      this.weapon.position.set(0, -0.05, 0.08);
    } else if (this.cls === 'dwarf') {
      // Мушкетон: ствол вперёд, приклад под мышкой
      this.handR.add(this.weapon);
      this.weapon.rotation.set(Math.PI / 2, Math.PI, 0);
      this.weapon.position.set(0, 0.06, 0.12);
    } else if (this.cls === 'archer') {
      this.handL.add(this.weapon);
      this.setupBowDraw();
      // Арбалет держат за шейку ложи ровно, болтом вперёд
      this.weapon.rotation.set(CROSSBOWS.includes(tpl) ? 0 : Math.PI / 2, 0, 0);
      // Рукоять лука — в кулаке, тетива — позади кисти
      if (!CROSSBOWS.includes(tpl)) this.weapon.position.z = -(tpl === 'harpbow' ? 0.13 : 0.12) * WEAPON_SCALE.archer;
    } else if (HOLD_UP.includes(tpl) || tpl === 'drum') {
      // Сфера, астролябия, колокол, бубен — перед собой, навершием вверх
      this.handR.add(this.weapon);
      this.weapon.rotation.set(0.45, 0, 0);
      this.weapon.position.set(0, 0, 0.03);
      if (tpl === 'drum') {
        this.weapon2 = buildWeapon('drumstick', wIt?.rarity ?? 'common', this.built);
        this.weapon2.rotation.set(Math.PI / 2, 0, 0);
        this.handL.add(this.weapon2);
      }
      if (tpl === 'mortar') {
        this.weapon2 = buildWeapon('pestle', wIt?.rarity ?? 'common', this.built);
        this.weapon2.rotation.set(Math.PI / 2, 0, 0);
        this.handL.add(this.weapon2);
      }
    } else if (STAFFS.includes(tpl)) {
      // Посох держит вертикально, как настоящий посох, чуть впереди руки
      this.handR.add(this.weapon);
      this.weapon.rotation.set(0.3, 0, 0);
      this.weapon.position.set(0, -0.32, -0.32 * Math.tan(0.3));
      // Фонарь на крюке висит впереди, а не сбоку
      if (tpl === 'lantern') this.weapon.rotation.y = EDGE_TURN;
    } else {
      this.handR.add(this.weapon);
      this.weapon.rotation.set(this.cls === 'warrior' || this.cls === 'trader' ? Math.PI / 2 - 0.45 : Math.PI / 2, 0, 0);
      this.weapon.position.set(0, 0, 0.02);
      if (EDGED[tpl]) this.gripTurn(this.weapon, this.handR, 1);
    }

    // Крупнее в руках; мирорное отражение у второго клинка сохраняется
    const wRank = ['common', 'rare', 'epic', 'legendary', 'relic'].indexOf(wIt?.rarity ?? 'common');
    const magic = ['staff', 'wand', 'orb', 'tome', 'totemstaff', 'bell', 'runerifle', 'spellblade', 'astrolabe', 'lantern', 'drum', 'harpbow'].includes(tpl);
    this.weaponSparkle = (wRank >= 2 ? wRank - 1 : 0) + (magic ? 1 : 0);
    this.weaponSparkleColor = wRank >= 1 ? RARITY_HEX[wIt!.rarity] : this.cls === 'summoner' ? SPIRIT : 0x9ad8ff;
    const ws = WEAPON_SCALE[this.cls];
    this.weapon.scale.multiplyScalar(ws);
    this.weapon2?.scale.multiplyScalar(ws);
    // Кулаки на рукоятях вместо раскрытых кистей
    const fists = { R: false, L: false };
    const fist = (w: THREE.Object3D | null, id: string, side: 'R' | 'L', mirror = false) => {
      const gr = GRIPS[id];
      if (!w || !gr || !fine()) return;
      let at = gr.at;
      if (!at) {
        w.updateMatrix();
        const M = w.matrix.clone();
        const tg = this.turnG[side];
        if (tg) {
          tg.updateMatrix();
          M.premultiply(tg.matrix);
        }
        at = [0, new THREE.Vector3().applyMatrix4(M.invert()).y, 0];
      }
      // Кулак строится в масштабе оружия: кольцо пальцев — по толщине древка, сами пальцы — обычного размера
      const g = part(gripShape(gr.r + 0.003, +((HAND_SIZE[this.cls] ?? 1) / Math.abs(w.scale.x)).toFixed(3), this.cls === 'werewolf'), HAND_COL[this.cls] ?? (this.cls === 'werewolf' ? FUR : FACE[this.cls].skin), {
        pos: at, rot: gr.ax === 'z' ? [Math.PI / 2, 0, 0] : gr.ax === 'x' ? [CROSS_FIST.x, CROSS_FIST.y, CROSS_FIST.z] : [0, this.turnG[side] || id === 'lantern' ? -EDGE_TURN : 0, 0], scale: [mirror ? -1 : 1, 1, 1], outline: false, rough: 0.6,
      });
      if (id === 'cane') {
        // Рука ходит по трости: кулак — отдельная кость
        this.foreFist = new THREE.Group();
        this.foreFist.userData.anim = true;
        this.foreFist.add(g);
        w.add(this.foreFist);
      } else w.add(g);
      fists[side] = true;
    };
    this.foreFist = null;
    if (this.cls === 'archer') fist(this.weapon, tpl, 'L', true);
    else fist(this.weapon, tpl, 'R', this.cls === 'dwarf');
    if (this.cls === 'dwarf' && fine()) {
      const g = (this.foreFist = new THREE.Group());
      g.userData.anim = true;
      this.foreY = FORE_END[tpl] ?? 0.3;
      g.position.set(0, this.foreY, -0.035);
      g.add(part(gripShape(0.05, +((HAND_SIZE.dwarf ?? 1) / WEAPON_SCALE.dwarf).toFixed(3)), FACE.dwarf.skin, { rot: [0, Math.PI / 2, 0], scale: [1, 1, 1], outline: false, rough: 0.6 }));
      this.weapon.add(g);
    }
    if (this.weapon2) fist(this.weapon2, tpl === 'drum' ? 'drumstick' : tpl === 'mortar' ? 'pestle' : tpl, 'L', tpl === 'drum' || tpl === 'mortar');
    if (this.shield && fine()) {
      const g = part(gripShape(0.024, 1), HAND_COL.warrior!, { rot: [0, 0.2, 0], scale: [-1, 1, 1], outline: false, rough: 0.5, metal: 0.4 });
      add(this.handL, this.built, g);
      fists.L = true;
    }
    for (const k of ['R', 'L'] as const) {
      this.openHand[k]?.scale.setScalar(fists[k] || tpl === 'gauntlets' ? 0.001 : 1);
      const pk = fists[k] || (this.cls === 'dwarf' && fine());
      this.palm[k]?.scale.set(pk ? (k === 'R' ? 1 : -1) : 0.001, pk ? 1 : 0.001, pk ? 1 : 0.001);
      if (this.bare) for (const o of [this.openHand[k], this.palm[k]]) o?.scale.setScalar(0.001);
    }
    this.bob = [];
    for (const w of [this.weapon, this.weapon2]) {
      const g = w?.userData.swing as THREE.Object3D | undefined;
      if (g) this.bob.push({ g, len: w!.userData.swingLen, p: new THREE.Vector3(), v: new THREE.Vector3(), on: false });
    }
    const tc = wIt && wIt.rarity !== 'common' ? new THREE.Color(RARITY_HEX[wIt.rarity]).lerp(new THREE.Color(0xffffff), 0.35).getHex() : 0xdfe8f2;
    for (const tr of this.trails ?? []) tr.setColor(tc);
    // Плащи доспехов из лавки — на цепочке пружин, как плащ лучника
    const capes: THREE.Mesh[] = [];
    for (const o of this.built.parts) o.traverse((c) => c.userData.cape && capes.push(c as THREE.Mesh));
    for (const c of capes) {
      if (!c.parent) continue;
      for (const g of this.addChain(c.parent, [0, 0.72, -0.24], [c], 'cape', 1.1, 3)) g.userData.equip = true;
    }
    // Полы, табарды и подолы доспехов качаются от шага: передние — от бёдер вперёд, задние — назад
    for (const kind of ['front', 'back', 'side', 'skirt'] as const) {
      const ps = this.built.parts.filter((o) => o.userData.hang === kind && o.parent === this.torsoG);
      if (!ps.length) continue;
      // Опора полотнища — на поясе; у купца пояс лежит на животе, далеко впереди
      const waist = (a: number) => (this.cls === 'trader' ? this.skinB.P(a, 0.08, -0.02)[2] : 0.24 * Math.cos(a));
      const g = this.addFlap(this.torsoG, [0, 0.08, kind === 'front' ? waist(0) : kind === 'back' ? waist(Math.PI) : 0], ps, kind === 'side' ? 'skirt' : kind);
      g.userData.equip = true;
      if (kind === 'skirt') this.addCling(g, ps);
      else if (kind !== 'side') this.flaps[this.flaps.length - 1].fit = this.fitOf(g, ps, kind === 'front');
    }
    this.glowParts = [...this.classGlow, ...this.built.glow];
    this.spinParts = [...this.classSpin, ...this.built.spin];
    // Камни пульсируют и вертятся сами — в склейке каждому нужна своя кость
    for (const o of [...this.glowParts, ...this.spinParts]) if ((o as THREE.Mesh).isMesh) o.userData.anim = true;

    // Фактура ткани на плащах, мантиях и шляпах, дерево на щите
    const cloth = clothTex();
    const table: Record<number, THREE.Texture> = { 0x5f7564: cloth, 0x4a3e6e: cloth, 0x464b58: cloth, 0x4e3f63: cloth, 0x5e7f66: cloth, 0x6a58a6: cloth, 0x5e4e94: cloth, 0x3c404c: cloth, 0x47385f: cloth, 0x34405a: cloth, 0x3f6a8a: cloth, 0x7a4a2a: cloth, 0x2a8f9a: cloth, 0x3b2f2a: cloth, 0x2c2733: cloth, 0x3b5552: cloth, 0xc8412f: cloth, 0x2f6b2c: cloth, 0x6b3fc4: cloth, 0x3f8f3a: cloth, 0x4e2a9a: cloth, 0x5a4636: cloth, 0x3a2a5a: cloth, 0xb5452f: woodTex() };
    if (fine()) {
      // Высокое и ультра: пряди на волосах, бородах и шерсти, выделанная кожа на сапогах и ремнях, шлифовка на латах
      const hair = hairTex();
      const leather = leatherTex();
      const metal = metalTex();
      for (const hx of [FUR_DARK, FUR, FUR_LIGHT]) table[hx] = furTex();
      for (const hx of [0xb8873a, 0x34383c, 0x3a3e42, 0x5a4436, 0x6a4024, 0x4a2a1a, BEARD, 0xb85e20, 0xf3f1ec, 0xe4e0d8, 0x2a1a10, 0x1a1612, 0xe8dcc8, 0xf0e6d4]) table[hx] = hair;
      for (const hx of [0x5c6a5e, 0x4a3a2e, 0x34363f, 0x5a3e2e, 0x4a4f52, 0x4a3020, 0x7a5636, 0x9a2a26, 0x6a4428, 0x5a3a22, 0x7a4a26, 0x4a2e1a, 0x3a2414, 0x6a3e22, 0x7a5434]) table[hx] = leather;
      for (const hx of [0xa9b4bf, 0x8e9aa6, 0x8a96a0, 0x9aa6b2, 0x7d8894]) table[hx] = metal;
    }
    // Спутник не перекрашивается палитрой героя и пересобирается, только если он сменился
    this.companion?.group.removeFromParent();
    texturize(this.root, table, (hex, map) => toon(hex, { map }));
    // Голый торс упряжи — своя лепка: туловище под ним видно только ниже пояса, иначе проступает у ключиц и лопаток
    if (armor?.tpl === 'harness' && ['warrior', 'hunter', 'dwarf'].includes(this.cls)) this.torso.geometry = clipTris(`belowBelt${this.B.stout}`, this.torsoFull, (_x, y) => y < 0.16);
    this.atRest(() => bake(this.body, true));
    const pet = eq?.companion?.tpl;
    if (this.companion?.tpl !== pet) {
      this.companion?.dispose();
      this.companion = CompanionModel.has(pet) ? new CompanionModel(pet!) : null;
    }
    if (this.companion) this.root.add(this.companion.group);

    // Спутник реликвия всегда, но он заметен и сам — алое сияние только за остальные реликвии
    const relicCount = eq ? Object.values(eq).filter((i) => i?.rarity === 'relic' && i.slot !== 'companion').length : 0;
    const legendaryCount = eq ? Object.values(eq).filter((i) => i?.rarity === 'legendary').length : 0;
    const epicCount = eq ? Object.values(eq).filter((i) => i?.rarity === 'epic').length : 0;
    this.aura.visible = relicCount > 0 || legendaryCount > 0 || epicCount >= 2;
    this.aura.material = auraMat(relicCount > 0 ? 0xff3a2a : legendaryCount > 0 ? 0xffb321 : 0xb070ff);
    return true;
  }

  /**
   * Сделать что-то в позе склейки: руки разведены, ноги прямые, всё остальное — как при сборке модели. Лепные тела сделаны именно
   * для неё, а вещь могут надеть посреди шага или удара.
   */
  private atRest(f: () => void) {
    if (this.loose) return f();
    const B = [this.torsoG, this.hips, this.head, this.armL, this.armR, this.elbowL, this.elbowR, this.handL, this.handR, this.legL, this.legR, this.kneeL, this.kneeR, this.ankleL, this.ankleR, ...(this.belly ? [this.belly] : [])];
    const was = B.map((o) => [o.position.clone(), o.quaternion.clone(), o.scale.clone()] as const);
    this.rest ??= was.map(([p, , s]) => [p.clone(), s.clone()] as const);
    B.forEach((o, i) => {
      o.position.copy(this.rest![i][0]);
      o.quaternion.identity();
      o.scale.copy(this.rest![i][1]);
    });
    this.armL.rotation.z = -REST_ARM;
    this.armR.rotation.z = REST_ARM;
    this.legL.rotation.z = -REST_LEG;
    this.legR.rotation.z = REST_LEG;
    const hung = [...this.flaps.map((q) => q.o), ...this.clings.flatMap((c) => c.b)].map((o) => [o, o.quaternion.clone()] as const);
    for (const q of this.flaps) q.o.rotation.set(q.rx, 0, q.rz);
    for (const c of this.clings) for (const o of c.b) o.quaternion.identity();
    f();
    for (const [o, q] of hung) o.quaternion.copy(q);
    B.forEach((o, i) => {
      o.position.copy(was[i][0]);
      o.quaternion.copy(was[i][1]);
      o.scale.copy(was[i][2]);
    });
  }
  /** Голени сняты с тела (манекен обуви): поза склейки не нужна. */
  private loose = false;
  private rest: (readonly [THREE.Vector3, THREE.Vector3])[] | null = null;

  /** Есть ли рядом спутник (камера таверны отъезжает, чтобы он поместился). */
  get hasCompanion(): boolean {
    return !!this.companion;
  }

  /** Путь героя (с 10-й волны): своё умение и свой вид. */
  path: PathId | null = null;
  private look: PathLook | null = null;
  /** Превращение (путь только что выбран): секунды с начала; больше RITE — окончено. */
  riteT = 99;
  /** Превращение только что началось — движок добавит эффекты и сбросит. */
  riteBorn = false;
  private riteNext = false;
  private lastEquip: Equip | null = null;
  /** Выбрать путь: на герое появляются его знаки; true — модель пересобрана. */
  setPath(p: PathId | null): boolean {
    if (p === this.path) return false;
    this.path = p;
    this.equipKey = '';
    return this.setEquip(this.lastEquip);
  }
  /** Путь и вещи разом — модель собирается один раз. */
  dress(p: PathId | null, eq: Equip | null) {
    this.veil?.set(null);
    if (p !== this.path) this.equipKey = '';
    this.path = p;
    this.setEquip(eq);
  }

  /** Идущее переодевание (см. change). */
  private changing: Generator<void> | null = null;
  /** Ещё одна покупка, пока первая не надета: переоденется следом, а не остановит игру. */
  private nextChange: [Equip | null, PathId | null] | null = null;
  /**
   * Переодеться посреди игры: детали новой вещи собираются сразу, а их склейка — порциями (changeStep), и до её конца
   * видно прежний наряд. Раньше покупка останавливала игру на десятую долю секунды. true — есть что переодевать.
   */
  change(eq: Equip | null, p: PathId | null = this.path, rite = false): boolean {
    if (rite && p !== this.path) this.riteNext = true;
    const same = p === this.path && this.equipKey === (eq ? Object.values(eq).map((i) => (i ? i.id : '-')).join('|') : 'none');
    if (this.changing) this.nextChange = same ? null : [eq, p];
    if (same || this.changing) return false;
    const worn = skins(this.body);
    for (const o of worn) o.userData.worn = true;
    const [, steps] = begin(() => this.dress(p, eq));
    const fresh = skins(this.body);
    for (const o of fresh) {
      o.visible = false;
      o.userData.hold = true;
    }
    this.changing = (function* () {
      yield* steps;
      for (const o of fresh) {
        o.visible = true;
        o.userData.hold = false;
      }
      for (const o of worn) discard(o);
    })();
    return true;
  }
  /** Продолжить переодевание не дольше budget мс. */
  changeStep(budget: number) {
    const t0 = performance.now();
    while (this.changing && performance.now() - t0 < budget) if (this.changing.next().done) this.changing = null;
    if (this.changing || !this.nextChange) return;
    const [eq, p] = this.nextChange;
    this.nextChange = null;
    this.change(eq, p);
  }
  /** Переодевание ещё не закончено. */
  get busy(): boolean {
    return this.changing !== null;
  }
  /** Доделать переодевание сейчас же. */
  private finishChange() {
    const c = this.changing;
    this.changing = this.nextChange = null;
    if (c) for (const _ of c) void _;
  }

  /** Искры пути вокруг героя. */
  emitPath(fx: Particles, dt: number) {
    this.look?.emit(fx, this.root.position.x, this.root.position.z, dt);
  }

  playCast(s: number) {
    this.fromPose = this.castT < this.castDur * 0.98 ? this.lastPose : null;
    this.castS = s;
    this.castT = 0;
    this.combatT = 0;
    if (this.cls === 'werewolf' && s === 0) this.clawSide = -this.clawSide;
    const durs: Record<HeroClass, number[]> = {
      warrior: [0.32, 0.4, 0.3, 0.7],
      mage: [0.4, 0.5, 0.6, 0.9],
      archer: [0.28, 0.35, 0.35, 0.6],
      hunter: [0.3, 0.3, 0.4, 0.7],
      summoner: [0.4, 0.6, 0.7, 0.5],
      werewolf: [0.34, 0.4, 0.8, 0.9],
      dwarf: [0.4, 0.5, 0.6, 0.7],
      trader: [0.4, 0.55, 0.6, 0.85],
      umbra: [0.28, 0.34, 0.5, 1.1],
      alchemist: [0.42, 0.52, 0.52, 1.05],
    };
    // Умение пути: своя длительность; без пути (предпросмотр) — как сильнейшее
    this.castDur = s === 4 ? (this.path ? PATH_CAST[this.path].dur : 0.8) : durs[this.cls][s];
    this.strike = null;
    if (s !== 0) return;
    const st = STRIKES[this.weaponTpl];
    if (st) {
      // Серия: удары чередуются, после паузы начинается с первого. Бьёт часто — удар короче, чтобы успеть
      this.combo = this.sinceBasic < 1.4 ? (this.combo + 1) % st.v.length : 0;
      this.strike = st.v[this.combo];
      this.castDur = this.sinceBasic < st.dur ? Math.max(0.2, this.sinceBasic) : st.dur;
      if (st.shake) this.barrelW = 26;
    } else if (this.weaponTpl === 'claws') this.strike = this.clawSide > 0 ? CLAW_R : CLAW_L;
    this.sinceBasic = 0;
  }

  /** Купец: каждый третий удар — щедрый, сверху, вместе с россыпью монет; обычные чередуются. */
  finisher(third: boolean) {
    const st = STRIKES[this.weaponTpl];
    if (!st || this.castS !== 0) return;
    const last = st.v.length - 1;
    if (third) this.combo = last;
    else if (this.combo === last) this.combo = 0;
    this.strike = st.v[this.combo];
  }

  /** Через сколько секунд клинок в замахе дойдёт до цели (удар засчитан сразу, а видно его — в миг касания). */
  contactIn(): number {
    const s = this.strike;
    if (!s || this.castS !== 0) return 0;
    return Math.min(0.26, Math.max(0, (s.t0 + (s.t1 - s.t0) * (HEAVY.includes(this.weaponTpl) ? 0.97 : 0.74)) * this.castDur - this.castT));
  }

  /** Оси, на которых клинок крутится в хвате (кость между кистью и оружием), и текущий доворот. */
  private turnG: Record<'R' | 'L', THREE.Group | null> = { R: null, L: null };
  private turnA = { R: 0, L: 0 };

  /** Ставит оружие кромкой вперёд на своей оси вращения: `s` — +1 правая рука, −1 левая (зеркально). */
  private gripTurn(w: THREE.Object3D, hand: THREE.Object3D, s: number) {
    const g = new THREE.Group();
    g.userData.anim = true;
    g.position.copy(w.position);
    g.rotation.x = w.rotation.x;
    w.position.set(0, 0, 0);
    w.rotation.set(0, s * EDGE_TURN, 0);
    hand.add(g);
    g.add(w);
    this.turnG[s > 0 ? 'R' : 'L'] = g;
  }

  /** В боковых ударах кисть доворачивает клинок: по ходу взмаха идёт кромка, у когтей — ладонь. */
  private turnEdges(k: number, dt: number) {
    const e = EDGED[this.weaponTpl];
    const wo = e ? undefined : WORN_EDGE[this.weaponTpl];
    const s = k < 1 && this.castS === 0 ? this.strike : null;
    const v = s && !s.f.length ? (s.hand === 'R' ? CLAW_FK[0] : CLAW_FK[1]) : s;
    const both = e ? e.both || (this.weaponTpl === 'axe' && RANK[this.weaponRarity] >= 2) : !!wo?.both;
    for (const c of ['R', 'L'] as const) {
      const g = this.turnG[c];
      const m = g ? g.rotation.x : Math.PI;
      const a = v && (g || wo) ? edgeRoll(v, k, c === 'L', m, both, !!e?.keep) : 0;
      this.turnA[c] += (a - this.turnA[c]) * Math.min(1, dt * 45);
      if (g) g.rotation.y = this.turnA[c];
      // Надетое крутится вместе с кистью вокруг предплечья (ось смотрит вниз, поэтому знак обратный)
      else (c === 'R' ? this.handR : this.handL).rotation.y = wo ? -this.turnA[c] : 0;
    }
  }

  private stopT = 0;
  /** Клинок встретил цель: замах на миг вязнет в ней. */
  hitStop(t: number) {
    this.stopT = Math.max(this.stopT, t);
  }

  pop() {
    this.popT = 0.18;
    // Вздрагивание: отшатнулся, голова дёрнулась, плечи развернуло в случайную сторону
    this.hitAge = 0;
    this.combatT = Math.min(this.combatT, 1.5);
    this.hitSide = Math.random() < 0.5 ? -1 : 1;
  }

  /** Увернулся: корпус ускользает вбок и возвращается. */
  sidestep() {
    if (this.dodgeAge < 0.25) return;
    this.dodgeAge = 0;
    this.dodgeSide = -this.dodgeSide;
  }
  private dodgeAge = 9;
  private dodgeSide = 1;

  /** Тень: 'veil' — невидимка, 'ink' — ныряет сквозь тень, null — обычный вид. */
  setVeil(kind: GloomKind | null) {
    // Пока герой переодевается, он виден как есть: сборка вещей смотрит на настоящие материалы
    if (this.changing) kind = null;
    if (kind || this.veil) (this.veil ??= new Veil(this.root)).set(kind);
  }
  private veil: Veil | null = null;

  /** Запустить «дело в покое» (0 или 1) — само запускается после нескольких секунд без движения. */
  fidget(i: number) {
    this.fidgetI = i;
    this.fidgetT = 0;
  }

  cheer() {
    this.cheerT = 0;
  }

  /** Половины тетивы и стрела для натяжения лука (видны только во время выстрела). */
  private setupBowDraw() {
    this.bowDraw = makeBowDraw(this.weapon);
  }

  /** Детали второго облика (ворон, зверь): спрятаны до первого превращения, а загрузить их в видеопамять надо заранее. */
  formParts(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const walk = (o: THREE.Object3D) => {
      const m = o as THREE.Mesh;
      if ((m.isMesh || (o as THREE.Sprite).isSprite) && !m.userData.dynamic) out.push(o);
      for (const c of o.children) if (c.visible) walk(c);
    };
    for (const g of [this.demonG, this.demonTorso, this.demonHead, this.beastG, this.beastTorso, this.beastHead]) walk(g);
    return out;
  }

  /** Тетива к правой руке, стрела — от руки через рукоять лука. */
  private updateBowDraw(drawn: boolean) {
    if (this.bowDraw) poseBowDraw(this.bowDraw, drawn, this.root, this.handR);
  }


  update(dt: number, st: HeroAnimInput) {
    if (this.stopT > 0) {
      this.stopT -= dt;
      dt *= 0.12;
    }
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
      e.ball.rotation.set(-this.gazeCur[1], this.gazeCur[0], 0);
      // Веко: моргание, прищур в ярости, распахнутые глаза от испуга; при взгляде вниз — следует за ним
      const lidA = blink || st.dead ? 1 : 0.24 * this.browAnger - 0.3 * this.browWorry - 0.14 * this.browRaise + Math.max(0, -this.gazeCur[1]) * 0.8;
      e.lid.rotation.x += (lidA * e.shut - e.lid.rotation.x) * Math.min(1, dt * 34);
    }
    if (this.face) {
      ((this.face.material as THREE.Material).userData.gaze as THREE.Vector2 | undefined)?.set(this.gazeCur[0], this.gazeCur[1]);
      this.mimic(dt, blink || st.dead);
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

    const sp = this.trackMotion(dt, st);
    const moving = sp > 0.05;
    const cosM = Math.cos(this.moveDir);
    // Разворот на месте: ноги переступают ещё 0,35 с после быстрого поворота, а не «скользят» по кругу
    const turnK = sp < 0.05 && !st.dead ? THREE.MathUtils.clamp((Math.abs(this.yawRate) - 1.5) / 5, 0, 1) : 0;
    if (turnK > 0.05) this.turnStep = 0.35;
    else this.turnStep = Math.max(0, this.turnStep - dt);
    const stepK = Math.min(1, this.turnStep / 0.15);
    // Темп шага — от настоящей скорости и длины ног: опорная ступня стоит на земле, а не скользит
    const mv0 = Math.min(1, sp * 1.5);
    const run0 = Math.min(1, Math.max(0, (sp - 0.35) / 0.45)) * (0.45 + 0.55 * Math.max(0, this.gaitDir));
    const legLen = (this.B.thigh + this.B.shin) * this.bodyScale.y + ANKLE_H;
    const reach0 = (0.42 + 0.3 * run0) * mv0 * legLen * (this.robed ? 0.8 : 1) * (this.cls === 'werewolf' ? 1.3 : 1);
    const want = (STEP_K[this.cls] * this.moveV) / Math.max(0.12, reach0);
    const omega = THREE.MathUtils.clamp(want, 5.5, 13.8);
    // Не хватает темпа (сапоги скорости) — шире шаг
    this.legK += (THREE.MathUtils.clamp(want / omega, 0.75, 1.3) - this.legK) * Math.min(1, dt * 8);
    this.walkPhase += (moving ? dt * omega * this.gaitDir : 0) + dt * 11 * stepK * (moving ? 0 : 1);
    // Ступня ударяет о землю раз в полцикла
    const fall = Math.floor(this.walkPhase / Math.PI);
    if (fall !== this.lastFall) {
      this.lastFall = fall;
      if (sp > 0.55 && !st.dead) this.step = fall % 2 ? 1 : -1;
    }
    const swing = Math.sin(this.walkPhase) * 0.75 * Math.min(1, sp * 1.5);

    // База. Вертикаль тела теперь даёт сгиб ног (см. «прилипание» стоп ниже),
    // bodyY < 0 означает присед, > 0 — прыжок
    let bodyY = 0;
    const mvK = Math.min(1, sp * 1.5);
    const runK = Math.min(1, Math.max(0, (sp - 0.35) / 0.45)) * (0.45 + 0.55 * Math.max(0, this.gaitDir));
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
    // Ускорение: при разгоне корпус подаётся вперёд, при остановке — откидывается назад
    if (dt > 0) {
      const acc = (sp - this.prevSp) / dt;
      this.accS += (acc - this.accS) * Math.min(1, dt * 8);
      this.prevSp = sp;
    }
    let lean = (sp * 0.12 + runK * mvK * 0.13) * (cosM > 0 ? cosM : cosM * 0.45) + THREE.MathUtils.clamp(this.accS * 0.045, -0.16, 0.16) * cosM;
    if (!st.dead) lean += POSTURE[this.cls] * (1 - runK * mvK * 0.6);
    let headTilt = -POSTURE[this.cls] * 0.45;
    let headYaw = 0;
    let bodyRoll = 0;
    /** Переваливается с боку на бок. */
    let waddle = 0;
    let legAmp = 1;
    /** Выпад: левая нога вперёд, правая назад (удары с шагом). */
    let stride = 0;
    // Боевая стойка после удара: 3 с держится, затем за 1,5 с расслабляется в обычный покой
    this.combatT += dt;
    const ready = st.dead || this.castT < this.castDur ? 0 : (1 - mvK) * (this.combatT < 3 ? 1 : Math.max(0, 1 - (this.combatT - 3) / 1.5));
    // Живая стойка: вес медленно переходит с ноги на ногу, плечи поднимаются на вдохе, взгляд блуждает
    const idleK = (1 - mvK) * (this.castT < this.castDur ? 0.3 : 1) * (st.dead ? 0 : 1) * (1 - ready * 0.75);
    const s0 = this.idleSeed;
    const ws = idleK * (Math.sin(t * 0.42 + s0) * 0.8 + Math.sin(t * 0.17 + s0 * 2) * 0.2);
    const look = idleK * (Math.sin(t * 0.29 + s0 * 3) * 0.24 + Math.sin(t * 0.71 + s0) * 0.07);
    const inhale = Math.sin(t * 2.2) * idleK * (this.cls === 'werewolf' ? 1.8 : 1);

    // Оружие в руке в покое
    if (this.cls === 'warrior') {
      // Меч у бедра остриём вперёд, щит прикрывает корпус
      armRx = Math.min(armRx, 0) * 0.6 - 0.1;
      armLx = -0.35 + armLx * 0.3;
      elbR = 0.3 + runK * 0.5;
      elbL = 1.25;
      keepL = true;
      // Копьё — остриём вперёд-вверх, древко вдоль бока
      if (this.weaponTpl === 'spear') wristR = 0.85 - armRx - (Math.PI / 2 - 0.45) + elbR;
      // Тяжёлое навершие клонится вперёд, а не висит у лица
      else if (this.weaponTpl === 'axe' || this.weaponTpl === 'hammer') wristR = 0.32;
      // На бегу локоть согнут сильнее — кисть опускает клинок, чтобы он не стоял у лица
      if (this.weaponTpl !== 'spear' && this.weaponTpl !== 'flail') wristR += runK * mvK * 0.4;
    } else if (this.cls === 'mage' || this.cls === 'summoner') {
      armRx = -0.2 + swing * 0.25;
      elbR = 0.85;
      keepR = this.weaponTpl !== 'tome';
      if (this.weaponTpl === 'drum') {
        armRx = -0.55 + swing * 0.12;
        elbR = 1.15;
        armLx = -0.45 - swing * 0.15;
        elbL = 1.2;
      } else if (HOLD_UP.includes(this.weaponTpl)) armRx -= 0.2;
    } else if (this.cls === 'hunter') {
      // Клинки наготове
      armRx = -0.1 + swing * 0.5;
      armLx = -0.1 - swing * 0.5;
      armLz = -0.25;
      armRz = 0.25;
      elbL = elbR = 0.55 + runK * 0.5;
      if (!WORN.includes(this.weaponTpl) && this.weaponTpl !== 'chakrams') wristL = wristR = runK * mvK * 0.55;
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
      // В бою ружьё у бедра, левый кулак наготове; вне боя — поперёк груди обеими руками (carryGun)
      armRx = -0.35 + swing * 0.15;
      armLx = -0.3 - swing * 0.6;
      armLz = -0.3;
      armRz = 0.05;
      elbR = 0.45;
      elbL = 1.05 + runK * mvK * 0.35;
      keepR = true;
    } else if (this.cls === 'umbra') {
      // Крадётся: низкая стойка, локти согнуты, кинжалы у бёдер; на бегу корпус стелется, руки работают коротко
      const rn = runK * mvK;
      armRx = -0.22 + swing * (0.55 + 0.25 * rn);
      armLx = -0.22 - swing * (0.55 + 0.25 * rn);
      armRz = 0.24 + rn * 0.08;
      armLz = -0.24 - rn * 0.08;
      elbR = 0.95 + rn * 0.45;
      elbL = 0.95 + rn * 0.45;
      lean += rn * 0.14;
      // Клинки смотрят вперёд, а не в лицо
      wristR = wristL = 0.9 + 0.35 * rn;
    } else if (this.cls === 'trader') {
      // Пузо вперёд, левая ладонь лежит на нём (bellyHand); на бегу руки в стороны и переваливается с ноги на ногу
      const rn = runK * mvK;
      armRx = -0.32 + swing * 0.45;
      armLx = -0.12 - swing * 0.75;
      armRz = 0.16 + rn * 0.1;
      armLz = -0.12 - rn * 0.16;
      elbR = 0.75 + rn * 0.35;
      elbL = 0.55 + rn * 0.75;
      waddle = Math.cos(this.walkPhase) * (0.045 + 0.035 * runK) * mvK;
      lean -= rn * 0.07;
      // Длинное оружие и в бою отведено от лица
      const far = this.weaponTpl === 'purse' ? 0 : 1;
      armRz += far * 0.16;
      wristR = rn * 0.35 + far * 0.42;
    } else if (this.cls === 'alchemist') {
      // Посудина перед собой, чтобы не расплескать; свободная рука придерживает ремень куба, на бегу работает локтем
      const rn = runK * mvK;
      armRx = -0.62 + swing * (0.16 + 0.12 * rn);
      armRz = 0.16 + rn * 0.06;
      elbR = 1.0 + rn * 0.15;
      armLx = -0.3 - swing * 0.85;
      armLz = -0.15 - rn * 0.06;
      elbL = 0.85 + rn * 0.45;
      keepR = true;
      lean += rn * 0.05;
    } else {
      // Лук в опущенной левой руке
      armLx = -0.25 + armLx * 0.5;
      elbL = 0.35;
      keepL = true;
    }

    armLz -= inhale * 0.018 + ws * 0.03;
    armRz += inhale * 0.018 - ws * 0.03;
    headTilt += inhale * 0.012;

    // Атаки и умения: позы по ключевым кадрам (замах → удар → доводка → возврат). Снаряд вылетает в начале
    // умения, поэтому удар приходится на первую треть, а возврат — медленный. Значения, не указанные в кадре,
    // берутся из стойки покоя.
    const k = this.castT / this.castDur;
    const I: PoseK = { rx: armRx, rz: armRz, er: Number.isNaN(elbR) ? 0.25 : elbR, wr: wristR, lx: armLx, lz: armLz, el: Number.isNaN(elbL) ? 0.25 : elbL, wl: wristL, yaw: torsoYaw, lean: 0, stride: 0, y: 0, head: headTilt, roll: 0, hy: 0 };
    const applyPose = (at: number, frames: [number, Partial<PoseK>][]) => {
        // Удар прервал предыдущий — начинаем не со стойки, а с той позы, где застали руку
        const F = this.fromPose;
        const v = keyPose(at, frames.map(([kk, f], fi) => [kk, ...POSE_KEYS.map((n) => (fi === 0 && F ? F[n] : f[n] ?? I[n]))]));
        const P = {} as PoseK;
        POSE_KEYS.forEach((n, i) => (P[n] = v[i]));
        this.lastPose = P;
        armRx = P.rx;
        armRz = P.rz;
        elbR = P.er;
        wristR = P.wr;
        armLx = P.lx;
        armLz = P.lz;
        elbL = P.el;
        wristL = P.wl;
        torsoYaw = P.yaw;
        lean += P.lean;
        stride = P.stride;
        bodyY += P.y;
        headTilt = P.head;
        bodyRoll += P.roll;
        headYaw = P.hy;
    };
    // Боевая стойка: присел, подался вперёд, оружие и руки приподняты, локти согнуты
    if (ready > 0 && k >= 1) {
      const rd = ready * ready * (3 - 2 * ready);
      bodyY -= (this.cls === 'werewolf' ? 0.08 : 0.05) * rd;
      lean += 0.1 * rd;
      headTilt -= 0.06 * rd;
      armRx -= (this.cls === 'dwarf' ? 0.15 : 0.28) * rd;
      armLx -= (this.cls === 'archer' ? 0.35 : 0.22) * rd;
      if (!Number.isNaN(elbR)) elbR += 0.2 * rd;
      if (!Number.isNaN(elbL)) elbL += 0.2 * rd;
      armLz -= 0.06 * rd;
      armRz += 0.06 * rd;
    }
    // Дела в покое: постоял несколько секунд — покрутил меч, погладил бороду, принюхался
    const idleNow = mvK < 0.05 && k >= 1 && !st.dead && !st.stun && !st.frozen && !st.dash && !st.whirl && this.cheerT >= 0.9 && this.combatT > 4.5;
    if (!idleNow) {
      this.fidgetT = -1;
      this.idleClock = 0;
    } else if (this.fidgetT >= 0) {
      this.fidgetT += dt;
      if (this.fidgetT >= FIDGET_DUR) {
        this.fidgetT = -1;
        this.idleClock = 0;
        this.fidgetNext = 5 + Math.random() * 6;
      }
    } else if ((this.idleClock += dt) > this.fidgetNext) this.fidget((this.fidgetI + 1) % 2);
    const rite = this.riteT < RITE && !st.dead;
    if (this.riteT < 9) this.riteT += dt;
    if (rite) {
      this.idleClock = 0;
      applyPose(Math.min(1, this.riteT / RITE), riteFrames(this.cls, Math.sin(this.t * 48), Math.sin(this.t * 3)));
    } else if (k < 1) {
      const e = Math.sin(k * Math.PI);
      const seq = (frames: [number, Partial<PoseK>][]) => applyPose(k, frames);
      const cls = this.cls;
      const s = this.castS;
      if (s === 4) {
        if (this.path) seq(PATH_CAST[this.path].f(Math.sin(this.t * 46)));
      } else if (s === 0 && this.strike && this.strike.f.length) {
        applyPose(k, this.strike.f);
        const sh = STRIKES[this.weaponTpl]?.shake;
        if (sh && k > 0.12 && k < 0.6) {
          armRx += Math.sin(k * 95) * sh;
          armLx += Math.sin(k * 95 + 0.6) * sh;
          lean += Math.sin(k * 95) * sh * 0.5;
          headTilt += Math.sin(k * 80) * sh * 0.4;
        }
      } else if (cls === 'warrior') {
        if (s === 1) {
          // Рывок щитом: щит выставлен вперёд, корпус низко, меч отведён
          seq([[0, {}], [0.2, { lx: -1.5, lz: 0.3, el: 0.55, lean: 0.5, y: -0.08, stride: 0.35, rx: 0.35, er: 0.7, yaw: -0.3 }], [0.8, { lx: -1.45, lz: 0.25, el: 0.6, lean: 0.45, y: -0.05, stride: 0.3, rx: 0.3, er: 0.6, yaw: -0.25 }], [1, {}]]);
        } else if (s === 3) {
          // Боевой клич: присел, затем меч над головой, грудь вперёд, голова запрокинута
          seq([[0, {}], [0.22, { y: -0.1, lean: 0.2, rx: -0.6, er: 1.3, lx: -0.6, el: 1.4, head: 0.15 }], [0.42, { rx: -2.95, rz: 0.35, er: 0.15, wr: 1.4, lx: -0.45, lz: -0.95, el: 0.7, lean: -0.22, head: -0.38, y: 0.05, stride: 0.25 }], [0.8, { rx: -2.85, rz: 0.4, er: 0.2, wr: 1.35, lx: -0.4, lz: -0.9, el: 0.7, lean: -0.18, head: -0.32, stride: 0.25, roll: 0.03 * Math.sin(k * 60) }], [1, {}]]);
        }
      } else if (cls === 'mage') {
        if (s === 1) {
          // Огненный шар: ладони собирают огонь у груди, затем толчок обеими руками вперёд
          seq([[0, {}], [0.25, { rx: -0.95, rz: -0.1, er: 1.6, wr: 0.95, lx: -0.95, lz: 0.25, el: 1.7, yaw: 0.35, lean: -0.08, y: -0.05 }], [0.45, { rx: -1.5, rz: 0.05, er: 0.2, wr: 1.7, lx: -1.55, lz: -0.05, el: 0.15, yaw: -0.2, lean: 0.24, stride: 0.4, y: -0.04 }], [0.72, { rx: -1.35, er: 0.35, wr: 1.5, lx: -1.3, el: 0.35, lean: 0.12, stride: 0.35 }], [1, {}]]);
        } else if (s === 2) {
          // Ледяная волна: сжался, руки скрещены внизу — и рывком в стороны, тело выпрямляется
          seq([[0, {}], [0.3, { rx: -0.45, rz: -0.15, er: 1.25, lx: -0.45, lz: 0.15, el: 1.25, y: -0.18, lean: 0.25, head: 0.2 }], [0.5, { rx: -0.35, rz: 1.5, er: 0.1, wr: 0.35, lx: -0.35, lz: -1.5, el: 0.1, y: 0.16, lean: -0.15, head: -0.3 }], [0.75, { rx: -0.3, rz: 1.3, er: 0.2, lx: -0.3, lz: -1.3, el: 0.2, y: 0.04, lean: -0.05 }], [1, {}]]);
        } else {
          // Метеор: посох обеими руками над головой, дрожит от силы, затем рывком указывает на цель
          seq([[0, {}], [0.3, { rx: -2.9, rz: 0.15, er: 0.3, wr: 2.6, lx: -2.3, lz: -0.45, el: 1.0, head: -0.45, lean: -0.15, y: 0.05 }], [0.52, { rx: -2.95, rz: 0.15, er: 0.3, wr: 2.6, lx: -2.4, lz: -0.45, el: 1.0, head: -0.5, lean: -0.18, y: 0.06, roll: 0.03 * Math.sin(k * 70) }], [0.66, { rx: -1.2, er: 0.1, wr: 2.3, lx: -1.05, el: 0.2, lean: 0.3, head: 0.15, stride: 0.35, y: -0.08 }], [1, {}]]);
        }
      } else if (cls === 'hunter') {
        if (s === 1) {
          seq([[0, {}], [0.3, { y: -0.15, lean: 0.55, rx: 0.9, lx: 0.9, rz: 0.45, lz: -0.45, er: 0.3, el: 0.3 }], [0.8, { y: -0.08, lean: 0.5, rx: 0.9, lx: 0.9, rz: 0.4, lz: -0.4 }], [1, {}]]);
        } else if (s === 2) {
          // Летящая глефа: замах поперёк тела и бросок плашмя наружу
          seq([[0, {}], [0.3, { rx: -1.3, rz: -0.5, er: 1.4, yaw: 0.7, lx: -0.6, lz: -0.4, el: 0.8, y: -0.04 }], [0.5, { rx: -1.4, rz: 1.5, er: 0.1, yaw: -0.6, lean: 0.15, stride: 0.3, lx: -0.3, lz: -0.6 }], [0.75, { rx: -1.1, rz: 1.2, er: 0.2, yaw: -0.4, stride: 0.25, lean: 0.08 }], [1, {}]]);
        } else {
          // Демоническая форма: сжался, затем выпрямился с рёвом, руки в стороны
          seq([[0, {}], [0.3, { y: -0.2, lean: 0.35, rx: -0.4, rz: -0.2, er: 1.6, lx: -0.4, lz: 0.2, el: 1.6, head: 0.25 }], [0.55, { y: 0.12, lean: -0.2, rx: -0.5, rz: 1.6, er: 0.3, lx: -0.5, lz: -1.6, el: 0.3, head: -0.5, roll: 0.03 * Math.sin(k * 60) }], [0.8, { y: 0.05, rz: 1.3, lz: -1.3, rx: -0.4, lx: -0.4, lean: -0.1, head: -0.3 }], [1, {}]]);
        }
      } else if (cls === 'werewolf') {
        if (this.castS === 0) {
          // Царапающий удар сбоку, поочерёдно лапами: лапа отведена в сторону на уровне
          // плеча, рывок наискось поперёк корпуса когтями вперёд, доводка и возврат
          const sd = this.clawSide;
          const [ax, az, eb, yaw, lunge, wr] = keyPose(k, CLAW_KEYS);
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
        } else if (s === 1) {
          // Прыжок хищника: глубокий присед, когти назад
          seq([[0, {}], [0.5, { y: -0.24, lean: 0.45, rx: 0.75, lx: 0.75, rz: 0.55, lz: -0.55, er: 0.9, el: 0.9, head: 0.2 }], [1, { y: -0.1, lean: 0.3, rx: 0.4, lx: 0.4 }]]);
        } else if (s === 2) {
          // Вой: набрал воздуха, голова запрокинута, лапы разведены, тело дрожит
          seq([[0, {}], [0.2, { y: -0.1, lean: 0.3, head: 0.2, rx: -0.2, lx: -0.2, er: 1.2, el: 1.2 }], [0.4, { head: -0.95, lean: -0.35, rz: 1.2, lz: -1.2, rx: 0.3, lx: 0.3, y: 0.05, er: 0.6, el: 0.6 }], [0.82, { head: -0.9, lean: -0.32, rz: 1.15, lz: -1.15, rx: 0.35, lx: 0.35, er: 0.6, el: 0.6, roll: 0.025 * Math.sin(k * 80) }], [1, {}]]);
        } else {
          // Превращение: скрючило, затем распрямился, лапы вверх, тело сотрясает
          seq([[0, {}], [0.25, { y: -0.25, lean: 0.45, rx: -0.2, lx: -0.2, er: 1.8, el: 1.8, rz: 0.2, lz: -0.2, head: 0.3, roll: 0.05 * Math.sin(k * 50) }], [0.6, { y: 0.1, lean: -0.25, rx: -2.6, lx: -2.6, rz: 0.6, lz: -0.6, er: 0.6, el: 0.6, head: -0.6, roll: 0.06 * Math.sin(k * 40) }], [0.85, { rx: -2.2, lx: -2.2, rz: 0.9, lz: -0.9, head: -0.4 }], [1, {}]]);
        }
      } else if (cls === 'dwarf') {
        if (s === 1) {
          // Бочка: левой рукой из-за головы, с разворотом корпуса
          seq([[0, {}], [0.35, { lx: -2.8, lz: -0.4, el: 1.2, yaw: 0.5, lean: -0.15, y: -0.05 }], [0.55, { lx: -0.9, lz: -0.1, el: 0.1, yaw: -0.45, lean: 0.3, stride: 0.35 }], [0.75, { lx: -0.6, el: 0.3, lean: 0.15, stride: 0.3 }], [1, {}]]);
        } else if (s === 2) {
          // Турель: присел на колено и ставит обеими руками
          seq([[0, {}], [0.4, { y: -0.3, lean: 0.4, rx: -0.9, er: 0.4, lx: -1.0, lz: 0.1, el: 0.4, stride: 0.3, head: 0.2 }], [0.75, { y: -0.28, lean: 0.35, rx: -0.7, lx: -0.8, stride: 0.3 }], [1, {}]]);
        } else {
          // Прыжок с ударом прикладом: присел, взлетел с мушкетоном над головой, обрушился
          seq([[0, {}], [0.15, { y: -0.15, lean: 0.2, rx: -0.8, lx: -0.9 }], [0.45, { y: 0.55, rx: -2.8, er: 0.5, wr: 2.0, lx: -2.7, el: 0.6, lean: -0.2, head: -0.2 }], [0.62, { y: -0.14, rx: -0.6, er: 0.2, wr: 1.0, lx: -0.7, el: 0.3, lean: 0.45, stride: 0.25, head: 0.2 }], [0.8, { y: -0.08, lean: 0.3, stride: 0.2 }], [1, {}]]);
        }
      } else if (cls === 'summoner') {
        if (s === 1 || s === 2) {
          // Призыв: тотем над головой, затем удар основанием о землю (голем — тяжелее, шире)
          const g = s === 2 ? 1 : 0;
          seq([[0, {}], [0.35, { rx: -2.7, rz: 0.2, er: 0.4, wr: 2.3, lx: -2.4, lz: -0.5 - g * 0.4, el: 0.5, head: -0.35, lean: -0.12, y: 0.08 }], [0.55, { rx: -0.7, rz: 0.15, er: 0.3, wr: 0.75, lx: -0.9, lz: -0.4 - g * 0.5, el: 0.6, lean: 0.35 + g * 0.1, y: -0.15 - g * 0.08, stride: 0.3, head: 0.2 }], [0.8, { rx: -0.6, er: 0.4, wr: 0.6, lx: -0.8, lz: -0.4 - g * 0.4, lean: 0.25, y: -0.1, stride: 0.25 }], [1, {}]]);
        } else {
          // Тотем: указывает тотемом место, наклон вперёд
          seq([[0, {}], [0.3, { rx: -1.9, er: 0.6, wr: 1.9, yaw: 0.3, lx: -0.5, el: 1.0 }], [0.55, { rx: -1.2, er: 0.1, wr: 2.4, lean: 0.25, stride: 0.35, lx: -1.2, lz: -0.4, el: 0.2, yaw: -0.15 }], [1, {}]]);
        }
      } else if (cls === 'umbra') {
        if (s === 1) {
          // Шаг сквозь тень: нырок вниз-вперёд, кинжалы накрест, из тени — распрямился с ударом снизу
          seq([[0, {}], [0.16, { y: -0.2, lean: 0.62, rx: -0.9, rz: -0.35, er: 1.5, lx: -0.9, lz: 0.35, el: 1.5, stride: 0.3, head: -0.25 }], [0.5, { y: -0.16, lean: 0.55, rx: -0.95, rz: -0.35, er: 1.5, lx: -0.95, lz: 0.35, el: 1.5, stride: 0.42, head: -0.25 }], [0.72, { y: 0.03, lean: 0.12, rx: -1.25, rz: 0.75, er: 0.25, wr: 0.5, lx: -1.0, lz: -0.75, el: 0.3, wl: 0.4, stride: 0.34 }], [1, {}]]);
        } else if (s === 2) {
          // Дымовая завеса: выхватил шарик из-за пояса, хлопнул им о землю и отвернулся, прикрыв лицо рукавом
          seq([[0, {}], [0.22, { rx: -2.5, rz: 0.3, er: 0.9, lx: -0.5, lz: -0.25, el: 1.2, lean: -0.14, y: 0.05, yaw: 0.35 }], [0.4, { rx: -0.45, rz: 0.1, er: 0.1, wr: 0.4, lx: -0.4, lz: -0.55, el: 0.9, lean: 0.62, y: -0.22, yaw: -0.2, stride: 0.36, head: 0.1 }], [0.66, { rx: 0.2, rz: 0.45, er: 0.5, lx: -1.75, lz: 0.55, el: 2.0, lean: 0.3, y: -0.18, yaw: -0.4, head: 0.15, hy: 0.3 }], [1, {}]]);
        } else {
          // Ножи на нитках: скрестил руки, раскинул веером — ножи ушли; натянул нити и рванул к себе с разворотом
          seq([[0, {}], [0.1, { rx: -1.0, rz: -0.55, er: 1.3, lx: -1.0, lz: 0.55, el: 1.3, yaw: 0.25, lean: 0.18, y: -0.1 }], [0.24, { rx: -1.35, rz: 1.25, er: 0.12, lx: -1.35, lz: -1.25, el: 0.12, yaw: 0, lean: -0.1, y: 0.06, head: -0.12 }], [0.52, { rx: -1.3, rz: 1.1, er: 0.3, lx: -1.3, lz: -1.1, el: 0.3, lean: -0.05, y: -0.02, roll: 0.012 * Math.sin(this.t * 60) }], [0.62, { rx: -1.45, rz: 0.9, er: 0.15, lx: -1.45, lz: -0.9, el: 0.15, lean: 0.14, stride: 0.2 }], [0.78, { rx: -0.35, rz: 0.15, er: 2.0, lx: -0.35, lz: -0.15, el: 2.0, lean: -0.22, y: -0.12, yaw: 0.3, stride: -0.2 }], [1, {}]]);
        }
      } else if (cls === 'alchemist') {
        if (s === 1) {
          // Фиал: сорвала с пояса левой рукой, подбросила навесом — и проводила взглядом
          seq([[0, {}], [0.14, { lx: -2.3, lz: -0.35, el: 1.25, rx: -0.7, rz: 0.25, er: 1.1, yaw: -0.5, lean: -0.12, y: 0.03, head: -0.08 }], [0.32, { lx: -1.75, lz: 0.05, el: 0.06, rx: -0.3, rz: 0.55, er: 1.2, yaw: 0.45, lean: 0.24, stride: -0.4, y: 0.02, head: -0.1 }], [0.56, { lx: -1.15, lz: 0.15, el: 0.2, rx: -0.35, rz: 0.45, er: 1.1, yaw: 0.34, lean: 0.18, stride: -0.34, head: -0.06 }], [1, {}]]);
        } else if (s === 2) {
          // Едкая склянка: размах от бедра за спину — и бросок сбоку, хлёстко; отвернулась от брызг, прикрывшись локтем
          seq([[0, {}], [0.15, { lx: 0.75, lz: -0.75, el: 0.5, rx: -0.9, rz: 0.1, er: 1.3, yaw: -0.8, lean: 0.1, y: -0.1, stride: -0.12 }], [0.31, { lx: -1.45, lz: -0.3, el: 0.05, rx: -0.4, rz: 0.5, er: 1.2, yaw: 0.6, lean: 0.3, y: -0.06, stride: -0.46, head: 0 }], [0.5, { lx: -1.2, lz: 0.5, el: 0.5, yaw: 0.65, lean: 0.2, stride: -0.42, rz: 0.4, er: 1.2 }], [0.74, { lx: -1.55, lz: 0.55, el: 1.75, yaw: 0.3, lean: -0.04, hy: 0.5, head: 0.1, stride: -0.25, y: -0.04 }], [1, {}]]);
        } else {
          // Панацея: взболтала над головой обеими руками, пробку вышибло — и широкий жест: пар волной расходится вокруг
          seq([[0, {}], [0.14, { rx: -0.85, rz: -0.1, er: 1.6, lx: -0.9, lz: 0.2, el: 1.6, y: -0.18, lean: 0.24, head: 0.2 }], [0.26, { rx: -2.55, rz: -0.02, er: 0.5, lx: -2.5, lz: 0.05, el: 0.55, y: 0.06, lean: -0.1, head: -0.35, roll: 0.03 * Math.sin(this.t * 46) }], [0.36, { rx: -2.65, rz: 0.02, er: 0.42, lx: -2.6, lz: -0.02, el: 0.45, y: 0.09, lean: -0.14, head: -0.4, roll: 0.04 * Math.sin(this.t * 46) }], [0.5, { rx: -2.7, rz: 0.35, er: 0.2, lx: -1.9, lz: -1.15, el: 0.2, y: 0.1, lean: -0.24, head: -0.42, stride: 0.15 }], [0.78, { rx: -2.55, rz: 0.4, er: 0.28, lx: -1.7, lz: -1.2, el: 0.3, y: 0.05, lean: -0.18, head: -0.3, stride: 0.12 }], [1, {}]]);
        }
      } else if (cls === 'trader') {
        if (s === 1) {
          // Пузом вперёд: набрал воздуха, надулся — и понёсся, откинув плечи и руки назад
          seq([[0, {}], [0.16, { y: -0.12, lean: 0.16, rx: -0.5, rz: 0.5, lx: -0.5, lz: -0.5, er: 1.5, el: 1.5, head: 0.12 }], [0.34, { y: 0.04, lean: -0.24, rx: 0.75, rz: 0.75, lx: 0.75, lz: -0.75, er: 0.5, el: 0.5, wr: 0.6, head: 0.08, stride: 0.35 }], [0.8, { y: 0.02, lean: -0.2, rx: 0.7, rz: 0.7, lx: 0.7, lz: -0.7, er: 0.5, el: 0.5, wr: 0.6, head: 0.06, stride: 0.3 }], [1, {}]]);
        } else if (s === 2) {
          // Сундук: вынул из-за спины обеими руками, поставил — и развёл ладони: «налетай!»
          seq([[0, {}], [0.2, { rx: -1.9, rz: 0.35, er: 1.1, lx: -1.9, lz: -0.35, el: 1.1, lean: -0.14, y: 0.04, head: -0.12 }], [0.42, { rx: -0.75, rz: 0.1, er: 0.3, wr: 0.7, lx: -0.75, lz: -0.1, el: 0.3, lean: 0.46, y: -0.2, stride: 0.4, head: 0.14 }], [0.68, { rx: -0.85, rz: 1.1, er: 0.8, wr: 0.5, lx: -0.85, lz: -1.1, el: 0.8, lean: -0.12, y: 0.02, stride: 0.2, head: -0.1 }], [1, {}]]);
        } else {
          // Гиря: ухватил невидимую верёвку над головой, повис на ней всем весом — и дёрнул вниз
          seq([[0, {}], [0.2, { rx: -2.95, rz: 0.1, er: 0.3, wr: 1.2, lx: -2.9, lz: -0.1, el: 0.55, head: -0.5, lean: -0.1, y: 0.1 }], [0.36, { rx: -3.0, rz: 0.1, er: 0.15, wr: 1.2, lx: -2.95, lz: -0.1, el: 0.4, head: -0.55, lean: -0.14, y: 0.12, roll: 0.02 * Math.sin(this.t * 46) }], [0.52, { rx: -0.75, rz: 0.2, er: 1.5, wr: 0.5, lx: -0.7, lz: -0.2, el: 1.6, lean: 0.36, y: -0.26, stride: 0.3, head: 0.1 }], [0.74, { rx: -0.6, rz: 0.25, er: 1.35, wr: 0.5, lx: -0.55, lz: -0.25, el: 1.45, lean: 0.24, y: -0.2, stride: 0.26, head: -0.05 }], [1, {}]]);
        }
      } else {
        if ((this.castS === 0 || this.castS === 1) && CROSSBOWS.includes(this.weaponTpl)) {
          // Арбалет у плеча: болт срывается сразу — ложу бьёт в плечо, корпус откидывает; затем правая рука
          // оттягивает тетиву «козьей ногой» (у многозарядного — коротко и быстро качает рычаг)
          const rep = this.weaponTpl === 'repeater';
          const kick = k < 0.06 ? k / 0.06 : Math.max(0, 1 - (k - 0.06) / 0.3) ** 2;
          const ld = THREE.MathUtils.smoothstep(k, rep ? 0.25 : 0.38, rep ? 0.45 : 0.62) * (1 - THREE.MathUtils.smoothstep(k, rep ? 0.5 : 0.7, rep ? 0.72 : 0.95));
          armLx = -0.95 - kick * 0.2 + ld * 0.28;
          elbL = 0.7 + kick * 0.42 + ld * 0.1;
          armRx = -1.25 + kick * 0.12 + ld * 0.95;
          armRz = -0.3 + ld * 0.42;
          elbR = 0.35 + kick * 0.3 + ld * 1.35;
          torsoYaw = -0.25 + kick * 0.16 + ld * 0.3;
          headTilt = 0.12 - kick * 0.12 + ld * 0.16;
          lean += -kick * 0.15 + ld * 0.12;
        } else if (this.castS === 0 || this.castS === 1) {
          // Корпус боком к цели (лучное плечо вперёд), лучная рука вытянута, лук стоит вертикально; правая
          // рука локтем назад натягивает тетиву к подбородку, голова повёрнута вдоль стрелы. Поза подобрана
          // численно: стрела идёт точно по направлению героя. После выпуска кисть по инерции уходит назад,
          // лучная рука ещё миг держит лук — и плавный возврат в стойку.
          const B = { lx: -1.6, lz: 0.15, el: 0.05 };
          const D = { ...B, rx: -0.5, rz: 1.0, er: 2.8, yaw: 0.8, hy: -0.72, head: 0.06 };
          applyPose(k, [
            [0, {}],
            [0.12, { ...B, rx: -1.35, rz: 0.5, er: 0.9, yaw: 0.6, hy: -0.5, head: 0.03 }],
            [0.62, D],
            [0.7, D],
            [0.8, { lx: -1.52, lz: 0.15, el: 0.1, rx: -0.2, rz: 1.25, er: 2.1, yaw: 0.75, hy: -0.65, head: 0.03 }],
            [1, {}],
          ]);
        } else if (this.castS === 3) {
          armLx = -2.4;
          armRx = -2.2;
          headTilt = -0.4;
        }
      }
    }
    if (k >= 1 && this.fidgetT >= 0) applyPose(this.fidgetT / FIDGET_DUR, FIDGETS[this.cls][this.fidgetI]);
    if (st.whirl) {
      this.whirlA += dt * 18;
      armLz = -1.4;
      armRz = 1.4;
      armRx = -0.2;
    } else this.whirlA = 0;
    if (st.dash) lean = this.cls === 'warrior' ? 0.55 : this.cls === 'hunter' ? 0.7 : this.cls === 'trader' ? -0.24 : this.cls === 'umbra' ? 0.6 : 0;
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
    // В мантии до пят шаг короче и пятка не взлетает — иначе сапог проходит сквозь подол
    const robed = this.robed;
    // Бег: в фазе полёта тело выше всего, когда ноги дальше всего разведены
    if (this.cls !== 'werewolf') bodyY += runK * mvK * 0.055 * Math.abs(Math.sin(this.walkPhase));
    for (const [pose, ph] of [
      [this.poseL, this.walkPhase],
      [this.poseR, this.walkPhase + Math.PI],
    ] as const) {
      gait(ph, Math.max(mvK, stepK * 0.32), runK, pose);
      pose.thigh *= legAmp * (moving ? this.legK : 1);
      if (robed) {
        pose.thigh = pose.thigh > 0 ? pose.thigh * 0.6 : pose.thigh * 0.85;
        // Отставшая нога сгибается слабее: пятка иначе выходит сквозь подол сзади
        pose.knee *= 0.6 - 0.34 * Math.min(1, Math.max(0, pose.thigh + 0.12) / 0.3);
        pose.ankle = Math.max(pose.ankle, -(pose.thigh + pose.knee) - 0.2);
      } else if (this.tails) {
        pose.knee *= 0.8;
        pose.ankle = Math.max(pose.ankle, -(pose.thigh + pose.knee) - 0.2);
      }
      // Свободная нога (вес на другой) чуть согнута в колене
      const free = pose === this.poseL ? Math.max(0, ws) : Math.max(0, -ws);
      pose.thigh -= free * 0.07;
      pose.knee += free * 0.24;
      pose.ankle -= free * 0.12;
      if (crouch > 0) {
        pose.thigh -= crouch * 1.7;
        pose.knee += crouch * 3.3;
        pose.ankle = -(pose.thigh + pose.knee);
      }
      if (stride !== 0 && mvK < 0.5) {
        // Выпад: передняя нога согнута в колене, задняя отставлена почти прямой
        const st2 = stride * (1 - mvK * 2);
        if (pose === this.poseL) {
          pose.thigh -= st2 * 0.9;
          pose.knee += st2 * 0.7;
        } else {
          pose.thigh += st2 * 0.6;
          pose.knee += st2 * 0.25;
        }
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
    // Локоть работает с запаздыванием за плечом: на бегу предплечье «догоняет» взмах
    const pump = runK * mvK * 0.28;
    if (Number.isNaN(elbL)) elbL = relaxed(armLx) + pump * Math.sin(this.walkPhase + Math.PI + 0.9);
    if (Number.isNaN(elbR)) elbR = relaxed(armRx) + pump * Math.sin(this.walkPhase + 0.9);
    if (st.whirl) elbL = elbR = 0.15;
    if (this.cheerT < 0.9) elbL = elbR = 0.3;
    if (ARM_OUT[this.cls]) {
      // Опущенные руки обходят живот: чем ближе рука к телу, тем сильнее отведена
      const out = (rx: number) => ARM_OUT[this.cls]! * (0.25 + 0.75 * Math.max(0, Math.cos(rx)));
      armLz -= out(armLx);
      armRz += out(armRx);
    }
    this.armL.rotation.set(armLx, 0, armLz);
    this.armR.rotation.set(armRx, 0, armRz);
    this.elbowL.rotation.x = -elbL;
    this.elbowR.rotation.x = -elbR;
    if (this.cls === 'trader') {
      const on = k >= 1 && !rite && this.combatT > 3.4 && this.fidgetT < 0 && this.cheerT >= 0.9 && !st.dead && !st.dash && !st.stun && mvK < 0.3;
      this.bellyHand += ((on ? 1 : 0) - this.bellyHand) * Math.min(1, dt * (on ? 4 : 18));
      this.armL.rotation.y = 0;
      if (this.bellyHand > 0.004) {
        // Ладонь — на животе: пальцы к пуговицам, тыл кисти наружу
        this.reach(this.armL, this.elbowL, _ikF.set(...this.skinB.P(-0.74, 0.3, 0.06 + this.bellyPad)), this.bellyHand, POLE_L);
        const n = _ikC.copy(this.skinB.N(-0.74, 0.3));
        const y = _ikA.set(-0.82, 0.3, -0.5);
        y.addScaledVector(n, -y.dot(n)).normalize();
        _ikM.makeBasis(_ikB.crossVectors(y, n), y, n);
        _ikQ.setFromRotationMatrix(_ikM).premultiply(_ikQ2.copy(this.armL.quaternion).multiply(this.elbowL.quaternion).invert());
        this.bellyQ2.copy(_ikQ);
      }
      this.carryRest = k >= 1 && !rite && this.combatT > 3.4 && this.fidgetT < 0 && this.cheerT >= 0.9 && !st.dead && !st.dash && !st.stun;
      this.moveBelly(dt, mvK * (0.5 + 0.5 * runK), (st.dash || (k < 1 && this.castS === 1 && k > 0.12 && k < 0.85) ? 1 : 0) * (st.dead ? 0 : 1));
    }
    // Посох, лук, мушкетон остаются ровными, когда сгибается локоть
    if (this.cls === 'trader') {
      this.handL.rotation.set(0, 0, 0);
      this.handR.rotation.set(0, 0, 0);
    }
    this.handL.rotation.x = (keepL ? elbL : 0) + wristL;
    // Лук стоит вертикально, а арбалет лежит ровно при любом взмахе плеча; на «Дожде стрел» — вверх
    if (this.cls === 'archer') this.handL.rotation.x = elbL - armLx - (k < 1 && (this.castS === 3 || (this.castS === 4 && this.path === 'tempest')) ? 1.0 : 0);
    // В покое лук чуть отведён верхним плечом наружу, чтобы не цеплял пелерину
    if (this.cls === 'archer') this.handL.rotation.z += ((k < 1 || this.weaponTpl === 'crossbow' || this.weaponTpl === 'repeater' ? 0 : 0.2) - this.handL.rotation.z) * Math.min(1, dt * 14);
    // Мушкетон гнома держится по линии прицела при любом взмахе плеча (как лук лучника)
    // Посох на бегу держится почти отвесно, а не валится вперёд с наклоном корпуса и взмахом руки
    if (keepR && k >= 1 && !rite && this.fidgetT < 0 && (this.cls === 'mage' || this.cls === 'summoner')) wristR -= (this.leanS + armRx + 0.2) * 0.75;
    if (this.cls === 'dwarf') this.handR.rotation.set(0, 0, 0);
    this.handR.rotation.x = this.cls === 'dwarf' ? elbR - armRx - 0.35 + wristR : (keepR ? elbR : 0) + wristR;

    if (EDGED[this.weaponTpl] || this.cls === 'werewolf' || this.cls === 'hunter' || this.cls === 'umbra') this.turnEdges(k, dt);
    if (this.bellyHand > 0.004) this.handL.quaternion.slerp(this.bellyQ2, this.bellyHand);
    if (this.cls === 'trader') {
      this.carryArm(dt, this.carryRest, mvK);
      this.settleBowls();
    }
    if (this.cls === 'dwarf') this.carryGun(dt, k >= 1 && !rite && this.combatT > 3.4 && this.fidgetT < 0 && this.cheerT >= 0.9 && !st.dead && !st.dash && !st.whirl && !st.stun, mvK * runK);

    // Таз и плечи вращаются навстречу друг другу, таз покачивается
    const ps = Math.sin(this.walkPhase);
    this.hips.rotation.set(0, -ps * 0.14 * mvK + ws * 0.06, Math.cos(this.walkPhase) * 0.035 * mvK + ws * 0.05);
    this.torsoG.rotation.set(0, torsoYaw - this.twist + ps * 0.12 * mvK - ws * 0.05 + look * 0.2, -Math.cos(this.walkPhase) * 0.02 * mvK - ws * 0.065);
    // Голова держит горизонт, слегка гасит наклон корпуса
    this.head.rotation.set(headTilt - this.leanS * 0.45 + Math.sin(t * 1.3) * 0.02 - runK * mvK * 0.04 * Math.cos(this.walkPhase * 2), -ps * 0.06 * mvK + look + headYaw, ws * 0.035);
    // Наклон сглажен, кроме ударов и рывков (там поза задана кадрами)
    this.leanS += (lean - this.leanS) * Math.min(1, dt * (k < 1 || st.dash ? 30 : 7));
    this.hitAge += dt;
    const ha = this.hitAge;
    const flinch = (ha < 0.05 ? ha / 0.05 : Math.exp(-(ha - 0.05) * 9)) * (k < 1 ? 0.4 : 1) * (st.dead ? 0 : 1);
    this.flinchNow = flinch;
    this.body.rotation.set(this.leanS + bodyRoll - flinch * 0.16, this.whirlA + this.twist, flinch * this.hitSide * 0.06 + this.bank + waddle);
    this.torsoG.rotation.y += flinch * this.hitSide * 0.2;
    if (this.dodgeAge < 0.4) {
      this.dodgeAge += dt;
      const away = st.dead ? 0 : Math.sin(Math.min(1, this.dodgeAge / 0.34) * Math.PI) * this.dodgeSide;
      this.body.rotation.z -= away * 0.26;
      this.body.rotation.x -= Math.abs(away) * 0.1;
      this.head.rotation.z += away * 0.16;
    }
    this.veil?.update();
    this.head.rotation.x -= flinch * 0.32;
    this.head.rotation.z += flinch * this.hitSide * 0.12;
    this.torsoG.scale.set(1, breathe, 1);
    // Забрало: опускается щелчком перед боем, поднимается не спеша
    if (this.visor) {
      const up = this.combatT > 5 && !st.dead && !st.whirl && !st.dash ? 1 : 0;
      this.visorK += (up - this.visorK) * Math.min(1, dt * (up ? 5 : 16));
      this.visor.rotation.x = -1.5 * this.visorK;
    }
    // Мимика бровей
    if (this.browBones.length || this.face) {
      this.browRaiseT -= dt;
      if (this.browRaiseT < -0.7) this.browRaiseT = 4 + Math.random() * 6;
      const idleFace = k >= 1 && mvK < 0.2 && !st.dead;
      const raise = idleFace && this.browRaiseT < 0 ? Math.sin((-this.browRaiseT / 0.7) * Math.PI) : 0;
      const anger = st.dead ? 0 : Math.max(k < 1 ? 1 : 0, runK * mvK * 0.4);
      const worry = Math.min(1, flinch * 1.6 + (st.dead ? 1 : 0));
      const bk = Math.min(1, dt * 14);
      this.browAnger += (anger - this.browAnger) * bk;
      this.browWorry += (worry - this.browWorry) * Math.min(1, dt * 22);
      this.browRaise += (raise - this.browRaise) * bk;
      const A = this.browAnger * (1 - this.browWorry);
      for (const b of this.browBones) {
        b.g.position.y = b.y - A * 0.014 + this.browWorry * 0.014 + this.browRaise * 0.022;
        b.g.rotation.z = b.s * (A * 0.3 - this.browWorry * 0.26);
      }
    }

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
      this.body.scale.set(1 + p * 0.06, 1 - p * 0.06, 1 + p * 0.06);
    } else this.body.scale.setScalar(1);
    // Пропорции класса и рост в звериной форме
    const beastOn = !!st.beast && !st.dead;
    this.beastK += ((beastOn ? 1 : 0) - this.beastK) * Math.min(1, dt * 5);
    const grow = 1 + this.beastK * 0.3;
    this.body.scale.multiply(this.bodyScale).multiplyScalar(grow);
    const liveY = bodyY - drop * this.body.scale.y + (rite ? riteLift(this.riteT) : 0);
    this.body.position.y = this.deadT > 0 ? liveY + (deadY * this.body.scale.y - liveY) * this.deadT : liveY;
    this.beastG.visible = this.beastTorso.visible = this.beastHead.visible = this.beastK > 0.05;
    if (this.beastG.visible) this.beastRing?.scale.setScalar(this.bodyScale.x * grow * (1 + Math.sin(t * 8) * 0.1));
    if (this.jaw || (this.face && this.cls === 'werewolf')) {
      // Пасть: раскрыта в вое и превращении, оскал при ударе, дыхание на бегу и в покое
      let open: number;
      if (k < 1) open = this.castS === 2 ? (k > 0.3 && k < 0.85 ? 0.6 : 0.12) : this.castS === 3 ? (k > 0.4 ? 0.55 : 0.2) : 0.32 * Math.sin(k * Math.PI);
      else if (runK * mvK > 0.3) open = 0.14 + Math.sin(this.walkPhase * 2) * 0.05;
      else open = this.jaw ? 0.03 + Math.max(0, Math.sin(t * 2.2)) * 0.04 : 0.012 + Math.max(0, Math.sin(t * 2.2)) * 0.03;
      if (rite && this.riteT > 0.9 && this.riteT < 2.1) open = 0.62;
      if (st.dead) open = 0.3;
      this.jawA += (open - this.jawA) * Math.min(1, dt * 14);
      if (this.jaw) this.jaw.rotation.x = this.jawA;
      else this.face!.morphTargetInfluences![2] = Math.max(0, this.jawA / 0.42);
    }
    this.updateFlaps(dt, sp * Math.max(-0.35, cosM), st.dead);
    if (this.tail) {
      // Хвост: на бегу вытягивается назад и мотается в такт шагу, в покое — лениво помахивает
      const run = Math.min(1, sp * 1.4);
      this.tail.rotation.y = Math.sin(t * 4) * 0.3 * (1 - run) + Math.sin(this.walkPhase) * 0.25 * run - this.yawRate * 0.08;
      this.tail.rotation.x = -0.2 + Math.sin(t * 2) * 0.08 * (1 - run) - run * 0.45 + Math.cos(this.walkPhase * 2) * 0.12 * run;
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
    // Облик ворона
    const demon = !!st.demon && !st.dead;
    this.demonG.visible = this.demonTorso.visible = this.demonHead.visible = demon;
    if (this.foldWings) this.foldWings.scale.setScalar(demon ? 0.001 : 1);
    this.foldW.forEach((w, i) => {
      const sd = i ? 1 : -1;
      const run = runK * mvK;
      w.rotation.y = sd * (-0.25 - run * 0.12 + Math.sin(t * 1.7 + i * 1.3) * 0.04 * idleK + Math.max(0, Math.sin(t * 0.37 + i)) ** 8 * 0.18 * idleK);
      w.rotation.x = 0.18 + run * (0.1 + Math.abs(Math.sin(this.walkPhase)) * 0.08) + this.flinchNow * 0.25;
    });
    if (demon) {
      const flap = Math.sin(t * 7) * 0.35;
      if (this.wings[0]) this.wings[0].rotation.y = 0.4 + flap;
      if (this.wings[1]) this.wings[1].rotation.y = -0.4 - flap;
      this.demonG.children[0]?.scale.setScalar(this.bodyScale.x * (1 + Math.sin(t * 9) * 0.08));
    }
    if (this.spiritOrbs) {
      // Духи Первых Предков и облик пути заменяют простые огоньки
      this.spiritOrbs.visible = !st.dead && !this.companion && !this.path;
      this.spiritOrbs.rotation.y += dt * 1.6;
      this.spiritOrbs.children.forEach((o, i) => (o.position.y = Math.sin(t * 2.5 + i * 2.1) * 0.15));
    }
    this.companion?.update(this.root, { dt, speed: sp, dead: st.dead, cast: this.castT });
    this.look?.update(dt, { dead: st.dead, cast: this.castS === 4 ? this.castT : 99, run: runK * mvK, wings: demon });
    for (const sp of this.spinParts) {
      if (sp.userData.spinAxis === 'z') sp.rotation.z += dt * 2.5;
      else sp.rotation.y += dt * 1.8;
    }
    // Лучник натягивает тетиву до выстрела, затем отпускает
    const kk = this.castT / this.castDur;
    this.updateBowDraw(!!this.bowDraw && kk > 0.1 && !st.dead && (this.castS < 2 ? kk < 0.7 : this.castS === 4 && kk < (this.path === 'hawkeye' ? 0.52 : 0.38)));
    this.sinceBasic += dt;
    this.updateArms(dt, kk, st.dead);
  }

  /** След за клинком, маятник на цепи, вращение стволов — после того как поза кадра готова. */
  private updateArms(dt: number, k: number, dead: boolean) {
    const br = this.weapon.userData.barrels as THREE.Object3D | undefined;
    if (br && this.barrelW > 0.01) {
      br.rotation.y += this.barrelW * dt;
      this.barrelW *= Math.exp(-dt * 3.2);
    }
    if (this.bob.length) {
      this.root.updateMatrixWorld(true);
      for (const b of this.bob) this.swingBob(b, dt);
    }
    const s = this.strike;
    const on = !dead && !!s && this.castS === 0 && k >= s.t0 && k <= s.t1 && dt > 0;
    if (on && !this.trails) {
      this.trails = [new BladeTrail(), new BladeTrail()];
      const w = RARITY_HEX[this.weaponRarity];
      for (const t of this.trails) {
        t.setColor(this.weaponRarity === 'common' ? 0xdfe8f2 : new THREE.Color(w).lerp(new THREE.Color(0xffffff), 0.35).getHex());
        this.root.add(t.mesh);
      }
    }
    if (!this.trails) return;
    if (on) {
      if (!this.bob.length) this.root.updateMatrixWorld(true);
      [this.weapon, this.weapon2].forEach((w, i) => {
        const tip = w?.userData.tip as THREE.Object3D | undefined;
        if (!tip || !s!.hand.includes(i ? 'L' : 'R')) return;
        tip.getWorldPosition(_tv1);
        w!.getWorldPosition(_tv2).lerp(_tv1, 0.4);
        this.trails![i].push(_tv1, _tv2);
      });
    }
    for (const t of this.trails) t.update(dt);
  }

  /** Груз на цепи: свободная точка под тяжестью, удерживаемая на длине цепи от точки подвеса. */
  private swingBob(b: (typeof this.bob)[number], dt: number) {
    const par = b.g.parent!;
    const a = b.g.getWorldPosition(_tv1);
    const L = b.len * par.getWorldScale(_tv2).y;
    if (!b.on || b.p.distanceTo(a) > L * 6) {
      b.p.set(a.x, a.y - L, a.z);
      b.v.set(0, 0, 0);
      b.on = true;
    }
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      _tv2.copy(b.p);
      b.v.y -= 26 * h;
      b.v.multiplyScalar(Math.exp(-h * 2.6));
      b.p.addScaledVector(b.v, h);
      _tv3.copy(b.p).sub(a);
      const d = _tv3.length() || 1e-3;
      b.p.copy(a).addScaledVector(_tv3, L / d);
      if (b.p.y < 0.16) b.p.y = 0.16;
      if (h > 0) b.v.copy(b.p).sub(_tv2).divideScalar(h).clampLength(0, 22);
    }
    _tv3.copy(b.p).sub(a).normalize();
    par.getWorldQuaternion(_tq).invert();
    _tv3.applyQuaternion(_tq);
    b.g.quaternion.setFromUnitVectors(_tdn, _tv3);
    b.g.updateMatrixWorld(true);
  }

  private moveDir = 0;
  private moveV = 0;

  /**
   * Движение по миру: сглаженная доля скорости, направление относительно взгляда, доворот таза по ходу (плечи при
   * этом смотрят на цель), шаг назад и крен в повороте.
   */
  private trackMotion(dt: number, st: HeroAnimInput): number {
    const still = st.frozen || st.stun || st.dead;
    const raw = still ? 0 : Math.min(1.2, st.speed);
    if (dt <= 0) return this.spS;
    const [x, z] = [this.root.position.x, this.root.position.z];
    const [dx, dz] = Number.isNaN(this.prevX) ? [0, 0] : [x - this.prevX, z - this.prevZ];
    this.prevX = x;
    this.prevZ = z;
    const jump = Math.hypot(dx, dz) > 2.5;
    const f = Math.min(1, dt * 12);
    this.velX += ((jump ? 0 : dx / dt) - this.velX) * f;
    this.velZ += ((jump ? 0 : dz / dt) - this.velZ) * f;
    // Разгон ≈0,12 с, остановка ≈0,16 с: ноги успевают собраться
    this.spS += (raw - this.spS) * Math.min(1, dt * (raw > this.spS ? 14 : 10));
    if (raw === 0 && this.spS < 0.03) this.spS = 0;
    let v = Math.hypot(this.velX, this.velZ);
    let dir = 0;
    if (v > 0.6) {
      dir = Math.atan2(this.velX, this.velZ) - this.root.rotation.y;
      dir = Math.atan2(Math.sin(dir), Math.cos(dir));
    } else v = this.spS * 5.5;
    if (st.v !== undefined) v = st.v;
    if (st.dir !== undefined) dir = st.dir;
    this.moveV = Math.min(12, v);
    const active = raw > 0.05 && !st.dash && !st.whirl;
    if (!active) dir = 0;
    // Боком и вперёд — ноги по ходу; дальше ≈100° — пятится, таз развёрнут в обратную сторону (с запасом, без дребезга)
    if (Math.abs(dir) > (this.backing ? 1.55 : 1.85)) this.backing = active;
    else this.backing = false;
    const hip = this.backing ? dir - Math.sign(dir) * Math.PI : dir;
    const lim = this.robed ? 0.7 : 1.0;
    const tw = active ? THREE.MathUtils.clamp(hip, -lim, lim) : 0;
    const e = Math.min(1, dt * 10);
    this.twist += (tw - this.twist) * e;
    this.gaitDir += ((this.backing ? -1 : 1) - this.gaitDir) * Math.min(1, dt * 14);
    let d = dir - this.moveDir;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.moveDir += d * e;
    // Крен внутрь поворота и в сторону бокового шага
    const turn = THREE.MathUtils.clamp(this.yawRate, -6, 6) * Math.min(1, this.spS) * 0.028;
    const side = -Math.sin(this.moveDir) * this.spS * 0.1;
    this.bank += ((active ? THREE.MathUtils.clamp(-turn + side, -0.18, 0.18) : 0) - this.bank) * Math.min(1, dt * 7);
    return this.spS;
  }

  /** Пружины плащей, подолов и бород: цель — от скорости, наклона и поворота; инерция — от подпрыгивания тела. */
  private updateFlaps(dt: number, sp: number, dead: boolean) {
    if (dt <= 0) return;
    const yaw = this.root.rotation.y;
    if (!Number.isNaN(this.prevYaw)) {
      let d = yaw - this.prevYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yawRate += (d / dt - this.yawRate) * Math.min(1, dt * 10);
    }
    this.prevYaw = yaw;
    const by = this.body.position.y;
    const vy = (by - this.prevBodyY) / dt;
    this.bodyAy += ((vy - this.bodyVy) / dt - this.bodyAy) * Math.min(1, dt * 20);
    this.bodyVy = vy;
    this.prevBodyY = by;
    const lean = this.leanS;
    const bend = this.torsoG.rotation.x - this.hips.rotation.x;
    const t = this.t;
    const n = Math.max(1, Math.ceil(dt / (1 / 60)));
    const h = dt / n;
    for (let i = 0; i < this.flaps.length; i++) {
      const f = this.flaps[i];
      let tx: number, tz: number, K: number, D: number;
      if (f.kind === 'cape') {
        // Висит отвесно (гасит наклон тела), на бегу отлетает назад и полощется
        // Первое звено гасит наклон тела; ниже — полощется волной (фаза отстаёт по звеньям)
        // amp < 1 — цепочка на голове (хвост капюшона, концы повязки): голова сама гасит наклон, размах меньше
        const a = f.amp ?? 1;
        tx = (f.link === 0 ? -lean * (a < 1 ? 0.4 : 0.85) : 0) + (sp * 0.55 * f.share + Math.sin(t * 8.7 - f.link * 1.3) * (0.03 + 0.05 * f.link) * sp + Math.sin(t * 13.1 - f.link * 2) * 0.02 * sp) * a;
        tz = -this.yawRate * 0.06 * f.share * (0.5 + a * 0.5);
        K = 40 * f.km;
        D = 5.5 * f.km;
      } else if (f.kind === 'skirt') {
        tx = -lean * 0.55 + sp * 0.12;
        tz = -this.yawRate * 0.03;
        K = 110;
        D = 11;
      } else if (f.kind === 'front' || f.kind === 'back') {
        // Пола лежит на бёдрах: шагнувшая вперёд нога поднимает переднюю, отставшая — отводит заднюю
        const a = this.legL.rotation.x, b = this.legR.rotation.x;
        tx = f.kind === 'front' ? Math.min(0, Math.min(a, b)) * 0.8 - lean * 0.6 : Math.max(0, Math.max(a, b)) * 0.75 + sp * 0.14 - lean * 0.6;
        tz = -this.yawRate * 0.04 + Math.sin(t * 5.1 + i) * 0.02 * sp;
        K = 170;
        D = 15;
      } else if (f.kind === 'hat') {
        // Кончик шляпы: отстаёт при разгоне, качается от шагов и поворотов
        tx = -(sp * 0.12 + lean * 0.25) * f.share + Math.sin(t * 6 - f.link) * 0.05 * sp * f.share;
        tz = -this.yawRate * 0.05 * f.share + Math.sin(t * 1.1 + f.link) * 0.02;
        K = 50 * f.km;
        D = 4.5 * f.km;
      } else if (f.kind === 'sleeve') {
        // Направление «вниз» мира в осях предплечья: колокол поворачивается к нему наполовину
        f.o.parent!.getWorldQuaternion(_sq).invert();
        _sv.set(0, -1, 0).applyQuaternion(_sq);
        tx = THREE.MathUtils.clamp(Math.atan2(-_sv.z, Math.max(0.3, -_sv.y)) * 0.5, -0.45, 0.45);
        tz = THREE.MathUtils.clamp(Math.atan2(_sv.x, Math.max(0.3, -_sv.y)) * 0.5, -0.45, 0.45);
        K = 45;
        D = 4;
      } else if (f.kind === 'plume') {
        // Плюмаж (масса позади опоры): встречный воздух задирает хвост назад и вверх, на бегу трепещет
        tx = sp * 0.32 + lean * 0.15 + Math.sin(t * 11 + i) * 0.06 * sp;
        tz = -this.yawRate * 0.05 + Math.sin(t * 7.3) * 0.03 * sp;
        K = 55;
        D = 4.5;
      } else if (f.kind === 'hair') {
        // Волосы висят отвесно: голова наклонилась — отстают, на бегу их относит назад, шаги подбрасывают
        tx = -lean * 0.35 + sp * 0.3 + Math.sin(t * 9.3) * 0.05 * sp;
        tz = -this.yawRate * 0.055 + Math.sin(t * 6.1) * 0.03 * sp;
        K = 60;
        D = 6;
      } else {
        // Борода лежит на груди: назад не уходит, при наклоне отвисает вперёд
        tx = f.link === 0 ? -lean * 0.3 + 0.1 * sp + Math.sin(t * 9 + i) * 0.03 * sp : Math.sin(t * 7 - f.link) * 0.04 * sp + 0.06 * sp;
        tz = -this.yawRate * 0.04 * f.share;
        K = 70;
        D = 7;
      }
      if (dead) {
        tx = 0;
        tz = 0;
      }
      for (let j = 0; j < n; j++) {
        // Вертикальная инерция: тело идёт вниз — ткань задирается, и наоборот
        const ax = K * (tx - f.x) - D * f.v + this.bodyAy * (f.kind === 'cape' ? 0.05 : f.kind === 'sleeve' ? 0 : 0.025);
        f.v += ax * h;
        f.x += f.v * h;
        const az = K * (tz - f.z) - D * f.vz;
        f.vz += az * h;
        f.z += f.vz * h;
      }
      f.x = f.kind === 'front' ? THREE.MathUtils.clamp(f.x, -1.2, 0.2) : f.kind === 'plume' || f.kind === 'hat' || f.kind === 'sleeve' ? THREE.MathUtils.clamp(f.x, -0.4, 0.55) : THREE.MathUtils.clamp(f.x, f.kind === 'beard' ? -0.6 : f.kind === 'hair' ? -0.12 : -0.35, f.kind === 'beard' ? 0.05 : f.kind === 'hair' ? 0.5 : 1.1);
      f.z = THREE.MathUtils.clamp(f.z, -0.4, 0.4);
      if (f.fit) {
        // Полотнище спереди или сзади: ноги его отталкивают, назад оно падает само
        const front = f.kind === 'front';
        const push = Math.max(this.press(f.fit, this.legL, this.kneeL, bend, front), this.press(f.fit, this.legR, this.kneeR, bend, front));
        if (push > 0.02 && (front ? f.x > -push : f.x < push)) {
          f.x = front ? -push : push;
          f.v = 0;
        }
      }
      f.o.rotation.set(f.rx + f.x, 0, f.rz + f.z);
    }
    if (this.hairSway) {
      const [a, b] = this.hairSway;
      ((this.hair!.material as THREE.Material).userData.sway as THREE.Vector4 | undefined)?.set(a.rotation.x, a.rotation.z, b.rotation.x, b.rotation.z);
    }
    const fall = Math.exp(-dt * 11);
    for (const c of this.clings) {
      const tilt = bend + c.at.rotation.x;
      c.b.forEach((o, i) => {
        const front = i > 1;
        const need = this.press(front ? c.front : c.back, i % 2 ? this.legR : this.legL, i % 2 ? this.kneeR : this.kneeL, tilt, front);
        const was = Math.abs(o.rotation.x) * fall;
        o.rotation.x = Math.max(need, was) * (front ? -1 : 1);
      });
    }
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

  /** Центр головы в мировых координатах (съёмка портретов). */
  headWorld(target: THREE.Vector3): THREE.Vector3 {
    return this.head.getWorldPosition(target);
  }

  /** Вторая рука — для эффектов парного оружия. */
  offHandWorld(target: THREE.Vector3): THREE.Vector3 {
    return this.handL.getWorldPosition(target);
  }

  dispose() {
    this.changing = this.nextChange = null;
    this.companion?.dispose();
    this.look?.dispose();
    this.companion = null;
    for (const t of this.trails ?? []) t.dispose();
    releaseBaked(this.root);
    this.root.removeFromParent();
  }
}

const _tv1 = new THREE.Vector3();
const _tv2 = new THREE.Vector3();
const _tv3 = new THREE.Vector3();
const _tq = new THREE.Quaternion();
const _tdn = new THREE.Vector3(0, -1, 0);
/** Когти бьют своей позой (ниже по коду), здесь — только след. */
const CLAW_R: Variant = { f: [], t0: 0.28, t1: 0.66, hand: 'R' };
const CLAW_L: Variant = { f: [], t0: 0.28, t1: 0.66, hand: 'L' };
/** Удар когтями: доля, плечо вперёд, плечо вбок, локоть, корпус, выпад, кисть. */
const CLAW_KEYS = [
  [0, -0.35, 0.42, 0.5, 0, 0, 0.45],
  [0.28, -0.3, 1.45, 1.1, 0.55, -0.2, 0],
  [0.42, -1.2, 0.9, 0.5, 0.1, 0.6, -0.1],
  [0.55, -1.45, 0.1, 0.25, -0.3, 1, -0.1],
  [0.7, -1.15, -0.55, 0.35, -0.6, 0.6, 0.2],
  [1, -0.35, 0.42, 0.5, 0, 0, 0.45],
];
/** Тот же удар кадрами позы — чтобы посчитать, куда повернуть ладонь. */
const CLAW_FK: [Variant, Variant] = [
  { t0: 0.28, t1: 0.7, hand: 'R', f: CLAW_KEYS.map(([k, rx, rz, er, yaw, lu, wr]) => [k, { rx, rz, er, yaw, wr, lean: 0.25 * Math.max(0, lu) }]) },
  { t0: 0.28, t1: 0.7, hand: 'L', f: CLAW_KEYS.map(([k, lx, rz, el, yaw, lu, wl]) => [k, { lx, lz: -rz, el, yaw: -yaw, wl, lean: 0.25 * Math.max(0, lu) }]) },
];
const POSE_KEYS: (keyof PoseK)[] = ['rx', 'rz', 'er', 'wr', 'lx', 'lz', 'el', 'wl', 'yaw', 'lean', 'stride', 'y', 'head', 'roll', 'hy'];

const FIDGET_DUR = 2.4;
/** Два «дела в покое» на класс, ключевые кадры как у ударов (доля от FIDGET_DUR). */
const FIDGETS: Record<HeroClass, [Frames, Frames]> = {
  warrior: [
    // Покрутил меч кистью
    [[0, {}], [0.2, { rx: -0.7, er: 1.4, wr: 0.6, yaw: 0.15 }], [0.45, { rx: -0.8, er: 1.5, wr: -1.2, yaw: 0.1 }], [0.7, { rx: -0.6, er: 1.3, wr: 0.4, yaw: 0.05 }], [1, {}]],
    // Размял плечи, запрокинув голову
    [[0, {}], [0.3, { head: -0.25, lean: -0.06, rz: 0.35, lz: -0.55, y: 0.02 }], [0.55, { head: 0.12, rz: 0.15, lz: -0.4 }], [1, {}]],
  ],
  mage: [
    // Гладит бороду
    [[0, {}], [0.2, { lx: -0.95, lz: 0.2, el: 2.15, head: 0.08 }], [0.4, { lx: -0.8, lz: 0.2, el: 1.75, head: 0.12 }], [0.6, { lx: -0.95, lz: 0.2, el: 2.15, head: 0.08 }], [0.8, { lx: -0.8, lz: 0.2, el: 1.75, head: 0.12 }], [1, {}]],
    // Дважды стукнул посохом о землю
    [[0, {}], [0.2, { rx: -0.5, wr: 0.3, y: 0.01 }], [0.32, { rx: -0.15, wr: -0.05, y: -0.02 }], [0.5, { rx: -0.5, wr: 0.3 }], [0.62, { rx: -0.15, wr: -0.05, y: -0.02 }], [1, {}]],
  ],
  archer: [
    // Осматривает лук
    [[0, {}], [0.3, { lx: -1.15, lz: 0.25, el: 1.3, head: 0.15, yaw: -0.25, rx: -0.6, er: 1.6 }], [0.55, { lx: -1.1, lz: 0.25, el: 1.3, head: 0.2, yaw: -0.3, rx: -0.7, er: 1.7 }], [0.75, { lx: -1.15, lz: 0.25, el: 1.3, head: 0.15, yaw: -0.25, rx: -0.6, er: 1.6 }], [1, {}]],
    // Пересчитал стрелы в колчане за плечом
    [[0, {}], [0.35, { rx: -2.5, rz: 0.35, er: 2.3, head: -0.05, yaw: 0.2 }], [0.5, { rx: -2.4, rz: 0.4, er: 2.2, yaw: 0.22 }], [0.65, { rx: -2.5, rz: 0.35, er: 2.3, yaw: 0.2 }], [1, {}]],
  ],
  hunter: [
    // Прокрутил оба клинка в кистях (полный оборот — конец совпадает с началом)
    [[0, {}], [0.15, { er: 1.0, el: 1.0, rx: -0.5, lx: -0.5 }], [0.85, { wr: Math.PI * 2, wl: Math.PI * 2, er: 1.0, el: 1.0, rx: -0.5, lx: -0.5 }], [1, { wr: Math.PI * 2, wl: Math.PI * 2 }]],
    // Правит клинок о клинок
    [[0, {}], [0.2, { rx: -1.0, rz: -0.2, er: 1.3, lx: -1.0, lz: 0.2, el: 1.3, head: 0.15 }], [0.4, { rx: -1.0, rz: -0.1, er: 1.1, lx: -1.1, lz: 0.3, el: 1.4, head: 0.15 }], [0.6, { rx: -1.0, rz: -0.2, er: 1.3, lx: -1.0, lz: 0.2, el: 1.3, head: 0.15 }], [0.8, { rx: -1.0, rz: -0.1, er: 1.1, lx: -1.1, lz: 0.3, el: 1.4, head: 0.15 }], [1, {}]],
  ],
  summoner: [
    // Поднял тотем и смотрит на него
    [[0, {}], [0.35, { rx: -1.1, er: 1.0, wr: 0.9, head: -0.2, yaw: 0.25, lx: -0.6, el: 1.4 }], [0.7, { rx: -1.1, er: 1.0, wr: 1.0, head: -0.22, yaw: 0.28, lx: -0.6, el: 1.4 }], [1, {}]],
    // Плетёт пальцами заклинание
    [[0, {}], [0.25, { lx: -1.0, lz: -0.3, el: 1.2, wl: 0.6, head: 0.1 }], [0.45, { lx: -1.0, lz: -0.5, el: 1.1, wl: -0.6, head: 0.1 }], [0.65, { lx: -1.0, lz: -0.3, el: 1.2, wl: 0.6, head: 0.1 }], [1, {}]],
  ],
  werewolf: [
    // Принюхивается, задрав морду
    [[0, {}], [0.2, { head: -0.35, lean: -0.05 }], [0.3, { head: -0.42 }], [0.4, { head: -0.33 }], [0.5, { head: -0.42 }], [0.7, { head: -0.3, yaw: 0.2 }], [1, {}]],
    // Чешет за ухом
    [[0, {}], [0.25, { lx: -2.0, lz: -0.55, el: 2.3, head: 0.15, wl: 0.3 }], [0.4, { lx: -2.0, lz: -0.55, el: 2.5, head: 0.18 }], [0.55, { lx: -2.0, lz: -0.55, el: 2.3, head: 0.15 }], [0.7, { lx: -2.0, lz: -0.55, el: 2.5, head: 0.18 }], [1, {}]],
  ],
  dwarf: [
    // Подкручивает ус
    [[0, {}], [0.25, { lx: -1.2, lz: 0.1, el: 2.3, wl: 0.4, head: -0.05 }], [0.4, { lx: -1.2, lz: 0.15, el: 2.4, wl: -0.4 }], [0.55, { lx: -1.2, lz: 0.1, el: 2.3, wl: 0.4 }], [0.7, { lx: -1.2, lz: 0.15, el: 2.4, wl: -0.4 }], [1, {}]],
    // Заглядывает в ствол мушкетона
    [[0, {}], [0.35, { rx: -0.9, er: 1.3, wr: -0.4, head: 0.3, lx: -0.9, el: 1.0 }], [0.7, { rx: -0.9, er: 1.3, wr: -0.35, head: 0.32, lx: -0.9, el: 1.0 }], [1, {}]],
  ],
  trader: [
    // Довольно похлопал себя по животу
    [[0, {}], [0.18, { lx: -0.62, lz: 0.1, el: 1.5, head: 0.16, lean: -0.05 }], [0.3, { lx: -0.5, lz: -0.14, el: 1.3, head: 0.12, lean: -0.07 }], [0.42, { lx: -0.62, lz: 0.1, el: 1.5, head: 0.16, lean: -0.05 }], [0.54, { lx: -0.5, lz: -0.14, el: 1.3, head: 0.12, lean: -0.07 }], [0.68, { lx: -0.62, lz: 0.1, el: 1.5, head: 0.14 }], [1, {}]],
    // Взвесил кошель на руке и подмигнул: подбросил дважды
    [[0, {}], [0.22, { rx: -0.85, rz: -0.1, er: 1.1, wr: -0.3, head: 0.2, hy: -0.2 }], [0.34, { rx: -1.05, er: 1.0, wr: -0.1, head: 0.1, hy: -0.2, y: 0.015 }], [0.46, { rx: -0.85, rz: -0.1, er: 1.1, wr: -0.3, head: 0.2, hy: -0.2 }], [0.58, { rx: -1.05, er: 1.0, wr: -0.1, head: 0.1, hy: -0.2, y: 0.015 }], [0.72, { rx: -0.85, rz: -0.1, er: 1.1, wr: -0.3, head: 0.18, hy: -0.15 }], [1, {}]],
  ],
  alchemist: [
    // Взболтала содержимое и посмотрела на просвет
    [[0, {}], [0.16, { rx: -0.95, er: 1.25, rz: 0.1, head: 0.1 }], [0.24, { rx: -1.1, er: 1.15, rz: 0.22, head: 0.1 }], [0.32, { rx: -0.95, er: 1.25, rz: 0.05, head: 0.1 }], [0.48, { rx: -1.95, er: 0.75, rz: 0.1, head: -0.24, hy: -0.15, lean: -0.05 }], [0.72, { rx: -2.0, er: 0.7, rz: 0.04, head: -0.28, hy: -0.18, lean: -0.06 }], [1, {}]],
    // Утёрла лоб тыльной стороной ладони и поправила лямку куба
    [[0, {}], [0.18, { lx: -2.0, lz: 0.25, el: 2.05, head: 0.1 }], [0.32, { lx: -1.95, lz: -0.15, el: 2.0, head: 0.02, hy: -0.12 }], [0.5, { lx: -1.15, lz: 0.28, el: 2.0, head: 0.14, hy: 0.15 }], [0.62, { lx: -1.25, lz: 0.2, el: 2.1, y: 0.025, head: 0.05, roll: 0.03 }], [0.74, { lx: -1.15, lz: 0.28, el: 2.0, y: -0.01, head: 0.08 }], [1, {}]],
  ],
  umbra: [
    // Подбросил кинжал, поймал за рукоять — и ещё раз
    [[0, {}], [0.16, { rx: -0.75, er: 1.5, wr: 0.3, head: 0.1, hy: -0.15 }], [0.24, { rx: -1.0, er: 1.35, wr: -0.2, head: -0.18, hy: -0.15, y: 0.01 }], [0.42, { rx: -0.75, er: 1.5, wr: Math.PI * 2 + 0.3, head: 0.1, hy: -0.15 }], [0.5, { rx: -1.0, er: 1.35, wr: Math.PI * 2 - 0.2, head: -0.18, hy: -0.15, y: 0.01 }], [0.68, { rx: -0.75, er: 1.5, wr: Math.PI * 4 + 0.3, head: 0.1 }], [1, { wr: Math.PI * 4 }]],
    // Утёр нос рукавом и огляделся по сторонам
    [[0, {}], [0.2, { lx: -1.55, lz: 0.5, el: 2.15, head: 0.12, hy: 0.15 }], [0.32, { lx: -1.5, lz: 0.25, el: 2.0, head: 0.05, hy: 0.3 }], [0.5, { y: -0.08, lean: 0.12, hy: 0.75, head: -0.05 }], [0.66, { y: -0.08, lean: 0.12, hy: 0.7, head: -0.05 }], [0.82, { y: -0.08, lean: 0.12, hy: -0.7, head: -0.05 }], [1, {}]],
  ],
};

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

export const HERO_COLORS: Record<HeroClass, number> = { warrior: 0xe0533d, mage: 0x8a5cff, archer: 0x3dbb5a, hunter: 0x4f7dff, summoner: 0x2ab8c8, werewolf: 0xc27a3a, dwarf: 0xd08a2a, trader: 0xd8497c, umbra: 0xaab4d8, alchemist: 0x46c896 };
export { DARK };
