import * as THREE from 'three';
import { own } from './bake';
import type { HeroClass, MobKind, ProjKind, ZoneSnap } from '@game/shared';
import type { BodyMat, HitKind } from './hitmap';
import { FOCUS, G, addOutline, toon } from './toon';
import { buildTrollHammer } from './trolls';
import type { PShape, Particles } from './particles';
import { arcTex, crackTex, dangerTex, frostTex, ringTex, runeTex, scorchTex, softTex, starTex, cutTex, trailTex } from './textures';

import { arcGeo, beamGeo, crystalGeo, easeOut, fangGeo, flatGeo, glowSprite, laneTex, lerpA, texMat, trailGeo, wallGeo } from './fxkit';
import { FLOW_TIME, SHAPE, flow, natureOf, palette, quadGeo, releaseFlow, type FlowMesh, type PalId } from './flow';
import { edgeTex, emblemTex, sigilOf, type EmblemId } from './sigils';
import { DETAIL } from './detail';
import { bossDeath, powerHit } from './powerfx';
import { POWER_PROJ, POWER_ZONES, buildPowerProj, buildPowerZone, type PowerZone } from './powers';

/** Раструб смерча: высота 1, снизу радиус r0/r0, сверху r1/r0. */
const coneCache = new Map<string, THREE.BufferGeometry>();
const coneGeo = (r0: number, r1: number) => {
  const k = `${r0}|${r1}`;
  let g = coneCache.get(k);
  if (!g) coneCache.set(k, (g = new THREE.CylinderGeometry(r1 / r0, 1, 1, 36, 4, true).translate(0, 0.5, 0)));
  return g;
};

/** След падающей стрелы дождя: вертикальная лента над древком. */
const RAIN_TRAIL = new THREE.PlaneGeometry(0.34, 3.6).translate(0, 1.8, 0);

interface Fx {
  obj: THREE.Object3D;
  t: number;
  dur: number;
  tick: (k: number, dt: number) => void;
}

/** Одноразовые визуальные эффекты: взмахи, ударные волны, взрывы, монеты. */
export class Effects {
  private list: Fx[] = [];
  scene: THREE.Scene | null = null;
  readonly fx: Particles;
  shake = 0;
  /** Вспышка экспозиции (доля): тяжёлые удары на миг высветляют кадр. */
  exposure = 0;
  /** Пул точечных источников: умения освещают землю и героев своим цветом. Размер постоянный — шейдеры не пересобираются. */
  private lights: { l: THREE.PointLight; t: number; dur: number; peak: number }[] = [];

  constructor(fx: Particles) {
    this.fx = fx;
  }

  add(obj: THREE.Object3D, dur: number, tick: Fx['tick']) {
    this.scene?.add(obj);
    this.list.push({ obj, t: 0, dur, tick });
  }

  /** Живые эффекты (для сборщика одинаковых деталей, fxbatch.ts). */
  *roots(): Generator<THREE.Object3D> {
    for (const f of this.list) yield f.obj;
  }

  clear() {
    for (const f of this.list) {
      f.obj.removeFromParent();
      releaseFlow(f.obj);
    }
    this.list = [];
    for (const L of this.lights) {
      L.t = L.dur;
      L.l.intensity = 0;
    }
  }

  /**
   * Перенести источники света умений в сцену. Их число входит в шейдер каждого материала, поэтому они должны быть
   * в сцене ещё до компиляции: иначе заготовленные шейдеры не подходят и собираются заново прямо в кадре.
   */
  attachLights(scene: THREE.Scene) {
    for (const L of this.lights) if (L.l.parent !== scene) scene.add(L.l);
  }

