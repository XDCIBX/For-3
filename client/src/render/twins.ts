import * as THREE from 'three';
import { G, glow, part } from './toon';
import { brocadeTex, chainTex, clothTex, engraveTex, leatherTex, metalTex } from './textures';
import { cape, fine, finest, foldedSkirt, rivetRing } from './details';
import { footShape, gripShape, legHeight, limb, palmStub, gait, type LegPose } from './anatomy';
import { block, edgeWire, forged, lathe, plate, runeLine, tube, wrap, type BladeSpec } from './forge';
import { sheet } from './bodywork';
import { Sway, ease, sample, solve2, span, ss, type Keys } from './rigik';
import type { Creature, CreatureInput } from './dragons';

/**
 * Рыцари-близнецы (боссы 14-й волны): Рыцарь Зари — золото, солнечный гребень, пылающий двуручник; Рыцарь Сумрака —
 * воронёная сталь, лунный шлем, лунная глефа. Скелет один, стойки и удары свои. Оружие ведут ключевые кадры (кисть,
 * направление острия), обе руки держатся за рукоять обратной кинематикой, лезвие само встаёт кромкой по ходу удара.
 */

type Side = 'dawn' | 'dusk';

interface Pose extends Record<string, number> {
  /** Правая кисть в осях корпуса и направление оружия от неё к острию. */
  hx: number; hy: number; hz: number;
  dx: number; dy: number; dz: number;
  /** Левая: 0 — на рукояти, 1 — свободна, в точке l. */
  free: number; lx: number; ly: number; lz: number;
  lean: number; yaw: number; roll: number;
  /** Таз относительно хода и всё тело вокруг оси. */
  hips: number; spin: number;
  head: number; look: number;
  /** Ноги: бедро (минус — вперёд), колено, развод. */
  tl: number; kl: number; tr: number; kr: number; wide: number;
  /** Вынос тела вперёд и вверх. */
  fwd: number; y: number;
}

interface Look {
  steel: number; steel2: number; trim: number; cloth: number; cloth2: number; cape: number; glow: number; hot: number; leather: number;
}
const LOOK: Record<Side, Look> = {
  dawn: { steel: 0xe9dfc8, steel2: 0xc9b88e, trim: 0xe0a028, cloth: 0xb8262a, cloth2: 0xf3e6c4, cape: 0xc02a26, glow: 0xffa030, hot: 0xfff0b0, leather: 0x6a3a22 },
  dusk: { steel: 0x4a5270, steel2: 0x343a56, trim: 0xb8c4e0, cloth: 0x4a2a86, cloth2: 0x1e2038, cape: 0x3a2272, glow: 0x9a6bff, hot: 0xe4d8ff, leather: 0x2c2438 },
};

/** Стойки: заря — меч у бедра остриём вверх; сумрак — глефа поперёк, лезвием назад. */
const STAND: Record<Side, Pose> = {
  dawn: { hx: 0.34, hy: 0.42, hz: 0.52, dx: -0.12, dy: 0.86, dz: 0.5, free: 0, lx: -0.5, ly: 0.3, lz: 0.5, lean: 0.1, yaw: 0.14, roll: 0, hips: 0, spin: 0, head: 0.02, look: -0.12, tl: -0.36, kl: 0.36, tr: 0.2, kr: 0.22, wide: 0.15, fwd: 0, y: 0 },
  dusk: { hx: 0.42, hy: 0.36, hz: 0.42, dx: 0.62, dy: 0.62, dz: -0.42, free: 0, lx: -0.5, ly: 0.3, lz: 0.5, lean: 0.14, yaw: -0.3, roll: 0, hips: 0, spin: 0, head: 0.02, look: 0.28, tl: -0.4, kl: 0.42, tr: 0.24, kr: 0.26, wide: 0.17, fwd: 0, y: 0 },
};
const WIND: Record<Side, number> = { dawn: 0.6, dusk: 0.5 };

/** Серии ударов: время от начала замаха; касание — в WIND. */
const HITS: Record<Side, Keys<Pose>[]> = {
  dawn: [
    // Рубящий сверху через правое плечо
    [
      [0, {}],
      [0.4, { hx: 0.42, hy: 1.32, hz: 0.12, dx: 0.42, dy: 0.5, dz: -0.76, lean: -0.16, yaw: 0.6, look: -0.45, tl: -0.55, kl: 0.55, tr: 0.32, kr: 0.36, fwd: -0.12 }],
      [0.5, { hx: 0.44, hy: 1.36, hz: 0.08, dx: 0.42, dy: 0.42, dz: -0.82, lean: -0.2, yaw: 0.66, look: -0.5, tl: -0.6, kl: 0.6, tr: 0.32, kr: 0.36, fwd: -0.12 }],
      [0.6, { hx: 0.06, hy: 0.72, hz: 0.88, dx: -0.15, dy: 0.12, dz: 1, lean: 0.4, yaw: -0.25, look: 0.1, tl: -0.85, kl: 0.95, tr: 0.62, kr: 0.3, fwd: 0.35 }],
      [0.7, { hx: -0.16, hy: 0.28, hz: 0.74, dx: -0.4, dy: -0.66, dz: 0.62, lean: 0.52, yaw: -0.45, look: 0.25, tl: -0.9, kl: 1.0, tr: 0.66, kr: 0.3, fwd: 0.4 }],
      [0.85, { hx: -0.16, hy: 0.28, hz: 0.72, dx: -0.44, dy: -0.66, dz: 0.6, lean: 0.48, yaw: -0.45, look: 0.25, tl: -0.88, kl: 0.98, tr: 0.62, kr: 0.3, fwd: 0.38 }],
      [1.2, {}],
    ],
    // Широкий горизонтальный слева направо
    [
      [0, {}],
      [0.42, { hx: -0.26, hy: 0.72, hz: 0.52, dx: -0.8, dy: 0.18, dz: -0.6, lean: 0.06, yaw: -0.85, look: 0.65, tl: -0.3, kl: 0.4, tr: 0.36, kr: 0.45, fwd: -0.05 }],
      [0.5, { hx: -0.3, hy: 0.72, hz: 0.5, dx: -0.78, dy: 0.18, dz: -0.64, lean: 0.06, yaw: -0.95, look: 0.7, tl: -0.32, kl: 0.42, tr: 0.36, kr: 0.45, fwd: -0.05 }],
      [0.6, { hx: 0.16, hy: 0.7, hz: 0.85, dx: 0.05, dy: 0.02, dz: 1, lean: 0.26, yaw: 0.0, look: 0, tl: -0.7, kl: 0.72, tr: 0.55, kr: 0.3, fwd: 0.25 }],
      [0.7, { hx: 0.58, hy: 0.76, hz: 0.42, dx: 0.94, dy: 0.12, dz: -0.1, lean: 0.24, yaw: 0.7, look: -0.45, tl: -0.7, kl: 0.72, tr: 0.55, kr: 0.3, fwd: 0.28 }],
      [0.86, { hx: 0.6, hy: 0.8, hz: 0.34, dx: 0.9, dy: 0.2, dz: -0.35, lean: 0.2, yaw: 0.76, look: -0.5, tl: -0.66, kl: 0.7, tr: 0.5, kr: 0.3, fwd: 0.24 }],
      [1.2, {}],
    ],
  ],
  dusk: [
    // Косой подсекающий снизу вверх
    [
      [0, {}],
      [0.34, { hx: 0.56, hy: 0.3, hz: 0.12, dx: 0.6, dy: -0.42, dz: -0.68, lean: 0.28, yaw: 0.75, look: -0.6, tl: -0.6, kl: 0.8, tr: 0.35, kr: 0.6 }],
      [0.4, { hx: 0.56, hy: 0.28, hz: 0.08, dx: 0.6, dy: -0.44, dz: -0.68, lean: 0.3, yaw: 0.82, look: -0.62, tl: -0.6, kl: 0.8, tr: 0.35, kr: 0.6 }],
      [0.5, { hx: 0.14, hy: 0.6, hz: 0.82, dx: 0.12, dy: 0.02, dz: 1, lean: 0.24, yaw: 0, look: 0, tl: -0.7, kl: 0.68, tr: 0.55, kr: 0.26, fwd: 0.25 }],
      [0.6, { hx: -0.24, hy: 1.08, hz: 0.56, dx: -0.62, dy: 0.72, dz: 0.3, lean: 0.02, yaw: -0.6, look: 0.4, tl: -0.6, kl: 0.5, tr: 0.55, kr: 0.2, fwd: 0.3 }],
      [0.76, { hx: -0.24, hy: 1.12, hz: 0.5, dx: -0.7, dy: 0.7, dz: 0.1, lean: 0.0, yaw: -0.66, look: 0.45, tl: -0.55, kl: 0.48, tr: 0.5, kr: 0.2, fwd: 0.25 }],
      [1.05, {}],
    ],
    // Жатва: глефа по широкой дуге справа налево
    [
      [0, {}],
      [0.34, { hx: 0.6, hy: 0.8, hz: 0.12, dx: 0.62, dy: 0.24, dz: -0.75, lean: 0.02, yaw: 0.85, look: -0.6, tl: -0.35, kl: 0.4, tr: 0.32, kr: 0.4 }],
      [0.4, { hx: 0.6, hy: 0.8, hz: 0.08, dx: 0.6, dy: 0.26, dz: -0.78, lean: 0.0, yaw: 0.95, look: -0.65, tl: -0.35, kl: 0.4, tr: 0.32, kr: 0.4 }],
      [0.5, { hx: 0.12, hy: 0.66, hz: 0.86, dx: 0.05, dy: -0.08, dz: 1, lean: 0.3, yaw: 0.05, look: 0, tl: -0.75, kl: 0.8, tr: 0.55, kr: 0.3, fwd: 0.25 }],
      [0.6, { hx: -0.3, hy: 0.6, hz: 0.66, dx: -0.95, dy: -0.02, dz: 0.2, lean: 0.3, yaw: -0.7, look: 0.45, tl: -0.75, kl: 0.8, tr: 0.55, kr: 0.3, fwd: 0.3 }],
      [0.76, { hx: -0.32, hy: 0.62, hz: 0.6, dx: -0.95, dy: 0.06, dz: -0.12, lean: 0.26, yaw: -0.8, look: 0.5, tl: -0.7, kl: 0.76, tr: 0.5, kr: 0.3, fwd: 0.25 }],
      [1.05, {}],
    ],
  ],
};

