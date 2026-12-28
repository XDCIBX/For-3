import * as THREE from 'three';
import type { HeroClass, PathId } from '@game/shared';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FACE } from './face';
import { leafy, G, part } from './toon';
import { cloudTex, leafCardTex, rimTex, softTex, swirlTex } from './textures';
import { featherGeo } from './garments';
import { plate, tube, type Pt } from './forge';
import { flameMat } from './companions';
import { glowSprite, texMat } from './fxkit';
import { rocketModel } from './powers';
import { GhostWolf } from './spectral';
import { boulderGeo, leafCards } from './rocks';
import type { Particles } from './particles';

/**
 * Вид пути (с 10-й волны): то, что видно на герое издалека и поверх любого доспеха из лавки. Твёрдые детали
 * садятся на торс и плечи и склеиваются с героем, светящиеся парят за спиной или кружат рядом.
 */

type V3 = [number, number, number];
const TAU = Math.PI * 2;
const R = Math.random;
const pick = <T>(a: T[]): T => a[(R() * a.length) | 0];

export interface LookRig {
  torso: THREE.Object3D;
  head: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  root: THREE.Object3D;
}

/** Слить детали одного цвета в одну геометрию (одна отрисовка). */
function fuse(list: [THREE.BufferGeometry, V3?, V3?, (number | V3)?][]): THREE.BufferGeometry {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const geos = list.map(([g0, p = [0, 0, 0], r = [0, 0, 0], s = 1]) => {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    q.setFromEuler(new THREE.Euler(...r));
    m.compose(new THREE.Vector3(...p), q, typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
    return g.applyMatrix4(m);
  });
  const out = mergeGeometries(geos)!;
  for (const g of geos) g.dispose();
  return out;
}

/** Гранёный кристалл: остриё вверх, основание в нуле. */
const shardGeo = (r: number, h: number) => {
  const g = new THREE.CylinderGeometry(0, r, h * 0.62, 5, 1).translate(0, h * 0.69, 0);
  const b = new THREE.CylinderGeometry(r, r * 0.35, h * 0.38, 5, 1).translate(0, h * 0.19, 0);
  const m = mergeGeometries([g.toNonIndexed(), b.toNonIndexed()])!;
  m.computeVertexNormals();
  return m;
};

/** Ломаная молния-лента между двумя точками; каждый вызов — новый излом. */
function arcLine(geo: THREE.BufferGeometry, a: THREE.Vector3, b: THREE.Vector3, w: number, jag: number) {
  const n = 7;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    p.lerpVectors(a, b, i / n);
    const e = i && i < n ? jag : 0;
    p.x += (R() - 0.5) * e;
    p.y += (R() - 0.5) * e;
    p.z += (R() - 0.5) * e;
    const h = w * (1 - Math.abs(i / n - 0.5) * 1.2);
    pos.setXYZ(i * 2, p.x, p.y - h, p.z);
    pos.setXYZ(i * 2 + 1, p.x, p.y + h, p.z);
  }
  pos.needsUpdate = true;
}
const lineGeo = () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
  const idx: number[] = [];
  for (let i = 0; i < 7; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  g.setIndex(idx);
  return g;
};

