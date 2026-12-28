import * as THREE from 'three';
import { part } from './toon';
import { furTex } from './textures';
import { fine } from './details';
import { smooth01, type Creature, type CreatureInput } from './dragons';
import { Sculpture, beastEye, boneWeights, both, fbm3, horn, noise3, sculpt, type BoneLine, type Clay, type V3 } from './sculpt';

/**
 * Вепрь одной лепкой: горб холки, клин головы, поджатый зад на тонких ногах с раздвоенными копытами. Щетина вылеплена вместе с телом:
 * гребень от лба до крестца стоит торчком, на боках стекает назад. Гнётся по костям без стыков.
 *
 * Начало координат — земля под серединой туловища, морда к +z. Поза сборки — стойка: в покое все повороты нулевые.
 */

const ss = THREE.MathUtils.smoothstep;

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  foot: THREE.Group;
  front: boolean;
  side: number;
}

const FORE: V3[] = [[0.19, 0.78, 0.38], [0.205, 0.5, 0.31], [0.2, 0.23, 0.35], [0.2, 0.05, 0.375]];
const HIND: V3[] = [[0.17, 0.76, -0.44], [0.2, 0.5, -0.33], [0.195, 0.27, -0.55], [0.195, 0.05, -0.51]];
const HEAD: V3 = [0, 0.86, 0.62], TAIL: V3 = [0, 0.86, -0.73], LOIN: V3 = [0, 0.84, -0.12];

function bristle(root: V3, dir: V3, len: number, r: number): Clay {
  const l = Math.hypot(...dir) || 1;
  return { a: root, b: [root[0] + (dir[0] / l) * len, root[1] + (dir[1] / l) * len, root[2] + (dir[2] / l) * len], r, r2: 0.0105, k: 0.014 };
}

function hull(): Clay[] {
  return both([
    // Грудь-бочка, горб холки, брюхо, круглый зад
    { a: [0, 0.78, 0.28], s: [0.31, 0.36, 0.38] },
    { a: [0, 1.0, 0.24], s: [0.17, 0.2, 0.34], k: 0.12 },
    { a: [0, 0.76, -0.1], s: [0.285, 0.3, 0.42], k: 0.12 },
    { a: [0, 0.78, -0.44], s: [0.245, 0.27, 0.29], k: 0.1 },
    { a: [0, 0.99, 0.1], b: [0, 0.94, -0.5], r: 0.1, r2: 0.09, k: 0.12 },
    // Шея сразу переходит в голову
    { a: [0, 0.86, 0.45], b: [0, 0.8, 0.72], r: 0.29, r2: 0.21, k: 0.12 },
    { a: [0, 0.6, 0.45], b: [0, 0.62, 0.68], r: 0.17, r2: 0.12, k: 0.1 },
    // Передняя нога
    { a: [0.2, 0.8, 0.34], s: [0.115, 0.22, 0.17], rot: [0.25, 0, -0.08], k: 0.07 },
    { a: FORE[0], b: FORE[1], r: 0.125, r2: 0.078, k: 0.05 },
    { a: FORE[1], b: FORE[2], r: 0.072, r2: 0.047, k: 0.03 },
    { a: FORE[2], b: [0.2, 0.1, 0.365], r: 0.049, r2: 0.043, k: 0.02 },
    // Задняя
    { a: [0.17, 0.74, -0.42], s: [0.125, 0.23, 0.2], rot: [-0.25, 0, 0.05], k: 0.07 },
    { a: [0.18, 0.68, -0.4], b: HIND[1], r: 0.135, r2: 0.082, k: 0.05 },
    { a: HIND[1], b: HIND[2], r: 0.076, r2: 0.044, k: 0.03 },
    { a: HIND[2], b: [0.195, 0.1, -0.52], r: 0.045, r2: 0.042, k: 0.02 },
    // Раздвоенные копыта и прибылые пальцы
    ...[FORE[3], HIND[3]].flatMap((p): Clay[] => [
      ...[-1, 1].map((i): Clay => ({ a: [p[0] + i * 0.026, 0.09, p[2] - 0.005], b: [p[0] + i * 0.028, 0.03, p[2] + 0.055], r: 0.028, r2: 0.022, k: 0.008 })),
      ...[-1, 1].map((i): Clay => ({ a: [p[0] + i * 0.033, 0.105, p[2] - 0.045], r: 0.018, k: 0.01 })),
    ]),
  ]);
}