const ACTS: Record<string, Keys<Pose>> = {
  // Натиск: меч назад — рывок, клинок копьём вперёд — тормозит, пропахивая землю
  charge: [
    [0, {}],
    [0.35, { hx: 0.5, hy: 0.62, hz: 0.02, dx: 0.05, dy: 0.1, dz: 1, lean: 0.24, yaw: 0.7, look: -0.62, tl: -0.85, kl: 1.0, tr: 0.45, kr: 0.75, fwd: -0.25 }],
    [0.76, { hx: 0.52, hy: 0.6, hz: -0.08, dx: 0.05, dy: 0.08, dz: 1, lean: 0.36, yaw: 0.85, look: -0.75, tl: -1.0, kl: 1.2, tr: 0.5, kr: 0.95, fwd: -0.35 }],
    [0.9, { hx: 0.24, hy: 0.92, hz: 0.82, dx: -0.03, dy: 0.72, dz: 1, lean: 0.66, yaw: -0.25, look: 0.2, head: -0.35, tl: -0.95, kl: 0.6, tr: 0.95, kr: 0.35, fwd: 0.35 }],
    [1.3, { hx: 0.24, hy: 0.94, hz: 0.84, dx: -0.03, dy: 0.76, dz: 1, lean: 0.7, yaw: -0.3, look: 0.24, head: -0.38, tl: -0.95, kl: 0.6, tr: 0.95, kr: 0.35, fwd: 0.35 }],
    [1.5, { hx: 0.1, hy: 0.55, hz: 0.75, dx: 0.4, dy: -0.3, dz: 0.85, lean: 0.02, yaw: 0.3, look: -0.2, tl: -1.05, kl: 0.7, tr: 0.25, kr: 0.95, wide: 0.24, fwd: -0.1 }],
    [1.8, {}],
  ],
  // Лунные волны: оборот с глефой и два рассекающих взмаха
  waves: [
    [0, {}],
    [0.3, { hx: 0.58, hy: 0.7, hz: 0.12, dx: 0.7, dy: 0.1, dz: -0.7, lean: 0.12, yaw: 0.8, look: -0.6, tl: -0.4, kl: 0.6, tr: 0.35, kr: 0.6, spin: 0.35 }],
    [0.58, { hx: 0.56, hy: 0.78, hz: 0.3, dx: 0.95, dy: 0.05, dz: -0.2, lean: 0.12, yaw: 0.6, look: -0.4, tl: -0.4, kl: 0.4, tr: 0.35, kr: 0.45, spin: -3.9 }],
    [0.72, { hx: 0.1, hy: 0.74, hz: 0.86, dx: -0.2, dy: 0.02, dz: 1, lean: 0.26, yaw: -0.1, look: 0, tl: -0.75, kl: 0.75, tr: 0.55, kr: 0.3, fwd: 0.2, spin: -6.283 }],
    [0.82, { hx: -0.32, hy: 0.72, hz: 0.6, dx: -0.96, dy: 0.05, dz: -0.1, lean: 0.22, yaw: -0.8, look: 0.5, tl: -0.75, kl: 0.75, tr: 0.55, kr: 0.3, fwd: 0.2, spin: -6.283 }],
    [1.0, { hx: -0.34, hy: 0.8, hz: 0.54, dx: -0.9, dy: 0.2, dz: -0.4, lean: 0.12, yaw: -0.9, look: 0.6, tl: -0.6, kl: 0.65, tr: 0.45, kr: 0.35, fwd: 0.1, spin: -6.283 }],
    [1.12, { hx: 0.18, hy: 0.86, hz: 0.82, dx: 0.2, dy: 0.1, dz: 1, lean: 0.24, yaw: 0.1, look: 0, tl: -0.7, kl: 0.7, tr: 0.55, kr: 0.3, fwd: 0.25, spin: -6.283 }],
    [1.22, { hx: 0.58, hy: 0.98, hz: 0.36, dx: 0.9, dy: 0.35, dz: -0.2, lean: 0.1, yaw: 0.7, look: -0.5, tl: -0.66, kl: 0.66, tr: 0.5, kr: 0.3, fwd: 0.2, spin: -6.283 }],
    [1.6, { spin: -6.283 }],
  ],
  // Прыжок: присел — взвился с оружием над головой — обрушился
  vault: [
    [0, {}],
    [0.4, { hx: 0.45, hy: 0.4, hz: 0.1, dx: 0.4, dy: -0.35, dz: -0.8, lean: 0.62, yaw: 0.5, look: -0.35, head: -0.35, tl: -1.05, kl: 1.5, tr: -0.35, kr: 1.35, wide: 0.22 }],
    [0.55, { hx: 0.45, hy: 0.36, hz: 0.06, dx: 0.4, dy: -0.4, dz: -0.8, lean: 0.68, yaw: 0.52, look: -0.35, head: -0.4, tl: -1.15, kl: 1.65, tr: -0.45, kr: 1.5, wide: 0.22 }],
    [0.68, { hx: 0.24, hy: 1.3, hz: 0.42, dx: 0.15, dy: 0.95, dz: -0.1, lean: -0.1, yaw: 0.2, head: 0.1, tl: 0.15, kl: 0.25, tr: 0.45, kr: 0.6, y: 1.0 }],
    [0.92, { hx: 0.12, hy: 1.46, hz: 0.1, dx: 0.05, dy: 0.25, dz: -1, lean: -0.36, yaw: 0.05, head: 0.35, tl: -1.25, kl: 1.9, tr: 0.35, kr: 1.5, y: 3.3 }],
    [1.12, { hx: 0.12, hy: 1.44, hz: 0.12, dx: 0.05, dy: 0.2, dz: -1, lean: -0.36, yaw: 0.05, head: 0.42, tl: -1.3, kl: 1.8, tr: 0.45, kr: 1.4, y: 2.6 }],
    [1.3, { hx: 0.06, hy: 0.42, hz: 0.88, dx: 0, dy: -0.52, dz: 0.86, lean: 0.72, head: -0.3, tl: -1.35, kl: 1.55, tr: 0.35, kr: 1.45, wide: 0.24 }],
    [1.5, { hx: 0.06, hy: 0.4, hz: 0.88, dx: 0, dy: -0.5, dz: 0.86, lean: 0.74, head: -0.3, tl: -1.35, kl: 1.55, tr: 0.35, kr: 1.45, wide: 0.24 }],
    [1.95, {}],
  ],
};

/** На колене, опираясь на воткнутое оружие. */
const KNEEL: Partial<Pose> = { hx: 0.12, hy: 0.52, hz: 0.72, dx: 0, dy: -1, dz: 0.03, lean: 0.4, yaw: 0, look: 0.1, head: 0.5, tl: -1.5, kl: 1.5, tr: 0.05, kr: 1.6, wide: 0.14 };

const TL = 0.76;
const SL = 0.74;
const FOOT = 0.17;
const UP = 0.62;
const FORE = 0.58;

export class TwinModel implements Creature {
  readonly group = new THREE.Group();
  /** Остриё: отсюда искры и волны. */
  readonly mouth = new THREE.Object3D();
  readonly dieRoll = 0;
  readonly dieLand = 1.15;
  readonly entry = 'leap' as const;
  lift = 0;
  private body = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private arms: { a: THREE.Group; e: THREE.Group; h: THREE.Group; s: number }[] = [];
  private legs: { t: THREE.Group; k: THREE.Group; f: THREE.Group; s: number }[] = [];
  private weapon = new THREE.Group();
  private cloak: Sway;
  private tabard: Sway;
  private tassets: THREE.Group[] = [];
  private plume: Sway | null = null;
  private flames: THREE.Mesh[] = [];
  private mat: THREE.MeshStandardMaterial;
  private eye: THREE.MeshBasicMaterial;
  private halo: THREE.Mesh;
  private t = Math.random() * 10;
  private cur: Pose;
  private tmp: Pose;
  private base: Pose;
  private seqT = 9;
  private seqN = 0;
  private downK = 0;
  private hot = 0;
  private phase = 0;
  private mv = 0;
  private run = 0;
  private px = NaN;
  private pz = 0;
  private vf = 0;
  private vs = 0;
  private twist = 0;
  private lp: LegPose = { thigh: 0, knee: 0, ankle: 0 };
  private root: THREE.Object3D | null = null;
  private dir = new THREE.Vector3(0, 1, 0);
  private last = new THREE.Vector3(0, 1, 0);
  private edge = new THREE.Vector3(0, 0, 1);
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  private pole = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private readonly gripGap: number;

