import * as THREE from 'three';
import { G, glow, part } from './toon';
import { furTex, hideTex } from './textures';
import { fine, finest } from './details';
import { lathe, tube } from './forge';
import { LEG_ANG, SPIDER_EYES, abdomenFur, chinFur, legFur, spiderAbdomen, spiderCarapace, spiderClutch, spiderFemur, spiderHead, spiderJaw, spiderPalp, spiderShin, waistFur } from './arachnid';
import { beastEye, horn } from './sculpt';
import { ease, solve2, span, ss } from './rigik';
import type { Creature, CreatureInput } from './dragons';

/**
 * Паучиха-матка (босс 4-й волны), её паучки и кладки. Лапы — не «качающиеся палки»: каждая ступня стоит на земле в мировых
 * координатах и переступает, когда тело ушло от неё далеко, — поэтому бег, развороты и броски не скользят.
 */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const CHITIN = 0x3e3050;
const VENOM = 0x9dff4a;

interface SpiderLeg {
  hip: THREE.Group;
  knee: THREE.Group;
  side: number;
  /** 0 — передняя … 3 — задняя. */
  i: number;
  /** Где ступня стоит в покое (оси тела, y — земля). */
  home: THREE.Vector3;
  foot: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Ход шага 0..1 (1 — стоит). */
  k: number;
  lift: number;
  group: number;
}

/** Брюшко: середина и полудлина. */
const AB = { rz: 1.24, cz: -1.12 };

export class SpiderModel implements Creature {
  readonly group = new THREE.Group();
  readonly mouth = new THREE.Object3D();
  /** Кончик брюшка: отсюда паутина. */
  readonly spinner = new THREE.Object3D();
  readonly dieRoll = 0;
  readonly dieLand = 0.72;
  readonly entry = 'thread';
  private body = new THREE.Group();
  private abd = new THREE.Group();
  private abdPulse = new THREE.Group();
  private head = new THREE.Group();
  private jaws: THREE.Group[] = [];
  private palps: THREE.Group[] = [];
  private legs: SpiderLeg[] = [];
  private silk: THREE.Mesh;
  private t = Math.random() * 10;
  private L1: number;
  private L2: number;
  private y = 1.05;
  private pitch = 0;
  private roll = 0;
  private fwd = 0;
  private abX = 0.12;
  private jaw = 0;
  private rear = 0;
  private air = 0;
  private vx = 0;
  private vz = 0;
  private px = NaN;
  private pz = 0;
  private yaw = 0;
  private yawV = 0;
  private ready = false;
  private root: THREE.Object3D | null = null;
  private m4 = new THREE.Matrix4();
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private pole = new THREE.Vector3();
  /** Высота, на которую поднялась по нити (движок гасит тень). */
  lift = 0;

