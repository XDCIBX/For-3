import * as THREE from 'three';
import type { ZoneSnap } from '@game/shared';
import { bake } from './bake';
import { CatBody, catPose } from './cat';
import { DETAIL } from './detail';
import type { Effects } from './effects';
import { SHAPE, flow, quadGeo, type FlowMesh, type PalId } from './flow';
import { easeOut, flatGeo, glowSprite, texMat, trailGeo, wallGeo } from './fxkit';
import { Gloom, enshade, ghostGloom } from './gloom';
import { form, painted, type Daub } from './lookkit';
import type { Particles } from './particles';
import { MORPHS } from './realhead';
import { sculpt, type Clay, type V3 } from './sculpt';
import { clawTex, clockTex, edgeTex } from './sigils';
import { softTex } from './textures';
import { G, toon } from './toon';

/**
 * Умения Тени: шаг сквозь тень, дым, ножи на нитках, хлопушка, часы полуночи, ночной зверь и двойник. Всё его — в одном файле:
 * снаряды и зоны отсюда берёт powers.ts, разовые эффекты — powerfx.ts, двойника — minions.ts.
 * Времена совпадают с симуляцией — shared/src/sim/umbra.ts.
 */

const R = Math.random;
const TAU = Math.PI * 2;
const pick = <T>(a: readonly T[]): T => a[(R() * a.length) | 0];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };

const SILVER = 0xc4d0ff;
const MUSTARD = 0xe0a72e;
/** Ножи на нитках: разлёт, миг на месте, возврат. */
const [OUT, HOLD, BACK] = [0.35, 0.3, 0.4];
/** Прыжок ночного зверя. */
const LEAP = 0.38;

// ================================================================ ножи

/** Метательный нож: листовидный клинок остриём к +z, обмотка, кольцо под нитку. Длина около 1. */
const knifeGeo = () =>
  form('umKnife', () => {
    const blade = new THREE.BufferGeometry();
    // Ромб в сечении: дол посередине, две заточки
    const rows: [number, number, number][] = [[0, 0.04, 0.022], [0.1, 0.085, 0.026], [0.32, 0.105, 0.022], [0.52, 0.06, 0.016], [0.68, 0, 0]];
    const pos: number[] = [];
    const quad = (a: V3, b: V3, c: V3, d: V3) => pos.push(...a, ...b, ...c, ...b, ...d, ...c);
    for (let i = 0; i < rows.length - 1; i++) {
      const [[z0, w0, h0], [z1, w1, h1]] = [rows[i], rows[i + 1]];
      for (const s of [1, -1]) for (const q of [1, -1]) {
        const p: V3[] = [[0, h0 * q, z0], [w0 * s, 0, z0], [0, h1 * q, z1], [w1 * s, 0, z1]];
        if (s * q > 0) quad(p[0], p[2], p[1], p[3]);
        else quad(p[0], p[1], p[2], p[3]);
      }
    }
    blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    blade.computeVertexNormals();
    const l: Daub[] = [[blade, 0xdfe6ff], [G.box(0.19, 0.04, 0.035), 0x3b3d5c, [0, 0, -0.005]], [G.cyl(0.027, 0.032, 0.24, 8), 0x2a2432, [0, 0, -0.13], [Math.PI / 2, 0, 0]]];
    for (let i = 0; i < 3; i++) l.push([G.torus(0.032, 0.008, TAU, 5, 10), MUSTARD, [0, 0, -0.06 - i * 0.06]]);
    l.push([G.torus(0.042, 0.012, TAU, 6, 14), 0xaab4d8, [0, 0, -0.285], [Math.PI / 2, 0, 0]]);
    const g = painted(l);
    blade.dispose();
    return g;
  });
const knifeMat = () => toon(0xffffff, { vertexColors: true, metal: 0.55, rough: 0.28, emissive: 0x5a66a8, emissiveIntensity: 0.55 });

/** Хвост света за клинком: пачкой, по одной ленте на нож. */
const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();
const S3 = new THREE.Vector3();
const EU = new THREE.Euler(0, 0, 0, 'YXZ');
const put = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx) => m.setMatrixAt(i, M4.compose(V.set(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz)), S3.set(sx, sy, sz)));
const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
  const o = new THREE.InstancedMesh(g, m, n);
  o.frustumCulled = false;
  for (let i = 0; i < n; i++) put(o, i, 0, -50, 0, 0, 0, 0, 0.001);
  return o;
};
let beam: THREE.CanvasTexture | null = null;
/** Луч вдоль ленты: к голове яркий, к хвосту тает, края мягкие. */
function beamTex(): THREE.CanvasTexture {
  if (beam) return beam;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const g = c.getContext('2d')!;
  const im = g.createImageData(32, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 32; x++) {
    const u = Math.abs((x + 0.5) / 16 - 1), v = 1 - y / 127;
    const a = Math.pow(1 - u, 1.7) * Math.pow(v, 1.5) * smooth(y / 6 + 0.2);
    im.data.set([255, 255, 255, Math.round(255 * clamp01(a))], (y * 32 + x) * 4);
  }
  g.putImageData(im, 0, 0);
  beam = new THREE.CanvasTexture(c);
  beam.colorSpace = THREE.SRGBColorSpace;
  beam.name = 'umBeam';
  return beam;
}

export interface FxProj { y?: number; update(dt: number, t: number, o: THREE.Group, fx: Particles): void; dispose?(): void }

/** Брошенный нож: вращается, за ним — серебряная полоса с чернильной каймой. */
export function umbraProj(o: THREE.Group): FxProj {
  const k = new THREE.Mesh(knifeGeo(), knifeMat());
  k.scale.setScalar(0.95);
  const spin = new THREE.Group();
  spin.add(k);
  o.add(spin);
  for (const [pal, w, len, op] of [['ink', 0.5, 2.1, 0.8], ['moon', 0.2, 1.5, 0.9]] as [PalId, number, number, number][])
    for (const roll of [0, Math.PI / 2]) {
      const m = flow(trailGeo, { shape: SHAPE.trail, pal, rep: [0.45, 0.4], flow: [0.03, -2.1], chan: [0.4, 0.3, 0, 0.35], turn: true, soft: 0.25, add: pal === 'moon' ? 0.8 : 0.3, a: 1, op });
      m.scale.set(w, 1, len);
      m.rotation.z = roll;
      o.add(m);
    }
  const g = glowSprite(SILVER, 0.7, 0.4);
  o.add(g);
  const ph = R() * 6;
  return {
    y: 0.95,
    update(_dt, t) {
      spin.rotation.z = t * 17 + ph;
      spin.rotation.x = Math.sin(t * 26 + ph) * 0.14;
    },
  };
}

// ================================================================ силуэты

