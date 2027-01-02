import * as THREE from 'three';
import type { HeroClass, Rarity } from '@game/shared';
import { G, RARITY_HEX, part, toon } from './toon';
import { braidTex, brocadeTex, clothTex, engraveTex, furTex, grainTex, leatherTex, metalTex } from './textures';
import { lathe, plate, tube, wrap } from './forge';
import { fine } from './details';
import { furRing } from './garments';
import { FACE } from './face';
import { DUMMY, add, gem, LEATHER, RANK, type ArmorLook, type Built, type Rig } from './equipment';
import { buckle, buildCape, emblem, furCollar, highCollar, pauldron, seat, skirt, stillOver, strapLoop, STYLE } from './classArmor';
import { armhole, bodyOf, bump, cached, mix, mul, ringLine, sheet, type AY, type V3 } from './bodywork';

/**
 * Три доспеха со своим кроем: чешуя (ряды настоящих пластин), камзол (фрак с лацканами, жабо и фалдами) и
 * упряжь (голый торс, ремни, шкура на плече). Детали ложатся по настоящей поверхности торса героя (bodywork.ts).
 */

const FRONT = { outline: false as const };
const BOTH = { outline: false as const, side: THREE.DoubleSide };

interface Scale {
  p: V3;
  /** Наружу и вниз (вдоль чешуи). */
  n: V3;
  d: V3;
  w: number;
  h: number;
}

/** Контур чешуи: прямой верх, округлые бока, мягкий острый низ (x — доля ширины, y — доля длины). */
const SCALE_ARC: [number, number][] = [[-0.5, 0], [-0.53, 0.42], [-0.44, 0.7], [-0.25, 0.9], [0, 1], [0.25, 0.9], [0.44, 0.7], [0.53, 0.42], [0.5, 0]];

/**
 * Чешуя: выпуклая пластинка с ребром; верх прижат, низ отстаёт и накрывает следующий ряд. rim — вместо пластин
 * строится их кант: полоска по округлому краю.
 */