/** Щетина: гребень торчком от холки к крестцу и клочья по бокам. */
function coat(h: Sculpture): Clay[] {
  const out: Clay[] = [];
  const rnd = (i: number, k = 0) => noise3(i * 1.7 + k * 9.1, k * 3.3, i * 0.37) * 0.5 + 0.5;
  for (let i = 0; i < 17; i++) {
    const t = i / 16, z = 0.62 - t * 1.12;
    const y = h.hit(0, 0.8, z, 0, 1, 0, 0.7) + 0.8;
    const len = (0.27 - Math.abs(t - 0.3) * 0.17) * (0.85 + rnd(i) * 0.3);
    for (const x of i % 2 ? [-0.055, 0.055] : [0, 0.1, -0.1]) out.push(bristle([x, y - 0.03 - Math.abs(x) * 0.25, z], [x * 2.4, 1 - t * 0.35 - Math.abs(x) * 3, -0.75 - t * 0.4], len * (1 - Math.abs(x) * 2.6), 0.036));
  }
  const rings: [number, number, number, number, number][] = [[0.6, 0.82, 12, 2.3, 0.15], [0.47, 0.82, 12, 2.5, 0.17], [0.32, 0.8, 12, 2.3, 0.17], [0.12, 0.79, 11, 2.2, 0.17], [-0.08, 0.78, 10, 2.1, 0.16], [-0.28, 0.79, 10, 2.0, 0.15], [-0.47, 0.8, 9, 1.9, 0.14]];
  rings.forEach(([z, y, n, a1, L], j) => {
    for (let i = 0; i < n; i++) {
      const a = -a1 + 2 * a1 * ((i + (j % 2 ? 0.5 : 0) + (rnd(i, j) - 0.5) * 0.5) / (n - 0.5));
      if (Math.abs(a) < 0.5) continue;
      const dx = Math.sin(a), dy = Math.cos(a);
      const R = h.hit(0, y, z, dx, dy, 0, 0.7) - 0.012;
      out.push(bristle([dx * R, y + dy * R, z], [dx * 0.24, dy * 0.16 - 0.45, -1], L * (0.75 + rnd(i, j + 20) * 0.5), 0.032));
    }
  });
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) out.push(bristle([s * (0.19 + 0.012 * (i % 2)), 0.62 - i * 0.045, -0.5 + i * 0.015], [s * 0.15, -0.8, -0.5], 0.11, 0.028));
  return out;
}

