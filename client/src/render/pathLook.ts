import * as THREE from 'three';
import { pathsOf, type HeroClass, type PathId } from '@game/shared';
import { crafted } from './bake';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DETAIL } from './detail';
import { FACE } from './face';
import { Blaze, type FlameId } from './fire';
import { lathe, plate, tube, type Pt } from './forge';
import { glowSprite } from './fxkit';
import { featherGeo } from './garments';
import { Matter, Swarm, Tails, birdGeo, fangHorn, form, moth, painted, pieces, plain, shardGeo, tickLooks, volume, type Daub, type MatterKind, type Piece, type V3 } from './lookkit';
import type { PShape, Particles } from './particles';
import { boulderGeo, leafCards } from './rocks';
import { spectralAhead, wolfFrame } from './spectral';
import { leafCardTex } from './textures';
import { pennants, pinwheel } from './traderfx';
import { G, leafy, part } from './toon';
import { crescent } from './umbra';

/**
 * Вид пути (с 10-й волны): то, что видно на герое издалека и поверх любого доспеха из лавки. За спиной — большой знак пути, он
 * плывёт за героем с отставанием; вокруг — то, что кружит, со шлейфами. Всё это вырастает на глазах, когда путь выбран (`birth`), и
 * разгорается, когда герой применяет умение пути. Из чего сделано — lookkit.ts.
 */

const TAU = Math.PI * 2;
const R = Math.random;
const pick = <T>(a: T[]): T => a[(R() * a.length) | 0];
const pick2 = <T>(i: number, a: T[]): T => a[i % a.length];
const clamp = THREE.MathUtils.clamp;
/** Сколько герой собирает силу, прежде чем облик начнёт расти, и сколько он растёт, с. */
export const GATHER = 0.95;
export const GROW = 1.7;

export interface LookRig {
  torso: THREE.Object3D;
  head: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  root: THREE.Object3D;
}

interface LookState {
  dt: number;
  t: number;
  /** Угол вращения: копится, поэтому ускоряется и замедляется плавно. */
  a: number;
  /** 0 — покой, 1 — герой применяет умение пути. */
  blaze: number;
  run: number;
  wings: boolean;
  /** Вспышка в миг рождения облика. */
  flash: number;
  /** Насколько выросло то, что растёт с доли a по долю b рождения. */
  g(a: number, b: number): number;
}

interface Orbit {
  /** Радиус и высота (доли роста героя), скорость (рад/с). */
  r: number;
  y: number;
  speed: number;
  /** Покачивание по высоте и наклон плоскостей (у чётных и нечётных — в разные стороны). */
  wob?: number;
  tilt?: number;
  size?: number;
  on?: [number, number];
  /** Куда смотрит вещь: по ходу (нос +z), вверх, от героя, кувыркается как попало или как брошенный топор. */
  nose?: 'move' | 'up' | 'out' | 'tumble' | 'throw';
  /** Насколько расходится, когда герой применяет умение пути. */
  burst?: number;
}

const V = new THREE.Vector3();
const V2 = new THREE.Vector3();
const D = new THREE.Vector3();
const Q = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const E = new THREE.Euler();
const M = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const ZERO = new THREE.Vector3();

/** Ломаная молния-лента между двумя точками; каждый вызов — новый излом. */
const ZIG = 13;
function arcLine(geo: THREE.BufferGeometry, a: THREE.Vector3, b: THREE.Vector3, w: number, jag: number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i <= ZIG; i++) {
    V.lerpVectors(a, b, i / ZIG);
    const e = i && i < ZIG ? jag : 0;
    V.x += (R() - 0.5) * e;
    V.y += (R() - 0.5) * e * 0.5;
    V.z += (R() - 0.5) * e;
    const h = w * (1 - (i / ZIG) * 0.75);
    pos.setXYZ(i * 2, V.x - h, V.y, V.z);
    pos.setXYZ(i * 2 + 1, V.x + h, V.y, V.z);
  }
  pos.needsUpdate = true;
}
const lineGeo = () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ZIG + 1) * 6), 3));
  const idx: number[] = [];
  for (let i = 0; i < ZIG; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  g.setIndex(idx);
  return g;
};

/** Перья крыла света: маховые веером, над ними два ряда кроющих. arm — кость крыла (вправо), side — сторона. */
function wingOfLight(side: number): THREE.BufferGeometry {
  return form(`pwing${side}`, () => {
    const arm = new THREE.CatmullRomCurve3([[0.07, -0.42, 0.05], [0.3, -0.12, -0.08], [0.56, 0.16, -0.12], [0.76, 0.26, -0.08]].map((p) => new THREE.Vector3(...(p as V3))));
    const list: Piece[] = [];
    const row = (n: number, t0: number, l0: number, l1: number, w: number, z: number, drop: number, a0: number, a1: number) => {
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        arm.getPoint(t0 + t * (1 - t0), V);
        // У тела перья смотрят вниз, к кончику крыла — вверх и вбок
        const an = a0 + (a1 - a0) * Math.pow(t, 1.25);
        const len = l0 + (l1 - l0) * Math.sin(t * 1.75);
        list.push([featherGeo(1, w, 0.16, 4), [side * V.x, V.y - drop * (1 - t), V.z + z - i * 0.004], [-0.16, 0, -side * an], [1.15, len, 1], t * 0.75 + (z > 0 ? 0.25 : 0)]);
      }
    };
    row(13, 0.04, 0.42, 1.06, 0.075, 0, 0.02, 2.85, 0.5);
    row(11, 0.02, 0.26, 0.5, 0.06, 0.03, 0, 2.75, 0.62);
    row(9, 0.0, 0.16, 0.27, 0.05, 0.055, 0, 2.6, 0.8);
    list.push([tube(`pwArm${side}`, [[side * 0.07, -0.42, 0.05], [side * 0.3, -0.12, -0.05], [side * 0.56, 0.16, -0.09], [side * 0.78, 0.27, -0.06]], 0.035, 0.012, 6, 16), [0, 0, 0]]);
    return pieces(list);
  });
}

/** Вылепить облики обоих путей этих классов заранее, порциями: формы остаются в запасе. */
export function* looksAhead(classes: HeroClass[]): Generator<void> {
  for (const cls of classes)
    for (const path of pathsOf(cls)) {
      if (path === 'wildcaller') yield* spectralAhead('hunt');
      const look = yield* crafted(() => {
        const o = () => new THREE.Object3D();
        return new PathLook(path, cls, { torso: o(), head: o(), armL: o(), armR: o(), root: o() });
      });
      look.dispose();
      yield;
    }
}

export class PathLook {
  readonly path: PathId;
  private all: THREE.Object3D[] = [];
  private mats: THREE.Material[] = [];
  private drops: (() => void)[] = [];
  private solids = new Map<THREE.Object3D, THREE.Group>();
  private steps: ((s: LookState) => void)[] = [];
  /** Опоры парящих частей: масштаб — «жив ли облик». */
  private holds: THREE.Object3D[] = [];
  /** Живущие в мировых координатах: шлейфы, стаи, пламя. */
  private world: THREE.Object3D[] = [];
  private matter: { m: Matter; on: [number, number]; hot: number }[] = [];
  private tails: { t: Tails; heads: THREE.Vector3[]; on: [number, number] }[] = [];
  /** Большой знак за спиной: место — от головы, плывёт с отставанием. */
  private back = new THREE.Group();
  private k = 1;
  private blaze = 0;
  private a = R() * 10;
  private t = R() * 10;
  /** Время с рождения облика; отрицательное — герой ещё собирает силу. */
  private bornT = 99;
  /** Твёрдые детали ещё растут. */
  private fresh = false;
  private c = new THREE.Vector3();
  private last = new THREE.Vector3(NaN, 0, 0);
  private vel = new THREE.Vector3();
  private yaw = 0;
  private sway = { x: 0, z: 0, r: 0, tilt: 0, vx: 0, vz: 0, vr: 0 };
  private headY = 1.7;
  private motes: { rate: number; colors: number[]; size: number; vy: number; r: number; y: [number, number]; g?: number; shape?: PShape; spin?: number } = { rate: 5, colors: [0xffffff], size: 0.12, vy: 0.7, r: 0.5, y: [0.3, 1.6] };

  constructor(path: PathId, private cls: HeroClass, private rig: LookRig) {
    this.path = path;
    rig.root.add(this.back);
    this.all.push(this.back);
    this.holds.push(this.back);
    this[path]();
  }

  // -------------------------------------------------------------- сборка

