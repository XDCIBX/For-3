import * as THREE from 'three';
import type { ZoneSnap } from '@game/shared';
import { DETAIL } from './detail';
import type { Effects } from './effects';
import { SHAPE, flow, type PalId } from './flow';
import { easeOut, flatGeo, glowSprite, texMat, trailGeo } from './fxkit';
import { Gloom, ghostGloom } from './gloom';
import { form, painted, type Daub } from './lookkit';
import { clockZone, midnightFx } from './midnight';
import { catFx, catZone } from './nightcat';
import type { Particles } from './particles';
import { MORPHS } from './realhead';
import { sculpt, type Clay } from './sculpt';
import { G, toon } from './toon';
import { MUSTARD, R, SILVER, TAU, beamTex, border, clamp01, cloud, eyeGeo, knifeGeo, knifeMat, many, pick, pool, put, smooth, softBar, wisps, type FxZone, type Rate } from './umbrakit';

/**
 * Умения Тени: шаг сквозь тень, дым, ножи на нитках, хлопушка и двойник. Полночь — в midnight.ts, ночной зверь — в nightcat.ts, общие
 * заготовки — в umbrakit.ts. Снаряды и зоны отсюда берёт powers.ts, разовые эффекты — powerfx.ts, двойника — minions.ts.
 * Времена совпадают с симуляцией — shared/src/sim/umbra.ts.
 */

/** Ножи на нитках: разлёт, миг на месте, возврат. */
const [OUT, HOLD, BACK] = [0.35, 0.3, 0.4];

export interface FxProj { y?: number; update(dt: number, t: number, o: THREE.Group, fx: Particles): void; dispose?(): void }

/** Брошенный нож: вращается, за ним — серебряная полоса с чернильной каймой. */
export function umbraProj(o: THREE.Group): FxProj {
  const k = new THREE.Mesh(knifeGeo(), knifeMat());
  k.scale.setScalar(0.95);
  const spin = new THREE.Group();
  spin.add(k);
  o.add(spin);
  for (const [pal, w, len, op] of [['ink', 0.5, 2.1, 0.8], ['moon', 0.2, 1.5, 0.9]] as [PalId, number, number, number][])
    for (const roll of [0, Math.PI / 2]) {
      const m = flow(trailGeo, { shape: SHAPE.trail, pal, rep: [0.45, 0.4], flow: [0.03, -2.1], chan: [0.4, 0.3, 0, 0.35], turn: true, soft: 0.25, add: pal === 'moon' ? 0.8 : 0.3, a: 1, op });
      m.scale.set(w, 1, len);
      m.rotation.z = roll;
      o.add(m);
    }
  const g = glowSprite(SILVER, 0.7, 0.4);
  o.add(g);
  const ph = R() * 6;
  return {
    y: 0.95,
    update(_dt, t) {
      spin.rotation.z = t * 17 + ph;
      spin.rotation.x = Math.sin(t * 26 + ph) * 0.14;
    },
  };
}

// ================================================================ силуэты