  constructor(private mini = false) {
    const k = mini ? 0.3 : 1;
    this.group.scale.setScalar(k);
    this.L1 = 1.5;
    this.L2 = 2.15;
    const rich = fine() && !mini;
    const map = fine() ? furTex() : undefined;
    const skin = fine() ? hideTex() : undefined;
    for (const o of [this.body, this.abd, this.abdPulse, this.head]) o.userData.anim = true;
    this.group.add(this.body);
    const B = this.body;
    const shell = { map: skin, rough: 0.36, outline: false as const };
    // Головогрудь: щит с бороздами, основания лап
    B.add(part(spiderCarapace(mini), 0xffffff, shell));
    // Корона матки: загнутые рога по краю карапакса
    if (!mini) {
      const horns: [number, number, number][] = [[0, 0.62, 0.05], [0.34, 0.5, 0.22], [-0.34, 0.5, 0.22], [0.52, 0.34, 0.5], [-0.52, 0.34, 0.5]];
      horns.forEach(([x, h, tilt], i) => {
        const z = i === 0 ? -0.12 : i < 3 ? -0.05 : 0.12;
        const y0 = 0.42 - Math.abs(x) * 0.35;
        B.add(part(horn(`spHorn|${i}`, [[x, y0 - 0.06, z], [x * 1.18, y0 + h * 0.5, z - 0.16], [x * 1.15 + Math.sign(x) * tilt * 0.12, y0 + h, z - 0.02]], 0.085, 0.006, { rings: 7, ridge: 0.12, seg: 18, round: 12, base: 0x6a3a26, tip: 0x181020 }), 0xffffff, { rough: 0.3, outline: false }));
      });
    }
    // Голова: восемь глаз, хелицеры с клыками, щупики
    this.head.position.set(0, 0.02, 0.62);
    B.add(this.head);
    const H = this.head;
    H.add(part(spiderHead(mini), 0xffffff, shell));
    SPIDER_EYES.forEach(([x, y, z, r], i) => {
      for (const s of [-1, 1]) {
        const e = part(beastEye(r, i ? 0x4f9a14 : 0x6cc01c, i ? 0xd8ff80 : 0xe6ff90, { slit: i === 0, glow: 1.55, white: 0x0e1406, pupil: i ? 0 : 0.36 }), 0xffffff, { rough: 0.06, outline: false });
        e.position.set(x * s, y, z);
        e.rotation.set(-0.12 - (y - 0.13) * 1.6, Math.atan2(x, z) * s * 0.75, 0);
        H.add(e);
      }
    });
    for (const s of [-1, 1]) {
      const j = new THREE.Group();
      j.userData.anim = true;
      j.position.set(0.15 * s, -0.06, 0.3);
      j.add(part(spiderJaw(s, mini), 0xffffff, { map, rough: 0.42, outline: false }));
      j.add(part(horn(`spFang|${s}`, [[0, -0.27, 0.12], [0.03 * s, -0.46, 0.18], [0, -0.6, 0.13], [-0.05 * s, -0.7, 0.02]], 0.066, 0.004, { seg: 16, round: 10, base: 0x5a1a1c, tip: 0x0c080e }), 0xffffff, { rough: 0.14, outline: false }));
      // Капля яда на клыке
      const drop = new THREE.Mesh(G.sphere(0.034, 8, 6), new THREE.MeshStandardMaterial({ color: 0x2a4408, emissive: VENOM, emissiveIntensity: 1.2, roughness: 0.1 }));
      drop.position.set(-0.05 * s, -0.715, 0.02);
      drop.scale.y = 1.5;
      j.add(drop);
      H.add(j);
      this.jaws.push(j);
      const p = new THREE.Group();
      p.userData.anim = true;
      p.position.set(0.34 * s, -0.08, 0.26);
      p.add(part(spiderPalp(s, mini), 0xffffff, { map, rough: 0.5, outline: false }));
      H.add(p);
      this.palps.push(p);
    }
    if (rich) H.add(part(chinFur(), 0xffffff, { rough: 0.6, outline: false }));
    this.mouth.position.set(0, -0.35, 0.5);
    H.add(this.mouth);

    // Брюшко: мохнатая груша на тонкой талии, по спине — огненный узор
    this.abd.position.set(0, 0.06, -0.62);
    B.add(this.abd);
    this.abd.add(part(G.sphere(0.17, 10, 8), CHITIN, { rough: 0.3, outline: false }));
    this.abd.add(this.abdPulse);
    const A = this.abdPulse;
    A.add(part(spiderAbdomen(mini), 0xffffff, { map, rough: 0.5, outline: false }));
    // Шипы вдоль хребта
    if (!mini)
      for (let i = 0; i < 5; i++) {
        const z = -0.72 - i * 0.29, y = 0.6 + Math.sin(0.55 + i * 0.52) * 0.26;
        A.add(part(horn(`spSpine|${i}`, [[0, -0.07, 0.02], [0, 0.13 - i * 0.012, -0.05], [0, 0.22 - i * 0.025, -0.2]], 0.058 - i * 0.005, 0.004, { rings: 4, ridge: 0.1, seg: 12, round: 9, base: 0x7a3a1c, tip: 0x181020 }), 0xffffff, { pos: [0, y, z], rough: 0.3, outline: false }));
      }
    this.spinner.position.set(0, 0, AB.cz - AB.rz - 0.2);
    A.add(this.spinner);
    if (rich) {
      A.add(part(abdomenFur(finest() ? 2800 : 1400), 0xffffff, { rough: 0.62, outline: false }));
      B.add(part(waistFur(finest() ? 150 : 90), 0xffffff, { rough: 0.62, outline: false }));
      // Гроздь яиц в шёлке под брюшком
      A.add(part(spiderClutch(), 0xffffff, { pos: [0, -0.8, AB.cz - 0.12], rough: 0.5, outline: false }));
    }

    // Лапы: 4 пары. Бедро вверх и наружу, голень дугой вниз, на конце коготь
    const ang = LEG_ANG;
    const reach = [2.35, 2.2, 2.2, 2.55];
    for (let i = 0; i < 4; i++)
      for (const s of [-1, 1]) {
        const hip = new THREE.Group();
        const knee = new THREE.Group();
        hip.userData.anim = knee.userData.anim = true;
        hip.position.set(Math.sin(ang[i]) * 0.62 * s, -0.04, Math.cos(ang[i]) * 0.66);
        knee.position.y = -this.L1;
        hip.add(knee);
        B.add(hip);
        const fr = i === 0 ? 1.12 : 1;
        hip.add(part(spiderFemur(this.L1, fr, mini), 0xffffff, { map, rough: 0.46, outline: false }));
        knee.add(part(spiderShin(this.L2, mini), 0xffffff, shell));
        if (!mini)
          // Два когтя на конце лапки
          for (const c of [-1, 1]) knee.add(part(horn(`spClaw|${c}`, [[0.008 * c, -this.L2 + 0.05, 0], [0.024 * c, -this.L2 - 0.01, 0.07], [0.034 * c, -this.L2 - 0.055, 0.17]], 0.024, 0.003, { seg: 9, round: 7, base: 0x3a2030, tip: 0x0c080e }), 0xffffff, { rough: 0.2, outline: false }));
        if (rich) {
          hip.add(part(legFur(0, this.L1, finest() ? 130 : 80), 0xffffff, { rough: 0.6, outline: false }));
          knee.add(part(legFur(1, this.L2, finest() ? 150 : 90), 0xffffff, { rough: 0.6, outline: false }));
        }
        const home = V(Math.sin(ang[i]) * reach[i] * s, 0, Math.cos(ang[i]) * reach[i] + (i === 3 ? 0.1 : 0));
        this.legs.push({ hip, knee, side: s, i, home, foot: V(0, 0, 0), from: V(0, 0, 0), to: V(0, 0, 0), k: 1, lift: 0.4, group: (i + (s > 0 ? 1 : 0)) % 2 });
      }

    // Нить, по которой поднимается к небу
    this.silk = new THREE.Mesh(G.cyl(0.035, 0.035, 1, 5), glow(0xe8f4ff, 0.75, false));
    this.silk.visible = false;
    this.group.add(this.silk);
    this.body.position.y = this.y;
  }