const HEADCLAY = (): Clay[] => {
  const list: Clay[] = both([
    // Клин: широкий лоб → длинное рыло → пятачок
    { a: [0, 0.0, 0.05], s: [0.185, 0.19, 0.2] },
    { a: [0, 0.02, 0.12], b: [0, -0.165, 0.53], r: 0.15, r2: 0.082, k: 0.07 },
    { a: [0, 0.1, 0.1], b: [0, -0.095, 0.5], r: 0.075, r2: 0.045, k: 0.05 },
    { a: [0.1, -0.09, 0.12], s: [0.09, 0.1, 0.14], k: 0.05 },
    // Губа приподнята клыком
    { a: [0.066, -0.17, 0.38], s: [0.042, 0.045, 0.07], k: 0.025 },
    // Пятачок: валик и вдавленная площадка
    { a: [0, -0.165, 0.555], s: [0.088, 0.074, 0.034], rot: [0.3, 0, 0], k: 0.012 },
    { a: [0, -0.168, 0.594], s: [0.062, 0.05, 0.018], rot: [0.3, 0, 0], k: 0.012, cut: true },
    { a: [0.031, -0.166, 0.59], s: [0.014, 0.02, 0.03], rot: [0.3, 0, 0.25], k: 0.006, cut: true },
    // Складки на переносице
    ...[0, 1, 2].map((i): Clay => ({ a: [0, -0.055 - i * 0.028, 0.44 + i * 0.034], s: [0.09, 0.011, 0.013], k: 0.01 })),
    // Надбровья и маленькие глубокие глазницы
    { a: [0.055, 0.128, 0.215], b: [0.15, 0.112, 0.115], r: 0.024, r2: 0.03, k: 0.025 },
    { a: [0.113, 0.062, 0.212], r: 0.034, k: 0.014, cut: true },
    { a: [0.082, 0.1, 0.222], b: [0.146, 0.084, 0.168], r: 0.013, r2: 0.013, k: 0.01 },
    { a: [0.088, 0.034, 0.23], b: [0.14, 0.044, 0.18], r: 0.012, k: 0.012 },
    // Рот
    { a: [0.075, -0.232, 0.45], b: [0.115, -0.155, 0.14], r: 0.009, r2: 0.013, k: 0.01, cut: true },
    // Уши: стоячие, заострённые, с впадиной вперёд
    { a: [0.135, 0.14, -0.02], b: [0.21, 0.31, -0.075], r: 0.066, r2: 0.013, k: 0.03 },
    { a: [0.158, 0.17, 0.036], b: [0.212, 0.28, -0.03], r: 0.038, r2: 0.01, k: 0.014, cut: true },
  ]);
  // Чёлка гребнем и бакенбарды
  for (let i = 0; i < 6; i++) list.push(bristle([(i % 2 ? 0.035 : -0.035), 0.165 - i * 0.004, 0.13 - i * 0.045], [(i % 2 ? 0.2 : -0.2), 1, -0.7], 0.12 + i * 0.018, 0.028));
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const t = i / 6;
    list.push(bristle([s * (0.165 + 0.012 * Math.sin(t * 3)), 0.03 - t * 0.2, 0.08 - t * 0.02 + (i % 2) * 0.035], [s * 0.4, -0.5 - t * 0.4, -0.8], 0.12 + (i % 2) * 0.03, 0.03));
  }
  return list;
};
const JAWCLAY = (): Clay[] => both([
  { a: [0, -0.02, 0.0], b: [0, -0.06, 0.3], r: 0.07, r2: 0.042, k: 0.04 },
  { a: [0.075, 0.0, 0.0], b: [0.036, -0.035, 0.27], r: 0.04, r2: 0.028, k: 0.03 },
  { a: [0, 0.0, 0.16], s: [0.034, 0.026, 0.14], rot: [0.12, 0, 0], k: 0.012, cut: true },
  ...[0, 1, 2].map((i): Clay => ({ a: [0, -0.07 - i * 0.004, 0.2 - i * 0.07], b: [0, -0.15 - i * 0.012, 0.14 - i * 0.08], r: 0.026, r2: 0.006, k: 0.02 })),
]);

const HIDE = new THREE.Color(0x6a4c36), DARK = new THREE.Color(0x2c2019), PALE = new THREE.Color(0x9a7a5a), TIP = new THREE.Color(0xb89468), SNOUT = new THREE.Color(0xa86a5c), HOOF = new THREE.Color(0x1a1512), INK = new THREE.Color(0x140c0a);

export class Boar implements Creature {
  readonly group = new THREE.Group();
  readonly mouth = new THREE.Object3D();
  private body = new THREE.Group();
  private loin = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private tail = new THREE.Group();
  private legs: Leg[] = [];
  private walk = Math.random() * 10;
  private t = Math.random() * 10;
  private mv = 0;
  private cr = 0;

