import * as THREE from 'three';
import type { ZoneSnap } from '@game/shared';
import { bake } from './bake';
import { CatBody } from './cat';
import type { Effects } from './effects';
import { easeOut, flatGeo, glowSprite, texMat } from './fxkit';
import { Gloom, enshade } from './gloom';
import { form } from './lookkit';
import { boneWeights, sculpt, type BoneLine, type Clay, type V3 } from './sculpt';
import { clawTex, lampTex } from './sigils';
import { softTex } from './textures';
import { part } from './toon';
import { M4, Q, R, S3, TAU, V, clamp01, eyeGeo, many, pick, pool, smooth, type FxZone, type Rate } from './umbrakit';

/**
 * Ночной зверь — кукла кукловода теней. Над полем висит огромная рука из тени, от пальцев к кошке тянутся светящиеся нитки: рука
 * дёрнула — кошка взвилась, упала — лапы ударили, отпустила — кукла осела и ушла в землю. Движения кукольные нарочно: поза берётся
 * сразу (кадры `POSE`), а тело догоняет её на пружинах — лапы болтаются, голова клюёт, хвост опаздывает.
 * Времена совпадают с симуляцией — shared/src/sim/umbra.ts: первый прыжок через `delay`, дальше каждые 0,75 с, приземление через 0,38 с.
 */

const LEAP = 0.38, STEP = 0.75;
/** Во сколько раз зверь больше кошки; насколько тело не долетает до цели — по ней бьют лапы. */
const SIZE = 4, SHORT = 1.25;
/** Высота каждого прыжка. */
const HIGH = [1.7, 2.1, 2.9];

// ================================================================ поза куклы

/** Корпус, грудь, шея, голова, хвост, уши, затем четыре лапы: бедро вперёд-назад, бедро вбок, колено, стопа. */
const BODY = ['y', 'pitch', 'roll', 'yaw', 'ch', 'tw', 'nk', 'ny', 'hd', 'hy', 'hz', 'tb', 'tc', 'ts', 'ear'] as const;
type Leg4 = [number, number, number, number];
type Pose = Partial<Record<(typeof BODY)[number], number>> & { f?: Leg4; fl?: Leg4; fr?: Leg4; h?: Leg4; hl?: Leg4; hr?: Leg4 };
const N = BODY.length + 16;
const flat = (p: Pose) => {
  const a = new Float32Array(N);
  BODY.forEach((k, i) => (a[i] = p[k] ?? 0));
  const legs = [p.fl ?? p.f, p.fr ?? p.f, p.hl ?? p.h, p.hr ?? p.h];
  legs.forEach((l, i) => l?.forEach((v, j) => (a[BODY.length + i * 4 + j] = v)));
  return a;
};
/** Знаки: `pitch`, `ch`, `nk`, `hd` > 0 — носом вниз; бедро < 0 — лапа вперёд; колено задних > 0 и передних < 0 — согнуто. */
const POSE = {
  /** Висит на нитках: голова и лапы болтаются, спина выгнута. */
  limp: flat({ pitch: -0.12, ch: 0.42, nk: 0.6, hd: 0.45, hz: 0.2, tb: -0.75, tc: -0.3, ear: 0.3, fl: [0.1, 0.05, -0.35, 0.75], fr: [-0.25, 0.05, -0.5, 0.85], hl: [-0.1, 0.05, 0.35, 0.1], hr: [0.2, 0.05, 0.5, 0.2] }),
  /** Припала: грудь у земли, зад поднят, уши прижаты. */
  crouch: flat({ y: -0.15, pitch: 0.26, ch: 0.06, nk: -0.52, hd: -0.1, tb: 0.95, tc: 0.1, ear: 0.55, f: [-0.55, 0.16, -0.75, 0.95], h: [-0.72, 0.16, 1.15, -0.55] }),
  /** Оттолкнулась: тело стрелой, передние лапы выброшены. */
  spring: flat({ pitch: -0.82, ch: -0.16, nk: 0.12, hd: 0.2, tb: -0.25, tc: -0.16, ear: 0.9, f: [-1.5, 0.12, -0.3, -0.25], h: [0.92, 0.06, 0.12, 0.5] }),
  /** Верхняя точка: лапы с когтями занесены над головой, задние поджаты. */
  claws: flat({ pitch: -0.5, ch: -0.24, nk: 0.3, hd: 0.25, tb: 0.5, tc: 0.25, ear: 0.9, f: [-2.35, 0.34, -0.7, -0.75], h: [-0.75, 0.2, 1.45, -0.6] }),
  /** Закрутилась на нитках: одна лапа отведена для размаха, другая поджата. */
  twirl: flat({ pitch: -0.35, roll: 0.5, ch: -0.1, tw: 0.55, nk: 0.1, ny: -0.5, tb: 0.9, tc: 0.35, ts: 0.5, ear: 0.9, fl: [-0.7, 0.1, -1.3, 0.8], fr: [-1.9, 0.95, -0.35, -0.6], h: [-0.6, 0.3, 1.2, -0.5] }),
  /** Повисла в вышине, выгнувшись назад: сейчас рука бросит её вниз. */
  hang: flat({ pitch: -1.02, ch: -0.36, nk: 0.35, hd: 0.35, tb: 0.3, tc: -0.3, ear: 0.9, fl: [-2.5, 0.4, -0.55, -0.8], fr: [-2.35, 0.5, -0.7, -0.8], hl: [0.25, 0.14, 0.5, 0.2], hr: [0.55, 0.14, 0.35, 0.3] }),
  /** Падает на врага: лапы вперёд, зад выше головы. */
  dive: flat({ pitch: 0.55, ch: 0.05, nk: -0.5, hd: -0.3, tb: 1.1, tc: 0.15, ear: 1, f: [-1.55, 0.24, -0.05, -0.35], h: [0.85, 0.12, 0.35, 0.3] }),
  /** Удар: лапы впечатаны, грудь ушла вниз. */
  slam: flat({ y: -0.13, pitch: 0.42, ch: 0.1, nk: -0.55, hd: -0.18, tb: 1.0, tc: 0.35, ear: 0.9, f: [-1.15, 0.36, 0.0, 0.1], h: [-0.35, 0.26, 0.9, -0.5] }),
  /** Размашистый удар одной лапой: корпус довернулся вслед за ней. */
  swipe: flat({ y: -0.11, pitch: 0.22, roll: -0.2, ch: 0.12, tw: -0.62, nk: -0.35, ny: 0.3, hd: -0.1, tb: 0.7, tc: 0.25, ts: -0.6, ear: 0.9, fl: [0.05, 0.3, -0.75, 0.6], fr: [-1.35, -0.75, -0.1, 0.2], h: [-0.4, 0.32, 0.95, -0.5] }),
  /** Поклон: рука вздёрнула куклу на задние лапы, передние повисли. */
  bow: flat({ y: 0.02, pitch: -1.12, ch: 0.2, nk: 0.95, hd: 0.75, hz: 0.1, tb: -0.1, tc: 0.15, ear: 0.2, fl: [-0.15, 0.02, -0.9, 0.9], fr: [-0.4, 0.02, -1.1, 1.0], h: [0.85, 0.12, 0.35, -0.1] }),
  /** Нитки отпущены: осела кучкой. */
  heap: flat({ y: -0.3, pitch: 0.1, roll: 0.35, ch: 0.25, tw: 0.2, nk: 0.65, hd: 0.3, hz: 0.4, tb: -0.5, tc: 0.0, ear: 0.4, fl: [-1.2, 0.5, -0.2, 0.3], fr: [-0.3, 0.9, -0.9, 0.4], hl: [-1.1, 0.5, 1.2, -0.4], hr: [0.7, 0.6, 0.4, 0.2] }),
};
type PoseId = keyof typeof POSE;
/** Упругость и затухание: корпус собран, лапы и голова болтаются, хвост ленив. */
const SPRING = Array.from({ length: N }, (_, i): [number, number] => {
  if (i < 4) return [34, 0.62];
  if (i < 6) return [30, 0.55];
  if (i < 11) return [25, 0.42];
  if (i < 14) return [17, 0.36];
  if (i < 15) return [30, 0.8];
  const j = (i - 15) % 4;
  return j < 2 ? [30, 0.5] : j === 2 ? [26, 0.4] : [22, 0.34];
});

