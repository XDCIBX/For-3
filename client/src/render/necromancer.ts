import * as THREE from 'three';
import { G, glow, part } from './toon';
import { clothTex, leatherTex } from './textures';
import { cape, fine, finest, foldedSkirt, skirtBand } from './details';
import { headShape, limb } from './anatomy';
import { lathe, plate, tube, wrap } from './forge';
import { lockBundle, type LockSpec } from './garments';
import { sheet } from './bodywork';
import { Sway, ease, sample, solve2, span, ss, type Keys } from './rigik';
import type { Creature, CreatureInput } from './dragons';

/**
 * Некромант (босс 9-й волны): лич в рваной мантии парит над землёй. Посох с бараньим черепом держат настоящие руки —
 * кисть ищется обратной кинематикой, поэтому он не проходит сквозь тело. Подол, полы и цепи отстают от движения.
 */

const ROBE = 0x2c3038;
const ROBE_HI = 0x46505c;
const LINING = 0x1f5a48;
const BONE = 0xd9ceb0;
const BONE_DK = 0xa89a78;
const IRON = 0x555c66;
const GOLD = 0xa8822a;
const SOUL = 0x4affb0;

/** Поза: положение посоха и левой кисти в осях корпуса, наклоны. */
interface Pose extends Record<string, number> {
  /** Правая кисть. */
  hx: number; hy: number; hz: number;
  /** Куда смотрит верх посоха: наклон вперёд и вбок (рад от вертикали). */
  sx: number; sz: number;
  /** Левая кисть. */
  lx: number; ly: number; lz: number;
  lean: number; yaw: number; roll: number;
  head: number; hy2: number;
  /** Высота парения. */
  y: number;
}
const BASE: Pose = { hx: 0.62, hy: 0.72, hz: 0.42, sx: 0.1, sz: -0.1, lx: -0.52, ly: 0.62, lz: 0.42, lean: 0.08, yaw: 0, roll: 0, head: 0, hy2: 0, y: 0 };

/** Обычный удар: замах посохом и выброс сгустка. */
const CASTS: { wind: Partial<Pose>; hit: Partial<Pose> }[] = [
  { wind: { hx: 0.75, hy: 1.25, hz: -0.12, sx: -0.55, sz: -0.2, lx: -0.3, ly: 0.95, lz: 0.75, lean: -0.12, yaw: 0.5, head: -0.05, y: 0.12 }, hit: { hx: 0.3, hy: 0.95, hz: 0.95, sx: 1.15, sz: 0.05, lx: -0.75, ly: 0.7, lz: -0.05, lean: 0.34, yaw: -0.4, y: -0.05 } },
  { wind: { hx: 0.7, hy: 0.75, hz: 0.15, sx: 0.0, sz: -0.3, lx: -0.45, ly: 1.5, lz: 0.0, lean: -0.15, yaw: -0.45, head: -0.1, y: 0.12 }, hit: { hx: 0.75, hy: 0.7, hz: 0.1, sx: 0.0, sz: -0.3, lx: -0.12, ly: 0.95, lz: 1.08, lean: 0.3, yaw: 0.45, y: -0.04 } },
];

/** Умения по ключевым кадрам: [секунда, поза]. */
const ACTS: Record<string, Keys<Pose>> = {
  // Подъём павших: поднимается в воздух, посох и раскрытая ладонь — к небу
  raise: [
    [0, {}],
    [0.3, { hx: 0.45, hy: 0.45, hz: 0.6, sx: 0.35, lx: -0.4, ly: 0.4, lz: 0.62, lean: 0.42, head: 0.35, y: -0.12 }],
    [0.9, { hx: 0.78, hy: 1.55, hz: 0.18, sx: -0.12, sz: -0.12, lx: -0.8, ly: 1.5, lz: 0.2, lean: -0.24, head: -0.45, y: 0.85 }],
    [2.45, { hx: 0.82, hy: 1.62, hz: 0.12, sx: -0.18, sz: -0.12, lx: -0.86, ly: 1.58, lz: 0.12, lean: -0.3, head: -0.5, y: 1.0 }],
    [2.6, { hx: 0.45, hy: 0.6, hz: 0.75, sx: 0.55, lx: -0.5, ly: 0.55, lz: 0.75, lean: 0.4, head: 0.1, y: -0.08 }],
    [3.0, {}],
  ],
  // Черепа: круговой взмах рукой — черепа слетают с ладони
  skulls: [
    [0, {}],
    [0.38, { hx: 0.72, hy: 0.62, hz: 0.1, sx: -0.1, lx: -0.62, ly: 1.42, lz: -0.32, lean: -0.2, yaw: -0.62, head: -0.05, y: 0.22 }],
    [0.64, { hx: 0.75, hy: 0.6, hz: 0.0, sx: -0.15, lx: -0.7, ly: 1.5, lz: -0.38, lean: -0.24, yaw: -0.75, y: 0.26 }],
    [0.78, { hx: 0.7, hy: 0.72, hz: -0.2, sx: -0.1, lx: 0.12, ly: 0.95, lz: 1.05, lean: 0.36, yaw: 0.6, y: 0 }],
    [1.2, {}],
  ],
  // Костяные шипы: посох обеими руками вверх — и пятой в землю
  bones: [
    [0, {}],
    [0.38, { hx: 0.2, hy: 1.5, hz: 0.45, sx: -0.05, sz: 0, lx: -0.08, ly: 1.05, lz: 0.48, lean: -0.16, head: -0.2, y: 0.42 }],
    [0.52, { hx: 0.2, hy: 1.56, hz: 0.42, sx: -0.08, sz: 0, lx: -0.08, ly: 1.1, lz: 0.46, lean: -0.2, head: -0.2, y: 0.48 }],
    [0.62, { hx: 0.2, hy: 0.78, hz: 0.62, sx: 0.02, sz: 0, lx: -0.08, ly: 0.36, lz: 0.62, lean: 0.36, head: 0.1, y: -0.24 }],
    [0.85, { hx: 0.2, hy: 0.78, hz: 0.62, sx: 0.02, sz: 0, lx: -0.08, ly: 0.36, lz: 0.62, lean: 0.34, head: 0.05, y: -0.2 }],
    [1.1, {}],
  ],
  // Туманный шаг: закутывается в мантию
  blink: [
    [0, {}],
    [0.28, { hx: 0.12, hy: 0.9, hz: 0.5, sx: 0, sz: 0.1, lx: 0.1, ly: 0.85, lz: 0.42, lean: 0.3, head: 0.5, y: -0.05 }],
    [0.42, { hx: 0.12, hy: 0.9, hz: 0.5, sx: 0, sz: 0.1, lx: 0.1, ly: 0.85, lz: 0.42, lean: 0.3, head: 0.5, y: 0 }],
    [0.75, {}],
  ],
};