  /** Куда повёрнут и где стоит моб (корень модели в сцене). */
  private frame(): THREE.Object3D {
    if (this.root?.parent) return this.root;
    let r: THREE.Object3D = this.group;
    while (r.parent && !(r.parent as THREE.Scene).isScene) r = r.parent;
    return (this.root = r);
  }

  private toWorld(p: THREE.Vector3, out: THREE.Vector3) {
    const r = this.root!;
    const k = this.group.scale.x;
    const [s, c] = [Math.sin(r.rotation.y), Math.cos(r.rotation.y)];
    return out.set(r.position.x + (p.x * c + p.z * s) * k, p.y * k, r.position.z + (-p.x * s + p.z * c) * k);
  }
  private toLocal(p: THREE.Vector3, out: THREE.Vector3) {
    const r = this.root!;
    const k = 1 / this.group.scale.x;
    const [s, c] = [Math.sin(r.rotation.y), Math.cos(r.rotation.y)];
    const [x, z] = [p.x - r.position.x, p.z - r.position.z];
    return out.set((x * c - z * s) * k, p.y * k, (x * s + z * c) * k);
  }

  reset() {
    this.ready = false;
    this.root = null;
    this.px = NaN;
    this.lift = this.air = this.rear = this.fwd = this.pitch = this.roll = 0;
    this.vx = this.vz = this.yawV = 0;
    this.y = 1.05;
    this.silk.visible = false;
  }

  /** Переставить все ступни под тело (появление, приземление, перенос). */
  private plant() {
    for (const l of this.legs) {
      this.toWorld(l.home, l.foot);
      l.k = 1;
    }
    this.ready = true;
  }

