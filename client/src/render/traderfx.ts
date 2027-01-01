import * as THREE from 'three';
import type { ZoneSnap } from '@game/shared';
import { own } from './bake';
import { DETAIL } from './detail';
import type { Effects } from './effects';
import { SHAPE, flow, quadGeo } from './flow';
import { lathe, tube, type Pt } from './forge';
import { easeOut, glowSprite, texMat, trailGeo } from './fxkit';
import { form, painted, type Daub, type V3 } from './lookkit';
import type { Particles } from './particles';
import { barrelProp } from './props';
import { edgeTex } from './sigils';
import { coinsTex, softTex, starTex } from './textures';
import { G, toon } from './toon';
import { weightGeo } from './traderArms';

/**
 * Умения купца: россыпь монет, рывок пузом, сундук-приманка, пудовая гиря, золотой вал и ярмарка. Всё его — в одном файле: снаряды и
 * зоны отсюда берёт powers.ts, разовые эффекты — powerfx.ts, сундук — minions.ts.
 */

const R = Math.random;
const TAU = Math.PI * 2;
const pick = <T>(a: readonly T[]): T => a[(R() * a.length) | 0];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
/** Рост с перелётом: вещь «выпрыгивает» на место. */
const popIn = (x: number) => (x >= 1 ? 1 : x <= 0 ? 0 : 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2);

const GOLD = [0xffd23a, 0xfff0a0, 0xffb020] as const;
/** Цвета ярмарки: ткань, вымпелы, конфетти, залпы. */
export const PARTY = [0xff5a8c, 0xffd23a, 0x3ad0c0, 0x8a6aff, 0xff8a3a] as const;

// ================================================================ монеты

/** Летящая монета: гурт, ободок, знак с обеих сторон. */
export const coinFx = (r = 0.16) =>
  form(`coinFx${r}`, () => {
    const disc = new THREE.LatheGeometry(([[0, -0.16], [0.76, -0.16], [0.82, -0.26], [0.96, -0.26], [1, -0.18], [1, 0.18], [0.96, 0.26], [0.82, 0.26], [0.76, 0.16], [0, 0.16]] as Pt[]).map(([a, y]) => new THREE.Vector2(a * r, y * r)), DETAIL.level > 1 ? 18 : 10);
    const list: Daub[] = [[disc, 0xffc62e]];
    for (const s of [-1, 1]) {
      list.push([G.box(r * 0.2, r * 0.14, r * 1.1), 0xb87410, [0, s * r * 0.17, 0]], [G.box(r * 0.9, r * 0.14, r * 0.18), 0xb87410, [0, s * r * 0.17, -r * 0.22]]);
    }
    const g = painted(list);
    disc.dispose();
    return g;
  });
export const coinMat = () => toon(0xffffff, { vertexColors: true, metal: 0.55, rough: 0.3, emissive: 0x9a6200, emissiveIntensity: 0.42 });

interface Rain { r?: number; up?: number; dur?: number; size?: number; y?: number; rot?: number; fan?: number; speed?: number }
/** Монеты взлетают, звенят о землю, подпрыгивают и тают. rot и fan — веером в сторону. */
export function coinRain(E: Effects, x: number, z: number, n: number, o: Rain = {}) {
  const { r = 2, up = 5, dur = 1.1, size = 1, y = 0.8, fan = TAU, speed = 2.6 } = o;
  const N = DETAIL.level === 1 ? Math.ceil(n * 0.5) : n;
  for (let i = 0; i < N; i++) {
    const c = new THREE.Mesh(coinFx(), coinMat());
    const a = fan >= TAU ? ((i + R()) / N) * TAU : (o.rot ?? 0) + (R() - 0.5) * fan;
    const sp = speed * (0.35 + R() * 0.9) * (r / 2);
    const v = new THREE.Vector3(Math.sin(a) * sp, up * (0.6 + R() * 0.6), Math.cos(a) * sp);
    const p = new THREE.Vector3(x + Math.sin(a) * 0.25, y, z + Math.cos(a) * 0.25);
    const [wx, wz] = [8 + R() * 10, 4 + R() * 8];
    const s = size * (0.8 + R() * 0.4);
    c.rotation.set(R() * 6, R() * 6, 0);
    E.add(c, dur * (0.8 + R() * 0.45), (k, dt) => {
      v.y -= 15 * dt;
      p.addScaledVector(v, dt);
      let spin = 1;
      if (p.y < 0.1) {
        p.y = 0.1;
        if (v.y < -1.2) v.y *= -0.45;
        else {
          v.y = 0;
          spin = 0;
          // Легла плашмя
          c.rotation.x += (Math.round(c.rotation.x / Math.PI) * Math.PI - c.rotation.x) * Math.min(1, dt * 14);
          c.rotation.z += (0 - c.rotation.z) * Math.min(1, dt * 14);
        }
        v.x *= 0.72;
        v.z *= 0.72;
      }
      c.rotation.x += wx * dt * spin;
      c.rotation.z += wz * dt * spin;
      c.position.copy(p);
      c.scale.setScalar(s * Math.min(1, k * 12, (1 - k) * 5));
    });
  }
  E.fx.burst(x, y, z, { n: Math.ceil(n * 0.6), speed: speed * 1.4, up: up * 0.5, life: 0.55, size: 0.15, colors: [...GOLD, 0xffffff], gravity: 6, shape: 'star' });
}

/** Конфетти: бумажки разных цветов вылетают и долго кружатся. */
export function confetti(E: Effects, x: number, y: number, z: number, n: number, speed = 3) {
  for (let i = 0; i < n * (DETAIL.level === 1 ? 0.5 : 1); i++) {
    const a = R() * TAU;
    const sp = speed * (0.3 + R());
    E.fx.puff({ shape: pick(['chip', 'splint', 'chip']), x, y, z, vx: Math.sin(a) * sp, vy: 1.5 + R() * speed * 1.2, vz: Math.cos(a) * sp, life: 1.1 + R() * 0.9, size: 0.13 + R() * 0.07, color: pick(PARTY), gravity: 3.2, drag: 2.2, spin: (R() - 0.5) * 16, rot: R() * 6 });
  }
}

/** Разрыв фейерверка: i — рисунок и цвет (0…4), k — размер. */
export function firework(E: Effects, x: number, y: number, z: number, i: number, k = 1) {
  const col = PARTY[i % PARTY.length];
  const two = PARTY[(i + 2) % PARTY.length];
  E.star(x, y, z, 0xffffff, 1.9 * k, 0.16);
  E.flash(x, y, z, col, 2.4 * k, 0.28);
  E.light(x, y, z, col, 12 * k, 6 * k, 0.28);
  const n = Math.round((DETAIL.level === 1 ? 12 : 26) * Math.min(1, 0.5 + k * 0.5));
  for (let j = 0; j < n; j++) {
    // 0, 3 — шар; 1 — два кольца; 2 — ива; 4 — звезда
    const a = (j / n) * TAU;
    let [dx, dy, dz] = [0, 0, 0];
    if (i % 5 === 1) {
      const up = j % 2 ? 0.5 : -0.2;
      [dx, dy, dz] = [Math.sin(a), up + Math.cos(a) * 0.35, Math.cos(a)];
    } else if (i % 5 === 4) {
      const q = 0.55 + 0.45 * Math.abs(Math.cos(a * 2.5));
      [dx, dy, dz] = [Math.sin(a) * q, Math.cos(a) * q, (R() - 0.5) * 0.3];
    } else {
      const u = 1 - (2 * (j + 0.5)) / n;
      const q = Math.sqrt(1 - u * u);
      [dx, dy, dz] = [Math.sin(j * 2.4) * q, u, Math.cos(j * 2.4) * q];
    }
    const sp = (i % 5 === 2 ? 3.6 : 4.6) * k * (0.9 + R() * 0.2);
    E.fx.glow({ shape: 'spark', x, y, z, vx: dx * sp, vy: dy * sp + 0.8, vz: dz * sp, life: (i % 5 === 2 ? 0.95 : 0.62) * (0.85 + R() * 0.3), size: 0.24 * k, grow: -0.14, color: j % 3 ? col : two, gravity: i % 5 === 2 ? 6 : 3, drag: 2.4 });
    if (j % 2) E.fx.glow({ shape: 'star', x, y, z, vx: dx * sp * 0.55, vy: dy * sp * 0.55 + 0.6, vz: dz * sp * 0.55, life: 0.7 + R() * 0.3, size: 0.16 * k, color: pick([0xffffff, two, 0xfff0b0]), gravity: 2, drag: 2, spin: 5 });
  }
}