/** Ребёнок в плаще с капюшоном-ушками: чернильный силуэт, низ плаща тает (Gloom.melt). Рост около 1,35; руки — отдельно. */
const GHOST = (): Clay[] => {
  const l: Clay[] = [
    // Капюшон: купол, край вокруг лица, две «кошачьи» складки
    { a: [0, 1.1, -0.02], s: [0.235, 0.235, 0.24] },
    { a: [0, 1.0, -0.1], s: [0.2, 0.17, 0.19], k: 0.08 },
    { a: [0, 1.075, 0.19], s: [0.145, 0.15, 0.12], k: 0.05, cut: true },
    { a: [0, 1.07, 0.06], s: [0.13, 0.14, 0.11], k: 0.03 },
    // Плечи и тело
    { a: [-0.14, 0.82, 0], b: [0.14, 0.82, 0], r: 0.105, r2: 0.105, k: 0.07 },
    { a: [0, 0.8, 0], b: [0, 0.5, 0], r: 0.15, r2: 0.18, k: 0.07 },
    // Плащ: колокол, сзади длиннее
    { a: [0, 0.72, -0.05], b: [0, 0.12, -0.12], r: 0.17, r2: 0.3, k: 0.09 },
    { a: [0, 0.5, 0.02], b: [0, 0.1, 0.04], r: 0.17, r2: 0.23, k: 0.08 },
    // Шарф кольцом
    { a: [-0.1, 0.9, 0.06], b: [0.1, 0.9, 0.06], r: 0.085, r2: 0.085, k: 0.04 },
    { a: [0, 0.9, -0.08], s: [0.16, 0.075, 0.12], k: 0.04 },
  ];
  for (const s of [-1, 1]) {
    l.push({ a: [s * 0.13, 1.25, -0.04], b: [s * 0.215, 1.44, -0.07], r: 0.085, r2: 0.008, k: 0.035 });
    // Складки подола
    for (let i = 0; i < 4; i++) {
      const a = (0.35 + i * 0.72) * s;
      l.push({ a: [Math.sin(a) * 0.17, 0.55, Math.cos(a) * 0.14 - 0.04], b: [Math.sin(a) * 0.33, 0.02, Math.cos(a) * 0.3 - 0.09], r: 0.03, r2: 0.055, k: 0.06 });
    }
    // Концы шарфа развеваются назад
    l.push({ a: [s * 0.07, 0.92, -0.14], b: [s * 0.13, 0.83, -0.36], r: 0.045, r2: 0.04, k: 0.04 }, { a: [s * 0.13, 0.83, -0.36], b: [s * 0.2 - 0.03, 0.87, -0.6], r: 0.04, r2: 0.012, k: 0.03 });
  }
  return l;
};
const ghostBody = () => sculpt('umGhost', GHOST, { cell: 0.021, col: 0xffffff, uv: 3 });
/** Рука в рукаве: плечо в нуле, кисть — внизу. */
const ghostArm = () =>
  sculpt('umGhostArm', () => [
    { a: [0, 0, 0], b: [0, -0.19, 0.02], r: 0.062, r2: 0.055, k: 0.03 },
    { a: [0, -0.19, 0.02], b: [0, -0.35, 0.1], r: 0.055, r2: 0.07, k: 0.03 },
    { a: [0, -0.39, 0.125], s: [0.042, 0.046, 0.05], k: 0.02 },
  ], { cell: 0.017, col: 0xffffff, uv: 3 });

interface GhostRig { root: THREE.Group; body: THREE.Mesh; arms: THREE.Group[] }
function ghostRig(mat: THREE.Material): GhostRig {
  const root = new THREE.Group();
  const body = new THREE.Mesh(ghostBody(), mat);
  const arms: THREE.Group[] = [];
  root.add(body);
  for (const s of [-1, 1]) {
    const a = new THREE.Group();
    a.position.set(s * 0.19, 0.83, 0.02);
    const sleeve = new THREE.Mesh(ghostArm(), mat);
    const k = new THREE.Mesh(knifeGeo(), knifeMat());
    k.position.set(0, -0.39, 0.15);
    k.rotation.x = -0.12;
    k.scale.setScalar(0.82);
    k.castShadow = false;
    sleeve.renderOrder = 3;
    a.add(sleeve, k);
    root.add(a);
    arms.push(a);
  }
  body.renderOrder = 3;
  root.traverse((o) => (o.userData.noBake = true));
  return { root, body, arms };
}

/** Силуэт на месте, откуда Тень шагнула: замахнулся, качнулся и рассыпался чернилами. */
function afterImage(E: Effects, x: number, z: number, rot: number, dur: number, k: number, lean = 0.35, op = 1) {
  const mat = ghostGloom.take('ink');
  const g = ghostRig(mat);
  for (const a of g.arms) a.children[1].visible = false;
  g.arms[0].rotation.x = -0.9;
  g.arms[1].rotation.x = 0.8;
  const o = new THREE.Group();
  o.add(g.root);
  o.position.set(x, 0, z);
  o.rotation.y = rot;
  g.root.rotation.x = lean;
  g.root.scale.setScalar(k);
  E.add(o, dur, (q) => {
    mat.op = op * Math.min(1, (1 - q) * 3);
    mat.erode = 0.06 + q * 0.85;
    mat.melt = 0.25 + q * 0.5;
    mat.hot = 1 - q;
    g.root.scale.set(k * (1 + q * 0.12), k * (1 + q * 0.06), k * (1 + q * 0.3));
    if (q >= 1) ghostGloom.give(mat);
  });
}

/** Двойник кукловода: та же фигурка из тени, по очереди колет обеими руками. Управляет MinionModel. */
export class ShadeDouble {
  readonly height = 1.5;
  private mat = new Gloom('night', { erode: 0.2, melt: 0.3 });
  private rig = ghostRig(this.mat);
  private eyes: THREE.Sprite[] = [];
  constructor(to: THREE.Group) {
    to.add(this.rig.root);
    for (const s of [-1, 1]) {
      const e = glowSprite(0xffc255, 0.14, 0.95);
      e.position.set(s * 0.055, 1.085, 0.2);
      e.userData.noBake = true;
      this.rig.root.add(e);
      this.eyes.push(e);
    }
  }
  /** appear — 0…1, atk — секунд от удара, shot — номер удара, end — насколько рассыпался. */
  update(t: number, mv: number, atk: number, shot: number, appear: number, end: number) {
    const { root, arms } = this.rig;
    const k = atk < 0.3 ? Math.sin(Math.min(1, atk / 0.3) ** 0.55 * Math.PI) : 0;
    const main = shot & 1;
    // Не идёт, а плывёт: наклонился вперёд, плащ стелется
    root.position.y = Math.sin(t * 3.1) * 0.035 + 0.02;
    root.position.z = k * 0.22;
    root.rotation.set(0.1 + mv * 0.32 + k * 0.22, (main ? -1 : 1) * k * 0.55, Math.sin(t * 2.2) * 0.04);
    arms.forEach((a, i) => {
      const hit = i === main ? k : 0;
      a.rotation.set(-0.5 - hit * 1.25 + mv * 0.6 * (1 - k) + Math.sin(t * 3.1 + i) * 0.06, 0, (i ? 1 : -1) * (0.28 - hit * 0.3));
    });
    this.mat.erode = 0.16 + (1 - appear) * 0.6 + end * 0.8;
    this.mat.hot = (1 - appear) * 1.5 + k * 0.6 + end;
    const blink = Math.sin(t * 1.9) > 0.985 ? 0.1 : 1;
    this.eyes.forEach((e) => (e.material.opacity = 0.95 * blink * appear * (1 - end)));
    for (const a of arms) a.children[1].visible = end < 0.5;
  }
  dispose() {
    this.mat.dispose();
    for (const e of this.eyes) e.material.dispose();
  }
}

// ================================================================ ночной зверь