  constructor(readonly side: Side) {
    const C = LOOK[side];
    const dawn = side === 'dawn';
    this.base = STAND[side];
    this.cur = { ...this.base };
    this.tmp = { ...this.base };
    this.gripGap = dawn ? 0.3 : 0.62;
    const rich = fine();
    const M = rich ? metalTex() : undefined;
    const E = rich ? engraveTex() : undefined;
    const CL = rich ? clothTex() : undefined;
    const BR = rich ? brocadeTex() : undefined;
    const CH = rich ? chainTex() : undefined;
    const LE = rich ? leatherTex() : undefined;
    const ST = { metal: 0.72, rough: dawn ? 0.3 : 0.34, map: M, outline: false as const };
    const TR = { metal: 0.9, rough: 0.28, outline: false as const };
    this.mat = new THREE.MeshStandardMaterial({ color: dawn ? 0x7a3a06 : 0x24124a, emissive: C.glow, emissiveIntensity: 1.2, roughness: 0.25 });
    this.eye = new THREE.MeshBasicMaterial({ color: C.hot });
    const B = this.body;
    const T = this.torso;
    const H = this.head;
    for (const o of [B, T, H, this.weapon]) o.userData.anim = true;
    this.group.add(B);
    B.position.y = 1.6;

    // ——— Ноги: кольчуга, набедренники с гребнем, наколенники с раковиной, поножи, сабатоны ———
    for (const s of [-1, 1]) {
      const t = new THREE.Group();
      const k = new THREE.Group();
      const f = new THREE.Group();
      for (const o of [t, k, f]) o.userData.anim = true;
      t.position.set(0.24 * s, 0, 0);
      k.position.y = -TL;
      f.position.y = -SL;
      B.add(t);
      t.add(k);
      k.add(f);
      this.legs.push({ t, k, f, s });
      t.add(part(limb(0.2, 0.15, TL, 0.06, 16), 0x5a5a62, { map: CH, metal: 0.5, rough: 0.5, outline: false }));
      t.add(part(sheet(`twCuisse`, 14, 6, (u, v) => { const a = (0.5 - u) * -2 * 1.75; const r = 0.225 - v * 0.05 + 0.018 * Math.exp(-a * a * 6); return [Math.sin(a) * r, -0.1 - v * 0.5, Math.cos(a) * r * 1.05]; }, [2, 2]), C.steel, ST));
      for (const y of [-0.12, -0.58]) t.add(part(tube(`twCuR${y}`, Array.from({ length: 11 }, (_, i) => { const a = (i / 10 - 0.5) * 3.5; const r = y < -0.3 ? 0.18 : 0.228; return [Math.sin(a) * r, y, Math.cos(a) * r * 1.05 + 0.014 * Math.exp(-a * a * 6)] as [number, number, number]; }), 0.014, 0.014, 6, 20), C.trim, TR));
      k.add(part(G.sphere(0.165, 16, 12), C.steel, { pos: [0, 0.0, 0.03], scale: [0.98, 0.95, 1.05], ...ST }));
      k.add(part(plate('twKneeFan', [[0, -0.1], [0.14, -0.13], [0.2, 0], [0.14, 0.13], [0, 0.1]], 0.025, 0.008), C.steel2, { pos: [0.13 * s, 0, 0.02], rot: [0, (Math.PI / 2) * 0.75, 0], scale: [0.8, 1, 1], ...ST }));
      k.add(part(tube('twKneeSp', [[0, -0.09, 0.02], [0, 0, 0.06], [0, 0.11, 0.0]], 0.022, 0.012, 6, 10), C.trim, { pos: [0, 0, 0.16], ...TR }));
      k.add(part(lathe('twGreave', [[0.115, -0.68], [0.125, -0.6], [0.15, -0.42], [0.182, -0.24], [0.172, -0.12], [0.18, -0.08]], 18), C.steel, { ...ST }));
      k.add(part(tube('twGrRidge', [[0, -0.66, 0.115], [0, -0.42, 0.158], [0, -0.24, 0.188], [0, -0.1, 0.182]], 0.02, 0.02, 6, 14), C.trim, TR));
      for (const y of [-0.67, -0.09]) k.add(part(G.torus(y < -0.4 ? 0.122 : 0.182, 0.015, Math.PI * 2, 6, 22), C.trim, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], ...TR }));
      if (rich) k.add(part(rivetRing(0.186, 8, 0.013), C.trim, { pos: [0, -0.14, 0], ...TR }));
      f.add(part(footShape(2.15, true), C.steel2, { pos: [0, -0.02, 0], ...ST }));
      for (let i = 0; i < 4; i++) f.add(part(G.torus(0.105 - i * 0.012, 0.02, Math.PI, 6, 14), C.steel, { pos: [0, -0.115, 0.05 + i * 0.075], rot: [0.12 + i * 0.05, 0, 0], scale: [1.05, 0.95 - i * 0.13, 1], ...ST }));
      f.add(part(G.cone(0.07, 0.17, 6), C.trim, { pos: [0, -0.125, 0.4], rot: [Math.PI / 2 - 0.1, 0, 0], scale: [1.1, 1, 0.55], ...TR }));
    }

    // ——— Пояс и юбка: кольчуга, латные тассеты, табард ———
    B.add(part(G.sphere(0.36, 18, 12), 0x5a5a62, { pos: [0, 0.03, 0], scale: [1, 0.62, 0.82], map: CH, metal: 0.5, rough: 0.5, outline: false }));
    B.add(part(foldedSkirt(0.37, 0.41, 0.34, 14, 0.015), 0x5a5a62, { pos: [0, -0.1, 0], scale: [1, 1, 0.88], map: CH, metal: 0.5, rough: 0.5, outline: false }));
    // Тассеты висят на ремне и отходят вслед за бедром — иначе нога протыкает юбку
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.userData.anim = true;
      g.position.y = 0.06;
      B.add(g);
      this.tassets.push(g);
      const at = (i: number, u: number, v: number, lift = 0): [number, number, number] => {
        const a = s * 0.98 + (u - 0.5) * 1.3;
        const r = 0.445 + i * 0.03 + v * 0.032 + lift;
        return [Math.sin(a) * r, -0.02 - i * 0.12 - v * 0.17 - Math.sin(u * Math.PI) * 0.035, Math.cos(a) * r * 0.92];
      };
      for (let i = 0; i < 3; i++) {
        g.add(part(sheet(`twTas${s}${i}`, 10, 4, (u, v) => at(i, u, v), [1, 0.5]), i % 2 ? C.steel2 : C.steel, ST));
        g.add(part(tube(`twTasR${s}${i}`, Array.from({ length: 9 }, (_, k) => at(i, k / 8, 1, 0.003)), 0.01, 0.01, 5, 18), C.trim, TR));
      }
    }
    // Табард: спереди и сзади гибкие полотнища с гербом
    const tb: THREE.Group[] = [];
    let par: THREE.Object3D = B;
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      g.userData.anim = true;
      g.position.set(0, i ? -0.42 : 0.06, i ? 0 : 0.37);
      par.add(g);
      par = g;
      tb.push(g);
    }
    this.tabard = new Sway(tb, [-0.06, 0.03], 70, 9);
    const tab = (u: number, v: number, off = 0): [number, number, number] => {
      const w = 0.2 + v * 0.07;
      const x = (u - 0.5) * 2 * w;
      return [x, 0.06 - v * 0.95 - (v > 0.99 ? (Math.abs(u - 0.5) < 0.01 ? 0.1 : 0) : 0), 0.375 + 0.018 * Math.sin(u * 9) * v - x * x * 0.55 + off];
    };
    const tm = part(sheet('twTab', 12, 10, (u, v) => tab(u, v), [1.5, 3]), C.cloth, { map: BR, outline: false, side: THREE.DoubleSide });
    tm.userData.chain = tb;
    B.add(tm);
    for (const e of [0.03, 0.97]) {
      const q = part(tube(`twTabE${e}`, Array.from({ length: 9 }, (_, i) => tab(e, i / 8, 0.004)), 0.014, 0.014, 5, 20), C.trim, TR);
      q.userData.chain = tb;
      B.add(q);
    }
    const he = part(tube('twTabH', Array.from({ length: 9 }, (_, i) => tab(0.03 + (i / 8) * 0.94, 0.985, 0.004)), 0.016, 0.016, 5, 20), C.trim, TR);
    he.userData.chain = tb;
    B.add(he);
    // Герб: солнце с лучами или полумесяц со звездой
    const crest = new THREE.Group();
    crest.position.set(0, -0.06, 0.02);
    tb[1].add(crest);
    this.emblem(crest, C, 0.105, TR);
    B.add(part(lathe('twBelt', [[0.37, 0.05], [0.395, 0.08], [0.395, 0.19], [0.37, 0.22]], 24), C.leather, { scale: [1, 1, 0.86], map: LE, outline: false }));
    B.add(part(block(0.2, 0.16, 0.05, 0.02), C.trim, { pos: [0, 0.135, 0.35], ...TR }));
    const bg = new THREE.Mesh(G.ico(0.05, 0), this.mat);
    bg.position.set(0, 0.135, 0.385);
    bg.scale.set(1, 1, 0.5);
    B.add(bg);
    if (rich) for (const s of [-1, 1]) {
      B.add(part(block(0.13, 0.15, 0.09, 0.02), C.leather, { pos: [0.33 * s, 0.09, 0.17], rot: [0, 0.9 * s, 0], map: LE, outline: false }));
      B.add(part(G.sphere(0.018, 8, 6), C.trim, { pos: [0.365 * s, 0.09, 0.2], ...TR }));
    }

    // ——— Корпус: выпуклая кираса с гребнем, пластины живота, спинка ———
    T.position.y = 0.18;
    B.add(T);
    T.add(part(lathe('twWaist', [[0.34, -0.04], [0.33, 0.1], [0.37, 0.28]], 20), 0x5a5a62, { scale: [1, 1, 0.8], map: CH, metal: 0.5, rough: 0.5, outline: false }));
    for (let i = 0; i < 3; i++) T.add(part(lathe(`twFauld${i}`, [[0.372 + i * 0.012, 0], [0.392 + i * 0.012, 0.015], [0.375 + i * 0.012, 0.13]], 24), i % 2 ? C.steel2 : C.steel, { pos: [0, -0.02 + i * 0.09, 0], scale: [1, 1, 0.82], ...ST }));
    const chest = (a: number, v: number): [number, number, number] => {
      const y = 0.24 + v * 0.72;
      const r = 0.4 + 0.12 * Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.62) - Math.pow(v, 5) * 0.27;
      const c = Math.cos(a);
      const ridge = c > 0 ? 0.035 * Math.exp(-a * a * 14) * Math.sin(v * Math.PI) : 0;
      return [Math.sin(a) * r * 1.03, y, c * r * (c > 0 ? 0.84 + 0.08 * Math.sin(v * Math.PI) : 0.76) + ridge];
    };
    T.add(part(sheet('twChest', 36, 14, (u, v) => chest((u - 0.5) * Math.PI * 2, 1 - v), [4, 3], true), C.steel, ST));
    // Отделка кирасы: кант, рёбра-лучи, эмблема на груди
    const line = (key: string, pts: [number, number][], r: number, off = 0.006) =>
      T.add(part(tube(key, pts.map(([a, v]) => { const p = chest(a, v); return [p[0] * (1 + off * 2), p[1], p[2] * (1 + off * 2)] as [number, number, number]; }), r, r, 6, 26), C.trim, TR));
    for (const s of [-1, 1]) {
      line(`twL1${s}`, [[0.02 * s, 0.05], [0.42 * s, 0.2], [0.78 * s, 0.45], [0.92 * s, 0.75], [0.7 * s, 0.93]], 0.016);
      line(`twL2${s}`, [[0.05 * s, 0.93], [0.4 * s, 0.9], [0.72 * s, 0.93]], 0.014);
      if (rich) line(`twL3${s}`, [[0.12 * s, 0.12], [0.35 * s, 0.26], [0.55 * s, 0.46]], 0.009);
      line(`twB1${s}`, [[(Math.PI - 0.05) * s, 0.1], [(Math.PI - 0.5) * s, 0.35], [(Math.PI - 0.8) * s, 0.8]], 0.014);
    }
    line('twL0', Array.from({ length: 13 }, (_, i) => [(i / 12 - 0.5) * Math.PI * 2, 0.02] as [number, number]), 0.018);
    const em = new THREE.Group();
    const ep = chest(0, 0.6);
    em.position.set(0, ep[1], ep[2] + 0.035);
    em.rotation.x = -0.06;
    T.add(em);
    this.emblem(em, C, 0.15, TR);
    const core = new THREE.Mesh(G.sphere(0.055, 14, 10), this.mat);
    core.scale.z = 0.5;
    core.position.z = 0.03;
    em.add(core);
    // Горжет
    T.add(part(lathe('twGorget', [[0.31, 0.88], [0.3, 0.95], [0.2, 1.02], [0.175, 1.12], [0.19, 1.15]], 24), C.steel2, { scale: [1, 1, 0.92], ...ST }));
    T.add(part(G.torus(0.19, 0.018, Math.PI * 2, 6, 26), C.trim, { pos: [0, 1.15, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.92, 1], ...TR }));

    // ——— Плащ на фибулах ———
    const cb: THREE.Group[] = [];
    par = T;
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      g.userData.anim = true;
      g.position.set(0, i ? -0.5 : 0.96, i ? 0 : -0.34);
      par.add(g);
      par = g;
      cb.push(g);
    }
    this.cloak = new Sway(cb, [0.12, 0.03, 0.02, 0.02], 48, 7.5);
    const co = { wrap: 0.12, folds: 5, amp: 0.045, flare: 0.32, lift: 0.08 };
    const ck = part(cape(1.0, 2.0, co), C.cape, { pos: [0, 0.96, -0.34], map: CL, outline: false });
    ck.userData.chain = cb;
    T.add(ck);
    const ch = part(cape(1.0, 2.0, { ...co, v0: 0.93, v1: 1 }), C.trim, { pos: [0, 0.96, -0.35], outline: false, metal: 0.5, rough: 0.5 });
    ch.userData.chain = cb;
    T.add(ch);
    const ce = new THREE.Group();
    ce.position.set(0, -0.12, -0.16);
    ce.rotation.y = Math.PI;
    cb[1].add(ce);
    this.emblem(ce, { ...C, trim: C.trim }, 0.2, { ...TR, metal: 0.5 }, true);
    // Меховой или перьевой ворот плаща
    T.add(part(tube('twCollar', [[-0.42, 0.98, 0.12], [-0.36, 1.03, -0.18], [0, 1.02, -0.34], [0.36, 1.03, -0.18], [0.42, 0.98, 0.12]], 0.075, 0.075, 10, 26, 0.8), C.cloth2, { map: CL, outline: false }));

    // ——— Шлем ———
    H.position.set(0, 1.12, 0.02);
    T.add(H);
    this.buildHelm(H, side, C, ST, TR, E);

    // ——— Руки ———
    for (const s of [-1, 1]) {
      const a = new THREE.Group();
      const e = new THREE.Group();
      const h = new THREE.Group();
      for (const o of [a, e, h]) o.userData.anim = true;
      a.position.set(0.53 * s, 0.82, 0);
      e.position.y = -UP;
      h.position.y = -FORE;
      T.add(a);
      a.add(e);
      e.add(h);
      this.arms.push({ a, e, h, s });
      a.add(part(limb(0.15, 0.12, UP, 0.07, 14), 0x5a5a62, { map: CH, metal: 0.5, rough: 0.5, outline: false }));
      a.add(part(lathe('twRere', [[0.13, -0.5], [0.15, -0.46], [0.155, -0.3], [0.15, -0.26]], 18), C.steel, ST));
      e.add(part(G.sphere(0.135, 14, 10), C.steel2, { ...ST }));
      e.add(part(G.cone(0.05, 0.17, 7), C.trim, { pos: [0, 0.0, -0.17], rot: [-Math.PI / 2, 0, 0], ...TR }));
      e.add(part(lathe('twVamb', [[0.095, -0.5], [0.11, -0.44], [0.142, -0.2], [0.13, -0.09]], 18), C.steel, ST));
      e.add(part(lathe('twCuff', [[0.1, -0.4], [0.15, -0.36], [0.175, -0.3], [0.165, -0.29]], 18), C.steel2, { rot: [0, 0, 0], ...ST }));
      e.add(part(G.torus(0.172, 0.014, Math.PI * 2, 6, 22), C.trim, { pos: [0, -0.295, 0], rot: [Math.PI / 2, 0, 0], ...TR }));
      h.add(part(palmStub(2.3), C.leather, { map: LE, outline: false, pos: [0, 0.03, 0] }));
      h.add(part(G.sphere(0.1, 12, 9), C.steel, { pos: [0, -0.01, 0], scale: [0.95, 0.8, 0.9], ...ST }));
      // Наплечник: три ламы, гребень, кант
      const p = new THREE.Group();
      p.position.set(0.51 * s, 0.86, 0);
      p.rotation.z = -0.3 * s;
      p.userData.anim = true;
      T.add(p);
      for (let i = 0; i < 3; i++) {
        const R = 0.3 - i * 0.018;
        // Нижние ламы — только пояс, уходящий под верхнюю: целые купола прорезали бы её
        const prof: [number, number][] = i ? [[R + 0.012, -0.1], [R + 0.018, -0.08], [R * 0.93, -0.02], [R * 0.8, 0.02]] : [[R + 0.012, -0.1], [R + 0.018, -0.08], [R * 0.98, 0.02], [R * 0.72, 0.16], [R * 0.3, 0.23], [0, 0.24]];
        p.add(part(lathe(`twPl${i}`, prof, 26), i % 2 ? C.steel2 : C.steel, { pos: [0.045 * s * (i + 0.4), -0.085 * i, 0], scale: [0.94, 1, 1.04], ...ST }));
        p.add(part(G.torus(R + 0.014, 0.015, Math.PI * 2, 6, 28), C.trim, { pos: [0.045 * s * (i + 0.4), -0.085 * i - 0.095, 0], rot: [Math.PI / 2, 0, 0], scale: [0.94, 1.04, 1], ...TR }));
      }
      if (dawn) {
        // Лучи солнца веером
        for (let i = 0; i < 5; i++) p.add(part(G.cone(0.035, 0.26 - Math.abs(i - 2) * 0.03, 5), C.trim, { pos: [(0.13 - Math.abs(i - 2) * 0.02) * s, 0.24 - Math.abs(i - 2) * 0.025, (i - 2) * 0.1], rot: [(i - 2) * 0.38, 0, -0.32 * s], ...TR }));
      } else {
        // Полумесяц рогами вверх и шипы назад
        p.add(part(this.moonGeo(0.24), C.trim, { pos: [0.1 * s, 0.3, 0], rot: [0, Math.PI / 2, 0], ...TR }));
      }
      const pg = new THREE.Mesh(G.ico(0.05, 0), this.mat);
      pg.position.set(0.12 * s, 0.05, 0.29);
      pg.scale.z = 0.5;
      p.add(pg);
    }

    // ——— Оружие ———
    T.add(this.weapon);
    this.buildWeapon(side, C, TR, LE);

    // Сияние за спиной: солнечный венец или лунное кольцо (разгорается в умениях)
    const hm = glow(C.glow, 0.5, true).clone();
    hm.side = THREE.DoubleSide;
    hm.vertexColors = true;
    this.halo = new THREE.Mesh(this.haloGeo(), hm);
    this.halo.position.set(0, 1.0, -0.5);
    this.halo.userData.anim = true;
    T.add(this.halo);
    if (finest()) for (const s of [-1, 1]) T.add(part(G.sphere(0.055, 12, 9), C.trim, { pos: [0.33 * s, 0.98, 0.16], scale: [1, 1, 0.6], ...TR }));
    this.apply(0);
  }

  /** Венец: кольцо и лучи (солнце) или серпы по кругу (луна). Края тают цветом вершин. */
  private haloGeo(): THREE.BufferGeometry {
    const pos: number[] = [];
    const col: number[] = [];
    const tri = (p: [number, number, number][]) => p.forEach(([a, r, k]) => { pos.push(Math.sin(a) * r, Math.cos(a) * r, 0); col.push(k, k, k); });
    const N = 48;
    for (let i = 0; i < N; i++) {
      const [a, b] = [(i / N) * Math.PI * 2, ((i + 1) / N) * Math.PI * 2];
      for (const [r0, r1, k0, k1] of [[0.66, 0.74, 0, 0.9], [0.74, 0.86, 0.9, 0]]) tri([[a, r0, k0], [b, r0, k0], [a, r1, k1], [b, r0, k0], [b, r1, k1], [a, r1, k1]]);
    }
    const R = this.side === 'dawn' ? 16 : 6;
    for (let i = 0; i < R; i++) {
      const a = (i / R) * Math.PI * 2;
      if (this.side === 'dawn') {
        const L = i % 2 ? 1.15 : 1.5;
        tri([[a - 0.07, 0.76, 0.7], [a + 0.07, 0.76, 0.7], [a, L, 0]]);
      } else for (let k = 0; k < 6; k++) {
        const f = (x: number): [number, number, number, number] => { const u = x / 6; const w = Math.sin(u * Math.PI) * 0.13; return [a + u * 0.8, 0.92 + u * 0.16, 0.92 + u * 0.16 + w, 0.75 * Math.sin(u * Math.PI)]; };
        const [p, q] = [f(k), f(k + 1)];
        tri([[p[0], p[1], p[3]], [q[0], q[1], q[3]], [p[0], p[2], 0], [q[0], q[1], q[3]], [q[0], q[2], 0], [p[0], p[2], 0]]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }

  private moonGeo(r: number): THREE.BufferGeometry {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI * 0.5 + 0.42 + (i / 14) * (Math.PI * 2 - 0.84);
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    for (let i = 14; i >= 0; i--) {
      const a = Math.PI * 0.5 + 0.55 + (i / 14) * (Math.PI * 2 - 1.1);
      pts.push([Math.cos(a) * r * 0.74, r * 0.24 + Math.sin(a) * r * 0.74]);
    }
    return plate(`twMoon${r}`, pts, 0.03, 0.01);
  }

  /** Знак брата: солнце с лучами или полумесяц со звездой. */
  private emblem(g: THREE.Group, C: Look, r: number, TR: object, flat = false) {
    const col = C.trim;
    if (this.side === 'dawn') {
      const pts: [number, number][] = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 + Math.PI / 2;
        const q = i % 2 ? r * 0.62 : i % 4 ? r * 1.0 : r * 1.32;
        pts.push([Math.cos(a) * q, Math.sin(a) * q]);
      }
      g.add(part(plate(`twSun${r}`, pts, 0.016, 0.006), col, TR));
      g.add(part(G.torus(r * 0.55, r * 0.07, Math.PI * 2, 6, 24), flat ? C.cloth2 : 0xfff0c0, { pos: [0, 0, 0.012], ...TR }));
    } else {
      g.add(part(this.moonGeo(r), col, { rot: [0, 0, -0.5], scale: [1, 1, 0.6], ...TR }));
      g.add(part(plate(`twStar${r}`, Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + Math.PI / 2; const q = i % 2 ? r * 0.13 : r * 0.42; return [Math.cos(a) * q, Math.sin(a) * q] as [number, number]; }), 0.014, 0.004), col, { pos: [r * 0.1, r * 0.2, 0.004], ...TR }));
    }
  }

  private buildHelm(H: THREE.Group, side: Side, C: Look, ST: object, TR: object, E: THREE.Texture | undefined) {
    const dawn = side === 'dawn';
    // Личина тёмная, глаза-щели светятся
    H.add(part(G.sphere(0.2, 16, 12), 0x0b0a10, { pos: [0, 0.2, 0.02], scale: [0.95, 1.1, 1], outline: false }));
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(G.box(0.085, 0.022, 0.02), this.eye);
      e.position.set(0.072 * s, 0.232, 0.222);
      e.rotation.set(0, 0.28 * s, 0.16 * s);
      H.add(e);
    }
    const helm = (a: number, y: number): [number, number, number] => {
      const v = (y + 0.02) / 0.52;
      const r = v < 0.55 ? 0.225 + 0.02 * Math.sin(v * 5) : 0.243 * Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.55) / 0.46, 2)));
      const f = Math.max(0, Math.cos(a));
      return [Math.sin(a) * r, y, Math.cos(a) * r * 1.08 + f * f * f * 0.055 * (1 - Math.abs(v - 0.35)) + 0.0];
    };
    // Купол и затылок
    H.add(part(sheet(`twHelm`, 34, 8, (u, v) => helm((u - 0.5) * Math.PI * 2, 0.5 - v * 0.225), [3, 1.5], true), C.steel, ST));
    H.add(part(sheet(`twNape`, 24, 8, (u, v) => { const p = helm(Math.PI + (u - 0.5) * 4.0, 0.275 - v * 0.33); const k = 1 + v * v * 0.22; return [p[0] * k, p[1], p[2] * k]; }, [2.4, 1.5]), C.steel, ST));
    // Забрало: нижняя часть с дыхалками, клюв
    H.add(part(sheet(`twVisor${side}`, 20, 10, (u, v) => { const a = (u - 0.5) * 2.5; const y = 0.2 - v * (0.27 + 0.05 * Math.cos(a)); const p = helm(a, y); const b = Math.exp(-a * a * 5) * (dawn ? 0.06 : 0.075) * Math.sin(Math.min(1, v * 1.3) * Math.PI); return [p[0] * 1.03, p[1], p[2] * 1.03 + b]; }, [2, 1.5]), C.steel2, ST));
    H.add(part(tube(`twBrow`, Array.from({ length: 13 }, (_, i) => { const a = (i / 12 - 0.5) * 3.0; const p = helm(a, 0.278 - Math.exp(-a * a * 9) * 0.05); return [p[0] * 1.03, p[1], p[2] * 1.04] as [number, number, number]; }), 0.022, 0.022, 7, 30), C.trim, TR));
    H.add(part(tube(`twVisTop`, Array.from({ length: 13 }, (_, i) => { const a = (i / 12 - 0.5) * 2.5; const p = helm(a, 0.2); return [p[0] * 1.03, p[1], p[2] * 1.04] as [number, number, number]; }), 0.012, 0.012, 6, 28), C.trim, TR));
    H.add(part(tube('twNasal', [[0, 0.25, 0.3], [0, 0.17, 0.345], [0, 0.05, 0.36], [0, -0.07, 0.31]], 0.016, 0.012, 6, 14), C.trim, TR));
    if (fine()) for (const s of [-1, 1]) for (let i = 0; i < 6; i++) H.add(part(G.sphere(0.012, 6, 5), 0x0b0a10, { pos: [(0.075 + (i % 3) * 0.035) * s, 0.09 - Math.floor(i / 3) * 0.05, 0.325 - (i % 3) * 0.026], outline: false }));
    for (const s of [-1, 1]) {
      H.add(part(G.cyl(0.055, 0.055, 0.04, 16), C.trim, { pos: [0.243 * s, 0.22, 0.01], rot: [0, 0, Math.PI / 2], map: E, ...TR }));
      H.add(part(G.sphere(0.028, 8, 6), C.steel, { pos: [0.27 * s, 0.22, 0.01], ...ST }));
    }
    if (dawn) {
      // Венец из солнечных лучей и алый гребень
      for (let i = 0; i < 9; i++) {
        const a = ((i - 4) / 4) * 1.35;
        const L = 0.46 - Math.abs(i - 4) * 0.045;
        const p = helm(0, 0.42);
        H.add(part(plate(`twRay${i % 2}`, i % 2 ? [[-0.018, 0], [0.018, 0], [0.028, 0.1], [0, 0.4]] : [[-0.028, 0], [0.028, 0], [0.042, 0.12], [0, 0.46]], 0.022, 0.006), C.trim, { pos: [Math.sin(a) * 0.23, 0.28 + Math.cos(a) * 0.13, p[2] * 0.35], rot: [-0.12, 0, -a], scale: [1, L / 0.46, 1], ...TR }));
      }
      const g = new THREE.Mesh(G.ico(0.055, 0), this.mat);
      g.position.set(0, 0.37, 0.24);
      g.scale.set(0.8, 1.2, 0.6);
      H.add(g);
      const bs: THREE.Group[] = [];
      let p: THREE.Object3D = H;
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Group();
        b.userData.anim = true;
        b.position.set(0, i ? -0.2 : 0.46, i ? -0.06 : -0.16);
        p.add(b);
        p = b;
        bs.push(b);
      }
      this.plume = new Sway(bs, [0, 0, 0], 60, 6);
      const m = part(sheet('twCrest', 14, 14, (u, v) => {
        // Гребень из конского волоса: от макушки назад и вниз
        const a = (u - 0.5) * 2;
        const w = 0.075 * Math.sin(Math.min(1, v * 2.2 + 0.25) * Math.PI * 0.5) * (1 - v * 0.55) + 0.012 * Math.sin(u * 40) * v;
        const y = 0.5 + 0.09 * Math.sin(v * Math.PI * 0.8) - v * v * 0.72;
        const z = -0.0 - v * 0.42 + v * v * 0.1;
        return [a * w * 1.3, y + (1 - a * a) * 0.09 * (1 - v * 0.6), z - (1 - a * a) * 0.05 * v];
      }, [2, 4]), C.cape, { map: fine() ? clothTex() : undefined, outline: false, side: THREE.DoubleSide });
      m.userData.chain = bs;
      H.add(m);
    } else {
      // Полумесяц над челом, крылья-шипы по вискам
      H.add(part(this.moonGeo(0.36), C.trim, { pos: [0, 0.6, 0.1], rot: [-0.12, 0, 0], ...TR }));
      const g = new THREE.Mesh(G.ico(0.06, 0), this.mat);
      g.position.set(0, 0.36, 0.25);
      g.scale.set(0.75, 1.3, 0.6);
      H.add(g);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) H.add(part(plate('twWing', [[0, -0.03], [0.22, 0.02], [0.4, 0.13], [0.2, 0.075], [0, 0.04]], 0.02, 0.006), C.steel, { pos: [0.22 * s, 0.24 + i * 0.075, -0.05 - i * 0.02], rot: [0, s > 0 ? 0.95 : Math.PI - 0.95, (0.35 + i * 0.28) * 1], scale: [1 - i * 0.16, 1, 1], ...ST }));
    }
  }

  /** Оружие вдоль +y, ноль — под правой кистью, заточка — +x. */
  private buildWeapon(side: Side, C: Look, TR: object, LE: THREE.Texture | undefined) {
    const W = this.weapon;
    const F = (g: THREE.BufferGeometry, col: number) => W.add(part(g, col, { metal: 0.6, rough: 0.22, outline: false, vertexColors: true }));
    if (side === 'dawn') {
      const len = 1.95;
      const o: BladeSpec = {
        c: (u) => [0, 0.2 + u * len],
        wl: (u) => 0.125 * (1 - 0.22 * u) * (1 + 0.1 * Math.sin(u * Math.PI * 9) * (1 - u)) * (u > 0.84 ? 1 - Math.pow((u - 0.84) / 0.16, 1.5) : 1),
        wr: (u) => 0.125 * (1 - 0.22 * u) * (1 - 0.1 * Math.sin(u * Math.PI * 9) * (1 - u)) * (u > 0.84 ? 1 - Math.pow((u - 0.84) / 0.16, 1.5) : 1),
        th: 0.06, fuller: [0.05, 0.7, 0.06], tint: [1.05, 0.62, 0.18],
      };
      F(forged('twSword', o), 0xf4ead0);
      const ew = new THREE.Mesh(edgeWire('twSword', o, 'LR', 0.011), this.mat);
      W.add(ew);
      const rn = new THREE.Mesh(runeLine('twSwordR', 7, 0.42, 1.45, 0.03, 0.034), this.mat);
      W.add(rn);
      W.add(part(G.cyl(0.036, 0.04, 0.72, 12), C.leather, { pos: [0, -0.2, 0], map: LE, outline: false }));
      W.add(part(wrap(0.043, -0.52, 0.1, 11, 0.011), C.trim, { outline: false }));
      W.add(part(G.sphere(0.075, 14, 10), C.trim, { pos: [0, -0.6, 0], ...TR }));
      W.add(part(plate('twPom', Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; const q = i % 2 ? 0.075 : 0.125; return [Math.cos(a) * q, Math.sin(a) * q] as [number, number]; }), 0.03, 0.008), C.trim, { pos: [0, -0.6, 0], ...TR }));
      for (const s of [-1, 1]) {
        W.add(part(tube(`twQui${s}`, [[0, 0.17, 0], [0.18 * s, 0.17, 0], [0.34 * s, 0.24, 0], [0.42 * s, 0.38, 0]], 0.042, 0.014, 8, 18, 0.8), C.trim, TR));
        W.add(part(tube(`twQuj${s}`, [[0.2 * s, 0.17, 0], [0.31 * s, 0.13, 0], [0.36 * s, 0.03, 0]], 0.03, 0.006, 7, 10, 0.8), C.trim, TR));
      }
      W.add(part(block(0.2, 0.17, 0.12, 0.03), C.trim, { pos: [0, 0.17, 0], ...TR }));
      for (const z of [-1, 1]) {
        const g = new THREE.Mesh(G.sphere(0.05, 12, 9), this.mat);
        g.position.set(0, 0.17, 0.06 * z);
        g.scale.z = 0.5;
        W.add(g);
        W.add(part(plate('twLang', [[-0.05, 0], [0.05, 0], [0.03, 0.12], [0, 0.22], [-0.03, 0.12]], 0.014, 0.004), C.trim, { pos: [0, 0.25, z * 0.034], ...TR }));
      }
      // Пламя вдоль клинка
      for (let i = 0; i < 9; i++) {
        const f = new THREE.Mesh(G.cone(0.085 + (i % 3) * 0.012, 0.42, 7), glow(i % 3 === 2 ? 0xfff0a0 : i % 3 ? 0xffb030 : 0xff6a18, i % 3 === 2 ? 0.4 : 0.32));
        f.position.set((i % 2 ? 1 : -1) * 0.07, 0.45 + i * 0.19, 0);
        f.userData.y = f.position.y;
        W.add(f);
        this.flames.push(f);
      }
      this.mouth.position.set(0, 2.1, 0);
    } else {
      // Глефа: древко 2,3, полумесяц-лезвие и малый рог с обуха
      W.add(part(tube('twShaft', [[0, -1.35, 0], [0, 0, 0], [0, 1.05, 0]], 0.036, 0.04, 10, 10), 0x241d30, { rough: 0.5, outline: false }));
      for (const [a, b] of [[-0.8, -0.44], [-0.14, 0.16]]) W.add(part(wrap(0.042, a, b, 7, 0.011), C.cloth, { outline: false }));
      for (const y of [-1.2, -0.95, 0.35, 0.72]) W.add(part(G.torus(0.044, 0.016, Math.PI * 2, 6, 16), C.trim, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], ...TR }));
      W.add(part(plate('twButt', [[-0.03, 0], [0.03, 0], [0.055, -0.1], [0, -0.32], [-0.055, -0.1]], 0.04, 0.012), C.trim, { pos: [0, -1.33, 0], ...TR }));
      const R = 0.62;
      const main: BladeSpec = {
        // Дуга месяца от обуха через верх вперёд и вниз; выпуклая сторона — заточка
        c: (u) => { const a = Math.PI * 0.78 - u * Math.PI * 1.02; return [0.08 + Math.cos(a) * R * 0.72, 1.12 + Math.sin(a) * R]; },
        wl: (u) => 0.13 * Math.pow(Math.sin(Math.min(1, u * 0.92 + 0.08) * Math.PI), 0.8) + 0.002,
        wr: (u) => 0.055 * Math.pow(Math.sin(Math.min(1, u * 0.92 + 0.08) * Math.PI), 0.8) + 0.002,
        th: 0.055, blunt: true, bevel: 0.5, segs: 34, tint: [0.4, 0.26, 0.85],
      };
      F(forged('twMoonB', main), 0xc4cce8);
      W.add(new THREE.Mesh(edgeWire('twMoonB', main, 'L', 0.012, 0.03, 0.97), this.mat));
      const hook: BladeSpec = {
        c: (u) => { const a = Math.PI * 1.35 - u * 1.9; return [-0.2 + Math.cos(a) * 0.2, 1.0 + Math.sin(a) * 0.24]; },
        wl: (u) => 0.055 * (1 - Math.pow(u, 1.7)) + 0.001, wr: (u) => 0.035 * (1 - Math.pow(u, 1.7)) + 0.001, th: 0.04, bevel: 0.5,
      };
      F(forged('twMoonH', hook), 0x8a94b8);
      W.add(part(block(0.2, 0.3, 0.1, 0.03), C.trim, { pos: [0, 1.06, 0], ...TR }));
      for (const z of [-1, 1]) {
        const g = new THREE.Mesh(G.sphere(0.055, 12, 9), this.mat);
        g.position.set(0, 1.08, 0.05 * z);
        g.scale.z = 0.5;
        W.add(g);
      }
      W.add(part(plate('twSpike', [[-0.035, 0], [0.035, 0], [0.05, 0.12], [0, 0.42], [-0.05, 0.12]], 0.04, 0.014), C.steel, { pos: [0, 1.18, 0], ...TR }));
      // Лента на древке
      for (let i = 0; i < 7; i++) {
        const f = new THREE.Mesh(G.sphere(0.04 + (i % 3) * 0.014, 8, 6), glow(i % 2 ? 0xb890ff : 0x6a3ad8, 0.42));
        const a = Math.PI * 0.72 - (i / 6) * Math.PI * 0.9;
        f.position.set(0.08 + Math.cos(a) * 0.56, 1.12 + Math.sin(a) * 0.74, 0);
        f.userData.y = f.position.y;
        W.add(f);
        this.flames.push(f);
      }
      this.mouth.position.set(0.4, 1.6, 0);
    }
    // Кулаки на рукояти — дети оружия, чтобы пальцы обнимали древко; запястье приходит к ним
    for (const [y, s] of [[0, 1], [-this.gripGap, -1]] as const) {
      const f = part(gripShape(0.042, 2.05), C.leather, { map: LE, outline: false, pos: [0, y, 0] });
      const g = new THREE.Group();
      g.userData.anim = true;
      g.position.set(0, y, 0);
      f.position.set(0, 0, 0);
      g.add(f);
      for (let i = 0; i < 4; i++) g.add(part(G.sphere(0.034, 8, 6), C.steel2, { pos: [Math.cos(0.5) * 0.085, 0.07 - i * 0.046, Math.sin(0.5) * 0.085], scale: [1, 0.72, 1], metal: 0.7, rough: 0.35, outline: false }));
      g.userData.hand = s;
      W.add(g);
      this.fists.push(g);
    }
    W.add(this.mouth);
  }
  private fists: THREE.Group[] = [];

  reset() {
    this.root = null;
    this.px = NaN;
    this.vf = this.vs = this.mv = this.run = this.twist = this.downK = this.hot = 0;
    this.seqT = 9;
    this.cur = { ...this.base };
    this.dir.set(this.base.dx, this.base.dy, this.base.dz).normalize();
    this.last.copy(this.dir);
    // Выпавшее при гибели оружие — обратно в руки
    if (this.weapon.parent !== this.torso) this.torso.add(this.weapon);
    this.weapon.scale.setScalar(1);
    this.body.rotation.set(0, 0, 0);
  }

  private frame(): THREE.Object3D {
    if (this.root?.parent) return this.root;
    let r: THREE.Object3D = this.group;
    while (r.parent && !(r.parent as THREE.Scene).isScene) r = r.parent;
    return (this.root = r);
  }

  /** Поза → кости. mv — вес шага. */
  private apply(dt: number, dropped = false) {
    const c = this.cur;
    const B = this.body;
    // Ноги: шаг поверх стойки
    const hy: number[] = [];
    this.legs.forEach((L, i) => {
      const left = L.s < 0;
      gait(this.phase + (left ? 0 : Math.PI), this.mv, this.run, this.lp);
      const k = 1 - this.mv;
      const th = (left ? c.tl : c.tr) * k + this.lp.thigh;
      const kn = (left ? c.kl : c.kr) * k + this.lp.knee;
      // Согнутое вперёд бедро поднимает свою пластину, отведённое назад — чуть отпускает
      this.tassets[L.s < 0 ? 0 : 1].rotation.set(th < 0 ? th * 0.62 : th * 0.25, 0, 0);
      L.t.rotation.set(th, 0, L.s * (c.wide * (1 - this.mv * 0.75)));
      L.k.rotation.x = kn;
      const flat = -(th + kn);
      L.f.rotation.x = THREE.MathUtils.clamp(this.mv > 0.01 ? flat * k + this.lp.ankle * 1 : flat, -0.9, 0.75);
      // Опора — ступня или колено, что ниже
      hy[i] = Math.max(legHeight(th, kn, TL, SL) + FOOT * Math.cos(Math.max(0, th + kn - 0.8)), TL * Math.cos(th) + 0.15);
    });
    const bob = this.mv * (0.03 + 0.05 * this.run) * Math.abs(Math.sin(this.phase));
    B.position.set(0, Math.max(hy[0], hy[1]) + bob + c.y, 0);
    B.rotation.set(0, c.hips + this.twist + c.spin, 0);
    B.position.x = Math.sin(B.rotation.y) * c.fwd;
    B.position.z = Math.cos(B.rotation.y) * c.fwd;
    const sw = Math.sin(this.phase) * this.mv;
    const br = Math.sin(this.t * 1.8) * 0.014 * (1 + this.downK * 2.2);
    this.torso.rotation.set(c.lean + this.run * this.mv * 0.16 + br, c.yaw - this.twist * 0.8 + sw * 0.13, c.roll + Math.cos(this.phase) * this.mv * 0.035);
    this.head.rotation.set(c.head - c.lean * 0.75, c.look - sw * 0.1, -c.roll * 0.7);
    if (dropped) return;

    // Оружие: направление, кромка по ходу
    this.dir.set(c.dx, c.dy, c.dz).normalize();
    if (dt > 0) {
      this.v.copy(this.dir).sub(this.last).divideScalar(dt);
      const sp = this.v.length();
      if (sp > 2.2) this.edge.lerp(this.v.divideScalar(sp), 1 - Math.exp(-dt * Math.min(60, sp * 6)));
      else this.edge.lerp(this.w.set(0, -0.35, 1), 1 - Math.exp(-dt * 3));
      this.last.copy(this.dir);
    }
    this.edge.addScaledVector(this.dir, -this.edge.dot(this.dir));
    if (this.edge.lengthSq() < 1e-4) this.edge.set(this.dir.z, 0.01, -this.dir.x).addScaledVector(this.dir, -this.edge.dot(this.dir));
    this.edge.normalize();
    this.w.crossVectors(this.edge, this.dir);
    this.m.makeBasis(this.edge, this.dir, this.w);
    this.weapon.quaternion.setFromRotationMatrix(this.m);
    this.weapon.position.set(c.hx, c.hy, c.hz);
    // Руки к рукояти
    for (const A of this.arms) {
      const right = A.s > 0;
      const g = this.fists[right ? 0 : 1];
      this.v.set(c.hx, c.hy, c.hz);
      if (!right) {
        this.v.addScaledVector(this.dir, -this.gripGap);
        if (c.free > 0) this.v.lerp(this.w.set(c.lx, c.ly, c.lz), c.free);
      }
      this.pole.set(A.s * 0.9, -0.55, -0.55);
      solve2(A.a, A.e, UP, FORE, this.v, this.pole);
      // Кулак разворачивается тыльной стороной к предплечью
      A.e.updateWorldMatrix(true, false);
      this.torso.updateWorldMatrix(true, false);
      this.w.set(0, 0, 0).applyMatrix4(A.e.matrixWorld);
      this.weapon.updateWorldMatrix(true, false);
      this.w.applyMatrix4(this.m.copy(this.weapon.matrixWorld).invert());
      g.rotation.y = -Math.atan2(this.w.z, this.w.x);
      g.scale.setScalar(!right && c.free > 0.5 ? 0.001 : 1);
    }
  }

  update(dt: number, s: CreatureInput) {
    if (s.frozen) dt = 0;
    const r = this.frame();
    this.t += dt;
    const t = this.t;
    if (dt > 0) {
      const ok = !Number.isNaN(this.px) && Math.hypot(r.position.x - this.px, r.position.z - this.pz) < 4;
      const [dx, dz] = ok ? [r.position.x - this.px, r.position.z - this.pz] : [0, 0];
      this.px = r.position.x;
      this.pz = r.position.z;
      const [sn, cs] = [Math.sin(r.rotation.y), Math.cos(r.rotation.y)];
      this.vf = ease(this.vf, (dx * sn + dz * cs) / dt, 10, dt);
      this.vs = ease(this.vs, (dx * cs - dz * sn) / dt, 10, dt);
    }
    const act = s.act ?? '';
    const at = s.actT ?? 99;
    const K = act !== 'down' ? ACTS[act] : undefined;
    const busy = !!K && at < 2;
    const sp = Math.hypot(this.vf, this.vs);
    // Шаг: темп от скорости и длины шага
    const go = !busy && !s.down && sp > 0.25 && !s.stun;
    this.mv = ease(this.mv, go ? Math.min(1, sp / 1.8) : 0, 9, dt);
    this.run = ease(this.run, go ? THREE.MathUtils.clamp((sp - 2.4) / 3, 0, 1) : 0, 6, dt);
    const back = this.vf < -0.4 && Math.abs(this.vs) < -this.vf * 1.5;
    const A = 0.42 + 0.3 * this.run;
    this.phase += (dt * sp * Math.PI * 2 * (back ? -1 : 1)) / (4 * (TL + SL) * Math.sin(A) * 0.92);
    const tw = go ? THREE.MathUtils.clamp(Math.atan2(back ? -this.vs : this.vs, back ? -this.vf : this.vf), -0.95, 0.95) : 0;
    this.twist = ease(this.twist, tw, 7, dt);

    const T = this.tmp;
    let rate = 11;
    let hot = 0;
    const W = WIND[this.side];
    if (s.windup && !busy) {
      if (this.seqT > W) {
        this.seqT = 0;
        this.seqN = (s.n ?? 0) % 2;
      }
      this.seqT = Math.min(W - 0.03, this.seqT + dt);
    } else if (s.atk < 0.7) this.seqT = Math.max(this.seqT < W ? W : this.seqT, W + s.atk);
    else this.seqT = s.windup ? this.seqT : 9;
    let spin = 0;
    if (s.down) {
      Object.assign(T, this.base, KNEEL);
      T.lean += Math.sin(t * 1.8) * 0.03;
      rate = 6;
    } else if (busy) {
      sample(K!, this.base, at, T);
      rate = 34;
      spin = T.spin;
      hot = 1;
    } else if (s.stun) {
      Object.assign(T, this.base, { hx: 0.42, hy: 0.2, hz: 0.45, dx: 0.35, dy: -0.75, dz: 0.55, lean: 0.34 + Math.sin(t * 2.6) * 0.06, roll: Math.sin(t * 2.1) * 0.13, head: 0.35, look: Math.sin(t * 2.3) * 0.4, tl: -0.5, kl: 0.7, tr: 0.15, kr: 0.6, wide: 0.22 });
      rate = 8;
    } else if (this.seqT < 1.2) {
      sample(HITS[this.side][this.seqN], this.base, this.seqT, T);
      rate = 34;
      hot = this.seqT < W + 0.25 ? 0.7 : 0.2;
    } else {
      Object.assign(T, this.base);
      T.hy += Math.sin(t * 1.8) * 0.018 + Math.abs(Math.sin(this.phase)) * 0.04 * this.mv;
      T.look += Math.sin(t * 0.6) * 0.16 * (1 - this.mv);
      T.roll += Math.sin(t * 0.9) * 0.02;
      if (this.mv > 0.1) {
        // На ходу оружие отводится: меч — на плечо, глефа — вдоль тела назад
        const m = this.mv;
        const to = this.side === 'dawn' ? { hx: 0.4, hy: 0.62, hz: 0.42, dx: 0.3, dy: 0.72, dz: -0.55, yaw: 0.1 } : { hx: 0.5, hy: 0.3, hz: 0.22, dx: 0.35, dy: 0.3, dz: -0.85, yaw: 0.1 };
        for (const k in to) T[k] += (to[k as keyof typeof to] - T[k]) * m;
      }
    }
    const c = this.cur;
    if (dt > 0) for (const k in this.base) c[k] = ease(c[k], T[k], rate, dt);
    // Сальто и обороты — без отставания, иначе в конце он раскрутился бы назад
    c.spin = spin;
    this.apply(dt);
    this.lift = Math.max(0, c.y);
    this.downK = ease(this.downK, s.down ? 1 : 0, 3, dt);
    this.hot = ease(this.hot, hot, 8, dt);
    this.shine(1 - this.downK * 0.85);
    // Ткань: отстаёт от хода, взлетает в прыжке, закручивается в обороте
    const kneel = this.downK * 0.25;
    this.cloak.update(dt, Math.max(-0.2, this.vf * 0.2) + c.lean * 0.7 + Math.min(1.2, c.y * 0.35) - kneel * 0.2 + (spin ? 0.6 : 0), this.vs * 0.1 + (busy && act === 'waves' && at < 0.75 ? 0.9 : 0), 0.03);
    const thF = Math.min(this.legs[0].t.rotation.x, this.legs[1].t.rotation.x);
    this.tabard.update(dt, Math.min(0, thF * 1.1) + this.vf * 0.04, this.vs * 0.05, 0.02);
    this.plume?.update(dt, this.vf * 0.09 - c.head * 0.4 + c.y * 0.12, this.vs * 0.1, 0.05);
  }

  private shine(k: number) {
    const t = this.t;
    this.mat.emissiveIntensity = Math.max(0.05, (1.05 + Math.sin(t * 3) * 0.15 + this.hot * 1.3) * k);
    const e = 0.25 + 0.75 * k;
    this.eye.color.setHex(LOOK[this.side].hot).multiplyScalar(e);
    const dawn = this.side === 'dawn';
    this.flames.forEach((f, i) => {
      const w = 0.5 + 0.5 * Math.sin(t * (9 + (i % 4) * 2.3) + i * 1.9);
      const g = (0.62 + this.hot * 0.75) * k;
      if (dawn) {
        f.scale.set(g * (0.8 + w * 0.3), g * (0.7 + w * 0.65), g * 0.6);
        f.position.y = (f.userData.y as number) + w * 0.06;
        f.rotation.z = (i % 2 ? -1 : 1) * (0.16 + 0.1 * Math.sin(t * 7 + i));
      } else {
        f.scale.setScalar(Math.max(0.01, g * (0.6 + w * 0.9)));
        f.position.z = Math.sin(t * 4 + i) * 0.05;
      }
      f.visible = k > 0.05;
    });
    const hk = this.hot * k;
    this.halo.visible = hk > 0.04;
    this.halo.scale.setScalar(0.7 + hk * 0.5);
    this.halo.rotation.z = t * 0.7;
    (this.halo.material as THREE.MeshBasicMaterial).opacity = hk * 0.6;
  }

  /** Гибель: клинок падает из рук, рыцарь опускается на колени, замирает и заваливается вперёд; свет гаснет. */
  die(dt: number, d: number) {
    this.t += dt;
    const c = this.cur;
    const hit = ss(span(d, 0, 0.18)) * (1 - ss(span(d, 0.3, 0.55)));
    const kn = ss(span(d, 0.3, 0.75));
    const fall = Math.pow(span(d, 1.35, 1.85), 2);
    this.mv = ease(this.mv, 0, 10, dt);
    this.run = 0;
    const T: Partial<Pose> = { ...this.base, lean: -0.3 * hit + 0.12 * kn, head: -0.35 * hit + 0.4 * kn, roll: 0.1 * kn, yaw: 0.35 * hit, look: 0, hips: 0, spin: 0, y: 0, fwd: -0.15 * hit, tl: -0.36 * (1 - kn) + 0.1 * kn, kl: 0.36 + 1.25 * kn, tr: 0.2 * (1 - kn) + 0.02 * kn, kr: 0.22 + 1.42 * kn, wide: 0.15 };
    for (const k in this.base) c[k] = ease(c[k], (T as Pose)[k], 16, dt);
    c.spin = 0;
    this.twist = ease(this.twist, 0, 10, dt);
    this.apply(dt, true);
    // Руки повисают, при падении выставляются вперёд
    for (const A of this.arms) {
      const f = ss(span(d, 1.35, 1.75));
      A.a.quaternion.slerp(_q.setFromEuler(_e.set(-0.1 - f * 0.9 + hit * 0.7, 0, A.s * (0.22 + hit * 0.7 + f * 0.5))), 1 - Math.exp(-dt * 13));
      A.e.rotation.x += (-0.35 - f * 0.6 - A.e.rotation.x) * (1 - Math.exp(-dt * 13));
    }
    // Заваливается вперёд, вокруг коленей
    const h0 = this.body.position.y;
    const a = fall * 1.46;
    this.body.rotation.set(a, 0, fall * 0.12);
    if (fall > 0) {
      this.body.position.y = 0.2 + (h0 - 0.2) * Math.cos(a) + 0.2 * Math.sin(a);
      this.body.position.z += (h0 - 0.2) * Math.sin(a) * 0.55;
      for (const L of this.legs) L.k.rotation.x *= 1 - fall * 0.92;
    }
    // Оружие: падает рядом, звенит и ложится (в осях корпуса — считаем в осях группы)
    const w = this.weapon;
    if (w.parent !== this.group) {
      this.group.updateWorldMatrix(true, true);
      this.group.attach(w);
      for (const g of this.fists) g.scale.setScalar(0.001);
      this.wp.copy(w.position);
      this.wq.copy(w.quaternion);
    }
    const g = span(d, 0.2, 0.62);
    const bounce = d > 0.62 ? Math.max(0, Math.sin(span(d, 0.62, 0.86) * Math.PI)) * 0.1 : 0;
    this.v.set(0.95, 0.07, 0.35);
    w.position.lerpVectors(this.wp, this.v, ss(g));
    w.position.y = this.wp.y + (0.07 - this.wp.y) * g * g + bounce;
    _q.setFromEuler(_e.set(Math.PI / 2, 0, -0.35, 'YXZ'));
    w.quaternion.slerpQuaternions(this.wq, _q, ss(g));
    this.hot = 0;
    this.shine(Math.max(0, 1 - ss(span(d, 0.3, 1.6))));
    this.cloak.update(dt, -0.25 * kn + fall * 0.35, 0, 0.01);
    this.tabard.update(dt, 0.1, 0, 0);
    this.plume?.update(dt, 0.3 * kn, 0, 0.02);
    this.lift = 0;
  }
  private wp = new THREE.Vector3();
  private wq = new THREE.Quaternion();

  dispose() {
    this.mat.dispose();
    this.eye.dispose();
    this.halo.geometry.dispose();
    (this.halo.material as THREE.Material).dispose();
  }
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