/** Ребёнок в плаще с капюшоном-ушками: чернильный силуэт, низ плаща тает (Gloom.melt). Рост около 1,35; руки — отдельно. */
const GHOST = (): Clay[] => {
  const l: Clay[] = [
    // Капюшон: купол, край вокруг лица, две «кошачьи» складки
    { a: [0, 1.1, -0.02], s: [0.235, 0.235, 0.24] },
    { a: [0, 1.0, -0.1], s: [0.2, 0.17, 0.19], k: 0.08 },
    { a: [0, 1.075, 0.19], s: [0.145, 0.15, 0.12], k: 0.05, cut: true },
    { a: [0, 1.07, 0.06], s: [0.13, 0.14, 0.11], k: 0.03 },
    // Плечи и тело
    { a: [-0.14, 0.82, 0], b: [0.14, 0.82, 0], r: 0.105, r2: 0.105, k: 0.07 },
    { a: [0, 0.8, 0], b: [0, 0.5, 0], r: 0.15, r2: 0.18, k: 0.07 },
    // Плащ: колокол, сзади длиннее
    { a: [0, 0.72, -0.05], b: [0, 0.12, -0.12], r: 0.17, r2: 0.3, k: 0.09 },
    { a: [0, 0.5, 0.02], b: [0, 0.1, 0.04], r: 0.17, r2: 0.23, k: 0.08 },
    // Шарф кольцом
    { a: [-0.1, 0.9, 0.06], b: [0.1, 0.9, 0.06], r: 0.085, r2: 0.085, k: 0.04 },
    { a: [0, 0.9, -0.08], s: [0.16, 0.075, 0.12], k: 0.04 },
  ];
  for (const s of [-1, 1]) {
    l.push({ a: [s * 0.13, 1.25, -0.04], b: [s * 0.215, 1.44, -0.07], r: 0.085, r2: 0.008, k: 0.035 });
    // Складки подола
    for (let i = 0; i < 4; i++) {
      const a = (0.35 + i * 0.72) * s;
      l.push({ a: [Math.sin(a) * 0.17, 0.55, Math.cos(a) * 0.14 - 0.04], b: [Math.sin(a) * 0.33, 0.02, Math.cos(a) * 0.3 - 0.09], r: 0.03, r2: 0.055, k: 0.06 });
    }
    // Концы шарфа развеваются назад
    l.push({ a: [s * 0.07, 0.92, -0.14], b: [s * 0.13, 0.83, -0.36], r: 0.045, r2: 0.04, k: 0.04 }, { a: [s * 0.13, 0.83, -0.36], b: [s * 0.2 - 0.03, 0.87, -0.6], r: 0.04, r2: 0.012, k: 0.03 });
  }
  return l;
};
const ghostBody = () => sculpt('umGhost', GHOST, { cell: 0.021, col: 0xffffff, uv: 3 });
/** Рука в рукаве: плечо в нуле, кисть — внизу. */
const ghostArm = () =>
  sculpt('umGhostArm', () => [
    { a: [0, 0, 0], b: [0, -0.19, 0.02], r: 0.062, r2: 0.055, k: 0.03 },
    { a: [0, -0.19, 0.02], b: [0, -0.35, 0.1], r: 0.055, r2: 0.07, k: 0.03 },
    { a: [0, -0.39, 0.125], s: [0.042, 0.046, 0.05], k: 0.02 },
  ], { cell: 0.017, col: 0xffffff, uv: 3 });

interface GhostRig { root: THREE.Group; body: THREE.Mesh; arms: THREE.Group[] }
function ghostRig(mat: THREE.Material): GhostRig {
  const root = new THREE.Group();
  const body = new THREE.Mesh(ghostBody(), mat);
  const arms: THREE.Group[] = [];
  root.add(body);
  for (const s of [-1, 1]) {
    const a = new THREE.Group();
    a.position.set(s * 0.19, 0.83, 0.02);
    const sleeve = new THREE.Mesh(ghostArm(), mat);
    const k = new THREE.Mesh(knifeGeo(), knifeMat());
    k.position.set(0, -0.39, 0.15);
    k.rotation.x = -0.12;
    k.scale.setScalar(0.82);
    k.castShadow = false;
    sleeve.renderOrder = 3;
    a.add(sleeve, k);
    root.add(a);
    arms.push(a);
  }
  body.renderOrder = 3;
  root.traverse((o) => (o.userData.noBake = true));
  return { root, body, arms };
}

/** Силуэт на месте, откуда Тень шагнула: замахнулся, качнулся и рассыпался чернилами. */
function afterImage(E: Effects, x: number, z: number, rot: number, dur: number, k: number, lean = 0.35, op = 1) {
  const mat = ghostGloom.take('ink');
  const g = ghostRig(mat);
  for (const a of g.arms) a.children[1].visible = false;
  g.arms[0].rotation.x = -0.9;
  g.arms[1].rotation.x = 0.8;
  const o = new THREE.Group();
  o.add(g.root);
  o.position.set(x, 0, z);
  o.rotation.y = rot;
  g.root.rotation.x = lean;
  g.root.scale.setScalar(k);
  E.add(o, dur, (q) => {
    mat.op = op * Math.min(1, (1 - q) * 3);
    mat.erode = 0.06 + q * 0.85;
    mat.melt = 0.25 + q * 0.5;
    mat.hot = 1 - q;
    g.root.scale.set(k * (1 + q * 0.12), k * (1 + q * 0.06), k * (1 + q * 0.3));
    if (q >= 1) ghostGloom.give(mat);
  });
}