/** Кошка вчетверо больше обычной, целиком из тени; край тела подсвечен фонарём, глаза горят. */
class NightCat {
  readonly group = new THREE.Group();
  readonly mat = new Gloom('night', { melt: 0.14 });
  readonly p = catPose();
  private cat = new CatBody(undefined, true);
  private eyes: THREE.Mesh[] = [];
  private glow: THREE.Sprite[] = [];
  constructor(k: number) {
    this.group.add(this.cat.group);
    this.cat.group.scale.setScalar(k);
    bake(this.group);
    enshade(this.group, this.mat);
    const iris = new THREE.MeshBasicMaterial({ color: 0xffb42a, transparent: true });
    for (const e of this.cat.eyes) {
      // Горящая миндалина со щелью
      const m = new THREE.Mesh(eyeGeo(), iris);
      m.position.z = 0.012;
      m.renderOrder = 4;
      const g = glowSprite(0xff9a20, 0.15 * k, 0.6);
      g.position.set(0, 0, 0.02);
      g.scale.setScalar(0.15);
      e.add(m, g);
      this.eyes.push(m);
      this.glow.push(g);
    }
  }
  /** Место правого глаза в мире — для искр. */
  eye(i: number, out: THREE.Vector3) {
    return this.cat.eyes[i].getWorldPosition(out);
  }
  show(op: number, erode: number, hot: number) {
    this.mat.op = op;
    this.mat.erode = erode;
    this.mat.hot = hot;
    (this.eyes[0].material as THREE.MeshBasicMaterial).opacity = op;
    for (const g of this.glow) g.material.opacity = op * (0.5 + hot * 0.4);
  }
  update(dt: number) {
    this.p.t += dt;
    this.cat.pose(this.p);
  }
  /** Склейку отпускает хозяин зоны (releaseBaked). */
  dispose() {
    this.mat.dispose();
    (this.eyes[0].material as THREE.Material).dispose();
  }
}
const eyeGeo = () =>
  form('umEye', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.021, -0.003);
    s.quadraticCurveTo(0, 0.022, 0.021, 0.004);
    s.quadraticCurveTo(0.004, -0.02, -0.021, -0.003);
    const slit = new THREE.Path();
    slit.moveTo(0, 0.0105);
    slit.quadraticCurveTo(0.0045, 0, 0.001, -0.0105);
    slit.quadraticCurveTo(-0.0045, 0, 0, 0.0105);
    s.holes.push(slit);
    return new THREE.ShapeGeometry(s, 8);
  });

// ================================================================ общие слои

const border = (color: number, r: number) => {
  const m = new THREE.Mesh(flatGeo, texMat(edgeTex(), color, 0, false));
  m.position.y = 0.08;
  m.scale.setScalar(r);
  m.renderOrder = 2;
  return m;
};
/** Чернильный водоворот на земле. */
const pool = (pal: PalId, r: number, y = 0.06, o: { arms?: number; heat?: number } = {}): FlowMesh => {
  const m = flow(flatGeo, { shape: SHAPE.vortex, pal, rep: [3, 1.2], flow: [0.05, 0.45], chan: [0.55, 0.45, 0, 0.1], soft: 0.3, add: pal === 'ink' ? 0.35 : 0.5, a: o.arms ?? 3, b: 0.45, heat: o.heat ?? 0.7, erode: 0.14, op: 0 });
  m.position.y = y;
  m.scale.setScalar(r);
  return m;
};
/** Клуб тени лицом к камере. */
const cloud = (r: number, erode = 0.2): FlowMesh => {
  const m = flow(quadGeo, { shape: SHAPE.puff, pal: 'ink', rep: [0.8, 0.8], flow: [0.05, 0.28], chan: [0.7, 0.3, 0, 0], soft: 0.3, add: 0.3, a: 0.16, erode, warp: 0.35, op: 0 });
  m.scale.setScalar(r);
  return m;
};
/** Клочья тени и редкие лунные искры. */
function wisps(fx: Particles, x: number, y: number, z: number, n: number, r: number, o: { up?: number; out?: number; size?: number } = {}) {
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, d = Math.sqrt(R()) * r;
    const sp = (o.out ?? 1.2) * (0.4 + R());
    fx.puff({ shape: 'smoke', x: x + Math.sin(a) * d, y: y + R() * 0.4, z: z + Math.cos(a) * d, vx: Math.sin(a) * sp, vy: (o.up ?? 1.1) * (0.4 + R()), vz: Math.cos(a) * sp, life: 0.55 + R() * 0.5, size: (o.size ?? 0.5) * (0.7 + R() * 0.6), grow: 0.7, color: pick([0x12121f, 0x1e1f36, 0x2b2d4c]), alpha: 0.7, drag: 2.2, spin: (R() - 0.5) * 3, rot: R() * 6 });
    if (R() < 0.35) fx.glow({ shape: 'spark', x: x + Math.sin(a) * d, y: y + R() * 0.5, z: z + Math.cos(a) * d, vx: Math.sin(a) * sp * 1.6, vy: 1 + R() * 2, vz: Math.cos(a) * sp * 1.6, life: 0.4 + R() * 0.3, size: 0.13, color: SILVER, gravity: 3, drag: 1.5 });
  }
}

// ================================================================ зоны

export interface FxZone { fade?: number; update(dt: number, t: number, z: ZoneSnap, fx: Particles, life: number): void; dispose?(): void }

export function umbraZone(z0: ZoneSnap, o: THREE.Group): FxZone {
  const r0 = z0.r;
  let acc = 0;
  const rate = (dt: number, perSec: number, f: () => void) => {
    for (acc += dt * perSec * (DETAIL.level === 1 ? 0.5 : 1); acc >= 1; acc--) f();
  };
  switch (z0.k) {
    case 'smoke':
      return smokeZone(o, r0, rate);
    case 'gift':
      return giftZone(o, rate);
    case 'threads':
      return threadZone(o, r0);
    case 'midnight':
      return clockZone(z0, o, r0, rate);
    default:
      return catZone(z0, o, r0, rate);
  }
}
const PUFFS = [0, 4, 7, 8];
type Rate = (dt: number, n: number, f: () => void) => void;

/** Дым: клубы плывут по кругу, внизу — чернильная поволока, изредка из дыма смотрят чьи-то глаза. */
function smokeZone(o: THREE.Group, r: number, rate: Rate): FxZone {
  const low = pool('ink', r * 1.08, 0.06, { arms: 4 });
  const rim = border(0x8a96d0, r);
  o.add(low, rim);
  const puffs = Array.from({ length: PUFFS[DETAIL.level] }, (_, i) => {
    const m = cloud(1);
    const ring = i % 2;
    m.renderOrder = 5;
    o.add(m);
    return { m, a: (i / PUFFS[DETAIL.level]) * TAU, d: r * (ring ? 0.72 : 0.42), y: r * (ring ? 0.27 : 0.33), s: r * (ring ? 0.4 : 0.46), v: (ring ? 0.35 : -0.28) * (0.8 + R() * 0.4), w: R() * 6 };
  });
  const eyes = Array.from({ length: DETAIL.level === 1 ? 1 : 3 }, (_, i) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xffbe4a, transparent: true, opacity: 0, depthWrite: false });
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(eyeGeo(), mat);
      m.scale.set(s * 4.2, 4.2, 4.2);
      m.position.x = s * 0.13;
      m.renderOrder = 7;
      g.add(m);
    }
    mat.side = THREE.DoubleSide;
    o.add(g);
    return { g, mat, t: -0.35 - i * 0.75, a: R() * TAU };
  });
  return {
    fade: 0.7,
    update(dt, t, _z, fx, life) {
      const on = smooth(t / 0.3) * life;
      low.material.op = 0.62 * on;
      low.material.erode = 0.14 + (1 - life) * 0.6;
      low.rotation.y -= dt * 0.9;
      rim.material.opacity = 0.2 * on;
      for (const p of puffs) {
        const a = p.a + t * p.v;
        const e = easeOut(clamp01(t / 0.5));
        const wob = Math.sin(t * 1.3 + p.w);
        p.m.position.set(Math.sin(a) * p.d * e, p.y + wob * 0.12, Math.cos(a) * p.d * e);
        p.m.scale.setScalar(p.s * (0.5 + 0.5 * e) * (1 + wob * 0.06));
        p.m.material.spin += dt * p.v * 0.8;
        p.m.material.erode = 0.24 + (1 - life) * 0.55 + (1 - e) * 0.2;
        // Сквозь дым должно быть видно, кто в нём стоит
        p.m.material.op = 0.5 * on;
      }
      for (const e of eyes) {
        e.t += dt;
        if (e.t > 1.5) {
          e.t = -0.4 - R() * 0.9;
          e.a = R() * TAU;
        }
        const k = e.t < 0 || e.t > 1.1 ? 0 : Math.min(1, e.t * 9, (1.1 - e.t) * 9);
        const blink = Math.abs(e.t - 0.55) < 0.05 ? 0.1 : 1;
        e.g.visible = k > 0;
        e.g.position.set(Math.sin(e.a) * r * 0.62, 0.95, Math.cos(e.a) * r * 0.62);
        // Взгляд — на зрителя: камера всегда смотрит с +z
        e.g.rotation.set(-0.55, -o.rotation.y, 0);
        e.g.scale.set(1, blink, 1);
        e.mat.opacity = k * on;
      }
      rate(dt, 16 * life, () => wisps(fx, o.position.x, 0.1, o.position.z, 1, r * 0.95, { up: 0.9, out: 0.2, size: 0.55 }));
    },
  };
}

