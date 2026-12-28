import * as THREE from 'three';
import type { Rarity } from '@game/shared';
import { G, RARITY_HEX, part } from './toon';
import { braidTex, brocadeTex, clothTex, engraveTex, furTex, grainTex, leatherTex, metalTex, woodTex } from './textures';
import { block, lathe, plate, tube, type Pt } from './forge';
import { fine } from './details';
import { bootShaft, furRing, soleGeo, vampBand, vampPoint } from './garments';
import { cached, mix, mul, type V3 } from './bodywork';
import { add, gem, LEATHER, PTRIM, RANK, STEEL, WOOD, type Built, type GearPal, type Rig } from './equipment';

/**
 * Обувь из лавки: сапоги, латные поножи, унты, ботфорты со шпорами. Стопа — своя форма с округлой подошвой,
 * накладки (ламы, носок, ремни) повторяют её поверхность (vampBand); цвета — кожа, ткань и сталь класса героя.
 */

const O = { outline: false as const };
const D = { outline: false as const, side: THREE.DoubleSide };
const GT = { metal: 0.95, rough: 0.26 };

interface Shoe {
  toe: number;
  pointy: number;
}

/** Верх башмака целиком. swell — толще стопы. */
function upper(K: number, sh: Shoe, swell: number): THREE.BufferGeometry {
  return cached(`upper|${K}|${sh.toe}|${sh.pointy}|${swell}`, () => {
    const g = vampBand(K, -0.047 * K, (0.03 + 0.075 * (2.1 + sh.pointy * 0.6) * sh.toe) * K * 0.999, swell, swell, { ...sh, arc: Math.PI, nv: fine() ? 14 : 7, rep: [1.4, 1.6] });
    return g.clone();
  });
}

/** Шнуровка крест-накрест по передней дуге радиуса r. */
function lacing(shin: THREE.Group, out: Built, r: number, y0: number, y1: number, n: number, col: number, eye: number) {
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / n;
    const h = Math.abs(y1 - y0) / n / 2;
    for (const d of [-1, 1]) {
      const w = 0.026;
      add(shin, out, part(tube(`blace${r.toFixed(3)}|${h.toFixed(3)}|${d}`, [[-w, -h * d, Math.sqrt(r * r - w * w)], [0, 0, r + 0.004], [w, h * d, Math.sqrt(r * r - w * w)]], 0.0042, 0.0042, 5, 6), col, { pos: [0, y, 0], ...O }));
      add(shin, out, part(G.sphere(0.0065, 6, 5), eye, { pos: [d * w * 1.12, y - h, Math.sqrt(r * r - w * w)], ...O, ...GT }));
    }
  }
}

/** Пряжка с ремешком вокруг голени. */
function legStrap(shin: THREE.Group, out: Built, r: number, y: number, s: number, col: number, tr: number, w = 0.026) {
  add(shin, out, part(lathe(`lstrap${r.toFixed(3)}|${w}`, [[r, -w / 2], [r + 0.007, -w / 2 + 0.003], [r + 0.007, w / 2 - 0.003], [r, w / 2]], 20), col, { pos: [0, y, 0], ...O, map: leatherTex() }));
  const a = s * 0.85;
  add(shin, out, part(plate('lsbuckle', [[-0.02, -0.021], [0.02, -0.021], [0.02, 0.021], [-0.02, 0.021]], 0.009, 0.003, [[[-0.011, -0.012], [0.011, -0.012], [0.011, 0.012], [-0.011, 0.012]]]), tr, { pos: [Math.sin(a) * (r + 0.009), y, Math.cos(a) * (r + 0.009)], rot: [0, a, 0], ...O, ...GT }));
}

