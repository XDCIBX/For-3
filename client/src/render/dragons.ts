import * as THREE from 'three';
import { footfall, StepLeg, type YZ } from './anatomy';
import { G, part, toon, haloGlow } from './toon';
import { Flame } from './fire';
import { magmaMaterial } from './magma';
import { dragonHideTex, membraneTex } from './textures';
import { fine } from './details';
import { Sculpture, boneWeights, both, chips, fbm3, horn, sculpt, type BoneLine, type Clay, type V3 } from './sculpt';
import { Spine, blade, crest, fang, hornPair, onBone, spike, talon, wyrmHead, wyrmSkin, wyrmWing, type Coat } from './wyrm';
import { sheet } from './bodywork';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Обитатели логова: огненный сгусток, дракончик, огнеплюй и финальный босс —
 * большой красный дракон. Каждое существо — своя модель и анимация,
 * подключаемая к MobModel.
 */

export interface CreatureInput {
  moving: boolean;
  windup: boolean;
  stun: boolean;
  frozen: boolean;
  /** Время с последней атаки (с). */
  atk: number;
  /** Умение дракона: B — дыхание, L — шары, S — удар, R — рёв, F — полёт (экран загрузки). */
  skill: string;
  /** Скорость по земле, м/с. */
  v?: number;
  /** Умение босса (web, raise, charge…) и сколько секунд оно длится; '' — нет. */
  act?: string;
  actT?: number;
  /** Рыцарь на колене — ждёт, пока брат поднимет. */
  down?: boolean;
  /** Номер удара — для чередования вариантов. */
  n?: number;
}

export interface Creature {
  readonly group: THREE.Group;
  /** Где пасть (для огня из пасти). */
  readonly mouth: THREE.Object3D;
  update(dt: number, s: CreatureInput): void;
  /** Гибель: d — секунд с последнего удара (лапы, крылья, шея обмякают; само тело валит движок). */
  die?(dt: number, d: number): void;
  /** Насколько заваливается на бок (рад) и когда касается земли (с). */
  readonly dieRoll?: number;
  readonly dieLand?: number;
  /** Появление: thread — спускается по нити, leap — прыгает с неба; иначе вырастает из земли. */
  readonly entry?: string;
  /** Насколько поднялся над землёй (прыжок): тень бледнеет, полоса здоровья прячется. */
  lift?: number;
  dispose?(): void;
  /** Модель взяли из пула: забыть прежнего моба. */
  reset?(): void;
  /** Умение сработало на сервере (удар о землю, залп) — подогнать показ. */
  cue?(k: string): void;
}
/** Плавная ступень 0..1. */
export const smooth01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const ss = THREE.MathUtils.smoothstep;

// ================================================================== Огненный сгусток

/** Светящиеся глаза и глотка одним мешем: цвет ярче единицы — в «ультра» вокруг них ореол. */
const LIT = new THREE.MeshBasicMaterial({ vertexColors: true });
function litBlobs(key: string, items: { s: [number, number, number]; p: [number, number, number]; r?: [number, number, number]; c: number; k: number }[]): THREE.BufferGeometry {
  let g = litCache.get(key);
  if (g) return g;
  const o = new THREE.Object3D(), c = new THREE.Color();
  g = mergeGeometries(items.map((i) => {
    o.position.set(...i.p);
    o.rotation.set(...(i.r ?? [0, 0, 0]));
    o.scale.set(...i.s);
    o.updateMatrix();
    const q = new THREE.SphereGeometry(1, 12, 9).applyMatrix4(o.matrix);
    c.set(i.c).multiplyScalar(i.k);
    q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 3).map((_, n) => [c.r, c.g, c.b][n % 3]), 3));
    return q;
  }))!;
  litCache.set(key, g);
  return g;
}
const litCache = new Map<string, THREE.BufferGeometry>();

/** Скол породы: рваные грани, сверху пепел. */
const crag = {
  col: 0xffffff,
  uv: 1.6,
  ao: 0.7,
  reach: 0.09,
  bump: (x: number, y: number, z: number) => {
    // Плоские грани сколов разной величины, а не гладкие бугры
    const face = ss(z, 0.1, 0.24) * (1 - ss(Math.abs(y + 0.04), 0.2, 0.32)) * (1 - ss(Math.abs(x), 0.2, 0.3));
    return chips(x, y, z, 7) * 0.045 * (1 - 0.75 * face) + chips(x + 5, y, z, 17) * 0.014 * (1 - 0.4 * face);
  },
  paint: (c: THREE.Color, x: number, y: number, z: number, n: THREE.Vector3, open: number) => {
    const m = fbm3(x * 9, y * 9, z * 9);
    c.setRGB(0.066, 0.05, 0.046).multiplyScalar(1 + m * 0.7);
    c.lerp(ASH, ss(n.y + m, 0.35, 1.0) * 0.55);
    c.multiplyScalar(0.55 + 0.6 * open);
  },
};
const ASH = new THREE.Color(0.2, 0.17, 0.155);

/**
 * Огненный сгусток: осколок лавы, в котором проснулся огонь. Рогатая глыба с провалами глаз и рваной пастью, в швах течёт жар, каменные
 * лапы парят рядом, над теменем и из-под корпуса рвётся пламя.
 */