/** Хлопушка-подарок: полосатый цилиндрик с бантами, фитиль сыплет искрами, перед хлопком подскакивает. */
function giftZone(o: THREE.Group, rate: Rate): FxZone {
  const g = new THREE.Group();
  const m = new THREE.Mesh(form('umGift', () => {
    const l: Daub[] = [];
    for (let i = 0; i < 5; i++) l.push([G.cyl(0.17, 0.17, 0.085, 16), i % 2 ? 0x2b2d4c : MUSTARD, [0, 0.1 + i * 0.085, 0]]);
    for (const [y, s] of [[0.02, -1], [0.52, 1]]) {
      l.push([G.cyl(0.13, 0.06, 0.07, 12), 0x23233a, [0, y, 0], [s > 0 ? Math.PI : 0, 0, 0]], [G.torus(0.065, 0.022, TAU, 6, 14), 0xf0e6c8, [0, y + s * 0.035, 0], [Math.PI / 2, 0, 0]]);
      l.push([G.cone(0.15, 0.13, 12), MUSTARD, [0, y + s * 0.09, 0], [s > 0 ? Math.PI : 0, 0, 0]]);
    }
    l.push([G.cyl(0.012, 0.012, 0.16, 6), 0x8a7a5a, [0.03, 0.7, 0], [0, 0, -0.35]]);
    return painted(l);
  }), toon(0xffffff, { vertexColors: true, rough: 0.7 }));
  g.add(m);
  const spark = glowSprite(0xffc860, 0.55, 0.9);
  spark.position.set(0.06, 0.78, 0);
  g.add(spark);
  o.add(g);
  return {
    update(dt, t, z, fx) {
      const k = clamp01(t / Math.max(0.01, z.delay));
      const drop = Math.min(1, t / 0.14);
      g.position.y = (1 - drop) * 0.8 + Math.abs(Math.sin(t * 15)) * 0.12 * k;
      g.rotation.set(Math.sin(t * 31) * 0.13 * k, t * 3, Math.sin(t * 27) * 0.13 * k);
      g.scale.setScalar(1.15 * (1 + Math.sin(t * 40) * 0.05 * k + k * k * 0.2));
      spark.material.opacity = 0.6 + Math.sin(t * 50) * 0.35;
      rate(dt, 50, () => fx.glow({ shape: 'spark', x: o.position.x + 0.06, y: g.position.y + 0.85, z: o.position.z, vx: (R() - 0.5) * 2, vy: 1 + R() * 2, vz: (R() - 0.5) * 2, life: 0.3, size: 0.13, color: pick([0xffd060, 0xff8a30, 0xffffff]), gravity: 6 }));
    },
  };
}

/** Двенадцать ножей на серебряных нитках: веер наружу, рывок — и обратно. */
function threadZone(o: THREE.Group, r: number): FxZone {
  const N = 12;
  const knives = many(knifeGeo(), knifeMat(), N);
  // Нить — от руки до кольца ножа; паутина между соседями натягивается на миг остановки
  const silk = texMat(softBar(), 0xb9c8ff, 0.95, true);
  const lines = many(trailGeo, silk, N);
  const webMat = texMat(softBar(), 0x8fa2ff, 0, true);
  const web = many(trailGeo, webMat, N * 2);
  const tailMat = texMat(beamTex(), 0xaebcff, 0.8, true);
  const tails = many(trailGeo, tailMat, N);
  // За каждым ножом — рваный чернильный шлейф: ночь тянется за сталью
  const inks = Array.from({ length: N }, () => {
    const m = flow(trailGeo, { shape: SHAPE.trail, pal: 'ink', rep: [0.5, 0.7], flow: [0.04, -2.4], chan: [0.55, 0.45, 0, 0.2], turn: true, soft: 0.3, add: 0.3, a: 0.75, heat: 0.8, op: 0 });
    m.renderOrder = 4;
    o.add(m);
    return m;
  });
  const ring = flow(flatGeo, { shape: SHAPE.ring, pal: 'ink', rep: [7, 1], flow: [0.35, 0.5], chan: [0.6, 0.4, 0, 0.2], soft: 0.3, add: 0.25, a: 0.62, erode: 0.24, heat: 0.7, op: 0 });
  ring.position.y = 0.09;
  for (const m of [lines, web, tails]) m.renderOrder = 5;
  o.add(ring, tails, lines, web, knives);
  const H = 0.85;
  let hit = false;
  return {
    fade: 0.16,
    update(dt, t, _z, fx, life) {
      const back = t - OUT - HOLD;
      const k = t < OUT ? Math.sqrt(t / OUT) : back < 0 ? 1 : Math.max(0, 1 - (back / BACK) ** 2);
      const d = 0.35 + (r - 0.35) * k;
      // Веер докручивается в полёте и раскручивается назад
      const turn = t < OUT + HOLD ? 0.5 * easeOut(clamp01(t / OUT)) : 0.5 + 0.9 * smooth(back / BACK);
      const hold = t >= OUT && back < 0 ? 1 - (t - OUT) / HOLD : 0;
      const buzz = Math.sin(t * 95) * 0.05 * hold;
      const v = t < OUT ? 1 - t / OUT : back > 0 ? Math.min(1, (back / BACK) * 1.4) : 0;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU + turn;
        const [s, c] = [Math.sin(a), Math.cos(a)];
        const y = H + Math.sin(i * 2.4) * 0.1 + buzz * (i % 2 ? 1 : -1);
        // Летят остриём вперёд, обратно — кольцом вперёд: их тянет нитка
        put(knives, i, s * d, y, c * d, 0, a, t * 22 * (v > 0.05 ? 1 : 0.15) + i, 1.35 * life);
        const L = Math.max(0.05, d - 0.3);
        // Провисла на возврате, звенит на остановке
        put(lines, i, s * (d - 0.26), y, c * (d - 0.26), (y - 0.9) / L, a, 0.8, 0.085 * (1 + hold * 1.5) * life, 1, L);
        const tl = 2.2 * v;
        put(tails, i, s * (d + (back > 0 ? -0.2 : 0.3)), y, c * (d + (back > 0 ? -0.2 : 0.3)), 0, back > 0 ? a + Math.PI : a, 0.7, 0.3 * v + 0.001, 1, tl + 0.01);
        const ink = inks[i];
        const nose = back > 0 ? -0.1 : 0.25;
        ink.position.set(s * (d + nose), y - 0.05, c * (d + nose));
        ink.rotation.y = back > 0 ? a + Math.PI : a;
        ink.scale.set(0.95, 1, Math.max(0.01, back > 0 ? Math.min(r * 0.55, r - d) : Math.min(d, r * 0.62)));
        ink.material.op = (t < OUT ? 1 : back > 0 ? 0.9 * (1 - smooth(back / BACK - 0.5)) : 1 - smooth((t - OUT) / HOLD)) * life;
        for (const j of [0, 1]) {
          const q = j ? 0.62 : 0.97;
          const b = ((i + 1) / N) * TAU + turn;
          const [x0, z0, x1, z1] = [s * d * q, c * d * q, Math.sin(b) * d * q, Math.cos(b) * d * q];
          put(web, i * 2 + j, x0, H + buzz, z0, 0, Math.atan2(x0 - x1, z0 - z1), 0.8, 0.07, 1, Math.hypot(x1 - x0, z1 - z0));
        }
      }
      for (const m of [knives, lines, web, tails]) m.instanceMatrix.needsUpdate = true;
      silk.opacity = (0.55 + 0.45 * hold) * life;
      webMat.opacity = 0.95 * Math.sqrt(hold) * life;
      tailMat.opacity = 0.85 * life;
      ring.scale.setScalar(d * 1.1);
      ring.material.op = (0.2 + v * 0.55) * life;
      if (!hit && t >= OUT) {
        hit = true;
        // Нитки натянулись: каждый нож звякнул
        for (let i = 0; i < N; i++) {
          const a = (i / N) * TAU + turn;
          fx.glow({ shape: 'star', x: o.position.x + Math.sin(a + o.rotation.y) * d, y: H, z: o.position.z + Math.cos(a + o.rotation.y) * d, life: 0.24, size: 0.6, grow: -0.5, color: 0xaebcff, spin: 4 });
          for (let j = 0; j < 2; j++) fx.glow({ shape: 'spark', x: o.position.x + Math.sin(a + o.rotation.y) * d, y: H, z: o.position.z + Math.cos(a + o.rotation.y) * d, vx: Math.sin(a) * 3 + (R() - 0.5) * 3, vy: 1.5 + R() * 2, vz: Math.cos(a) * 3 + (R() - 0.5) * 3, life: 0.4, size: 0.14, color: SILVER, gravity: 6, drag: 1.5 });
        }
      }
    },
    dispose() {
      for (const m of [knives, lines, web, tails]) m.dispose();
      for (const m of [silk, webMat, tailMat]) m.dispose();
    },
  };
}
let bar: THREE.CanvasTexture | null = null;
/** Мягкая полоса: тонкая нить с ореолом, вдоль — ровная. */
function softBar(): THREE.CanvasTexture {
  if (bar) return bar;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 4;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 32, 0);
  for (const [k, a] of [[0, 0], [0.3, 0.16], [0.42, 1], [0.58, 1], [0.7, 0.16], [1, 0]]) gr.addColorStop(k, `rgba(255,255,255,${a})`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 4);
  bar = new THREE.CanvasTexture(c);
  bar.colorSpace = THREE.SRGBColorSpace;
  bar.name = 'umBar';
  return bar;
}