/** Двойник кукловода: та же фигурка из тени, по очереди колет обеими руками. Управляет MinionModel. */
export class ShadeDouble {
  readonly height = 1.5;
  private mat = new Gloom('night', { erode: 0.2, melt: 0.3 });
  private rig = ghostRig(this.mat);
  private eyes: THREE.Sprite[] = [];
  constructor(to: THREE.Group) {
    to.add(this.rig.root);
    for (const s of [-1, 1]) {
      const e = glowSprite(0xffc255, 0.14, 0.95);
      e.position.set(s * 0.055, 1.085, 0.2);
      e.userData.noBake = true;
      this.rig.root.add(e);
      this.eyes.push(e);
    }
  }
  /** appear — 0…1, atk — секунд от удара, shot — номер удара, end — насколько рассыпался. */
  update(t: number, mv: number, atk: number, shot: number, appear: number, end: number) {
    const { root, arms } = this.rig;
    const k = atk < 0.3 ? Math.sin(Math.min(1, atk / 0.3) ** 0.55 * Math.PI) : 0;
    const main = shot & 1;
    // Не идёт, а плывёт: наклонился вперёд, плащ стелется
    root.position.y = Math.sin(t * 3.1) * 0.035 + 0.02;
    root.position.z = k * 0.22;
    root.rotation.set(0.1 + mv * 0.32 + k * 0.22, (main ? -1 : 1) * k * 0.55, Math.sin(t * 2.2) * 0.04);
    arms.forEach((a, i) => {
      const hit = i === main ? k : 0;
      a.rotation.set(-0.5 - hit * 1.25 + mv * 0.6 * (1 - k) + Math.sin(t * 3.1 + i) * 0.06, 0, (i ? 1 : -1) * (0.28 - hit * 0.3));
    });
    this.mat.erode = 0.16 + (1 - appear) * 0.6 + end * 0.8;
    this.mat.hot = (1 - appear) * 1.5 + k * 0.6 + end;
    const blink = Math.sin(t * 1.9) > 0.985 ? 0.1 : 1;
    this.eyes.forEach((e) => (e.material.opacity = 0.95 * blink * appear * (1 - end)));
    for (const a of arms) a.children[1].visible = end < 0.5;
  }
  dispose() {
    this.mat.dispose();
    for (const e of this.eyes) e.material.dispose();
  }
}

// ================================================================ зоны


export function umbraZone(z0: ZoneSnap, o: THREE.Group): FxZone {
  const r0 = z0.r;
  let acc = 0;
  const rate = (dt: number, perSec: number, f: () => void) => {
    for (acc += dt * perSec * (DETAIL.level === 1 ? 0.5 : 1); acc >= 1; acc--) f();
  };
  switch (z0.k) {
    case 'smoke':
      return smokeZone(o, r0, rate);
    case 'gift':
      return giftZone(o, rate);
    case 'threads':
      return threadZone(o, r0);
    case 'midnight':
      return clockZone(z0, o, r0, rate);
    default:
      return catZone(z0, o, r0, rate);
  }
}
const PUFFS = [0, 4, 7, 8];