  private pose(o: { free?: (l: SpiderLeg, out: THREE.Vector3) => number }) {
    const B = this.body;
    B.position.set(0, this.y + this.lift / this.group.scale.x, this.fwd);
    B.rotation.set(this.pitch, 0, this.roll);
    B.updateMatrix();
    this.m4.copy(B.matrix).invert();
    for (const l of this.legs) {
      this.toLocal(l.foot, this.v1);
      this.v1.applyMatrix4(this.m4);
      const w = o.free ? o.free(l, this.v2) : 0;
      if (w > 0) this.v1.lerp(this.v2, w);
      // Колено — вверх и наружу
      this.pole.set(l.hip.position.x * 0.55, 1.5, l.hip.position.z * 0.55);
      solve2(l.hip, l.knee, this.L1, this.L2, this.v1, this.pole);
    }
  }

  /** Шаг: ступня, от которой тело ушло, переносится вперёд по ходу; соседние лапы не поднимаются разом. */
  private step(dt: number, speed: number) {
    const k = this.group.scale.x;
    const busy = [0, 0];
    for (const l of this.legs) if (l.k < 0.75) busy[l.group]++;
    const lim = (0.42 + Math.min(0.55, speed * 0.13)) * (this.mini ? 1 : 1);
    const dur = THREE.MathUtils.clamp(0.24 - speed * 0.02, 0.11, 0.24);
    for (const l of this.legs) {
      this.toWorld(l.home, this.v1);
      // Ступни ставятся с упреждением — на полшага вперёд, и чуть забегают при повороте
      const lead = l.k < 1 ? 0 : 0;
      this.v1.x += this.vx * (0.17 + lead);
      this.v1.z += this.vz * (0.17 + lead);
      if (l.k >= 1) {
        const off = Math.hypot(this.v1.x - l.foot.x, this.v1.z - l.foot.z) / k;
        if (off > 4) l.foot.copy(this.v1).setY(0);
        else if (off > lim && (busy[1 - l.group] === 0 || off > lim * 2.1)) {
          l.k = 0;
          l.from.copy(l.foot);
          l.lift = Math.min(0.62, 0.28 + off * 0.22) * k;
          busy[l.group]++;
        }
      }
      if (l.k < 1) {
        l.k = Math.min(1, l.k + dt / dur);
        l.to.copy(this.v1).setY(0);
        const e = ss(l.k);
        l.foot.lerpVectors(l.from, l.to, e);
        l.foot.y = Math.sin(l.k * Math.PI) * l.lift;
      }
    }
  }