  /** Качество: на высоком и ультра — свет умений и больше частиц. */
  setQuality(q: 'low' | 'high' | 'ultra') {
    const want = q === 'low' ? 0 : q === 'high' ? 3 : 5;
    this.fx.density = q === 'low' ? 1 : q === 'high' ? 1.35 : 1.7;
    while (this.lights.length > want) this.lights.pop()!.l.removeFromParent();
    while (this.lights.length < want) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      this.lights.push({ l, t: 1, dur: 1, peak: 0 });
    }
  }

  /** Вспышка света умения: цвет, сила, радиус, длительность. */
  light(x: number, y: number, z: number, color: number, power: number, dist: number, dur = 0.35) {
    if (!this.lights.length) return;
    // Берём самый угасший источник
    let best = this.lights[0];
    for (const L of this.lights) if (L.l.intensity < best.l.intensity) best = L;
    best.l.color.setHex(color);
    best.l.position.set(x, y, z);
    best.l.distance = dist;
    best.peak = power;
    best.t = 0;
    best.dur = dur;
    best.l.intensity = power;
  }

  /** Короткое высветление кадра (0.1–0.3) для самых тяжёлых ударов. */
  flashScreen(k: number) {
    this.exposure = Math.max(this.exposure, k);
  }

  update(dt: number) {
    FLOW_TIME.value += dt;
    for (const L of this.lights) {
      if (this.scene && L.l.parent !== this.scene) this.scene.add(L.l);
      if (L.t >= L.dur) {
        L.l.intensity = 0;
        continue;
      }
      L.t += dt;
      const k = Math.min(1, L.t / L.dur);
      // Резкая вспышка и мягкое угасание
      L.l.intensity = L.peak * (k < 0.12 ? k / 0.12 : Math.pow(1 - (k - 0.12) / 0.88, 2));
    }
    this.exposure = Math.max(0, this.exposure - dt * 1.8);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      f.tick(k, dt);
      if (k >= 1) {
        f.obj.removeFromParent();
        releaseFlow(f.obj);
        this.list.splice(i, 1);
      }
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  // ----------------------------------------------------------------- базовые элементы

  /** Ударная волна: мягкое кольцо, расходящееся по земле. */
  ring(x: number, z: number, r: number, color: number | PalId, dur = 0.5, y = 0.08, from = 0.2, op = 1) {
    // Рваный вал стихии, а не ровный обруч: на лету рвётся и тает
    const N = natureOf(color);
    const m = flow(flatGeo, { shape: SHAPE.ring, pal: palette(color), rep: [Math.max(2, Math.round(r * 1.5)), 0.5 + r * 0.22], flow: [0.04, -N.speed * 0.5], chan: N.chan, bias: N.bias, soft: N.soft + 0.1, add: N.add * 0.6, a: 0.5, b: 0.92 });
    m.position.set(x, y, z);
    m.scale.setScalar(0.01);
    this.add(m, dur, (k) => {
      m.scale.setScalar(Math.max(0.01, r * (from + (1 - from) * easeOut(k))));
      m.material.erode = 0.12 + k * 0.62;
      m.material.op = op * 0.8 * (1 - k * k);
    });
  }

  flashDisc(x: number, z: number, r: number, color: number, dur = 0.35) {
    const mat = texMat(softTex(), color, 0.4);
    const m = new THREE.Mesh(flatGeo, mat);
    m.position.set(x, 0.07, z);
    m.scale.setScalar(r * 1.1);
    this.add(m, dur, (k) => (mat.opacity = 0.4 * (1 - k)));
  }

  /** Отметка на земле (иней, гарь, руны). */
  decal(tex: THREE.Texture, x: number, z: number, r: number, color: number, dur: number, opts: { additive?: boolean; spin?: number; grow?: number; opacity?: number; turn?: number } = {}) {
    const op = opts.opacity ?? 1;
    const mat = texMat(tex, color, op, opts.additive ?? true);
    const m = new THREE.Mesh(flatGeo, mat);
    m.position.set(x, 0.05, z);
    m.rotation.y = opts.turn ?? Math.random() * Math.PI * 2;
    m.renderOrder = 2;
    const grow = opts.grow ?? 0.12;
    this.add(m, dur, (k, dt) => {
      const g = grow > 0 ? Math.min(1, k / grow) : 1;
      m.scale.setScalar(Math.max(0.01, r * easeOut(g)));
      if (opts.spin) m.rotation.y += dt * opts.spin;
      mat.opacity = op * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
    });
  }

  flash(x: number, y: number, z: number, color: number, size: number, dur: number) {
    const s = glowSprite(color, size, 0.65);
    s.position.set(x, y, z);
    this.add(s, dur, (k) => {
      s.scale.setScalar(size * (0.6 + easeOut(k) * 0.6));
      s.material.opacity = 0.65 * (1 - k);
    });
  }

  /** Каменные клыки, вырывающиеся из земли по кругу и уходящие обратно (землетрясение, приземление). */
  rockSpikes(x: number, z: number, r: number, n: number, color = 0x8a7a66) {
    const g = new THREE.Group();
    const mat = toon(color, { rough: 0.95, vertexColors: true });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const d = r * (0.45 + Math.random() * 0.45);
      const h = 0.75 + Math.random() * 1.05;
      const sp = new THREE.Mesh(fangGeo(i), mat);
      const w = 0.95 + Math.random() * 0.6;
      sp.scale.set(w, h, w);
      sp.position.set(Math.cos(a) * d, -0.05, Math.sin(a) * d);
      // Клыки торчат наружу от удара
      sp.rotation.set(Math.sin(a) * 0.5, Math.random() * 3, -Math.cos(a) * 0.5);
      g.add(sp);
    }
    g.position.set(x, 0, z);
    this.add(g, 1.1, (k) => {
      // Резко выстреливают, держатся и медленно уходят в землю
      const up = k < 0.1 ? easeOut(k / 0.1) : k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      g.position.y = -1.2 * (1 - up);
      g.scale.set(1, Math.max(0.01, up), 1);
    });
  }

  // ----------------------------------------------------------------- приёмы эффектов

  /**
   * Серп-лента: след оружия. dir = 1 — голова дуги бежит против часовой (если смотреть сверху),
   * −1 — зеркально. tilt — наклон плоскости взмаха вокруг направления удара (косой удар).
   */
  arc(
    x: number,
    y: number,
    z: number,
    rot: number,
    o: { r: number; color: number | PalId; w?: number; theta?: number; dur?: number; sweep?: number; tilt?: number; op?: number; additive?: boolean; dir?: number },
  ) {
    const op = o.op ?? 1;
    const w = o.w ?? 0.35;
    const geo = arcGeo(o.theta ?? 2.2, w);
    // Широкий серп — рваный поток стихии с раскалённой кромкой, тонкий — чистая линия лезвия
    let m: THREE.Mesh;
    let fade: (k: number) => void;
    if (w > 0.2) {
      const N = natureOf(o.color);
      const f = flow(geo, { shape: SHAPE.arc, pal: palette(o.color), rep: [1.1, 0.35], flow: [-1.6, 0.1], chan: [N.chan[0] * 0.5, N.chan[1] * 0.5, N.chan[2] * 0.5, 0.5], soft: 0.24, add: o.additive === false ? N.add * 0.6 : Math.max(0.6, N.add) });
      m = f;
      fade = (k) => {
        f.material.erode = 0.1 + k * k * 0.75;
        f.material.op = op * (k < 0.5 ? 1 : 1 - (k - 0.5) * 1.6);
      };
    } else {
      const mat = texMat(arcTex(), typeof o.color === 'number' ? o.color : palette(o.color)[1], op, o.additive ?? true);
      mat.polygonOffset = false;
      m = new THREE.Mesh(geo, mat);
      fade = (k) => (mat.opacity = op * (k < 0.35 ? 1 : Math.pow(1 - (k - 0.35) / 0.65, 1.5)));
    }
    m.rotation.order = 'YXZ';
    m.rotation.z = o.tilt ?? 0;
    m.position.set(x, y, z);
    m.renderOrder = 4;
    const dir = o.dir ?? 1;
    const sweep = o.sweep ?? 1.2;
    const tick = (k: number) => {
      const e = easeOut(Math.min(1, k / 0.5));
      m.rotation.y = rot + dir * sweep * (e - 0.75);
      const s = o.r * (0.9 + 0.15 * e);
      m.scale.set(s * dir, s, s);
      fade(k);
    };
    tick(0);
    this.add(m, o.dur ?? 0.26, tick);
  }

  /** Стенка ударной волны: светящийся обод, расходящийся от центра и тающий кверху. */
  wall(x: number, z: number, r: number, h: number, color: number | PalId, dur = 0.5, o: { from?: number; op?: number; delay?: number; additive?: boolean } = {}) {
    const op = o.op ?? 0.9;
    const N = natureOf(color);
    const m = flow(wallGeo, { shape: SHAPE.wall, pal: palette(color), rep: [Math.max(3, Math.round(r * 1.4)), 0.45 + h * 0.12], flow: [0.12, -N.speed * 0.9], chan: N.chan, bias: N.bias, turn: true, soft: N.soft, add: N.add, a: 0.12, b: 0.2, op: 0 });
    m.position.set(x, 0.02, z);
    m.scale.setScalar(0.01);
    const from = o.from ?? 0.15;
    const delay = o.delay ?? 0;
    const total = dur + delay;
    this.add(m, total, (k0) => {
      const k = Math.max(0, (k0 * total - delay) / dur);
      if (k0 * total < delay) return;
      const rr = Math.max(0.01, r * (from + (1 - from) * easeOut(k)));
      m.scale.set(rr, Math.max(0.01, h * (0.5 + 0.7 * easeOut(Math.min(1, k * 3))) * (1 - k * 0.45)), rr);
      m.material.erode = 0.1 + k * 0.72;
      m.material.op = op * Math.min(1, (1 - k) * 2.2);
    });
  }

  /** Столп света: два вложенных луча (цветной и светлая сердцевина) бьют вверх и сходят на нет. k0 — плотность. */
  pillar(x: number, z: number, r: number, h: number, color: number | PalId, dur = 0.8, core = 0xffffff, k0 = 1) {
    const N = natureOf(color);
    for (const [pal, rr, op1, spin, add] of [
      [palette(color), r, 0.8, 1.5, N.add * 0.45],
      [[palette(color)[1], core, 0xffffff] as const, r * 0.3, 0.34, -2.5, 0.7],
    ] as const) {
      const m = flow(beamGeo, { shape: SHAPE.wall, pal, rep: [2, 0.12 * h], flow: [0.1, -2.2], chan: [N.chan[0] * 0.6, N.chan[1] * 0.6, N.chan[2] * 0.4, 0.45], turn: true, soft: 0.28, add, heat: 0.75, a: 0.2, b: 0.12, op: op1 * k0 });
      m.position.set(x, 0, z);
      m.scale.setScalar(0.01);
      this.add(m, dur, (k, dt) => {
        const up = easeOut(Math.min(1, k / 0.16));
        const w = Math.max(0.01, rr * (1.15 + 0.2 * Math.sin(k * 40) * (1 - k)) * (1 - k * 0.5));
        m.scale.set(w, Math.max(0.01, h * up), w);
        m.rotation.y += dt * spin;
        m.material.erode = 0.27 + Math.max(0, k - 0.12) * 0.95;
      });
    }
  }

  /** Клубящийся взрыв: рваные шары стихии вспухают, остывают в дым и рассыпаются. */
  blast(x: number, y: number, z: number, r: number, pal: PalId, o: { n?: number; dur?: number; smoke?: PalId | null; rise?: number; op?: number } = {}) {
    const N = natureOf(pal);
    const n = DETAIL.level === 1 ? 3 : (o.n ?? 6);
    const smoke = o.smoke === undefined ? 'smoke' : o.smoke;
    for (let i = 0; i < n; i++) {
      const m = flow(quadGeo, { shape: SHAPE.puff, pal, rep: [0.75, 0.75], flow: [0.05, 0.3], chan: N.chan, bias: N.bias, soft: N.soft * 0.8, add: N.add, a: 0.1, erode: 0.05, warp: 0.3 });
      // Последний — самый большой, в середине
      const mid = i === n - 1;
      const a = (i / (n - 1 || 1)) * Math.PI * 2 + Math.random() * 0.6;
      const d = mid ? 0 : r * (0.38 + Math.random() * 0.22);
      const s0 = r * (mid ? 0.85 : 0.5 + Math.random() * 0.16);
      const rise = (o.rise ?? 0.7) * r * (0.35 + Math.random() * 0.4);
      const v = (Math.random() - 0.5) * 1.6;
      const lag = mid ? 0 : Math.random() * 0.12;
      m.renderOrder = 5;
      m.scale.setScalar(0.01);
      this.add(m, (o.dur ?? 0.65) * (0.85 + Math.random() * 0.3), (k0, dt) => {
        const k = Math.max(0, (k0 - lag) / (1 - lag));
        const e = easeOut(k);
        m.position.set(x + Math.cos(a) * d * (0.3 + e), y + rise * e * (0.5 + 0.5 * k), z + Math.sin(a) * d * (0.3 + e));
        m.scale.setScalar(Math.max(0.01, s0 * (0.35 + 0.85 * e)));
        m.material.spin += v * dt;
        m.material.erode = 0.02 + 0.72 * k * k;
        m.material.op = (o.op ?? 1) * Math.min(1, (1 - k) * 2.5);
        if (smoke && k > 0.3) m.material.blend(pal, smoke, Math.min(1, (k - 0.3) / 0.45));
      });
    }
  }

  /** Водоворот на земле (или в воздухе): рукава стихии закручиваются к середине. */
  vortex(x: number, z: number, r: number, color: number | PalId, dur: number, o: { spin?: number; op?: number; y?: number; arms?: number; out?: boolean } = {}) {
    const N = natureOf(color);
    const m = flow(flatGeo, { shape: SHAPE.vortex, pal: palette(color), rep: [3, 1.2], flow: [0.05, o.out ? -0.5 : 0.5], chan: N.chan, bias: N.bias, soft: 0.3, add: N.add * 0.6, a: o.arms ?? 3, b: 0.5, heat: 0.72, op: 0 });
    m.position.set(x, o.y ?? 0.07, z);
    this.add(m, dur, (k, dt) => {
      m.rotation.y -= dt * (o.spin ?? 5);
      m.scale.setScalar(Math.max(0.01, r * (o.out ? 0.3 + 0.7 * easeOut(k) : 1 - 0.35 * k)));
      m.material.erode = 0.15 + 0.6 * k * k;
      m.material.op = (o.op ?? 0.8) * Math.min(1, k * 6, (1 - k) * 2.5);
    });
  }

  /** Пятно стихии на земле: лужа огня, иней, туман. Приглушённое — фон под умением. */
  stain(x: number, z: number, r: number, color: number | PalId, dur: number, op = 0.6) {
    const N = natureOf(color);
    const m = flow(flatGeo, { shape: SHAPE.disc, pal: palette(color), rep: [Math.max(1, r * 0.4), Math.max(1, r * 0.4)], flow: [0.05, 0.08], chan: N.chan, bias: N.bias, soft: 0.35, add: N.add * 0.5, a: 0.3, heat: 0.72, op: 0 });
    m.position.set(x, 0.055, z);
    this.add(m, dur, (k) => {
      m.scale.setScalar(Math.max(0.01, r * easeOut(Math.min(1, k / 0.12))));
      m.material.erode = 0.15 + 0.65 * Math.max(0, k - 0.3);
      m.material.op = op * Math.min(1, (1 - k) * 2);
    });
  }

  /** Печать героя под ногами: щит воина, звезда мага, роза ветров лучника… */
  sigil(cls: HeroClass, x: number, z: number, r: number, color: number, dur: number, o: { spin?: number; op?: number } = {}) {
    const op = o.op ?? 0.6;
    this.decal(sigilOf(cls), x, z, r, color, dur, { additive: false, spin: o.spin ?? 1.2, grow: 0.16, opacity: op });
    if (DETAIL.level > 1) this.decal(sigilOf(cls), x, z, r, palette(color)[2], dur * 0.55, { additive: true, spin: o.spin ?? 1.2, grow: 0.28, opacity: op * 0.4 });
  }

  /** Эмблема-призрак над героем: вспыхивает с размахом, держится и уходит вверх. */
  emblem(id: EmblemId, x: number, y: number, z: number, pal: PalId | readonly [number, number, number], size: number, dur = 0.8, o: { rise?: number; op?: number; add?: number; spin?: number; drop?: number; order?: number } = {}) {
    const m = flow(quadGeo, { shape: SHAPE.mark, pal: typeof pal === 'string' ? palette(pal) : pal, mask: emblemTex(id), rep: [0.8, 0.8], flow: [0.03, 0.35], chan: [0.45, 0.55, 0, 0], soft: 0.16, add: o.add ?? 0.55, op: 0, warp: 0.2 });
    m.renderOrder = o.order ?? 6;
    this.add(m, dur, (k) => {
      const pop = k < 0.16 ? 0.4 + 0.75 * easeOut(k / 0.16) : 1.15 - 0.15 * Math.min(1, (k - 0.16) / 0.12);
      m.scale.setScalar(size * 0.5 * pop * (1 + k * 0.12));
      // drop — обрушивается сверху, иначе всплывает
      const fall = o.drop ? o.drop * (1 - Math.min(1, k / 0.2) ** 2) : 0;
      m.position.set(x, y + fall + (o.rise ?? 0.5) * k * k, z);
      m.material.spin = o.spin ?? 0;
      m.material.erode = 0.02 + 0.85 * Math.max(0, (k - 0.45) / 0.55) ** 1.4;
      m.material.op = (o.op ?? 1) * Math.min(1, k * 10);
    });
  }

  /** Поток за бегущей точкой: нос держится у героя, хвост тянется к началу рывка и рвётся. */
  wake(x: number, y: number, z: number, rot: number, speed: number, dur: number, w: number, color: number | PalId, op = 1, linger = 0.28) {
    const N = natureOf(color);
    const total = dur + linger;
    for (const roll of [0, Math.PI / 2]) {
      const m = flow(trailGeo, { shape: SHAPE.trail, pal: palette(color), rep: [0.5, 0.7], flow: [0.05, -2.2], chan: [N.chan[0] * 0.7, N.chan[1] * 0.7, N.chan[2] * 0.6, 0.35], turn: true, soft: 0.25, add: N.add, a: 0.8, op });
      m.rotation.order = 'YXZ';
      m.rotation.set(0, rot, roll);
      m.scale.setScalar(0.01);
      this.add(m, total, (k) => {
        const t = k * total;
        const d = Math.min(speed * dur, speed * t);
        const end = Math.max(0, (t - dur) / linger);
        m.position.set(x + Math.sin(rot) * d, y, z + Math.cos(rot) * d);
        m.scale.set(w * (1 - end * 0.3), 1, Math.max(0.05, d * (1 - end * 0.35)));
        m.material.erode = 0.08 + end * 0.75;
      });
    }
  }

  /** Струя вперёд: пламя из дула, ледяной выдох, порыв ветра. Нос — в точке, раструб — по направлению. */
  jet(x: number, y: number, z: number, rot: number, len: number, w: number, color: number | PalId, dur: number, op = 1) {
    const N = natureOf(color);
    for (const roll of [0, Math.PI / 2]) {
      const m = flow(trailGeo, { shape: SHAPE.trail, pal: palette(color), rep: [0.5, 0.35 + len * 0.08], flow: [0.05, -2.6], chan: N.chan, bias: N.bias, turn: true, soft: N.soft, add: N.add, a: 1.1, op });
      m.rotation.order = 'YXZ';
      m.rotation.set(0, rot + Math.PI, roll);
      m.position.set(x, y, z);
      this.add(m, dur, (k) => {
        m.scale.set(w * (0.6 + 0.6 * k), 1, len * (0.45 + 0.6 * easeOut(k)));
        m.material.erode = 0.05 + 0.8 * k;
      });
    }
  }

  /** Вихрь частиц, поднимающийся спиралью (превращения, призывы). follow — следовать за героем. */
  swirl(
    x: number,
    z: number,
    o: { r: number; h: number; dur: number; rate: number; colors: number[]; size?: number; arms?: number; spin?: number; inward?: boolean; smoke?: boolean; follow?: () => THREE.Vector3 | null },
  ) {
    const obj = new THREE.Object3D();
    let acc = 0;
    let t = 0;
    const arms = o.arms ?? 3;
    const spin = o.spin ?? 7;
    const rate = o.rate * this.fx.density;
    this.add(obj, o.dur, (k, dt) => {
      t += dt;
      acc += dt * rate * (1 - k * 0.5);
      const p = o.follow?.();
      const cx = p ? p.x : x;
      const cz = p ? p.z : z;
      while (acc >= 1) {
        acc -= 1;
        const arm = Math.floor(Math.random() * arms);
        const a = t * spin + (arm / arms) * Math.PI * 2 + Math.random() * 0.35;
        const rr = o.r * (o.inward ? 1 - k * 0.7 : 0.55 + Math.random() * 0.45);
        const tang = Math.sign(spin) * Math.min(6, Math.abs(spin) * rr * 0.5);
        const em = {
          x: cx + Math.cos(a) * rr,
          y: 0.1 + Math.random() * o.h * 0.25,
          z: cz + Math.sin(a) * rr,
          vx: -Math.sin(a) * tang - (o.inward ? Math.cos(a) * rr : 0),
          vy: o.h * (1.4 + Math.random()),
          vz: Math.cos(a) * tang - (o.inward ? Math.sin(a) * rr : 0),
          life: 0.45 + Math.random() * 0.35,
          size: (o.size ?? 0.2) * (0.7 + Math.random() * 0.6),
          drag: 2.2,
          color: o.colors[(Math.random() * o.colors.length) | 0],
        };
        if (o.smoke) this.fx.puff({ ...em, grow: 1.1, alpha: 0.3 });
        else this.fx.glow({ ...em, grow: -0.2 });
      }
    });
  }

  /** Звёздный блик (четыре луча) — вспышка в точке удара, выстрела, каста. */
  star(x: number, y: number, z: number, color: number, size: number, dur = 0.22) {
    const mat = new THREE.SpriteMaterial({ map: starTex(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, rotation: Math.random() * Math.PI });
    const s = new THREE.Sprite(mat);
    s.position.set(x, y, z);
    s.renderOrder = 7;
    s.scale.setScalar(size * 0.5);
    this.add(s, dur, (k, dt) => {
      s.scale.setScalar(size * (0.5 + easeOut(k) * 0.7));
      mat.opacity = Math.pow(1 - k, 1.2);
      mat.rotation += dt * 1.5;
    });
  }

  /** Светящиеся трещины на земле (лава, сила земли, синее пламя). */
  cracks(x: number, z: number, r: number, color: number, dur: number) {
    // Под свечением — сами разломы: на светлом песке одно сияние не видно
    const y = Math.random() * 6;
    for (const [c, k, op, add] of [[0x1c0f0a, 1.03, 0.8, false], [color, 1, 0.95, false], [palette(color)[2], 1, 0.6, true]] as const) this.decal(crackTex(), x, z, r * k, c, add ? dur * 0.6 : dur, { grow: 0.08, opacity: op, additive: add, turn: y });
  }

  /** Шлейф частиц вдоль пути рывка: точка бежит со скоростью героя. */
  dashTrail(x: number, z: number, rot: number, speed: number, dur: number, emit: (px: number, pz: number) => void) {
    const obj = new THREE.Object3D();
    let t = 0;
    let acc = 0;
    this.add(obj, dur, (_k, dt) => {
      t += dt;
      acc += dt * 60 * this.fx.density;
      while (acc >= 1) {
        acc -= 1;
        const d = Math.min(speed * dur, speed * t) - Math.random() * speed * dt;
        emit(x + Math.sin(rot) * d, z + Math.cos(rot) * d);
      }
    });
  }

  /** Полосы скорости: тонкие светлые шлейфы вдоль направления рывка. */
  speedLines(x: number, z: number, rot: number, colors: number[], n: number, speed: number, dur = 0.35) {
    for (let i = 0; i < n; i++) {
      const m = flow(trailGeo, { shape: SHAPE.trail, pal: palette(colors[i % colors.length]), rep: [0.3, 0.6], flow: [0, -1.5], chan: [0.3, 0, 0, 0.7], turn: true, soft: 0.3, add: 0.6, a: 1.2, op: 0.9 });
      const side = (i - (n - 1) / 2) * 0.3;
      m.position.set(x + Math.cos(rot) * side, 0.35 + Math.random() * 1.3, z - Math.sin(rot) * side);
      m.rotation.y = rot;
      m.scale.set(0.2 + Math.random() * 0.16, 1, 2.5 + Math.random() * 2.5);
      const v = speed * (0.85 + Math.random() * 0.2);
      this.add(m, dur, (k, dt) => {
        m.material.op = 0.9 * (1 - k);
        m.position.x += Math.sin(rot) * v * dt;
        m.position.z += Math.cos(rot) * v * dt;
      });
    }
  }

  // ----------------------------------------------------------------- умения

  /** Чередование сторон взмаха: удары идут то справа налево, то слева направо. */
  private swing = 1;

  /** Взмах меча: серп из трёх слоёв (ореол, цветной след, белая кромка), косой, с искрами по касательной. */
  slash(x: number, z: number, rot: number, color = 0xffffff) {
    const pal: PalId = color === 0xffffff ? 'steel' : 'amber';
    const tint = palette(pal)[1];
    const dir = (this.swing = -this.swing);
    const tilt = dir * (0.22 + Math.random() * 0.18);
    this.arc(x, 0.95, z, rot, { r: 2.95, w: 0.75, theta: 2.7, color: pal, op: 0.95, dir, tilt, sweep: 1.5, dur: 0.36 });
    this.arc(x, 0.95, z, rot, { r: 2.8, w: 0.1, theta: 2.4, color: 0xf4fbff, op: 1, dir, tilt, sweep: 1.5, dur: 0.24 });
    this.light(x + Math.sin(rot) * 1.5, 1.2, z + Math.cos(rot) * 1.5, tint, 7, 4.5, 0.16);
    for (let i = 0; i < 12; i++) {
      const a = rot + dir * (Math.random() - 0.3) * 1.6;
      const d = 2.0 + Math.random() * 0.9;
      const tx = Math.cos(a) * dir;
      const tz = -Math.sin(a) * dir;
      this.fx.glow({ shape: 'spark', x: x + Math.sin(a) * d, y: 0.75 + Math.random() * 0.5, z: z + Math.cos(a) * d, vx: Math.sin(a) * 2 + tx * 6, vy: 0.5 + Math.random() * 1.5, vz: Math.cos(a) * 2 + tz * 6, life: 0.3 + Math.random() * 0.2, size: 0.15, color: Math.random() < 0.5 ? 0xffffff : tint, drag: 3, gravity: 4 });
    }
    // Ветер от клинка гонит пыль по земле
    for (let i = 0; i < 3; i++) {
      const a = rot + (Math.random() - 0.5) * 1.6;
      this.fx.puff({ x: x + Math.sin(a) * 2.2, y: 0.12, z: z + Math.cos(a) * 2.2, vx: Math.cos(a) * dir * 2.4, vy: 0.4, vz: -Math.sin(a) * dir * 2.4, life: 0.5, size: 0.35, grow: 0.9, color: 0xdccdb0, alpha: 0.35, drag: 3 });
    }
  }

  /** Вихрь воина: два вращающихся серпа вокруг героя, кольцо ветра по земле и искры. Следует за героем. */
  whirl(follow: () => THREE.Vector3 | null, dur = 2) {
    const g = new THREE.Group();
    const parts: { m: FlowMesh; op: number; v: number }[] = [];
    const put = (m: FlowMesh, op: number, v: number, y: number) => {
      m.position.y = y;
      m.material.op = 0;
      g.add(m);
      parts.push({ m, op, v });
    };
    // Клинок чертит стальные и золотые серпы
    for (const [pal, r, w, op, y, tilt, v] of [
      ['steel', 3.1, 0.6, 0.95, 0.95, 0.12, -18],
      ['gold', 2.7, 0.42, 0.85, 0.7, -0.16, -15],
      ['steel', 2.2, 0.5, 0.6, 1.5, 0.08, -21],
    ] as const) {
      const m = flow(arcGeo(4.2, w), { shape: SHAPE.arc, pal, rep: [2, 0.4], flow: [1.4, 0.1], chan: [0.2, 0.2, 0, 0.6], soft: 0.25, add: 0.6, erode: 0.12 });
      m.rotation.order = 'YXZ';
      m.rotation.z = tilt;
      m.scale.set(-r, r, r);
      put(m, op, v, y);
    }
    // Смерч: струи ветра расширяются кверху, внизу — кольцо пыли
    for (const [r0, r1, h, pal, op, v] of [[1.0, 1.35, 2.6, 'steel', 0.42, -9], [1.35, 1.1, 0.8, 'dust', 0.5, -6]] as const) {
      const m = flow(coneGeo(r0, r1), { shape: SHAPE.wall, pal, rep: [3, 0.5], flow: [0.5, -0.25], chan: [0.3, 0, 0, 0.7], soft: 0.3, add: pal === 'steel' ? 0.3 : 0, a: 0.4, b: 0.08, erode: 0.32 });
      m.scale.set(r0 * 1.9, h, r0 * 1.9);
      put(m, op, v, 0.02);
    }
    const gr = flow(flatGeo, { shape: SHAPE.vortex, pal: 'dust', rep: [3, 1], flow: [0.05, 0.3], chan: [0.6, 0, 0, 0.4], soft: 0.35, add: 0, a: 4, b: 0.45, erode: 0.25 });
    gr.scale.setScalar(3);
    put(gr, 0.6, -5, 0.06);
    let ended = 0;
    let t = 0;
    this.add(g, dur + 0.3, (_k, dt) => {
      t += dt;
      const p = follow();
      if (p && !ended) g.position.set(p.x, 0, p.z);
      else ended += dt;
      const fade = Math.min(1, t / 0.12) * Math.max(0, 1 - ended / 0.25) * (t > dur ? Math.max(0, 1 - (t - dur) / 0.3) : 1);
      for (const q of parts) {
        q.m.rotation.y += dt * q.v;
        q.m.material.op = q.op * fade;
      }
      if (fade > 0.3 && Math.random() < dt * 55) {
        const a = Math.random() * Math.PI * 2;
        const d = 2.5 + Math.random() * 0.6;
        this.fx.glow({ shape: 'spark', x: g.position.x + Math.cos(a) * d, y: 0.5 + Math.random() * 1.1, z: g.position.z + Math.sin(a) * d, vx: Math.sin(a) * 7 + Math.cos(a) * 2, vy: 0.8, vz: -Math.cos(a) * 7 + Math.sin(a) * 2, life: 0.32, size: 0.17, color: Math.random() < 0.6 ? 0xffffff : 0xffd27a, drag: 3 });
      }
      if (fade > 0.3 && Math.random() < dt * 14) {
        const a = Math.random() * Math.PI * 2;
        this.fx.puff({ shape: Math.random() < 0.4 ? 'chip' : 'smoke', x: g.position.x + Math.cos(a) * 2.4, y: 0.15, z: g.position.z + Math.sin(a) * 2.4, vx: Math.sin(a) * 4, vy: 1.6, vz: -Math.cos(a) * 4, life: 0.6, size: 0.22, grow: 0.4, color: 0xcdbb98, alpha: 0.6, drag: 1.5 });
      }
    });
  }

  /** Совместимость: отдельный всполох вихря (если событие начала вихря пропущено). */
  whirlTrail(x: number, z: number) {
    if (Math.random() < 0.5) {
      const a = Math.random() * Math.PI * 2;
      this.fx.glow({ x: x + Math.cos(a) * 2.6, y: 0.8, z: z + Math.sin(a) * 2.6, vx: -Math.sin(a) * 4, vy: 0.5, vz: Math.cos(a) * 4, life: 0.3, size: 0.15, color: 0xffffff, drag: 2 });
    }
  }

  /** Рывок щитом: золотой щит-волна летит впереди героя, полосы скорости, борозда в пыли. */
  charge(x: number, z: number, rot: number) {
    const speed = 26;
    const dur = 0.27;
    this.light(x, 1.2, z, 0xffe0a0, 18, 7, 0.45);
    this.wall(x, z, 1.7, 1.1, 'gold', 0.32, { op: 0.6 });
    this.speedLines(x, z, rot, [0x8ac0ff, 0xffd070], 6, speed, 0.4);
    this.wake(x, 0.95, z, rot, speed, dur, 1.9, 'gold', 0.95);
    // Щит-призрак с крестом мчится впереди героя и разбивается вспышкой
    const sh = flow(quadGeo, { shape: SHAPE.mark, pal: 'gold', mask: emblemTex('shield'), rep: [0.8, 0.8], flow: [0.05, 0.9], chan: [0.4, 0.6, 0, 0], soft: 0.16, add: 0.55 });
    sh.renderOrder = 6;
    this.add(sh, dur + 0.26, (k) => {
      const t = k * (dur + 0.26);
      const d = Math.min(speed * dur, speed * t) + 1.15;
      const end = Math.max(0, (t - dur) / 0.26);
      sh.position.set(x + Math.sin(rot) * d, 1.15, z + Math.cos(rot) * d);
      sh.scale.setScalar(1.3 * Math.min(1, 0.5 + t * 10) * (1 + end * 0.6));
      sh.material.erode = 0.02 + end * 0.8;
    });
    const [ex, ez] = [x + Math.sin(rot) * speed * dur, z + Math.cos(rot) * speed * dur];
    this.later(dur, () => {
      this.star(ex + Math.sin(rot), 1.0, ez + Math.cos(rot), 0xffe6a0, 3.2, 0.22);
      this.arc(ex, 0.8, ez, rot, { r: 2.2, w: 0.5, theta: 2.6, color: 'gold', sweep: 0.2, dur: 0.3, op: 0.9 });
      this.fx.burst(ex + Math.sin(rot), 0.9, ez + Math.cos(rot), { n: 14, speed: 6, up: 2.5, life: 0.4, size: 0.16, colors: [0xffe090, 0xffffff], gravity: 7, shape: 'spark' });
    });
    // Борозда в пыли вдоль пути
    const sm = texMat(trailTex(), 0x6a5a44, 0, false);
    const skid = new THREE.Mesh(trailGeo, sm);
    skid.rotation.y = rot;
    skid.renderOrder = 2;
    this.add(skid, 1.6, (k) => {
      const d = Math.max(0.05, Math.min(speed * dur, speed * k * 1.6));
      skid.position.set(x + Math.sin(rot) * d, 0.045, z + Math.cos(rot) * d);
      skid.scale.set(1.1, 1, d);
      sm.opacity = 0.3 * (k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5);
    });
    this.dashTrail(x, z, rot, speed, dur, (px, pz) => {
      if (Math.random() < 0.3) this.fx.puff({ x: px + (Math.random() - 0.5), y: 0.2, z: pz + (Math.random() - 0.5), vx: (Math.random() - 0.5) * 2, vy: 0.8, vz: (Math.random() - 0.5) * 2, life: 0.8, size: 0.55, grow: 1.2, color: 0xe8dcc4, alpha: 0.32, drag: 2 });
      else this.fx.glow({ x: px + (Math.random() - 0.5) * 0.8, y: 0.4 + Math.random(), z: pz + (Math.random() - 0.5) * 0.8, vy: 0.5, life: 0.35, size: 0.12, color: Math.random() < 0.5 ? 0xffe8b0 : 0xffffff, drag: 2 });
    });
    this.dust(x, z, 10);
  }

  /** Дрожь камеры от удара в точке: рядом — в полную силу, вдали (чужой бой на другом краю карты) — никакой. */
  rattle(v: number, x: number, z: number) {
    const d = Math.hypot(x - FOCUS.value.x, z - FOCUS.value.z);
    this.shake = Math.max(this.shake, v * Math.min(1, Math.max(0, (24 - d) / 15)));
  }

  explosion(x: number, z: number, r: number) {
    this.light(x, 1.4, z, 0xff8a30, 45, r * 5, 0.6);
    this.star(x, 1.0, z, 0xfff0c0, r * 2.2, 0.2);
    this.flash(x, 0.9, z, 0xffc060, r * 1.6, 0.22);
    this.blast(x, 0.7, z, r * 0.95, 'fire', { n: 7, dur: 0.75 });
    this.wall(x, z, r * 1.35, 1.7, 'fire', 0.5, { op: 0.9 });
    this.decal(scorchTex(), x, z, r * 0.95, 0xffffff, 3, { additive: false, grow: 0.05, opacity: 0.8 });
    this.stain(x, z, r * 0.8, 'lava', 1.3, 0.85);
    this.cracks(x, z, r * 0.85, 0xff6a20, 1.8);
    this.fx.burst(x, 0.6, z, { n: 16, speed: r * 2.2, up: 3.5, life: 0.7, size: 0.5, grow: -0.4, colors: [0xffb040, 0xff8a30, 0xff4a1a], gravity: 1, drag: 2.5, shape: 'flame' });
    this.fx.burst(x, 0.5, z, { n: 26, speed: r * 3, up: 7, life: 0.9, size: 0.15, colors: [0xffd04a, 0xff8a30, 0xffffff], gravity: 11, drag: 0.6, shape: 'spark' });
    this.fx.burst(x, 0.4, z, { n: 9, speed: r * 1.8, up: 6, life: 0.9, size: 0.2, colors: [0x4a3a30, 0x6a5040], gravity: 14, shape: 'chip' }, false);
    this.fx.burst(x, 1.0, z, { n: 8, speed: r * 0.9, up: 2, life: 1.5, size: 0.8, grow: 1.1, colors: [0x6a605a, 0x8a807a, 0xa89c92], drag: 2, alpha: 0.42 }, false);
    this.rattle(0.35, x, z);
  }

  meteor(x: number, z: number, r: number) {
    this.light(x, 2, z, 0xff6a20, 80, r * 6, 1.0);
    this.flashScreen(0.3);
    this.explosion(x, z, r);
    this.blast(x, 1.6, z, r * 0.75, 'fire', { n: 5, dur: 1.1, rise: 2.4 });
    this.pillar(x, z, r * 0.5, 8, 'fire', 0.7, 0xffe0a0);
    this.wall(x, z, r * 1.9, 3, 'fire', 0.75, { op: 0.85 });
    this.wall(x, z, r * 2.2, 1.0, 'dust', 0.9, { op: 0.8, delay: 0.05 });
    this.decal(scorchTex(), x, z, r * 1.2, 0xffffff, 4.5, { additive: false, grow: 0.03, opacity: 0.85 });
    this.stain(x, z, r * 1.05, 'lava', 3.2, 0.95);
    this.cracks(x, z, r * 1.2, 0xff5a10, 4);
    this.rockSpikes(x, z, r * 0.95, 11, 0x5a4a42);
    this.fx.burst(x, 0.3, z, { n: 26, speed: r * 2.2, up: 9, life: 1.2, size: 0.3, colors: [0x5a4a40, 0x7a6858, 0x3a2e28], gravity: 14, drag: 0.5, shape: 'chip' }, false);
    this.fx.burst(x, 0.3, z, { n: 16, speed: r * 2, up: 8, life: 1.3, size: 0.24, colors: [0xffb040, 0xff6a20], gravity: 9, drag: 0.5, shape: 'flame' });
    this.swirl(x, z, { r: r * 0.8, h: 2, dur: 1.4, rate: 40, colors: [0xffb040, 0xff6a20, 0xffe08a], size: 0.18, spin: 2 });
    this.rattle(0.8, x, z);
  }

  nova(x: number, z: number, r: number) {
    this.light(x, 1.2, z, 0x7ad8ff, 65, r * 3, 0.9);
    this.flashScreen(0.12);
    this.star(x, 1.1, z, 0xa8e8ff, 3.4, 0.28);
    this.wall(x, z, r * 1.05, 2.3, 'ice', 0.6, { op: 0.9 });
    this.wall(x, z, r * 0.8, 1.2, 'frost', 0.5, { op: 0.8, delay: 0.06 });
    // Земля промерзает: ледяная корка с прожилками и узор инея
    this.stain(x, z, r * 1.05, 'ice', 2.6, 0.7);
    this.decal(frostTex(), x, z, r * 1.05, 0xf0fbff, 2.6, { grow: 0.12, opacity: 0.8, additive: false });
    const spikes = new THREE.Group();
    const mats = [
      toon(0x6cc0f0, { transparent: true, opacity: 0.88, emissive: 0x0e5aa8, emissiveIntensity: 0.45, vertexColors: true, rough: 0.12 }),
      toon(0xb8e6ff, { transparent: true, opacity: 0.92, emissive: 0x1a7ac8, emissiveIntensity: 0.35, vertexColors: true, rough: 0.1 }),
    ];
    // Друзы: большой кристалл и мелкие у подножия, выше к краю
    const n = DETAIL.level === 1 ? 18 : 34;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + Math.random() * 0.25;
      const q = Math.sqrt((i + 1.5) / n);
      const d = r * (0.24 + 0.68 * q);
      const big = i % 3 === 0;
      const h = (big ? 1.25 + q * 0.75 : 0.55 + Math.random() * 0.4) * (0.9 + Math.random() * 0.25);
      const sp = new THREE.Mesh(crystalGeo(i), mats[i % 2]);
      const w = (big ? 1.75 : 1.25) * (0.85 + Math.random() * 0.3);
      sp.scale.set(w, h, w);
      sp.position.set(Math.cos(a) * d, -0.04, Math.sin(a) * d);
      const lean = 0.35 + Math.random() * 0.35;
      sp.rotation.set(Math.sin(a) * lean, Math.random() * 3, -Math.cos(a) * lean);
      sp.userData = { h, q };
      spikes.add(sp);
    }
    spikes.position.set(x, 0, z);
    // Кристаллы вырастают волной от центра и осыпаются
    this.add(spikes, 1.25, (k) => {
      const t = k * 1.25;
      for (const c of spikes.children) {
        const { h, q } = c.userData as { h: number; q: number };
        const up = Math.max(0, Math.min(1, (t - q * 0.16) / 0.13));
        c.scale.y = Math.max(0.01, h * (easeOut(up) + 0.14 * Math.sin(up * Math.PI)) * (k > 0.78 ? 1 - (k - 0.78) / 0.22 : 1));
      }
      if (k > 0.74 && Math.random() < 0.7) {
        const a = Math.random() * Math.PI * 2;
        const d = r * (0.3 + Math.random() * 0.6);
        this.fx.puff({ shape: 'shard', x: x + Math.cos(a) * d, y: 0.3 + Math.random() * 0.8, z: z + Math.sin(a) * d, vx: Math.cos(a) * 1.5, vy: 2.5, vz: Math.sin(a) * 1.5, life: 0.5, size: 0.2, color: Math.random() < 0.5 ? 0xffffff : 0x9fdcff, gravity: 8 });
      }
    });
    this.fx.burst(x, 0.6, z, { n: 22, speed: r * 2.4, up: 3, life: 0.7, size: 0.26, colors: [0xffffff, 0xbfe8ff, 0x7accff], drag: 1.6, gravity: 5, shape: 'shard' }, false);
    this.fx.burst(x, 0.5, z, { n: 22, speed: r * 2.6, up: 1.5, life: 0.7, size: 0.18, colors: [0xffffff, 0x9fe8ff, 0x4ac0ff], drag: 2, shape: 'spark' });
    this.fx.burst(x, 0.3, z, { n: 12, speed: r * 1.5, up: 0.5, life: 1.4, size: 0.9, grow: 1.1, colors: [0xe8f6ff, 0xc8e8fa], drag: 2.5, alpha: 0.4 }, false);
    // Снежинки
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * r;
      this.fx.puff({ shape: 'snow', spin: (Math.random() - 0.5) * 3, x: x + Math.cos(a) * d, y: 1.6 + Math.random() * 1.8, z: z + Math.sin(a) * d, vx: (Math.random() - 0.5) * 0.6, vy: -0.8, vz: (Math.random() - 0.5) * 0.6, life: 1.8, size: 0.2, color: 0xffffff, alpha: 0.95 });
    }
  }

  warcry(x: number, z: number, r: number) {
    this.light(x, 1.8, z, 0xff6a2a, 40, r * 1.5, 0.8);
    this.flashScreen(0.08);
    this.star(x, 1.9, z, 0xffa040, 2.6, 0.3);
    this.pillar(x, z, 0.8, 5.5, 'rage', 0.75, 0xffb050);
    // Волны рёва: одна за другой, всё шире
    for (let i = 0; i < 3; i++) this.wall(x, z, r * (0.55 + i * 0.2), 2.1 - i * 0.4, i === 1 ? 'gold' : 'rage', 0.7, { op: 0.75 - i * 0.12, delay: i * 0.1 });
    this.sigil('warrior', x, z, 2.7, 0xe8491a, 1.3, { spin: 0.8, op: 0.75 });
    // Призрачные мечи встают кругом — клятва дружины
    const N = 6;
    const g = new THREE.Group();
    const mats = [texMat(emblemTex('sword'), 0xff8a1a, 0, false), texMat(emblemTex('sword'), 0xffe9a8, 0, true)];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      for (const m of mats) {
        m.polygonOffset = false;
        const q = new THREE.Mesh(quadGeo, m);
        q.renderOrder = 5;
        q.scale.set(0.95, 0.95, 1);
        q.position.set(Math.sin(a) * 2.1, 1.0, Math.cos(a) * 2.1);
        q.rotation.set(0, a, 0);
        g.add(q);
      }
    }
    g.position.set(x, 0, z);
    this.add(g, 1.15, (k) => {
      g.rotation.y = 0.5 + k * 1.1;
      g.position.y = -1.6 * (1 - easeOut(Math.min(1, k / 0.25))) + 0.9 * Math.max(0, k - 0.5);
      const f = Math.min(1, k * 7) * (k > 0.55 ? 1 - (k - 0.55) / 0.45 : 1);
      mats[0].opacity = 0.9 * f;
      mats[1].opacity = 0.6 * f;
    });
    this.emblem('shield', x, 3.1, z, 'gold', 1.9, 1.1);
    this.swirl(x, z, { r: 1.3, h: 2.2, dur: 0.9, rate: 70, colors: [0xff5a2a, 0xffc040, 0xffe8a0], size: 0.34, spin: 8 });
    // Кольцо искр, бегущее наружу
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      this.fx.glow({ shape: 'spark', x: x + Math.cos(a) * 1.2, y: 0.3, z: z + Math.sin(a) * 1.2, vx: Math.cos(a) * 6.5, vy: 2 + Math.random() * 2, vz: Math.sin(a) * 6.5, life: 0.7, size: 0.2, color: i % 2 ? 0xff5a2a : 0xffc040, drag: 1.5 });
    }
    this.dust(x, z, 12);
    this.rattle(0.35, x, z);
  }

  slam(x: number, z: number, r: number) {
    this.light(x, 1, z, 0xffd080, 26, r * 3, 0.45);
    this.wall(x, z, r * 1.1, 1.6, 0xffb070, 0.5, { op: 0.65 });
    this.ring(x, z, r * 1.1, 0xffa060, 0.6);
    this.ring(x, z, r * 0.6, 0xffffff, 0.3);
    this.flashDisc(x, z, r, 0xff3020, 0.3);
    this.decal(scorchTex(), x, z, r * 0.65, 0xc8a080, 2.5, { additive: false, grow: 0.03, opacity: 0.6 });
    this.fx.burst(x, 0.2, z, { n: 34, speed: r * 2, up: 6, life: 0.9, size: 0.35, colors: [0x7a6a5a, 0x9a8a7a, 0x5a4a3a], gravity: 14 }, false);
    this.fx.burst(x, 0.4, z, { n: 14, speed: r, up: 1, life: 1.3, size: 1.0, grow: 1.1, colors: [0xc8b090], alpha: 0.42 }, false);
    this.rattle(0.8, x, z);
  }

  /** Двойной удар охотника: два косых серпа крест-накрест (синее пламя и тень) и искры. */
  twin(x: number, z: number, rot: number) {
    this.light(x + Math.sin(rot), 1.2, z + Math.cos(rot), 0x7aa8ff, 9, 4, 0.16);
    const t = 0.45 + Math.random() * 0.15;
    for (const [pal, dir, tilt, delay] of [
      ['raven', 1, t, 0],
      ['shadow', -1, -t, 0.05],
    ] as const) {
      const go = () => {
        this.arc(x, 0.95, z, rot, { r: 2.6, w: 0.62, theta: 2.4, color: pal, op: 1, dir, tilt, sweep: 1.6, dur: 0.34 });
        this.arc(x, 0.95, z, rot, { r: 2.5, w: 0.12, theta: 2.1, color: pal === 'raven' ? 0xeaf2ff : 0xe8d0ff, op: 0.95, dir, tilt, sweep: 1.6, dur: 0.22 });
      };
      if (delay) this.later(delay, go);
      else go();
    }
    this.star(x + Math.sin(rot) * 1.6, 1.0, z + Math.cos(rot) * 1.6, 0x9ac0ff, 1.8, 0.18);
    for (let i = 0; i < 10; i++) {
      const a = rot + (Math.random() - 0.5) * 1.4;
      const d = 1.4 + Math.random() * 0.9;
      const blue = Math.random() < 0.6;
      this.fx.glow({ shape: blue ? 'flame' : 'spark', x: x + Math.sin(a) * d, y: 0.8 + Math.random() * 0.4, z: z + Math.cos(a) * d, vx: Math.sin(a) * 3.5, vy: 1.4, vz: Math.cos(a) * 3.5, life: 0.38, size: blue ? 0.24 : 0.15, color: blue ? 0x4a86ff : 0xb070ff, drag: 3 });
    }
  }

  /** Вызвать действие с задержкой (через пустой объект-таймер). */
  later(delay: number, fn: () => void) {
    let done = false;
    this.add(new THREE.Object3D(), delay, (k) => {
      if (k >= 1 && !done) {
        done = true;
        fn();
      }
    });
  }

  /** Теневой рывок: клочья тени вдоль пути, сине-фиолетовые полосы и вспышка в конце. */
  shadowDash(x: number, z: number, rot: number) {
    const speed = 30;
    const dur = 0.22;
    this.light(x, 1.2, z, 0x5a92ff, 22, 7, 0.5);
    this.vortex(x, z, 1.9, 'shadow', 0.55, { spin: 9, op: 0.9 });
    this.blast(x, 0.8, z, 0.9, 'shadow', { n: 4, dur: 0.5, smoke: null });
    this.speedLines(x, z, rot, [0x5a92ff, 0x9a5aff], 5, speed, 0.38);
    const ex = x + Math.sin(rot) * speed * dur;
    const ez = z + Math.cos(rot) * speed * dur;
    this.wake(x, 0.95, z, rot, speed, dur, 2.1, 'shadow', 1, 0.34);
    this.wake(x, 0.85, z, rot, speed, dur, 0.9, 'raven', 1, 0.24);
    this.dashTrail(x, z, rot, speed, dur, (px, pz) => {
      if (Math.random() < 0.4) this.fx.puff({ x: px + (Math.random() - 0.5) * 0.7, y: 0.4 + Math.random() * 1.2, z: pz + (Math.random() - 0.5) * 0.7, vx: (Math.random() - 0.5) * 1.5, vy: 0.4, vz: (Math.random() - 0.5) * 1.5, life: 0.8, size: 0.65, grow: 1.1, color: Math.random() < 0.5 ? 0x2a1a44 : 0x44306a, alpha: 0.5, drag: 2 });
      else this.fx.glow({ shape: Math.random() < 0.5 ? 'wisp' : 'flame', x: px + (Math.random() - 0.5) * 0.8, y: 0.3 + Math.random() * 1.4, z: pz + (Math.random() - 0.5) * 0.8, vy: 0.9, life: 0.5, size: 0.26, color: Math.random() < 0.6 ? 0x4a86ff : 0xb070ff, drag: 2 });
    });
    this.later(dur, () => {
      this.star(ex, 1.0, ez, 0x9ac0ff, 2.4, 0.22);
      this.blast(ex, 0.8, ez, 0.9, 'raven', { n: 4, dur: 0.45, smoke: 'shadow' });
      this.fx.burst(ex, 0.9, ez, { n: 16, speed: 4, up: 1.5, life: 0.45, size: 0.18, colors: [0x5a92ff, 0xb070ff, 0xffffff], drag: 2.5, shape: 'spark' });
    });
  }

  /** Превращение в ворона: столп синего пламени, вихрь перьев, руны и трещины. */
  demon(x: number, z: number, r: number) {
    this.light(x, 1.6, z, 0x5a92ff, 40, 10, 1.0);
    this.flashScreen(0.12);
    this.pillar(x, z, 1.25, 7, 'raven', 0.95, 0xdce8ff);
    this.wall(x, z, r * 1.5, 2.4, 'raven', 0.65, { op: 0.95 });
    this.wall(x, z, r * 1.1, 1.3, 'shadow', 0.6, { op: 0.95, delay: 0.08 });
    this.vortex(x, z, 3, 'shadow', 1.1, { spin: -4, op: 0.85 });
    this.sigil('hunter', x, z, 2.3, 0x2f62e8, 1.4, { spin: -1.6, op: 0.85 });
    this.cracks(x, z, 2.8, 0x4a86ff, 1.6);
    this.star(x, 1.6, z, 0xb0ccff, 3.6, 0.35);
    // Над героем раскрывается веер вороньих перьев
    this.emblem('demon', x, 3.5, z, 'raven', 3, 1.25, { rise: 0.9 });
    this.swirl(x, z, { r: 1.2, h: 2.5, dur: 1.0, rate: 80, colors: [0x4a80ff, 0x5a92ff, 0xb070ff], size: 0.42, spin: -9 });
    this.swirl(x, z, { r: 1.4, h: 1.2, dur: 0.8, rate: 24, colors: [0x2a1a44, 0x3a2a58], size: 0.7, spin: -5, smoke: true });
    this.rattle(0.4, x, z);
  }

  /** Удар голема о землю. */
  golemSlam(x: number, z: number, r: number) {
    this.light(x, 1, z, 0x9ad8ff, 20, r * 3, 0.4);
    this.wall(x, z, r * 1.15, 1.2, 'dust', 0.5, { op: 0.85 });
    this.wall(x, z, r * 0.9, 0.9, 'spirit', 0.4, { op: 0.8 });
    this.cracks(x, z, r * 0.85, 0x3ae0e8, 1.0);
    this.rockSpikes(x, z, r * 0.7, 6, 0x8a8478);
    this.decal(scorchTex(), x, z, r * 0.6, 0xa89880, 1.6, { additive: false, grow: 0.05, opacity: 0.45 });
    this.fx.burst(x, 0.2, z, { n: 18, speed: r * 2, up: 5, life: 0.7, size: 0.26, colors: [0x7a7268, 0x9a9288, 0xb8b0a4], gravity: 12, shape: 'chip' }, false);
    this.dust(x, z, 6);
    this.rattle(0.22, x, z);
  }

  /** Появление помощника: столп духов, двойной круг рун, затягивающийся вихрь. */
  summon(x: number, z: number, big = false) {
    this.light(x, 1, z, 0x6ff0ff, big ? 30 : 16, big ? 9 : 6, 0.7);
    const r = big ? 1.9 : 1.25;
    this.pillar(x, z, big ? 1.1 : 0.65, big ? 5.5 : 3.6, 'spirit', 0.8, 0xe8ffff);
    this.sigil('summoner', x, z, r, 0x0ea8ac, 1.1, { spin: 1.6, op: 0.85 });
    this.vortex(x, z, r * 1.35, 'spirit', 0.7, { spin: 7, op: 0.7 });
    this.star(x, 0.9, z, 0xc8ffff, big ? 3 : 2, 0.3);
    this.emblem(big ? 'mask' : 'wolf', x, big ? 2.9 : 1.9, z, 'spirit', big ? 2.2 : 1.5, 1.0, { rise: 0.8 });
    this.swirl(x, z, { r: r * 1.3, h: 1.6, dur: 0.6, rate: big ? 90 : 55, colors: [0x2ad8d8, 0x9ffff8, 0x2ab8c8], size: 0.24, spin: 6, inward: true });
    for (let i = 0; i < (big ? 12 : 7); i++) {
      // Души предков вьются вверх
      const a = Math.random() * Math.PI * 2;
      this.fx.glow({ shape: 'wisp', x: x + Math.cos(a) * r * 0.7, y: 0.3, z: z + Math.sin(a) * r * 0.7, vx: -Math.sin(a), vy: 2 + Math.random() * 1.6, vz: Math.cos(a), life: 0.9, size: 0.36, color: Math.random() < 0.6 ? 0x3ae8e0 : 0xc8fffa, drag: 0.6 });
    }
    if (big) {
      // Голем собирается из камней, вылетающих из земли
      this.fx.burst(x, 0.2, z, { n: 18, speed: 2.5, up: 6, life: 0.9, size: 0.28, colors: [0x9a9288, 0xb0a8a0, 0x8a8278], gravity: 12, shape: 'chip' }, false);
      this.rockSpikes(x, z, 1.7, 7, 0x8a8478);
      this.cracks(x, z, 1.9, 0x2ad8d8, 1.4);
      this.dust(x, z, 10);
      this.rattle(0.2, x, z);
    }
  }

  /** Удар когтями: три рваных серпа-когтя наискось и оранжевые искры. */
  rend(x: number, z: number, rot: number) {
    this.light(x + Math.sin(rot), 1.2, z + Math.cos(rot), 0xffb070, 9, 4, 0.16);
    const dir = (this.swing = -this.swing);
    const tilt = dir * (0.75 + Math.random() * 0.15);
    // Общий рваный мах и три когтя поверх
    this.arc(x, 1.0, z, rot, { r: 2.65, w: 0.6, theta: 2.0, color: 'blood', op: 0.75, dir, tilt, sweep: 1.3, dur: 0.34, additive: false });
    for (let i = -1; i <= 1; i++) {
      const r = 2.15 + i * 0.36;
      this.arc(x, 1.0 + i * 0.14, z, rot, { r, w: 0.24, theta: 1.9, color: 'amber', op: 1, dir, tilt, sweep: 1.3, dur: 0.3 });
      this.arc(x, 1.0 + i * 0.14, z, rot, { r: r - 0.02, w: 0.07, theta: 1.7, color: 0xfff0d8, op: 1, dir, tilt, sweep: 1.3, dur: 0.22 });
    }
    for (let i = 0; i < 9; i++) {
      const a = rot + (Math.random() - 0.5) * 1.4;
      this.fx.glow({ shape: 'spark', x: x + Math.sin(a) * 1.8, y: 0.7 + Math.random() * 0.6, z: z + Math.cos(a) * 1.8, vx: Math.sin(a) * 4, vy: 1.4, vz: Math.cos(a) * 4, life: 0.3, size: 0.16, color: Math.random() < 0.6 ? 0xffc080 : 0xff5a3a, drag: 3, gravity: 4 });
    }
  }

  /** Оборотень оттолкнулся для прыжка: пыль, кольцо и короткая волна. */
  pounce(x: number, z: number) {
    this.wall(x, z, 1.7, 1.1, 'dust', 0.4, { op: 0.9 });
    this.vortex(x, z, 1.8, 'amber', 0.4, { spin: -8, op: 0.7, out: true });
    this.fx.burst(x, 0.2, z, { n: 10, speed: 3, up: 4, life: 0.6, size: 0.2, colors: [0x9a8a7a, 0xb0a090], gravity: 10, shape: 'chip' }, false);
    this.dust(x, z, 12);
  }

  /** Приземление после прыжка: ударная волна, каменные клыки, раскалённые трещины. */
  pounceLand(x: number, z: number, r: number) {
    this.light(x, 1, z, 0xffb060, 34, r * 3, 0.5);
    this.star(x, 0.8, z, 0xffd8a0, 2.8, 0.22);
    this.rockSpikes(x, z, r * 0.85, 9);
    this.wall(x, z, r * 1.3, 1.5, 'dust', 0.55, { op: 0.9 });
    this.wall(x, z, r * 0.95, 1.5, 'amber', 0.42, { op: 0.9 });
    this.cracks(x, z, r * 0.95, 0xff7a30, 1.2);
    // Следы когтей крест-накрест по земле
    for (const a of [0.6, -0.6])
      for (const o of [-0.35, 0, 0.35]) {
        const m = new THREE.Mesh(flatGeo, texMat(cutTex(), o ? 0xff8a3a : 0xffe0b0, 1, false));
        m.position.set(x + Math.cos(a) * o, 0.07, z + Math.sin(a) * o);
        m.rotation.y = a;
        m.renderOrder = 3;
        this.add(m, 0.9, (k) => {
          m.scale.set(0.18, 1, r * 0.95 * easeOut(Math.min(1, k * 6)));
          (m.material as THREE.MeshBasicMaterial).opacity = 1 - k * k;
        });
      }
    this.decal(scorchTex(), x, z, r * 0.6, 0xb8a080, 1.6, { additive: false, grow: 0.05, opacity: 0.5 });
    this.fx.burst(x, 0.2, z, { n: 20, speed: r * 2, up: 5, life: 0.7, size: 0.25, colors: [0x9a8a7a, 0xb0a090], gravity: 12, shape: 'chip' }, false);
    this.fx.burst(x, 0.4, z, { n: 14, speed: r * 2.4, up: 2, life: 0.4, size: 0.16, colors: [0xffc080, 0xffffff], gravity: 5, shape: 'spark' });
    this.dust(x, z, 14);
    this.rattle(0.4, x, z);
  }

  /** Вой: звуковые волны — три стенки одна за другой и золотой ореол над головой. */
  howl(x: number, z: number, r: number) {
    this.light(x, 1.8, z, 0xa8c8ff, 34, r * 1.7, 0.9);
    this.flashScreen(0.08);
    // Луна встаёт за спиной, перед ней — воющий волк
    this.emblem('moon', x, 3.5, z, [0x3a5ab0, 0xa8c4f4, 0xf6faff], 3.6, 1.3, { rise: 0.5, add: 0.15, order: 5 });
    this.emblem('wolf', x, 3.45, z, [0x060c20, 0x16244e, 0x3a5aa8], 2.1, 1.25, { rise: 0.5, add: 0 });
    for (let i = 0; i < 3; i++) this.wall(x, z, r * (0.95 - i * 0.12), 1.9 - i * 0.35, i === 1 ? 'amber' : 'moon', 0.65, { op: 0.75 - i * 0.1, delay: i * 0.14, from: 0.1 });
    this.sigil('werewolf', x, z, 2.2, 0x4a7ae0, 1.3, { spin: -0.8, op: 0.75 });
    // Кольца звука в воздухе
    for (let i = 0; i < 3; i++) {
      const m = flow(flatGeo, { shape: SHAPE.ring, pal: i === 1 ? 'amber' : 'moon', rep: [6, 0.8], flow: [0.05, -0.6], chan: [0.3, 0.3, 0, 0.4], soft: 0.3, add: 0.6, a: 0.72, b: 0.95, op: 0 });
      m.position.set(x, 1.8, z);
      m.scale.setScalar(0.01);
      this.add(m, 0.75, (k) => {
        const kk = Math.max(0, k - i * 0.18) / (1 - i * 0.18);
        m.scale.setScalar(Math.max(0.01, r * (0.12 + easeOut(kk) * 0.7)));
        m.position.y = 1.8 + kk * 0.6;
        m.material.erode = 0.1 + kk * 0.6;
        m.material.op = 0.8 * (1 - kk) * (k > i * 0.18 ? 1 : 0);
      });
    }
    this.star(x, 1.9, z, 0xdce8ff, 2, 0.25);
    this.fx.burst(x, 1.8, z, { n: 20, speed: 4, up: 1.5, life: 0.7, size: 0.2, colors: [0xbcd4ff, 0xffffff, 0xffd090], drag: 2, shape: 'star' });
    this.dust(x, z, 10);
    this.rattle(0.32, x, z);
  }

  /** Превращение в зверя: огненно-рыжий столп, вихрь шерсти и искр, трещины. */
  beast(x: number, z: number) {
    this.light(x, 1.8, z, 0xff8a3a, 45, 11, 1.1);
    this.flashScreen(0.16);
    this.pillar(x, z, 1.35, 6.5, 'amber', 0.9, 0xffe0a0);
    this.wall(x, z, 3.3, 2.1, 'amber', 0.65, { op: 0.95 });
    this.wall(x, z, 2.4, 1.2, 'blood', 0.55, { op: 0.9, delay: 0.08 });
    this.sigil('werewolf', x, z, 2.4, 0xe06a14, 1.4, { spin: -1.4, op: 0.85 });
    this.cracks(x, z, 2.8, 0xff5a1a, 1.6);
    this.star(x, 1.6, z, 0xffd090, 3.6, 0.35);
    this.emblem('wolf', x, 3.5, z, 'rage', 3.1, 1.2, { rise: 0.8 });
    this.swirl(x, z, { r: 1.3, h: 2.2, dur: 0.9, rate: 70, colors: [0xffa040, 0xff5a2a, 0xffc070], size: 0.4, spin: 8 });
    // Клочья шерсти летят во все стороны
    this.fx.burst(x, 1.2, z, { n: 22, speed: 4.5, up: 4, life: 0.9, size: 0.2, colors: [0x8a5a36, 0x6a4a2a, 0xd8b088], gravity: 7, shape: 'splint' }, false);
    this.dust(x, z, 14);
    this.rattle(0.45, x, z);
  }

  /** Выстрел мушкетона: огненный конус из дула, звезда-вспышка, искры веером и клубы дыма. */
  muzzle(x: number, z: number, rot: number, big = true) {
    this.light(x + Math.sin(rot) * 1.2, 1.3, z + Math.cos(rot) * 1.2, 0xffc060, big ? 20 : 10, 6, 0.18);
    const mx = x + Math.sin(rot) * (big ? 1.0 : 0.75);
    const mz = z + Math.cos(rot) * (big ? 1.0 : 0.75);
    const y = 0.95;
    this.flash(mx, y, mz, 0xffd070, big ? 1.5 : 0.8, 0.12);
    this.star(mx, y, mz, 0xffe0a0, big ? 2 : 1, 0.12);
    if (big) {
      // Языки пламени веером (по числу дробин)
      for (const off of [-0.24, 0, 0.24]) this.jet(mx, y, mz, rot + off, off ? 2.6 : 3.3, off ? 0.75 : 1.05, 'fire', 0.2);
      this.blast(mx, y, mz, 0.55, 'fire', { n: 3, dur: 0.3 });
      for (let i = 0; i < 12; i++) {
        const a = rot + (Math.random() - 0.5) * 0.7;
        const sp = 9 + Math.random() * 7;
        this.fx.glow({ shape: 'spark', x: mx, y, z: mz, vx: Math.sin(a) * sp, vy: Math.random() * 1.8, vz: Math.cos(a) * sp, life: 0.28, size: 0.14, color: Math.random() < 0.5 ? 0xffe080 : 0xff9a30, drag: 4, gravity: 6 });
      }
    }
    this.fx.burst(mx, y, mz, { n: big ? 6 : 4, speed: 2.5, up: 0.5, life: 0.25, size: 0.16, colors: [0xffe080, 0xff9a30], drag: 3 });
    for (let i = 0; i < (big ? 6 : 1); i++) this.fx.puff({ x: mx + Math.sin(rot) * i * 0.3, y, z: mz + Math.cos(rot) * i * 0.3, vx: Math.sin(rot) * (1.2 + i * 0.4), vy: 0.6, vz: Math.cos(rot) * (1.2 + i * 0.4), life: 1.0, size: 0.42, grow: 0.9, color: 0xc8c0b8, alpha: 0.5, drag: 1.5 });
  }

  /** Землетрясение: каменная волна, клыки из земли, раскалённые трещины и пыль по кругу. */
  quake(x: number, z: number, r: number) {
    this.light(x, 1, z, 0xffa040, 60, r * 2.6, 0.9);
    this.flashScreen(0.16);
    this.star(x, 0.6, z, 0xffd090, 3, 0.25);
    // С неба обрушивается призрачный молот предков
    this.emblem('hammer', x, 2.3, z, 'lava', 3.4, 0.95, { rise: 0.2, drop: 4, spin: 0.35 });
    this.rockSpikes(x, z, r, DETAIL.level === 1 ? 14 : 24, 0x7a6856);
    this.wall(x, z, r * 1.15, 1.9, 'dust', 0.8, { op: 0.95 });
    this.wall(x, z, r * 0.9, 1.6, 'lava', 0.6, { op: 0.95 });
    this.stain(x, z, r * 0.8, 'lava', 2.0, 0.9);
    this.cracks(x, z, r * 1.0, 0xff8a30, 2.4);
    this.sigil('dwarf', x, z, r * 0.5, 0xffa030, 1.3, { spin: 0.6, op: 0.7 });
    this.decal(scorchTex(), x, z, r * 0.8, 0x9a8a70, 2.5, { additive: false, grow: 0.04, opacity: 0.6 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const d = r * (0.5 + Math.random() * 0.5);
      this.fx.burst(x + Math.cos(a) * d, 0.2, z + Math.sin(a) * d, { n: 2, speed: 1.8, up: 6.5, life: 0.9, size: 0.3, colors: [0x8a7a6a, 0xb0a090, 0x6a5a4c], gravity: 14, shape: 'chip' }, false);
      this.fx.puff({ x: x + Math.cos(a) * r * 0.9, y: 0.3, z: z + Math.sin(a) * r * 0.9, vx: Math.cos(a) * 2, vy: 0.9, vz: Math.sin(a) * 2, life: 1.2, size: 0.9, grow: 1.1, color: 0xd8c8a8, alpha: 0.42, drag: 2 });
    }
    this.fx.burst(x, 0.3, z, { n: 22, speed: r * 1.8, up: 5, life: 0.8, size: 0.17, colors: [0xffd090, 0xff8a30], gravity: 8, shape: 'spark' });
    this.rattle(0.75, x, z);
  }

  /** Сундук-приманка шлёпнулся на землю: монеты, пыль, знак весов. */
  chestDown(x: number, z: number) {
    this.light(x, 1, z, 0xffc040, 16, 5, 0.4);
    this.sigil('trader', x, z, 1.6, 0xe0a018, 1, { spin: 1.8, op: 0.85 });
    this.emblem('coin', x, 2.3, z, 'coin', 1.3, 0.8);
    this.wall(x, z, 1.5, 0.8, 'dust', 0.4, { op: 0.8 });
    this.star(x, 1.0, z, 0xfff0c0, 2.2, 0.22);
    this.fx.burst(x, 0.8, z, { n: 16, speed: 3.2, up: 4, life: 0.7, size: 0.18, colors: [0xffd23a, 0xffffff, 0xffb020], gravity: 9, shape: 'star' });
    this.dust(x, z, 8);
  }

  /** Турель собрана: золотой круг, столбик света, искры и болтики. */
  turretUp(x: number, z: number) {
    this.light(x, 1, z, 0xffc040, 14, 5, 0.4);
    this.sigil('dwarf', x, z, 1.5, 0xf09a14, 0.95, { spin: 2.6, op: 0.85 });
    this.emblem('gear', x, 2.4, z, 'gold', 1.5, 0.85);
    this.wall(x, z, 1.5, 0.9, 'gold', 0.42, { op: 0.8 });
    this.star(x, 1.0, z, 0xfff0c0, 2.2, 0.22);
    this.fx.burst(x, 0.8, z, { n: 20, speed: 4, up: 4, life: 0.6, size: 0.16, colors: [0xffd060, 0xffffff, 0xffa030], gravity: 9, shape: 'spark' });
    this.fx.burst(x, 0.6, z, { n: 10, speed: 2.5, up: 4.5, life: 0.8, size: 0.16, colors: [0x8a8a92, 0xc8a24a], gravity: 12, shape: 'chip' }, false);
    this.dust(x, z, 8);
  }

  /** Волна духов от тотема: бирюзовая стенка расходится до края круга (часто — дёшево). */
  totemPulse(x: number, z: number, r: number) {
    this.light(x, 1.2, z, 0x6ff0ff, 10, r * 1.6, 0.35);
    this.ring(x, z, r, 'spirit', 0.6, 0.1, 0.1, 0.55);
    this.sigil('summoner', x, z, 1.3, 0x0ea8ac, 0.7, { spin: 1.5, op: 0.6 });
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = r * (0.3 + Math.random() * 0.6);
      this.fx.glow({ shape: 'wisp', x: x + Math.cos(a) * d, y: 0.15, z: z + Math.sin(a) * d, vy: 1.6, life: 0.6, size: 0.27, color: Math.random() < 0.6 ? 0x3ae8e0 : 0xd0fffa });
    }
  }

  /** Исчезновение помощника. */
  /** Двойник Тени: чернила вытекают из-под ног хозяина и встают фигуркой. */
  doubleUp(x: number, z: number) {
    this.vortex(x, z, 1.5, 'ink', 0.7, { spin: 7, op: 0.9 });
    this.ring(x, z, 1.5, 'lantern', 0.4, 0.1, 0.3, 0.8);
    this.blast(x, 0.5, z, 0.7, 'ink', { n: 4, dur: 0.45, smoke: null, rise: 1.1 });
    this.light(x, 1, z, 0xffa040, 7, 4, 0.3);
    this.fx.burst(x, 0.3, z, { n: 9, speed: 2, up: 3, life: 0.5, size: 0.15, colors: [0xffb86b, 0xffe0a0, 0x6a78c8], gravity: 3, shape: 'spark' });
  }

  unsummon(x: number, z: number) {
    this.blast(x, 0.7, z, 0.7, 'spirit', { n: 3, dur: 0.5, smoke: null });
    this.star(x, 0.8, z, 0xc8ffff, 1.6, 0.25);
    this.fx.burst(x, 0.6, z, { n: 9, speed: 1.2, up: 3.5, life: 0.9, size: 0.32, colors: [0x3ae8e0, 0xd0ffff], drag: 1.5, shape: 'wisp' });
  }

  /** Перекат лучника: зелёный вихрь ветра у земли, листья и пыль вдоль пути. */
  roll(x: number, z: number, rot: number) {
    const speed = 22;
    const dur = 0.22;
    const [sn, cs] = [Math.sin(rot), Math.cos(rot)];
    // Порыв ветра: два завитка по бокам и поток следом
    for (const d of [1, -1]) this.arc(x + sn * 1.6, 0.5, z + cs * 1.6, rot + (d * Math.PI) / 2, { r: 1.6, w: 0.5, theta: 3.6, color: 'wind', op: 0.9, sweep: 2.6 * d, dur: 0.38, dir: d });
    this.wake(x, 0.7, z, rot, speed, dur, 1.8, 'wind', 0.95);
    this.speedLines(x, z, rot, [0xb8e890, 0xe8ffd0], 4, speed, 0.32);
    this.dashTrail(x, z, rot, speed, dur, (px, pz) => {
      const q = Math.random();
      if (q < 0.25) this.fx.puff({ x: px + (Math.random() - 0.5) * 0.6, y: 0.2, z: pz + (Math.random() - 0.5) * 0.6, vy: 0.6, life: 0.6, size: 0.4, grow: 0.7, color: 0xd8c8a8, alpha: 0.45, drag: 2 });
      else if (q < 0.75) this.fx.puff({ shape: 'leaf', x: px + (Math.random() - 0.5) * 1.2, y: 0.2 + Math.random(), z: pz + (Math.random() - 0.5) * 1.2, vx: (Math.random() - 0.5) * 4 + sn * 3, vy: 1.5 + Math.random() * 2, vz: (Math.random() - 0.5) * 4 + cs * 3, life: 0.9, size: 0.2, color: [0x6ab83a, 0x8ad04a, 0xc8d858][(Math.random() * 3) | 0], drag: 2, gravity: 3 });
      else this.fx.glow({ x: px, y: 0.3 + Math.random() * 0.9, z: pz, vx: sn * 5, vy: 0.4, vz: cs * 5, life: 0.35, size: 0.14, color: 0xd8ffb0, drag: 2 });
    });
    this.dust(x, z, 8);
  }

  /**
   * Постоянные следы состояний героя (зовётся каждый кадр): рывки оставляют шлейф своего цвета,
   * ворон и зверь горят, клич и ярость тлеют искрами у ног.
   */
  aura(cls: HeroClass, st: string, x: number, z: number, dt: number) {
    const r = Math.random;
    if (st.includes('d')) {
      if (r() < dt * 40) this.dust(x, z, 2);
      const col = cls === 'hunter' ? (r() < 0.6 ? 0x5a92ff : 0xb070ff) : cls === 'archer' ? 0x9aff7a : cls === 'werewolf' ? 0xffa050 : cls === 'trader' ? 0xffd040 : cls === 'umbra' ? 0xaebcff : cls === 'alchemist' ? 0x8af4c8 : 0xffe8b0;
      if (r() < dt * 50) this.fx.glow({ x: x + (r() - 0.5) * 0.8, y: 0.3 + r() * 1.4, z: z + (r() - 0.5) * 0.8, vy: 0.5, life: 0.4, size: 0.14, color: col, drag: 2 });
    }
    if (st.includes('m') && r() < dt * 26) {
      this.fx.glow({ shape: 'flame', x: x + (r() - 0.5) * 0.9, y: 0.2 + r() * 1.6, z: z + (r() - 0.5) * 0.9, vy: 2.2, life: 0.5, size: 0.3, grow: -0.35, color: r() < 0.75 ? 0x4a80ff : 0xb070ff });
    }
    if (st.includes('v') && r() < dt * 18) {
      this.fx.glow({ shape: 'flame', x: x + (r() - 0.5) * 1.4, y: 0.2 + r() * 2, z: z + (r() - 0.5) * 1.4, vy: 1.8, life: 0.55, size: 0.26, grow: -0.25, color: r() < 0.6 ? 0xff7a2a : 0xffc070 });
    }
    // «Ужас» оборотня в дуэли: соперник уязвим
    if (st.includes('u') && r() < dt * 9) {
      this.fx.glow({ x: x + (r() - 0.5) * 0.9, y: 1.9 + r() * 0.3, z: z + (r() - 0.5) * 0.9, vy: -0.7, life: 0.7, size: 0.19, color: r() < 0.5 ? 0xb05aff : 0xff5ad0 });
    }
    if ((st.includes('c') || st.includes('r')) && r() < dt * 10) {
      const a = r() * Math.PI * 2;
      this.fx.glow({ x: x + Math.cos(a) * 0.7, y: 0.15, z: z + Math.sin(a) * 0.7, vy: 1.6 + r(), life: 0.6, size: 0.13, color: st.includes('c') ? 0xffa040 : 0xff5a3a });
    }
  }

  /** Подсказка броска молота: красная полоса на земле, наливается к моменту броска. */
  hammerLane(x: number, z: number, rot: number, len: number, dur: number) {
    const g = new THREE.Group();
    g.position.set(x, 0.12, z);
    g.rotation.y = rot;
    // Шевроны повторяются по длине полосы, а не растягиваются
    const geo = new THREE.PlaneGeometry(2.2, len).rotateX(-Math.PI / 2).translate(0, 0, len / 2);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (len / 2.6));
    const strip = new THREE.Mesh(geo, texMat(laneTex(), 0xff3a2a, 0.0, false));
    strip.renderOrder = 2;
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), texMat(laneTex(), 0xff7a3a, 0.0));
    fill.position.y = 0.01;
    fill.renderOrder = 3;
    const tip = new THREE.Mesh(flatGeo, texMat(ringTex(), 0xff3a2a, 0));
    tip.position.z = len;
    tip.scale.setScalar(1.3);
    g.add(strip, fill, tip);
    const sm = strip.material as THREE.MeshBasicMaterial;
    const fm = fill.material as THREE.MeshBasicMaterial;
    const tm = tip.material as THREE.MeshBasicMaterial;
    this.add(g, dur + 0.15, (k) => {
      if (k >= 1) {
        geo.dispose();
        fill.geometry.dispose();
      }
      const a = Math.min(1, k * 4) * (k > 0.95 ? (1 - k) / 0.05 : 1);
      sm.opacity = 0.85 * a;
      tm.opacity = a;
      // Заполнение бежит от босса к концу полосы
      fill.scale.z = Math.max(0.01, len * Math.min(1, k * 1.05));
      fm.opacity = 0.7 * a;
    });
  }

  /** Бросок молота: хлопок воздуха у руки. */
  hammerThrow(x: number, z: number, rot: number) {
    const hx = x + Math.sin(rot) * 1.6;
    const hz = z + Math.cos(rot) * 1.6;
    this.flash(hx, 2.4, hz, 0xffd080, 2.2, 0.25);
    this.ring(hx, hz, 2.4, 0xffffff, 0.35, 1.6);
    this.dust(x, z, 10);
    this.rattle(0.3, x, z);
  }

  /** Молот развернулся: искры и вихрь. */
  hammerTurn(x: number, z: number) {
    this.ring(x, z, 2.2, 0xffb030, 0.45);
    this.fx.burst(x, 1.4, z, { n: 16, speed: 4, up: 2, life: 0.45, size: 0.2, colors: [0xffd060, 0xffffff, 0xff8a30], drag: 2 });
  }

  /** Босс поймал молот: вспышка и пыль от тяжёлого удара о ладонь. */
  hammerCatch(x: number, y: number, z: number) {
    this.flash(x, y, z, 0xffc060, 2.6, 0.3);
    this.fx.burst(x, y, z, { n: 18, speed: 3.5, up: 2.5, life: 0.5, size: 0.22, colors: [0xffd060, 0xffffff, 0xff9a40], drag: 2 });
    this.dust(x, z, 8);
    this.rattle(0.35, x, z);
  }

  /** Огненный шар дракона летит по дуге из пасти к отметке на земле. */
  dragonLob(from: THREE.Vector3, tx: number, tz: number, dur: number) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(G.sphere(0.45, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff0b0 })));
    g.add(glowSprite(0xff5a10, 3.4), glowSprite(0xffb030, 2));
    const fx0 = from.x;
    const fy0 = from.y;
    const fz0 = from.z;
    const peak = 7 + Math.hypot(tx - fx0, tz - fz0) * 0.25;
    this.flash(fx0, fy0, fz0, 0xffb040, 2.4, 0.3);
    this.add(g, dur, (k) => {
      const x = fx0 + (tx - fx0) * k;
      const z = fz0 + (tz - fz0) * k;
      const y = fy0 + (0.3 - fy0) * k + Math.sin(k * Math.PI) * peak;
      g.position.set(x, y, z);
      g.rotation.x += 0.2;
      this.fx.glow({ x, y, z, vx: Math.random() - 0.5, vy: Math.random() - 0.2, vz: Math.random() - 0.5, life: 0.5, size: 0.9, grow: -1.2, color: Math.random() < 0.5 ? 0xff7020 : 0xffd040 });
      if (Math.random() < 0.3) this.fx.puff({ x, y, z, vy: 0.4, life: 1, size: 0.6, grow: 0.8, color: 0x3a2a26, alpha: 0.35 });
    });
  }

  /** Рёв дракона: ударная волна, пыль и тряска. */
  dragonRoar(x: number, z: number) {
    this.light(x, 3, z, 0xff3a1a, 60, 20, 1.2);
    this.flashScreen(0.22);
    this.ring(x, z, 9, 0xff7a3a, 0.9, 0.1);
    this.ring(x, z, 5, 0xffffff, 0.5, 2.5);
    this.dust(x, z, 18);
    this.rattle(0.7, x, z);
  }

  /** Подсветка при применении умения: магический круг под ногами, блик у руки, залп и т. п. */
  cast(cls: HeroClass, s: number, x: number, z: number, rot = 0) {
    const fx = x + Math.sin(rot) * 0.8;
    const fz = z + Math.cos(rot) * 0.8;
    const motes = (col: number, n: number, rr = 1.2, shape: PShape = 'soft') => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        this.fx.glow({ shape, x: x + Math.cos(a) * rr, y: 0.1, z: z + Math.sin(a) * rr, vx: -Math.cos(a) * 0.6, vy: 2 + Math.random() * 2, vz: -Math.sin(a) * 0.6, life: 0.7, size: shape === 'soft' ? 0.16 : 0.24, color: Math.random() < 0.3 ? 0xffffff : col });
      }
    };
    if (cls === 'mage') {
      if (s === 0) {
        this.star(fx, 1.2, fz, 0xc8a0ff, 1.5, 0.14);
        this.fx.burst(fx, 1.2, fz, { n: 4, speed: 2.5, up: 0.6, life: 0.3, size: 0.16, colors: [0xb07aff, 0xffffff], shape: 'star' });
        return;
      }
      const col = s === 1 ? 0xff6a1a : s === 2 ? 0x2a9ce8 : 0x8a3cff;
      const big = s === 3;
      this.sigil('mage', x, z, big ? 2.4 : 1.7, col, big ? 1.3 : 0.8, { spin: 1.6, op: 0.85 });
      this.light(x, 1.2, z, col, 12, 5, 0.4);
      this.star(fx, 1.3, fz, col, 2.2, 0.2);
      motes(col, 9, 1.3, 'rune');
      motes(col, 9, 1.2, s === 1 ? 'flame' : s === 2 ? 'snow' : 'soft');
      if (s === 1) this.jet(fx, 1.2, fz, rot, 2.2, 1.0, 'fire', 0.24, 0.9);
      if (big) {
        // Руны обвивают мага, луч уходит в небо звать метеор
        this.vortex(x, z, 2.6, 'arcane', 0.9, { spin: 5, op: 0.8 });
        this.pillar(x, z, 0.5, 8, 'arcane', 0.6, 0xe8d0ff);
        this.swirl(x, z, { r: 1.3, h: 2.6, dur: 0.7, rate: 60, colors: [0xb07aff, 0xff9a4a, 0xffffff], size: 0.18, spin: 8 });
      }
    } else if (cls === 'summoner') {
      if (s === 0) {
        this.star(fx, 1.2, fz, 0x9ff8ff, 1.4, 0.14);
        return;
      }
      this.sigil('summoner', x, z, 1.8, 0x0ea8ac, 0.9, { spin: 1.6, op: 0.8 });
      this.light(x, 1.2, z, 0x6ff0ff, 10, 5, 0.4);
      motes(0x3ae8e0, 10, 1.1, 'wisp');
    } else if (cls === 'hunter' && s === 2) {
      this.blast(fx, 1.1, fz, 0.6, 'raven', { n: 3, dur: 0.32, smoke: 'shadow' });
      this.star(fx, 1.1, fz, 0x9ac0ff, 2, 0.18);
      this.arc(x, 1.05, z, rot, { r: 1.9, w: 0.5, theta: 2.6, color: 'raven', sweep: 2, dur: 0.3 });
    } else if (cls === 'archer') {
      if (s === 0) {
        // Тетива: блик у лука и короткий воздушный хлопок
        this.star(fx, 1.25, fz, 0xf0ffe8, 1.2, 0.12);
        this.jet(fx, 1.25, fz, rot, 1.5, 0.5, 'wind', 0.16, 0.7);
      } else if (s === 1) {
        // Залп: веер из пяти порывов ветра, вокруг — перья
        this.star(fx, 1.25, fz, 0xfff0a0, 2.4, 0.2);
        this.light(fx, 1.3, fz, 0xfff0a0, 10, 5, 0.2);
        for (let i = -2; i <= 2; i++) this.jet(x + Math.sin(rot + i * 0.2) * 0.9, 1.2, z + Math.cos(rot + i * 0.2) * 0.9, rot + i * 0.2, 5.2 - Math.abs(i) * 0.4, 0.8, i % 2 ? 'nature' : 'wind', 0.34, 0.9);
        this.arc(x, 1.1, z, rot, { r: 1.7, w: 0.45, theta: 2.0, color: 'wind', sweep: 0.3, dur: 0.3 });
        for (let i = 0; i < 8; i++) {
          const a = rot + (Math.random() - 0.5) * 1.6;
          this.fx.puff({ shape: 'feather', x: fx, y: 1.3, z: fz, vx: Math.sin(a) * 5, vy: 1.5 + Math.random(), vz: Math.cos(a) * 5, life: 1.0, size: 0.24, color: [0xffffff, 0xf0e0a0, 0xa8d878][i % 3], gravity: 2, drag: 3 });
        }
      } else if (s === 3) {
        // Дождь стрел: залп в небо, под ногами — роза ветров
        this.sigil('archer', x, z, 1.8, 0x4aa83a, 0.9, { spin: -1.6, op: 0.85 });
        this.pillar(x + Math.sin(rot) * 0.4, z + Math.cos(rot) * 0.4, 0.4, 8, 'wind', 0.5, 0xffffff);
        this.star(fx, 1.6, fz, 0xe8ffd8, 2.4, 0.2);
        this.emblem('bow', x, 3.1, z, 'nature', 2.1, 0.95, { rise: 1.6 });
        motes(0x8ad860, 8, 1, 'leaf');
      }
    } else if (cls === 'dwarf' && s === 1) {
      this.star(fx, 1.4, fz, 0xffd080, 1.6, 0.15);
      this.fx.burst(fx, 1.3, fz, { n: 8, speed: 2.5, up: 2, life: 0.4, size: 0.14, colors: [0xffd060, 0xff8a30], gravity: 7, shape: 'spark' });
    } else if (cls === 'werewolf' && s === 1) {
      this.star(x, 1.0, z, 0xffd0a0, 1.8, 0.15);
    } else if (cls === 'umbra' && s === 2) {
      // Перед хлопком дым стягивается к ладоням
      this.swirl(x, z, { r: 1.4, h: 1.2, dur: 0.25, rate: 70, colors: [0x2b2d4c, 0x12121f, 0xaebcff], size: 0.2, spin: 9, inward: true });
    } else if (cls === 'alchemist') {
      // Плеснула или метнула — блик на стекле; панацея поднимается из круга под ногами
      this.star(fx, 1.35, fz, s === 2 ? 0xd8ff6a : 0xa8ffe0, s ? 1.7 : 1.1, 0.14);
      if (s !== 3) return;
      this.sigil('alchemist', x, z, 2.1, 0x3ad8a0, 1.1, { spin: 1.4, op: 0.85 });
      this.swirl(x, z, { r: 1.2, h: 2.4, dur: 0.55, rate: 46, colors: [0x8affd8, 0xfff2b8, 0xffffff], size: 0.16, spin: 7 });
      this.light(x, 1.4, z, 0x6af0c0, 12, 6, 0.45);
      motes(0x9affd8, 10, 1.3, 'ring');
    } else if (cls === 'trader' && s === 3) {
      // Гиря: знак весов под ногами, луч вверх — оттуда она и прилетит
      this.sigil('trader', x, z, 1.9, 0xd89010, 0.9, { spin: 1.6, op: 0.85 });
      this.pillar(x, z, 0.4, 8, 'coin', 0.45, 0xfff4c8);
      this.star(x, 2.3, z, 0xffe9a0, 2, 0.2);
      this.light(x, 1.4, z, 0xffc040, 10, 5, 0.35);
      motes(0xffd040, 9, 1.1, 'star');
    }
  }

  spawn(x: number, z: number, boss = false) {
    const r = boss ? 3.2 : 1.5;
    this.vortex(x, z, r * 1.15, 'shadow', boss ? 1.4 : 0.8, { spin: 5, op: 0.8 });
    this.flash(x, 1, z, 0x9a4aff, boss ? 3.5 : 1.6, 0.5);
    this.fx.burst(x, 0.2, z, { n: boss ? 60 : 20, speed: boss ? 4 : 2, up: boss ? 6 : 3.5, life: 1.0, size: boss ? 0.45 : 0.25, colors: [0xb06aff, 0xff7aff, 0x6a2ad0], drag: 2, radius: r * 0.5 });
    if (boss) this.rattle(0.6, x, z);
  }

  hit(x: number, z: number, kind: string) {
    if (powerHit(this, x, z, kind)) return;
    const colors: Record<string, number[]> = {
      arrow: [0xffffff, 0xfff0a0],
      bolt: [0xc8a0ff, 0x8a5cff, 0xffffff],
      glaive: [0x5a92ff, 0xffffff],
      spirit: [0x6ff0ff, 0xffffff, 0x2ab8c8],
      pellet: [0xffd070, 0xffffff, 0x9a9aa2],
      hammer: [0xffd060, 0x9a8a7a, 0xffffff],
      earrow: [0xff6a5a, 0xffffff],
      slime: [0x8aff6a],
    };
    const c = colors[kind] ?? [0xffffff, 0xffd080];
    const POP: Record<string, PalId> = { bolt: 'arcane', spirit: 'spirit', glaive: 'raven' };
    if (POP[kind]) {
      this.blast(x, 0.95, z, 0.75, POP[kind], { n: 3, dur: 0.36, smoke: null });
      this.fx.burst(x, 0.95, z, { n: 6, speed: 2.4, up: 1.5, life: 0.5, size: 0.24, colors: c, shape: kind === 'bolt' ? 'rune' : kind === 'spirit' ? 'wisp' : 'flame', drag: 2 });
    }
    this.flash(x, 0.95, z, c[0], kind === 'bolt' || kind === 'spirit' ? 1.2 : kind === 'hammer' ? 2.2 : 0.8, 0.15);
    // Снаряды героев: звёздный блик и маленькое кольцо своего цвета
    const hero: Record<string, [number, number]> = { arrow: [0xfff6d0, 1.2], bolt: [0xc8a0ff, 1.8], glaive: [0x7affb0, 1.6], spirit: [0x8ff8ff, 1.7], pellet: [0xffd890, 0.9] };
    const hc = hero[kind];
    if (hc) {
      this.star(x, 0.95, z, hc[0], hc[1], 0.16);
    }
    if (kind === 'hammer') {
      this.ring(x, z, 2, 0xffd080, 0.35);
      this.fx.burst(x, 0.4, z, { n: 14, speed: 4, up: 4, life: 0.7, size: 0.3, colors: [0x7a6a5a, 0x9a8a7a], gravity: 12 }, false);
      this.rattle(0.45, x, z);
    }
    this.fx.burst(x, 0.9, z, { n: 9, speed: 3.2, up: 1.5, life: 0.32, size: 0.2, colors: c });
  }

  /**
   * Удар достиг цели: блик и след по виду оружия, крошка по материалу тела, всё летит по направлению удара.
   * y — высота попадания, (dx, dz) — направление, k — размер цели (великаны крупнее), full — без упрощения.
   */
  impact(x: number, y: number, z: number, dx: number, dz: number, hit: HitKind, body: BodyMat, o: { crit?: boolean; k?: number; full?: boolean; color?: number; near?: boolean } = {}) {
    const crit = !!o.crit;
    const k = (o.k ?? 1) * (crit ? 1.45 : 1);
    const yaw = Math.atan2(dx, dz);
    const TINT: Record<HitKind, [number, number]> = {
      blade: [0xffffff, 0xffe2a0], blunt: [0xffe0a0, 0xffb040], pierce: [0xffffff, 0xfff0a0], claw: [0xffd0c0, 0xff4a3a], magic: [0xe8dcff, o.color ?? 0x9a6aff], bullet: [0xfff0c0, 0xffa030],
    };
    const [c0, c1] = TINT[hit];
    this.star(x, y, z, crit ? 0xffd050 : c0, (hit === 'blunt' ? 2.1 : 1.6) * k, crit ? 0.24 : 0.17);
    if (o.full !== false) {
      // След оружия на цели: рассечение, царапины, укол насквозь, ударное кольцо
      const [px, pz] = [x - dx * 0.25, z - dz * 0.25];
      if (hit === 'blade') this.cut(px, y, pz, yaw, 1.9 * k, (this.cutDir = -this.cutDir) * 0.65, crit ? 0xffd060 : 0xffffff);
      else if (hit === 'claw') for (const i of [-1, 0, 1]) this.cut(px + dz * i * 0.2 * k, y + i * 0.05, pz - dx * i * 0.2 * k, yaw, 1.25 * k, (this.cutDir > 0 ? 1 : -1) * 1.0, i ? 0xff6a50 : 0xffe0d8);
      else if (hit === 'pierce' && o.near) this.cut(px, y, pz, yaw, 1.7 * k, 0, 0xfff0a0);
      else if (hit === 'pierce' || hit === 'bullet') this.speedLines(x - dx * 0.6, z - dz * 0.6, yaw, [c0, c1], crit ? 4 : 2, 9, 0.16);
      else this.shock(x, y, z, yaw, (hit === 'blunt' ? 1.0 : 0.8) * k, c1);
      if (hit === 'claw') this.cutDir = -this.cutDir;
      if (hit === 'blunt' || crit) this.ring(x + dx * 0.3, z + dz * 0.3, 1.5 * k, 0xd8c8a8, 0.32, 0.1, 0.3, 0.7);
      this.light(x, y + 0.2, z, crit ? 0xffc040 : c1, crit ? 9 : 5, 4 * k, 0.14);
    }
    // Осколки, кляксы, щепки — конусом по ходу удара
    const CHIP: Record<BodyMat, { c: number[]; n: number; size: number; g: number; add?: boolean; up: number }> = {
      flesh: { c: [0xb8302a, 0x8a1f1c, 0xd84a3a], n: 7, size: 0.13, g: 13, up: 2.4 },
      fur: { c: [0xb8302a, 0x8a8580, 0x5a5450], n: 8, size: 0.13, g: 9, up: 2.6 },
      bone: { c: [0xf2ebd6, 0xd8cfb4, 0xb8ab8c], n: 10, size: 0.14, g: 13, up: 3.4 },
      slime: { c: [0x8aff6a, 0x5ad04a, 0xc8ffb0], n: 10, size: 0.2, g: 11, up: 3 },
      fire: { c: [0xffd060, 0xff7a20, 0xff3a10], n: 11, size: 0.17, g: 2, add: true, up: 2.2 },
      scale: { c: [0xffd060, 0xff8a40, 0xffffff], n: 9, size: 0.12, g: 8, add: true, up: 2.6 },
      wood: { c: [0x8a5a34, 0x5f3d22, 0x7aa03a], n: 10, size: 0.16, g: 9, up: 3 },
      armor: { c: [0xffe9a0, 0xffffff, 0xffb040], n: 10, size: 0.1, g: 9, add: true, up: 2.8 },
    };
    const ch = CHIP[body];
    const cone = (n: number, colors: number[], size: number, sp: number, up: number, g: number, additive: boolean, life: number) => {
      const cnt = Math.round(n * this.fx.density * (o.full === false ? 0.5 : 1));
      for (let i = 0; i < cnt; i++) {
        const a = yaw + (Math.random() - 0.5) * 1.9;
        const s = sp * (0.35 + Math.random() * 0.8);
        const e = { x, y: y + (Math.random() - 0.5) * 0.3, z, vx: Math.sin(a) * s, vy: up * (0.3 + Math.random()), vz: Math.cos(a) * s, life: life * (0.6 + Math.random() * 0.7), size: size * (0.6 + Math.random() * 0.8) * Math.sqrt(k), color: colors[(Math.random() * colors.length) | 0], gravity: g, drag: 1.2 };
        if (additive) this.fx.glow(e);
        else this.fx.puff(e);
      }
    };
    cone(ch.n * (crit ? 1.7 : 1), ch.c, ch.size, 4.6 * Math.sqrt(k), ch.up, ch.g, !!ch.add, 0.55);
    // Искры металла, магическая пыль
    cone(crit ? 12 : 6, crit ? [0xffe060, 0xffffff, 0xffb030] : [c0, c1], 0.1, 7, 2, hit === 'magic' ? 0 : 7, true, 0.28);
  }

  private cutDir = 1;
  /** Росчерк лезвия на теле цели: яркая полоса, вспыхивает и сужается. Повёрнута к камере поперёк удара. */
  cut(x: number, y: number, z: number, yaw: number, len: number, tilt: number, color: number) {
    for (const [w, c, op] of [[0.3, color, 0.55], [0.1, 0xffffff, 1]] as const) {
      const mat = new THREE.SpriteMaterial({ map: cutTex(), color: c, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: op, rotation: tilt + Math.sin(yaw) * 0.25 });
      const s = new THREE.Sprite(mat);
      s.position.set(x, y, z);
      s.renderOrder = 8;
      s.scale.set(len * 0.3, w, 1);
      this.add(s, 0.2, (k) => {
        s.scale.set(len * (0.35 + 0.75 * easeOut(Math.min(1, k * 2.2))), w * (1 - k * k), 1);
        mat.opacity = op * (1 - Math.pow(k, 3));
      });
    }
  }

  /** Ударное кольцо поперёк удара (тяжёлое оружие, магия). */
  private shock(x: number, y: number, z: number, yaw: number, r: number, color: number) {
    const mat = new THREE.SpriteMaterial({ map: ringTex(), color, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0.6 });
    const m = new THREE.Sprite(mat);
    m.position.set(x, y, z);
    m.renderOrder = 7;
    // Сбоку кольцо видно ребром — сплющиваем его вдоль удара
    const flat = 0.62 + 0.38 * Math.abs(Math.cos(yaw));
    this.add(m, 0.24, (k) => {
      const q = Math.max(0.01, 2 * r * (0.25 + 0.75 * easeOut(k)));
      m.scale.set(q * flat, q, 1);
      mat.opacity = 0.6 * (1 - k) * (1 + k);
    });
  }

  blood(x: number, z: number, kind: MobKind | 'hero') {
    const c: Record<string, number[]> = {
      slime: [0x8aff6a, 0x5ad04a],
      goblin: [0xfff0a0, 0xffffff],
      skeleton: [0xf2ebd6, 0xd8d0b8],
      orc: [0xfff0a0, 0xffffff],
      troll: [0xfff0a0, 0xffffff],
      ember: [0xffd060, 0xff7a20],
      drake: [0xffd060, 0xff8a40],
      spitter: [0xffd060, 0xff8a40],
      dragon: [0xffd060, 0xff6a20, 0xffffff],
      spider: [0xd8a0ff, 0xffffff],
      spiderling: [0xd8a0ff, 0x9a5ac8],
      egg: [0xffa8e8, 0xffffff],
      necro: [0x9affd0, 0xffffff, 0x1fd088],
      dawn: [0xffe0a0, 0xffffff],
      dusk: [0xc8b8ff, 0xffffff],
      hero: [0xff6a5a, 0xffffff],
    };
    this.fx.burst(x, 1.0, z, { n: 5, speed: 2.5, up: 2, life: 0.35, size: 0.16, colors: c[kind], gravity: 6 }, kind !== 'slime' && kind !== 'skeleton');
  }

  death(x: number, z: number, kind: MobKind) {
    if (bossDeath(this, kind, x, z)) return;
    const big = kind === 'dragon' ? 5 : kind === 'troll' ? 3 : kind === 'orc' ? 1.6 : 1;
    if (kind === 'ember' || kind === 'drake' || kind === 'spitter' || kind === 'dragon') {
      // Огненные создания рассыпаются искрами и пеплом
      this.fx.burst(x, 1.0, z, { n: Math.round(16 * big), speed: 3.5 * Math.sqrt(big), up: 3, life: 0.9, size: 0.22, colors: [0xffd060, 0xff7a20, 0xff3a10], drag: 1.5 });
      this.fx.burst(x, 0.8, z, { n: Math.round(8 * big), speed: 1.5 * big, up: 1.5, life: 1.4, size: 0.7 * big, grow: 0.9, colors: [0x3a2a26, 0x5a4a44], drag: 2.5, alpha: 0.5 }, false);
      this.flash(x, 1, z, 0xff8a30, 1.6 * big, 0.35);
      if (kind === 'dragon') {
        this.ring(x, z, 14, 0xffb040, 1.4);
        this.explosion(x, z, 6);
        this.rattle(1.2, x, z);
      }
      return;
    }
    // Тело падает само (анимация гибели модели) — здесь только брызги удара и несколько искр награды,
    // без «облачка», которое прятало бы падение
    this.fx.burst(x, 0.9, z, { n: Math.round(5 * big), speed: 1.2, up: 2.2, life: 0.6, size: 0.12, colors: [0xffe14a, 0xffffff], drag: 1 });
    if (kind === 'skeleton') this.fx.burst(x, 0.8, z, { n: 10, speed: 3, up: 4, life: 1, size: 0.18, colors: [0xf2ebd6], gravity: 12 }, false);
    if (kind === 'slime') this.fx.burst(x, 0.5, z, { n: 14, speed: 3, up: 3, life: 0.8, size: 0.25, colors: [0x8aff6a, 0x5ad04a], gravity: 10 }, false);
    if (kind === 'troll') {
      this.ring(x, z, 4, 0xffd04a, 0.8);
      this.rattle(0.6, x, z);
    }
  }

  /** Монеты вылетают из моба и летят к убийце. */
  coins(x: number, z: number, n: number, target: () => THREE.Vector3 | null) {
    const mat = toon(0xffd23a, { emissive: 0xb07a00, emissiveIntensity: 0.4 });
    for (let i = 0; i < n; i++) {
      const coin = new THREE.Mesh(G.cyl(0.16, 0.16, 0.05, 12), mat);
      addOutline(coin, 0.015);
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 1.5;
      const start = new THREE.Vector3(x, 0.8, z);
      const v = new THREE.Vector3(Math.cos(a) * sp, 4 + Math.random() * 2, Math.sin(a) * sp);
      const pos = start.clone();
      const delay = 0.35 + Math.random() * 0.2;
      coin.position.copy(pos);
      this.add(coin, delay + 0.45, (k, dt) => {
        const t = k * (delay + 0.45);
        coin.rotation.x += dt * 9;
        coin.rotation.y += dt * 5;
        if (t < delay) {
          v.y -= 14 * dt;
          pos.addScaledVector(v, dt);
          if (pos.y < 0.15) {
            pos.y = 0.15;
            v.y = Math.abs(v.y) * 0.4;
            v.x *= 0.6;
            v.z *= 0.6;
          }
          coin.position.copy(pos);
        } else {
          const tgt = target();
          if (!tgt) return;
          const kk = (t - delay) / 0.45;
          const e = kk * kk;
          coin.position.lerpVectors(pos, tgt.clone().setY(tgt.y + 1.2), e);
          coin.position.y += Math.sin(kk * Math.PI) * 1.2;
          coin.scale.setScalar(1 - kk * 0.5);
          if (Math.random() < 0.3) this.fx.glow({ x: coin.position.x, y: coin.position.y, z: coin.position.z, life: 0.25, size: 0.14, color: 0xffe14a });
        }
      });
    }
  }

  sparkle(x: number, y: number, z: number, color: number) {
    this.fx.burst(x, y, z, { n: 34, speed: 2, up: 3, life: 1.0, size: 0.25, colors: [color, 0xffffff, 0xffe14a], drag: 1.5, radius: 0.6 });
    this.ring(x, z, 1.6, color, 0.7, 0.08, 0.3);
    this.decal(runeTex(), x, z, 1.3, color, 0.9, { spin: 2, grow: 0.2 });
  }

  respawn(x: number, z: number) {
    this.ring(x, z, 1.6, 0xfff0a0, 0.8, 0.08, 1);
    this.decal(runeTex(), x, z, 1.4, 0xfff0a0, 1.2, { spin: 2, grow: 0.15 });
    const col = glowSprite(0xfff0a0, 1);
    col.position.set(x, 2, z);
    this.add(col, 0.8, (k) => {
      col.scale.set(1.4 * (1 - k), 6, 1);
      col.material.opacity = 1 - k;
    });
    this.fx.burst(x, 0.2, z, { n: 30, speed: 1, up: 5, life: 1.0, size: 0.25, colors: [0xfff0a0, 0xffffff], drag: 1, radius: 0.8 });
  }

  /**
   * Обломки: доски, щепа или камни разлетаются, падают по дуге, подскакивают и раскатываются, потом уходят в землю.
   * h — с какой высоты, spread — разлёт, n — сколько; kind 'wood' — доски, 'stone' — тёсаные камни.
   */
  debris(x: number, z: number, o: { kind: 'wood' | 'stone'; n: number; h: number; spread: number; up?: number; dir?: number }) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const cols = o.kind === 'wood' ? [0x7a4e26, 0x8a5a2b, 0x5a3a22, 0x9a6a3a] : [0x9a9088, 0x8a8078, 0xaaa298, 0x7a7068];
    const mats = cols.map((c) => toon(c, { rough: 0.9 }));
    const bits: { m: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; rest: boolean }[] = [];
    const n = Math.round(o.n * (this.fx.density > 1.2 ? 1 : 0.6));
    for (let i = 0; i < n; i++) {
      const sz = [0.14, 0.2, 0.26, 0.32][(i * 7) % 4];
      const geo = o.kind === 'wood' ? G.box(sz * 0.5, sz * 0.25, sz * 3) : G.dodeca(sz * 0.8);
      const m = new THREE.Mesh(geo, mats[i % mats.length]);
      m.castShadow = false;
      const a = (o.dir ?? Math.random() * Math.PI * 2) + (o.dir !== undefined ? (Math.random() - 0.5) * 2.2 : 0);
      const r = Math.random() * o.spread * 0.4;
      m.position.set(Math.cos(a) * r, o.h * (0.3 + Math.random() * 0.7), Math.sin(a) * r);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const sp = o.spread * (0.6 + Math.random() * 0.9);
      bits.push({ m, v: new THREE.Vector3(Math.cos(a) * sp, (o.up ?? 3) * (0.5 + Math.random()), Math.sin(a) * sp), w: new THREE.Vector3(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5), rest: false });
      g.add(m);
    }
    this.add(g, 3.2, (k, dt) => {
      for (const b of bits) {
        if (!b.rest) {
          b.v.y -= 18 * dt;
          b.m.position.addScaledVector(b.v, dt);
          b.m.rotation.x += b.w.x * dt;
          b.m.rotation.y += b.w.y * dt;
          b.m.rotation.z += b.w.z * dt;
          if (b.m.position.y < 0.06) {
            // Подскок с потерей скорости; медленный — ложится
            b.m.position.y = 0.06;
            if (Math.abs(b.v.y) < 1.6) {
              b.rest = true;
              if (Math.random() < 0.35) this.fx.burst(x + b.m.position.x, 0.1, z + b.m.position.z, { n: 1, speed: 0.4, up: 0.3, life: 0.5, size: 0.3, grow: 0.5, colors: [0xd8c8a8], drag: 3, alpha: 0.4 }, false);
            } else {
              b.v.y = -b.v.y * 0.35;
              b.v.x *= 0.5;
              b.v.z *= 0.5;
              b.w.multiplyScalar(0.5);
            }
          }
        }
        if (k > 0.75) b.m.position.y = 0.06 - (k - 0.75) * 0.8;
      }
    });
  }

  /** Удар о землю павшего тела или рухнувшего сооружения: пыль по кругу, у тяжёлых — встряска. */
  thud(x: number, z: number, power: number) {
    this.fx.burst(x, 0.1, z, { n: Math.round(4 + power * 7), speed: 0.8 + power * 0.9, up: 0.35 + power * 0.15, life: 0.7 + power * 0.2, size: 0.35 + power * 0.2, grow: 0.7, colors: [0xd8c8a8, 0xc8b898, 0xb8a888], drag: 3, alpha: 0.5, radius: 0.2 + power * 0.25 }, false);
    if (power >= 2) {
      this.ring(x, z, power * 1.6, 0xd8c8a8, 0.6, 0.08, 0.3, 0.5);
      this.rattle(Math.min(0.7, power * 0.18), x, z);
    }
  }

  /** Лёгкое облачко из-под ступни на бегу. */
  footDust(x: number, z: number) {
    this.fx.burst(x, 0.05, z, { n: 3, speed: 0.45, up: 0.25, life: 0.45, size: 0.2, grow: 0.9, colors: [0xd8c8a8, 0xcdbd9d], drag: 4, alpha: 0.32, radius: 0.06 }, false);
  }

  dust(x: number, z: number, n = 6) {
    this.fx.burst(x, 0.15, z, { n, speed: 1.2, up: 0.6, life: 0.6, size: 0.4, grow: 0.6, colors: [0xd8c8a8, 0xc8b898], drag: 3, alpha: 0.5 }, false);
  }
}

