import * as THREE from 'three';
import type { ComboId } from '@game/shared';
import type { Effects } from './effects';
import { G, toon } from './toon';
import { axeHead, runeLine, tube } from './forge';
import { shadeGeo } from './spectral';
import { skySword } from './powers';
import type { PShape } from './particles';
import { SHAPE, flow, type FlowMesh, type PalId } from './flow';
import { edgeTex } from './sigils';
import { arcGeo, easeOut, wallGeo, flatGeo, glowSprite, texMat, trailGeo, grid } from './fxkit';
import { arcTex, crackTex, frostTex, ringTex, runeTex, scorchTex, sigilTex, softTex, starTex, swirlTex, trailTex, webTex } from './textures';

/** Разовые эффекты умений путей, карточек усилений, связок и боссов — на приёмах Effects. */

export interface PowerEvent {
  k: string;
  x: number;
  z: number;
  /** Откуда (молния, бросок, рывок). */
  fx?: number;
  fz?: number;
  r?: number;
  rot?: number;
}
export interface PowerCtx {
  /** Где сейчас герой, к которому привязан эффект (null — погиб или вышел). */
  follow: () => THREE.Vector3 | null;
  /** Высота, с которой вылетает бросок (рука, пасть). */
  y?: number;
}

const R = Math.random;
const TAU = Math.PI * 2;
const pick = <T>(a: readonly T[]): T => a[(R() * a.length) | 0];

// ------------------------------------------------------------------ молнии

const boltCache: THREE.BufferGeometry[] = [];
/** Ломаная молния единичной длины вдоль +z: две скрещённые ленты и пара ответвлений. */
function boltGeo(): THREE.BufferGeometry {
  if (boltCache.length >= 9) return pick(boltCache);
  const pos: number[] = [];
  const idx: number[] = [];
  const line = (p: [number, number, number][], w: number) => {
    for (const [ux, uy] of [[1, 0], [0, 1]]) {
      p.forEach(([x, y, z], i) => {
        const ww = w * (1 - (i / (p.length - 1)) * 0.45);
        const b = pos.length / 3;
        pos.push(x - ux * ww, y - uy * ww, z, x + ux * ww, y + uy * ww, z);
        if (i < p.length - 1) idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      });
    }
  };
  const n = 11;
  const main: [number, number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const a = Math.sin(k * Math.PI) * 0.9 + 0.1 * (k > 0 && k < 1 ? 1 : 0);
    main.push([(R() - 0.5) * a, (R() - 0.5) * a, i > 0 && i < n ? k + (R() - 0.5) * 0.05 : k]);
  }
  line(main, 0.075);
  for (const s of [3, 6, 8]) {
    let [x, y, z] = main[s];
    const dx = (R() - 0.5) * 0.7;
    const dy = (R() - 0.5) * 0.7;
    const br: [number, number, number][] = [[x, y, z]];
    for (let j = 0; j < 3; j++) br.push([(x += dx * (0.6 + R())), (y += dy * (0.6 + R())), (z += 0.05 + R() * 0.03)]);
    line(br, 0.04);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  boltCache.push(g);
  return g;
}

/** Молния от a к b: цветной ореол, белая сердцевина, дрожит и гаснет. w — толщина и размах изломов. */
function lightning(E: Effects, a: THREE.Vector3, b: THREE.Vector3, color: number, w = 0.55, dur = 0.26, core = 0xffffff) {
  const g = new THREE.Group();
  g.position.copy(a);
  g.lookAt(b);
  const len = Math.max(0.1, a.distanceTo(b));
  const parts = ([[color, 2.4, 0.4, false], [color, 1.5, 0.9, true], [core, 0.75, 1, true]] as const).map(([c, k, op, add]) => {
    const mat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    const m = new THREE.Mesh(boltGeo(), mat);
    m.renderOrder = 7;
    // Толщина слоёв разная, а изломы одни: ширина ленты — часть размаха
    m.scale.set(w * (0.7 + k * 0.3), w * (0.7 + k * 0.3), len);
    g.add(m);
    return { m, mat, op };
  });
  const geo = parts[0].m.geometry;
  for (const p of parts) p.m.geometry = geo;
  let flick = 0;
  E.add(g, dur, (k, dt) => {
    flick -= dt;
    if (flick <= 0) {
      flick = 0.05;
      const ng = boltGeo();
      const rz = R() * TAU;
      for (const p of parts) {
        p.m.geometry = ng;
        p.m.rotation.z = rz;
      }
    }
    for (const p of parts) p.mat.opacity = p.op * (k < 0.4 ? 1 : 1 - (k - 0.4) / 0.6);
  });
}

/** Удар молнии с неба. */
function skyBolt(E: Effects, x: number, z: number, r: number, color = 0x5ab4ff, h = 6.8) {
  const top = new THREE.Vector3(x + (R() - 0.5) * 2, h, z - 0.8 + (R() - 0.5) * 2);
  lightning(E, top, new THREE.Vector3(x, 0.05, z), color, 1.15, 0.3);
  E.star(x, 0.5, z, 0xffffff, 2.6, 0.2);
  E.flash(x, 0.7, z, color, 3, 0.28);
  E.ring(x, z, r * 1.25, color, 0.4);
  E.wall(x, z, r, 0.8, color, 0.35);
  E.decal(scorchTex(), x, z, r * 0.85, 0xffffff, 1.4, { additive: false, opacity: 0.6, grow: 0 });
  E.decal(crackTex(), x, z, r * 0.8, color, 0.5, { grow: 0 });
  E.light(x, 1.6, z, 0x9ad0ff, 26, 9, 0.25);
  E.fx.burst(x, 0.2, z, { n: 12, speed: 5.5, up: 3.5, life: 0.4, size: 0.14, colors: [0xffffff, 0x9fd8ff, color], gravity: 9 });
}

// ------------------------------------------------------------------ заготовки

/** Осколки (лёд, камень, скорлупа) разлетаются по баллистике и гаснут. */
function shards(E: Effects, x: number, z: number, o: { n: number; color: number; glow?: number; size?: number; speed?: number; up?: number; y?: number; round?: boolean; dur?: number }) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const mat = toon(o.color, { emissive: o.glow ?? 0x000000, emissiveIntensity: o.glow ? 0.7 : 0, rough: 0.35 });
  const s = o.size ?? 0.16;
  const v = Array.from({ length: Math.round(o.n * E.fx.density) }, (_, i) => {
    const m = new THREE.Mesh(o.round ? G.dodeca(s) : G.cone(s, s * 3.4, 4), mat);
    const a = i * 2.4 + R();
    const sp = (o.speed ?? 6) * (0.4 + R() * 0.7);
    const k = 0.6 + R() * 0.8;
    m.scale.setScalar(k);
    m.position.y = (o.y ?? 0.7) * (0.5 + R());
    m.rotation.set(R() * 6, R() * 6, 0);
    g.add(m);
    return { m, k, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: (o.up ?? 5) * (0.5 + R() * 0.8), rx: (R() - 0.5) * 18, rz: (R() - 0.5) * 18 };
  });
  E.add(g, o.dur ?? 0.95, (k, dt) => {
    for (const p of v) {
      p.vy -= 17 * dt;
      p.m.position.x += p.vx * dt;
      p.m.position.y += p.vy * dt;
      p.m.position.z += p.vz * dt;
      if (p.m.position.y < 0.06) {
        p.m.position.y = 0.06;
        p.vy = Math.abs(p.vy) * 0.3;
        p.vx *= 0.5;
        p.vz *= 0.5;
        p.rx *= 0.4;
        p.rz *= 0.4;
      }
      p.m.rotation.x += p.rx * dt;
      p.m.rotation.z += p.rz * dt;
      p.m.scale.setScalar(p.k * (k > 0.65 ? Math.max(0.01, 1 - (k - 0.65) / 0.35) : 1));
    }
  });
}

/** Расходящаяся тонкая кромка — для широких волн (обычное кольцо на большом радиусе слишком толстое). */
function rim(E: Effects, x: number, z: number, r: number, color: number, dur = 0.6) {
  const mat = texMat(edgeTex(), color, 0.45, false);
  const m = new THREE.Mesh(flatGeo, mat);
  m.position.set(x, 0.085, z);
  m.renderOrder = 2;
  E.add(m, dur, (k) => {
    m.scale.setScalar(Math.max(0.01, r * (0.2 + 0.8 * easeOut(k))));
    mat.opacity = 0.45 * (1 - k * k);
  });
}

/** Удар тяжёлого тела о землю: камни, пыль стелется по кругу, трещины. */
function pound(E: Effects, x: number, z: number, r: number, crack: number) {
  E.cracks(x, z, r, crack, 1.1);
  E.decal(scorchTex(), x, z, r * 0.9, 0xffffff, 2, { additive: false, opacity: 0.5, grow: 0 });
  shards(E, x, z, { n: 13, color: 0x6a5a4c, size: 0.17, speed: 7.5, up: 6.5, round: true });
  for (let i = 0; i < 22 * E.fx.density; i++) {
    const a = R() * TAU;
    const v = r * (1.6 + R() * 1.4);
    E.fx.puff({ x: x + Math.cos(a) * 0.8, y: 0.25, z: z + Math.sin(a) * 0.8, vx: Math.cos(a) * v, vy: 0.5 + R(), vz: Math.sin(a) * v, life: 0.7 + R() * 0.4, size: 0.7, grow: 1.2, drag: 3, color: pick([0xe0d4bc, 0xcfc2a8]), alpha: 0.4 });
  }
}