/** Что и когда берёт кукла: от начала прыжка s. Пружинам нужно около 0,05 с, поэтому кадры чуть раньше событий. */
const LEAPS: [number, PoseId][][] = [
  [[-0.03, 'spring'], [0.12, 'claws'], [0.24, 'dive'], [0.34, 'slam'], [0.47, 'limp'], [0.55, 'crouch']],
  [[-0.03, 'spring'], [0.1, 'twirl'], [0.31, 'swipe'], [0.5, 'limp'], [0.57, 'crouch']],
  [[-0.05, 'spring'], [0.06, 'hang'], [0.23, 'dive'], [0.34, 'slam'], [0.56, 'bow'], [0.93, 'heap']],
];

// ================================================================ рука кукловода

const FINGERS: { at: V3; dir: V3; len: [number, number]; r: number }[] = [
  { at: [0.33, -0.04, 0.16], dir: [0.74, -0.1, 0.66], len: [0.3, 0.27], r: 0.088 },
  { at: [0.24, 0.0, 0.5], dir: [0.26, 0, 0.96], len: [0.34, 0.33], r: 0.076 },
  { at: [0.07, 0.02, 0.55], dir: [0.06, 0, 1], len: [0.38, 0.36], r: 0.079 },
  { at: [-0.1, 0.01, 0.52], dir: [-0.14, 0, 0.99], len: [0.35, 0.34], r: 0.075 },
  { at: [-0.26, -0.02, 0.44], dir: [-0.36, 0, 0.93], len: [0.28, 0.27], r: 0.064 },
];
const along = (a: V3, d: V3, k: number): V3 => {
  const l = Math.hypot(...d);
  return [a[0] + (d[0] / l) * k, a[1] + (d[1] / l) * k, a[2] + (d[2] / l) * k];
};
const HAND = (): Clay[] => {
  const l: Clay[] = [
    // Ладонь, костяшки, запястье
    { a: [0, 0, 0.3], s: [0.3, 0.115, 0.3] },
    { a: [0.2, 0.02, 0.46], b: [-0.2, 0.01, 0.42], r: 0.115, r2: 0.1, k: 0.08 },
    { a: [0.16, -0.03, 0.16], s: [0.17, 0.11, 0.2], rot: [0, 0.6, 0], k: 0.07 },
    { a: [0, 0, 0.12], b: [0, 0.02, -0.3], r: 0.165, r2: 0.15, k: 0.1 },
    // Раструб рукава
    { a: [0, 0.02, -0.34], b: [0, 0.04, -0.95], r: 0.27, r2: 0.36, k: 0.05 },
  ];
  // Складки и рваный край рукава
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU, c = Math.cos(a), s = Math.sin(a);
    l.push({ a: [c * 0.24, 0.02 + s * 0.24, -0.3 + 0.05 * Math.sin(i * 2.3)], b: [c * 0.35, 0.05 + s * 0.35, -0.95], r: 0.035, r2: 0.06, k: 0.06 });
  }
  for (const f of FINGERS) {
    const b = along(f.at, f.dir, f.len[0]), c = along(f.at, f.dir, f.len[0] + f.len[1]);
    l.push({ a: f.at, b, r: f.r, r2: f.r * 0.86, k: 0.05 }, { a: b, b: c, r: f.r * 0.9, r2: f.r * 0.6, k: 0.02 });
  }
  return l;
};