/** Визуал снаряда. */
export class ProjView {
  readonly obj = new THREE.Group();
  readonly kind: ProjKind;
  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  t0 = 0;
  private emitT = 0;
  /** Пульсирующие ореолы и их базовый размер. */
  private glows: { s: THREE.Sprite; base: number }[] = [];
  /** Огоньки, кружащие вокруг снаряда (чародейская стрела, дух). */
  private orbit: THREE.Group | null = null;
  /** Звезда-сердцевина, медленно вращается. */
  private core: THREE.Sprite | null = null;
  private t = Math.random() * 10;
  private spin: THREE.Group | null = null;
  private shell: FlowMesh | null = null;
  private ballSpin: THREE.Group | null = null;
  private tumble = false;
  private height = 1.0;
  /** Снаряды путей и боссов (powers.ts). */
  private power: ReturnType<typeof buildPowerProj> | null = null;
  constructor(kind: ProjKind) {
    this.kind = kind;
    const o = this.obj;
    // Шлейф — рваный поток стихии; вторая лента поперёк, чтобы след был виден и сбоку, и сверху
    const trail = (color: number | PalId, w: number, len: number, op: number) => {
      const N = natureOf(color);
      for (const [q, roll] of [[1, 0], [0.8, Math.PI / 2]]) {
        const m = flow(trailGeo, { shape: SHAPE.trail, pal: palette(color), rep: [0.45, 0.25 + len * 0.09], flow: [0.03, -1.9], chan: [N.chan[0] * 0.7, N.chan[1] * 0.7, N.chan[2] * 0.5, 0.35], turn: true, soft: 0.26, add: N.add, a: 1.15, erode: 0.12, op });
        m.scale.set(w * q, 1, len * (q < 1 ? 0.9 : 1));
        m.rotation.z = roll;
        m.position.z = 0.12;
        o.add(m);
      }
    };
    /** Шар живой стихии: ядро и рваная оболочка. */
    const ball = (pal: PalId, r: number) => {
      const N = natureOf(pal);
      const g = new THREE.Group();
      const a = flow(G.sphere(1, 18, 12), { shape: SHAPE.ball, pal, rep: [2, 1], flow: [0.25, -0.5], chan: N.chan, bias: N.bias, soft: 0.2, add: N.add, a: 1, erode: 0.05 });
      a.scale.setScalar(r);
      const b = flow(quadGeo, { shape: SHAPE.puff, pal, rep: [0.8, 0.8], flow: [0.1, 0.7], chan: N.chan, bias: N.bias, soft: 0.18, add: N.add, a: 0.25, erode: 0.22 });
      b.scale.setScalar(r * 2.1);
      g.add(b, a);
      this.shell = b;
      this.ballSpin = g;
      o.add(g);
    };
    const glow = (c: number, s: number, op = 0.8) => {
      const g = glowSprite(c, s, op);
      this.glows.push({ s: g, base: s });
      o.add(g);
    };
    const core = (c: number, s: number) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.scale.setScalar(s);
      this.core = sp;
      o.add(sp);
    };
    const orbit = (c: number, n: number, r: number, s: number) => {
      const g = new THREE.Group();
      for (let i = 0; i < n; i++) {
        const sp = glowSprite(c, s, 0.9);
        const a = (i / n) * Math.PI * 2;
        sp.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
        g.add(sp);
      }
      this.orbit = g;
      o.add(g);
    };
    if (POWER_PROJ.has(kind)) {
      this.power = buildPowerProj(kind, o);
      this.height = this.power.y ?? 1;
    } else if (kind === 'arrow' || kind === 'earrow') {
      const shaft = new THREE.Mesh(G.cyl(0.03, 0.03, 0.9, 5), toon(kind === 'arrow' ? 0xc9a36a : 0x3a2a2a));
      shaft.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(G.cone(0.08, 0.2, 5), toon(kind === 'arrow' ? 0xe0e8f0 : 0xd04a3a));
      head.rotation.x = Math.PI / 2;
      head.position.z = 0.5;
      const fl = new THREE.Mesh(G.box(0.02, 0.14, 0.22), toon(kind === 'arrow' ? 0xffffff : 0x6a2a2a));
      fl.position.z = -0.4;
      const fl2 = fl.clone();
      fl2.rotation.z = Math.PI / 2;
      o.add(shaft, head, fl, fl2);
      addOutline(shaft, 0.012);
      trail(kind === 'arrow' ? 'wind' : 0xff5a4a, kind === 'arrow' ? 0.75 : 0.42, kind === 'arrow' ? 4.2 : 2.8, 1);
      if (kind === 'arrow') {
        // Светящийся наконечник
        const tip = glowSprite(0xc8ff8a, 0.42, 0.45);
        tip.position.z = 0.5;
        this.glows.push({ s: tip, base: 0.42 });
        o.add(tip);
      }
    } else if (kind === 'bolt') {
      ball('arcane', 0.24);
      glow(0x8a4aff, 1.5, 0.5);
      core(0xf0e0ff, 1.1);
      orbit(0xc8a0ff, 3, 0.36, 0.3);
      trail('arcane', 0.75, 3.4, 1);
    } else if (kind === 'fireball') {
      ball('fire', 0.42);
      glow(0xff6a1a, 2.4, 0.55);
      trail('fire', 1.35, 4.2, 1);
    } else if (kind === 'flame') {
      // Плевок огнеплюя: сгусток пламени с дымным хвостом
      ball('fire', 0.27);
      glow(0xff5a10, 1.5, 0.5);
      trail('fire', 0.8, 2.8, 0.95);
    } else if (kind === 'glaive') {
      // Вращающийся полумесяц: два серпа, диск света и синее сияние
      const spin = new THREE.Group();
      for (const a of [0, Math.PI]) {
        const blade = new THREE.Mesh(G.torus(0.42, 0.06, Math.PI * 0.75, 4, 14), toon(0xdae2f0, { emissive: 0x2a4ab0, emissiveIntensity: 0.5 }));
        blade.rotation.set(Math.PI / 2, 0, a);
        blade.scale.set(1, 1, 0.4);
        addOutline(blade, 0.015);
        spin.add(blade);
      }
      spin.add(new THREE.Mesh(G.cyl(0.1, 0.1, 0.06, 10), toon(0x2c2733)));
      const ring = flow(flatGeo, { shape: SHAPE.vortex, pal: 'raven', rep: [2, 1], flow: [0.05, 0.6], chan: [0.4, 0.6, 0, 0], soft: 0.22, add: 0.7, a: 2, b: 0.6, erode: 0.1 });
      ring.scale.setScalar(0.85);
      ring.renderOrder = 4;
      spin.add(ring);
      this.spin = spin;
      o.add(spin);
      glow(0x4a80ff, 1.6, 0.45);
      trail('raven', 1.0, 3.0, 0.95);
    } else if (kind === 'hammer') {
      // Молот тролля летит, кувыркаясь через рукоять
      const spin = new THREE.Group();
      const h = buildTrollHammer();
      h.position.y = -0.5;
      h.scale.setScalar(2.1);
      spin.add(h);
      spin.rotation.order = 'YXZ';
      this.spin = spin;
      this.tumble = true;
      o.add(spin);
      glow(0xffb040, 3.2, 0.35);
      trail('gold', 1.7, 3.6, 0.7);
      this.height = 1.6;
    } else if (kind === 'pellet') {
      // Дробина: раскалённый свинцовый шарик с дымным следом
      o.add(new THREE.Mesh(G.sphere(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0c0 })));
      glow(0xffa040, 0.65, 0.75);
      trail('amber', 0.36, 2.2, 0.95);
    } else if (kind === 'spirit') {
      // Дух предка: светящийся лик с хвостом
      ball('spirit', 0.25);
      const face = new THREE.Sprite(new THREE.SpriteMaterial({ map: emblemTex('mask'), color: 0xe8fffc, transparent: true, depthWrite: false }));
      face.scale.setScalar(0.62);
      face.renderOrder = 6;
      o.add(face);
      glow(0x2ad8d8, 1.5, 0.5);
      orbit(0x9ff8ff, 2, 0.42, 0.32);
      trail('spirit', 0.8, 3.4, 1);
    } else {
      o.add(new THREE.Mesh(G.dodeca(0.4), toon(0x8a7a6a)));
    }
    o.position.y = 1.0;
  }
  dispose() {
    this.power?.dispose?.();
  }
  update(dt: number, now: number, fx: Particles) {
    this.t += dt;
    const t = Math.max(-0.05, Math.min(0.15, (now - this.t0) / 1000));
    this.obj.position.set(this.x + this.vx * t, this.height, this.z + this.vz * t);
    this.obj.rotation.y = Math.atan2(this.vx, this.vz);
    if (this.power) {
      this.power.update(dt, this.t, this.obj, fx);
      return;
    }
    this.glows.forEach((g, i) => g.s.scale.setScalar(g.base * (1 + Math.sin(this.t * (20 + i * 7)) * 0.12)));
    if (this.orbit) this.orbit.rotation.z += dt * 14;
    if (this.core) (this.core.material as THREE.SpriteMaterial).rotation += dt * 4;
    if (this.ballSpin) this.ballSpin.children[1].rotation.x += dt * 7;
    if (this.shell) this.shell.material.spin += dt * 3;
    if (this.spin && this.tumble) this.spin.rotation.x += dt * 16;
    else if (this.spin) this.spin.rotation.y += dt * 24;
    this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = this.kind === 'fireball' || this.kind === 'flame' ? 0.015 : this.kind === 'arrow' || this.kind === 'pellet' ? 0.04 : 0.025;
      const p = this.obj.position;
      const r = Math.random;
      if (this.kind === 'spirit') {
        // Призрачные завитки по спирали
        const a = this.t * 12;
        fx.glow({ x: p.x + Math.cos(a) * 0.25, y: p.y + Math.sin(a) * 0.25, z: p.z, vx: r() - 0.5, vy: r() * 0.8, vz: r() - 0.5, life: 0.55, size: 0.28, shape: 'wisp', color: r() < 0.6 ? 0x3ae8e0 : 0xd0fffa });
      } else if (this.kind === 'hammer') {
        fx.glow({ x: p.x + (r() - 0.5), y: p.y + (r() - 0.5), z: p.z + (r() - 0.5), vy: 0.5, life: 0.35, size: 0.25, color: r() < 0.5 ? 0xffb040 : 0xffffff });
        if (r() < 0.35) fx.puff({ x: p.x, y: 0.3, z: p.z, vy: 0.4, life: 0.6, size: 0.6, grow: 0.8, color: 0xd8c8a8, alpha: 0.35 });
      } else if (this.kind === 'glaive') {
        const a = this.t * 24;
        fx.glow({ x: p.x + Math.cos(a) * 0.45, y: p.y, z: p.z + Math.sin(a) * 0.45, vx: r() - 0.5, vy: 0.4, vz: r() - 0.5, life: 0.4, size: 0.28, shape: 'flame', color: r() < 0.7 ? 0x4a80ff : 0xb070ff });
      } else if (this.kind === 'bolt') {
        fx.glow({ x: p.x, y: p.y, z: p.z, vx: r() - 0.5, vy: r() - 0.5, vz: r() - 0.5, life: 0.45, size: 0.2, shape: r() < 0.35 ? 'rune' : 'star', spin: 4, color: r() < 0.5 ? 0x9a5aff : r() < 0.5 ? 0x6ab8ff : 0xffffff });
      } else if (this.kind === 'arrow') {
        fx.glow({ x: p.x, y: p.y, z: p.z, vx: (r() - 0.5) * 0.4, vy: 0.2, vz: (r() - 0.5) * 0.4, life: 0.25, size: 0.1, color: 0xe8ffd0 });
      } else if (this.kind === 'pellet') {
        if (r() < 0.5) fx.puff({ x: p.x, y: p.y, z: p.z, vy: 0.3, life: 0.4, size: 0.18, grow: 0.5, color: 0xd8d0c8, alpha: 0.3 });
      } else if (this.kind === 'fireball' || this.kind === 'flame') {
        fx.glow({ x: p.x, y: p.y, z: p.z, vx: r() - 0.5, vy: r(), vz: r() - 0.5, life: 0.4, size: 0.5, grow: -0.6, color: r() < 0.5 ? 0xff7020 : 0xffd040 });
        if (this.kind === 'fireball' && r() < 0.25) fx.glow({ x: p.x, y: p.y, z: p.z, vx: (r() - 0.5) * 2, vy: 1 + r(), vz: (r() - 0.5) * 2, life: 0.7, size: 0.08, color: 0xffe08a, gravity: 5 });
        if (r() < 0.15) fx.puff({ x: p.x, y: p.y, z: p.z, vy: 0.6, life: 0.8, size: 0.4, grow: 0.7, color: 0x8a807a, alpha: 0.25 });
      }
    }
  }
}