// ================================================================ гиря

const weightMat = () => toon(0x5a606c, { metal: 0.72, rough: 0.42 });
/** Пудовая гиря: чугун, дужка, золотой знак веса на боку. R — половина ширины. Низ — в нуле. */
function weight(R0: number): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.Mesh(weightGeo(1), weightMat());
  m.scale.setScalar(R0);
  m.position.y = R0 * 1.05;
  g.add(m);
  const mark = new THREE.Mesh(form('pudMark', () => {
    // «1 пуд»: весы на четырёх боках
    const l: Daub[] = [[G.torus(0.99, 0.035, TAU, 6, 40), 0xffc638, [0, -0.5, 0], [Math.PI / 2, 0, 0]], [G.torus(0.93, 0.03, TAU, 6, 40), 0xffc638, [0, 0.18, 0], [Math.PI / 2, 0, 0]]];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      const at = (u: number, y: number, rz: number, w: number, h: number): Daub => [G.box(w, h, 0.07), 0xffd24a, [Math.sin(a) * 0.95 + Math.cos(a) * u, y, Math.cos(a) * 0.95 - Math.sin(a) * u], [0, a, rz]];
      l.push(at(0, -0.16, 0, 0.07, 0.44), at(0, 0, 0, 0.5, 0.06), at(-0.24, -0.16, 0, 0.2, 0.06), at(0.24, -0.16, 0, 0.2, 0.06), at(0, -0.38, 0, 0.3, 0.06));
    }
    return painted(l);
  }), toon(0xffffff, { vertexColors: true, metal: 0.7, rough: 0.3, emissive: 0x7a4a00, emissiveIntensity: 0.35 }));
  mark.scale.setScalar(R0);
  mark.position.y = R0 * 1.05;
  g.add(mark);
  return g;
}

/** Гиря врезалась в землю: стоит мгновение, накренившись, потом уходит в землю. */
function landed(E: Effects, x: number, z: number, R0: number, hold: number) {
  const g = weight(R0);
  const tilt = (R() - 0.5) * 0.3;
  const yaw = R() * TAU;
  E.add(g, hold, (k) => {
    const t = k * hold;
    const jolt = Math.exp(-t * 9) * Math.sin(t * 42) * 0.06;
    g.rotation.set(tilt + jolt, yaw, tilt * 0.6 - jolt);
    g.position.set(x, -R0 * 0.28 - smooth((k - 0.72) / 0.28) * R0 * 2.4, z);
  });
}

// ================================================================ золотой вал