  constructor() {
    const bone = (o: THREE.Group, parent: THREE.Object3D, at: V3, from: V3 = [0, 0, 0]) => {
      o.userData.anim = true;
      o.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
      parent.add(o);
      return o;
    };
    this.group.add(this.body);
    this.body.userData.anim = true;
    bone(this.head, this.body, HEAD);
    bone(this.loin, this.body, LOIN);
    bone(this.tail, this.loin, TAIL, LOIN);
    const rig: { bone: THREE.Object3D; line: BoneLine }[] = [
      { bone: this.body, line: { p: [[0, 0.82, 0.0], [0, 0.84, 0.36]], r: 0.36 } },
      { bone: this.head, line: { p: [[0, 0.8, 0.74], [0, 0.76, 0.95]], r: 0.24 } },
      { bone: this.loin, line: { p: [[0, 0.8, -0.3], [0, 0.8, -0.6]], r: 0.28 } },
    ];
    for (const front of [true, false]) for (const s of [-1, 1]) {
      const J = (front ? FORE : HIND).map((p): V3 => [p[0] * s, p[1], p[2]]);
      const hip = bone(new THREE.Group(), front ? this.body : this.loin, J[0], front ? [0, 0, 0] : LOIN);
      const knee = bone(new THREE.Group(), hip, J[1], J[0]);
      const foot = bone(new THREE.Group(), knee, J[2], J[1]);
      this.legs.push({ hip, knee, foot, front, side: s });
      rig.push(
        { bone: hip, line: { p: [[J[0][0], J[0][1] - 0.12, J[0][2]], J[1]], r: 0.115 } },
        { bone: knee, line: { p: [J[1], J[2]], r: 0.07 } },
        { bone: foot, line: { p: [J[2], J[3], [J[3][0], 0.03, J[3][2] + 0.05]], r: 0.055 } },
      );
    }
    /** Шкура: тёмный хребет, рыжеватые бока, жёсткие пряди; торчащие концы щетины светлее. */
    const hide = (c: THREE.Color, x: number, y: number, z: number, n: THREE.Vector3, open: number, up: number, low: number) => {
      c.copy(HIDE).lerp(DARK, up).lerp(PALE, low * 0.6);
      const streak = noise3(x * 30, y * 30, z * 8) * 0.5 + noise3(x * 64, y * 64, z * 15) * 0.35;
      c.multiplyScalar(1 + streak * 0.3 + n.y * 0.05);
      c.lerp(TIP, Math.max(0, open - 0.74) * (0.9 + up * 0.5));
    };
    const O = { map: fine() ? furTex() : undefined, rough: 0.94, outline: false as const };
    const list = hull();
    const h = new Sculpture(list);
    if (fine()) list.push(...coat(h));
    const flesh = part(sculpt('boar', list, {
      cell: 0.021, col: 0xffffff, uv: 2.4, ao: 0.75, reach: 0.07, floor: 0,
      bump: (x, y, z) => (noise3(x * 32, y * 32, z * 9) * 0.004 + fbm3(x * 8, y * 8, z * 4) * 0.005) * ss(y, 0.12, 0.35),
      paint: (c, x, y, z, n, open) => {
        const w = fbm3(x * 5, y * 5, z * 4) * 0.12;
        hide(c, x, y, z, n, open, ss(y + w, 0.92, 1.14), (1 - ss(y + w, 0.52, 0.66)) * (1 - ss(Math.abs(x), 0.12, 0.2) * 0.6));
        // Ноги темнеют к копытам, на брюхе и голенях — засохшая грязь
        c.lerp(DARK, (1 - ss(y, 0.16, 0.42)) * 0.75);
        c.lerp(HOOF, 1 - ss(y, 0.085, 0.105));
      },
      weights: boneWeights(rig.map((r) => r.line), 7),
    }), 0xffffff, O);
    flesh.userData.bones = rig.map((r) => r.bone);
    this.body.add(flesh);

    const H = this.head;
    H.add(part(sculpt('boarHead', HEADCLAY, {
      cell: 0.0125, col: 0xffffff, uv: 3.4, ao: 0.8, reach: 0.04,
      bump: (x, y, z) => noise3(x * 55, y * 55, z * 18) * 0.0025 * (1 - ss(z, 0.42, 0.52)),
      paint: (c, x, y, z, n, open) => {
        const ax = Math.abs(x);
        hide(c, x, y, z, n, open, ss(y + z * 0.3, 0.12, 0.24), (1 - ss(y + z * 0.35, -0.06, 0.03)) * 0.9);
        const nose = ss(z - y * 0.25, 0.535, 0.575);
        c.lerp(SNOUT, nose * 0.9);
        if (nose > 0.3) c.multiplyScalar(0.55 + 0.5 * open);
        c.lerp(INK, Math.max((1 - ss(Math.hypot(ax - 0.031, y + 0.166, (z - 0.58) * 0.5), 0.009, 0.019)), (1 - ss(Math.hypot(ax - 0.113, y - 0.062, z - 0.21), 0.028, 0.045)) * 0.85));
        if (y > 0.18 && n.z > 0.25 && open < 0.7) c.lerp(SNOUT, 0.45);
      },
    }), 0xffffff, O));
    bone(this.jaw, H, [0, -0.17, 0.13]);
    this.jaw.add(part(sculpt('boarJaw', JAWCLAY, {
      cell: 0.0125, col: 0xffffff, uv: 3.4, ao: 0.6, reach: 0.03,
      paint: (c, x, y, z, n, open) => {
        hide(c, x, y, z, n, open, 0.1, 0.7);
        if (n.y > 0.5 && Math.abs(x) < 0.045) c.lerp(SNOUT, 0.7);
      },
    }), 0xffffff, O));
    const ivory = { rough: 0.32, outline: false as const };
    for (const s of [-1, 1]) {
      // Нижний клык — длинный, дугой вверх и назад; верхний короткий точит его
      this.jaw.add(part(horn(`boarTusk|${s}`, [[s * 0.045, -0.03, 0.235], [s * 0.1, -0.012, 0.262], [s * 0.142, 0.06, 0.268], [s * 0.148, 0.155, 0.225]], 0.027, 0.003, { base: 0xc8b084, tip: 0xfff6e0, rings: 6, ridge: 0.05, seg: 16, round: 9, flat: 0.8 }), 0xffffff, ivory));
      H.add(part(horn(`boarFang|${s}`, [[s * 0.062, -0.19, 0.345], [s * 0.1, -0.195, 0.355], [s * 0.125, -0.15, 0.345]], 0.021, 0.004, { base: 0xc8b084, tip: 0xf4e8cc, seg: 8, round: 8 }), 0xffffff, ivory));
      H.add(part(beastEye(0.027, 0xd8481c, 0xff9a3a, { slit: false, glow: 1.1, white: 0x3a1a10, pupil: 0.42 }), 0xffffff, { rough: 0.12, outline: false, pos: [s * 0.109, 0.063, 0.202], rot: [-0.1, s * 0.72, 0] }));
    }
    this.mouth.position.set(0, -0.16, 0.6);
    H.add(this.mouth);
    // Хвост с кисточкой
    this.tail.add(part(sculpt('boarTail', () => [
      { a: [0, 0, 0.03], b: [0.01, -0.13, -0.055], r: 0.026, r2: 0.015, k: 0.01 },
      { a: [0.01, -0.13, -0.055], b: [0.02, -0.25, -0.05], r: 0.014, r2: 0.013, k: 0.01 },
      ...[0, 1, 2, 3, 4].map((i): Clay => bristle([0.02, -0.235, -0.05], [Math.cos(i * 1.3) * 0.3, -1, Math.sin(i * 1.3) * 0.3], 0.12, 0.017)),
    ], { cell: 0.0105, col: 0x3a2a20, uv: 3, ao: 0.5, reach: 0.02 }), 0xffffff, O));
    this.group.scale.setScalar(1.12);
  }