/** Дым: клубы плывут по кругу, внизу — чернильная поволока, изредка из дыма смотрят чьи-то глаза. */
function smokeZone(o: THREE.Group, r: number, rate: Rate): FxZone {
  const low = pool('ink', r * 1.08, 0.06, { arms: 4 });
  const rim = border(0x8a96d0, r);
  o.add(low, rim);
  const puffs = Array.from({ length: PUFFS[DETAIL.level] }, (_, i) => {
    const m = cloud(1);
    const ring = i % 2;
    m.renderOrder = 5;
    o.add(m);
    return { m, a: (i / PUFFS[DETAIL.level]) * TAU, d: r * (ring ? 0.72 : 0.42), y: r * (ring ? 0.27 : 0.33), s: r * (ring ? 0.4 : 0.46), v: (ring ? 0.35 : -0.28) * (0.8 + R() * 0.4), w: R() * 6 };
  });
  const eyes = Array.from({ length: DETAIL.level === 1 ? 1 : 3 }, (_, i) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xffbe4a, transparent: true, opacity: 0, depthWrite: false });
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(eyeGeo(), mat);
      m.scale.set(s * 4.2, 4.2, 4.2);
      m.position.x = s * 0.13;
      m.renderOrder = 7;
      g.add(m);
    }
    mat.side = THREE.DoubleSide;
    o.add(g);
    return { g, mat, t: -0.35 - i * 0.75, a: R() * TAU };
  });
  return {
    fade: 0.7,
    update(dt, t, _z, fx, life) {
      const on = smooth(t / 0.3) * life;
      low.material.op = 0.62 * on;
      low.material.erode = 0.14 + (1 - life) * 0.6;
      low.rotation.y -= dt * 0.9;
      rim.material.opacity = 0.2 * on;
      for (const p of puffs) {
        const a = p.a + t * p.v;
        const e = easeOut(clamp01(t / 0.5));
        const wob = Math.sin(t * 1.3 + p.w);
        p.m.position.set(Math.sin(a) * p.d * e, p.y + wob * 0.12, Math.cos(a) * p.d * e);
        p.m.scale.setScalar(p.s * (0.5 + 0.5 * e) * (1 + wob * 0.06));
        p.m.material.spin += dt * p.v * 0.8;
        p.m.material.erode = 0.24 + (1 - life) * 0.55 + (1 - e) * 0.2;
        // Сквозь дым должно быть видно, кто в нём стоит
        p.m.material.op = 0.5 * on;
      }
      for (const e of eyes) {
        e.t += dt;
        if (e.t > 1.5) {
          e.t = -0.4 - R() * 0.9;
          e.a = R() * TAU;
        }
        const k = e.t < 0 || e.t > 1.1 ? 0 : Math.min(1, e.t * 9, (1.1 - e.t) * 9);
        const blink = Math.abs(e.t - 0.55) < 0.05 ? 0.1 : 1;
        e.g.visible = k > 0;
        e.g.position.set(Math.sin(e.a) * r * 0.62, 0.95, Math.cos(e.a) * r * 0.62);
        // Взгляд — на зрителя: камера всегда смотрит с +z
        e.g.rotation.set(-0.55, -o.rotation.y, 0);
        e.g.scale.set(1, blink, 1);
        e.mat.opacity = k * on;
      }
      rate(dt, 16 * life, () => wisps(fx, o.position.x, 0.1, o.position.z, 1, r * 0.95, { up: 0.9, out: 0.2, size: 0.55 }));
    },
  };
}

