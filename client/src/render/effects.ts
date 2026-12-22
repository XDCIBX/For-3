import * as THREE from 'three';
import type { HeroClass, MobKind, ProjKind, ZoneSnap } from '@game/shared';
import type { BodyMat, HitKind } from './impact';
import { G, addOutline, toon } from './toon';
import { buildTrollHammer } from './mobs';
import type { Particles } from './particles';
import { arcTex, crackTex, dangerTex, frostTex, ringTex, runeTex, scorchTex, softTex, starTex, cutTex, trailTex, wallTex } from './textures';

interface Fx {
  obj: THREE.Object3D;
  t: number;
  dur: number;
  tick: (k: number, dt: number) => void;
}

/** Плоскость на земле радиусом 1 (текстура занимает весь квадрат). */
const flatGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
/** Шлейф: нос в начале координат, хвост тянется назад по -z. */
const trailGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
/** Стенка ударной волны: открытый цилиндр радиусом 1 и высотой 1, основание на земле. */
const wallGeo = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0);
/** Столп света: слегка сужается кверху. */
/** След падающей стрелы дождя: вертикальная лента над древком. */
const RAIN_TRAIL = new THREE.PlaneGeometry(0.18, 2.2).translate(0, 1.2, 0);
const beamGeo = new THREE.CylinderGeometry(0.75, 1, 1, 24, 1, true).translate(0, 0.5, 0);

const arcCache = new Map<string, THREE.BufferGeometry>();
/**
 * Лента-серп в плоскости XZ: середина дуги смотрит вдоль +z, голова — на угле +theta/2.
 * Ширина серпа плавно сходит на нет к концам (полумесяц); u — вдоль дуги, v — поперёк.
 */
function arcGeo(theta: number, w: number): THREE.BufferGeometry {
  const key = `${theta.toFixed(2)}|${w.toFixed(2)}`;
  let g = arcCache.get(key);
  if (g) return g;
  const n = 40;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const a = -theta / 2 + u * theta;
    const f = Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(u, 1.5) * 1.04)), 0.7);
    const r0 = 1 - w * f;
    pos.push(Math.sin(a) * r0, 0, Math.cos(a) * r0, Math.sin(a), 0, Math.cos(a));
    uv.push(u, 0, u, 1);
    if (i < n) {
      const b = i * 2;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  arcCache.set(key, g);
  return g;
}

function texMat(tex: THREE.Texture, color: number, opacity = 1, additive = true): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: tex,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    // Иначе three рисует прозрачное двустороннее в два прохода и дважды за кадр пересобирает материал
    forceSinglePass: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
}

function glowSprite(color: number, size: number, opacity = 0.8, additive = true): THREE.Sprite {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: softTex(), color, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }),
  );
  s.scale.setScalar(size);
  return s;
}

const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const lerpA = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

/** Одноразовые визуальные эффекты: взмахи, ударные волны, взрывы, монеты. */
export class Effects {
  private list: Fx[] = [];
  scene: THREE.Scene | null = null;
  private fx: Particles;
  shake = 0;
  /** Вспышка экспозиции (доля): тяжёлые удары на миг высветляют кадр. */
  exposure = 0;
  /** Пул точечных источников: умения освещают землю и героев своим цветом. Размер постоянный — шейдеры не пересобираются. */
  private lights: { l: THREE.PointLight; t: number; dur: number; peak: number }[] = [];

  constructor(fx: Particles) {
    this.fx = fx;
  }

  private add(obj: THREE.Object3D, dur: number, tick: Fx['tick']) {
    this.scene?.add(obj);
    this.list.push({ obj, t: 0, dur, tick });
  }

  clear() {
    for (const f of this.list) f.obj.removeFromParent();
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
        this.list.splice(i, 1);
      }
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  // ----------------------------------------------------------------- базовые элементы