/** Рука над сценой: ладонью вниз, пальцы перебирают нитки. Начало координат — запястье. */
class PuppetHand {
  readonly root = new THREE.Group();
  readonly mat = new Gloom('night', { melt: -1 });
  private joints: { a: THREE.Group; b: THREE.Group; tip: THREE.Object3D; axis: THREE.Vector3 }[] = [];
  private v = new Float32Array(10);
  /** dry — только лепка, без склейки (заготовка форм). */
  constructor(k: number, dry = false) {
    const body = new THREE.Group();
    body.userData.anim = true;
    this.root.add(body);
    const rig: { bone: THREE.Object3D; line: BoneLine }[] = [{ bone: body, line: { p: [[0, 0, -0.9], [0, 0, 0.3]], r: 0.3 } }];
    for (const f of FINGERS) {
      const a = new THREE.Group(), b = new THREE.Group(), tip = new THREE.Object3D();
      a.userData.anim = b.userData.anim = true;
      a.position.set(...f.at);
      b.position.set(...along([0, 0, 0], f.dir, f.len[0]));
      tip.position.set(...along([0, 0, 0], f.dir, f.len[1] + f.r * 0.5));
      a.add(b);
      b.add(tip);
      body.add(a);
      const mid = along(f.at, f.dir, f.len[0]);
      rig.push({ bone: a, line: { p: [along(f.at, f.dir, 0.06), mid], r: f.r } }, { bone: b, line: { p: [mid, along(mid, f.dir, f.len[1])], r: f.r * 0.8 } });
      // Ось сгиба — поперёк пальца, лёжа в ладони
      this.joints.push({ a, b, tip, axis: new THREE.Vector3(f.dir[2], 0, -f.dir[0]).normalize() });
    }
    const m = part(sculpt('umHand', HAND, { cell: 0.034, col: 0xffffff, uv: 2, weights: boneWeights(rig.map((r) => r.line), 6) }), 0xffffff, { outline: false });
    m.userData.bones = rig.map((r) => r.bone);
    body.add(m);
    this.root.scale.setScalar(k);
    if (dry) return;
    bake(this.root);
    enshade(this.root, this.mat);
  }
  /** pull — насколько палец поднял свою нитку (0…1). */
  bend(pull: readonly number[], open: number, dt: number) {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    this.joints.forEach((j, i) => {
      const want = (1 - open) * (i ? 0.95 - pull[i] * 1.0 : 0.6 - pull[i] * 0.6) - open * 0.12;
      for (let q = 0; q < n; q++) {
        this.v[i + 5] += (30 * 30 * (want - this.v[i]) - 2 * 0.5 * 30 * this.v[i + 5]) * h;
        this.v[i] += this.v[i + 5] * h;
      }
      j.a.quaternion.setFromAxisAngle(j.axis, this.v[i] * 0.75);
      j.b.quaternion.setFromAxisAngle(j.axis, Math.max(-0.1, this.v[i] * 0.7 + 0.2 * (1 - open)));
    });
  }
  tip(i: number, out: THREE.Vector3) {
    return this.joints[i].tip.getWorldPosition(out);
  }
  dispose() {
    this.mat.dispose();
  }
}

// ================================================================ кошка-кукла