/** Язык пламени: открытый конус со своим шейдером (развёртка: v — от основания к кончику). */
const flameGeo = (r: number, h: number) => {
  const g = new THREE.CylinderGeometry(1, 1, h, 16, 10, true).translate(0, h / 2, 0);
  const p = g.attributes.position as THREE.BufferAttribute;
  // Капля: узко у корня, пузатая внизу, сходит в острие
  for (let i = 0; i < p.count; i++) {
    const v = Math.min(1, Math.max(0, p.getY(i) / h));
    const k = r * (0.55 + 0.75 * Math.sin(Math.min(1, v * 2.6) * Math.PI * 0.5)) * Math.pow(1 - v, 0.75) + r * 0.03;
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  return g;
};

interface LookState {
  dt: number;
  t: number;
  /** 0 — покой, 1 — герой применяет умение пути. */
  blaze: number;
  run: number;
}

const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();

export class PathLook {
  readonly path: PathId;
  /** Всё парящее: гаснет, когда герой падает. */
  private floats: THREE.Object3D[] = [];
  private all: THREE.Object3D[] = [];
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private steps: ((s: LookState) => void)[] = [];
  private k = 1;
  private blaze = 0;
  private t = R() * 10;
  private motes: { rate: number; colors: number[]; size: number; vy: number; r: number; y: [number, number]; puff?: boolean; g?: number };

  constructor(path: PathId, cls: HeroClass, private rig: LookRig) {
    this.path = path;
    this.motes = { rate: 5, colors: [0xffffff], size: 0.12, vy: 0.7, r: 0.5, y: [0.3, 1.6] };
    this[path](cls);
  }

  // -------------------------------------------------------------- сборка

  /** Твёрдая деталь: склеится с героем. */
  private solid(to: THREE.Object3D, o: THREE.Object3D) {
    to.add(o);
    this.all.push(o);
    return o;
  }
  /** Парящая или светящаяся деталь: рисуется сама. */
  private float<T extends THREE.Object3D>(to: THREE.Object3D, o: T, pos: V3 = [0, 0, 0]): T {
    o.position.set(...pos);
    to.add(o);
    this.all.push(o);
    this.floats.push(o);
    return o;
  }
  private own<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }
  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shared = false) {
    if (!shared) this.geos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.userData.noBake = true;
    return m;
  }
  private lit(color: number, glowCol: number, k = 0.8, o: { op?: number; rough?: number; metal?: number } = {}) {
    return this.own(new THREE.MeshStandardMaterial({ color, emissive: glowCol, emissiveIntensity: k, roughness: o.rough ?? 0.35, metalness: o.metal ?? 0, transparent: o.op !== undefined, opacity: o.op ?? 1, envMapIntensity: 0.7 }));
  }
  private quad(tex: THREE.Texture, color: number, size: number, op = 1, add = false) {
    const m = this.mesh(new THREE.PlaneGeometry(size, size), this.own(texMat(tex, color, op, add))) as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    m.material.polygonOffset = false;
    return m;
  }
  private spark(color: number, size: number, op = 0.6, add = true) {
    const s = glowSprite(color, size, op, add);
    this.own(s.material);
    return s;
  }
  /** Огонь на плечах: по языку на каждом, цвета от сердцевины к краю. */
  private shoulders(c0: number, c1: number, c2: number, h = 0.95, r = 0.19) {
    const mat = this.own(flameMat(c0, c1, c2, 4, 1.7));
    const geo = flameGeo(r, h);
    for (const [arm, s] of [[this.rig.armL, -1], [this.rig.armR, 1]] as const) {
      const g = this.float(arm, new THREE.Group(), [s * 0.05, 0.02, -0.03]);
      const f = this.mesh(geo, mat, true);
      f.rotation.y = s;
      f.renderOrder = 4;
      g.add(f);
      this.steps.push(({ t, blaze, run }) => {
        // Огонь тянется вверх, как бы ни махнула рука и ни наклонился герой, — иначе в рывке он закрывал лицо
        arm.getWorldQuaternion(Q1).invert();
        g.quaternion.copy(Q1).multiply(this.rig.root.getWorldQuaternion(Q2));
        f.scale.set(1, (1 + Math.sin(t * 7 + s) * 0.08) * (1 + blaze * 0.7), 1);
        f.rotation.x = -0.25 - run * 0.75;
        f.rotation.z = -s * 0.12;
      });
    }
    this.geos.push(geo);
  }
  /** Горящие глаза: видны и в прорезь шлема. */
  private eyes(cls: HeroClass, color: number) {
    if (cls === 'werewolf') return;
    const e = FACE[cls].eye;
    for (const s of [-1, 1]) {
      const o = this.float(this.rig.head, this.spark(color, 0.24, 0.8), [s * e.x, e.y, 0.43]);
      this.steps.push(({ t, blaze }) => o.scale.setScalar(0.22 + Math.sin(t * 5) * 0.02 + blaze * 0.3));
    }
  }

  // -------------------------------------------------------------- воин

  /** Паладин: солнечный диск за головой и крылья света. */
  private paladin() {
    const gold = this.lit(0xffc638, 0xffa010, 0.55, { metal: 0.5, rough: 0.28 });
    const rays: Parameters<typeof fuse>[0] = [
      [G.torus(0.4, 0.02, TAU, 6, 40)],
      [G.torus(0.33, 0.009, TAU, 5, 36)],
    ];
    const ray = plate('sunRay', [[0, 0.17], [0.032, 0.015], [0, -0.02], [-0.032, 0.015]], 0.02, 0.006);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      rays.push([ray, [Math.sin(a) * 0.435, Math.cos(a) * 0.435, 0], [0, 0, -a], i % 3 ? [0.75, 0.55, 1] : [1.25, 1.35, 1]]);
    }
    for (let i = 0; i < 8; i++) rays.push([G.ico(0.024, 0), [Math.sin((i / 8) * TAU) * 0.365, Math.cos((i / 8) * TAU) * 0.365, 0.004]]);
    const sun = this.float(this.rig.torso, new THREE.Group(), [0, 1.2, -0.44]);
    const disc = this.mesh(fuse(rays), gold);
    const back = this.spark(0xffd050, 1.7, 0.42);
    back.position.z = -0.03;
    sun.add(disc, back);
    // Крылья света: перья веером, каждое следующее ниже и короче
    const wm = this.own(new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.88, depthWrite: false }));
    const we = this.own(new THREE.MeshBasicMaterial({ color: 0xffbe3a, transparent: true, opacity: 0.8, depthWrite: false }));
    const wings = [-1, 1].map((s) => {
      const g = this.float(this.rig.torso, new THREE.Group(), [s * 0.1, 0.62, -0.4]);
      const inner: Parameters<typeof fuse>[0] = [];
      const outer: Parameters<typeof fuse>[0] = [];
      for (let i = 0; i < 7; i++) {
        const a = -s * (0.5 + i * 0.27);
        const L = 1.02 - i * 0.09;
        outer.push([featherGeo(1, 0.085, 0.12, 4), [s * i * 0.012, -i * 0.035, -0.012 * i], [-0.12, 0, a], [1.25, L * 1.06, 1]]);
        inner.push([featherGeo(1, 0.085, 0.12, 4), [s * i * 0.012, -i * 0.035, -0.012 * i + 0.012], [-0.12, 0, a], [0.78, L * 0.94, 1]]);
      }
      const o = this.mesh(fuse(outer), we);
      const n = this.mesh(fuse(inner), wm);
      o.renderOrder = 3;
      n.renderOrder = 4;
      g.add(o, n);
      return g;
    });
    this.steps.push(({ t, blaze, run }) => {
      disc.rotation.z = t * 0.25;
      sun.scale.setScalar(1 + Math.sin(t * 2) * 0.02 + blaze * 0.25);
      back.material.opacity = 0.38 + Math.sin(t * 2) * 0.06 + blaze * 0.35;
      wings.forEach((w, i) => {
        const s = i ? 1 : -1;
        w.rotation.y = s * (0.42 + run * 0.35 - blaze * 0.35 + Math.sin(t * 1.6) * 0.06);
        w.rotation.z = s * (Math.sin(t * 1.6 + 0.6) * 0.05 + blaze * 0.3 - run * 0.12);
      });
    });
    this.motes = { rate: 7, colors: [0xffe28a, 0xffc040, 0xfff6d8], size: 0.13, vy: 0.8, r: 0.65, y: [0.2, 1.8] };
  }

  /** Берсерк: два топора крест-накрест за спиной, плечи в огне. */
  private berserker(cls: HeroClass) {
    const head: Pt[] = [[0.02, 0.07], [0.13, 0.15], [0.24, 0.19], [0.27, 0.06], [0.27, -0.06], [0.24, -0.19], [0.13, -0.15], [0.02, -0.07]];
    const edge: Pt[] = [[0.235, 0.2], [0.275, 0.07], [0.275, -0.07], [0.235, -0.2], [0.265, -0.205], [0.32, -0.07], [0.32, 0.07], [0.265, 0.205]];
    const hot = this.lit(0xff5a30, 0xff2208, 1.5);
    const edges: Parameters<typeof fuse>[0] = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(0, 0.5, -0.37 - (s > 0 ? 0.05 : 0));
      g.rotation.z = s * 0.72;
      g.add(part(G.cyl(0.021, 0.024, 1.35, 8), 0x3a2218, { outline: false }));
      g.add(part(plate('bkAxe', head, 0.05, 0.016), 0x8e7f84, { pos: [0, 0.5, 0], metal: 0.55, rough: 0.42, outline: false }));
      g.add(part(plate('bkAxe', head, 0.05, 0.016), 0x8e7f84, { pos: [0, 0.5, 0], rot: [0, Math.PI, 0], metal: 0.55, rough: 0.42, outline: false }));
      g.add(part(G.cyl(0.036, 0.036, 0.17, 8), 0x8a7050, { pos: [0, 0.5, 0], metal: 0.8, rough: 0.3, outline: false }));
      g.add(part(G.cone(0.026, 0.13, 6), 0xb8b0a8, { pos: [0, 0.73, 0], metal: 0.8, rough: 0.3, outline: false }));
      g.add(part(G.sphere(0.036, 8, 6), 0x8a7050, { pos: [0, -0.68, 0], metal: 0.8, rough: 0.3, outline: false }));
      this.solid(this.rig.torso, g);
      for (const f of [0, Math.PI]) {
        const m = new THREE.Matrix4().makeRotationZ(s * 0.72).multiply(new THREE.Matrix4().makeTranslation(0, 0.5, 0)).multiply(new THREE.Matrix4().makeRotationY(f));
        const e = new THREE.Euler().setFromRotationMatrix(m);
        const p = new THREE.Vector3().setFromMatrixPosition(m);
        edges.push([plate('bkEdge', edge, 0.03, 0.008), [p.x, p.y + 0.5, p.z + g.position.z], [e.x, e.y, e.z]]);
      }
    }
    const em = this.mesh(fuse(edges), hot);
    this.solid(this.rig.torso, em);
    this.shoulders(0xffe08a, 0xff5a1c, 0xb00a08);
    this.eyes(cls, 0xff3010);
    this.steps.push(({ t, blaze }) => (hot.emissiveIntensity = 1.2 + Math.sin(t * 4) * 0.35 + blaze * 2));
    this.motes = { rate: 9, colors: [0xff5a20, 0xff9a40, 0xd01810], size: 0.12, vy: 1.5, r: 0.45, y: [0.4, 1.4] };
  }

  // -------------------------------------------------------------- маг

  /** Повелитель льда: веер ледяных осколков за плечами и снежинки вокруг. */
  private frost(cls: HeroClass) {
    const ice = this.lit(0xc4efff, 0x2a9ad8, 0.42, { rough: 0.12, op: 0.93 });
    const core = this.lit(0xffffff, 0x8adcff, 0.7, { rough: 0.2 });
    const g = this.float(this.rig.torso, new THREE.Group(), [0, 0.72, -0.46]);
    const sh = Array.from({ length: 7 }, (_, i) => {
      const a = (i - 3) * 0.44;
      const L = 0.66 - Math.abs(i - 3) * 0.075;
      const o = new THREE.Group();
      o.rotation.z = -a;
      const m = this.mesh(shardGeo(0.075, L), ice);
      const c = this.mesh(shardGeo(0.03, L * 0.72), core);
      c.position.y = L * 0.12;
      c.position.z = 0.045;
      const p = new THREE.Group();
      p.add(m, c);
      o.add(p);
      g.add(o);
      return p;
    });
    const halo = this.spark(0x7adcff, 1.7, 0.3);
    halo.position.set(0, 0.3, -0.1);
    g.add(halo);
    // Наросты льда на плечах
    for (const [arm, s] of [[this.rig.armL, -1], [this.rig.armR, 1]] as const) {
      const m = this.mesh(fuse([[shardGeo(0.055, 0.34), [0, 0.08, 0], [0, 0, -s * 0.35]], [shardGeo(0.045, 0.25), [s * 0.06, 0.06, 0.05], [0.4, 0, -s * 0.85]], [shardGeo(0.04, 0.22), [s * 0.05, 0.05, -0.07], [-0.5, 0, -s * 0.7]]]), ice);
      this.solid(arm, m);
    }
    this.eyes(cls, 0x6adfff);
    this.steps.push(({ t, blaze, run }) => {
      sh.forEach((p, i) => {
        p.position.y = 0.34 + Math.sin(t * 1.7 + i * 0.9) * 0.035 + blaze * 0.3;
        p.rotation.y = Math.sin(t * 0.8 + i) * 0.4;
      });
      g.rotation.x = -0.18 - run * 0.25;
      halo.material.opacity = 0.26 + Math.sin(t * 2) * 0.05 + blaze * 0.4;
    });
    this.motes = { rate: 8, colors: [0xffffff, 0xbfeaff, 0x7accff], size: 0.1, vy: -0.45, r: 0.7, y: [0.9, 2.1] };
  }

  /** Повелитель огня: огненное кольцо за спиной, угли на орбите. */
  private pyro(cls: HeroClass) {
    const fm = this.own(flameMat(0xfff0a0, 0xff8a1c, 0xd02806, 11, 1.5));
    // Кольцо языков: воронка с развёрткой по кругу
    const geo = new THREE.CylinderGeometry(0.72, 0.36, 0.0001, 48, 1, true);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = uv.getX(i) * TAU;
      const r = uv.getY(i) > 0.5 ? 0.78 : 0.3;
      p.setXYZ(i, Math.sin(a) * r, Math.cos(a) * r, 0);
    }
    const ring = this.float(this.rig.torso, new THREE.Group(), [0, 0.95, -0.45]);
    const fl = this.mesh(geo, fm);
    fl.renderOrder = 3;
    const rim = this.mesh(fuse([[G.torus(0.33, 0.022, TAU, 6, 36)], [G.torus(0.27, 0.01, TAU, 5, 30)]]), this.lit(0xffa030, 0xff6a08, 1.3));
    const back = this.spark(0xff7a18, 1.8, 0.35);
    back.position.z = -0.05;
    ring.add(fl, rim, back);
    const orb = this.float(this.rig.root, new THREE.Group(), [0, 1.15, 0]);
    const hot = this.lit(0xffd070, 0xff7a10, 1.6);
    const balls = Array.from({ length: 3 }, () => {
      const b = new THREE.Group();
      const f = this.mesh(flameGeo(0.085, 0.36), fm, false);
      f.rotation.x = -Math.PI / 2;
      f.renderOrder = 4;
      b.add(this.mesh(G.sphere(0.062, 10, 8), hot, true), f, this.spark(0xff8a20, 0.42, 0.6));
      orb.add(b);
      return b;
    });
    this.eyes(cls, 0xff9a30);
    this.steps.push(({ t, blaze, run }) => {
      ring.rotation.x = -0.14 - run * 0.2;
      ring.scale.setScalar(1 + blaze * 0.4 + Math.sin(t * 3) * 0.025);
      rim.rotation.z = t * 0.5;
      balls.forEach((b, i) => {
        const a = t * (1.7 + blaze * 3) + (i / 3) * TAU;
        const r = 0.78 + Math.sin(t * 1.3 + i) * 0.05;
        b.position.set(Math.sin(a) * r, Math.sin(t * 2.1 + i * 2) * 0.12, Math.cos(a) * r);
        b.rotation.y = a + Math.PI / 2;
      });
    });
    this.motes = { rate: 8, colors: [0xffb040, 0xff6a18, 0xffe080], size: 0.11, vy: 1.3, r: 0.5, y: [0.7, 1.8] };
  }

  // -------------------------------------------------------------- лучник

  /** Соколиный глаз: веер световых стрел за спиной и прицел перед глазом. */
  private hawkeye() {
    const gold = this.lit(0xf0ff9a, 0xb8e030, 0.75);
    const tip = this.lit(0xffffff, 0xf4ffc0, 0.9);
    const g = this.float(this.rig.torso, new THREE.Group(), [0, 0.6, -0.48]);
    const shaft = fuse([
      [G.cyl(0.011, 0.011, 0.7, 6), [0, 0.35, 0]],
      ...[0, 1, 2].map((i) => [plate('hkFl', [[0.006, 0], [0.055, -0.03], [0.055, 0.09], [0.006, 0.15]], 0.006, 0.001), [0, 0.02, 0], [0, (i / 3) * TAU, 0]] as [THREE.BufferGeometry, V3, V3]),
    ]);
    const headG = fuse([[plate('hkTip', [[0, 0.17], [0.05, 0.02], [0.018, 0.035], [0, 0], [-0.018, 0.035], [-0.05, 0.02]], 0.022, 0.006), [0, 0.7, 0]]]);
    this.geos.push(shaft, headG);
    const arrows = Array.from({ length: 5 }, (_, i) => {
      const o = new THREE.Group();
      o.rotation.z = -(i - 2) * 0.4;
      const p = new THREE.Group();
      p.add(this.mesh(shaft, gold, true), this.mesh(headG, tip, true));
      o.add(p);
      g.add(o);
      return p;
    });
    const halo = this.spark(0xe0ff70, 1.6, 0.26);
    halo.position.set(0, 0.5, -0.08);
    g.add(halo);
    const eye = this.float(this.rig.head, new THREE.Group(), [FACE.archer.eye.x, FACE.archer.eye.y, 0.6]);
    const sight = this.mesh(fuse([[G.torus(0.1, 0.007, TAU, 5, 26)], [G.torus(0.055, 0.004, TAU, 4, 18)], ...[0, 1, 2, 3].map((i) => [G.box(0.008, 0.06, 0.008), [Math.sin((i / 4) * TAU) * 0.115, Math.cos((i / 4) * TAU) * 0.115, 0], [0, 0, -(i / 4) * TAU]] as [THREE.BufferGeometry, V3, V3])]), gold);
    eye.add(sight, this.spark(0xe8ff80, 0.22, 0.5));
    this.steps.push(({ t, blaze, run }) => {
      arrows.forEach((p, i) => {
        p.position.y = 0.2 + Math.sin(t * 1.8 + i * 1.2) * 0.03 + blaze * 0.25;
        p.rotation.y = t * 0.6 + i;
      });
      g.rotation.x = -0.2 - run * 0.25;
      sight.rotation.z = t * 0.8;
      eye.scale.setScalar(1 + blaze * 0.6);
    });
    this.motes = { rate: 5, colors: [0xf4ffb0, 0xd0f060, 0xffffff], size: 0.1, vy: 0.5, r: 0.6, y: [0.6, 1.9] };
  }

  /** Стрелок бури: грозовая тучка над плечом, разряды по телу, ленты ветра. */
  private tempest(cls: HeroClass) {
    const cl = this.float(this.rig.root, new THREE.Group(), [0, 2.35, -0.55]);
    const cols = [0x2e3a5c, 0x46557e, 0x5e6e9c, 0x7e90bc, 0x3a486e, 0x90a2cc];
    const puffs = cols.map((c, i) => {
      const m = this.own(new THREE.SpriteMaterial({ map: cloudTex(), color: c, transparent: true, opacity: 0.94, depthWrite: false, rotation: i * 1.3 }));
      const s = new THREE.Sprite(m);
      s.position.set(Math.cos(i * 1.9) * 0.27, (i % 3) * 0.07, Math.sin(i * 1.9) * 0.12);
      s.scale.set(0.74 - (i % 3) * 0.09, 0.54 - (i % 3) * 0.05, 1);
      s.renderOrder = 4 + (i % 3);
      cl.add(s);
      return s;
    });
    const flashS = this.spark(0xbfe4ff, 0.9, 0);
    flashS.renderOrder = 8;
    cl.add(flashS);
    const bolt = this.own(new THREE.MeshBasicMaterial({ color: 0xd8f0ff, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
    const blue = this.own(new THREE.MeshBasicMaterial({ color: 0x3a9aff, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }));
    const arcs = Array.from({ length: 3 }, (_, i) => {
      const [a, b] = [this.mesh(lineGeo(), blue), this.mesh(lineGeo(), bolt)];
      a.renderOrder = 5;
      b.renderOrder = 6;
      a.frustumCulled = b.frustumCulled = false;
      const g = this.float(this.rig.root, new THREE.Group());
      g.add(a, b);
      return { a, b, g, next: i * 0.4, on: 0 };
    });
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();
    this.eyes(cls, 0x7accff);
    let fl = 0;
    this.steps.push(({ t, dt, blaze, run }) => {
      cl.position.set(Math.sin(t * 0.7) * 0.08, 2.32 + Math.sin(t * 1.3) * 0.05, -0.5 - run * 0.2);
      cl.scale.setScalar(0.82 + blaze * 0.45);
      puffs.forEach((s, i) => (s.material.rotation = i * 1.3 + Math.sin(t * 0.5 + i) * 0.25));
      fl = Math.max(0, fl - dt * 5);
      flashS.material.opacity = fl * 0.9;
      for (const [i, q] of arcs.entries()) {
        q.next -= dt * (1 + blaze * 4);
        if (q.next < 0) {
          q.next = 0.45 + R() * 0.9;
          q.on = 0.16;
          if (!i) {
            // Из тучки в землю рядом с героем
            v1.set(cl.position.x, cl.position.y - 0.1, cl.position.z);
            v2.set(v1.x + (R() - 0.5) * 0.7, 0.05, v1.z + (R() - 0.5) * 0.5);
            fl = 1;
          } else {
            const a = R() * TAU;
            v1.set(Math.sin(a) * 0.38, 0.4 + R() * 0.5, Math.cos(a) * 0.38);
            v2.set(Math.sin(a + 0.9) * 0.45, 1 + R() * 0.5, Math.cos(a + 0.9) * 0.45);
          }
          const J = i ? 0.22 : 0.4;
          arcLine(q.a.geometry, v1, v2, i ? 0.028 : 0.042, J);
          (q.b.geometry.attributes.position as THREE.BufferAttribute).copy(q.a.geometry.attributes.position as THREE.BufferAttribute);
          const p = q.b.geometry.attributes.position as THREE.BufferAttribute;
          for (let j = 0; j < 8; j++) {
            const m = (p.getY(j * 2) + p.getY(j * 2 + 1)) / 2;
            p.setY(j * 2, m - 0.01);
            p.setY(j * 2 + 1, m + 0.01);
          }
          p.needsUpdate = true;
        }
        q.on -= dt;
        q.g.visible = q.on > 0;
      }
    });
    this.motes = { rate: 5, colors: [0x8ad0ff, 0xffffff, 0x4aa0ff], size: 0.09, vy: 1.1, r: 0.55, y: [0.3, 1.7] };
  }

  // -------------------------------------------------------------- охотник

  /** Владыка бездны: чёрное солнце за спиной и обломки на орбите. */
  private voidlord(cls: HeroClass) {
    const g = this.float(this.rig.torso, new THREE.Group(), [0, 1.12, -0.52]);
    const sw = this.quad(swirlTex(), 0x8a2aff, 1.35, 0.9);
    const sw2 = this.quad(swirlTex(), 0xd8a0ff, 0.95, 0.7, true);
    const hole = this.quad(softTex(), 0x05000c, 0.86, 1);
    const disc = this.mesh(new THREE.CircleGeometry(0.2, 36), this.own(new THREE.MeshBasicMaterial({ color: 0x030006, side: THREE.DoubleSide })));
    const rim = this.mesh(fuse([[G.torus(0.212, 0.013, TAU, 6, 40)]]), this.lit(0xf0d8ff, 0xa040ff, 1.8));
    hole.position.z = 0.006;
    sw2.position.z = 0.003;
    disc.position.z = rim.position.z = 0.01;
    [sw, sw2, hole].forEach((m, i) => (m.renderOrder = 3 + i * 0.1));
    disc.renderOrder = rim.renderOrder = 4;
    g.add(sw, sw2, hole, disc, rim);
    const dark = this.lit(0x2a1c48, 0x7a2ae8, 0.55, { rough: 0.3 });
    const orb = this.float(this.rig.root, new THREE.Group(), [0, 1.05, 0]);
    const rocks = Array.from({ length: 6 }, (_, i) => {
      const m = this.mesh(shardGeo(0.045 + (i % 3) * 0.012, 0.2 + (i % 2) * 0.08), dark);
      orb.add(m);
      return m;
    });
    this.eyes(cls, 0xb05aff);
    this.steps.push(({ t, blaze, run }) => {
      sw.rotation.z = -t * 1.3;
      sw2.rotation.z = -t * 2.1;
      g.scale.setScalar(1 + Math.sin(t * 2.2) * 0.03 + blaze * 0.5);
      g.rotation.x = -0.12 - run * 0.15;
      rocks.forEach((m, i) => {
        const a = -t * (0.8 + blaze * 2) + (i / 6) * TAU;
        const r = 0.72 + (i % 3) * 0.09;
        m.position.set(Math.sin(a) * r, Math.sin(t * 1.4 + i * 1.7) * 0.22, Math.cos(a) * r);
        m.rotation.set(t * 0.8 + i, t * 0.6, i);
      });
    });
    this.motes = { rate: 8, colors: [0xb05aff, 0x6a1ad8, 0xe8c0ff], size: 0.12, vy: 0.5, r: 0.7, y: [0.2, 1.7] };
  }

  /** Предвестник: плечи в синем пламени, запасные клинки-полумесяцы за спиной, холодный свет в глазах. */
  private avenger(cls: HeroClass) {
    this.shoulders(0xeaf4ff, 0x4a86ff, 0x1430a0);
    const blue = this.lit(0xa8c8ff, 0x2a62f0, 0.95);
    const steel = 0x7d88a0;
    const bl: Pt[] = [[-0.03, 0], [0.05, 0.02], [0.14, 0.24], [0.15, 0.5], [0.05, 0.8], [0.06, 0.5], [0.03, 0.25]];
    const ed: Pt[] = [[0.05, 0.02], [0.085, 0.03], [0.175, 0.24], [0.185, 0.51], [0.05, 0.84], [0.15, 0.5], [0.14, 0.24]];
    for (const s of [-1, 1])
      for (let i = 0; i < 2; i++) {
        const pos: V3 = [s * (0.1 + i * 0.05), 0.42 - i * 0.2, -0.36 - i * 0.04];
        const rot: V3 = [-0.3, 0, -s * (0.5 + i * 0.62)];
        const sc: V3 = [s * (1 - i * 0.12), 1 - i * 0.18, 1];
        this.solid(this.rig.torso, part(plate('avBl', bl, 0.036, 0.01), steel, { pos, rot, scale: sc, metal: 0.5, rough: 0.4, outline: false }));
        const e = this.mesh(plate('avEd', ed, 0.02, 0.006), blue, true);
        e.position.set(...pos);
        e.rotation.set(...rot);
        e.scale.set(...sc);
        this.solid(this.rig.torso, e);
      }
    this.eyes(cls, 0x6aa0ff);
    this.steps.push(({ t, blaze }) => (blue.emissiveIntensity = 0.85 + Math.sin(t * 3.4) * 0.25 + blaze * 1.8));
    this.motes = { rate: 9, colors: [0x5a92ff, 0x2a52d8, 0xd8e6ff], size: 0.12, vy: 1.4, r: 0.45, y: [0.5, 1.5] };
  }

  // -------------------------------------------------------------- призыватель

  /** Вожак духов: призрачный волк бежит вокруг хозяина. */
  private wildcaller(cls: HeroClass) {
    const orb = this.float(this.rig.root, new THREE.Group());
    const w = new GhostWolf(true);
    w.g.scale.setScalar(0.5);
    orb.add(w.g);
    w.g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) this.own(m.material as THREE.Material);
    });
    const ring = this.quad(rimTex(), 0x2ad0b8, 2.5, 0.35);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    ring.renderOrder = 1;
    orb.add(ring);
    // Волчий череп-оплечье: морды смотрят в стороны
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
      }
      this.solid(arm, g);
      for (const q of [-1, 1]) {
        const e = this.spark(0x4affe0, 0.11, 0.9);
        const h = new THREE.Vector3(q * 0.042, 0.02, 0.105).applyEuler(g.rotation).add(g.position);
        this.float(arm, e, [h.x, h.y, h.z]);
      }
    }
    this.eyes(cls, 0x5affe0);
    this.steps.push(({ t, blaze }) => {
      const a = t * (1.5 + blaze * 2);
      w.g.position.set(Math.sin(a) * 1.05, 0.02, Math.cos(a) * 1.05);
      w.g.rotation.y = a + Math.PI / 2;
      w.run(t * 0.62);
      ring.rotation.z = -a;
    });
    this.motes = { rate: 5, colors: [0x7affe8, 0x2ac8b0, 0xffffff], size: 0.12, vy: 0.7, r: 0.9, y: [0.1, 1.4] };
  }

  /** Хранитель рощи: живые ветви-рога с листвой за плечами, листья на ветру. */
  private grove() {
    const bark = 0x5a3e26;
    const balls: [number, number, number, number][] = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.add(part(tube(`gvA${s}`, [[s * 0.05, 0.35, -0.3], [s * 0.2, 0.65, -0.42], [s * 0.42, 0.95, -0.42], [s * 0.5, 1.3, -0.34], [s * 0.44, 1.62, -0.28]], 0.05, 0.012, 7, 22), bark, { rough: 0.9, outline: false }));
      g.add(part(tube(`gvB${s}`, [[s * 0.36, 0.86, -0.42], [s * 0.6, 1.0, -0.42], [s * 0.76, 1.24, -0.36]], 0.03, 0.009, 6, 14), bark, { rough: 0.9, outline: false }));
      g.add(part(tube(`gvC${s}`, [[s * 0.49, 1.2, -0.36], [s * 0.36, 1.36, -0.44], [s * 0.28, 1.56, -0.46]], 0.024, 0.008, 6, 12), bark, { rough: 0.9, outline: false }));
      this.solid(this.rig.torso, g);
      balls.push([s * 0.44, 1.62, -0.3, 0.15], [s * 0.76, 1.24, -0.36, 0.14], [s * 0.28, 1.56, -0.46, 0.12], [s * 0.5, 1.12, -0.42, 0.11]);
    }
    const leaves = this.mesh(leafCards(balls, 84, 0.2, 7), this.own(leafy(new THREE.MeshStandardMaterial({ map: leafCardTex(), alphaTest: 0.42, color: 0xa8dc62, vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, emissive: 0x3a7a14, emissiveIntensity: 0.3 }))));
    this.solid(this.rig.torso, leaves);
    // Цветы света в листве
    const bud = this.lit(0xfff0c0, 0xc8ff5a, 0.9);
    const fl: Parameters<typeof fuse>[0] = [];
    for (const [i, b] of balls.entries()) {
      const c: V3 = [b[0], b[1] + 0.05, b[2] + b[3] * 0.85];
      for (let q = 0; q < 5; q++) fl.push([G.sphere(0.026, 6, 5), [c[0] + Math.sin((q / 5) * TAU + i) * 0.034, c[1] + Math.cos((q / 5) * TAU + i) * 0.034, c[2]], [0, 0, 0], [1, 1, 0.5]]);
    }
    this.solid(this.rig.torso, this.mesh(fuse(fl), bud));
    const orb = this.float(this.rig.root, new THREE.Group(), [0, 0.9, 0]);
    const lm = this.lit(0x8ad83e, 0x3a8a10, 0.4);
    lm.side = THREE.DoubleSide;
    const lg = plate('gvLeaf', [[0, 0.12], [0.045, 0.04], [0.035, -0.05], [0, -0.1], [-0.035, -0.05], [-0.045, 0.04]], 0.008, 0.002);
    const lf = Array.from({ length: 6 }, () => {
      const m = this.mesh(lg, lm, true);
      orb.add(m);
      return m;
    });
    this.steps.push(({ t, blaze }) => {
      bud.emissiveIntensity = 0.8 + Math.sin(t * 2.4) * 0.3 + blaze * 1.6;
      lf.forEach((m, i) => {
        const a = t * (0.9 + blaze * 2.5) + (i / 6) * TAU;
        m.position.set(Math.sin(a) * (0.8 + Math.sin(t + i * 2) * 0.12), Math.sin(t * 1.1 + i * 1.9) * 0.55, Math.cos(a) * 0.8);
        m.rotation.set(t * 1.6 + i, a, t + i * 2);
      });
    });
    this.motes = { rate: 5, colors: [0xc8ff7a, 0x8ae04a, 0xfff6c0], size: 0.11, vy: 0.5, r: 0.8, y: [0.1, 1.9] };
  }

  // -------------------------------------------------------------- оборотень

  /** Вожак луны: серебряный полумесяц за плечами, звёзды вокруг. */
  private alpha() {
    const pts: Pt[] = [];
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const a = -2.25 + (i / n) * 4.5;
      pts.push([Math.sin(a) * 0.52, -Math.cos(a) * 0.52]);
    }
    for (let i = n; i >= 0; i--) {
      const a = -2.25 + (i / n) * 4.5;
      pts.push([Math.sin(a) * 0.4 * 1.01, -Math.cos(a) * 0.4 + 0.12]);
    }
    const silver = this.lit(0xb8d0f2, 0x4a80e0, 0.35, { metal: 0.45, rough: 0.28 });
    const g = this.float(this.rig.torso, new THREE.Group(), [0, 1.12, -0.52]);
    const moon = this.mesh(plate('alMoon', pts, 0.11, 0.045), silver, true);
    const h = this.spark(0x9accff, 2.1, 0.42);
    h.position.z = -0.05;
    g.add(moon, h);
    const st = this.lit(0xffffff, 0xbfe0ff, 1.2);
    const star = plate('alStar', Array.from({ length: 8 }, (_, i) => [Math.sin((i / 8) * TAU) * (i % 2 ? 0.024 : 0.085), Math.cos((i / 8) * TAU) * (i % 2 ? 0.024 : 0.085)] as Pt), 0.02, 0.005);
    const orb = this.float(this.rig.root, new THREE.Group(), [0, 1.3, 0]);
    const stars = Array.from({ length: 5 }, () => {
      const m = this.mesh(star, st, true);
      orb.add(m);
      return m;
    });
    this.steps.push(({ t, blaze, run }) => {
      g.position.y = 1.12 + Math.sin(t * 1.5) * 0.04;
      g.rotation.x = -0.12 - run * 0.2;
      moon.rotation.z = Math.sin(t * 0.6) * 0.12;
      g.scale.setScalar(1 + blaze * 0.4);
      silver.emissiveIntensity = 0.32 + Math.sin(t * 2) * 0.12 + blaze * 1.2;
      stars.forEach((m, i) => {
        const a = t * 0.7 + (i / 5) * TAU;
        m.position.set(Math.sin(a) * 0.95, Math.sin(t * 1.2 + i * 2.2) * 0.35, Math.cos(a) * 0.95);
        m.rotation.y = -t * 1.5 + i;
        m.scale.setScalar(0.75 + 0.35 * Math.sin(t * 3 + i * 1.7));
      });
    });
    this.motes = { rate: 6, colors: [0xdceeff, 0x9accff, 0xffffff], size: 0.11, vy: 0.4, r: 0.8, y: [0.2, 2] };
  }

  /** Кровавый клык: гребень из кровавых кристаллов вдоль спины, капли крови на орбите, багровая дымка. */
  private bloodfang() {
    const cr = this.lit(0xc01424, 0x8a0410, 0.3, { rough: 0.14 });
    const list: Parameters<typeof fuse>[0] = [];
    for (let i = 0; i < 6; i++) {
      const y = 0.86 - i * 0.14;
      const L = [0.34, 0.46, 0.5, 0.42, 0.32, 0.22][i];
      list.push([shardGeo(0.05, L), [0, y, -0.24 - Math.sin(i * 0.6) * 0.05], [-1.0 - i * 0.12, 0, 0]]);
      if (i < 5) for (const s of [-1, 1]) list.push([shardGeo(0.036, L * 0.66), [s * 0.12, y - 0.05, -0.22 - Math.sin(i * 0.6) * 0.04], [-0.95 - i * 0.1, 0, -s * 0.55]]);
    }
    this.solid(this.rig.torso, this.mesh(fuse(list), cr));
    for (const [arm, s] of [[this.rig.armL, -1], [this.rig.armR, 1]] as const) this.solid(arm, this.mesh(fuse([[shardGeo(0.048, 0.36), [s * 0.04, 0.1, -0.03], [-0.25, 0, -s * 0.5]], [shardGeo(0.038, 0.26), [s * 0.08, 0.06, 0.06], [0.35, 0, -s * 0.95]], [shardGeo(0.034, 0.22), [s * 0.08, 0.04, -0.1], [-0.7, 0, -s * 0.9]]]), cr));
    const drop = this.lit(0xff3040, 0xc00010, 0.9, { rough: 0.1 });
    const orb = this.float(this.rig.root, new THREE.Group(), [0, 0.95, 0]);
    const dg = fuse([[G.sphere(0.05, 10, 8)], [G.cone(0.043, 0.13, 10), [0, 0, -0.075], [-Math.PI / 2, 0, 0]]]);
    this.geos.push(dg);
    const drops = Array.from({ length: 5 }, () => {
      const m = this.mesh(dg, drop, true);
      orb.add(m);
      return m;
    });
    const mist = this.float(this.rig.root, this.spark(0xb00818, 2.2, 0.22, false), [0, 0.6, 0]);
    this.steps.push(({ t, blaze }) => {
      cr.emissiveIntensity = 0.28 + Math.max(0, Math.sin(t * 2.6)) ** 4 * 0.9 + blaze * 1.6;
      mist.material.opacity = 0.18 + Math.sin(t * 1.8) * 0.04 + blaze * 0.2;
      drops.forEach((m, i) => {
        const a = t * (2 + blaze * 5) + (i / 5) * TAU;
        const r = 0.78 + Math.sin(t * 1.7 + i * 2) * 0.08;
        m.position.set(Math.sin(a) * r, Math.sin(t * 1.9 + i * 1.3) * 0.2, Math.cos(a) * r);
        m.rotation.y = a + Math.PI / 2;
      });
    });
    this.motes = { rate: 6, colors: [0xff3040, 0xa00814], size: 0.11, vy: 0.9, r: 0.5, y: [0.3, 1.5] };
  }

  // -------------------------------------------------------------- гном

  /** Канонир: ракетный ранец — две обоймы за плечами, фитили искрят. */
  private gunner() {
    const brass = 0xc8923a;
    const iron = 0x4a4a52;
    const tips: THREE.Vector3[] = [];
    this.solid(this.rig.torso, part(G.box(0.46, 0.4, 0.14), 0x5a3a22, { pos: [0, 0.45, -0.42], outline: false }));
    for (const y of [0.32, 0.58]) this.solid(this.rig.torso, part(G.box(0.5, 0.05, 0.17), brass, { pos: [0, y, -0.42], metal: 0.75, rough: 0.35, outline: false }));
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s * 0.3, 0.72, -0.46);
      g.rotation.set(-0.22, 0, -s * 0.2);
      g.add(part(plate('gnPod', [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.16], [-0.2, 0.16]], 0.24, 0.02), iron, { metal: 0.6, rough: 0.45, outline: false }));
      for (const y of [-0.15, 0.11]) g.add(part(G.box(0.44, 0.045, 0.28), brass, { pos: [0, y, 0], metal: 0.8, rough: 0.3, outline: false }));
      for (const x of [-0.17, 0.17]) for (const z of [-0.142, 0.142]) g.add(part(G.sphere(0.018, 6, 5), 0xe8c070, { pos: [x, 0.11, z], metal: 0.8, rough: 0.3, outline: false }));
      for (let i = 0; i < 4; i++) {
        const r = rocketModel(0.74);
        r.traverse((o) => o.name === 'outline' && (o.visible = false));
        r.rotation.x = -Math.PI / 2;
        r.position.set(i % 2 ? 0.095 : -0.095, 0.24, i > 1 ? 0.062 : -0.062);
        g.add(r);
      }
      this.solid(this.rig.torso, g);
      g.updateMatrix();
      tips.push(new THREE.Vector3(0, 0.55, 0).applyMatrix4(g.matrix));
    }
    // Ремни ранца и патронташ искр
    const fz = tips.map((p) => this.float(this.rig.torso, this.spark(0xffc050, 0.3, 0.8), [p.x, p.y, p.z]));
    this.steps.push(({ t, blaze }) => fz.forEach((f, i) => f.scale.setScalar(0.16 + Math.abs(Math.sin(t * 13 + i * 2) * Math.sin(t * 7.3)) * 0.22 + blaze * 0.6)));
    this.motes = { rate: 5, colors: [0xffc050, 0xff8a30, 0xfff0b0], size: 0.09, vy: 0.9, r: 0.35, y: [1.2, 1.7], g: 3 };
  }

  /** Сердце горы: каменные наплечники с лавой в трещинах, камни на орбите. */
  private mountain(cls: HeroClass) {
    const rock = 0x4a3f3c;
    const hot = this.lit(0xffa040, 0xff5a08, 1.4);
    for (const [arm, s] of [[this.rig.armL, -1], [this.rig.armR, 1]] as const) {
      const g = new THREE.Group();
      g.position.set(s * 0.07, 0.1, -0.01);
      const b = [[0, 0.02, 0, 0.21], [s * 0.1, -0.05, 0.1, 0.13], [s * 0.1, -0.05, -0.12, 0.13], [-s * 0.02, 0.17, -0.02, 0.12]] as const;
      b.forEach(([x, y, z, r], i) => g.add(part(boulderGeo(31 + i + (s > 0 ? 5 : 0), false), i % 2 ? 0x5a4c46 : rock, { pos: [x, y, z], scale: [r, r * 0.85, r], rot: [i, i * 2, 0], rough: 0.95, vertexColors: true, outline: false })));
      this.solid(arm, g);
      const seams: Parameters<typeof fuse>[0] = [];
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7 + 0.4;
        seams.push([shardGeo(0.03, 0.2), [g.position.x + Math.sin(a) * 0.1, 0.18 + (i % 2) * 0.06, Math.cos(a) * 0.1], [Math.cos(a) * 0.7, 0, -Math.sin(a) * 0.7]]);
      }
      this.solid(arm, this.mesh(fuse(seams), hot));
      this.float(arm, this.spark(0xff7a20, 0.75, 0.35), [s * 0.07, 0.22, 0]);
    }
    const orb = this.float(this.rig.root, new THREE.Group(), [0, 0.85, 0]);
    const rm = this.own(new THREE.MeshStandardMaterial({ color: 0x6a5a52, vertexColors: true, roughness: 0.95, emissive: 0xff4a08, emissiveIntensity: 0.035 }));
    const rocks = Array.from({ length: 5 }, (_, i) => {
      const r = 0.08 + (i % 3) * 0.022;
      const o = new THREE.Group();
      const m = this.mesh(boulderGeo(51 + i, false), rm, true);
      m.scale.setScalar(r);
      o.add(m, this.spark(0xff7a20, r * 5, 0.5));
      orb.add(o);
      return o;
    });
    this.eyes(cls, 0xff8a30);
    this.steps.push(({ t, blaze }) => {
      hot.emissiveIntensity = 1.2 + Math.sin(t * 2.2) * 0.4 + blaze * 2;
      rocks.forEach((m, i) => {
        const a = t * (0.65 + blaze * 2) + (i / 5) * TAU;
        const r = 0.92 + (i % 2) * 0.12;
        m.position.set(Math.sin(a) * r, Math.sin(t * 1.2 + i * 1.6) * 0.2, Math.cos(a) * r);
        m.rotation.set(t * 0.5 + i, t * 0.4, 0);
      });
    });
    this.motes = { rate: 7, colors: [0xff8a30, 0xffc050, 0xd03008], size: 0.11, vy: 1.2, r: 0.7, y: [0.2, 1.5] };
  }

  // -------------------------------------------------------------- кадр

  /** cast — секунды с начала умения пути (99 — не применяет); hide — облик, под которым вид пути прячется. */
  update(dt: number, o: { dead: boolean; cast: number; run: number; hide: boolean }) {
    this.t += dt;
    const want = o.dead ? 0 : 1;
    this.k += (want - this.k) * (1 - Math.exp(-dt * 5));
    const b = o.cast < 1.1 && !o.dead ? 1 : 0;
    this.blaze += (b - this.blaze) * (1 - Math.exp(-dt * 7));
    const show = this.k > 0.02 && !o.hide;
    for (const f of this.floats) f.visible = show;
    if (!show) return;
    const s: LookState = { dt, t: this.t, blaze: this.blaze, run: o.run };
    for (const f of this.steps) f(s);
    if (this.k < 0.99) for (const f of this.floats) f.scale.multiplyScalar(Math.max(0.01, this.k));
    else if (this.k > 0.99) this.k = 1;
  }

  /** Искры пути вокруг героя (зовёт движок). */
  emit(fx: Particles, x: number, z: number, dt: number) {
    const m = this.motes;
    if (this.k < 0.5 || R() >= m.rate * (1 + this.blaze * 3) * dt * fx.density) return;
    const a = R() * TAU;
    const r = m.r * (0.5 + R() * 0.5);
    fx.glow({ x: x + Math.sin(a) * r, y: m.y[0] + R() * (m.y[1] - m.y[0]), z: z + Math.cos(a) * r, vx: (R() - 0.5) * 0.3, vy: m.vy * (0.6 + R() * 0.8), vz: (R() - 0.5) * 0.3, life: 0.8 + R() * 0.5, size: m.size * (0.7 + R() * 0.7), grow: -0.06, color: pick(m.colors), gravity: m.g });
  }

  dispose() {
    for (const o of this.all) o.removeFromParent();
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
  }
}