  /** Твёрдая деталь: склеится с героем; своя кость — чтобы вырасти вместе со всем обликом. */
  private solid<T extends THREE.Object3D>(to: THREE.Object3D, o: T): T {
    let g = this.solids.get(to);
    if (!g) {
      g = new THREE.Group();
      g.userData.anim = true;
      to.add(g);
      this.solids.set(to, g);
      this.all.push(g);
    }
    g.add(o);
    return o;
  }
  /** Парящая деталь у части тела: рисуется сама. */
  private float<T extends THREE.Object3D>(to: THREE.Object3D, o: T, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): T {
    o.traverse((c) => (c.userData.noBake = true));
    o.position.set(...pos);
    o.rotation.set(...rot);
    if (to === this.back) {
      to.add(o);
      return o;
    }
    const h = new THREE.Group();
    h.userData.noBake = true;
    h.add(o);
    to.add(h);
    this.all.push(h);
    this.holds.push(h);
    return o;
  }
  /** Деталь в мировых координатах. */
  private free<T extends THREE.Object3D>(o: T): T {
    o.userData.noBake = true;
    this.rig.root.add(o);
    this.all.push(o);
    this.world.push(o);
    return o;
  }
  private own<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }
  /** Вещество облика: on — в какую долю рождения вырастает, hot — насколько разгорается от умения. */
  private stuff(kind: MatterKind, deep: number, mid: number, hot: number, o: ConstructorParameters<typeof Matter>[4] & { on?: [number, number]; blaze?: number } = {}): Matter {
    const m = this.own(new Matter(kind, deep, mid, hot, o));
    this.matter.push({ m, on: o.on ?? [0, 1], hot: o.blaze ?? 0.8 });
    return m;
  }
  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, order = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.userData.noBake = m.userData.noAO = true;
    m.renderOrder = order;
    return m;
  }
  private lit(color: number, glowCol: number, k = 0.8, o: { rough?: number; metal?: number; vc?: boolean } = {}) {
    return this.own(new THREE.MeshStandardMaterial({ color, emissive: glowCol, emissiveIntensity: k, roughness: o.rough ?? 0.35, metalness: o.metal ?? 0, envMapIntensity: 0.8, vertexColors: !!o.vc }));
  }
  private spark(color: number, size: number, op = 0.6, add = true) {
    const s = glowSprite(color, size, op, add);
    this.own(s.material);
    return s;
  }
  private trail(n: number, w: number, deep: number, mid: number, hot: number, o: { add?: number; torn?: number; op?: number; on?: [number, number] } = {}) {
    const t = new Tails(n, w, deep, mid, hot, o);
    this.free(t.mesh);
    this.drops.push(() => t.dispose());
    const e = { t, heads: Array.from({ length: n }, () => new THREE.Vector3()), on: o.on ?? ([0.2, 0.8] as [number, number]) };
    this.tails.push(e);
    return e;
  }
  /** Огонь, растущий из частей тела: место — в осях части, s — высота языка. */
  private fire(pal: FlameId, spots: { o: THREE.Object3D; p: V3; s: number }[], on: [number, number] = [0.1, 0.7], wide = 1.7) {
    const b = new Blaze(spots.length, pal, wide);
    b.mesh.matrixAutoUpdate = b.mesh.matrixWorldAutoUpdate = false;
    this.free(b.mesh);
    this.drops.push(() => b.dispose());
    const bones = [...new Set(spots.map((s) => s.o))];
    this.steps.push(({ t, blaze, flash, g }) => {
      for (const o of bones) o.updateWorldMatrix(true, false);
      const k = g(on[0], on[1]) * this.k * (1 + blaze * 0.55 + flash * 0.5);
      b.lean.set(clamp(-this.vel.x * 0.16, -1.1, 1.1), 0, clamp(-this.vel.z * 0.16, -1.1, 1.1));
      spots.forEach(({ o, p, s }, i) => {
        V.set(...p).applyMatrix4(o.matrixWorld);
        b.set(i, V.x, V.y - 0.03, V.z, s * k * (0.9 + 0.14 * Math.sin(t * 5 + i * 2.3)));
      });
      b.tick();
    });
    return b;
  }
  /** Языки на плечах; к шее — выше. */
  private shoulderSpots(h: number): { o: THREE.Object3D; p: V3; s: number }[] {
    const out: { o: THREE.Object3D; p: V3; s: number }[] = [];
    for (const [o, s] of [[this.rig.armL, -1], [this.rig.armR, 1]] as const)
      for (const [x, y, z, k] of [[0.02, 0.1, -0.02, 1], [0.1, 0.08, 0.04, 0.78], [0.12, 0.05, -0.08, 0.7], [-0.05, 0.1, -0.09, 0.86], [0.15, -0.02, -0.02, 0.5]]) out.push({ o, p: [s * x, y, z], s: h * k });
    return out;
  }
  /** Горящие глаза: видны и в прорезь шлема. */
  private eyes(color: number) {
    if (this.cls === 'werewolf') return;
    const e = FACE[this.cls].eye;
    // У ребёнка лицо маленькое: свет глаз — лишь искорка
    const q = this.cls === 'umbra' ? 0.5 : 1;
    for (const s of [-1, 1]) {
      const o = this.float(this.rig.head, this.spark(color, 0.24 * q, 0.8 * (q + 1) * 0.5), [s * e.x, e.y, 0.43]);
      this.steps.push(({ t, blaze, flash, g }) => o.scale.setScalar(Math.max(0.001, g(0, 0.3) * q * (0.22 + Math.sin(t * 5) * 0.02 + blaze * 0.3 + flash * 0.3))));
    }
  }

  /** Место на орбите (мировые координаты). */
  private spot(out: THREE.Vector3, ang: number, r: number, y: number, tilt = 0, node = 0) {
    return out.set(this.c.x + Math.sin(ang) * r, this.c.y + y * this.headY + Math.sin(ang - node) * Math.sin(tilt) * r, this.c.z + Math.cos(ang) * r);
  }
  /** Вещи, кружащие вокруг героя, и их шлейфы. */
  private circle(geo: THREE.BufferGeometry, mat: THREE.Material, n: number, o: Orbit, tail?: { t: Tails; heads: THREE.Vector3[] }) {
    const sw = new Swarm(geo, mat, n);
    this.free(sw.mesh);
    this.drops.push(() => sw.dispose());
    const [a0, b0] = o.on ?? [0.25, 1];
    this.steps.push(({ t, a, blaze, g }) => {
      const at = (out: THREE.Vector3, i: number, da: number, k: number) => {
        const s = i % 2 ? 1 : -1;
        const ang = a * o.speed + (i / n) * TAU + da;
        const r = o.r * (0.25 + 0.75 * k) * (1 + Math.sin(t * 0.9 + i * 2.4) * 0.05 + blaze * (o.burst ?? 0.12));
        return this.spot(out, ang, r, o.y + Math.sin(t * 1.5 + i * 2.1) * (o.wob ?? 0.05), (o.tilt ?? 0) * s, i * 1.3);
      };
      for (let i = 0; i < n; i++) {
        const k = g(a0 + ((b0 - a0) * 0.5 * i) / n, b0 - (b0 - a0) * 0.5 * (1 - (i + 1) / n));
        at(V, i, 0, k);
        const nose = o.nose ?? 'up';
        if (nose === 'move') {
          at(D, i, Math.sign(o.speed) * 0.08, k).sub(V).normalize();
          Q.setFromRotationMatrix(M.lookAt(D, ZERO, UP));
        } else if (nose === 'throw') {
          at(D, i, Math.sign(o.speed) * 0.08, k).sub(V).normalize();
          Q.setFromRotationMatrix(M.lookAt(D, ZERO, UP)).multiply(Q2.setFromAxisAngle(V2.set(1, 0, 0), a * 6 + i));
        } else if (nose === 'out') Q.setFromAxisAngle(UP, Math.atan2(V.x - this.c.x, V.z - this.c.z));
        else if (nose === 'tumble') Q.setFromEuler(E.set(t * 0.9 + i * 1.7, t * 0.7 + i, i * 2.1));
        else Q.setFromAxisAngle(UP, t * 0.8 + i);
        sw.set(i, V, Q, Math.max(0.0001, (o.size ?? 1) * k * this.k));
        tail?.heads[i].copy(V);
      }
    });
    return sw;
  }

  // -------------------------------------------------------------- воин

  /** Паладин: солнечный нимб, расправленные крылья света и щиты, кружащие вокруг. */
  private paladin() {
    const gold = this.lit(0xffc638, 0xff9a10, 0.5, { metal: 0.6, rough: 0.25 });
    const sun = this.float(this.back, new THREE.Group(), [0, 0.1, 0.12]);
    const rim: [THREE.BufferGeometry, number, V3?, V3?, (number | V3)?][] = [[G.torus(0.42, 0.018, TAU, 8, 56), 0xffffff], [G.torus(0.35, 0.007, TAU, 6, 48), 0xffffff]];
    for (let i = 0; i < 12; i++) rim.push([G.ico(0.026, 1), 0xffffff, [Math.sin((i / 12) * TAU) * 0.385, Math.cos((i / 12) * TAU) * 0.385, 0]]);
    const ring = this.mesh(form('palRing', () => painted(rim)), gold);
    const ray = plate('sunRay2', [[0, 0.24], [0.034, 0.03], [0, -0.02], [-0.034, 0.03]], 0.024, 0.007);
    const rays = this.mesh(form('palRays', () => pieces(Array.from({ length: 24 }, (_, i): Piece => {
      const a = (i / 24) * TAU;
      return [ray, [Math.sin(a) * 0.45, Math.cos(a) * 0.45, 0], [0, 0, -a], i % 2 ? [0.7, 0.5, 1] : i % 4 ? [0.95, 0.95, 1] : [1.2, 1.45, 1], (i % 12) / 12];
    }))), this.stuff('gem', 0xc87808, 0xffc63c, 0xfffbe0, { on: [0.15, 0.75] }));
    const hoop = this.mesh(G.torus(0.56, 0.006, TAU, 5, 64), gold);
    const back = this.spark(0xffd050, 2.1, 0.42);
    back.position.z = -0.06;
    sun.add(ring, rays, hoop, back);
    const light = this.stuff('light', 0xd07808, 0xffc850, 0xfffbe8, { on: [0.05, 0.95], bob: 0.006 });
    const wings = [-1, 1].map((s) => this.float(this.back, this.mesh(wingOfLight(s), light, 3), [s * 0.02, -0.22, -0.02]));
    const kite: Pt[] = [[0, 0.15], [0.055, 0.135], [0.105, 0.11], [0.1, 0.0], [0.06, -0.1], [0, -0.17], [-0.06, -0.1], [-0.1, 0.0], [-0.105, 0.11], [-0.055, 0.135]];
    const shield = form('palKite', () => pieces([[plate('palKite', kite, 0.03, 0.01)], [G.box(0.024, 0.2, 0.024), [0, 0, 0.018]], [G.box(0.12, 0.024, 0.024), [0, 0.045, 0.018]]]));
    this.circle(shield, this.stuff('light', 0xd07808, 0xffc850, 0xffffff, { on: [0, 0.01], op: 1 }), 4, { r: 0.95, y: 0.5, speed: 1.1, wob: 0.03, nose: 'out', size: 1.05 }, this.trail(4, 0.05, 0xb05a00, 0xffb830, 0xfff2c0, { op: 0.75 }));
    this.steps.push(({ t, a, blaze, run, flash, g }) => {
      const k = g(0, 0.5);
      ring.rotation.z = rays.rotation.z = -a * 0.25;
      hoop.rotation.set(Math.sin(a * 0.7) * 0.5, a * 0.9, 0);
      sun.scale.setScalar(Math.max(0.001, k * (1 + Math.sin(t * 2) * 0.02 + blaze * 0.22)));
      back.material.opacity = (0.34 + Math.sin(t * 2) * 0.05 + blaze * 0.35 + flash * 0.5) * k;
      wings.forEach((w, i) => {
        const s = i ? 1 : -1;
        // Рождаются сложенными и расправляются
        const fold = 1 - g(0.3, 1);
        w.rotation.set(0.05 + run * 0.2, s * (0.34 + run * 0.35 - blaze * 0.3 + Math.sin(t * 1.6) * 0.07 + fold * 0.9), s * (Math.sin(t * 1.6 + 0.6) * 0.05 + blaze * 0.24 - run * 0.1 - fold * 0.8));
      });
    });
    this.motes = { rate: 7, colors: [0xffe28a, 0xffc040, 0xfff6d8], size: 0.13, vy: 0.8, r: 0.75, y: [0.2, 1.9], shape: 'star' };
  }

  /** Берсерк: два топора крест-накрест, плащ и плечи из пламени, призрачные топоры кругом. */
  private berserker() {
    const head: Pt[] = [[0.02, 0.07], [0.13, 0.15], [0.24, 0.19], [0.27, 0.06], [0.27, -0.06], [0.24, -0.19], [0.13, -0.15], [0.02, -0.07]];
    const edge: Pt[] = [[0.235, 0.2], [0.275, 0.07], [0.275, -0.07], [0.235, -0.2], [0.265, -0.205], [0.32, -0.07], [0.32, 0.07], [0.265, 0.205]];
    const edges: Piece[] = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(0, 0.58, -0.37 - (s > 0 ? 0.05 : 0));
      g.rotation.z = s * 0.72;
      g.scale.setScalar(1.16);
      g.add(part(G.cyl(0.021, 0.024, 1.35, 8), 0x3a2218, { outline: false }));
      for (const f of [0, Math.PI]) g.add(part(plate('bkAxe', head, 0.05, 0.016), 0x8e7f84, { pos: [0, 0.5, 0], rot: [0, f, 0], metal: 0.55, rough: 0.42, outline: false }));
      g.add(part(G.cyl(0.036, 0.036, 0.17, 8), 0x8a7050, { pos: [0, 0.5, 0], metal: 0.8, rough: 0.3, outline: false }));
      g.add(part(G.cone(0.026, 0.13, 6), 0xb8b0a8, { pos: [0, 0.73, 0], metal: 0.8, rough: 0.3, outline: false }));
      g.add(part(G.sphere(0.036, 8, 6), 0x8a7050, { pos: [0, -0.68, 0], metal: 0.8, rough: 0.3, outline: false }));
      this.solid(this.rig.torso, g);
      for (const f of [0, Math.PI]) {
        M.makeRotationZ(s * 0.72).multiply(new THREE.Matrix4().makeTranslation(0, 0.58, 0)).multiply(new THREE.Matrix4().makeRotationY(f));
        const e = new THREE.Euler().setFromRotationMatrix(M);
        const p = new THREE.Vector3().setFromMatrixPosition(M);
        edges.push([plate('bkEdge', edge, 0.03, 0.008), [p.x, p.y + 0.58, p.z + g.position.z], [e.x, e.y, e.z], 1.19]);
      }
    }
    this.float(this.rig.torso, this.mesh(form('bkEdges', () => pieces(edges)), this.stuff('gem', 0xb01004, 0xff4a18, 0xffe08a, { on: [0, 0.4], blaze: 1.4 })));
    // Плащ из огня: от плеч по спине вниз
    const spots = this.shoulderSpots(0.66);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5 - j; i++) spots.push({ o: this.rig.torso, p: [(i - (4 - j) / 2) * 0.15, 0.72 - j * 0.2, -0.22 - j * 0.06], s: 0.92 - j * 0.16 });
    this.fire('rage', spots);
    this.eyes(0xff3010);
    // Раскалённые топоры летят по кругу, кувыркаясь, как брошенные
    const axe = form('bkGhost', () => pieces([[plate('bkAxe', head, 0.05, 0.016), [0, 0.2, 0], [0, Q90, 0]], [plate('bkEdge', edge, 0.03, 0.008), [0, 0.2, 0], [0, Q90, 0], 1.04], [plate('bkAxe', head, 0.05, 0.016), [0, 0.2, 0], [0, -Q90, 0], [0.55, 0.7, 1]], [G.cyl(0.02, 0.024, 0.7, 6), [0, -0.03, 0]]]));
    this.circle(axe, this.stuff('gem', 0x7a0602, 0xf0300c, 0xffc060, { on: [0, 0.01], blaze: 1 }), 2, { r: 1.02, y: 0.56, speed: 2.2, wob: 0.06, tilt: 0.16, nose: 'throw', size: 0.82, burst: 0.3 }, this.trail(2, 0.12, 0x5a0402, 0xe02a08, 0xff9a40, { torn: 1, op: 0.75 }));
    this.motes = { rate: 9, colors: [0xff5a20, 0xff9a40, 0xd01810], size: 0.12, vy: 1.5, r: 0.5, y: [0.4, 1.4], shape: 'flame' };
  }

  // -------------------------------------------------------------- маг

  /** Повелитель льда: снежинка из льда за головой, ледяные крылья и льдинки на орбите. */
  private frost() {
    const ice = this.stuff('gem', 0x0f56a4, 0x6cc4f2, 0xf4fdff, { on: [0, 0.85], bob: 0.012 });
    const flake = form('frFlake', () => {
      const list: Piece[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const [s, c] = [Math.sin(a), Math.cos(a)];
        list.push([shardGeo(0.034, 0.56, 6, 0), [s * 0.1, c * 0.1, 0], [0, 0, -a], [1, 1, 0.8], 0.1]);
        for (const [d, L, q] of [[0.27, 0.2, 0.3], [0.41, 0.15, 0.55], [0.54, 0.08, 0.8]])
          for (const e of [-1, 1]) list.push([shardGeo(0.02, L, 5, 0), [s * d, c * d, 0], [0, 0, -a - e * 1.0], 1, q]);
        list.push([shardGeo(0.03, 0.15, 5, 0), [Math.sin(a + 0.52) * 0.09, Math.cos(a + 0.52) * 0.09, 0], [0, 0, -a - 0.52], 1, 0]);
      }
      list.push([G.ico(0.085, 0), [0, 0, 0], [0, 0, 0], [1, 1, 0.8]]);
      return pieces(list, true);
    });
    const star = this.float(this.back, this.mesh(flake, ice), [0, 0.2, -0.05]);
    const wing = form('frWing', () => {
      const list: Piece[] = [];
      for (const s of [-1, 1])
        for (let i = 0; i < 7; i++) {
          const t = i / 6;
          const an = 0.72 + t * 1.55;
          const L = 1.08 - Math.abs(t - 0.22) * 0.8;
          list.push([shardGeo(0.075 - t * 0.02, 1, 5, 0.5), [s * (0.14 + Math.sin(t * 2) * 0.05), -0.38 - t * 0.2, -0.04 - i * 0.012], [-0.34 + t * 0.14, 0, -s * an], [1, L, 0.8], t * 0.7]);
          if (i < 5 && DETAIL.level > 1) list.push([shardGeo(0.04, 1, 5, 0.5), [s * (0.16 + t * 0.04), -0.4 - t * 0.2, 0.03], [-0.1, 0, -s * (an + 0.14)], [1, L * 0.52, 0.8], 0.3 + t * 0.7]);
        }
      return pieces(list, true);
    });
    this.float(this.back, this.mesh(wing, ice), [0, 0, -0.02]);
    const halo = this.float(this.back, this.spark(0x7adcff, 1.9, 0.3), [0, 0.15, -0.16]);
    for (const [arm, s] of [[this.rig.armL, -1], [this.rig.armR, 1]] as const)
      this.float(arm, this.mesh(form(`frArm${s}`, () => pieces([[shardGeo(0.055, 0.36), [0, 0.08, 0], [0, 0, -s * 0.3]], [shardGeo(0.045, 0.27), [s * 0.07, 0.06, 0.05], [0.4, 0, -s * 0.8]], [shardGeo(0.04, 0.24), [s * 0.06, 0.05, -0.07], [-0.5, 0, -s * 0.7]], [shardGeo(0.034, 0.2), [-s * 0.05, 0.08, 0.04], [0.35, 0, s * 0.2]]], true)), ice));
    this.eyes(0x6adfff);
    const chip = form('frChip', () => pieces([[shardGeo(0.036, 0.2, 5, 0), [0, 0, 0]], [shardGeo(0.036, 0.1, 5, 0), [0, 0.03, 0], [Math.PI, 0, 0]]], true));
    this.circle(chip, this.stuff('gem', 0x0f56a4, 0x7accf4, 0xffffff, { on: [0, 0.01] }), 6, { r: 0.86, y: 0.55, speed: 1.25, wob: 0.12, tilt: 0.22, nose: 'tumble', burst: 0.35 }, this.trail(6, 0.055, 0x1a6ac0, 0x9adcff, 0xffffff, { op: 0.8, torn: 0.8 }));
    this.steps.push(({ t, a, blaze, flash, g }) => {
      star.rotation.z = a * 0.3;
      star.rotation.x = Math.sin(t * 0.9) * 0.14;
      star.scale.setScalar(1.12 + blaze * 0.3);
      ice.spread = blaze * 0.14;
      halo.material.opacity = (0.26 + Math.sin(t * 2) * 0.05 + blaze * 0.4 + flash * 0.5) * g(0, 0.5);
    });
    this.motes = { rate: 9, colors: [0xffffff, 0xbfeaff, 0x7accff], size: 0.11, vy: -0.45, r: 0.85, y: [0.9, 2.2], shape: 'snow', spin: 1.5 };
  }

  /** Повелитель огня: кольцо живого пламени за спиной и три огненных шара с хвостами. */
  private pyro() {
    const ring = this.float(this.back, volume('plasma', 0xb01a02, 0xff7a14, 0xfff0b0), [0, 0.05, -0.12]);
    this.own(ring.material);
    const u = ring.material.uniforms;
    const back = this.float(this.back, this.spark(0xff7a18, 2.2, 0.3), [0, 0.05, -0.2]);
    const core = this.stuff('rock', 0xe0480a, 0xffa828, 0xfff4c8, { on: [0, 0.01], blaze: 1, tile: 3 });
    const tail = this.trail(3, 0.13, 0xc02a04, 0xff8a1c, 0xfff0a8, { torn: 0.8, add: 0.7 });
    this.circle(form('pyBall', () => pieces([[G.ico(0.085, 1)]], true)), core, 3, { r: 0.92, y: 0.62, speed: 2.0, wob: 0.09, tilt: 0.3, nose: 'tumble', burst: 0.3 }, tail);
    const b = new Blaze(6, 'fire', 1.6);
    b.mesh.matrixAutoUpdate = b.mesh.matrixWorldAutoUpdate = false;
    this.free(b.mesh);
    this.drops.push(() => b.dispose());
    this.fire('fire', this.shoulderSpots(0.36).filter((_, i) => i % 5 < 3));
    this.eyes(0xff9a30);
    this.steps.push(({ t, blaze, flash, g }) => {
      u.uGrow.value = g(0, 0.7);
      u.uHot.value = blaze + flash;
      ring.scale.setScalar(1.18 + blaze * 0.3 + Math.sin(t * 3) * 0.02);
      back.material.opacity = (0.26 + blaze * 0.3 + flash * 0.5) * g(0, 0.4);
      tail.heads.forEach((h, i) => {
        const k = 0.34 * this.k * g(0.3, 0.8);
        b.set(i * 2, h.x, h.y - 0.1, h.z, k);
        b.set(i * 2 + 1, h.x, h.y - 0.06, h.z, k * 0.7);
      });
      b.tick();
    });
    this.motes = { rate: 9, colors: [0xffb040, 0xff6a18, 0xffe080], size: 0.12, vy: 1.4, r: 0.6, y: [0.7, 2.0], shape: 'flame' };
  }

  // -------------------------------------------------------------- лучник

  /** Зоркая стрела: астролябия с делениями за головой, веер световых стрел, стрелы кружат строем. */
  private hawkeye() {
    const gold = this.lit(0xe8d84a, 0x9ab010, 0.5, { metal: 0.6, rough: 0.25 });
    const dial = (r: number, n: number) => form(`hkDial${r}`, () => {
      const l: Parameters<typeof painted>[0] = [[G.torus(r, 0.015, TAU, 6, 64), 0xffffff], [G.torus(r * 0.92, 0.006, TAU, 4, 56), 0xffffff]];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const L = i % 3 ? 0.035 : 0.07;
        l.push([G.box(0.012, L, 0.01), 0xffffff, [Math.sin(a) * (r - L / 2), Math.cos(a) * (r - L / 2), 0], [0, 0, -a]]);
      }
      return painted(l);
    });
    const astro = this.float(this.back, new THREE.Group(), [0, 0.12, -0.08]);
    const rings = [dial(0.5, 36), dial(0.4, 24), dial(0.3, 18)].map((g) => this.mesh(g, gold));
    const lens = this.mesh(form('hkLens', () => pieces([[G.ico(0.07, 1)], ...Array.from({ length: 4 }, (_, i): Piece => [shardGeo(0.022, 0.17, 4, 0), [0, 0, 0], [0, 0, (i / 4) * TAU]])], true)), this.stuff('gem', 0x6a8a08, 0xd8f050, 0xffffff, { on: [0, 0.3] }));
    const halo = this.spark(0xe0ff70, 1.9, 0.26);
    halo.position.z = -0.1;
    astro.add(...rings, lens, halo);
    const bow = plate('hkFl2', [[0.006, 0], [0.05, -0.04], [0.05, 0.1], [0.006, 0.17]], 0.008, 0.002);
    const arrow = (L: number, w = 1): Piece[] => [[G.cyl(0.009 * w, 0.009 * w, L, 6), [0, L / 2, 0]], [shardGeo(0.036 * w, 0.17 * w, 4, 0), [0, L - 0.01, 0], [0, 0, 0], [1, 1, 0.5]], ...[0, 1, 2].map((i): Piece => [bow, [0, 0.0, 0], [0, (i / 3) * TAU, 0], w])];
    const fan = form('hkFan', () => {
      const one = pieces(arrow(0.84, 1.7));
      return pieces([-4, -3, -2, 2, 3, 4].map((i): Piece => [one, [Math.sin(i * 0.33) * 0.32, -0.32 + Math.cos(i * 0.33) * 0.32, -0.05 - Math.abs(i) * 0.02], [-0.3 + Math.abs(i) * 0.05, 0, -i * 0.33], 1, Math.abs(i) / 4]));
    });
    const light = this.stuff('light', 0x4a7a00, 0xc4e62c, 0xfbffd0, { on: [0.1, 0.9], bob: 0.03, op: 1 });
    this.float(this.back, this.mesh(fan, light, 3), [0, 0, 0]);
    const fly = form('hkFly', () => pieces([[pieces(arrow(0.42, 1.2)), [0, 0, -0.2], [Math.PI / 2, 0, 0]]]));
    this.circle(fly, this.stuff('light', 0x4a7a00, 0xc4e62c, 0xfbffd0, { on: [0, 0.01] }), 5, { r: 0.95, y: 0.56, speed: 1.9, wob: 0.08, tilt: 0.28, nose: 'move', burst: 0.35 }, this.trail(5, 0.045, 0x4a7a04, 0xc8ea40, 0xffffff, { torn: 0.3, op: 0.85 }));
    const eye = this.float(this.rig.head, new THREE.Group(), [FACE.archer.eye.x, FACE.archer.eye.y, 0.6]);
    const sight = this.mesh(form('hkSight', () => painted([[G.torus(0.1, 0.007, TAU, 5, 26), 0xffffff], [G.torus(0.055, 0.004, TAU, 4, 18), 0xffffff], ...[0, 1, 2, 3].map((i): [THREE.BufferGeometry, number, V3, V3] => [G.box(0.008, 0.06, 0.008), 0xffffff, [Math.sin((i / 4) * TAU) * 0.115, Math.cos((i / 4) * TAU) * 0.115, 0], [0, 0, -(i / 4) * TAU]])])), gold);
    eye.add(sight, this.spark(0xe8ff80, 0.22, 0.5));
    this.steps.push(({ t, a, blaze, flash, g }) => {
      rings.forEach((r, i) => {
        const k = g(i * 0.12, 0.5 + i * 0.12);
        r.scale.setScalar(Math.max(0.001, k * (1 + blaze * 0.15)));
        r.rotation.set(i ? Math.sin(a * (0.5 + i * 0.2) + i) * 0.75 : 0, i ? a * (i > 1 ? -0.8 : 0.6) : 0, a * (i % 2 ? 0.3 : -0.22));
      });
      lens.rotation.z = a * 0.8;
      light.spread = blaze * 0.2;
      halo.material.opacity = (0.24 + blaze * 0.3 + flash * 0.5) * g(0, 0.4);
      sight.rotation.z = a * 0.8;
      eye.scale.setScalar(Math.max(0.001, g(0, 0.3) * (1 + Math.sin(t * 3) * 0.04 + blaze * 0.6)));
    });
    this.motes = { rate: 5, colors: [0xf4ffb0, 0xd0f060, 0xffffff], size: 0.12, vy: 0.5, r: 0.7, y: [0.6, 2.0], shape: 'star' };
  }

  /** Стрелок бури: грозовая туча над плечами, молнии, ленты ветра. */
  private tempest() {
    const cloud = this.float(this.back, volume('storm', 0x070a16, 0x66738e, 0xcfe8ff), [0, 0.84, 0.0]);
    this.own(cloud.material);
    const u = cloud.material.uniforms;
    const glow = this.float(this.back, this.spark(0x8accff, 1.5, 0), [0, 0.62, 0]);
    const white = this.own(new THREE.MeshBasicMaterial({ color: 0xeaf6ff, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
    const blue = this.own(new THREE.MeshBasicMaterial({ color: 0x3a9aff, side: THREE.DoubleSide, transparent: true, opacity: 0.8, depthWrite: false }));
    const arcs = Array.from({ length: 4 }, (_, i) => {
      const [a, b] = [this.mesh(lineGeo(), blue, 5), this.mesh(lineGeo(), white, 6)];
      a.frustumCulled = b.frustumCulled = false;
      this.drops.push(() => (a.geometry.dispose(), b.geometry.dispose()));
      const g = this.float(this.rig.root, new THREE.Group());
      g.add(a, b);
      return { a, b, g, next: i * 0.35, on: 0 };
    });
    // Ветер вьётся вокруг тела снизу вверх
    const wind = this.trail(3, 0.13, 0x3a6ab0, 0x9accf4, 0xf4fcff, { op: 0.62, torn: 0.7, add: 0.35 });
    this.steps.push(({ a }) => wind.heads.forEach((h, i) => this.spot(h, a * 4.2 + (i / 3) * TAU, 0.62 + 0.18 * Math.sin(a * 0.9 + i * 2), 0.55 + 0.32 * Math.sin(a * 0.75 + i * 2.1))));
    this.eyes(0x7accff);
    const [v1, v2] = [new THREE.Vector3(), new THREE.Vector3()];
    let fl = 0;
    this.steps.push(({ t, dt, blaze, flash, g }) => {
      const k = g(0, 0.8);
      u.uGrow.value = k;
      cloud.scale.setScalar(0.98 * (0.4 + 0.6 * k) * (1 + blaze * 0.3));
      cloud.position.x = Math.sin(t * 0.7) * 0.06;
      fl = Math.max(0, fl - dt * 4.5);
      u.uBolt.value.w = fl * (0.7 + 0.3 * Math.sin(t * 60)) + flash;
      u.uHot.value = blaze * 0.6;
      glow.material.opacity = fl * 0.5 * k;
      const top = this.back.position.y + 0.62;
      for (const [i, q] of arcs.entries()) {
        q.next -= dt * (1 + blaze * 4 + flash * 6);
        if (q.next < 0 && k > 0.5) {
          q.next = 0.4 + R() * 0.9;
          q.on = 0.17;
          const W = i ? 0.016 : 0.026;
          if (!i) {
            // Из тучи в землю рядом с героем
            v1.set((R() - 0.5) * 0.7, top, this.back.position.z + (R() - 0.5) * 0.3);
            v2.set(v1.x + (R() - 0.5) * 0.9, 0.04, v1.z - R() * 0.4);
            fl = 1;
            u.uBolt.value.set(v1.x, -0.1, 0.1, 1);
          } else if (i === 1) {
            // Внутри тучи, от клуба к клубу
            v1.set(-0.3 - R() * 0.25, top + 0.1 + R() * 0.2, this.back.position.z + 0.45);
            v2.set(0.3 + R() * 0.25, top + 0.05 + R() * 0.2, this.back.position.z + 0.45);
            fl = Math.max(fl, 0.7);
            u.uBolt.value.set(R() - 0.5, 0, 0.1, 1);
          } else {
            const a = R() * TAU;
            v1.set(Math.sin(a) * 0.38, 0.4 + R() * 0.5, Math.cos(a) * 0.38);
            v2.set(Math.sin(a + 0.9) * 0.45, 1 + R() * 0.5, Math.cos(a + 0.9) * 0.45);
          }
          arcLine(q.a.geometry, v1, v2, W * 1.7, i ? 0.24 : 0.36);
          const [p, s] = [q.b.geometry.attributes.position as THREE.BufferAttribute, q.a.geometry.attributes.position as THREE.BufferAttribute];
          for (let j = 0; j <= ZIG; j++) {
            const m = (s.getX(j * 2) + s.getX(j * 2 + 1)) / 2;
            const w = W * 0.55 * (1 - (j / ZIG) * 0.75);
            p.setXYZ(j * 2, m - w, s.getY(j * 2), s.getZ(j * 2));
            p.setXYZ(j * 2 + 1, m + w, s.getY(j * 2), s.getZ(j * 2));
          }
          p.needsUpdate = true;
        }
        q.on -= dt;
        q.g.visible = q.on > 0 && (q.on > 0.1 || q.on < 0.06);
      }
    });
    this.motes = { rate: 6, colors: [0x8ad0ff, 0xffffff, 0x4aa0ff], size: 0.11, vy: 1.1, r: 0.6, y: [0.3, 1.8], shape: 'zap' };
  }

  // -------------------------------------------------------------- вороний клинок

  /** Владыка бездны: настоящая чёрная дыра за спиной; осколки вокруг неё затягивает по спирали. */
  private voidlord() {
    const hole = this.float(this.back, volume('hole', 0x2c0668, 0x9a3cff, 0xf0d4ff), [0, 0.3, -0.3]);
    this.own(hole.material);
    const u = hole.material.uniforms;
    // Осколки срываются в дыру: их путь — спираль в плоскости диска, у края они вытягиваются
    const N = 7;
    const dark = this.stuff('gem', 0x0c0320, 0x5a22b8, 0xe2b8ff, { on: [0, 0.01], blaze: 1.2 });
    const chip = form('vdChip', () => pieces([[shardGeo(0.045, 0.17, 5, 0.3), [0, 0, -0.05], [Math.PI / 2, 0, 0]], [shardGeo(0.045, 0.09, 5, 0), [0, 0, -0.04], [Q90, 0, 0]]], true));
    const sw = new Swarm(chip, dark, N);
    this.free(sw.mesh);
    this.drops.push(() => sw.dispose());
    const tail = this.trail(N, 0.07, 0x22054e, 0x8a38f0, 0xf0d8ff, { torn: 0.7, op: 0.9 });
    const life = Array.from({ length: N }, (_, i) => i / N);
    const [ax, ay, az, o] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const ang = life.map((_, i) => i * 2.4);
    const prev = life.map(() => new THREE.Vector3());
    let up = 0;
    this.steps.push(({ t, dt, blaze, run, wings, flash, g }) => {
      const k = g(0, 0.75);
      // Над раскрытыми крыльями дыра поднимается и становится меньше: спину и крылья должно быть видно
      up += ((wings ? 1 : 0) - up) * (1 - Math.exp(-dt * 4));
      hole.position.set(0, 0.3 + up * 0.3, -0.3 - up * 0.1);
      u.uGrow.value = k;
      u.uHot.value = blaze + flash;
      hole.scale.setScalar(Math.max(0.001, (1.18 - up * 0.28) * (0.15 + 0.85 * k) * (1 + Math.sin(t * 1.7) * 0.02 + blaze * 0.35)));
      // Диск медленно кренится, как волчок
      hole.rotation.set(0.42 - run * 0.1 + Math.sin(t * 0.45) * 0.1, 0, 0.3 + Math.cos(t * 0.37) * 0.12);
      hole.updateWorldMatrix(true, false);
      hole.matrixWorld.extractBasis(ax, ay, az);
      o.setFromMatrixPosition(hole.matrixWorld);
      const S = ax.length();
      ax.normalize();
      ay.normalize();
      az.normalize();
      for (let i = 0; i < N; i++) {
        life[i] += dt * (0.13 + blaze * 0.35) * (0.8 + (i % 3) * 0.15);
        const fresh = life[i] >= 1;
        if (fresh) {
          life[i] -= 1;
          ang[i] = R() * TAU;
        }
        const w = life[i];
        const r = S * (0.2 + 1.02 * Math.pow(1 - w, 0.75));
        ang[i] -= (dt * 0.95 * S) / Math.pow(r, 1.4);
        const h = Math.sin(i * 2.1 + t * 0.6) * 0.2 * (1 - w);
        V.copy(o).addScaledVector(ax, Math.cos(ang[i]) * r).addScaledVector(az, Math.sin(ang[i]) * r).addScaledVector(ay, h);
        D.copy(V).sub(prev[i]);
        if (D.lengthSq() > 1e-7) Q.setFromRotationMatrix(M.lookAt(D.normalize(), ZERO, UP));
        prev[i].copy(V);
        const s = Math.min(1, w * 9) * (1 - THREE.MathUtils.smoothstep(w, 0.82, 1)) * g(0.35, 1) * this.k;
        sw.set(i, V, Q, Math.max(0.0001, s * (1 - w * 0.45)), 1 + w * w * 3);
        tail.heads[i].copy(V);
        if (fresh) tail.t.restart(i, V);
      }
    });
    this.eyes(0xb05aff);
    this.motes = { rate: 8, colors: [0xb05aff, 0x6a1ad8, 0xe8c0ff], size: 0.12, vy: 0.5, r: 0.8, y: [0.2, 1.9], shape: 'wisp' };
  }

  /** Предвестник: парящие перья-клинки за плечами, синее пламя и два призрачных ворона. */
  private avenger() {
    const blade: Pt[] = [[-0.035, 0], [0.035, 0], [0.075, 0.2], [0.085, 0.5], [0.04, 0.86], [-0.02, 1.02], [-0.05, 0.62], [-0.06, 0.25]];
    const edge: Pt[] = [[0.03, 0.0], [0.055, 0.02], [0.105, 0.2], [0.115, 0.5], [0.07, 0.87], [-0.02, 1.06], [0.04, 0.84], [0.085, 0.5], [0.075, 0.2]];
    const lay = (geo: THREE.BufferGeometry) => {
      const list: Piece[] = [];
      for (const s of [-1, 1])
        for (let i = 0; i < 5; i++) {
          const t = i / 4;
          list.push([geo, [s * (0.17 + t * 0.12), -0.36 - t * 0.16, -0.06 - i * 0.035], [-0.3 + t * 0.12, s * 0.35, -s * (0.55 + t * 1.75)], [s * (1.35 - t * 0.25), 1.12 - Math.abs(t - 0.2) * 0.55, 1.2], t * 0.8]);
        }
      return pieces(list);
    };
    const steel = this.stuff('gem', 0x121a30, 0x465c8e, 0xa8c4ff, { on: [0, 0.8], bob: 0.02, blaze: 0.5 });
    const glow = this.stuff('light', 0x0a2ae0, 0x2f7aff, 0xd8e8ff, { on: [0.15, 0.95], bob: 0.02, blaze: 1.4 });
    this.float(this.back, this.mesh(form('avSteel', () => lay(plate('avBlade', blade, 0.034, 0.011))), steel));
    this.float(this.back, this.mesh(form('avGlow', () => lay(plate('avEdge2', edge, 0.02, 0.006))), glow, 3));
    const spots = this.shoulderSpots(0.55);
    for (let i = 0; i < 5; i++) spots.push({ o: this.rig.torso, p: [(i - 2) * 0.13, 0.64, -0.24], s: 0.5 });
    this.fire('raven', spots);
    this.eyes(0x6aa0ff);
    const bird = this.stuff('light', 0x0a22c0, 0x2a74ff, 0xcfe2ff, { on: [0, 0.01], flap: 8.5, blaze: 1 });
    this.circle(birdGeo((l, w) => featherGeo(l, w, 0.08, 3)), bird, 2, { r: 1.12, y: 0.86, speed: 1.35, wob: 0.09, tilt: 0.24, nose: 'move', size: 0.95, burst: 0.3, on: [0.4, 1] }, this.trail(2, 0.12, 0x0a1e9a, 0x3a80ff, 0xe0eeff, { torn: 0.9, on: [0.5, 1] }));
    this.steps.push(({ blaze }) => (steel.spread = glow.spread = blaze * 0.2));
    this.motes = { rate: 9, colors: [0x5a92ff, 0x2a52d8, 0xd8e6ff], size: 0.12, vy: 1.4, r: 0.55, y: [0.5, 1.7], shape: 'flame' };
  }

  // -------------------------------------------------------------- призыватель

  /** Вожак духов: за плечами встаёт дух огромного волка, малый волк бежит кругом, вьются огоньки. */
  private wildcaller() {
    const spirit = this.stuff('light', 0x04485c, 0x1fb8a8, 0xa8fff0, { on: [0, 0.8], op: 0.95, cut: [0, 0.85, 0.9, -1.12], blaze: 0.7, tile: 1.6 });
    const big = this.float(this.back, this.mesh(form('wcBust', () => plain(wolfFrame(3), [0, 0.7, 0.2])), spirit, 3), [0, -0.85, -0.95]);
    big.scale.setScalar(1.35);
    const seen = [-1, 1].map((s) => {
      const e = this.spark(0xd8fff4, 0.3, 0.9);
      // Глаза духа — на морде большого волка
      e.position.set(s * 0.062, 1.215, 0.93);
      // Сзади сквозь прозрачную голову глаз не видно
      e.onBeforeRender = (_r, _s, cam) => {
        D.setFromMatrixPosition(cam.matrixWorld).sub(V2.setFromMatrixPosition(e.matrixWorld)).normalize();
        e.material.opacity = clamp(D.dot(V2.setFromMatrixColumn(big.matrixWorld, 2).normalize()) * 2.2 + 0.6, 0, 0.9);
      };
      big.add(e);
      return e;
    });
    const wolf = this.mesh(wolfFrame(0), this.lit(0xffffff, 0x17a89c, 0.6, { rough: 0.5, vc: true }));
    this.float(this.rig.root, wolf);
    const wake = this.trail(1, 0.3, 0x0a6a6a, 0x30d8c0, 0xe0fff4, { op: 0.65, torn: 1, add: 0.4 });
    const wisps = this.trail(3, 0.08, 0x0a7a78, 0x4af0d4, 0xffffff, { op: 0.95, torn: 0.6 });
    const orbs = wisps.heads.map(() => this.free(this.spark(0x9affec, 0.34, 0.9)));
    // Волчьи черепа-оплечья: морды смотрят в стороны
    const bone = 0xe8e2cc;
    for (const [arm, s] of [[this.rig.armL, -1], [this.rig.armR, 1]] as const) {
      const g = new THREE.Group();
      g.position.set(s * 0.09, 0.14, 0.02);
      g.rotation.set(0.25, s * 0.75, 0);
      g.add(part(G.sphere(0.1, 14, 10), bone, { scale: [0.95, 0.85, 1.1], outline: false }));
      g.add(part(G.cone(0.066, 0.2, 10), bone, { pos: [0, -0.025, 0.14], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.75], outline: false }));
      for (const q of [-1, 1]) {
        g.add(part(G.cone(0.022, 0.1, 6), bone, { pos: [q * 0.055, 0.1, -0.03], rot: [-0.4, 0, -q * 0.3], outline: false }));
        g.add(part(G.sphere(0.027, 8, 6), 0x1a2a2a, { pos: [q * 0.042, 0.02, 0.085], outline: false }));
        g.add(part(G.cone(0.01, 0.045, 5), 0xfffaf0, { pos: [q * 0.028, -0.07, 0.2], rot: [Math.PI, 0, 0], outline: false }));
        const h = new THREE.Vector3(q * 0.042, 0.02, 0.105).applyEuler(g.rotation).add(g.position);
        this.float(arm, this.spark(0x4affe0, 0.11, 0.9), [h.x, h.y, h.z]);
      }
      this.solid(arm, g);
    }
    this.eyes(0x5affe0);
    this.steps.push(({ t, a, blaze, flash, g }) => {
      // Дух дышит, водит мордой и подаётся вперёд, когда хозяин зовёт
      big.rotation.set(0.1 + Math.sin(t * 1.1) * 0.03 - blaze * 0.12, Math.sin(t * 0.55) * 0.16, 0);
      big.position.set(0, -0.85 + Math.sin(t * 1.4) * 0.03 + blaze * 0.12 - (1 - g(0, 0.8)) * 0.6, -0.95 + blaze * 0.25);
      seen.forEach((e) => e.scale.setScalar(Math.max(0.001, (0.13 + Math.sin(t * 4) * 0.012 + blaze * 0.12 + flash * 0.2) * g(0.4, 0.8))));
      // Малый волк — кругом по земле
      const k = g(0.45, 1);
      this.spot(V, a * 1.7, 1.1, 0);
      wolf.position.copy(V).sub(this.c);
      wolf.position.applyAxisAngle(UP, -this.rig.root.rotation.y);
      wolf.position.y = 0.02;
      wolf.rotation.y = a * 1.7 + Math.PI / 2 - this.rig.root.rotation.y;
      wolf.scale.setScalar(Math.max(0.001, 0.5 * k));
      wolf.geometry = wolfFrame(Math.floor(((t * 1.35) % 1) * 16));
      wake.heads[0].copy(V).setY(this.c.y + 0.42);
      wisps.heads.forEach((h, i) => {
        this.spot(h, -a * (1.5 + i * 0.22) + i * 2.1, 0.72 + 0.12 * Math.sin(t * 1.3 + i), 0.62 + 0.26 * Math.sin(t * 0.9 + i * 2.2));
        orbs[i].position.copy(h).sub(this.c).applyAxisAngle(UP, -this.rig.root.rotation.y);
        orbs[i].scale.setScalar(Math.max(0.001, 0.32 * g(0.3, 0.8) * this.k));
      });
    });
    this.motes = { rate: 6, colors: [0x7affe8, 0x2ac8b0, 0xffffff], size: 0.12, vy: 0.7, r: 0.9, y: [0.1, 1.7], shape: 'wisp' };
  }

  /** Хранитель рощи: живые ветви с листвой и цветами за плечами, бабочки и листья на ветру. */
  private grove() {
    const wood = form('gvWood', () => {
      const list: Piece[] = [];
      const limb = (key: string, pts: V3[], r0: number, r1: number, order: number) => {
        const o = pts[0];
        list.push([tube(key, pts.map(([x, y, z]): V3 => [x - o[0], y - o[1], z - o[2]]), r0, r1, 7, 22), o, [0, 0, 0], 1, order]);
      };
      for (const s of [-1, 1]) {
        limb(`gwA${s}`, [[s * 0.05, -0.72, 0.16], [s * 0.2, -0.42, -0.04], [s * 0.46, -0.1, -0.08], [s * 0.58, 0.28, 0.0], [s * 0.5, 0.66, 0.06]], 0.062, 0.013, 0);
        limb(`gwB${s}`, [[s * 0.38, -0.2, -0.07], [s * 0.66, -0.06, -0.08], [s * 0.88, 0.2, 0.0], [s * 0.93, 0.4, 0.04]], 0.036, 0.01, 0.4);
        limb(`gwC${s}`, [[s * 0.55, 0.12, -0.04], [s * 0.4, 0.32, -0.14], [s * 0.27, 0.6, -0.12]], 0.03, 0.009, 0.5);
        limb(`gwD${s}`, [[s * 0.16, -0.5, 0.0], [s * 0.34, -0.62, -0.1], [s * 0.58, -0.6, -0.12], [s * 0.7, -0.46, -0.08]], 0.028, 0.008, 0.45);
        // Вьюнок обвивает ветвь
        limb(`gwE${s}`, Array.from({ length: 10 }, (_, i): V3 => {
          const t = i / 9;
          return [s * (0.08 + 0.46 * Math.sin(t * 1.5)) + Math.cos(i * 2.2) * 0.06, -0.7 + t * 1.15, 0.12 - 0.16 * Math.sin(t * 2.4) + Math.sin(i * 2.2) * 0.06];
        }), 0.013, 0.006, 0.6);
      }
      return pieces(list);
    });
    const tree = this.float(this.back, this.mesh(wood, this.stuff('rock', 0x6a4526, 0x9ad830, 0xf0ff9a, { on: [0, 0.6], blaze: 1.2 })));
    const balls: [number, number, number, number][] = [];
    for (const s of [-1, 1]) balls.push([s * 0.5, 0.68, 0.05, 0.17], [s * 0.92, 0.42, 0.04, 0.16], [s * 0.27, 0.62, -0.12, 0.14], [s * 0.6, 0.2, -0.03, 0.13], [s * 0.72, -0.44, -0.08, 0.13], [s * 0.4, 0.0, -0.1, 0.1]);
    const leaves = this.mesh(form('gvLeaves', () => leafCards(balls, 120, 0.2, 7)), this.own(leafy(new THREE.MeshStandardMaterial({ map: leafCardTex(), alphaTest: 0.42, color: 0xa8dc62, vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, emissive: 0x3a7a14, emissiveIntensity: 0.3 }))));
    tree.add(leaves);
    // Цветы раскрываются последними и светятся
    const bloom = form('gvBloom', () => {
      const petal = plate('gvPetal', [[0, 0], [0.026, 0.03], [0.024, 0.062], [0, 0.076], [-0.024, 0.062], [-0.026, 0.03]], 0.008, 0.003);
      const one = pieces([...Array.from({ length: 6 }, (_, i): Piece => [petal, [0, 0, 0], [-0.5, 0, (i / 6) * TAU]]), [G.sphere(0.018, 8, 6), [0, 0, 0.012]]]);
      return pieces(balls.flatMap(([x, y, z, r], i): Piece[] => [[one, [x + r * 0.2, y + r * 0.35, z + r * 0.9], [-0.2, x * 0.5, i], 1.25, 0.2 + (i % 5) * 0.15], [one, [x - r * 0.7, y - r * 0.1, z + r * 0.6], [-0.1, x * 0.6 - 0.4, i * 2], 0.9, 0.3 + (i % 4) * 0.2], [one, [x + r * 0.3, y + r * 0.5, z - r * 0.8], [0.2, Math.PI, i], 1.1, 0.4]]));
    });
    tree.add(this.mesh(bloom, this.stuff('light', 0xd03a80, 0xff8abc, 0xfff0d0, { on: [0.55, 1], op: 1, blaze: 1 }), 3));
    const fly = this.stuff('light', 0x2a8a10, 0x9ee02a, 0xf0ffa0, { on: [0, 0.01], flap: 13, blaze: 0.6, op: 1 });
    this.circle(moth(), fly, 5, { r: 0.92, y: 0.72, speed: 0.95, wob: 0.17, tilt: 0.3, nose: 'move', size: 0.95, on: [0.5, 1] }, this.trail(5, 0.035, 0x3a8a14, 0xb8f060, 0xffffd8, { op: 0.7, torn: 0.9, on: [0.6, 1] }));
    const leaf = form('gvLeaf2', () => pieces([[plate('gvLeaf', [[0, 0.12], [0.045, 0.04], [0.035, -0.05], [0, -0.1], [-0.035, -0.05], [-0.045, 0.04]], 0.008, 0.002)]]));
    this.circle(leaf, this.stuff('gem', 0x2a6a10, 0x86d236, 0xe6ff9a, { on: [0, 0.01], blaze: 0.4 }), 9, { r: 1.02, y: 0.42, speed: 1.5, wob: 0.3, nose: 'tumble', size: 0.8, burst: 0.3 });
    this.steps.push(({ t, blaze, g }) => {
      leaves.scale.setScalar(Math.max(0.001, g(0.35, 0.95)));
      tree.rotation.z = Math.sin(t * 0.9) * 0.025;
      tree.scale.setScalar(1 + blaze * 0.12);
    });
    this.motes = { rate: 6, colors: [0xc8ff7a, 0x8ae04a, 0xfff6c0, 0xffb0d0], size: 0.12, vy: 0.4, r: 0.9, y: [0.2, 2.1], shape: 'leaf', spin: 2 };
  }

  // -------------------------------------------------------------- оборотень

  /** Вожак луны: полная луна с кратерами в серебряном полумесяце, созвездие вокруг. */
  private alpha() {
    const sky = this.float(this.back, new THREE.Group(), [0, 0.42, -0.2]);
    const moon = this.mesh(form('alMoonBall', () => pieces([[new THREE.SphereGeometry(0.43, 40, 28)]])), this.stuff('moon', 0x16244e, 0x8ea6d2, 0xf2f7ff, { on: [0, 0.6], blaze: 0.5 }));
    const horn = (r0: number, r1: number, off: number, span: number): Pt[] => {
      const n = 30;
      const arc = (r: number, dy: number, i: number): Pt => [Math.sin(-span + (i / n) * span * 2) * r, -Math.cos(-span + (i / n) * span * 2) * r + dy];
      return [...Array.from({ length: n + 1 }, (_, i) => arc(r0, 0, i)), ...Array.from({ length: n + 1 }, (_, i) => arc(r1, off, n - i))];
    };
    const silver = this.lit(0xc8d8f4, 0x3a64b8, 0.35, { metal: 0.75, rough: 0.24 });
    const cradle = this.mesh(form('alCradle', () => painted([[plate('alHorn', horn(0.62, 0.52, 0.085, 2.35), 0.085, 0.04), 0xffffff], [plate('alHorn2', horn(0.7, 0.684, 0.012, 2.0), 0.024, 0.008), 0xffffff], ...[-3, -2, -1, 0, 1, 2, 3].map((i): [THREE.BufferGeometry, number, V3, V3] => [shardGeo(0.026, i ? 0.11 : 0.2, 4, 0), 0xffffff, [Math.sin(i * 0.36) * 0.69, -Math.cos(i * 0.36) * 0.69, 0], [0, 0, Math.PI + i * 0.36]])])), silver);
    const halo = this.spark(0x9accff, 2.5, 0.42);
    halo.position.z = -0.12;
    sky.add(moon, cradle, halo);
    const star = form('alStar3', () => pieces([[shardGeo(0.03, 0.12, 4, 0)], [shardGeo(0.03, 0.12, 4, 0), [0, 0.03, 0], [Math.PI, 0, 0]], [shardGeo(0.022, 0.07, 4, 0), [0, 0.015, 0], [0, 0, Math.PI / 2]], [shardGeo(0.022, 0.07, 4, 0), [0, 0.015, 0], [0, 0, Q90]]], true));
    this.circle(star, this.stuff('gem', 0x5a88e0, 0xdcecff, 0xffffff, { on: [0, 0.01], blaze: 1 }), 7, { r: 1.0, y: 0.68, speed: 0.85, wob: 0.14, tilt: 0.34, nose: 'up', burst: 0.2 }, this.trail(7, 0.035, 0x2a58c0, 0x9ac4ff, 0xffffff, { op: 0.8, torn: 0.3 }));
    this.steps.push(({ t, blaze, flash, g }) => {
      moon.rotation.y = t * 0.16;
      const c = g(0.25, 0.95);
      cradle.scale.setScalar(Math.max(0.001, c));
      cradle.rotation.set(0, Math.sin(t * 0.5) * 0.3 + (1 - c) * 3, Math.sin(t * 0.6) * 0.14);
      sky.scale.setScalar(1 + blaze * 0.35);
      halo.material.opacity = (0.36 + Math.sin(t * 1.6) * 0.06 + blaze * 0.4 + flash * 0.4) * g(0, 0.5);
    });
    this.motes = { rate: 6, colors: [0xdceeff, 0x9accff, 0xffffff], size: 0.12, vy: 0.4, r: 0.9, y: [0.2, 2.2], shape: 'star' };
  }

  /** Кровавый клык: пасть из клыков-кристаллов за плечами, гребень по хребту, ленты живой крови. */
  private bloodfang() {
    const cr = this.stuff('gem', 0x2a0006, 0xb80e1e, 0xff9a90, { on: [0, 0.8], blaze: 1.4 });
    const spine: Piece[] = [];
    for (let i = 0; i < 6; i++) {
      const y = 0.86 - i * 0.14;
      const L = [0.3, 0.4, 0.44, 0.38, 0.3, 0.22][i];
      const z = -0.24 - Math.sin(i * 0.6) * 0.05;
      spine.push([shardGeo(0.05, 0.4), [0, y, z], [-1.0 - i * 0.12, 0, 0], [1, L / 0.4, 1], i / 8]);
      if (i < 5) for (const s of [-1, 1]) spine.push([shardGeo(0.05, 0.4), [s * 0.12, y - 0.05, z + 0.02], [-0.95 - i * 0.1, 0, -s * 0.55], [0.7, (L / 0.4) * 0.66, 0.7], i / 8 + 0.1]);
    }
    this.float(this.rig.torso, this.mesh(form('bfSpine', () => pieces(spine, true)), cr));
    for (const [arm, s] of [[this.rig.armL, -1], [this.rig.armR, 1]] as const) this.float(arm, this.mesh(form(`bfArm${s}`, () => pieces([[shardGeo(0.048, 0.36), [s * 0.04, 0.1, -0.03], [-0.25, 0, -s * 0.5]], [shardGeo(0.038, 0.26), [s * 0.08, 0.06, 0.06], [0.35, 0, -s * 0.95]], [shardGeo(0.034, 0.22), [s * 0.08, 0.04, -0.1], [-0.7, 0, -s * 0.9]]], true)), cr));
    // Клыки-рёбра: выходят из-за спины и загибаются вперёд, как раскрытая пасть; от умения смыкаются
    const ribs = [-1, 1].map((s) => this.float(this.back, this.mesh(form(`bfRibs${s}`, () => {
      const list: Piece[] = [];
      for (let i = 0; i < 4; i++) {
        const L = [1.05, 1.12, 0.92, 0.66][i];
        list.push([fangHorn(0.085, 1, 1.5), [s * (0.08 + i * 0.012), -0.3 - i * 0.17, 0.02], [-0.5 + i * 0.1, s * (0.75 - i * 0.05), -s * (0.42 + i * 0.4)], [1 - i * 0.1, L, L], i / 5]);
        // Зубцы по спинке клыка
        if (i < 3) list.push([shardGeo(0.036, 0.16, 5, 0.5), [s * (0.2 + i * 0.09), 0.02 - i * 0.2, -0.13], [-0.9, 0, -s * (0.7 + i * 0.35)], 1, 0.4 + i / 6]);
      }
      return pieces(list);
    }), cr), [0, 0.06, 0.02]));
    const drop = this.stuff('gem', 0x4a0008, 0xe01828, 0xffc0b8, { on: [0, 0.01], blaze: 1 });
    const blood = this.trail(3, 0.1, 0x3a0006, 0xc01020, 0xff7a70, { add: 0.1, torn: 0.35, op: 1 });
    this.steps.push(({ a }) => blood.heads.forEach((h, i) => this.spot(h, a * 2.5 + (i / 3) * TAU, 0.86 + 0.06 * Math.sin(a * 2 + i), 0.52 + 0.2 * Math.sin(a * 1.3 + i * 2.1), 0.25, i)));
    this.circle(form('bfDrop', () => pieces([[G.sphere(0.045, 10, 8)], [G.cone(0.038, 0.12, 10), [0, 0, -0.07], [Q90, 0, 0]]])), drop, 8, { r: 0.95, y: 0.52, speed: 2.1, wob: 0.16, tilt: 0.25, nose: 'move', burst: 0.35 });
    const mist = this.float(this.rig.root, this.spark(0xb00818, 2.2, 0.22, false), [0, 0.6, 0]);
    this.steps.push(({ t, blaze, flash, g }) => {
      const beat = Math.max(0, Math.sin(t * 2.6)) ** 4;
      cr.hot = blaze * 1.4 + flash + beat * 0.35;
      ribs.forEach((r, i) => {
        const q = i ? 1 : -1;
        r.rotation.set(0, q * (Math.sin(t * 1.3) * 0.05 - blaze * 0.45 + (1 - g(0.3, 1)) * 0.5), q * (Math.sin(t * 1.3 + 0.7) * 0.03 + blaze * 0.18));
      });
      mist.material.opacity = (0.18 + Math.sin(t * 1.8) * 0.04 + blaze * 0.2) * g(0, 0.4);
    });
    this.motes = { rate: 6, colors: [0xff3040, 0xa00814], size: 0.11, vy: 0.9, r: 0.6, y: [0.3, 1.8], shape: 'drop' };
  }

  // -------------------------------------------------------------- гном

  /** Канонир: ракетный ранец с шестернями и трубами, маленькие ракеты носятся вокруг. */
  private gunner() {
    const [brass, iron, red] = [0xc8923a, 0x4a4a52, 0xc8322a];
    const metal = { metal: 0.75, rough: 0.35, outline: false } as const;
    const T = this.rig.torso;
    this.solid(T, part(G.box(0.46, 0.4, 0.14), 0x5a3a22, { pos: [0, 0.45, -0.42], outline: false }));
    for (const y of [0.32, 0.58]) this.solid(T, part(G.box(0.5, 0.05, 0.17), brass, { pos: [0, y, -0.42], ...metal }));
    // Котёл и две трубы
    this.solid(T, part(G.capsule(0.15, 0.24), brass, { pos: [0, 0.5, -0.56], ...metal }));
    for (const y of [0.38, 0.5, 0.62]) this.solid(T, part(G.torus(0.153, 0.012, TAU, 6, 26), iron, { pos: [0, y, -0.56], rot: [Math.PI / 2, 0, 0], ...metal }));
    for (const s of [-1, 1]) {
      this.solid(T, part(tube(`gnPipe${s}`, [[s * 0.1, 0.62, -0.58], [s * 0.13, 0.82, -0.62], [s * 0.1, 1.05, -0.6], [s * 0.1, 1.24, -0.6]], 0.036, 0.036, 8, 16), 0x7a5a34, { ...metal }));
      this.solid(T, part(G.cyl(0.06, 0.042, 0.1, 12), brass, { pos: [s * 0.1, 1.27, -0.6], ...metal }));
    }
    const rocket = form('gnRocket', () => {
      const fin = plate('rkFin', [[0.08, 0.02], [0.26, -0.16], [0.26, -0.28], [0.08, -0.2]], 0.02, 0.004);
      return painted([[G.cyl(0.11, 0.12, 0.5, 12), brass, [0, 0, 0], [Math.PI / 2, 0, 0]], [G.cone(0.12, 0.26, 12), red, [0, 0, 0.38], [Math.PI / 2, 0, 0]], [G.cyl(0.126, 0.126, 0.05, 12), 0xf0e2c0, [0, 0, 0.2], [Math.PI / 2, 0, 0]], [G.cyl(0.126, 0.126, 0.04, 12), iron, [0, 0, -0.1], [Math.PI / 2, 0, 0]], [G.cyl(0.08, 0.12, 0.1, 10), 0x3a3a42, [0, 0, -0.3], [Math.PI / 2, 0, 0]], ...Array.from({ length: 4 }, (_, i): [THREE.BufferGeometry, number, V3, V3] => [fin, red, [0, 0, -0.04], [Math.PI / 2, (i / 4) * TAU + 0.785, 0]])]);
    });
    const paint = this.lit(0xffffff, 0x000000, 0, { metal: 0.45, rough: 0.35, vc: true });
    const pods = [-1, 1].map((s) => {
      const g = this.float(T, new THREE.Group(), [s * 0.34, 0.76, -0.46], [-0.22, 0, -s * 0.24]);
      const pod = form('gnPod', () => {
        const l: Parameters<typeof painted>[0] = [[plate('gnPod2', [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.16], [-0.2, 0.16]], 0.24, 0.02), iron]];
        for (const y of [-0.15, 0.11]) l.push([G.box(0.44, 0.045, 0.28), brass, [0, y, 0]]);
        for (const x of [-0.17, 0.17]) for (const z of [-0.142, 0.142]) l.push([G.sphere(0.018, 6, 5), 0xf0d080, [x, 0.11, z]], [G.sphere(0.018, 6, 5), 0xf0d080, [x, -0.15, z]]);
        for (let i = 0; i < 4; i++) l.push([rocket, 0xffffff, [i % 2 ? 0.095 : -0.095, 0.22, i > 1 ? 0.062 : -0.062], [Q90, 0, 0], 0.74]);
        return paintedKeep(l);
      });
      g.add(this.mesh(pod, paint));
      return g;
    });
    // Шестерни крутятся в зацеплении
    const gear = form('gnGear', () => {
      const l: Parameters<typeof painted>[0] = [[G.torus(0.105, 0.024, TAU, 6, 28), brass], [G.cyl(0.03, 0.03, 0.05, 10), 0xe8c070, [0, 0, 0], [Math.PI / 2, 0, 0]]];
      for (let i = 0; i < 5; i++) l.push([G.box(0.02, 0.19, 0.022), brass, [0, 0, 0], [0, 0, (i / 5) * Math.PI]]);
      for (let i = 0; i < 12; i++) l.push([G.box(0.03, 0.042, 0.034), 0xe0ac50, [Math.sin((i / 12) * TAU) * 0.142, Math.cos((i / 12) * TAU) * 0.142, 0], [0, 0, (-i / 12) * TAU]]);
      return painted(l);
    });
    const gears = ([[0, 0.46, -0.745, 1.15], [0.24, 0.62, -0.72, 0.8], [-0.23, 0.32, -0.72, 0.7]] as const).map(([x, y, z, s]) => {
      const m = this.float(T, this.mesh(gear, paint), [x, y, z], [0.05, 0, 0]);
      m.userData.s = s;
      return m;
    });
    const tips = pods.map((_, i) => this.float(T, this.spark(0xffc050, 0.3, 0.8), [(i ? 1 : -1) * 0.46, 1.24, -0.58]));
    const tail = this.trail(3, 0.085, 0xb03204, 0xff8a1c, 0xfff0b0, { torn: 0.7, add: 0.7 });
    const smoke = this.trail(3, 0.14, 0x6a645c, 0xc8c0b4, 0xf4f0e8, { torn: 1, add: 0, op: 0.4 });
    this.circle(rocket, paint, 3, { r: 1.05, y: 0.62, speed: 2.3, wob: 0.1, tilt: 0.32, nose: 'move', size: 0.52, burst: 0.4 }, tail);
    this.steps.push(({ t, dt, a, blaze, g }) => {
      // Дым — за пламенем сопла
      tail.heads.forEach((h, i) => smoke.heads[i].copy(h));
      tips.forEach((f, i) => f.scale.setScalar(Math.max(0.001, g(0.5, 0.9) * (0.16 + Math.abs(Math.sin(t * 13 + i * 2) * Math.sin(t * 7.3)) * 0.22 + blaze * 0.6))));
      pods.forEach((p, i) => {
        const k = g(0.1 + i * 0.12, 0.7 + i * 0.12);
        p.scale.setScalar(Math.max(0.001, k));
        p.position.y = 0.76 - (1 - k) * 0.5;
        // Отдача
        p.rotation.x = -0.22 - blaze * 0.15 * Math.abs(Math.sin(t * 22 + i));
      });
      gears.forEach((m, i) => {
        m.rotation.z = (i ? -1.45 : 1) * a * 1.3 + i;
        m.scale.setScalar(Math.max(0.001, g(i * 0.15, 0.5 + i * 0.15) * m.userData.s));
      });
      this.steam -= dt * (1 + blaze * 5);
    });
    this.motes = { rate: 5, colors: [0xffc050, 0xff8a30, 0xfff0b0], size: 0.1, vy: 0.9, r: 0.4, y: [1.1, 1.7], g: 3, shape: 'spark' };
  }
  /** Пар из труб ранца канонира: до следующего клуба, с. */
  private steam = 0;

  /** Сердце горы: каменный венец с лавой за спиной, горящие плечи-скалы, глыбы на орбите. */
  private mountain() {
    const rock = 0x4a3f3c;
    const lava = this.stuff('rock', 0x554843, 0xff6a10, 0xffe488, { on: [0, 0.85], blaze: 1.3, bob: 0.008 });
    // Базальтовые столбы веером: от земли вверх, посередине самые высокие
    const crown = form('mtCrown', () => {
      const col = form('mtCol', () => {
        const g = new THREE.CylinderGeometry(0.085, 0.1, 1, 6, 5).translate(0, 0.5, 0);
        const p = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          const y = p.getY(i);
          // Верх — косой скол, низ сходит клином
          const k = y < 0.12 ? 0.45 + y * 4.5 : 1;
          p.setXYZ(i, p.getX(i) * k, y > 0.98 ? 1 + p.getX(i) * 0.9 : y, p.getZ(i) * k);
        }
        return g;
      });
      const list: Piece[] = [];
      for (let i = -4; i <= 4; i++) {
        const a = i * 0.27;
        const h = 1.28 - Math.abs(i) * 0.15 - (i % 2 ? 0.09 : 0);
        list.push([col, [Math.sin(a) * 0.34 + i * 0.055, -0.95 + Math.abs(i) * 0.035, -0.12 + (i % 2 ? 0.05 : -0.04) + Math.abs(i) * 0.03], [-0.16, i * 0.7, -a * 0.95], [1 + (i % 2) * 0.12, h, 1], Math.abs(i) / 5]);
      }
      return pieces(list, true);
    });
    this.float(this.back, this.mesh(crown, lava), [0, 0.12, -0.12]);
    const glow = this.float(this.back, this.spark(0xff6a18, 1.7, 0.3), [0, -0.25, -0.05]);
    const tips = [-3, -1, 1, 3].map((i): { o: THREE.Object3D; p: V3; s: number } => ({ o: this.back, p: [Math.sin(i * 0.27) * 0.68 + i * 0.06, 0.28 - Math.abs(i) * 0.12, -0.2], s: 0.34 }));
    for (const [arm, s] of [[this.rig.armL, -1], [this.rig.armR, 1]] as const) {
      const g = new THREE.Group();
      g.position.set(s * 0.07, 0.1, -0.01);
      const b = [[0, 0.02, 0, 0.21], [s * 0.1, -0.05, 0.1, 0.13], [s * 0.1, -0.05, -0.12, 0.13], [-s * 0.02, 0.17, -0.02, 0.12]] as const;
      b.forEach(([x, y, z, r], i) => g.add(part(boulderGeo(31 + i + (s > 0 ? 5 : 0), false), i % 2 ? 0x5a4c46 : rock, { pos: [x, y, z], scale: [r, r * 0.85, r], rot: [i, i * 2, 0], rough: 0.95, vertexColors: true, outline: false })));
      this.solid(arm, g);
      this.float(arm, this.mesh(form(`mtSeam${s}`, () => pieces(Array.from({ length: 3 }, (_, i): Piece => {
        const a = i * 2.1 + 0.4;
        return [shardGeo(0.05, 0.17, 5, 0.2), [s * 0.07 + Math.sin(a) * 0.1, 0.17 + (i % 2) * 0.06, Math.cos(a) * 0.1], [Math.cos(a) * 0.7, 0, -Math.sin(a) * 0.7], 1, i / 6];
      }), true)), this.stuff('gem', 0xc02a04, 0xff7a18, 0xfff0a8, { on: [0.2, 0.7], blaze: 1 })));
      tips.push({ o: arm, p: [s * 0.07, 0.24, 0], s: 0.42 }, { o: arm, p: [s * 0.16, 0.14, -0.06], s: 0.3 });
    }
    this.fire('lava', tips, [0.3, 0.9]);
    const chunk = form('mtChunk', () => pieces([[boulderGeo(51, false, true), [0, 0, 0], [0, 0, 0], 0.12]]));
    this.circle(chunk, this.stuff('rock', 0x5a4c46, 0xff6a10, 0xffe488, { on: [0, 0.01], blaze: 1.2, tile: 3.5 }), 6, { r: 1.02, y: 0.5, speed: 1.0, wob: 0.13, tilt: 0.18, nose: 'tumble', burst: 0.35 }, this.trail(6, 0.07, 0x7a1604, 0xff5a10, 0xffd070, { op: 0.7, torn: 1 }));
    this.eyes(0xff8a30);
    this.steps.push(({ t, blaze, flash, g }) => (glow.material.opacity = (0.26 + Math.sin(t * 2.2) * 0.06 + blaze * 0.4 + flash * 0.4) * g(0, 0.5)));
    this.motes = { rate: 8, colors: [0xff8a30, 0xffc050, 0xd03008], size: 0.11, vy: 1.2, r: 0.8, y: [0.3, 1.9], shape: 'spark' };
  }

  // -------------------------------------------------------------- купец

  /** Золотой магнат: за спиной — огромная монета торгового дома в венце слитков, вокруг катятся золотые, на плечах — гора монет. */
  private magnate() {
    const gold = this.lit(0xffffff, 0xa06400, 0.55, { metal: 0.75, rough: 0.24, vc: true });
    const disc = this.float(this.back, new THREE.Group(), [0, 0.13, -0.1]);
    // Не шире плеч со шапкой: с игровой камеры из-за монеты видно купца
    disc.scale.setScalar(0.82);
    // Монета: рельефный обод с насечкой, поле, весы
    const big = form('mgCoin', () => {
      const l: Daub[] = [
        [new THREE.CylinderGeometry(0.5, 0.5, 0.05, 56), 0xe39a12, [0, 0, 0], [Q90, 0, 0]],
        [G.torus(0.5, 0.036, TAU, 8, 64), 0xffd04a],
        [G.torus(0.39, 0.01, TAU, 6, 56), 0xffe48a, [0, 0, 0.028]],
        [G.torus(0.39, 0.01, TAU, 6, 56), 0xffe48a, [0, 0, -0.028]],
      ];
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * TAU;
        l.push([G.box(0.016, 0.026, 0.066), 0xffe48a, [Math.sin(a) * 0.53, Math.cos(a) * 0.53, 0], [0, 0, -a]]);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        for (const z of [-0.03, 0.03]) l.push([G.ico(0.016, 1), 0xfff0b0, [Math.sin(a) * 0.445, Math.cos(a) * 0.445, z]]);
      }
      // Весы с обеих сторон
      for (const s of [-1, 1]) {
        const z = s * 0.036;
        const bar = (x0: number, y0: number, x1: number, y1: number, w: number) => l.push([G.box(Number(Math.hypot(x1 - x0, y1 - y0).toFixed(3)), w, 0.026), 0xfff0b0, [(x0 + x1) / 2, (y0 + y1) / 2, z], [0, 0, Math.atan2(y1 - y0, x1 - x0)]]);
        bar(0, -0.22, 0, 0.2, 0.034);
        bar(-0.11, -0.235, 0.11, -0.235, 0.04);
        bar(-0.24, 0.13, 0, 0.17, 0.03);
        bar(0, 0.17, 0.24, 0.13, 0.03);
        l.push([G.ico(0.034, 1), 0xfff6d0, [0, 0.22, z]]);
        for (const q of [-1, 1]) {
          bar(q * 0.24, 0.13, q * 0.31, -0.05, 0.012);
          bar(q * 0.24, 0.13, q * 0.17, -0.05, 0.012);
          l.push([new THREE.CylinderGeometry(0.085, 0.045, 0.045, 14), 0xffe48a, [q * 0.24, -0.07, z * 0.6], [0, 0, 0], [1, 1, 0.35]]);
        }
      }
      return painted(l);
    });
    const face = this.mesh(big, gold);
    // Слитки и самоцветы веером вокруг монеты
    const bar = plate('mgBar', [[-0.045, 0], [0.045, 0], [0.034, 0.17], [-0.034, 0.17]], 0.05, 0.012);
    const crown = this.mesh(form('mgCrown', () => pieces(Array.from({ length: 18 }, (_, i): Piece => {
      const a = (i / 18) * TAU;
      const long = i % 2 === 0;
      return [long ? bar : shardGeo(0.026, 0.15, 5, 0.2), [Math.sin(a) * 0.6, Math.cos(a) * 0.6, 0], [0, 0, -a], long ? 1 : 1.1, (i % 9) / 9];
    }), true)), this.stuff('gem', 0xb86a04, 0xffc430, 0xfffbe0, { on: [0.2, 0.85], blaze: 1 }));
    const halo = this.spark(0xffb830, 2.1, 0.34);
    halo.position.z = -0.1;
    disc.add(face, crown, halo);
    // Монеты катятся вокруг по двум наклонным кругам
    const c = form('mgFly', () => plain(G.cyl(0.085, 0.085, 0.024, 18), [0, 0, 0]));
    const fly = form('mgFly2', () => painted([[c, 0xffc62e, [0, 0, 0], [0, 0, Q90]], [G.torus(0.08, 0.012, TAU, 6, 22), 0xffe68a, [0, 0, 0], [0, Q90, 0]], ...[-1, 1].map((s): Daub => [G.box(0.01, 0.08, 0.016), 0xb87410, [s * 0.014, 0, 0]])]));
    this.circle(fly, gold, 7, { r: 1.0, y: 0.5, speed: 1.7, wob: 0.07, tilt: 0.3, nose: 'throw', burst: 0.4, size: 1.05 }, this.trail(7, 0.05, 0xa85a04, 0xffc02a, 0xfff6c8, { torn: 0.45, add: 0.6, op: 0.85 }));
    // На плечах — насыпано
    for (const [arm, s] of [[this.rig.armL, -1], [this.rig.armR, 1]] as const) {
      const heap = form(`mgHeap${s}`, () => {
        const l: Daub[] = [];
        for (let i = 0; i < 13; i++) {
          const a = i * 2.4;
          const d = 0.022 * Math.sqrt(i) * 1.5;
          l.push([G.cyl(0.046, 0.046, 0.013, 14), pick2(i, [0xffc62e, 0xffd858, 0xf0ac20]), [s * 0.05 + Math.sin(a) * d * 1.25, 0.155 - d * 0.55 + (i % 3) * 0.008, Math.cos(a) * d * 1.5 - 0.01], [Math.cos(a) * d * 4.5, i, -Math.sin(a) * d * 4.5]]);
        }
        return painted(l);
      });
      this.solid(arm, part(heap, 0xffffff, { vertexColors: true, metal: 0.75, rough: 0.28, emissive: 0x7a4a00, emissiveIntensity: 0.35, outline: false }));
    }
    this.eyes(0xffd24a);
    this.steps.push(({ t, a, blaze, flash, g }) => {
      const k = g(0, 0.5);
      // Монета выкатывается ребром и поворачивается лицом
      face.scale.setScalar(Math.max(0.001, k * (1 + blaze * 0.1)));
      disc.rotation.set(0, (1 - k) * 7 + Math.sin(t * 0.9) * 0.16 + blaze * Math.sin(t * 6) * 0.2, 0);
      crown.rotation.z = a * 0.22;
      halo.material.opacity = (0.3 + Math.sin(t * 2.3) * 0.05 + blaze * 0.35 + flash * 0.5) * k;
    });
    this.motes = { rate: 8, colors: [0xffd040, 0xfff2b0, 0xffaa18], size: 0.15, vy: 0.55, r: 0.8, y: [0.3, 2.1], shape: 'star', spin: 3 };
  }

  /** Хозяин ярмарки: за спиной — арка с полосатым верхом, вертушками и фонариками, вокруг летят шары и ленты. */
  private fairmaster() {
    const paint = this.lit(0xffffff, 0x40202a, 0.5, { rough: 0.55, vc: true });
    const glowy = this.lit(0xffffff, 0xffb060, 0.9, { rough: 0.35, vc: true });
    const gate = this.float(this.back, new THREE.Group(), [0, -0.02, -0.08]);
    const arch = form('fmArch', () => {
      const l: Daub[] = [];
      // Маркиза веером: клинья двух цветов с фестонами
      const n = 11;
      for (let i = 0; i < n; i++) {
        const [a0, a1] = [-1.45 + (i / n) * 2.9, -1.45 + ((i + 1) / n) * 2.9];
        const pos: number[] = [];
        const P = (a: number, d: number, z: number): V3 => [Math.sin(a) * d, Math.cos(a) * d * 0.94 - 0.1, z];
        const quad = (A: V3, B: V3, C: V3, E2: V3) => {
          for (const q of [A, B, C, C, B, E2, A, C, B, C, E2, B]) pos.push(...q);
        };
        for (let j = 0; j < 4; j++) {
          const [q0, q1] = [a0 + ((a1 - a0) * j) / 4, a0 + ((a1 - a0) * (j + 1)) / 4];
          const scal = (q: number) => 0.045 * Math.sin(((q - a0) / (a1 - a0)) * Math.PI);
          const pf = (q: number) => 0.03 * Math.sin(((q - a0) / (a1 - a0)) * Math.PI);
          quad(P(q0, 0.4, 0), P(q0, 0.66, 0.05 + pf(q0)), P(q1, 0.4, 0), P(q1, 0.66, 0.05 + pf(q1)));
          quad(P(q0, 0.66, 0.05 + pf(q0)), P(q0, 0.71 + scal(q0), 0.0), P(q1, 0.66, 0.05 + pf(q1)), P(q1, 0.71 + scal(q1), 0.0));
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        l.push([g, i % 2 ? 0xfff2dc : 0xf0447e]);
      }
      const rim = (r: number, w: number, c: number): Daub => [tube(`fmRim${r}`, Array.from({ length: 21 }, (_, i): V3 => { const a = -1.5 + i * 0.15; return [Math.sin(a) * r, Math.cos(a) * r * 0.94 - 0.1, 0.01]; }), w, w, 7, 44), c];
      l.push(rim(0.4, 0.02, 0xffc838), rim(0.665, 0.016, 0xffc838));
      for (let i = 0; i <= 10; i++) {
        const a = -1.45 + i * 0.29;
        l.push([G.ico(0.026, 1), 0xfff0b0, [Math.sin(a) * 0.4, Math.cos(a) * 0.376 - 0.1, 0.02]]);
      }
      for (const s of [-1, 1]) l.push(...pennants([s * 0.64, -0.14, 0], [s * 0.1, -0.5, 0.03], 0.1, 5, 0.11, `fmPen${s}`, s > 0 ? 2 : 0));
      return painted(l);
    });
    const body = this.mesh(arch, paint);
    gate.add(body);
    // Фонарики качаются под аркой
    const lamp = form('fmLamp', () => painted([[G.cyl(0.004, 0.004, 0.1, 5), 0xffc838, [0, -0.05, 0]], [G.cyl(0.026, 0.026, 0.02, 8), 0xffc838, [0, -0.1, 0]], [G.sphere(0.055, 12, 9), 0xffe29a, [0, -0.155, 0], [0, 0, 0], [1, 1.1, 1]], [G.torus(0.055, 0.005, TAU, 5, 16), 0xf0447e, [0, -0.155, 0], [Q90, 0, 0]], [G.cyl(0.026, 0.02, 0.02, 8), 0xffc838, [0, -0.215, 0]]]));
    const lamps = [-1, 0, 1].map((i) => {
      const g = new THREE.Group();
      g.position.set(Math.sin(i * 0.85) * 0.54, Math.cos(i * 0.85) * 0.5 - 0.1 + (i ? 0 : 0.14), 0.06);
      g.add(this.mesh(lamp, glowy));
      const s = this.spark(0xffb850, 0.42, 0.6);
      s.position.y = -0.155;
      g.add(s);
      gate.add(g);
      return { g, s };
    });
    // Вертушки по краям и на макушке
    const wheel = pinwheel(0.17);
    const wheels = ([[-0.72, 0.16, 0.04, 1], [0.72, 0.16, 0.04, -1], [0, 0.62, 0.05, 1.3]] as const).map(([x, y, z, q]) => {
      const m = this.mesh(wheel, paint);
      m.position.set(x, y, z);
      m.userData.q = q;
      gate.add(m);
      return m;
    });
    const halo = this.spark(0xff7ab0, 2.0, 0.24);
    halo.position.z = -0.08;
    gate.add(halo);
    // Жонглёрские шары с лентами-хвостами
    const ball = form('fmBall', () => painted([[G.sphere(0.07, 14, 10), 0xf0447e], [G.torus(0.071, 0.012, TAU, 6, 20), 0xffd23a, [0, 0, 0], [Q90, 0, 0]], [G.torus(0.071, 0.012, TAU, 6, 20), 0x3ad0c0], [G.ico(0.02, 1), 0xfff0b0, [0, 0.075, 0]], [G.ico(0.02, 1), 0xfff0b0, [0, -0.075, 0]]]));
    this.circle(ball, glowy, 5, { r: 0.98, y: 0.55, speed: 1.8, wob: 0.14, tilt: 0.34, nose: 'tumble', burst: 0.4 }, this.trail(5, 0.07, 0xa8185c, 0xff6aa8, 0xffe9c0, { torn: 0.25, add: 0.45, op: 0.85 }));
    this.steps.push(({ t, a, blaze, flash, run, g }) => {
      const k = g(0, 0.55);
      const pop = k < 1 ? k * (1 + Math.sin(k * Math.PI) * 0.25) : 1;
      body.scale.set(pop, Math.max(0.001, g(0.08, 0.62)), pop);
      wheels.forEach((m, i) => {
        m.rotation.z = a * m.userData.q * (2.2 + run * 3) + i;
        m.scale.setScalar(Math.max(0.001, g(0.3 + i * 0.12, 0.7 + i * 0.12) * (1 + blaze * 0.25)));
      });
      lamps.forEach(({ g: o, s }, i) => {
        o.rotation.z = Math.sin(t * 2.2 + i * 1.7) * 0.18;
        o.rotation.x = Math.sin(t * 1.7 + i) * 0.14 - run * 0.3;
        o.scale.setScalar(Math.max(0.001, g(0.25 + i * 0.1, 0.65 + i * 0.1)));
        s.material.opacity = 0.5 + 0.14 * Math.sin(t * 5 + i * 2) + blaze * 0.3;
      });
      halo.material.opacity = (0.22 + blaze * 0.35 + flash * 0.5) * k;
    });
    this.motes = { rate: 9, colors: [0xff5a8c, 0xffd23a, 0x3ad0c0, 0x9a7aff], size: 0.14, vy: -0.35, r: 0.85, y: [1.5, 2.6], shape: 'chip', spin: 7 };
  }

  // -------------------------------------------------------------- тень

  /** Полуночник: за спиной — серебряные часы ночи. Вместо цифр — ножи, стрелки-клинки идут к двенадцати, внизу лежит месяц. */
  private midnight() {
    // Герой маленький: часы висят над головой, а не за спиной, иначе с игровой камеры они его закрывают
    const dial = this.float(this.back, new THREE.Group(), [0, 0.62, -0.02]);
    dial.scale.setScalar(0.66);
    const silver = this.lit(0xffffff, 0x4a58a8, 0.5, { metal: 0.8, rough: 0.22, vc: true });
    const ring = this.mesh(form('mnDial', () => {
      const l: Daub[] = [[G.torus(0.6, 0.016, TAU, 8, 72), 0xc9d4ff], [G.torus(0.44, 0.008, TAU, 6, 56), 0x8a98d8], [G.torus(0.635, 0.006, TAU, 6, 72), 0x6a78b8]];
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * TAU;
        if (i % 5) l.push([G.box(0.006, 0.03, 0.01), 0xaebcff, [Math.sin(a) * 0.572, Math.cos(a) * 0.572, 0], [0, 0, -a]]);
      }
      return painted(l);
    }), silver);
    // Двенадцать ножей остриём наружу; двенадцатый длиннее всех
    const knife = plate('mnKnife', [[0, 0.2], [0.028, 0.1], [0.02, 0.02], [0.045, 0.012], [0.045, -0.006], [0.012, -0.012], [0.011, -0.08], [-0.011, -0.08], [-0.012, -0.012], [-0.045, -0.006], [-0.045, 0.012], [-0.02, 0.02], [-0.028, 0.1]], 0.02, 0.006);
    const marks = this.mesh(form('mnMarks', () => pieces(Array.from({ length: 12 }, (_, i): Piece => {
      const a = (i / 12) * TAU, k = i ? (i % 3 ? 0.85 : 1.15) : 1.6;
      return [knife, [Math.sin(a) * 0.7, Math.cos(a) * 0.7, 0], [0, 0, -a], k, i / 12];
    }))), this.stuff('gem', 0x2a3478, 0xaebcff, 0xffffff, { on: [0.15, 0.85], blaze: 1.1 }));
    const hand = (len: number, w: number) => {
      const g = new THREE.Group();
      const m = this.mesh(form(`mnHand${len}`, () => painted([[plate(`mnHandP${len}`, [[0, len], [w, len * 0.72], [w * 0.5, len * 0.3], [w * 0.5, -0.07], [-w * 0.5, -0.07], [-w * 0.5, len * 0.3], [-w, len * 0.72]], 0.016, 0.005), 0xf0f4ff], [G.torus(w * 0.9, 0.007, TAU, 6, 18), 0xe0a72e, [0, len * 0.18, 0]]])), silver);
      g.add(m);
      return g;
    };
    const [hour, min] = [hand(0.3, 0.042), hand(0.46, 0.03)];
    hour.position.z = 0.02;
    min.position.z = 0.036;
    const pin = this.mesh(form('mnPin', () => painted([[G.sphere(0.035, 14, 10), 0xe0a72e]])), silver);
    pin.position.z = 0.04;
    // Месяц под циферблатом
    const moon = this.mesh(form('mnMoon', () => painted([[crescent(0.17, 0.026, 0.006), 0xf4f0ff]])), silver);
    moon.position.set(0, -0.22, 0.01);
    moon.rotation.z = -0.5;
    const night = this.spark(0x0a0b1c, 1.9, 0.5, false);
    night.position.z = -0.08;
    night.renderOrder = -1;
    const halo = this.spark(0x9fb2ff, 1.9, 0.3);
    halo.position.z = -0.06;
    dial.add(night, halo, ring, marks, hour, min, pin, moon);
    // Вокруг — брошенные когда-то ножи, которые помнят хозяина
    const fly = form('mnFly', () => pieces([[knife, [0, 0, -0.06], [Q90, 0, 0], 1.25]]));
    this.circle(fly, this.stuff('gem', 0x2a3478, 0xc4d0ff, 0xffffff, { on: [0, 0.01], blaze: 1 }), 5, { r: 0.92, y: 0.5, speed: 2.1, wob: 0.1, tilt: 0.4, nose: 'move', burst: 0.5 }, this.trail(5, 0.055, 0x0c0e28, 0x6a78d8, 0xe6ecff, { torn: 0.5, add: 0.55, op: 0.85 }));
    this.cloak(0x07070f, 0x2b2d4c, 0xaebcff);
    this.eyes(0xc4d0ff);
    this.steps.push(({ t, blaze, flash, g }) => {
      const k = g(0, 0.55);
      ring.scale.setScalar(Math.max(0.001, k));
      ring.rotation.z = (1 - k) * 3;
      // Отбивает секунды рывками; умение гонит стрелки к полуночи
      const s = Math.floor(t) + Math.min(1, (t % 1) * 5);
      min.rotation.z = -(s / 12) * TAU * (1 - blaze) - blaze * t * 9;
      hour.rotation.z = -(t / 90) * TAU * (1 - blaze) - blaze * t * 2;
      for (const o of [hour, min, pin, moon]) o.scale.setScalar(Math.max(0.001, g(0.35, 0.8)));
      marks.rotation.z = Math.sin(t * 0.4) * 0.03;
      dial.rotation.y = Math.sin(t * 0.55) * 0.12;
      halo.material.opacity = (0.24 + Math.sin(t * 1.8) * 0.05 + blaze * 0.45 + flash * 0.5) * k;
      night.material.opacity = 0.42 * k;
    });
    this.motes = { rate: 7, colors: [0xc4d0ff, 0xffffff, 0x6a78d8], size: 0.13, vy: 0.45, r: 0.8, y: [0.2, 1.9], shape: 'star', spin: 2 };
  }

  /** Кукловод теней: за спиной парит кукольная крестовина, на светящихся нитках под ней пляшут бумажные тени; вокруг летят фигурки театра. */
  private puppeteer() {
    const stage = this.float(this.back, new THREE.Group(), [0, 0.66, -0.06]);
    stage.scale.setScalar(0.8);
    const wood = this.lit(0xffffff, 0x5a2a08, 0.55, { rough: 0.5, vc: true });
    const bar = this.mesh(form('ppBar', () => {
      const l: Daub[] = [[tube('ppB1', [[-0.56, 0, 0], [-0.3, 0.035, 0], [0, 0.05, 0], [0.3, 0.035, 0], [0.56, 0, 0]], 0.03, 0.03, 8, 24), 0x8a4a1c], [tube('ppB2', [[0, 0.06, -0.2], [0, 0.085, 0], [0, 0.06, 0.2]], 0.026, 0.026, 8, 14), 0x8a4a1c]];
      for (const s of [-1, 1]) {
        l.push([G.sphere(0.045, 12, 9), 0xe0a72e, [s * 0.57, -0.002, 0]], [G.torus(0.034, 0.012, TAU, 6, 16), 0xe0a72e, [s * 0.3, 0.034, 0], [0, Q90, 0]], [G.sphere(0.036, 12, 9), 0xe0a72e, [0, 0.055, s * 0.21]]);
      }
      l.push([G.torus(0.052, 0.014, TAU, 6, 18), 0xe0a72e, [0, 0.15, 0]], [G.ico(0.05, 1), 0xffc860, [0, 0.085, 0]]);
      return painted(l);
    }), wood);
    stage.add(bar);
    // Фонарь театра: тёплый круг, на котором видны тени
    const glow = this.spark(0xff9a30, 1.75, 0.36);
    glow.position.set(0, -0.3, -0.06);
    const dark = this.stuff('rock', 0x0a070c, 0x2a1a22, 0xffa23c, { on: [0.2, 0.7], blaze: 0.9 });
    const silk = this.own(new THREE.MeshBasicMaterial({ color: 0xffc870, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    const cat = plate('ppCat', [[-0.2, 0.02], [-0.16, 0.1], [-0.06, 0.1], [0.06, 0.12], [0.1, 0.18], [0.09, 0.26], [0.13, 0.22], [0.17, 0.22], [0.21, 0.26], [0.21, 0.16], [0.17, 0.1], [0.15, 0.0], [0.16, -0.12], [0.11, -0.12], [0.09, -0.02], [-0.06, -0.02], [-0.08, -0.12], [-0.14, -0.12], [-0.14, 0.0], [-0.22, 0.1], [-0.27, 0.22], [-0.3, 0.2], [-0.27, 0.08]], 0.016, 0.004);
    const kid = plate('ppKid', [[0, 0.28], [0.08, 0.34], [0.085, 0.2], [0.05, 0.12], [0.18, 0.15], [0.19, 0.1], [0.07, 0.03], [0.14, -0.15], [0.05, -0.12], [0.0, -0.17], [-0.05, -0.12], [-0.14, -0.15], [-0.07, 0.03], [-0.19, 0.1], [-0.18, 0.15], [-0.05, 0.12], [-0.085, 0.2], [-0.08, 0.34]], 0.016, 0.004);
    const rim = this.own(new THREE.MeshBasicMaterial({ color: 0xffa23c, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    const dolls = ([[-0.42, cat, 1, 0.38], [0.42, kid, 0.9, 0.35]] as const).map(([x, geo, k, drop], i) => {
      const d = new THREE.Group();
      const m = this.mesh(form(`ppDoll${i}`, () => pieces([[geo, [0, 0, 0], [0, 0, 0], k * 1.2]])), dark);
      // Свет фонаря обводит тёмную бумагу
      const edge = this.mesh(form(`ppDollE${i}`, () => pieces([[geo, [0, 0, 0], [0, 0, 0], [k * 1.38, k * 1.34, 0.4]]])), rim);
      edge.position.set(0, -0.012, 0);
      d.add(m, edge);
      const lines = [-1, 1].map((s) => {
        const o = this.mesh(G.cyl(0.004, 0.004, 1, 5), silk);
        stage.add(o);
        return { o, s };
      });
      stage.add(d);
      return { d, lines, x, drop };
    });
    // Звёзды, рыбки и мотыльки из тёмной бумаги
    const bits = form('ppBits', () => pieces([[plate('ppStar', Array.from({ length: 10 }, (_, i): Pt => { const a = (i / 10) * TAU, q = i % 2 ? 0.035 : 0.09; return [Math.sin(a) * q, Math.cos(a) * q]; }), 0.014, 0.004)]]));
    this.circle(bits, this.stuff('light', 0x5a1c04, 0xffa23c, 0xfff0c4, { on: [0, 0.01], blaze: 1 }), 6, { r: 0.95, y: 0.56, speed: 1.35, wob: 0.14, tilt: 0.36, nose: 'tumble', burst: 0.45 }, this.trail(6, 0.04, 0x3a1204, 0xff8a1c, 0xffe3a0, { torn: 0.35, add: 0.7, op: 0.85 }));
    this.cloak(0x0a060a, 0x2e1c1c, 0xffa23c);
    this.eyes(0xffb84a);
    stage.add(glow);
    this.steps.push(({ t, blaze, flash, run, g }) => {
      const k = g(0, 0.5), out = g(0.3, 0.8);
      bar.scale.setScalar(Math.max(0.001, k));
      const roll = Math.sin(t * 1.3) * 0.13 + blaze * Math.sin(t * 11) * 0.16;
      const nod = Math.sin(t * 0.9) * 0.1;
      bar.rotation.set(nod, Math.sin(t * 0.5) * 0.14, roll + (1 - k) * 2);
      dolls.forEach(({ d, lines, x, drop }, i) => {
        // Кукла подпрыгивает, когда дёргают свою сторону
        const up = Math.sin(t * 1.3 + (i ? 0 : Math.PI)) * 0.05 + Math.max(0, Math.sin(t * 2.6 + i * 2)) * 0.05 + blaze * Math.abs(Math.sin(t * 9 + i)) * 0.12;
        d.position.set(x + Math.sin(t * 1.7 + i) * 0.03 - run * 0.03, -drop * out + up, 0.03 - run * 0.1);
        d.rotation.set(0, Math.sin(t * 1.1 + i * 2) * 0.5, Math.sin(t * 2.1 + i * 1.4) * 0.17);
        d.scale.setScalar(Math.max(0.001, out));
        for (const { o, s } of lines) {
          V.set(x + s * 0.09, x * Math.sin(roll) + 0.02, 0);
          V2.set(d.position.x + s * 0.1, d.position.y + 0.14, d.position.z);
          D.copy(V2).sub(V);
          const len = D.length();
          o.position.copy(V).addScaledVector(D, 0.5);
          o.quaternion.setFromUnitVectors(UP, D.normalize());
          o.scale.set(1, Math.max(0.001, len * k), 1);
        }
      });
      rim.opacity = (0.75 + 0.2 * Math.sin(t * 3.1)) * out;
      silk.opacity = (0.6 + 0.2 * Math.sin(t * 4) + blaze * 0.4) * out;
      glow.material.opacity = (0.3 + Math.sin(t * 3.1) * 0.05 + Math.sin(t * 7.7) * 0.025 + blaze * 0.4 + flash * 0.5) * k;
    });
    this.motes = { rate: 7, colors: [0xffa23c, 0xffe3a0, 0xff7a1c], size: 0.12, vy: 0.6, r: 0.8, y: [0.2, 1.8], shape: 'spark' };
  }

  // -------------------------------------------------------------- алхимик

  /** Хранительница источника: за спиной — венок из водяных лилий с водной гладью внутри, с него стекают струи; вокруг летят капли. */
  private lifespring() {
    const pool = this.float(this.back, new THREE.Group(), [0, 0.42, -0.14]);
    // Стебли свиты косой, по ним — листья
    const vine = this.mesh(form('lsVine', () => {
      const list: Piece[] = [];
      for (let j = 0; j < 3; j++) {
        const pts = Array.from({ length: 49 }, (_, i): V3 => {
          const a = (i / 48) * TAU, q = a * 7 + (j / 3) * TAU;
          const r = 0.56 + Math.cos(q) * 0.024;
          return [Math.sin(a) * r, Math.cos(a) * r, Math.sin(q) * 0.024];
        });
        list.push([tube(`lsV${j}`, pts, 0.017, 0.017, 6, 120), [0, 0, 0], [0, 0, 0], 1, j * 0.2]);
      }
      const leaf = plate('lsLeaf', [[0, 0], [0.05, 0.035], [0.062, 0.085], [0.035, 0.13], [0, 0.16], [-0.035, 0.13], [-0.062, 0.085], [-0.05, 0.035]], 0.01, 0.003);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU + 0.1;
        const out = i % 2 ? 1 : 0;
        const r = out ? 0.58 : 0.54;
        list.push([leaf, [Math.sin(a) * r, Math.cos(a) * r, 0.01], [-0.35, 0, -a + (out ? 0.7 : Math.PI - 0.7)], 0.72 + 0.22 * ((i * 7) % 3) / 2, 0.3 + (i % 5) * 0.12]);
      }
      return pieces(list);
    }), this.stuff('gem', 0x0c5a44, 0x3ec890, 0xeaffc8, { on: [0, 0.65], blaze: 0.7 }));
    // Лилии: два ряда лепестков и светлая сердцевина; нижняя — самая крупная
    const lily = form('lsLily', () => {
      const petal = plate('lsPetal', [[0, 0], [0.03, 0.03], [0.034, 0.08], [0.014, 0.125], [0, 0.14], [-0.014, 0.125], [-0.034, 0.08], [-0.03, 0.03]], 0.01, 0.004);
      const one: Piece[] = [[G.sphere(0.03, 10, 8), [0, 0, 0.03]]];
      for (let i = 0; i < 8; i++) one.push([petal, [0, 0, 0], [-0.42, 0, (i / 8) * TAU], 1, 0.3]);
      for (let i = 0; i < 6; i++) one.push([petal, [0, 0, 0.014], [-0.95, 0, (i / 6) * TAU + 0.3], 0.78, 0.6]);
      const g = pieces(one);
      return pieces(([[Math.PI, 1.35], [Math.PI * 0.78, 0.95], [Math.PI * 1.22, 0.95], [1.05, 0.8], [-1.05, 0.8], [0.25, 0.62], [-0.3, 0.68]] as const).map(([a, k], i): Piece => [g, [Math.sin(a) * 0.57, Math.cos(a) * 0.57, 0.045], [Math.cos(a) * 0.18, Math.sin(a) * 0.18, i], k, i / 7]));
    });
    const bloom = this.mesh(lily, this.stuff('gem', 0x5aa8d8, 0xe4f4ff, 0xffffff, { on: [0.4, 1], blaze: 0.8 }));
    // Гладь внутри венка: рябь бежит от середины, по краю светлее
    const sheet = this.mesh(form('lsSheet', () => pieces([[new THREE.RingGeometry(0.02, 0.55, 48, 6), [0, 0, 0]]])), this.stuff('light', 0x0a5f86, 0x3ab4de, 0xdffcff, { on: [0.15, 0.7], op: 0.34, blaze: 0.9, tile: 1.6 }), 1);
    sheet.position.z = -0.02;
    // Струи с нижнего края: стекают и тают
    const fall = this.mesh(form('lsFall', () => pieces(Array.from({ length: 7 }, (_, i): Piece => {
      const x = (i - 3) * 0.115;
      const y = -Math.sqrt(0.56 * 0.56 - x * x);
      const h = 0.34 - Math.abs(i - 3) * 0.05;
      return [plate(`lsJet${Math.abs(i - 3)}`, [[-0.022, 0], [0.022, 0], [0.014, -h * 0.7], [0, -h], [-0.014, -h * 0.7]], 0.01, 0.003), [x, y, 0.02], [0, 0, 0], 1, (i % 4) / 4];
    }))), this.stuff('light', 0x0a5f86, 0x66d2f2, 0xf4ffff, { on: [0.5, 1], op: 0.95, blaze: 1 }), 2);
    const halo = this.spark(0x6fd8ff, 2, 0.3);
    halo.position.z = -0.12;
    pool.add(vine, bloom, sheet, fall, halo);
    // Капли живой воды летят вокруг, за каждой — струйка
    const drop = form('lsDrop', () => pieces([[lathe('lsDropL', [[0, -0.085], [0.045, -0.062], [0.06, -0.02], [0.046, 0.03], [0.02, 0.085], [0, 0.14]], 14), [0, 0, 0], [-Q90, 0, 0]]]));
    this.circle(drop, this.stuff('gem', 0x0a6a9a, 0x66d8f4, 0xffffff, { on: [0, 0.01], blaze: 0.9 }), 6, { r: 0.98, y: 0.5, speed: 1.9, wob: 0.12, tilt: 0.42, nose: 'move', burst: 0.45 }, this.trail(6, 0.06, 0x0a5f86, 0x5cd0f0, 0xf2ffff, { torn: 0.35, add: 0.5, op: 0.85 }));
    this.eyes(0x9ae8ff);
    this.steps.push(({ t, blaze, flash, g }) => {
      const k = g(0, 0.5);
      pool.rotation.z = Math.sin(t * 0.5) * 0.06 + (1 - k) * 2;
      pool.rotation.y = Math.sin(t * 0.7) * 0.1;
      pool.scale.setScalar(1 + blaze * 0.14);
      fall.rotation.z = -pool.rotation.z;
      fall.scale.y = Math.max(0.001, g(0.5, 1)) * (1 + 0.08 * Math.sin(t * 5) + blaze * 0.9);
      halo.material.opacity = (0.24 + Math.sin(t * 1.9) * 0.05 + blaze * 0.45 + flash * 0.5) * k;
    });
    this.motes = { rate: 8, colors: [0x9ae8ff, 0xe8fdff, 0x8affd0], size: 0.12, vy: 0.55, r: 0.85, y: [0.2, 1.9], shape: 'drop' };
  }

  /** Мастер гремучих смесей: за спиной — медный обруч с пятью склянками реагентов, по нему от одной к другой бежит искра. */
  private catalyst() {
    const rig = this.float(this.back, new THREE.Group(), [0, 0.38, -0.12]);
    const metal = this.lit(0xffffff, 0x6a3408, 0.4, { metal: 0.8, rough: 0.28, vc: true });
    const N = 5, RR = 0.55;
    const at = (i: number): V3 => [Math.sin((i / N) * TAU) * RR, Math.cos((i / N) * TAU) * RR, 0];
    const frame = this.mesh(form('ctFrame', () => {
      const COP = 0xc87a3e, BR = 0xf0bc4a;
      const l: Daub[] = [[G.torus(0.44, 0.022, TAU, 8, 64), COP], [G.torus(0.395, 0.009, TAU, 6, 56), BR], [G.torus(0.14, 0.014, TAU, 7, 32), BR]];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU, m = a + TAU / N / 2;
        // Хомут под склянкой, спица к середине, змеевик между соседними
        l.push([G.torus(0.082, 0.014, TAU, 7, 20), BR, [Math.sin(a) * 0.53, Math.cos(a) * 0.53, 0], [Q90, 0, -a]], [G.cyl(0.011, 0.011, 0.29, 7), COP, [Math.sin(a) * 0.29, Math.cos(a) * 0.29, 0], [0, 0, -a]]);
        const loop = Array.from({ length: 15 }, (_, j): V3 => {
          const q = (j / 14 - 0.5) * 0.62;
          const w = (j / 14) * TAU * 3;
          const r = 0.5 + Math.cos(w) * 0.03;
          return [Math.sin(m + q) * r, Math.cos(m + q) * r, Math.sin(w) * 0.03];
        });
        l.push([tube(`ctCoil${i}`, loop, 0.011, 0.011, 6, 40), COP]);
        for (const s of [-1, 1]) l.push([G.ico(0.02, 1), 0xffe08a, [Math.sin(m + s * 0.31) * 0.47, Math.cos(m + s * 0.31) * 0.47, 0]]);
      }
      return painted(l);
    }), metal);
    rig.add(frame);
    const body = form('ctFlask', () => pieces([[lathe('ctFlaskL', [[0, 0], [0.062, 0.006], [0.1, 0.045], [0.108, 0.085], [0.088, 0.13], [0.04, 0.165], [0.03, 0.2]], 18), [0, 0, 0]]]));
    const cap = form('ctCap', () => painted([[lathe('ctCapL', [[0.03, 0.2], [0.034, 0.235], [0.05, 0.24], [0.05, 0.256], [0, 0.26]], 14), 0xe8fff8], [G.cyl(0.026, 0.022, 0.05, 9), 0xa8743e, [0, 0.27, 0]]]));
    const glass = this.lit(0xffffff, 0x3a6a5a, 0.35, { rough: 0.12, vc: true });
    const COL = [[0xa02804, 0xff7a1c, 0xfff0a0], [0x1a6ab8, 0x8adcff, 0xffffff], [0x2a38c8, 0x8a9cff, 0xffffff], [0x4a6a04, 0xc0e41c, 0xfcffc0], [0xa86a04, 0xffc838, 0xfffbe0]] as const;
    const flasks = COL.map(([d, m, h], i) => {
      const g = new THREE.Group();
      g.position.set(...at(i));
      const s = this.spark(m, 0.5, 0.5);
      s.position.set(0, 0.09, -0.02);
      g.add(this.mesh(body, this.stuff('gem', d, m, h, { on: [0.1 + i * 0.1, 0.6 + i * 0.1], blaze: 1.1 })), this.mesh(cap, glass), s);
      rig.add(g);
      return { g, s };
    });
    // Середина: шар, где всё смешивается
    const core = this.mesh(form('ctCore', () => pieces([[new THREE.SphereGeometry(0.115, 24, 18)]])), this.stuff('gem', 0x6a7a04, 0xe0e83a, 0xffffff, { on: [0.3, 0.8], blaze: 1.4 }));
    const halo = this.spark(0xe0f04a, 1.9, 0.3);
    halo.position.z = -0.1;
    const run = this.spark(0xfff2b0, 0.42, 0.9);
    rig.add(core, halo, run);
    // Вокруг летят цветные капли всех пяти смесей
    const bead = form('ctBead', () => pieces(Array.from({ length: 1 }, (): Piece => [G.ico(0.05, 2), [0, 0, 0], [0, 0, 0], [0.85, 0.85, 1.5]])));
    this.circle(bead, this.stuff('gem', 0x7a8a04, 0xe0f04a, 0xffffff, { on: [0, 0.01], blaze: 1.1 }), 5, { r: 0.96, y: 0.48, speed: 2.5, wob: 0.13, tilt: 0.45, nose: 'move', burst: 0.5 }, this.trail(5, 0.05, 0x6a5a04, 0xf0c828, 0xffffd8, { torn: 0.6, add: 0.7, op: 0.85 }));
    this.eyes(0xe8f86a);
    this.steps.push(({ t, blaze, flash, g }) => {
      const k = g(0, 0.5);
      frame.scale.setScalar(Math.max(0.001, k));
      const spin = Math.sin(t * 0.45) * 0.3 + (1 - k) * 3;
      rig.rotation.z = spin;
      rig.rotation.y = Math.sin(t * 0.6) * 0.12;
      const q = (t * (0.55 + blaze * 1.6)) % 1;
      const step = Math.floor(q * N);
      flasks.forEach(({ g: o, s }, i) => {
        // Склянка висит горлом вверх, как бы обруч ни повернулся
        o.rotation.z = -spin + Math.sin(t * 2 + i * 1.7) * 0.1;
        o.scale.setScalar(Math.max(0.001, g(0.15 + i * 0.1, 0.65 + i * 0.08)) * (1 + (i === step ? 0.16 : 0) + blaze * 0.15));
        s.material.opacity = (i === step ? 0.85 : 0.35) + blaze * 0.3 + flash * 0.3;
      });
      const a = q * TAU;
      run.position.set(Math.sin(a) * 0.44, Math.cos(a) * 0.44, 0.04);
      run.scale.setScalar(Math.max(0.001, g(0.5, 0.9)) * (0.3 + 0.16 * Math.sin(t * 31)));
      core.scale.setScalar(Math.max(0.001, g(0.3, 0.8)) * (1 + 0.07 * Math.sin(t * 6) + blaze * 0.5));
      halo.material.opacity = (0.2 + Math.sin(t * 2.3) * 0.05 + blaze * 0.5 + flash * 0.5) * k;
    });
    this.motes = { rate: 8, colors: [0xf0f86a, 0xffb040, 0x8adcff, 0xffffff], size: 0.12, vy: 0.65, r: 0.8, y: [0.25, 1.8], shape: 'spark' };
  }

  /** Дым тени за спиной: три ленты вьются восьмёркой от плеч к поясу и отстают от героя. */
  private cloak(deep: number, mid: number, hot: number) {
    const n = 3;
    const { heads } = this.trail(n, 0.13, deep, mid, hot, { torn: 0.9, add: 0.2, op: 0.9, on: [0.1, 0.6] });
    this.steps.push(({ t, blaze }) => {
      const ry = this.rig.root.rotation.y;
      const [s, c] = [Math.sin(ry), Math.cos(ry)];
      for (let i = 0; i < n; i++) {
        const a = t * (2.3 + blaze * 2.4) + (i / n) * TAU;
        const w = 1 + blaze * 0.5;
        const x = Math.cos(a) * 0.44 * w;
        const back = -0.3 - Math.sin(a) * 0.1 * w;
        heads[i].set(this.c.x + c * x + s * back, this.c.y + this.headY * (0.6 + 0.24 * Math.sin(a * 2 + i) * w), this.c.z - s * x + c * back);
      }
    });
  }

  // -------------------------------------------------------------- кадр

  /** Путь только что выбран: облик рождается на глазах. */
  birth() {
    this.bornT = -GATHER;
    this.fresh = true;
    for (const o of this.solids.values()) o.scale.setScalar(0.0001);
    for (const { t } of this.tails) t.reset();
  }

  private follow(dt: number) {
    const { root, head } = this.rig;
    head.updateWorldMatrix(true, false);
    this.c.setFromMatrixPosition(root.matrixWorld);
    V.setFromMatrixPosition(head.matrixWorld);
    const up = V.y - this.c.y;
    const ry = root.rotation.y;
    const jump = !(this.last.distanceToSquared(this.c) < 9);
    if (jump) {
      this.last.copy(this.c);
      this.yaw = ry;
      this.vel.set(0, 0, 0);
      this.headY = up;
      for (const { t } of this.tails) t.reset();
    }
    if (dt <= 0) return;
    const e = 1 - Math.exp(-dt * 9);
    V.copy(this.c).sub(this.last).divideScalar(dt);
    this.vel.lerp(V, e);
    this.last.copy(this.c);
    let dy = ry - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy)) / dt;
    this.yaw = ry;
    this.headY += (up - this.headY) * e;
    // Знак за спиной догоняет героя пружиной: на бегу отстаёт, в повороте заносит, на остановке качнётся
    const [s, c] = [Math.sin(ry), Math.cos(ry)];
    const fwd = this.vel.x * s + this.vel.z * c;
    const side = this.vel.x * c - this.vel.z * s;
    const w = this.sway;
    const h = Math.min(dt, 0.033);
    const pull = (x: number, v: number, to: number) => {
      v += ((to - x) * 70 - v * 9) * h;
      return [x + v * h, v] as const;
    };
    [w.x, w.vx] = pull(w.x, w.vx, clamp(-side * 0.028, -0.22, 0.22));
    [w.z, w.vz] = pull(w.z, w.vz, clamp(-fwd * 0.03, -0.24, 0.12));
    [w.r, w.vr] = pull(w.r, w.vr, clamp(-dy * 0.07, -0.55, 0.55));
    this.back.position.set(w.x, this.headY, -0.42 + w.z);
    this.back.rotation.set(-0.1 + w.z * 0.55, w.r, -w.x * 0.5);
  }

  /** cast — секунды с начала умения пути (99 — не применяет); wings — у вороньего клинка раскрыты крылья. */
  update(dt: number, o: { dead: boolean; cast: number; run: number; wings: boolean }) {
    this.t += dt;
    tickLooks();
    this.bornT += dt;
    const want = o.dead ? 0 : 1;
    this.k += (want - this.k) * (1 - Math.exp(-dt * 5));
    if (this.k > 0.995) this.k = 1;
    const b = o.cast < 1.1 && !o.dead ? 1 : 0;
    this.blaze += (b - this.blaze) * (1 - Math.exp(-dt * 7));
    const flash = this.bornT < 0 || this.bornT > 1.2 ? 0 : 1 - this.bornT / 1.2;
    this.a += dt * (1 + this.blaze * 2.2 + flash * 2.5);
    const show = this.k > 0.02 && this.bornT > 0;
    for (const f of this.holds) {
      f.visible = show;
      f.scale.setScalar(Math.max(0.001, this.k));
    }
    for (const f of this.world) f.visible = show;
    if (this.fresh) {
      // Топоры, короба и глыбы вырастают с небольшим перелётом
      const x = clamp((this.bornT - 0.12) / 0.62, 0, 1);
      const k = x <= 0 ? 0.0001 : 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;
      for (const o of this.solids.values()) o.scale.setScalar(k);
      this.fresh = x < 1;
    }
    this.follow(dt);
    if (!show) return;
    const at = this.bornT / GROW;
    const g = (a: number, c: number) => {
      const x = clamp((at - a) / Math.max(0.001, c - a), 0, 1);
      return x * x * (3 - 2 * x);
    };
    for (const m of this.matter) {
      m.m.grow = g(m.on[0], m.on[1]);
      m.m.hot = this.blaze * m.hot + flash * 0.9;
    }
    const s: LookState = { dt, t: this.t, a: this.a, blaze: this.blaze, run: o.run, wings: o.wings, flash, g };
    for (const f of this.steps) f(s);
    for (const e of this.tails) {
      e.t.op = this.k * g(e.on[0], e.on[1]) * e.t.base;
      e.t.update(dt, e.heads);
    }
  }

  /** Искры пути вокруг героя (зовёт движок). */
  emit(fx: Particles, x: number, z: number, dt: number) {
    if (this.k < 0.5 || this.bornT < 0.1) return;
    if (this.path === 'gunner' && this.steam <= 0) {
      this.steam = 0.32;
      this.rig.torso.updateWorldMatrix(true, false);
      for (const s of [-1, 1]) {
        V.set(s * 0.1, 1.36, -0.6).applyMatrix4(this.rig.torso.matrixWorld);
        fx.puff({ x: V.x, y: V.y, z: V.z, vx: (R() - 0.5) * 0.2, vy: 0.9, vz: (R() - 0.5) * 0.2, life: 0.9, size: 0.13, grow: 0.42, color: 0xf0ece4, alpha: 0.4, shape: 'smoke' });
      }
    }
    const m = this.motes;
    if (R() >= m.rate * (1 + this.blaze * 3) * dt * fx.density) return;
    const a = R() * TAU;
    const r = m.r * (0.5 + R() * 0.5);
    fx.glow({ x: x + Math.sin(a) * r, y: m.y[0] + R() * (m.y[1] - m.y[0]), z: z + Math.cos(a) * r, vx: (R() - 0.5) * 0.3, vy: m.vy * (0.6 + R() * 0.8), vz: (R() - 0.5) * 0.3, life: 0.8 + R() * 0.5, size: m.size * (0.7 + R() * 0.7), grow: -0.06, color: pick(m.colors), gravity: m.g, shape: m.shape, spin: m.spin });
  }

  dispose() {
    for (const o of this.all) o.removeFromParent();
    for (const m of this.mats) m.dispose();
    for (const f of this.drops) f();
  }
}
const Q90 = -Math.PI / 2;
/** Как painted, но у деталей с готовыми цветами в вершинах (ракета) они сохраняются. */
function paintedKeep(list: Parameters<typeof painted>[0]): THREE.BufferGeometry {
  const plainOnes = list.filter(([g]) => !g.attributes.color);
  const own = list.filter(([g]) => g.attributes.color);
  const geos = own.map(([g0, , p = [0, 0, 0], r = [0, 0, 0], s = 1]) => {
    const g = g0.clone();
    return g.applyMatrix4(M.compose(V.set(...p), Q2.setFromEuler(E.set(...r)), typeof s === 'number' ? V2.set(s, s, s) : V2.set(...s)));
  });
  const out = mergeGeometries([painted(plainOnes), ...geos])!;
  for (const g of geos) g.dispose();
  return out;
}