/** Кошка из тени: край тела подсвечен фонарём, глаза горят. */
class NightCat {
  readonly group = new THREE.Group();
  readonly mat = new Gloom('night', { melt: 0.14 });
  /** Темнота и взмах хвоста: счёт времени, виляние задом, дрожь. */
  wag = 0;
  private cat = new CatBody(undefined, true);
  private eyes: THREE.Mesh[] = [];
  private glow: THREE.Sprite[] = [];
  private x = new Float32Array(N);
  private v = new Float32Array(N);
  private goal = POSE.limp;
  private t = R() * 9;
  constructor() {
    this.group.add(this.cat.group);
    this.cat.group.scale.setScalar(SIZE);
    bake(this.group);
    enshade(this.group, this.mat);
    const iris = new THREE.MeshBasicMaterial({ color: 0xffb42a, transparent: true });
    for (const e of this.cat.eyes) {
      // Горящая миндалина со щелью
      const m = new THREE.Mesh(eyeGeo(), iris);
      m.position.z = 0.012;
      m.renderOrder = 4;
      const g = glowSprite(0xff9a20, 0.6, 0.6);
      g.position.set(0, 0, 0.02);
      g.scale.setScalar(0.15);
      e.add(m, g);
      this.eyes.push(m);
      this.glow.push(g);
    }
    this.x.set(POSE.limp);
  }
  /** Взять позу: kick — с каким рывком лапы и голову бросает вслед за телом. */
  take(id: PoseId, kick = 0) {
    this.goal = POSE[id];
    if (!kick) return;
    for (let i = 6; i < N; i++) this.v[i] += (R() - 0.5) * kick * (i > 14 ? 1 : 0.7);
  }
  show(op: number, erode: number, hot: number, lit: number) {
    this.mat.op = op;
    this.mat.erode = erode;
    this.mat.hot = hot;
    (this.eyes[0].material as THREE.MeshBasicMaterial).opacity = op * lit;
    for (const e of this.eyes) e.scale.y = Math.max(0.05, lit);
    for (const g of this.glow) g.material.opacity = op * lit * (0.5 + hot * 0.4);
  }
  update(dt: number) {
    this.t += dt;
    const { x, v, goal, t, cat } = this;
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < N; i++) {
      const [w, z] = SPRING[i];
      for (let q = 0; q < n; q++) {
        v[i] += (w * w * (goal[i] - x[i]) - 2 * z * w * v[i]) * h;
        x[i] += v[i] * h;
      }
    }
    const [y, pitch, roll, yaw, ch, tw, nk, ny, hd, hy, hz, tb, tc, ts, ear] = x;
    const wag = this.wag, wiggle = Math.sin(t * 27) * wag;
    // Вертится вокруг середины туловища, а не вокруг таза
    cat.pelvis.position.set(wiggle * 0.012, 0.42 + y + 0.15 * Math.sin(pitch), -0.05 - 0.15 * Math.cos(pitch));
    cat.pelvis.rotation.set(pitch, yaw + wiggle * 0.1, roll + wiggle * 0.07);
    cat.chest.rotation.set(ch, tw - wiggle * 0.08, 0);
    cat.neck.rotation.set(nk, ny, 0);
    cat.head.rotation.set(hd, hy, hz);
    cat.legs.forEach((l, i) => {
      const j = 15 + i * 4;
      l.hip.rotation.set(x[j], 0, l.side * x[j + 1]);
      l.knee.rotation.x = l.front ? Math.min(0.1, x[j + 2]) : Math.max(-0.1, x[j + 2]);
      l.foot.rotation.x = x[j + 3];
    });
    cat.tail.forEach((b, i) => b.rotation.set(i ? tc + Math.sin(t * 5 - i) * 0.05 : tb, ts * (i ? 0.5 : 0.7) + Math.sin(t * 9 - i * 0.8) * (0.12 + wag * 0.3), 0));
    cat.ears.forEach((e, i) => e.rotation.set(-ear * 0.6, 0, (i ? -1 : 1) * ear * 0.4));
  }
  /** Куда привязаны нитки: правая и левая передние лапы, темя, крестец, хвост. */
  knot(i: number, out: THREE.Vector3) {
    const c = this.cat;
    switch (i) {
      case 0: return out.set(0, -0.02, 0.01).applyMatrix4(c.legs[1].foot.matrixWorld);
      case 1: return out.set(0, -0.02, 0.01).applyMatrix4(c.legs[0].foot.matrixWorld);
      case 2: return out.set(0, 0.085, 0).applyMatrix4(c.head.matrixWorld);
      case 3: return out.set(0, 0.09, 0).applyMatrix4(c.pelvis.matrixWorld);
      default: return out.set(0, 0.1, -0.01).applyMatrix4(c.tail[3].matrixWorld);
    }
  }
  /** Склейку отпускает хозяин зоны (releaseBaked). */
  dispose() {
    this.mat.dispose();
    (this.eyes[0].material as THREE.Material).dispose();
  }
}

// ================================================================ зона

