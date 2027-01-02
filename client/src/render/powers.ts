import * as THREE from 'three';
import { own } from './bake';
import { PHOENIX_BURN, PHOENIX_V, roadAsh, type ProjKind, type ZoneKind, type ZoneSnap } from '@game/shared';
import { DETAIL } from './detail';
import { G, addOutline, toon } from './toon';
import type { Particles } from './particles';
import { headShape } from './anatomy';
import { plate, tube } from './forge';
import { arcGeo, beamGeo, crystalGeo, easeOut, flatGeo, glowSprite, laneTex, roadGeo, curtainGeo, linkGeo, texMat, trailGeo, wallGeo } from './fxkit';
import { arcTex, cloudTex, crackTex, dangerTex, frostTex, paleMoonTex, ringTex, runeTex, scorchTex, sigilTex, softTex, starTex, streamTex, webTex } from './textures';
import { SHAPE, flow, natureOf, palette, quadGeo, type FlowMesh, type FlowOpts, type PalId } from './flow';
import { Blaze } from './fire';
import { edgeTex } from './sigils';
import { GROVE_REACH, groveTree } from './grove';
import { GhostWolf, buildPhoenix } from './spectral';
import { traderProj, traderZone } from './traderfx';
import { alchProj, alchZone } from './alchfx';
import { umbraProj, umbraZone } from './umbrafx';

/**
 * Снаряды и зоны умений путей, карточек усилений и боссов. Разовые вспышки (удары, взрывы) — в powerfx.ts.
 * Зона — это update(t) и время угасания; рисуется вокруг начала координат своего obj.
 */

const R = Math.random;
const TAU = Math.PI * 2;
const pick = <T>(a: readonly T[]): T => a[(R() * a.length) | 0];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smoothUp = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
/** Толчок в миг 0, гаснет за полсекунды. */
const smoothDrop = (t: number) => (t < 0 ? 0 : Math.pow(Math.max(0, 1 - t / 0.5), 2));

export interface PowerZone {
  /** Сколько секунд зона тает после конца. */
  fade?: number;
  /** life — 1, пока зона идёт; после конца падает до 0. */
  update(dt: number, t: number, z: ZoneSnap, fx: Particles, life: number): void;
  dispose?(): void;
}

export const POWER_ZONES = new Set<ZoneKind>(['judge', 'holy', 'blizzard', 'storm', 'rift', 'beam', 'grove', 'moon', 'volcano', 'lavaball', 'rocketfall', 'trap', 'minimeteor', 'lava', 'duskfire', 'firepath', 'webfall', 'web', 'grave', 'bones', 'lane', 'leapfall', 'rime', 'weight', 'weightlet', 'fair', 'smoke', 'gift', 'threads', 'midnight', 'nightcat', 'phial', 'vitriol', 'acid', 'spring', 'reaction']);

/** Граница области: тонкая и неяркая — взгляд должен цепляться за само умение. */
const border = (color: number, r: number) => layer(edgeTex(), color, r, 0.08, false, 0);

/** Лежащая на земле стихия: лужа, иней, водоворот. */
function ground(pal: PalId, r: number, y: number, o: { swirl?: boolean; op?: number; erode?: number; heat?: number } = {}): FlowMesh {
  const N = natureOf(pal);
  const m = flow(flatGeo, o.swirl
    ? { shape: SHAPE.vortex, pal, rep: [3, 1.2], flow: [0.05, 0.5], chan: N.chan, bias: N.bias, soft: 0.28, add: N.add * 0.6, a: 3, b: 0.5, heat: o.heat ?? 0.66, erode: o.erode ?? 0.15, op: 0 }
    : { shape: SHAPE.disc, pal, rep: [Math.max(1, r * 0.4), Math.max(1, r * 0.4)], flow: [0.04, 0.06], chan: N.chan, bias: N.bias, soft: 0.32, add: N.add * 0.5, a: 0.35, heat: o.heat ?? 0.7, erode: o.erode ?? 0.2, op: 0 });
  m.position.y = y;
  m.scale.setScalar(r);
  return m;
}
/** Стенка живой стихии вокруг области. */
function veil(pal: PalId, r: number, h: number, o: { geo?: THREE.BufferGeometry; up?: number; around?: number; erode?: number; a?: number } = {}): FlowMesh {
  const N = natureOf(pal);
  const m = flow(o.geo ?? wallGeo, { shape: SHAPE.wall, pal, rep: [Math.max(2, Math.round(r * 1.3)), 0.4 + h * 0.13], flow: [o.around ?? 0.08, -(o.up ?? N.speed * 0.8)], chan: N.chan, bias: N.bias, turn: true, soft: N.soft + 0.08, add: N.add * 0.8, a: o.a ?? 0.12, b: 0.2, heat: 0.78, erode: o.erode ?? 0.25, op: 0 });
  m.scale.set(r, h, r);
  return m;
}
/** Шлейф снаряда: две скрещённые ленты потока. */
function stream(o: THREE.Object3D, pal: PalId | number, w: number, len: number, op = 1) {
  const N = natureOf(pal);
  for (const [q, roll] of [[1, 0], [0.8, Math.PI / 2]]) {
    const m = flow(trailGeo, { shape: SHAPE.trail, pal: palette(pal), rep: [0.45, 0.25 + len * 0.09], flow: [0.03, -1.9], chan: [N.chan[0] * 0.7, N.chan[1] * 0.7, N.chan[2] * 0.5, 0.35], turn: true, soft: 0.26, add: N.add, a: 1.1, erode: 0.12, op });
    m.scale.set(w * q, 1, len);
    m.rotation.z = roll;
    o.add(m);
  }
}
/** Рваная оболочка пламени вокруг снаряда, лицом к камере. */
function shell(pal: PalId, r: number, op = 1): FlowMesh {
  const N = natureOf(pal);
  const m = flow(quadGeo, { shape: SHAPE.puff, pal, rep: [0.8, 0.8], flow: [0.1, 0.8], chan: N.chan, bias: N.bias, soft: 0.2, add: N.add, a: 0.2, erode: 0.2, op });
  m.scale.setScalar(r);
  return m;
}

/** Лежащий на земле слой с маской. */
export function layer(tex: THREE.Texture, color: number, r: number, y: number, additive = false, op = 1): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const m = new THREE.Mesh(flatGeo, texMat(tex, color, op, additive));
  m.position.y = y;
  m.scale.setScalar(r);
  m.renderOrder = 2;
  return m;
}

/** Ракета гнома: латунный корпус, красный нос, стабилизаторы. Нос смотрит по +z. */
export function rocketModel(k = 1): THREE.Group {
  const g = new THREE.Group();
  const b = new THREE.Group();
  b.rotation.x = Math.PI / 2;
  const body = new THREE.Mesh(G.cyl(0.11, 0.12, 0.5, 12), toon(0xc8923a, { metal: 0.6, rough: 0.35 }));
  const nose = new THREE.Mesh(G.cone(0.12, 0.26, 12), toon(0xc8322a, { rough: 0.4 }));
  nose.position.y = 0.38;
  const band = new THREE.Mesh(G.cyl(0.125, 0.125, 0.06, 12), toon(0x4a4a52, { metal: 0.6, rough: 0.4 }));
  band.position.y = 0.2;
  const jet = new THREE.Mesh(G.cyl(0.08, 0.12, 0.1, 10), toon(0x3a3a42));
  jet.position.y = -0.3;
  b.add(body, nose, band, jet);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(plate('rkFin', [[0.08, 0.02], [0.26, -0.16], [0.26, -0.28], [0.08, -0.2]], 0.02, 0.004), toon(0xc8322a, { rough: 0.4 }));
    f.rotation.y = (i / 4) * TAU;
    f.position.y = -0.04;
    b.add(f);
  }
  addOutline(body, 0.02);
  g.add(b);
  g.scale.setScalar(k);
  return g;
}

// ------------------------------------------------------------------ снаряды

export const POWER_PROJ = new Set<ProjKind>(['steel', 'dark', 'phoenix', 'dawnarrow', 'hunt', 'rocket', 'blastarrow', 'firelet', 'gbolt', 'skull', 'crescent', 'coin', 'barrel', 'goldwave', 'knife', 'glob', 'vitaglob', 'drop']);

export interface PowerProj {
  y?: number;
  update(dt: number, t: number, o: THREE.Group, fx: Particles): void;
  dispose?(): void;
}

/** Летящий серп: слои ореола, цвета и белой кромки; выпуклая сторона — вперёд. */
function crescentWave(o: THREE.Group, r: number, col: number, core: number, back: number, tilt: number) {
  const g = new THREE.Group();
  const N = natureOf(col);
  // Дуга симметрична: две половины от середины; рваное тело и чистая кромка лезвия
  for (const s of [-1, 1]) {
    const body = flow(arcGeo(1.9, 0.62), { shape: SHAPE.arc, pal: palette(col), rep: [1, 0.4], flow: [-1.2, 0.2], chan: [N.chan[0] * 0.6, N.chan[1] * 0.6, 0, 0.45], soft: 0.24, add: 0.6, erode: 0.08 });
    const edge = new THREE.Mesh(arcGeo(1.9, 0.13), texMat(arcTex(), core, 1, true));
    edge.material.polygonOffset = false;
    for (const [m, q] of [[body, 1.1], [edge, 1.08]] as const) {
      m.scale.set(r * q * s, r * q, r * q);
      m.position.z = -r * 0.55;
      m.renderOrder = 5;
      g.add(m);
    }
  }
  g.rotation.z = tilt;
  stream(g, back, r * 1.5, r * 1.5, 0.3);
  o.add(g);
  return g;
}

