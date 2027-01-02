import * as THREE from 'three';
import { FLASK_AIR, REACTION_N, REACTION_STEP, reactionSpot, type ZoneSnap } from '@game/shared';
import { DETAIL } from './detail';
import type { Effects } from './effects';
import { SHAPE, flow, type FlowMesh, type PalId } from './flow';
import { lathe, tube, type Pt } from './forge';
import { easeOut, flatGeo, glowSprite, texMat, trailGeo } from './fxkit';
import { form, painted, type Daub, type V3 } from './lookkit';
import type { Particles } from './particles';
import { powerFx, type PowerCtx } from './powerfx';
import { softTex } from './textures';
import { G, toon } from './toon';
import { EU, M4, Q, R, S3, TAU, V, border, clamp01, many, pick, put, smooth, type FxZone, type Rate } from './umbrakit';
import type { FxProj } from './umbrafx';

/**
 * Умения алхимика: плеск эликсира, фиал жизни, едкая склянка, панацея, источник и цепная реакция. Главное в них — настоящая
 * жидкость: склянка летит по дуге, бьётся, и поднимается корона брызг. Снаряды и зоны отсюда берёт powers.ts, разовые эффекты —
 * powerfx.ts. Сроки — из shared/src/sim/alchemist.ts.
 */

const MINT = [0x6ff0bc, 0xd8ffe8, 0xffe9a0] as const;
const LIME = [0xc8f030, 0x8ab80c, 0xf8ffb0] as const;
const AQUA = [0x66d8f4, 0xe8fdff, 0xa8f0e0] as const;

/** Чем налиты склянки: мята — лечит, лайм — ест, дальше пять реагентов цепной реакции. */
interface Brew { pal: PalId; body: number; glow: number; motes: readonly number[] }
const BREW: Record<string, Brew> = {
  life: { pal: 'elixir', body: 0x3ecf98, glow: 0x1ea070, motes: MINT },
  acid: { pal: 'acid', body: 0xb0d814, glow: 0x6a8a04, motes: LIME },
  water: { pal: 'spring', body: 0x4ac4e8, glow: 0x1a7aa8, motes: AQUA },
  fire: { pal: 'fire', body: 0xff6a1c, glow: 0xc83a04, motes: [0xff8a30, 0xffd060, 0xff5a10] },
  ice: { pal: 'ice', body: 0x8adcff, glow: 0x2a8ac8, motes: [0xbdeeff, 0xffffff, 0x7accff] },
  spark: { pal: 'storm', body: 0x6a8aff, glow: 0x3048d8, motes: [0x9ab0ff, 0xffffff, 0x5a7aff] },
  gold: { pal: 'gold', body: 0xffc638, glow: 0xb87808, motes: [0xffd84a, 0xfff4c0, 0x6ff0bc] },
};
/** Порядок склянок цепной реакции. */
const CHAIN = ['fire', 'ice', 'spark', 'acid', 'gold'] as const;

// ================================================================ склянки

const ROUND: Pt[] = [[0, 0], [0.1, 0.004], [0.2, 0.05], [0.265, 0.14], [0.27, 0.24], [0.21, 0.35], [0.1, 0.42], [0.075, 0.47]];
const CONE: Pt[] = [[0, 0], [0.24, 0.004], [0.28, 0.04], [0.26, 0.1], [0.16, 0.3], [0.085, 0.42], [0.075, 0.47]];
const TALL: Pt[] = [[0, 0], [0.12, 0.004], [0.16, 0.04], [0.165, 0.34], [0.12, 0.42], [0.07, 0.47]];
const SHAPES: Record<string, Pt[]> = { life: ROUND, acid: CONE, water: ROUND, fire: ROUND, ice: TALL, spark: TALL, gold: ROUND };

/** Склянка высотой около 0,6: цветная жидкость, светлое стекло над ней, горлышко с кольцом и пробка. Дно — в нуле. */
const flaskGeo = (id: string) =>
  form(`alFlask|${id}`, () => {
    const prof = SHAPES[id];
    const top = prof[prof.length - 1];
    const b = BREW[id];
    const fill = prof.filter((q) => q[1] <= 0.36);
    const last = fill[fill.length - 1];
    const l: Daub[] = [
      [lathe(`alFill|${id}`, [...fill, [0, last[1]]], 18), b.body],
      [lathe(`alGlass|${id}`, [[last[0], last[1]], top, [0.072, 0.55], [0.095, 0.565], [0.095, 0.585], [0.06, 0.59]], 18), 0xe6fbf4],
      [G.cyl(0.062, 0.056, 0.1, 10), 0xa8743e, [0, 0.62, 0]],
      [G.torus(0.082, 0.014, TAU, 6, 16), 0xd8a440, [0, 0.49, 0], [Math.PI / 2, 0, 0]],
    ];
    // Блик на стекле и поясок из проволоки
    for (const [a, y] of [[0.6, 0.26], [0.75, 0.31]] as const) l.push([G.sphere(0.03, 6, 5), 0xffffff, [Math.sin(a) * 0.235, y, Math.cos(a) * 0.235], [0, a, 0.3], [0.5, 1.5, 0.35]]);
    return painted(l);
  });
const flaskMat = (id: string) => toon(0xffffff, { vertexColors: true, metal: 0.12, rough: 0.12, emissive: BREW[id].glow, emissiveIntensity: 0.75 });
function flask(id: string, k = 1): THREE.Mesh {
  const m = new THREE.Mesh(flaskGeo(id), flaskMat(id));
  m.scale.setScalar(k);
  return m;
}

/** Осколки стекла: мелкие пластинки подпрыгивают и гаснут. */
function shatter(E: Effects, x: number, y: number, z: number, n: number, colors: readonly number[], speed = 3.4) {
  E.fx.burst(x, y, z, { n, speed, up: speed * 0.9, life: 0.6, size: 0.15, colors: [0xffffff, 0xe0fff4, colors[0]], gravity: 11, shape: 'shard', spin: 9 });
}

// ================================================================ жидкость

