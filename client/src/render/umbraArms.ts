import * as THREE from 'three';
import type { Rarity } from '@game/shared';
import { G, part, toon } from './toon';
import { RANK, gem, halo, type Built } from './equipment';
import { edgeWire, forged, lathe, plate, runeLine, tube, wrap, type BladeSpec, type Pt } from './forge';
import { bell, crescent } from './umbra';
import { braidTex, clothTex, damaskTex, leatherTex, woodTex } from './textures';
import { fine, finest } from './details';

/**
 * Оружие Тени — парное и короткое: кинжалы, загнутые ножи, трезубцы-ловушки, вязальные спицы, осколки зеркала.
 * Ось +y — вдоль клинка, заточка к +x, хват в нуле. Простая вещь — то, что нашлось на кухне или в корзине с пряжей;
 * с редкостью она становится ночной: чернёная сталь, фазы луны по долу, серебряные нитки.
 */
type V3 = [number, number, number];
const N = { outline: false as const };
export const UMBRA_ARMS = ['dirks', 'kukris', 'parriers', 'knitpins', 'shards'];

const PAL = {
  steel: [0xaab0b6, 0xc6d0da, 0x5c6078, 0xdfe6f6, 0x6a2c2e],
  trim: [0x8a8f96, 0xb9a06a, 0xa9b4dc, 0xe8ecff, 0xd0622c],
  wood: [0x7e5636, 0x5e3a24, 0x2c2a3e, 0x3a3f5c, 0x2a0f12],
  cord: [0xb9a070, 0x4a2e1a, 0x8d7f9f, 0xe0a72e, 0x7a1a1e],
};

