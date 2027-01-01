import * as THREE from 'three';
import { footfall, StepLeg } from './anatomy';
import type { MinionKind } from '@game/shared';
import { blobShadow, glow, part } from './toon';
import { buildChest, chestMove, type ChestRig } from './traderfx';
import { bake, own, releaseBaked } from './bake';
import { SPIRIT_COAT, WolfBody } from './canine';
import { sketching } from './sculpt';
import { ShadeDouble } from './umbrafx';
import { buildGolem, buildTotem, buildTurret, type GolemRig, type TotemRig, type TurretRig } from './constructs';

const SPIRIT = 0x6ff0ff;
/** Шаг голема: доля опоры и путь ступни за опору. */
const GOLEM_DUTY = 0.45, GOLEM_STEP = 0.78;

const smooth01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Помощники героев: призрачный волк (canine.ts), каменный голем, тотем духов и турель гнома (constructs.ts). */
export class MinionModel {
  readonly kind: MinionKind;
  readonly root = new THREE.Group();
  readonly height: number;
  private body = new THREE.Group();
  private wolf: WolfBody | null = null;
  private golem: GolemRig | null = null;
  private steps: StepLeg[] = [];
  private totem: TotemRig | null = null;
  private turret: TurretRig | null = null;
  private chest: ChestRig | null = null;
  private double: ShadeDouble | null = null;
  private alive = false;
  private aliveK = 0;
  private mv = 0;
  private t = Math.random() * 10;
  private walk = 0;
  private atkT = 9;
  /** Номер выстрела: стволы турели бьют по очереди. */
  private shot = 0;
  private popT = 0;
  private appearT = 0;
  dying = 0;

  constructor(kind: MinionKind) {
    this.kind = kind;
    this.root.add(blobShadow(kind === 'golem' ? 1.9 : kind === 'wolf' ? 1.1 : kind === 'turret' ? 1.2 : 0.9));
    this.root.add(this.body);
    if (kind === 'wolf') this.height = this.buildWolf();
    else if (kind === 'golem') this.height = this.buildGolem();
    else if (kind === 'turret') this.height = this.buildTurret();
    else if (kind === 'chest') this.height = this.buildChest();
    else if (kind === 'double') this.height = (this.double = new ShadeDouble(this.body)).height;
    else this.height = this.buildTotem();
    if (!sketching()) bake(this.body);
  }

  /** Помощник исчез: освобождаем склейку и текстуру костей (иначе копятся в видеопамяти). */
  dispose() {
    this.root.removeFromParent();
    releaseBaked(this.root);
    this.double?.dispose();
  }

  /** Дух волка: то же лепное тело, что у лютых волков, но из света — руны на боках, тающие лапы. */
  private buildWolf(): number {
    this.wolf = new WolfBody(SPIRIT_COAT);
    this.body.add(this.wolf.group);
    return 1.45;
  }

  private buildGolem(): number {
    this.golem = buildGolem(this.body, SPIRIT);
    this.steps = this.golem.legs.map((l, i) => new StepLeg(l, this.golem!.knees[i], [-0.405, 0.06], 0.26, 0.17, -1));
    return 2.3;
  }

  private buildTotem(): number {
    this.totem = buildTotem(this.body, SPIRIT);
    // Круг лечения
    const ring = new THREE.Mesh(own(new THREE.RingGeometry(5.42, 5.5, 64).rotateX(-Math.PI / 2)), glow(SPIRIT, 0.1));
    ring.position.y = 0.06;
    this.root.add(ring);
    const disc = new THREE.Mesh(own(new THREE.CircleGeometry(5.5, 48).rotateX(-Math.PI / 2)), glow(SPIRIT, 0.06));
    disc.position.y = 0.05;
    this.root.add(disc);
    return 2.3;
  }

  private buildTurret(): number {
    this.turret = buildTurret(this.body);
    return 1.45;
  }

  private buildChest(): number {
    this.chest = buildChest(this.body, (to, geo, color, o) => {
      const m = part(geo, color, o);
      to.add(m);
      return m;
    });
    return 1.25;
  }

  /** Карточка «Кусачий сундук»: у сундука прорезались зубы и глаза. */
  wake() {
    this.alive = true;
  }

  playAttack() {
    if (this.chest) this.alive = true;
    this.atkT = 0;
    this.shot++;
  }

  pop() {
    this.popT = 0.15;
  }