class Ember implements Creature {
  readonly group = new THREE.Group();
  readonly mouth = new THREE.Object3D();
  private core = new THREE.Group();
  private arms: THREE.Group[] = [];
  private flames: { f: Flame; s: number }[] = [];
  private orbit = new THREE.Group();
  private aura: THREE.Mesh;
  private heat = { value: 1 };
  private t = Math.random() * 10;
  private mv = 0;
  private cr = 0;
  constructor() {
    const g = this.group, C = this.core;
    g.add(C);
    const rock = magmaMaterial(this.heat);
    const solid = (geo: THREE.BufferGeometry, to: THREE.Object3D) => {
      const m = new THREE.Mesh(geo, rock);
      m.castShadow = true;
      m.userData.noBake = true;
      to.add(m);
      return m;
    };
    const cell = 0.026;
    solid(sculpt('ember|body', () => [
      ...both([
        { a: [0, 0.03, -0.03], s: [0.27, 0.27, 0.25] },
        { a: [0, 0.06, 0.1], s: [0.2, 0.2, 0.18], k: 0.05 },
        // Скулы, надбровья углом, переносица
        { a: [0.17, -0.02, 0.15], s: [0.085, 0.09, 0.1], k: 0.03 },
        { a: [0.23, 0.17, 0.13], b: [0.04, 0.085, 0.265], r: 0.055, r2: 0.05, k: 0.025 },
        { a: [0, 0.0, 0.25], s: [0.045, 0.07, 0.06], k: 0.03 },
        { a: [0.09, -0.075, 0.23], s: [0.08, 0.045, 0.06], k: 0.03 },
        { a: [0.118, 0.035, 0.27], s: [0.08, 0.05, 0.09], rot: [0, 0.35, 0.42], k: 0.012, cut: true },
        // Челюсть вперёд, рваная пасть
        { a: [0.09, -0.255, 0.17], s: [0.12, 0.075, 0.13], k: 0.03 },
        { a: [0.08, -0.15, 0.28], s: [0.125, 0.052, 0.15], rot: [0, 0, 0.24], k: 0.01, cut: true },
        // Рога-осколки и гребень
        { a: [0.17, 0.18, 0.0], b: [0.3, 0.36, -0.1], r: 0.085, r2: 0.055, k: 0.03 },
        { a: [0.3, 0.36, -0.1], b: [0.28, 0.58, -0.17], r: 0.055, r2: 0.008, k: 0.015 },
        { a: [0.09, 0.24, -0.06], b: [0.11, 0.42, -0.16], r: 0.05, r2: 0.008, k: 0.015 },
        // Плечи-глыбы
        { a: [0.3, -0.08, -0.06], s: [0.13, 0.12, 0.13], rot: [0, 0, -0.4], k: 0.03 },
        { a: [0.37, 0.0, -0.1], b: [0.46, 0.13, -0.18], r: 0.05, r2: 0.008, k: 0.015 },
        // Корпус сходит на клин
        { a: [0, -0.22, -0.05], b: [0, -0.5, -0.12], r: 0.17, r2: 0.07, k: 0.05 },
        { a: [0.08, -0.36, -0.08], b: [0.1, -0.56, -0.14], r: 0.06, r2: 0.012, k: 0.02 },
        { a: [0, -0.48, -0.12], b: [0, -0.74, -0.2], r: 0.07, r2: 0.01, k: 0.02 },
      ]),
    ], { ...crag, cell }), C);
    // Зубы — обломки по краю пасти
    for (const s of [-1, 1]) for (const [x, y, z, h, up] of [[0.03, -0.1, 0.285, 0.075, 1], [0.09, -0.088, 0.262, 0.095, 1], [0.15, -0.065, 0.215, 0.06, 1], [0.06, -0.2, 0.275, 0.07, -1], [0.125, -0.185, 0.24, 0.085, -1]] as const)
      C.add(part(fang(), 0x5c4a40, { pos: [s * x, y, z], rot: [up > 0 ? 0 : Math.PI, 0, s * 0.15], scale: [h * 1.4, h, h * 1.4], rough: 0.8, outline: false }));
    // Жар за глазницами и в глотке
    const lit = new THREE.Mesh(litBlobs('ember', [-1, 1].flatMap((s) => [
      { p: [s * 0.116, 0.035, 0.205] as V3, s: [0.062, 0.034, 0.034] as V3, r: [0, s * 0.35, s * 0.5] as V3, c: 0xff7208, k: 1.35 },
      { p: [s * 0.104, 0.034, 0.222] as V3, s: [0.016, 0.022, 0.024] as V3, c: 0xffd870, k: 2.2 },
    ]).concat([{ p: [0, -0.14, 0.12], s: [0.17, 0.06, 0.07], r: [0, 0, 0], c: 0xf84a06, k: 1.2 }])), LIT);
    lit.userData.noBake = true;
    C.add(lit);
    this.mouth.position.set(0, -0.15, 0.36);
    C.add(this.mouth);
    // Лапы: предплечье-глыба и три когтя, держатся на жаре, а не на суставах
    for (const s of [-1, 1]) {
      const a = new THREE.Group();
      a.position.set(s * 0.46, -0.16, 0.04);
      solid(sculpt(`ember|arm|${s}`, [
        { a: [0, 0, 0], b: [s * 0.03, -0.13, 0.11], r: 0.065, r2: 0.09 },
        { a: [s * 0.05, -0.04, -0.02], b: [s * 0.11, 0.05, -0.1], r: 0.04, r2: 0.008, k: 0.015 },
        { a: [s * 0.02, -0.16, 0.16], s: [0.095, 0.07, 0.085], k: 0.03 },
        ...[-0.065, 0.0, 0.065].flatMap((x, i): Clay[] => [
          { a: [s * 0.02 + x, -0.18, 0.21], b: [s * 0.02 + x * 1.5, -0.21, 0.3 - Math.abs(i - 1) * 0.02], r: 0.036, r2: 0.03, k: 0.012 },
          { a: [s * 0.02 + x * 1.5, -0.21, 0.3 - Math.abs(i - 1) * 0.02], b: [s * 0.02 + x * 1.4, -0.31, 0.36 - Math.abs(i - 1) * 0.02], r: 0.03, r2: 0.005, k: 0.01 },
        ]),
      ], { ...crag, cell: 0.021 }), a);
      C.add(a);
      this.arms.push(a);
    }
    // Осколки тянутся следом за клином корпуса
    const bits: Clay[] = [];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = 0.13 + (i % 3) * 0.05;
      bits.push({ a: [Math.cos(a) * r, -0.52 - i * 0.055, Math.sin(a) * r - 0.12] as V3, s: [0.045 - i * 0.003, 0.034, 0.038 - i * 0.002] as V3, rot: [a, a * 1.7, 0] as V3, k: 0.001 });
    }
    solid(sculpt('ember|chips', bits, { ...crag, cell: 0.017 }), this.orbit);
    C.add(this.orbit);
    // Пламя: за теменем, на плечах и из-под корпуса
    for (const [x, y, z, s, ph] of [[0, -0.08, -0.18, 1.4, 0], [0.26, -0.1, -0.14, 0.95, 1], [-0.26, -0.1, -0.14, 0.95, 2], [0, -0.6, -0.16, 0.66, 3]] as const) {
      const f = new Flame(s, ph);
      f.group.position.set(x, y, z);
      C.add(f.group);
      this.flames.push({ f, s });
    }
    // Слабое зарево вокруг
    this.aura = new THREE.Mesh(G.sphere(0.8, 20, 14), haloGlow(0xff5a10, 0.1));
    this.aura.userData.noBake = true;
    C.add(this.aura);
    g.position.y = 0.95;
  }
  update(dt: number, s: CreatureInput) {
    if (s.frozen) dt = 0;
    this.t += dt;
    const t = this.t;
    this.mv += ((s.moving ? 1 : 0) - this.mv) * Math.min(1, dt * 6);
    this.cr += ((s.windup ? 1 : 0) - this.cr) * Math.min(1, dt * 9);
    const cr = this.cr, mv = this.mv;
    // Перед взрывом раздувается, дрожит и белеет от жара
    this.heat.value = 1 + Math.sin(t * 3.1) * 0.12 + cr * (1.35 + Math.sin(t * 32) * 0.35);
    this.group.position.y = 0.95 + Math.sin(t * 3.2) * 0.07 + cr * 0.12;
    const C = this.core;
    C.scale.setScalar(1.14 + cr * (0.24 + Math.sin(t * 40) * 0.035));
    C.rotation.set(mv * 0.22 - 0.22 - cr * 0.1 + Math.sin(t * 2.1) * 0.04, Math.sin(t * 1.3) * 0.08 * (1 - cr) + Math.sin(t * 43) * 0.05 * cr, Math.sin(t * 1.7) * 0.06);
    for (const [i, a] of this.arms.entries()) {
      const sd = i ? 1 : -1;
      // На ходу загребает по очереди, перед взрывом распахивает лапы
      const sw = Math.sin(t * (2.4 + mv * 4.5) + i * Math.PI);
      a.position.set(sd * (0.46 + cr * 0.14), -0.16 + sw * 0.035 + cr * 0.16, 0.04 + sw * 0.09 * mv - cr * 0.05);
      a.rotation.set(-0.15 - sw * 0.35 * mv - cr * 0.9 + Math.sin(t * 1.9 + i) * 0.1, sd * (0.1 - cr * 0.3), sd * (0.12 + cr * 0.75));
    }
    this.orbit.rotation.y += dt * (1.2 + cr * 6);
    this.orbit.position.y = Math.sin(t * 2.6) * 0.03;
    for (const [i, { f, s: k }] of this.flames.entries()) {
      f.update(dt);
      f.group.scale.setScalar(k * (1 + Math.sin(t * (7 + i) + i * 2) * 0.05 + cr * 0.45 + mv * 0.08));
    }
    this.aura.scale.setScalar(1 + Math.sin(t * 9) * 0.05 + cr * 0.5);
  }
}

// ================================================================== Дракончик и огнеплюй