  update(dt: number, s: CreatureInput) {
    const r = this.frame();
    if (s.frozen) dt = 0;
    this.t += dt;
    const t = this.t;
    if (!this.ready) this.plant();
    // Скорость корпуса по миру — от неё упреждение шага и наклон
    if (dt > 0) {
      const jump = !Number.isNaN(this.px) && Math.hypot(r.position.x - this.px, r.position.z - this.pz) > 3;
      if (jump) this.plant();
      const [vx, vz] = Number.isNaN(this.px) || jump ? [0, 0] : [(r.position.x - this.px) / dt, (r.position.z - this.pz) / dt];
      this.vx = ease(this.vx, vx, 14, dt);
      this.vz = ease(this.vz, vz, 14, dt);
      this.px = r.position.x;
      this.pz = r.position.z;
      let dy = r.rotation.y - this.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.yaw = r.rotation.y;
      this.yawV = ease(this.yawV, dy / dt, 10, dt);
    }
    const speed = Math.hypot(this.vx, this.vz) / this.group.scale.x;
    const at = s.act === undefined ? 99 : (s.actT ?? 99);
    const act = s.act ?? '';

    // Цели позы
    let y = 1.05 + Math.sin(t * 1.9) * 0.035 + (speed > 0.6 ? Math.sin(t * 17) * 0.02 : 0);
    let pitch = speed > 0.6 ? 0.05 : Math.sin(t * 0.9) * 0.015;
    let roll = THREE.MathUtils.clamp(-this.yawV * 0.05, -0.12, 0.12);
    let fwd = 0;
    let abX = 0.1 + Math.sin(t * 1.4) * 0.04;
    let jaw = 0.12 + Math.max(0, Math.sin(t * 2.7)) * 0.14;
    let rear = 0;
    let rate = 9;
    let lift = 0;
    let pulse = 0;
    let curl = 0;
    let spread = 0;
    if (act === 'web') {
      // Брюшко поднимается над головой, как жало скорпиона, и выстреливает паутиной
      const up = ss(span(at, 0, 0.55));
      const kick = at > 0.74 ? Math.exp(-(at - 0.74) * 9) : 0;
      const back = ss(span(at, 0.85, 1.15));
      abX = 0.1 + (2.05 * up - kick * 0.35) * (1 - back);
      pitch = 0.16 * up * (1 - back) - kick * 0.12;
      y = 1.05 + 0.28 * up * (1 - back);
      jaw = 0.5 * up;
      pulse = at < 0.74 ? up * 0.1 * Math.sin(at * 40) : kick * 0.16;
      rate = 16;
    } else if (act === 'eggs') {
      // Приседает, прижимает брюшко к земле, по нему идут волны
      const dn = ss(span(at, 0, 0.35)) * (1 - ss(span(at, 1.25, 1.6)));
      y = 1.05 - 0.2 * dn;
      pitch = -0.3 * dn;
      abX = 0.1 - 0.25 * dn + Math.sin(at * 15) * 0.05 * dn;
      pulse = Math.sin(at * 15) * 0.12 * dn;
      jaw = 0.45 * dn;
      rear = 0.35 * dn;
      rate = 14;
    } else if (act === 'leap') {
      if (at < 0.42) {
        // Присела, пружинит
        const c = ss(span(at, 0, 0.34));
        y = 1.05 - 0.45 * c;
        pitch = -0.12 * c;
        spread = 0.35 * c;
        rate = 16;
      } else if (at < 2.62) {
        const u = span(at, 0.42, 0.95);
        lift = u * u * (2.2 - 1.2 * u) * 17;
        curl = ss(u * 2.2);
        pitch = -0.7 * ss(u * 2);
        abX = 0.6;
        rate = 30;
      } else {
        const u = span(at, 2.74, 3.08);
        lift = (1 - u * u) * 17;
        curl = 1 - ss(u * 1.6);
        spread = ss(u) * 0.6;
        y = 1.05 - 0.42 * Math.exp(-Math.max(0, at - 3.08) * 9) * (at > 3.08 ? 1 : 0);
        abX = at > 3.08 ? -0.1 : 0.7;
        jaw = 0.7;
        rate = 30;
      }
    } else if (s.stun) {
      y = 0.86 + Math.sin(t * 5) * 0.05;
      roll = Math.sin(t * 4.1) * 0.13;
      pitch = 0.12 + Math.sin(t * 3.3) * 0.06;
      abX = -0.1 + Math.sin(t * 4.1) * 0.1;
      jaw = 0.5;
    } else if (s.windup) {
      // Встаёт на дыбы: передние лапы вверх, клыки раскрыты
      rear = 1;
      y = 1.28;
      pitch = -0.42;
      fwd = -0.4;
      abX = -0.22;
      jaw = 0.95;
      rate = 13;
    } else if (s.atk < 0.16) {
      rear = 0.15;
      y = 0.8;
      pitch = 0.34;
      fwd = 0.85;
      jaw = -0.12;
      abX = 0.4;
      rate = 42;
    } else if (s.atk < 0.45) {
      y = 0.95;
      pitch = 0.12;
      fwd = 0.35;
      jaw = 0.1;
      rate = 9;
    }
    if (dt > 0) {
      this.y = ease(this.y, y, rate, dt);
      this.pitch = ease(this.pitch, pitch, rate, dt);
      this.roll = ease(this.roll, roll, rate, dt);
      this.fwd = ease(this.fwd, fwd, rate, dt);
      this.abX = ease(this.abX, abX, rate, dt);
      this.jaw = ease(this.jaw, jaw, rate * 1.3, dt);
      this.rear = ease(this.rear, rear, rate, dt);
      this.air = ease(this.air, curl, 14, dt);
      this.lift = lift;
    }
    // Лёгкое дрожание брюшка на ходу
    this.abd.rotation.set(this.abX + (speed > 0.6 ? Math.sin(t * 13) * 0.025 : 0), THREE.MathUtils.clamp(-this.yawV * 0.07, -0.25, 0.25), 0);
    const p = pulse + Math.sin(t * 2.3) * 0.012;
    this.abdPulse.scale.set(1 + p, 1 + p, 1 - p * 0.7);
    this.head.rotation.set(-this.pitch * 0.55 + Math.sin(t * 1.3) * 0.03, Math.sin(t * 0.7) * 0.1 + THREE.MathUtils.clamp(this.yawV * 0.06, -0.3, 0.3), 0);
    this.jaws.forEach((j, i) => j.rotation.set(-this.jaw * 0.5, 0, (i ? 1 : -1) * this.jaw * 0.55));
    this.palps.forEach((o, i) => o.rotation.set(Math.sin(t * 5 + i * 2.1) * 0.14 - this.rear * 0.7, 0, 0));

    const flying = lift > 0.05;
    if (flying) this.plant();
    else this.step(dt, speed);
    this.silk.visible = flying && at < 1.2;
    if (this.silk.visible) {
      this.silk.position.set(0, this.lift + 11, 0.2);
      this.silk.scale.y = 20;
    }
    const strike = s.atk < 0.3 && !s.windup ? 1 - ss(s.atk / 0.3) : 0;
    this.pose({
      free: (l, out) => {
        if (this.air > 0.01) {
          // В воздухе лапы собраны под брюхом
          out.set(l.hip.position.x * 1.5, -1.35 + l.i * 0.08, l.hip.position.z * 1.5);
          return this.air;
        }
        if (l.i === 0 && (this.rear > 0.02 || strike > 0)) {
          if (this.rear > 0.2 || !strike) out.set(l.side * (0.95 + Math.sin(t * 9 + l.side) * 0.08), 1.25 + Math.sin(t * 7 + l.side * 2) * 0.1, 2.35);
          else out.set(l.side * 0.55, -0.8, 2.5);
          return Math.max(this.rear, strike);
        }
        if (spread > 0) {
          out.set(l.hip.position.x * 4.6, -this.y, l.hip.position.z * 4.6);
          return spread;
        }
        return 0;
      },
    });
  }