export function buildPowerProj(kind: ProjKind, o: THREE.Group): PowerProj {
  const trail = (pal: PalId, w: number, len: number, op = 1) => stream(o, pal, w, len, op);
  let acc = 0;
  const every = (dt: number, step: number, f: () => void) => {
    acc += dt;
    for (let n = 0; acc >= step && n < 8; n++) {
      acc -= step;
      f();
    }
    if (acc > step) acc = 0;
  };
  switch (kind) {
    case 'coin':
    case 'barrel':
    case 'goldwave':
      return traderProj(kind, o);
    case 'knife':
      return umbraProj(o);
    case 'glob':
    case 'vitaglob':
    case 'drop':
      return alchProj(kind, o);
    case 'steel':
    case 'dark':
    case 'crescent': {
      const [r, col, core, back] = kind === 'steel' ? [1.15, 0x4aa8ff, 0xffffff, 0x2a6ac0] : kind === 'dark' ? [1.0, 0x9a4aff, 0xd8ffc8, 0x3a1070] : [1.45, 0x8a5cff, 0xf0e6ff, 0x2a1466];
      const w = crescentWave(o, r, col, core, back, kind === 'crescent' ? 0.32 : 0.12);
      const g = glowSprite(col, r * 1.5, 0.3);
      o.add(g);
      return {
        y: 0.95,
        update(dt, t, _o, fx) {
          w.scale.setScalar(1 + Math.sin(t * 30) * 0.03);
          if (kind === 'crescent') w.rotation.z = Math.sin(t * 9) * 0.4;
          every(dt, 0.018, () => {
            const a = o.rotation.y + (R() - 0.5) * 2;
            fx.glow({ x: o.position.x + Math.sin(a) * r * 0.5, y: 0.7 + R() * 0.5, z: o.position.z + Math.cos(a) * r * 0.5, vx: R() - 0.5, vy: 0.4 + R(), vz: R() - 0.5, life: 0.35, size: 0.16, grow: -0.2, color: R() < 0.55 ? col : core });
          });
        },
      };
    }
    case 'phoenix': {
      const P = buildPhoenix();
      P.root.scale.setScalar(1.5);
      o.add(P.root);
      const halo = glowSprite(0xff6a18, 6, 0.4);
      const halo2 = glowSprite(0xffc850, 3, 0.5);
      o.add(halo, halo2);
      const gl = layer(softTex(), 0xff7a20, 3, -1.7, true, 0.55);
      o.add(gl);
      return {
        y: 1.75,
        update(dt, t, _o, fx) {
          const f = Math.sin(t * 9);
          for (const w of P.wings) {
            w.a.rotation.z = w.s * (0.22 + f * 0.55);
            w.b.rotation.z = w.s * (0.1 + Math.sin(t * 9 - 0.8) * 0.55);
          }
          P.root.position.y = -f * 0.12;
          P.root.rotation.x = 0.06 + Math.cos(t * 9) * 0.06;
          P.tails.forEach((m, i) => (m.rotation.x = Math.sin(t * 8 + i) * 0.1));
          halo.scale.setScalar(6 + Math.sin(t * 24) * 0.4);
          every(dt, 0.006, () => {
            const s = (R() * 2 - 1) * 2.4;
            const c = Math.cos(o.rotation.y);
            const n = Math.sin(o.rotation.y);
            const p = { x: o.position.x + c * s - n * R(), y: 1.0 + R() * 1.6, z: o.position.z - n * s - c * R() };
            if (R() < 0.3) fx.glow({ ...p, shape: 'wisp', vx: R() - 0.5, vy: 0.8 + R() * 1.6, vz: R() - 0.5, life: 0.45 + R() * 0.35, size: 0.3 + R() * 0.3, grow: -0.5, color: pick([0xd83a08, 0xff6a14, 0xff8a24]) });
            else fx.glow({ ...p, shape: 'spark', vx: (R() - 0.5) * 2 - n * 3, vy: 0.4 + R() * 2.2, vz: (R() - 0.5) * 2 - c * 3, life: 0.5 + R() * 0.5, size: 0.06 + R() * 0.06, color: pick([0xff7a1c, 0xffb040, 0xffe08a]), gravity: 1.5, drag: 1.5 });
          });
        },
      };
    }
    case 'dawnarrow': {
      const spear = new THREE.Mesh(G.cone(0.16, 3.4, 8), new THREE.MeshBasicMaterial({ color: 0xfffbe0 }));
      spear.rotation.x = Math.PI / 2;
      spear.position.z = 0.6;
      o.add(spear);
      const head = new THREE.Mesh(plate('dawnHead', [[0, 1.1], [0.34, 0.2], [0.12, 0.3], [0, 0], [-0.12, 0.3], [-0.34, 0.2]], 0.04, 0.01), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      head.rotation.x = Math.PI / 2;
      head.position.z = 1.6;
      o.add(head);
      trail('gold', 2.4, 9);
      const g = glowSprite(0xffd860, 3.6, 0.8);
      g.position.z = 1.6;
      const st = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      st.scale.setScalar(4);
      st.position.z = 1.9;
      o.add(g, st);
      return {
        y: 1.25,
        update(dt, _t, _o, fx) {
          (st.material as THREE.SpriteMaterial).rotation += dt * 6;
          every(dt, 0.008, () => fx.glow({ x: o.position.x + (R() - 0.5) * 0.7, y: 1.25 + (R() - 0.5) * 0.7, z: o.position.z + (R() - 0.5) * 0.7, vx: (R() - 0.5) * 3, vy: (R() - 0.2) * 2, vz: (R() - 0.5) * 3, life: 0.6, size: 0.2, grow: -0.2, color: pick([0xfff6c0, 0xffd040, 0xd8ff80]) }));
        },
      };
    }
    case 'hunt': {
      const w = new GhostWolf();
      w.g.scale.setScalar(1.25);
      w.g.position.y = 0;
      o.add(w.g);
      const gl = layer(softTex(), 0x2ad8c0, 1.3, 0.08, true, 0.45);
      o.add(gl);
      const ph = R() * 6;
      return {
        y: 0,
        update(dt, t, _o, fx) {
          w.run(t + ph);
          every(dt, 0.022, () => fx.glow({ x: o.position.x + (R() - 0.5) * 0.7, y: 0.2 + R() * 1.2, z: o.position.z + (R() - 0.5) * 0.7, vx: R() - 0.5, vy: 0.6, vz: R() - 0.5, life: 0.7, size: 0.26, grow: -0.25, color: pick([0x6af0d2, 0x2ab8b0, 0xe0fff8]) }));
        },
      };
    }
    case 'rocket': {
      const m = rocketModel(0.9);
      o.add(m);
      const f = glowSprite(0xffa030, 0.9, 0.9);
      f.position.z = -0.4;
      o.add(f);
      trail('fire', 0.75, 2.6);
      return {
        y: 1.3,
        update(dt, t, _o, fx) {
          m.rotation.z = t * 7;
          f.scale.setScalar(0.8 + R() * 0.4);
          every(dt, 0.02, () => {
            const q = { x: o.position.x - Math.sin(o.rotation.y) * 0.5, y: 1.3, z: o.position.z - Math.cos(o.rotation.y) * 0.5 };
            fx.puff({ ...q, vy: 0.3, life: 0.9, size: 0.25, grow: 0.8, color: 0xf0ece4, alpha: 0.45 });
            fx.glow({ ...q, vx: R() - 0.5, vy: R() - 0.3, vz: R() - 0.5, life: 0.25, size: 0.25, color: pick([0xffc040, 0xff7a20]) });
          });
        },
      };
    }
    case 'blastarrow': {
      const shaft = new THREE.Mesh(G.cyl(0.035, 0.035, 0.95, 6), toon(0xa0602a));
      shaft.rotation.x = Math.PI / 2;
      const bomb = new THREE.Mesh(G.sphere(0.13, 12, 8), toon(0x3a2a28, { emissive: 0xff5a10, emissiveIntensity: 0.9 }));
      bomb.position.z = 0.42;
      const tip = new THREE.Mesh(G.cone(0.08, 0.24, 6), toon(0xe0e8f0));
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.64;
      const g = glowSprite(0xff8a30, 1.2, 0.8);
      g.position.z = 0.42;
      o.add(shaft, bomb, tip, g);
      trail('fire', 0.7, 3.4);
      return {
        y: 1.05,
        update(dt, _t, _o, fx) {
          g.scale.setScalar(1 + R() * 0.4);
          every(dt, 0.02, () => fx.glow({ x: o.position.x, y: 1.05, z: o.position.z, vx: R() - 0.5, vy: 0.6 + R(), vz: R() - 0.5, life: 0.4, size: 0.16, color: pick([0xffd060, 0xff7a20]), gravity: 3 }));
        },
      };
    }
    case 'firelet': {
      o.add(new THREE.Mesh(G.sphere(0.15, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff0b0 })), glowSprite(0xff5a1a, 1.5, 0.8), glowSprite(0xffb030, 0.9, 0.8));
      trail('fire', 0.85, 2.8);
      o.add(shell('fire', 0.42));
      return { y: 1, update: (dt, _t, _o, fx) => every(dt, 0.02, () => fx.glow({ x: o.position.x, y: 1, z: o.position.z, vx: R() - 0.5, vy: R(), vz: R() - 0.5, life: 0.35, size: 0.35, grow: -0.5, color: pick([0xff7020, 0xffd040]) })) };
    }
    case 'gbolt':
    case 'skull': {
      const big = kind === 'skull';
      const k = big ? 1 : 0.62;
      const h = new THREE.Group();
      const bone = toon(0xe8f0d8, { emissive: 0x1f7a50, emissiveIntensity: 0.5, rough: 0.5 });
      const sk = new THREE.Mesh(headShape('skull'), bone);
      const dark = toon(0x06140e);
      const eye = new THREE.MeshBasicMaterial({ color: 0x9dffd0 });
      h.add(sk);
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(G.sphere(0.1, 10, 8), dark);
        e.position.set(0.14 * s, 0.03, 0.31);
        const e2 = new THREE.Mesh(G.sphere(0.05, 8, 6), eye);
        e2.position.set(0.14 * s, 0.03, 0.38);
        h.add(e, e2);
      }
      const jaw = new THREE.Mesh(G.box(0.28, 0.1, 0.26), bone);
      jaw.position.set(0, -0.36, 0.18);
      h.add(jaw);
      h.scale.setScalar(k * 0.95);
      o.add(h);
      const back = glowSprite(0x10b070, 2.4 * k, 0.5, false);
      back.position.z = -0.35;
      const g = glowSprite(0x3affa0, 1.6 * k, 0.5);
      g.position.z = -0.25;
      o.add(back, g);
      trail('spirit', 1.4 * k, 3.6 * k);
      const ph = R() * 6;
      return {
        y: 1.2,
        update(dt, t, _o, fx) {
          jaw.position.y = -0.34 - Math.abs(Math.sin(t * 14 + ph)) * 0.1;
          h.rotation.z = Math.sin(t * 6 + ph) * 0.25;
          h.position.y = Math.sin(t * 7 + ph) * 0.1;
          every(dt, big ? 0.016 : 0.026, () => fx.glow({ x: o.position.x + (R() - 0.5) * 0.3, y: 1.2 + (R() - 0.3) * 0.4, z: o.position.z + (R() - 0.5) * 0.3, vx: R() - 0.5, vy: 0.8 + R(), vz: R() - 0.5, life: 0.5, size: 0.34 * k, grow: -0.4, color: pick([0x22d890, 0x7affc8, 0x0a8a58]) }));
        },
      };
    }
  }
  return { update() {} };
}

// ------------------------------------------------------------------ зоны

/** Двуручник света: клинок паладина, остриё вниз, в точке y = 0. */
export function skySword(): { g: THREE.Group; mats: THREE.MeshBasicMaterial[] } {
  const g = new THREE.Group();
  const mats: THREE.MeshBasicMaterial[] = [];
  const M = (c: number, op: number, add: boolean) => {
    const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: !add, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    m.userData.op = op;
    mats.push(m);
    return m;
  };
  const gold = M(0xffc83a, 0.95, false);
  const light = M(0xfff4c8, 0.96, false);
  const white = M(0xffffff, 0.9, false);
  const aura = M(0xffb020, 0.3, true);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, s: [number, number, number] = [1, 1, 1], x = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, 0);
    o.scale.set(...s);
    o.rotation.z = rz;
    o.renderOrder = 5;
    g.add(o);
  };
  add(plate('skyBlade', [[0, -0.2], [0.42, 0.75], [0.36, 4.6], [-0.36, 4.6], [-0.42, 0.75]], 0.16, 0.05), light, 0);
  add(plate('skyFull', [[0, 0.7], [0.1, 1.2], [0.1, 4.4], [-0.1, 4.4], [-0.1, 1.2]], 0.2, 0.02), white, 0);
  add(plate('skyBlade', [[0, -0.2], [0.42, 0.75], [0.36, 4.6], [-0.36, 4.6], [-0.42, 0.75]], 0.16, 0.05), aura, -0.15, [1.6, 1.07, 2.4]);
  add(plate('skyGuard', [[-1.3, 0.35], [-1.15, -0.05], [-0.3, -0.15], [0.3, -0.15], [1.15, -0.05], [1.3, 0.35], [0.9, 0.12], [0.25, 0.22], [-0.25, 0.22], [-0.9, 0.12]], 0.26, 0.06), gold, 4.7);
  add(G.cyl(0.1, 0.1, 1.05, 10), gold, 5.4);
  add(G.sphere(0.2, 14, 10), gold, 6.05);
  add(G.torus(0.42, 0.045, TAU, 6, 28), gold, 4.72);
  for (let i = 0; i < 8; i++) add(G.cone(0.07, 0.3, 5), gold, 4.72 + Math.cos((i / 8) * TAU) * 0.58, [1, 1, 0.6], Math.sin((i / 8) * TAU) * 0.58, -(i / 8) * TAU);
  return { g, mats };
}