class Drake implements Creature {
  readonly group = new THREE.Group();
  readonly mouth = new THREE.Object3D();
  private body = new THREE.Group();
  private neck: THREE.Group[] = [];
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private wings: THREE.Group[] = [];
  private tail: THREE.Group[];
  private throat: THREE.Mesh | null = null;
  private t = Math.random() * 10;
  private spit: boolean;
  constructor(spit: boolean) {
    this.spit = spit;
    const coat: Coat = spit
      ? { back: 0x43602a, side: 0x5f7c38, low: 0x8a9048, belly: 0xd89a4a, tip: 0x181c10 }
      : { back: 0x86300f, side: 0xb8501e, low: 0xd8803a, belly: 0xe8c48a, tip: 0x20100a };
    const dk = spit ? 0x141a0e : 0x1e0c08, tp = spit ? 0x9ab05a : 0xb0703a;
    const g = this.group;
    const B = this.body;
    g.add(B);
    B.position.y = 1.15;
    for (const o of [B, this.head, this.jaw]) o.userData.anim = true;
    const bone = (parent: THREE.Object3D, y: number, z: number, rx: number) => {
      const o = new THREE.Group();
      o.userData.anim = true;
      o.position.set(0, y, z);
      o.rotation.x = rx;
      parent.add(o);
      return o;
    };
    const nl = 0.2;
    let parent: THREE.Object3D = B;
    for (let i = 0; i < 3; i++) this.neck.push((parent = bone(parent, i ? 0 : 0.1, i ? nl : 0.42, [-0.45, -0.16, 0.16][i])));
    const H = this.head;
    H.position.z = nl;
    H.rotation.x = 0.5;
    H.scale.setScalar(spit ? 0.265 : 0.25);
    parent.add(H);
    this.tail = [];
    parent = B;
    for (let i = 0; i < 6; i++) this.tail.push((parent = bone(parent, 0, i ? -0.2 : -0.48, 0.06)));
    B.updateWorldMatrix(true, true);
    const toB = B.matrixWorld.clone().invert();
    const at0 = (o: THREE.Object3D, z = 0) => o.localToWorld(new THREE.Vector3(0, 0, z)).applyMatrix4(toB);
    const upOf = (o: THREE.Object3D) => new THREE.Vector3(0, 1, 0).transformDirection(o.matrixWorld);
    const v3 = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];
    const Y = new THREE.Vector3(0, 1, 0);
    const tipP = at0(this.tail[5], -0.24);
    const N = [...this.neck.map((n) => at0(n)), at0(H)];
    const T = [new THREE.Vector3(0, 0.02, -0.3), ...this.tail.map((t) => at0(t)), tipP];
    const sp = new Spine([tipP, ...this.tail.map((t) => at0(t)).reverse(), new THREE.Vector3(0, 0.01, -0.2), new THREE.Vector3(0, 0, 0.12), ...N], [upOf(this.tail[5]), ...this.tail.map(upOf).reverse(), Y, Y, ...this.neck.map(upOf), upOf(this.neck[2])]);
    const nr = [0.135, 0.105, 0.088, 0.082], tr = [0.14, 0.108, 0.085, 0.066, 0.05, 0.037, 0.026, 0.012];
    const trunk: Clay[] = both([
      { a: [0, 0.005, 0.17], s: [0.155, 0.2, 0.3] },
      { a: [0, 0.02, -0.13], s: [0.115, 0.14, 0.3], k: 0.06 },
      { a: [0, 0.03, -0.34], s: [0.12, 0.125, 0.2], k: 0.06 },
      { a: [0, -0.08, 0.3], s: [0.085, 0.12, 0.17], k: 0.06 },
      { a: [0.085, -0.08, 0.27], s: [0.085, 0.1, 0.14], rot: [0.3, 0.2, 0], k: 0.025 },
      { a: [0.1, 0.13, 0.18], s: [0.085, 0.065, 0.17], rot: [0, 0.15, -0.35], k: 0.03 },
      { a: [0.115, -0.03, -0.24], s: [0.07, 0.13, 0.14], rot: [-0.3, 0, 0.1], k: 0.03 },
      { a: [0, 0.08, 0.3], b: v3(N[0]), r: 0.16, r2: 0.15, k: 0.06 },
      // Передние лапы поджаты к груди, задние отведены назад
      { a: [0.13, -0.05, 0.27], b: [0.175, -0.17, 0.13], r: 0.062, r2: 0.042, k: 0.03 },
      { a: [0.175, -0.17, 0.13], b: [0.185, -0.275, 0.25], r: 0.04, r2: 0.028, k: 0.015 },
      { a: [0.185, -0.285, 0.275], s: [0.038, 0.026, 0.045], k: 0.015 },
      { a: [0.115, -0.05, -0.23], b: [0.165, -0.21, -0.14], r: 0.09, r2: 0.052, k: 0.03 },
      { a: [0.165, -0.21, -0.14], b: [0.17, -0.29, -0.35], r: 0.05, r2: 0.03, k: 0.015 },
      { a: [0.17, -0.29, -0.35], b: [0.175, -0.41, -0.4], r: 0.029, r2: 0.034, k: 0.012 },
    ]);
    for (let i = 0; i < 3; i++) {
      const u = upOf(this.neck[i]);
      trunk.push({ a: v3(N[i]), b: v3(N[i + 1]), r: nr[i], r2: nr[i + 1], k: 0.04 });
      trunk.push({ a: v3(N[i].clone().addScaledVector(u, nr[i] * -0.4)), b: v3(N[i + 1].clone().addScaledVector(u, nr[i + 1] * -0.35)), r: nr[i] * 0.72, r2: nr[i + 1] * 0.72, k: 0.03 });
    }
    for (let i = 0; i < T.length - 1; i++) trunk.push({ a: v3(T[i]), b: v3(T[i + 1]), r: tr[i], r2: tr[i + 1], k: 0.035 });
    const rig: { bone: THREE.Object3D; line: BoneLine }[] = [
      { bone: B, line: { p: [[0, 0.02, -0.46], [0, -0.05, 0.3]], r: 0.24 } },
      ...this.neck.map((n, i) => ({ bone: n as THREE.Object3D, line: { p: [v3(N[i]), v3(N[i + 1])], r: nr[i] } })),
      ...this.tail.map((t, i) => ({ bone: t as THREE.Object3D, line: { p: [v3(T[i + 1]), v3(T[i + 2])], r: tr[i + 1] } })),
    ];
    const skin = wyrmSkin(sp, coat, { scute: 0.075, depth: 0.014, bellyFrom: 0.6, unit: 0.24, ribs: [-0.22, 0.36], belly: (x, y) => (1 - ss(Math.abs(x), 0.09, 0.14)) * (y > -0.24 ? 1 : 0), feet: (x, y) => ss(-y, 0.2, 0.4) * ss(Math.abs(x), 0.12, 0.15) });
    const flesh = part(sculpt(`drake|${spit}`, trunk, { cell: 0.0195, col: 0xffffff, uv: 2.4, ao: 0.6, reach: 0.06, ...skin, weights: boneWeights(rig.map((r) => r.line), 6) }), 0xffffff, { map: fine() ? dragonHideTex() : undefined, rough: 0.46, outline: false });
    flesh.userData.bones = rig.map((r) => r.bone);
    B.add(flesh);
    const hull = new Sculpture(trunk);
    const L = sp.length;
    crest(B, sp, hull, rig, { s0: 0.12, s1: L - 0.06, n: fine() ? 19 : 10, geo: blade(dk, tp), far: 0.4, lean: 0.4, h: (k) => 0.06 + 0.13 * Math.sin(Math.min(1, k * 1.15) * Math.PI) + (k > 0.8 ? 0.04 : 0) });
    for (const s of [-1, 1]) {
      for (const c of [-1, 0, 1]) {
        B.add(part(talon(), 0xffffff, { pos: [s * 0.185 + c * 0.024, -0.29, 0.31], rot: [0.5, c * 0.3, 0], scale: 0.075, rough: 0.35, outline: false }));
        B.add(part(talon(), 0xffffff, { pos: [s * 0.175 + c * 0.024, -0.43, -0.39], rot: [1.0, c * 0.3, 0], scale: 0.085, rough: 0.35, outline: false }));
      }
    }
    // Кончик хвоста: костяной ромб
    this.tail[5].add(part(blade(dk, tp), 0xffffff, { pos: [0, 0, -0.18], rot: [-1.4, 0, 0], scale: [0.5, 0.24, 0.3], rough: 0.4, outline: false }));
    for (const s of [-1, 1]) this.tail[5].add(part(spike(dk, tp), 0xffffff, { pos: [s * 0.012, 0, -0.17], rot: [-0.9, 0, -s * 1.15], scale: 0.15, rough: 0.4, outline: false }));