/** Часы полуночи: циферблат на земле, стрелки-клинки бегут к двенадцати, над цифрами висят ножи и по одному срываются на врагов. */
function clockZone(z0: ZoneSnap, o: THREE.Group, r: number, rate: Rate): FxZone {
  const N = 12;
  const dark = pool('ink', r * 1.12, 0.05, { arms: 2, heat: 0.5 });
  const face = new THREE.Mesh(flatGeo, texMat(clockTex(), 0xc9d4ff, 0, true));
  face.position.y = 0.085;
  face.renderOrder = 3;
  const ink = new THREE.Mesh(flatGeo, texMat(softTex(), 0x0b0c1c, 0, false));
  ink.position.y = 0.045;
  ink.scale.setScalar(r * 1.35);
  ink.renderOrder = 1;
  const night = flow(wallGeo, { shape: SHAPE.wall, pal: 'ink', rep: [7, 0.5], flow: [0.05, -0.35], chan: [0.6, 0.4, 0, 0.1], turn: true, soft: 0.34, add: 0.35, a: 0.14, b: 0.2, erode: 0.34, op: 0 });
  o.add(ink, dark, face, night);
  const steel = knifeMat();
  const hands = [0.52, 0.78].map((len, i) => {
    const h = new THREE.Group();
    const k = new THREE.Mesh(knifeGeo(), steel);
    // Стрелка — клинок рукоятью к середине
    k.position.set(0, 0.2 + i * 0.08, r * len * 0.3);
    k.scale.set(r * (i ? 0.62 : 0.9), 3, r * len);
    const g = flow(flatGeo, { shape: SHAPE.disc, pal: 'moon', rep: [1, 1], flow: [0, 0.3], chan: [0.5, 0.5, 0, 0], soft: 0.3, add: 0.6, a: 0.2, erode: 0.3, op: 0.35 });
    g.position.set(0, 0.11, r * len * 0.45);
    g.scale.set(0.34, 1, r * len * 0.6);
    h.add(k, g);
    o.add(h);
    return h;
  });
  const hub = glowSprite(SILVER, 1.1, 0.6);
  hub.position.y = 0.35;
  o.add(hub);
  const blades = many(knifeGeo(), steel, N);
  const beams = texMat(beamTex(), 0x9fb2ff, 0, true);
  const drop = many(trailGeo, beams, N);
  drop.renderOrder = 5;
  o.add(blades, drop);
  const tick = (x: number) => Math.floor(x) + smooth(Math.min(1, (x - Math.floor(x)) * 3.2));
  return {
    fade: 0.3,
    update(dt, t, z, fx, life) {
      const on = smooth(t / 0.45);
      const gone = (t - z.delay) / 0.2;
      const end = clamp01((t - z.dur + 0.35) / 0.35);
      ink.material.opacity = 0.52 * on * life;
      dark.material.op = 0.6 * on * life;
      dark.rotation.y += dt * 0.5;
      face.material.opacity = (0.72 + 0.28 * end) * on * life;
      // Циферблат раскрывается от середины
      face.scale.setScalar(r * (0.35 + 0.65 * easeOut(clamp01(t / 0.45))));
      night.scale.set(r * 1.02, 1.5 + 1.7 * end, r * 1.02);
      night.material.op = (0.42 + end * 0.4) * on * life;
      night.rotation.y -= dt * 0.25;
      // Минутная отбивает часы рывками, часовая ползёт к двенадцати
      const q = clamp01((t - z.delay) / (z.dur - z.delay));
      hands[1].rotation.y = Math.PI - (tick(Math.max(0, Math.min(12, gone))) / 12) * TAU;
      hands[0].rotation.y = Math.PI - (-0.25 + 0.25 * easeOut(q)) * TAU;
      hands.forEach((h) => (h.scale.setScalar(Math.max(0.01, on * life)), (h.visible = life > 0.05)));
      hub.material.opacity = (0.5 + Math.sin(t * 8) * 0.1 + end * 0.5) * life;
      hub.scale.setScalar(1.1 + end * 2.4);
      for (let i = 0; i < N; i++) {
        // Час i + 1 — на своей цифре; сорвался в свой удар
        const n = i + 1;
        const a = (n / 12) * TAU;
        const born = smooth((t - 0.05 - i * 0.025) / 0.25);
        const live = gone < i ? born : 0;
        const near = clamp01(1 - Math.abs(gone - i) * 0.9) * live;
        const [x, zz] = [Math.sin(a) * r * 0.82, -Math.cos(a) * r * 0.82];
        const y = 2.1 + Math.sin(t * 2.4 + i * 1.7) * 0.1 + near * 0.5 + (1 - born) * 1.6;
        // Остриём вниз, медленно вертятся
        put(blades, i, x, y, zz, Math.PI / 2, t * 1.6 + i, 0, live * 1.45 + 0.001);
        put(drop, i, x, 0.1, zz, Math.PI / 2, 0, 0, live * 0.5 + 0.001, 1, (y - 0.5) * live + 0.001);
      }
      blades.instanceMatrix.needsUpdate = drop.instanceMatrix.needsUpdate = true;
      beams.opacity = 0.3 * on * life;
      rate(dt, 22 * life, () => {
        const a = R() * TAU, d = Math.sqrt(R()) * r;
        const [x, zz] = [o.position.x + Math.sin(a) * d, o.position.z + Math.cos(a) * d];
        if (R() < 0.6) fx.glow({ shape: pick(['star', 'soft']), x, y: 0.1, z: zz, vy: 0.9 + R() * 0.9, life: 1, size: 0.13, color: pick([SILVER, 0xffffff, 0x8a9aff]), spin: 2 });
        else fx.puff({ shape: 'smoke', x, y: 0.1, z: zz, vy: 0.6, life: 1, size: 0.6, grow: 0.5, color: 0x14152a, alpha: 0.5, drag: 1 });
      });
    },
    dispose() {
      for (const m of [blades, drop]) m.dispose();
      for (const m of [beams]) m.dispose();
    },
  };
}