/** Хлопушка-подарок: полосатый цилиндрик с бантами, фитиль сыплет искрами, перед хлопком подскакивает. */
function giftZone(o: THREE.Group, rate: Rate): FxZone {
  const g = new THREE.Group();
  const m = new THREE.Mesh(form('umGift', () => {
    const l: Daub[] = [];
    for (let i = 0; i < 5; i++) l.push([G.cyl(0.17, 0.17, 0.085, 16), i % 2 ? 0x2b2d4c : MUSTARD, [0, 0.1 + i * 0.085, 0]]);
    for (const [y, s] of [[0.02, -1], [0.52, 1]]) {
      l.push([G.cyl(0.13, 0.06, 0.07, 12), 0x23233a, [0, y, 0], [s > 0 ? Math.PI : 0, 0, 0]], [G.torus(0.065, 0.022, TAU, 6, 14), 0xf0e6c8, [0, y + s * 0.035, 0], [Math.PI / 2, 0, 0]]);
      l.push([G.cone(0.15, 0.13, 12), MUSTARD, [0, y + s * 0.09, 0], [s > 0 ? Math.PI : 0, 0, 0]]);
    }
    l.push([G.cyl(0.012, 0.012, 0.16, 6), 0x8a7a5a, [0.03, 0.7, 0], [0, 0, -0.35]]);
    return painted(l);
  }), toon(0xffffff, { vertexColors: true, rough: 0.7 }));
  g.add(m);
  const spark = glowSprite(0xffc860, 0.55, 0.9);
  spark.position.set(0.06, 0.78, 0);
  g.add(spark);
  o.add(g);
  return {
    update(dt, t, z, fx) {
      const k = clamp01(t / Math.max(0.01, z.delay));
      const drop = Math.min(1, t / 0.14);
      g.position.y = (1 - drop) * 0.8 + Math.abs(Math.sin(t * 15)) * 0.12 * k;
      g.rotation.set(Math.sin(t * 31) * 0.13 * k, t * 3, Math.sin(t * 27) * 0.13 * k);
      g.scale.setScalar(1.15 * (1 + Math.sin(t * 40) * 0.05 * k + k * k * 0.2));
      spark.material.opacity = 0.6 + Math.sin(t * 50) * 0.35;
      rate(dt, 50, () => fx.glow({ shape: 'spark', x: o.position.x + 0.06, y: g.position.y + 0.85, z: o.position.z, vx: (R() - 0.5) * 2, vy: 1 + R() * 2, vz: (R() - 0.5) * 2, life: 0.3, size: 0.13, color: pick([0xffd060, 0xff8a30, 0xffffff]), gravity: 6 }));
    },
  };
}