/** Кольцо острых пород/костей, выстреливающих из земли. */
function spikes(E: Effects, x: number, z: number, o: { r0: number; r1: number; n: number; h: number; color: number; glow?: number; w?: number; lean?: number; dur?: number; ripple?: number; sides?: number }) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const mat = toon(o.color, { emissive: o.glow ?? 0, emissiveIntensity: o.glow ? 0.5 : 0, rough: 0.7 });
  const L = Array.from({ length: o.n }, (_, i) => {
    const a = (i / o.n) * TAU * (o.r1 - o.r0 > 1.5 ? 2.4 : 1) + R() * 0.25;
    const d = o.r0 + (o.r1 - o.r0) * R();
    const h = grid(o.h * (0.6 + R() * 0.7));
    const p = new THREE.Group();
    p.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    const m = new THREE.Mesh(G.cone(o.w ?? 0.24, h, o.sides ?? 5), mat);
    m.position.y = h * 0.42;
    p.add(m);
    const l = (o.lean ?? 0.4) * (0.6 + R() * 0.6);
    p.rotation.set(Math.sin(a) * l, 0, -Math.cos(a) * l);
    g.add(p);
    return { p, at: (d / Math.max(0.1, o.r1)) * (o.ripple ?? 0) };
  });
  const dur = o.dur ?? 1.1;
  E.add(g, dur, (k) => {
    const t = k * dur;
    for (const s of L) {
      const u = Math.max(0, t - s.at);
      const up = u < 0.09 ? easeOut(u / 0.09) * 1.12 : k > 0.72 ? 1 - (k - 0.72) / 0.28 : 1;
      s.p.scale.set(1, Math.max(0.01, up), 1);
    }
  });
}

/** Предмет летит дугой от точки к точке за dur секунд. */
function lob(E: Effects, from: THREE.Vector3, x: number, z: number, dur: number, h: number, obj: THREE.Object3D, trail: (p: THREE.Vector3, dt: number) => void) {
  obj.position.copy(from);
  E.add(obj, dur, (k, dt) => {
    obj.position.set(from.x + (x - from.x) * k, from.y * (1 - k) + 0.3 * k + Math.sin(k * Math.PI) * h, from.z + (z - from.z) * k);
    obj.rotation.x += dt * 9;
    obj.rotation.z += dt * 5;
    trail(obj.position, dt);
  });
}

/** Дымка: клубы, стелющиеся от центра. */
function mist(E: Effects, x: number, z: number, r: number, colors: number[], n = 14, alpha = 0.4, y = 0.4) {
  for (let i = 0; i < n * E.fx.density; i++) {
    const a = R() * TAU;
    const v = r * (0.6 + R());
    E.fx.puff({ x: x + Math.cos(a) * 0.3, y: y + R() * 0.6, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * v, vy: 0.4 + R() * 0.8, vz: Math.sin(a) * v, life: 0.8 + R() * 0.6, size: 0.7 + R() * 0.6, grow: 1.1, drag: 2.2, color: pick(colors), alpha });
  }
}

/** Три рваных следа когтей: косые серпы один над другим. */
function claws(E: Effects, x: number, y: number, z: number, yaw: number, color: number, k = 1) {
  const dir = R() < 0.5 ? 1 : -1;
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  for (let i = -1; i <= 1; i++) {
    const o = { r: (1.5 - Math.abs(i) * 0.22) * k, theta: 2.3, dir, tilt: dir * 0.95, sweep: 1.7 };
    const at = [x - s * 0.75 * k + c * i * 0.36 * k, y + i * 0.2 * k, z - c * 0.75 * k - s * i * 0.36 * k] as const;
    E.arc(...at, yaw, { ...o, w: 0.3, color, op: 0.95, dur: 0.36, additive: false });
    E.arc(...at, yaw, { ...o, w: 0.09, color: 0xfff0ec, op: 1, dur: 0.24 });
  }
}

/** Огненный (или иной) взрыв малого размера своим цветом. */
function pop(E: Effects, x: number, z: number, r: number, c: PopLook, o: { spikes?: boolean; shake?: number; scorch?: boolean } = {}) {
  E.flash(x, 0.9, z, c.hot, r * 1.3, 0.2);
  E.star(x, 0.9, z, 0xffffff, r * 1.1, 0.16);
  E.blast(x, 0.7, z, r * 0.72, c.pal, { n: 5, dur: 0.6, smoke: c.ghost ? null : 'smoke' });
  E.wall(x, z, r, r * 0.5, c.pal, 0.42);
  E.stain(x, z, r * 0.95, c.pal, 0.8, 0.55);
  if (o.scorch !== false) E.decal(scorchTex(), x, z, r * 0.95, 0xffffff, 1.6, { additive: false, opacity: 0.65, grow: 0 });
  E.fx.burst(x, 0.6, z, { n: 16, speed: r * 2.6, up: 3.5, life: 0.55, size: 0.34, grow: -0.3, colors: [c.main, c.hot, c.deep], drag: 1.6, shape: c.shape });
  E.light(x, 1.4, z, c.main, 18, r * 3.4, 0.3);
  if (o.shake) E.rattle(o.shake, x, z);
}

/** Вид взрыва: стихия, цвета частиц и их форма; ghost — тает, не оставляя дыма. */
interface PopLook { pal: PalId; main: number; hot: number; deep: number; shape?: PShape; ghost?: boolean }
const FIRE: PopLook = { pal: 'fire', main: 0xff7a1a, hot: 0xffd060, deep: 0xff3a10 };
const DARK: PopLook = { pal: 'shadow', main: 0x8a3aff, hot: 0xd8a0ff, deep: 0x4a12b0, shape: 'wisp' };
const GHOST: PopLook = { pal: 'spirit', main: 0x2ad8c0, hot: 0xc8fff0, deep: 0x0a8a88, shape: 'wisp', ghost: true };
const SOUL = { main: 0x1fd088, hot: 0xb0ffd8, deep: 0x0a7a50, smoke: 0x16302a };

/** Поток душ от точки к точке: огоньки по дуге. */
function soulStream(E: Effects, a: THREE.Vector3, b: THREE.Vector3, colors: number[], dur = 0.55) {
  const o = new THREE.Group();
  const heads = [0, 1, 2].map((i) => {
    const s = glowSprite(colors[i % colors.length], 0.9 - i * 0.15, 0.9);
    o.add(s);
    return { s, off: i * 0.13, side: (i - 1) * 0.9 };
  });
  const d = new THREE.Vector3().subVectors(b, a);
  const n = new THREE.Vector3(-d.z, 0, d.x).normalize();
  E.add(o, dur + 0.25, (k) => {
    for (const h of heads) {
      const u = Math.max(0, Math.min(1, (k * (dur + 0.25) - h.off * 0.6) / dur));
      const w = Math.sin(u * Math.PI);
      h.s.position.set(a.x + d.x * u + n.x * h.side * w, a.y + d.y * u + w * 1.4, a.z + d.z * u + n.z * h.side * w);
      h.s.material.opacity = u > 0 && u < 1 ? 0.95 : 0;
      if (u > 0 && u < 1) E.fx.glow({ x: h.s.position.x, y: h.s.position.y, z: h.s.position.z, vx: R() - 0.5, vy: R() - 0.3, vz: R() - 0.5, life: 0.4, size: 0.3, grow: -0.4, color: pick(colors) });
    }
  });
}