const volcanoGeo = (() => {
  let g: THREE.BufferGeometry | null = null;
  return () => {
    if (g) return g;
    // Конус с рваным кратером: бугры, осыпи и промоины; в кратере — раскалённая чаша
    const n = 60;
    const outer: [number, number][] = [[3.0, -0.2], [2.75, 0.06], [2.4, 0.32], [2.08, 0.66], [1.8, 1.04], [1.56, 1.46], [1.36, 1.88], [1.2, 2.3], [1.06, 2.68], [0.94, 2.96]];
    const prof: [number, number][] = [...outer, [0.76, 2.86], [0.6, 2.5], [0, 2.4]];
    const top = outer.length - 1;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const bump = (a: number, y: number) => Math.sin(a * 5 + y * 1.7) * 0.5 + Math.sin(a * 11 - y * 3.1 + 1.3) * 0.32 + Math.sin(a * 23 + y * 6.3) * 0.2 + Math.sin(y * 7.5 + Math.sin(a * 3) * 2) * 0.25;
    prof.forEach(([r, y], j) => {
      for (let i = 0; i <= n; i++) {
        const a = ((i % n) / n) * TAU;
        const e = bump(a, y);
        const w = j <= top ? 1 + e * 0.105 * (j < 2 ? 1.5 : 1) : 1;
        const h = j === top || j === top + 1 ? e * 0.16 : j > 0 && j < top ? e * 0.05 : 0;
        pos.push(Math.cos(a) * r * w, y + h, Math.sin(a) * r * w);
        if (j > top) col.push(1, 0.3, 0.03);
        else {
          // Тёмный базальт: гребни светлее, у кромки — отсвет жара
          const k = 0.03 + 0.035 * clamp01(0.5 + e * 0.6);
          const hot = Math.pow(j / top, 7) * 0.5;
          col.push(k * 1.25 + hot, k * 0.95 + hot * 0.16, k * 0.85);
        }
        if (j < prof.length - 1 && i < n) {
          const b = j * (n + 1) + i;
          idx.push(b, b + n + 1, b + 1, b + 1, b + n + 1, b + n + 2);
        }
      }
    });
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
})();

/** Капкан: круглая пружина, зубастые дуги. */
function trapModel(): { g: THREE.Group; jaws: THREE.Group[] } {
  const g = new THREE.Group();
  const iron = toon(0x70747e, { metal: 0.7, rough: 0.4 });
  const base = new THREE.Mesh(G.cyl(0.2, 0.24, 0.08, 14), toon(0x8a5a2a));
  base.position.y = 0.06;
  g.add(base);
  const jaws: THREE.Group[] = [];
  for (const s of [0, Math.PI]) {
    const j = new THREE.Group();
    j.rotation.y = s;
    const arc = new THREE.Mesh(G.torus(0.62, 0.045, Math.PI, 6, 20), iron);
    arc.rotation.x = Math.PI / 2;
    j.add(arc);
    for (let i = 1; i < 8; i++) {
      const a = (i / 8) * Math.PI;
      const t = new THREE.Mesh(G.cone(0.055, 0.2, 5), iron);
      t.position.set(Math.cos(a) * 0.6, 0.1, Math.sin(a) * 0.6);
      j.add(t);
    }
    const w = new THREE.Group();
    w.add(j);
    w.position.y = 0.06;
    g.add(w);
    jaws.push(j);
  }
  return { g, jaws };
}

export function buildPowerZone(z0: ZoneSnap, o: THREE.Group): PowerZone {
  const r0 = z0.r;
  let acc = 0;
  /** n раз в секунду. */
  const rate = (dt: number, n: number, f: () => void) => {
    acc += dt * n;
    for (let i = 0; acc >= 1 && i < 30; i++) {
      acc -= 1;
      f();
    }
    if (acc > 1) acc = 0;
  };
  const inDisc = (r: number) => {
    const a = R() * TAU;
    const d = Math.sqrt(R()) * r;
    return [Math.cos(a) * d, Math.sin(a) * d];
  };
  const at = (x: number, z: number) => ({ x: o.position.x + x, z: o.position.z + z });
  /** Опасная зона врага: красный круг, наливается к удару. */
  const danger = (col = 0xff2a2a) => {
    const f = layer(dangerTex(), col, r0, 0.07, false, 0.55);
    const rg = border(col, r0);
    o.add(f, rg);
    return (k: number, t: number) => {
      f.scale.setScalar(Math.max(0.01, r0 * k));
      rg.material.opacity = 0.55 + Math.sin(t * 22) * 0.25;
    };
  };

  switch (z0.k) {
    case 'weight':
    case 'weightlet':
    case 'fair':
      return traderZone(z0, o);
    case 'smoke':
    case 'gift':
    case 'threads':
    case 'midnight':
    case 'nightcat':
      return umbraZone(z0, o);
    case 'phial':
    case 'vitriol':
    case 'acid':
    case 'spring':
    case 'reaction':
      return alchZone(z0, o);
    case 'judge': {
      const a = layer(sigilTex(), 0xffb820, r0, 0.08, false, 0);
      const b = layer(softTex(), 0xffe08a, r0 * 1.2, 0.06, true, 0);
      const { g, mats } = skySword();
      g.scale.setScalar(1.05);
      const shaft = veil('gold', r0 * 0.34, 11, { geo: beamGeo, up: 1.6, erode: 0.3 });
      o.add(a, b, g, shaft);
      return {
        update(dt, t, z, fx) {
          const k = clamp01(t / Math.max(0.01, z.delay));
          a.material.opacity = 0.5 * Math.min(1, k * 3);
          a.scale.setScalar(r0 * (0.5 + 0.5 * easeOut(Math.min(1, k * 1.6))));
          a.rotation.y = t * 0.9;
          b.material.opacity = 0.35 * k;
          shaft.material.op = 0.75 * k * k;
          // Меч проявляется в вышине и падает в последний миг
          const f = clamp01((k - 0.72) / 0.28);
          g.position.y = 4.2 - 4.0 * f * f * f + (1 - k) * 1.6;
          g.rotation.y = 0.6 + (1 - easeOut(k)) * 2.6;
          for (const m of mats) m.opacity = (m.userData.op as number) * Math.min(1, k * 2.2);
          rate(dt, 70, () => {
            const q = R() * TAU;
            const p = at(Math.cos(q) * r0 * 0.95, Math.sin(q) * r0 * 0.95);
            fx.glow({ ...p, y: 0.1, vx: -Math.cos(q) * 2, vy: 3 + R() * 4, vz: -Math.sin(q) * 2, life: 0.7, size: 0.2, grow: -0.15, color: pick([0xffd561, 0xffffff, 0xffb020]) });
          });
        },
      };
    }
    case 'holy': {
      const a = layer(sigilTex(), 0xf0a818, r0, 0.07, false, 0);
      const b = layer(softTex(), 0xffd860, r0 * 1.15, 0.05, true, 0);
      const w = veil('gold', r0 * 0.96, 1.5, { up: 0.5, erode: 0.34 });
      const pool = ground('gold', r0, 0.06, { erode: 0.34 });
      o.add(a, b, w, pool);
      return {
        fade: 0.6,
        update(dt, t, _z, fx, life) {
          const f = Math.min(1, t / 0.4) * life;
          a.material.opacity = (0.3 + 0.06 * Math.sin(t * 4)) * f;
          pool.material.op = 0.55 * f;
          b.material.opacity = 0.2 * f;
          w.material.op = 0.6 * f;
          a.rotation.y = t * 0.25;
          rate(dt, 26 * life, () => {
            const [x, zz] = inDisc(r0);
            fx.glow({ ...at(x, zz), y: 0.1, vy: 1.2 + R() * 1.4, life: 1.1, size: 0.15 + R() * 0.1, grow: -0.08, color: pick([0xffe08a, 0xffffff, 0xffc030]) });
          });
        },
      };
    }
    case 'blizzard': {
      const fr = ground('ice', r0 * 1.03, 0.06, { erode: 0.14 });
      const sw = ground('frost', r0, 0.1, { swirl: true, erode: 0.1 });
      const sw2 = ground('frost', r0 * 0.95, 1.5, { swirl: true, erode: 0.3 });
      const walls: FlowMesh[] = [];
      // Воронка: струи ветра расширяются кверху
      const funnel = own(new THREE.CylinderGeometry(1.18, 1, 1, 40, 1, true).translate(0, 0.5, 0));
      for (const [rr, h, c] of [[0.98, 2.2, 'ice'], [0.72, 3.4, 'steel'], [0.42, 4.6, 'ice'], [0.2, 5.4, 'steel']] as const) {
        const w = flow(funnel, { shape: SHAPE.wall, pal: c, rep: [3, 0.7], flow: [0.5, -0.15], chan: [0.3, 0, 0, 0.8], soft: 0.3, add: 0.15, a: 0.35, b: 0.15, heat: 0.7, erode: 0.42, op: 0 });
        w.scale.set(r0 * rr, h, r0 * rr);
        w.renderOrder = 4;
        walls.push(w);
        o.add(w);
      }
      o.add(fr, sw, sw2);
      const ice = toon(0x9ad8f8, { emissive: 0x1a7ac8, emissiveIntensity: 0.4, transparent: true, opacity: 0.9, vertexColors: true });
      const shards = Array.from({ length: 16 }, (_, i) => {
        const s = new THREE.Mesh(crystalGeo(i), ice);
        s.scale.set(1.1, 0.8 + (i % 4) * 0.15, 1.1);
        s.rotation.x = Math.PI;
        s.userData = { p: i / 16, a: i * 2.4, d: r0 * Math.sqrt((i + 0.5) / 16) * 0.95 };
        o.add(s);
        return s;
      });
      // Ледяные зубцы по краю
      const crown: THREE.Mesh[] = [];
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU + R() * 0.2;
        const h = 0.8 + R() * 1.1;
        const m = new THREE.Mesh(crystalGeo(i), ice);
        m.userData.h = h;
        m.position.set(Math.cos(a) * r0 * 0.98, -0.05, Math.sin(a) * r0 * 0.98);
        m.rotation.set(Math.sin(a) * 0.45, R() * 3, -Math.cos(a) * 0.45);
        crown.push(m);
        o.add(m);
      }
      return {
        fade: 0.7,
        update(dt, t, _z, fx, life) {
          const f = Math.min(1, t / 0.5) * life;
          // Метель стоит долго: сквозь неё должно быть видно и героев, и врагов
          fr.material.op = 0.6 * f;
          sw.material.op = 0.34 * f;
          sw2.material.op = 0.14 * f;
          sw.rotation.y = -t * 2.6;
          sw2.rotation.y = -t * 4.2;
          walls.forEach((w, i) => {
            w.rotation.y = -t * (2.4 + i * 1.5);
            w.material.op = [0.5, 0.36, 0.3, 0.26][i] * f;
          });
          for (const m of crown) m.scale.set(1.5, Math.max(0.01, m.userData.h * easeOut(Math.min(1, t / 0.35)) * life), 1.5);
          for (const s of shards) {
            const u = (t * 1.5 + s.userData.p) % 1;
            const a = s.userData.a + Math.floor(t * 1.5 + s.userData.p) * 1.7;
            const d = s.userData.d;
            s.visible = life > 0.5 && t > 0.3;
            s.position.set(Math.cos(a) * d + (1 - u) * 1.6, 7 * (1 - u * u) - 0.1, Math.sin(a) * d);
            s.rotation.z = -0.22;
            if (u > 0.93 && R() < dt * 22) fx.burst(o.position.x + s.position.x, 0.2, o.position.z + s.position.z, { n: 3, speed: 2.2, up: 1.6, life: 0.4, size: 0.12, colors: [0xffffff, 0x9fe8ff], gravity: 6 });
          }
          rate(dt, 120 * life, () => {
            // Снег несётся по кругу
            const a = R() * TAU;
            const d = r0 * (0.2 + R() * 0.85);
            const v = 5 + R() * 4;
            fx.glow({ ...at(Math.cos(a) * d, Math.sin(a) * d), y: 0.2 + R() * 2.8, vx: Math.sin(a) * v, vy: (R() - 0.4) * 1.4, vz: -Math.cos(a) * v, life: 0.55, size: 0.12 + R() * 0.12, color: pick([0xffffff, 0xd8f4ff, 0x9fe0ff]) });
            if (R() < 0.12) fx.puff({ ...at(Math.cos(a) * d, Math.sin(a) * d), y: 0.4 + R(), vx: Math.sin(a) * 3, vz: -Math.cos(a) * 3, life: 0.9, size: 1.1, grow: 1, color: 0xe8f6ff, alpha: 0.2 });
          });
        },
      };
    }
    case 'storm': {
      const rg = border(0x2a8af0, r0);
      const sh = layer(softTex(), 0x1a2a4a, r0 * 1.25, 0.06, false, 0);
      const rn = layer(runeTex(), 0x4ab0ff, r0 * 0.96, 0.09, false, 0);
      const wind = veil('storm', r0 * 0.94, 5.2, { around: 0.4, up: 0.1, erode: 0.42, a: 0.3 });
      const wet = ground('storm', r0 * 0.95, 0.07, { swirl: true, erode: 0.36 });
      o.add(sh, rg, rn, wind, wet);
      const cloud = new THREE.Group();
      cloud.position.y = 5.8;
      o.add(cloud);
      const puffs: THREE.Sprite[] = [];
      const N = 22;
      for (let i = 0; i < N; i++) {
        const a = i * 2.4;
        const d = r0 * 0.88 * Math.sqrt((i + 0.4) / N);
        const top = i % 3 === 0;
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex(), color: top ? 0x8a9cc4 : i % 2 ? 0x3a4668 : 0x55648c, transparent: true, opacity: 0, depthWrite: false, rotation: Math.sin(i * 3.1) * 0.5 }));
        const w = 5.6 - d * 0.35;
        s.scale.set(w, w * 0.72, 1);
        s.position.set(Math.cos(a) * d, Math.sin(i * 1.9) * 0.3 + (top ? 0.8 : 0), Math.sin(a) * d * 0.8);
        s.renderOrder = top ? 6 : 5;
        puffs.push(s);
        cloud.add(s);
      }
      const lit = Array.from({ length: 3 }, () => {
        const s = glowSprite(0x9ad8ff, 4.5, 0);
        s.renderOrder = 7;
        cloud.add(s);
        return s;
      });
      let flash = 0;
      return {
        fade: 0.8,
        update(dt, t, _z, fx, life) {
          const f = Math.min(1, t / 0.6) * life;
          rg.material.opacity = 0.28 * f;
          sh.material.opacity = 0.42 * f;
          rn.material.opacity = 0.12 * f;
          wind.material.op = 0.45 * f;
          wet.material.op = 0.55 * f;
          wet.rotation.y = -t * 1.6;
          rn.rotation.y = -t * 0.5;
          cloud.rotation.y = t * 0.35;
          const g = 0.4 + 0.6 * easeOut(Math.min(1, t / 0.6));
          cloud.scale.set(g, g, g);
          puffs.forEach((s, i) => {
            s.material.opacity = (0.55 + 0.06 * Math.sin(t * 2 + i)) * f;
            s.position.y += Math.sin(t * 1.3 + i) * dt * 0.12;
          });
          flash -= dt;
          if (flash <= 0) {
            flash = 0.1 + R() * 0.25;
            const s = pick(lit);
            const a = R() * TAU;
            s.position.set(Math.cos(a) * r0 * 0.6 * R(), -0.2, Math.sin(a) * r0 * 0.6 * R());
            s.material.opacity = 0.9 * f;
          }
          for (const s of lit) s.material.opacity *= Math.exp(-dt * 9);
          rate(dt, 85 * life * f, () => {
            const [x, zz] = inDisc(r0 * 0.95);
            fx.glow({ ...at(x + 0.6, zz), y: 5.6, vx: -2.2, vy: -17, life: 0.32, size: 0.3, shape: 'spark', color: 0xbfe0ff });
            if (R() < 0.35) fx.glow({ ...at(x, zz), y: 0.1, vx: (R() - 0.5) * 2, vy: 1.6, vz: (R() - 0.5) * 2, life: 0.22, size: 0.08, color: 0xd8f0ff, gravity: 8 });
          });
        },
      };
    }
    case 'rift': {
      const hole = layer(softTex(), 0x08000f, r0 * 1.25, 0.07, false, 0);
      o.add(layer(softTex(), 0x08000f, r0 * 0.9, 0.075, false, 0.9));
      const s1 = ground('shadow', r0 * 0.98, 0.09, { swirl: true, erode: 0.08 });
      const s2 = ground('arcane', r0 * 0.72, 0.12, { swirl: true, erode: 0.2 });
      const s3 = ground('raven', r0 * 0.38, 0.14, { swirl: true, erode: 0.2 });
      const rg = border(0x8a2aff, r0);
      const cr = layer(crackTex(), 0x9a3aff, r0 * 1.1, 0.065, true, 0);
      o.add(hole, cr, s1, s2, s3, rg);
      // Чёрное ядро с горящим ободом висит над дырой
      const core = new THREE.Group();
      core.position.y = 1.5;
      const ball = new THREE.Mesh(G.sphere(0.6, 24, 18), new THREE.MeshBasicMaterial({ color: 0x07000f }));
      const rim = shell('shadow', 1.5);
      rim.renderOrder = 4;
      const rim2 = glowSprite(0xe0b0ff, 1.9, 0.8);
      const d1 = ground('arcane', 1.8, 0, { swirl: true, erode: 0.12 });
      d1.material.op = 1;
      const d2 = new THREE.Mesh(flatGeo, texMat(ringTex(), 0xf0d8ff, 0.8));
      d2.scale.setScalar(1.05);
      const disc = new THREE.Group();
      d1.renderOrder = d2.renderOrder = 6;
      disc.add(d1, d2);
      disc.rotation.set(0.42, 0, 0.2);
      core.add(rim, rim2, ball, disc);
      o.add(core);
      // Осколки земли кружат и всасываются
      const rocks = Array.from({ length: 12 }, (_, i) => {
        const m = new THREE.Mesh(G.dodeca(0.12 + (i % 3) * 0.05), toon(0x4a3a5a, { emissive: 0x4a1a8a, emissiveIntensity: 0.5 }));
        m.userData.p = i / 12;
        o.add(m);
        return m;
      });
      return {
        fade: 0.25,
        update(dt, t, z, fx, life) {
          const f = Math.min(1, t / 0.35) * life;
          const end = clamp01((t - (z.dur + z.delay - 0.35)) / 0.35);
          hole.material.opacity = 0.95 * f;
          s1.material.op = 0.95 * f;
          s2.material.op = 0.85 * f;
          s3.material.op = 0.8 * f;
          rg.material.opacity = 0.28 * f;
          cr.material.opacity = 0.35 * f;
          s1.rotation.y = t * 3.2;
          s2.rotation.y = t * 5.4;
          s3.rotation.y = t * 8;
          const c = f * (1 + 0.06 * Math.sin(t * 26)) * (1 - end * 0.75);
          core.scale.setScalar(Math.max(0.01, c));
          d1.rotation.y = t * 9;
          rim.material.op = f;
          rocks.forEach((m, i) => {
            const u = (t * 0.7 + m.userData.p) % 1;
            const d = r0 * (1 - u) * 0.95 + 0.2;
            const a = i * 2.4 + u * 7;
            m.position.set(Math.cos(a) * d, 0.15 + u * u * 1.4, Math.sin(a) * d);
            m.rotation.set(t * 4 + i, t * 3, 0);
            m.scale.setScalar(Math.max(0.01, f * (u > 0.85 ? (1 - u) / 0.15 : 1)));
          });
          rate(dt, 110 * life, () => {
            const a = R() * TAU;
            const d = r0 * (0.5 + R() * 0.5);
            const v = d * 1.9;
            fx.glow({ ...at(Math.cos(a) * d, Math.sin(a) * d), y: 0.1 + R() * 0.5, vx: -Math.cos(a) * v + Math.sin(a) * 4, vy: 1.5, vz: -Math.sin(a) * v - Math.cos(a) * 4, life: 0.5, size: 0.22, grow: -0.25, color: pick([0xa45bff, 0xe0b0ff, 0x6a1ae0, 0x7dff9a]) });
          });
        },
      };
    }
    case 'beam': {
      // Синее пламя со скрещённых клинков: поток с языками огня по краям
      const len = r0;
      const g = new THREE.Group();
      g.position.y = 1.2;
      o.add(g);
      const beams: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
      // Объём — из скрещённых лент с мягкими краями; узор бежит от клинков к цели
      const rib = own(new THREE.PlaneGeometry(1, 1, 1, 8).rotateX(Math.PI / 2).translate(0, 0, 0.5));
      const rp = rib.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rp.count; i++) rp.setX(i, rp.getX(i) * (0.22 + 0.78 * Math.pow(rp.getZ(i), 0.6)));
      const flowTex = streamTex().clone();
      flowTex.repeat.set(1, 1.6);
      for (const [c, w, op, add] of [
        [0x1a3fb0, 3.2, 0.5, false],
        [0x4a86ff, 1.6, 0.3, true],
        [0xe2eeff, 0.6, 0.6, true],
      ] as const) {
        for (let q = 0; q < 3; q++) {
          const m = new THREE.Mesh(rib, texMat(flowTex, c, op, add));
          m.material.polygonOffset = false;
          m.rotation.z = (q / 3) * Math.PI;
          m.position.z = 0.3;
          m.userData = { w, op: q ? op * 0.6 : op };
          m.renderOrder = 6;
          beams.push(m);
          g.add(m);
        }
      }
      // Труба живого пламени вокруг потока
      const jacketGeo = own(new THREE.CylinderGeometry(1, 0.35, 1, 20, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2));
      const jackets = [[1, 'raven', 0.36], [0.45, 'raven', 0.26]].map(([w, pal, er]) => {
        const m = flow(jacketGeo, { shape: SHAPE.wall, pal: pal as PalId, rep: [2, 1.4], flow: [0.35, -3], chan: [0.35, 0.45, 0, 0.35], turn: true, soft: 0.22, add: 0.75, a: 0.75, b: 0.05, heat: 0.75, erode: er as number, op: 0 });
        m.userData.w = w;
        m.renderOrder = 6;
        g.add(m);
        return m;
      });
      const scar = flow(trailGeo, { shape: SHAPE.trail, pal: 'raven', rep: [0.8, 1.2], flow: [0, -0.4], chan: [0.5, 0.5, 0, 0], soft: 0.25, add: 0.3, a: 0.3, heat: 0.5, erode: 0.3, op: 0 });
      scar.scale.set(3, 1, -len * 0.98);
      scar.position.set(0, 0.09, 0.6);
      scar.renderOrder = 2;
      o.add(scar);
      const boom = shell('raven', 1.9, 0);
      boom.position.set(0, 0.9, len * 0.93);
      o.add(boom);
      const sparks = [-1, 1].map((s) => {
        const e = glowSprite(0x8ab4ff, 0.9, 0.95);
        e.position.set(0.16 * s, 0.06, 0.5);
        g.add(e);
        return e;
      });
      const sc = layer(softTex(), 0x4a86ff, 1, 0.07, true, 0);
      sc.scale.set(2.4, 1, len * 0.62);
      sc.position.z = len * 0.5;
      const burn = new THREE.Mesh(trailGeo, texMat(crackTex(), 0x4a80ff, 0));
      burn.scale.set(3.4, 1, -len * 0.95);
      burn.position.set(0, 0.08, 0.6);
      o.add(sc, burn);
      const end = glowSprite(0x7aa8ff, 4.2, 0.8);
      const endS = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), color: 0xe2eeff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      end.position.set(0, 0.8, len * 0.93);
      endS.position.copy(end.position);
      o.add(end, endS);
      return {
        fade: 0.25,
        update(dt, t, z, fx, life) {
          const on = easeOut(clamp01((t - z.delay * 0.5) / 0.18)) * life;
          beams.forEach((m, i) => {
            const w = m.userData.w * (1 + Math.sin(t * 55 + i * 2) * 0.09) * (0.15 + 0.85 * on);
            m.scale.set(w, 1, Math.max(0.01, len * on));
            m.material.opacity = m.userData.op * on;
          });
          flowTex.offset.y = -t * 3.2;
          for (const m of jackets) {
            m.scale.set(m.userData.w, m.userData.w, Math.max(0.01, len * on));
            m.rotation.z = t * 5;
            m.material.op = on;
          }
          scar.material.op = 0.7 * on;
          boom.material.op = on;
          boom.scale.setScalar(1.7 + R() * 0.4);
          g.rotation.x = 0.06;
          sc.material.opacity = 0.55 * on;
          burn.material.opacity = 0.8 * on;
          for (const e of sparks) e.scale.setScalar(0.7 + R() * 0.5 + (on < 0.1 ? 0.6 : 0));
          end.scale.setScalar(Math.max(0.01, (3.6 + R()) * on));
          endS.scale.setScalar(Math.max(0.01, (3 + R() * 1.6) * on));
          endS.material.rotation += dt * 9;
          const [sn, cs] = [Math.sin(o.rotation.y), Math.cos(o.rotation.y)];
          rate(dt, 150 * on, () => {
            const d = 1 + R() * (len - 1);
            const s = (R() - 0.5) * (0.6 + d * 0.22);
            fx.glow({ x: o.position.x + sn * d + cs * s, y: 0.3 + R() * 1.3, z: o.position.z + cs * d - sn * s, vx: sn * 5 + (R() - 0.5) * 2, vy: 1 + R() * 1.5, vz: cs * 5 + (R() - 0.5) * 2, life: 0.4, size: 0.26, grow: -0.35, color: pick([0x5a92ff, 0xc8dcff, 0x2a52d8]) });
          });
        },
      };
    }
    case 'grove': {
      const T = groveTree();
      const k0 = r0 / GROVE_REACH;
      T.floor.scale.setScalar(k0);
      // Мягкая тень кроны и мшистая земля — дерево стоит на лугу, а не на голом месте
      const soil = layer(softTex(), 0x3f6a24, r0 * 1.05, 0.05, false, 0);
      const shade = layer(softTex(), 0x0c1606, 3.1, 0.065, false, 0);
      const rg = border(0x3aa020, r0);
      const life0 = ground('nature', r0 * 0.96, 0.07, { swirl: true, erode: 0.5, heat: 0.5 });
      const wave = new THREE.Mesh(flatGeo, texMat(ringTex(), 0xa8f060, 0, true));
      wave.position.y = 0.09;
      wave.renderOrder = 2;
      o.add(soil, shade, life0, rg, wave, T.g);
      // Сердце в дупле: горит и бьётся
      const core = new THREE.Group();
      const sap = flow(G.sphere(0.158, 20, 14), { shape: SHAPE.ball, pal: 'nature', rep: [2.2, 1.6], flow: [0.12, 0.5], chan: [0.35, 0.4, -0.5, 0], bias: 0.35, soft: 0.4, add: 0.35, a: 0.2, erode: 0.35, op: 0.9 });
      core.add(new THREE.Mesh(G.ico(0.15, 2), toon(0x4a6a1c, { emissive: 0x7a9a1c, emissiveIntensity: 0.5, rough: 0.3 })), sap);
      core.position.set(T.heart[0], T.heart[1], T.heart[2] - 0.2);
      const beam = glowSprite(0x9cff4a, 1.7, 0);
      beam.position.set(T.heart[0], T.heart[1], T.heart[2] + 0.12);
      T.tree.add(core, beam);
      const buds = T.drops.filter((_, i) => i % 2 === 0).map((p) => {
        const s = glowSprite(0xffc890, 0.5, 0);
        s.position.set(...p);
        T.tree.add(s);
        return s;
      });
      const beat = 0.7;
      let shed = false;
      return {
        fade: 1.1,
        update(dt, t, z, fx, life) {
          // Тянется вверх вместе с замахом посоха; в конце листва облетает, ветви втягиваются в ствол, ствол — в землю
          const up = clamp01(t / (z.delay + 0.42));
          T.u.grow.value = life < 1 ? easeOut(life) : 1 - Math.pow(1 - up, 1.7);
          const q = T.u.grow.value;
          const pop = 1 + 0.07 * Math.sin(clamp01((t - z.delay) / 0.45) * Math.PI * 2) * (t < z.delay + 0.45 ? 1 : 0);
          T.tree.scale.set(0.72 + 0.28 * q, (0.5 + 0.5 * q) * pop, 0.72 + 0.28 * q);
          T.tree.position.y = -0.35 * (1 - q);
          // Удар сердца: сок бежит по корням и приходит к плетям
          const ph = (((t - z.delay + 0.24) % beat) + beat) % beat / beat;
          const on = t > z.delay - 0.24 && life >= 1 ? 1 : 0;
          T.u.pulse.value = on ? 0.02 + ph * 1.15 : -1;
          const thump = on * Math.exp(-ph * 5);
          T.u.shake.value = (t < z.delay + 0.5 ? smoothDrop(t - z.delay) : 0) + thump * 0.3 + (1 - life) * 0.6;
          T.u.heart.value = (0.75 + 0.9 * thump) * Math.min(1, t / 0.4) * life;
          core.scale.setScalar(Math.max(0.01, (1 + 0.32 * thump) * smoothUp((q - 0.45) / 0.3)));
          core.scale.y *= 1.35;
          beam.material.opacity = (0.26 + 0.3 * thump) * smoothUp((q - 0.45) / 0.3) * life;
          beam.scale.setScalar(1.5 + 0.7 * thump);
          buds.forEach((s, i) => (s.material.opacity = (0.24 + 0.1 * Math.sin(t * 3 + i * 1.7)) * smoothUp((q - 0.8) / 0.2) * life));
          const f = Math.min(1, t / 0.6) * life;
          soil.material.opacity = 0.62 * f;
          shade.material.opacity = 0.55 * smoothUp((q - 0.3) / 0.6);
          rg.material.opacity = 0.26 * f;
          life0.material.op = 0.2 * f;
          life0.rotation.y = -t * 0.35;
          // Живая волна от ствола — союзники лечатся в её такт
          wave.scale.setScalar(Math.max(0.01, r0 * (0.12 + 0.86 * easeOut(ph))));
          wave.material.opacity = on * 0.2 * (1 - ph) * (1 - ph) * life;
          if (life < 1 && !shed) {
            shed = true;
            for (let i = 0; i < 46; i++) {
              const a = R() * TAU, d = Math.sqrt(R()) * 2.5;
              fx.puff({ ...at(Math.cos(a) * d, Math.sin(a) * d), y: 3.4 + R() * 2, vx: Math.cos(a) * (0.6 + R()), vy: 0.6 - R() * 1.6, vz: Math.sin(a) * (0.6 + R()), life: 1.5 + R() * 0.8, size: 0.3, shape: 'leaf', color: pick([0xe8c84a, 0xc8d85a, 0x8ac04a, 0xe89a3a]), alpha: 0.95, gravity: 1.4 });
            }
          }
          rate(dt, 15 * life, () => {
            const [x, zz] = inDisc(r0 * 0.9);
            if (R() < 0.6) fx.glow({ ...at(x, zz), y: 0.15, vy: 0.7 + R() * 0.7, vx: Math.sin(t + x) * 0.25, life: 1.7, size: 0.13, grow: -0.05, color: pick([0xa8ff5a, 0xe8ffb0, 0xffe88a]) });
            else fx.puff({ ...at(x * 0.42, zz * 0.42), y: 3.6 + R(), vx: Math.sin(t * 2 + x) * 0.7, vy: -0.9, vz: Math.cos(t * 2 + zz) * 0.7, life: 2.8, size: 0.24, shape: 'leaf', color: pick([0x8ac04a, 0xc8e07a, 0x5a9a3a]), alpha: 0.95 });
          });
        },
      };
    }
    case 'moon': {
      const m = new THREE.Group();
      o.add(m);
      const ball = new THREE.Mesh(G.sphere(1.5, 32, 22), new THREE.MeshBasicMaterial({ map: paleMoonTex(), color: 0xffffff }));
      const h1 = glowSprite(0x4a80e0, 7, 0, false);
      const h2 = glowSprite(0xc8dcff, 4.4, 0);
      const ringM = new THREE.Mesh(flatGeo, texMat(ringTex(), 0xc8dcff, 0));
      ringM.scale.setScalar(2.4);
      ringM.renderOrder = 5;
      ringM.rotation.x = 0.55;
      m.add(h1, h2, ball, ringM);
      const shaft = veil('moon', 2.6, 7, { geo: beamGeo, up: 0.35, around: 0.05, erode: 0.38 });
      const g1 = border(0x4a80e0, r0);
      const tide = ground('moon', r0 * 0.97, 0.07, { swirl: true, erode: 0.38 });
      o.add(tide);
      const g2 = layer(softTex(), 0x9ac0ff, r0 * 0.7, 0.06, true, 0);
      const g3 = layer(runeTex(), 0x7aa8f0, 2.6, 0.09, false, 0);
      o.add(shaft, g1, g2, g3);
      return {
        fade: 0.7,
        update(dt, t, _z, fx, life) {
          const f = easeOut(Math.min(1, t / 0.7)) * life;
          m.position.set(0, 4 + 2 * f + Math.sin(t * 1.4) * 0.12, -1.8);
          m.scale.setScalar(Math.max(0.01, f));
          ball.rotation.set(0.25, t * 0.22, 0);
          ringM.rotation.y = t * 0.6;
          h1.material.opacity = (0.5 + 0.08 * Math.sin(t * 3)) * f;
          h2.material.opacity = 0.26 * f;
          ringM.material.opacity = 0.3 * f;
          shaft.material.op = 0.4 * f;
          tide.material.op = 0.42 * f;
          tide.rotation.y = -t * 0.7;
          g1.material.opacity = 0.32 * f;
          g2.material.opacity = 0.26 * f;
          g3.material.opacity = 0.25 * f;
          g3.rotation.y = -t * 0.8;
          rate(dt, 34 * life, () => {
            const [x, zz] = inDisc(r0 * 0.9);
            fx.glow({ ...at(x, zz), y: 0.2 + R() * 2.5, vy: 0.5 + R() * 0.5, life: 1.2, size: 0.13, color: pick([0xffffff, 0xbfe0ff, 0x7aa8ff]) });
          });
        },
      };
    }
    case 'volcano': {
      const body = new THREE.Mesh(volcanoGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }));
      const lake = ground('lava', 0.85, 2.5, { erode: 0.05, heat: 1 });
      const gl = glowSprite(0xff6a18, 4.2, 0.6);
      gl.position.y = 3.1;
      const cr = layer(crackTex(), 0xff5a10, r0 * 1.25, 0.07, true, 0);
      const sc = layer(scorchTex(), 0xffffff, r0 * 1.15, 0.05, false, 0);
      const pool = ground('lava', r0 * 1.15, 0.06, { erode: 0.2, heat: 1 });
      const mt = new THREE.Group();
      mt.add(body, lake, gl);
      // Ручьи лавы
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU - 0.26 + Math.sin(i * 2.3) * 0.2;
        const p = ([[0.84, 3.0], [1.12, 2.62], [1.46, 1.84], [1.95, 0.98], [2.5, 0.36], [3.15, 0.08]] as [number, number][]).map(([d, y], k) => [Math.cos(a + Math.sin(k * 1.7 + i) * 0.17) * d * 0.96, y, Math.sin(a + Math.sin(k * 1.7 + i) * 0.17) * d * 0.96] as [number, number, number]);
        const s = flow(tube(`vlcS${i}`, p, 0.11 + (i % 3) * 0.03, 0.22, 7, 30), { shape: SHAPE.ball, pal: 'lava', rep: [0.5, 1.1], flow: [0, 0.35], chan: [0.3, 0.35, -0.6, 0], bias: 0.5, soft: 0.1, add: 0.4, a: 0, erode: -0.2 });
        mt.add(s);
      }
      const rocks = toon(0x4a3a34, { rough: 0.95 });
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4;
        const s = new THREE.Mesh(G.dodeca(0.28 + (i % 3) * 0.12), rocks);
        s.position.set(Math.cos(a) * (2.6 + (i % 3) * 0.35), 0.12, Math.sin(a) * (2.6 + (i % 3) * 0.35));
        s.rotation.set(i, i * 2, 0);
        mt.add(s);
      }
      o.add(mt, sc, cr, pool);
      return {
        fade: 0.8,
        update(dt, t, z, fx, life) {
          const k = clamp01(t / (z.delay + 0.15));
          const s = easeOut(k) * life;
          mt.position.set(Math.sin(t * 47) * 0.04, -3.1 * (1 - s), Math.cos(t * 53) * 0.04);
          const hot = 0.75 + 0.25 * Math.sin(t * 7);
          lake.material.op = s;
          gl.material.opacity = 0.55 * hot * s;
          gl.scale.setScalar(4 + Math.sin(t * 9) * 0.4);
          cr.material.opacity = 0.4 * s;
          sc.material.opacity = 0.85 * s;
          pool.material.op = 0.95 * s;
          rate(dt, 70 * life, () => {
            const a = R() * TAU;
            const p = at(Math.cos(a) * 0.4, Math.sin(a) * 0.4);
            fx.glow({ ...p, y: 2.7, vx: Math.cos(a) * 1.6, vy: 5 + R() * 5, vz: Math.sin(a) * 1.6, life: 1, size: 0.2 + R() * 0.2, color: pick([0xffd060, 0xff8a20, 0xff4a10]), gravity: 9 });
            if (R() < 0.3) fx.puff({ ...p, y: 3, vx: 0.6 + R(), vy: 2.2 + R(), life: 2, size: 1.1, grow: 1.4, color: pick([0x5a4e48, 0x7a6c64]), alpha: 0.4 });
          });
        },
      };
    }
    case 'lavaball':
    case 'rocketfall':
    case 'minimeteor': {
      const col = z0.k === 'rocketfall' ? 0xffb030 : 0xff6a1a;
      const a = border(col, r0);
      const b = layer(softTex(), col, r0, 0.07, true, 0.1);
      o.add(a, b);
      let fall: THREE.Group | null = null;
      if (z0.k === 'rocketfall') {
        fall = new THREE.Group();
        const m = rocketModel(1.5);
        m.rotation.x = Math.PI / 2;
        fall.add(m);
        const t1 = new THREE.Group();
        stream(t1, 'fire', 1, 4);
        t1.rotation.x = Math.PI / 2;
        fall.add(t1);
        const fl = glowSprite(0xffc050, 1.6, 0.9);
        fl.position.y = 0.6;
        fall.add(fl);
      } else if (z0.k === 'minimeteor') {
        fall = new THREE.Group();
        const rock = new THREE.Mesh(G.dodeca(0.45), toon(0x5a4030, { emissive: 0xff4a10, emissiveIntensity: 0.7 }));
        addOutline(rock, 0.03);
        fall.add(rock, glowSprite(0xff7020, 2.2, 0.8), glowSprite(0xfff0a0, 1.1, 0.8));
        const tail = new THREE.Group();
        stream(tail, 'fire', 1.7, 5);
        fall.add(shell('fire', 0.95));
        tail.lookAt(7, -16, 5);
        fall.add(tail);
      }
      if (fall) o.add(fall);
      return {
        update(dt, t, z, fx) {
          const left = z.delay - t;
          const k = clamp01(t / Math.max(0.01, z.delay));
          a.rotation.y = t * 1.6;
          a.material.opacity = 0.22 + 0.08 * Math.sin(t * 20);
          b.scale.setScalar(Math.max(0.01, r0 * k));
          b.material.opacity = 0.05 + 0.14 * k;
          if (!fall) return;
          const T = z0.k === 'rocketfall' ? 0.5 : 0.7;
          fall.visible = left < T;
          const u = clamp01(left / T);
          if (z0.k === 'rocketfall') fall.position.set(-u * 2.2, u * 13 + 0.3, -u * 1.4);
          else {
            fall.position.set(-u * 6, u * 14 + 0.3, -u * 4.3);
            fall.children[0].rotation.x += dt * 5;
          }
          if (fall.visible) rate(dt, 50, () => {
            // След — вдоль всего пути за кадр: иначе при редких кадрах дым собирается в один белый шар
            const back = (R() * dt) / T;
            const P = fall!.position;
            const uz = Math.max(0.05, u);
            const p = { x: o.position.x + P.x * (1 + back / uz) + (R() - 0.5) * 0.3, y: P.y + 0.6 + back * 13, z: o.position.z + P.z * (1 + back / uz) + (R() - 0.5) * 0.3 };
            fx.glow({ ...p, vx: R() - 0.5, vy: 1, vz: R() - 0.5, life: 0.4, size: 0.45, grow: -0.6, color: pick([0xff7020, 0xffd040]) });
            if (R() < 0.35) fx.puff({ ...p, y: p.y + 0.7, vy: 0.4, life: 0.8, size: 0.32, grow: 0.8, color: 0x8a7c70, alpha: 0.24 });
          });
        },
      };
    }
    case 'trap': {
      const T = trapModel();
      T.g.scale.setScalar(1.15);
      o.add(T.g);
      const rg = border(0x9ae04a, r0);
      const g = glowSprite(0xb8ff6a, 0.5, 0.7);
      g.position.y = 0.2;
      o.add(rg, g);
      return {
        fade: 0.25,
        update(_dt, t, _z, _fx, life) {
          const k = easeOut(Math.min(1, t / 0.25));
          T.g.position.y = (1 - k) * 0.8;
          const shut = 1 - life;
          for (const j of T.jaws) j.rotation.x = -shut * 1.35;
          rg.material.opacity = (0.22 + 0.08 * Math.sin(t * 4)) * life;
          g.material.opacity = (0.45 + 0.25 * Math.sin(t * 6)) * life;
        },
      };
    }
    case 'lava': {
      const a = layer(scorchTex(), 0xffffff, r0 * 1.08, 0.05, false, 0);
      const b = layer(crackTex(), 0xff5a10, r0, 0.07, true, 0);
      const c = ground('lava', r0 * 1.02, 0.06, { erode: 0.16, heat: 1 });
      a.rotation.y = b.rotation.y = R() * 6;
      o.add(a, b, c);
      return {
        fade: 0.5,
        update(dt, t, _z, fx, life) {
          const f = Math.min(1, t / 0.2) * life;
          a.material.opacity = 0.8 * f;
          b.material.opacity = 0.3 * f;
          c.material.op = f;
          rate(dt, 9 * r0 * life, () => {
            const [x, zz] = inDisc(r0 * 0.9);
            fx.glow({ ...at(x, zz), y: 0.1, vy: 1.3 + R() * 1.4, life: 0.6, size: 0.4, grow: -0.5, color: pick([0xff6a18, 0xffb030, 0xff4a10]) });
            if (R() < 0.25) fx.glow({ ...at(x, zz), y: 0.1, vx: R() - 0.5, vy: 3 + R() * 2, vz: R() - 0.5, life: 0.8, size: 0.1, color: 0xffe08a, gravity: 6 });
          });
        },
      };
    }
    case 'duskfire': {
      // Дорога сумеречного пламени за рывком вороньего клинка: выжженная полоса, живой огонь на ней и ряд высоких языков.
      // Огонь бежит вслед за героем, а под конец гаснет от начала дороги к концу
      const W = r0 * 1.22;
      const strip = (w: number, y: number, op: FlowOpts) => {
        const m = flow(roadGeo, op);
        m.position.y = y;
        m.userData.w = w;
        o.add(m);
        return m;
      };
      const F = natureOf('dusk').chan;
      // Отсвет на земле, гарь, пламя
      const halo = strip(W * 1.75, 0.05, { shape: SHAPE.road, pal: [0x1a0838, 0x4a1a9a, 0x7a3ae0], rep: [0.6, 0.6], flow: [0, 0.1], chan: [0.9, 0.1, 0, 0], soft: 0.7, add: 0.25, b: 0, erode: 0.12, heat: 0.6, op: 0 });
      const char = strip(W * 1.1, 0.06, { shape: SHAPE.road, pal: [0x0a0418, 0x140828, 0x32125a], rep: [1.4, 1.4], flow: [0, 0], chan: [0.7, 0.3, 0, 0], soft: 0.5, add: 0, b: 0.2, erode: 0.2, heat: 0.7, op: 0 });
      const fire = strip(W, 0.08, { shape: SHAPE.road, pal: 'dusk', rep: [1.1, 0.8], flow: [0.05, 0.55], chan: F, soft: 0.3, add: 0.6, b: 0.25, erode: 0.26, warp: 0.4, heat: 0.6, op: 0 });
      const veins = strip(W * 0.92, 0.1, { shape: SHAPE.road, pal: [0x2a0878, 0x7a30f0, 0xd8b0ff], rep: [1.5, 1.5], flow: [0.03, 0.2], chan: [0.15, 0.85, 0, 0], soft: 0.2, add: 0.9, b: 0.15, erode: 0.62, heat: 0.8, op: 0 });
      const strips = [halo, char, fire, veins] as const;
      strips.forEach((m, i) => (m.renderOrder = 2 + i * 0.01));
      const n = 36;
      const bz = Blaze.take(n, 'dusk');
      o.add(bz.mesh);
      // Занавесы: сплошная рваная стенка огня, между языками не видно просветов
      const walls = [[-0.32, 1.25, -0.2], [0.3, 1.5, 0.16]].map(([x, h, tilt], i) => {
        const m = flow(curtainGeo, { shape: SHAPE.wall, pal: 'dusk', rep: [2, 0.42], flow: [0.05, -1.5 - i * 0.3], chan: [0.35, 0.25, 0, 0.4], turn: true, soft: 0.22, add: 0.6, a: 0.05, b: 0.12, erode: 0.3, warp: 0.25, heat: 0.72, op: 0 });
        m.position.x = x * r0;
        m.rotation.z = -tilt;
        m.userData.h = h;
        m.renderOrder = 3.5;
        o.add(m);
        return m;
      });
      // Языки в три неровных ряда: место вдоль дороги, поперёк, рост, свой черёд гаснуть
      const T = Array.from({ length: n }, (_, i) => ({ d: ((i + 0.5 + (R() - 0.5) * 0.7) / n) * 6.9, x: ([0.05, -0.62, 0.58][i % 3] + (R() - 0.5) * 0.3) * r0, s: (i % 3 ? 1.15 : 1.7) * (0.78 + R() * 0.45), late: R() * 0.3, on: 0 }));
      let len = 0;
      return {
        fade: 0.7,
        update(dt, t, z, fx, life) {
          o.rotation.y = z.a ?? 0;
          len = Math.min(z.arc ?? 0, len + 38 * dt);
          const L = Math.max(0.01, len);
          const born = Math.min(1, t / 0.12);
          for (const m of strips) {
            const w = m.userData.w as number;
            m.scale.set(w, 1, L + w * 2);
            m.position.z = L / 2;
            m.material.a = L / w;
          }
          // Последние полсекунды жара меньше, а после конца — рассыпается
          const dim = Math.min(1, (z.dur - t) / 0.5 + 0.35) * life;
          halo.material.op = 0.6 * born * life;
          char.material.op = 0.72 * born * Math.min(1, life * 1.6);
          fire.material.op = born * Math.min(1, life * 2);
          fire.material.erode = 0.26 + (1 - dim) * 0.5;
          veins.material.op = born * dim;
          for (const m of walls) {
            m.scale.set(r0 * 0.4, m.userData.h * (0.94 + Math.sin(t * 5 + m.position.x * 9) * 0.06) * (0.35 + 0.65 * dim), L + 0.5);
            m.position.z = -0.25;
            m.material.uniforms.uRep.value.x = Math.max(0.5, L * 0.34);
            m.material.op = born * Math.min(1, life * 1.8);
            m.material.erode = 0.3 + (1 - dim) * 0.45;
          }
          bz.tick();
          T.forEach((q, i) => {
            const lit = q.d < L + 0.35 && life > (q.d / 6.9) * 0.55 + q.late * 0.4 - 0.05;
            q.on += ((lit ? 1 : 0) - q.on) * (1 - Math.exp(-dt * (lit ? 13 : 9)));
            // Разгораясь, язык вспыхивает выше обычного
            const pop = 1 + 0.55 * Math.sin(Math.min(1, q.on) * Math.PI) * (lit ? 1 : 0);
            bz.set(i, q.x, 0.02, q.d, q.on > 0.02 ? q.s * q.on * pop * (0.93 + Math.sin(t * 6 + i * 2.1) * 0.07) : 0);
          });
          rate(dt, 6 * L * life, () => {
            const [x, zz] = [(R() * 2 - 1) * r0 * 0.8, R() * L];
            const a = z.a ?? 0;
            const p = { x: z.x + Math.cos(a) * x + Math.sin(a) * zz, z: z.z - Math.sin(a) * x + Math.cos(a) * zz };
            const w = R();
            if (w < 0.55) fx.glow({ ...p, shape: 'flame', y: 0.25 + R() * 0.5, vx: (R() - 0.5) * 0.6, vy: 1.6 + R() * 1.5, vz: (R() - 0.5) * 0.6, life: 0.55 + R() * 0.3, size: 0.24 + R() * 0.16, grow: -0.3, color: pick([0x7a2cff, 0x9a55ff, 0x5a1ad0]) });
            else if (w < 0.85) fx.glow({ ...p, shape: 'spark', y: 0.2, vx: (R() - 0.5) * 1.4, vy: 2.2 + R() * 2.4, vz: (R() - 0.5) * 1.4, life: 0.7 + R() * 0.4, size: 0.09, color: pick([0xe0b8ff, 0xb070ff]), gravity: 2.5, drag: 1 });
            else fx.puff({ ...p, y: 0.7 + R() * 0.6, vx: (R() - 0.5) * 0.5, vy: 0.9, vz: (R() - 0.5) * 0.5, life: 0.9, size: 0.5, grow: 0.8, color: pick([0x1c0f30, 0x2e1850]), alpha: 0.32, drag: 1 });
          });
        },
      };
    }
    case 'firepath': {
      // Дорога огня за фениксом: земля раскаляется и чернеет под его хвостом, над ней в рост человека встаёт пламя. Огонь
      // бежит вслед за птицей, горит волнами, а потом так же вслед выгорает, и на чёрной полосе дотлевают угли
      const LEN = PHOENIX_V * (z0.dur - PHOENIX_BURN);
      const W = r0 * 1.2;
      const strip = (w: number, y: number, op: FlowOpts) => {
        const m = flow(roadGeo, op);
        m.position.y = y;
        m.userData.w = w;
        m.renderOrder = 2 + y;
        o.add(m);
        return m;
      };
      const halo = strip(W * 1.9, 0.05, { shape: SHAPE.road, pal: [0xa03a08, 0xff8a28, 0xffc870], rep: [0.4, 0.4], flow: [0, 0.14], chan: [0.9, 0.1, 0, 0], soft: 0.9, add: 0.8, b: 0, erode: 0.08, heat: 0.5, op: 0 });
      const char = strip(W * 1.12, 0.06, { shape: SHAPE.road, pal: [0x0c0604, 0x1e0e08, 0x3a1a0c], rep: [1.3, 1.3], flow: [0, 0], chan: [0.7, 0.3, 0, 0], soft: 0.5, add: 0, b: 0.2, erode: 0.18, heat: 0.6, op: 0 });
      const coals = strip(W * 0.95, 0.07, { shape: SHAPE.road, pal: [0x7a2a08, 0xff5a10, 0xffd070], rep: [1.9, 1.2], flow: [0.012, 0.03], chan: [0.4, 0.6, 0, 0], soft: 0.2, add: 0.95, b: 0.15, erode: 0.5, warp: 0.45, heat: 0.75, op: 0 });
      const fire = strip(W, 0.09, { shape: SHAPE.road, pal: 'fire', rep: [0.9, 0.7], flow: [0.05, 0.6], chan: natureOf('fire').chan, soft: 0.3, add: 0.7, b: 0.2, erode: 0.28, warp: 0.4, heat: 0.72, op: 0 });
      const strips = [halo, char, coals, fire] as const;
      // Стена пламени — звеньями внахлёст: каждое вспыхивает под хвостом птицы и гаснет в свой черёд
      const STEP = 3.4;
      const walls = Array.from({ length: Math.ceil(LEN / STEP) * 3 }, (_, i) => {
        // Два рваных занавеса по бокам и мягкое жаркое тело между ними
        const side = (i % 3) - 1, core = side === 0, d = Math.floor(i / 3) * STEP - 0.5 + (core ? 0.9 : 0);
        const m = flow(linkGeo, core
          ? { shape: SHAPE.wall, pal: 'fire', rep: [1.1, 0.3], flow: [0.03, -1.1], chan: [0.6, 0.15, 0, 0.25], turn: true, soft: 0.6, add: 0.8, a: 0.02, b: 0.45, erode: 0.12, warp: 0.3, heat: 0.7, op: 0 }
          : { shape: SHAPE.wall, pal: 'fire', rep: [1.6, 0.5], flow: [0.05 * side, -1.5 - R() * 0.4], chan: [0.3, 0.3, 0, 0.4], turn: true, soft: 0.26, add: 0.65, a: 0.03, b: 0.42, erode: 0.24, warp: 0.35, heat: 0.8, op: 0 });
        m.position.set(side * (0.3 + R() * 0.2) * r0, 0.02, d);
        m.rotation.z = -side * (0.08 + R() * 0.12);
        m.renderOrder = core ? 3.4 : 3.5;
        o.add(m);
        return { m, d, h: core ? 2.6 : 2.5 + R() * 0.9, op: core ? 0.6 : 1, erode: core ? 0.12 : 0.24, on: 0, ph: R() * 6 };
      });
      // Языки в четыре неровных ряда: посередине выше, по краям — низкие лепестки
      const n = [48, 72, 92][DETAIL.level - 1];
      const bz = Blaze.take(n, 'fire');
      bz.foot = 0.75;
      o.add(bz.mesh);
      const row = [0.05, -0.48, 0.44, -0.72, 0.7];
      const T = Array.from({ length: n }, (_, i) => {
        const k = i % 5;
        return { d: ((i + 0.5 + (R() - 0.5) * 0.9) / n) * (LEN + 0.6), x: (row[k] + (R() - 0.5) * 0.26) * r0, s: (k === 0 ? 2.9 : k < 3 ? 2.2 : 1.45) * (0.72 + R() * 0.5), late: (R() - 0.35) * 0.55, on: 0 };
      });
      // Вспыхнув, пламя оседает: сквозь него должно быть видно врагов
      const calm = (d: number, t: number) => 0.8 + 0.2 * Math.exp(-Math.max(0, t - d / PHOENIX_V - 0.55) / 0.5);
      return {
        fade: 2.4,
        update(dt, t, z, fx, life) {
          o.rotation.y = z.a ?? 0;
          // Огонь отстаёт от птицы на длину хвоста
          const L = Math.max(0.01, Math.min(z.arc ?? 0, (t - 0.13) * PHOENIX_V));
          const ash = Math.min(L, roadAsh(t));
          const born = Math.min(1, t / 0.15);
          // Земля остывает медленнее, чем гаснет пламя
          const cool = Math.pow(life, 0.8);
          for (const m of strips) {
            const w = m.userData.w as number;
            m.scale.set(w, 1, L + w * 2);
            m.position.z = L / 2;
            m.material.a = L / w;
          }
          const gone = (m: FlowMesh) => -Math.max(0.001, ash / (m.userData.w as number));
          halo.material.b = gone(halo);
          fire.material.b = gone(fire);
          halo.material.op = 0.34 * born * clamp01((L - ash) * 0.6) * (0.9 + Math.sin(t * 7) * 0.1);
          fire.material.op = born * clamp01((L - ash) * 0.6);
          char.material.op = 0.86 * born * Math.min(1, life * 1.5);
          coals.material.op = born * Math.min(1, cool * 1.5);
          coals.material.erode = 0.54 + Math.sin(t * 3.1) * 0.03 + (1 - cool) * 0.15;
          // Угли остывают: из жёлтых — в тускло-рыжие
          coals.material.uniforms.uHeat.value = 0.75 * (0.3 + 0.7 * cool * cool);
          for (const c of walls) {
            const lit = L > c.d + STEP * 0.55 && ash < c.d + STEP * 0.5;
            c.on += ((lit ? 1 : 0) - c.on) * (1 - Math.exp(-dt * (lit ? 12 : 4.5)));
            c.m.visible = c.on > 0.02;
            if (!c.m.visible) continue;
            // Вал жара пробегает по дороге: пламя дышит волнами, а не стоит забором
            const wave = 1 + 0.16 * Math.sin(c.d * 0.75 - t * 4.2) + 0.07 * Math.sin(t * 9 + c.ph);
            const flare = lit ? 1 + 0.7 * Math.sin(Math.min(1, c.on) * Math.PI) : 1;
            const len = Math.min(STEP * 1.75, Math.max(0.6, L - c.d + 0.4));
            c.m.scale.set(r0 * 0.24, c.h * wave * flare * (0.3 + 0.7 * c.on) * calm(c.d, t), len);
            c.m.material.uniforms.uRep.value.x = Math.max(0.5, len * 0.32);
            c.m.material.op = c.op * Math.min(1, c.on * 1.5);
            c.m.material.erode = c.erode + (1 - c.on) * 0.5;
          }
          bz.tick();
          // Верхушки сносит туда, куда пролетела птица
          bz.lean.set(0, 0, 0);
          T.forEach((q, i) => {
            const lit = L > q.d && ash < q.d + q.late * 3 && t - q.d / PHOENIX_V < PHOENIX_BURN + q.late && life > 0.55;
            q.on += ((lit ? 1 : 0) - q.on) * (1 - Math.exp(-dt * (lit ? 13 : 6)));
            const pop = lit ? 1 + 0.8 * Math.sin(Math.min(1, q.on) * Math.PI) : 1;
            const wave = 1 + 0.2 * Math.sin(q.d * 0.75 - t * 4.2) + 0.07 * Math.sin(t * 7 + i * 2.1);
            bz.set(i, q.x, 0.02, q.d, q.on > 0.35 ? q.s * q.on * pop * wave * calm(q.d, t) : 0);
          });
          const a = z.a ?? 0;
          const spot = (from: number, to: number, k = 0.85) => {
            const x = (R() * 2 - 1) * r0 * k, d = from + R() * (to - from);
            return { x: z.x + Math.cos(a) * x + Math.sin(a) * d, z: z.z - Math.sin(a) * x + Math.cos(a) * d };
          };
          if (L - ash > 0.5) rate(dt, 4.2 * (L - ash), () => {
            const p = spot(ash, L);
            const w = R();
            if (w < 0.2) fx.glow({ ...p, shape: 'wisp', y: 1 + R() * 0.9, vx: (R() - 0.5) * 0.7, vy: 1.9 + R() * 1.8, vz: (R() - 0.5) * 0.7, life: 0.45 + R() * 0.3, size: 0.3 + R() * 0.2, grow: -0.35, color: pick([0xe04408, 0xff6a14, 0xff8a24]) });
            else if (w < 0.88) fx.glow({ ...p, shape: 'spark', y: 0.3 + R() * 0.8, vx: (R() - 0.5) * 1.8, vy: 2.6 + R() * 3, vz: (R() - 0.5) * 1.8, life: 0.8 + R() * 0.7, size: 0.085, color: pick([0xffe08a, 0xffa030]), gravity: 1.6, drag: 1 });
            else fx.puff({ ...p, y: 2.4 + R() * 0.9, vx: (R() - 0.5) * 0.6, vy: 1.3, vz: (R() - 0.5) * 0.6, life: 1.5, size: 0.8, grow: 1.5, color: pick([0x3a201a, 0x4a2c22]), alpha: 0.07, drag: 1 });
          });
          // Над выгоревшим — дымок и редкие искры
          else if (life < 1) rate(dt, 9 * cool, () => {
            const p = spot(0, L, 0.7);
            if (R() < 0.5) fx.puff({ ...p, y: 0.15, vx: (R() - 0.5) * 0.3, vy: 0.8, vz: (R() - 0.5) * 0.3, life: 1.3, size: 0.35, grow: 0.7, color: 0x3a322c, alpha: 0.22, drag: 1 });
            else fx.glow({ ...p, shape: 'spark', y: 0.1, vx: (R() - 0.5) * 0.5, vy: 1 + R(), vz: (R() - 0.5) * 0.5, life: 0.8, size: 0.06, color: 0xff9a40, drag: 1 });
          });
        },
      };
    }
    case 'webfall':
    case 'leapfall': {
      const d = danger(z0.k === 'webfall' ? 0xff4a3a : 0xff2a2a);
      // Тень того, что падает
      const s = layer(softTex(), 0x05030a, r0, 0.09, false, 0);
      if (z0.k === 'leapfall') o.add(s);
      return {
        update(_dt, t, z) {
          const k = clamp01(t / Math.max(0.01, z.delay));
          d(k, t);
          s.material.opacity = 0.35 + 0.5 * k;
          s.scale.setScalar(r0 * (0.35 + 0.65 * k));
        },
      };
    }
    case 'web': {
      const sh = layer(webTex(), 0x2a2433, r0 * 1.02, 0.05, false, 0);
      sh.position.x = 0.07;
      sh.position.z = 0.07;
      const w = layer(webTex(), 0xf6f4ff, r0, 0.12, false, 0);
      const w2 = layer(webTex(), 0xe0dcf0, r0 * 0.7, 0.22, false, 0);
      w.rotation.y = sh.rotation.y = R() * 6;
      w2.rotation.y = w.rotation.y + 0.7;
      o.add(sh, w, w2);
      // Клочья-растяжки
      const silk = toon(0xf0eef8, { rough: 0.8 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + R() * 0.4;
        const m = new THREE.Mesh(tube('webGuy', [[0, 0.02, 1], [0, 0.12, 0.72], [0, 0.34, 0.45], [0, 0.16, 0.2], [0, 0.03, 0]], 0.012, 0.02, 4, 14), silk);
        m.rotation.y = a;
        m.scale.setScalar(r0 * 0.9);
        o.add(m);
      }
      return {
        fade: 0.4,
        update(_dt, t, _z, _fx, life) {
          const k = easeOut(Math.min(1, t / 0.25));
          const f = Math.min(1, t / 0.12) * life;
          w.material.opacity = 0.95 * f;
          w2.material.opacity = 0.7 * f;
          sh.material.opacity = 0.4 * f;
          o.scale.set(0.3 + 0.7 * k, Math.max(0.05, life), 0.3 + 0.7 * k);
        },
      };
    }
    case 'grave': {
      const a = layer(softTex(), 0x0a3a28, 0.95, 0.05, false, 0);
      const b = layer(runeTex(), 0x2ad890, 0.72, 0.06, false, 0);
      const bone = toon(0xd8ceb0, { rough: 0.7 });
      const g = new THREE.Group();
      const sk = new THREE.Mesh(headShape('skull'), bone);
      sk.scale.setScalar(0.42);
      sk.position.set(0.08, 0.12, 0.05);
      sk.rotation.set(-0.5, R() * 6, 0.4);
      g.add(sk);
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(G.capsule(0.03, 0.32), bone);
        m.position.set(Math.cos(i * 1.7) * 0.28, 0.05, Math.sin(i * 1.7) * 0.28);
        m.rotation.set(Math.PI / 2, 0, i * 1.1);
        g.add(m);
      }
      const e = glowSprite(0x3affa0, 0.6, 0.6);
      e.position.y = 0.45;
      g.add(e);
      o.add(a, b, g);
      return {
        fade: 0.4,
        update(dt, t, _z, fx, life) {
          const f = Math.min(1, t / 0.8) * life;
          a.material.opacity = 0.6 * f;
          b.material.opacity = (0.35 + 0.2 * Math.sin(t * 2.4)) * f;
          b.rotation.y = t * 0.4;
          g.position.y = -0.3 * (1 - f);
          e.material.opacity = (0.35 + 0.2 * Math.sin(t * 3)) * f;
          e.position.y = 0.45 + Math.sin(t * 1.9) * 0.08;
          rate(dt, 1.6 * life, () => fx.glow({ ...at((R() - 0.5) * 0.6, (R() - 0.5) * 0.6), y: 0.2, vy: 0.8, life: 1.1, size: 0.16, color: 0x4affa8 }));
        },
      };
    }
    case 'bones': {
      const d = danger(0xff3a3a);
      const g = layer(runeTex(), 0x2ad890, r0 * 0.75, 0.085, false, 0.7);
      o.add(g);
      return {
        update(dt, t, z, fx) {
          const k = clamp01(t / Math.max(0.01, z.delay));
          d(k, t);
          g.rotation.y = -t * 2;
          // Земля дрожит, из щелей — зелёный свет
          rate(dt, 14 + 30 * k, () => {
            const [x, zz] = inDisc(r0 * 0.9);
            fx.glow({ ...at(x, zz), y: 0.05, vy: 1.5 + R() * 2 * k, life: 0.5, size: 0.15, color: pick([0x2ad890, 0x9affd0]) });
            if (R() < 0.2) fx.puff({ ...at(x, zz), y: 0.1, vy: 1.2, life: 0.5, size: 0.2, grow: 0.4, color: 0x9a8a70, alpha: 0.5 });
          });
        },
      };
    }
    case 'lane': {
      const w = (z0.arc ?? 1.5) * 2;
      const len = r0;
      const geo = own(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2).translate(0, 0, len / 2));
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (len / 2.6));
      const st = new THREE.Mesh(geo, texMat(laneTex(), 0xff3a2a, 0, false));
      st.position.y = 0.1;
      const fl = new THREE.Mesh(own(new THREE.PlaneGeometry(w, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5)), texMat(softTex(), 0xffa030, 0));
      fl.material.map = null;
      fl.position.y = 0.11;
      o.add(st, fl);
      return {
        fade: 0.3,
        update(_dt, t, z, _fx, life) {
          const k = clamp01(t / Math.max(0.01, z.dur || 0.85));
          st.material.opacity = 0.5 * Math.min(1, k * 4) * life;
          fl.scale.z = Math.max(0.01, len * k);
          fl.material.opacity = 0.2 * life;
        },
      };
    }
    case 'rime': {
      const a = layer(frostTex(), 0x7a6af0, r0 * 1.05, 0.06, false, 0);
      const b = layer(softTex(), 0x8a5cff, r0, 0.05, true, 0);
      const c = layer(ringTex(), 0x9a7aff, r0, 0.07, false, 0);
      o.add(a, b, c);
      return {
        fade: 0.5,
        update(dt, t, _z, fx, life) {
          const f = Math.min(1, t / 0.25) * life;
          a.material.opacity = 0.85 * f;
          b.material.opacity = 0.35 * f;
          c.material.opacity = 0.6 * f;
          rate(dt, 14 * life, () => {
            const [x, zz] = inDisc(r0 * 0.9);
            fx.glow({ ...at(x, zz), y: 0.1, vy: 0.7, life: 0.9, size: 0.14, color: pick([0xc8b0ff, 0xffffff, 0x8a7aff]) });
          });
        },
      };
    }
  }
  return { update() {} };
}