    this.jaw.position.set(0, -0.25, 0.05);
    H.add(this.jaw);
    if (spit) {
      // Огнеплюй: тупая тяжёлая морда, веер шипов с перепонкой за челюстью
      wyrmHead(H, this.jaw, this.neck[2], { key: 'spitter', coat, wide: 1.1, long: 0.84, cell: 0.05, uv: 1.0, iris: 0xff5a10, iris2: 0xffd050, glow: 1.6, teeth: 6, heavy: true });
      hornPair(H, 'spHorn', [[0.2, 0.28, -0.12], [0.3, 0.42, -0.4], [0.42, 0.42, -0.72]], 0.09, 0.006, { rings: 7, seg: 12, round: 8, tip: 0xb8b07a });
      for (const s of [-1, 1]) {
        const rib = (i: number): V3 => {
          const a = 0.5 - i * 0.42;
          return [s * (0.3 + 0.62 * Math.cos(a * 0.8)), -0.02 + Math.sin(a) * 0.72, -0.42 - 0.12 * i];
        };
        const root: V3 = [s * 0.27, 0.0, -0.12];
        for (let i = 0; i < 4; i++) {
          const e = rib(i);
          H.add(part(horn(`spRib|${s}|${i}`, [root, [(root[0] + e[0]) / 2, (root[1] + e[1]) / 2 + 0.03, (root[2] + e[2]) / 2 + 0.05], e], 0.035, 0.006, { base: 0x3a4a1c, tip: 0x9ab05a, seg: 7, round: 6 }), 0xffffff, { rough: 0.5, outline: false }));
        }
        H.add(part(sheet(`spFrill|${s}`, 9, 4, (u, v) => {
          const q = u * 3, i = Math.min(2, Math.floor(q)), k = q - i;
          const a = rib(i), b = rib(i + 1);
          const dip = 1 - 0.24 * Math.sin(k * Math.PI);
          return [0, 1, 2].map((c) => root[c] + ((a[c] * (1 - k) + b[c] * k) - root[c]) * v * dip + (c === 2 ? -0.05 * Math.sin(k * Math.PI) * v : 0)) as V3;
        }, [2, 1]), 0xc8702a, { map: fine() ? membraneTex() : undefined, side: THREE.DoubleSide, rough: 0.6, outline: false }));
      }
    } else {
      wyrmHead(H, this.jaw, this.neck[2], { key: 'drake', coat, wide: 0.86, long: 0.98, cell: 0.05, uv: 1.0, iris: 0xffa010, iris2: 0xffe880, glow: 1.6, teeth: 6 });
      hornPair(H, 'dkHorn', [[0.18, 0.28, -0.1], [0.24, 0.46, -0.42], [0.32, 0.46, -0.86], [0.38, 0.58, -1.2]], 0.095, 0.006, { rings: 9, seg: 16, round: 8 });
      hornPair(H, 'dkCheek', [[0.28, -0.14, -0.12], [0.4, -0.16, -0.36], [0.44, -0.1, -0.6]], 0.055, 0.004, { rings: 5, seg: 8, round: 7 });
      for (let i = 0; i < 3; i++) H.add(part(blade(dk, tp), 0xffffff, { pos: [0, [0.33, 0.31, 0.2][i], [0.08, -0.12, -0.34][i]], rot: [-0.55 - i * 0.12, 0, 0], scale: 0.3 + i * 0.04, rough: 0.4, outline: false }));
    }
    this.mouth.position.set(0, -0.19, 1.25);
    H.add(this.mouth);
    if (spit) {
      // Зоб с огнём просвечивает сквозь кожу горла
      const hot = new THREE.Color(0xffa03a), rim = new THREE.Color(0x5a6a2c);
      const sg = sculpt('spitSac', [{ a: [0, 0, 0], s: [0.08, 0.08, 0.08] }], {
        cell: 0.012, col: 0xffffff, uv: 2.4, ao: 0,
        paint: (c, _x, y, z, n) => {
          c.copy(rim).lerp(hot, ss(-n.y + Math.abs(z) * -2, -0.25, 0.75));
          if (y > 0.03) c.copy(rim);
        },
      });
      this.throat = new THREE.Mesh(sg, toon(0xffffff, { vertexColors: true, map: fine() ? dragonHideTex() : undefined, rough: 0.35, emissive: 0xff4a08, emissiveIntensity: 0.32 }));
      const sac = new THREE.Group();
      sac.position.set(0, -0.075, 0.12);
      sac.scale.set(1.12, 1.0, 1.7);
      this.throat.userData.anim = true;
      sac.add(this.throat);
      this.neck[0].add(sac);
    }
    for (const s of [-1, 1]) {
      const w = wyrmWing(spit
        ? { key: 'spitter', span: 1.55, arm: 0x4a6a2c, bone: 0x2a3a18, edge: 0x28361a, mid: 0xb09a3a, root: 0x3e5a26, glow: 0x101a04 }
        : { key: 'drake', span: 1.6, arm: 0xa0421a, bone: 0x4a1a0e, edge: 0x5a1c0e, mid: 0xe88a3a, root: 0x8a3214, glow: 0x3a1004 }, s);
      w.userData.anim = true;
      w.position.set(s * 0.13, 0.17, 0.2);
      B.add(w);
      this.wings.push(w);
    }
  }
  readonly dieRoll = 0.45;
  readonly dieLand = 0.58;
  private mv = 0;
  private cr = 0;
  private wph = Math.random() * 9;

  update(dt: number, s: CreatureInput) {
    if (!s.frozen) this.t += dt;
    const t = this.t;
    this.mv += ((s.moving ? 1 : 0) - this.mv) * Math.min(1, dt * 7);
    this.cr += ((s.windup ? 1 : 0) - this.cr) * Math.min(1, dt * 14);
    const mv = this.mv;
    // Бросок: отлетел назад и вверх, замер с поднятыми крыльями → нырок с укусом → взмыл обратно
    const a = s.atk;
    const dive = !this.spit && a < 0.5 ? Math.sin(Math.min(1, a / 0.14) * Math.PI * 0.5) * (1 - smooth01((a - 0.14) / 0.36)) : 0;
    const kickB = this.spit && a < 0.4 ? Math.exp(-a * 9) : 0;
    const cr = this.cr * (1 - dive);
    if (!s.frozen) this.wph += dt * (9 + mv * 3.5 + cr * 5 + dive * 2);
    // Мах вниз резче, чем вверх; концы крыльев заметно ходят
    const f0 = Math.sin(this.wph + Math.sin(this.wph) * 0.35);
    const flap = f0 * (0.6 + mv * 0.15) * (1 - dive * 0.6) - cr * 0.35 + dive * 0.5;
    this.wings[0].rotation.set(0, -dive * 0.5, -flap);
    this.wings[1].rotation.set(0, dive * 0.5, flap);
    this.body.position.y = 1.15 - Math.cos(this.wph) * 0.09 + cr * 0.2 - dive * 0.38;
    this.body.position.z = -cr * 0.28 + dive * 0.55 - kickB * 0.2;
    this.body.rotation.x = 0.02 + mv * 0.16 - cr * 0.3 + dive * 0.42 - kickB * 0.2;
    this.body.rotation.z = Math.sin(t * 1.1) * 0.07;
    this.tail.forEach((g, i) => {
      g.rotation.y = Math.sin(t * 3 - i * 0.7) * (0.22 - mv * 0.08);
      g.rotation.x = 0.06 + Math.sin(this.wph - 0.9 - i * 0.55) * 0.07 - dive * 0.1 + cr * 0.08;
    });
    // Шея и голова: покой, замах, укус/плевок
    let neckX = -0.45 - cr * 0.45 + dive * 0.6 + kickB * 0.6;
    const headX = 0.5 - cr * 0.3 + dive * 0.1 + kickB * 0.15;
    let jaw = 0.05 + Math.max(0, Math.sin(t * 1.3)) * 0.05 + cr * 0.4;
    if (a < 0.4) jaw = this.spit ? 0.8 * (1 - a / 0.4) : a < 0.12 ? 0.85 : 0.04;
    neckX += Math.sin(this.wph + 0.8) * 0.03;
    this.neck[0].rotation.set(neckX, Math.sin(t * 0.9) * 0.15 * (1 - cr), 0);
    this.neck[1].rotation.x = neckX * 0.35;
    this.neck[2].rotation.x = neckX * 0.2 + 0.25;
    this.head.rotation.x = headX;
    this.jaw.rotation.x = jaw;
    if (this.throat) this.throat.scale.setScalar((1 + cr * 0.4) * (1 + Math.sin(t * 6) * 0.05));
  }

  die(_dt: number, d: number) {
    // Крылья складываются вверх, тело штопором падает наземь, крылья распластываются
    const air = smooth01(d / 0.15);
    const y = Math.max(0.34, 1.15 + 0.5 * d - 6 * d * d);
    const land = smooth01((d - 0.52) / 0.3);
    const tw = Math.sin(d * 24) * 0.12 * Math.max(0, 1 - d / 1.3);
    this.body.position.set(0, y, 0);
    this.body.rotation.set(-0.35 * air * (1 - land) + land * 0.08, smooth01(d / 0.55) * 1.9, (1 - land) * air * 0.6);
    const up = -1.15 * air * (1 - land) + land * 0.12;
    this.wings[0].rotation.set(0, -land * 0.35, -up + tw);
    this.wings[1].rotation.set(0, land * 0.2, up * 0.85 + tw);
    this.neck.forEach((n, i) => n.rotation.set(-0.35 * air * (1 - land) + land * (i === 0 ? 0.3 : 0.04), land * 0.18, 0));
    this.head.rotation.set(-0.3 * air * (1 - land) + land * 0.1, land * 0.25, land * 0.35);
    this.jaw.rotation.x = 0.7 * air - land * 0.4;
    this.tail.forEach((g, i) => g.rotation.set(0.12 * air * (1 - land) - land * (i === 0 ? 0.2 : -0.05), Math.sin(d * 9 - i) * 0.25 * Math.max(0, 1 - d) + land * 0.08, 0));
    if (this.throat) this.throat.scale.setScalar(Math.max(0.3, 1 - land * 0.7));
  }
}