interface Stage { x: number; z: number; yaw: number; tx: number; tz: number }
/** Кошки на сцене: удары по земле (`catland`) рисуются по направлению своей. */
const CATS = new Set<Stage>();
const turnTo = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
/** Нитка: пять рёбер, одна форма на все звенья. */
const lineGeo = () => form('umLine', () => new THREE.CylinderGeometry(0.019, 0.019, 1, 5, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5));
/** Сажа театра: тёплая чернота. */
const SOOT = [0x120c12, 0x1e1822, 0x2a1c1a] as const;
const Z = new THREE.Vector3(0, 0, 1);
const [A, B, C, D] = [0, 1, 2, 3].map(() => new THREE.Vector3());

/** Ночной зверь: кукла поднимается из лужи тени, трижды прыгает туда, где врагов больше, кланяется и оседает обратно. */
export function catZone(z0: ZoneSnap, o: THREE.Group, r: number, rate: Rate): FxZone {
  const cat = new NightCat();
  const hand = new PuppetHand(1.55);
  const well = pool([0x040206, 0x1e120e, 0xe08a2a], r * 0.8, 0.06, { arms: 4 });
  // Фонарь театра: тёплое пятно с вырезанными звёздами и рыбками, под ним — тёмная сцена; кошку на земле держит мягкая тень
  const lamp = new THREE.Mesh(flatGeo, texMat(lampTex(), 0xffa338, 0, true));
  const stage = new THREE.Mesh(flatGeo, texMat(softTex(), 0x1a0c08, 0, false));
  const spot = new THREE.Mesh(flatGeo, texMat(softTex(), 0x05030a, 0, false));
  stage.position.y = 0.05;
  lamp.position.y = 0.075;
  spot.position.y = 0.085;
  stage.renderOrder = 1;
  lamp.renderOrder = 2;
  spot.renderOrder = 3;
  const SEG = 6;
  const silk = new THREE.MeshBasicMaterial({ color: 0xffb648, transparent: true, opacity: 0, depthWrite: false });
  const lines = many(lineGeo(), silk, 5 * SEG);
  lines.renderOrder = 5;
  o.add(stage, lamp, spot, well, cat.group, hand.root, lines);
  // Первый выход — боком к зрителю, мордой чуть на него: так видны и лапы, и глаза
  const face = (s: number) => s * (Math.PI / 2 - 0.42);
  const yaw0 = face(R() < 0.5 ? -1 : 1);
  const S: Stage = { x: z0.x - Math.sin(yaw0) * 3, z: z0.z - Math.cos(yaw0) * 3, yaw: yaw0, tx: z0.x, tz: z0.z };
  CATS.add(S);
  const from = { x: S.x, z: S.z, yaw: yaw0 }, to = { x: S.x, z: S.z, yaw: yaw0 };
  let n = 0, key = 0, was = 0, lx = S.x, lz = S.z, hx = S.x, hz = S.z, hy = 6, hr = 0, free = 0;
  const sag = new Float32Array(5).fill(0.3);
  const T = (i: number) => z0.delay + i * STEP;
  /** Высота куклы над землёй. */
  const high = (t: number) => {
    if (t < T(0)) return t < 0.24 ? -2.7 + 3.35 * easeOut(clamp01(t / 0.24)) : 0.65 * (1 - clamp01((t - 0.24) / 0.1) ** 2);
    const i = Math.min(2, Math.floor((t - T(0)) / STEP));
    const a = t - T(i), k = a / LEAP;
    if (k < 1) {
      if (i < 2) return HIGH[i] * 4 * k * (1 - k) * (1 + (0.5 - k) * 0.5);
      // Третий раз: вздёрнули, подержали, бросили
      return HIGH[2] * (k < 0.6 ? 1 - (1 - k / 0.6) ** 3 : 1 - ((k - 0.6) / 0.4) ** 2.2);
    }
    const b = a - LEAP;
    if (i < 2) return 0.34 * Math.max(0, Math.sin(clamp01((b - 0.06) / 0.17) * Math.PI));
    return 0.3 * smooth((b - 0.17) / 0.16) * (1 - clamp01((b - 0.52) / 0.1) ** 2);
  };
  return {
    fade: 0.6,
    update(dt, t, z, fx, life) {
      // Поза: следующий кадр, когда подошло время
      const plan: [number, PoseId][] = n ? LEAPS[n - 1] : [[0.27 - T(0), 'crouch']];
      const s = n ? T(n - 1) : T(0);
      if (key < plan.length && t - s >= plan[key][0]) cat.take(plan[key++][1], 9);
      if (n < 3 && t >= T(n) - 0.05 && (n === 0 || key >= plan.length)) {
        n++;
        key = 0;
      }
      // Начало прыжка: куда — говорит сервер; враг на месте — перелетает через него и разворачивается
      const i = Math.min(2, Math.floor((t - T(0)) / STEP)), a = t - T(Math.max(0, i));
      if (i >= 0 && was <= i) {
        was = i + 1;
        Object.assign(from, { x: S.x, z: S.z, yaw: S.yaw });
        S.tx = Infinity;
      }
      const k = i < 0 ? 0 : clamp01(a / LEAP);
      const fly = i >= 0 && k < 1;
      if (was && (k < 0.8 || S.tx === Infinity) && (S.tx !== z.x || S.tz !== z.z)) {
        S.tx = z.x;
        S.tz = z.z;
        const d = Math.hypot(z.x - from.x, z.z - from.z);
        to.yaw = was === 1 || d > 2.3 ? Math.atan2(z.x - from.x, z.z - from.z) : face(Math.sin(from.yaw) > 0 ? -1 : 1);
        to.x = z.x - Math.sin(to.yaw) * SHORT;
        to.z = z.z - Math.cos(to.yaw) * SHORT;
      }
      if (fly) {
        const q = i === 2 ? smooth(k * 1.15) : easeOut(k) * 0.5 + k * 0.5;
        S.x = from.x + (to.x - from.x) * q;
        S.z = from.z + (to.z - from.z) * q;
        S.yaw = turnTo(from.yaw, to.yaw, smooth(k * 1.25));
      } else if (i >= 0) Object.assign(S, { x: to.x, z: to.z, yaw: to.yaw });
      // Второй прыжок — полный оборот на нитках
      const spin = i === 1 && fly ? smooth(k * 1.1) * TAU * (Math.sin(to.yaw) > 0 ? -1 : 1) : 0;
      const out = 1 - life;
      const end = smooth((t - z.dur + 0.08) / 0.5);
      const y = high(t) - end * 1.7;
      const b = i >= 0 ? a - LEAP : -1;
      const land = b >= 0 ? Math.exp(-b * 11) : 0;
      const g = cat.group;
      g.position.set(S.x - o.position.x, y, S.z - o.position.z);
      g.rotation.y = S.yaw + spin - o.rotation.y;
      // Сжалась от удара, вытянулась в полёте
      const sq = land * 0.16 - (fly ? Math.sin(k * Math.PI) * 0.07 : 0);
      g.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
      const ready = i < 0 ? smooth((t - 0.28) / 0.08) : i < 2 && b > 0.2 ? smooth((b - 0.2) / 0.06) : 0;
      cat.wag = ready;
      const wake = smooth((t - 0.2) / 0.07) * (1 - smooth((t - z.dur + 0.1) / 0.12));
      const rise = smooth(t / 0.24);
      cat.show(Math.min(1, rise * 1.6) * (1 - out * 0.5), 0.1 + (1 - rise) * 0.3 + end * 0.55, 0.15 + (fly ? 0.3 : 0) + land * 0.9 + (1 - rise) * 0.5, wake);
      cat.update(dt);
      g.updateWorldMatrix(true, true);

      // Рука ведёт куклу: чуть раньше её вверх, раньше и вниз
      const lead = high(t + 0.07);
      const gone = smooth((t - z.dur + 0.16) / 0.5);
      const e1 = 1 - Math.exp(-dt * 16), e2 = 1 - Math.exp(-dt * 30);
      hx += (S.x - hx) * e1;
      hz += (S.z - hz) * e1;
      hy += (4.25 + Math.max(0, lead) * 1.05 - ready * 0.3 + (1 - rise) * 1.6 + gone * 2.2 - hy) * e2;
      hr += ((S.x - hx) * 0.35 - hr) * e1;
      const H = hand.root;
      H.position.set(hx - o.position.x - Math.sin(S.yaw) * 0.1, hy, hz - o.position.z - 0.95);
      H.rotation.set(0.5 + Math.sin(t * 3.1) * 0.04 + (lead - high(t)) * 0.16, 0.5 * Math.sin(S.yaw) - o.rotation.y, -hr + Math.sin(t * 2.3) * 0.05);
      const paw = (q: number) => (i === 1 && fly ? q : 1);
      const up = fly ? (k < 0.62 ? 1 : 0.1) : ready * (0.35 + 0.35 * Math.sin(t * 27)) + (i === 2 && b > 0.17 ? 0.8 : 0.25);
      hand.bend([up * paw(0.2), up * paw(1), fly ? up : 0.45 + ready * 0.3, ready * (0.6 - 0.4 * Math.sin(t * 27)) + (fly ? 0.7 : 0.15), 0.4 + 0.35 * Math.sin(t * 9)], gone, dt);
      hand.mat.op = 0.92 * rise * (1 - gone);
      hand.mat.erode = 0.06 + (1 - rise) * 0.4 + gone * 0.6;
      hand.mat.hot = 0.1 + land * 0.5;
      H.updateWorldMatrix(true, true);

      // Нитки: натянуты, пока тянет рука, и провисают, когда кукла упала
      free = gone;
      for (let j = 0; j < 5; j++) {
        hand.tip(j, A);
        cat.knot(j, B);
        // Отпущенная нитка падает вслед за куклой
        A.lerp(B, free * 0.8);
        o.worldToLocal(A);
        o.worldToLocal(B);
        const L = A.distanceTo(B);
        const slack = fly && k < 0.6 ? 0 : land * 0.8 + (fly ? 0.35 : 0.16);
        sag[j] += (slack * (0.7 + 0.3 * Math.sin(j * 2.1)) - sag[j]) * Math.min(1, dt * 22);
        const hum = Math.sin(t * 60 + j * 2) * 0.03 * (fly ? 1 : land);
        C.copy(A);
        for (let q = 0; q < SEG; q++) {
          const u = (q + 1) / SEG;
          D.lerpVectors(A, B, u);
          const w = 4 * u * (1 - u);
          D.y -= w * sag[j] * Math.min(1, L * 0.3);
          D.x += w * (Math.sin(j * 1.9 + t * 4) * sag[j] * 0.5 + hum);
          V.subVectors(D, C);
          const d = V.length() || 1e-3;
          lines.setMatrixAt(j * SEG + q, M4.compose(C, Q.setFromUnitVectors(Z, V.divideScalar(d)), S3.set(1, 1, d)));
          C.copy(D);
        }
      }
      lines.instanceMatrix.needsUpdate = true;
      silk.opacity = (0.5 + (fly ? 0.45 : 0) + land * 0.3) * rise * (1 - smooth(free * 1.6));

      // Лужа, из которой вынырнула, и свет фонаря
      lx += (S.x - lx) * (1 - Math.exp(-dt * 20));
      lz += (S.z - lz) * (1 - Math.exp(-dt * 20));
      const deep = Math.max(1 - smooth((t - 0.3) / 0.25), smooth((t - z.dur + 0.25) / 0.2));
      const [cx, cz] = [lx - o.position.x, lz - o.position.z];
      well.position.set(cx, well.position.y, cz);
      well.scale.setScalar(r * 0.85 * (0.35 + 0.65 * deep) * (0.5 + 0.5 * rise) * (1 - out * 0.6));
      well.material.op = 0.95 * deep * rise * life;
      well.rotation.y -= dt * 3.2;
      spot.position.set(cx, spot.position.y, cz);
      spot.rotation.y = S.yaw - o.rotation.y;
      const low = 1 + clamp01(y / 3) * 0.35;
      spot.scale.set(1.25 * low, 1, 2.1 * low);
      spot.material.opacity = (0.75 - clamp01(y / 3) * 0.35) * (1 - deep * 0.6) * rise * life;
      for (const m of [lamp, stage]) m.position.set((was ? S.tx : z.x) - o.position.x, m.position.y, (was ? S.tz : z.z) - o.position.z);
      const lit = easeOut(clamp01(t / 0.35));
      lamp.material.opacity = (0.4 + land * 0.4 + Math.sin(t * 19) * 0.03) * lit * life;
      lamp.scale.setScalar(r * 1.06 * (0.55 + 0.45 * lit));
      lamp.rotation.y += dt * 0.55;
      stage.scale.setScalar(r * 1.45);
      stage.material.opacity = 0.42 * lit * life;
      rate(dt, (fly ? 46 : 16) * life, () => {
        const q = R() * TAU, d = R() * (fly ? 0.9 : 1.4);
        const py = Math.max(0, y) + (fly ? 1.0 : 0.2);
        fx.puff({ shape: 'smoke', x: S.x + Math.sin(q) * d, y: py + R() * 0.8, z: S.z + Math.cos(q) * d, vy: 0.5 + R(), life: 0.35 + R() * 0.25, size: 0.45, grow: 0.5, color: pick(SOOT), alpha: 0.45, drag: 1.5, rot: R() * 6 });
        if (R() < 0.4) fx.glow({ shape: pick(['flame', 'spark']), x: S.x + Math.sin(q) * d, y: py + R(), z: S.z + Math.cos(q) * d, vy: 1 + R(), life: 0.5, size: 0.17, color: pick([0xffa23c, 0xffd88a, 0xff7a1c]) });
      });
    },
    dispose() {
      CATS.delete(S);
      lines.dispose();
      silk.dispose();
      cat.dispose();
      hand.dispose();
    },
  };
}