/** Двенадцать ножей на серебряных нитках: веер наружу, рывок — и обратно. */
function threadZone(o: THREE.Group, r: number): FxZone {
  const N = 12;
  const knives = many(knifeGeo(), knifeMat(), N);
  // Нить — от руки до кольца ножа; паутина между соседями натягивается на миг остановки
  const silk = texMat(softBar(), 0xb9c8ff, 0.95, true);
  const lines = many(trailGeo, silk, N);
  const webMat = texMat(softBar(), 0x8fa2ff, 0, true);
  const web = many(trailGeo, webMat, N * 2);
  const tailMat = texMat(beamTex(), 0xaebcff, 0.8, true);
  const tails = many(trailGeo, tailMat, N);
  // За каждым ножом — рваный чернильный шлейф: ночь тянется за сталью
  const inks = Array.from({ length: N }, () => {
    const m = flow(trailGeo, { shape: SHAPE.trail, pal: 'ink', rep: [0.5, 0.7], flow: [0.04, -2.4], chan: [0.55, 0.45, 0, 0.2], turn: true, soft: 0.3, add: 0.3, a: 0.75, heat: 0.8, op: 0 });
    m.renderOrder = 4;
    o.add(m);
    return m;
  });
  const ring = flow(flatGeo, { shape: SHAPE.ring, pal: 'ink', rep: [7, 1], flow: [0.35, 0.5], chan: [0.6, 0.4, 0, 0.2], soft: 0.3, add: 0.25, a: 0.62, erode: 0.24, heat: 0.7, op: 0 });
  ring.position.y = 0.09;
  for (const m of [lines, web, tails]) m.renderOrder = 5;
  o.add(ring, tails, lines, web, knives);
  const H = 0.85;
  let hit = false;
  return {
    fade: 0.16,
    update(dt, t, _z, fx, life) {
      const back = t - OUT - HOLD;
      const k = t < OUT ? Math.sqrt(t / OUT) : back < 0 ? 1 : Math.max(0, 1 - (back / BACK) ** 2);
      const d = 0.35 + (r - 0.35) * k;
      // Веер докручивается в полёте и раскручивается назад
      const turn = t < OUT + HOLD ? 0.5 * easeOut(clamp01(t / OUT)) : 0.5 + 0.9 * smooth(back / BACK);
      const hold = t >= OUT && back < 0 ? 1 - (t - OUT) / HOLD : 0;
      const buzz = Math.sin(t * 95) * 0.05 * hold;
      const v = t < OUT ? 1 - t / OUT : back > 0 ? Math.min(1, (back / BACK) * 1.4) : 0;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU + turn;
        const [s, c] = [Math.sin(a), Math.cos(a)];
        const y = H + Math.sin(i * 2.4) * 0.1 + buzz * (i % 2 ? 1 : -1);
        // Летят остриём вперёд, обратно — кольцом вперёд: их тянет нитка
        put(knives, i, s * d, y, c * d, 0, a, t * 22 * (v > 0.05 ? 1 : 0.15) + i, 1.35 * life);
        const L = Math.max(0.05, d - 0.3);
        // Провисла на возврате, звенит на остановке
        put(lines, i, s * (d - 0.26), y, c * (d - 0.26), (y - 0.9) / L, a, 0.8, 0.085 * (1 + hold * 1.5) * life, 1, L);
        const tl = 2.2 * v;
        put(tails, i, s * (d + (back > 0 ? -0.2 : 0.3)), y, c * (d + (back > 0 ? -0.2 : 0.3)), 0, back > 0 ? a + Math.PI : a, 0.7, 0.3 * v + 0.001, 1, tl + 0.01);
        const ink = inks[i];
        const nose = back > 0 ? -0.1 : 0.25;
        ink.position.set(s * (d + nose), y - 0.05, c * (d + nose));
        ink.rotation.y = back > 0 ? a + Math.PI : a;
        ink.scale.set(0.95, 1, Math.max(0.01, back > 0 ? Math.min(r * 0.55, r - d) : Math.min(d, r * 0.62)));
        ink.material.op = (t < OUT ? 1 : back > 0 ? 0.9 * (1 - smooth(back / BACK - 0.5)) : 1 - smooth((t - OUT) / HOLD)) * life;
        for (const j of [0, 1]) {
          const q = j ? 0.62 : 0.97;
          const b = ((i + 1) / N) * TAU + turn;
          const [x0, z0, x1, z1] = [s * d * q, c * d * q, Math.sin(b) * d * q, Math.cos(b) * d * q];
          put(web, i * 2 + j, x0, H + buzz, z0, 0, Math.atan2(x0 - x1, z0 - z1), 0.8, 0.07, 1, Math.hypot(x1 - x0, z1 - z0));
        }
      }
      for (const m of [knives, lines, web, tails]) m.instanceMatrix.needsUpdate = true;
      silk.opacity = (0.55 + 0.45 * hold) * life;
      webMat.opacity = 0.95 * Math.sqrt(hold) * life;
      tailMat.opacity = 0.85 * life;
      ring.scale.setScalar(d * 1.1);
      ring.material.op = (0.2 + v * 0.55) * life;
      if (!hit && t >= OUT) {
        hit = true;
        // Нитки натянулись: каждый нож звякнул
        for (let i = 0; i < N; i++) {
          const a = (i / N) * TAU + turn;
          fx.glow({ shape: 'star', x: o.position.x + Math.sin(a + o.rotation.y) * d, y: H, z: o.position.z + Math.cos(a + o.rotation.y) * d, life: 0.24, size: 0.6, grow: -0.5, color: 0xaebcff, spin: 4 });
          for (let j = 0; j < 2; j++) fx.glow({ shape: 'spark', x: o.position.x + Math.sin(a + o.rotation.y) * d, y: H, z: o.position.z + Math.cos(a + o.rotation.y) * d, vx: Math.sin(a) * 3 + (R() - 0.5) * 3, vy: 1.5 + R() * 2, vz: Math.cos(a) * 3 + (R() - 0.5) * 3, life: 0.4, size: 0.14, color: SILVER, gravity: 6, drag: 1.5 });
        }
      }
    },
    dispose() {
      for (const m of [knives, lines, web, tails]) m.dispose();
      for (const m of [silk, webMat, tailMat]) m.dispose();
    },
  };
}
// ================================================================ разовые эффекты

type Ev = { k: string; x: number; z: number; fx?: number; fz?: number; r?: number; rot?: number };
let side = 1;