/** Крыло у щиколотки: перья веером от круглой бляхи назад и вверх. */
function wing(foot: THREE.Group, out: Built, s: number, K: number, n: number, k: number, col: number, tr: number) {
  const w = new THREE.Group();
  const f: Pt[] = [[0, 0], [0.013, 0.02], [0.016, 0.075], [0.007, 0.105], [0, 0.112], [-0.011, 0.09], [-0.012, 0.02]];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    for (const inner of i === 1 || i === 2 ? [0, 1] : [0]) {
      const l = (1.15 - t * 0.45) * (inner ? 0.5 : 1);
      w.add(part(plate('bwfeather', f, 0.007, 0.0025), inner ? tr : mix(col, 0xffffff, 0.1 * (1 - t)), { pos: [s * (0.004 + inner * 0.005 + i * 0.0015), 0, 0], rot: [-0.3 - t * 1.35, s * Math.PI / 2, 0], scale: [1.15, l, 1], ...O, ...(inner ? GT : { rough: 0.6 }) }));
    }
  }
  // Повернуть плоскость пера вдоль стопы: сначала разворот, потом веер
  for (const c of w.children) c.rotation.order = 'XYZ';
  w.add(part(lathe('bwboss', [[0, 0.016], [0.012, 0.014], [0.019, 0.007], [0.026, 0.006], [0.028, 0]], 16), tr, { rot: [0, 0, -s * Math.PI / 2], ...O, ...GT }));
  w.position.set(s * 0.079 * K, 0.0, -0.01 * K);
  w.scale.setScalar(k);
  add(foot, out, w);
}