/** Ночной зверь: выныривает из лужи тени, трижды прыгает туда, где врагов больше, и уходит обратно в землю. */
function catZone(z0: ZoneSnap, o: THREE.Group, r: number, rate: Rate): FxZone {
  const cat = new NightCat(3.9);
  const well = pool('ink', r * 1.05, 0.06, { arms: 4 });
  const lamp = pool('lantern', r * 1.2, 0.055, { arms: 2, heat: 0.5 });
  const halo = new THREE.Mesh(flatGeo, texMat(softTex(), 0xff9a30, 0, true));
  halo.position.y = 0.07;
  o.add(lamp, halo, well, cat.group);
  const W = { x: z0.x, z: z0.z, fx: z0.x, fz: z0.z, tx: z0.x, tz: z0.z, t: 9, yaw: R() * TAU, to: 0, n: 0 };
  W.to = W.yaw;
  const p = cat.p;
  return {
    fade: 0.55,
    update(dt, t, z, fx, life) {
      // Зона перескочила — значит, зверь прыгнул
      if (Math.hypot(z.x - W.tx, z.z - W.tz) > 0.02 && life >= 1) {
        W.fx = W.x;
        W.fz = W.z;
        W.tx = z.x;
        W.tz = z.z;
        W.t = 0;
        W.n++;
        if (Math.hypot(W.tx - W.fx, W.tz - W.fz) > 0.4) W.to = Math.atan2(W.tx - W.fx, W.tz - W.fz);
      }
      W.t += dt;
      const k = clamp01(W.t / LEAP);
      const fly = W.t < LEAP;
      const q = smooth(k);
      W.x = W.fx + (W.tx - W.fx) * q;
      W.z = W.fz + (W.tz - W.fz) * q;
      W.yaw += Math.atan2(Math.sin(W.to - W.yaw), Math.cos(W.to - W.yaw)) * Math.min(1, dt * 16);
      const rise = smooth((t - 0.02) / 0.4);
      const after = W.t - LEAP;
      const out = 1 - life;
      const sink = smooth((t - z.dur + 0.15) / 0.5);
      const arch = Math.sin(k * Math.PI);
      cat.group.position.set(W.x - o.position.x, (fly ? arch * 2.3 : 0) - (1 - rise) * 2.4 - sink * 1.9, W.z - o.position.z);
      cat.group.rotation.y = W.yaw - o.rotation.y;
      cat.group.rotation.x = 0;
      // Сжался → вытянулся в полёте → ударил лапами → снова припал
      const land = after >= 0 && W.n ? Math.exp(-after * 9) : 0;
      const wait = fly ? 0 : clamp01(after / 0.25);
      const dmp = Math.min(1, dt * 22);
      p.reach += ((fly ? Math.sin(Math.min(1, k * 1.25) * Math.PI) : 0) - p.reach) * dmp;
      p.land += (land - p.land) * dmp;
      p.crouch += ((fly ? 0 : rise * wait * (W.n < 3 ? 1 : 0.35)) - p.crouch) * Math.min(1, dt * 9);
      p.arch += ((1 - rise) * 0.9 + (W.n >= 3 ? wait * 0.55 : 0) - p.arch) * Math.min(1, dt * 7);
      p.lash = 1;
      p.look = Math.sin(t * 3) * 0.25 * wait;
      cat.show(Math.min(1, rise * 1.6) * (1 - out * 0.6), 0.1 + (1 - rise) * 0.35 + sink * 0.5 + out * 0.4, 0.1 + arch * 0.2 + land * 0.6 + (1 - rise) * 0.5);
      cat.update(dt);
      // Лужа и свет фонаря едут под зверем
      const [lx, lz] = [W.x - o.position.x, W.z - o.position.z];
      const low = 1 - (fly ? arch * 0.55 : 0);
      for (const m of [well, lamp, halo]) m.position.set(lx, m.position.y, lz);
      well.scale.setScalar(r * 1.05 * (0.5 + 0.5 * rise) * low);
      well.material.op = 0.9 * rise * life;
      well.rotation.y -= dt * 1.6;
      lamp.material.op = 0.42 * rise * life;
      lamp.rotation.y += dt * 0.7;
      halo.scale.setScalar(r * 1.9);
      halo.material.opacity = (0.26 + land * 0.3) * rise * life;
      rate(dt, (fly ? 60 : 26) * life, () => {
        const a = R() * TAU, d = R() * (fly ? 0.9 : 1.7);
        const y = cat.group.position.y + (fly ? 1.2 : 0.2);
        fx.puff({ shape: 'smoke', x: W.x + Math.sin(a) * d, y: y + R() * 0.8, z: W.z + Math.cos(a) * d, vy: 0.7 + R(), life: 0.4 + R() * 0.25, size: 0.55, grow: 0.5, color: pick([0x120c12, 0x1e1822, 0x2b2430]), alpha: 0.5, drag: 1.5, rot: R() * 6 });
        if (R() < 0.4) fx.glow({ shape: pick(['flame', 'spark']), x: W.x + Math.sin(a) * d, y: y + R(), z: W.z + Math.cos(a) * d, vy: 1 + R(), life: 0.5, size: 0.2, color: pick([0xffa23c, 0xffd88a, 0xff7a1c]) });
      });
    },
    dispose: () => cat.dispose(),
  };
}

// ================================================================ разовые эффекты

type Ev = { k: string; x: number; z: number; fx?: number; fz?: number; r?: number; rot?: number };
let side = 1;