export function umbraFx(E: Effects, e: Ev, _follow?: () => unknown): boolean {
  const { x, z } = e;
  const r = e.r ?? 3;
  switch (e.k) {
    case 'stab': {
      // Две тонкие серебряные черты: руки бьют по очереди
      side = -side;
      const a = e.rot ?? 0;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const [px, pz] = [x + s * 0.5 + c * 0.16 * side, z + c * 0.5 - s * 0.16 * side];
      E.jet(px, 0.85, pz, a + side * 0.06, 1.7, 0.2, 'moon', 0.13, 0.75);
      E.star(x + s * 1.9 + c * 0.1 * side, 0.9, z + c * 1.9 - s * 0.1 * side, 0xe6ecff, 0.8, 0.12);
      return true;
    }
    case 'slip': {
      const [x0, z0] = [e.fx ?? x, e.fz ?? z];
      const a = Math.atan2(x - x0, z - z0);
      const d = Math.hypot(x - x0, z - z0);
      E.blast(x0, 0.5, z0, 0.85, 'ink', { n: 5, dur: 0.5, smoke: null, op: 0.9 });
      E.stain(x0, z0, 1.5, 'ink', 0.7, 0.85);
      afterImage(E, x0, z0, a, 0.5, 1, 0.3);
      if (d > 1) {
        // Путь по земле: чернильная полоса стекается к точке выхода
        const m = flow(trailGeo, { shape: SHAPE.trail, pal: 'ink', rep: [0.6, 0.5 + d * 0.1], flow: [0.04, -2.2], chan: [0.55, 0.45, 0, 0.2], turn: true, soft: 0.3, add: 0.2, a: 0.7, heat: 0.7, op: 0.95 });
        m.rotation.y = a;
        m.renderOrder = 2;
        E.add(m, 0.55, (k) => {
          const to = Math.min(1, k * 4);
          const from = smooth((k - 0.2) / 0.8);
          m.position.set(x0 + Math.sin(a) * to * d, 0.08, z0 + Math.cos(a) * to * d);
          m.scale.set(1.5 * (1 - k * 0.4), 1, Math.max(0.05, (to - from) * d * 1.05));
          m.material.erode = 0.06 + k * 0.5;
        });
        E.wake(x0, 0.75, z0, a, d / 0.14, 0.14, 0.6, 'ink', 0.75, 0.2);
        if (d > 3.5) afterImage(E, x0 + Math.sin(a) * d * 0.45, z0 + Math.cos(a) * d * 0.45, a, 0.34, 0.95, 0.7, 0.75);
      }
      wisps(E.fx, x0, 0.3, z0, 8, 0.5, { out: 2, up: 1.6 });
      return true;
    }
    case 'slipout': {
      const a = e.rot ?? 0;
      E.stain(x, z, 1.7, 'ink', 0.8, 0.9);
      E.blast(x, 0.35, z, 0.75, 'ink', { n: 4, dur: 0.45, smoke: null, rise: 1.2 });
      E.ring(x, z, 2, 'moon', 0.32, 0.1, 0.3, 0.6);
      wisps(E.fx, x, 0.2, z, 7, 0.5, { out: 1.8, up: 2.4 });
      if (!e.r) return true;
      // Удар в спину: два серпа крест-накрест и блик
      const [fx, fz] = [x + Math.sin(a) * 1.0, z + Math.cos(a) * 1.0];
      for (const s of [-1, 1]) {
        E.arc(x, 1.0, z, a, { r: 2.1, w: 0.42, theta: 2.1, color: 'ink', sweep: 1.5, dur: 0.28, tilt: s * 0.75, dir: s });
        E.arc(x, 1.0, z, a, { r: 2.15, w: 0.12, theta: 2.0, color: 0xd6e0ff, sweep: 1.5, dur: 0.26, tilt: s * 0.75, dir: s });
      }
      E.star(fx, 1.05, fz, 0xffffff, 2.2, 0.16);
      E.flash(fx, 1.0, fz, 0x9fb0ff, 1.9, 0.2);
      E.light(fx, 1.3, fz, 0xaebcff, 12, 5, 0.22);
      E.fx.burst(fx, 1, fz, { n: 12, speed: 5.5, up: 2, life: 0.4, size: 0.16, colors: [0xffffff, SILVER, 0x6a78c8], gravity: 8, shape: 'spark' });
      return true;
    }
    case 'smoke':
      // Хлопок: сажа в стороны, миг лунного света — и Тени нет
      E.blast(x, 0.7, z, r * 0.52, 'ink', { n: 8, dur: 0.75, smoke: null, rise: 0.8 });
      E.wall(x, z, r, 1.5, 'ink', 0.5, { op: 0.8 });
      E.ring(x, z, r * 1.05, 'moon', 0.42, 0.1, 0.25, 0.55);
      E.star(x, 1.1, z, 0xdfe6ff, 2.6, 0.18);
      E.light(x, 1.4, z, 0x9fb0ff, 14, 7, 0.3);
      E.emblem('night', x, 2.3, z, 'moon', 1.5, 0.85, { rise: 0.7, op: 0.9 });
      afterImage(E, x, z, e.rot ?? 0, 0.6, 1, 0);
      wisps(E.fx, x, 0.3, z, 18, 1, { out: 4, up: 1.8, size: 0.7 });
      E.fx.burst(x, 0.9, z, { n: 14, speed: 5, up: 2.5, life: 0.7, size: 0.15, colors: [SILVER, 0xffffff, 0x6a78c8], gravity: 4, shape: 'star' });
      return true;
    case 'threads':
      E.sigil('umbra', x, z, 2.1, 0x8a9ae0, 0.9, { spin: 2.2, op: 0.85 });
      E.star(x, 1, z, 0xe6ecff, 2.4, 0.2);
      E.light(x, 1.3, z, 0xaebcff, 10, 6, 0.3);
      E.vortex(x, z, 2.2, 'ink', 0.8, { spin: 7, op: 0.8 });
      E.later(OUT, () => E.ring(x, z, r, 'moon', 0.24, 0.9, 0.96, 0.3));
      return true;
    case 'giftpop': {
      E.blast(x, 0.5, z, r * 0.5, 'ink', { n: 6, dur: 0.6, smoke: null });
      E.ring(x, z, r, 'lantern', 0.38, 0.1, 0.2, 0.8);
      E.star(x, 0.9, z, 0xffe0a0, 2.4, 0.16);
      E.light(x, 1, z, 0xffb050, 14, 6, 0.25);
      E.stain(x, z, r * 0.8, 'ink', 1, 0.7);
      for (let i = 0; i < 16; i++) {
        const a = R() * TAU, sp = 2 + R() * 4;
        E.fx.puff({ shape: pick(['chip', 'splint']), x, y: 0.5, z, vx: Math.sin(a) * sp, vy: 3 + R() * 3, vz: Math.cos(a) * sp, life: 0.9 + R() * 0.5, size: 0.14, color: pick([MUSTARD, 0x2b2d4c, 0xf0e6c8]), gravity: 9, drag: 1, spin: (R() - 0.5) * 18, rot: R() * 6 });
      }
      wisps(E.fx, x, 0.2, z, 10, 0.6, { out: 3.5 });
      E.rattle(0.12, x, z);
      return true;
    }
    case 'hourblade':
    case 'midnight':
      return midnightFx(E, e);
    case 'catleap':
    case 'catland':
      catFx(E, e);
      return true;
  }
  return false;
}
/** Образцы для прогрева (engine.extras): тело из тени — простое, с костями и с мимикой лица. */
export function umbraSamples(): THREE.Object3D[] {
  const box = () => new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const mat = new Gloom('ink');
  const skin = box();
  const n = skin.attributes.position.count;
  skin.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  skin.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  const body = new THREE.SkinnedMesh(skin, mat);
  const bone = new THREE.Bone();
  body.add(bone);
  body.bind(new THREE.Skeleton([bone]));
  const face = box();
  face.morphAttributes.position = MORPHS.map(() => face.attributes.position.clone());
  face.morphTargetsRelative = true;
  return [new THREE.Mesh(box(), mat), body, new THREE.Mesh(face, mat)];
}