  update(dt: number, s: CreatureInput) {
    this.t += dt;
    const t = this.t;
    this.mv += ((s.moving ? 1 : 0) - this.mv) * Math.min(1, dt * 9);
    this.cr += ((s.windup ? 1 : 0) - this.cr) * Math.min(1, dt * 14);
    const mv = this.mv;
    const v = s.moving ? Math.max(2, s.v ?? 4) : 3;
    const run = Math.min(1, Math.max(0, (v - 2.4) / 2));
    if (mv > 0.02) this.walk += dt * (6 + v * 1.7) * Math.min(1, mv * 1.4);
    const w = this.walk;
    // Удар клыками: голова у самой земли → рывок и подсечка снизу вверх
    const a = s.atk;
    const toss = a < 0.5 ? Math.sin(Math.min(1, a / 0.16) * Math.PI * 0.5) * (1 - smooth01((a - 0.16) / 0.34)) : 0;
    const cr = this.cr * (1 - toss);
    // Перед ударом роет землю копытом
    const paw = cr * Math.sin(t * 15);
    for (const l of this.legs) {
      const ga = w + (l.front ? 0 : Math.PI * 0.9) + (l.side > 0 ? 0.5 : 0);
      const tr = w + (l.front === l.side > 0 ? 0 : Math.PI);
      const sh = Math.sin(ga) * run + Math.sin(tr) * (1 - run);
      const F = (Math.max(0, Math.cos(ga)) * run + Math.max(0, Math.cos(tr)) * (1 - run)) * (0.6 + run * 0.35) * mv;
      const amp = (0.42 + run * 0.2) * mv;
      const dig = l.front && l.side > 0 ? cr * (0.25 + paw * 0.45) : 0;
      if (l.front) {
        l.hip.rotation.x = -sh * amp - dig - toss * 0.5 + cr * 0.12;
        l.knee.rotation.x = -F * 0.5 - Math.abs(dig) * 0.3 - cr * 0.3;
        l.foot.rotation.x = F * 1.5 + Math.abs(dig) * 1.2 + toss * 0.4 + cr * 0.2;
      } else {
        l.hip.rotation.x = -sh * amp + toss * 0.45 - cr * 0.12;
        l.knee.rotation.x = F * 0.6 + toss * 0.2 + cr * 0.25;
        l.foot.rotation.x = -F * 0.85 - toss * 0.1 - cr * 0.13;
      }
    }
    const breath = Math.sin(t * 2.1) * (1 - mv);
    this.loin.rotation.x = -Math.sin(w + 0.5) * run * mv * 0.14 - toss * 0.08;
    this.loin.rotation.y = Math.sin(w) * 0.05 * (1 - run) * mv;
    this.body.position.y = (Math.abs(Math.sin(w)) * 0.035 + Math.max(0, Math.sin(w - 0.5)) * 0.05 * run) * mv - cr * 0.07 + toss * 0.07 + breath * 0.005;
    this.body.position.z = toss * 0.42 - cr * 0.12;
    this.body.rotation.x = cr * 0.1 - toss * 0.16 - Math.cos(w - 0.6) * 0.06 * run * mv;
    this.body.rotation.z = Math.sin(w) * 0.035 * mv * (1 - run * 0.5);
    // На бегу голова ниже — клыки вперёд; в покое нюхает землю и поводит рылом
    const sniff = smooth01(Math.sin(t * 0.45) * 2 - 0.7) * (1 - mv) * (1 - this.cr);
    this.head.rotation.x = 0.1 * mv + cr * 0.4 - toss * 0.85 + Math.sin(w * 2 + 0.6) * 0.05 * mv + sniff * (0.38 + Math.sin(t * 9) * 0.03) + breath * 0.02;
    this.head.rotation.y = (Math.sin(t * 0.8) * 0.2 + Math.sin(t * 0.33) * 0.12) * (1 - mv) * (1 - cr);
    this.head.rotation.z = toss * 0.3 + Math.sin(t * 0.6) * 0.04 * (1 - mv);
    this.jaw.rotation.x = 0.04 + Math.max(0, breath) * 0.03 + cr * (0.16 + Math.sin(t * 34) * 0.03) + toss * 0.35 + mv * (0.09 + Math.sin(w) * 0.04);
    this.tail.rotation.set(-0.1 - mv * 0.5 - cr * 0.6, 0, Math.sin(t * (4 + cr * 14 + mv * 5)) * 0.35);
  }