/** Топоры кровавой бури: три пылающих двусторонних топора кружат вокруг героя. */
function bloodStorm(E: Effects, r: number, follow: () => THREE.Vector3 | null, x: number, z: number) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  // Двусторонняя секира: клин с фаской, проушина, обмотка, яблоко; по лезвию — раскалённая кромка и знаки
  const steel = toon(0x8a7a7e, { vertexColors: true, metal: 0.55, rough: 0.35, emissive: 0xff2a10, emissiveIntensity: 0.12 });
  const iron = toon(0x5a4a4c, { metal: 0.6, rough: 0.4 });
  const wood = toon(0x5a3222, { rough: 0.8 });
  const grip = toon(0x3a1c18, { rough: 0.9 });
  const hot = new THREE.MeshBasicMaterial({ color: 0xffa048 });
  const belly = (v: number) => 0.66 - 0.17 * v * v;
  const blade = axeHead('storm', 0.05, belly, (u) => 0.36 - 0.38 * Math.pow(u, 1.8), (u) => 0.62 + 0.4 * Math.pow(u, 1.8), 0.13);
  const rimGeo = tube('stormRim', Array.from({ length: 9 }, (_, i): [number, number, number] => { const v = -1 + i / 4; return [belly(v), 0.5 + 0.52 * v, 0]; }), 0.02, 0.02, 6, 20);
  const signs = runeLine('storm', 1, 0.4, 0.6, 0.09, 0.052, () => 0.3);
  const spin = new THREE.Group();
  g.add(spin);
  const axes = Array.from({ length: 3 }, (_, i) => {
    const h = new THREE.Group();
    h.rotation.y = (i / 3) * TAU;
    const ax = new THREE.Group();
    ax.position.set(0, 1.1, r * 0.78);
    const put = (geo: THREE.BufferGeometry, m: THREE.Material, y = 0, turn = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.y = y;
      o.rotation.y = turn;
      ax.add(o);
    };
    put(G.cyl(0.04, 0.045, 1.55, 10), wood);
    put(G.cyl(0.052, 0.052, 0.42, 10), grip, -0.45);
    for (const y of [-0.66, -0.24]) put(G.cyl(0.06, 0.06, 0.035, 10), iron, y);
    put(G.sphere(0.075, 12, 9), iron, -0.8);
    put(G.cyl(0.085, 0.085, 0.36, 12), iron, 0.49);
    put(G.cone(0.055, 0.26, 10), iron, 0.86);
    for (const q of [0, Math.PI]) {
      put(blade, steel, 0, q);
      put(rimGeo, hot, 0, q);
      put(signs, hot, 0, q);
    }
    ax.add(glowSprite(0xff3a18, 2.6, 0.2));
    h.add(ax);
    spin.add(h);
    return { h, ax };
  });
  const lay = (tex: THREE.Texture, c: number, y: number, k: number, add: boolean, op: number) => {
    const m = new THREE.Mesh(flatGeo, texMat(tex, c, 0, add));
    m.position.y = y;
    m.scale.setScalar(r * k);
    m.userData.op = op;
    g.add(m);
    return m;
  };
  const L = [lay(edgeTex(), 0xd81a10, 0.08, 1, false, 0.28), lay(crackTex(), 0xff3a14, 0.07, 0.95, true, 0.45)];
  const pool = flow(flatGeo, { shape: SHAPE.vortex, pal: 'blood', rep: [3, 1.2], flow: [0.05, 0.5], chan: [0.35, 0.65, 0, 0], soft: 0.28, add: 0.45, a: 3, b: 0.5, erode: 0.14, op: 0 });
  pool.position.y = 0.1;
  pool.scale.setScalar(r * 0.97);
  // Стена кровавого ветра
  const gale: FlowMesh[] = ([['blood', 0.94, 1.9, 0.75], ['rage', 0.62, 2.7, 0.6]] as const).map(([pal, k, h, op]) => {
    const m = flow(wallGeo, { shape: SHAPE.wall, pal, rep: [4, 0.5], flow: [0.7, -0.25], chan: [0.3, 0.15, 0, 0.65], soft: 0.28, add: 0.5, a: 0.25, b: 0.25, erode: 0.34, op: 0 });
    m.scale.set(r * k, h, r * k);
    m.userData.op = op;
    g.add(m);
    return m;
  });
  g.add(pool);
  const arcs = Array.from({ length: 3 }, (_, i) => {
    const m = new THREE.Mesh(arcGeo(1.9, 0.3), texMat(arcTex(), i ? 0xff3a18 : 0xff6a30, 0.9, true));
    m.position.y = 1.0;
    m.scale.setScalar(r * 0.95);
    m.rotation.y = (i / 3) * TAU - 0.95;
    spin.add(m);
    return m;
  });
  let out = 0;
  let acc = 0;
  E.add(g, 6.6, (k, dt) => {
    const t = k * 6.6;
    const p = follow();
    if (p && t < 6) g.position.set(p.x, 0, p.z);
    else out += dt;
    const f = Math.min(1, t / 0.3) * Math.max(0, 1 - out / 0.35);
    spin.rotation.y += dt * 7.5;
    for (const a of axes) {
      a.ax.rotation.x += dt * 13;
      a.ax.scale.setScalar(Math.max(0.01, 1.35 * f));
      a.ax.position.z = r * 0.78 * f;
    }
    for (const m of L) (m.material as THREE.MeshBasicMaterial).opacity = (m.userData.op as number) * f;
    pool.rotation.y -= dt * 4;
    pool.material.op = 0.9 * f;
    for (const m of gale) {
      m.rotation.y += dt * 3;
      m.material.op = (m.userData.op as number) * f;
    }
    for (const m of arcs) (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * f;
    acc += dt * 90 * f;
    while (acc >= 1) {
      acc -= 1;
      const a = R() * TAU;
      const d = r * (0.55 + R() * 0.4);
      E.fx.glow({ x: g.position.x + Math.cos(a) * d, y: 0.3 + R() * 1.4, z: g.position.z + Math.sin(a) * d, vx: Math.sin(a) * 5, vy: 0.6 + R(), vz: -Math.cos(a) * 5, life: 0.4, size: 0.24, grow: -0.3, color: pick([0xff3a18, 0xff8a40, 0xb01010]) });
    }
  });
}

/** Меч света вонзился: стоит, гаснет; лучи, стена, освящённый круг. */
function judgement(E: Effects, x: number, z: number, r: number) {
  const { g, mats } = skySword();
  g.position.set(x, 0.2, z);
  g.scale.setScalar(1.05);
  g.rotation.y = 0.6;
  E.add(g, 0.95, (k) => {
    g.position.y = 0.2 - Math.sin(Math.min(1, k * 6) * Math.PI) * 0.35;
    for (const m of mats) m.opacity = (m.userData.op as number) * (k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55);
  });
  E.pillar(x, z, r * 0.3, 11, 0xffc030, 0.7, 0xfff6d0);
  E.decal(sigilTex(), x, z, r * 1.1, 0xffb820, 1.4, { additive: false, grow: 0.1, spin: 0.4, opacity: 0.5 });
  E.stain(x, z, r * 1.1, 'gold', 1.2, 0.8);
  E.blast(x, 0.7, z, r * 0.55, 'gold', { n: 5, dur: 0.55, smoke: 'dust' });
  E.cracks(x, z, r, 0xffc040, 1.3);
  rim(E, x, z, r * 1.6, 0xffd060, 0.7);
  E.ring(x, z, r * 1.1, 0xffffff, 0.4, 0.12);
  E.wall(x, z, r * 1.15, 2.4, 'gold', 0.6);
  E.wall(x, z, r * 0.7, 3.4, 0xfff0b0, 0.5, { additive: true, op: 0.6 });
  E.star(x, 0.8, z, 0xffffff, 3.6, 0.24);
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(trailGeo, texMat(trailTex(), i % 2 ? 0xffe080 : 0xffffff, 0.9));
    const a = (i / 10) * TAU;
    m.position.set(x, 0.3, z);
    m.rotation.y = a;
    E.add(m, 0.45, (k) => {
      m.scale.set(0.5 * (1 - k), 1, r * 1.9 * easeOut(k));
      m.position.set(x - Math.sin(a) * -r * 1.4 * easeOut(k), 0.3, z + Math.cos(a) * r * 1.4 * easeOut(k));
      (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
    });
  }
  E.fx.burst(x, 0.4, z, { n: 44, speed: 8, up: 7, life: 1, size: 0.24, colors: [0xffd561, 0xffffff, 0xffa820], gravity: 7, drag: 1 });
  mist(E, x, z, r * 0.9, [0xe8dcc0, 0xd8c8a0], 12, 0.4);
  E.light(x, 2.5, z, 0xffd070, 60, 16, 0.6);
  E.flashScreen(0.22);
  E.rattle(0.75, x, z);
}

/** Плоский луч с неба на цель (луна). */
function moonRay(E: Effects, x: number, z: number, r: number) {
  E.pillar(x, z, r * 0.42, 8.5, 'moon', 0.5, 0xf4f8ff);
  E.blast(x, 0.5, z, r * 0.6, 'moon', { n: 4, dur: 0.45, smoke: null });
  const m = new THREE.Mesh(arcGeo(3.6, 0.5), texMat(arcTex(), 0xe8f2ff, 1));
  m.position.set(x, 0.12, z);
  m.rotation.y = R() * 6;
  E.add(m, 0.5, (k, dt) => {
    m.rotation.y += dt * 5;
    m.scale.setScalar(Math.max(0.01, r * 0.9 * easeOut(k)));
    (m.material as THREE.MeshBasicMaterial).opacity = 1 - k;
  });
  E.star(x, 0.6, z, 0xffffff, 2.4, 0.24);
  E.ring(x, z, r * 1.2, 0x6aa0ff, 0.45);
  E.flashDisc(x, z, r * 1.1, 0x9ac4ff, 0.4);
  E.fx.burst(x, 0.3, z, { n: 12, speed: 3, up: 4.5, life: 0.7, size: 0.16, colors: [0xffffff, 0xbfe0ff, 0x7aa8ff] });
  E.light(x, 2, z, 0x9ac4ff, 14, 7, 0.3);
}

/** Корень-плеть хлещет из земли к цели. */
function rootLash(E: Effects, a: THREE.Vector3, x: number, z: number) {
  const g = new THREE.Group();
  const d = Math.hypot(x - a.x, z - a.z) || 1;
  const yaw = Math.atan2(x - a.x, z - a.z);
  // Плеть встаёт в двух шагах от цели и бьёт сверху
  const back = Math.min(d * 0.7, 2.2);
  g.position.set(x - Math.sin(yaw) * back, 0, z - Math.cos(yaw) * back);
  g.rotation.y = yaw;
  const bark = toon(0x6a5034, { rough: 0.9 });
  const thorn = toon(0x9ad84a, { emissive: 0x3a8a10, emissiveIntensity: 0.7 });
  const n = 9;
  const seg: THREE.Group[] = [];
  let p: THREE.Object3D = g;
  const L = (back + 0.7) / n;
  for (let i = 0; i < n; i++) {
    const s = new THREE.Group();
    if (i) s.position.y = L;
    const w = 0.2 * (1 - i / (n + 1.5));
    const m = new THREE.Mesh(G.cyl(w * 0.86, w, 1, 7), bark);
    m.scale.y = L * 1.12;
    m.position.y = L / 2;
    s.add(m);
    if (i % 2) {
      const t = new THREE.Mesh(G.cone(0.05, 0.24, 5), thorn);
      t.position.set(w, L * 0.5, 0);
      t.rotation.z = -1.1;
      s.add(t);
    }
    p.add(s);
    seg.push(s);
    p = s;
  }
  E.add(g, 0.62, (k) => {
    // Вырос, отвёлся назад — хлестнул вперёд — ушёл в землю
    const up = Math.min(1, k / 0.22);
    const hit = k < 0.24 ? -0.13 : k < 0.42 ? -0.13 + ((k - 0.24) / 0.18) * 0.34 : 0.21;
    seg.forEach((s, i) => (s.rotation.x = hit * (0.35 + (i / n) * 1.3)));
    const dn = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    g.scale.set(1, Math.max(0.01, easeOut(up) * dn), Math.max(0.01, dn));
  });
  E.fx.burst(g.position.x, 0.1, g.position.z, { n: 6, speed: 2, up: 3, life: 0.6, size: 0.2, colors: [0x6a5a3a, 0x8a7a50], gravity: 10 }, false);
  E.ring(x, z, 1.1, 0x8ae04a, 0.4);
  E.fx.burst(x, 0.5, z, { n: 8, speed: 3, up: 2.5, life: 0.5, size: 0.17, colors: [0xa8ff5a, 0xffffff, 0x5ad83a] });
}