export class NecroModel implements Creature {
  readonly group = new THREE.Group();
  /** Навершие посоха — отсюда сгустки. */
  readonly mouth = new THREE.Object3D();
  readonly dieRoll = 0;
  readonly dieLand = 1.0;
  lift = 0;
  private body = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private elL = new THREE.Group();
  private elR = new THREE.Group();
  private hdL = new THREE.Group();
  private hdR = new THREE.Group();
  private staff = new THREE.Group();
  private skirt: THREE.Group[] = [];
  private hem: Sway;
  private cloak: Sway;
  private chains: Sway[] = [];
  private orbit: THREE.Group[] = [];
  private flame: THREE.Mesh[] = [];
  private orb: THREE.MeshStandardMaterial;
  private eye: THREE.MeshBasicMaterial;
  private rune: THREE.Mesh;
  private t = Math.random() * 10;
  private cur: Pose = { ...BASE };
  private tmp: Pose = { ...BASE };
  private heat = 0;
  private px = NaN;
  private pz = 0;
  private vf = 0;
  private vs = 0;
  private root: THREE.Object3D | null = null;
  private v = new THREE.Vector3();
  private pole = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private readonly UP = 0.62;
  private readonly FORE = 0.6;

  constructor() {
    const cloth = fine() ? clothTex() : undefined;
    const leather = fine() ? leatherTex() : undefined;
    const rich = fine();
    this.orb = new THREE.MeshStandardMaterial({ color: 0x0c3a28, emissive: SOUL, emissiveIntensity: 1.3, roughness: 0.2 });
    this.eye = new THREE.MeshBasicMaterial({ color: 0x9dffd8 });
    for (const o of [this.body, this.torso, this.head, this.jaw, this.armL, this.armR, this.elL, this.elR, this.hdL, this.hdR, this.staff]) o.userData.anim = true;
    this.group.add(this.body);
    this.body.position.y = 1.5;
    const B = this.body;

    // Подол: ног нет — мантия сходит в рваные ленты, которые отстают от движения
    const hemB: THREE.Group[] = [];
    let par: THREE.Object3D = B;
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.userData.anim = true;
      g.position.y = i ? -0.42 : 0.02;
      par.add(g);
      par = g;
      hemB.push(g);
    }
    this.skirt = hemB;
    this.hem = new Sway(hemB, [0, 0, 0], 46, 8);
    const sk = part(foldedSkirt(0.4, 0.66, 1.0, 11, 0.07), ROBE, { pos: [0, -0.45, 0], map: cloth, outline: false });
    sk.userData.chain = hemB;
    B.add(sk);
    const under = part(foldedSkirt(0.34, 0.5, 1.15, 9, 0.06), LINING, { pos: [0, -0.52, 0], map: cloth, outline: false });
    under.userData.chain = hemB;
    B.add(under);
    if (rich) {
      const kb = part(skirtBand(0.4, 0.66, 1.0, 11, 0.07, 0.9, 0.98, 0, Math.PI * 2, 0.012), GOLD, { pos: [0, -0.45, 0], outline: false });
      kb.userData.chain = hemB;
      B.add(kb);
    }
    // Рваные ленты подола
    const rag: LockSpec[] = [];
    const rag2: LockSpec[] = [];
    const rn = rich ? 22 : 12;
    for (let i = 0; i < rn; i++) {
      const a = (i / rn) * Math.PI * 2;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const len = 0.34 + ((i * 5) % 7) * 0.06;
      const r0 = 0.6 - (i % 2) * 0.05;
      (i % 3 ? rag : rag2).push({ pts: [[s * r0, -0.86, c * r0], [s * (r0 + 0.05), -0.95 - len * 0.4, c * (r0 + 0.05)], [s * (r0 - 0.04), -0.95 - len, c * (r0 - 0.04) - 0.08]], facing: [s, 0, c], w: 0.13, thick: 0.25 });
    }
    for (const [r, col, k] of [[rag, ROBE, 'a'], [rag2, LINING, 'b']] as const) {
      const m = part(lockBundle(`necRag${k}${rn}`, r), col, { map: cloth, outline: false });
      m.userData.chain = hemB;
      B.add(m);
    }