  /** Гибель: судорога, переворот на спину, лапы скрючиваются к брюху и ещё раз вздрагивают. */
  die(_dt: number, d: number) {
    this.frame();
    if (!this.ready) this.plant();
    const up = ss(span(d, 0, 0.22)) * (1 - ss(span(d, 0.3, 0.55)));
    const flip = ss(span(d, 0.2, 0.66));
    const curl = ss(span(d, 0.45, 1.25));
    const tw = d > 1.35 && d < 1.8 ? Math.sin((d - 1.35) * 34) * (1.8 - d) * 0.6 : 0;
    this.lift = 0;
    this.silk.visible = false;
    this.y = 1.05 + up * 0.35 + Math.sin(flip * Math.PI) * 0.9 - flip * 0.42 + Math.sin(span(d, 0.66, 0.9) * Math.PI) * 0.14;
    this.pitch = -up * 0.4;
    this.roll = flip * Math.PI * 0.94;
    this.fwd = 0;
    this.abd.rotation.set(-0.1 - curl * 0.35 + tw * 0.2, 0, 0);
    this.abdPulse.scale.setScalar(1 - curl * 0.08);
    this.jaws.forEach((j, i) => j.rotation.set(-0.3 * (1 - curl), 0, (i ? 1 : -1) * 0.5 * (1 - curl)));
    this.head.rotation.set(curl * 0.3, 0, 0);
    const k = ss(span(d, 0.1, 0.4));
    this.pose({
      free: (l, out) => {
        // Брюхо — вверх (в осях тела это −y): лапы раскинуты, затем сжимаются
        const open = 1 - curl;
        out.set(l.hip.position.x * (1.1 + open * 2.6) + tw * 0.4 * l.side, -1.35 - open * 0.5 + Math.sin(l.i * 2 + d * 20) * 0.12 * open, l.hip.position.z * (0.9 + open * 2.4));
        return k;
      },
    });
  }
}

/** Кладка: шёлковый кокон с просвечивающими зародышами, растяжки к земле. Перед вылуплением дрожит. */
export class EggModel implements Creature {
  readonly group = new THREE.Group();
  readonly mouth = new THREE.Object3D();
  readonly dieRoll = 0;
  readonly dieLand = 0.3;
  private pods: THREE.Group[] = [];
  private cores: THREE.Mesh[] = [];
  private shells: THREE.Group[] = [];
  private lidY: number[] = [];
  private mat: THREE.MeshStandardMaterial;
  private t = Math.random() * 10;
  private hot = 0;
  private grow = 0;