/** Сечение вала: [z, y] — пологая спина, загнутый вперёд верх, пустота под ним. Нос — +z. */
const WAVE: Pt[] = [[-2.5, 0.02], [-1.9, 0.24], [-1.3, 0.66], [-0.72, 1.16], [-0.2, 1.54], [0.26, 1.7], [0.62, 1.62], [0.82, 1.38], [0.74, 1.14], [0.52, 1.02], [0.34, 0.78], [0.36, 0.44], [0.62, 0.16], [1.0, 0.0]];
/** Полуширина, высота и длина вала в игре; плитка рисунка монет. */
const [WAVE_W, WAVE_H, WAVE_L, WAVE_TILE] = [2.9, 1.28, 1.1, 2];
/** Сечение через равные куски длины: [z, y, нормаль z, нормаль y]; len — длина в игре, top — доля, где гребень. */
const waveRow = (() => {
  let row: { at: [number, number, number, number][]; len: number; top: number } | null = null;
  return () => {
    if (row) return row;
    const cv = new THREE.CatmullRomCurve3(WAVE.map(([z, y]) => new THREE.Vector3(0, y * WAVE_H, z * WAVE_L)), false, 'centripetal');
    const at = Array.from({ length: 49 }, (_, i): [number, number, number, number] => {
      const p = cv.getPointAt(i / 48), t = cv.getTangentAt(i / 48);
      return [p.z / WAVE_L, p.y / WAVE_H, -t.y, t.z];
    });
    let top = 0;
    at.forEach((q, i) => q[1] > at[top][1] && (top = i));
    return (row = { at, len: cv.getLength(), top: top / 48 });
  };
})();
/** К краям вал ниже и отстаёт: идёт дугой. */
const waveRise = (u: number) => Math.pow(Math.max(0, 1 - u * u), 0.42) * (1 + 0.07 * Math.sin(u * 9) + 0.05 * Math.sin(u * 17 + 1));
/** Гребень волны из монет. Ширина 2. */
function waveGeo(): THREE.BufferGeometry {
  return form('goldWave', () => {
    const { at, len } = waveRow();
    const M = DETAIL.level > 1 ? 48 : 16;
    const N = DETAIL.level > 1 ? 36 : 14;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      // Чаще у краёв: там вал круто сходит на нет
      const u = Math.sin(((i / N) * 2 - 1) * (Math.PI / 2));
      const h = waveRise(u);
      for (let j = 0; j <= M; j++) {
        const [z, y] = at[Math.round((j / M) * 48)];
        const lump = 0.05 * Math.sin(u * 23 + j * 0.62) * Math.sin(j * 0.45 + u * 9) + 0.03 * Math.sin(u * 51 + j * 1.3);
        pos.push(u, y * h + lump * h, z * (0.55 + 0.45 * h) - u * u * 0.95 + lump);
        uv.push(0, ((j / M) * len) / WAVE_TILE);
      }
    }
    // Поперёк плитка ложится по настоящей длине: на крутых боках монеты не тянутся в нитки
    for (let j = 0; j <= M; j++) {
      const P = (i: number) => V.fromArray(pos, (i * (M + 1) + j) * 3).multiply(S3.set(WAVE_W, WAVE_H, WAVE_L)).clone();
      for (const d of [1, -1]) {
        let l = 0;
        for (let i = N / 2; i + d >= 0 && i + d <= N; i += d) {
          l += P(i).distanceTo(P(i + d));
          uv[((i + d) * (M + 1) + j) * 2] = (d * l) / WAVE_TILE;
        }
      }
    }
    for (let i = 0; i < N; i++)
      for (let j = 0; j < M; j++) {
        const a = i * (M + 1) + j, b = a + M + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}
/** Монета попроще — для осыпи, где их сотни. */
const coinLow = () =>
  form('coinLow', () => {
    const r = 0.165;
    const disc = new THREE.LatheGeometry(([[0, -0.17], [0.94, -0.2], [1, 0], [0.94, 0.2], [0, 0.17]] as Pt[]).map(([a, y]) => new THREE.Vector2(a * r, y * r)), 12);
    const list: Daub[] = [[disc, 0xffc62e]];
    for (const s of [-1, 1]) list.push([G.box(r * 0.2, r * 0.14, r * 1.1), 0xb87410, [0, s * r * 0.18, 0]], [G.box(r * 0.9, r * 0.14, r * 0.18), 0xb87410, [0, s * r * 0.18, -r * 0.22]]);
    const g = painted(list);
    disc.dispose();
    return g;
  });
const pile: { m?: THREE.MeshStandardMaterial } = {};
/** Золотая россыпь: фактура монет; сдвиг по v — поток. */
export function pileMat(): THREE.MeshStandardMaterial {
  return (pile.m ??= toon(0xffffff, { map: coinsTex(), metal: 0.5, rough: 0.36, emissive: 0x7a4a00, emissiveIntensity: 0.5, side: THREE.DoubleSide }));
}

interface Proj { y?: number; update(dt: number, t: number, o: THREE.Group, fx: Particles): void; dispose?(): void }

const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();
const S3 = new THREE.Vector3();
const EU = new THREE.Euler();

export function traderProj(kind: 'coin' | 'barrel' | 'goldwave', o: THREE.Group): Proj {
  let acc = 0;
  const every = (dt: number, step: number, f: () => void) => {
    acc += dt;
    for (let n = 0; acc >= step && n < 8; n++) {
      acc -= step;
      f();
    }
    if (acc > step) acc = 0;
  };
  const stream = (w: number, len: number, op: number, y = 0) => {
    for (const roll of [0, Math.PI / 2]) {
      const m = flow(trailGeo, { shape: SHAPE.trail, pal: 'coin', rep: [0.45, 0.25 + len * 0.09], flow: [0.03, -1.9], chan: [0.5, 0.35, 0.1, 0.35], turn: true, soft: 0.26, add: 0.7, a: 0.9, op });
      m.scale.set(w, 1, len);
      m.rotation.z = roll;
      m.position.y = y;
      o.add(m);
    }
  };
  if (kind === 'coin') {
    const spin = new THREE.Group();
    const c = new THREE.Mesh(coinFx(), coinMat());
    c.scale.setScalar(1.35);
    c.rotation.z = Math.PI / 2;
    spin.add(c);
    const g = glowSprite(0xffc63a, 0.85, 0.55);
    o.add(spin, g);
    stream(0.34, 1.7, 0.85);
    const ph = R() * 6;
    return {
      y: 0.95,
      update(dt, t, _o, fx) {
        spin.rotation.x = t * 22 + ph;
        every(dt, 0.045, () => fx.glow({ shape: 'star', x: o.position.x, y: 0.95, z: o.position.z, vx: R() - 0.5, vy: R() * 0.8, vz: R() - 0.5, life: 0.35, size: 0.16, color: pick(GOLD), spin: 5 }));
      },
    };
  }
  if (kind === 'barrel') {
    // Катится боком, подскакивая на кочках
    const roll = new THREE.Group();
    const b = barrelProp(1.1);
    b.position.y = -0.45;
    const lay = new THREE.Group();
    lay.add(b);
    lay.rotation.z = Math.PI / 2;
    roll.add(lay);
    o.add(roll);
    const ph = R() * 6;
    return {
      y: 0.46,
      update(dt, t, _o, fx) {
        roll.rotation.x = t * 15 + ph;
        roll.position.y = Math.abs(Math.sin(t * 9 + ph)) * 0.16;
        roll.rotation.z = Math.sin(t * 7 + ph) * 0.07;
        every(dt, 0.05, () => fx.puff({ x: o.position.x + (R() - 0.5) * 0.7, y: 0.12, z: o.position.z + (R() - 0.5) * 0.3, vy: 0.5, life: 0.5, size: 0.3, grow: 0.8, color: 0xd8c4a0, alpha: 0.4, drag: 2 }));
      },
    };
  }
  // Вал: стена монет, над гребнем — летящие монеты, впереди — блеск, позади — золотой туман
  const W = WAVE_W;
  const wave = new THREE.Mesh(waveGeo(), pileMat());
  wave.scale.set(W, WAVE_H, WAVE_L);
  o.add(wave);
  const mist = flow(quadGeo, { shape: SHAPE.puff, pal: 'coin', rep: [0.9, 0.6], flow: [0.05, 0.6], chan: [0.6, 0.3, 0.1, 0.2], soft: 0.3, add: 0.5, a: 0.3, erode: 0.24, op: 0.5 });
  mist.scale.set(W * 1.15, 1.5, 1);
  mist.position.set(0, 0.9, -1.3);
  o.add(mist);
  const halo = glowSprite(0xffb830, 6, 0.3);
  halo.position.set(0, 1, 0.3);
  const shine = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), texMat(softTex(), 0xffc040, 0.45, true));
  own(shine.geometry);
  shine.position.y = 0.08;
  shine.scale.set(W * 2.5, 1, 4);
  o.add(halo, shine);
  const n = DETAIL.level === 1 ? 44 : 260;
  const coins = new THREE.InstancedMesh(coinLow(), coinMat(), n);
  coins.frustumCulled = false;
  // Две трети едут по спине вала вместе с осыпью, остальные подпрыгивают над ней
  const at = Array.from({ length: n }, (_, i) => ({ u: (R() * 2 - 1) * 0.96, t: R(), v: i % 3 ? 1 : 0.9 + R() * 0.8, h: i % 3 ? 0 : 0.25 + R() * 0.8, a: R() * 6, b: i % 3 ? 0 : 5 + R() * 9, tx: (R() - 0.5) * 0.9, tz: (R() - 0.5) * 0.9, s: 1 + R() * 0.35 }));
  const { at: row, len, top } = waveRow();
  // Осыпь течёт вверх по спине: столько длин сечения в секунду
  const RUN = (1.1 * WAVE_TILE) / len;
  o.add(coins);
  const map = pileMat().map!;
  return {
    y: 0,
    update(dt, t, _o, fx) {
      // Вырастает из-под ног купца
      const k = easeOut(clamp01(t / 0.28));
      wave.scale.y = WAVE_H * k * (1 + Math.sin(t * 11) * 0.03);
      wave.scale.x = W * (0.45 + 0.55 * k);
      map.offset.y = (map.offset.y - dt * 1.1) % 1;
      halo.material.opacity = 0.26 + Math.sin(t * 14) * 0.06;
      for (let i = 0; i < n; i++) {
        const c = at[i];
        const q = (t * RUN * c.v + c.t) % 1;
        const h = waveRise(c.u) * k;
        // Вверх по спине, через гребень — и вниз перед валом
        const s = Math.min(q / 0.62, 1) * (top + 0.06);
        const [z, y, nz, ny] = row[Math.round(s * 48)];
        const f = Math.max(0, (q - 0.62) / 0.38);
        const hop = c.h * Math.sin(Math.min(1, q / 0.62) * Math.PI) + 0.05;
        V.set(c.u * W, (y * h + 0.02) * WAVE_H * (1 - f * f) + hop * h * (1 - f), (z * (0.55 + 0.45 * h) - c.u * c.u * 0.95) * WAVE_L + f * 1.1);
        V.y = Math.max(0.1, V.y + ny * 0.03);
        V.z += nz * 0.03;
        // Лежит на осыпи, чуть накренившись; подброшенная и падающая — кувыркается
        EU.set(Math.atan2(nz, ny) + c.tx + t * c.b + f * 9, c.a, c.tz + t * c.b * 0.6);
        M4.compose(V, Q.setFromEuler(EU), S3.setScalar(c.s));
        coins.setMatrixAt(i, M4);
      }
      coins.instanceMatrix.needsUpdate = true;
      every(dt, 0.012, () => {
        const u = (R() * 2 - 1) * W;
        const [s, c] = [Math.sin(o.rotation.y), Math.cos(o.rotation.y)];
        const f = 0.5 - (u / W) ** 2;
        fx.glow({ shape: pick(['star', 'spark', 'star']), x: o.position.x + c * u + s * f, y: 0.3 + R() * 1.9, z: o.position.z - s * u + c * f, vx: s * 4 + R() - 0.5, vy: 1 + R() * 2.5, vz: c * 4 + R() - 0.5, life: 0.5, size: 0.24, color: pick([...GOLD, 0xffffff]), gravity: 5, spin: 4 });
        if (R() < 0.3) fx.puff({ x: o.position.x + c * u, y: 0.2, z: o.position.z - s * u, vy: 0.6, life: 0.8, size: 0.6, grow: 1, color: 0xe0c48a, alpha: 0.35, drag: 1.5 });
      });
    },
    dispose: () => coins.dispose(),
  };
}