  /** Ударная волна: мягкое кольцо, расходящееся по земле. */
  ring(x: number, z: number, r: number, color: number, dur = 0.5, y = 0.08, from = 0.2, op = 1) {
    // Обычное смешивание: цветное кольцо читается и на светлом песке, и в тёмном логове
    op *= 0.85;
    const mat = texMat(ringTex(), color, op, false);
    const m = new THREE.Mesh(flatGeo, mat);
    m.position.set(x, y, z);
    this.add(m, dur, (k) => {
      m.scale.setScalar(Math.max(0.01, r * (from + (1 - from) * easeOut(k))));
      mat.opacity = op * (1 - k * k);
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
  decal(tex: THREE.Texture, x: number, z: number, r: number, color: number, dur: number, opts: { additive?: boolean; spin?: number; grow?: number; opacity?: number } = {}) {
    const op = opts.opacity ?? 1;
    const mat = texMat(tex, color, op, opts.additive ?? true);
    const m = new THREE.Mesh(flatGeo, mat);
    m.position.set(x, 0.05, z);
    m.rotation.y = Math.random() * Math.PI * 2;
    m.renderOrder = 2;
    const grow = opts.grow ?? 0.12;
    this.add(m, dur, (k, dt) => {
      const g = grow > 0 ? Math.min(1, k / grow) : 1;
      m.scale.setScalar(Math.max(0.01, r * easeOut(g)));
      if (opts.spin) m.rotation.y += dt * opts.spin;
      mat.opacity = op * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
    });
  }

  private flash(x: number, y: number, z: number, color: number, size: number, dur: number) {
    const s = glowSprite(color, size, 0.65);
    s.position.set(x, y, z);
    this.add(s, dur, (k) => {
      s.scale.setScalar(size * (0.6 + easeOut(k) * 0.6));
      s.material.opacity = 0.65 * (1 - k);
    });
  }

  /** Каменные клыки, вырывающиеся из земли по кругу и уходящие обратно (землетрясение, приземление). */
  private rockSpikes(x: number, z: number, r: number, n: number) {
    const g = new THREE.Group();
    const mat = toon(0x6a5a4a, { rough: 0.95 });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const d = r * (0.45 + Math.random() * 0.45);
      const h = 0.6 + Math.random() * 0.9;
      const sp = new THREE.Mesh(G.cone(0.22 + Math.random() * 0.12, h, 5), mat);
      sp.position.set(Math.cos(a) * d, h * 0.4, Math.sin(a) * d);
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
  private arc(
    x: number,
    y: number,
    z: number,
    rot: number,
    o: { r: number; color: number; w?: number; theta?: number; dur?: number; sweep?: number; tilt?: number; op?: number; additive?: boolean; dir?: number },
  ) {
    const op = o.op ?? 1;
    const mat = texMat(arcTex(), o.color, op, o.additive ?? true);
    mat.polygonOffset = false;
    const m = new THREE.Mesh(arcGeo(o.theta ?? 2.2, o.w ?? 0.35), mat);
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
      mat.opacity = op * (k < 0.35 ? 1 : Math.pow(1 - (k - 0.35) / 0.65, 1.5));
    };
    tick(0);
    this.add(m, o.dur ?? 0.26, tick);
  }

  /** Стенка ударной волны: светящийся обод, расходящийся от центра и тающий кверху. */
  private wall(x: number, z: number, r: number, h: number, color: number, dur = 0.5, o: { from?: number; op?: number; delay?: number; additive?: boolean } = {}) {
    const op = o.op ?? 0.9;
    // Обычное смешивание: цвет волны виден и на светлом песке (сложение выбеливает)
    const mat = texMat(wallTex(), color, 0, o.additive ?? false);
    mat.polygonOffset = false;
    const m = new THREE.Mesh(wallGeo, mat);
    m.position.set(x, 0.02, z);
    m.renderOrder = 4;
    m.scale.setScalar(0.01);
    const from = o.from ?? 0.15;
    const delay = o.delay ?? 0;
    const total = dur + delay;
    this.add(m, total, (k0) => {
      const k = Math.max(0, (k0 * total - delay) / dur);
      if (k0 * total < delay) return;
      const e = easeOut(k);
      const rr = Math.max(0.01, r * (from + (1 - from) * e));
      m.scale.set(rr, Math.max(0.01, h * (1 - k * 0.65)), rr);
      mat.opacity = op * Math.pow(1 - k, 1.3);
    });
  }

  /** Столп света: два вложенных луча (цветной и светлая сердцевина) бьют вверх и сходят на нет. */
  private pillar(x: number, z: number, r: number, h: number, color: number, dur = 0.8, core = 0xffffff) {
    for (const [c, rr, op, spin, add] of [
      [color, r, 0.6, 3, false],
      [core, r * 0.42, 0.55, -5, true],
    ] as const) {
      const mat = texMat(wallTex(), c, op, add);
      mat.polygonOffset = false;
      const m = new THREE.Mesh(beamGeo, mat);
      m.position.set(x, 0, z);
      m.renderOrder = 4;
      m.rotation.y = Math.random() * 6;
      this.add(m, dur, (k, dt) => {
        const up = easeOut(Math.min(1, k / 0.16));
        const w = Math.max(0.01, rr * (1 + 0.25 * Math.sin(k * 40) * (1 - k)) * (1 - k * 0.65));
        m.scale.set(w, Math.max(0.01, h * up), w);
        m.rotation.y += dt * spin;
        mat.opacity = op * (k < 0.3 ? 1 : Math.pow(1 - (k - 0.3) / 0.7, 1.4));
      });
    }
  }

  /** Вихрь частиц, поднимающийся спиралью (превращения, призывы). follow — следовать за героем. */
  private swirl(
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
  private star(x: number, y: number, z: number, color: number, size: number, dur = 0.22) {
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

  /** Светящиеся трещины на земле (лава, сила земли, скверна). */
  private cracks(x: number, z: number, r: number, color: number, dur: number) {
    this.decal(crackTex(), x, z, r, color, dur, { grow: 0.08, opacity: 1 });
  }

  /** Шлейф частиц вдоль пути рывка: точка бежит со скоростью героя. */
  private dashTrail(x: number, z: number, rot: number, speed: number, dur: number, emit: (px: number, pz: number) => void) {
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
  private speedLines(x: number, z: number, rot: number, colors: number[], n: number, speed: number, dur = 0.35) {
    for (let i = 0; i < n; i++) {
      const mat = texMat(trailTex(), colors[i % colors.length], 0.8);
      mat.polygonOffset = false;
      const m = new THREE.Mesh(trailGeo, mat);
      const side = (i - (n - 1) / 2) * 0.28;
      const h = 0.35 + Math.random() * 1.3;
      m.position.set(x + Math.cos(rot) * side, h, z - Math.sin(rot) * side);
      m.rotation.y = rot;
      const len = 2.5 + Math.random() * 2.5;
      m.scale.set(0.09 + Math.random() * 0.08, 1, len);
      const v = speed * (0.85 + Math.random() * 0.2);
      this.add(m, dur, (k, dt) => {
        mat.opacity = 0.8 * (1 - k);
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
    const tint = color === 0xffffff ? 0x3a9cff : color;
    const dir = (this.swing = -this.swing);
    const tilt = dir * (0.22 + Math.random() * 0.18);
    this.arc(x, 0.95, z, rot, { r: 2.75, w: 0.75, theta: 2.5, color: tint, op: 0.5, dir, tilt, sweep: 1.5, dur: 0.32, additive: false });
    this.arc(x, 0.95, z, rot, { r: 2.6, w: 0.42, theta: 2.4, color: tint, op: 0.75, dir, tilt, sweep: 1.5, dur: 0.28 });
    this.arc(x, 0.95, z, rot, { r: 2.55, w: 0.1, theta: 2.2, color: 0xe8f6ff, op: 0.9, dir, tilt, sweep: 1.5, dur: 0.22 });
    this.light(x + Math.sin(rot) * 1.5, 1.2, z + Math.cos(rot) * 1.5, tint, 7, 4.5, 0.16);
    for (let i = 0; i < 12; i++) {
      const a = rot + dir * (Math.random() - 0.3) * 1.6;
      const d = 2.0 + Math.random() * 0.7;
      const tx = Math.cos(a) * dir;
      const tz = -Math.sin(a) * dir;
      this.fx.glow({ x: x + Math.sin(a) * d, y: 0.75 + Math.random() * 0.5, z: z + Math.cos(a) * d, vx: Math.sin(a) * 1.5 + tx * 4, vy: 0.5 + Math.random() * 1.5, vz: Math.cos(a) * 1.5 + tz * 4, life: 0.3 + Math.random() * 0.2, size: 0.12, color: Math.random() < 0.5 ? 0xffffff : tint, drag: 3, gravity: 4 });
    }
  }

  /** Вихрь воина: два вращающихся серпа вокруг героя, кольцо ветра по земле и искры. Следует за героем. */
  whirl(follow: () => THREE.Vector3 | null, dur = 2) {
    const g = new THREE.Group();
    const parts: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; op: number }[] = [];
    for (const [c, r, w, op, y, tilt] of [
      [0x3a9cff, 3.0, 0.6, 0.5, 0.95, 0.12],
      [0xe8f6ff, 2.9, 0.12, 0.8, 0.95, 0.12],
      [0xffb840, 2.6, 0.35, 0.5, 0.7, -0.15],
    ] as const) {
      const mat = texMat(arcTex(), c, op, w < 0.5);
      mat.polygonOffset = false;
      const m = new THREE.Mesh(arcGeo(4.2, w), mat);
      m.rotation.order = 'YXZ';
      m.position.y = y;
      m.rotation.z = tilt;
      m.scale.set(-r, r, r);
      m.renderOrder = 4;
      g.add(m);
      parts.push({ m, mat, op });
    }
    const gm = texMat(ringTex(), 0x6ab8ff, 0.2);
    const ground = new THREE.Mesh(flatGeo, gm);
    ground.position.y = 0.06;
    ground.scale.setScalar(3);
    g.add(ground);
    let ended = 0;
    let t = 0;
    this.add(g, dur + 0.3, (_k, dt) => {
      t += dt;
      const p = follow();
      if (p && !ended) g.position.set(p.x, 0, p.z);
      else ended += dt;
      const fade = Math.min(1, t / 0.12) * Math.max(0, 1 - ended / 0.25) * (t > dur ? Math.max(0, 1 - (t - dur) / 0.3) : 1);
      parts.forEach((q, i) => {
        q.m.rotation.y -= dt * (i === 2 ? 15 : 18);
        q.mat.opacity = q.op * fade * (0.85 + 0.15 * Math.sin(t * 30 + i));
      });
      gm.opacity = 0.16 * fade;
      ground.rotation.y -= dt * 4;
      if (fade > 0.3 && Math.random() < dt * 40) {
        const a = Math.random() * Math.PI * 2;
        const d = 2.6 + Math.random() * 0.5;
        this.fx.glow({ x: g.position.x + Math.cos(a) * d, y: 0.5 + Math.random() * 0.8, z: g.position.z + Math.sin(a) * d, vx: Math.sin(a) * 5, vy: 0.6, vz: -Math.cos(a) * 5, life: 0.3, size: 0.13, color: Math.random() < 0.6 ? 0xffffff : 0xffd27a, drag: 3 });
      }
      if (fade > 0.3 && Math.random() < dt * 10) this.dust(g.position.x + (Math.random() - 0.5) * 4, g.position.z + (Math.random() - 0.5) * 4, 1);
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
    this.ring(x, z, 1.8, 0xffc060, 0.3, 0.08, 0.2, 0.6);
    this.wall(x, z, 1.8, 1.2, 0xffb040, 0.3, { op: 0.4 });
    this.speedLines(x, z, rot, [0x9fd0ff, 0xffd890], 6, speed, 0.4);
    // Сияющий щит впереди героя: тёплый ореол и звёздный блик
    for (const [c, size, op, add] of [
      [0xff9a20, 2.6, 0.45, false],
      [0xfff0c8, 1.6, 0.8, true],
    ] as const) {
      const g = glowSprite(c, size, op, add);
      g.renderOrder = 6;
      this.add(g, dur + 0.12, (k) => {
        const t = k * (dur + 0.12);
        const d = Math.min(speed * dur, speed * t) + 0.75;
        g.position.set(x + Math.sin(rot) * d, 0.95, z + Math.cos(rot) * d);
        g.scale.setScalar(size * (1 + Math.sin(t * 50) * 0.08));
        g.material.opacity = op * (t > dur ? 1 - (t - dur) / 0.12 : 1);
      });
    }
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

  explosion(x: number, z: number, r: number) {
    this.light(x, 1.4, z, 0xff8a30, 45, r * 5, 0.6);
    this.star(x, 1.0, z, 0xfff0c0, r * 2.2, 0.25);
    this.flash(x, 0.9, z, 0xfff3b0, r * 0.9, 0.22);
    this.flash(x, 1.0, z, 0xff7020, r * 1.5, 0.5);
    // Огненный «гриб» из нескольких мягких шаров
    for (let i = 0; i < 8; i++) {
      const s = glowSprite(i % 2 ? 0xff9a30 : 0xff5a1a, r * 0.6, 0.75);
      const a = (i / 8) * Math.PI * 2;
      const vx = Math.cos(a) * r * 0.9;
      const vz = Math.sin(a) * r * 0.9;
      s.position.set(x, 0.6, z);
      this.add(s, 0.6, (k) => {
        const e = easeOut(k);
        s.position.set(x + vx * e, 0.6 + e * 1.4, z + vz * e);
        s.scale.setScalar(r * (0.4 + e * 0.55));
        s.material.opacity = 0.75 * (1 - k);
      });
    }
    this.wall(x, z, r * 1.6, 2.2, 0xff8a3a, 0.45, { op: 0.8 });
    this.ring(x, z, r * 1.5, 0xffb040, 0.5);
    this.decal(scorchTex(), x, z, r * 0.9, 0xffffff, 3, { additive: false, grow: 0.05, opacity: 0.8 });
    this.cracks(x, z, r * 0.85, 0xff6a20, 1.8);
    this.fx.burst(x, 0.6, z, { n: 44, speed: r * 3.2, up: 4, life: 0.7, size: 0.45, colors: [0xffe14a, 0xff8a30, 0xff4a1a], gravity: 4, drag: 2.5 });
    this.fx.burst(x, 0.5, z, { n: 22, speed: r * 2.5, up: 7, life: 1.2, size: 0.12, colors: [0xffd04a, 0xff8a30, 0xffffff], gravity: 9, drag: 0.6 });
    this.fx.burst(x, 1.0, z, { n: 12, speed: r * 1.2, up: 2.2, life: 1.5, size: 1.0, grow: 1.6, colors: [0xa8a098, 0xc0b8b0, 0xd0c8c0], drag: 2, alpha: 0.28 }, false);
    this.shake = Math.max(this.shake, 0.35);
  }

  meteor(x: number, z: number, r: number) {
    this.light(x, 2, z, 0xff6a20, 80, r * 6, 1.0);
    this.flashScreen(0.3);
    this.explosion(x, z, r);
    this.pillar(x, z, r * 0.45, 9, 0xff6a20, 0.7, 0xffe0a0);
    this.wall(x, z, r * 2.1, 3.2, 0xff7a3a, 0.7, { op: 0.85 });
    this.ring(x, z, r * 2, 0xff5a1a, 0.8);
    this.decal(scorchTex(), x, z, r * 1.2, 0xffffff, 4.5, { additive: false, grow: 0.03, opacity: 0.85 });
    this.cracks(x, z, r * 1.15, 0xff5a10, 4);
    this.rockSpikes(x, z, r * 0.9, 8);
    this.fx.burst(x, 0.3, z, { n: 22, speed: r * 2, up: 8, life: 1.2, size: 0.26, colors: [0x8a7a6a, 0xa09080, 0x7a6a5a], gravity: 14, drag: 0.5 }, false);
    this.swirl(x, z, { r: r * 0.8, h: 2, dur: 1.4, rate: 40, colors: [0xffb040, 0xff6a20, 0xffe08a], size: 0.16, spin: 2 });
    this.shake = Math.max(this.shake, 0.8);
  }

  nova(x: number, z: number, r: number) {
    this.light(x, 1.2, z, 0x7ad8ff, 65, r * 3, 0.9);
    this.flashScreen(0.14);
    this.star(x, 1.1, z, 0xa8e8ff, 3.2, 0.3);
    this.wall(x, z, r * 1.1, 2.4, 0x3aa8f0, 0.6, { op: 0.5 });
    this.ring(x, z, r * 1.05, 0x3ab0f0, 0.55, 0.08, 0.2, 0.7);
    this.flash(x, 1, z, 0x7ad0ff, 1.6, 0.25);
    this.decal(frostTex(), x, z, r * 1.05, 0x3a98d8, 2.4, { grow: 0.12, opacity: 0.45, additive: false });
    this.decal(runeTex(), x, z, r * 0.55, 0x9fe8ff, 0.9, { spin: 2.5, grow: 0.1, opacity: 0.8 });
    const spikes = new THREE.Group();
    const mat = toon(0xd8f8ff, { transparent: true, opacity: 0.88, emissive: 0x4ab8ff, emissiveIntensity: 0.65 });
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + Math.random() * 0.2;
      const d = r * (0.45 + (i % 3) * 0.18);
      const h = 1.0 + (i % 3) * 0.45 + Math.random() * 0.3;
      const sp = new THREE.Mesh(G.cone(0.18 + (i % 2) * 0.09, h, 4), mat);
      sp.position.set(Math.cos(a) * d, h * 0.35, Math.sin(a) * d);
      sp.rotation.set(Math.sin(a) * 0.5, Math.random(), -Math.cos(a) * 0.5);
      spikes.add(sp);
    }
    spikes.position.set(x, 0, z);
    // Кристаллы вырастают волной от центра
    this.add(spikes, 1.1, (k) => {
      const s = k < 0.14 ? easeOut(k / 0.14) : k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
      spikes.scale.set(0.6 + 0.4 * s, Math.max(0.01, s), 0.6 + 0.4 * s);
      if (k > 0.72 && Math.random() < 0.6) {
        const a = Math.random() * Math.PI * 2;
        const d = r * (0.4 + Math.random() * 0.5);
        this.fx.glow({ x: x + Math.cos(a) * d, y: 0.3 + Math.random() * 0.8, z: z + Math.sin(a) * d, vx: Math.cos(a), vy: 2.5, vz: Math.sin(a), life: 0.45, size: 0.14, color: Math.random() < 0.5 ? 0xffffff : 0xbff4ff, gravity: 7 });
      }
    });
    this.fx.burst(x, 0.5, z, { n: 44, speed: r * 2.6, up: 1.5, life: 0.8, size: 0.2, colors: [0xffffff, 0x9fe8ff, 0x4ac0ff], drag: 2 });
    this.fx.burst(x, 0.3, z, { n: 10, speed: r * 1.4, up: 0.5, life: 1.4, size: 0.9, grow: 1.2, colors: [0xd8f0ff, 0xb8e0f8], drag: 2.5, alpha: 0.22 }, false);
    // Снежинки
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * r;
      this.fx.glow({ x: x + Math.cos(a) * d, y: 2 + Math.random() * 1.8, z: z + Math.sin(a) * d, vx: (Math.random() - 0.5) * 0.4, vy: -0.8, life: 1.8, size: 0.11, color: 0xffffff, alpha: 0.9 });
    }
  }

  warcry(x: number, z: number, r: number) {
    this.light(x, 1.8, z, 0xff6a2a, 40, r * 1.5, 0.8);
    this.flashScreen(0.08);
    this.star(x, 1.9, z, 0xffa040, 2.6, 0.3);
    this.pillar(x, z, 0.7, 6, 0xff5a1a, 0.75, 0xffb050);
    this.wall(x, z, r, 1.7, 0xff4a1a, 0.8, { op: 0.55 });
    this.wall(x, z, r * 0.55, 2.4, 0xffa020, 0.5, { op: 0.5 });
    this.ring(x, z, r, 0xff4a1a, 0.7, 0.1, 0.2, 0.6);
    this.decal(runeTex(), x, z, 3, 0xff6a2a, 1.2, { spin: 2, grow: 0.15 });
    this.decal(runeTex(), x, z, 1.8, 0xffc040, 1.0, { spin: -3, grow: 0.15, opacity: 0.7 });
    this.swirl(x, z, { r: 1.3, h: 2.2, dur: 0.9, rate: 90, colors: [0xff5a2a, 0xffc040, 0xffe8a0], size: 0.2, spin: 8 });
    // Кольцо искр, бегущее наружу
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      this.fx.glow({ x: x + Math.cos(a) * 1.2, y: 0.3, z: z + Math.sin(a) * 1.2, vx: Math.cos(a) * 3.5, vy: 2.5 + Math.random() * 2, vz: Math.sin(a) * 3.5, life: 0.7, size: 0.2, color: i % 2 ? 0xff5a2a : 0xffc040, drag: 1.5 });
    }
    this.dust(x, z, 12);
    this.shake = Math.max(this.shake, 0.35);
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
    this.shake = Math.max(this.shake, 0.8);
  }

  /** Двойной удар охотника: два косых серпа крест-накрест (скверна и тень) и зелёные искры. */
  twin(x: number, z: number, rot: number) {
    this.light(x + Math.sin(rot), 1.2, z + Math.cos(rot), 0x7affb0, 9, 4, 0.16);
    const t = 0.45 + Math.random() * 0.15;
    for (const [c, dir, tilt, delay] of [
      [0x1ed860, 1, t, 0],
      [0x8a3ae0, -1, -t, 0.05],
    ] as const) {
      const go = () => {
        this.arc(x, 0.95, z, rot, { r: 2.4, w: 0.55, theta: 2.2, color: c, op: 0.7, dir, tilt, sweep: 1.6, dur: 0.26, additive: false });
        this.arc(x, 0.95, z, rot, { r: 2.35, w: 0.15, theta: 2.0, color: 0xeafff0, op: 0.95, dir, tilt, sweep: 1.6, dur: 0.2 });
      };
      if (delay) this.later(delay, go);
      else go();
    }
    this.star(x + Math.sin(rot) * 1.6, 1.0, z + Math.cos(rot) * 1.6, 0x9affc0, 1.6, 0.18);
    for (let i = 0; i < 10; i++) {
      const a = rot + (Math.random() - 0.5) * 1.4;
      const d = 1.4 + Math.random() * 0.9;
      this.fx.glow({ x: x + Math.sin(a) * d, y: 0.8 + Math.random() * 0.4, z: z + Math.cos(a) * d, vx: Math.sin(a) * 2.5, vy: 1.2, vz: Math.cos(a) * 2.5, life: 0.35, size: 0.14, color: Math.random() < 0.5 ? 0x5dff8a : Math.random() < 0.5 ? 0xd0ffe0 : 0xb070ff, drag: 3, gravity: 2 });
    }
  }

  /** Вызвать действие с задержкой (через пустой объект-таймер). */
  private later(delay: number, fn: () => void) {
    let done = false;
    this.add(new THREE.Object3D(), delay, (k) => {
      if (k >= 1 && !done) {
        done = true;
        fn();
      }
    });
  }

  /** Теневой рывок: клочья тени вдоль пути, зелёно-фиолетовые полосы и вспышка в конце. */
  shadowDash(x: number, z: number, rot: number) {
    const speed = 30;
    const dur = 0.22;
    this.light(x, 1.2, z, 0x5dff8a, 22, 7, 0.5);
    this.ring(x, z, 1.4, 0x5dff8a, 0.3);
    this.wall(x, z, 1.4, 1.6, 0x5dff8a, 0.3, { op: 0.6 });
    this.speedLines(x, z, rot, [0x5dff8a, 0x9a5aff], 5, speed, 0.38);
    this.dashTrail(x, z, rot, speed, dur, (px, pz) => {
      if (Math.random() < 0.4) this.fx.puff({ x: px + (Math.random() - 0.5) * 0.7, y: 0.4 + Math.random() * 1.2, z: pz + (Math.random() - 0.5) * 0.7, vx: (Math.random() - 0.5) * 1.5, vy: 0.4, vz: (Math.random() - 0.5) * 1.5, life: 0.8, size: 0.8, grow: 1.4, color: Math.random() < 0.5 ? 0x3a2a58 : 0x4a3a6a, alpha: 0.3, drag: 2 });
      else this.fx.glow({ x: px + (Math.random() - 0.5) * 0.8, y: 0.3 + Math.random() * 1.4, z: pz + (Math.random() - 0.5) * 0.8, vy: 0.6, life: 0.45, size: 0.14, color: Math.random() < 0.6 ? 0x5dff8a : 0xb070ff, drag: 2 });
    });
    const ex = x + Math.sin(rot) * speed * dur;
    const ez = z + Math.cos(rot) * speed * dur;
    this.later(dur, () => {
      this.star(ex, 1.0, ez, 0x9affc0, 2.2, 0.22);
      this.ring(ex, ez, 1.6, 0xb070ff, 0.35);
      this.fx.burst(ex, 0.9, ez, { n: 16, speed: 3, up: 1.5, life: 0.45, size: 0.16, colors: [0x5dff8a, 0xb070ff, 0xffffff], drag: 2.5 });
    });
  }

  /** Превращение в демона: столп пламени скверны, вихрь огня, руны и трещины. */
  demon(x: number, z: number, r: number) {
    this.light(x, 1.6, z, 0x5dff8a, 40, 10, 1.0);
    this.flashScreen(0.12);
    this.pillar(x, z, 1.1, 8, 0x5dff8a, 0.9, 0xd8ffe0);
    this.wall(x, z, r * 1.6, 2.2, 0x5dff8a, 0.6, { op: 0.8 });
    this.wall(x, z, r, 1.2, 0xb070ff, 0.45, { op: 0.7 });
    this.ring(x, z, r, 0x5dff8a, 0.6, 0.1);
    this.ring(x, z, r * 0.6, 0xb070ff, 0.45, 0.1);
    this.decal(runeTex(), x, z, 2.4, 0x5dff8a, 1.2, { spin: -3, grow: 0.15 });
    this.cracks(x, z, 2.6, 0x5dff8a, 1.6);
    this.star(x, 1.6, z, 0xb0ffd0, 3.6, 0.35);
    this.swirl(x, z, { r: 1.2, h: 2.5, dur: 1.0, rate: 120, colors: [0x5dff8a, 0x5dff8a, 0xb070ff, 0xd8ffe0], size: 0.28, spin: -9 });
    this.swirl(x, z, { r: 1.4, h: 1.2, dur: 0.8, rate: 20, colors: [0x3a2a58, 0x4a3a6a], size: 0.8, spin: -5, smoke: true });
    this.shake = Math.max(this.shake, 0.4);
  }

  /** Удар голема о землю. */
  golemSlam(x: number, z: number, r: number) {
    this.light(x, 1, z, 0x9ad8ff, 20, r * 3, 0.4);
    this.wall(x, z, r * 1.2, 1.2, 0x9fe8ff, 0.4, { op: 0.6 });
    this.ring(x, z, r * 1.1, 0x9fe8ff, 0.45);
    this.cracks(x, z, r * 0.8, 0x6ff0ff, 1.0);
    this.decal(scorchTex(), x, z, r * 0.6, 0xa89880, 1.6, { additive: false, grow: 0.05, opacity: 0.45 });
    this.fx.burst(x, 0.2, z, { n: 18, speed: r * 2, up: 4, life: 0.7, size: 0.28, colors: [0x7a7268, 0x9a9288, 0x6ff0ff], gravity: 12 }, false);
    this.dust(x, z, 6);
    this.shake = Math.max(this.shake, 0.22);
  }

  /** Появление помощника: столп духов, двойной круг рун, затягивающийся вихрь. */
  summon(x: number, z: number, big = false) {
    this.light(x, 1, z, 0x6ff0ff, big ? 30 : 16, big ? 9 : 6, 0.7);
    const r = big ? 1.8 : 1.15;
    this.pillar(x, z, big ? 1.0 : 0.6, big ? 6.5 : 4, 0x6ff0ff, 0.75, 0xe8ffff);
    this.decal(runeTex(), x, z, r, 0x6ff0ff, 1.0, { spin: 3, grow: 0.2 });
    this.decal(runeTex(), x, z, r * 0.6, 0xb0ffff, 0.9, { spin: -4, grow: 0.25, opacity: 0.7 });
    this.ring(x, z, r * 1.3, 0x6ff0ff, 0.6, 0.08, 0.2);
    this.star(x, 0.9, z, 0xc8ffff, big ? 3 : 2, 0.3);
    this.swirl(x, z, { r: r * 1.3, h: 1.6, dur: 0.6, rate: big ? 90 : 55, colors: [0x6ff0ff, 0xffffff, 0x2ab8c8], size: 0.18, spin: 6, inward: true });
    this.fx.burst(x, 0.3, z, { n: big ? 26 : 14, speed: 1.5, up: 4, life: 0.8, size: 0.2, colors: [0x6ff0ff, 0xffffff, 0x2ab8c8], drag: 1.5, radius: r * 0.5 });
    if (big) {
      // Голем собирается из камней, вылетающих из земли
      this.fx.burst(x, 0.2, z, { n: 16, speed: 2.5, up: 6, life: 0.9, size: 0.24, colors: [0x9a9288, 0xb0a8a0, 0x8a8278], gravity: 12 }, false);
      this.cracks(x, z, 1.8, 0x6ff0ff, 1.4);
      this.dust(x, z, 10);
      this.shake = Math.max(this.shake, 0.2);
    }
  }

  /** Удар когтями: три рваных серпа-когтя наискось и оранжевые искры. */
  rend(x: number, z: number, rot: number) {
    this.light(x + Math.sin(rot), 1.2, z + Math.cos(rot), 0xffb070, 9, 4, 0.16);
    const dir = (this.swing = -this.swing);
    const tilt = dir * (0.75 + Math.random() * 0.15);
    for (let i = -1; i <= 1; i++) {
      const r = 2.15 + i * 0.28;
      this.arc(x, 1.0 + i * 0.12, z, rot, { r, w: 0.2, theta: 1.8, color: 0xe85a10, op: 0.85, dir, tilt, sweep: 1.3, dur: 0.26, additive: false });
      this.arc(x, 1.0 + i * 0.12, z, rot, { r: r - 0.02, w: 0.07, theta: 1.7, color: 0xfff0d8, op: 1, dir, tilt, sweep: 1.3, dur: 0.22 });
    }
    for (let i = 0; i < 9; i++) {
      const a = rot + (Math.random() - 0.5) * 1.4;
      this.fx.glow({ x: x + Math.sin(a) * 1.8, y: 0.7 + Math.random() * 0.6, z: z + Math.cos(a) * 1.8, vx: Math.sin(a) * 2.5, vy: 1, vz: Math.cos(a) * 2.5, life: 0.3, size: 0.14, color: Math.random() < 0.6 ? 0xffc080 : 0xff6a3a, drag: 3, gravity: 4 });
    }
  }

  /** Оборотень оттолкнулся для прыжка: пыль, кольцо и короткая волна. */
  pounce(x: number, z: number) {
    this.ring(x, z, 1.6, 0xffc080, 0.3);
    this.wall(x, z, 1.5, 1.0, 0xffb060, 0.3, { op: 0.5 });
    this.fx.burst(x, 0.2, z, { n: 8, speed: 2.5, up: 3, life: 0.6, size: 0.18, colors: [0x9a8a7a, 0xb0a090], gravity: 10 }, false);
    this.dust(x, z, 12);
  }

  /** Приземление после прыжка: ударная волна, каменные клыки, раскалённые трещины. */
  pounceLand(x: number, z: number, r: number) {
    this.light(x, 1, z, 0xffb060, 34, r * 3, 0.5);
    this.star(x, 0.8, z, 0xffd8a0, 2.6, 0.22);
    this.rockSpikes(x, z, r * 0.8, 8);
    this.wall(x, z, r * 1.3, 1.6, 0xff8a30, 0.45, { op: 0.55 });
    this.ring(x, z, r * 1.1, 0xffb060, 0.45);
    this.cracks(x, z, r * 0.9, 0xff7a30, 1.2);
    this.decal(scorchTex(), x, z, r * 0.6, 0xb8a080, 1.6, { additive: false, grow: 0.05, opacity: 0.5 });
    this.fx.burst(x, 0.2, z, { n: 16, speed: r * 2, up: 4, life: 0.7, size: 0.22, colors: [0x9a8a7a, 0xb0a090], gravity: 12 }, false);
    this.dust(x, z, 14);
    this.shake = Math.max(this.shake, 0.4);
  }

  /** Вой: звуковые волны — три стенки одна за другой и золотой ореол над головой. */
  howl(x: number, z: number, r: number) {
    this.light(x, 1.8, z, 0xffd060, 34, r * 1.7, 0.9);
    this.flashScreen(0.08);
    for (let i = 0; i < 3; i++) {
      this.wall(x, z, r * (1 - i * 0.12), 2.0 - i * 0.4, 0xffa020, 0.55, { op: 0.42 - i * 0.08, delay: i * 0.14, from: 0.1 });
    }
    this.ring(x, z, r, 0xffb030, 0.7, 0.1);
    // Кольца звука в воздухе
    for (let i = 0; i < 3; i++) {
      const mat = texMat(ringTex(), 0xffb040, 0.5, false);
      mat.polygonOffset = false;
      const m = new THREE.Mesh(flatGeo, mat);
      m.position.set(x, 1.8, z);
      this.add(m, 0.7, (k) => {
        const kk = Math.max(0, k - i * 0.18) / (1 - i * 0.18);
        m.scale.setScalar(Math.max(0.01, r * (0.12 + easeOut(kk) * 0.8)));
        m.position.y = 1.8 + kk * 0.6;
        mat.opacity = 0.45 * (1 - kk) * (k > i * 0.18 ? 1 : 0);
      });
    }
    this.star(x, 2.1, z, 0xfff0b0, 3.2, 0.4);
    this.fx.burst(x, 1.8, z, { n: 18, speed: 3, up: 1, life: 0.6, size: 0.16, colors: [0xffe090, 0xffffff], drag: 2 });
    this.dust(x, z, 10);
    this.shake = Math.max(this.shake, 0.32);
  }

  /** Превращение в зверя: огненно-рыжий столп, вихрь шерсти и искр, трещины. */
  beast(x: number, z: number) {
    this.light(x, 1.8, z, 0xff8a3a, 45, 11, 1.1);
    this.flashScreen(0.16);
    this.pillar(x, z, 1.25, 7.5, 0xff6a2a, 0.9, 0xffe0a0);
    this.wall(x, z, 3.2, 2.0, 0xff8a3a, 0.6, { op: 0.8 });
    this.ring(x, z, 2.8, 0xffa040, 0.55, 0.1);
    this.decal(runeTex(), x, z, 2.0, 0xffa040, 1.0, { spin: -3, grow: 0.15 });
    this.cracks(x, z, 2.6, 0xff5a1a, 1.6);
    this.star(x, 1.6, z, 0xffd090, 3.6, 0.35);
    this.swirl(x, z, { r: 1.3, h: 2.2, dur: 0.9, rate: 100, colors: [0xffa040, 0xff5a2a, 0xffe0a0], size: 0.24, spin: 8 });
    this.swirl(x, z, { r: 1.5, h: 1.4, dur: 0.7, rate: 40, colors: [0x8a5a36, 0x6a4a2a, 0xd8b088], size: 0.2, spin: 10 });
    this.dust(x, z, 14);
    this.shake = Math.max(this.shake, 0.45);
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
      for (const off of [-0.22, 0, 0.22]) {
        const mat = texMat(trailTex(), off ? 0xff9a30 : 0xffe080, 0.9);
        mat.polygonOffset = false;
        const m = new THREE.Mesh(trailGeo, mat);
        m.position.set(mx, y, mz);
        m.rotation.y = rot + off + Math.PI;
        m.renderOrder = 4;
        this.add(m, 0.14, (k) => {
          m.scale.set(0.35 * (1 - k * 0.5), 1, 2.2 * (0.5 + easeOut(k) * 0.7));
          mat.opacity = 0.9 * (1 - k);
        });
      }
      for (let i = 0; i < 10; i++) {
        const a = rot + (Math.random() - 0.5) * 0.6;
        const sp = 7 + Math.random() * 6;
        this.fx.glow({ x: mx, y, z: mz, vx: Math.sin(a) * sp, vy: Math.random() * 1.5, vz: Math.cos(a) * sp, life: 0.25, size: 0.1, color: Math.random() < 0.5 ? 0xffe080 : 0xff9a30, drag: 4, gravity: 6 });
      }
    }
    this.fx.burst(mx, y, mz, { n: big ? 6 : 4, speed: 2.5, up: 0.5, life: 0.25, size: 0.16, colors: [0xffe080, 0xff9a30], drag: 3 });
    for (let i = 0; i < (big ? 4 : 1); i++) this.fx.puff({ x: mx + Math.sin(rot) * i * 0.3, y, z: mz + Math.cos(rot) * i * 0.3, vx: Math.sin(rot) * (1.2 + i * 0.4), vy: 0.6, vz: Math.cos(rot) * (1.2 + i * 0.4), life: 1.0, size: 0.4, grow: 1.2, color: 0xd8d0c8, alpha: 0.42, drag: 1.5 });
  }

  /** Землетрясение: каменная волна, клыки из земли, раскалённые трещины и пыль по кругу. */
  quake(x: number, z: number, r: number) {
    this.light(x, 1, z, 0xffa040, 60, r * 2.6, 0.9);
    this.flashScreen(0.16);
    this.star(x, 0.6, z, 0xffd090, 3, 0.25);
    this.rockSpikes(x, z, r, 16);
    this.wall(x, z, r * 1.15, 2.0, 0xd8a050, 0.65, { op: 0.8 });
    this.ring(x, z, r * 1.1, 0xd8a050, 0.6);
    this.cracks(x, z, r * 0.95, 0xff8a30, 2.2);
    this.decal(scorchTex(), x, z, r * 0.75, 0x9a8a70, 2.5, { additive: false, grow: 0.04, opacity: 0.6 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const d = r * (0.5 + Math.random() * 0.5);
      this.fx.burst(x + Math.cos(a) * d, 0.2, z + Math.sin(a) * d, { n: 2, speed: 1.5, up: 5, life: 0.8, size: 0.22, colors: [0x9a8a7a, 0xb0a090], gravity: 14 }, false);
      this.fx.puff({ x: x + Math.cos(a) * r * 0.9, y: 0.3, z: z + Math.sin(a) * r * 0.9, vx: Math.cos(a) * 2, vy: 0.8, vz: Math.sin(a) * 2, life: 1.2, size: 1.0, grow: 1.4, color: 0xd8c8a8, alpha: 0.28, drag: 2 });
    }
    this.fx.burst(x, 0.4, z, { n: 12, speed: r, up: 1, life: 1.2, size: 0.9, grow: 1, colors: [0xc8b090], alpha: 0.4 }, false);
    this.fx.burst(x, 0.3, z, { n: 20, speed: r * 1.5, up: 3, life: 0.7, size: 0.14, colors: [0xffd090, 0xff8a30], gravity: 6 });
    this.shake = Math.max(this.shake, 0.75);
  }

  /** Турель собрана: золотой круг, столбик света, искры и болтики. */
  turretUp(x: number, z: number) {
    this.light(x, 1, z, 0xffc040, 14, 5, 0.4);
    this.pillar(x, z, 0.5, 3, 0xffc040, 0.5, 0xfff0c0);
    this.decal(runeTex(), x, z, 1.3, 0xffc040, 0.7, { spin: 4, grow: 0.2, opacity: 0.8 });
    this.ring(x, z, 1.6, 0xffc040, 0.4);
    this.star(x, 1.0, z, 0xfff0c0, 2, 0.22);
    this.fx.burst(x, 0.8, z, { n: 18, speed: 3, up: 3, life: 0.6, size: 0.14, colors: [0xffd060, 0xffffff, 0xc8a24a], gravity: 8 });
    this.fx.burst(x, 0.6, z, { n: 8, speed: 2.5, up: 4, life: 0.8, size: 0.12, colors: [0x8a8a92, 0x5a5a62], gravity: 12 }, false);
    this.dust(x, z, 6);
  }

  /** Волна духов от тотема: бирюзовая стенка расходится до края круга (часто — дёшево). */
  totemPulse(x: number, z: number, r: number) {
    this.light(x, 1.2, z, 0x6ff0ff, 10, r * 1.6, 0.35);
    this.wall(x, z, r, 0.8, 0x10b8c8, 0.45, { op: 0.35, from: 0.1 });
    this.ring(x, z, r, 0x10b8c8, 0.45, 0.1, 0.1, 0.6);
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = r * (0.3 + Math.random() * 0.7);
      this.fx.glow({ x: x + Math.cos(a) * d, y: 0.15, z: z + Math.sin(a) * d, vy: 1.6, life: 0.5, size: 0.15, color: Math.random() < 0.6 ? 0x6ff0ff : 0xe8ffff });
    }
  }

  /** Исчезновение помощника. */
  unsummon(x: number, z: number) {
    this.flash(x, 0.7, z, 0x6ff0ff, 1.3, 0.3);
    this.star(x, 0.8, z, 0xc8ffff, 1.6, 0.25);
    this.fx.burst(x, 0.6, z, { n: 16, speed: 1.2, up: 3.5, life: 0.8, size: 0.2, colors: [0x6ff0ff, 0xd0ffff], drag: 1.5 });
  }

  /** Перекат лучника: зелёный вихрь ветра у земли, листья и пыль вдоль пути. */
  roll(x: number, z: number, rot: number) {
    const speed = 22;
    const dur = 0.22;
    this.arc(x + Math.sin(rot) * 1.2, 0.45, z + Math.cos(rot) * 1.2, rot + Math.PI / 2, { r: 1.3, w: 0.35, theta: 3.6, color: 0x9aff9a, op: 0.6, sweep: 2.5, dur: 0.3 });
    this.speedLines(x, z, rot, [0xd8ffd0, 0x9aff9a], 4, speed, 0.32);
    this.dashTrail(x, z, rot, speed, dur, (px, pz) => {
      if (Math.random() < 0.3) this.fx.puff({ x: px + (Math.random() - 0.5) * 0.6, y: 0.2, z: pz + (Math.random() - 0.5) * 0.6, vy: 0.6, life: 0.6, size: 0.4, grow: 0.8, color: 0xd8c8a8, alpha: 0.4, drag: 2 });
      else this.fx.glow({ x: px + (Math.random() - 0.5) * 0.8, y: 0.3 + Math.random() * 0.8, z: pz + (Math.random() - 0.5) * 0.8, vx: (Math.random() - 0.5) * 2, vy: 1.2, vz: (Math.random() - 0.5) * 2, life: 0.5, size: 0.12, color: Math.random() < 0.5 ? 0x9aff7a : 0xe8ffd0, drag: 2, gravity: 2 });
    });
    this.dust(x, z, 8);
  }

  /**
   * Постоянные следы состояний героя (зовётся каждый кадр): рывки оставляют шлейф своего цвета,
   * демон и зверь горят, клич и ярость тлеют искрами у ног.
   */
  aura(cls: HeroClass, st: string, x: number, z: number, dt: number) {
    const r = Math.random;
    if (st.includes('d')) {
      if (r() < dt * 40) this.dust(x, z, 2);
      const col = cls === 'hunter' ? (r() < 0.6 ? 0x5dff8a : 0xb070ff) : cls === 'archer' ? 0x9aff7a : cls === 'werewolf' ? 0xffa050 : 0xffe8b0;
      if (r() < dt * 50) this.fx.glow({ x: x + (r() - 0.5) * 0.8, y: 0.3 + r() * 1.4, z: z + (r() - 0.5) * 0.8, vy: 0.5, life: 0.4, size: 0.14, color: col, drag: 2 });
    }
    if (st.includes('m') && r() < dt * 22) {
      this.fx.glow({ x: x + (r() - 0.5) * 0.9, y: 0.2 + r() * 1.6, z: z + (r() - 0.5) * 0.9, vy: 2.2, life: 0.5, size: 0.22, grow: -0.35, color: r() < 0.7 ? 0x5dff8a : 0xb070ff });
    }
    if (st.includes('v') && r() < dt * 16) {
      this.fx.glow({ x: x + (r() - 0.5) * 1.4, y: 0.2 + r() * 2, z: z + (r() - 0.5) * 1.4, vy: 1.8, life: 0.55, size: 0.18, grow: -0.25, color: r() < 0.6 ? 0xff8a3a : 0xffd090 });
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
      if (k >= 1) geo.dispose();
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
    this.shake = Math.max(this.shake, 0.3);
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
    this.shake = Math.max(this.shake, 0.35);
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
    this.shake = Math.max(this.shake, 0.7);
  }

  /** Подсветка при применении умения: магический круг под ногами, блик у руки, залп и т. п. */
  cast(cls: HeroClass, s: number, x: number, z: number, rot = 0) {
    const fx = x + Math.sin(rot) * 0.8;
    const fz = z + Math.cos(rot) * 0.8;
    const motes = (col: number, n: number, rr = 1.2) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        this.fx.glow({ x: x + Math.cos(a) * rr, y: 0.1, z: z + Math.sin(a) * rr, vx: -Math.cos(a) * 0.6, vy: 2 + Math.random() * 2, vz: -Math.sin(a) * 0.6, life: 0.6, size: 0.15, color: Math.random() < 0.3 ? 0xffffff : col });
      }
    };
    if (cls === 'mage') {
      if (s === 0) {
        this.star(fx, 1.2, fz, 0xc8a0ff, 1.3, 0.14);
        return;
      }
      const col = s === 1 ? 0xff7a2a : s === 2 ? 0x7ae0ff : 0xb07aff;
      this.decal(runeTex(), x, z, s === 3 ? 2.2 : 1.6, col, s === 3 ? 1.2 : 0.7, { spin: 3, grow: 0.2 });
      this.decal(runeTex(), x, z, s === 3 ? 1.3 : 0.9, 0xffffff, s === 3 ? 1.0 : 0.6, { spin: -4, grow: 0.25, opacity: 0.5 });
      this.light(x, 1.2, z, col, 12, 5, 0.4);
      this.star(fx, 1.3, fz, col, 2, 0.2);
      motes(col, 16);
      if (s === 3) this.pillar(x, z, 0.35, 7, 0xb07aff, 0.5, 0xffffff);
    } else if (cls === 'summoner') {
      if (s === 0) {
        this.star(fx, 1.2, fz, 0x9ff8ff, 1.2, 0.14);
        return;
      }
      this.decal(runeTex(), x, z, 1.7, 0x6ff0ff, 0.8, { spin: 3, grow: 0.2 });
      this.light(x, 1.2, z, 0x6ff0ff, 10, 5, 0.4);
      motes(0x6ff0ff, 14, 1.1);
    } else if (cls === 'hunter' && s === 2) {
      this.flash(x, 1.1, z, 0x5dff8a, 1.4, 0.2);
      this.star(fx, 1.1, fz, 0x9affc0, 1.8, 0.18);
    } else if (cls === 'archer') {
      if (s === 0) {
        // Тетива: блик у лука и короткий воздушный хлопок
        this.star(fx, 1.25, fz, 0xf0ffe8, 1.1, 0.12);
        for (let i = 0; i < 3; i++) this.fx.glow({ x: fx, y: 1.2, z: fz, vx: Math.sin(rot) * 6 + (Math.random() - 0.5) * 2, vy: Math.random(), vz: Math.cos(rot) * 6 + (Math.random() - 0.5) * 2, life: 0.18, size: 0.1, color: 0xffffff, drag: 5 });
      } else if (s === 1) {
        // Залп: веер из пяти воздушных полос
        this.star(fx, 1.25, fz, 0xfff0a0, 2, 0.2);
        this.light(fx, 1.3, fz, 0xfff0a0, 10, 5, 0.2);
        for (let i = -2; i <= 2; i++) {
          const a = rot + i * 0.2;
          const mat = texMat(trailTex(), i === 0 ? 0xffffff : 0xfff0a0, 0.7);
          mat.polygonOffset = false;
          const m = new THREE.Mesh(trailGeo, mat);
          m.rotation.y = a;
          m.renderOrder = 4;
          this.add(m, 0.3, (k) => {
            const d = 1 + easeOut(k) * 5;
            m.position.set(x + Math.sin(a) * d, 1.2, z + Math.cos(a) * d);
            m.scale.set(0.12, 1, 2.2);
            mat.opacity = 0.7 * (1 - k);
          });
        }
      } else if (s === 3) {
        // Дождь стрел: залп в небо — тонкий луч вверх и руны под ногами
        this.decal(runeTex(), x, z, 1.5, 0x7aff9a, 0.7, { spin: -3, grow: 0.2 });
        this.pillar(x + Math.sin(rot) * 0.4, z + Math.cos(rot) * 0.4, 0.22, 9, 0xbfe4ff, 0.45, 0xffffff);
        this.star(fx, 1.6, fz, 0xd8f0ff, 2, 0.2);
        motes(0x7aff9a, 10, 1);
      }
    } else if (cls === 'dwarf' && s === 1) {
      this.star(fx, 1.4, fz, 0xffd080, 1.4, 0.15);
    } else if (cls === 'werewolf' && s === 1) {
      this.star(x, 1.0, z, 0xffd0a0, 1.6, 0.15);
    }
  }

  spawn(x: number, z: number, boss = false) {
    const r = boss ? 3.2 : 1.5;
    this.decal(runeTex(), x, z, r, 0xb06aff, boss ? 1.6 : 1.0, { spin: 2.5, grow: 0.2 });
    this.ring(x, z, r, 0xb06aff, 0.8, 0.08, 1);
    this.flash(x, 1, z, 0x9a4aff, boss ? 3.5 : 1.6, 0.5);
    this.fx.burst(x, 0.2, z, { n: boss ? 60 : 20, speed: boss ? 4 : 2, up: boss ? 6 : 3.5, life: 1.0, size: boss ? 0.45 : 0.25, colors: [0xb06aff, 0xff7aff, 0x6a2ad0], drag: 2, radius: r * 0.5 });
    if (boss) this.shake = Math.max(this.shake, 0.6);
  }

  hit(x: number, z: number, kind: string) {
    const colors: Record<string, number[]> = {
      arrow: [0xffffff, 0xfff0a0],
      bolt: [0xc8a0ff, 0x8a5cff, 0xffffff],
      glaive: [0x5dff8a, 0xffffff],
      spirit: [0x6ff0ff, 0xffffff, 0x2ab8c8],
      pellet: [0xffd070, 0xffffff, 0x9a9aa2],
      hammer: [0xffd060, 0x9a8a7a, 0xffffff],
      earrow: [0xff6a5a, 0xffffff],
      slime: [0x8aff6a],
    };
    const c = colors[kind] ?? [0xffffff, 0xffd080];
    this.flash(x, 0.95, z, c[0], kind === 'bolt' || kind === 'spirit' ? 1.2 : kind === 'hammer' ? 2.2 : 0.8, 0.15);
    // Снаряды героев: звёздный блик и маленькое кольцо своего цвета
    const hero: Record<string, [number, number]> = { arrow: [0xfff6d0, 1.2], bolt: [0xc8a0ff, 1.8], glaive: [0x7affb0, 1.6], spirit: [0x8ff8ff, 1.7], pellet: [0xffd890, 0.9] };
    const hc = hero[kind];
    if (hc) {
      this.star(x, 0.95, z, hc[0], hc[1], 0.16);
      if (kind !== 'arrow' && kind !== 'pellet') this.ring(x, z, 1.1, c[1], 0.3, 0.9, 0.2);
    }
    if (kind === 'hammer') {
      this.ring(x, z, 2, 0xffd080, 0.35);
      this.fx.burst(x, 0.4, z, { n: 14, speed: 4, up: 4, life: 0.7, size: 0.3, colors: [0x7a6a5a, 0x9a8a7a], gravity: 12 }, false);
      this.shake = Math.max(this.shake, 0.45);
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
    if (crit) this.shake = Math.max(this.shake, 0.16);
  }

  private cutDir = 1;
  /** Росчерк лезвия на теле цели: яркая полоса, вспыхивает и сужается. Повёрнута к камере поперёк удара. */
  private cut(x: number, y: number, z: number, yaw: number, len: number, tilt: number, color: number) {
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
      hero: [0xff6a5a, 0xffffff],
    };
    this.fx.burst(x, 1.0, z, { n: 5, speed: 2.5, up: 2, life: 0.35, size: 0.16, colors: c[kind], gravity: 6 }, kind !== 'slime' && kind !== 'skeleton');
  }

  death(x: number, z: number, kind: MobKind) {
    const big = kind === 'dragon' ? 5 : kind === 'troll' ? 3 : kind === 'orc' ? 1.6 : 1;
    if (kind === 'ember' || kind === 'drake' || kind === 'spitter' || kind === 'dragon') {
      // Огненные создания рассыпаются искрами и пеплом
      this.fx.burst(x, 1.0, z, { n: Math.round(16 * big), speed: 3.5 * Math.sqrt(big), up: 3, life: 0.9, size: 0.22, colors: [0xffd060, 0xff7a20, 0xff3a10], drag: 1.5 });
      this.fx.burst(x, 0.8, z, { n: Math.round(8 * big), speed: 1.5 * big, up: 1.5, life: 1.4, size: 0.7 * big, grow: 0.9, colors: [0x3a2a26, 0x5a4a44], drag: 2.5, alpha: 0.5 }, false);
      this.flash(x, 1, z, 0xff8a30, 1.6 * big, 0.35);
      if (kind === 'dragon') {
        this.ring(x, z, 14, 0xffb040, 1.4);
        this.explosion(x, z, 6);
        this.shake = Math.max(this.shake, 1.2);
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
      this.shake = Math.max(this.shake, 0.6);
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
      this.shake = Math.max(this.shake, Math.min(0.7, power * 0.18));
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
  private tumble = false;
  private height = 1.0;
  constructor(kind: ProjKind) {
    this.kind = kind;
    const o = this.obj;
    const trail = (color: number, w: number, len: number, op: number) => {
      const m = new THREE.Mesh(trailGeo, texMat(trailTex(), color, op));
      m.scale.set(w, 1, len);
      o.add(m);
      // Второй шлейф поперёк — след виден и сбоку, и сверху
      const m2 = new THREE.Mesh(trailGeo, texMat(trailTex(), color, op * 0.6));
      m2.scale.set(w * 0.7, 1, len * 0.85);
      m2.rotation.z = Math.PI / 2;
      o.add(m2);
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
    if (kind === 'arrow' || kind === 'earrow') {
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
      trail(kind === 'arrow' ? 0xffffff : 0xff5a4a, 0.22, 2.6, 0.6);
      if (kind === 'arrow') {
        // Светящийся наконечник
        const tip = glowSprite(0xfff6d0, 0.55, 0.7);
        tip.position.z = 0.5;
        this.glows.push({ s: tip, base: 0.55 });
        o.add(tip);
      }
    } else if (kind === 'bolt') {
      o.add(new THREE.Mesh(G.sphere(0.14, 12, 8), new THREE.MeshBasicMaterial({ color: 0xf4e8ff })));
      const tint = glowSprite(0x7a3aff, 1.5, 0.45, false);
      o.add(tint);
      glow(0x9a6aff, 1.2);
      glow(0x6ab8ff, 0.7);
      core(0xe8d8ff, 0.9);
      orbit(0xc8a0ff, 3, 0.32, 0.28);
      trail(0x8a4aff, 0.5, 2.8, 0.85);
    } else if (kind === 'fireball') {
      o.add(new THREE.Mesh(G.sphere(0.22, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff6c0 })));
      glow(0xff5a1a, 2.2);
      glow(0xffb030, 1.3);
      core(0xfff0c0, 1.2);
      trail(0xff7020, 0.9, 3.6, 0.9);
    } else if (kind === 'flame') {
      // Плевок огнеплюя: сгусток пламени с дымным хвостом
      o.add(new THREE.Mesh(G.sphere(0.2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe0a0 })));
      glow(0xff4a10, 1.6);
      glow(0xffa030, 1.0);
      trail(0xff5a10, 0.6, 2.6, 0.85);
    } else if (kind === 'glaive') {
      // Вращающаяся глефа: два серпа, диск света и сияние скверны
      const spin = new THREE.Group();
      for (const a of [0, Math.PI]) {
        const blade = new THREE.Mesh(G.torus(0.42, 0.06, Math.PI * 0.75, 4, 14), toon(0xd8e8e0, { emissive: 0x2a8a4a, emissiveIntensity: 0.5 }));
        blade.rotation.set(Math.PI / 2, 0, a);
        blade.scale.set(1, 1, 0.4);
        addOutline(blade, 0.015);
        spin.add(blade);
      }
      spin.add(new THREE.Mesh(G.cyl(0.1, 0.1, 0.06, 10), toon(0x2c2733)));
      const ring = new THREE.Mesh(flatGeo, texMat(ringTex(), 0x18c858, 0.8, false));
      ring.scale.setScalar(0.62);
      spin.add(ring);
      this.spin = spin;
      o.add(spin);
      glow(0x5dff8a, 1.5, 0.6);
      trail(0x5dff8a, 0.6, 2.0, 0.55);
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
      trail(0xffd8a0, 1.6, 3.2, 0.45);
      this.height = 1.6;
    } else if (kind === 'pellet') {
      // Дробина: раскалённый свинцовый шарик с дымным следом
      o.add(new THREE.Mesh(G.sphere(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0c0 })));
      glow(0xffa040, 0.65, 0.75);
      trail(0xffd8a0, 0.16, 1.6, 0.65);
    } else if (kind === 'spirit') {
      o.add(new THREE.Mesh(G.sphere(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: 0xe8ffff })));
      o.add(glowSprite(0x10a8b8, 1.5, 0.45, false));
      glow(0x2ab8c8, 1.2);
      glow(0x6ff0ff, 0.85);
      core(0xd8ffff, 0.8);
      orbit(0x9ff8ff, 2, 0.38, 0.3);
      trail(0x2ad8e8, 0.45, 2.6, 0.8);
    } else {
      o.add(new THREE.Mesh(G.dodeca(0.4), toon(0x8a7a6a)));
    }
    o.position.y = 1.0;
  }
  update(dt: number, now: number, fx: Particles) {
    this.t += dt;
    const t = Math.min(0.15, (now - this.t0) / 1000);
    this.obj.position.set(this.x + this.vx * t, this.height, this.z + this.vz * t);
    this.obj.rotation.y = Math.atan2(this.vx, this.vz);
    this.glows.forEach((g, i) => g.s.scale.setScalar(g.base * (1 + Math.sin(this.t * (20 + i * 7)) * 0.12)));
    if (this.orbit) this.orbit.rotation.z += dt * 14;
    if (this.core) (this.core.material as THREE.SpriteMaterial).rotation += dt * 4;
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
        fx.glow({ x: p.x + Math.cos(a) * 0.25, y: p.y + Math.sin(a) * 0.25, z: p.z, vx: r() - 0.5, vy: r() * 0.8, vz: r() - 0.5, life: 0.5, size: 0.2, grow: -0.2, color: r() < 0.5 ? 0x6ff0ff : 0xffffff });
      } else if (this.kind === 'hammer') {
        fx.glow({ x: p.x + (r() - 0.5), y: p.y + (r() - 0.5), z: p.z + (r() - 0.5), vy: 0.5, life: 0.35, size: 0.25, color: r() < 0.5 ? 0xffb040 : 0xffffff });
        if (r() < 0.35) fx.puff({ x: p.x, y: 0.3, z: p.z, vy: 0.4, life: 0.6, size: 0.6, grow: 0.8, color: 0xd8c8a8, alpha: 0.35 });
      } else if (this.kind === 'glaive') {
        const a = this.t * 24;
        fx.glow({ x: p.x + Math.cos(a) * 0.45, y: p.y, z: p.z + Math.sin(a) * 0.45, vx: r() - 0.5, vy: 0.4, vz: r() - 0.5, life: 0.35, size: 0.18, color: r() < 0.7 ? 0x5dff8a : 0xd8ffe0 });
      } else if (this.kind === 'bolt') {
        fx.glow({ x: p.x, y: p.y, z: p.z, vx: r() - 0.5, vy: r() - 0.5, vz: r() - 0.5, life: 0.4, size: 0.22, grow: -0.2, color: r() < 0.5 ? 0x9a6aff : r() < 0.5 ? 0x6ab8ff : 0xffffff });
      } else if (this.kind === 'arrow') {
        fx.glow({ x: p.x, y: p.y, z: p.z, vx: (r() - 0.5) * 0.4, vy: 0.2, vz: (r() - 0.5) * 0.4, life: 0.25, size: 0.09, color: 0xfff6d0 });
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
  private fill: THREE.Mesh;
  private ring: THREE.Mesh;
  private meteor: THREE.Group | null = null;
  private arrows: THREE.Group[] = [];
  private emitT = 0;
  data: ZoneSnap;
  localT = 0;
  constructor(z: ZoneSnap) {
    this.kind = z.k;
    this.data = z;
    this.localT = z.t;
    const col = z.k === 'rain' ? 0x8ad0ff : z.k === 'burn' || z.k === 'dfire' ? 0xff6a20 : z.k === 'meteor' ? 0xff6a1a : z.k === 'bomb' ? 0xffa030 : z.k === 'dball' ? 0xff4a10 : z.k === 'boulder' ? 0xff9a40 : 0xff2a2a;
    if (z.k === 'breath') {
      // Конус дыхания: красная подсказка, потом — пламя
      const arc = z.arc ?? 0.6;
      const sector = new THREE.CircleGeometry(1, 28, -Math.PI / 2 - arc, arc * 2).rotateX(-Math.PI / 2);
      this.fill = new THREE.Mesh(sector, new THREE.MeshBasicMaterial({ color: 0xff2a10, transparent: true, opacity: 0.35, depthWrite: false }));
      this.ring = new THREE.Mesh(sector, new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      const edge = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(Math.sin(-arc), 0, Math.cos(-arc)), new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.sin(arc), 0, Math.cos(arc))]);
      const lines = new THREE.Line(edge, new THREE.LineBasicMaterial({ color: 0xffd0a0, transparent: true, opacity: 0.9 }));
      lines.position.y = 0.09;
      lines.scale.setScalar(z.r);
      this.arrows.push(lines as unknown as THREE.Group);
    } else if (z.k === 'slam' || z.k === 'bomb' || z.k === 'dball' || z.k === 'boulder') {
      this.fill = new THREE.Mesh(flatGeo, texMat(dangerTex(), col, 0.85, false));
      this.ring = new THREE.Mesh(flatGeo, texMat(ringTex(), col, 1, false));
    } else if (z.k === 'burn' || z.k === 'dfire') {
      this.fill = new THREE.Mesh(flatGeo, texMat(softTex(), col, 0.4));
      this.ring = new THREE.Mesh(flatGeo, texMat(scorchTex(), 0xffffff, 0.85, false));
    } else {
      this.fill = new THREE.Mesh(flatGeo, texMat(softTex(), col, z.k === 'meteor' ? 0.16 : 0.3));
      // Руны цветные (обычное смешивание): на светлой земле сложение давало белый круг
      this.ring = new THREE.Mesh(flatGeo, texMat(runeTex(), z.k === 'rain' ? 0x2a88e0 : 0xff5a10, 0.95, false));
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
      m.add(rock, glowSprite(0xff7020, 3.6), glowSprite(0xfff0a0, 1.8));
      // Огненный хвост вдоль пути падения (две перекрещённые ленты)
      const tail = new THREE.Group();
      for (const [c, w, rz] of [
        [0xff6a20, 2.0, 0],
        [0xffd080, 1.0, Math.PI / 2],
      ] as const) {
        const t = new THREE.Mesh(trailGeo, texMat(trailTex(), c, 0.85));
        t.scale.set(w, 1, 7);
        t.rotation.z = rz;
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
      for (let i = 0; i < 16; i++) {
        const a = new THREE.Group();
        const shaft = new THREE.Mesh(G.cyl(0.025, 0.025, 0.8, 4), toon(0xe8f0ff));
        const tr = new THREE.Mesh(RAIN_TRAIL, texMat(trailTex(), 0xbfe4ff, 0.75));
        const tip = glowSprite(0xe0f4ff, 0.45, 0.8);
        tip.position.y = -0.4;
        a.add(shaft, tr, tip);
        a.visible = false;
        this.arrows.push(a);
        this.obj.add(a);
      }
    }
  }
  update(dt: number, fx: Particles) {
    this.localT += dt;
    const z = this.data;
    const t = this.localT;
    if (z.k === 'breath') {
      // Подсказка растёт к началу дыхания, затем конус заливает огнём
      this.obj.rotation.y = lerpA(this.obj.rotation.y, z.a ?? 0, Math.min(1, dt * 10));
      const k = Math.min(1, t / Math.max(0.01, z.delay));
      const live = t >= z.delay && t < z.dur;
      this.fill.scale.setScalar(Math.max(0.01, z.r * (live ? 1 : k)));
      (this.fill.material as THREE.MeshBasicMaterial).opacity = live ? 0.06 : 0.22 + Math.sin(t * 24) * 0.1;
      (this.ring.material as THREE.MeshBasicMaterial).opacity = live ? 0.2 + Math.sin(t * 30) * 0.06 : 0;
      if (live) {
        const a0 = this.obj.rotation.y;
        const arc = z.arc ?? 0.6;
        for (let i = 0; i < 4; i++) {
          const a = a0 + (Math.random() * 2 - 1) * arc;
          const d = 1 + Math.random() * (z.r - 1);
          fx.glow({ x: z.x + Math.sin(a) * d, y: 0.4 + Math.random() * 0.8, z: z.z + Math.cos(a) * d, vx: Math.sin(a) * 3, vy: 1.2, vz: Math.cos(a) * 3, life: 0.45, size: 0.9 + d * 0.06, grow: 1.2, color: Math.random() < 0.5 ? 0xff5a10 : 0xffb030 });
        }
        if (Math.random() < 0.4) fx.puff({ x: z.x + Math.sin(a0) * z.r * 0.8, y: 1, z: z.z + Math.cos(a0) * z.r * 0.8, vy: 1.5, life: 1.2, size: 1, grow: 1.5, color: 0x3a2a26, alpha: 0.3 });
      }
    } else if (z.k === 'bomb' && this.meteor) {
      // Бочка прилетает по дуге и, подскочив, ждёт взрыва
      const k = Math.min(1, t / Math.max(0.01, z.delay));
      const fk = Math.min(1, k / 0.6);
      this.fill.scale.setScalar(Math.max(0.01, z.r * k));
      (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(t * 30) * 0.4;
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
      (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(t * 18) * 0.3;
      const h = Math.sin(k * Math.PI * 0.5 + Math.PI * 0.5) * 12 * (1 - k * 0.15);
      this.meteor.position.set(0, Math.max(0.4, h * (1 - k) + 0.4), (1 - k) * 9);
      this.meteor.rotation.x += dt * 6;
      if (Math.random() < 0.3) fx.puff({ x: z.x, y: this.meteor.position.y, z: z.z + this.meteor.position.z, vy: 0.2, life: 0.6, size: 0.4, grow: 0.6, color: 0xb0a898, alpha: 0.25 });
    } else if (z.k === 'slam' || z.k === 'meteor' || z.k === 'dball') {
      const k = Math.min(1, t / Math.max(0.01, z.delay));
      this.fill.scale.setScalar(Math.max(0.01, z.r * k));
      (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(t * 22) * 0.4;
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
      (this.fill.material as THREE.MeshBasicMaterial).opacity = (burn ? 0.4 : 0.3) * fade;
      (this.ring.material as THREE.MeshBasicMaterial).opacity = (burn ? 0.85 : 0.95) * fade;
      this.emitT -= dt;
      if (this.emitT <= 0) {
        this.emitT = z.k === 'rain' ? 0.035 : z.k === 'dfire' ? 0.06 : 0.04;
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
          fx.glow({ x: z.x + ar.position.x, y: 0.2, z: z.z + ar.position.z, vy: 0.5, life: 0.25, size: 0.35, color: 0xbfe4ff });
          for (let k = 0; k < 2; k++) fx.glow({ x: z.x + ar.position.x, y: 0.2, z: z.z + ar.position.z, vx: (Math.random() - 0.5) * 3, vy: 1.5 + Math.random(), vz: (Math.random() - 0.5) * 3, life: 0.3, size: 0.08, color: 0xffffff, gravity: 8 });
          fx.puff({ x: z.x + ar.position.x, y: 0.15, z: z.z + ar.position.z, vy: 0.3, life: 0.4, size: 0.3, grow: 0.6, color: 0xd8c8a8, alpha: 0.4 });
        }
      }
    }
  }
}

let laneCanvas: THREE.CanvasTexture | null = null;
/** Полоса-подсказка: мягкие края и шевроны, указывающие направление. */
function laneTex(): THREE.CanvasTexture {
  if (laneCanvas) return laneCanvas;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  const edge = g.createLinearGradient(0, 0, 64, 0);
  edge.addColorStop(0, 'rgba(255,255,255,1)');
  edge.addColorStop(0.12, 'rgba(255,255,255,0.55)');
  edge.addColorStop(0.88, 'rgba(255,255,255,0.55)');
  edge.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = edge;
  g.fillRect(0, 0, 64, 256);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 6;
  for (let y = 16; y < 256; y += 48) {
    g.beginPath();
    g.moveTo(14, y + 18);
    g.lineTo(32, y);
    g.lineTo(50, y + 18);
    g.stroke();
  }
  laneCanvas = new THREE.CanvasTexture(c);
  laneCanvas.colorSpace = THREE.SRGBColorSpace;
  laneCanvas.wrapT = THREE.RepeatWrapping;
  return laneCanvas;
}