function scales(key: string, list: () => Scale[], rim = false): THREE.BufferGeometry {
  return cached(`scales|${key}|${rim}`, () => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const N = new THREE.Vector3();
    const D = new THREE.Vector3();
    const X = new THREE.Vector3();
    const m = SCALE_ARC.length;
    let seed = 0;
    for (const s of list()) {
      N.set(...s.n).normalize();
      D.set(...s.d).normalize();
      X.crossVectors(D, N).normalize();
      const b = pos.length / 3;
      const lift = s.h * 0.17;
      const L = s.w * 0.17;
      const su = (seed * 0.37) % 1;
      const sv = (seed++ * 0.61) % 1;
      const V = (x: number, y: number, o: number) => {
        const k = y * y * lift + o;
        pos.push(s.p[0] + X.x * x * s.w + D.x * y * s.h + N.x * k, s.p[1] + X.y * x * s.w + D.y * y * s.h + N.y * k, s.p[2] + X.z * x * s.w + D.z * y * s.h + N.z * k);
        uv.push(su + x * 0.3, sv + y * 0.3);
      };
      if (rim) {
        // Кант: наружная кромка, гребень и внутренний край
        const pts = SCALE_ARC.slice(1, m - 1);
        for (const [x, y] of pts) V(x * 1.03, y * 1.03, L * 0.1);
        for (const [x, y] of pts) V(x * 0.95, 0.42 + (y - 0.42) * 0.93, L * 0.5);
        for (const [x, y] of pts) V(x * 0.84, 0.42 + (y - 0.42) * 0.8, L * 0.42);
        const n = pts.length;
        for (let r = 0; r < 2; r++) for (let i = 0; i + 1 < n; i++) {
          const q = b + r * n + i;
          idx.push(q, q + 1, q + n, q + 1, q + n + 1, q + n);
        }
        continue;
      }
      // Край, выпуклое поле и ребро посередине
      for (const [x, y] of SCALE_ARC) V(x, y, 0);
      for (const [x, y] of SCALE_ARC) V(x * 0.62, 0.02 + y * 0.72, L * 0.8);
      V(0, 0.36, L * 1.15);
      for (let i = 0; i + 1 < m; i++) {
        const q = b + i;
        idx.push(q, q + 1, q + m, q + 1, q + m + 1, q + m);
        idx.push(b + m + i, b + m + i + 1, b + m * 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // Лицом наружу: сверяем первую пластину с её нормалью
    const f = list()[0];
    if (f && new THREE.Vector3().fromBufferAttribute(g.attributes.normal, rim ? 10 : m * 2).dot(new THREE.Vector3(...f.n)) < 0) {
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      g.setIndex(idx);
      g.computeVertexNormals();
    }
    return g;
  });
}

/** Общие величины доспеха: цвета класса по редкости, материалы, руки. */
function ctx(rig: Rig, r: Rarity, cls: HeroClass, out: Built) {
  const rank = RANK[r];
  const S = STYLE[cls];
  const wolf = cls === 'werewolf';
  return {
    rank, S, st: S.steel[r], tr: S.trim[r], cl: S.cloth[r], lc: S.leather[r], wolf,
    B: bodyOf(rig, cls, wolf ? 0.014 : 0),
    M: { metal: 0.8, rough: rank >= 3 ? 0.24 : 0.3, map: metalTex() },
    GT: { metal: 0.95, rough: 0.26 },
    A: (o: THREE.Object3D) => add(rig.torso, out, o),
    arms: [[rig.armL, rig.foreL, -1], [rig.armR, rig.foreR, 1]] as const,
  };
}

// ============================================================ Чешуя

export function buildScale(rig: Rig, r: Rarity, cls: HeroClass, out: Built, amulet: boolean): ArmorLook {
  const { rank, S, st, tr, cl, B, GT, A, arms, wolf } = ctx(rig, r, cls, out);
  const T = rig.torso;
  // Цвет чешуи — от класса: кость → сталь класса → чешуя виверны в его цвете → золото → тёмный панцирь с жаром внутри
  const c1 = [mix(0xe0d4b8, cl, 0.22), st, mix(cl, st, 0.42), mix(0xf2bc4a, cl, 0.22), mix(0x3a2226, cl, 0.35)][rank];
  const c2 = mul(c1, rank === 2 ? 0.72 : 0.8);
  const under = [0x5a4630, 0x2e2a2c, mul(cl, 0.35), 0x4a2a12, S.glow][rank];
  const rimC = rank >= 2 ? tr : 0;
  const SM = rank === 0 ? { rough: 0.55 } : { metal: rank === 2 ? 0.55 : 0.74, rough: 0.27, map: metalTex() };
  // Живот купца широк: чешуек в ряду больше, иначе между ними видна подкладка
  const n = cls === 'trader' ? (fine() ? 26 : 16) : fine() ? 20 : 12;
  const rows = wolf ? 5 : 9;
  const top = 0.72;
  const step = 0.084;
  if (!wolf) {
    // Подкладка: у реликвии раскалённая — светится в щелях между чешуями
    if (rank >= 4) {
      const m = new THREE.Mesh(rig.torsoMesh.geometry, toon(under, { emissive: under, emissiveIntensity: 0.9 }));
      m.scale.set(1.03, 1, 1.04);
      A(m);
    } else A(part(B.skin('scunder', { top: 0.755, low: 0.03, off: () => 0.006, nu: 48, nv: 12, rep: [6, 3] }), under, { ...FRONT, map: grainTex(), rough: 0.9 }));
  }
  const id = `${cls}|${rows}`;
  const list = (odd: number) => () => {
    const L: Scale[] = [];
    for (let j = odd; j < rows; j += 2) {
      const y = top - j * step;
      for (let i = 0; i < n; i++) {
        const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2;
        const p = B.P(a, y, 0.014);
        const q = B.P(a, y - step, 0.022);
        const R = Math.hypot(p[0], p[2]);
        const R2 = Math.hypot(q[0], q[2]);
        L.push({ p, n: [Math.sin(a), 0.1, Math.cos(a)], d: [Math.sin(a) * (R2 - R), -step, Math.cos(a) * (R2 - R)], w: ((Math.PI * 2) / n) * Math.max(R, R2) * (cls === 'trader' ? 1.38 : 1.02), h: step * (cls === 'trader' ? 1.75 : 1.55) });
      }
    }
    return L;
  };
  for (const odd of [0, 1]) {
    A(part(scales(`torso|${id}|${odd}`, list(odd)), odd ? c2 : c1, { ...FRONT, ...SM }));
    if (rimC && fine()) A(part(scales(`torso|${id}|${odd}`, list(odd), true), rank >= 4 ? 0xff7a3a : rimC, { ...FRONT, ...GT }));
  }
  // Хребет: гребень из шипов вдоль спины у виверны и старше
  const caped = rank >= 3 && cls !== 'dwarf' && !wolf;
  if (rank >= 2 && !caped)
    for (let i = 0; i < 6; i++) {
      const y = 0.72 - i * 0.105;
      const h = 0.17 - Math.abs(i - 1) * 0.02;
      A(part(plate('scalespine2', [[-0.02, 0.05], [0.05, 0.045], [0.16, 0.07], [0.1, 0.0], [0.05, -0.045], [-0.02, -0.05]], 0.03, 0.013), rank >= 4 ? 0xff7a3a : tr, { pos: B.P(Math.PI, y, 0.028), rot: [0, Math.PI / 2, 0], scale: [h / 0.15, h / 0.15, 1], ...FRONT, ...GT }));
    }
  // Ворот: стальной стоячий ворот с ламами, пояс с пряжкой-чешуёй, низ — ткань класса
  if (!wolf) {
    A(part(lathe('sgorget', [[0.225, 0.69], [0.21, 0.74], [0.178, 0.775], [0.168, 0.815], [0.182, 0.828], [0.19, 0.818]], 26), rank === 0 ? LEATHER : mul(c1, 0.9), { scale: [1.12, 1, 1.02], ...BOTH, ...(rank === 0 ? { map: grainTex() } : SM) }));
    A(part(G.torus(0.186, 0.0095, Math.PI * 2, 6, 30), rank === 0 ? mul(LEATHER, 0.7) : tr, { pos: [0, 0.826, 0], rot: [Math.PI / 2, 0, 0], scale: [1.12, 1.02, 1], ...FRONT, ...(rank === 0 ? {} : GT) }));
  }
  A(part(B.skin('scbelt', { top: 0.152, low: 0.068, off: (_a, _y, v) => (v < 0.01 || v > 0.99 ? 0.012 : (wolf ? 0.012 : 0.044) + 0.008 * Math.sin(v * Math.PI)), nv: 7, rep: [6, 0.34] }), LEATHER, { ...FRONT, map: leatherTex(), rough: 0.6 }));
  const bg = new THREE.Group();
  bg.add(part(lathe('scbuckle2', [[0, 0.03], [0.026, 0.026], [0.04, 0.012], [0.058, 0.013], [0.066, 0]], 22), tr, { rot: [Math.PI / 2, 0, 0], ...FRONT, ...GT }));
  if (rank >= 1) bg.add(part(plate('scbucklescale', [[-0.022, 0.024], [0.022, 0.024], [0.022, -0.006], [0, -0.034], [-0.022, -0.006]], 0.012, 0.005), c1, { pos: [0, 0, 0.026], ...FRONT, ...SM }));
  A(seat(bg, B, 0, 0.11, wolf ? 0.022 : 0.05));
  if (cls !== 'mage') skirt(wolf ? 'loin' : S.skirt === 'kilt' ? 'tabard' : S.skirt, B, rig, out, st, tr, cl, SM, GT, rank, false, caped);
  if (!(cls === 'mage' && amulet)) emblem(S.emblem, B, T, out, amulet ? 0.29 : 0.47, amulet ? 0.7 : 0.95, tr, cl, S.glow, GT, rank, 0.06);
  // Плечи: чешуйчатый купол в четыре ряда, у старших — костяные рога
  for (const [arm, fore, s] of arms) {
    const cap = (odd: number) => () => {
      const L: Scale[] = [];
      for (let j = odd; j < 4; j += 2) {
        const th = 0.3 + j * 0.42;
        const m = fine() ? 6 + j * 2 : 5 + j;
        for (let i = 0; i < m; i++) {
          const a = ((i + (j % 2) * 0.5) / m) * Math.PI * 2;
          const R = 0.158;
          const nn: V3 = [Math.sin(th) * Math.sin(a), Math.cos(th), Math.sin(th) * Math.cos(a)];
          L.push({ p: [s * 0.012 + nn[0] * R * 1.04, 0.0 + nn[1] * R * 0.92, nn[2] * R], n: nn, d: [Math.cos(th) * Math.sin(a), -Math.sin(th), Math.cos(th) * Math.cos(a)], w: ((Math.PI * 2) / m) * R * Math.max(0.6, Math.sin(th)) * 1.08, h: 0.108 });
        }
      }
      return L;
    };
    for (const odd of [0, 1]) {
      add(arm, out, part(scales(`shoulder|${s}|${odd}`, cap(odd)), odd ? c2 : c1, { ...FRONT, ...SM }));
      if (rimC && fine()) add(arm, out, part(scales(`shoulder|${s}|${odd}`, cap(odd), true), rank >= 4 ? 0xff7a3a : rimC, { ...FRONT, ...GT }));
    }
    if (!wolf) add(arm, out, part(G.sphere(0.145, 12, 9), rank >= 4 ? 0x3a1a16 : under, { pos: [s * 0.015, 0, 0], ...FRONT, rough: 0.9 }));
    if (rank >= 2) for (const [z, l] of [[-0.065, 0.19], [0.05, 0.15]] as const) add(arm, out, part(tube(`schorn2${l}`, [[0, 0, 0], [0.045, l * 0.4, 0], [0.055, l, 0]], 0.028, 0.004, 7, 10), rank >= 4 ? 0xff7a3a : rank === 3 ? 0xfff0d0 : 0xe4dcc8, { pos: [s * 0.075, 0.1, z], rot: [0, s > 0 ? 0 : Math.PI, 0], ...FRONT, rough: 0.35 }));
    // Наруч: чешуя внахлёст по внешней стороне и канты
    const L = rig.foreLen;
    const k = Math.round((rig.limb ?? 1) * 50) / 50;
    add(fore, out, part(lathe(`scvamb${k}`, [[0.058 * k, -0.86], [0.064 * k, -0.82], [0.076 * k, -0.34], [0.08 * k, -0.22], [0.077 * k, -0.2]], 18), rank === 0 ? LEATHER : mul(c1, 0.62), { scale: [1, L, 1], ...FRONT, ...(rank === 0 ? { map: grainTex() } : SM) }));
    const vm = () => Array.from({ length: 11 }, (_, i): Scale => {
      const row = Math.floor(i / 3);
      const a = (s * Math.PI) / 2 + ((i % 3) - 1 + (row % 2) * 0.5) * 0.75;
      const R = (0.077 - row * 0.004) * k;
      return { p: [Math.sin(a) * R, -L * (0.2 + row * 0.15), Math.cos(a) * R], n: [Math.sin(a), 0, Math.cos(a)], d: [0, -1, 0], w: 0.062 * k, h: L * 0.25 };
    });
    add(fore, out, part(scales(`vamb|${s}|${k}|${L}`, vm), c1, { ...FRONT, ...SM }));
    if (rimC && fine()) add(fore, out, part(scales(`vamb|${s}|${k}|${L}`, vm, true), rank >= 4 ? 0xff7a3a : rimC, { ...FRONT, ...GT }));
    for (const [y, rr] of [[0.2, 0.082], [0.86, 0.065]] as const) add(fore, out, part(G.torus(rr * k, 0.008, Math.PI * 2, 5, 18), rank === 0 ? mul(LEATHER, 0.7) : tr, { pos: [0, -L * y, 0], rot: [Math.PI / 2, 0, 0], ...FRONT, ...(rank === 0 ? {} : GT) }));
  }
  if (cls === 'alchemist' && !caped) stillOver(B, r, 0.06, A);
  if (caped) buildCape(B, T, out, rank >= 4 ? 0x5a1208 : cl, tr, { off: 0.075, name: 'scape', ...(cls === 'mage' ? { y1: -0.34, flare: 0.3 } : {}) });
  return { torso: rank >= 4 ? 0x3a1a16 : under, sleeve: cls === 'mage' ? cl : rank >= 4 ? 0x3a1a16 : mul(under, 1.4), metal: false, sleeveMap: clothTex(), keep: wolf };
}

// ============================================================ Камзол

export function buildCoat(rig: Rig, r: Rarity, cls: HeroClass, out: Built, amulet: boolean): ArmorLook {
  const { rank, S, tr, B, GT, A, arms, wolf } = ctx(rig, r, cls, out);
  const cloth = clothTex();
  const rich = rank >= 2 ? brocadeTex() : cloth;
  // Цвет камзола — ткань класса, жилет и отвороты — свои у каждой редкости
  const col = S.cloth[r];
  const pale = new THREE.Color(col).getHSL({ h: 0, s: 0, l: 0 }).l > 0.7;
  const vest = [0xb8a07a, 0xe8dcc0, 0xc8b8e8, pale ? 0xb08ad0 : 0xf6eede, 0x8a1420][rank];
  const facing = rank === 0 ? mul(col, 0.62) : rank === 3 ? (pale ? 0xb08ad0 : 0xf0e2c0) : rank === 4 ? 0xb01a24 : mul(col, 0.5);
  const TM = rank >= 1 ? GT : { rough: 0.6 };
  const trim = rank === 0 ? 0x8a6a3a : tr;
  const braid = { map: braidTex(), metal: rank >= 1 ? 0.5 : 0, rough: 0.5 };
  const gap = (v: number) => (wolf ? 0.66 - 0.1 * v : 0.5 - 0.36 * Math.min(1, v * 1.35));
  const Y = (v: number) => 0.745 - v * 0.665;
  if (!wolf) {
    // Жилет с полочками, пуговицы, карманчик с цепочкой часов
    A(part(B.skin('vest', { a0: -0.75, a1: 0.75, top: 0.74, low: 0.05, off: (a) => 0.016 + 0.004 * bump(a, 0.03), nu: 18, nv: 12, rep: [1.4, 2] }), vest, { ...FRONT, map: rank >= 1 ? brocadeTex() : cloth, rough: 0.7 }));
    // Два мыска жилета из-под пояса: между фалдами не видно пустоты
    if (cls !== 'mage') {
      const g = new THREE.Group();
      const vo = { a0: -0.66, a1: 0.66, y0: 0.1, y1: (a: number) => -0.075 - 0.075 * Math.pow(Math.max(0, Math.cos((Math.abs(a) - 0.27) * 3.2)), 1.2) + 0.05 * bump(a, 0.05), flare: 0.035, folds: 0, amp: 0, nu: 40 };
      g.add(part(B.tail('vestt', { ...vo, off: 0.024, rep: [1.4, 0.8] }), vest, { ...BOTH, map: rank >= 1 ? brocadeTex() : cloth, rough: 0.7 }));
      g.add(part(B.tail('vesttr', { ...vo, off: 0.027, v0: 0.93, v1: 1.004, rep: [12, 1] }), trim, { ...BOTH, ...TM }));
      g.userData.hang = 'front';
      A(g);
    }
    A(part(B.studs('vestb', Array.from({ length: 5 }, (_, i): AY => [0.02, 0.47 - i * 0.068]), 0.0115, 0.022), trim, { ...FRONT, ...TM }));
  }
  // Полы камзола по торсу: спереди распахнут клином, к поясу сходятся; на спине — встречная складка
  A(part(B.skin('coatbody', { a0: (v) => gap(v), a1: (v) => Math.PI * 2 - gap(v), top: 0.752, low: Y(1), off: (a, y, v) => 0.028 + 0.004 * Math.sin(v * 3) - 0.01 * bump(a - Math.PI, 0.035) * (y < 0.58 ? 1 : 0), nu: 72, nv: 14, rep: [5, 2.6] }), col, { ...BOTH, map: rich, rough: 0.8 }));
  // Швы: рельефы спины, бока, пройма
  for (const s of [-1, 1]) {
    for (const [nm, pts] of [['b', [[s * 2.2, 0.62], [s * 2.55, 0.42], [s * 2.72, 0.14]]], ['s', [[s * 1.5, 0.42], [s * 1.5, 0.28], [s * 1.5, 0.14]]]] as [string, AY[]][]) A(part(B.pipe(`cseam${nm}${s}`, pts, rank >= 2 ? 0.0055 : 0.0045, 0.031, 20), rank >= 2 ? trim : mul(col, 0.62), { ...FRONT, ...(rank >= 2 ? TM : {}) }));
    A(part(B.pipe(`carm${s}`, armhole(s), 0.008, 0.032, 26), mul(col, 0.7), FRONT));
  }
  // Лацканы с острым углом: кромка борта, отворот, кант
  const lw = (v: number) => (v < 0.28 ? 0.45 + v * 2.1 : Math.max(0, 1.04 - (v - 0.28) * 1.45)) * 0.44;
  for (const s of [-1, 1]) {
    A(part(B.skin(`lapel${s}`, { a0: (v) => (s > 0 ? gap(v * 0.9) : -gap(v * 0.9) - lw(v)), a1: (v) => (s > 0 ? gap(v * 0.9) + lw(v) : -gap(v * 0.9)), top: 0.742, low: 0.145, off: (_a, _y, v) => 0.041 + 0.004 * Math.sin(v * 3), nu: 8, nv: 18, rep: [0.6, 2] }), facing, { ...BOTH, map: cloth, rough: 0.5 }));
    const outer = Array.from({ length: 13 }, (_, i): AY => { const v = i / 12; return [s * (gap(v * 0.9) + lw(v)), 0.742 + (0.145 - 0.742) * v]; });
    const innerE = Array.from({ length: 13 }, (_, i): AY => { const v = i / 12; return [s * gap(v), Y(v)]; });
    A(part(B.pipe(`lapo${s}`, outer, 0.0065, 0.045, 30), trim, { ...FRONT, ...TM }));
    A(part(B.pipe(`lapi${s}`, innerE, 0.0065, 0.041, 30), trim, { ...FRONT, ...TM }));
    // Два ряда пуговиц с петлями
    const pb = Array.from({ length: 4 }, (_, i): AY => [s * (0.66 - i * 0.045), 0.43 - i * 0.085]);
    A(part(B.studs(`cbtn${s}`, pb, 0.0165, 0.036), trim, { ...FRONT, ...TM }));
    if (rank >= 1) for (const [i, [a, y]] of pb.entries()) A(part(B.strap(`loop${s}${i}`, [[a, y], [a + s * 0.17, y + 0.006]], 0.014, 0.034, 6), trim, { ...FRONT, ...TM }));
    // Клапан кармана
    A(part(B.strap(`pfl${s}`, [[s * 0.75, 0.19], [s * 1.2, 0.205]], 0.045, 0.036, 8, [0.4, 1]), facing, { ...FRONT, map: cloth }));
  }
  // Высокий стоячий ворот с кантом
  const cg = 0.62;
  A(highCollar(part(lathe('coatcollar', [[0.2, 0.7], [0.202, 0.78], [0.224, 0.85], [0.23, 0.856]], 26, cg, Math.PI * 2 - cg * 2), col, { ...BOTH, scale: [1.08, 1, 1], map: rich })));
  A(highCollar(part(lathe('coatcollarin', [[0.19, 0.72], [0.196, 0.78], [0.218, 0.848]], 26, cg, Math.PI * 2 - cg * 2), facing, { ...BOTH, scale: [1.08, 1, 1], map: cloth })));
  A(highCollar(part(lathe('coatcollarr', [[0.221, 0.848], [0.231, 0.856], [0.227, 0.866], [0.217, 0.858]], 26, cg, Math.PI * 2 - cg * 2), trim, { ...BOTH, scale: [1.08, 1, 1], ...TM })));
  // Жабо: три волны кружева и булавка с камнем
  if (!wolf && cls !== 'dwarf' && cls !== 'mage') {
    for (let i = 0; i < 3; i++)
      A(part(sheet(`jabot|${cls}|${i}`, fine() ? 28 : 12, 3, (u, v) => {
        const w = (0.05 + i * 0.012) * (0.7 + v * 0.6);
        const y = 0.725 - i * 0.055 - v * 0.085;
        const z = B.S(0, y) + 0.034 + v * 0.018 + Math.sin(u * Math.PI * 7) * 0.011 * (0.3 + v);
        return [(u - 0.5) * 2 * w, y - Math.abs(u - 0.5) * 0.02, z];
      }), 0xf4efe4, { ...BOTH, map: cloth, rough: 0.9 }));
    if (rank >= 1 && !amulet) A(gem(RARITY_HEX[r], 0.024, [0, 0.69, B.S(0, 0.69) + 0.062], out));
  }
  // Фалды: спереди короткие, сзади до колен, со шлицей и складками; подкладка и кайма. Низ камзола качается от шага
  const mage = cls === 'mage';
  const y1 = (a: number) => {
    const x = Math.abs(a);
    return (mage ? -0.12 : -0.15 - 0.36 * Math.pow(Math.max(0, (1 - Math.cos(x)) / 2), 1.4));
  };
  for (const s of [-1, 1]) {
    const lo = 0.36;
    const hi = Math.PI - 0.03;
    const o = { a0: s > 0 ? lo : -hi, a1: s > 0 ? hi : -lo, y0: 0.1, y1, flare: mage ? 0.2 : 0.13, folds: 9, amp: 0.016, nu: 30 };
    const g = new THREE.Group();
    g.add(part(B.tail(`tail${s}`, { ...o, off: 0.034, rep: [3, 2] }), col, { ...BOTH, map: rich, rough: 0.8 }));
    g.add(part(B.tail(`tailin${s}`, { ...o, off: 0.028, v1: 0.985 }), facing, { ...BOTH, map: cloth, rough: 0.7 }));
    g.add(part(B.tail(`tailh${s}`, { ...o, off: 0.038, v0: mage ? 0.8 : 0.9, v1: 1.004, rep: [16, 1] }), trim, { ...BOTH, ...braid }));
    // Борта фалд
    for (const [k, a, b] of [['f', lo - 0.01, lo + 0.07], ['b', hi - 0.06, hi + 0.01]] as const)
      g.add(part(B.tail(`taile${k}${s}`, { ...o, a0: s > 0 ? a : -b, a1: s > 0 ? b : -a, off: 0.038, nu: 2 }), trim, { ...BOTH, ...TM }));
    // Вышивка завитками по полам
    if (rank >= 3 && !mage) for (let i = 0; i < 3; i++) {
      const a = s * (0.72 + i * 0.22);
      const c = new THREE.Group();
      for (const k of [-1, 1]) c.add(part(tube('coatcurl2', [[0, -0.03, 0], [0.03, 0.01, 0], [0.032, 0.04, 0], [0.008, 0.045, 0], [0.006, 0.025, 0], [0.018, 0.022, 0]], 0.0055, 0.004, 5, 18), trim, { scale: [k, k, 1], ...FRONT, ...TM }));
      c.position.set(...B.P(a, 0.1, 0.045 + 0.13 * 0.5));
      c.position.y = -0.04;
      c.rotation.set(-0.35, a, 0, 'YXZ');
      g.add(c);
    }
    g.userData.hang = 'skirt';
    A(g);
  }
  // Две пуговицы на поясе сзади и хлястик
  A(part(B.strap('martin', [[Math.PI - 0.6, 0.13], [Math.PI, 0.125], [Math.PI + 0.6, 0.13]], 0.05, 0.04, 12, [0.5, 1]), facing, { ...FRONT, map: cloth }));
  A(part(B.studs('martinb', [[Math.PI - 0.5, 0.13], [Math.PI + 0.5, 0.13]], 0.019, 0.042), trim, { ...FRONT, ...TM }));
  // Кушак спереди и пряжка
  A(part(B.skin('csash', { a0: -Math.PI + 0.62, a1: Math.PI - 0.62, top: 0.148, low: 0.062, off: (_a, _y, v) => 0.044 + 0.008 * Math.sin(v * Math.PI), nu: 40, nv: 3, rep: [5, 0.34] }), rank >= 1 ? facing : LEATHER, { ...BOTH, map: rank >= 1 ? cloth : leatherTex(), rough: 0.6 }));
  A(seat(buckle(0.1, 0.094, trim, TM), B, 0, 0.105, 0.06));
  // Эполеты с бахромой, аксельбант
  for (const [arm, fore, s] of arms) {
    if (rank >= 1) {
      const e = new THREE.Group();
      e.add(part(lathe('epboard2', [[0, 0.045], [0.06, 0.042], [0.105, 0.026], [0.126, 0.004], [0.122, -0.006]], 24), rank >= 4 ? 0x2a0a0e : facing, { ...FRONT, scale: [1.12, 1, 0.98], map: cloth }));
      e.add(part(G.torus(0.125, 0.0145, Math.PI * 2, 7, 28), trim, { rot: [Math.PI / 2, 0, 0], scale: [1.12, 0.98, 1], ...FRONT, ...TM }));
      e.add(part(G.torus(0.082, 0.006, Math.PI * 2, 5, 24), trim, { pos: [0, 0.037, 0], rot: [Math.PI / 2, 0, 0], scale: [1.12, 0.98, 1], ...FRONT, ...TM }));
      e.add(part(sheet(`epfringe2|${fine()}`, fine() ? 84 : 26, 3, (u, v) => {
        const a = u * Math.PI * 2;
        const R = 0.127 + v * 0.02 - v * v * 0.008 + (fine() ? Math.cos(a * 42) * 0.006 : 0);
        return [Math.sin(a) * R * 1.12, -v * 0.085, Math.cos(a) * R * 0.98];
      }), trim, { ...BOTH, ...TM }));
      if (rank >= 2) e.add(part(plate('epcrest', [[0, 0.045], [0.014, 0.014], [0.045, 0], [0.014, -0.014], [0, -0.045], [-0.014, -0.014], [-0.045, 0], [-0.014, 0.014]], 0.012, 0.004), trim, { pos: [0, 0.05, 0], rot: [-Math.PI / 2, 0, 0], ...FRONT, ...TM }));
      e.position.set(s * 0.018, 0.078, 0);
      e.rotation.z = -s * 0.24;
      add(arm, out, e);
    } else if (!wolf) {
      // Дорожный: простёганные заплаты на плечах
      add(arm, out, part(G.halfSphere(0.125), facing, { pos: [s * 0.01, 0.0, 0], scale: [1.08, 0.95, 1.05], ...FRONT, map: grainTex() }));
    }
    if (wolf) continue;
    // Широкие отвороты рукавов, кружево из-под них, пуговицы
    const L = rig.foreLen;
    const k = Math.round((rig.limb ?? 1) * 50) / 50;
    const c = new THREE.Group();
    c.position.set(0, -L * 0.62, 0);
    c.scale.set(k, 1, k);
    c.add(part(lathe('coatcuff2', [[0.074, -0.105], [0.096, -0.09], [0.106, 0.0], [0.1, 0.014], [0.07, 0.004]], 20), facing, { ...BOTH, map: rich }));
    for (const [y, rr] of [[0.008, 0.105], [-0.095, 0.094]] as const) c.add(part(G.torus(rr, 0.0065, Math.PI * 2, 5, 22), trim, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], ...FRONT, ...TM }));
    c.add(part(sheet('cufflace', 40, 2, (u, v) => {
      const a = u * Math.PI * 2;
      const R = 0.066 + v * 0.024 + Math.cos(a * 10) * 0.008 * v;
      return [Math.sin(a) * R, -v * 0.045, Math.cos(a) * R];
    }), 0xf4efe4, { ...BOTH, pos: [0, -0.092, 0], map: cloth }));
    for (let i = 0; i < 3; i++) c.add(part(G.sphere(0.011, 7, 5), trim, { pos: [s * (0.102 - i * 0.003), -0.02 - i * 0.026, 0.022], ...FRONT, ...TM }));
    add(fore, out, c);
  }
  if (rank >= 2 && !wolf) {
    // Аксельбант: два витых шнура от плеча к лацкану и наконечник
    for (const [i, dy] of [[0, 0], [1, 0.05]] as const)
      A(part(B.pipe(`aiguill${i}`, [[1.12, 0.69], [1.02, 0.52 - dy], [0.72, 0.42 - dy], [0.46, 0.5]], 0.0095, 0.062, 26), i ? mul(trim, 0.85) : trim, { ...FRONT, ...TM }));
    const tag = part(G.cone(0.014, 0.075, 8), trim, { ...FRONT, ...TM });
    tag.position.set(...B.P(0.46, 0.455, 0.062));
    tag.rotation.x = Math.PI;
    A(tag);
  }
  if (rank >= 3 && !wolf && cls !== 'dwarf') {
    // Накидка на одно плечо с цепочкой через грудь
    const o = { a0: Math.PI + 0.02, a1: Math.PI + 1.3, y0: 0.74, y1: mage ? -0.3 : -0.36, flare: mage ? 0.33 : 0.17, folds: 9, amp: 0.022, nu: 26, nv: 14 };
    const m = part(B.tail('halfcape', { ...o, off: 0.055, rep: [2, 3] }), rank >= 4 ? 0x3a060c : facing, { ...BOTH, map: rich, rough: 0.8 });
    const h = part(B.tail('halfcapeh', { ...o, off: 0.06, v0: 0.94, v1: 1.004, nv: 2, rep: [9, 1] }), trim, { ...BOTH, ...braid });
    m.userData.cape = h.userData.cape = true;
    A(m);
    A(h);
    A(part(B.pipe('hcchain', [[-1.0, 0.68], [-0.4, 0.6], [0.3, 0.63], [0.9, 0.69]], 0.0095, 0.06, 26), trim, { ...FRONT, ...TM }));
  }
  if (rank >= 4) for (const s of [-1, 1]) A(new THREE.Mesh(B.strap(`coatglow${s}`, [[s * 1.25, 0.6], [s * 1.18, 0.4], [s * 1.05, 0.16]], 0.013, 0.036, 16), toon(S.glow, { emissive: 0xff3a2a, emissiveIntensity: 1.1 })));
  return { torso: vest, sleeve: col, metal: false, sleeveMap: cloth, keep: wolf };
}