/** Корона брызг: чаша с зубцами, на концах — капли. Радиус и высота — единица. */
const crownGeo = (v: number) =>
  form(`alCrown${v}`, () => {
    const N = DETAIL.level > 1 ? 72 : 36;
    const M = DETAIL.level > 1 ? 9 : 5;
    const teeth = 9 + v * 2;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * TAU;
      // Зубцы разной высоты
      const w = Math.cos(a * teeth + Math.sin(a * 3 + v) * 0.8) * 0.5 + 0.5;
      const top = 0.34 + 0.66 * Math.pow(w, 2.6) * (0.68 + 0.32 * Math.sin(a * 4 + v * 2));
      for (let j = 0; j <= M; j++) {
        const q = j / M;
        const r = 0.72 + 0.28 * Math.pow(q, 1.6) + 0.05 * Math.sin(q * Math.PI);
        pos.push(Math.sin(a) * r, q * top, Math.cos(a) * r);
        uv.push(i / N, q);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const p = i * (M + 1) + j, s = p + M + 1;
      idx.push(p, s, p + 1, p + 1, s, s + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
const beadGeo = () => form('alBead', () => new THREE.SphereGeometry(1, 10, 8));
const liquid = (b: Brew, op = 0.86) => toon(b.body, { rough: 0.07, metal: 0.05, emissive: b.glow, emissiveIntensity: 0.8, transparent: true, opacity: op, side: THREE.DoubleSide });
const beadMat = (b: Brew) => toon(b.body, { rough: 0.06, metal: 0.05, emissive: b.glow, emissiveIntensity: 0.9 });

/** Капли летят по дуге и разбиваются о землю крошечными кольцами. */
function beads(E: Effects, x: number, y: number, z: number, b: Brew, n0: number, o: { out?: number; up?: number; size?: number; r?: number; dur?: number } = {}) {
  const n = DETAIL.level === 1 ? Math.ceil(n0 * 0.5) : n0;
  const { out = 3, up = 5, size = 0.1, r = 0.3, dur = 1.1 } = o;
  const m = many(beadGeo(), beadMat(b), n);
  const P = Array.from({ length: n }, (_, i) => {
    const a = ((i + R() * 0.8) / n) * TAU;
    const s = out * (0.45 + R() * 0.8);
    return { p: new THREE.Vector3(x + Math.sin(a) * r, y, z + Math.cos(a) * r), v: new THREE.Vector3(Math.sin(a) * s, up * (0.55 + R() * 0.6), Math.cos(a) * s), s: size * (0.55 + R() * 0.8), hit: 0 };
  });
  E.add(m, dur, (_k, dt) => {
    P.forEach((q, i) => {
      if (q.hit) {
        // Лужица: растеклась и впиталась
        q.hit += dt * 4;
        const h = clamp01(1.45 - q.hit * 0.45);
        const w = Math.max(0.001, q.s * (0.9 + 0.5 * q.hit) * Math.sqrt(h));
        put(m, i, q.p.x, 0.03, q.p.z, 0, 0, 0, w, Math.max(0.001, q.s * 0.2 * h), w);
        return;
      }
      q.v.y -= 15 * dt;
      q.p.addScaledVector(q.v, dt);
      if (q.p.y < 0.04) {
        q.hit = 1;
        if (i % 3 === 0) E.fx.puff({ shape: 'ring', x: q.p.x, y: 0.1, z: q.p.z, life: 0.3, size: 0.18, grow: 1.1, color: b.motes[0], alpha: 0.6 });
      }
      // Вытянута по ходу полёта
      const sp = Math.min(1.9, 1 + q.v.length() * 0.09);
      Q.setFromUnitVectors(UP, V.copy(q.v).normalize());
      m.setMatrixAt(i, M4.compose(q.p, Q, S3.set(q.s / Math.sqrt(sp), q.s * sp, q.s / Math.sqrt(sp))));
    });
    m.instanceMatrix.needsUpdate = true;
  });
}
const UP = new THREE.Vector3(0, 1, 0);

/** Всплеск: корона поднимается, раскрывается и опадает каплями; r — радиус, h — высота. */
function splash(E: Effects, x: number, z: number, r: number, h: number, id: string, dur = 0.55, n = 14) {
  const b = BREW[id];
  for (const [i, k0, h0, lag] of [[0, 1, 1, 0], [1, 0.58, 1.3, 0.05]] as const) {
    const m = new THREE.Mesh(crownGeo(i), liquid(b, i ? 0.72 : 0.84));
    m.position.set(x, 0.02, z);
    m.rotation.y = R() * TAU;
    m.renderOrder = 4;
    m.scale.setScalar(0.001);
    E.add(m, dur + lag, (k1) => {
      const k = clamp01((k1 * (dur + lag) - lag) / dur);
      const up = Math.sin(Math.min(1, Math.pow(k, 0.62)) * Math.PI);
      const w = r * k0 * (0.28 + 0.8 * easeOut(k));
      m.scale.set(w, Math.max(0.001, h * h0 * up), w);
      m.rotation.y += 0.004;
    });
  }
  beads(E, x, 0.3, z, b, n, { out: r * 1.25, up: 2.4 + h * 2.1, size: 0.07 + r * 0.02, r: r * 0.35 });
}

/** Пузыри поднимаются и лопаются. */
function bubbles(fx: Particles, x: number, y: number, z: number, n: number, r: number, colors: readonly number[], up = 1.3) {
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, d = Math.sqrt(R()) * r;
    fx.glow({ shape: 'ring', x: x + Math.sin(a) * d, y: y + R() * 0.4, z: z + Math.cos(a) * d, vx: (R() - 0.5) * 0.5, vy: up * (0.5 + R() * 0.8), vz: (R() - 0.5) * 0.5, life: 0.7 + R() * 0.6, size: 0.1 + R() * 0.16, grow: 0.06, color: pick(colors), alpha: 0.9, drag: 0.6 });
  }
}
/** Живые искры: медленно поднимаются, покачиваясь. */
function motes(fx: Particles, x: number, z: number, n: number, r: number, colors: readonly number[], up = 2) {
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, d = Math.sqrt(R()) * r;
    fx.glow({ shape: i % 3 ? 'soft' : 'star', x: x + Math.sin(a) * d, y: 0.1 + R() * 0.5, z: z + Math.cos(a) * d, vx: (R() - 0.5) * 0.7, vy: up * (0.5 + R() * 0.8), vz: (R() - 0.5) * 0.7, life: 0.8 + R() * 0.7, size: i % 3 ? 0.13 : 0.2, color: pick(colors), spin: 2, drag: 0.9 });
  }
}
/** Белый пар перегонного куба. */
function steam(fx: Particles, x: number, y: number, z: number, n: number, out: number, up: number, size = 0.7) {
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, s = out * (0.4 + R() * 0.8);
    fx.puff({ shape: 'smoke', x: x + Math.sin(a) * 0.3, y: y + R() * 0.3, z: z + Math.cos(a) * 0.3, vx: Math.sin(a) * s, vy: up * (0.4 + R() * 0.8), vz: Math.cos(a) * s, life: 0.8 + R() * 0.6, size: size * (0.6 + R() * 0.7), grow: 0.9, color: pick([0xffffff, 0xeefaf4, 0xdcf4e8]), alpha: 0.42, drag: 2, spin: (R() - 0.5) * 2, rot: R() * 6 });
  }
}

/** Склянка летит от руки к точке по дуге, кувыркаясь, и оставляет нить капель. */
function throwFlask(E: Effects, fx: number, fz: number, x: number, z: number, id: string, k = 1.25, hi = 2.2) {
  const g = new THREE.Group();
  const b = BREW[id];
  const m = flask(id, k);
  m.position.y = -0.3 * k;
  const spin = new THREE.Group();
  spin.add(m);
  g.add(spin, glowSprite(b.motes[0], 1.1 * k, 0.5));
  const yaw = Math.atan2(x - fx, z - fz);
  g.rotation.y = yaw;
  const turn = 1 + Math.round(Math.hypot(x - fx, z - fz) / 5);
  let acc = 0;
  E.add(g, FLASK_AIR, (q, dt) => {
    const y = 1.35 + (0.25 - 1.35) * q + Math.sin(q * Math.PI) * hi;
    g.position.set(fx + (x - fx) * q, y, fz + (z - fz) * q);
    spin.rotation.x = q * TAU * turn;
    for (acc += dt; acc > 0.016; acc -= 0.016) {
      E.fx.glow({ shape: 'drop', x: g.position.x, y, z: g.position.z, vx: (R() - 0.5) * 0.8, vy: 0.3 - R(), vz: (R() - 0.5) * 0.8, life: 0.32 + R() * 0.2, size: 0.16, grow: -0.2, color: pick(b.motes), gravity: 5 });
    }
  });
}

// ================================================================ снаряды

export function alchProj(kind: 'glob' | 'vitaglob' | 'drop', o: THREE.Group): FxProj {
  const vita = kind === 'vitaglob';
  const id = 'life';
  const b = BREW[id];
  const spin = new THREE.Group();
  const size = kind === 'drop' ? 0.12 : vita ? 0.25 : 0.19;
  const core = new THREE.Mesh(beadGeo(), vita ? toon(0xffe08a, { rough: 0.06, metal: 0.05, emissive: 0xc08a20, emissiveIntensity: 1 }) : beadMat(b));
  core.scale.setScalar(size);
  spin.add(core);
  // Спутники-капли кружат вокруг сгустка
  const sat: THREE.Mesh[] = [];
  if (kind !== 'drop')
    for (let i = 0; i < (vita ? 4 : 3); i++) {
      const s = new THREE.Mesh(beadGeo(), beadMat(b));
      s.scale.setScalar(size * (0.3 + 0.12 * (i % 2)));
      spin.add(s);
      sat.push(s);
    }
  o.add(spin);
  for (const [pal, w, len, op] of (kind === 'drop' ? [['elixir', 0.28, 0.9, 0.8]] : vita ? [['elixir', 0.72, 2.3, 0.9], ['gold', 0.36, 1.7, 0.9]] : [['elixir', 0.5, 1.7, 0.85]]) as [PalId, number, number, number][])
    for (const roll of [0, Math.PI / 2]) {
      const m = flow(trailGeo, { shape: SHAPE.trail, pal, rep: [0.45, 0.4], flow: [0.03, -2.1], chan: [0.5, 0.35, 0.1, 0.3], turn: true, soft: 0.25, add: 0.6, a: 1, op });
      m.scale.set(w, 1, len);
      m.rotation.z = roll;
      o.add(m);
    }
  const halo = glowSprite(vita ? 0xffe69a : 0x6ff0bc, vita ? 1.7 : kind === 'drop' ? 0.5 : 0.95, vita ? 0.6 : 0.42);
  o.add(halo);
  const ph = R() * 6;
  let acc = 0;
  return {
    y: 1,
    update(dt, t, _o, fx) {
      // Жидкость колышется: вытянута по ходу, дрожит
      const w = Math.sin(t * 24 + ph) * 0.14;
      core.scale.set(size * (1 - w * 0.6), size * (1 + w * 0.5), size * (1.22 + w));
      sat.forEach((s, i) => {
        const a = t * (9 + i) + ph + (i / sat.length) * TAU;
        s.position.set(Math.cos(a) * size * 1.5, Math.sin(a * 1.3) * size * 1.3, Math.sin(a) * size * 1.2 - size * 0.8);
      });
      for (acc += dt; acc > (vita ? 0.028 : 0.05); acc -= vita ? 0.028 : 0.05)
        fx.glow({ shape: vita && R() < 0.4 ? 'star' : 'drop', x: o.position.x, y: 1, z: o.position.z, vx: (R() - 0.5) * 1.2, vy: R() * 0.8, vz: (R() - 0.5) * 1.2, life: 0.4, size: vita ? 0.19 : 0.14, color: pick(MINT), gravity: 3, spin: 4 });
    },
  };
}

// ================================================================ источник

/** Струи фонтана: лист воды поднимается, расходится и падает куполом. r0 — у земли, h — высота, R1 — где падает. */
const bellGeo = (key: string, r0: number, h: number, R1: number) =>
  form(`alBell|${key}`, () => {
    const cv = new THREE.CatmullRomCurve3([[r0, 0], [r0 * 0.9, h * 0.45], [r0 * 1.15, h * 0.82], [R1 * 0.42, h], [R1 * 0.76, h * 0.8], [R1 * 0.95, h * 0.42], [R1, 0]].map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
    const M = DETAIL.level > 1 ? 30 : 14;
    const N = DETAIL.level > 1 ? 36 : 18;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const P = cv.getSpacedPoints(M);
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
      const a = (i / N) * TAU;
      const rip = 1 + Math.sin(a * 6 + j * 0.3) * 0.035 * (j / M);
      pos.push(Math.sin(a) * P[j].x * rip, P[j].y, Math.cos(a) * P[j].x * rip);
      uv.push(i / N, j / M);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const p = i * (M + 1) + j, s = p + M + 1;
      idx.push(p, s, p + 1, p + 1, s, s + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
/** Чаша источника: окатанные камни кольцом, мох, по кругу — проросшие цветы и трава. Радиус области — r. */
const springBed = (r: number) =>
  form(`alSpring|${r.toFixed(1)}`, () => {
    const l: Daub[] = [];
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU + Math.sin(i * 5) * 0.1;
      const s = 0.2 + 0.09 * Math.abs(Math.sin(i * 2.7));
      l.push([G.sphere(1, 12, 9), [0x9aa8ac, 0x86969c, 0xaab4b0][i % 3], [Math.sin(a) * 0.92, 0.06, Math.cos(a) * 0.92], [0.2 * Math.sin(i), a, 0.15 * Math.cos(i * 3)], [s * 1.25, s * 0.72, s * 0.9]]);
      if (i % 2) l.push([G.sphere(1, 9, 6), 0x6aa84a, [Math.sin(a) * 0.95, 0.06 + s * 0.5, Math.cos(a) * 0.95], [0, a, 0], [s * 0.9, s * 0.32, s * 0.7]]);
    }
    // Там, куда долетает живая вода, прорастают цветы
    const blade = lathe('alBlade', [[0.022, 0], [0.018, 0.14], [0, 0.34]], 5);
    const petal = form('alPetal', () => new THREE.SphereGeometry(1, 7, 5).translate(0, 0, 1));
    const n = DETAIL.level > 1 ? 26 : 10;
    for (let i = 0; i < n; i++) {
      const a = i * 2.399;
      const d = r * (0.42 + 0.5 * ((i * 0.618) % 1));
      const at = (dx: number, y: number, dz: number): V3 => [Math.sin(a) * d + dx, y, Math.cos(a) * d + dz];
      for (let j = 0; j < 4; j++) l.push([blade, j % 2 ? 0x5cae3c : 0x7cc850, at(Math.sin(j * 2 + i) * 0.07, 0, Math.cos(j * 2 + i) * 0.07), [Math.cos(j * 2 + i) * 0.4, 0, -Math.sin(j * 2 + i) * 0.4], 0.7 + 0.25 * (j % 3)]);
      if (i % 3 === 2) continue;
      const h = 0.26 + 0.08 * Math.sin(i * 3);
      const c = [0xffffff, 0x9adcff, 0xffe27a][i % 3 === 0 ? 0 : 1 + (i % 2)];
      l.push([G.cyl(0.012, 0.016, h, 5), 0x4a9a34, at(0, h / 2, 0)], [G.sphere(0.034, 7, 5), 0xffc838, at(0, h + 0.015, 0), [0, 0, 0], [1, 0.7, 1]]);
      for (let j = 0; j < 5; j++) l.push([petal, c, at(0, h + 0.01, 0), [-0.28, (j / 5) * TAU, 0], [0.034, 0.012, 0.05]]);
    }
    return painted(l);
  });

// ================================================================ установка цепной реакции

/** Медная разводка: стойки под четыре склянки, трубки к середине и по кругу. Радиус области — r. */
const rigGeo = (r: number) =>
  form(`alRig|${r.toFixed(1)}`, () => {
    const l: Daub[] = [];
    const D = r * 0.5;
    const COP = 0xc87a3e, BR = 0xd8a440;
    const at = (a: number, d: number, y: number): V3 => [Math.sin(a) * d, y, Math.cos(a) * d];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      const p = at(a, D, 0);
      l.push([lathe('alFoot', [[0, 0], [0.34, 0], [0.34, 0.05], [0.26, 0.09], [0.28, 0.13], [0, 0.13]], 18), COP, p], [G.torus(0.3, 0.022, TAU, 6, 24), BR, [p[0], 0.11, p[2]], [Math.PI / 2, 0, 0]]);
      // Трубка к соседу: дугой над землёй, с муфтой посередине
      const a2 = a + TAU / 4;
      const mid = a + TAU / 8;
      l.push([tube(`alPipe|${r.toFixed(1)}|${i}`, [at(a + 0.16, D * 1.02, 0.07), at(a + 0.35, D * 1.08, 0.24), at(mid, D * 1.1, 0.3), at(a2 - 0.35, D * 1.08, 0.24), at(a2 - 0.16, D * 1.02, 0.07)], 0.034, 0.034, 8, 22), COP], [G.sphere(0.065, 9, 7), BR, at(mid, D * 1.1, 0.3)]);
      l.push([tube(`alPipeC|${r.toFixed(1)}|${i}`, [at(a, D * 0.84, 0.07), at(a, D * 0.55, 0.2), at(a, 0.42, 0.1)], 0.03, 0.03, 8, 14), COP]);
    }
    l.push([lathe('alFoot2', [[0, 0], [0.56, 0], [0.56, 0.06], [0.44, 0.13], [0.47, 0.2], [0, 0.2]], 24), COP], [G.torus(0.5, 0.03, TAU, 6, 30), BR, [0, 0.17, 0], [Math.PI / 2, 0, 0]]);
    for (let i = 0; i < 8; i++) l.push([G.sphere(0.03, 7, 5), BR, at((i / 8) * TAU, 0.53, 0.06)]);
    return painted(l);
  });
const copper = () => toon(0xffffff, { vertexColors: true, metal: 0.7, rough: 0.34, emissive: 0x3a1a08, emissiveIntensity: 0.35 });

// ================================================================ зоны

const disc = (pal: PalId, r: number, y: number, op: number, o: { a?: number; flow?: [number, number]; erode?: number } = {}): FlowMesh => {
  const m = flow(flatGeo, { shape: SHAPE.disc, pal, rep: [Math.max(1, r * 0.45), Math.max(1, r * 0.45)], flow: o.flow ?? [0.05, 0.07], chan: pal === 'acid' ? [0.35, 0.15, 0.6, 0] : [0.5, 0.4, 0.15, 0], soft: 0.32, add: 0.25, a: o.a ?? 0.45, heat: 0.6, erode: o.erode ?? 0.12, op });
  m.position.y = y;
  m.scale.setScalar(r);
  m.renderOrder = 1;
  return m;
};

export function alchZone(z0: ZoneSnap, o: THREE.Group): FxZone {
  const r0 = z0.r;
  let acc = 0;
  const rate: Rate = (dt, n, f) => {
    for (acc += dt * n; acc >= 1; acc -= 1) f();
  };
  switch (z0.k) {
    // Склянка в полёте: где упадёт
    case 'phial':
    case 'vitriol': {
      const life = z0.k === 'phial';
      const b = BREW[life ? 'life' : 'acid'];
      const rg = border(b.motes[0], r0);
      const sh = new THREE.Mesh(flatGeo, texMat(softTex(), 0x1a2a20, 0, false));
      sh.position.y = 0.06;
      sh.renderOrder = 2;
      o.add(rg, sh);
      return {
        fade: 0.1,
        update(_dt, t) {
          const k = clamp01(t / FLASK_AIR);
          rg.material.opacity = 0.3 * smooth(k * 3);
          rg.scale.setScalar(r0 * (0.8 + 0.2 * easeOut(k)));
          sh.material.opacity = 0.35 * k;
          sh.scale.setScalar(1.1 - 0.6 * k);
        },
      };
    }
    case 'acid': {
      const a = disc('acid', r0 * 1.04, 0.05, 0, { a: 0.62 });
      const c = disc('acid', r0 * 0.7, 0.07, 0, { a: 0.3, flow: [-0.06, 0.1], erode: 0.3 });
      const rg = border(0x9ac010, r0);
      const n = DETAIL.level === 1 ? 6 : 16;
      const bub = many(beadGeo(), liquid(BREW.acid, 0.7), n);
      const B = Array.from({ length: n }, (_, i) => ({ a: i * 2.4, d: r0 * 0.85 * Math.sqrt((i + 0.5) / n), t: -R() * 0.9, l: 0.5 + R() * 0.5, s: 0.1 + R() * 0.16 }));
      o.add(a, c, rg, bub);
      return {
        fade: 0.45,
        update(dt, t, z, fx, life) {
          const k = smooth(t / 0.25) * life;
          a.material.op = 0.72 * k;
          c.material.op = 0.6 * k;
          a.scale.setScalar(r0 * 1.04 * (0.5 + 0.5 * easeOut(clamp01(t / 0.3))));
          a.rotation.y = t * 0.12;
          c.rotation.y = -t * 0.3;
          rg.material.opacity = 0.26 * k;
          B.forEach((q, i) => {
            q.t += dt;
            if (q.t > q.l) {
              // Лопнул: брызнуло, вырос следующий
              if (life > 0.9) fx.puff({ shape: 'drop', x: z.x + Math.sin(q.a) * q.d, y: 0.2, z: z.z + Math.cos(q.a) * q.d, vx: (R() - 0.5) * 1.5, vy: 1.8, vz: (R() - 0.5) * 1.5, life: 0.4, size: 0.12, color: pick(LIME), gravity: 8 });
              q.t = -R() * 0.35;
              q.a += 1.7 + R();
              q.d = r0 * 0.88 * Math.sqrt(R());
            }
            const g = q.t < 0 ? 0.001 : q.s * easeOut(clamp01(q.t / q.l)) * k;
            put(bub, i, Math.sin(q.a) * q.d, 0.02, Math.cos(q.a) * q.d, 0, 0, 0, g, g * 0.85, g);
          });
          bub.instanceMatrix.needsUpdate = true;
          rate(dt, 16 * life, () => {
            const g = R() * TAU, d = Math.sqrt(R()) * r0;
            fx.puff({ shape: 'smoke', x: z.x + Math.sin(g) * d, y: 0.25, z: z.z + Math.cos(g) * d, vx: (R() - 0.5) * 0.3, vy: 0.9, vz: (R() - 0.5) * 0.3, life: 0.9, size: 0.45, grow: 0.6, color: pick([0xd4e88a, 0xb8d050, 0xe8f4b0]), alpha: 0.26, spin: R() - 0.5 });
          });
        },
      };
    }
    case 'spring': {
      const pool = disc('spring', r0 * 0.98, 0.05, 0, { a: 0.3, erode: 0.2 });
      const deep = disc('spring', 1.5, 0.09, 0, { a: 0.6 });
      const bed = new THREE.Mesh(springBed(r0), toon(0xffffff, { vertexColors: true, rough: 0.72, emissive: 0x1c4a3a, emissiveIntensity: 0.3 }));
      const rg = border(0x8ae4ff, r0);
      const jets = ([['a', 0.2, 2.9, 1.25, 0.72], ['b', 0.34, 1.75, 0.95, 0.66], ['c', 0.12, 3.6, 0.6, 0.72]] as const).map(([key, a, h, w, op]) => {
        const m = flow(bellGeo(key, a, h, w), { shape: SHAPE.wall, pal: 'spring', rep: [7, 0.7], flow: [0.02, -1.7], chan: [0.2, 0.05, 0, 0.85], soft: 0.22, add: 0.22, a: 0.9, b: 0.04, heat: 0.58, erode: 0.42, op: 0 });
        m.renderOrder = 4;
        o.add(m);
        return { m, op };
      });
      const beam = flow(form('alBeam', () => new THREE.CylinderGeometry(0.5, 0.9, 1, 20, 1, true).translate(0, 0.5, 0)), { shape: SHAPE.wall, pal: 'elixir', rep: [3, 0.6], flow: [0.03, -0.7], chan: [0.6, 0.3, 0, 0.2], soft: 0.35, add: 0.8, a: 0.1, b: 0.1, heat: 0.7, erode: 0.3, op: 0 });
      beam.scale.set(1.4, 5.5, 1.4);
      const halo = glowSprite(0xa8f4ff, 4.5, 0);
      halo.position.y = 1.9;
      // Круги по воде
      const rip = [0, 1, 2].map(() => border(0xd8f8ff, 1));
      o.add(pool, deep, bed, rg, beam, halo, ...rip);
      return {
        fade: 0.6,
        update(dt, t, z, fx, life) {
          const on = clamp01((t - z.delay * 0.6) / 0.45);
          const k = smooth(on) * life;
          const grow = on <= 0 ? 0 : on >= 1 ? 1 : 1 + 2.2 * (on - 1) ** 3 + 1.2 * (on - 1) ** 2;
          pool.material.op = 0.62 * k;
          deep.material.op = 0.9 * k;
          pool.rotation.y = t * 0.1;
          rg.material.opacity = 0.28 * k;
          bed.scale.set(1, Math.max(0.001, grow * life), 1);
          // Напор: дышит в такт волнам (раз в 1,5 с)
          const q = ((t - z.delay) % 1.5) / 1.5;
          const push = t > z.delay ? 1 + 0.16 * Math.exp(-q * 5) : 1;
          jets.forEach(({ m, op }, i) => {
            m.material.op = op * k;
            const w = 1 + 0.03 * Math.sin(t * 9 + i * 2);
            m.scale.set(w, Math.max(0.001, grow * life * push * (1 + 0.04 * Math.sin(t * 7 + i))), w);
            m.rotation.y = t * (0.4 - i * 0.3);
          });
          beam.material.op = 0.16 * k;
          halo.material.opacity = 0.2 * k;
          rip.forEach((m, i) => {
            const u = (t * 0.55 + i / 3) % 1;
            m.scale.setScalar(1 + (r0 - 1.1) * u);
            m.material.opacity = 0.34 * Math.sin(u * Math.PI) * k;
          });
          rate(dt, (DETAIL.level === 1 ? 26 : 70) * k, () => {
            const a = R() * TAU;
            if (R() < 0.62) {
              // Капли срываются с купола
              const s = 1.4 + R() * 1.9;
              fx.glow({ shape: 'drop', x: z.x + Math.sin(a) * 0.3, y: 2.3 + R() * 1.1, z: z.z + Math.cos(a) * 0.3, vx: Math.sin(a) * s, vy: 1.2 + R() * 2.2, vz: Math.cos(a) * s, life: 0.85, size: 0.15, color: pick(AQUA), gravity: 9 });
            } else {
              const d = Math.sqrt(R()) * r0 * 0.95;
              fx.glow({ shape: R() < 0.5 ? 'star' : 'soft', x: z.x + Math.sin(a) * d, y: 0.1, z: z.z + Math.cos(a) * d, vy: 1 + R() * 1.4, life: 0.9 + R() * 0.5, size: 0.17, color: pick(MINT), spin: 2 });
            }
          });
        },
      };
    }
    case 'reaction': {
      const rig = new THREE.Mesh(rigGeo(r0), copper());
      const rg = border(0xffd060, r0);
      o.add(rig, rg);
      o.rotation.y = z0.a ?? 0;
      const fl = CHAIN.map((id, i) => {
        const p = reactionSpot({ x: 0, z: 0, r: r0 }, i);
        const big = i === REACTION_N - 1;
        const g = new THREE.Group();
        g.position.set(p.x, big ? 0.18 : 0.12, p.z);
        const k = big ? 2.5 : 1.45;
        const gl = glowSprite(BREW[id].motes[0], k * 1.1, 0.4);
        gl.position.y = 0.25 * k;
        g.add(flask(id, k), gl);
        o.add(g);
        return { g, gl, k, id };
      });
      // Искра бежит по трубкам от склянки к склянке
      const spark = glowSprite(0xfff0b0, 0.9, 0);
      o.add(spark);
      return {
        fade: 0.5,
        update(dt, t, z, fx, life) {
          const s = t - z.delay;
          const on = s < 0 ? 0 : clamp01(s / 0.14 + 0.25);
          rig.scale.setScalar(Math.max(0.001, on * (0.6 + 0.4 * life)));
          rg.material.opacity = 0.28 * on * life;
          fl.forEach((f, i) => {
            const at = i * REACTION_STEP;
            const left = at - s;
            const alive = s >= 0 && left > 0.01;
            // Перед взрывом склянка дрожит и наливается светом
            const hot = clamp01(1 - left / 0.45);
            f.g.scale.setScalar(alive ? (0.5 + 0.5 * easeOut(clamp01(s / 0.16))) * (1 + hot * 0.16) : 0.001);
            f.g.rotation.set(Math.sin(t * 46 + i) * 0.1 * hot, 0, Math.cos(t * 41 + i) * 0.1 * hot);
            f.gl.material.opacity = 0.35 + hot * 0.6;
            f.gl.scale.setScalar(f.k * (1.1 + hot * 1.5));
          });
          const i = Math.floor(s / REACTION_STEP);
          if (s >= 0 && i < REACTION_N - 1) {
            const q = (s / REACTION_STEP) % 1;
            const D = r0 * 0.5;
            const a = ((i + (i < 3 ? q : 0)) / 4) * TAU;
            const d = i < 3 ? D * (1 + 0.1 * Math.sin(q * Math.PI)) : D * (1 - q);
            spark.position.set(Math.sin(a) * d, 0.2 + 0.16 * Math.sin(q * Math.PI), Math.cos(a) * d);
            spark.material.opacity = 1;
            spark.scale.setScalar(0.7 + R() * 0.5);
            V.copy(spark.position).applyEuler(EU.set(0, o.rotation.y, 0));
            rate(dt, 60, () => fx.glow({ shape: 'spark', x: z.x + V.x, y: V.y, z: z.z + V.z, vx: (R() - 0.5) * 3, vy: 1 + R() * 2, vz: (R() - 0.5) * 3, life: 0.3, size: 0.14, color: pick([0xfff0a0, 0xffb040, 0xffffff]), gravity: 7 }));
          } else spark.material.opacity = 0;
        },
      };
    }
  }
  return { update() {} };
}

// ================================================================ разовые эффекты

export interface AlchFx { k: string; x: number; z: number; fx?: number; fz?: number; r?: number; rot?: number; pid?: string }

/** Взрыв одной склянки цепной реакции; i — какая по счёту. */
function reactionPop(E: Effects, x: number, z: number, r: number, i: number, ctx: PowerCtx) {
  const id = CHAIN[i] ?? 'gold';
  const b = BREW[id];
  const last = i >= REACTION_N - 1;
  shatter(E, x, 0.6, z, last ? 26 : 12, b.motes, last ? 6 : 4);
  E.star(x, 0.9, z, 0xffffff, last ? 4.6 : 2.6, 0.18);
  E.light(x, 1.4, z, b.motes[0], last ? 60 : 24, last ? 14 : 7, last ? 0.5 : 0.28);
  E.ring(x, z, r, b.pal, last ? 0.55 : 0.4, 0.09, 0.15, 0.95);
  E.rattle(last ? 0.6 : 0.22, x, z);
  if (id === 'fire') {
    E.blast(x, 0.7, z, r * 0.5, 'fire', { n: 6, dur: 0.6 });
    E.wall(x, z, r * 0.8, 1.3, 'fire', 0.5, { op: 0.85 });
    E.stain(x, z, r * 0.85, 'fire', 1.1, 0.6);
    E.fx.burst(x, 0.8, z, { n: 14, speed: 4.5, up: 4, life: 0.7, size: 0.24, colors: [...b.motes], gravity: 5, shape: 'flame' });
  } else if (id === 'ice') {
    powerFx(E, { k: 'icepop', x, z, r }, ctx);
    E.blast(x, 0.6, z, r * 0.4, 'frost', { n: 4, dur: 0.5, smoke: null });
    E.fx.burst(x, 0.9, z, { n: 16, speed: 4, up: 3, life: 0.9, size: 0.2, colors: [...b.motes], gravity: 3, shape: 'snow' });
    E.stain(x, z, r, 'frost', 1.4, 0.55);
  } else if (id === 'spark') {
    powerFx(E, { k: 'bolt', x, z, r: r * 0.7 }, ctx);
    for (let j = 0; j < 4; j++) {
      const a = (j / 4) * TAU + R() * 0.6;
      powerFx(E, { k: 'zap', fx: x, fz: z, x: x + Math.sin(a) * r * 0.9, z: z + Math.cos(a) * r * 0.9 }, ctx);
    }
  } else if (id === 'acid') {
    splash(E, x, z, r * 0.8, 1.7, 'acid', 0.55, 16);
    E.stain(x, z, r, 'acid', 1.8, 0.75);
    bubbles(E.fx, x, 0.3, z, 12, r * 0.7, LIME);
  } else {
    // Последняя: всё разом — гриб из золотого пара, волна живой воды, залп искр всех цветов
    E.flashScreen(0.14);
    E.blast(x, 1.2, z, r * 0.52, 'gold', { n: 8, dur: 0.9, smoke: 'steam', rise: 1.3 });
    E.pillar(x, z, r * 0.3, 6.5, 'elixir', 0.75, 0xfffbe0);
    splash(E, x, z, r * 0.78, 2.5, 'life', 0.75, 30);
    E.wall(x, z, r, 1.6, 'elixir', 0.6);
    E.ring(x, z, r + 2.6, 'elixir', 0.8, 0.08, 0.3, 0.6);
    E.cracks(x, z, r * 0.8, 0xffb830, 1);
    E.stain(x, z, r, 'elixir', 1.5, 0.5);
    for (const [j, c] of CHAIN.entries()) E.fx.burst(x, 1.6, z, { n: 9, speed: 6.5 + j, up: 6, life: 1.1, size: 0.2, colors: [BREW[c].motes[0], BREW[c].motes[1]], gravity: 7, shape: 'spark' });
    motes(E.fx, x, z, 26, r + 2, MINT, 3);
  }
}

/** true — эффект наш и показан. */
export function alchFx(E: Effects, e: AlchFx, ctx: PowerCtx): boolean {
  const { x, z } = e;
  const r = e.r ?? 3;
  switch (e.k) {
    case 'flask': {
      const id = r === 3 ? 'acid' : r >= 11 ? 'gold' : 'life';
      throwFlask(E, e.fx ?? x, e.fz ?? z, x, z, id, r >= 11 ? 1.9 : r === 2 ? 1.05 : 1.3, r >= 11 ? 3 : 2.1);
      E.star(e.fx ?? x, 1.5, e.fz ?? z, BREW[id].motes[1], 1.3, 0.14);
      return true;
    }
    case 'globpop':
      splash(E, x, z, 1.05, 0.62, 'life', 0.36, 7);
      E.star(x, 0.95, z, 0xe8fff2, 1.5, 0.14);
      E.ring(x, z, r, 'elixir', 0.3, 0.08, 0.3, 0.55);
      E.fx.burst(x, 0.95, z, { n: 7, speed: 3, up: 2, life: 0.4, size: 0.15, colors: [...MINT], gravity: 8, shape: 'drop' });
      return true;
    case 'vitapop':
      splash(E, x, z, 1.35, 0.95, 'life', 0.45, 12);
      E.star(x, 1, z, 0xfff6c8, 2.5, 0.2);
      E.light(x, 1.2, z, 0x9affd0, 12, 6, 0.3);
      E.ring(x, z, r * 1.25, 'elixir', 0.45, 0.09, 0.2, 0.9);
      E.pillar(x, z, 0.6, 2.6, 'elixir', 0.45, 0xfff8d0);
      motes(E.fx, x, z, 14, 1.4, MINT, 2.4);
      return true;
    case 'phial': {
      // Фиал разбился: корона живой воды, кольцо, из лужи поднимаются пузыри и искры
      shatter(E, x, 0.4, z, 14, MINT);
      splash(E, x, z, r * 0.72, 1.75, 'life', 0.7, 22);
      E.star(x, 0.8, z, 0xffffff, 3, 0.2);
      E.light(x, 1.5, z, 0x8affc8, 30, 9, 0.5);
      E.ring(x, z, r, 'elixir', 0.55, 0.09, 0.12, 0.95);
      E.pillar(x, z, r * 0.3, 4.2, 'elixir', 0.7, 0xfff8d0);
      E.stain(x, z, r * 0.95, 'elixir', 1.9, 0.6);
      E.vortex(x, z, r * 0.9, 'elixir', 1.2, { spin: 3, op: 0.6, arms: 3 });
      bubbles(E.fx, x, 0.2, z, 16, r * 0.8, MINT, 1.5);
      motes(E.fx, x, z, 26, r * 0.9, MINT, 2.6);
      E.later(0.35, () => motes(E.fx, x, z, 16, r * 0.9, MINT, 1.8));
      return true;
    }
    case 'vitriol': {
      shatter(E, x, 0.4, z, 14, LIME);
      splash(E, x, z, r * 0.78, 1.5, 'acid', 0.6, 22);
      E.blast(x, 0.5, z, r * 0.36, 'acid', { n: 5, dur: 0.55, smoke: null, rise: 0.8 });
      E.star(x, 0.8, z, 0xfbffb4, 2.8, 0.2);
      E.light(x, 1.3, z, 0xc8f030, 24, 8, 0.4);
      E.ring(x, z, r, 'acid', 0.45, 0.09, 0.15, 0.95);
      E.stain(x, z, r, 'acid', 1.7, 0.7);
      bubbles(E.fx, x, 0.25, z, 14, r * 0.8, LIME, 1);
      for (let i = 0; i < 9; i++) {
        const a = R() * TAU, d = R() * r * 0.8;
        E.fx.puff({ shape: 'smoke', x: x + Math.sin(a) * d, y: 0.3, z: z + Math.cos(a) * d, vx: Math.sin(a) * 0.6, vy: 1.1 + R(), vz: Math.cos(a) * 0.6, life: 1 + R() * 0.5, size: 0.6, grow: 0.9, color: pick([0xd0e478, 0xaac840]), alpha: 0.4, drag: 1.4, spin: R() - 0.5 });
      }
      E.rattle(0.2, x, z);
      return true;
    }
    case 'panacea': {
      // Колба над головой вспыхивает, из куба за спиной рвётся пар, волна живой воды расходится на всю область
      E.sigil('alchemist', x, z, 3.1, 0x2aa878, 1.5, { spin: 0.9, op: 0.85 });
      E.star(x, 2.5, z, 0xffffff, 4.2, 0.28);
      E.light(x, 2.2, z, 0x9affd0, 46, 13, 0.7);
      E.pillar(x, z, 0.9, 6.5, 'elixir', 0.9, 0xfff8d0);
      splash(E, x, z, 2.4, 2.1, 'life', 0.8, 26);
      for (const [lag, q] of [[0, 1], [0.16, 0.8], [0.32, 0.6]] as const) E.later(lag, () => E.ring(x, z, r * q, 'elixir', 0.75, 0.09 + lag * 0.1, 0.1, 0.9 - lag));
      E.wall(x, z, r, 1.3, 'elixir', 0.85, { from: 0.15, op: 0.75 });
      E.vortex(x, z, r * 0.62, 'elixir', 1.6, { spin: 2.4, op: 0.55, arms: 4, out: true });
      E.emblem('flask', x, 3.5, z, 'elixir', 2, 1.1, { rise: 0.7 });
      steam(E.fx, x, 1.6, z, DETAIL.level === 1 ? 8 : 20, 3.4, 1.8);
      motes(E.fx, x, z, 40, r * 0.85, MINT, 3);
      E.later(0.25, () => motes(E.fx, x, z, 30, r * 0.9, MINT, 2.4));
      bubbles(E.fx, x, 0.3, z, 18, r * 0.7, MINT, 1.8);
      if (r > 5) E.swirl(x, z, { r: 1.5, h: 3, dur: 1, rate: 70, colors: [...MINT], size: 0.2, spin: 6, follow: ctx.follow });
      return true;
    }
    case 'springwave':
      E.ring(x, z, r, 'spring', 0.6, 0.1, 0.18, 0.85);
      E.wall(x, z, r * 0.96, 0.75, 'spring', 0.55, { from: 0.2, op: 0.7 });
      beads(E, x, 2.6, z, BREW.water, 14, { out: r * 0.9, up: 3, size: 0.09, r: 0.6 });
      E.light(x, 2, z, 0x9aeaff, 16, 9, 0.35);
      return true;
    case 'reaction':
      reactionPop(E, x, z, r, e.rot ?? 4, ctx);
      return true;
    case 'lifedrop': {
      // Капля жизни от погибшего врага к раненому
      const from = new THREE.Vector3(e.fx ?? x, 0.8, e.fz ?? z);
      const g = new THREE.Group();
      const b = new THREE.Mesh(beadGeo(), beadMat(BREW.life));
      b.scale.set(0.13, 0.2, 0.13);
      g.add(b, glowSprite(0x9affd0, 1, 0.7));
      const D = Math.min(0.7, 0.3 + Math.hypot(x - from.x, z - from.z) * 0.03);
      E.add(g, D, (k) => {
        const q = k * k * (3 - 2 * k);
        g.position.set(from.x + (x - from.x) * q, 0.8 + 0.4 * q + Math.sin(k * Math.PI) * 2, from.z + (z - from.z) * q);
        E.fx.glow({ shape: 'drop', x: g.position.x, y: g.position.y, z: g.position.z, vx: (R() - 0.5) * 0.6, vy: -0.4, vz: (R() - 0.5) * 0.6, life: 0.4, size: 0.18, grow: -0.2, color: pick(MINT) });
      });
      E.later(D, () => {
        E.star(x, 1.2, z, 0xe8ffd8, 1.5, 0.16);
        motes(E.fx, x, z, 7, 0.6, MINT, 2);
      });
      return true;
    }
  }
  return false;
}

/** Следы состояний каждый кадр: e — эликсир восстанавливает, g — закалка, j — бодрящая смесь. */
export function alchAura(fx: Particles, st: string, x: number, z: number, dt: number) {
  const ring = (r: number) => {
    const a = R() * TAU;
    return [x + Math.sin(a) * r, z + Math.cos(a) * r] as const;
  };
  if (st.includes('e')) {
    if (R() < dt * 9) {
      const [px, pz] = ring(0.35 + R() * 0.35);
      fx.glow({ shape: R() < 0.55 ? 'ring' : 'drop', x: px, y: 0.15 + R() * 0.9, z: pz, vy: 0.9 + R() * 0.5, life: 0.9, size: 0.11 + R() * 0.08, color: pick(MINT), alpha: 0.85 });
    }
    if (R() < dt * 2.5) {
      const [px, pz] = ring(0.4);
      fx.glow({ shape: 'star', x: px, y: 0.5 + R() * 1.1, z: pz, vy: 0.5, life: 0.6, size: 0.2, color: 0xfff2b8, spin: 3 });
    }
  }
  if (st.includes('g') && R() < dt * 5) {
    const [px, pz] = ring(0.62);
    fx.glow({ shape: 'shard', x: px, y: 0.4 + R() * 1.3, z: pz, vy: 0.25, life: 0.7, size: 0.2, color: pick([0xffe08a, 0xfff6d0, 0xd8a440]), spin: 1.5 });
  }
  if (st.includes('j') && R() < dt * 7) {
    const [px, pz] = ring(0.45);
    fx.glow({ shape: 'spark', x: px, y: 0.6 + R() * 0.9, z: pz, vx: (R() - 0.5) * 1.4, vy: 1 + R(), vz: (R() - 0.5) * 1.4, life: 0.4, size: 0.13, color: pick([0xe8ff4a, 0xffc838, 0xffffff]), gravity: 3 });
  }
}