// ================================================================ ярмарка

/** Полог: клинья двух цветов, прогиб ткани, фестоны по краю. */
function canopy(r: number, h: number, n: number, cols: [number, number]): Daub[] {
  const out: Daub[] = [];
  for (let i = 0; i < n; i++) {
    const [a0, a1] = [(i / n) * TAU, ((i + 1) / n) * TAU];
    const pos: number[] = [];
    const rows = 6, m = 4;
    const at = (q: number, v: number): V3 => {
      const a = a0 + (a1 - a0) * q;
      // Ткань провисает между рёбрами
      const sag = Math.sin(q * Math.PI) * v * (1 - v * 0.4) * 0.1;
      const rr = r * (0.04 + 0.96 * v) * (1 - sag * 0.4);
      return [Math.sin(a) * rr, h * Math.pow(1 - v, 1.35) - sag * r * 0.3, Math.cos(a) * rr];
    };
    const tri = (...p: V3[]) => {
      for (const q of p) pos.push(...q);
      for (const q of [p[0], p[2], p[1]]) pos.push(...q);
    };
    for (let j = 0; j < rows; j++)
      for (let k = 0; k < m; k++) {
        const [q0, q1, v0, v1] = [k / m, (k + 1) / m, j / rows, (j + 1) / rows];
        const [A, B, C, D] = [at(q0, v0), at(q1, v0), at(q0, v1), at(q1, v1)];
        tri(A, C, B);
        tri(B, C, D);
      }
    // Фестон
    for (let k = 0; k < m * 2; k++) {
      const [q0, q1] = [k / (m * 2), (k + 1) / (m * 2)];
      const dip = (q: number) => 0.1 + 0.2 * Math.sin(q * Math.PI);
      const e = (q: number, d: number): V3 => {
        const p = at(q, 1);
        return [p[0] * (1 + d * 0.06), p[1] - d, p[2] * (1 + d * 0.06)];
      };
      tri(e(q0, 0), e(q0, dip(q0)), e(q1, 0));
      tri(e(q1, 0), e(q0, dip(q0)), e(q1, dip(q1)));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    out.push([g, cols[i % 2]]);
  }
  return out;
}

/** Гирлянда флажков между двумя точками: верёвка с провисом, вымпелы по очереди цветов. */
export function pennants(a: V3, b: V3, sag: number, n: number, size: number, key: string, shift = 0): Daub[] {
  const at = (q: number): V3 => [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q - Math.sin(q * Math.PI) * sag, a[2] + (b[2] - a[2]) * q];
  const out: Daub[] = [[tube(`pen|${key}`, Array.from({ length: 9 }, (_, i) => at(i / 8)), size * 0.05, size * 0.05, 4, 16), 0xf4e6c8]];
  for (let i = 0; i < n; i++) {
    const [p, q] = [at((i + 0.12) / n), at((i + 0.88) / n)];
    const m: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - size, (p[2] + q[2]) / 2];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...m, ...q, ...p, ...q, ...m], 3));
    g.computeVertexNormals();
    out.push([g, PARTY[(i + shift) % PARTY.length]]);
  }
  return out;
}

const cloth = () => toon(0xffffff, { vertexColors: true, rough: 0.75, emissive: 0x3a2018, emissiveIntensity: 0.35 });
const POSTS = 7;
const fairGeo = (r: number) =>
  form(`fair|${r.toFixed(1)}`, () => {
    const l: Daub[] = [];
    // Майский шест: витая полоса двух цветов
    for (let i = 0; i < 16; i++) l.push([G.cyl(0.085, 0.085, 0.24, 10), i % 2 ? 0xffffff : 0xe8407a, [0, 0.12 + i * 0.24, 0]]);
    l.push([lathe('fairFoot', [[0, 0], [0.5, 0], [0.5, 0.12], [0.36, 0.2], [0.3, 0.34], [0.14, 0.42], [0, 0.42]], 16), 0x8a4a2a], [G.torus(0.42, 0.035, TAU, 6, 24), 0xffc638, [0, 0.16, 0], [Math.PI / 2, 0, 0]]);
    l.push(...canopy(1.5, 0.95, 12, [0xf0447e, 0xfff2d8]).map(([g, c]): Daub => [g, c, [0, 3.2, 0]]));
    l.push([G.torus(1.49, 0.03, TAU, 5, 36), 0xffc638, [0, 3.2, 0], [Math.PI / 2, 0, 0]], [G.sphere(0.15, 12, 9), 0xffd23a, [0, 4.26, 0]], [G.cone(0.05, 0.3, 8), 0xffd23a, [0, 4.5, 0]]);
    for (let i = 0; i < POSTS; i++) {
      const a = (i / POSTS) * TAU;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const P = r * 0.95;
      for (let j = 0; j < 7; j++) l.push([G.cyl(0.045, 0.045, 0.25, 7), j % 2 ? 0xffffff : 0x2ab0a4, [s * P, 0.125 + j * 0.25, c * P]]);
      l.push([G.sphere(0.09, 10, 7), 0xffd23a, [s * P, 1.8, c * P]]);
      l.push(...pennants([s * 1.45, 3.14, c * 1.45], [s * P, 1.74, c * P], 0.42, 7, 0.34, `fair${r.toFixed(1)}|${i}`, i));
      // По кругу — от столба к столбу
      const a2 = ((i + 1) / POSTS) * TAU;
      l.push(...pennants([s * P, 1.72, c * P], [Math.sin(a2) * P, 1.72, Math.cos(a2) * P], 0.5, 9, 0.3, `fairR${r.toFixed(1)}|${i}`, i + 2));
      // Фонарик на верёвке
      const [q, y] = [0.5, 3.14 * 0.5 + 1.74 * 0.5 - 0.42];
      const D = 1.45 + (P - 1.45) * q;
      l.push([G.cyl(0.05, 0.05, 0.04, 8), 0xffc638, [s * D, y - 0.03, c * D]], [G.sphere(0.13, 10, 8), 0xffe9a0, [s * D, y - 0.17, c * D], [0, 0, 0], [1, 1.15, 1]], [G.cyl(0.05, 0.05, 0.04, 8), 0xffc638, [s * D, y - 0.33, c * D]]);
    }
    return painted(l);
  });
