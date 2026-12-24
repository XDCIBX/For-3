import * as THREE from 'three';
import type { MobKind } from '@game/shared';
import { HitFlash, Jolt, PUSH } from './impact';
import { G, blobShadow, glow, part, toon } from './toon';
import { bake, releaseBaked } from './bake';
import { MOB_ATTACKS, MOB_KEYS, chunkAt, pickDeath, type Chunk, type DieKind, type MobAttack, type MobPose } from './mobMoves';
import { EDGE_TURN } from './edge';
import { buildWeapon, makeBowDraw, poseBowDraw, type BowDraw } from './weapons';
import { buildCreature, type Creature } from './dragons';
import { footShape, gait, handShape, headShape, legHeight, limb, smoothNormals, torsoShape, type LegPose } from './anatomy';
import { cowl } from './soldiers';
import { cape, fine, finest, furPatch, ribcage, rivetRing, strands } from './details';
import { barkTex, chainTex, clothTex, furTex, hairTex, leafCardTex, leafTex, leatherTex, metalTex, texturize, woodTex } from './textures';
import { buildWild } from './wilds';
import { buildBoss } from './bosses';
import { lathe, plate, tube } from './forge';
import { sheet, torsoSurf } from './bodywork';
import { leafCards } from './rocks';
import { furRing } from './garments';

export interface MobAnimInput {
  moving: boolean;
  windup: boolean;
  /** Замах для броска молота. */
  throwWind?: boolean;
  /** Молот в полёте — рука пуста. */
  hammerOut?: boolean;
  stun: boolean;
  frozen: boolean;
  burn: boolean;
  slow: boolean;
  spawning: boolean;
  /** Умение дракона (B, L, S, R) или пусто. */
  skill?: string;
  /** Умение босса сейчас ('' — нет). */
  act?: string;
  /** Рыцарь-близнец на колене. */
  down?: boolean;
}

interface Rig {
  /** Точка на поверхности торса: угол от груди, высота 0..1, отступ. */
  skinAt: (a: number, y: number, off?: number) => [number, number, number];
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  handR: THREE.Group;
  handL: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  thigh: number;
  shin: number;
  /** Высота плеч в координатах торса. */
  chestY: number;
}

/**
 * Боевой молот тролля-вождя: окованная рукоять и каменное навершие с железными
 * обручами и шипами. Ось рукояти — +y, хват в начале координат.
 */