  constructor() {
    const silk = 0xe9e6de;
    const map = fine() ? hideTex() : undefined;
    this.mat = new THREE.MeshStandardMaterial({ color: 0x33520c, emissive: VENOM, emissiveIntensity: 0.55, roughness: 0.25 });
    // Кожистые яйца: пурпурное дно, к верхушке светлее, сквозь скорлупу светятся зародыши; сверху — перехлёст паутины
    const spots: [number, number, number, number][] = [[0, -0.02, 0.5, 0], [0.56, 0.16, 0.34, 0.24], [-0.5, 0.26, 0.37, -0.2], [0.1, 0.62, 0.32, 0.05], [-0.22, -0.56, 0.38, -0.12], [0.44, -0.44, 0.3, 0.26]];
    const prof: [number, number][] = [[0.0, -0.02], [0.62, 0.04], [0.93, 0.34], [1, 0.72], [0.93, 1.14]];
    const cap: [number, number][] = [[0.93, 1.14], [0.78, 1.52], [0.54, 1.84], [0.27, 2.04], [0, 2.1]];
    spots.forEach(([x, z, r, tilt], n) => {
      const g = new THREE.Group();
      g.userData.anim = true;
      g.position.set(x, 0, z);
      this.group.add(g);
      this.pods.push(g);
      const inner = new THREE.Group();
      inner.rotation.set(z * 0.35, 0, -tilt * 1.1);
      g.add(inner);
      const S = (q: [number, number][]) => q.map(([a, y]) => [a * r, y * r] as [number, number]);
      inner.add(part(lathe(`eggLo${r}`, S(prof), 20), 0x8a5a72, { map, rough: 0.38, outline: false }));
      const lid = new THREE.Group();
      lid.userData.anim = true;
      lid.position.y = 1.14 * r;
      lid.add(part(lathe(`eggHi${r}`, S(cap.map(([a, y]) => [a, y - 1.14])), 20), 0xc09a92, { map, rough: 0.34, outline: false }));
      inner.add(lid);
      this.shells.push(lid);
      this.lidY.push(1.14 * r);
      const R = (y: number) => {
        const q = [...prof, ...cap];
        for (let i = 1; i < q.length; i++) if (y <= q[i][1]) return q[i - 1][0] + ((q[i][0] - q[i - 1][0]) * (y - q[i - 1][1])) / Math.max(0.001, q[i][1] - q[i - 1][1]);
        return 0;
      };
      const at = (a: number, y: number, off = 1): [number, number, number] => [Math.sin(a) * R(y) * r * off, y * r, Math.cos(a) * R(y) * r * off];
      // Свечение изнутри: пятна зародышей на скорлупе
      for (let i = 0; i < 3; i++) {
        const a = n * 1.7 + i * 2.1;
        const y = 0.62 + (i % 2) * 0.32;
        const p = at(a, y, 0.9);
        const c = new THREE.Mesh(G.sphere(r * (0.3 - i * 0.05), 10, 8), this.mat);
        c.position.set(...p);
        c.scale.set(1, 1.25, 1);
        inner.add(c);
        if (i === 0) {
          c.userData.anim = true;
          this.cores.push(c);
        }
      }
      if (fine()) {
        // Жилки и нити паутины внахлёст
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + n;
          inner.add(part(tube(`eggVein${r}|${i}|${n}`, [at(a, 0.25, 1), at(a + 0.25, 0.6, 1.005), at(a + 0.1, 0.9, 1.005), at(a + 0.4, 1.12, 1.0)], 0.02, 0.009, 5, 12), 0x5a2e4a, { rough: 0.35, outline: false }));
        }
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + n * 0.7;
          const q = (w: number, y: number): [number, number, number] => {
            const p = at(w, y, 1.004);
            return [p[0], p[1] - 1.14 * r, p[2]];
          };
          lid.add(part(tube(`eggVeinT${r}|${i}|${n}`, [q(a, 1.98), q(a + 0.3, 1.72), q(a + 0.05, 1.42), q(a + 0.35, 1.17)], 0.008, 0.024, 5, 12), 0x7a3e5a, { rough: 0.35, outline: false }));
          if (i % 2) continue;
          // Просвет зародыша на крышке
          const c = new THREE.Mesh(G.sphere(r * 0.2, 10, 8), this.mat);
          c.position.set(...q(a + 0.7, 1.5)).multiplyScalar(0.9);
          c.scale.set(1, 1.2, 1);
          lid.add(c);
        }
        for (let i = 0; i < 3; i++) {
          const pts: [number, number, number][] = [];
          for (let q = 0; q <= 12; q++) {
            const a = (q / 12) * Math.PI * 2;
            pts.push(at(a, 0.7 + i * 0.12 + Math.sin(a + i * 2.1 + n) * 0.36, 1.015));
          }
          inner.add(part(tube(`eggSilk${r}|${i}|${n}`, pts, 0.012, 0.012, 4, 26), silk, { outline: false }));
        }
      }
    });
    // Паутина на земле: лучи и кольца, растяжки к кладке
    const rays = 9;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + 0.2;
      const Q = 1.2 + (i % 3) * 0.14;
      this.group.add(part(tube(`eggThread${i}`, [[Math.sin(a) * 0.36, 0.62, Math.cos(a) * 0.36], [Math.sin(a) * Q * 0.68, 0.16, Math.cos(a) * Q * 0.68], [Math.sin(a) * Q, 0.01, Math.cos(a) * Q]], 0.014, 0.022, 4, 8), silk, { outline: false }));
      for (const k of [0.62, 0.82]) {
        const b = ((i + 1) / rays) * Math.PI * 2 + 0.2;
        const p = (w: number, m: number): [number, number, number] => [Math.sin(w) * 1.2 * k * m, 0.03 + (1 - k) * 0.42, Math.cos(w) * 1.2 * k * m];
        this.group.add(part(tube(`eggRing${i}${k}`, [p(a, 1), p((a + b) / 2, 0.88), p(b, 1)], 0.011, 0.011, 4, 5), silk, { outline: false }));
      }
    }
    this.mouth.position.y = 0.6;
    this.group.add(this.mouth);
  }

  update(dt: number, s: CreatureInput) {
    if (s.frozen) dt = 0;
    this.t += dt;
    this.grow = Math.min(1, this.grow + dt * 3.2);
    this.hot = ease(this.hot, s.windup ? 1 : 0, 5, dt);
    const g = this.grow;
    const pop = 1 + Math.sin(Math.min(1, g) * Math.PI) * 0.28;
    this.pods.forEach((p, i) => {
      const beat = Math.sin(this.t * (3 + this.hot * 9) + i * 1.3);
      const k = g * pop * (1 + beat * (0.025 + this.hot * 0.05));
      p.scale.set(k, k * (1 - beat * 0.02), k);
      p.rotation.set(Math.sin(this.t * 31 + i * 2) * 0.09 * this.hot, 0, Math.cos(this.t * 27 + i) * 0.09 * this.hot);
      this.shells[i].rotation.set(Math.sin(this.t * 23 + i) * 0.12 * this.hot, 0, 0);
    });
    const e = 0.5 + 0.35 * Math.sin(this.t * (2.4 + this.hot * 8)) + this.hot * 1.4;
    this.mat.emissiveIntensity = e;
    for (const c of this.cores) c.scale.set(0.92 + e * 0.1, 1.15 + e * 0.1, 0.92 + e * 0.1);
  }

  /** Разбита или вылупилась: крышки отлетают, скорлупа оседает и расползается. */
  die(_dt: number, d: number) {
    const o = ss(span(d, 0, 0.1));
    const f = ss(span(d, 0.12, 0.6));
    this.pods.forEach((p, i) => {
      p.scale.set(1 + o * 0.12 + f * 0.3, Math.max(0.08, 1 + o * 0.1 - f * 0.9), 1 + o * 0.12 + f * 0.3);
      p.rotation.set(Math.sin(i * 2.1) * f * 0.35, 0, Math.cos(i * 2.1) * f * 0.35);
      const l = this.shells[i];
      const a = i * 2.4;
      l.position.set(Math.sin(a) * d * 1.9, this.lidY[i] + Math.max(-this.lidY[i], d * 4.2 - d * d * 9), Math.cos(a) * d * 1.9);
      l.rotation.set(d * 9 * Math.cos(a), 0, -d * 9 * Math.sin(a));
    });
    for (const c of this.cores) c.scale.setScalar(Math.max(0.01, 1 - o));
  }

  reset() {
    this.grow = this.hot = 0;
  }

  dispose() {
    this.mat.dispose();
  }
}