// ================================================================== Красный дракон

/** Поступь дракона: доля опоры и путь лапы за опору. */
const DRAGON_DUTY = 0.62, DRAGON_STEP = 1.15;

class Dragon implements Creature {
  readonly group = new THREE.Group();
  readonly mouth = new THREE.Object3D();
  private body = new THREE.Group();
  private neck: THREE.Group[] = [];
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private wings: THREE.Group[] = [];
  private tail: THREE.Group[];
  private legs: { hip: THREE.Group; knee: THREE.Group; ph: number; front: boolean; step: StepLeg; at: YZ }[] = [];
  private throat: THREE.Mesh;
  private walk = 0;
  private mv = 0;
  private t = 0;
  private skill = '';
  private skillT = 0;
  constructor() {
    const g = this.group;
    const B = this.body;
    B.userData.anim = true;
    g.add(B);
    const hipY = 1.9;
    B.position.y = hipY;
    const bone = (parent: THREE.Object3D, x: number, y: number, z: number, rx = 0) => {
      const o = new THREE.Group();
      o.userData.anim = true;
      o.position.set(x, y, z);
      o.rotation.x = rx;
      parent.add(o);
      return o;
    };
    // Скелет в спокойной стойке: по нему и лепится тело
    const nl = 0.62;
    let parent: THREE.Object3D = B;
    for (let i = 0; i < 5; i++) this.neck.push((parent = bone(parent, 0, i === 0 ? 0.55 : 0, i === 0 ? 2.05 : nl, i === 0 ? -0.75 : 0.12)));
    const H = this.head;
    H.userData.anim = true;
    H.position.z = nl;
    H.rotation.x = 0.85;
    H.scale.setScalar(1.18);
    parent.add(H);
    this.tail = [];
    parent = B;
    for (let i = 0; i < 8; i++) this.tail.push((parent = bone(parent, 0, i === 0 ? 0.05 : 0, i === 0 ? -2.0 : -0.72, 0.05 - (i < 2 ? 0.08 : 0))));
    B.updateWorldMatrix(true, true);
    const toB = B.matrixWorld.clone().invert();
    const at0 = (o: THREE.Object3D, z = 0) => o.localToWorld(new THREE.Vector3(0, 0, z)).applyMatrix4(toB);
    const upOf = (o: THREE.Object3D) => new THREE.Vector3(0, 1, 0).transformDirection(o.matrixWorld);
    const Y = new THREE.Vector3(0, 1, 0);
    const tipP = at0(this.tail[7], -0.72);
    const pts = [tipP, ...this.tail.map((t) => at0(t)).reverse(), new THREE.Vector3(0, 0.1, -1.2), new THREE.Vector3(0, 0, -0.1), new THREE.Vector3(0, 0.08, 0.95), ...this.neck.map((n) => at0(n)), at0(H)];
    const ups = [upOf(this.tail[7]), ...this.tail.map(upOf).reverse(), Y, Y, Y, ...this.neck.map(upOf), upOf(this.neck[4])];
    const sp = new Spine(pts, ups);
    const v3 = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

    // ------------------------------------------------ глина
    const trunk: Clay[] = both([
      { a: [0, 0.04, 0.95], s: [0.98, 1.08, 1.25] },
      { a: [0, -0.02, -0.15], s: [0.8, 0.84, 1.35], k: 0.25 },
      { a: [0, 0.1, -1.35], s: [0.84, 0.82, 1.05], k: 0.25 },
      // Киль груди и грудные мышцы
      { a: [0, -0.42, 1.55], s: [0.5, 0.62, 0.85], k: 0.25 },
      { a: [0.42, -0.42, 1.5], s: [0.42, 0.5, 0.68], rot: [0.3, 0.2, 0], k: 0.1 },
      // Лопатки под крылья, плечи, бёдра
      { a: [0.56, 0.68, 1.02], s: [0.46, 0.36, 0.8], rot: [0, 0.15, -0.35], k: 0.12 },
      { a: [0.8, 0.05, 1.28], s: [0.36, 0.72, 0.58], rot: [0.15, 0, 0.12], k: 0.1 },
      { a: [0.78, -0.08, -1.12], s: [0.38, 0.8, 0.74], rot: [-0.25, 0, 0.12], k: 0.1 },
      { a: [0.45, 0.52, -1.0], s: [0.36, 0.34, 0.9], k: 0.12 },
      // Хребет: длинные мышцы вдоль спины и бороздка между ними
      { a: [0.2, 0.84, 1.3], b: [0.2, 0.7, -1.9], r: 0.2, r2: 0.17, k: 0.12 },
    ]);
    const neckR = [0.7, 0.6, 0.52, 0.46, 0.42, 0.4];
    const N = [...this.neck.map((n) => at0(n)), at0(H)];
    trunk.push({ a: [0, 0.12, 1.3], b: v3(N[0]), r: 0.92, r2: 0.74, k: 0.3 });
    for (let i = 0; i < 5; i++) {
      const u = upOf(this.neck[i]);
      trunk.push({ a: v3(N[i]), b: v3(N[i + 1]), r: neckR[i], r2: neckR[i + 1], k: 0.18 });
      // Шея выше, чем шире: сверху — жила, снизу — горло
      trunk.push({ a: v3(N[i].clone().addScaledVector(u, neckR[i] * 0.42)), b: v3(N[i + 1].clone().addScaledVector(u, neckR[i + 1] * 0.42)), r: neckR[i] * 0.66, r2: neckR[i + 1] * 0.66, k: 0.12 });
      trunk.push({ a: v3(N[i].clone().addScaledVector(u, -neckR[i] * 0.4)), b: v3(N[i + 1].clone().addScaledVector(u, -neckR[i + 1] * 0.36)), r: neckR[i] * 0.7, r2: neckR[i + 1] * 0.7, k: 0.12 });
    }
    const T = [new THREE.Vector3(0, 0.08, -1.4), ...this.tail.map((t) => at0(t)), tipP];
    const tailR = [0.78, 0.62, 0.5, 0.42, 0.35, 0.28, 0.22, 0.165, 0.115, 0.05];
    for (let i = 0; i < T.length - 1; i++) trunk.push({ a: v3(T[i]), b: v3(T[i + 1]), r: tailR[i], r2: tailR[i + 1], k: 0.16 });

    // Лапы: суставы в стойке. Передняя — локоть назад, задняя — колено вперёд, скакательный сустав назад
    const F = { hip: [0.94, -0.1, 1.25], mid: [1.02, -0.86, 0.92], low: [1.03, -1.5, 1.3], foot: [1.05, -1.72, 1.42] } as Record<string, V3>;
    const R = { hip: [0.92, -0.1, -1.15], mid: [1.06, -0.8, -0.62], low: [1.05, -1.32, -1.38], foot: [1.05, -1.72, -1.2] } as Record<string, V3>;
    const TOES = [-0.42, 0, 0.42];
    const toe = (f: V3, a: number, L: number): [V3, V3, V3] => [[f[0] + Math.sin(a) * 0.12, f[1] - 0.01, f[2] + Math.cos(a) * 0.14], [f[0] + Math.sin(a) * (0.12 + L * 0.5), f[1] + 0.0, f[2] + Math.cos(a) * (0.14 + L * 0.5)], [f[0] + Math.sin(a) * (0.12 + L), f[1] - 0.09, f[2] + Math.cos(a) * (0.14 + L)]];
    const limbs: Clay[] = [
      { a: F.hip, b: F.mid, r: 0.36, r2: 0.235, k: 0.14 },
      { a: [1.0, -0.42, 1.24], s: [0.2, 0.36, 0.2], rot: [0.35, 0, 0], k: 0.06 },
      { a: [1.02, -0.5, 0.98], s: [0.19, 0.34, 0.2], rot: [0.3, 0, 0], k: 0.06 },
      { a: F.mid, b: F.low, r: 0.235, r2: 0.15, k: 0.07 },
      { a: [1.06, -1.04, 1.1], s: [0.18, 0.3, 0.2], rot: [-0.55, 0, 0], k: 0.06 },
      { a: F.low, b: F.foot, r: 0.16, r2: 0.2, k: 0.07 },
      { a: [1.05, -1.76, 1.5], s: [0.24, 0.12, 0.22], k: 0.07 },
      { a: R.hip, b: R.mid, r: 0.52, r2: 0.28, k: 0.16 },
      { a: [1.05, -0.5, -0.72], s: [0.24, 0.44, 0.26], rot: [-0.5, 0, 0], k: 0.07 },
      { a: R.mid, b: R.low, r: 0.27, r2: 0.13, k: 0.07 },
      { a: [1.06, -0.98, -0.98], s: [0.2, 0.3, 0.2], rot: [0.75, 0, 0], k: 0.07 },
      { a: R.low, b: R.foot, r: 0.145, r2: 0.18, k: 0.06 },
      { a: [1.05, -1.76, -1.12], s: [0.24, 0.12, 0.24], k: 0.07 },
    ];
    for (const f of [F.foot, R.foot]) {
      for (const a of TOES) {
        const [p, q, e] = toe(f, a, 0.4);
        limbs.push({ a: p, b: q, r: 0.1, r2: 0.095, k: 0.04 }, { a: q, b: e, r: 0.095, r2: 0.08, k: 0.03 });
      }
      limbs.push({ a: [f[0] - 0.04, f[1], f[2] - 0.1], b: [f[0] - 0.08, f[1] - 0.09, f[2] - 0.32], r: 0.09, r2: 0.065, k: 0.05 });
    }
    // Кости лап ставим в те же суставы
    for (const [x, d, front] of [[-1, F, true], [1, F, true], [-1, R, false], [1, R, false]] as const) {
      const hip = bone(B, d.hip[0] * x, d.hip[1], d.hip[2], front ? -0.05 : 0.12);
      hip.updateWorldMatrix(true, false);
      const kp = hip.worldToLocal(new THREE.Vector3(d.mid[0] * x, d.mid[1], d.mid[2]).applyMatrix4(B.matrixWorld));
      const knee = bone(hip, kp.x, kp.y, kp.z, front ? -0.1 : 0.25);
      knee.updateWorldMatrix(true, false);
      const f = knee.worldToLocal(new THREE.Vector3(d.foot[0] * x, d.foot[1] - 0.18, d.foot[2]).applyMatrix4(B.matrixWorld));
      // Походка рептилии: задняя лапа чуть опережает переднюю по диагонали
      this.legs.push({ hip, knee, ph: (x < 0 === front ? 0 : 0.5) + (front ? 0 : 0.08), front, step: new StepLeg(hip, knee, [f.y, f.z], 0.68, 0.32), at: [d.foot[1] - 0.18 + 1.9, d.foot[2]] });
    }

    // ------------------------------------------------ тело одной сеткой
    const coat: Coat = { back: 0x74190e, side: 0xa02a16, low: 0xb0582c, belly: 0xd8b27c, tip: 0x1c0f0d };
    const legLine = (d: Record<string, V3>, x: number, lower: boolean): BoneLine => ({ p: (lower ? [d.mid, d.low, d.foot, [d.foot[0], d.foot[1], d.foot[2] + 0.5] as V3] : [d.hip, d.mid]).map(([a, b, c]): V3 => [a * x, b, c]), r: lower ? 0.24 : 0.42 });
    const rig: { bone: THREE.Object3D; line: BoneLine }[] = [
      { bone: B, line: { p: [[0, 0.1, -1.9], [0, 0, 0], [0, 0.2, 1.6]], r: 0.95 } },
      ...this.neck.map((n, i) => ({ bone: n as THREE.Object3D, line: { p: [v3(N[i]), v3(N[i + 1])], r: neckR[i] } })),
      ...this.tail.map((t, i) => ({ bone: t as THREE.Object3D, line: { p: [v3(T[i + 1]), v3(T[i + 2])], r: tailR[i + 1] } })),
      ...this.legs.map((l, i) => ({ bone: l.hip as THREE.Object3D, line: legLine(i < 2 ? F : R, i % 2 ? 1 : -1, false) })),
      ...this.legs.map((l, i) => ({ bone: l.knee as THREE.Object3D, line: legLine(i < 2 ? F : R, i % 2 ? 1 : -1, true) })),
    ];
    const skin = wyrmSkin(sp, coat, {
      scute: 0.4, depth: 0.11, bellyFrom: 0.52, unit: 1, ribs: [-0.7, 1.5],
      belly: (x, y) => (1 - ss(Math.abs(x), 0.5, 0.68)) * (y > -1.25 ? 1 : 0),
      feet: (x, y) => ss(-y, 1.0, 1.7) * ss(Math.abs(x), 0.4, 0.7),
    });
    const flesh = part(sculpt('dragon|body', () => [...trunk, ...both(limbs)], { cell: 0.06, col: 0xffffff, uv: 0.52, ao: 0.6, reach: 0.3, floor: -hipY, ...skin, weights: boneWeights(rig.map((r) => r.line), 6) }), 0xffffff, { map: fine() ? dragonHideTex() : undefined, rough: 0.46, outline: false });
    flesh.userData.bones = rig.map((r) => r.bone);
    B.add(flesh);

    // Гребень: высокие пластины по хребту, ниже по бокам — шипы, к хвосту всё мельче
    const hull = new Sculpture(trunk);
    const L = sp.length;
    crest(B, sp, hull, rig, { s0: 0.75, s1: L - 0.35, n: fine() ? 27 : 16, geo: blade(0x1a0a08, 0x7a3a22), far: 1.5, lean: 0.35, h: (k) => 0.24 + 0.62 * Math.sin(Math.min(1, k * 1.12) * Math.PI) ** 1.2 + (k > 0.8 ? 0.16 : 0) });
    if (fine()) {
      crest(B, sp, hull, rig, { s0: 2.2, s1: L - 0.6, n: 21, geo: spike(0x1a0a08, 0x8a5a3a), far: 1.5, lean: 0.6, side: 0.42, h: (k) => 0.14 + 0.24 * Math.sin(k * Math.PI) });
      crest(B, sp, hull, rig, { s0: 5.4, s1: L - 1.5, n: 11, geo: spike(0x1a0a08, 0x8a5a3a), far: 1.7, lean: 0.8, side: 0.85, h: (k) => 0.12 + 0.18 * Math.sin(k * Math.PI) });
    }
    // Хвост кончается костяным клинком и парами шипов
    const end = this.tail[7];
    end.add(part(blade(0x1a0a08, 0x9a7a5a), 0xffffff, { pos: [0, 0, -0.6], rot: [-1.35, 0, 0], scale: [1.6, 0.95, 1.0], rough: 0.4, outline: false }));
    for (const [z, h] of [[-0.35, 0.62], [-0.62, 0.48]] as const) for (const s of [-1, 1]) end.add(part(spike(0x1a0a08, 0x9a7a5a), 0xffffff, { pos: [s * 0.06, 0.02, z], rot: [-0.7, 0, -s * 1.2], scale: h, rough: 0.4, outline: false }));
    // Когти и шпоры на локтях
    for (const [i, l] of this.legs.entries()) {
      const d = i < 2 ? F : R, x = i % 2 ? 1 : -1;
      for (const a of TOES) {
        const e = toe(d.foot, a, 0.4)[2];
        const m = part(talon(), 0xffffff, { pos: [e[0] * x, e[1] + 0.02, e[2]], rot: [0.1, x * a, 0], scale: 0.36, rough: 0.3, outline: false });
        onBone(B, l.knee, m);
      }
      onBone(B, l.knee, part(talon(), 0xffffff, { pos: [(d.foot[0] - 0.08) * x, d.foot[1] - 0.08, d.foot[2] - 0.32], rot: [0, Math.PI, 0], scale: 0.24, rough: 0.3, outline: false }));
      if (fine()) for (const [o, h] of [[0, 0.42], [0.2, 0.26]] as const) onBone(B, l.knee, part(spike(0x1a0a08, 0x8a5a3a), 0xffffff, { pos: i < 2 ? [d.mid[0] * x, d.mid[1] - o + 0.02, d.mid[2] - 0.16 + o * 0.4] : [d.low[0] * x, d.low[1] + o * 0.8, d.low[2] - 0.08 + o * 0.6], rot: [-1.9, 0, 0], scale: h, rough: 0.4, outline: false }));
    }

    // ------------------------------------------------ голова
    this.jaw.userData.anim = true;
    this.jaw.position.set(0, -0.25, 0.05);
    H.add(this.jaw);
    wyrmHead(H, this.jaw, this.neck[4], { key: 'dragon', coat, wide: 1, long: 1, cell: 0.029, uv: 1.25, iris: 0xff7a08, iris2: 0xffd860, glow: 1.7, teeth: 10 });
    hornPair(H, 'drHorn', [[0.19, 0.26, -0.1], [0.27, 0.5, -0.38], [0.36, 0.62, -0.86], [0.47, 0.52, -1.34], [0.5, 0.62, -1.72]], 0.12, 0.008, { rings: 18, seg: 34, round: 18 });
    hornPair(H, 'drHorn2', [[0.3, 0.1, -0.2], [0.42, 0.16, -0.48], [0.52, 0.1, -0.82], [0.56, 0.14, -1.05]], 0.07, 0.006, { rings: 9, seg: 16, round: 9 });
    hornPair(H, 'drCheek', [[0.32, -0.16, -0.12], [0.44, -0.2, -0.36], [0.5, -0.17, -0.62]], 0.055, 0.004, { rings: 6, seg: 10, round: 8 });
    hornPair(H, 'drCheek2', [[0.29, -0.3, -0.02], [0.39, -0.38, -0.2], [0.42, -0.38, -0.4]], 0.045, 0.004, { rings: 5, seg: 8, round: 8 });
    hornPair(H, 'drBrow', [[0.27, 0.35, 0.2], [0.33, 0.46, 0.1], [0.37, 0.52, -0.06]], 0.04, 0.003, { rings: 4, seg: 8, round: 7 });
    for (const [z, h, y] of [[1.16, 0.2, 0.15], [1.0, 0.13, 0.19], [0.86, 0.1, 0.21]]) H.add(part(spike(0x1a0a08, 0x8a6a4a), 0xffffff, { pos: [0, y, z], rot: [-0.45, 0, 0], scale: h, rough: 0.4, outline: false }));
    if (fine()) {
      for (let i = 0; i < 4; i++) H.add(part(blade(0x1a0a08, 0x7a3a22), 0xffffff, { pos: [0, [0.33, 0.32, 0.27, 0.13][i], [0.12, -0.08, -0.26, -0.42][i]], rot: [-0.55 - i * 0.12, 0, 0], scale: 0.26 + i * 0.05, rough: 0.4, outline: false }));
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) this.jaw.add(part(spike(0x1a0a08, 0x8a6a4a), 0xffffff, { pos: [s * (0.17 - i * 0.045), -0.13, 0.3 + i * 0.27], rot: [-2.5, 0, s * 0.35], scale: 0.2 - i * 0.03, rough: 0.4, outline: false }));
    }
    // Жар в глотке: мягкое свечение без видимого края
    this.throat = new THREE.Mesh(G.sphere(0.34, 20, 14), haloGlow(0xff7a18, 1));
    this.throat.userData.noBake = true;
    this.throat.visible = false;
    this.throat.position.set(0, -0.2, 0.42);
    H.add(this.throat);
    this.mouth.position.set(0, -0.2, 1.3);
    H.add(this.mouth);