// ================================================================ разовые эффекты

/** Толчок и приземление. Сама кошка — в зоне, здесь только земля и воздух. */
export function catFx(E: Effects, e: { k: string; x: number; z: number; fx?: number; fz?: number; r?: number; rot?: number }) {
  const { x, z } = e;
  const r = e.r ?? 3;
  let cat: Stage | null = null;
  for (const c of CATS) if (!cat || Math.hypot(c.tx - x, c.tz - z) < Math.hypot(cat.tx - x, cat.tz - z)) cat = c;
  if (e.k === 'catleap') {
    const [x0, z0] = cat ? [cat.x, cat.z] : [e.fx ?? x, e.fz ?? z];
    for (let i = 0; i < 9; i++) {
      const q = R() * TAU, v = 1.5 + R() * 2.5;
      E.fx.puff({ shape: 'smoke', x: x0 + Math.sin(q) * 0.6, y: 0.2, z: z0 + Math.cos(q) * 0.6, vx: Math.sin(q) * v, vy: 0.4 + R(), vz: Math.cos(q) * v, life: 0.35 + R() * 0.3, size: 0.55, grow: 0.8, color: pick(SOOT), alpha: 0.5, drag: 2.6, rot: R() * 6 });
    }
    return;
  }
  const n = e.rot ?? 1;
  const big = n >= 3;
  const a = cat ? cat.yaw : R() * TAU;
  E.wall(x, z, r * (big ? 1.25 : 1.02), big ? 2 : 1.2, 'lantern', 0.42, { op: 0.75 });
  E.ring(x, z, r * 1.1, 'lantern', 0.42, 0.11, 0.25, 0.9);
  E.cracks(x, z, r * (big ? 0.95 : 0.7), 0xff9a30, 0.9);
  const [s, c] = [Math.sin(a), Math.cos(a)];
  // Экранный наклон размаха: кошка бьёт по ходу прыжка
  const roll = -s * 0.55;
  if (n === 2) {
    // Размашистый удар одной лапой: борозды поперёк и серп вдогонку
    claws(E, x, z, a + Math.PI / 2, r * 0.85);
    swipe(E, x, 1.35, z, s > 0 ? -1.1 : 1.1, 2.3, 0);
    E.arc(x - s * 1.1, 0.9, z - c * 1.1, a, { r: 2.9, w: 0.26, theta: 2.5, color: 0xffb84a, sweep: 2.2, dur: 0.3, tilt: 0.1, dir: 1 });
  } else {
    // Обе лапы сверху: два ряда борозд вдоль удара
    for (const q of big ? [-1, 0, 1] : [-1, 1]) claws(E, x + c * q * r * 0.3, z - s * q * r * 0.3, a + q * 0.18, r * (big ? 0.72 : 0.6));
    swipe(E, x, 1.5, z, roll + 0.42, big ? 2.7 : 1.9, 0);
    swipe(E, x, 1.5, z, roll - 0.42, big ? 2.7 : 1.9, 0.045);
  }
  // Летят клочки чёрной бумаги — театр всё-таки бумажный
  for (let i = 0; i < (big ? 30 : 18); i++) {
    const q = R() * TAU, v = 2 + R() * 4.5;
    E.fx.puff({ shape: pick(['star', 'splint', 'splint']), x: x + Math.sin(q) * 0.6, y: 0.4, z: z + Math.cos(q) * 0.6, vx: Math.sin(q) * v, vy: 3 + R() * 4, vz: Math.cos(q) * v, life: 0.9 + R() * 0.7, size: 0.2 + R() * 0.16, color: pick([0x120c12, 0x1e1822, 0x2a1a14, 0xffa23c]), gravity: 7, drag: 1.6, spin: (R() - 0.5) * 16, rot: R() * 6 });
  }
  E.light(x, 1.4, z, 0xffa040, big ? 26 : 16, 8, 0.35);
  E.fx.burst(x, 0.3, z, { n: big ? 26 : 15, speed: 6.5, up: 4, life: 0.6, size: 0.19, colors: [0xffa23c, 0xffe0a0, 0xff7a1c], gravity: 9, shape: 'spark' });
  for (let i = 0; i < (big ? 16 : 10); i++) {
    const q = R() * TAU, v = 2.5 + R() * 3;
    E.fx.puff({ shape: 'smoke', x: x + Math.sin(q), y: 0.25, z: z + Math.cos(q), vx: Math.sin(q) * v, vy: 0.5 + R() * 1.4, vz: Math.cos(q) * v, life: 0.5 + R() * 0.4, size: 0.7 + R() * 0.5, grow: 0.9, color: pick(SOOT), alpha: 0.6, drag: 2.4, spin: (R() - 0.5) * 3, rot: R() * 6 });
  }
  E.rattle(big ? 0.55 : 0.32, x, z);
}