export function umbraWeapon(tpl: string, r: Rarity, w: THREE.Group, out: Built) {
  const k = RANK[r];
  const steel = PAL.steel[k], trim = PAL.trim[k], wood = PAL.wood[k], cord = PAL.cord[k];
  const light = k >= 4 ? 0xff6a3a : k === 3 ? 0xdfe6ff : k === 2 ? 0x9fb0ff : 0x8fb4e8;
  const GT = { ...N, metal: k ? 0.88 : 0.68, rough: k ? 0.27 : 0.42 };
  const ST = { ...N, metal: 0.6, rough: 0.26, map: k >= 2 ? damaskTex() : undefined, vertexColors: true };
  const put = <T extends THREE.Object3D>(o: T, to: THREE.Object3D = w): T => (to.add(o), o);
  const P = (geo: THREE.BufferGeometry, col: number, pos: V3 = [0, 0, 0], o: Parameters<typeof part>[2] = {}, to?: THREE.Object3D) => put(part(geo, col, { ...N, pos, ...o }), to);
  const lit = (geo: THREE.BufferGeometry, pos: V3, o: { rot?: V3; scale?: V3; k?: number; col?: number } = {}, to?: THREE.Object3D) => {
    const m = new THREE.Mesh(geo, toon(o.col ?? light, { emissive: o.col ?? light, emissiveIntensity: o.k ?? 1.1, rough: 0.3 }));
    m.position.set(...pos);
    if (o.rot) m.rotation.set(...o.rot);
    if (o.scale) m.scale.set(...o.scale);
    return put(m, to);
  };
  const ringY = (R: number, t: number, y: number, col = trim, o: Parameters<typeof part>[2] = GT, to?: THREE.Object3D) => P(G.torus(R, t, Math.PI * 2, 6, 18), col, [0, y, 0], { rot: [Math.PI / 2, 0, 0], ...o }, to);
  /** Обмотка: шнур в два слоя крест-накрест поверх кожи, муфты по краям. */
  const grip = (y0: number, y1: number, R: number) => {
    const h = y1 - y0;
    P(lathe(`ubgrip|${R}|${h.toFixed(3)}`, [[R * 0.9, 0], [R * 1.02, h * 0.18], [R * 1.1, h * 0.5], [R, h * 0.82], [R * 0.9, h]], 12), mixDark(wood), [0, y0, 0], { map: leatherTex(), rough: 0.85 });
    P(wrap(R * 1.07, y0 + 0.01, y1 - 0.01, Math.max(3, Math.round(h / 0.034)), R * 0.24), cord, [0, 0, 0], { rough: 0.88 });
    for (const y of [y0, y1]) ringY(R * 1.1, R * 0.22, y);
  };
  /** Хвостик нитки с узлом у навершия — метка Тени. */
  const thread = (y: number, L: number, col: number, end: 'knot' | 'bell' | 'coin' = 'knot') => {
    P(tube(`ubthr|${L}`, [[0, 0, 0], [0.018, -L * 0.3, 0.01], [-0.008, -L * 0.66, 0.016], [0.012, -L, 0.004]], 0.0065, 0.0045, 5, 12), col, [0, y, 0], { rough: 0.9, map: braidTex() });
    if (end === 'bell') {
      const b = bell(0.026, trim);
      b.position.set(0.012, y - L - 0.02, 0.004);
      put(b);
    } else P(G.sphere(0.012, 7, 5), col, [0.012, y - L, 0.004], { rough: 0.9 });
  };
  /** Руны-фазы луны вдоль дола: от тонкого серпа до полной. */
  const phases = (ys: number[], z: number, s: number, xs: (y: number) => number = () => 0) => {
    for (const side of [-1, 1]) ys.forEach((y, i) => {
      const full = i === Math.floor(ys.length / 2);
      const g = full ? G.cyl(s * 0.9, s * 0.9, 0.003, 14) : crescent(s, 0.003, 0.0008);
      lit(g, [xs(y), y, side * z], { rot: full ? [Math.PI / 2, 0, 0] : [0, 0, i < ys.length / 2 ? Math.PI : 0], k: 1.2 });
    });
  };
  const tint: [number, number, number] | undefined = k >= 4 ? [0.3, 0.08, 0.07] : k === 3 ? [0.55, 0.62, 0.9] : k === 2 ? [0.22, 0.22, 0.34] : undefined;
  const F = (key: string, o: BladeSpec, pos: V3 = [0, 0, 0], rot?: V3) => P(forged(key, o), steel, pos, { ...ST, rot });

  switch (tpl) {
    case 'dirks': {
      if (k === 0) {
        // Кухонный нож: широкий клинок с прямым обухом, накладки на заклёпках
        P(plate('ubkhand', [[-0.03, -0.13], [0.026, -0.14], [0.036, -0.1], [0.024, -0.03], [0.03, 0.05], [0.026, 0.085], [-0.03, 0.085], [-0.034, 0]], 0.046, 0.012), wood, [0, 0, 0], { map: woodTex(), rough: 0.72 });
        P(plate('ubktang', [[-0.033, -0.134], [0.029, -0.145], [0.039, -0.1], [0.027, -0.03], [0.033, 0.05], [0.029, 0.1], [-0.033, 0.1], [-0.037, 0]], 0.012, 0.002), 0x7e858c, [0, 0, 0], { metal: 0.8, rough: 0.35 });
        for (const y of [-0.095, -0.02, 0.055]) for (const z of [-1, 1]) P(G.sphere(0.0085, 7, 5), 0xc2c8ce, [-0.002, y, z * 0.023], { metal: 0.9, rough: 0.25, scale: [1, 1, 0.5] });
        P(wrap(0.041, 0.03, 0.078, 3, 0.007), cord, [0, 0, 0], { rough: 0.9 });
        F('ubkitchen', {
          c: (u) => [0.006 + 0.018 * u * u, 0.095 + u * 0.43],
          wl: (u) => 0.034 * (1 - Math.pow(u, 5)),
          wr: (u) => (0.058 - 0.012 * u) * (1 - Math.pow(Math.max(0, (u - 0.5) / 0.5), 2.2)),
          th: 0.02, back: true, bevel: 0.25,
        });
        break;
      }
      // Кинжал: узкий листовидный клинок, гарда — серп месяца рогами к острию
      const len = 0.5 + k * 0.035;
      grip(-0.11, 0.07, 0.031);
      P(lathe('ubpom', [[0, -0.045], [0.022, -0.04], [0.036, -0.018], [0.03, 0.008], [0.016, 0.018], [0, 0.018]], 12), trim, [0, -0.13, 0], GT);
      P(G.torus(0.02, 0.006, Math.PI * 2, 5, 14), trim, [0, -0.19, 0], GT);
      thread(-0.205, 0.15, cord, k >= 3 ? 'bell' : 'knot');
      P(crescent(0.098, 0.03, 0.009), trim, [0, 0.135, 0], { ...GT, rot: [0, 0, Math.PI / 2], scale: [0.78, 1.15, 1] });
      P(G.cyl(0.035, 0.04, 0.035, 12), trim, [0, 0.092, 0], GT);
      const o: BladeSpec = {
        c: (u) => [0.022 * Math.sin(u * Math.PI) * (k >= 2 ? 1 : 0), 0.1 + u * len],
        wl: (u) => 0.034 * (1 + 0.28 * Math.sin(u * Math.PI)) * (1 - Math.pow(u, 3.2)),
        wr: (u) => 0.036 * (1 + 0.34 * Math.sin(u * Math.PI)) * (1 - Math.pow(u, 3.2)),
        th: 0.03, bevel: 0.48, fuller: [0.04, 0.62, 0.026], tint,
      };
      F(`ubdirk${k}`, o);
      if (k >= 2) {
        phases([0.2, 0.27, 0.34, 0.41, 0.48].slice(0, k >= 3 ? 5 : 3).map((y) => y * (len / 0.57)), 0.0088, 0.0165, (y) => 0.022 * Math.sin(((y - 0.1) / len) * Math.PI));
        lit(edgeWire(`ubdirk${k}`, o, 'LR', 0.0038, 0.06), [0, 0, 0], { k: 1 });
      }
      for (const z of [-1, 1]) put(gem(light, 0.017, [0, 0.093, z * 0.037], out));
      if (k >= 3) put(halo(light, 0.09, [0, 0.1 + len * 0.55, 0], out, 0.13));
      break;
    }
    case 'kukris': {
      // Загнутый нож: узкий у рукояти, тяжёлый к концу, заточен изнутри изгиба; навершие — голова рыси
      const len = 0.52 + k * 0.03;
      grip(-0.13, 0.07, 0.034);
      if (k >= 1) lynxHead(P, lit, steel, trim, k);
      else {
        P(lathe('ubkpom', [[0, -0.03], [0.034, -0.026], [0.046, 0], [0.036, 0.018], [0, 0.02]], 12), wood, [0, -0.145, 0], { map: woodTex(), rough: 0.75 });
        thread(-0.17, 0.11, cord);
      }
      P(plate('ubkgrd', [[-0.045, -0.012], [0.05, -0.012], [0.062, 0.016], [0.03, 0.02], [-0.03, 0.02], [-0.056, 0.016]], 0.06, 0.008), trim, [0, 0.082, 0], GT);
      const bend = (u: number): Pt => [0.115 * Math.pow(u, 1.5) - 0.07 * Math.sin(u * Math.PI), 0.095 + u * len - 0.02 * u * u];
      const o: BladeSpec = {
        c: bend,
        wl: (u) => 0.026 * (1 - Math.pow(u, 6)) + 0.001,
        wr: (u) => (0.03 + 0.056 * Math.exp(-(((u - 0.66) / 0.24) ** 2))) * (1 - Math.pow(u, 4.5)) + 0.001,
        th: 0.032, back: true, bevel: 0.42, fuller: [0.08, 0.72, 0.02], tint,
      };
      F(`ubkukri${k}`, o);
      // Зубец-выемка у основания
      P(G.torus(0.014, 0.005, Math.PI, 5, 10), k >= 1 ? trim : 0x6c7278, [0.03, 0.15, 0], { ...GT, rot: [0, 0, -Math.PI / 2] });
      if (k >= 1) for (const z of [-1, 1]) for (let i = 0; i < 3; i++) P(plate('ubkstripe', [[-0.004, 0], [0.004, 0], [0.018, 0.05], [0.012, 0.054]], 0.003, 0.0008), k >= 2 ? light : trim, [bend(0.3 + i * 0.13)[0] - 0.012, bend(0.3 + i * 0.13)[1], z * 0.0165], k >= 2 ? { emissive: light, emissiveIntensity: 0.9 } : GT);
      if (k >= 2) lit(edgeWire(`ubkukri${k}`, o, 'R', 0.0045, 0.12), [0, 0, 0], { k: 1.1 });
      if (k >= 3) put(halo(light, 0.1, [0.05, 0.1 + len * 0.66, 0], out, 0.13));
      break;
    }
    case 'parriers': {
      if (k === 0) {
        // Сервировочная вилка: точёный черенок, три зубца, бечёвка вместо обмотки
        P(lathe('ubfork', [[0, -0.16], [0.03, -0.15], [0.036, -0.12], [0.026, -0.06], [0.032, 0.01], [0.022, 0.06], [0.016, 0.075]], 12), wood, [0, 0, 0], { map: woodTex(), rough: 0.72 });
        P(wrap(0.034, -0.04, 0.03, 5, 0.0065), cord, [0, 0, 0], { rough: 0.9 });
        const M = { ...N, metal: 0.75, rough: 0.34 };
        P(tube('ubfneck', [[0, 0.05, 0], [0, 0.13, 0], [0, 0.19, 0]], 0.014, 0.02, 8, 8), steel, [0, 0, 0], M);
        P(tube('ubfyoke', [[-0.075, 0.235, 0], [-0.07, 0.205, 0], [-0.035, 0.188, 0], [0.035, 0.188, 0], [0.07, 0.205, 0], [0.075, 0.235, 0]], 0.016, 0.016, 8, 18, 0.7), steel, [0, 0, 0], M);
        for (const x of [-0.075, 0, 0.075]) P(tube(`ubftine${x}`, [[x, 0.2, 0], [x * 1.02, 0.32, 0.008], [x * 0.94, 0.47, 0.0]], 0.0135, 0.0025, 7, 12), steel, [0, 0, 0], M);
        break;
      }
      // Трезубец-ловушка: гранёный клинок-игла и два крыла, чтобы поймать чужой меч
      const len = 0.56 + k * 0.03;
      grip(-0.12, 0.06, 0.029);
      P(lathe('ubppom', [[0, -0.05], [0.014, -0.046], [0.03, -0.03], [0.024, -0.008], [0.03, 0.006], [0.018, 0.02], [0, 0.02]], 8), trim, [0, -0.135, 0], GT);
      P(lathe('ubpnode', [[0.02, -0.03], [0.036, -0.018], [0.04, 0], [0.036, 0.018], [0.02, 0.03]], 8), trim, [0, 0.09, 0], GT);
      const o: BladeSpec = { c: (u) => [0, 0.11 + u * len], wl: (u) => 0.021 * (1 - Math.pow(u, 2.2)) + 0.001, wr: (u) => 0.021 * (1 - Math.pow(u, 2.2)) + 0.001, th: 0.034, bevel: 0.3, tint };
      F(`ubsai${k}`, o);
      for (const s of [-1, 1]) {
        const wing: BladeSpec = {
          c: (u) => { const a = u * 1.9; return [s * (0.03 + 0.1 * Math.sin(a) + 0.018 * u), 0.085 + 0.26 * u * u + 0.03 * u]; },
          wl: (u) => 0.014 * (1 - Math.pow(u, 2.4)) + 0.001, wr: (u) => 0.014 * (1 - Math.pow(u, 2.4)) + 0.001, th: 0.022, bevel: 0.35, tint,
        };
        F(`ubsaiw${k}${s}`, wing);
        if (k >= 2) lit(edgeWire(`ubsaiw${k}${s}`, wing, s > 0 ? 'R' : 'L', 0.0032, 0.1), [0, 0, 0], { k: 1 });
        if (k >= 3) P(crescent(0.03, 0.01, 0.003), trim, [s * 0.1, 0.13, 0], { ...GT, rot: [0, 0, s > 0 ? -0.6 : Math.PI + 0.6] });
      }
      if (k >= 2) {
        lit(edgeWire(`ubsai${k}`, o, 'LR', 0.003, 0.1), [0, 0, 0], { k: 1 });
        lit(runeLine(`ubsai${k}`, 4, 0.2, 0.1 + len * 0.6, 0.017, 0.016), [0, 0, 0], { k: 1.2 });
      }
      for (const z of [-1, 1]) put(gem(light, 0.015, [0, 0.09, z * 0.038], out));
      // Шёлковая кисть у навершия
      if (fine()) for (let i = 0; i < 5; i++) P(tube('ubtas', [[0, 0, 0], [0.006, -0.05, 0.003], [0.002, -0.11, 0]], 0.0045, 0.002, 4, 8), cord, [Math.cos(i * 1.26) * 0.008, -0.18, Math.sin(i * 1.26) * 0.008], { rough: 0.85, rot: [Math.sin(i) * 0.12, 0, Math.cos(i) * 0.12] });
      if (k >= 3) put(halo(light, 0.08, [0, 0.1 + len * 0.5, 0], out, 0.13));
      break;
    }
    case 'knitpins': {
      // Спица: длинная игла, шарик на торце, у кулака — намотанная пряжа, нитка тянется следом
      const len = 0.84 + k * 0.03;
      const M = { ...N, metal: k ? 0.85 : 0.1, rough: k ? 0.24 : 0.62 };
      const body = k === 0 ? 0xc49a62 : steel;
      P(tube(`ubpin${k}`, [[0, -0.16, 0], [0, 0.1, 0], [0, len * 0.7, 0], [0, len, 0]], 0.0155, 0.0022, 9, 26), body, [0, 0, 0], k ? M : { ...M, map: woodTex() });
      P(G.sphere(0.036, 14, 10), k === 0 ? 0xb0492e : trim, [0, -0.185, 0], k ? GT : { rough: 0.4 });
      if (k >= 1) ringY(0.02, 0.006, -0.15);
      // Клубок пряжи: витки под разными углами
      const yarn = [0xe0a72e, 0xc14f3a, 0x8f86d8, 0xdfe6ff, 0xc02a2a][k];
      P(G.sphere(0.047, 12, 9), mixDark(yarn), [0, 0, 0], { scale: [1, 1.35, 1], rough: 0.95, map: clothTex() });
      const turns = finest() ? 9 : 6;
      for (let i = 0; i < turns; i++) {
        const a = (i / turns) * Math.PI;
        P(G.torus(0.05, 0.0068, Math.PI * 2, 5, 20), yarn, [0, (i - (turns - 1) / 2) * 0.012, 0], { rot: [Math.PI / 2 + Math.sin(a * 2) * 0.5, Math.cos(a * 2) * 0.5, 0], rough: 0.92, map: braidTex() });
      }
      P(tube('ubyarn', [[0.03, -0.04, 0.02], [0.075, -0.12, 0.03], [0.02, -0.22, 0.05], [0.06, -0.33, 0.03], [0.03, -0.4, 0.035]], 0.0062, 0.005, 5, 22), yarn, [0, 0, 0], { rough: 0.92, map: braidTex() });
      if (k >= 1) P(wrap(0.0165, 0.14, 0.3, 7, 0.0032), trim, [0, 0, 0], GT);
      if (k >= 2) {
        // Серебряная нить бежит к острию, на ней — петельки-искры
        const th = tube(`ubpthr${k}`, Array.from({ length: 40 }, (_, i) => { const u = i / 39; const R = 0.018 * (1 - u * 0.75) + 0.003; return [Math.cos(u * 24) * R, 0.3 + u * (len - 0.34), Math.sin(u * 24) * R] as V3; }), 0.0032, 0.0022, 4, 90);
        lit(th, [0, 0, 0], { k: 1.25 });
      }
      if (k >= 3) {
        for (const [y, s] of [[0.42, 0.024], [0.55, 0.018]] as const) P(crescent(s, 0.007, 0.002), trim, [0.024, y, 0], { ...GT, rot: [0, 0, -0.5] });
        put(halo(light, 0.07, [0, len * 0.8, 0], out, 0.14));
      }
      // Ушко у острия блестит
      P(G.sphere(0.0065, 6, 5), 0xf4f7fa, [0, len * 0.985, 0], { metal: 0.9, rough: 0.1 });
      break;
    }
    case 'shards': {
      // Осколок: обмотан тряпицей; у редких — зеркало в оправе, по трещинам бежит лунный свет
      const glass = k === 0 ? 0x3f8f5a : k === 1 ? 0xa9c0d2 : k === 2 ? 0x2f3160 : k === 3 ? 0xd4def8 : 0x6a1420;
      const o: BladeSpec = {
        c: (u) => [0.03 * Math.sin(u * 2.4) - 0.018 * u, 0.06 + u * (0.5 + k * 0.03)],
        // Скол ступенями, а не ровная кромка
        wl: (u) => (0.05 - 0.016 * Math.floor(u * 4.2) * 0.55 + 0.012 * Math.sin(u * 31)) * (1 - Math.pow(u, 2.6)) + 0.001,
        wr: (u) => (0.062 + 0.02 * Math.exp(-(((u - 0.3) / 0.12) ** 2)) - 0.012 * Math.floor(u * 3.1)) * (1 - Math.pow(u, 3.4)) + 0.001,
        th: 0.024, bevel: 0.66, tint: [0.72, 0.78, 0.9], segs: 30,
      };
      P(forged(`ubshard${k}`, o), glass, [0, 0, 0], { vertexColors: true, metal: k === 0 ? 0.25 : 0.92, rough: k === 0 ? 0.08 : 0.07, ...(k === 0 ? { emissive: 0x0f3a20, emissiveIntensity: 0.5 } : {}) });
      // Блик наискосок
      for (const z of [-1, 1]) P(plate('ubglint', [[-0.02, 0], [0.006, 0.01], [0.02, 0.2], [0.012, 0.21]], 0.002, 0.0006), 0xf2f7ff, [0.0, 0.17, z * 0.0115], { metal: 0.1, rough: 0.05, emissive: 0x9fb4d8, emissiveIntensity: 0.35 });
      P(lathe('ubrag', [[0.03, -0.14], [0.042, -0.11], [0.04, -0.03], [0.046, 0.03], [0.052, 0.07], [0.04, 0.095]], 10), k === 0 ? 0xb9ab8f : mixDark(wood), [0, 0, 0], { map: k ? leatherTex() : clothTex(), rough: 0.9, scale: [1, 1, 0.8] });
      P(wrap(0.045, -0.11, 0.08, 6, 0.0085), k === 0 ? 0xa08e6c : cord, [0, 0, 0], { rough: 0.9, map: clothTex(), scale: [1, 1, 0.84] });
      P(plate('ubragend', [[0, 0], [0.02, -0.01], [0.032, -0.08], [0.02, -0.13], [0.008, -0.1], [-0.004, -0.12]], 0.006, 0.002), k === 0 ? 0xb9ab8f : cord, [0.02, -0.1, 0.02], { rough: 0.9, rot: [0.2, 0.4, 0.2], map: clothTex() });
      if (k >= 1) {
        // Обломок узорной рамы обнимает осколок снизу
        for (const s of [-1, 1]) P(tube(`ubframe${s}`, [[s * 0.012, 0.075, 0], [s * 0.06, 0.095, 0], [s * 0.078, 0.15, 0], [s * 0.058, 0.2, 0], [s * 0.074, 0.225, 0]], 0.013, 0.005, 7, 18), trim, [0, 0, 0], GT);
        put(gem(light, 0.018, [0, 0.085, 0.036], out));
      }
      if (k >= 2) {
        const cr = tube(`ubcrack${k}`, [[-0.02, 0.14, 0], [0.016, 0.22, 0], [-0.008, 0.29, 0], [0.024, 0.36, 0], [0.008, 0.46, 0]], 0.0034, 0.0014, 4, 16);
        const c2 = tube(`ubcrackb${k}`, [[0.016, 0.22, 0], [0.05, 0.25, 0], [0.06, 0.28, 0]], 0.0026, 0.001, 4, 8);
        for (const z of [-1, 1]) for (const g of [cr, c2]) lit(g, [0, 0, z * 0.0118], { k: 1.3 });
        lit(edgeWire(`ubshard${k}`, o, 'LR', 0.0034, 0.1), [0, 0, 0], { k: 0.9 });
      }
      if (k >= 3) {
        // Мелкие осколки парят рядом с большим
        for (const [x, y, s, a] of [[0.1, 0.34, 0.5, 0.5], [-0.085, 0.27, 0.4, -0.6], [0.075, 0.47, 0.32, 0.2]] as const) P(plate('ubbit', [[-0.02, -0.05], [0.02, -0.03], [0.026, 0.02], [0, 0.07], [-0.022, 0.01]], 0.014, 0.005), glass, [x, y, 0], { metal: 0.9, rough: 0.08, scale: s, rot: [0, a, a] });
        put(halo(light, 0.1, [0, 0.36, 0], out, 0.14));
      }
      break;
    }
  }
}