    // Крылья
    for (const s of [-1, 1]) {
      const w = wyrmWing({ key: 'dragon', span: 5.2, arm: 0x7a180e, bone: 0x3a1410, edge: 0x3a0e0a, mid: 0x9c3a1c, root: 0x5a120c, glow: 0x340904 }, s);
      w.userData.anim = true;
      w.position.set(s * 0.72, 0.78, 1.0);
      B.add(w);
      this.wings.push(w);
    }
  }

  private heatThroat(k: number) {
    this.throat.visible = k > 0.02;
    this.throat.scale.set(0.75 + k * 0.35, 0.5 + k * 0.4, 0.6 + k * 0.9);
  }

  readonly dieRoll = 0.14;
  readonly dieLand = 0.85;

  die(_dt: number, d: number) {
    // Вскидывается с последним рёвом, крылья распахнуты → лапы подламываются, туша рушится на брюхо → шея хлещет
    // о землю, крылья медленно оседают
    const rear = smooth01(d / 0.28) * (1 - smooth01((d - 0.42) / 0.38));
    const fall = Math.pow(Math.min(1, Math.max(0, d - 0.42) / 0.43), 2);
    const nk = smooth01((d - 0.72) / 0.38);
    const spread = smooth01((d - 0.8) / 0.7);
    const thud = d > 0.85 ? Math.sin(Math.min(1, (d - 0.85) / 0.35) * Math.PI) * 0.08 : 0;
    const B = this.body;
    B.position.set(0, 1.9 + rear * 0.45 - fall * 1.02 + thud, 0);
    B.rotation.set(-rear * 0.42 + fall * 0.03, 0, 0);
    for (const L of this.legs) {
      const sd = L.front ? 1 : -1;
      L.hip.rotation.set((L.front ? -0.05 : 0.12) + rear * (L.front ? -0.7 : -0.1) - fall * 1.05 * sd, 0, 0);
      L.knee.rotation.x = (L.front ? -0.1 : 0.25) + rear * (L.front ? 0.8 : 0.1) + fall * (L.front ? 1.5 : -1.1);
    }
    const n = this.neck.length;
    this.neck.forEach((g, i) => g.rotation.set((i === 0 ? -0.75 : 0.12) - rear * 0.16 + nk * (i === 0 ? 0.62 : i < n - 1 ? 0.05 : -0.12), Math.sin(d * 7 - i * 0.4) * 0.06 * (1 - nk) + nk * 0.07, 0));
    this.head.rotation.set(0.85 - rear * 0.95 - nk * 0.55, 0, nk * 0.16);
    this.jaw.rotation.x = 0.62 * rear + 0.12 + nk * 0.08;
    this.heatThroat(rear * 0.7 * (1 - nk));
    this.wings.forEach((w, i) => {
      const s1 = i === 0 ? -1 : 1;
      const tr = Math.sin(d * 28) * 0.06 * rear;
      w.rotation.set(0, s1 * (0.78 - rear * 0.65 - spread * 0.35), s1 * (0.42 - rear * 0.75 - fall * 0.35 * (1 - spread) - spread * 0.62 + tr));
    });
    this.tail.forEach((g, i) => g.rotation.set(0.05 - (i < 2 ? 0.08 : 0) + fall * (i === 0 ? 0.12 : -0.015), Math.sin(d * 5 - i * 0.55) * 0.22 * Math.max(0, 1 - d / 1.8) + 0.05, 0));
  }

  update(dt: number, s: CreatureInput) {
    this.t += dt;
    const t = this.t;
    if (s.skill !== this.skill) {
      this.skill = s.skill;
      this.skillT = 0;
    }
    this.skillT += dt;
    const k = this.skillT;
    this.mv += ((s.moving && !s.skill ? 1 : 0) - this.mv) * Math.min(1, dt * 7);
    const mv = this.mv;
    // Темп поступи — от настоящей скорости: за опору лапа проходит DRAGON_STEP
    if (mv > 0.02) this.walk += (dt * Math.PI * 2 * DRAGON_DUTY * THREE.MathUtils.clamp(s.v || 2.6, 1, 5)) / (DRAGON_STEP * mv + 0.25 * (1 - mv));
    const B = this.body;

    let bodyY = 1.88 + Math.sin(this.walk * 2 + 0.6) * 0.045 * mv + Math.sin(t * 1.4) * 0.03;
    let pitch = 0;
    let neck = 0;
    let headX = 0.85;
    let jaw = 0.05 + Math.max(0, Math.sin(t * 0.9)) * 0.06;
    // В покое крылья полураскрыты и отведены назад — сверху видна перепонка; медленно «дышат»
    let wingZ = 0.42 + Math.sin(t * 1.1) * 0.06;
    let wingY = 0.78;
    let flap = 0;
    let throat = 0;
    let neckYaw = Math.sin(t * 0.6) * 0.12;

    // Укус
    const a = s.atk / 0.55;
    if (!s.skill && (s.windup || a < 1)) {
      if (s.windup) {
        neck = -0.3;
        headX = 0.6;
        jaw = 0.75;
      } else {
        const e = Math.sin(a * Math.PI);
        neck = 0.45 * e;
        headX = 0.85 - 0.12 * e;
        jaw = a < 0.4 ? 0.8 : 0.8 * (1 - (a - 0.4) / 0.6);
      }
    }
    switch (s.skill) {
      case 'B': {
        // Дыхание: голова опущена вперёд, пасть раскрыта, в горле жар
        const w = Math.min(1, k / 0.9);
        neck = 0.25 * w - 0.15 * (1 - w);
        headX = 0.85 - 0.1 * w;
        jaw = 0.9 * w;
        throat = k < 0.9 ? w * 0.6 : 0.9 + Math.sin(t * 30) * 0.1;
        wingZ = 0.28;
        wingY = 0.62;
        neckYaw = Math.sin(k * 2) * 0.1;
        break;
      }
      case 'L': {
        // Плевок шарами: голова запрокинута, затем выброс вперёд-вверх
        const w = Math.min(1, k / 0.55);
        const thr = k > 0.55 ? Math.min(1, (k - 0.55) / 0.2) : 0;
        neck = -0.5 * w + 0.9 * thr;
        headX = 0.85 - 0.6 * w + 0.4 * thr;
        jaw = 0.4 * w + 0.5 * thr;
        throat = w * 0.8 * (1 - thr * 0.6);
        break;
      }
      case 'S': {
        // Удар: встаёт на дыбы, раскрывает крылья — и обрушивается с ударом хвоста
        const up = k < 1.0 ? Math.sin(Math.min(1, k / 0.8) * Math.PI * 0.5) : Math.max(0, 1 - (k - 1.0) / 0.15);
        pitch = -0.5 * up;
        bodyY += 0.5 * up;
        wingZ = 0.42 - 0.55 * up;
        wingY = 0.78 - 0.6 * up;
        flap = k < 1.0 ? Math.sin(k * 14) * 0.25 : 0;
        neck = -0.3 * up;
        jaw = 0.5 * up;
        break;
      }
      case 'R': {
        // Рёв: голова вверх, пасть настежь, крылья распахнуты и дрожат
        const w = Math.min(1, k / 0.4);
        neck = -0.55 * w;
        headX = 0.85 - 0.7 * w;
        jaw = 1.0 * w;
        wingZ = 0.42 - 0.6 * w;
        wingY = 0.78 - 0.68 * w;
        flap = Math.sin(t * 25) * 0.08 * w;
        throat = 0.5 * w;
        break;
      }
      case 'F': {
        // Полёт (экран загрузки): лапы поджаты, шея вытянута вперёд, мощные взмахи с паузами планирования
        const beat = t * 3.4;
        const power = 0.35 + 0.65 * smooth01(0.5 + Math.sin(t * 0.55) * 0.9);
        flap = -Math.sin(beat) * 0.62 * power;
        wingY = 0.1 + Math.max(0, -Math.cos(beat)) * 0.22 * power;
        wingZ = -0.12;
        bodyY += Math.sin(beat - 0.7) * 0.28 * power;
        pitch = 0.06 + Math.cos(beat) * 0.04 * power;
        neck = 0.5;
        headX = 0.12;
        jaw = 0.1;
        neckYaw = Math.sin(t * 0.4) * 0.16;
        for (const L of this.legs) {
          L.hip.rotation.x = L.front ? 0.75 : 1.15;
          L.knee.rotation.x = L.front ? -1.5 : 0.5;
        }
        break;
      }
    }
    B.position.y = bodyY;
    B.rotation.x = pitch;
    // Поступь: диагональные пары лап стоят на земле, пока тело идёт над ними; на дыбах передние поджаты
    if (s.skill !== 'F') {
      const c = Math.cos(pitch), n = Math.sin(pitch);
      for (const L of this.legs) {
        const [fy, fz] = footfall(this.walk / (Math.PI * 2) + L.ph, DRAGON_DUTY, DRAGON_STEP * mv, 0.42 * mv);
        const y = L.at[0] + fy - bodyY, z = L.at[1] + fz;
        const free = L.front ? smooth01(-pitch / 0.35) : 0;
        L.step.reach((y * c + z * n) * (1 - free) + (L.at[0] - 1.9 + 0.45) * free, (z * c - y * n) * (1 - free) + (L.at[1] + 0.2) * free, pitch * (1 - free));
      }
    }
    this.neck[0].rotation.set(-0.75 + neck * 0.5, neckYaw, 0);
    for (let i = 1; i < this.neck.length; i++) this.neck[i].rotation.set(0.12 + neck * 0.18, neckYaw * 0.5, 0);
    this.head.rotation.x = headX;
    this.jaw.rotation.x = jaw * 0.55;
    this.heatThroat(throat);
    for (const [i, w] of this.wings.entries()) {
      const sgn = i === 0 ? -1 : 1;
      w.rotation.set(0, sgn * wingY, sgn * (wingZ + flap));
    }
    this.tail.forEach((g, i) => {
      g.rotation.y = Math.sin(t * 1.3 - i * 0.55) * 0.12 + (s.skill === 'S' && k > 0.9 && k < 1.3 ? Math.sin((k - 0.9) * 8) * 0.35 : 0);
      g.rotation.x = 0.05 - (i < 2 ? 0.08 : 0);
    });
  }
}

export function buildCreature(kind: string): Creature | null {
  switch (kind) {
    case 'ember':
      return new Ember();
    case 'drake':
      return new Drake(false);
    case 'spitter':
      return new Drake(true);
    case 'dragon':
      return new Dragon();
    default:
      return null;
  }
}