/** След когтей в воздухе: четыре рваные полосы сверху вниз, лицом к камере (она всегда смотрит с +z). */
function swipe(E: Effects, x: number, y: number, z: number, roll: number, len: number, delay: number) {
  for (const [col, add, op, k0] of [[0x140804, false, 0.75, 1.07], [0xffae42, true, 1, 1]] as const) {
    const o = new THREE.Group();
    const m = new THREE.Mesh(flatGeo, texMat(clawTex(), col, 0, add));
    o.position.set(x, y, z);
    o.rotation.set(0.72, 0, 0);
    // Плоскость земли поднята к зрителю; roll — поворот в ней
    m.rotation.y = roll;
    m.renderOrder = add ? 7 : 6;
    o.add(m);
    E.add(o, 0.34 + delay, (q) => {
      const k = clamp01((q * (0.34 + delay) - delay) / 0.34);
      const g = easeOut(clamp01(k / 0.3));
      m.scale.set(len * k0 * 0.8, 1, len * k0 * (0.15 + 0.85 * g));
      m.position.z = (g - 1) * len * 0.7;
      m.material.opacity = k <= 0 ? 0 : op * (add ? Math.pow(1 - k, 1.3) : Math.min(1, (1 - k) * 2));
    });
  }
}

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

/** Лепка зверя и руки — заранее, порциями (rehearse.ts). */
export const catForms = () => {
  new CatBody(undefined, true);
  new PuppetHand(1, true);
};