  /** Гибель: ноги ещё перебирают и обмякают, рыло тычется в землю. */
  die(_dt: number, d: number) {
    const lim = smooth01(d / 0.6);
    const kick = Math.sin(d * 15) * 0.3 * Math.max(0, 1 - Math.abs(d - 0.8) / 0.7);
    const to = (o: THREE.Object3D, x: number) => (o.rotation.x += (x - o.rotation.x) * 0.2);
    this.legs.forEach((l, i) => {
      to(l.hip, (l.front ? -0.45 : 0.35) + kick * (i % 2 ? 1 : -0.8));
      to(l.knee, l.front ? -0.35 : 0.35);
      to(l.foot, l.front ? 0.8 : -0.4);
    });
    this.body.position.set(0, -lim * 0.36, 0);
    this.body.rotation.set(0, 0, 0);
    this.loin.rotation.set(-0.1 * lim, 0.08 * lim, 0);
    this.head.rotation.set(-0.4 * Math.sin(Math.min(1, d / 0.3) * Math.PI) + lim * 0.2, lim * 0.2, lim * 0.2);
    this.jaw.rotation.x = 0.4 * Math.min(1, d / 0.1) - lim * 0.18;
    this.tail.rotation.set(-0.1, 0, 0.3 * lim);
  }
}