export function umbraFx(E: Effects, e: Ev, _follow?: () => unknown): boolean {
  const { x, z } = e;
  const r = e.r ?? 3;
  switch (e.k) {
    case 'stab': {
      // Две тонкие серебряные черты: руки бьют по очереди
      side = -side;
      const a = e.rot ?? 0;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const [px, pz] = [x + s * 0.5 + c * 0.16 * side, z + c * 0.5 - s * 0.16 * side];
      E.jet(px, 0.85, pz, a + side * 0.06, 1.7, 0.2, 'moon', 0.13, 0.75);
      E.star(x + s * 1.9 + c * 0.1 * side, 0.9, z + c * 1.9 - s * 0.1 * side, 0xe6ecff, 0.8, 0.12);
      return true;
    }
    case 'slip': {
      const [x0, z0] = [e.fx ?? x, e.fz ?? z];
      const a = Math.atan2(x - x0, z - z0);
      const d = Math.hypot(x - x0, z - z0);
      E.blast(x0, 0.5, z0, 0.85, 'ink', { n: 5, dur: 0.5, smoke: null, op: 0.9 });
      E.stain(x0, z0, 1.5, 'ink', 0.7, 0.85);
      afterImage(E, x0, z0, a, 0.5, 1, 0.3);
      if (d > 1) {
        // Путь по земле: чернильная полоса стекается к точке выхода
        const m = flow(trailGeo, { shape: SHAPE.trail, pal: 'ink', rep: [0.6, 0.5 + d * 0.1], flow: [0.04, -2.2], chan: [0.55, 0.45, 0, 0.2], turn: true, soft: 0.3, add: 0.2, a: 0.7, heat: 0.7, op: 0.95 });
        m.rotation.y = a;
        m.renderOrder = 2;
        E.add(m, 0.55, (k) => {
          const to = Math.min(1, k * 4);
          const from = smooth((k - 0.2) / 0.8);
          m.position.set(x0 + Math.sin(a) * to * d, 0.08, z0 + Math.cos(a) * to * d);
          m.scale.set(1.5 * (1 - k * 0.4), 1, Math.max(0.05, (to - from) * d * 1.05));
          m.material.erode = 0.06 + k * 0.5;
        });
        E.wake(x0, 0.75, z0, a, d / 0.14, 0.14, 0.6, 'ink', 0.75, 0.2);
        if (d > 3.5) afterImage(E, x0 + Math.sin(a) * d * 0.45, z0 + Math.cos(a) * d * 0.45, a, 0.34, 0.95, 0.7, 0.75);
      }
      wisps(E.fx, x0, 0.3, z0, 8, 0.5, { out: 2, up: 1.6 });
      return true;
    }
    case 'slipout': {
      const a = e.rot ?? 0;
      E.stain(x, z, 1.7, 'ink', 0.8, 0.9);
      E.blast(x, 0.35, z, 0.75, 'ink', { n: 4, dur: 0.45, smoke: null, rise: 1.2 });
      E.ring(x, z, 2, 'moon', 0.32, 0.1, 0.3, 0.6);
      wisps(E.fx, x, 0.2, z, 7, 0.5, { out: 1.8, up: 2.4 });
      if (!e.r) return true;
      // Удар в спину: два серпа крест-накрест и блик
      const [fx, fz] = [x + Math.sin(a) * 1.0, z + Math.cos(a) * 1.0];
      for (const s of [-1, 1]) {
        E.arc(x, 1.0, z, a, { r: 2.1, w: 0.42, theta: 2.1, color: 'ink', sweep: 1.5, dur: 0.28, tilt: s * 0.75, dir: s });
        E.arc(x, 1.0, z, a, { r: 2.15, w: 0.12, theta: 2.0, color: 0xd6e0ff, sweep: 1.5, dur: 0.26, tilt: s * 0.75, dir: s });
      }
      E.star(fx, 1.05, fz, 0xffffff, 2.2, 0.16);
      E.flash(fx, 1.0, fz, 0x9fb0ff, 1.9, 0.2);
      E.light(fx, 1.3, fz, 0xaebcff, 12, 5, 0.22);
      E.fx.burst(fx, 1, fz, { n: 12, speed: 5.5, up: 2, life: 0.4, size: 0.16, colors: [0xffffff, SILVER, 0x6a78c8], gravity: 8, shape: 'spark' });
      return true;
    }
    case 'smoke':
      // Хлопок: сажа в стороны, миг лунного света — и Тени нет
      E.blast(x, 0.7, z, r * 0.52, 'ink', { n: 8, dur: 0.75, smoke: null, rise: 0.8 });
      E.wall(x, z, r, 1.5, 'ink', 0.5, { op: 0.8 });
      E.ring(x, z, r * 1.05, 'moon', 0.42, 0.1, 0.25, 0.55);
      E.star(x, 1.1, z, 0xdfe6ff, 2.6, 0.18);
      E.light(x, 1.4, z, 0x9fb0ff, 14, 7, 0.3);
      E.emblem('night', x, 2.3, z, 'moon', 1.5, 0.85, { rise: 0.7, op: 0.9 });
      afterImage(E, x, z, e.rot ?? 0, 0.6, 1, 0);
      wisps(E.fx, x, 0.3, z, 18, 1, { out: 4, up: 1.8, size: 0.7 });
      E.fx.burst(x, 0.9, z, { n: 14, speed: 5, up: 2.5, life: 0.7, size: 0.15, colors: [SILVER, 0xffffff, 0x6a78c8], gravity: 4, shape: 'star' });
      return true;
    case 'threads':
      E.sigil('umbra', x, z, 2.1, 0x8a9ae0, 0.9, { spin: 2.2, op: 0.85 });
      E.star(x, 1, z, 0xe6ecff, 2.4, 0.2);
      E.light(x, 1.3, z, 0xaebcff, 10, 6, 0.3);
      E.vortex(x, z, 2.2, 'ink', 0.8, { spin: 7, op: 0.8 });
      E.later(OUT, () => E.ring(x, z, r, 'moon', 0.24, 0.9, 0.96, 0.3));
      return true;
    case 'giftpop': {
      E.blast(x, 0.5, z, r * 0.5, 'ink', { n: 6, dur: 0.6, smoke: null });
      E.ring(x, z, r, 'lantern', 0.38, 0.1, 0.2, 0.8);
      E.star(x, 0.9, z, 0xffe0a0, 2.4, 0.16);
      E.light(x, 1, z, 0xffb050, 14, 6, 0.25);
      E.stain(x, z, r * 0.8, 'ink', 1, 0.7);
      for (let i = 0; i < 16; i++) {
        const a = R() * TAU, sp = 2 + R() * 4;
        E.fx.puff({ shape: pick(['chip', 'splint']), x, y: 0.5, z, vx: Math.sin(a) * sp, vy: 3 + R() * 3, vz: Math.cos(a) * sp, life: 0.9 + R() * 0.5, size: 0.14, color: pick([MUSTARD, 0x2b2d4c, 0xf0e6c8]), gravity: 9, drag: 1, spin: (R() - 0.5) * 18, rot: R() * 6 });
      }
      wisps(E.fx, x, 0.2, z, 10, 0.6, { out: 3.5 });
      E.rattle(0.12, x, z);
      return true;
    }
    case 'hourblade': {
      // Нож срывается со своей цифры и вонзается в цель
      const n = e.r ?? 12;
      const a = (n / 12) * TAU;
      const [x0, z0, y0] = [(e.fx ?? x) + Math.sin(a) * 5.5 * 0.82, (e.fz ?? z) - Math.cos(a) * 5.5 * 0.82, 2.5];
      const k0 = new THREE.Mesh(knifeGeo(), knifeMat());
      const o = new THREE.Group();
      const dir = new THREE.Vector3(x - x0, 0.25 - y0, z - z0);
      const len = dir.length();
      dir.normalize();
      const tail = new THREE.Mesh(trailGeo, texMat(beamTex(), 0xaebcff, 0.95, true));
      const t2 = new THREE.Mesh(trailGeo, tail.material);
      t2.rotation.z = Math.PI / 2;
      k0.scale.setScalar(1.45);
      o.add(k0, tail, t2);
      o.quaternion.setFromUnitVectors(Z, dir);
      const fly = 0.16, stay = 0.42;
      E.add(o, fly + stay, (q) => {
        const t = q * (fly + stay);
        const f = Math.min(1, t / fly);
        const s = len * f * f;
        o.position.set(x0 + dir.x * s, y0 + dir.y * s, z0 + dir.z * s);
        const gone = clamp01((t - fly) / stay);
        tail.scale.set(0.5 * (1 - gone), 1, Math.min(s, 3.2) * (1 - gone) + 0.01);
        t2.scale.copy(tail.scale);
        // Вонзился, дрогнул и растаял
        k0.rotation.y = f >= 1 ? Math.sin(t * 90) * 0.12 * (1 - gone) : 0;
        k0.scale.setScalar(1.45 * Math.min(1, (1 - gone) * 2.5) + 0.001);
      });
      E.star(x0, y0, z0, 0xdfe6ff, 1.3, 0.14);
      E.later(fly, () => {
        E.star(x, 0.5, z, 0xffffff, 1.9, 0.16);
        E.ring(x, z, 1.5, 'moon', 0.3, 0.1, 0.25, 0.8);
        E.stain(x, z, 1.1, 'ink', 0.9, 0.8);
        E.light(x, 0.9, z, 0xaebcff, 8, 4, 0.18);
        E.fx.burst(x, 0.3, z, { n: 9, speed: 4, up: 3, life: 0.45, size: 0.15, colors: [0xffffff, SILVER, 0x6a78c8], gravity: 9, shape: 'spark' });
        wisps(E.fx, x, 0.1, z, 4, 0.4, { out: 2 });
      });
      return true;
    }
    case 'midnight':
      // Двенадцатый удар: ночь обрушивается на круг, в небо уходит лунный столп
      E.blast(x, 0.8, z, r * 0.55, 'ink', { n: 9, dur: 0.85, smoke: null, rise: 0.9 });
      E.wall(x, z, r * 1.05, 3.4, 'ink', 0.65, { from: 0.25, op: 1 });
      E.wall(x, z, r, 1.6, 'moon', 0.45, { from: 0.35, op: 0.7, delay: 0.05 });
      E.pillar(x, z, 1.5, 12, 'moon', 0.75, 0xffffff);
      E.ring(x, z, r * 1.15, 'moon', 0.5, 0.11, 0.2, 1);
      E.decal(clockTex(), x, z, r, 0xdfe6ff, 0.9, { additive: true, opacity: 1, grow: 1.12 });
      E.star(x, 1.4, z, 0xffffff, 5, 0.3);
      E.flash(x, 1.6, z, 0xaebcff, 5, 0.35);
      E.light(x, 2.4, z, 0xc4d0ff, 40, 14, 0.5);
      E.emblem('night', x, 3.4, z, 'moon', 3, 1.15, { rise: 1.3, op: 1 });
      E.stain(x, z, r, 'ink', 1.4, 0.9);
      wisps(E.fx, x, 0.2, z, 26, r * 0.6, { out: 5, up: 2.4, size: 0.9 });
      E.fx.burst(x, 0.8, z, { n: 40, speed: 9, up: 5, life: 0.9, size: 0.2, colors: [0xffffff, SILVER, 0x8a9aff], gravity: 7, shape: 'star' });
      E.flashScreen(0.22);
      E.rattle(0.55, x, z);
      return true;
    case 'catleap': {
      const [x0, z0] = [e.fx ?? x, e.fz ?? z];
      const d = Math.hypot(x - x0, z - z0);
      E.dust(x0, z0, 8);
      E.ring(x0, z0, 2.2, 'ink', 0.35, 0.1, 0.3, 0.9);
      if (d > 0.6) E.wake(x0, 1.5, z0, Math.atan2(x - x0, z - z0), d / LEAP, LEAP, 1.9, 'ink', 0.55, 0.25);
      wisps(E.fx, x0, 0.3, z0, 10, 1, { out: 2.5, up: 1.5, size: 0.8 });
      return true;
    }
    case 'catland': {
      const n = e.rot ?? 1;
      const big = n >= 3;
      const a = R() * TAU;
      E.blast(x, 0.5, z, r * (big ? 0.62 : 0.48), 'ink', { n: 7, dur: 0.65, smoke: null });
      E.wall(x, z, r * (big ? 1.25 : 1.05), big ? 2 : 1.3, 'lantern', 0.42, { op: 0.75 });
      E.ring(x, z, r * 1.1, 'lantern', 0.42, 0.11, 0.25, 0.9);
      E.cracks(x, z, r * (big ? 0.95 : 0.75), 0xff9a30, 0.9);
      claws(E, x, z, a, r * 0.85);
      if (big) E.later(0.07, () => claws(E, x, z, a + 1.5, r * 0.95));
      E.light(x, 1.4, z, 0xffa040, big ? 26 : 16, 8, 0.35);
      E.dust(x, z, big ? 16 : 10);
      E.fx.burst(x, 0.3, z, { n: big ? 26 : 15, speed: 6.5, up: 4, life: 0.6, size: 0.19, colors: [0xffa23c, 0xffe0a0, 0xff7a1c], gravity: 9, shape: 'spark' });
      wisps(E.fx, x, 0.2, z, big ? 18 : 11, 1.2, { out: 4, up: 1.6, size: 0.85 });
      if (big) E.emblem('cat', x, 3.7, z, 'lantern', 1.5, 0.95, { rise: 1, op: 0.85 });
      E.rattle(big ? 0.55 : 0.32, x, z);
      return true;
    }
  }
  return false;
}
const Z = new THREE.Vector3(0, 0, 1);