/** Визуал области (метеор, дождь стрел, огонь, удар босса). */
export class ZoneView {
  readonly obj = new THREE.Group();
  readonly kind: string;
  private fill!: THREE.Mesh;
  private ring!: THREE.Mesh;
  /** Живой огонь горящей земли. */
  private fire: FlowMesh | null = null;
  /** Зоны путей и боссов (powers.ts). */
  private power: PowerZone | null = null;
  /** За кем следует зона (луна над героем, синее пламя клинков): точка и поворот. */
  anchor: (() => { x: number; z: number; rot: number } | null) | null = null;
  /** Зона кончилась и тает: сколько секунд назад. */
  private left = 0;
  private meteor: THREE.Group | null = null;
  private arrows: THREE.Group[] = [];
  /** Вихрь над дождём стрел. */
  private gusts: FlowMesh[] = [];
  private emitT = 0;
  data: ZoneSnap;
  localT = 0;
  constructor(z: ZoneSnap) {
    this.kind = z.k;
    this.data = z;
    this.localT = z.t;
    if (POWER_ZONES.has(z.k)) {
      this.obj.position.set(z.x, 0, z.z);
      this.power = buildPowerZone(z, this.obj);
      return;
    }
    const col = z.k === 'rain' ? 0x8ad0ff : z.k === 'burn' || z.k === 'dfire' ? 0xff6a20 : z.k === 'meteor' ? 0xff6a1a : z.k === 'bomb' ? 0xffa030 : z.k === 'dball' ? 0xff4a10 : z.k === 'boulder' ? 0xff9a40 : 0xff2a2a;
    if (z.k === 'breath') {
      // Конус дыхания: красная подсказка, потом — пламя
      const arc = z.arc ?? 0.6;
      const sector = own(new THREE.CircleGeometry(1, 28, -Math.PI / 2 - arc, arc * 2).rotateX(-Math.PI / 2));
      this.fill = new THREE.Mesh(sector, new THREE.MeshBasicMaterial({ color: 0xff2a10, transparent: true, opacity: 0.25, depthWrite: false }));
      this.ring = new THREE.Mesh(sector, new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      const edge = own(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(Math.sin(-arc), 0, Math.cos(-arc)), new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.sin(arc), 0, Math.cos(arc))]));
      const lines = new THREE.Line(edge, new THREE.LineBasicMaterial({ color: 0xffd0a0, transparent: true, opacity: 0.55 }));
      lines.position.y = 0.09;
      lines.scale.setScalar(z.r);
      this.arrows.push(lines as unknown as THREE.Group);
    } else if (z.k === 'slam' || z.k === 'bomb' || z.k === 'dball' || z.k === 'boulder') {
      // Опасность от врага: читается, но не кричит
      this.fill = new THREE.Mesh(flatGeo, texMat(dangerTex(), col, z.k === 'bomb' ? 0.3 : 0.45, false));
      this.ring = new THREE.Mesh(flatGeo, texMat(edgeTex(), col, 0.8, false));
    } else if (z.k === 'burn' || z.k === 'dfire') {
      // Горящая земля: гарь и живой огонь поверх
      this.fill = new THREE.Mesh(flatGeo, texMat(scorchTex(), 0xffffff, 0.8, false));
      const k = Math.max(1, z.r * 0.42);
      this.fire = flow(flatGeo, { shape: SHAPE.disc, pal: z.k === 'burn' ? 'fire' : 'lava', rep: [k, k], flow: [0.06, 0.12], chan: [0.45, 0.55, 0, 0], soft: 0.25, add: 0.75, a: 0.45, erode: 0.32, warp: 0.35, op: 0 });
      this.ring = this.fire;
    } else {
      // Свой удар с неба: область едва намечена печатью героя, взгляд — на сам удар
      const mage = z.k === 'meteor';
      this.fill = new THREE.Mesh(flatGeo, texMat(softTex(), mage ? 0xff5a1a : 0x3a6a2a, 0.2, false));
      this.ring = new THREE.Mesh(flatGeo, texMat(sigilOf(mage ? 'mage' : 'archer'), mage ? 0xe84a10 : 0x3f8a3a, 0.4, false));
    }
    this.fill.position.y = 0.07;
    this.ring.position.y = 0.08;
    this.obj.add(this.fill, this.ring);
    this.obj.position.set(z.x, 0, z.z);
    this.fill.scale.setScalar(z.r);
    this.ring.scale.setScalar(z.r);
    if (z.k === 'breath') {
      this.obj.add(this.arrows[0]);
      this.obj.rotation.y = z.a ?? 0;
    }
    if (z.k === 'meteor') {
      const m = new THREE.Group();
      const rock = new THREE.Mesh(G.dodeca(0.8), toon(0x5a4030, { emissive: 0xff4a10, emissiveIntensity: 0.6 }));
      addOutline(rock, 0.04);
      const shell = flow(G.sphere(1, 20, 14), { shape: SHAPE.ball, pal: 'fire', rep: [2, 1], flow: [0.1, 0.9], chan: [0.5, 0.5, 0, 0], soft: 0.25, add: 0.9, a: 0.35, erode: 0.18 });
      shell.scale.setScalar(1.25);
      m.add(rock, shell, glowSprite(0xff7020, 4.2, 0.6));
      // Огненный хвост вдоль пути падения
      const tail = new THREE.Group();
      for (const [pal, w, len, rz] of [['fire', 3.4, 9, 0], ['fire', 3, 8.4, Math.PI / 2], ['smoke', 2.6, 13, Math.PI / 4]] as const) {
        const t = flow(trailGeo, { shape: SHAPE.trail, pal, rep: [0.6, 0.9], flow: [0.03, -2.4], chan: [0.5, 0.5, 0, 0], turn: true, soft: 0.22, add: pal === 'fire' ? 0.85 : 0, a: 1.1, erode: 0.14, op: pal === 'fire' ? 1 : 0.7 });
        t.scale.set(w, 1, len);
        t.rotation.z = rz;
        t.position.z = 1;
        if (pal === 'smoke') t.renderOrder = 3;
        tail.add(t);
      }
      tail.lookAt(7, -16, 5);
      m.add(tail);
      this.meteor = m;
      this.obj.add(m);
    }
    if (z.k === 'boulder') {
      // Камень катапульты или требушета
      const m = new THREE.Group();
      const rock = new THREE.Mesh(G.dodeca(0.45), toon(0x8a8478));
      addOutline(rock, 0.035);
      m.add(rock);
      this.meteor = m;
      this.obj.add(m);
    }
    if (z.k === 'bomb') {
      // Пороховая бочка с тлеющим фитилём
      const b = new THREE.Group();
      const barrel = new THREE.Mesh(G.cyl(0.3, 0.3, 0.55, 12), toon(0x8a5a2b));
      addOutline(barrel, 0.025);
      b.add(barrel);
      for (const y of [-0.18, 0.18]) {
        const hoop = new THREE.Mesh(G.torus(0.31, 0.03, Math.PI * 2, 4, 14), toon(0x4a4a52));
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = y;
        b.add(hoop);
      }
      const fuse = glowSprite(0xffb030, 0.7, 0.9);
      fuse.position.y = 0.4;
      b.add(fuse);
      this.meteor = b;
      this.obj.add(b);
    }
    if (z.k === 'rain') {
      for (const [r, h, op] of [[0.96, 2.2, 0.55], [0.6, 3.6, 0.4]] as const) {
        const m = flow(wallGeo, { shape: SHAPE.wall, pal: 'wind', rep: [4, 0.5], flow: [0.35, -0.12], chan: [0.25, 0, 0, 0.75], soft: 0.3, add: 0.3, a: 0.2, b: 0.25, erode: 0.4, op: 0 });
        m.scale.set(z.r * r, h, z.r * r);
        m.userData.op = op;
        this.gusts.push(m);
        this.obj.add(m);
      }
      for (let i = 0; i < 24; i++) {
        const a = new THREE.Group();
        const shaft = new THREE.Mesh(G.cyl(0.04, 0.04, 1.2, 4), toon(0xc9a36a));
        const tr = new THREE.Mesh(RAIN_TRAIL, texMat(trailTex(), 0x9ade5a, 0.85, false));
        const tip = glowSprite(0xc8ff8a, 0.5, 0.5);
        tip.position.y = -0.4;
        a.add(shaft, tr, tip);
        a.visible = false;
        this.arrows.push(a);
        this.obj.add(a);
      }
    }
  }
  /** Убрать насовсем: пачки ножей и тела из тени держат свою видеопамять. */
  dispose() {
    this.power?.dispose?.();
  }

  /** Зона закончилась. true — ещё тает, не убирать. */
  leave(dt: number, fx: Particles): boolean {
    if (!this.power?.fade) return false;
    this.left += dt;
    if (this.left >= this.power.fade) return false;
    this.localT += dt;
    this.power.update(dt, this.localT, this.data, fx, 1 - this.left / this.power.fade);
    return true;
  }
  update(dt: number, fx: Particles) {
    this.localT += dt;
    if (this.power) {
      const a = this.anchor?.();
      this.obj.position.set(a ? a.x : this.data.x, 0, a ? a.z : this.data.z);
      if (this.data.a !== undefined) this.obj.rotation.y = a ? a.rot : this.data.a;
      this.power.update(dt, this.localT, this.data, fx, 1);
      return;
    }
    const z = this.data;
    const t = this.localT;
    if (z.k === 'breath') {
      // Подсказка растёт к началу дыхания, затем конус заливает огнём
      this.obj.rotation.y = lerpA(this.obj.rotation.y, z.a ?? 0, Math.min(1, dt * 10));
      const k = Math.min(1, t / Math.max(0.01, z.delay));
      const live = t >= z.delay && t < z.dur;
      this.fill.scale.setScalar(Math.max(0.01, z.r * (live ? 1 : k)));
      (this.fill.material as THREE.MeshBasicMaterial).opacity = live ? 0.05 : 0.17 + Math.sin(t * 24) * 0.06;
      (this.ring.material as THREE.MeshBasicMaterial).opacity = live ? 0.2 + Math.sin(t * 30) * 0.06 : 0;
      if (live) {
        const a0 = this.obj.rotation.y;
        const arc = z.arc ?? 0.6;
        for (let i = 0; i < 4; i++) {
          const a = a0 + (Math.random() * 2 - 1) * arc;
          const d = 1 + Math.random() * (z.r - 1);
          fx.glow({ x: z.x + Math.sin(a) * d, y: 0.4 + Math.random() * 0.8, z: z.z + Math.cos(a) * d, vx: Math.sin(a) * 3, vy: 1.2, vz: Math.cos(a) * 3, life: 0.45, size: 0.6 + d * 0.05, grow: 0.9, shape: 'flame', color: Math.random() < 0.5 ? 0xff5a10 : 0xffa030 });
        }
        if (Math.random() < 0.4) fx.puff({ x: z.x + Math.sin(a0) * z.r * 0.8, y: 1, z: z.z + Math.cos(a0) * z.r * 0.8, vy: 1.5, life: 1.2, size: 1, grow: 1.5, color: 0x3a2a26, alpha: 0.3 });
      }
    } else if (z.k === 'bomb' && this.meteor) {
      // Бочка прилетает по дуге и, подскочив, ждёт взрыва
      const k = Math.min(1, t / Math.max(0.01, z.delay));
      const fk = Math.min(1, k / 0.6);
      this.fill.scale.setScalar(Math.max(0.01, z.r * k));
      (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(t * 30) * 0.25;
      const hop = fk < 1 ? Math.sin(fk * Math.PI) * 3.5 : Math.abs(Math.sin((k - 0.6) * 14)) * 0.25 * (1 - k);
      this.meteor.position.set(-(1 - fk) * 4, 0.3 + hop, -(1 - fk) * 1.5);
      this.meteor.rotation.z = (1 - fk) * 6;
      this.meteor.scale.setScalar(1 + (k > 0.8 ? Math.sin(t * 50) * 0.08 : 0));
      if (Math.random() < 0.6) {
        const p = this.meteor.position;
        fx.glow({ x: z.x + p.x, y: p.y + 0.45, z: z.z + p.z, vx: Math.random() - 0.5, vy: 1.5, vz: Math.random() - 0.5, life: 0.35, size: 0.14, color: Math.random() < 0.5 ? 0xffd060 : 0xff7a20 });
      }
    } else if (z.k === 'boulder' && this.meteor) {
      // Камень летит по высокой дуге и падает в отмеченное место
      const k = Math.min(1, t / Math.max(0.01, z.delay));
      this.fill.scale.setScalar(Math.max(0.01, z.r * (0.4 + 0.6 * k)));
      (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(t * 18) * 0.2;
      const h = Math.sin(k * Math.PI * 0.5 + Math.PI * 0.5) * 12 * (1 - k * 0.15);
      this.meteor.position.set(0, Math.max(0.4, h * (1 - k) + 0.4), (1 - k) * 9);
      this.meteor.rotation.x += dt * 6;
      if (Math.random() < 0.3) fx.puff({ x: z.x, y: this.meteor.position.y, z: z.z + this.meteor.position.z, vy: 0.2, life: 0.6, size: 0.4, grow: 0.6, color: 0xb0a898, alpha: 0.25 });
    } else if (z.k === 'slam' || z.k === 'meteor' || z.k === 'dball') {
      const k = Math.min(1, t / Math.max(0.01, z.delay));
      this.fill.scale.setScalar(Math.max(0.01, z.r * k));
      (this.ring.material as THREE.MeshBasicMaterial).opacity = z.k === 'meteor' ? 0.2 + 0.16 * k : 0.55 + Math.sin(t * 22) * 0.25;
      if (z.k === 'meteor') this.ring.rotation.y += dt * 1.5;
      if (this.meteor) {
        const h = (1 - k) * 16;
        this.meteor.position.set(-(1 - k) * 7, h + 0.5, -(1 - k) * 5);
        this.meteor.children[0].rotation.x += dt * 4;
        const p = this.meteor.position;
        for (let i = 0; i < 2; i++) fx.glow({ x: z.x + p.x, y: p.y, z: z.z + p.z, vx: Math.random() - 0.5, vy: 1, vz: Math.random() - 0.5, life: 0.5, size: 0.9, grow: -1.2, color: Math.random() < 0.5 ? 0xff7020 : 0xffd040 });
        if (Math.random() < 0.3) fx.puff({ x: z.x + p.x, y: p.y, z: z.z + p.z, vy: 0.5, life: 0.9, size: 0.6, grow: 0.8, color: 0xa09890, alpha: 0.3 });
      }
    } else {
      this.ring.rotation.y += dt * (z.k === 'rain' ? 0.8 : 0.2);
      const fade = Math.max(0, Math.min(1, (z.dur - t) / 0.3, t / 0.15));
      const burn = z.k === 'burn' || z.k === 'dfire';
      (this.fill.material as THREE.MeshBasicMaterial).opacity = (burn ? 0.8 : 0.16) * fade;
      for (const [i, g] of this.gusts.entries()) {
        g.material.op = g.userData.op * fade;
        g.rotation.y -= dt * (1.5 + i);
      }
      if (this.fire) {
        // Вспыхивает стеной огня, потом догорает языками: под ногами видно и землю, и врагов
        const calm = z.k === 'burn' ? Math.min(1, t / 0.7) : 0;
        this.fire.material.erode = 0.32 + 0.22 * calm;
        this.fire.material.op = fade * (1 - 0.25 * calm);
      }
      else (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.26 * fade;
      this.emitT -= dt;
      if (this.emitT <= 0) {
        this.emitT = z.k === 'rain' ? 0.018 : z.k === 'dfire' ? 0.06 : 0.04;
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * z.r;
        if (burn) {
          fx.glow({ x: z.x + Math.cos(a) * d, y: 0.1, z: z.z + Math.sin(a) * d, vy: 1.5 + Math.random(), life: 0.6, size: 0.5, grow: -0.6, color: Math.random() < 0.5 ? 0xff7020 : 0xffc040 });
          if (Math.random() < 0.3) fx.glow({ x: z.x + Math.cos(a) * d, y: 0.2, z: z.z + Math.sin(a) * d, vy: 2.5, life: 1, size: 0.1, color: 0xffd04a });
        } else {
          const ar = this.arrows.find((x) => !x.visible);
          if (ar) {
            ar.visible = true;
            ar.position.set(Math.cos(a) * d, 9, Math.sin(a) * d);
            ar.userData.vy = -36;
          }
        }
      }
      for (const ar of this.arrows) {
        if (!ar.visible) continue;
        ar.position.y += ar.userData.vy * dt;
        if (ar.position.y < 0.3) {
          ar.visible = false;
          fx.glow({ x: z.x + ar.position.x, y: 0.25, z: z.z + ar.position.z, vy: 0.5, life: 0.22, size: 0.4, shape: 'star', color: 0xe0ffc0 });
          if (Math.random() < 0.3) fx.puff({ shape: 'feather', x: z.x + ar.position.x, y: 0.4, z: z.z + ar.position.z, vx: Math.random() - 0.5, vy: 2, vz: Math.random() - 0.5, life: 0.9, size: 0.2, color: Math.random() < 0.5 ? 0xffffff : 0xa8d878, gravity: 2.5, drag: 1.5 });
          for (let k = 0; k < 2; k++) fx.glow({ x: z.x + ar.position.x, y: 0.2, z: z.z + ar.position.z, vx: (Math.random() - 0.5) * 3, vy: 1.5 + Math.random(), vz: (Math.random() - 0.5) * 3, life: 0.3, size: 0.08, color: 0xffffff, gravity: 8 });
          fx.puff({ x: z.x + ar.position.x, y: 0.15, z: z.z + ar.position.z, vy: 0.3, life: 0.4, size: 0.3, grow: 0.6, color: 0xd8c8a8, alpha: 0.4 });
        }
      }
    }
  }
}