    // Корпус: рёбра видны в распахнутой мантии, широкий пояс с черепом
    B.add(this.torso);
    const T = this.torso;
    T.add(part(lathe('necTorso', [[0.4, -0.02], [0.35, 0.16], [0.42, 0.5], [0.5, 0.82], [0.42, 1.02], [0.2, 1.14], [0.12, 1.16]], 20), ROBE, { scale: [1, 1, 0.74], map: cloth, outline: false }));
    // Грудина и рёбра поверх тёмного провала
    T.add(part(G.sphere(0.26, 14, 12), 0x0e1412, { pos: [0, 0.62, 0.2], scale: [0.95, 1.45, 0.6], outline: false }));
    for (let i = 0; i < 5; i++) {
      const y = 0.88 - i * 0.12;
      const w = 0.23 - Math.abs(i - 1.5) * 0.018;
      for (const s of [-1, 1]) T.add(part(tube(`necRib${i}${s}`, [[0.02 * s, y - 0.03, 0.4], [w * 0.7 * s, y - 0.02, 0.38], [w * 1.15 * s, y + 0.05, 0.27]], 0.026, 0.02, 6, 8), BONE, { rough: 0.55, outline: false }));
    }
    T.add(part(plate('necStern', [[-0.035, 0.3], [0.035, 0.3], [0.025, -0.24], [0, -0.3], [-0.025, -0.24]], 0.04, 0.01), BONE, { pos: [0, 0.63, 0.41], rough: 0.55, outline: false }));
    // Душа, запертая в груди
    const heart = new THREE.Mesh(G.sphere(0.085, 12, 10), this.orb);
    heart.position.set(0, 0.62, 0.33);
    T.add(heart);
    // Отвороты мантии с золотой каймой
    for (const s of [-1, 1]) {
      const f = (u: number, v: number): [number, number, number] => {
        const y = 1.02 - v * 1.0;
        const x0 = 0.09 + Math.sin(v * Math.PI) * 0.17 + v * 0.03;
        const x = x0 + u * 0.17;
        return [s * x, y, 0.36 + 0.045 * Math.sin(u * Math.PI) - x * x * 0.55 + (v < 0.2 ? -0.1 * (1 - v * 5) : 0) + 0.02];
      };
      T.add(part(sheet(`necLapel${s}`, 5, 10, (u, v) => f(s > 0 ? u : 1 - u, v), [1, 3]), ROBE_HI, { map: cloth, outline: false }));
      const e: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) e.push(f(0, i / 8));
      T.add(part(tube(`necTrim${s}`, e, 0.018, 0.018, 5, 18), GOLD, { outline: false }));
    }
    // Пояс, череп-пряжка, свисающие амулеты
    T.add(part(lathe('necBelt', [[0.38, -0.02], [0.4, 0.02], [0.395, 0.15], [0.37, 0.19]], 22), 0x3a2a22, { scale: [1, 1, 0.8], map: leather, outline: false }));
    const bk = new THREE.Group();
    bk.position.set(0, 0.08, 0.34);
    bk.add(part(headShape('skull'), BONE, { scale: 0.26, rough: 0.5, outline: false }));
    for (const s of [-1, 1]) bk.add(part(G.sphere(0.025, 8, 6), 0x0c100e, { pos: [0.036 * s, 0.005, 0.085], outline: false }));
    bk.add(part(G.torus(0.13, 0.018, Math.PI * 2, 6, 20), GOLD, { pos: [0, 0, 0.0], outline: false }));
    T.add(bk);
    for (const [x, len] of [[-0.24, 0.5], [0.26, 0.42]] as const) {
      const bs: THREE.Group[] = [];
      let p: THREE.Object3D = T;
      for (let i = 0; i < 2; i++) {
        const g = new THREE.Group();
        g.userData.anim = true;
        g.position.set(i ? 0 : x, i ? -len / 2 : 0.02, i ? 0 : 0.3);
        p.add(g);
        p = g;
        bs.push(g);
        for (let q = 0; q < 4; q++) g.add(part(G.torus(0.026, 0.008, Math.PI * 2, 5, 10), IRON, { pos: [0, -0.03 - q * (len / 9), 0], rot: [0, q % 2 ? Math.PI / 2 : 0, 0], scale: [1, 1.4, 1], outline: false }));
      }
      // На конце — склянка души или костяшка
      if (x < 0) {
        const vial = new THREE.Mesh(G.sphere(0.055, 10, 8), this.orb);
        vial.position.y = -len / 2 - 0.02;
        bs[1].add(vial);
        bs[1].add(part(G.cyl(0.024, 0.03, 0.05, 8), GOLD, { pos: [0, -len / 2 + 0.045, 0], outline: false }));
      } else for (let k = 0; k < 3; k++) bs[1].add(part(G.capsule(0.012, 0.1), BONE, { pos: [(k - 1) * 0.03, -len / 2 - 0.03, 0], rot: [0, 0, (k - 1) * 0.25], outline: false }));
      this.chains.push(new Sway(bs, [0, 0], 50, 5));
    }

    // Наплечники из черепов и позвонков, воротник из костяных пластин
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(0.5 * s, 0.98, 0);
      g.rotation.z = -0.32 * s;
      T.add(g);
      g.add(part(lathe('necPaul', [[0.31, -0.12], [0.3, 0], [0.24, 0.13], [0.12, 0.21], [0, 0.23]], 18), IRON, { scale: [1.05, 1, 1.05], rough: 0.45, metal: 0.75, outline: false }));
      g.add(part(G.torus(0.31, 0.024, Math.PI * 2, 6, 24), GOLD, { pos: [0, -0.11, 0], rot: [Math.PI / 2, 0, 0], scale: [1.05, 1.05, 1], outline: false }));
      const sk1 = new THREE.Group();
      sk1.position.set(0.1 * s, 0.1, 0.2);
      sk1.rotation.set(-0.15, 0.45 * s, 0);
      sk1.add(part(headShape('skull'), BONE, { scale: 0.42, rough: 0.5, outline: false }));
      for (const k of [-1, 1]) {
        sk1.add(part(G.sphere(0.042, 8, 6), 0x0a0f0d, { pos: [0.058 * k, 0.01, 0.135], outline: false }));
        const e = new THREE.Mesh(G.sphere(0.014, 6, 5), this.eye);
        e.position.set(0.058 * k, 0.01, 0.17);
        sk1.add(e);
      }
      sk1.add(part(G.box(0.11, 0.05, 0.05), BONE, { pos: [0, -0.15, 0.1], outline: false }));
      if (rich) for (let k = 0; k < 4; k++) sk1.add(part(G.box(0.02, 0.035, 0.015), 0xefe6cc, { pos: [(k - 1.5) * 0.026, -0.125, 0.13], outline: false }));
      g.add(sk1);
      // Костяные шипы наплечника
      for (let i = 0; i < 4; i++) {
        const a = -0.9 + i * 0.6;
        g.add(part(tube(`necSpk${i}${s}`, [[0, 0, 0], [0.1 * s, 0.14, 0], [0.12 * s, 0.34 - Math.abs(i - 1.5) * 0.05, -0.02]], 0.045, 0.005, 6, 9), BONE, { pos: [0.17 * s * Math.cos(a), 0.09, -0.22 * Math.sin(a) - 0.05], rot: [-Math.sin(a) * 0.5, 0, -0.35 * s], rough: 0.5, outline: false }));
      }
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + ((i - 4) / 4) * 1.75;
      const h = 0.46 - Math.abs(i - 4) * 0.045;
      T.add(part(tube(`necCol${i}`, [[Math.sin(a) * 0.24, 1.02, Math.cos(a) * 0.2], [Math.sin(a) * 0.36, 1.02 + h * 0.55, Math.cos(a) * 0.32], [Math.sin(a) * 0.37, 1.02 + h, Math.cos(a) * 0.3]], 0.045, 0.012, 6, 10, 0.6), i % 2 ? BONE : BONE_DK, { rough: 0.55, outline: false }));
    }

    // Голова: череп с короной рогов под капюшоном
    this.head.position.set(0, 1.26, 0.06);
    T.add(this.head);
    const H = this.head;
    H.add(part(headShape('skull'), BONE, { pos: [0, 0.12, 0], scale: 0.66, rough: 0.5, outline: false }));
    for (const s of [-1, 1]) {
      H.add(part(G.sphere(0.072, 12, 10), 0x07110d, { pos: [0.095 * s, 0.14, 0.2], scale: [1, 0.95, 0.6], outline: false }));
      const e = new THREE.Mesh(G.sphere(0.031, 10, 8), this.eye);
      e.position.set(0.095 * s, 0.14, 0.236);
      H.add(e);
      H.add(part(tube(`necBrow${s}`, [[0.02 * s, 0.185, 0.27], [0.1 * s, 0.215, 0.255], [0.19 * s, 0.21, 0.19]], 0.026, 0.014, 6, 8), BONE_DK, { rough: 0.55, outline: false }));
      H.add(part(G.sphere(0.055, 10, 8), BONE, { pos: [0.15 * s, 0.06, 0.18], scale: [1, 0.65, 0.8], rough: 0.5, outline: false }));
    }
    H.add(part(G.cone(0.034, 0.07, 3), 0x07110d, { pos: [0, 0.065, 0.262], rot: [0.15, 0, Math.PI], scale: [1, 1, 0.5], outline: false }));
    for (let k = 0; k < 6; k++) H.add(part(G.box(0.026, 0.042, 0.02), 0xe9dfc2, { pos: [(k - 2.5) * 0.029, -0.022, 0.236 - Math.abs(k - 2.5) * 0.009], outline: false }));
    this.jaw.position.set(0, 0.0, 0.03);
    H.add(this.jaw);
    this.jaw.add(part(lathe('necJaw', [[0.15, -0.02], [0.155, 0.02], [0.13, 0.06]], 12, -1.35, 2.7), BONE, { pos: [0, -0.1, 0.05], scale: [1, 1, 1.12], rough: 0.5, outline: false }));
    this.jaw.add(part(G.box(0.17, 0.06, 0.06), BONE, { pos: [0, -0.1, 0.19], outline: false }));
    for (let k = 0; k < 6; k++) this.jaw.add(part(G.box(0.024, 0.036, 0.018), 0xe9dfc2, { pos: [(k - 2.5) * 0.027, -0.062, 0.215 - Math.abs(k - 2.5) * 0.009], outline: false }));
    // Капюшон: глубокая складка вокруг лица, остриё назад
    const hood = (u: number, v: number): [number, number, number] => {
      const a = (u - 0.5) * 2 * 2.55 + Math.PI;
      const y = 0.52 - v * 0.78;
      const r = 0.3 + 0.045 * Math.sin(v * 4) + v * 0.06 - Math.max(0, 0.32 - v) * 0.72;
      const back = Math.max(0, -Math.cos(a)) * Math.max(0, 0.5 - v) * 0.34;
      return [Math.sin(a) * r, y + back * 0.35, Math.cos(a) * r * 1.1 - 0.02 - back];
    };
    H.add(part(sheet('necHood', rich ? 26 : 14, rich ? 14 : 8, (u, v) => hood(u, v), [3, 2]), ROBE, { map: cloth, outline: false }));
    H.add(part(sheet('necHoodIn', rich ? 26 : 14, rich ? 14 : 8, (u, v) => { const p = hood(1 - u, v); return [p[0] * 0.95, p[1] - 0.012, p[2] * 0.95 - 0.005]; }, [3, 2]), LINING, { map: cloth, outline: false }));
    for (const u of [0, 1]) {
      const e: [number, number, number][] = [];
      for (let i = 0; i <= 10; i++) e.push(hood(u, i / 10));
      H.add(part(tube(`necHoodRim${u}`, e, 0.022, 0.022, 6, 18), GOLD, { outline: false }));
    }
    // Рога-корона: обруч и витые бараньи рога
    H.add(part(G.torus(0.285, 0.026, Math.PI * 2, 6, 28), GOLD, { pos: [0, 0.32, -0.02], rot: [Math.PI / 2 - 0.16, 0, 0], scale: [1, 1.08, 1.3], outline: false }));
    const gem = new THREE.Mesh(G.ico(0.045, 0), this.orb);
    gem.position.set(0, 0.35, 0.3);
    gem.scale.set(0.8, 1.3, 0.6);
    H.add(gem);
    for (const s of [-1, 1]) {
      H.add(part(tube(`necHorn${s}`, [[0.2 * s, 0.34, 0.04], [0.42 * s, 0.54, -0.04], [0.62 * s, 0.5, -0.1], [0.68 * s, 0.26, 0.02], [0.58 * s, 0.12, 0.18], [0.5 * s, 0.17, 0.3]], 0.085, 0.012, 9, 26), 0x4a4038, { rough: 0.5, outline: false }));
      if (rich)
        for (let i = 0; i < 7; i++) {
          const c = new THREE.CatmullRomCurve3([[0.2 * s, 0.34, 0.04], [0.42 * s, 0.54, -0.04], [0.62 * s, 0.5, -0.1], [0.68 * s, 0.26, 0.02], [0.58 * s, 0.12, 0.18], [0.5 * s, 0.17, 0.3]].map((p) => new THREE.Vector3(...(p as [number, number, number]))));
          const u = 0.06 + i * 0.12;
          const p = c.getPointAt(u);
          const tg = c.getTangentAt(u);
          const m = part(G.torus(0.085 - 0.073 * u, 0.013, Math.PI * 2, 5, 14), 0x6a5a4a, { rough: 0.5, outline: false });
          m.position.copy(p);
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tg);
          H.add(m);
        }
      // Малые отростки короны
      for (let i = 0; i < 2; i++) H.add(part(tube(`necTine${s}${i}`, [[0, 0, 0], [0.02 * s, 0.13, -0.02], [-0.01 * s, 0.25 - i * 0.05, 0.02]], 0.028, 0.004, 5, 7), BONE_DK, { pos: [(0.08 + i * 0.1) * s, 0.34, 0.24 - i * 0.07], rot: [0.2, 0, -0.2 * s], rough: 0.5, outline: false }));
    }

    // Руки: широкие рукава-колокола, костяные кисти
    for (const [arm, el, hd, s] of [[this.armL, this.elL, this.hdL, -1], [this.armR, this.elR, this.hdR, 1]] as const) {
      arm.position.set(0.5 * s, 0.92, 0);
      el.position.y = -this.UP;
      hd.position.y = -this.FORE;
      T.add(arm);
      arm.add(el);
      el.add(hd);
      arm.add(part(limb(0.17, 0.15, this.UP, 0.06, 14), ROBE, { map: cloth, outline: false }));
      el.add(part(lathe('necSleeve', [[0.15, 0.05], [0.155, -0.08], [0.18, -0.24], [0.25, -0.42], [0.27, -0.46]], 20), ROBE, { map: cloth, outline: false }));
      el.add(part(lathe('necSleeveIn', [[0.262, -0.46], [0.2, -0.36], [0.1, -0.3], [0.04, -0.28]].map(([r, y]) => [r, y] as [number, number]).reverse(), 20), LINING, { rot: [0, 0, 0], map: cloth, outline: false }));
      el.add(part(G.torus(0.268, 0.018, Math.PI * 2, 5, 26), GOLD, { pos: [0, -0.46, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
      // Рваные концы рукава свисают за рукой
      const rg: LockSpec[] = [];
      for (let i = 0; i < 8; i++) {
        const a = Math.PI + ((i - 3.5) / 3.5) * 1.5;
        rg.push({ pts: [[Math.sin(a) * 0.25, -0.44, Math.cos(a) * 0.25], [Math.sin(a) * 0.29, -0.53, Math.cos(a) * 0.29], [Math.sin(a) * 0.3, -0.62 - (i % 3) * 0.05, Math.cos(a) * 0.3]], facing: [Math.sin(a), 0, Math.cos(a)], w: 0.075, thick: 0.25 });
      }
      el.add(part(lockBundle('necSlRag', rg), ROBE, { map: cloth, outline: false }));
      for (const x of [-0.028, 0.028]) el.add(part(limb(0.03, 0.026, 0.34, 0.05, 8), BONE, { pos: [x, -0.24, 0], rough: 0.5, outline: false }));
      // Кисть: ладонь, пальцы (у правой — обхватывают древко)
      hd.add(part(G.sphere(0.07, 10, 8), BONE, { pos: [0, -0.05, 0], scale: [1, 1.05, 0.55], rough: 0.5, outline: false }));
      for (let k = 0; k < 4; k++) {
        const x = (k - 1.5) * 0.036;
        const grip = s > 0;
        const pts: [number, number, number][] = grip ? [[x, -0.09, 0.02], [x, -0.13, 0.08], [x, -0.08, 0.13], [x, -0.03, 0.1]] : [[x, -0.1, 0], [x * 1.4, -0.2, 0.02], [x * 1.7, -0.28 + Math.abs(k - 1.5) * 0.015, 0.075], [x * 1.7, -0.32 + Math.abs(k - 1.5) * 0.02, 0.13]];
        hd.add(part(tube(`necFing${k}${s}`, pts, 0.018, 0.007, 5, 10), BONE, { rough: 0.5, outline: false }));
        hd.add(part(G.sphere(0.021, 6, 5), BONE, { pos: pts[1], outline: false }));
      }
      hd.add(part(tube(`necThumb${s}`, [[-0.05 * s, -0.04, 0.01], [-0.09 * s, -0.1, 0.05], [-0.06 * s, -0.13, 0.1]], 0.019, 0.008, 5, 8), BONE, { rough: 0.5, outline: false }));
      if (rich) el.add(part(G.torus(0.05, 0.013, Math.PI * 2, 5, 14), GOLD, { pos: [0, -this.FORE + 0.05, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
    }

    // Посох: чёрное витое древко, бараний череп, в рогах — пламя душ
    const S = this.staff;
    T.add(S);
    S.add(part(tube('necStaff', [[0, -1.25, 0], [0.035, -0.7, 0.02], [-0.03, -0.1, -0.02], [0.03, 0.5, 0.015], [0, 1.05, 0]], 0.036, 0.046, 8, 28), 0x2a211c, { rough: 0.6, outline: false }));
    S.add(part(wrap(0.052, -0.2, 0.22, 7, 0.013), 0x5a3a2a, { outline: false }));
    S.add(part(G.cone(0.05, 0.2, 7), IRON, { pos: [0, -1.33, 0], rot: [Math.PI, 0, 0], outline: false }));
    for (const y of [0.34, 0.82]) S.add(part(G.torus(0.056, 0.016, Math.PI * 2, 5, 14), GOLD, { pos: [0.01, y, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
    const rs = new THREE.Group();
    rs.position.set(0, 1.12, 0.02);
    S.add(rs);
    rs.add(part(G.sphere(0.15, 14, 12), BONE, { pos: [0, 0.06, -0.02], scale: [0.95, 0.9, 1], rough: 0.5, outline: false }));
    rs.add(part(lathe('necRam', [[0.03, -0.32], [0.055, -0.3], [0.075, -0.15], [0.115, 0]], 12), BONE, { pos: [0, 0.03, 0.07], rot: [-0.5, 0, 0], scale: [1, 1, 0.85], rough: 0.5, outline: false }));
    for (const s of [-1, 1]) {
      rs.add(part(G.sphere(0.042, 8, 6), 0x07110d, { pos: [0.075 * s, 0.05, 0.1], outline: false }));
      const e = new THREE.Mesh(G.sphere(0.02, 8, 6), this.eye);
      e.position.set(0.082 * s, 0.05, 0.128);
      rs.add(e);
      rs.add(part(tube(`necSHorn${s}`, [[0.08 * s, 0.13, -0.02], [0.24 * s, 0.3, -0.08], [0.4 * s, 0.2, -0.02], [0.38 * s, 0.0, 0.1], [0.26 * s, -0.04, 0.17]], 0.058, 0.008, 8, 20), 0x5a4c40, { rough: 0.5, outline: false }));
      S.add(part(tube(`necPrng${s}`, [[0.02 * s, 1.18, -0.03], [0.16 * s, 1.42, -0.04], [0.06 * s, 1.72, 0]], 0.034, 0.006, 6, 12), 0x2a211c, { rough: 0.6, outline: false }));
    }
    const core = new THREE.Mesh(G.sphere(0.105, 14, 12), this.orb);
    core.position.set(0, 1.46, 0);
    S.add(core);
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(G.cone(0.13 - i * 0.03, 0.42 - i * 0.05, 9), glow([0x1fae78, 0x5affc0, 0xd8fff0][i], [0.4, 0.5, 0.7][i]));
      f.position.set(0, 1.56 + i * 0.01, 0);
      S.add(f);
      this.flame.push(f);
    }
    this.mouth.position.set(0, 1.5, 0);
    S.add(this.mouth);

    // Плащ-лохмотья за спиной
    const cb: THREE.Group[] = [];
    par = T;
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      g.userData.anim = true;
      g.position.set(0, i ? -0.46 : 1.0, i ? 0 : -0.3);
      par.add(g);
      par = g;
      cb.push(g);
    }
    this.cloak = new Sway(cb, [0.1, 0.05, 0.05, 0.05], 44, 7.5);
    const ck = part(cape(1.05, 1.75, { wrap: 0.1, folds: 5, amp: 0.05, flare: 0.35, lift: 0.1 }), ROBE_HI, { pos: [0, 1.0, -0.3], map: cloth, outline: false });
    ck.userData.chain = cb;
    T.add(ck);
    const cr: LockSpec[] = [];
    for (let i = 0; i < 11; i++) {
      const x = (i / 10 - 0.5) * 1.36;
      cr.push({ pts: [[x, -0.7, -0.52 + x * x * 0.2], [x * 1.03, -0.9, -0.55 + x * x * 0.2], [x * 1.04, -1.05 - ((i * 3) % 5) * 0.07, -0.5]], facing: [0, 0, -1], w: 0.12, thick: 0.25 });
    }
    const crm = part(lockBundle('necCkRag', cr), ROBE_HI, { map: cloth, outline: false });
    crm.userData.chain = cb;
    T.add(crm);
    // Знак на плаще
    if (rich) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.2, 28), new THREE.MeshStandardMaterial({ color: 0x0c3a28, emissive: SOUL, emissiveIntensity: 0.7, side: THREE.DoubleSide }));
      ring.position.set(0, -0.18, -0.24);
      ring.rotation.y = Math.PI;
      cb[1].add(ring);
    }

    // Души вокруг: черепа-огоньки на орбите
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.userData.anim = true;
      g.add(part(headShape('skull'), 0xbfe8d4, { scale: 0.24, rough: 0.4, emissive: 0x1f8a60, emissiveIntensity: 0.5, outline: false }));
      for (const k of [-1, 1]) {
        const e = new THREE.Mesh(G.sphere(0.017, 6, 5), this.eye);
        e.position.set(0.034 * k, 0.005, 0.082);
        g.add(e);
      }
      const tail = new THREE.Mesh(G.cone(0.085, 0.42, 8), glow(0x2fd090, 0.35));
      tail.rotation.x = -Math.PI / 2;
      tail.position.z = -0.22;
      g.add(tail);
      this.group.add(g);
      this.orbit.push(g);
    }
    // Круг рун под ногами во время ритуала
    this.rune = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 40), glow(SOUL, 0.7));
    this.rune.rotation.x = -Math.PI / 2;
    this.rune.position.y = 0.06;
    this.rune.visible = false;
    this.group.add(this.rune);
    if (finest()) for (let i = 0; i < 3; i++) {
      const b = part(G.box(0.05, 0.12, 0.012), 0xcabf9a, { pos: [-0.16 + i * 0.16, 0.0, 0.33], rot: [0.05, 0, (i - 1) * 0.1], map: cloth, outline: false });
      T.add(b);
    }
    this.apply();
  }

  reset() {
    this.root = null;
    this.px = NaN;
    this.vf = this.vs = this.heat = 0;
    this.cur = { ...BASE };
    this.group.scale.setScalar(1);
    this.staff.position.set(0, 0, 0);
    this.rune.visible = false;
    for (const o of this.orbit) o.scale.setScalar(1);
    for (const g of this.skirt) g.scale.setScalar(1);
    this.head.position.set(0, 1.26, 0.06);
  }

  private frame(): THREE.Object3D {
    if (this.root?.parent) return this.root;
    let r: THREE.Object3D = this.group;
    while (r.parent && !(r.parent as THREE.Scene).isScene) r = r.parent;
    return (this.root = r);
  }

  /** Разложить текущую позу по костям: посох — в правую кисть, руки — обратной кинематикой. */
  private apply() {
    const c = this.cur;
    this.torso.rotation.set(c.lean, c.yaw, c.roll);
    this.head.rotation.set(c.head - c.lean * 0.6, c.hy2 - c.yaw * 0.6, -c.roll * 0.6);
    this.v.set(c.hx, c.hy, c.hz);
    this.pole.set(1, -0.5, -0.9);
    solve2(this.armR, this.elR, this.UP, this.FORE, this.v, this.pole);
    this.staff.position.set(c.hx, c.hy, c.hz);
    this.e.set(c.sx, 0, c.sz);
    this.q.setFromEuler(this.e);
    this.staff.quaternion.copy(this.q);
    this.v.set(c.lx, c.ly, c.lz);
    this.pole.set(-1, -0.5, -0.9);
    solve2(this.armL, this.elL, this.UP, this.FORE, this.v, this.pole);
  }

  update(dt: number, s: CreatureInput) {
    if (s.frozen) dt = 0;
    const r = this.frame();
    this.t += dt;
    const t = this.t;
    if (dt > 0) {
      const [dx, dz] = Number.isNaN(this.px) || Math.hypot(r.position.x - this.px, r.position.z - this.pz) > 3 ? [0, 0] : [r.position.x - this.px, r.position.z - this.pz];
      this.px = r.position.x;
      this.pz = r.position.z;
      const [sn, cs] = [Math.sin(r.rotation.y), Math.cos(r.rotation.y)];
      this.vf = ease(this.vf, (dx * sn + dz * cs) / dt, 6, dt);
      this.vs = ease(this.vs, (dx * cs - dz * sn) / dt, 6, dt);
    }
    const act = s.act ?? '';
    const at = s.actT ?? 99;
    const T = this.tmp;
    let rate = 9;
    let heat = 0;
    if (ACTS[act] && at < 4) {
      sample(ACTS[act], BASE, at, T);
      rate = 26;
      if (act === 'raise') heat = ss(at / 0.8) * (at < 2.65 ? 1 : 0.3);
      else if (act === 'blink') heat = 0.4;
      else heat = at < 0.75 ? 0.8 : 0.2;
      if (act === 'raise' && at > 0.9 && at < 2.5) {
        T.hy += Math.sin(t * 21) * 0.02;
        T.ly += Math.cos(t * 23) * 0.025;
        T.roll += Math.sin(t * 3) * 0.05;
      }
    } else {
      Object.assign(T, BASE);
      T.hy += Math.sin(t * 1.7) * 0.03;
      T.ly += Math.sin(t * 1.7 + 0.7) * 0.05;
      T.lx += Math.sin(t * 0.9) * 0.03;
      T.hy2 = Math.sin(t * 0.53) * 0.22;
      T.head = Math.sin(t * 0.8) * 0.05;
      const n = (s.n ?? 0) % CASTS.length;
      if (s.stun) {
        Object.assign(T, { hx: 0.55, hy: 0.35, hz: 0.45, sx: 0.45, sz: -0.35, lx: -0.15, ly: 1.05, lz: 0.35, lean: 0.35, roll: Math.sin(t * 3) * 0.14, head: 0.45, hy2: Math.sin(t * 2.2) * 0.35, y: -0.18 });
        rate = 8;
      } else if (s.windup) {
        Object.assign(T, CASTS[n].wind);
        heat = 0.9;
        rate = 12;
      } else if (s.atk < 0.4) {
        // Номер удара уже сдвинулся — берём тот, которым замахивались
        Object.assign(T, CASTS[(n + CASTS.length - 1) % CASTS.length].hit);
        heat = 0.5;
        rate = s.atk < 0.14 ? 38 : 10;
      }
    }
    const c = this.cur;
    if (dt > 0) for (const k in BASE) c[k] = ease(c[k], T[k], rate, dt);
    // Полёт: наклон по ходу, тело чуть отстаёт
    const lean = THREE.MathUtils.clamp(this.vf * 0.055, -0.2, 0.28);
    this.body.position.y = 1.5 + c.y + Math.sin(t * 1.7) * 0.07;
    this.body.rotation.set(lean, 0, THREE.MathUtils.clamp(-this.vs * 0.06, -0.24, 0.24));
    this.lift = Math.max(0, c.y);
    this.apply();
    this.heat = ease(this.heat, heat, 7, dt);
    const fl = 1 + this.heat * 1.1;
    this.flame.forEach((f, i) => {
      const w = Math.sin(t * (9 + i * 3) + i) * 0.12;
      f.scale.set(fl * (1 + w * 0.5), fl * (1 + w + 0.1 * Math.sin(t * 17 + i * 2)), fl * (1 + w * 0.5));
      f.position.y = 1.5 + 0.2 * fl;
      f.rotation.set(-c.sx * 0.7 + Math.sin(t * 7 + i) * 0.07, 0, -c.sz * 0.7 + Math.cos(t * 6 + i) * 0.07);
    });
    this.orb.emissiveIntensity = 1.0 + this.heat * 1.4 + Math.sin(t * 5) * 0.15;
    this.jaw.rotation.x = 0.06 + this.heat * 0.42 + Math.max(0, Math.sin(t * 9)) * 0.1 * this.heat;
    const back = this.vf * 0.16 + c.lean * 0.3 + (c.y - 0.1) * 0.25;
    this.hem.update(dt, back, this.vs * 0.1, 0.05);
    this.cloak.update(dt, this.vf * 0.2 + Math.max(0, c.y) * 0.4, this.vs * 0.08, 0.035);
    for (const h of this.chains) h.update(dt, -c.lean - lean + this.vf * 0.08, this.vs * 0.1, 0.03);
    // Туманный шаг: силуэт сжимается в столб дыма и вырастает заново
    let m = 0;
    if (act === 'blink') m = at < 0.35 ? ss(at / 0.33) : 1 - ss((at - 0.38) / 0.3);
    this.group.scale.set(Math.max(0.04, 1 - m * 0.92), 1 + m * 0.35, Math.max(0.04, 1 - m * 0.92));
    this.group.rotation.y = m * 4 * (at < 0.36 ? 1 : -1);
    this.orbit.forEach((o, i) => {
      const a = t * (1.1 + this.heat * 1.6) + (i / 3) * Math.PI * 2;
      const R = 1.12 + this.heat * 0.35;
      o.position.set(Math.cos(a) * R, 2.2 + Math.sin(t * 1.9 + i * 2) * 0.2 + c.y, Math.sin(a) * R);
      o.rotation.set(Math.sin(t * 2 + i) * 0.15, -a, 0);
    });
    this.rune.visible = act === 'raise' && at < 2.8;
    if (this.rune.visible) {
      const k = ss(at / 0.8) * (at > 2.6 ? 1 + (at - 2.6) * 6 : 1);
      this.rune.scale.setScalar(Math.max(0.01, k * 1.7));
      this.rune.rotation.z = t * 0.8;
    }
  }

  /** Гибель: души вырываются, лич роняет посох, оседает — пустая мантия складывается на землю, череп катится. */
  die(dt: number, d: number) {
    this.t += dt;
    const t = this.t;
    const arch = ss(span(d, 0, 0.35)) * (1 - ss(span(d, 0.75, 1.0)));
    const fall = Math.pow(span(d, 0.7, 1.12), 2);
    const lie = ss(span(d, 1.05, 1.5));
    const c = this.cur;
    const T = { ...BASE, hx: 0.85, hy: 1.0 + arch * 0.4, hz: 0.1, lx: -0.85, ly: 1.0 + arch * 0.45, lz: 0.15, lean: -0.45 * arch + lie * 0.9, head: -0.6 * arch + 0.3 * lie, roll: Math.sin(t * 26) * 0.05 * arch, y: arch * 0.7 };
    if (lie > 0) Object.assign(T, { hx: 0.8, hy: 0.35, hz: 0.55, lx: -0.8, ly: 0.35, lz: 0.6 });
    for (const k in BASE) c[k] = ease(c[k], T[k as keyof typeof T], 14, dt);
    this.group.scale.setScalar(1);
    this.group.rotation.y = 0;
    this.body.rotation.set(0, 0, 0);
    this.body.position.y = 1.5 + c.y * (1 - fall) - fall * 1.22;
    // Ткань складывается гармошкой
    this.skirt.forEach((g, i) => {
      g.rotation.set(0, 0, 0);
      g.scale.set(1 + fall * 0.35, i ? 1 : Math.max(0.12, 1 - fall * 0.88), 1 + fall * 0.35);
    });
    this.apply();
    // Посох выскользнул: падает рядом и лежит
    const st = span(d, 0.45, 1.0);
    const S = this.staff;
    if (st > 0) {
      const g = Math.pow(st, 1.8);
      S.position.set(0.85 + st * 0.35, THREE.MathUtils.lerp(1.3, -0.24, g), 0.1 + st * 0.2);
      this.e.set(-g * 0.35, 0, -g * (Math.PI / 2 - 0.05));
      S.quaternion.setFromEuler(this.e);
    }
    // Череп скатывается с плеч
    const hr = span(d, 1.1, 1.7);
    if (hr > 0) {
      this.head.position.set(0.25 * hr, 1.26 - 0.18 * hr * hr, 0.06 + 0.55 * ss(hr));
      this.head.rotation.x += hr * 1.6;
    }
    this.heat = arch;
    this.flame.forEach((f) => f.scale.setScalar(Math.max(0.01, (1 + arch * 1.5) * (1 - ss(span(d, 0.6, 1.1))))));
    this.orb.emissiveIntensity = Math.max(0, 1.2 + arch * 2 - ss(span(d, 0.8, 1.6)) * 3.2);
    // Души улетают ввысь по спирали
    this.orbit.forEach((o, i) => {
      const a = t * 4 + (i / 3) * Math.PI * 2;
      const u = ss(span(d, 0.3, 1.7));
      o.position.set(Math.cos(a) * (1.1 + u * 0.5), 2.2 + u * 5, Math.sin(a) * (1.1 + u * 0.5));
      o.rotation.set(-0.8 * u, -a, 0);
      o.scale.setScalar(Math.max(0.01, 1 - ss(span(d, 1.2, 1.8))));
    });
    this.rune.visible = false;
    this.lift = 0;
  }

  dispose() {
    this.orb.dispose();
    this.eye.dispose();
    this.rune.geometry.dispose();
  }
}