/** Голова рыси на навершии: скулы, уши с кисточками, глаза. Смотрит вниз по рукояти. */
function lynxHead(P: (g: THREE.BufferGeometry, c: number, p?: V3, o?: Parameters<typeof part>[2]) => THREE.Mesh, lit: (g: THREE.BufferGeometry, p: V3, o?: { scale?: V3; k?: number }) => THREE.Mesh, steel: number, trim: number, k: number) {
  const M = { ...N, metal: 0.8, rough: 0.3 };
  P(lathe('ublynx', [[0, -0.075], [0.014, -0.072], [0.024, -0.055], [0.04, -0.032], [0.042, -0.01], [0.032, 0.012], [0, 0.014]], 14), trim, [0, -0.145, 0], M);
  for (const s of [-1, 1]) {
    P(plate('ublear', [[-0.014, 0], [0.014, 0], [0.004, 0.05], [0, 0.07], [-0.006, 0.046]], 0.01, 0.003), trim, [s * 0.03, -0.142, 0.01], { ...M, rot: [0.25, 0, -s * 0.75] });
    P(plate('ublcheek', [[0, 0], [0.02, -0.006], [0.008, -0.04], [-0.004, -0.02]], 0.012, 0.004), steel, [s * 0.03, -0.168, 0.006], { ...M, rot: [0, 0, s * 0.3], scale: [s, 1, 1] });
    lit(G.sphere(0.0065, 7, 5), [s * 0.016, -0.188, 0.03], { scale: [1.3, 0.8, 1], k: k >= 2 ? 1.5 : 0.7 });
  }
  P(G.sphere(0.01, 8, 6), 0x1c1a22, [0, -0.214, 0.018], { rough: 0.3 });
}

const mixDark = (c: number) => new THREE.Color(c).multiplyScalar(0.62).getHex();