/** Нити паутины обматывают героя. */
function wrapWeb(E: Effects, x: number, z: number, follow: () => THREE.Vector3 | null) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const silk = toon(0xf2f0fa, { rough: 0.7, emissive: 0x6a6480, emissiveIntensity: 0.25 });
  const bands = Array.from({ length: 8 }, (_, i) => {
    const m = new THREE.Mesh(G.torus(0.44 + Math.sin(i * 1.7) * 0.05, 0.032, TAU, 5, 26), silk);
    m.position.y = 0.2 + i * 0.16;
    m.rotation.set(Math.PI / 2 + Math.sin(i * 2.3) * 0.32, 0, i);
    g.add(m);
    return m;
  });
  const w = new THREE.Mesh(flatGeo, texMat(webTex(), 0xffffff, 0.9, false));
  w.position.y = 0.12;
  g.add(w);
  E.add(g, 1.6, (k) => {
    const p = follow();
    if (p) g.position.set(p.x, 0, p.z);
    const f = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
    bands.forEach((b, i) => {
      const u = easeOut(Math.min(1, Math.max(0, k * 6 - i * 0.12)));
      b.scale.setScalar(Math.max(0.01, (1.7 - 0.7 * u) * f));
      b.visible = u > 0;
    });
    w.scale.setScalar(1.7 * easeOut(Math.min(1, k * 5)));
    w.material.opacity = 0.9 * f;
  });
  E.fx.burst(x, 0.9, z, { n: 14, speed: 2.4, up: 1.8, life: 0.6, size: 0.16, colors: [0xffffff, 0xe0dcf0], drag: 2 });
}

/** Костяная рука, скребущая воздух из могилы. */
function graveHand(E: Effects, x: number, z: number) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = R() * 6;
  const bone = toon(0xe0d8bc, { rough: 0.6, emissive: 0x1a6a48, emissiveIntensity: 0.3 });
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(G.capsule(0.045, 0.62), bone);
    m.position.set(0.05 * s, 0.3, 0);
    g.add(m);
  }
  const palm = new THREE.Mesh(G.box(0.22, 0.2, 0.08), bone);
  palm.position.y = 0.72;
  g.add(palm);
  const F: THREE.Group[] = [];
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Group();
    f.position.set((i - 2) * 0.055, 0.8, 0);
    f.rotation.z = -(i - 2) * 0.2;
    const a = new THREE.Mesh(G.capsule(0.024, 0.13), bone);
    a.position.y = 0.08;
    const t = new THREE.Group();
    t.position.y = 0.17;
    const b = new THREE.Mesh(G.capsule(0.02, 0.1), bone);
    b.position.y = 0.06;
    t.add(b);
    f.add(a, t);
    f.userData.t = t;
    g.add(f);
    F.push(f);
  }
  g.scale.setScalar(1.25);
  E.add(g, 1.5, (k) => {
    const up = k < 0.18 ? easeOut(k / 0.18) : k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
    g.position.y = -1.3 * (1 - up);
    g.rotation.x = Math.sin(k * 14) * 0.16;
    g.rotation.z = Math.cos(k * 11) * 0.14;
    F.forEach((f, i) => {
      const c = 0.35 + 0.35 * Math.sin(k * 20 + i * 0.5);
      f.rotation.x = c;
      (f.userData.t as THREE.Group).rotation.x = c * 1.3;
    });
  });
}

// ------------------------------------------------------------------ связки

export const COMBO_COLOR: Record<ComboId, number> = { shatter: 0x7adcff, steam: 0xd8f0f4, wildfire: 0xff8a24, arc: 0x6ab8ff, hunt: 0xff4a5a };

export function comboFx(E: Effects, k: ComboId, x: number, z: number) {
  const c = COMBO_COLOR[k];
  // Общая подпись всех связок: блик и расходящаяся волна цвета связки
  rim(E, x, z, 3.4, c, 0.5);
  E.star(x, 1.1, z, 0xffffff, 3.4, 0.24);
  E.light(x, 1.8, z, c, 40, 11, 0.45);
  E.flashScreen(0.1);
  E.rattle(0.4, x, z);
  if (k === 'shatter') {
    shards(E, x, z, { n: 20, color: 0xd8f6ff, glow: 0x3ab4ff, size: 0.17, speed: 8.5, up: 6.5, y: 1 });
    spikes(E, x, z, { r0: 0.7, r1: 2.4, n: 13, h: 1.3, color: 0xc8f0ff, glow: 0x2a9cf0, w: 0.2, lean: 0.75, dur: 0.75, ripple: 0.08 });
    E.stain(x, z, 3, 'ice', 1.4, 0.8);
    E.blast(x, 0.9, z, 1.3, 'frost', { n: 4, dur: 0.45, smoke: null });
    E.wall(x, z, 3, 1.3, 'ice', 0.45);
    E.fx.burst(x, 0.9, z, { n: 26, speed: 6, up: 3, life: 0.7, size: 0.32, shape: 'snow', colors: [0xffffff, 0x9fe8ff, 0x5ac0ff] });
  } else if (k === 'steam') {
    E.blast(x, 0.9, z, 2.1, 'frost', { n: 7, dur: 1.0, smoke: null, rise: 1.3 });
    mist(E, x, z, 4.2, [0xffffff, 0xe8f4f8, 0xd0e4ec], 24, 0.5, 0.6);
    E.wall(x, z, 3.5, 1.8, 0xd8eef6, 0.6);
    E.decal(frostTex(), x, z, 2.6, 0x8ac8e0, 0.9, { additive: false, opacity: 0.6 });
    E.fx.burst(x, 0.5, z, { n: 22, speed: 5, up: 6, life: 0.7, size: 0.2, colors: [0xff9a40, 0xffffff, 0x9fe0ff], gravity: 5 });
  } else if (k === 'wildfire') {
    E.swirl(x, z, { r: 2.6, h: 3.6, dur: 0.85, rate: 190, colors: [0xff6a18, 0xffb030, 0xff3a10, 0xffe080], size: 0.5, arms: 4, spin: 9 });
    E.blast(x, 0.9, z, 1.9, 'fire', { n: 7, dur: 0.8 });
    E.vortex(x, z, 3.2, 'fire', 0.9, { spin: 9, op: 0.95 });
    E.wall(x, z, 3.5, 2.4, 'fire', 0.6);
    E.decal(scorchTex(), x, z, 3, 0xffffff, 2, { additive: false, opacity: 0.8 });
    E.cracks(x, z, 2.8, 0xff6a18, 1);
  } else if (k === 'arc') {
    const c0 = new THREE.Vector3(x, 1.1, z);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + R() * 0.4;
      lightning(E, c0, new THREE.Vector3(x + Math.cos(a) * 3.6, 0.2 + R() * 1.4, z + Math.sin(a) * 3.6), 0x4a90ff, 0.95, 0.4);
    }
    E.flash(x, 1.1, z, 0x7ac4ff, 3, 0.25);
    E.blast(x, 1.1, z, 1.1, 'storm', { n: 4, dur: 0.4, smoke: null });
    E.stain(x, z, 2.8, 'storm', 0.6, 0.7);
    E.cracks(x, z, 2.6, 0x5ab0ff, 0.6);
    E.fx.burst(x, 1, z, { n: 22, speed: 7, up: 3, life: 0.4, size: 0.15, colors: [0xffffff, 0x9fd8ff], gravity: 6 });
  } else {
    claws(E, x, 1.1, z, 0.6, 0xff3048, 1.7);
    E.later(0.09, () => claws(E, x, 1.1, z, -0.8, 0xff7a6a, 1.7));
    E.blast(x, 1, z, 1.1, 'blood', { n: 4, dur: 0.45, smoke: null });
    E.emblem('wolf', x, 2.7, z, 'blood', 1.7, 0.7, { rise: 0.6 });
    E.fx.burst(x, 1, z, { n: 24, speed: 5, up: 3.5, life: 0.7, size: 0.24, shape: 'drop', colors: [0xff3048, 0xff8a7a, 0x8a0818], gravity: 9 });
  }
}

/** Кадры призрачного оружия: метеор-магнит стягивает кольца к центру. */
function inward(E: Effects, x: number, z: number, r: number, color: number, dur: number, n = 4) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(flatGeo, texMat(edgeTex(), color, 0, false));
    m.position.set(x, 0.09 + i * 0.01, z);
    const at = (i / n) * 0.7;
    E.add(m, dur, (k) => {
      const u = Math.max(0, Math.min(1, (k - at) / 0.3));
      m.scale.setScalar(Math.max(0.01, r * (1 - u * 0.95)));
      (m.material as THREE.MeshBasicMaterial).opacity = Math.sin(u * Math.PI) * 0.4;
    });
  }
  E.vortex(x, z, r, color, dur, { spin: 6, op: 0.75 });
  E.swirl(x, z, { r, h: 0.7, dur, rate: 70, colors: [color, 0xffffff], size: 0.18, spin: 5, inward: true });
}