/** Борозды от когтей на земле: прорезаются сверху вниз, изнутри ещё тлеет свет фонаря. */
function claws(E: Effects, x: number, z: number, rot: number, len: number) {
  for (const [col, add, op, k0, y] of [[0x0a0608, false, 0.9, 1.06, 0.085], [0xff9a30, true, 1, 1, 0.095]] as const) {
    const m = new THREE.Mesh(flatGeo, texMat(clawTex(), col, op, add));
    m.position.set(x, y, z);
    m.rotation.y = rot;
    m.renderOrder = 3;
    E.add(m, add ? 0.6 : 1.2, (k) => {
      const g = easeOut(clamp01(k / 0.14));
      m.scale.set(len * k0, 1, len * k0 * (0.25 + 0.75 * g));
      m.material.opacity = op * (add ? Math.pow(1 - k, 1.6) : Math.min(1, (1 - k) * 2));
    });
  }
}

/** Образцы для прогрева (engine.extras): тело из тени — простое, с костями и с мимикой лица. */
export function umbraSamples(): THREE.Object3D[] {
  const box = () => new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const mat = new Gloom('ink');
  const skin = box();
  const n = skin.attributes.position.count;
  skin.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  skin.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  const body = new THREE.SkinnedMesh(skin, mat);
  const bone = new THREE.Bone();
  body.add(bone);
  body.bind(new THREE.Skeleton([bone]));
  const face = box();
  face.morphAttributes.position = MORPHS.map(() => face.attributes.position.clone());
  face.morphTargetsRelative = true;
  return [new THREE.Mesh(box(), mat), body, new THREE.Mesh(face, mat)];
}