  /** v — настоящая скорость по земле: от неё темп шага. */
  update(dt: number, moving: boolean, v = 0) {
    this.t += dt;
    this.atkT += dt;
    this.appearT = Math.min(1, this.appearT + dt * 3);
    const t = this.t;
    this.mv += ((moving ? 1 : 0) - this.mv) * Math.min(1, dt * 8);
    const mv = this.mv;
    if (this.wolf) this.wolf.update(dt, { moving, v: v || 5.5, windup: false, atk: this.atkT });
    else if (this.golem) {
      // Тяжёлая поступь: вес переваливается на опорную ногу, плечи идут против таза
      const G2 = this.golem;
      if (mv > 0.02) this.walk += (dt * Math.PI * 2 * GOLEM_DUTY * THREE.MathUtils.clamp(v || 3.2, 1.2, 5)) / GOLEM_STEP;
      const w = this.walk;
      // Удар: обе глыбы вскинуты → обрушены → медленно собрался
      const a = this.atkT;
      const up = a < 0.12 ? smooth01(a / 0.12) : a < 0.2 ? 1 - smooth01((a - 0.12) / 0.08) : 0;
      const down = a < 0.12 ? 0 : a < 0.2 ? smooth01((a - 0.12) / 0.08) : 1 - smooth01((a - 0.36) / 0.55);
      const breath = Math.sin(t * 1.7);
      G2.body.position.y = 0.94 - (0.06 + Math.abs(Math.cos(w - 0.35)) * 0.05) * mv - down * 0.16 + up * 0.04;
      G2.body.position.x = -Math.sin(w) * 0.05 * mv;
      G2.body.rotation.set(down * 0.16 + 0.04 * mv, Math.cos(w) * 0.1 * mv, Math.sin(w) * 0.05 * mv);
      G2.chest.rotation.set(down * 0.42 - up * 0.3 + 0.08 * mv + breath * 0.012, -Math.cos(w) * 0.22 * mv, -Math.sin(w) * 0.05 * mv);
      G2.chest.position.y = 0.12 + breath * 0.008;
      G2.head.rotation.set(-down * 0.25 + up * 0.2, (Math.sin(t * 0.8) * 0.2 + Math.sin(t * 0.37) * 0.12) * (1 - mv), 0);
      // Ступни стоят на земле: на ходу — шаг, в ударе — присел, расставив ноги
      const pitch = G2.body.rotation.x;
      G2.legs.forEach((l, i) => {
        const [fy, fz] = footfall(w / (Math.PI * 2) + (i ? 0.5 : 0), GOLEM_DUTY, GOLEM_STEP * mv, 0.24 * mv);
        l.rotation.z = (i ? 1 : -1) * down * 0.12;
        const y = 0.045 + fy - G2.body.position.y, z = 0.06 + fz + down * 0.05;
        this.steps[i].reach(y * Math.cos(pitch) + z * Math.sin(pitch), z * Math.cos(pitch) - y * Math.sin(pitch), pitch);
      });
      G2.arms.forEach((m, i) => {
        const s = i ? 1 : -1;
        m.rotation.x = -Math.cos(w + (i ? 0 : Math.PI)) * 0.3 * mv - up * 2.7 - down * 0.62;
        m.rotation.z = s * (0.1 + breath * 0.015 + up * 0.1 - down * 0.18);
        G2.elbows[i].rotation.x = -0.18 - 0.16 * mv - up * 0.6 - down * 0.12;
        G2.elbows[i].rotation.z = -s * (0.05 + down * 0.25);
      });
    } else if (this.turret) {
      // Ствол отлетает назад и мягко возвращается; стреляют по очереди. Тренога стоит, вертится только башня
      const T = this.turret;
      T.stand.rotation.y = -this.root.rotation.y;
      T.barrels.forEach((b, i) => {
        const a = this.atkT;
        const rec = i === this.shot % 2 ? (a < 0.04 ? a / 0.04 : Math.max(0, 1 - (a - 0.04) / 0.22)) : 0;
        b.position.z = 0.18 - rec * 0.13;
      });
      const kick = this.atkT < 0.2 ? Math.sin((this.atkT / 0.2) * Math.PI) : 0;
      T.head.rotation.x = -kick * 0.05 + Math.sin(t * 0.9) * 0.02;
      T.head.rotation.y = this.atkT > 1.5 ? Math.sin(t * 0.7) * 0.35 * Math.min(1, this.atkT - 1.5) : 0;
      T.head.position.y = 0.92 + (this.atkT < 1 ? Math.sin(t * 46) * 0.0025 : 0);
      T.gear.rotation.x += dt * (1.2 + (this.atkT < 0.6 ? 14 : 0));
      T.valve.rotation.z = Math.sin(t * 0.8) * 0.6;
    } else if (this.chest) {
      this.aliveK += ((this.alive ? 1 : 0) - this.aliveK) * Math.min(1, dt * 9);
      chestMove(this.chest, t, this.atkT, this.aliveK, this.appearT);
    } else if (this.double) this.double.update(t, mv, this.atkT, this.shot, this.appearT, Math.min(1, this.dying * 2.5));
    else if (this.totem) {
      const T = this.totem;
      const atk = this.atkT < 0.35 ? Math.sin((this.atkT / 0.35) * Math.PI) : 0;
      T.top.position.y = 1.9 + Math.sin(t * 2.5) * 0.025;
      T.top.scale.setScalar(1 + atk * 0.35);
      T.wisps.rotation.y = -t * 1.5;
      T.wisps.position.y = 1.0 + Math.sin(t * 1.3) * 0.08;
      T.charms.forEach((c, i) => (c.rotation.x = Math.sin(t * 1.9 + i * 1.7) * 0.12 - 0.06 - atk * 0.25));
    }
    // Появление и исчезновение
    let s = this.appearT < 1 ? 0.3 + 0.7 * (1 - Math.pow(1 - this.appearT, 3)) : 1;
    if (this.dying > 0) {
      this.dying += dt;
      s *= Math.max(0, 1 - this.dying * 2.5);
    }
    if (this.popT > 0) {
      this.popT -= dt;
      s *= 1 + (this.popT / 0.15) * 0.1;
    }
    this.root.scale.setScalar(Math.max(0.001, s));
  }
}
