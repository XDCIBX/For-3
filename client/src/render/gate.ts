import * as THREE from 'three';
import { GATE_POS } from '@game/shared';
import { bakePiece } from './bake';
import { DETAIL } from './detail';
import { G, part } from './toon';
import { IRON } from './architecture';
import { gateModel } from './soldiers';
import { metalTex } from './textures';

/** Что случилось с воротами в этом кадре: дрогнули и пошли, створки сошлись, решётка упала. */
export type GateEvent = 'open' | 'shut' | 'grate';

/** Створка распахивается почти до прямого угла — вдоль стены проёма. */
const WIDE = 1.54;

/**
 * Ворота города, которые открываются и закрываются сами: сначала отъезжает засов, поднимается решётка (4–5 уровень), потом
 * тяжёлые створки по очереди расходятся внутрь, мягко стукнувшись об упор. Закрываются с разгоном: створки сходятся,
 * вздрагивают, засов встаёт на место, решётка падает.
 */
export class CityGate {
  readonly root: THREE.Group;
  private leaves: { o: THREE.Object3D; s: number; a: number; v: number }[] = [];
  private bolt: THREE.Object3D | null = null;
  private boltX = 0;
  private grate: THREE.Group | null = null;
  private readonly h: number;
  private readonly w: number;
  /** Кто-то рядом: ворота должны быть открыты. */
  private want = false;
  private t = 0;
  /** Засов (1 — задвинут) и решётка (1 — поднята), её скорость. */
  private lock = 1;
  private up = 0;
  private upV = 0;
  private still = true;
  readonly lvl: number;

  constructor(lvl: number, color: number) {
    this.lvl = lvl;
    this.w = lvl >= 4 ? 1.5 : 2.3;
    this.h = lvl <= 1 ? 1.7 : lvl === 2 ? 2.3 : 2.6 + (lvl - 3) * 0.4;
    const g = (this.root = gateModel(lvl, color));
    g.position.set(GATE_POS.x, 0, GATE_POS.z - 0.2);
    g.userData.dynamic = true;
    // Живую тень створки дают только в «ультра»: статичная карта теней осталась бы с закрытыми воротами
    const cast = DETAIL.level >= 3;
    const solid = (o: THREE.Object3D) => {
      o.traverse((q) => ((q as THREE.Mesh).isMesh && (q.castShadow = cast)));
      bakePiece(o);
    };
    for (const o of [...g.children]) {
      const s = o.userData.leaf as number;
      const bolt = o.children.find((c) => c.userData.bolt);
      if (bolt) {
        this.bolt = bolt;
        this.boltX = bolt.position.x;
        bolt.removeFromParent();
        solid(bolt);
      }
      solid(o);
      if (bolt) o.add(bolt);
      this.leaves.push({ o, s, a: 0, v: 0 });
    }
    if (lvl >= 4) {
      const gr = (this.grate = new THREE.Group());
      const m = metalTex();
      const n = 7;
      for (let i = 0; i < n; i++) {
        const x = -this.w + 0.14 + (i * (this.w * 2 - 0.28)) / (n - 1);
        gr.add(part(G.box(0.07, this.h, 0.07), IRON, { pos: [x, this.h / 2 + 0.12, 0], metal: 0.75, map: m, outline: false }));
        gr.add(part(G.cone(0.06, 0.24, 4), IRON, { pos: [x, 0.12, 0], rot: [Math.PI, 0, 0], metal: 0.75, outline: false }));
      }
      for (let y = 0.55; y < this.h; y += 0.55) gr.add(part(G.box(this.w * 2 - 0.1, 0.06, 0.05), IRON, { pos: [0, y, 0.02], metal: 0.75, map: m, outline: false }));
      gr.position.z = 0.38;
      solid(gr);
      g.add(gr);
    }
    this.pose();
  }

  /** Рядом кто-то есть (или никого) — ворота откроются (закроются) сами. */
  near(on: boolean) {
    if (on === this.want) return;
    this.want = on;
    this.t = 0;
    this.still = false;
  }

  /** Сразу распахнуть (сцена только что показана). */
  fling() {
    this.want = true;
    this.lock = 0;
    this.up = 1;
    this.upV = 0;
    for (const l of this.leaves) (l.a = 1), (l.v = 0);
    this.pose();
  }

  get isOpen(): boolean {
    return this.want;
  }

  update(dt: number, ev: (e: GateEvent) => void) {
    if (this.still || dt <= 0) return;
    // Мелкими шагами: удар об упор не зависит от частоты кадров
    const n = Math.ceil(dt / 0.02);
    for (let i = 0; i < n; i++) this.step(dt / n, ev);
    this.pose();
  }

  private step(dt: number, ev: (e: GateEvent) => void) {
    if (this.t === 0 && this.want) ev('open');
    this.t += dt;
    let rest = true;
    if (this.want) {
      this.lock = Math.max(0, this.lock - dt / 0.16);
      this.upV += (Math.min(2.4, (1 - this.up) * 9) - this.upV) * Math.min(1, dt * 12);
      this.up = Math.min(1, this.up + this.upV * dt);
      if (this.up < 0.995) rest = false;
      else this.up = 1;
      this.leaves.forEach((l, i) => {
        // Пружина: трогается тяжело, у стены чуть отскакивает; вторая створка — следом за первой
        if (this.t > 0.1 + i * 0.09 && this.lock < 0.4) l.v += ((1 - l.a) * 19 - l.v * 4.6) * dt;
        l.a += l.v * dt;
        if (l.a > 1.03) {
          l.a = 1.03;
          l.v *= -0.25;
        }
        if (Math.abs(1 - l.a) > 0.002 || Math.abs(l.v) > 0.01) rest = false;
      });
    } else {
      let shut = true;
      this.leaves.forEach((l, i) => {
        if (this.t > i * 0.12) l.v += (-2.9 - l.v * 1.5) * dt;
        l.a += l.v * dt;
        if (l.a <= 0) {
          l.a = 0;
          if (l.v < -0.5 && i === this.leaves.length - 1) ev('shut');
          l.v = l.v < -0.35 ? -l.v * 0.16 : 0;
        }
        if (l.a > 0.004 || l.v !== 0) shut = false;
      });
      rest = shut;
      if (shut) {
        this.lock = Math.min(1, this.lock + dt / 0.22);
        if (this.lock < 1) rest = false;
        if (this.up > 0 || this.upV) {
          rest = false;
          this.upV -= 7 * dt;
          this.up += this.upV * dt;
          if (this.up <= 0) {
            if (this.upV < -1 && this.grate) ev('grate');
            this.up = 0;
            this.upV = this.upV < -0.6 ? -this.upV * 0.12 : 0;
          }
        }
      }
    }
    if (rest) this.still = true;
  }

  private pose() {
    for (const l of this.leaves) l.o.rotation.y = -l.s * WIDE * l.a;
    if (this.bolt) this.bolt.position.x = this.boltX + (1 - this.lock) * this.w * 0.22;
    const g = this.grate;
    if (g) {
      // Поднятая решётка уходит в толщу стены над проёмом (выше портала не торчит), снизу остаются зубья
      const y = this.up * (this.h - 0.18);
      g.position.y = y;
      g.scale.y = Math.min(1, (this.h + 1.1 - y) / (this.h + 0.12));
    }
  }
}