export function buildTrollHammer(): THREE.Group {
  const g = new THREE.Group();
  const wood = 0x6a4024;
  const iron = 0x5a6470;
  const stone = 0x8a8478;
  g.add(part(G.cyl(0.055, 0.07, 1.05, 8), wood, { pos: [0, 0.35, 0], outline: 0.02 }));
  for (const y of [0.0, 0.12, 0.24]) g.add(part(G.torus(0.075, 0.018, Math.PI * 2, 4, 10), 0x3a2414, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  g.add(part(G.sphere(0.09, 8, 6), iron, { pos: [0, -0.2, 0], outline: 0.015 }));
  // Навершие: тяжёлый каменный блок поперёк рукояти
  const headY = 0.95;
  g.add(part(G.box(0.62, 0.36, 0.38), stone, { pos: [0, headY, 0], outline: 0.03 }));
  for (const sx of [-1, 1]) {
    g.add(part(G.box(0.08, 0.42, 0.44), iron, { pos: [sx * 0.33, headY, 0], outline: 0.02 }));
    g.add(part(G.box(0.06, 0.44, 0.46), iron, { pos: [sx * 0.12, headY, 0], outline: false }));
    // Ударная грань с шипами
    for (const [dy, dz] of [
      [0.1, 0.1],
      [-0.1, 0.1],
      [0.1, -0.1],
      [-0.1, -0.1],
    ])
      g.add(part(G.cone(0.05, 0.14, 5), 0xcfd8dc, { pos: [sx * 0.42, headY + dy, dz], rot: [0, 0, -sx * Math.PI / 2], outline: 0.01 }));
  }
  g.add(part(G.cone(0.07, 0.22, 6), iron, { pos: [0, headY + 0.28, 0], outline: 0.015 }));
  // Светящаяся руна на камне
  const rune = new THREE.Mesh(G.torus(0.09, 0.02, Math.PI * 2, 4, 6), toon(0xffb030, { emissive: 0xff7a10, emissiveIntensity: 1 }));
  rune.position.set(0, headY, 0.2);
  g.add(rune);
  return g;
}

function eyePair(head: THREE.Group, x: number, y: number, z: number, r: number, iris: number, pupil = 0x1a1210, angry = false) {
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(G.sphere(r, 12, 8), toon(iris));
    e.position.set(s * x, y, z);
    e.scale.set(1, 0.6, 0.5);
    const p = new THREE.Mesh(G.sphere(r * 0.45, 8, 6), toon(pupil, { rough: 0.15 }));
    p.scale.set(0.6, 1, 1);
    p.position.set(s * x, y - r * 0.1, z + r * 0.4);
    head.add(e, p);
    if (angry) {
      const brow = part(G.box(r * 2.2, r * 0.45, r * 0.5), 0x1a1210, { pos: [s * x, y + r * 1.1, z + r * 0.2], rot: [0, 0, s * 0.45], outline: false });
      head.add(brow);
    }
  }
}

/** Голова поменьше — пропорции ближе к реальным. */
function shrinkHead(r: Rig, headR: number, k: number) {
  r.head.scale.setScalar(k);
  r.head.position.y -= headR * 0.85 * (1 - k);
}

/**
 * Узловатый ствол: цилиндр с продольными бороздами коры, наплывами и лёгким скручиванием.
 * prof(t) — радиус по высоте (t = 0 снизу … 1 сверху); y0..y1 — высота.
 */
function gnarled(y0: number, y1: number, prof: (t: number) => number, seed: number, ridges = 9, twist = 0.6, capTop = false): THREE.BufferGeometry {
  const nv = fine() ? 28 : 12;
  const ny = fine() ? 16 : 6;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= ny; i++) {
    const t = i / ny;
    const y = y0 + (y1 - y0) * t;
    const r0 = prof(t);
    for (let j = 0; j <= nv; j++) {
      const a = (j / nv) * Math.PI * 2;
      const tw = a + t * twist;
      // Борозды: острые гребни, широкие впадины; наплывы — медленный шум
      const ridge = Math.pow(Math.abs(Math.sin(tw * ridges * 0.5 + seed)), 0.6) - 0.5;
      const knot = Math.sin(a * 2 + seed * 3.1 + t * 5.3) * Math.sin(t * 7.1 + seed + a) * 0.5;
      const r = r0 * (1 + ridge * 0.16 + knot * 0.08) * (capTop && i === ny ? 0.0 : 1);
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
      uv.push((j / nv) * 2, ((y - y0) / Math.max(0.01, 2 * Math.PI * r0)) * 2);
    }
  }
  for (let i = 0; i < ny; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + nv + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  smoothNormals(g);
  return g;
}

/** Ветка от точки a к b: сужающийся узловатый цилиндр. */
function branchTo(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, col: number, seed: number): THREE.Mesh {
  const len = a.distanceTo(b);
  const m = part(gnarled(0, len, (t) => THREE.MathUtils.lerp(r0, r1, t), seed, 6, 0.4), col, { map: barkTex(), outline: false });
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

function biped(o: { skin: number; torsoCol: number; legCol: number; bodyR: number; bodyH: number; headR: number; legLen: number; armLen: number; armR: number; hipW: number; bones?: boolean; barefoot?: boolean; stout?: number; noTorso?: boolean }): Rig {
  const body = new THREE.Group();
  const fs = o.armR * 13;
  const ankle = 0.1 * fs;
  const thigh = o.legLen * 0.52;
  const shin = o.legLen - thigh;
  const hipY = o.legLen + ankle;
  const r = o.armR;
  const bulge = o.bones ? 0 : 0.14;
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  const kneeL = new THREE.Group();
  const kneeR = new THREE.Group();
  for (const [leg, knee, s] of [
    [legL, kneeL, -1],
    [legR, kneeR, 1],
  ] as const) {
    leg.position.set(s * o.hipW, hipY, 0);
    leg.add(part(limb(r * (o.bones ? 0.8 : 1.55), r * (o.bones ? 0.7 : 1.1), thigh, bulge), o.legCol, {}));
    knee.position.y = -thigh;
    leg.add(knee);
    knee.add(part(limb(r * (o.bones ? 0.7 : 1.1), r * (o.bones ? 0.6 : 0.8), shin, bulge * 1.4), o.legCol, {}));
    if (o.bones) knee.add(part(G.sphere(r * 1.1, 8, 6), o.legCol, {}));
    knee.add(part(footShape(fs, !o.barefoot), o.barefoot ? o.skin : o.legCol === o.skin ? o.skin : 0x3a2a1c, { pos: [0, -shin, 0] }));
    body.add(leg);
  }
  const torso = new THREE.Group();
  torso.position.y = hipY;
  body.add(torso);
  // Торс: анатомическая форма, подогнанная под размеры старой капсулы
  const sy = (o.bodyH + 2 * o.bodyR) / 0.945;
  const sxz = o.bodyR / 0.29;
  const ty = -0.4 * o.bodyR + 0.16 * sy;
  if (!o.noTorso) torso.add(part(torsoShape(1, 1.1, o.stout ?? 0), o.torsoCol, { pos: [0, ty, 0], scale: [sxz, sy, sxz] }));
  const shoulderY = ty + 0.62 * sy;
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  const handL = new THREE.Group();
  const handR = new THREE.Group();
  const elbowL = new THREE.Group();
  const elbowR = new THREE.Group();
  const upper = o.armLen * 0.5;
  const fore = o.armLen * 0.45;
  for (const [arm, elbow, hand, s] of [
    [armL, elbowL, handL, -1],
    [armR, elbowR, handR, 1],
  ] as const) {
    arm.position.set(s * (o.bodyR * 1.02 + r * 0.5), shoulderY, 0);
    arm.add(part(limb(r * (o.bones ? 0.75 : 1.2), r * (o.bones ? 0.65 : 0.95), upper, bulge * 1.2), o.skin, {}));
    elbow.position.y = -upper;
    arm.add(elbow);
    elbow.add(part(limb(r * (o.bones ? 0.65 : 0.95), r * (o.bones ? 0.55 : 0.75), fore, bulge), o.skin, {}));
    if (o.bones) elbow.add(part(G.sphere(r, 8, 6), o.skin, {}));
    elbow.add(part(handShape(fs * 0.85), o.skin, { pos: [0, -fore, 0], rot: [0, s < 0 ? Math.PI : 0, 0] }));
    hand.position.y = -fore - 0.06 * fs;
    elbow.add(hand);
    arm.rotation.z = s * 0.12;
    torso.add(arm);
  }
  // Шея
  torso.add(part(G.cyl(o.bodyR * 0.32, o.bodyR * 0.42, 0.14, 10), o.skin, { pos: [0, ty + 0.78 * sy, 0] }));
  const head = new THREE.Group();
  head.position.y = ty + 0.785 * sy + o.headR * 0.85;
  torso.add(head);
  for (const g of [body, torso, head, armL, armR, legL, legR, kneeL, kneeR, elbowL, elbowR, handL, handR]) g.userData.anim = true;
  // Одежда по телу: точка на поверхности торса (угол a от груди, высота y 0..1) с отступом
  const surf = o.noTorso ? null : torsoSurf(torsoShape(1, 1.1, o.stout ?? 0));
  const skinAt = (a: number, y: number, off = 0.01): [number, number, number] => {
    const d = (surf ? surf(a, y) : 0.28) * sxz + off;
    return [Math.sin(a) * d, ty + y * sy, Math.cos(a) * d];
  };
  return { body, torso, head, armL, armR, legL, legR, handL, handR, kneeL, kneeR, elbowL, elbowR, thigh, shin, chestY: shoulderY, skinAt };
}

/** Ремень через плечо: кольцо по телу от левого плеча к правому бедру (dir = −1 — от правого к левому). */
function sash(r: Rig, key: string, w: number, off: number, dir = 1): THREE.BufferGeometry {
  return sheet(key, 40, 3, (u, v) => {
    const a = (u - 0.5) * Math.PI * 2;
    return r.skinAt(a, 0.4 + 0.24 * dir * Math.sin(a) + (0.5 - v) * w, off + 0.008 * Math.sin(v * Math.PI));
  }, [8, 1], true);
}

/** Обхват тела: расстояние от оси торса до кожи под углом a (0 — грудь) на высоте y в координатах торса. */
type Girth = (a: number, y: number) => number;

/** Обхват по коже, а где брюхо-шар выступает дальше — по нему. */
function girthOf(r: Rig, belly?: { y: number; z: number; r: [number, number, number] }): Girth {
  const y0 = r.skinAt(0, 0, 0)[1];
  const sy = r.skinAt(0, 1, 0)[1] - y0;
  return (a, y) => {
    const p = r.skinAt(a, (y - y0) / sy, 0);
    const skin = Math.hypot(p[0], p[2]);
    if (!belly) return skin;
    const k = 1 - ((y - belly.y) / belly.r[1]) ** 2;
    if (k <= 0) return skin;
    // Луч из оси торса до эллипса сечения брюха
    const [rx, , rz] = belly.r;
    const A = (Math.sin(a) / rx) ** 2 + (Math.cos(a) / rz) ** 2;
    const B = (-2 * Math.cos(a) * belly.z) / (rz * rz);
    const C = (belly.z / rz) ** 2 - k;
    const D = B * B - 4 * A * C;
    return D <= 0 ? skin : Math.max(skin, (-B + Math.sqrt(D)) / (2 * A));
  };
}

/** Пояс по телу: лента высотой h, выпуклая на t; края уходят под кожу — щелей не видно. */
function belt(key: string, g: Girth, y: number, h: number, t: number): THREE.BufferGeometry {
  return sheet(key, 40, 6, (u, v) => {
    const a = (u - 0.5) * Math.PI * 2;
    const d = g(a, y) - 0.03 + (t + 0.03) * Math.min(1, Math.sin(v * Math.PI) * 1.6);
    return [Math.sin(a) * d, y + (0.5 - v) * h, Math.cos(a) * d];
  }, [10, 1], true);
}

/** Юбка от пояса: сверху облегает тело, к подолу расходится до rx × rz, складки глубже книзу. */
function kilt(key: string, g: Girth, y0: number, h: number, rx: number, rz: number, folds: number, amp: number): THREE.BufferGeometry {
  return sheet(key, Math.max(40, folds * 5), 6, (u, v) => {
    const a = (u - 0.5) * Math.PI * 2;
    const wave = Math.sin(a * folds) * 0.7 + Math.sin(a * folds * 2 + 1.3) * 0.3;
    const low = 1 / Math.hypot(Math.sin(a) / rx, Math.cos(a) / rz);
    const d = THREE.MathUtils.lerp(g(a, y0) + 0.012, low, Math.pow(v, 0.7)) + wave * amp * v * v;
    return [Math.sin(a) * d, y0 - v * h - (wave * 0.5 + 0.5) * amp * v * v * v, Math.cos(a) * d];
  }, [6, 1.5], true);
}

/** Боссы волн 4, 9, 14: свои модели и анимации (bosses.ts). */
const BOSSY = new Set<string>(['spider', 'necro', 'dawn', 'dusk']);

const _dv = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _dq2 = new THREE.Quaternion();

export class MobModel {
  readonly kind: MobKind;
  readonly root = new THREE.Group();
  private rig: Rig | null = null;
  private slime: THREE.Group | null = null;
  /** Обитатели логова и дракон — свои модели. */
  private creature: Creature | null = null;
  private inner = new THREE.Group();
  /** Скелет-лучник: тетива и стрела; drawK — насколько натянута тетива (0..1). */
  private bowDraw: BowDraw | null = null;
  private drawK = 0;
  private t = Math.random() * 10;
  private walk = 0;
  private atkT = 99;
  private popT = 0;
  private readonly jolt = new Jolt();
  private readonly flash = new HitFlash(this.inner);
  private weapon: THREE.Object3D | null = null;
  /** Бросок молота: время с начала замаха, с броска и с поимки. */
  private windT = 99;
  private throwT = 99;
  private catchT = 99;
  private wasOut = false;
  private wasWind = false;
  private poseL: LegPose = { thigh: 0, knee: 0, ankle: 0 };
  private poseR: LegPose = { thigh: 0, knee: 0, ankle: 0 };
  private spawnK = 0;
  dying = 0;
  /** Как падает: −1 навзничь, 1 ничком; крен вбок; удар о землю (движок поднимает пыль и сбрасывает). */
  private dieDir = Math.random() < 0.6 ? -1 : 1;
  private dieSide = (Math.random() - 0.5) * 0.6;
  private dieHit = false;
  private dieKind: DieKind | null = null;
  /** Последний удар: направление (в осях моба) и был ли он сильным. */
  private hitX = 0;
  private hitZ = -1;
  private hitHard = false;
  private chunks: Chunk[] | null = null;
  private restPos: [THREE.Object3D, THREE.Vector3, THREE.Quaternion][] | null = null;
  private shadowK = 1;
  /** Текущая поза (сглаживается к цели), удар и его номер. */
  private pose: MobPose | null = null;
  private attack: MobAttack | null = null;
  private attackN = Math.floor(Math.random() * 3);
  private wasWindup = false;
  private wepBase = 0;
  /** Умение босса и сколько оно длится. */
  private act = '';
  private actT = 0;
  /** Топор, меч, молот: повёрнуты кромкой вперёд и доворачиваются в боковом ударе (`MobPose.ro`). */
  private edged: THREE.Group | null = null;
  private mvS = 0;
  private prevX = NaN;
  private prevZ = 0;
  private v = 0;
  private back = 1;
  private readonly seed = Math.random() * 20;
  impact = 0;
  private shadow!: THREE.Object3D;
  private stars = new THREE.Group();
  private ice: THREE.Mesh;
  readonly height: number;
  readonly scale: number;

  constructor(kind: MobKind) {
    this.kind = kind;
    this.root.add(this.jolt.group);
    this.jolt.group.add(this.inner);
    let shadow = 1.2;
    let height = 1.4;
    let scale = 1;
    const cr = buildCreature(kind) ?? buildWild(kind) ?? buildBoss(kind);
    if (cr) {
      this.creature = cr;
      this.inner.add(cr.group);
      const dims: Record<string, [number, number]> = { ember: [1.4, 1.0], drake: [1.8, 1.4], spitter: [1.8, 1.4], dragon: [4.8, 6.5], direwolf: [1.4, 1.5], boar: [1.3, 1.8], spider: [2.9, 5.2], spiderling: [0.75, 1.5], egg: [1.2, 2.4], necro: [3.9, 3.0], dawn: [3.7, 2.9], dusk: [3.7, 2.9] };
      [height, shadow] = dims[kind] ?? [1.5, 1.2];
    }
    switch (kind) {
      case 'slime': {
        const hue = [0x5a8a3a, 0x3a7290, 0x7a4a6a][Math.floor(Math.random() * 3)];
        const g = new THREE.Group();
        // Студенистая масса: блестящая, полупрозрачная, с ядром и обломками внутри
        const blob = new THREE.Mesh(G.sphere(0.55, 24, 16), toon(hue, { transparent: true, opacity: 0.78, rough: 0.12 }));
        blob.scale.set(1, 0.8, 1);
        blob.position.y = 0.44;
        const core = new THREE.Mesh(G.sphere(0.25, 12, 8), toon(new THREE.Color(hue).multiplyScalar(0.45).getHex(), { rough: 0.4 }));
        core.position.y = 0.36;
        g.add(blob, core);
        for (let i = 0; i < 4; i++) {
          const a = i * 1.7;
          const bit = new THREE.Mesh(i % 2 ? G.box(0.1, 0.04, 0.04) : G.ico(0.05, 0), toon(i % 2 ? 0xcfc4a8 : 0x5a5248));
          bit.position.set(Math.cos(a) * 0.28, 0.3 + (i % 3) * 0.12, Math.sin(a) * 0.28);
          bit.rotation.set(a, a * 0.7, 0);
          g.add(bit);
        }
        // Злые глаза внутри студня, пузырьки, натёки у основания
        for (const sd of [-1, 1]) {
          // Глаза на поверхности студня (внутри полупрозрачного тела они читались как пятна)
          g.add(part(G.sphere(0.08, 10, 8), 0xf4f0e0, { pos: [sd * 0.15, 0.6, 0.47], scale: [1, 1.1, 0.6], rough: 0.2, outline: false }));
          g.add(part(G.sphere(0.038, 8, 6), 0x1a1210, { pos: [sd * 0.14, 0.59, 0.52], rough: 0.1, outline: false }));
          g.add(part(G.box(0.11, 0.024, 0.03), new THREE.Color(hue).multiplyScalar(0.4).getHex(), { pos: [sd * 0.15, 0.7, 0.5], rot: [0, 0, sd * 0.45], outline: false }));
        }
        if (fine()) {
          for (let i = 0; i < 6; i++) {
            const a = i * 2.1;
            g.add(part(G.sphere(0.03 + (i % 3) * 0.015, 6, 5), new THREE.Color(hue).lerp(new THREE.Color(0xffffff), 0.45).getHex(), { pos: [Math.cos(a) * 0.3, 0.3 + (i % 3) * 0.13, Math.sin(a) * 0.3], rough: 0.1, outline: false }));
          }
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2 + 0.3;
            g.add(part(G.sphere(0.09, 8, 6), hue, { pos: [Math.cos(a) * 0.5, 0.05, Math.sin(a) * 0.5], scale: [1, 0.45, 1], rough: 0.15, outline: false }));
          }
        }
        g.userData.anim = true;
        this.slime = g;
        this.inner.add(g);
        shadow = 1.3;
        height = 1.0;
        break;
      }
      case 'goblin': {
        const skin = 0x7a8f4a;
        const r = biped({ skin, torsoCol: 0x6a4a30, legCol: skin, bodyR: 0.19, bodyH: 0.24, headR: 0.3, legLen: 0.5, armLen: 0.52, armR: 0.055, hipW: 0.09, barefoot: true });
        // Рваные штаны до колен
        for (const leg of [r.legL, r.legR]) leg.add(part(limb(0.09, 0.075, 0.24, 0.05), 0x4d3a27, {}));
        shrinkHead(r, 0.3, 0.72);
        const head = part(headShape('human'), skin, { rough: 0.6 });
        head.scale.set(0.8, 0.72, 0.75);
        r.head.add(head);
        for (const s of [-1, 1]) {
          const ear = part(G.cone(0.1, 0.45, 8), skin, { pos: [s * 0.4, 0.05, -0.02], rot: [0, 0, -s * 1.25], outline: 0.02 });
          ear.scale.z = 0.5;
          r.head.add(ear);
          // Розоватая раковина уха
          r.head.add(part(G.cone(0.062, 0.34, 8), 0xa8785a, { pos: [s * 0.385, 0.045, 0.012], rot: [0, 0, -s * 1.25], scale: [1, 1, 0.5], outline: false }));
        }
        // Нос крючком: корень уходит в лицо, кончик свисает — одной деталью, чтобы ничего не висело в воздухе
        r.head.add(part(tube('gobNose', [[0, 0.05, 0.2], [0, 0.03, 0.31], [0, -0.03, 0.41], [0, -0.11, 0.43], [0, -0.15, 0.4]], 0.058, 0.026, 8, 14), 0x84903f, { rough: 0.6, outline: 0.012 }));
        eyePair(r.head, 0.12, 0.08, 0.24, 0.07, 0xffe14a, 0xc0201a, true);
        const mouth = part(G.box(0.18, 0.03, 0.03), 0x2a1810, { pos: [0, -0.15, 0.27], outline: false });
        r.head.add(mouth);
        for (const s of [-1, 1]) r.head.add(part(G.cone(0.025, 0.07, 4), 0xffffff, { pos: [s * 0.06, -0.12, 0.28], outline: false }));
        if (fine()) {
          // Набедренная тряпка спереди и сзади, верёвочный пояс, серьга, бородавка, клочья волос
          for (const [z, ry] of [[0.16, Math.PI], [-0.16, 0]] as const) r.torso.add(part(cape(0.2, 0.26, { wrap: -0.03, folds: 2, amp: 0.012, flare: 0.3, lift: -0.03 }), 0x5a4430, { pos: [0, 0.02, z], rot: [0, ry, 0], outline: 0.01 }));
          r.torso.add(part(belt('gobBelt', girthOf(r), 0.03, 0.045, 0.014), 0x8a7048, { outline: false }));
          r.torso.add(part(G.box(0.09, 0.08, 0.05), 0x6a4428, { pos: [0.15, -0.02, 0.1], rot: [0, 0.6, 0], outline: 0.008 }));
          r.head.add(part(G.torus(0.035, 0.008, Math.PI * 2, 4, 10), 0xc8a24a, { pos: [-0.5, 0.012, -0.02], rot: [0, 0.3, 0], outline: false }));
          r.head.add(part(G.sphere(0.02, 6, 5), 0x5a7a30, { pos: [0.035, 0.03, 0.375], outline: false }));
          r.head.add(part(strands('gobHair', 7, 0.16, 0.025, 0.14, { fan: 0.5, depth: 0.2, curl: -0.4 }), 0x2a2214, { pos: [0, 0.2, -0.06], rot: [-1.2, 0, 0], outline: false }));
          for (const el of [r.elbowL, r.elbowR]) el.add(part(G.torus(0.05, 0.012, Math.PI * 2, 4, 10), 0xc9b48a, { pos: [0, -0.12, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
          // Распахнутая кожаная жилетка: сшита по телу, края с кантом, заклёпки и заплата
          const gap = (y: number) => 0.3 + Math.max(0, y - 0.42) * 1.5 + Math.max(0, 0.3 - y) * 0.9;
          const top = (a: number) => 0.63 - 0.05 * Math.cos(a);
          const vest = (u: number, v: number, off = 0.022): [number, number, number] => {
            const y0 = 0.63 - v * 0.47;
            const g0 = gap(y0);
            const a = g0 + u * (Math.PI * 2 - g0 * 2);
            return r.skinAt(a, top(a) - v * (top(a) - 0.15 - 0.012 * Math.sin(a * 9)), off);
          };
          r.torso.add(part(sheet('gobVest', 34, 9, (u, v) => vest(1 - u, v), [4, 2]), 0x5a3a20, { outline: 0.008, map: leatherTex(), side: THREE.DoubleSide }));
          for (const u of [0, 1]) {
            r.torso.add(part(tube(`gobVestE${u}`, Array.from({ length: 8 }, (_, k) => vest(u, k / 7, 0.024)), 0.009, 0.009, 5, 16), 0x3a2414, { outline: false }));
            for (let k = 0; k < 4; k++) r.torso.add(part(G.sphere(0.011, 6, 5), 0xb8c2cc, { pos: vest(u ? 0.975 : 0.025, 0.2 + k * 0.2, 0.026), outline: false }));
          }
          r.torso.add(part(tube('gobVestH', Array.from({ length: 26 }, (_, k) => vest(k / 25, 1, 0.024)), 0.009, 0.009, 5, 50), 0x3a2414, { outline: false }));
          r.torso.add(part(G.box(0.07, 0.06, 0.012), 0x8a6a3a, { pos: vest(0.12, 0.72, 0.026), rot: [0, 0.75, 0.2], outline: false }));
          // Кинжал в ножнах на поясе
          r.torso.add(part(G.box(0.035, 0.16, 0.025), 0x3a2414, { pos: [-0.17, -0.04, 0.12], rot: [0, 0.4, 0.25], outline: false }));
          r.torso.add(part(G.cyl(0.012, 0.012, 0.07, 5), 0x6a4428, { pos: [-0.19, 0.07, 0.12], rot: [0, 0, 0.25], outline: false }));
          // Обмотки на голенях
          // Плотные тряпичные обмотки на голенях
          for (const kn of [r.kneeL, r.kneeR]) for (let k = 0; k < 4; k++) kn.add(part(G.torus(0.058 - k * 0.003, 0.02, Math.PI * 2, 5, 12), 0x8a7a5a, { pos: [0, -0.07 - k * 0.04, 0], rot: [Math.PI / 2, 0, (k % 2 ? 0.25 : -0.25)], outline: false, map: clothTex() }));
          // Бородавки, кривые зубы
          for (const [x, y] of [[0.17, 0.08], [-0.2, -0.05]]) r.head.add(part(G.sphere(0.018, 5, 4), 0x5a7a30, { pos: [x, y, 0.225], outline: false }));
          for (let k = 0; k < 4; k++) r.head.add(part(G.cone(0.014, 0.04, 4), 0xf0e8c8, { pos: [(k - 1.5) * 0.035, -0.16, 0.28], rot: [Math.PI + (k % 2 ? 0.2 : -0.2), 0, 0], outline: false }));
        }
        // Дубина
        const club = new THREE.Group();
        club.add(part(G.cyl(0.03, 0.04, 0.4, 6), 0x7a4a26, { pos: [0, 0.15, 0], outline: 0.015 }));
        club.add(part(G.cyl(0.1, 0.06, 0.32, 8), 0x8a5a2b, { pos: [0, 0.48, 0], outline: 0.02 }));
        for (let i = 0; i < 3; i++) club.add(part(G.cone(0.03, 0.08, 4), 0xcfd8dc, { pos: [Math.cos(i * 2) * 0.1, 0.5 + i * 0.07, Math.sin(i * 2) * 0.1], rot: [0, 0, -Math.cos(i * 2) * 1.5], outline: false }));
        club.rotation.x = Math.PI / 2 - 0.4;
        this.wepBase = club.rotation.x;
        r.handR.add(club);
        this.rig = r;
        this.inner.add(r.body);
        height = 1.5;
        break;
      }
      case 'skeleton': {
        // Скелет-лучник: голые кости (позвоночник, грудная клетка, таз), ржавый шлем с полями,
        // истлевшие лоскуты, колчан за спиной и ремень через грудь
        const bone = 0xd8ceb4;
        const boneDk = 0xb4a888;
        const rag = 0x3a3228;
        const rust = 0x6a5a4c;
        const strap = 0x4a3020;
        const r = biped({ skin: bone, torsoCol: bone, legCol: bone, bodyR: 0.16, bodyH: 0.32, headR: 0.28, legLen: 0.64, armLen: 0.58, armR: 0.045, hipW: 0.1, bones: true, noTorso: true });
        shrinkHead(r, 0.28, 0.7);
        const T = r.torso;
        const cy = r.chestY;
        // Грудная клетка с грудиной и грудными позвонками
        T.add(part(ribcage(0.15, 0.27, fine() ? 6 : 4), bone, { pos: [0, cy - 0.15, 0.01], outline: false }));
        // Поясничные позвонки и диски
        for (let i = 0; i < 4; i++) {
          T.add(part(G.cyl(0.026, 0.028, 0.045, 7), bone, { pos: [0, 0.03 + i * 0.055, -0.07], outline: false }));
          if (fine()) T.add(part(G.cone(0.016, 0.05, 4), boneDk, { pos: [0, 0.035 + i * 0.055, -0.1], rot: [-1.9, 0, 0], outline: false }));
        }
        // Таз: подвздошные крылья и лобковая дуга
        for (const sd of [-1, 1]) T.add(part(G.sphere(0.085, 10, 8), bone, { pos: [sd * 0.08, 0.02, -0.02], rot: [0, 0, sd * 0.5], scale: [1, 0.75, 0.38], outline: false }));
        T.add(part(G.torus(0.08, 0.022, Math.PI, 5, 12), bone, { pos: [0, -0.02, 0.03], rot: [Math.PI / 2 + 0.3, 0, Math.PI], outline: false }));
        // Ключицы, лопатки, плечевые суставы
        for (const sd of [-1, 1]) {
          T.add(part(G.cyl(0.014, 0.017, 0.19, 5), bone, { pos: [sd * 0.095, cy + 0.01, 0.07], rot: [0.25, 0, sd * 1.4], outline: false }));
          T.add(part(G.sphere(0.075, 8, 6), boneDk, { pos: [sd * 0.09, cy - 0.06, -0.1], scale: [0.9, 1.1, 0.25], rot: [0, sd * 0.4, 0], outline: false }));
          T.add(part(G.sphere(0.036, 8, 6), bone, { pos: [sd * 0.18, cy, 0], outline: false }));
        }
        // Шейные позвонки
        for (let i = 0; i < 3; i++) T.add(part(G.cyl(0.022, 0.024, 0.03, 6), bone, { pos: [0, cy + 0.07 + i * 0.04, -0.01], outline: false }));
        // Ремень колчана через грудь с пряжкой и истлевшая набедренная повязка
        {
          // Ремень — замкнутая лента: от бедра через грудь, поверх плеча и по спине к колчану
          const way = new THREE.CatmullRomCurve3(
            [[-0.135, -0.33, 0.06], [-0.05, -0.215, 0.15], [0.05, -0.09, 0.16], [0.115, 0.01, 0.1], [0.125, 0.05, 0.0], [0.1, 0.0, -0.11], [0.03, -0.13, -0.14], [-0.08, -0.27, -0.1], [-0.15, -0.35, -0.02]].map(([x, y, z]) => new THREE.Vector3(x, cy + y, z)),
            true,
          );
          const mid = new THREE.Vector3(0, cy - 0.15, 0);
          T.add(part(sheet('skelStrap', 48, 1, (u, v) => {
            const p = way.getPointAt(u);
            const out = p.clone().sub(mid).normalize();
            const w = way.getTangentAt(u).cross(out).normalize().multiplyScalar((v - 0.5) * 0.045);
            return p.add(w).toArray() as [number, number, number];
          }, [8, 1], true), strap, { outline: false, map: leatherTex(), side: THREE.DoubleSide }));
        }
        T.add(part(G.box(0.05, 0.045, 0.02), 0x9a8a5a, { pos: [-0.045, cy - 0.21, 0.155], rot: [0.1, -0.2, -0.68], outline: false, metal: 0.8, rough: 0.4 }));
        T.add(part(G.torus(0.105, 0.016, Math.PI * 2, 6, 24), strap, { pos: [0, 0.07, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.8, 1], outline: false }));
        for (const [z, ry] of [[0.08, Math.PI], [-0.08, 0]] as const) T.add(part(cape(0.17, 0.24, { wrap: -0.02, folds: 2, amp: 0.015, flare: 0.35, lift: -0.02 }), rag, { pos: [0, 0.08, z], rot: [0, ry, 0], outline: false, map: clothTex() }));
        if (fine()) {
          // Клочья истлевшего плаща на одном плече
          T.add(part(cape(0.26, 0.42, { wrap: 0.05, folds: 3, amp: 0.025, flare: 0.4, lift: 0.06 }), rag, { pos: [-0.04, cy + 0.04, -0.13], rot: [0.06, 0, 0.12], outline: false, map: clothTex() }));
        }
        // Колчан за спиной: кожа, обручи, стрелы с красным оперением
        const quiver = new THREE.Group();
        quiver.add(part(G.cyl(0.065, 0.055, 0.42, 10), strap, { outline: false, map: leatherTex() }));
        for (const y of [-0.17, 0.17]) quiver.add(part(G.torus(0.066, 0.01, Math.PI * 2, 4, 12), 0x8a7a5a, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.7 }));
        const na = fine() ? 5 : 3;
        for (let i = 0; i < na; i++) {
          const a = (i / na) * Math.PI * 2;
          const ar = new THREE.Group();
          ar.add(part(G.cyl(0.006, 0.006, 0.2, 4), 0xb89a6a, { outline: false }));
          ar.add(part(G.box(0.004, 0.07, 0.03), i % 2 ? 0xc03a2a : 0xe8dcc0, { pos: [0, 0.07, 0], outline: false }));
          ar.position.set(Math.cos(a) * 0.03, 0.27, Math.sin(a) * 0.03);
          ar.rotation.set(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12);
          quiver.add(ar);
        }
        quiver.position.set(0.06, cy - 0.12, -0.17);
        quiver.rotation.set(-0.2, 0, -0.38);
        T.add(quiver);
        // Череп: глазницы с огоньками, носовая впадина, скулы, челюсть с зубами
        const skull = part(headShape('skull'), bone, { scale: 0.7 });
        r.head.add(skull);
        r.head.add(part(G.box(0.24, 0.07, 0.19), bone, { pos: [0, -0.21, 0.07], outline: false }));
        r.head.add(part(G.cone(0.035, 0.07, 3), 0x1a1210, { pos: [0, -0.06, 0.27], rot: [0.3, 0, Math.PI], outline: false }));
        for (const sd of [-1, 1]) {
          r.head.add(part(G.sphere(0.05, 8, 6), bone, { pos: [sd * 0.15, -0.07, 0.17], scale: [1, 0.7, 0.8], outline: false }));
          const sock = new THREE.Mesh(G.sphere(0.075, 10, 8), toon(0x1a1210));
          sock.position.set(sd * 0.1, 0.0, 0.23);
          sock.scale.set(1, 1.1, 0.5);
          const glowEye = new THREE.Mesh(G.sphere(0.03, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff4a3a }));
          glowEye.position.set(sd * 0.1, 0.0, 0.26);
          r.head.add(sock, glowEye);
        }
        const nt = fine() ? 7 : 4;
        for (let i = 0; i < nt; i++) {
          const x = (i / (nt - 1) - 0.5) * 0.2;
          r.head.add(part(G.box(0.024, 0.035, 0.02), 0xf0e8d0, { pos: [x, -0.15, 0.22 - Math.abs(x) * 0.5], outline: false }));
          r.head.add(part(G.box(0.022, 0.03, 0.02), 0xe8e0c8, { pos: [x * 0.9, -0.185, 0.2 - Math.abs(x) * 0.5], outline: false }));
        }
        // Ржавый железный шлем-шапель: купол, широкие опущенные поля, обод с заклёпками
        const M = { metal: 0.6, rough: 0.55, map: metalTex() };
        r.head.add(part(lathe('skelhelm', [[0.33, 0], [0.33, 0.06], [0.3, 0.16], [0.22, 0.26], [0.1, 0.31], [0, 0.32]], 18), rust, { pos: [0, 0.07, -0.01], outline: false, ...M }));
        r.head.add(part(lathe('skelbrim', [[0.31, 0.02], [0.44, -0.04], [0.47, -0.07], [0.31, 0.0]], 20), rust, { pos: [0, 0.07, -0.01], outline: false, side: THREE.DoubleSide, ...M }));
        r.head.add(part(G.torus(0.33, 0.018, Math.PI * 2, 4, 22), 0x4a4038, { pos: [0, 0.1, -0.01], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.7, rough: 0.5 }));
        if (fine()) {
          r.head.add(part(rivetRing(0.335, 10, 0.016), 0x8a7a68, { pos: [0, 0.1, -0.01], outline: false }));
          r.head.add(part(G.cyl(0.012, 0.02, 0.06, 5), rust, { pos: [0, 0.4, -0.01], outline: false, ...M }));
        }
        // Лук — тот же, что у героя-лучника: держится за рукоять посередине, стоит вертикально,
        // тетива натягивается к правой руке (poseBowDraw)
        const bow = buildWeapon('bow', 'common', { parts: [], glow: [], spin: [] });
        bow.rotation.set(Math.PI / 2, 0, 0);
        bow.scale.setScalar(1.05);
        r.handL.add(bow);
        this.bowDraw = makeBowDraw(bow);
        this.rig = r;
        this.inner.add(r.body);
        height = 1.8;
        break;
      }
      case 'orc': {
        // Орк-громила: широкоплечий воин без пуза — ремни крест-накрест, тяжёлый стальной наплечник,
        // кольчужная юбка, клыки, пучок волос на макушке, боевая раскраска, большой топор-тесак
        const skin = 0x5f7438;
        const skinLt = 0x6e8646;
        const leather = 0x4a3020;
        const steel = 0x7d8894;
        const M = { metal: 0.75, rough: 0.38, map: metalTex() };
        const L = { map: leatherTex() };
        const r = biped({ skin, torsoCol: skin, legCol: 0x3a2e24, bodyR: 0.32, bodyH: 0.44, headR: 0.3, legLen: 0.6, armLen: 0.72, armR: 0.115, hipW: 0.15, stout: 0.1 });
        const T = r.torso;
        const cy = r.chestY;
        // Грудные мышцы и пресс
        // Грудные мышцы — того же цвета, слегка выступают из торса
        for (const sd of [-1, 1]) T.add(part(G.sphere(0.17, 12, 8), skin, { pos: [sd * 0.11, cy - 0.18, 0.15], scale: [1, 0.62, 0.42], outline: false }));
        void skinLt;
        // Ремни крест-накрест с кольцом и заклёпками
        for (const d of [-1, 1]) {
          T.add(part(sash(r, `orcSash${d}`, 0.062, d > 0 ? 0.02 : 0.013, d), leather, { outline: false, side: THREE.DoubleSide, ...L }));
          if (fine()) for (const a of [-1.0, -0.62, -0.3, 0.3, 0.62, 1.0]) T.add(part(G.sphere(0.013, 5, 4), 0xb8c2cc, { pos: r.skinAt(a, 0.4 + 0.24 * d * Math.sin(a), 0.03), outline: false, metal: 0.9 }));
        }
        T.add(part(G.torus(0.045, 0.014, Math.PI * 2, 5, 12), steel, { pos: r.skinAt(0, 0.4, 0.034), outline: false, ...M }));
        // Левое плечо: три стальные пластины внахлёст с шипами; правое — кожаная подушка с мехом
        for (let i = 0; i < 3; i++) {
          T.add(part(G.halfSphere(0.21 - i * 0.025), steel, { pos: [-0.4 - i * 0.03, cy + 0.02 - i * 0.075, 0], rot: [0, 0, 0.45 + i * 0.12], scale: [1.15, 0.7, 1.05], outline: false, ...M }));
          if (fine()) T.add(part(rivetRing(0.205 - i * 0.025, 7, 0.013, Math.PI * 1.1, -Math.PI / 2), 0xc7ced6, { pos: [-0.4 - i * 0.03, cy + 0.02 - i * 0.075, 0], rot: [0, 0, 0.45 + i * 0.12], scale: [1.15, 1, 1.05], outline: false }));
        }
        for (const z of [-0.08, 0, 0.08]) T.add(part(G.cone(0.035, 0.17, 6), 0xd8dee4, { pos: [-0.48, cy + 0.17, z], rot: [0, 0, 0.5], outline: false, metal: 0.9, rough: 0.3 }));
        // Правое плечо: рогатый череп зверя на кожаной подушке, притянут ремнём
        T.add(part(G.halfSphere(0.18), leather, { pos: [0.41, cy - 0.03, 0], rot: [0, 0, -0.45], scale: [1.1, 0.55, 1], outline: false, ...L }));
        {
          const bone = 0xe8dcc0;
          const dk = 0x1a1210;
          const sk = new THREE.Group();
          // Свод черепа, скулы, вытянутая морда с носовым провалом
          sk.add(part(G.sphere(0.15, 14, 10), bone, { scale: [1, 0.9, 1.05], rough: 0.7, outline: false }));
          sk.add(part(G.box(0.16, 0.1, 0.16), bone, { pos: [0, -0.07, 0.12], rot: [0.25, 0, 0], rough: 0.7, outline: false }));
          for (const sd of [-1, 1]) {
            sk.add(part(G.sphere(0.05, 8, 6), bone, { pos: [sd * 0.1, -0.05, 0.08], scale: [0.8, 0.7, 1.2], rough: 0.7, outline: false }));
            sk.add(part(G.sphere(0.047, 8, 6), dk, { pos: [sd * 0.062, 0.015, 0.125], scale: [1, 1.15, 0.5], outline: false }));
            // Рога загнуты вверх и в стороны
            sk.add(part(G.cone(0.04, 0.2, 6), 0xcfc2a0, { pos: [sd * 0.16, 0.08, -0.02], rot: [0, 0, -sd * 1.1], rough: 0.6, outline: false }));
            sk.add(part(G.cone(0.028, 0.16, 6), 0xb8aa88, { pos: [sd * 0.27, 0.19, -0.02], rot: [0, 0, -sd * 0.35], rough: 0.6, outline: false }));
          }
          sk.add(part(G.cone(0.03, 0.06, 3), dk, { pos: [0, -0.06, 0.2], rot: [Math.PI - 0.25, 0, 0], scale: [1, 1, 0.5], outline: false }));
          for (let i = 0; i < 5; i++) sk.add(part(G.cone(0.014, 0.05, 4), 0xf4ecd8, { pos: [(i - 2) * 0.03, -0.14, 0.165 - Math.abs(i - 2) * 0.012], rot: [Math.PI, 0, 0], outline: false }));
          // Трещина на лбу
          sk.add(part(G.box(0.012, 0.09, 0.01), dk, { pos: [0.03, 0.09, 0.13], rot: [-0.5, 0, 0.3], outline: false }));
          sk.position.set(0.47, cy + 0.1, 0.03);
          sk.rotation.set(-0.1, 0.55, -0.35);
          sk.scale.setScalar(1.05);
          T.add(sk);
        }
        T.add(part(G.torus(0.17, 0.02, Math.PI * 2, 4, 16), leather, { pos: [0.39, cy - 0.05, 0], rot: [0, 0, -0.9], outline: false, ...L }));
        // Пояс с пряжкой-черепом, кольчужная юбка, набедренная повязка спереди и сзади
        const hips = girthOf(r);
        T.add(part(belt('orcBelt', hips, 0.12, 0.1, 0.035), leather, { outline: false, ...L }));
        if (fine()) for (let i = 0; i < 14; i++) {
          const a = ((i + 0.5) / 14) * Math.PI * 2;
          const d = hips(a, 0.12) + 0.036;
          T.add(part(G.sphere(0.014, 5, 4), 0xb8c2cc, { pos: [Math.sin(a) * d, 0.12, Math.cos(a) * d], outline: false, metal: 0.9 }));
        }
        T.add(part(G.sphere(0.07, 10, 8), 0xe8e0cc, { pos: [0, 0.12, 0.27], scale: [1, 1.1, 0.7], outline: false }));
        for (const sd of [-1, 1]) T.add(part(G.sphere(0.018, 5, 4), 0x1a1210, { pos: [sd * 0.025, 0.135, 0.315], outline: false }));
        T.add(part(kilt('orcKilt', hips, 0.1, 0.28, 0.41, 0.34, 10, 0.02), 0x8a929a, { outline: false, map: chainTex(), metal: 0.8, rough: 0.45, side: THREE.DoubleSide }));
        for (const [z, ry] of [[0.2, Math.PI], [-0.18, 0]] as const) T.add(part(cape(0.24, 0.42, { wrap: -0.02, folds: 2, amp: 0.014, flare: 0.25, lift: 0.15 }), 0x5a2018, { pos: [0, 0.1, z], rot: [0, ry, 0], outline: false, map: clothTex() }));
        // Наручи с шипами и наколенники
        for (const el of [r.elbowL, r.elbowR]) {
          el.add(part(G.cyl(0.115, 0.1, 0.22, 10), leather, { pos: [0, -0.2, 0], outline: false, ...L }));
          for (const y of [-0.12, -0.28]) el.add(part(G.torus(0.113, 0.012, Math.PI * 2, 4, 12), steel, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.85 }));
          if (fine()) for (const y of [-0.16, -0.24]) el.add(part(G.cone(0.025, 0.09, 5), 0xd8dee4, { pos: [0, y, -0.12], rot: [-Math.PI / 2, 0, 0], outline: false, metal: 0.9 }));
        }
        for (const kn of [r.kneeL, r.kneeR]) kn.add(part(G.halfSphere(0.085), steel, { pos: [0, -0.02, 0.07], rot: [Math.PI / 2 - 0.2, 0, 0], scale: [1, 1, 0.7], outline: false, ...M }));
        // Голова: тяжёлая челюсть с нижними клыками, надбровье, острые уши с серьгами, кольцо в носу
        const head = part(headShape('brute'), skin, { rough: 0.65 });
        head.scale.set(0.82, 0.72, 0.78);
        r.head.add(head);
        r.head.position.z = 0.08;
        shrinkHead(r, 0.3, 0.8);
        r.head.add(part(G.box(0.38, 0.15, 0.24), skin, { pos: [0, -0.17, 0.12], outline: false }));
        for (const sd of [-1, 1]) r.head.add(part(G.cone(0.05, 0.22, 7), 0xfff2d8, { pos: [sd * 0.13, -0.08, 0.27], rot: [-0.25, 0, -sd * 0.22], outline: false }));
        // Тяжёлое надбровье — валик над глазами
        r.head.add(part(G.sphere(0.17, 12, 8), 0x56692f, { pos: [0, 0.11, 0.24], scale: [1.05, 0.28, 0.4], outline: false }));
        eyePair(r.head, 0.11, 0.07, 0.25, 0.055, 0xff6a2a, 0x1a1210, true);
        r.head.add(part(G.sphere(0.075, 8, 6), 0x52662e, { pos: [0, -0.01, 0.31], scale: [1.35, 0.85, 0.9], outline: false }));
        r.head.add(part(G.torus(0.03, 0.008, Math.PI * 2, 4, 10), 0xd8a441, { pos: [0, -0.06, 0.34], outline: false, metal: 0.9 }));
        for (const sd of [-1, 1]) {
          r.head.add(part(G.cone(0.07, 0.26, 6), skin, { pos: [sd * 0.33, 0.04, -0.04], rot: [0.2, 0, -sd * 1.25], scale: [1, 1, 0.45], outline: false }));
          if (fine()) for (const k of [0, 1]) r.head.add(part(G.torus(0.025, 0.006, Math.PI * 2, 4, 10), 0xd8a441, { pos: [sd * (0.38 + k * 0.05), 0.02 + k * 0.01, -0.04], rot: [0, Math.PI / 2, 0], outline: false, metal: 0.9 }));
        }
        // Боевая раскраска, шрам, пучок волос на бритой голове
        for (const sd of [-1, 1]) for (let k = 0; k < 2; k++) r.head.add(part(G.box(0.1, 0.018, 0.02), 0x9a1a12, { pos: [sd * 0.17, -0.02 - k * 0.04, 0.27 - k * 0.01], rot: [0, sd * 0.5, sd * 0.25], outline: false }));
        if (fine()) r.head.add(part(G.box(0.012, 0.16, 0.012), 0x9a6a5a, { pos: [0.09, 0.02, 0.31], rot: [0.2, 0, 0.35], outline: false }));
        r.head.add(part(G.sphere(0.075, 10, 8), 0x1a1612, { pos: [0, 0.3, -0.08], scale: [1, 0.8, 1], outline: false }));
        r.head.add(part(G.torus(0.04, 0.014, Math.PI * 2, 4, 10), 0xd8a441, { pos: [0, 0.34, -0.12], rot: [0.6, 0, 0], outline: false, metal: 0.9 }));
        if (fine()) r.head.add(part(strands('orcTail', 9, 0.42, 0.05, 0.08, { fan: 0.08, depth: 0.2, curl: -0.4, jitter: 0.1 }), 0x1a1612, { pos: [0, 0.32, -0.16], rot: [-0.9, 0, 0], outline: false }));
        // Большой топор-тесак: рукоять с обмоткой, широкое лезвие с выщербинами, шип на обухе
        const axe = new THREE.Group();
        axe.add(part(G.cyl(0.035, 0.045, 1.15, 8), 0x5a3a20, { pos: [0, 0.38, 0], outline: false, map: woodTex() }));
        for (const y of [-0.05, 0.05, 0.15]) axe.add(part(G.torus(0.046, 0.012, Math.PI * 2, 4, 10), leather, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
        axe.add(part(plate('orcaxe', [[0.03, 0.62], [0.18, 0.6], [0.36, 0.52], [0.46, 0.66], [0.47, 0.84], [0.42, 1.0], [0.3, 1.06], [0.16, 0.98], [0.03, 0.94]], 0.035, 0.012), 0xb8c2cc, { outline: false, metal: 0.9, rough: 0.3, map: metalTex() }));
        axe.add(part(G.box(0.08, 0.36, 0.06), 0x4a4a52, { pos: [0, 0.78, 0], outline: false, metal: 0.8 }));
        axe.add(part(G.cone(0.04, 0.2, 6), 0xb8c2cc, { pos: [-0.14, 0.8, 0], rot: [0, 0, Math.PI / 2], outline: false, metal: 0.9 }));
        axe.add(part(G.sphere(0.05, 8, 6), 0x4a4a52, { pos: [0, -0.2, 0], outline: false, metal: 0.8 }));
        axe.rotation.set(Math.PI / 2 - 0.4, EDGE_TURN, 0);
        axe.userData.anim = true;
        this.edged = axe;
        this.wepBase = axe.rotation.x;
        r.handR.add(axe);
        scale = 1.3;
        r.body.scale.setScalar(scale);
        this.rig = r;
        this.inner.add(r.body);
        shadow = 2.0;
        height = 2.6;
        break;
      }
      case 'bandit': {
        // Разбойник: капюшон и платок на лице, кожаная куртка, плащ, кинжал за поясом, короткий меч
        const skin = 0xd8a47a;
        const cloth = 0x4a5a3a;
        const r = biped({ skin, torsoCol: 0x5a3a24, legCol: 0x3a3028, bodyR: 0.24, bodyH: 0.34, headR: 0.28, legLen: 0.62, armLen: 0.62, armR: 0.07, hipW: 0.11 });
        const cy = r.chestY;
        shrinkHead(r, 0.28, 0.74);
        r.head.add(part(headShape('human'), skin, { rough: 0.6, scale: [0.72, 0.74, 0.72] }));
        eyePair(r.head, 0.1, 0.06, 0.25, 0.05, 0xf4f0e0, 0x2a1a10, true);
        // Капюшон и платок
        // Капюшон открыт спереди (сплошная сфера прятала всё лицо)
        r.head.add(part(cowl('bandit', [[0.25, -0.32], [0.3, -0.18], [0.325, 0.0], [0.33, 0.13], [0.32, 0.17]], Math.PI * 0.29, 9, 0.74), cloth, { map: clothTex(), outline: false }));
        r.head.add(part(lathe('banditHoodTop', [[0.33, 0.12], [0.325, 0.19], [0.27, 0.32], [0.13, 0.4], [0, 0.42]], 18), cloth, { map: clothTex(), outline: false }));
        r.head.add(part(G.cone(0.18, 0.34, 10), cloth, { pos: [0, 0.2, -0.33], rot: [-1.9, 0, 0], map: clothTex(), outline: false }));
        r.head.add(part(G.sphere(0.27, 12, 8), 0x7a2a1e, { pos: [0, -0.12, 0.06], scale: [1, 0.55, 1], map: clothTex(), outline: false }));
        // Куртка с ремнём через грудь
        r.torso.add(part(sash(r, 'banditSash', 0.075, 0.012), 0x2a1a10, { outline: false, map: leatherTex(), side: THREE.DoubleSide }));
        const waist = girthOf(r);
        r.torso.add(part(belt('banditBelt', waist, 0.08, 0.07, 0.02), 0x2a1a10, { outline: false, map: leatherTex() }));
        // Полы куртки ниже пояса
        r.torso.add(part(kilt('banditTail', waist, 0.06, 0.17, 0.25, 0.205, 6, 0.012), 0x5a3a24, { outline: false, map: leatherTex(), side: THREE.DoubleSide }));
        r.torso.add(part(G.box(0.08, 0.06, 0.03), 0xc8a24a, { pos: [0, 0.08, 0.187], metal: 0.8, outline: false }));
        // Пелерина капюшона ложится на плечи, из-под неё — плащ
        r.torso.add(part(lathe('banditMantle', [[0.12, 0.2], [0.17, 0.14], [0.235, 0.07], [0.3, 0.0], [0.33, -0.075], [0.315, -0.08]], 22), cloth, { pos: [0, cy + 0.01, -0.01], scale: [1, 1, 0.74], map: clothTex(), outline: false, side: THREE.DoubleSide }));
        r.torso.add(part(cape(0.44, 0.74, { wrap: 0.05, folds: 4, amp: 0.018, flare: 0.25, lift: 0.07 }), cloth, { pos: [0, cy - 0.02, -0.165], map: clothTex(), outline: false }));
        // Кошель и кинжал
        r.torso.add(part(G.sphere(0.07, 8, 6), 0x6a4428, { pos: [0.2, 0.0, 0.12], scale: [1, 1.2, 0.8], outline: false, map: leatherTex() }));
        r.torso.add(part(G.box(0.035, 0.18, 0.025), 0x3a2414, { pos: [-0.2, -0.02, 0.12], rot: [0, 0.4, 0.3], outline: false }));
        if (fine()) for (const el of [r.elbowL, r.elbowR]) el.add(part(G.cyl(0.075, 0.065, 0.2, 8), 0x5a3a24, { pos: [0, -0.18, 0], outline: false, map: leatherTex() }));
        // Короткий меч
        const sword = new THREE.Group();
        sword.add(part(G.cyl(0.025, 0.03, 0.18, 6), 0x3a2414, { pos: [0, 0.05, 0], outline: false }));
        sword.add(part(G.box(0.22, 0.04, 0.05), 0x8a7a5a, { pos: [0, 0.15, 0], metal: 0.7, outline: false }));
        sword.add(part(G.box(0.07, 0.62, 0.018), 0xc8d0d8, { pos: [0, 0.47, 0], metal: 0.9, rough: 0.3, outline: 0.01 }));
        sword.rotation.set(Math.PI / 2 - 0.4, EDGE_TURN, 0);
        sword.userData.anim = true;
        this.edged = sword;
        this.wepBase = sword.rotation.x;
        r.handR.add(sword);
        this.rig = r;
        this.inner.add(r.body);
        height = 1.75;
        break;
      }
      case 'ogre': {
        // Огр-вожак: огромное брюхо, маленькая голова с клыками, костяные бусы, шкура на плече, дубина из бревна
        const skin = 0xb08a5a;
        const r = biped({ skin, torsoCol: skin, legCol: 0x5a4430, bodyR: 0.42, bodyH: 0.4, headR: 0.3, legLen: 0.6, armLen: 0.86, armR: 0.14, hipW: 0.2, stout: 0.35 });
        const cy = r.chestY;
        r.torso.add(part(G.sphere(0.4, 16, 12), 0xc09a6a, { pos: [0, 0.32, 0.12], scale: [1.05, 0.95, 0.9], outline: false }));
        shrinkHead(r, 0.3, 0.68);
        r.head.position.z = 0.12;
        r.head.add(part(headShape('brute'), skin, { rough: 0.7, scale: [0.82, 0.74, 0.8] }));
        r.head.add(part(G.box(0.42, 0.16, 0.26), skin, { pos: [0, -0.18, 0.12], outline: false }));
        for (const sd of [-1, 1]) r.head.add(part(G.cone(0.055, 0.2, 6), 0xfff2d8, { pos: [sd * 0.14, -0.08, 0.27], rot: [-0.2, 0, -sd * 0.25], outline: false }));
        eyePair(r.head, 0.11, 0.07, 0.26, 0.05, 0xffd040, 0x1a1210, true);
        r.head.add(part(G.sphere(0.09, 8, 6), 0xa07a4a, { pos: [0, 0.0, 0.33], scale: [1.3, 0.9, 0.9], outline: false }));
        for (const sd of [-1, 1]) r.head.add(part(G.cone(0.08, 0.2, 6), skin, { pos: [sd * 0.33, 0.04, -0.02], rot: [0, 0, -sd * 1.3], scale: [1, 1, 0.45], outline: false }));
        for (const sd of [-1, 1]) r.torso.add(part(G.sphere(0.2, 14, 10), skin, { pos: [sd * 0.4, cy - 0.01, 0], scale: [1, 0.95, 1], outline: false }));
        // Загривок: шея переходит в голову, сидящую впереди
        r.torso.add(part(G.sphere(0.2, 14, 10), skin, { pos: [0, cy + 0.17, 0.03], scale: [1.05, 0.85, 1], outline: false }));
        // Набедренная повязка из шкуры, ремень, костяные бусы
        const gut = girthOf(r, { y: 0.32, z: 0.12, r: [0.42, 0.38, 0.36] });
        r.torso.add(part(kilt('ogreKilt', gut, 0.1, 0.32, 0.5, 0.42, 9, 0.035), 0x6a4a2a, { outline: false, map: fine() ? furTex() : hairTex(), side: THREE.DoubleSide }));
        r.torso.add(part(belt('ogreBelt', gut, 0.1, 0.11, 0.035), 0x3a2414, { outline: false, map: leatherTex() }));
        // Костяная пряжка
        r.torso.add(part(G.capsule(0.022, 0.1), 0xe8dcc0, { pos: [0, 0.1, gut(0, 0.1) + 0.045], rot: [0, 0, 1.2], outline: false }));
        for (let i = 0; i < 9; i++) {
          const a = -0.9 + (i / 8) * 1.8;
          r.torso.add(part(G.cone(0.03, 0.1, 5), 0xf0e4c8, { pos: [Math.sin(a) * 0.36, cy - 0.12 - Math.cos(a) * 0.08, Math.cos(a) * 0.34], rot: [Math.PI + 0.3, 0, 0], outline: false }));
        }
        if (fine()) {
          // Шкура зверя на левом плече: космы прядей и лапа, перекинутая через грудь
          r.torso.add(part(G.halfSphere(0.26), 0x6a4a2e, { pos: [-0.4, cy - 0.02, 0], rot: [0, 0, 0.5], scale: [1.1, 0.5, 1.1], map: furTex(), outline: false }));
          r.torso.add(part(furRing('ogPelt', 0.24, 14, 0.24, 0.1, { flare: 0.25, jitter: 0.4, seed: 21 }), 0x7a5a3a, { pos: [-0.42, cy + 0.06, 0], rot: [0, 0, 0.5], map: furTex(), outline: false }));
          r.torso.add(part(furRing('ogPelt2', 0.2, 12, 0.2, 0.09, { flare: 0.2, jitter: 0.4, seed: 22, offset: 0.5 }), 0x5a3e24, { pos: [-0.4, cy - 0.06, 0], rot: [0, 0, 0.5], map: furTex(), outline: false }));
          // Лапа шкуры лежит по груди и брюху, на конце — когти
          const paw = (u: number, w: number, off: number): [number, number, number] => {
            const a = -1.15 + u * 1.45;
            const y = cy - 0.0 - u * 0.2 + w * (1 - u * 0.35);
            const d = gut(a, y) + off;
            return [Math.sin(a) * d, y, Math.cos(a) * d];
          };
          r.torso.add(part(sheet('ogPaw', 16, 6, (u, v) => paw(u, (0.5 - v) * 0.13, -0.01 + 0.035 * Math.sin(v * Math.PI)), [3, 1]), 0x6a4a2e, { map: furTex(), outline: false }));
          r.torso.add(part(G.sphere(0.06, 10, 8), 0x6a4a2e, { pos: paw(1, 0, 0.005), scale: [1.1, 0.85, 0.6], map: furTex(), outline: false }));
          for (let k = 0; k < 3; k++) r.torso.add(part(G.cone(0.013, 0.06, 4), 0xf0e4c8, { pos: paw(1.06, (k - 1) * 0.045, 0.02), rot: [Math.PI, 0, 1.0], outline: false }));
          // Шрамы на брюхе и пупок
          const scar = (key: string, a: number, y: number, da: number, dy: number) =>
            r.torso.add(part(tube(key, [-1, -0.5, 0, 0.5, 1].map((k) => { const q = a + k * da, yy = y + k * dy, d = gut(q, yy) - 0.002; return [Math.sin(q) * d, yy, Math.cos(q) * d]; }), 0.007, 0.004, 5, 10), 0x9a6448, { outline: false }));
          scar('ogScar1', 0.3, 0.38, -0.16, 0.07);
          scar('ogScar2', -0.42, 0.42, 0.1, 0.05);
          r.torso.add(part(G.sphere(0.025, 6, 4), 0x7a5232, { pos: [0, 0.26, gut(0, 0.26)], scale: [1, 1.4, 0.35], outline: false }));
        } else r.torso.add(part(G.halfSphere(0.3), 0x7a5a3a, { pos: [-0.42, cy - 0.02, 0], rot: [0, 0, 0.5], scale: [1.1, 0.6, 1.1], map: hairTex(), outline: false }));
        if (fine()) for (const el of [r.elbowL, r.elbowR]) for (const y of [-0.15, -0.3]) el.add(part(G.torus(y > -0.2 ? 0.136 : 0.116, 0.022, Math.PI * 2, 8, 20), 0x4a3020, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], map: leatherTex(), outline: false }));
        // Дубина: бревно с сучками и железными шипами
        const club = new THREE.Group();
        club.add(part(G.cyl(0.07, 0.09, 0.5, 8), 0x6a4024, { pos: [0, 0.15, 0], outline: 0.015, map: barkTex() }));
        club.add(part(G.cyl(0.2, 0.12, 0.9, 10), 0x7a5030, { pos: [0, 0.8, 0], outline: 0.02, map: barkTex() }));
        for (let i = 0; i < 6; i++) club.add(part(G.cone(0.04, 0.16, 5), 0xb8c2cc, { pos: [Math.cos(i * 1.9) * 0.18, 0.75 + (i % 3) * 0.17, Math.sin(i * 1.9) * 0.18], rot: [Math.sin(i * 1.9) * 1.4, 0, -Math.cos(i * 1.9) * 1.4], metal: 0.8, outline: false }));
        club.rotation.x = Math.PI / 2 - 0.5;
        this.wepBase = club.rotation.x;
        r.handR.add(club);
        scale = 1.75;
        r.body.scale.setScalar(scale);
        this.rig = r;
        this.inner.add(r.body);
        shadow = 2.8;
        height = 3.4;
        break;
      }
      case 'treant': {
        // Древень: ожившее дерево — узловатый ствол в бороздах коры, лицо в наплыве ствола, корни-ноги,
        // ветви-руки с сучьями, крона из веток с листвой (листовые карточки на high/ultra), мох и лишайник
        const bark = 0x6a4a30;
        const barkDk = 0x4a3220;
        const moss = 0x5a7a34;
        const r = biped({ skin: bark, torsoCol: bark, legCol: barkDk, bodyR: 0.42, bodyH: 0.62, headR: 0.32, legLen: 0.66, armLen: 0.9, armR: 0.12, hipW: 0.19, barefoot: true });
        const cy = r.chestY;
        const trunk = (t: number) => 0.4 - 0.07 * Math.sin(t * Math.PI * 1.1) + 0.06 * Math.sin(t * Math.PI * 2.2) - Math.max(0, t - 0.8) * 0.9;
        // Ствол поверх анатомического торса: шире у бёдер, перехват в поясе, мощная грудь, сужение к шее
        r.torso.add(
          part(
            gnarled(-0.02, cy + 0.3, trunk, 1.7, 11, 0.8),
            bark,
            { map: barkTex(), outline: false },
          ),
        );
        // Наплывы-капы на стволе и дупло на груди
        // Точка на поверхности ствола: угол от груди, высота, отступ
        const onTrunk = (a: number, y: number, off = 0): [number, number, number] => {
          const d = trunk(THREE.MathUtils.clamp((y + 0.02) / (cy + 0.32), 0, 1)) + off;
          return [Math.sin(a) * d, y, Math.cos(a) * d];
        };
        for (const [a, y, s] of [[0.85, cy - 0.45, 0.13], [-1.06, cy - 0.15, 0.1], [3.02, cy - 0.7, 0.15]] as const)
          r.torso.add(part(G.sphere(s, 10, 8), barkDk, { pos: onTrunk(a, y, 0), rot: [0, a, 0], scale: [1.2, 0.9, 0.6], map: barkTex(), outline: false }));
        r.torso.add(part(G.torus(0.082, 0.03, Math.PI * 2, 7, 18), barkDk, { pos: onTrunk(-0.42, cy - 0.38, 0.045), rot: [0, -0.42, 0], scale: [0.85, 1.35, 1], map: barkTex(), outline: false }));
        r.torso.add(part(G.sphere(0.085, 12, 8), 0x140c06, { pos: onTrunk(-0.42, cy - 0.38, 0.04), rot: [0, -0.42, 0], scale: [0.85, 1.35, 0.3], outline: false }));
        // Мох на плечах и пояснице
        // Мох — россыпью мелких подушек, а не «блинами»
        for (const [x, y, z, s] of [[0.28, cy + 0.12, 0.08, 0.2], [-0.3, cy + 0.1, -0.05, 0.22], [...onTrunk(0.3, cy - 0.85, -0.055), 0.16], [...onTrunk(3.6, cy - 0.5, -0.05), 0.18]] as const)
          for (let k = 0; k < (fine() ? 4 : 1); k++)
            r.torso.add(part(G.ico(s * (k ? 0.5 : 0.75), 1), k % 2 ? 0x6a8a3a : moss, { pos: [x + Math.sin(k * 2.3) * s * 0.6, y - k * 0.02, z + Math.cos(k * 2.3) * s * 0.5], scale: [1.2, 0.55, 1.1], outline: false, map: leafTex() }));
        // Голова — продолжение ствола: наплыв лица, надбровная дуга, впадины глаз со свечением, пасть-дупло
        shrinkHead(r, 0.32, 0.9);
        r.head.add(part(gnarled(-0.36, 0.34, (t) => 0.36 - 0.06 * t + 0.03 * Math.sin(t * 9), 4.2, 8, 0.5), bark, { map: barkTex(), outline: false }));
        for (const sd of [-1, 1]) {
          // Надбровный нарост — косой, к переносице ниже (хмурый взгляд)
          r.head.add(part(G.capsule(0.055, 0.14), barkDk, { pos: [sd * 0.12, 0.14, 0.31], rot: [0.3, sd * 0.35, sd * (Math.PI / 2 - 0.35)], map: barkTex(), outline: false }));
          r.head.add(part(G.sphere(0.075, 10, 8), 0x120a04, { pos: [sd * 0.13, 0.05, 0.31], scale: [1.1, 0.7, 0.45], outline: false }));
          r.head.add(part(G.sphere(0.034, 8, 6), 0xd0ff6a, { pos: [sd * 0.13, 0.045, 0.335], emissive: 0x9aff3a, emissiveIntensity: 2.0, outline: false }));
        }
        r.head.add(part(G.cone(0.06, 0.16, 6), barkDk, { pos: [0, -0.05, 0.38], rot: [Math.PI / 2 - 0.4, 0, 0], map: barkTex(), outline: false }));
        r.head.add(part(G.sphere(0.13, 14, 10), 0x0e0804, { pos: [0, -0.2, 0.35], scale: [1.3, 0.55, 0.35], outline: false }));
        // Губы-наплывы вокруг пасти
        for (const sd of [-1, 1]) r.head.add(part(G.capsule(0.032, 0.24), barkDk, { pos: [0, -0.2 + sd * 0.085, 0.365], rot: [0, 0, Math.PI / 2 + sd * 0.04], map: barkTex(), outline: false }));
        if (fine()) {
          // Зубы-щепки по краю пасти и борода из мха
          for (let k = 0; k < 5; k++) r.head.add(part(G.cone(0.02, 0.07, 4), 0x8a6a44, { pos: [(k - 2) * 0.06, -0.165, 0.395], rot: [Math.PI, 0, (k - 2) * 0.1], outline: false }));
          r.head.add(part(strands('treantBeard', 9, 0.3, 0.05, 0.3, { fan: 0.6, depth: 0.15, curl: 0.2 }), 0x5a6a38, { pos: [0, -0.3, 0.24], rot: [0.2, 0, 0], outline: false }));
        }
        // Крона: ветви из макушки, на концах — комки листвы
        const crown = new THREE.Group();
        const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
        const tips: [THREE.Vector3, number][] = [];
        const brs: [THREE.Vector3, THREE.Vector3, number][] = [
          [V(0, 0.3, 0), V(0.05, 1.05, -0.05), 0.11],
          [V(0.1, 0.3, 0), V(0.6, 0.8, 0.05), 0.08],
          [V(-0.1, 0.3, 0), V(-0.62, 0.78, -0.05), 0.08],
          [V(0, 0.3, -0.08), V(-0.05, 0.75, -0.55), 0.07],
          [V(0.05, 0.3, 0.05), V(0.3, 0.9, 0.35), 0.06],
        ];
        brs.forEach(([a, b, w], i) => {
          crown.add(branchTo(a, b, w, w * 0.35, barkDk, i * 1.3));
          tips.push([b, 0.34 + w * 2]);
          if (fine()) {
            // Сучья с развилки
            const mid = a.clone().lerp(b, 0.6);
            const tw = b.clone().add(V(Math.sin(i * 2.1) * 0.3, 0.15, Math.cos(i * 2.1) * 0.3));
            crown.add(branchTo(mid, tw, w * 0.45, w * 0.12, barkDk, i + 7));
            tips.push([tw, 0.22]);
          }
        });
        const balls: [number, number, number, number][] = [[0, 0.85, 0, 0.5], ...tips.map(([p, rr]) => [p.x, p.y, p.z, rr] as [number, number, number, number])];
        for (const [x, y, z, rr] of balls) crown.add(part(G.ico(rr * (fine() ? 0.82 : 1), 1), 0x44752c, { pos: [x, y, z], scale: [1, 0.8, 1], map: leafTex(), outline: false }));
        if (fine()) {
          const cards = new THREE.Mesh(leafCards(balls, finest() ? 110 : 70, 0.55, 31), new THREE.MeshStandardMaterial({ color: 0x86b850, map: leafCardTex(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.8 }));
          cards.userData.noBake = true;
          crown.add(cards);
          for (let i = 0; i < 10; i++) crown.add(part(G.sphere(0.045, 6, 4), i % 2 ? 0xf0a0c0 : 0xffe080, { pos: [Math.cos(i * 0.8) * 0.55, 0.65 + (i % 3) * 0.18, Math.sin(i * 0.8) * 0.5], outline: false }));
        }
        r.head.add(crown);
        // Руки-ветви: узловатые, сучья-пальцы, побеги с листьями
        for (const [el, arm] of [[r.elbowL, r.armL], [r.elbowR, r.armR]] as const) {
          arm.add(part(gnarled(-0.47, 0.06, (t) => 0.13 + 0.03 * Math.sin(t * 6), 2.2, 6, 0.4), bark, { map: barkTex(), outline: false }));
          el.add(part(gnarled(-0.42, 0.02, (t) => 0.1 + 0.025 * t, 3.3, 6, 0.4), bark, { map: barkTex(), outline: false }));
          if (fine()) el.add(branchTo(V(0, -0.2, 0), V(0.18, 0.1, -0.1), 0.035, 0.01, barkDk, 5));
        }
        for (const h of [r.handL, r.handR]) {
          for (let k = 0; k < 4; k++) {
            const a = V((k - 1.5) * 0.05, -0.04, 0.02);
            h.add(branchTo(a, a.clone().add(V((k - 1.5) * 0.09, -0.3 - (k % 2) * 0.06, 0.06 + (k === 0 ? 0.08 : 0))), 0.04, 0.01, barkDk, k));
          }
          h.add(part(G.ico(0.12, 1), 0x5a8a3a, { pos: [0, 0.02, -0.08], scale: [1, 0.6, 1], map: leafTex(), outline: false }));
        }
        // Корни у стоп: расходятся от лодыжки вниз и в стороны, кончиками в землю
        for (const kn of [r.kneeL, r.kneeR]) {
          kn.add(part(gnarled(-r.shin - 0.05, 0.04, (t) => 0.15 - 0.03 * t + 0.02 * Math.sin(t * 8), 6.1, 7, 0.5), barkDk, { map: barkTex(), outline: false }));
          for (let k = 0; k < 6; k++) {
            const a = k * 1.05 + 0.3;
            const d = new THREE.Vector3(Math.cos(a) * Math.sin(1.1), -Math.cos(1.1), Math.sin(a) * Math.sin(1.1));
            const len = 0.36 + (k % 2) * 0.1;
            const base = V(0, -r.shin + 0.05, 0);
            kn.add(branchTo(base, base.clone().addScaledVector(d, len), 0.07, 0.015, barkDk, k + 11));
          }
        }
        texturize(r.body, { [bark]: barkTex(), [barkDk]: barkTex() }, (hex, map) => toon(hex, { map }));
        scale = 1.85;
        r.body.scale.setScalar(scale);
        this.rig = r;
        this.inner.add(r.body);
        shadow = 3.0;
        height = 4.2;
        break;
      }
      case 'troll': {
        const troll = kind === 'troll';
        const skin = troll ? 0x7d8a86 : 0x5f7438;
        const r = biped({
          skin,
          torsoCol: troll ? 0x7d8a86 : 0x4a3a2c,
          legCol: troll ? 0x6a4a30 : 0x4a3a2c,
          bodyR: 0.38,
          bodyH: 0.4,
          headR: 0.3,
          legLen: 0.56,
          armLen: 0.68,
          armR: 0.12,
          hipW: 0.17,
          stout: 0.6,
        });
        // Пузо
        r.torso.add(part(G.sphere(0.36, 16, 12), troll ? 0x8e9a92 : 0x6a7f40, { pos: [0, 0.4, 0.12], scale: [1, 0.9, 0.8], outline: 0.03 }));
        const head = part(headShape('brute'), skin, { rough: 0.65 });
        head.scale.set(0.82, 0.72, 0.78);
        r.head.add(head);
        r.head.position.z = 0.1;
        shrinkHead(r, 0.3, troll ? 0.74 : 0.78);
        r.head.add(part(G.box(0.4, 0.16, 0.24), skin, { pos: [0, -0.16, 0.12], outline: 0.025 }));
        for (const s of [-1, 1]) r.head.add(part(G.cone(0.045, 0.16, 6), 0xfff6e0, { pos: [s * 0.13, -0.04, 0.26], outline: 0.012 }));
        eyePair(r.head, 0.11, 0.08, 0.23, 0.06, troll ? 0xffe14a : 0xff7a3a, 0x1a1210, true);
        r.head.add(part(G.sphere(0.08, 8, 6), troll ? 0x6f7c78 : 0x52662e, { pos: [0, 0.0, 0.3], scale: [1.2, 1, 1], outline: 0.015 }));
        if (troll) {
          for (const s of [-1, 1]) r.head.add(part(G.cone(0.08, 0.35, 8), 0xfff2d6, { pos: [s * 0.22, 0.28, -0.02], rot: [-0.3, 0, -s * 0.5], outline: 0.02 }));
          // Корона из костей
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            r.head.add(part(G.cone(0.04, 0.12, 5), 0xffd54a, { pos: [Math.cos(a) * 0.18, 0.3, Math.sin(a) * 0.18], outline: false }));
          }
          // Ожерелье из клыков
          for (let i = -3; i <= 3; i++) r.torso.add(part(G.cone(0.035, 0.12, 5), 0xfff6e0, { pos: [i * 0.08, 0.72 - Math.abs(i) * 0.02, 0.3 - Math.abs(i) * 0.03], rot: [Math.PI, 0, 0], outline: false }));
          // Набедренная повязка
          const gut = girthOf(r, { y: 0.4, z: 0.12, r: [0.36, 0.324, 0.288] });
          r.torso.add(part(kilt('trollKilt', gut, 0.13, 0.27, 0.46, 0.41, 7, 0.022), 0x7a4a26, { outline: false, map: leatherTex(), side: THREE.DoubleSide }));
          if (fine()) {
            // Свисающие лоскуты шкуры, верёвка, когти, бородавки на коже, клочья шерсти на плечах и спине
            for (const a of [0, Math.PI, 0.9, -0.9]) r.torso.add(part(cape(0.28, 0.42, { wrap: -0.03, folds: 2, amp: 0.02, flare: 0.3, lift: 0.17 }), 0x6a4024, { pos: [Math.sin(a) * (gut(a, 0.1) + 0.02), 0.12, Math.cos(a) * (gut(a, 0.1) + 0.02)], rot: [0, a + Math.PI, 0], outline: false }));
            r.torso.add(part(belt('trollBelt', gut, 0.13, 0.08, 0.035), 0xa08858, { outline: false }));
            for (const el of [r.elbowL, r.elbowR]) for (let i = 0; i < 3; i++) el.add(part(G.cone(0.025, 0.09, 5), 0x2a2420, { pos: [(i - 1) * 0.05, -0.68 * 0.45 - 0.14, 0.07], rot: [Math.PI * 0.85, 0, 0], outline: false }));
            for (const [x, y, z] of [[0.2, 0.55, 0.28], [-0.25, 0.35, 0.3], [0.05, 0.62, 0.32], [-0.1, 0.2, 0.36]]) { const a = Math.atan2(x, z), d = gut(a, y); r.torso.add(part(G.sphere(0.026, 8, 6), 0x7f8c86, { pos: [Math.sin(a) * d, y, Math.cos(a) * d], outline: false })); }
            if (finest()) {
              for (const x of [-0.42, 0.42]) r.torso.add(part(furPatch('trollShoulder', 36, 0.2, 0.12, 0.04, { yMin: 0, yMax: 0.95, down: 1.3 }), 0x5a4a3a, { pos: [x, 0.72, -0.02], outline: false }));
            }
            r.head.add(part(strands('trollBeard', 9, 0.22, 0.04, 0.2, { fan: 0.3, depth: 0.3, curl: 0.2 }), 0x5a4a3a, { pos: [0, -0.22, 0.2], rot: [0.3, 0, 0], outline: false }));
            const cy = r.chestY;
            const boneC = 0xe8dcc0;
            // Длинные обвисшие уши, лохматые волосы, нос крючком с бородавками
            for (const sd of [-1, 1]) r.head.add(part(G.cone(0.075, 0.34, 7), skin, { pos: [sd * 0.31, 0.0, -0.05], rot: [0.35, 0, -sd * 1.05], scale: [1, 1, 0.42], outline: false }));
            r.head.add(part(strands('trollHair', 12, 0.36, 0.065, 0.42, { fan: 0.25, depth: 0.3, curl: -0.3, jitter: 0.2 }), 0x3a3228, { pos: [0, 0.26, -0.14], rot: [-1.15, 0, 0], outline: false }));
            r.head.add(part(G.sphere(0.055, 8, 6), 0x6f7c78, { pos: [0, -0.07, 0.36], scale: [1, 0.9, 1], outline: false }));
            for (const [x, y, z] of [[0.06, 0.02, 0.36], [-0.17, 0.1, 0.27], [0.2, -0.12, 0.25]]) r.head.add(part(G.sphere(0.02, 5, 4), 0x5f6c68, { pos: [x, y, z], outline: false }));
            // Череп на левом плече вместо наплечника, привязан верёвкой
            const sk = new THREE.Group();
            sk.add(part(G.sphere(0.13, 12, 10), boneC, { scale: [1, 0.95, 1.05], outline: false }));
            sk.add(part(G.box(0.15, 0.06, 0.12), boneC, { pos: [0, -0.11, 0.04], outline: false }));
            for (const sd of [-1, 1]) sk.add(part(G.sphere(0.035, 6, 5), 0x1a1210, { pos: [sd * 0.05, 0.0, 0.11], scale: [1, 1.1, 0.5], outline: false }));
            for (let i = 0; i < 4; i++) sk.add(part(G.box(0.022, 0.03, 0.02), 0xf4ecd8, { pos: [(i - 1.5) * 0.03, -0.08, 0.11], outline: false }));
            sk.position.set(-0.44, cy + 0.06, 0.02);
            sk.rotation.set(0, -0.6, 0.3);
            r.torso.add(sk);
            r.torso.add(part(G.torus(0.16, 0.018, Math.PI * 2, 4, 16), 0xa08858, { pos: [-0.38, cy - 0.02, 0], rot: [0, 0, 0.9], outline: false }));
            // Железные браслеты с шипами на плечах, верёвки на коленях, трофейные черепа на поясе
            for (const arm of [r.armL, r.armR]) {
              arm.add(part(G.torus(0.15, 0.025, Math.PI * 2, 5, 16), 0x5a6470, { pos: [0, -0.16, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.8, rough: 0.4 }));
              for (let i = 0; i < 4; i++) {
                const a = (i / 4) * Math.PI * 2 + 0.4;
                arm.add(part(G.cone(0.025, 0.09, 5), 0xc7ced6, { pos: [Math.cos(a) * 0.17, -0.16, Math.sin(a) * 0.17], rot: [0, -a, Math.PI / 2], outline: false, metal: 0.9 }));
              }
            }
            for (const kn of [r.kneeL, r.kneeR]) for (const y of [-0.03, -0.09]) kn.add(part(G.torus(0.13, 0.016, Math.PI * 2, 4, 14), 0xa08858, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0.2], outline: false }));
            for (const sd of [-1, 1]) {
              const tro = new THREE.Group();
              tro.add(part(G.sphere(0.06, 8, 6), boneC, { outline: false }));
              for (const k of [-1, 1]) tro.add(part(G.sphere(0.016, 5, 4), 0x1a1210, { pos: [k * 0.022, 0.0, 0.052], outline: false }));
              tro.position.set(sd * 0.36, 0.0, 0.3);
              r.torso.add(tro);
              r.torso.add(part(G.cyl(0.006, 0.006, 0.12, 3), 0xa08858, { pos: [sd * 0.34, 0.08, 0.27], rot: [-0.4, 0, sd * 0.2], outline: false }));
            }
            if (finest()) for (const [a, y] of [[2.5, cy - 0.02], [3.3, cy - 0.12], [2.75, cy - 0.24]] as const) for (let k = 0; k < 3; k++) {
              // Мох на спине: россыпь подушек, лежит на коже
              const q = a + Math.sin(k * 2.1) * 0.16, yy = y + Math.cos(k * 2.1) * 0.04, d = gut(q, yy);
              r.torso.add(part(G.ico(0.06 - k * 0.012, 1), k % 2 ? 0x6a8a3a : 0x5a7a3a, { pos: [Math.sin(q) * d, yy, Math.cos(q) * d], rot: [0, q, 0], scale: [1.2, 0.9, 0.35], map: leafTex(), outline: false }));
            }
          }
          const hammer = buildTrollHammer();
          hammer.rotation.set(Math.PI / 2 - 0.5, EDGE_TURN, 0);
          this.edged = hammer;
          // Своя группа: молот прячется, пока летит
          hammer.userData.anim = true;
          hammer.userData.ownMesh = true;
          this.wepBase = hammer.rotation.x;
          r.handR.add(hammer);
          this.weapon = hammer;
        }
        scale = troll ? 2.1 : 1.3;
        r.body.scale.setScalar(scale);
        this.rig = r;
        this.inner.add(r.body);
        shadow = troll ? 3.6 : 2.0;
        height = troll ? 3.9 : 2.5;
        break;
      }
    }
    this.height = height;
    this.scale = scale;
    const sh = blobShadow(shadow);
    this.root.add(sh);
    this.shadow = sh;

    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(G.ico(0.07, 0), glow(0xffe14a, 1, false));
      s.position.set(Math.cos((i / 3) * Math.PI * 2) * 0.4, 0, Math.sin((i / 3) * Math.PI * 2) * 0.4);
      this.stars.add(s);
    }
    this.stars.position.y = height + 0.15;
    this.stars.visible = false;
    this.root.add(this.stars);
    const w = kind === 'spider' ? 4.2 : kind === 'troll' || kind === 'ogre' || kind === 'treant' ? 2.8 : kind === 'necro' || kind === 'dawn' || kind === 'dusk' ? 2.2 : kind === 'orc' ? 1.5 : kind === 'boar' || kind === 'direwolf' ? 1.6 : 1.0;
    this.ice = new THREE.Mesh(G.box(w, height * 0.95, w), toon(0x9fe8ff, { transparent: true, opacity: 0.55, emissive: 0x2a88aa, emissiveIntensity: 0.4 }));
    this.ice.position.y = height * 0.47;
    this.ice.visible = false;
    this.root.add(this.ice);
    if (fine()) {
      const hair = hairTex();
      const leather = leatherTex();
      texturize(this.inner, { 0x5a4a3a: hair, 0x1a1612: hair, 0x2a2214: hair, 0x3a2414: leather, 0x4a3020: leather, 0x6a4428: leather, 0x7a4a26: leather, 0x6a4024: leather }, (hex, map) => toon(hex, { map }));
    }
    // Исходная поза всех костей: модель из пула не должна помнить позу гибели
    const rest: typeof this.restPos = (this.restPos = []);
    if (this.rig || this.creature) {
      this.inner.traverse((o) => {
        if (o !== this.inner && !(o as THREE.Mesh).isMesh) rest.push([o, o.position.clone(), o.quaternion.clone()]);
      });
    }
    this.shadowK = this.shadow.scale.x;
    // Склеиваем детали — в разы меньше отрисовок на каждого моба
    bake(this.inner);
  }

  /** Высота над землёй: босс в прыжке. */
  get lift(): number {
    return (this.creature?.lift ?? 0) + (this.creature?.entry ? Math.max(0, this.inner.position.y) : 0);
  }

  cue(k: string) {
    this.creature?.cue?.(k);
  }

  playAttack() {
    this.atkT = 0;
    if (this.creature) this.attackN++;
    this.attack ??= this.nextAttack();
  }

  private nextAttack(): MobAttack | null {
    const list = MOB_ATTACKS[this.kind];
    return list ? list[this.attackN++ % list.length] : null;
  }

  /** Модель больше не нужна (пул переполнен): освободить склейку и скелет. */
  dispose() {
    this.creature?.dispose?.();
    releaseBaked(this.root);
    this.root.removeFromParent();
  }

  /** Сброс состояния для повторного использования модели из пула. */
  reset() {
    this.dying = 0;
    this.spawnK = 0;
    this.atkT = 99;
    this.popT = 0;
    this.jolt.reset();
    this.flash.reset();
    this.inner.rotation.set(0, 0, 0);
    this.inner.scale.setScalar(1);
    this.inner.position.set(0, 0, 0);
    this.dieDir = Math.random() < 0.6 ? -1 : 1;
    this.dieSide = (Math.random() - 0.5) * 0.6;
    this.dieHit = false;
    this.dieKind = null;
    this.chunks = null;
    this.hitHard = false;
    for (const [o, p, q] of this.restPos ?? []) {
      o.position.copy(p);
      o.quaternion.copy(q);
    }
    this.pose = null;
    this.attack = null;
    this.act = '';
    this.actT = 0;
    this.creature?.reset?.();
    this.prevX = NaN;
    this.v = this.mvS = 0;
    this.impact = 0;
    this.stars.visible = false;
    this.ice.visible = false;
    this.shadow.position.set(0, this.shadow.position.y, 0);
    this.shadow.scale.setScalar(this.shadowK);
    this.windT = this.throwT = this.catchT = 99;
    this.wasOut = this.wasWind = false;
    if (this.weapon) this.weapon.visible = true;
  }

  /** Тяжёлые (боссы) падают медленнее и грузнее. */
  private get heavy(): boolean {
    return BOSSY.has(this.kind) || this.kind === 'troll' || this.kind === 'ogre' || this.kind === 'treant' || this.kind === 'dragon';
  }

  /** Сколько длится гибель до исчезновения: тело падает, лежит и уходит в землю. */
  get deathTime(): number {
    return this.kind === 'ember' || this.kind === 'egg' ? 0.8 : this.kind === 'spiderling' ? 1.7 : this.kind === 'dragon' ? 4.4 : this.heavy ? 3.4 : 2.6;
  }

  private landed(power: number) {
    if (this.dieHit) return;
    this.dieHit = true;
    this.impact = power;
  }

  /**
   * Гибель. Гуманоиды: отшатнулся, колени подогнулись, падает навзничь или ничком, подскок от удара о землю,
   * руки раскинуты; звери и драконы заваливаются на бок; слизень растекается лужей; огненный сгусток гаснет.
   * Полежав, тело уходит в землю.
   */
  private animDeath(d0: number) {
    const I = this.inner;
    const ss = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
    const slow = this.kind === 'dragon' ? 1.8 : this.heavy ? 1.35 : 1;
    const d = d0 / slow;
    const end = this.deathTime / slow;
    const sink = d > end - 0.7 ? (d - (end - 0.7)) / 0.7 : 0;
    const power = this.kind === 'dragon' ? 4 : this.heavy ? 2.4 : this.kind === 'goblin' ? 0.6 : 1;
    if (this.kind === 'ember') {
      // Гаснет: вспыхивает, сжимается и опадает
      const k = Math.min(1, d0 / 0.8);
      I.scale.setScalar(Math.max(0.01, (1 + Math.sin(k * Math.PI) * 0.3) * (1 - k)));
      I.position.y = -k * 0.3;
      return;
    }
    if (this.slime) {
      // Вздрагивает, вытягивается вверх, шлёпается, дрожит студнем и растекается лужей
      const up = d < 0.16 ? Math.sin((d / 0.16) * Math.PI) : 0;
      const k = ss((d - 0.14) / 0.24);
      if (k >= 1) this.landed(0.5);
      const wob = d > 0.36 ? Math.sin((d - 0.36) * 26) * Math.exp(-(d - 0.36) * 5) : 0;
      this.slime.position.set(0, up * 0.25, 0);
      this.slime.rotation.y = up * 0.4;
      this.slime.scale.set(1 + k * 0.75 - up * 0.2 + wob * 0.1, Math.max(0.05, 1 - k * 0.86 + up * 0.45 - wob * 0.05), 1 + k * 0.75 - up * 0.2 - wob * 0.1);
      I.position.y = -sink * 0.25;
      if (sink > 0) I.scale.set(1, Math.max(0.01, 1 - sink), 1);
      return;
    }
    if (this.rig) {
      const r = this.rig;
      this.dieRig(r, d, sink, power, ss);
      if (this.wepBase && this.dieKind !== 'crumble') {
        // Оружие из упавшей руки ложится на землю, а не торчит вверх
        const at = this.dieKind === 'knees' ? 1.0 : this.dieKind === 'fly' ? 0.4 : 0.68;
        const tot = r.armR.rotation.x + r.elbowR.rotation.x + this.wepBase;
        r.handR.rotation.x = ((r.armR.rotation.x < -1 ? 0 : Math.PI) - tot) * ss((d - at) / 0.25);
        // Клинок ложится плашмя
        if (this.edged) this.edged.rotation.y = EDGE_TURN + (Math.PI / 2) * ss((d - at + 0.1) / 0.3);
      }
      return;
    }
    // Звери и драконы: своя гибель у каждого вида; тело заваливается на бок (дракон — на брюхо)
    const c = this.creature!;
    const side = this.dieSide >= 0 ? 1 : -1;
    c.die?.(Math.min(d, 0.05), d);
    const roll = c.dieRoll ?? 1.45;
    const at = c.dieLand ?? 0.72;
    const fall = Math.min(1, Math.pow(Math.max(0, d - 0.2) / (at - 0.2), 2));
    const lk = Math.min(1, Math.max(0, (d - at) / 0.24));
    const land = Math.sin(lk * Math.PI) * (1 - lk);
    if (fall >= 1) this.landed(power);
    const stag = d < 0.3 ? Math.sin((d / 0.3) * Math.PI) : 0;
    // Бежал — летит кувырком вперёд, стоял — валится от удара
    const tum = roll > 1 && this.dieKind === 'fly' ? ss(d / (at + 0.05)) : 0;
    const slide = (1 - Math.exp(-Math.max(0, d) * 4)) * (roll > 1 ? 0.7 : roll > 0.3 ? 0.5 : 0);
    const h = this.height * 0.45;
    const rx = tum * Math.PI * 2 - stag * 0.15;
    I.rotation.set(rx, 0, side * (fall * roll - land * 0.12));
    const dirX = tum ? 0 : this.hitX;
    const dirZ = tum ? 1.6 : this.hitZ;
    I.position.set(dirX * slide, h * (1 - Math.cos(rx)) * (tum > 0 && tum < 1 ? 1 : 0) + land * 0.12 + (roll > 1 ? fall * this.height * 0.12 : 0) - sink * this.height * 0.4, dirZ * slide - Math.sin(rx) * h);
  }

  /** Гибель гуманоида: колени и падение, с колен ничком, с разворотом, отброшен, рассыпался, повален как дерево. */
  private dieRig(r: Rig, d: number, sink: number, power: number, ss: (x: number) => number) {
    const I = this.inner;
    const kind = this.dieKind!;
    const dir = this.dieDir;
    const s1 = this.dieSide >= 0 ? 1 : -1;
    const set = (g: THREE.Object3D, x: number, y = 0, z = 0) => g.rotation.set(x, y, z);
    const bounce = (at: number, len = 0.22) => {
      const k = Math.min(1, Math.max(0, (d - at) / len));
      return Math.sin(k * Math.PI) * (1 - k);
    };
    set(r.handR, 0);
    set(r.handL, 0);
    r.torso.scale.y = 1;
    r.body.rotation.set(0, 0, 0);
    if (kind === 'crumble') {
      this.crumble(r, d, sink);
      return;
    }
    const legs = (thL: number, knL: number, thR: number, knR: number, spL = 0, spR = 0) => {
      set(r.legL, thL, 0, -spL);
      set(r.legR, thR, 0, spR);
      set(r.kneeL, knL);
      set(r.kneeR, knR);
      return r.thigh + r.shin - Math.max(legHeight(thL, knL, r.thigh, r.shin), legHeight(thR, knR, r.thigh, r.shin));
    };
    r.body.position.y = 0;
    const down = sink * 0.55 * this.scale;
    if (kind === 'timber') {
      // Древень: содрогнулся, скрипит, медленно кренится — и рушится во весь рост
      const shiver = d < 0.5 ? Math.sin(d * 60) * 0.03 * (1 - d / 0.5) : 0;
      const fall = Math.pow(Math.min(1, Math.max(0, d - 0.3) / 1.05), 3);
      if (fall >= 1) this.landed(power * 1.2);
      const lag = Math.max(0, fall - Math.pow(fall, 0.5)) - fall * (1 - fall) * 0.8;
      const drop = legs(shiver, 0.05, -shiver, 0.05, 0.03, 0.03);
      const lie = ss((d - 1.35) / 0.3);
      set(r.torso, -bounce(1.35) * 0.12 * dir, shiver);
      set(r.head, lag * 0.5 * dir + lie * dir * 0.2, lie * 0.5 * s1);
      // Руки-ветви отстают от падения и хлещут о землю
      set(r.armL, -0.3 - (1 - fall) * ss(d / 0.35) * 1.5 + lie * 0.3, 0, -0.5 - lie * 0.6);
      set(r.armR, -0.3 - (1 - fall) * ss(d / 0.35) * 1.8 + lie * 0.3, 0, 0.5 + lie * 0.7);
      set(r.elbowL, -0.6 * (1 - lie) - 0.1);
      set(r.elbowR, -0.7 * (1 - lie) - 0.1);
      I.rotation.set(dir * ((Math.PI / 2) * fall - bounce(1.35) * 0.07), 0, shiver + this.dieSide * 0.5 * fall);
      I.position.set(0, -drop * this.scale * (1 - fall) + 0.24 * fall * this.scale - down, 0);
      return;
    }
    if (kind === 'knees') {
      // Отшатнулся, рухнул на колени, секунду держится, голова падает — и валится ничком
      const recoil = d < 0.12 ? ss(d / 0.12) : 1 - ss((d - 0.12) / 0.25);
      const kn = Math.min(1, Math.pow(Math.max(0, d - 0.12) / 0.26, 2));
      const sway = d > 0.38 && d < 0.95 ? Math.sin((d - 0.38) * 9) * 0.07 * (0.95 - d) * 1.7 : 0;
      const fall = Math.pow(Math.min(1, Math.max(0, d - 0.72) / 0.42), 2.2);
      const lie = ss((d - 1.14) / 0.3);
      if (fall >= 1) this.landed(power);
      const un = 1 - fall * 0.86;
      const drop = legs((-0.12 - (1 - kn) * 0.25 * kn) * un, 1.62 * kn * un, 0.08 * un + fall * 0.1, 1.5 * kn * un, 0.08 + lie * 0.08, 0.08 + lie * 0.12);
      const thud = bounce(0.38, 0.2);
      set(r.torso, -recoil * 0.35 + thud * 0.3 + ss((d - 0.4) / 0.4) * 0.22 * (1 - lie), recoil * this.dieSide + sway, sway * 1.5);
      set(r.head, -recoil * 0.45 + ss((d - 0.4) / 0.35) * 0.5 * (1 - lie * 1.2), lie * 0.9 * s1, sway * 2);
      const hang = ss((d - 0.15) / 0.3);
      set(r.armL, -0.4 - recoil * 0.9 + hang * 0.55 - lie * 0.5, 0, -0.2 - lie * 1.0);
      set(r.armR, -0.5 - recoil * 0.7 + hang * 0.65 - lie * 1.7, 0, 0.2 + lie * 0.5);
      set(r.elbowL, -0.9 + hang * 0.6 - lie * 0.5);
      set(r.elbowR, -0.8 + hang * 0.55);
      I.rotation.set((Math.PI / 2) * fall - bounce(1.14) * 0.12, 0, this.dieSide * fall);
      I.position.set(0, (-drop * (1 - fall) + 0.22 * fall) * this.scale - down, -recoil * 0.12 * this.scale);
      return;
    }
    if (kind === 'fly') {
      // Удар отрывает от земли: летит по дуге, руки и ноги отстают, падает, скользит и замирает
      const T = 0.42;
      const u = Math.min(1, d / T);
      if (u >= 1) this.landed(power);
      const l = Math.hypot(this.hitX, this.hitZ) || 1;
      const dist = (this.kind === 'orc' ? 0.75 : 1.05) * this.scale;
      const run = d < T ? u * dist : dist * (1 + 0.45 * (1 - Math.exp(-(d - T) * 6)));
      const arc = Math.sin(u * Math.PI) * 0.42 * this.scale;
      const lie = ss((d - T) / 0.28);
      const air = Math.sin(Math.min(1, u) * Math.PI * 0.5) * (1 - lie);
      legs(-air * 0.9 * -dir + lie * 0.05, air * 0.5 + lie * 0.35, -air * 0.6 * -dir - lie * 0.25, air * 0.9 + lie * 0.6, lie * 0.2, 0.1 + lie * 0.15);
      set(r.torso, air * 0.45 * -dir, s1 * air * 0.4 + lie * this.dieSide * 0.4);
      set(r.head, air * 0.5 * -dir + lie * 0.1, lie * 0.7 * s1);
      set(r.armL, -1.4 * air + lie * 0.1, 0, -0.5 * air - lie * 1.25);
      set(r.armR, -1.7 * air - lie * 0.3, 0, 0.6 * air + lie * 1.5);
      set(r.elbowL, -0.3 - lie * 0.4);
      set(r.elbowR, -0.25 - lie * 0.2);
      const tilt = ss(u * 1.05);
      I.rotation.set(dir * ((Math.PI / 2) * tilt - bounce(T, 0.24) * 0.16), 0, this.dieSide * tilt * 1.4);
      I.position.set((this.hitX / l) * run, arc + 0.2 * tilt * this.scale + bounce(T, 0.24) * 0.22 * this.scale - down, (this.hitZ / l) * run);
      return;
    }
    // «drop» — колени подкосились, упал; «spin» — удар развернул, ноги заплелись
    const spin = kind === 'spin';
    const fall = Math.min(1, Math.pow(Math.max(0, d - 0.28) / 0.44, 2));
    const land = bounce(0.72);
    if (fall >= 1) this.landed(power);
    const recoil = d < 0.14 ? ss(d / 0.14) : 1 - ss((d - 0.14) / 0.3);
    const buckle = ss((d - 0.08) / 0.42);
    const lie = ss((d - 0.72) / 0.4);
    const turn = spin ? ss(d / 0.62) : 0;
    const cross = spin ? Math.sin(turn * Math.PI) : 0;
    const drop = legs(-buckle * 0.8 * (1 - lie * 0.65) + cross * 0.4, buckle * 1.5 * (1 - lie * 0.6), -buckle * 0.5 * (1 - lie * 0.6) + lie * 0.2 - cross * 0.5, buckle * 1.15 * (1 - lie * 0.5), lie * 0.15 - cross * 0.25, lie * 0.2 - cross * 0.25);
    const fd = spin ? -dir : dir;
    set(r.torso, -recoil * 0.4 + fd * buckle * 0.3 * (1 - fall), recoil * this.dieSide + cross * 0.7 * s1);
    set(r.head, -recoil * 0.5 + lie * fd * 0.3, lie * s1 - cross * 0.6 * s1);
    const back = fd < 0;
    // Лежащий: руки вдоль земли, раскинуты; при развороте их разносит в стороны
    set(r.armL, (-0.4 - recoil * 1.1) * (1 - lie) + lie * (back ? 0.2 : -0.2), 0, -recoil * 0.3 * (1 - lie) - cross * 1.1 - lie * 1.1);
    set(r.armR, (-0.5 - recoil * 0.9) * (1 - lie) + lie * (back ? 0.15 : -0.15), 0, recoil * 0.3 * (1 - lie) + cross * 1.2 + lie * 1.0);
    set(r.elbowL, -0.7 * (1 - lie) * (1 - cross) - 0.2);
    set(r.elbowR, -0.5 * (1 - lie) * (1 - cross) - 0.3);
    I.rotation.set(dir * ((Math.PI / 2) * fall - land * 0.13), turn * Math.PI * s1, this.dieSide * fall);
    const push = ss(d / 0.5) * 0.3 * this.scale;
    I.position.set(this.hitX * push, (-drop * (1 - fall) + 0.22 * fall) * this.scale - down, this.hitZ * push);
  }

  /** Скелет рассыпается: череп подскакивает и катится, руки и ноги отваливаются, рёбра оседают последними. */
  private crumble(r: Rig, d: number, sink: number) {
    if (!this.chunks) {
      const base = r.torso.position.clone();
      const s = this.dieSide >= 0 ? 1 : -1;
      const l = Math.hypot(this.hitX, this.hitZ) || 1;
      const [hx, hz] = [(this.hitX / l) * 1.3, (this.hitZ / l) * 1.3];
      const j = () => (Math.random() - 0.5) * 0.7;
      const mk = (o: THREE.Object3D, inTorso: boolean, v: [number, number, number], spin: [number, number, number], lie: [number, number, number], floor: number, wait: number): Chunk => ({
        o, p: inTorso ? o.position.clone().add(base) : o.position.clone(), v: new THREE.Vector3(v[0] + hx, v[1], v[2] + hz), spin: new THREE.Vector3(...spin), lie: new THREE.Euler(...lie), floor, wait,
      });
      // Рука или нога лежит плашмя: смотрит под углом a, сгиб локтя и колена — в плоскости земли
      const flat = (a: number, up: number): [number, number, number] => {
        const y = new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a));
        const x = new THREE.Vector3(0, up, 0);
        const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
        return [e.x, e.y, e.z];
      };
      this.chunks = [
        mk(r.torso, false, [j() * 0.3, 0.4, j() * 0.3], [s * 0.5, 0, 0.6 * s], [-1.35, 0.4 * s, 0.25 * s], 0.13, 0.12),
        mk(r.head, true, [j(), 2.6, j()], [7, 2 * s, 3], [0.5, 1.1 * s, 1.0 * s], 0.2, 0.02),
        mk(r.armL, true, [-1.1 + j(), 1.4, j()], [3, 0, -5], flat(-1.9, s), 0.09, 0.05),
        mk(r.armR, true, [1.1 + j(), 1.7, j()], [-4, 0, 5], flat(1.2, -s), 0.09, 0.04),
        mk(r.legL, false, [-0.35 + j() * 0.4, 0.2, j() * 0.5], [-2.5, 0, -1], flat(-0.5, 1), 0.09, 0.16),
        mk(r.legR, false, [0.4 + j() * 0.4, 0.2, j() * 0.5], [2.5, 0, 1], flat(2.6, -1), 0.09, 0.2),
      ];
    }
    const T = this.chunks[0];
    chunkAt(T, d, T.o.position, T.o.quaternion);
    _dq.copy(T.o.quaternion).invert();
    for (const c of this.chunks) {
      if (c === T) continue;
      chunkAt(c, d, _dv, _dq2);
      if (c.o === r.head || c.o === r.armL || c.o === r.armR) {
        // Дети корпуса: из осей тела — в оси падающего корпуса
        c.o.position.copy(_dv.sub(T.o.position).applyQuaternion(_dq));
        c.o.quaternion.copy(_dq).multiply(_dq2);
      } else {
        c.o.position.copy(_dv);
        c.o.quaternion.copy(_dq2);
      }
    }
    const k = Math.min(1, d / 0.4);
    r.kneeL.rotation.x = 0.25 * k;
    r.kneeR.rotation.x = 0.5 * k;
    r.elbowL.rotation.x = -0.35 * k;
    r.elbowR.rotation.x = -0.6 * k;
    if (d > 0.45) this.landed(0.7);
    this.inner.rotation.set(0, 0, 0);
    this.inner.position.set(0, -sink * 0.4 * this.scale, 0);
  }

  /** Мировая позиция пасти (дракон и дракончики) — оттуда вырывается огонь. */
  mouthWorld(target: THREE.Vector3): THREE.Vector3 | null {
    return this.creature ? this.creature.mouth.getWorldPosition(target) : null;
  }

  /** Мировая позиция правой руки — откуда летит и куда возвращается молот. */
  handWorld(target: THREE.Vector3): THREE.Vector3 {
    return this.rig ? this.rig.handR.getWorldPosition(target) : target.copy(this.root.position).setY(this.height * 0.6);
  }

  pop() {
    this.popT = 0.15;
  }

  /** Урон без удара (горение): слабый проблеск. */
  tick() {
    this.flash.hit(0.36);
  }

  /** Удар: вспышка тела, отдача от бьющего и миг замирания. dx, dz — направление удара в мире. */
  strike(dx: number, dz: number, crit: boolean, blunt: boolean) {
    const k = PUSH[this.kind] * (crit ? 1.5 : 1) * (blunt ? 1.3 : 1);
    // Великан, вспыхивающий целиком от каждого удара, мигал бы на весь экран
    this.flash.hit((crit ? 1.25 : 1) * (PUSH[this.kind] < 0.3 ? 0.5 : 1));
    this.jolt.hit(dx, dz, this.root.rotation.y, k, this.dying ? 0 : crit ? 0.1 : 0.055);
    // Последний удар решает, куда падать: спереди — навзничь, сзади — ничком
    const a = this.root.rotation.y;
    const back = dx * Math.sin(a) + dz * Math.cos(a);
    if (Math.abs(back) > 0.25) this.dieDir = back < 0 ? -1 : 1;
    this.hitX = dx * Math.cos(a) - dz * Math.sin(a);
    this.hitZ = back;
    this.hitHard = crit || blunt;
  }

  /** Настоящая скорость по смещению — темп шага от неё; пятится — ноги идут назад. */
  private track(dt: number, mv: boolean) {
    if (dt <= 0) return;
    const { x, z } = this.root.position;
    const [dx, dz] = Number.isNaN(this.prevX) ? [0, 0] : [x - this.prevX, z - this.prevZ];
    this.prevX = x;
    this.prevZ = z;
    const l = Math.hypot(dx, dz);
    const v = l > 2 ? 0 : l / dt;
    this.v += (v - this.v) * Math.min(1, dt * 8);
    this.mvS += ((mv ? 1 : 0) - this.mvS) * Math.min(1, dt * 9);
    const fwd = dx * Math.sin(this.root.rotation.y) + dz * Math.cos(this.root.rotation.y);
    if (l > 0.004) this.back += ((fwd < -0.3 * l ? -1 : 1) - this.back) * Math.min(1, dt * 10);
    // Без смещения (лист снимков) — обычная скорость вида
    const V = this.v > 0.4 ? this.v : mv ? 3 : 0;
    if (this.mvS < 0.02) return;
    if (!this.rig) {
      this.walk += dt * 10 * this.mvS;
      return;
    }
    const A = (0.42 + 0.3 * this.runK) * (this.rig.thigh + this.rig.shin + 0.08) * this.scale;
    this.walk += dt * THREE.MathUtils.clamp((V * 1.42) / A, this.scale > 1.6 ? 3 : 5, 14) * this.back * Math.min(1, this.mvS * 1.5);
  }

  /** Насколько бежит, а не идёт: гоблины и разбойники трусят, великаны шагают. */
  private get runK(): number {
    return this.kind === 'goblin' ? 0.85 : this.kind === 'bandit' ? 0.7 : this.kind === 'orc' ? 0.35 : this.kind === 'skeleton' ? 0.25 : 0;
  }

  /** Гуманоид: шаг, живая стойка, замах и удар. Поза плавно идёт к цели — без рывков между состояниями. */
  private animRig(r: Rig, dt: number, st: MobAnimInput) {
    const t = this.t + this.seed;
    const mvK = this.mvS;
    const runK = this.runK;
    const giant = this.kind === 'troll' || this.kind === 'ogre' || this.kind === 'treant';
    const heavy = giant || this.kind === 'orc';
    const archer = this.kind === 'skeleton';
    const sn = Math.sin(this.walk);
    const idle = 1 - mvK;
    // Стойка: вес с ноги на ногу, взгляд блуждает; на ходу — встречный мах рук и разворот плеч
    const sw = sn * mvK * (giant ? 0.34 : 0.5 + runK * 0.25);
    const T: MobPose = {
      rx: sw * 0.8 - (heavy ? 0.12 : 0.2),
      rz: (heavy ? 0.26 : 0.14) + Math.sin(t * 1.9) * 0.02,
      er: (heavy ? 0.5 : 0.45) + runK * mvK * 0.7 + Math.max(0, -sw) * 0.4,
      th: this.wepBase - 0.35 + sw * 0.2,
      ro: 0,
      lx: -sw,
      lz: -(heavy ? 0.28 : 0.16) - Math.sin(t * 1.9) * 0.02,
      el: (heavy ? 0.5 : 0.4) + runK * mvK * 0.8 + Math.max(0, sw) * 0.4,
      yaw: -sn * mvK * (giant ? 0.2 : 0.14) + Math.sin(t * 0.6) * 0.06 * idle,
      lean: (giant ? 0.1 : 0.04) + mvK * (0.1 + runK * 0.14),
      roll: sn * mvK * (heavy ? 0.09 : 0.03) + Math.sin(t * 0.8) * 0.03 * idle,
      stride: 0,
      crouch: (heavy ? 0.06 : 0.03) + (this.kind === 'goblin' ? 0.05 : 0),
      head: -(giant ? 0.06 : 0.02) - mvK * (0.06 + runK * 0.08) + Math.sin(t * 2.4) * 0.02,
      hy: Math.sin(t * 0.47) * 0.35 * idle * (this.kind === 'goblin' ? 1.3 : 1) + sn * mvK * 0.1,
    };
    let rate = 13;
    if (st.windup && !this.wasWindup) this.attack = this.nextAttack();
    this.wasWindup = st.windup;
    const slow = giant ? 1.5 : heavy ? 1.2 : 1;
    const a = this.atkT / slow;
    const A = this.attack;
    if (A && a < 0.62) {
      const K = a < 0.12 ? A.hit : a < 0.3 ? A.end : null;
      if (K) Object.assign(T, K);
      rate = a < 0.12 ? 48 : a < 0.3 ? 16 : 7.5;
    } else if (A && st.windup) {
      Object.assign(T, A.wind);
      // Напряжение перед ударом: оружие дрожит в крайней точке
      T.rx += Math.sin(this.t * 34) * 0.025;
      rate = giant ? 6.5 : heavy ? 8 : 15;
    } else if (a >= 0.62 && !st.windup) this.attack = null;
    if (st.stun) {
      // Оглушён: голова болтается, руки повисли, покачивается
      Object.assign(T, { rx: 0.15, lx: 0.15, er: 0.25, el: 0.25, th: 2.4, lean: 0.22, head: 0.35 + Math.sin(this.t * 3.1) * 0.12, hy: Math.sin(this.t * 2.3) * 0.35, roll: Math.sin(this.t * 2.3) * 0.1, crouch: 0.1 });
    }
    let aiming = false;
    if (archer) {
      // Выстрел из лука: левая рука с луком вытянута к цели, правая на уровне плеча натягивает тетиву к щеке;
      // после выстрела рука отлетает назад и тянется к колчану за новой стрелой
      aiming = st.windup || this.atkT < 0.42;
      this.drawK = st.windup ? Math.min(1, this.drawK + dt * 2.5) : Math.max(0, this.drawK - dt * 12);
      if (aiming) {
        const rel = !st.windup ? Math.min(1, this.atkT / 0.12) * (1 - Math.max(0, this.atkT - 0.2) / 0.22) : 0;
        Object.assign(T, { lx: -1.5, lz: -0.05, el: 0.05, rx: 0.05 + this.drawK * 0.45 + rel * 0.25, rz: 1.3 + rel * 0.25, er: 1.6 + this.drawK * 0.85 - rel * 0.7, lean: -0.03 - rel * 0.06, yaw: 0, roll: 0, head: 0, hy: 0, stride: 0.22 });
        rate = 26;
      } else if (this.atkT < 1.0) {
        Object.assign(T, { rx: -2.7, rz: 0.35, er: 1.9, lx: -0.8, el: 0.5 });
        rate = 9;
      }
    }
    if (st.frozen) rate = 0;
    if (!this.pose) this.pose = { ...T };
    const C = this.pose;
    const e = 1 - Math.exp(-rate * dt);
    for (const k of MOB_KEYS) C[k] += (T[k] - C[k]) * e;

    gait(this.walk, mvK, runK, this.poseL);
    gait(this.walk + Math.PI, mvK, runK, this.poseR);
    const st2 = C.stride * (1 - mvK * 0.7);
    this.poseL.thigh -= C.crouch * 1.7 + st2 * 0.85;
    this.poseL.knee += C.crouch * 3.3 + Math.max(0, st2) * 0.7 + Math.max(0, -st2) * 0.2;
    this.poseR.thigh -= C.crouch * 1.7 - st2 * 0.55;
    this.poseR.knee += C.crouch * 3.3 + Math.max(0, st2) * 0.3 + Math.max(0, -st2) * 0.6;
    const wide = heavy ? 0.09 : 0.04;
    r.legL.rotation.set(this.poseL.thigh, 0, -wide - C.roll * 0.5);
    r.legR.rotation.set(this.poseR.thigh, 0, wide - C.roll * 0.5);
    r.kneeL.rotation.x = this.poseL.knee;
    r.kneeR.rotation.x = this.poseR.knee;
    // Стопы на земле: тело опускается вместе со сгибом ног; трусцой — подскок в фазе полёта
    const drop = r.thigh + r.shin - Math.max(legHeight(this.poseL.thigh, this.poseL.knee, r.thigh, r.shin), legHeight(this.poseR.thigh, this.poseR.knee, r.thigh, r.shin));
    r.body.position.y = (-drop + runK * mvK * 0.09 * Math.abs(sn)) * this.scale;
    r.body.rotation.set(0, 0, C.roll * 0.5);
    r.torso.rotation.set(C.lean, C.yaw, C.roll * 0.5);
    r.head.rotation.set(C.head - C.lean * 0.5, C.hy - C.yaw * 0.5, Math.sin(t * 1.7) * 0.05 - C.roll);
    r.armL.rotation.set(C.lx, 0, C.lz);
    r.armR.rotation.set(C.rx, 0, C.rz);
    r.elbowL.rotation.x = -C.el;
    r.elbowR.rotation.x = -C.er;
    if (archer) {
      // Кисть с луком компенсирует наклон плеча и локтя — лук всегда стоит вертикально
      r.handL.rotation.x = C.el - C.lx - C.lean;
      if (this.bowDraw) poseBowDraw(this.bowDraw, st.windup && this.drawK > 0.15, this.root, r.handR);
    } else if (this.wepBase) {
      r.handR.rotation.x = C.th - this.wepBase - (C.rx - C.er);
      if (this.edged) this.edged.rotation.y = EDGE_TURN + C.ro;
    }
  }

  update(dt: number, st: MobAnimInput) {
    this.flash.update(dt);
    this.jolt.update(dt);
    // Миг удара: поза застывает, движется только отдача
    if (this.jolt.stop > 0 && !this.dying) dt *= 0.08;
    this.t += dt;
    this.atkT += dt;
    const t = this.t;
    const frozen = st.frozen;
    const mv = st.moving && !frozen && !st.stun;
    this.track(dt, mv);

    // Появление: вырастают из земли
    this.spawnK = st.spawning ? Math.min(1, this.spawnK + dt * 1.2) : 1;
    const sk = st.spawning ? this.spawnK : 1;
    const entry = this.creature?.entry;
    this.inner.position.y = entry ? (1 - sk) * (1 - sk) * (entry === 'leap' ? 15 : 11) : (sk - 1) * this.height;
    if (st.act !== undefined && st.act !== this.act) {
      this.act = st.act;
      this.actT = 0;
    } else if (!frozen) this.actT += dt;

    if (this.dying > 0) {
      this.dying += dt;
      this.dieKind ??= this.creature ? (this.v > 1.5 ? 'fly' : 'drop') : pickDeath(this.kind, this.hitHard);
      this.animDeath(this.dying);
      this.stars.visible = this.ice.visible = false;
      // Тень едет за телом и тает, когда оно уходит в землю
      const gone = Math.max(0, this.dying - (this.deathTime - 0.8)) / 0.8;
      const heap = this.chunks ? this.chunks[0].o.position : null;
      this.shadow.position.x = this.inner.position.x + (heap ? heap.x * this.scale : 0);
      this.shadow.position.z = this.inner.position.z + (heap ? heap.z * this.scale : 0);
      this.shadow.scale.setScalar(this.shadowK * Math.max(0.01, 1 - gone));
      return;
    }

    // Бросок молота
    const wind = !!st.throwWind;
    const out = !!st.hammerOut;
    if (wind && !this.wasWind) this.windT = 0;
    if (out && !this.wasOut) this.throwT = 0;
    if (!out && this.wasOut) this.catchT = 0;
    this.wasWind = wind;
    this.wasOut = out;
    this.windT += dt;
    this.throwT += dt;
    this.catchT += dt;
    if (this.weapon) this.weapon.visible = !out;

    const strike = this.atkT < 0.25 ? Math.sin((this.atkT / 0.25) * Math.PI) : 0;

    if (this.creature) {
      this.creature.update(dt, { moving: mv, windup: st.windup, stun: st.stun, frozen, atk: this.atkT, skill: st.skill ?? '', v: this.v, act: this.act, actT: this.act ? this.actT : 99, down: st.down, n: this.attackN });
      if (this.creature.lift !== undefined) this.shadow.scale.setScalar(this.shadowK * Math.max(0.35, 1 - this.lift * 0.05));
    } else if (this.slime) {
      const hop = mv ? Math.abs(Math.sin(this.walk * 0.6)) : 0;
      const squash = mv ? 1 - Math.abs(Math.cos(this.walk * 0.6)) * 0.2 : 1 + Math.sin(t * 3) * 0.04;
      this.slime.position.y = hop * 0.35;
      this.slime.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
      if (st.windup) this.slime.scale.set(1.2, 0.75, 1.2);
      if (strike > 0) {
        this.slime.scale.set(0.85, 1.25, 1.1);
        this.slime.position.z = strike * 0.4;
      } else this.slime.position.z = 0;
    } else if (this.rig) {
      const r = this.rig;
      this.animRig(r, dt, st);
      if (wind) {
        // Замах: молот заведён далеко за голову, корпус откинут и развёрнут
        const k = Math.min(1, this.windT / 0.5);
        const e = 1 - Math.pow(1 - k, 3);
        r.armR.rotation.x = -3.3 * e + Math.sin(t * 30) * 0.03 * k;
        r.armR.rotation.z = 0.35 * e;
        r.elbowR.rotation.x = -1.0 * e;
        r.armL.rotation.x = -1.0 * e;
        r.torso.rotation.x = -0.45 * e;
        r.torso.rotation.y = 0.6 * e;
        r.handR.rotation.x = -0.5 * e;
      } else if (this.throwT < 0.35) {
        // Бросок: рука хлёстко уходит вперёд
        const k = this.throwT / 0.35;
        const e = 1 - Math.pow(1 - k, 4);
        r.armR.rotation.x = -3.3 + e * 3.0;
        r.elbowR.rotation.x = -1.0 * (1 - e) - 0.05;
        r.armL.rotation.x = -1.0 + e * 0.6;
        r.torso.rotation.x = -0.45 + e * 0.7;
        r.torso.rotation.y = 0.6 - e * 1.0;
      } else if (out) {
        // Молот летит — тянет его к себе вытянутой рукой
        const pull = Math.sin(t * 9) * 0.06;
        r.armR.rotation.x = -1.55 + pull;
        r.elbowR.rotation.x = -0.1 - pull;
        r.armL.rotation.x = -0.6;
        r.torso.rotation.x = -0.12 + pull * 0.5;
        r.torso.rotation.y = 0.15;
      } else if (this.catchT < 0.45) {
        // Поймал: отдача тяжёлого молота
        const k = this.catchT / 0.45;
        const e = Math.sin(k * Math.PI);
        r.armR.rotation.x = -1.55 * (1 - k) - e * 0.8;
        r.torso.rotation.x = -0.3 * e;
        r.body.position.y -= 0.1 * e * this.scale;
      }
      r.torso.scale.y = 1 + Math.sin(t * 2.4) * 0.02;
    }

    if (this.popT > 0) {
      this.popT -= dt;
      const p = Math.max(0, this.popT / 0.15);
      this.inner.scale.set(1 + p * 0.15, 1 - p * 0.15, 1 + p * 0.15);
    } else this.inner.scale.setScalar(1);

    this.stars.visible = st.stun && !frozen;
    if (this.stars.visible) this.stars.rotation.y += dt * 5;
    this.ice.visible = frozen;
  }
}