/** Вертушка: лопасти двух цветов и золотая кнопка. */
export const pinwheel = (r: number) =>
  form(`pinwheel${r}`, () => {
    const l: Daub[] = [[G.sphere(r * 0.16, 8, 6), 0xffd23a, [0, 0, r * 0.12]]];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const P = (d: number, da: number, z: number): V3 => [Math.sin(a + da) * d * r, Math.cos(a + da) * d * r, z * r];
      const g = new THREE.BufferGeometry();
      const T: V3[] = [P(0.06, 0, 0.1), P(0.62, 0.62, 0.22), P(1, 0.08, 0.02), P(0.06, 0, 0.1), P(1, 0.08, 0.02), P(0.5, -0.12, 0)];
      g.setAttribute('position', new THREE.Float32BufferAttribute([...T, ...[...T].reverse()].flat(), 3));
      g.computeVertexNormals();
      l.push([g, PARTY[i % 2 ? 1 : 0]]);
    }
    return painted(l);
  });

/** Ковёр ярмарки: бледные клинья двух цветов по кругу — сквозь них видна земля. */
const rugFx = () =>
  form('fairRug', () => {
    const l: Daub[] = [];
    const n = 20;
    for (let i = 0; i < n; i++) {
      const g = new THREE.CircleGeometry(1, 3, (i / n) * TAU, TAU / n).rotateX(-Math.PI / 2);
      l.push([g, i % 2 ? 0xff6a9c : 0xfff0c8]);
    }
    return painted(l);
  });

interface Zone { fade?: number; update(dt: number, t: number, z: ZoneSnap, fx: Particles, life: number): void }