/** Обувь по редкости: возвращает цвет голенища. plain — отделка в тон стали (латные ноги воина без вещи из лавки). */
export function buildBoots(rig: Rig, tpl: string, r: Rarity, out: Built, plain = false, pal?: GearPal): number {
  const rank = RANK[r];
  const SL = rig.shinLen;
  const K = rig.limb ?? 1;
  const k = Math.round(K * 200) / 200;
  const st = pal?.steel ?? STEEL[r];
  const tr = plain ? 0x8e98a2 : pal?.trim ?? PTRIM[r];
  const lea = pal?.leather ?? LEATHER;
  const cl = pal?.cloth ?? 0x34557f;
  const glow = pal?.glow ?? RARITY_HEX[r];
  const M = { metal: 0.78, rough: rank >= 3 ? 0.24 : 0.3, map: metalTex() };
  const lt = leatherTex();
  const gr = grainTex();
  const sh: Shoe = { toe: K > 1.15 && SL < 0.2 ? 1.12 : 1.04, pointy: 0 };
  const DARK = 0x20150e;
  /** Кончик носка (накладка закрывает его целиком). */
  const tip = (x: Shoe) => (0.03 + 0.075 * (2.1 + x.pointy * 0.6) * x.toe) * K * 0.999;
  const legs = [[rig.shinL, rig.footL, -1], [rig.shinR, rig.footR, 1]] as const;
  /** Верх, подошва с рантом и каблук. */
  const shoe = (foot: THREE.Group, col: number, map: THREE.Texture | undefined, o: { swell?: number; heel?: number; sole?: number; welt?: number; rough?: number; metal?: number; s?: Shoe } = {}) => {
    const { swell = 0.004, heel = 0.032, sole = DARK, welt, rough = 0.6, metal = 0, s = sh } = o;
    add(foot, out, part(upper(K, s, swell), col, { ...D, map, rough, metal }));
    add(foot, out, part(G.cyl(0.071, 0.081, 0.1, 16), col, { pos: [0, 0.0, -0.004 * K], scale: [K * (1 + swell * 6), K, K * (1 + swell * 6)], ...O, map, rough, metal }));
    add(foot, out, part(soleGeo(K, { ...s, len: 0.17, grow: swell - 0.002, h: 0.02, y: -0.08 }), sole, { ...O, rough: 0.8 }));
    if (welt !== undefined) add(foot, out, part(soleGeo(K, { ...s, len: 0.17, grow: swell + 0.001, h: 0.005, y: -0.073 }), welt, { ...O, rough: 0.7 }));
    if (heel) add(foot, out, part(lathe('heel2', [[0, -0.5], [0.06, -0.5], [0.065, -0.44], [0.061, 0.3], [0.067, 0.5]], 14), sole, { pos: [0, -0.112 * K, -0.01 * K], scale: [K, heel * K, K], ...O, rough: 0.8 }));
  };
  const ring = (g: THREE.Group, rr: number, y: number, w: number, c: number, m = GT) => add(g, out, part(G.torus(rr, w, Math.PI * 2, 6, 22), c, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], ...O, ...m }));

  if (tpl === 'greaves') {
    for (const [shin, foot, s] of legs) {
      if (rank === 0) {
        // Деревянные щитки: онучи, лубки на ремнях, башмак-долблёнка
        add(shin, out, part(G.cyl(0.078 * k, 0.068 * k, SL * 0.86, 14), 0xb8a684, { pos: [0, -SL * 0.54, 0], ...O, map: clothTex(), rough: 0.95 }));
        for (let i = -1; i <= 1; i++) {
          const a = i * 0.62;
          add(shin, out, part(plate(`splint${i ? 1 : 0}`, [[-0.024, -0.5], [0.024, -0.5], [0.028, 0.38], [0.014, 0.5], [-0.014, 0.5], [-0.028, 0.38]], 0.02, 0.006), i ? mul(WOOD, 0.88) : WOOD, { pos: [Math.sin(a) * 0.078 * k, -SL * 0.52, Math.cos(a) * 0.078 * k], rot: [0.02, a, 0], scale: [k, SL * (i ? 0.72 : 0.84), 1], ...O, map: woodTex() }));
        }
        for (const y of [0.3, 0.72]) legStrap(shin, out, 0.09 * k, -SL * y, s, LEATHER, 0x8a9098);
        shoe(foot, WOOD, woodTex(), { swell: 0.008, sole: mul(WOOD, 0.6) });
        add(foot, out, part(vampBand(K, 0.045 * K, 0.075 * K, 0.014, 0.014, sh), LEATHER, { ...D, map: lt }));
        continue;
      }
      // Поножи: точёная голень с ребром и икрой, канты, ремни сзади
      const prof: Pt[] = [[0.075 * k, 0.02], [0.09 * k, -0.06], [0.099 * k, -0.24], [0.094 * k, -0.46], [0.079 * k, -0.72], [0.078 * k, -0.86], [0.09 * k, -0.95], [0.096 * k, -0.98]];
      const eng = rank >= 3;
      add(shin, out, part(lathe(`greave3|${k}`, prof, 20, -2.35, 4.7), st, { pos: [0, 0, 0.002], scale: [1, SL, 1], ...D, ...M, map: eng ? engraveTex() : metalTex() }));
      add(shin, out, part(tube(`greaveridge2|${k}|${SL}`, [[0, -SL * 0.1, 0.095 * k], [0, -SL * 0.3, 0.102 * k], [0, -SL * 0.6, 0.09 * k], [0, -SL * 0.86, 0.083 * k]], 0.011, 0.006, 6, 12), rank >= 2 ? tr : st, { ...O, ...(rank >= 2 ? GT : M) }));
      for (const [f, rr] of [[0.0, 0.082], [0.96, 0.096]] as const) ring(shin, rr * k, -SL * f, 0.008, tr);
      for (const f of [0.34, 0.68]) legStrap(shin, out, (f < 0.5 ? 0.099 : 0.083) * k, -SL * f, s, LEATHER, tr, 0.022);
      if (rank >= 2) for (const a of [-1, 1]) add(shin, out, part(tube(`grscroll${a}|${k}|${SL}`, [[a * 0.02, -SL * 0.62, 0.09 * k], [a * 0.055, -SL * 0.45, 0.082 * k], [a * 0.05, -SL * 0.26, 0.087 * k], [a * 0.02, -SL * 0.2, 0.1 * k]], 0.0055, 0.003, 5, 12), tr, { ...O, ...GT }));
      // Наколенник: чашка с ребром, ламы сверху и снизу, раковина снаружи
      add(shin, out, part(lathe('poleyn2', [[0.086, -0.012], [0.09, 0.0], [0.08, 0.034], [0.05, 0.062], [0.018, 0.074], [0, 0.076]], 20), st, { pos: [0, 0.012, 0.016 * k], rot: [Math.PI / 2, 0, 0], scale: [k, k, k], ...O, ...M }));
      add(shin, out, part(G.torus(0.089 * k, 0.0075, Math.PI * 2, 6, 24), tr, { pos: [0, 0.012, 0.018 * k], ...O, ...GT }));
      for (const [y, h] of [[0.085, 0.05], [-0.05, -0.045]] as const) add(shin, out, part(lathe(`poleynlame${h}`, h > 0 ? [[0.1, -0.02], [0.096, 0.012], [0.088, 0.036]] : [[0.092, -0.036], [0.099, -0.012], [0.1, 0.02]], 14, -1.35, 2.7), st, { pos: [0, y, 0.0], scale: [k, 1, k], ...D, ...M }));
      add(shin, out, part(plate('poleynfan', [[0.0, 0.02], [0.03, 0.062], [0.075, 0.056], [0.098, 0], [0.075, -0.056], [0.03, -0.062], [0.0, -0.02]], 0.014, 0.005), st, { pos: [s * 0.088 * k, 0.01, 0.045], rot: [0, s * Math.PI / 2, 0], ...O, ...M }));
      for (const d of [-0.5, 0, 0.5]) add(shin, out, part(G.box(0.055, 0.005, 0.006), tr, { pos: [s * (0.088 * k + 0.008), 0.01 + Math.sin(d) * 0.045, 0.045 - 0.05], rot: [0, s * Math.PI / 2, -s * d], ...O, ...GT }));
      add(shin, out, part(plate('poleyndia', [[0, 0.036], [0.018, 0], [0, -0.036], [-0.018, 0]], 0.014, 0.005), tr, { pos: [0, 0.012, 0.094 * k], ...O, ...GT }));
      // Сабатон: пять лам внахлёст по форме стопы и острый носок
      shoe(foot, mul(st, 0.55), metalTex(), { swell: 0.003, heel: 0.026, metal: 0.6, rough: 0.45, sole: 0x1c1a1c });
      const N = 5;
      for (let i = N - 1; i >= 0; i--) {
        const z = (-0.02 + i * 0.036) * K;
        add(foot, out, part(vampBand(K, z, z + 0.05 * K, 0.009, 0.017, { ...sh, nv: 2 }), i % 2 ? mul(st, 0.92) : st, { ...D, ...M }));
        if (rank >= 1) add(foot, out, part(vampBand(K, z + 0.044 * K, z + 0.052 * K, 0.0185, 0.0185, { ...sh, nv: 1 }), i === N - 1 || rank >= 2 ? tr : mul(st, 0.8), { ...D, ...GT }));
      }
      add(foot, out, part(vampBand(K, 0.13 * K, tip(sh), 0.012, 0.01, { ...sh, arc: Math.PI, nv: 6 }), mul(st, 0.92), { ...D, ...M }));
      add(foot, out, part(tube(`sabtoe2${K}`, [[0, -0.048 * K, 0.155 * K], [0, -0.056 * K, 0.2 * K], [0, -0.07 * K, 0.245 * K]], 0.034 * K, 0.004, 10, 8, 0.75), rank >= 2 ? tr : st, { ...O, ...(rank >= 2 ? GT : M) }));
      add(foot, out, part(tube(`sabridge${K}`, [-0.01, 0.03, 0.075, 0.12, 0.15].map((z): V3 => vampPoint(K, 0, z * K, 0.018, sh.toe) as V3), 0.007, 0.004, 5, 14), tr, { ...O, ...GT }));
      if (rank >= 2) add(shin, out, part(tube('kneespike', [[0, 0, 0], [0, 0.05, 0.004], [0, 0.11, 0.02]], 0.022, 0.003, 8, 8), tr, { pos: [0, 0.014, 0.09 * k], rot: [Math.PI / 2 - 0.45, 0, 0], ...O, ...GT }));
      if (rank >= 3) add(shin, out, gem(glow, 0.018, [s * (0.088 * k + 0.012), 0.01, -0.02], out));
    }
    return st;
  }

  if (tpl === 'furboots') {
    const body = [0x8a8078, mix(lea, 0x6a4a30, 0.4), mix(0xc8ccd4, cl, 0.12), mix(0xe8dcc8, cl, 0.12), 0x3a1614][rank];
    const fur = [0xa8a098, 0xc8a878, 0xeef2f8, 0xfff4e0, 0xff6a2a][rank];
    for (const [shin, foot, s] of legs) {
      add(shin, out, part(lathe(`furshaft2|${k}`, [[0.084 * k, -1.0], [0.1 * k, -0.93], [0.09 * k, -0.85], [0.1 * k, -0.74], [0.106 * k, -0.5], [0.098 * k, -0.3], [0.09 * k, -0.28]], 20), body, { scale: [1, SL, 1], ...D, map: rank === 0 ? furTex() : gr, rough: 0.85 }));
      shoe(foot, body, rank === 0 ? furTex() : gr, { swell: 0.014, heel: 0.022, rough: 0.85, welt: mul(body, 0.55) });
      if (rank === 0) {
        // Валенок: войлочный кант и заплатка на стежках
        ring(shin, 0.097 * k, -SL * 0.3, 0.014, mul(body, 0.8), { metal: 0, rough: 0.95 });
        if (s < 0) {
          add(shin, out, part(block(0.066, 0.076, 0.01, 0.003), 0x8a4a34, { pos: [0.02, -SL * 0.6, 0.103 * k], rot: [0, 0.15, 0.15], ...O, map: clothTex() }));
          for (let i = 0; i < 4; i++) for (const d of [-1, 1]) add(shin, out, part(G.box(0.014, 0.004, 0.004), 0xe0d0a8, { pos: [0.02 + d * 0.034, -SL * 0.6 - 0.028 + i * 0.019, 0.108 * k - (d > 0 ? 0.008 : 0)], rot: [0, 0.15, 0.15], ...O }));
        }
        continue;
      }
      const n = fine() ? 18 : 9;
      for (const [nm, rr, y, l, w, fl, sd, c] of [['a', 0.09, 0.22, 0.13, 0.062, 0.75, 5, fur], ['b', 0.088, 0.31, 0.11, 0.058, 0.55, 9, mul(fur, 0.84)], ['c', 0.084, 0.84, 0.085, 0.05, 0.7, 12, fur]] as const) {
        if (nm === 'c' && rank < 2) continue;
        add(shin, out, part(furRing(`bootfur${nm}|${k}`, rr * k, n, l, w, { flare: fl, seed: sd }), c, { pos: [0, -SL * y, 0], ...D, map: furTex() }));
      }
      // Ремни крест-накрест: ленты по голени, костяная застёжка
      for (const d of [-1, 1]) {
        const pts: V3[] = Array.from({ length: 13 }, (_, i) => { const a = -1.9 + (i / 12) * 3.8; return [Math.sin(a) * 0.107 * k, -SL * (0.64 + d * Math.sin(a) * 0.15), Math.cos(a) * 0.107 * k]; });
        add(shin, out, part(tube(`fbcross${d}|${k}|${SL}`, pts, 0.0095, 0.0095, 6, 24), LEATHER, { ...O, map: lt }));
      }
      add(shin, out, part(lathe('bonetoggle', [[0, -0.036], [0.01, -0.03], [0.0075, 0], [0.01, 0.03], [0, 0.036]], 10), rank >= 3 ? tr : 0xe8dcc0, { pos: [0, -SL * 0.64, 0.12 * k], rot: [0, 0, Math.PI / 2 - 0.3], ...O, ...(rank >= 3 ? GT : { rough: 0.4 }) }));
      if (rank === 2 && fine()) for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        add(shin, out, part(G.torus(0.013, 0.005, Math.PI * 1.6, 4, 8), 0x3a3a48, { pos: [Math.sin(a) * 0.105 * k, -SL * (0.45 + (i / 9) * 0.35), Math.cos(a) * 0.105 * k], rot: [0, a, i], ...O }));
      }
      add(foot, out, part(vampBand(K, 0.04 * K, 0.066 * K, 0.021, 0.021, sh), LEATHER, { ...D, map: lt }));
      if (rank >= 2) for (let i = -1; i <= 1; i++) add(foot, out, part(tube(`fbclaw${K}`, [[0, 0, 0], [0, 0.012, 0.035], [0, -0.012, 0.07]], 0.013 * K, 0.002, 7, 8), rank >= 4 ? 0xff8a3a : 0xf4ecd8, { pos: [i * 0.036 * K, -0.066 * K, (0.185 - Math.abs(i) * 0.012) * K], rot: [0, i * 0.2, 0], ...O, rough: 0.35 }));
      if (rank >= 3) add(shin, out, gem(glow, 0.024, [0, -SL * 0.42, 0.116 * k], out));
    }
    return body;
  }

  if (tpl === 'spurs') {
    // Ботфорты: узкое голенище, широкий отворот, шпора-звезда
    const t0 = rank === 0 ? 0x8a8f98 : tr;
    const col = rank === 0 ? 0x6a5038 : mix(lea, 0x14100e, 0.45);
    const inn = rank === 0 ? 0x7c4a22 : rank >= 2 ? cl : mix(lea, 0xd8b080, 0.4);
    const ps: Shoe = { toe: sh.toe, pointy: 1 };
    for (const [shin, foot, s] of legs) {
      add(shin, out, part(bootShaft(+(0.083 * k).toFixed(4), +(SL * 0.98).toFixed(4), 0, 1), col, { pos: [0, -SL, 0], ...D, map: gr, rough: 0.36 }));
      add(shin, out, part(lathe(`spurcuff2|${k}`, [[0.094 * k, -0.135], [0.106 * k, -0.13], [0.122 * k, -0.06], [0.126 * k, 0.03], [0.118 * k, 0.045], [0.094 * k, 0.02], [0.084 * k, -0.04]], 22), inn, { pos: [0, -SL * 0.08, 0], ...D, map: rank >= 2 ? brocadeTex() : gr }));
      if (rank >= 1) {
        add(shin, out, part(lathe(`spurcuffb|${k}`, [[0.1075 * k, -0.133], [0.1155 * k, -0.098]], 24), t0, { pos: [0, -SL * 0.08, 0], ...D, map: braidTex(), metal: 0.5, rough: 0.45 }));
        ring(shin, 0.123 * k, -SL * 0.08 + 0.038, 0.0065, t0);
      }
      // Боковой шов с пуговицами
      if (fine()) for (let i = 0; i < 5; i++) add(shin, out, part(G.sphere(0.0085, 7, 5), t0, { pos: [s * 0.0895 * k, -SL * (0.45 + i * 0.09), 0.0], ...O, ...GT }));
      legStrap(shin, out, 0.083 * k, -SL * 0.9, s, mul(col, 0.7), t0);
      shoe(foot, col, gr, { swell: 0.003, heel: 0.05, rough: 0.36, welt: t0 === tr && rank >= 2 ? tr : mul(col, 0.55), s: ps });
      if (rank >= 2) add(foot, out, part(vampBand(K, 0.155 * K, tip(ps), 0.007, 0.006, { ...ps, arc: Math.PI, nv: 5 }), tr, { ...D, ...GT, map: engraveTex() }));
      add(foot, out, part(vampBand(K, 0.02 * K, 0.048 * K, 0.009, 0.009, ps), mul(col, 0.7), { ...D, map: lt }));
      if (rank >= 1 || s > 0) {
        // Шпора: дужка вокруг пятки, шейка и колёсико
        add(foot, out, part(tube(`spuryoke${K}`, [[0.084 * K, -0.03 * K, 0.035 * K], [0.09 * K, -0.03 * K, -0.02 * K], [0.055 * K, -0.028 * K, -0.075 * K], [0, -0.026 * K, -0.095 * K], [-0.055 * K, -0.028 * K, -0.075 * K], [-0.09 * K, -0.03 * K, -0.02 * K], [-0.084 * K, -0.03 * K, 0.035 * K]], 0.009, 0.009, 7, 26), t0, { ...O, ...GT }));
        add(foot, out, part(tube(`spurneck${K}`, [[0, -0.026 * K, -0.09 * K], [0, -0.012 * K, -0.12 * K], [0, -0.02 * K, -0.155 * K]], 0.011, 0.007, 7, 8), t0, { ...O, ...GT }));
        const pts: Pt[] = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; const R = i % 2 ? 0.018 : 0.044 + rank * 0.004; return [Math.sin(a) * R, Math.cos(a) * R]; });
        add(foot, out, part(plate(`rowel2${rank}`, pts, 0.009, 0.003), rank >= 4 ? 0xff6a2a : t0, { pos: [0, -0.024 * K, -0.175 * K], rot: [0, Math.PI / 2, 0], ...O, ...GT }));
        add(foot, out, part(G.sphere(0.011, 8, 6), t0, { pos: [0, -0.024 * K, -0.175 * K], scale: [1.4, 1, 1], ...O, ...GT }));
      }
      if (rank >= 2) add(shin, out, gem(glow, 0.02, [0, -SL * 0.08 - 0.035, 0.125 * k], out));
    }
    return col;
  }

  // Сапоги
  if (rank === 0) {
    // Лапти: лыко в клетку, онучи и оборы крест-накрест до колена
    for (const [shin, foot] of legs) {
      add(shin, out, part(bootShaft(+(0.074 * k).toFixed(4), +(SL * 0.8).toFixed(4), 0, 1.6), 0xc8b894, { pos: [0, -SL, 0], ...D, map: clothTex(), rough: 0.95 }));
      for (const d of [-1, 1]) {
        const pts: V3[] = Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * Math.PI * 5 * d; const rr = (0.076 + (i / 32) * 0.006) * k; return [Math.sin(a) * rr, -SL * (0.98 - (i / 32) * 0.74), Math.cos(a) * rr]; });
        add(shin, out, part(tube(`obora${d}|${k}|${SL}`, pts, 0.0062, 0.0062, 5, 64), 0x7a5a34, { ...O }));
      }
      shoe(foot, 0xc8a46a, clothTex(), { swell: 0.007, heel: 0, sole: 0x8a6a3a, rough: 0.9 });
      for (let i = 0; i < 5; i++) add(foot, out, part(vampBand(K, (0.0 + i * 0.034) * K, (0.018 + i * 0.034) * K, 0.012, 0.012, { ...sh, nv: 1 }), i % 2 ? 0xa88448 : 0xdcbc82, { ...D, rough: 0.9 }));
    }
    return 0xc8a46a;
  }
  const col = rank >= 4 ? mix(lea, 0x3a1014, 0.3) : lea;
  const cuff = rank >= 3 ? 0xf4ecd8 : rank === 2 ? cl : mul(col, 0.62);
  for (const [shin, foot, s] of legs) {
    const h = +(SL * 0.72).toFixed(4);
    add(shin, out, part(bootShaft(+(0.08 * k).toFixed(4), h, 0, 1.2), col, { pos: [0, -SL, 0], ...D, map: gr, rough: 0.55 }));
    // Отворот с тесьмой
    add(shin, out, part(lathe(`bootcuff3|${k}`, [[0.088 * k, -0.08], [0.099 * k, -0.074], [0.104 * k, 0.0], [0.1 * k, 0.012], [0.084 * k, 0.004], [0.08 * k, -0.03]], 20), cuff, { pos: [0, -SL + h, 0], ...D, map: rank >= 2 ? brocadeTex() : gr }));
    if (rank >= 2) add(shin, out, part(lathe(`bootcuffb|${k}`, [[0.1 * k, -0.078], [0.1035 * k, -0.046]], 22), tr, { pos: [0, -SL + h, 0], ...D, map: braidTex(), metal: 0.5, rough: 0.45 }));
    else ring(shin, 0.0985 * k, -SL + h - 0.077, 0.005, mul(col, 0.45), { metal: 0, rough: 0.6 });
    lacing(shin, out, 0.082 * k, -SL * 0.88, -SL * 0.45, 4, 0xe0d0a8, tr);
    legStrap(shin, out, 0.081 * k, -SL * 0.93, s, mul(col, 0.55), tr, 0.024);
    shoe(foot, col, gr, { swell: 0.004, rough: 0.55, welt: 0x8a6a40 });
    // Носок и задник: накладная кожа, у старших — кованые
    const cap = rank >= 2 ? { c: tr, m: { ...GT, map: engraveTex() } } : { c: mul(col, 0.6), m: { map: lt, rough: 0.5 } };
    add(foot, out, part(vampBand(K, 0.115 * K, tip(sh), 0.009, 0.007, { ...sh, arc: Math.PI, nv: 5 }), cap.c, { ...D, ...cap.m }));
    add(foot, out, part(vampBand(K, -0.0465 * K, -0.028 * K, 0.008, 0.009, { ...sh, nv: 3 }), cap.c, { ...D, ...cap.m }));
    add(foot, out, part(vampBand(K, 0.045 * K, 0.071 * K, 0.0095, 0.0095, sh), mul(col, 0.55), { ...D, map: lt }));
    add(foot, out, part(plate('lsbuckle', [[-0.02, -0.021], [0.02, -0.021], [0.02, 0.021], [-0.02, 0.021]], 0.009, 0.003, [[[-0.011, -0.012], [0.011, -0.012], [0.011, 0.012], [-0.011, 0.012]]]), tr, { pos: vampPoint(K, s * 0.75, 0.058 * K, 0.014, sh.toe), rot: [-0.3, 0, -s * 0.75], ...O, ...GT }).rotateX(-Math.PI / 2 + 0.3));
    if (rank >= 2) wing(foot, out, s, K, rank >= 3 ? 5 : 4, rank >= 3 ? 1.5 : 1.15, rank >= 4 ? 0xff7a4a : 0xf4f0e8, tr);
    if (rank >= 3) add(shin, out, gem(glow, 0.02, [0, -SL + h - 0.035, 0.108 * k], out));
  }
  return col;
}