// ============================================================ Упряжь берсерка

export function buildHarness(rig: Rig, r: Rarity, cls: HeroClass, out: Built, amulet: boolean): ArmorLook {
  const { rank, S, st, tr, cl, lc, B, M, GT, A, arms, wolf } = ctx(rig, r, cls, out);
  const T = rig.torso;
  const lt = leatherTex();
  const gr = grainTex();
  // Воин, охотник и гном — с голым торсом; маг, лучник и призыватель — в безрукавке
  const bare = cls === 'warrior' || cls === 'hunter' || cls === 'dwarf';
  const skin = rig.dummy ? DUMMY : cls === 'werewolf' ? 0x9a9ea2 : FACE[cls].skin;
  const shirt = mul(S.cloth[r], 0.8);
  // Голый торс одной лепкой: ключицы, грудные мышцы, рёбра, косые, пресс, широчайшие и хребет (у гнома — круглый живот)
  const D = cls === 'dwarf';
  const muscle = (a: number, y: number) => {
    const x = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    let o = 0;
    if (!D) {
      // Грудь: плоский низ с тенью, ложбинка посередине
      const pec = bump(x - 0.46, 0.34) * (y > 0.47 ? bump(y - 0.55, 0.09) : bump(y - 0.55, 0.055));
      o += 0.026 * pec;
      o -= 0.006 * bump(x, 0.05) * bump(y - 0.5, 0.14);
      // Пресс: три пары кубиков между прямыми бороздами
      const ab = bump(y - 0.3, 0.12);
      o += 0.012 * ab * bump(x - 0.16, 0.085) * Math.pow(Math.abs(Math.cos(((y - 0.42) / 0.082) * Math.PI)), 0.5);
      o -= 0.006 * ab * bump(x, 0.035);
      // Зубчатые и косые
      o += 0.007 * bump(x - 0.95, 0.22) * bump(y - 0.36, 0.09) * Math.pow(Math.abs(Math.sin((y + x * 0.12) * 52)), 0.8);
      o += 0.008 * bump(x - 0.72, 0.2) * bump(y - 0.17, 0.05);
    } else {
      o += 0.016 * bump(x - 0.42, 0.34) * bump(y - 0.55, 0.075);
      o += 0.014 * bump(x, 0.8) * bump(y - 0.26, 0.12);
      o -= 0.016 * bump(x, 0.05) * bump(y - 0.24, 0.018);
    }
    // Ключицы, спина: хребет, лопатки, широчайшие
    o += 0.007 * bump(y - (0.675 + x * 0.02), 0.014) * bump(x - 0.5, 0.35);
    const bx = Math.PI - x;
    o -= 0.012 * bump(bx, 0.07) * bump(y - 0.38, 0.24);
    o += 0.016 * bump(bx - 0.5, 0.28) * bump(y - 0.56, 0.1);
    o += 0.012 * bump(bx - 0.85, 0.3) * bump(y - 0.42, 0.13);
    o += 0.008 * bump(bx - 0.2, 0.12) * bump(y - 0.22, 0.09);
    return o;
  };
  // Ремни, раскраска и бляхи ложатся по мышцам
  const MB = bare ? bodyOf(rig, cls, 0, { name: `muscle${D}`, f: (a, y) => 0.013 + muscle(a, y) }) : B;
  const lift = bare ? 0.02 : 0;
  if (bare) {
    A(part(B.skin('muscle', { top: 0.79, low: 0.02, off: (a, y) => 0.013 + muscle(a, y), nu: 112, nv: 44 }), skin, { ...FRONT, ...(rig.dummy ? { map: clothTex(), rough: 0.9 } : { rough: 0.55 }) }));
    if (!D && !rig.dummy) for (const s of [-1, 1]) A(part(G.sphere(0.0105, 8, 6), mul(skin, 0.72), { pos: B.P(s * 0.56, 0.525, 0.028), scale: [1, 1, 0.5], ...FRONT }));
    if (D && fine() && !rig.dummy) A(seat(part(furRing('dwchest2', 0.012, 18, 0.12, 0.032, { arc0: 0, arcLen: Math.PI * 2, flare: 0.9 }), 0xb85e20, { ...FRONT, side: THREE.DoubleSide, map: furTex(), rot: [Math.PI / 2, 0, 0] }), B, 0, 0.52, 0.016));
  } else if (!wolf) {
    // Безрукавка со шнуровкой
    A(part(B.skin('hvest', { top: 0.755, low: 0.04, off: (a, y) => 0.014 + 0.004 * bump(y - 0.24, 0.05) * Math.abs(Math.sin(a * 7)), nu: 64, nv: 14, rep: [4, 2.4] }), shirt, { ...FRONT, map: clothTex(), rough: 0.85 }));
    for (const s of [-1, 1]) A(part(B.pipe(`hvarm${s}`, armhole(s), 0.01, 0.018, 26), mul(shirt, 0.7), FRONT));
    A(part(lathe('hvcol', [[0.2, 0.7], [0.18, 0.76], [0.17, 0.775], [0.166, 0.76]], 24), mul(shirt, 0.75), { scale: [1.12, 1, 1.02], ...BOTH, map: clothTex() }));
  }
  // Боевая раскраска: косые полосы на груди; у реликвии горит
  const paint = [0x7a2a20, mix(cl, 0x4a8ac0, 0.35), mix(cl, S.glow, 0.45), 0xf4ecd8, 0xff4a1a][rank];
  if (bare && !rig.dummy)
    for (let i = 0; i < 3; i++) {
      const g = MB.strap(`paint${i}`, [[-1.0 + i * 0.12, 0.64 - i * 0.05], [-0.72 + i * 0.12, 0.55 - i * 0.05], [-0.42 + i * 0.1, 0.44 - i * 0.045]], 0.026 - i * 0.003, 0.003, 14);
      A(rank >= 4 ? new THREE.Mesh(g, toon(paint, { emissive: paint, emissiveIntensity: 0.9 })) : part(g, paint, { ...FRONT, rough: 0.9 }));
    }
  // Ремни крест-накрест вокруг всего тела
  const zz = amulet ? 0.34 : 0.45;
  const cross = (s: number): AY[] => [[s * 1.0, 0.725], [s * 0.55, 0.6], [0, zz], [-s * 0.6, 0.28], [-s * 1.3, 0.17], [-s * 2.1, 0.25], [-s * Math.PI, zz], [-s * 4.0, 0.61], [-s * 5.18, 0.725]];
  // У плеча ремень уходит вверх через трапецию
  const over = (o: number) => (v: number) => o - lift + 0.022 * Math.max(0, 1 - v / 0.09, 1 - (1 - v) / 0.09);
  strapLoop(MB, T, out, `hx1|${zz}`, cross(1), 0.066, over(0.036), lc, rank >= 1 ? tr : 0x8a8f98, GT, 18);
  strapLoop(MB, T, out, `hx2|${zz}`, cross(-1), 0.066, over(0.042), lc, rank >= 1 ? tr : 0x8a8f98, GT, 18);
  if (rank >= 1) for (const s of [-1, 1]) A(seat(buckle(0.055, 0.082, tr, GT), MB, s * 0.72, zz + (0.725 - zz) * 0.62, 0.052 - lift, -s * 0.85));
  // Кольцо в центре со знаком класса
  A(seat(part(G.torus(0.074, 0.016, Math.PI * 2, 8, 26), rank >= 1 ? st : 0x7a7e84, { ...FRONT, ...M }), MB, 0, zz, 0.066 - lift));
  A(seat(part(lathe('hringin', [[0, 0.008], [0.06, 0.006], [0.07, 0]], 22), mul(lc, 0.7), { ...FRONT, rot: [Math.PI / 2, 0, 0], map: gr }), MB, 0, zz, 0.058 - lift));
  emblem(S.emblem, MB, T, out, zz, 0.72, rank >= 1 ? tr : 0x9aa0a8, cl, S.glow, GT, rank, 0.078 - lift);
  A(seat(part(G.torus(0.058, 0.013, Math.PI * 2, 8, 22), rank >= 1 ? st : 0x7a7e84, { ...FRONT, ...M }), MB, Math.PI, zz, 0.052 - lift));
  // Чемпионский пояс: широкая кожа, круглая бляха, малые бляхи по бокам, цепь
  const by = cls === 'mage' ? 0.17 : 0.085;
  A(part(B.skin('hbelt', { top: by + 0.085, low: by - 0.085, off: (_a, _y, v) => (v < 0.01 || v > 0.99 ? 0.008 : 0.034 + 0.012 * Math.sin(v * Math.PI)), nv: 8, rep: [6, 0.7] }), lc, { ...FRONT, map: lt, rough: 0.6 }));
  for (const [i, y] of [by + 0.08, by - 0.08].entries()) A(part(B.pipe(`hbelte${i}`, ringLine(() => y), 0.009, 0.038, 56), rank >= 1 ? tr : mul(lc, 0.6), { ...FRONT, ...(rank >= 1 ? GT : {}) }));
  const pl = new THREE.Group();
  pl.add(part(lathe('hplate', [[0, 0.034], [0.05, 0.03], [0.062, 0.018], [0.085, 0.02], [0.1, 0.008], [0.102, 0]], 28), rank >= 1 ? tr : 0x8a8f98, { rot: [Math.PI / 2, 0, 0], ...FRONT, ...GT, map: engraveTex() }));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; pl.add(part(G.sphere(0.0085, 6, 5), rank >= 1 ? st : 0x6a6e74, { pos: [Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0.022], ...FRONT, ...M })); }
  if (rank >= 1) pl.add(gem(RARITY_HEX[r], 0.03, [0, 0, 0.04], out));
  A(seat(pl, B, 0, by, 0.046));
  for (const a of [-1.5, -0.8, 0.8, 1.5]) A(seat(part(lathe('hplate2', [[0, 0.02], [0.026, 0.017], [0.034, 0.008], [0.048, 0.009], [0.052, 0]], 18), rank >= 1 ? st : 0x8a8f98, { rot: [Math.PI / 2, 0, 0], ...FRONT, ...M }), B, a, by, 0.044));
  // Цепь под поясом
  if (rank >= 1 && fine()) {
    const cv = new THREE.CatmullRomCurve3([-1.5, -1.1, -0.8].map((a, i) => new THREE.Vector3(...B.P(a, by - (i === 1 ? 0.15 : 0.075), 0.06))));
    const g = new THREE.Group();
    for (let i = 0; i <= 11; i++) {
      const l = part(G.torus(0.0135, 0.0042, Math.PI * 2, 5, 10), tr, { ...FRONT, ...GT });
      l.position.copy(cv.getPointAt(i / 11));
      l.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), cv.getTangentAt(i / 11));
      l.rotateX(i % 2 ? Math.PI / 2 : 0);
      l.scale.set(1.35, 1, 1);
      g.add(l);
    }
    A(g);
  }
  if (cls !== 'mage') skirt('loin', B, rig, out, lc, tr, rank >= 1 ? cl : mul(lc, 0.85), { map: gr }, GT, rank, false, rank >= 3 && cls !== 'dwarf');
  // Плечи: на левом — тяжёлая бляха со шкурой, на правом — голое плечо с браслетом
  for (const [arm, fore, s] of arms) {
    const k = Math.round((rig.limb ?? 1) * 50) / 50;
    if (s < 0) pauldron('fur', rig, arm, s, out, rank >= 1 ? st : lc, rank >= 1 ? tr : 0x8a8f98, cl, rank >= 1 ? M : { map: gr }, GT, rank, S.glow);
    else {
      add(arm, out, part(lathe(`armring${k}`, [[0.088 * k, -0.03], [0.1 * k, -0.024], [0.103 * k, 0], [0.1 * k, 0.024], [0.088 * k, 0.03]], 20), rank >= 1 ? tr : LEATHER, { pos: [0, -0.15, 0], ...FRONT, ...(rank >= 1 ? { ...GT, map: engraveTex() } : { map: lt }) }));
      if (rank >= 2) add(arm, out, gem(RARITY_HEX[r], 0.018, [s * 0.103 * k, -0.15, 0], out));
    }
    const L = rig.foreLen;
    // Обмотка предплечья и наруч с шипами
    const wc = rank >= 3 ? 0xf0e6d4 : 0xc8b490;
    add(fore, out, part(G.cyl(0.069 * k, 0.056 * k, L * 0.72, 16), wc, { pos: [0, -L * 0.55, 0], ...FRONT, map: clothTex() }));
    add(fore, out, part(wrap(+(0.066 * k).toFixed(3), -L * 0.88, -L * 0.22, 7, 0.0075), mul(wc, 0.8), FRONT));
    add(fore, out, part(lathe(`hbracer2${k}`, [[0.069 * k, -0.09], [0.077 * k, -0.085], [0.084 * k, 0.06], [0.078 * k, 0.075]], 18), lc, { ...BOTH, pos: [0, -L * 0.42, 0], map: gr, rough: 0.6 }));
    for (const y of [-0.08, 0.066]) add(fore, out, part(G.torus((y > 0 ? 0.083 : 0.078) * k, 0.0075, Math.PI * 2, 5, 20), rank >= 1 ? tr : 0x7a7e84, { pos: [0, -L * 0.42 + y, 0], rot: [Math.PI / 2, 0, 0], ...FRONT, ...GT }));
    const ns = 3 + Math.min(2, rank);
    for (let i = 0; i < ns; i++) {
      const a = s * (0.5 + (i / (ns - 1)) * 1.9);
      const m = part(G.cone(0.016, 0.05 + rank * 0.01, 8), rank >= 4 ? 0xff6a2a : rank >= 1 ? tr : 0x9aa0a8, { ...FRONT, ...GT });
      m.position.set(Math.sin(a) * 0.1 * k, -L * 0.42, Math.cos(a) * 0.1 * k);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(a), 0, Math.cos(a)));
      add(fore, out, m);
    }
  }
  if (rank >= 3) {
    // Шкура на плечах, как мантия, и плащ-шкура за спиной
    const fc = rank >= 4 ? 0x5a1a14 : 0xf0e4cc;
    if (!wolf) furCollar(T, out, fc, cls === 'dwarf' ? 1.42 : 1.28);
    if (cls !== 'dwarf' && cls !== 'hunter') {
      // Шкура зверя: от плеч расширяется, края и низ — клочьями, внизу лапы и хвост
      const nk = fine() ? 60 : 24;
      const hide = part(sheet(`hidecape2|${cls}|${nk}`, nk, 18, (u, v) => {
        const k0 = (u - 0.5) * 2;
        const side = Math.max(0, Math.abs(k0) - 0.94) / 0.06;
        const k = k0 * (0.72 + 0.34 * Math.min(1, v * 1.6)) * (1 + side * 0.09 * Math.abs(Math.sin(v * 38)));
        const a = Math.PI + k * (0.98 - v * 0.22);
        const paws = 0.2 * bump(Math.abs(k0) - 0.8, 0.13) + 0.14 * bump(k0, 0.09) + 0.045 * Math.abs(Math.sin(k0 * 21));
        const y = 0.75 - v * (0.8 + paws);
        let R = 0;
        for (let q = 0.75; q >= Math.max(0.1, y); q -= 0.05) R = Math.max(R, B.S(a, q));
        R += (wolf ? 0.1 : 0.075) + v * 0.13 + Math.cos(k0 * 9) * 0.018 * v;
        return [Math.sin(a) * R, y + Math.cos(k0 * 1.4) * 0.03 * (1 - v), Math.cos(a) * R];
      }, [3, 3]), rank >= 4 ? 0x6a1a12 : 0xa08a68, { ...BOTH, map: furTex(), rough: 0.95 });
      hide.userData.cape = true;
      A(hide);
    }
  }
  return { torso: bare ? skin : shirt, sleeve: bare ? skin : cls === 'mage' || cls === 'summoner' ? shirt : skin, metal: false, sleeveMap: bare && !rig.dummy ? undefined : clothTex(), keep: wolf };
}
