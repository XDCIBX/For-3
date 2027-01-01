import * as THREE from 'three';
import { bake } from './bake';
import { CatBody, catPose } from './cat';
import { Heel, damp, disposeSprites, halo, ss, wrap, type Companion, type CompanionInput } from './companions';
import { DETAIL } from './detail';
import { fine } from './details';
import { tube } from './forge';
import { crescent, bell } from './umbra';
import { clothTex, softTex } from './textures';
import { blobShadow, part } from './toon';

/**
 * Кошка Ночных Крыш — спутница Тени. Бежит у ноги хозяина с поднятым хвостом, в покое садится, обвив лапы хвостом, умывается и
 * поглядывает вокруг. Когда Тень колдует, кошка выгибает спину и на миг сама становится тенью — только глаза горят.
 */
const K = 1.0;

export class RoofCat implements Companion {
  readonly group = new THREE.Group();
  readonly icon = { rot: [0.1, 0.62, 0] as [number, number, number], c: [0, 0.38, 0.02] as [number, number, number], r: 0.46 };
  private h = new Heel();
  private cat = new CatBody();
  private rig = new THREE.Group();
  private bow = new THREE.Group();
  private glow: THREE.Sprite[] = [];
  private smoke: { s: THREE.Sprite; t: number; x: number; z: number; r: number }[] = [];
  private p = catPose();
  private look = 0;
  private gaze = 0;
  private gazeT = 1;
  private washT = 5;
  private lie = 0;

  constructor() {
    this.group.add(blobShadow(0.62), this.rig);
    this.rig.scale.setScalar(K);
    const C = this.cat;
    this.rig.add(C.group);
    // Горчичный шарфик узлом набок и бубенец без язычка — как у хозяина
    const S = this.bow;
    S.position.set(0, 0.045, 0.045);
    S.rotation.x = 0.62;
    const W = { map: clothTex(), rough: 0.92, outline: false as const };
    const ring: [number, number, number][] = Array.from({ length: 17 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return [Math.sin(a) * 0.073, Math.sin(a * 3 + 0.5) * 0.004, Math.cos(a) * 0.071];
    });
    S.add(part(tube('rcScarf', ring, 0.0185, 0.0185, 9, fine() ? 48 : 28), 0xe0a72e, W));
    S.add(part(tube('rcScarf2', ring.map(([x, y, z]) => [x * 1.02, y - 0.021, z * 1.03]), 0.014, 0.014, 8, fine() ? 48 : 28), 0xb5761f, W));
    for (const s of [0, 1]) S.add(part(tube(`rcEnd${s}`, [[0.07, -0.005, 0.03], [0.092 + s * 0.012, -0.03, 0.036 - s * 0.03], [0.094 + s * 0.02, -0.105, 0.026 - s * 0.04]], 0.0085, 0.0145, 7, 10), s ? 0xb5761f : 0xe0a72e, W));
    const b = bell(0.0165);
    b.position.set(0, -0.032, 0.078);
    S.add(b);
    C.neck.add(S);
    // Серебряный месяц на боку — метка, что кошка не простая
    for (const s of [-1, 1]) {
      const m = part(crescent(0.021, 0.004), 0xc9d3f0, { metal: 0.85, rough: 0.25, outline: false, pos: [s * 0.073, -0.033, 0.078], rot: [0, (s * Math.PI) / 2, 0.4] });
      S.add(m);
    }
    bake(this.rig);
    for (const e of C.eyes) {
      const g = halo(0xffb838, 0.085, 0.4);
      g.position.set(0, 0, 0.02);
      e.add(g);
      this.glow.push(g);
    }
    for (let i = 0; i < [0, 3, 5, 7][DETAIL.level]; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color: 0x1c1c30, transparent: true, opacity: 0, depthWrite: false }));
      this.group.add(s);
      this.smoke.push({ s, t: i / 7, x: 0, z: 0, r: 0 });
    }
  }

  update(root: THREE.Object3D, s: CompanionInput) {
    const { dt } = s;
    const { h, p } = this;
    h.step(root, s);
    p.t += dt;
    p.ph = (p.ph + (h.sp * dt) / K / THREE.MathUtils.lerp(0.62, 1.75, h.run)) % 1;
    const to = (k: 'mv' | 'run' | 'sit' | 'arch' | 'lash' | 'wash' | 'crouch', v: number, sp: number) => (p[k] += (v - p[k]) * damp(sp, dt));
    const spell = s.cast < 0.9 && !s.dead ? 1 : 0;
    to('mv', Math.min(1, h.sp / 0.5), 12);
    to('run', h.run, 9);
    to('arch', spell * (1 - p.mv), 11);
    to('lash', spell, 8);
    const calm = h.idle > 1.1 && !spell && !s.dead;
    to('sit', calm ? 1 : 0, calm ? 3.2 : 10);
    // Умывается лапой
    this.washT -= calm ? dt : 0;
    if (this.washT < -2.6) this.washT = 5 + Math.random() * 6;
    to('wash', this.washT < 0 && p.sit > 0.9 ? 1 : 0, 6);
    this.lie += ((s.dead ? 1 : 0) - this.lie) * damp(3, dt);
    p.crouch = this.lie;
    // Поглядывает то на хозяина, то вокруг
    this.gazeT -= dt;
    if (this.gazeT < 0) {
      this.gazeT = 1.2 + Math.random() * 2.6;
      this.gaze = Math.random() < 0.45 ? THREE.MathUtils.clamp(wrap(Math.atan2(-h.hx, -h.hz) - h.f.yaw), -0.95, 0.95) : (Math.random() - 0.5) * 1.5;
    }
    this.look += ((p.mv > 0.3 || this.washT < 0 || s.dead ? 0 : this.gaze) - this.look) * damp(5, dt);
    p.look = this.look;
    p.nod = this.lie * 0.5 + (p.sit > 0.5 ? Math.sin(p.t * 0.5) * 0.06 : 0);
    this.cat.pose(p);
    // Узел шарфа качается на бегу
    this.bow.rotation.set(0.62 + Math.sin(p.ph * Math.PI * 4) * 0.05 * p.mv, 0, Math.sin(p.ph * Math.PI * 2) * 0.06 * p.mv);
    const blink = Math.sin(p.t * 1.37) > 0.985 || s.dead ? 0.1 : 1;
    for (const e of this.cat.eyes) e.scale.y += (blink - e.scale.y) * damp(26, dt);
    for (const g of this.glow) g.material.opacity = (0.34 + p.lash * 0.55 + Math.sin(p.t * 3) * 0.05) * blink * (1 - this.lie);
    // Колдует или мчится — с неё срываются клочья тени
    const live = Math.max(p.lash, ss(0.5, 1, p.run) * 0.7) * (1 - this.lie);
    for (const q of this.smoke) {
      q.t += dt * (1.1 + p.lash);
      if (q.t > 1) {
        q.t -= 1;
        q.x = h.f.pos.x + (Math.random() - 0.5) * 0.3;
        q.z = h.f.pos.z + (Math.random() - 0.5) * 0.3;
        q.r = live;
      }
      const c = Math.cos(h.f.yaw), sn = Math.sin(h.f.yaw);
      const dx = q.x - h.f.pos.x, dz = q.z - h.f.pos.z;
      q.s.position.set(dx * c - dz * sn, 0.12 + q.t * 0.5, dx * sn + dz * c);
      q.s.scale.setScalar(0.16 + q.t * 0.34);
      q.s.material.opacity = Math.sin(q.t * Math.PI) * 0.6 * q.r;
    }
    h.f.place(root, this.group);
  }

  dispose() {
    disposeSprites(this.group);
  }
}