export function traderZone(z0: ZoneSnap, o: THREE.Group): Zone {
  const r0 = z0.r;
  const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  own(flat);
  const edge = (col: number) => {
    const m = new THREE.Mesh(flat, texMat(edgeTex(), col, 0, false));
    m.scale.setScalar(r0);
    m.position.y = 0.08;
    m.renderOrder = 2;
    o.add(m);
    return m;
  };
  if (z0.k === 'weight' || z0.k === 'weightlet') {
    const big = z0.k === 'weight';
    const shade = new THREE.Mesh(flat, texMat(softTex(), 0x20120a, 0, false));
    shade.position.y = 0.07;
    shade.renderOrder = 2;
    o.add(shade);
    const rim = edge(0xffc44a);
    const g = weight(big ? 1.25 : 0.55);
    const yaw = R() * TAU;
    o.add(g);
    const streak = flow(trailGeo, { shape: SHAPE.trail, pal: 'coin', rep: [0.5, 0.6], flow: [0.03, -2.4], chan: [0.5, 0.3, 0.1, 0.5], turn: true, soft: 0.3, add: 0.5, a: 0.9, op: 0 });
    streak.rotation.x = Math.PI / 2;
    g.add(streak);
    const H = big ? 15 : 10;
    return {
      update(dt, t, z, fx) {
        // Падает в последние доли срока; до того растёт только тень
        const k = clamp01(t / Math.max(0.05, z.delay));
        const fall = Math.min(0.42, z.delay * 0.6);
        const q = clamp01((t - (z.delay - fall)) / fall);
        g.visible = q > 0;
        g.position.y = H * (1 - q * q);
        g.rotation.set((1 - q) * 0.5, yaw + q * 1.5, (1 - q) * 0.35);
        const s = big ? 1.25 : 0.55;
        streak.scale.set(s * 2.2, 1, s * 7 * q);
        streak.position.y = s * 1.2;
        streak.material.op = q * 0.55;
        const w = r0 * (0.25 + 0.55 * k);
        shade.scale.setScalar(w);
        shade.material.opacity = 0.16 + 0.5 * k * k;
        rim.material.opacity = (big ? 0.28 : 0.18) * Math.min(1, t / 0.12);
        if (big && R() < dt * 40) {
          const a = R() * TAU;
          fx.puff({ x: z.x + Math.cos(a) * r0 * 0.9, y: 0.1, z: z.z + Math.sin(a) * r0 * 0.9, vx: -Math.cos(a), vy: 0.4, vz: -Math.sin(a), life: 0.4, size: 0.18, color: 0xd8c4a0, alpha: 0.5 });
        }
      },
    };
  }
  // Ярмарка: шест с пологом, гирлянды к столбам, вертушки, ковёр и фонарики
  const rim = edge(0xff8ab4);
  const rug = new THREE.Mesh(rugFx(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  rug.position.y = 0.06;
  rug.renderOrder = 1;
  const city = new THREE.Group();
  const body = new THREE.Mesh(fairGeo(r0), cloth());
  city.add(body);
  const wheels = new THREE.InstancedMesh(pinwheel(0.34), cloth(), POSTS);
  wheels.frustumCulled = false;
  city.add(wheels);
  const lamps: THREE.Sprite[] = [];
  for (let i = 0; i < POSTS; i++) {
    const a = (i / POSTS) * TAU;
    const D = 1.45 + (r0 * 0.95 - 1.45) * 0.5;
    const s = glowSprite(0xffc860, 0.9, 0.55);
    s.position.set(Math.sin(a) * D, 1.85, Math.cos(a) * D);
    lamps.push(s);
    city.add(s);
  }
  const top = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), color: 0xfff0b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  top.position.y = 4.3;
  city.add(top);
  const warmth = new THREE.Mesh(flat, texMat(softTex(), 0xffa860, 0, true));
  warmth.position.y = 0.07;
  warmth.scale.setScalar(r0 * 1.15);
  o.add(rug, city, warmth);
  let acc = 0;
  return {
    fade: 0.5,
    update(dt, t, z, fx, life) {
      const k = popIn(clamp01(t / 0.45));
      const out = life < 1 ? smooth(life) : 1;
      city.scale.set(k * out, Math.max(0.001, popIn(clamp01((t - 0.06) / 0.42)) * out), k * out);
      city.rotation.y = (1 - smooth(t / 0.6)) * -1.4 + (1 - out) * 1.2;
      city.rotation.z = Math.sin(t * 2.1) * 0.012;
      rug.scale.setScalar(Math.max(0.001, r0 * 0.99 * easeOut(clamp01(t / 0.4))));
      rug.rotation.y = t * 0.12;
      rug.material.opacity = 0.24 * out * Math.min(1, t * 4);
      rim.material.opacity = 0.3 * out;
      warmth.material.opacity = (0.2 + 0.05 * Math.sin(t * 5)) * out;
      top.material.opacity = (0.55 + 0.3 * Math.sin(t * 9)) * out;
      top.scale.setScalar(1.3 + 0.3 * Math.sin(t * 9));
      lamps.forEach((l, i) => (l.material.opacity = (0.45 + 0.15 * Math.sin(t * 6 + i * 1.9)) * out));
      for (let i = 0; i < POSTS; i++) {
        const a = (i / POSTS) * TAU;
        const P = r0 * 0.95 + 0.06;
        M4.compose(V.set(Math.sin(a) * P, 1.95, Math.cos(a) * P), Q.setFromEuler(EU.set(-0.25, a, 0, 'YXZ')).multiply(new THREE.Quaternion().setFromAxisAngle(S3.set(0, 0, 1), t * (3 + (i % 3)) * (i % 2 ? 1 : -1))), S3.set(1, 1, 1));
        wheels.setMatrixAt(i, M4);
      }
      wheels.instanceMatrix.needsUpdate = true;
      acc += dt * 12 * life;
      while (acc > 1) {
        acc -= 1;
        const a = R() * TAU;
        const d = Math.sqrt(R()) * r0 * 0.95;
        fx.puff({ shape: 'chip', x: z.x + Math.sin(a) * d, y: 2.6 + R(), z: z.z + Math.cos(a) * d, vx: (R() - 0.5) * 0.6, vy: -0.4, vz: (R() - 0.5) * 0.6, life: 1.9, size: 0.12, color: pick(PARTY), gravity: 0.5, drag: 0.6, spin: (R() - 0.5) * 12, alpha: 0.9 });
      }
    },
  };
}

// ================================================================ сундук-приманка

export interface ChestRig {
  lid: THREE.Group;
  jaws: THREE.Group;
  hop: THREE.Group;
}
const WOOD = 0x8a4e28, IRON = 0xd8a63a;
/** Сундук: выпуклая крышка на петлях, окованные углы, гора монет внутри. Оживает (карточка «Кусачий сундук») — зубы и глаза. */
export function buildChest(body: THREE.Group, put: (o: THREE.Object3D, geo: THREE.BufferGeometry, color: number, o2?: object) => THREE.Mesh): ChestRig {
  const hop = new THREE.Group();
  hop.userData.anim = true;
  body.add(hop);
  const [W, D, H] = [0.98, 0.66, 0.5];
  const met = { metal: 0.85, rough: 0.34, outline: false as const };
  const wood = { rough: 0.72, outline: false as const };
  // Короб из досок: стенки чуть расходятся кверху
  const wall = (w: number, h: number, t: number, key: string) => {
    const n = 4;
    const l: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) l.push(new THREE.BoxGeometry(w, h / n - 0.012, t + (i % 2) * 0.008).translate(0, (i + 0.5) * (h / n), 0));
    return form(`chestW|${key}`, () => join(l));
  };
  for (const s of [-1, 1]) {
    put(hop, wall(W, H, 0.06, 'f'), WOOD, { ...wood, pos: [0, 0.06, s * (D / 2)], rot: [s * 0.07, 0, 0] });
    put(hop, wall(D - 0.02, H, 0.06, 's'), 0x7c4422, { ...wood, pos: [s * (W / 2 - 0.02), 0.06, 0], rot: [0, Math.PI / 2, -s * 0.07] });
  }
  put(hop, G.box(W - 0.04, 0.06, D - 0.04), 0x5a3018, { ...wood, pos: [0, 0.08, 0] });
  // Нутро: россыпь монет горкой
  const heap = new THREE.SphereGeometry(1, 22, 10, 0, TAU, 0, Math.PI / 2);
  heap.scale(W * 0.47, 0.2, D * 0.45);
  put(hop, form('chestHeap', () => heap), 0xffffff, { map: coinsTex(), metal: 0.5, rough: 0.36, emissive: 0x7a4a00, emissiveIntensity: 0.5, outline: false, pos: [0, H - 0.06, 0] });
  for (let i = 0; i < 9; i++) put(hop, coinFx(0.07), 0xffffff, { vertexColors: true, metal: 0.55, rough: 0.3, emissive: 0x9a6200, emissiveIntensity: 0.4, outline: false, pos: [Math.sin(i * 2.4) * 0.3, H + 0.06 - Math.abs(Math.sin(i * 2.4)) * 0.07 + (i % 3) * 0.015, Math.cos(i * 3.1) * 0.17], rot: [0.5 * Math.sin(i * 5), i, 0.6 * Math.cos(i * 3)] });
  // Оковка: пояса, углы, ножки
  for (const x of [-0.3, 0.3]) for (const s of [-1, 1]) put(hop, G.box(0.09, H + 0.02, 0.022), IRON, { ...met, pos: [x, 0.06 + H / 2, s * (D / 2 + 0.056)], rot: [s * 0.07, 0, 0] });
  for (const s of [-1, 1]) put(hop, G.box(W + 0.09, 0.06, 0.03), IRON, { ...met, pos: [0, 0.09, s * (D / 2 + 0.035)] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    put(hop, G.box(0.13, 0.13, 0.13), IRON, { ...met, pos: [sx * (W / 2 - 0.02), 0.1, sz * (D / 2)] });
    put(hop, G.sphere(0.07, 10, 7), 0xb07c1e, { ...met, pos: [sx * (W / 2 - 0.06), 0.03, sz * (D / 2 - 0.04)] });
    for (const y of [0.28, 0.46]) put(hop, G.sphere(0.022, 7, 5), 0xffe08a, { ...met, pos: [sx * 0.3, y, sz * (D / 2 + 0.075 + (y - 0.3) * 0.07)] });
  }
  for (const s of [-1, 1]) put(hop, G.torus(0.09, 0.02, TAU, 6, 16), 0xb07c1e, { ...met, pos: [s * (W / 2 + 0.07), 0.36, 0], rot: [0, Math.PI / 2, 0] });
  // Крышка: бочонок-полукруг, петли сзади
  const lid = new THREE.Group();
  lid.userData.anim = true;
  lid.position.set(0, H + 0.07, -D / 2 - 0.03);
  hop.add(lid);
  const LD = D + 0.12;
  const arc = (r0: number, r1: number, w: number, key: string) =>
    form(`chestL|${key}`, () => {
      const sh = new THREE.Shape();
      sh.absarc(0, 0, r1, 0, Math.PI, false);
      sh.absarc(0, 0, r0, Math.PI, 0, true);
      const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false, curveSegments: 12 });
      g.translate(0, 0, -w / 2);
      g.rotateY(Math.PI / 2);
      g.scale(1, 0.72, 1);
      return g;
    });
  put(lid, arc(LD / 2 - 0.05, LD / 2, W + 0.02, 'wood'), 0x9a5a30, { ...wood, pos: [0, 0, LD / 2] });
  for (const s of [-1, 1]) put(lid, arc(0.01, LD / 2 - 0.01, 0.05, 'end'), WOOD, { ...wood, pos: [s * (W / 2 - 0.03), 0, LD / 2] });
  for (const x of [-0.3, 0.3]) put(lid, arc(LD / 2 - 0.01, LD / 2 + 0.018, 0.09, 'band'), IRON, { ...met, pos: [x, 0, LD / 2] });
  for (const x of [-W / 2 + 0.01, W / 2 - 0.01]) put(lid, arc(LD / 2 - 0.02, LD / 2 + 0.024, 0.06, 'edge'), IRON, { ...met, pos: [x, 0, LD / 2] });
  put(lid, G.box(0.2, 0.24, 0.045), IRON, { ...met, pos: [0, -0.04, LD + 0.005] });
  put(lid, lathe('chestLock', [[0, 0.03], [0.05, 0.03], [0.062, 0.018], [0.062, 0], [0, 0]], 14), 0xffe08a, { ...met, pos: [0, -0.03, LD + 0.02], rot: [Math.PI / 2, 0, 0] });
  put(lid, G.box(0.016, 0.05, 0.02), 0x2a1408, { outline: false, pos: [0, -0.045, LD + 0.045] });
  // Зубы и глаза — спрятаны, пока сундук не ожил
  const jaws = new THREE.Group();
  jaws.userData.anim = true;
  lid.add(jaws);
  const tooth = lathe('chestTooth', [[0, 0], [0.045, 0.01], [0.05, 0.03], [0.034, 0.08], [0, 0.15]], 7);
  for (let i = 0; i < 7; i++) put(jaws, tooth, 0xfff4dc, { rough: 0.35, outline: false, pos: [(i - 3) * 0.125, 0.015, LD - 0.05 - Math.abs(i - 3) * 0.004], rot: [Math.PI, 0, 0], scale: i % 2 ? 0.8 : 1.12 });
  for (const s of [-1, 1]) {
    put(jaws, G.sphere(0.085, 14, 10), 0xffe45a, { emissive: 0xffb020, emissiveIntensity: 0.9, rough: 0.3, outline: false, pos: [s * 0.2, 0.15, LD - 0.14] });
    put(jaws, G.sphere(0.04, 10, 8), 0x1a0a04, { rough: 0.2, outline: false, pos: [s * 0.19, 0.14, LD - 0.075], scale: [0.6, 1.2, 0.8] });
  }
  const mouth = new THREE.Group();
  mouth.userData.anim = true;
  mouth.scale.setScalar(0.001);
  jaws.scale.setScalar(0.001);
  hop.add(mouth);
  for (let i = 0; i < 6; i++) put(mouth, tooth, 0xfff4dc, { rough: 0.35, outline: false, pos: [(i - 2.5) * 0.13, H + 0.05, D / 2 + 0.01], scale: i % 2 ? 1.05 : 0.8 });
  put(mouth, form('chestTongue', () => {
    const g = new THREE.SphereGeometry(1, 14, 10);
    g.scale(0.15, 0.035, 0.26);
    return g;
  }), 0xe0485a, { rough: 0.35, outline: false, pos: [0.06, H + 0.12, D / 2 - 0.02], rot: [0.5, 0, 0.1] });
  jaws.userData.mouth = mouth;
  return { lid, jaws, hop };
}
/** Простая склейка коробок (доски) без фактурных координат. */
function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (const g0 of list) {
    const g = g0.toNonIndexed();
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    uv.push(...(g.attributes.uv.array as Float32Array));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Каждый кадр: подпрыгивает и хлопает крышкой, дразня врагов; живой — кусает. atk — секунды с укуса, alive 0…1. */
export function chestMove(r: ChestRig, t: number, atk: number, alive: number, born: number) {
  // Дразнит: раз в секунду подскок с хлопком крышки
  const q = (t * 1.15) % 1;
  const jump = q < 0.34 ? Math.sin((q / 0.34) * Math.PI) : 0;
  const clap = q > 0.34 && q < 0.5 ? Math.sin(((q - 0.34) / 0.16) * Math.PI) : 0;
  const bite = atk < 0.34 ? (atk < 0.14 ? smooth(atk / 0.14) : 1 - smooth((atk - 0.14) / 0.06)) : 0;
  const lunge = atk < 0.4 ? Math.sin(clamp01(atk / 0.4) * Math.PI) : 0;
  r.hop.position.y = jump * 0.16 + lunge * 0.14;
  r.hop.position.z = lunge * 0.3 * alive;
  r.hop.rotation.set(-jump * 0.08 + lunge * 0.16 * alive, 0, Math.sin(t * 7.2) * 0.05 * (1 - jump));
  const sq = 1 - clap * 0.06 + jump * 0.05;
  r.hop.scale.set(1 + (1 - sq) * 0.6, sq, 1 + (1 - sq) * 0.6);
  r.lid.rotation.x = -(0.34 + jump * 0.5 - clap * 0.22 + bite * 0.85 * alive + (1 - smooth(born)) * 1.2);
  const k = Math.max(0.001, alive);
  r.jaws.scale.setScalar(k);
  (r.jaws.userData.mouth as THREE.Group).scale.setScalar(k);
}

// ================================================================ разовые эффекты

export interface TraderFx { k: string; x: number; z: number; fx?: number; fz?: number; r?: number; rot?: number }

/** true — эффект наш и показан. */
export function traderFx(E: Effects, e: TraderFx, follow: () => THREE.Vector3 | null): boolean {
  const { x, z } = e;
  const rot = e.rot ?? 0;
  const [s, c] = [Math.sin(rot), Math.cos(rot)];
  switch (e.k) {
    case 'purse': {
      // Обычный удар: широкий мах и звон; каждый третий — мошна рвётся монетами
      const third = !!e.r;
      E.later(0.1, () => {
        E.arc(x, 0.95, z, rot, { r: third ? 2.7 : 2.3, w: third ? 0.6 : 0.42, theta: third ? 2.5 : 2.1, color: 'coin', sweep: 2.2, dur: 0.26, op: third ? 0.95 : 0.7 });
        const [hx, hz] = [x + s * 1.7, z + c * 1.7];
        if (third) {
          E.star(hx, 1, hz, 0xfff0b0, 2.1, 0.18);
          E.light(hx, 1.2, hz, 0xffc040, 9, 5, 0.22);
          coinRain(E, hx, hz, 7, { rot, fan: 1.9, speed: 5, up: 3.4, dur: 0.8, y: 1, size: 0.85 });
        } else E.fx.burst(hx, 1, hz, { n: 4, speed: 2.6, up: 2, life: 0.4, size: 0.15, colors: [...GOLD], gravity: 7, shape: 'star' });
      });
      return true;
    }
    case 'belly': {
      const [speed, dur] = [21, 0.31];
      // Воздух прогибается перед пузом: две дуги ударной волны, пыль из-под ног, сыплются монеты
      E.wake(x, 0.75, z, rot, speed, dur, 2.3, 'dust', 0.75);
      E.wake(x, 1.0, z, rot, speed, dur, 1.3, 'coin', 0.55);
      E.speedLines(x, z, rot, [0xfff0c8, 0xffd880], 5, speed, 0.34);
      for (const [lag, r] of [[0.05, 1.25], [0.16, 1.5]] as const)
        E.later(lag, () => {
          const p = follow() ?? V.set(x + s * speed * lag, 0, z + c * speed * lag);
          E.arc(p.x + s * 0.5, 0.85, p.z + c * 0.5, rot, { r, w: 0.5, theta: 2.3, color: 'dust', sweep: 0.2, dur: 0.24, op: 0.8 });
        });
      E.dashTrail(x, z, rot, speed, dur, (px, pz) => {
        E.fx.puff({ x: px + (R() - 0.5) * 0.9, y: 0.15, z: pz + (R() - 0.5) * 0.9, vx: (R() - 0.5) * 2, vy: 0.9, vz: (R() - 0.5) * 2, life: 0.6, size: 0.45, grow: 1, color: 0xd8c4a0, alpha: 0.5, drag: 2 });
        if (R() < 0.3) E.fx.glow({ shape: 'star', x: px, y: 0.8 + R() * 0.5, z: pz, vx: (R() - 0.5) * 2, vy: 1.6, vz: (R() - 0.5) * 2, life: 0.5, size: 0.17, color: pick(GOLD), gravity: 7, spin: 5 });
      });
      coinRain(E, x, z, 4, { speed: 1.8, up: 3.4, dur: 0.8, size: 0.75 });
      E.dust(x, z, 10);
      E.rattle(0.16, x, z);
      return true;
    }
    case 'pie':
      // «Пирог в дорогу»: крошки, пар и тёплое сияние сытости
      E.emblem('heart', x, 2.5, z, 'amber', 1.1, 0.9, { rise: 0.6 });
      E.ring(x, z, 1.5, 'amber', 0.5, 0.08, 0.2, 0.7);
      E.swirl(x, z, { r: 0.8, h: 2, dur: 0.6, rate: 50, colors: [0xffd080, 0xff9a50, 0xfff0c0], size: 0.17, follow });
      E.fx.burst(x, 1.5, z, { n: 12, speed: 1.8, up: 2, life: 0.7, size: 0.1, colors: [0xe0a050, 0xb87430, 0xf4d08a], gravity: 9, shape: 'chip' }, false);
      return true;
    case 'chestpop': {
      const r = e.r ?? 3.2;
      E.blast(x, 0.9, z, r * 0.42, 'coin', { n: 6, dur: 0.6, smoke: 'dust' });
      E.star(x, 1, z, 0xffffff, 3.2, 0.2);
      E.light(x, 1.6, z, 0xffc040, 34, 9, 0.4);
      E.ring(x, z, r, 'coin', 0.45, 0.09, 0.15, 0.9);
      E.wall(x, z, r, 1.1, 'coin', 0.42, { op: 0.7 });
      coinRain(E, x, z, 24, { r: r * 0.9, up: 6.5, speed: 3.4, dur: 1.3 });
      E.debris(x, z, { kind: 'wood', n: 9, h: 0.6, spread: 2.4, up: 5 });
      E.stain(x, z, r * 0.8, 'coin', 0.8, 0.4);
      E.rattle(0.3, x, z);
      return true;
    }
    case 'weight':
    case 'weightlet': {
      const big = e.k === 'weight';
      const r = e.r ?? (big ? 3.4 : 1.9);
      landed(E, x, z, big ? 1.25 : 0.55, big ? 0.95 : 0.7);
      E.wall(x, z, r, big ? 1.5 : 0.8, 'dust', big ? 0.5 : 0.35, { op: 0.9 });
      E.ring(x, z, r * 1.08, 'dust', big ? 0.5 : 0.35, 0.08, 0.2, 0.9);
      E.cracks(x, z, r * (big ? 1 : 0.8), 0xffb030, big ? 1.1 : 0.7);
      if (big) {
        E.slam(x, z, r);
        E.rockSpikes(x, z, r * 0.85, 9, 0x8a7a66);
        E.light(x, 1.2, z, 0xffc060, 26, 8, 0.35);
        coinRain(E, x, z, 8, { r: r * 0.8, up: 5, dur: 1, size: 0.85 });
        E.rattle(0.6, x, z);
      } else {
        E.dust(x, z, 8);
        E.star(x, 0.5, z, 0xfff0c0, 1.6, 0.16);
        E.rattle(0.2, x, z);
      }
      return true;
    }
    case 'gild': {
      // Врага окатило золотом: вспышка по росту, монетный вихрь, мигнул знак
      const r = e.r ?? 0.8;
      E.pillar(x, z, r * 0.9, 2.6, 'coin', 0.5, 0xfff8d0);
      E.emblem('coin', x, 2.3 + r, z, 'coin', 1.0, 0.9, { rise: 0.3 });
      E.swirl(x, z, { r: r + 0.3, h: 1.9, dur: 0.5, rate: 60, colors: [...GOLD, 0xffffff], size: 0.17, spin: 7 });
      return true;
    }
    case 'goldrush':
      E.sigil('trader', x, z, 2.5, 0xe09a10, 1.0, { spin: 1.4, op: 0.9 });
      E.emblem('coin', x, 3, z, 'coin', 1.9, 0.9, { rise: 0.8 });
      E.light(x + s, 1.4, z + c, 0xffc040, 34, 9, 0.5);
      E.star(x + s * 1.2, 1.2, z + c * 1.2, 0xfff4c8, 3.2, 0.24);
      coinRain(E, x + s * 0.8, z + c * 0.8, 20, { rot, fan: 2.2, speed: 5, up: 6, dur: 1.2 });
      for (const a of [-0.35, 0, 0.35]) E.jet(x + s * 0.6, 0.9, z + c * 0.6, rot + a, 4.2, 1.5, 'coin', 0.4, 0.85);
      E.dust(x, z, 12);
      E.rattle(0.35, x, z);
      return true;
    case 'goldcrash': {
      const r = e.r ?? 4.2;
      E.blast(x, 1, z, r * 0.44, 'coin', { n: 8, dur: 0.75, smoke: 'dust', rise: 1 });
      E.pillar(x, z, r * 0.3, 5, 'coin', 0.6, 0xfff8d0);
      E.wall(x, z, r, 1.7, 'coin', 0.5);
      E.ring(x, z, r * 1.1, 'coin', 0.55, 0.09, 0.15, 1);
      E.cracks(x, z, r * 0.9, 0xffb020, 1);
      E.stain(x, z, r * 0.9, 'coin', 1.3, 0.55);
      coinRain(E, x, z, 40, { r, up: 8, speed: 3.6, dur: 1.6 });
      E.light(x, 2, z, 0xffc040, 55, 13, 0.55);
      E.rattle(0.55, x, z);
      return true;
    }
    case 'fair': {
      const r = e.r ?? 5.5;
      E.sigil('trader', x, z, r * 0.62, 0xe0407a, 1.1, { spin: 1.2, op: 0.6 });
      E.ring(x, z, r, 'party', 0.55, 0.09, 0.1, 0.9);
      E.star(x, 3.6, z, 0xfff0d0, 3.4, 0.25);
      E.light(x, 3, z, 0xff8ab0, 30, 12, 0.5);
      confetti(E, x, 2.4, z, 60, 5);
      for (let i = 0; i < 3; i++) E.later(0.12 + i * 0.1, () => firework(E, x + Math.sin(i * 2.1) * 2.4, 4.4, z + Math.cos(i * 2.1) * 2.4, i, 0.75));
      return true;
    }
    case 'firework': {
      // Ракета с шеста ярмарки: дуга, искристый хвост, разрыв цветным рисунком
      const from = new THREE.Vector3(e.fx ?? x, 4.2, e.fz ?? z);
      const i = e.r ?? 0;
      const col = PARTY[i % PARTY.length];
      const g = glowSprite(col, 0.8, 0.95);
      const p = new THREE.Vector3();
      E.add(g, 0.3, (k) => {
        p.lerpVectors(from, V.set(x, 1.1, z), k);
        p.y += Math.sin(k * Math.PI) * 1.9;
        g.position.copy(p);
        for (let j = 0; j < 2; j++) E.fx.glow({ shape: 'spark', x: p.x, y: p.y, z: p.z, vx: R() - 0.5, vy: R() - 0.3, vz: R() - 0.5, life: 0.35, size: 0.17, color: j ? col : 0xfff0c0, gravity: 3 });
      });
      E.later(0.3, () => {
        firework(E, x, 1.15, z, i, 1);
        E.ring(x, z, 2, col, 0.35, 0.08, 0.2, 0.6);
        if (R() < 0.5) confetti(E, x, 1.2, z, 6, 2.5);
      });
      return true;
    }
  }
  return false;
}