/** Обработать эффект нового умения. false — не наш вид. */
export function powerFx(E: Effects, e: PowerEvent, ctx: PowerCtx): boolean {
  const { x, z } = e;
  const r = e.r ?? 2.5;
  const rot = e.rot ?? 0;
  const y0 = ctx.y ?? 1.2;
  const from = new THREE.Vector3(e.fx ?? x, y0, e.fz ?? z);
  switch (e.k) {
    // ------------------------------------------------ карточки
    case 'zap':
      lightning(E, from.setY(1.1), new THREE.Vector3(x, 1.0, z), 0x5a78ff, 1.0, 0.3);
      E.star(x, 1, z, 0xd8e0ff, 1.6, 0.18);
      E.fx.burst(x, 1, z, { n: 7, speed: 4, up: 1.5, life: 0.3, size: 0.14, colors: [0xffffff, 0xa8b8ff] });
      return true;
    case 'bolt':
      skyBolt(E, x, z, r);
      return true;
    case 'echo':
      // Умение снова готово: руны-кольца обегают героя
      E.ring(x, z, 1.7, 0xffd860, 0.5);
      E.ring(x, z, 1.2, 0xffffff, 0.5, 1.2, 1.4, 0.8);
      E.decal(runeTex(), x, z, 1.3, 0xffc040, 0.7, { spin: 6, grow: 0.2 });
      E.swirl(x, z, { r: 0.9, h: 2, dur: 0.5, rate: 70, colors: [0xffe080, 0xffffff], size: 0.17, follow: ctx.follow });
      return true;
    case 'icepop':
      E.flash(x, 0.9, z, 0x9fe8ff, r * 1.4, 0.24);
      E.star(x, 0.9, z, 0xffffff, r * 1.3, 0.2);
      E.ring(x, z, r * 1.1, 0x5ac0f0, 0.4);
      shards(E, x, z, { n: 13, color: 0xd8f6ff, glow: 0x3ab4ff, size: 0.12, speed: 7, up: 5 });
      E.decal(frostTex(), x, z, r, 0x6ac8f0, 0.9, { additive: false, opacity: 0.8 });
      E.fx.burst(x, 0.8, z, { n: 14, speed: 5, up: 2.5, life: 0.5, size: 0.17, colors: [0xffffff, 0x9fe8ff] });
      return true;
    case 'shade': {
      // Тень-двойник: тёмный силуэт дрожит на месте рывка
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rot;
      const m = toon(0xffffff, { vertexColors: true, emissive: 0x7a2ae0, emissiveIntensity: 0.35, transparent: true, opacity: 0.88 });
      g.add(new THREE.Mesh(shadeGeo(), m));
      g.add(glowSprite(0x8a3aff, 2.4, 0.3));
      E.add(g, 0.55, (k) => {
        const q = 1 + Math.sin(k * 60) * 0.05 * k + k * 0.12;
        g.scale.set(q, q, q);
        m.emissiveIntensity = 0.35 + k * k * 2.6;
      });
      inward(E, x, z, 1.8, 0x9a4aff, 0.55, 3);
      return true;
    }
    case 'darkpop':
      pop(E, x, z, r, DARK, { shake: 0.25 });
      E.cracks(x, z, r, 0x9a4aff, 0.8);
      E.pillar(x, z, r * 0.3, 3.6, 0x8a3aff, 0.45, 0xe8d0ff);
      return true;
    case 'brand':
      pop(E, x, z, r, { pal: 'raven', main: 0x4a86ff, hot: 0xcfe0ff, deep: 0x1a3a9a, shape: 'rune', ghost: true }, { scorch: false });
      E.decal(runeTex(), x, z, r * 0.8, 0x4a86ff, 0.6, { spin: 3 });
      return true;
    case 'clawring':
      for (let i = 0; i < 3; i++) E.arc(x, 0.75 + i * 0.22, z, rot + i * 0.2, { r: r * (1.0 - i * 0.07), w: 0.2, theta: 4.4, color: [0xff5a48, 0xffffff, 0xff8a6a][i], sweep: 5.5, dur: 0.38, tilt: (i - 1) * 0.1, op: 0.95, additive: i > 0 });
      E.ring(x, z, r * 1.05, 0xff6a50, 0.4);
      E.dust(x, z, 10);
      E.rattle(0.2, x, z);
      return true;
    case 'crush':
      E.slam(x, z, r);
      E.rockSpikes(x, z, r * 0.9, 8);
      E.star(x, 0.6, z, 0xfff0c0, 3, 0.25);
      return true;
    case 'moonray':
      moonRay(E, x, z, r);
      return true;
    case 'spikering':
      spikes(E, x, z, { r0: 5.4, r1: r * 0.97, n: 42, h: 1.7, color: 0x7a6654, glow: 0x5a2000, w: 0.3, lean: 0.45, dur: 1.3 });
      E.ring(x, z, r * 1.05, 0xd8b080, 0.6, 0.08, 0.6);
      E.wall(x, z, r, 1.4, 0xc8a070, 0.5, { from: 0.6 });
      for (let i = 0; i < 12; i++) E.dust(x + Math.cos((i / 12) * TAU) * r * 0.82, z + Math.sin((i / 12) * TAU) * r * 0.82, 2);
      E.rattle(0.55, x, z);
      return true;
    case 'gravity':
      inward(E, x, z, r, 0xff7a2a, 1.05, 5);
      return true;
    case 'magnet':
      inward(E, x, z, r, 0x4ab0ff, 0.8, 4);
      E.decal(swirlTex(), x, z, r, 0x4a9cff, 0.85, { additive: false, spin: 5, opacity: 0.55 });
      return true;
    case 'bomblet': {
      const b = new THREE.Group();
      b.add(new THREE.Mesh(G.sphere(0.17, 12, 10), toon(0x2a2a32, { metal: 0.4, rough: 0.4 })), glowSprite(0xffa030, 0.7, 0.8));
      lob(E, from.setY(0.6), x, z, 0.5, 2.6, b, (p) => E.fx.glow({ x: p.x, y: p.y, z: p.z, vy: 0.5, life: 0.35, size: 0.18, color: pick([0xffd060, 0xff8a30]) }));
      return true;
    }
    case 'wolfburst':
      pop(E, x, z, r, GHOST, { scorch: false, shake: 0.2 });
      E.pillar(x, z, r * 0.3, 3, 0x2ad8c0, 0.45, 0xe0fff8);
      E.decal(runeTex(), x, z, r, 0x2ad8c0, 0.6, { spin: 2 });
      return true;
    case 'titan':
      E.golemSlam(x, z, r);
      E.rockSpikes(x, z, r, 14);
      E.cracks(x, z, r, 0x4ae8d0, 0.9);
      E.wall(x, z, r, 1.2, 0xc8b090, 0.5);
      E.rattle(0.5, x, z);
      return true;
    case 'plandbig':
      E.pounceLand(x, z, r);
      E.rockSpikes(x, z, r, 14);
      E.wall(x, z, r * 1.1, 1.4, 0xd8c0a0, 0.45);
      E.rattle(0.55, x, z);
      return true;
    case 'arrowpop':
      pop(E, x, z, r, FIRE, { shake: 0.12 });
      return true;
    case 'rocketpop':
      pop(E, x, z, r, { pal: 'amber', main: 0xff8a20, hot: 0xffe080, deep: 0xff4a10 }, { shake: 0.22 });
      shards(E, x, z, { n: 5, color: 0x5a4a3a, size: 0.13, speed: 5, up: 5, round: true });
      return true;
    case 'lavapop':
      pop(E, x, z, r, FIRE, { shake: 0.12 });
      E.cracks(x, z, r * 0.9, 0xff6a18, 0.9);
      shards(E, x, z, { n: 5, color: 0x3a2a24, glow: 0xff4a10, size: 0.11, speed: 4.5, up: 5, round: true });
      return true;
    case 'trapsnap':
      pop(E, x, z, r, FIRE, { shake: 0.25 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        E.fx.glow({ x: x + Math.cos(a) * 0.6, y: 0.4, z: z + Math.sin(a) * 0.6, vx: Math.cos(a) * 7, vy: 2, vz: Math.sin(a) * 7, life: 0.35, size: 0.14, color: 0xffffff, gravity: 6 });
      }
      return true;

    // ------------------------------------------------ умения путей
    case 'judge':
      judgement(E, x, z, r);
      return true;
    case 'bloodstorm':
      bloodStorm(E, r, ctx.follow, x, z);
      E.wall(x, z, r * 1.25, 2.2, 0xe02a18, 0.6);
      rim(E, x, z, r * 1.5, 0xff3a20, 0.6);
      E.pillar(x, z, 0.9, 5, 0xe02010, 0.6, 0xffc0a0);
      E.cracks(x, z, r, 0xff2a10, 1.2);
      E.light(x, 1.6, z, 0xff3a20, 30, 9, 0.5);
      E.rattle(0.35, x, z);
      return true;
    case 'phoenix': {
      const [s, c] = [Math.sin(rot), Math.cos(rot)];
      E.blast(x + s * 0.6, 1.1, z + c * 0.6, 1.5, 'fire', { n: 6, dur: 0.6 });
      E.wall(x, z, 2.8, 2, 'fire', 0.5);
      E.vortex(x, z, 2.6, 'fire', 0.8, { spin: 7, op: 0.9 });
      E.star(x + s, 1.7, z + c, 0xfff0b0, 3.4, 0.24);
      E.swirl(x, z, { r: 1.6, h: 3, dur: 0.5, rate: 160, colors: [0xff6a18, 0xffc040, 0xff3a10], size: 0.42, spin: 9 });
      E.dashTrail(x, z, rot, 14, 1.4, (px, pz) => {
        const o = (R() - 0.5) * 2;
        E.fx.glow({ x: px + c * o, y: 0.15, z: pz - s * o, vy: 1.4 + R() * 1.6, life: 0.6 + R() * 0.5, size: 0.42, grow: -0.5, color: pick([0xff6a18, 0xffb030, 0xff3a10]) });
      });
      E.light(x, 2, z, 0xff8a30, 40, 12, 0.5);
      E.rattle(0.3, x, z);
      return true;
    }
    case 'phoenixend':
      E.explosion(x, z, r);
      E.pillar(x, z, r * 0.4, 9, 'fire', 0.8, 0xfff0b0);
      E.swirl(x, z, { r: r * 0.7, h: 5, dur: 0.8, rate: 150, colors: [0xff6a18, 0xffc040, 0xffe8a0], size: 0.45, spin: 8 });
      E.wall(x, z, r * 1.2, 2.6, 0xff8a20, 0.6);
      E.star(x, 1.6, z, 0xffffff, 6, 0.35);
      E.rattle(0.55, x, z);
      return true;
    case 'draw': {
      // Лук натянут: свет стекается к стреле, по земле — тонкая нить прицела
      const [s, c] = [Math.sin(rot), Math.cos(rot)];
      const line = new THREE.Mesh(trailGeo, texMat(trailTex(), 0xffe080, 0));
      line.position.set(x + s * 0.8, 0.12, z + c * 0.8);
      line.rotation.y = rot + Math.PI;
      line.scale.set(0.35, 1, r);
      E.add(line, 0.6, (k) => ((line.material as THREE.MeshBasicMaterial).opacity = 0.35 + k * 0.65));
      const g = new THREE.Group();
      const core = glowSprite(0xffe890, 1, 0.9);
      const st = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      g.add(core, st);
      g.position.set(x + s * 0.7, 1.3, z + c * 0.7);
      E.add(g, 0.6, (k, dt) => {
        core.scale.setScalar(0.5 + k * 2);
        st.scale.setScalar(0.6 + k * 3.4);
        st.material.rotation += dt * 5;
        for (let i = 0; i < 2; i++) {
          const a = R() * TAU;
          const h = (R() - 0.3) * 1.6;
          E.fx.glow({ x: g.position.x + Math.cos(a) * 1.7, y: 1.3 + h, z: g.position.z + Math.sin(a) * 1.7, vx: -Math.cos(a) * 5, vy: -h * 3, vz: -Math.sin(a) * 5, life: 0.32, size: 0.2, color: pick([0xffe080, 0xffffff, 0xc8f06a]) });
        }
      });
      E.sigil('archer', x, z, 1.8, 0xe0a820, 0.8, { spin: 3 });
      return true;
    }
    case 'dawnshot': {
      const [s, c] = [Math.sin(rot), Math.cos(rot)];
      // Полоса рассвета остаётся в воздухе и на земле
      for (const [col, w, y, op, dur, add] of [[0xffb020, 2.0, 0.1, 0.75, 0.8, false], [0xffe070, 1.5, 1.25, 0.8, 0.5, true], [0xffffff, 0.45, 1.27, 1, 0.4, true]] as const) {
        const m = new THREE.Mesh(trailGeo, texMat(softTex(), col, op * 0.7, add));
        m.position.set(x + s * r, y, z + c * r);
        m.rotation.y = rot;
        E.add(m, dur, (k) => {
          m.scale.set(w * (1 - k * 0.6), 1, r * 1.06);
          (m.material as THREE.MeshBasicMaterial).opacity = op * Math.pow(1 - k, 1.3);
        });
      }
      for (let i = 0; i < 4; i++) {
        // Кольца воздуха вдоль полёта
        const d = 1.6 + i * 2.6;
        const m = new THREE.Mesh(flatGeo, texMat(ringTex(), i % 2 ? 0xffffff : 0xffd860, 0));
        m.position.set(x + s * d, 1.25, z + c * d);
        m.rotation.set(Math.PI / 2, 0, -rot, 'YXZ');
        m.rotation.y = rot;
        m.rotation.z = 0;
        E.add(m, 0.35 + i * 0.05, (k) => {
          m.scale.setScalar(0.4 + easeOut(k) * (1.9 - i * 0.2));
          (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
        });
      }
      E.jet(x + s * 0.6, 1.25, z + c * 0.6, rot, r * 1.5, 2.6, 'gold', 0.6);
      E.star(x + s, 1.3, z + c, 0xffffff, 4, 0.24);
      E.emblem('bow', x, 3.2, z, 'gold', 2.2, 0.8, { rise: 0.8 });
      E.wall(x, z, 2.4, 1.2, 'gold', 0.4);
      E.light(x + s * 2, 1.6, z + c * 2, 0xffe080, 50, 13, 0.4);
      E.fx.burst(x + s, 1.2, z + c, { n: 26, speed: 6, up: 2.5, life: 0.6, size: 0.19, colors: [0xffe080, 0xffffff, 0xc8f06a], drag: 2 });
      E.flashScreen(0.14);
      E.rattle(0.35, x, z);
      return true;
    }
    case 'wildhunt':
      for (let i = 0; i < 2; i++) E.wall(x, z, 4.5, 1.5, 'spirit', 0.75, { delay: i * 0.18 });
      rim(E, x, z, 5, 0x1fb8a8, 0.8);
      E.pillar(x, z, 0.9, 5, 'spirit', 0.6, 0xe0fff8);
      E.emblem('wolf', x, 3.4, z, 'spirit', 3.2, 1.2, { rise: 0.8 });
      E.vortex(x, z, 3.6, 'spirit', 1.1, { spin: 6, op: 0.9 });
      E.sigil('summoner', x, z, 2.8, 0x2ad8c0, 1.1, { spin: 2 });
      E.fx.burst(x, 0.8, z, { n: 22, speed: 4, up: 3, life: 1, size: 0.34, shape: 'wisp', colors: [0x8af0e0, 0xc8fff4, 0x4ac8c0], drag: 1.4 });
      return true;
    case 'bloodmark': {
      const m = new THREE.Mesh(flatGeo, texMat(edgeTex(), 0xe01a30, 0, false));
      m.position.set(x, 0.09, z);
      E.add(m, 1.5, (k) => {
        m.scale.setScalar(r * (k < 0.12 ? easeOut(k / 0.12) : 1));
        (m.material as THREE.MeshBasicMaterial).opacity = 0.32 * (1 - k * k);
      });
      E.pillar(x, z, 0.8, 4.5, 'blood', 0.45, 0xffb0b0);
      E.vortex(x, z, r * 0.8, 'blood', 1.1, { spin: 7, op: 0.9 });
      E.sigil('werewolf', x, z, 2.4, 0xd01028, 1.1, { spin: 2 });
      E.emblem('wolf', x, 3.2, z, 'blood', 2.8, 1.0, { rise: 0.6 });
      E.light(x, 1.6, z, 0xff2a40, 26, 9, 0.4);
      return true;
    }
    case 'massacre': {
      // Рывок к жертве: кровавый росчерк и когти крест-накрест
      const a = from.setY(0.9);
      const d = Math.hypot(x - a.x, z - a.z);
      const yaw = Math.atan2(x - a.x, z - a.z);
      for (const [c, w, op, add] of [[0xc01024, 1.4, 0.8, false], [0xff6a70, 0.5, 1, true]] as const) {
        const m = new THREE.Mesh(trailGeo, texMat(trailTex(), c, op, add));
        m.position.set(x, 0.9, z);
        m.rotation.y = yaw;
        m.scale.set(w, 1, d + 0.6);
        E.add(m, 0.32, (k) => {
          m.scale.x = w * (1 - k);
          (m.material as THREE.MeshBasicMaterial).opacity = op * (1 - k);
        });
      }
      claws(E, x, 1.05, z, rot, 0xff3048, 1.25);
      claws(E, x, 1.05, z, rot + 1.2, 0xffa0a0, 1);
      E.star(x, 1, z, 0xffffff, 2.4, 0.18);
      E.ring(x, z, 1.7, 0xd01a30, 0.35);
      E.fx.burst(x, 1, z, { n: 13, speed: 5, up: 3, life: 0.5, size: 0.17, colors: [0xff3048, 0xa00a1c, 0xffa090], gravity: 9 });
      E.light(x, 1.4, z, 0xff3048, 12, 6, 0.18);
      return true;
    }
    case 'barrage':
      // Ракеты уходят в небо одна за другой
      for (let i = 0; i < 12; i++) {
        E.later(0.02 + i * 0.05, () => {
          const p = ctx.follow() ?? new THREE.Vector3(x, 0, z);
          const a = (i % 3) - 1;
          const m = new THREE.Group();
          const s = glowSprite(0xffb040, 1.2, 0.95);
          const t = flow(trailGeo, { shape: SHAPE.trail, pal: 'fire', rep: [0.5, 0.5], flow: [0.03, -2], soft: 0.22, add: 0.8, a: 1, erode: 0.1 });
          t.scale.set(0.9, 1, 3);
          t.rotation.x = -Math.PI / 2;
          m.add(s, t);
          const [bx, bz] = [p.x - Math.sin(rot) * 0.3 + Math.cos(rot) * a * 0.35, p.z - Math.cos(rot) * 0.3 - Math.sin(rot) * a * 0.35];
          E.add(m, 0.55, (k) => {
            m.position.set(bx + Math.sin(rot) * k * k * 2.5 + a * k * 0.6, 1.5 + k * k * 13 + k * 2, bz + Math.cos(rot) * k * k * 2.5);
            E.fx.puff({ x: m.position.x, y: m.position.y - 0.5, z: m.position.z, vy: -0.6, life: 0.9, size: 0.4, grow: 1, color: 0xd8d0c4, alpha: 0.6 });
          });
          E.fx.burst(bx, 1.5, bz, { n: 4, speed: 2.4, up: 0.4, life: 0.3, size: 0.24, colors: [0xffd060, 0xff8a30] });
        });
      }
      E.light(x, 2, z, 0xffa040, 22, 8, 0.8);
      mist(E, x, z, 2, [0xf0ece4, 0xdcd4c8], 12, 0.4);
      return true;
    case 'riftend':
      pop(E, x, z, r, DARK, { shake: 0.6 });
      E.pillar(x, z, r * 0.35, 8, 'arcane', 0.6, 0xf0e0ff);
      E.wall(x, z, r * 1.2, 2.4, 'shadow', 0.55);
      E.vortex(x, z, r * 1.1, 'arcane', 0.9, { out: true, spin: 9 });
      E.cracks(x, z, r * 1.1, 0xa45bff, 1.2);
      E.star(x, 1.5, z, 0xffffff, 4, 0.24);
      shards(E, x, z, { n: 12, color: 0x3a2a4a, glow: 0x7a2ae0, size: 0.15, speed: 8, up: 6, round: true });
      E.flashScreen(0.14);
      return true;
    case 'grove':
      spikes(E, x, z, { r0: 1.6, r1: r * 0.95, n: 26, h: 1.2, color: 0x6a5034, w: 0.17, lean: -0.55, dur: 1.9, ripple: 0.25, sides: 6 });
      E.wall(x, z, r, 1.9, 'nature', 0.7);
      E.vortex(x, z, r, 'nature', 1.2, { out: true, spin: 4 });
      E.fx.burst(x, 0.5, z, { n: 30, speed: 6, up: 6, life: 1.3, size: 0.38, shape: 'leaf', colors: [0x8ae04a, 0xc8ff8a, 0x5ab83a], gravity: 5, drag: 1 });
      E.dust(x, z, 14);
      E.light(x, 2, z, 0x8aff5a, 26, 11, 0.5);
      E.rattle(0.4, x, z);
      return true;
    case 'lash':
      rootLash(E, from, x, z);
      return true;
    case 'volcano':
      E.quake(x, z, r);
      E.pillar(x, z, 1.1, 8, 'fire', 0.8, 0xffe0a0);
      E.blast(x, 2.6, z, 1.8, 'fire', { n: 7, dur: 1, rise: 1.6 });
      E.wall(x, z, r * 1.2, 1.8, 'lava', 0.6);
      E.fx.burst(x, 2.4, z, { n: 34, speed: 5, up: 11, life: 1.2, size: 0.32, colors: [0xffd060, 0xff7a20, 0xff3a10], gravity: 12 });
      E.light(x, 3, z, 0xff7a20, 50, 14, 0.7);
      return true;
    case 'lavalob': {
      const b = new THREE.Group();
      b.add(new THREE.Mesh(G.dodeca(0.27), toon(0x3a2420, { emissive: 0xff5a10, emissiveIntensity: 1.1 })), glowSprite(0xff7a20, 1.5, 0.85));
      lob(E, from.setY(3), x, z, 0.7, 2.8, b, (p) => {
        E.fx.glow({ x: p.x, y: p.y, z: p.z, vx: R() - 0.5, vy: R(), vz: R() - 0.5, life: 0.45, size: 0.42, grow: -0.6, color: pick([0xff6a18, 0xffc040]) });
      });
      return true;
    }

    // ------------------------------------------------ боссы
    case 'webshot': {
      const b = new THREE.Group();
      const silk = toon(0xf4f2fa, { rough: 0.7, emissive: 0x8a80a8, emissiveIntensity: 0.3 });
      const ball = new THREE.Mesh(G.sphere(0.3, 14, 10), silk);
      b.add(ball);
      for (let i = 0; i < 5; i++) {
        const t = new THREE.Mesh(G.torus(0.31, 0.022, TAU, 5, 22), silk);
        t.rotation.set(i * 1.3, i * 0.9, 0);
        b.add(t);
      }
      const dx = x - from.x;
      const dz = z - from.z;
      lob(E, from, x, z, 0.8, 3.4, b, (p) => {
        E.fx.glow({ x: p.x, y: p.y, z: p.z, vx: dx * 0.1, vy: -0.4, vz: dz * 0.1, life: 0.5, size: 0.22, grow: -0.2, color: pick([0xffffff, 0xd8d0f0]) });
      });
      // Нить тянется от брюшка
      const th = new THREE.Mesh(trailGeo, texMat(trailTex(), 0xf0eef8, 0.7, false));
      E.add(th, 0.8, (k) => {
        th.position.copy(b.position);
        th.lookAt(b.position.x * 2 - from.x, b.position.y * 2 - from.y, b.position.z * 2 - from.z);
        th.scale.set(0.16, 1, b.position.distanceTo(from) * Math.min(1, 1.4 - k));
        (th.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - k);
      });
      E.fx.burst(from.x, from.y, from.z, { n: 8, speed: 2.4, up: 1.6, life: 0.4, size: 0.18, colors: [0xffffff, 0xd8d0f0] });
      return true;
    }
    case 'webbed':
      wrapWeb(E, x, z, ctx.follow);
      return true;
    case 'webburn':
      E.swirl(x, z, { r: r * 0.8, h: 1.8, dur: 0.6, rate: 130, colors: [0xff7a20, 0xffc040, 0xff4a10], size: 0.36, spin: 5 });
      E.ring(x, z, r, 0xff8a30, 0.5);
      E.flashDisc(x, z, r, 0xff8a30, 0.5);
      E.decal(webTex(), x, z, r, 0x2a1a14, 1.2, { additive: false, grow: 0, opacity: 0.8 });
      return true;
    case 'spiderland':
      pound(E, x, z, r, 0xb05aff);
      E.wall(x, z, r * 1.2, 1.6, 0x9a7ad0, 0.5);
      E.cracks(x, z, r, 0xb05aff, 1.1);
      E.decal(webTex(), x, z, r * 1.25, 0xf4f0ff, 1.6, { additive: false, grow: 0.06, opacity: 0.8 });
      shards(E, x, z, { n: 12, color: 0x5a4c48, size: 0.17, speed: 7, up: 6, round: true });
      mist(E, x, z, r, [0xb0a490, 0xc8bca8], 16, 0.45);
      E.light(x, 1.4, z, 0xb070ff, 24, 11, 0.4);
      E.rattle(0.9, x, z);
      return true;
    case 'hatch':
      E.flash(x, 0.7, z, 0xff9ae0, 2.4, 0.3);
      E.ring(x, z, 1.8, 0xd060c0, 0.4);
      shards(E, x, z, { n: 7, color: 0xa06aa8, size: 0.12, speed: 4.5, up: 4.5, y: 0.5, round: true });
      E.fx.burst(x, 0.6, z, { n: 16, speed: 3.8, up: 4, life: 0.7, size: 0.23, colors: [0xffa8e8, 0xd870c0, 0xf8e0ff], gravity: 10 }, false);
      E.decal(softTex(), x, z, 1.1, 0xc060b0, 2.2, { additive: false, opacity: 0.55, grow: 0.06 });
      return true;
    case 'mist':
      E.swirl(x, z, { r: 1.5, h: 3.4, dur: 0.6, rate: 130, colors: [0x2ad890, 0x9affd0, 0x0a7a50], size: 0.36, spin: 8 });
      E.swirl(x, z, { r: 1.3, h: 2.2, dur: 0.5, rate: 44, colors: [0x0e1a16, 0x1a2a24], size: 0.9, spin: -5, smoke: true });
      mist(E, x, z, 2.6, [0x16241e, 0x24382e], 16, 0.55);
      E.decal(runeTex(), x, z, 1.9, 0x1fd088, 0.9, { spin: 5, additive: false });
      E.ring(x, z, 2.6, 0x1fb878, 0.5);
      E.light(x, 1.6, z, 0x3affa0, 18, 8, 0.4);
      return true;
    case 'ritebreak':
      E.flash(x, 1.8, z, 0x9affd0, 4.5, 0.35);
      E.star(x, 1.8, z, 0xffffff, 5, 0.3);
      rim(E, x, z, r * 1.8, 0x3affa0, 0.6);
      E.wall(x, z, r * 1.3, 1.8, 0x1fd088, 0.5);
      shards(E, x, z, { n: 14, color: 0xa8ffd8, glow: 0x1fd088, size: 0.13, speed: 7, up: 5, y: 1.6 });
      E.fx.burst(x, 1.8, z, { n: 30, speed: 7, up: 3, life: 0.8, size: 0.26, colors: [0x3affa0, 0xffffff, 0x0a8a58], drag: 1.4 });
      E.rattle(0.4, x, z);
      return true;
    case 'arise':
      soulStream(E, from, new THREE.Vector3(x, 0.4, z), [0x7affc0, 0x1fd088, 0xe0fff0]);
      E.later(0.45, () => {
        graveHand(E, x, z);
        E.pillar(x, z, 0.55, 3.6, 0x1fd088, 0.8, 0xc8ffe8);
        E.decal(runeTex(), x, z, 1.3, 0x1fd088, 1.1, { spin: 2, additive: false });
        E.cracks(x, z, 1.2, 0x2ad890, 1.2);
        E.fx.burst(x, 0.2, z, { n: 12, speed: 2.4, up: 4.5, life: 0.8, size: 0.24, colors: [0x5a4a38, 0x7a6a50], gravity: 12 }, false);
      });
      return true;
    case 'raisedead':
      E.wall(x, z, r * 1.5, 3.2, 0x1fd088, 0.8);
      E.wall(x, z, r, 2.2, 0x9affd0, 0.6, { delay: 0.12 });
      rim(E, x, z, r * 2, 0x1fd088, 0.9);
      rim(E, x, z, r * 1.3, 0xc8ffe8, 0.6);
      E.pillar(x, z, 1.2, 10, 0x1fd088, 0.9, 0xd8ffee);
      E.decal(runeTex(), x, z, r, 0x1fd088, 1.6, { spin: 1.4, additive: false });
      E.swirl(x, z, { r: 2.4, h: 4, dur: 0.9, rate: 130, colors: [0x2ad890, 0xc8ffe8, 0x0a8a58], size: 0.36, spin: 7 });
      E.light(x, 3, z, 0x3affa0, 50, 16, 0.8);
      E.flashScreen(0.12);
      E.rattle(0.7, x, z);
      return true;
    case 'bones':
      spikes(E, x, z, { r0: 0, r1: r * 0.92, n: 15, h: 1.9, color: 0xe6dec2, glow: 0x1a6a48, w: 0.17, lean: 0.5, dur: 1.25, sides: 7 });
      E.wall(x, z, r * 1.05, 1.4, 0x1fd088, 0.4);
      E.ring(x, z, r * 1.15, 0x9affd0, 0.4);
      E.fx.burst(x, 0.3, z, { n: 14, speed: 3.4, up: 6, life: 0.7, size: 0.22, colors: [0xe6dec2, 0x8a7a60], gravity: 13 }, false);
      E.light(x, 1.2, z, 0x3affa0, 14, 6, 0.3);
      E.rattle(0.25, x, z);
      return true;
    case 'dawnland':
      pound(E, x, z, r, 0xff9a30);
      E.explosion(x, z, r * 0.75);
      E.decal(sigilTex(), x, z, r * 1.2, 0xff9a20, 1.1, { additive: false, spin: 0.8 });
      E.wall(x, z, r * 1.25, 2.2, 0xffa030, 0.6);
      E.pillar(x, z, r * 0.26, 6, 0xffa020, 0.55, 0xfff0c0);
      E.star(x, 0.9, z, 0xffffff, 5, 0.3);
      shards(E, x, z, { n: 10, color: 0x6a5a4a, size: 0.18, speed: 7, up: 6, round: true });
      E.rattle(0.8, x, z);
      return true;
    case 'duskland':
      pound(E, x, z, r, 0x8a6aff);
      E.decal(frostTex(), x, z, r * 1.2, 0x7a6af0, 1.4, { additive: false });
      E.wall(x, z, r * 1.25, 2.2, 0x7a5cff, 0.6);
      spikes(E, x, z, { r0: 1.2, r1: r * 0.9, n: 14, h: 1.3, color: 0xb8a8ff, glow: 0x5a3af0, w: 0.17, lean: 0.75, dur: 0.95, ripple: 0.1 });
      E.pillar(x, z, r * 0.26, 6, 0x7a5cff, 0.55, 0xf0e8ff);
      E.star(x, 0.9, z, 0xffffff, 5, 0.3);
      E.fx.burst(x, 0.6, z, { n: 24, speed: 7, up: 3.5, life: 0.7, size: 0.2, colors: [0xc8b0ff, 0xffffff, 0x7a5cff] });
      E.light(x, 1.6, z, 0x8a6aff, 30, 11, 0.4);
      E.rattle(0.8, x, z);
      return true;
    case 'twindown':
      E.star(x, 1.6, z, 0xffffff, 5, 0.3);
      rim(E, x, z, 4, 0xffe0a0, 0.7);
      E.wall(x, z, 3, 1.2, 0xd8c8a0, 0.5);
      E.dust(x, z, 16);
      E.fx.burst(x, 1.4, z, { n: 26, speed: 6, up: 4, life: 0.6, size: 0.17, colors: [0xffe0a0, 0xffffff, 0xffa040], gravity: 10 });
      E.rattle(0.5, x, z);
      return true;
    case 'oath': {
      // Клятва: луч от брата, столп света — павший встаёт
      const a = from.setY(2);
      const b = new THREE.Vector3(x, 1.6, z);
      lightning(E, a, b, 0xffc860, 0.8, 0.6, 0xfff8e0);
      soulStream(E, a, b, [0xffd860, 0xb89aff, 0xffffff], 0.5);
      E.pillar(x, z, 1.3, 10, 0xffb830, 0.9, 0xffffff);
      E.wall(x, z, 4.5, 2.4, 0xffc040, 0.7);
      rim(E, x, z, 5.5, 0x9a7aff, 0.8);
      E.decal(sigilTex(), x, z, 3.2, 0xffb020, 1.4, { additive: false, spin: 1.2 });
      E.swirl(x, z, { r: 1.7, h: 4, dur: 0.9, rate: 110, colors: [0xffd860, 0xffffff, 0xb89aff], size: 0.3, spin: 7 });
      E.light(x, 2.6, z, 0xffd070, 50, 14, 0.7);
      E.flashScreen(0.16);
      E.rattle(0.6, x, z);
      return true;
    }
  }
  return false;
}

/** Состояния от карточек и путей — каждый кадр, вместе с aura(). st — флаги героя. */
export function powerAura(E: Effects, st: string, x: number, z: number, dt: number) {
  const n = (rate: number) => R() < rate * dt * E.fx.density;
  if (st.includes('o') && n(26)) {
    const a = R() * TAU;
    E.fx.glow({ x: x + Math.cos(a) * 0.5, y: 0.2 + R(), z: z + Math.sin(a) * 0.5, vy: 2 + R() * 2, life: 0.5, size: 0.3, grow: -0.4, color: pick([0xff3018, 0xff7a30, 0xa00808]) });
  }
}

/** Состояния мобов: кровь, яд, уязвимость, поднятый мертвец. h — рост. */
export function mobAura(E: Effects, st: string, x: number, z: number, r: number, h: number, dt: number) {
  const n = (rate: number) => R() < rate * dt * E.fx.density;
  const a = R() * TAU;
  const [px, pz] = [x + Math.cos(a) * r * 0.8, z + Math.sin(a) * r * 0.8];
  if (st.includes('e') && n(7)) E.fx.puff({ x: px, y: h * (0.3 + R() * 0.4), z: pz, vy: -0.5, life: 0.6, size: 0.14, color: pick([0xb00c18, 0xd82030]), alpha: 0.95, gravity: 7 });
  if (st.includes('o') && n(9)) E.fx.glow({ x: px, y: h * (0.2 + R() * 0.6), z: pz, vy: 0.9, life: 0.8, size: 0.2, grow: 0.12, color: pick([0x8aff4a, 0x4ac83a, 0xc8ff7a]) });
  if (st.includes('v') && n(6)) E.fx.glow({ x: px, y: h + 0.2, z: pz, vy: -0.7, life: 0.7, size: 0.19, color: pick([0xb05aff, 0xff5ad0]) });
  if (st.includes('z') && n(12)) E.fx.glow({ x: px, y: h * R(), z: pz, vy: 1.3, life: 0.7, size: 0.24, grow: -0.2, color: pick([0x2ad890, 0x9affd0, 0x0a8a58]) });
}

/** Попадания новых снарядов: [цвет, второй цвет, размер]. */
export const POWER_HIT: Record<string, [number, number, number, PalId]> = {
  steel: [0xbfe4ff, 0x4aa8ff, 1.6, 'steel'],
  dark: [0xc090ff, 0x7a2ae0, 1.6, 'shadow'],
  phoenix: [0xffc040, 0xff5a14, 2.4, 'fire'],
  dawnarrow: [0xffe880, 0xffffff, 3.2, 'gold'],
  dawn: [0xffe880, 0xffffff, 3.2, 'gold'],
  hunt: [0x9affe8, 0x2ad8c0, 2, 'spirit'],
  rocket: [0xffc050, 0xff6a18, 1.8, 'amber'],
  blastarrow: [0xffc050, 0xff6a18, 1.8, 'amber'],
  firelet: [0xffa040, 0xff4a10, 1.4, 'fire'],
  gbolt: [0x7affc0, 0x0fa868, 1.7, 'spirit'],
  skull: [0x9affd0, 0x0fa868, 2.2, 'spirit'],
  crescent: [0xc8b0ff, 0x6a4af0, 2.2, 'arcane'],
};
export function powerHit(E: Effects, x: number, z: number, k: string): boolean {
  const c = POWER_HIT[k];
  if (!c) return false;
  E.flash(x, 1, z, c[0], c[2] * 0.8, 0.18);
  E.star(x, 1, z, c[0], c[2], 0.18);
  E.blast(x, 1, z, c[2] * 0.36, c[3], { n: 3, dur: 0.34, smoke: null });
  E.fx.burst(x, 1, z, { n: 11, speed: 4, up: 2, life: 0.4, size: 0.2, colors: [c[0], c[1], 0xffffff] });
  if (k === 'skull' || k === 'gbolt') E.fx.burst(x, 1, z, { n: 5, speed: 2, up: 1.5, life: 0.7, size: 0.5, grow: 0.7, colors: [SOUL.smoke], alpha: 0.4 }, false);
  return true;
}

/** Награда за босса и вид его гибели. */
export function bossDeath(E: Effects, k: string, x: number, z: number): boolean {
  const D: Record<string, { main: number; hot: number; deep: number; smoke?: number }> = {
    spider: { main: 0xa050e0, hot: 0xe8b0ff, deep: 0x5a1a8a, smoke: 0x3a2a44 },
    necro: SOUL,
    dawn: { main: 0xffb020, hot: 0xfff0b0, deep: 0xff6a10, smoke: 0x6a5a48 },
    dusk: { main: 0x7a5cff, hot: 0xe0d4ff, deep: 0x3a20b0, smoke: 0x2a2444 },
  };
  if (k === 'spiderling' || k === 'egg') {
    const n = k === 'egg' ? 14 : 9;
    E.fx.burst(x, 0.4, z, { n, speed: 3, up: 3, life: 0.6, size: 0.2, colors: k === 'egg' ? [0xffa8e8, 0xc870c0] : [0xb070e0, 0x5a3a78], gravity: 10 }, false);
    if (k === 'egg') E.ring(x, z, 1.4, 0xe080d0, 0.35);
    return true;
  }
  const c = D[k];
  if (!c) return false;
  E.flash(x, 1.6, z, c.hot, 5, 0.4);
  E.star(x, 1.6, z, 0xffffff, 7, 0.4);
  rim(E, x, z, 7, c.main, 1.1);
  E.wall(x, z, 5, 2.6, c.main, 0.8);
  E.pillar(x, z, 1.1, 9, c.main, 1.1, 0xffffff);
  E.swirl(x, z, { r: 2, h: 4, dur: 1.2, rate: 110, colors: [c.main, c.hot, c.deep], size: 0.32, spin: 6 });
  E.fx.burst(x, 1.4, z, { n: 40, speed: 7, up: 6, life: 1.1, size: 0.26, colors: [c.main, c.hot, c.deep], gravity: 6 });
  E.light(x, 2.5, z, c.main, 60, 16, 0.9);
  E.flashScreen(0.18);
  E.rattle(0.9, x, z);
  return true;
}
